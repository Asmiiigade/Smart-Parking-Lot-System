import { VehicleType } from '../models/enums.js';

/** Converts a major-unit amount (e.g. 50 rupees) to minor units (5000 paise). */
export const toMinor = (amount) => Math.round(amount * 100);

/** Formats minor units as a fixed 2-decimal string, e.g. 15000 -> "150.00". */
export const formatMinor = (minor) => `${Math.trunc(minor / 100)}.${String(Math.abs(minor % 100)).padStart(2, '0')}`;

/**
 * Tariff configuration. All amounts are held in integer minor units so that
 * fee arithmetic never suffers floating-point rounding errors.
 * In production this is loaded from the rate_card table.
 */
export class RateCard {
  /**
   * @param {object} p
   * @param {Record<string, {hourlyRate: number, dailyCap: number}>} p.rates major units per vehicle type
   * @param {number} p.graceMinutes free period
   * @param {string} [p.currency]
   */
  constructor({ rates, graceMinutes, currency = 'INR' }) {
    this.currency = currency;
    this.graceMinutes = graceMinutes;
    this.rates = {};
    for (const type of Object.values(VehicleType)) {
      const rate = rates[type];
      if (!rate) throw new Error(`No rate configured for ${type}`);
      if (rate.hourlyRate < 0 || rate.dailyCap < 0) throw new Error('Rates must be non-negative');
      this.rates[type] = Object.freeze({
        hourlyRateMinor: toMinor(rate.hourlyRate),
        dailyCapMinor: toMinor(rate.dailyCap),
      });
    }
    Object.freeze(this.rates);
    Object.freeze(this);
  }

  rateFor(vehicleType) {
    return this.rates[vehicleType];
  }

  static standard() {
    return new RateCard({
      graceMinutes: 10,
      rates: {
        [VehicleType.MOTORCYCLE]: { hourlyRate: 20, dailyCap: 200 },
        [VehicleType.CAR]: { hourlyRate: 50, dailyCap: 500 },
        [VehicleType.BUS]: { hourlyRate: 100, dailyCap: 1000 },
      },
    });
  }
}

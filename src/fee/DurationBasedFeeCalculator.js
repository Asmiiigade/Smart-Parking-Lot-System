const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const HOURS_PER_DAY = 24;

/**
 * Fee = f(duration, vehicle type).
 *
 *   if duration <= grace period              -> 0
 *   billableHours  = ceil(duration / 1 hour)  (every started hour is charged)
 *   fullDays       = floor(billableHours / 24)
 *   remainingHours = billableHours % 24
 *   fee = fullDays * dailyCap + min(remainingHours * hourlyRate, dailyCap)
 *
 * Returns integer minor units (paise / cents).
 *
 * Interface (any replacement calculator must provide):
 *   calculate(vehicleType, entryTime: Date, exitTime: Date) -> number (minor units)
 */
export class DurationBasedFeeCalculator {
  #rateCard;

  /** @param {import('./RateCard.js').RateCard} rateCard */
  constructor(rateCard) {
    this.#rateCard = rateCard;
  }

  get currency() {
    return this.#rateCard.currency;
  }

  calculate(vehicleType, entryTime, exitTime) {
    const durationMs = exitTime.getTime() - entryTime.getTime();
    if (durationMs < 0) throw new Error('exitTime is before entryTime');
    if (durationMs <= this.#rateCard.graceMinutes * MS_PER_MINUTE) return 0;

    const billableHours = Math.max(1, Math.ceil(durationMs / MS_PER_HOUR));
    const fullDays = Math.floor(billableHours / HOURS_PER_DAY);
    const remainingHours = billableHours % HOURS_PER_DAY;

    const { hourlyRateMinor, dailyCapMinor } = this.#rateCard.rateFor(vehicleType);
    return fullDays * dailyCapMinor + Math.min(remainingHours * hourlyRateMinor, dailyCapMinor);
  }
}

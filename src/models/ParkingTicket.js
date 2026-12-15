import { TicketStatus } from './enums.js';

/**
 * A parking transaction: opened at check-in, closed at check-out.
 * close() succeeds exactly once, which prevents double billing and double
 * release when two exit requests for the same ticket arrive together.
 */
export class ParkingTicket {
  #exitTime = null;
  #feeMinor = null;

  /**
   * @param {object} p
   * @param {string} p.id
   * @param {import('./Vehicle.js').Vehicle} p.vehicle
   * @param {import('./ParkingSpot.js').ParkingSpot} p.spot
   * @param {Date} p.entryTime
   */
  constructor({ id, vehicle, spot, entryTime }) {
    this.id = id;
    this.vehicle = vehicle;
    this.spot = spot;
    this.entryTime = entryTime;
  }

  get status() {
    return this.#exitTime === null ? TicketStatus.ACTIVE : TicketStatus.CLOSED;
  }

  get exitTime() {
    return this.#exitTime;
  }

  /** Fee in minor currency units (paise / cents); null while active. */
  get feeMinor() {
    return this.#feeMinor;
  }

  /** @returns {boolean} true for the first caller only */
  close(exitTime, feeMinor) {
    if (exitTime < this.entryTime) {
      throw new Error('exitTime is before entryTime');
    }
    if (this.#exitTime !== null) return false;
    this.#exitTime = exitTime;
    this.#feeMinor = feeMinor;
    return true;
  }
}

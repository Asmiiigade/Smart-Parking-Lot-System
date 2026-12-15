import { SPOT_SIZE_ORDER } from './enums.js';

/**
 * A single parking spot. Identity is immutable; occupancy is the licence plate
 * of the vehicle holding it (or null). occupy/release are check-and-set
 * operations so a spot can never be held by two vehicles.
 */
export class ParkingSpot {
  #occupiedBy = null;

  constructor(floor, number, size) {
    if (!Number.isInteger(floor) || floor < 0 || !Number.isInteger(number) || number < 1) {
      throw new Error('floor must be an integer >= 0 and number an integer >= 1');
    }
    if (!SPOT_SIZE_ORDER.includes(size)) {
      throw new Error(`Unknown spot size ${size}`);
    }
    this.floor = floor;
    this.number = number;
    this.size = size;
    this.id = `F${floor}-${size[0]}-${String(number).padStart(3, '0')}`;
  }

  get isAvailable() {
    return this.#occupiedBy === null;
  }

  get occupiedBy() {
    return this.#occupiedBy;
  }

  /** @returns {boolean} true if the spot was free and is now held by the plate */
  tryOccupy(licensePlate) {
    if (this.#occupiedBy !== null) return false;
    this.#occupiedBy = licensePlate;
    return true;
  }

  /** @returns {boolean} true only if the spot was held by this plate */
  release(licensePlate) {
    if (this.#occupiedBy !== licensePlate) return false;
    this.#occupiedBy = null;
    return true;
  }

  /** Nearest first: lower floor, then lower spot number. */
  static compare(a, b) {
    return a.floor - b.floor || a.number - b.number;
  }

  toJSON() {
    return { id: this.id, floor: this.floor, number: this.number, size: this.size, available: this.isAvailable };
  }
}

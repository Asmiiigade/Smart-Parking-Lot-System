import { EventEmitter } from 'node:events';
import { SPOT_SIZE_ORDER } from '../models/enums.js';

export const AVAILABILITY_CHANGED = 'availabilityChanged';

const emptyCounts = () => Object.fromEntries(SPOT_SIZE_ORDER.map((size) => [size, 0]));

/**
 * Real-time free-spot counters per floor and per size, plus lot-wide totals.
 * Reads are O(1). Every change emits an 'availabilityChanged' event that the
 * API layer streams to display boards and apps (Server-Sent Events).
 */
export class AvailabilityTracker extends EventEmitter {
  /** @type {Map<number, Record<string, number>>} */
  #freeByFloor = new Map();
  #freeInLot = emptyCounts();
  #capacity = emptyCounts();
  #clock;

  /**
   * @param {import('../models/ParkingSpot.js').ParkingSpot[]} spots
   * @param {{ now: () => Date }} clock
   */
  constructor(spots, clock) {
    super();
    this.setMaxListeners(0); // one listener per connected display / client
    this.#clock = clock;
    for (const spot of spots) {
      this.#capacity[spot.size] += 1;
      if (!this.#freeByFloor.has(spot.floor)) this.#freeByFloor.set(spot.floor, emptyCounts());
      if (spot.isAvailable) {
        this.#freeByFloor.get(spot.floor)[spot.size] += 1;
        this.#freeInLot[spot.size] += 1;
      }
    }
  }

  spotOccupied(spot) {
    this.#update(spot, -1);
  }

  spotReleased(spot) {
    this.#update(spot, +1);
  }

  freeSpots(size, floor) {
    if (floor === undefined) return this.#freeInLot[size];
    return this.#freeByFloor.get(floor)?.[size] ?? 0;
  }

  totalFreeSpots() {
    return Object.values(this.#freeInLot).reduce((a, b) => a + b, 0);
  }

  snapshot() {
    const floors = [...this.#freeByFloor.entries()]
      .sort(([a], [b]) => a - b)
      .map(([floor, free]) => ({ floor, free: { ...free } }));
    return {
      timestamp: this.#clock.now().toISOString(),
      totalFree: this.totalFreeSpots(),
      free: { ...this.#freeInLot },
      capacity: { ...this.#capacity },
      floors,
    };
  }

  #update(spot, delta) {
    const floorCounts = this.#freeByFloor.get(spot.floor);
    floorCounts[spot.size] += delta;
    this.#freeInLot[spot.size] += delta;

    const event = {
      spotId: spot.id,
      floor: spot.floor,
      size: spot.size,
      available: delta > 0,
      freeOnFloor: floorCounts[spot.size],
      freeInLot: this.#freeInLot[spot.size],
      timestamp: this.#clock.now().toISOString(),
    };
    // A faulty subscriber must never break check-in or check-out.
    for (const listener of this.listeners(AVAILABILITY_CHANGED)) {
      try {
        listener(event);
      } catch (err) {
        console.error('Availability listener failed:', err.message);
      }
    }
  }
}

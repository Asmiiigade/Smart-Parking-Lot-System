import { compatibleSpotSizes, minimumSpotSize, SPOT_SIZE_ORDER } from '../models/enums.js';
import { ParkingSpot } from '../models/ParkingSpot.js';
import { MinHeap } from './MinHeap.js';

/**
 * Best-fit, nearest-first spot allocation.
 *
 * Free spots are kept in one min-heap per spot size, ordered by
 * (floor, spot number). To park a vehicle:
 *   1. try the smallest size the vehicle fits into (best fit);
 *   2. if that pool is empty and upsizing is enabled, try the next larger size;
 *   3. inside a pool, take the lowest floor / lowest number spot.
 *
 * allocate() and release() are synchronous and O(log n). Node.js runs them to
 * completion without interleaving, so each call is atomic with respect to
 * every other request in the process.
 *
 * Interface (any replacement strategy must provide the same two methods):
 *   allocate(vehicle) -> ParkingSpot | null   (spot is already marked occupied)
 *   release(spot, vehicle) -> void
 */
export class BestFitAllocationStrategy {
  /** @type {Map<string, MinHeap>} */
  #freeSpots = new Map();
  #allowUpsizing;

  /**
   * @param {ParkingSpot[]} spots
   * @param {{ allowUpsizing?: boolean }} [options]
   */
  constructor(spots, { allowUpsizing = true } = {}) {
    this.#allowUpsizing = allowUpsizing;
    for (const size of SPOT_SIZE_ORDER) {
      this.#freeSpots.set(size, new MinHeap(ParkingSpot.compare));
    }
    for (const spot of spots) {
      if (spot.isAvailable) this.#freeSpots.get(spot.size).push(spot);
    }
  }

  allocate(vehicle) {
    const candidates = this.#allowUpsizing
      ? compatibleSpotSizes(vehicle.type)
      : [minimumSpotSize(vehicle.type)];

    for (const size of candidates) {
      const pool = this.#freeSpots.get(size);
      let spot;
      while ((spot = pool.pop()) !== undefined) {
        // Defensive: skip a spot that was occupied outside this strategy.
        if (spot.tryOccupy(vehicle.licensePlate)) return spot;
      }
    }
    return null;
  }

  release(spot, vehicle) {
    if (!spot.release(vehicle.licensePlate)) {
      throw new Error(`Spot ${spot.id} is not held by ${vehicle.licensePlate}`);
    }
    this.#freeSpots.get(spot.size).push(spot);
  }
}

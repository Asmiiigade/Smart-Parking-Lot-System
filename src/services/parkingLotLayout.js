import { SPOT_SIZE_ORDER } from '../models/enums.js';
import { ParkingSpot } from '../models/ParkingSpot.js';

/**
 * Builds the physical spots of the lot from a floor plan.
 *
 *   buildLayout([
 *     { floor: 0, small: 10, medium: 20, large: 2 },
 *     { floor: 1, small: 10, medium: 30, large: 0 },
 *   ])
 *
 * Spots are numbered per floor: small first, then medium, then large.
 *
 * @param {{floor: number, small?: number, medium?: number, large?: number}[]} floors
 * @returns {ParkingSpot[]}
 */
export function buildLayout(floors) {
  const seen = new Set();
  const spots = [];

  for (const plan of [...floors].sort((a, b) => a.floor - b.floor)) {
    if (seen.has(plan.floor)) throw new Error(`Floor ${plan.floor} defined twice`);
    seen.add(plan.floor);

    let number = 1;
    for (const size of SPOT_SIZE_ORDER) {
      const count = plan[size.toLowerCase()] ?? 0;
      if (!Number.isInteger(count) || count < 0) {
        throw new Error(`Invalid ${size} count on floor ${plan.floor}`);
      }
      for (let i = 0; i < count; i++) spots.push(new ParkingSpot(plan.floor, number++, size));
    }
  }

  if (spots.length === 0) throw new Error('A parking lot needs at least one spot');
  return spots;
}

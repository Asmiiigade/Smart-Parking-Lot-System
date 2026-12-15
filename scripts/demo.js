/**
 * Console walkthrough of a typical day at the lot, using a simulated clock.
 * Run with: npm run demo
 */
import { AVAILABILITY_CHANGED } from '../src/availability/AvailabilityTracker.js';
import { RateCard } from '../src/fee/RateCard.js';
import { buildLayout } from '../src/services/parkingLotLayout.js';
import { ParkingLotService } from '../src/services/ParkingLotService.js';
import { SimulatedClock } from '../src/utils/clock.js';

const clock = new SimulatedClock(new Date('2026-12-15T08:00:00Z'));
const lot = ParkingLotService.create({
  spots: buildLayout([
    { floor: 0, small: 2, medium: 3, large: 1 },
    { floor: 1, small: 2, medium: 3, large: 0 },
  ]),
  rateCard: RateCard.standard(),
  clock,
});

lot.availability.on(AVAILABILITY_CHANGED, (e) =>
  console.log(
    `  [board] ${e.spotId} ${e.available ? 'freed' : 'taken'} -> floor ${e.floor} has ${e.freeOnFloor} free ${e.size}, lot has ${e.freeInLot}`,
  ),
);

const printReceipt = (r) =>
  console.log(
    `Receipt ${r.ticketId} | ${r.vehicleType.padEnd(10)} ${r.licensePlate} | spot ${r.spot.id} | ${r.durationMinutes} min | fee ${r.fee.amount} ${r.fee.currency}`,
  );

console.log('Initial availability:', JSON.stringify(lot.availability.snapshot().floors));

const car = await lot.checkIn({ licensePlate: 'MH12AB1234', vehicleType: 'CAR' });
const bike = await lot.checkIn({ licensePlate: 'MH12XY0001', vehicleType: 'MOTORCYCLE' });
const bus = await lot.checkIn({ licensePlate: 'MH14BUS999', vehicleType: 'BUS' });
for (const t of [car, bike, bus]) console.log(`Issued ${t.ticketId}: ${t.vehicleType} ${t.licensePlate} -> ${t.spot.id}`);

try {
  await lot.checkIn({ licensePlate: 'MH14BUS777', vehicleType: 'BUS' });
} catch (err) {
  console.log(`Rejected: ${err.message}`);
}

clock.advance({ minutes: 5 });
printReceipt(await lot.checkOut({ ticketId: bike.ticketId }));

clock.advance({ hours: 2, minutes: 20 });
printReceipt(await lot.checkOut({ ticketId: car.ticketId }));

clock.advance({ hours: 26 });
printReceipt(await lot.checkOut({ licensePlate: 'mh14bus999' }));

console.log('Final availability:', JSON.stringify(lot.availability.snapshot().floors));

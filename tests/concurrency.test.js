import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { car, createLot, SlowTicketRepository } from './helpers.js';

const fulfilled = (results) => results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
const rejectedCodes = (results) => results.filter((r) => r.status === 'rejected').map((r) => r.reason.code);

describe('Concurrency (simulated DB latency)', () => {
  it('500 simultaneous check-ins for 50 spots: exactly 50 succeed, no spot assigned twice', async () => {
    const { service } = createLot(
      [
        { floor: 0, medium: 25 },
        { floor: 1, medium: 25 },
      ],
      { ticketRepository: new SlowTicketRepository() },
    );

    const results = await Promise.allSettled(
      Array.from({ length: 500 }, (_, i) => service.checkIn(car(`CAR${i}`))),
    );
    const tickets = fulfilled(results);

    assert.equal(tickets.length, 50);
    assert.equal(new Set(tickets.map((t) => t.spot.id)).size, 50);
    assert.ok(rejectedCodes(results).every((c) => c === 'PARKING_FULL'));
    assert.equal(service.availability.totalFreeSpots(), 0);
  });

  it('same plate at 20 gates at once: exactly one ticket, no leaked spots', async () => {
    const { service } = createLot([{ floor: 0, medium: 20 }], { ticketRepository: new SlowTicketRepository() });

    const results = await Promise.allSettled(Array.from({ length: 20 }, () => service.checkIn(car('SAME-PLATE'))));

    assert.equal(fulfilled(results).length, 1);
    assert.ok(rejectedCodes(results).every((c) => c === 'VEHICLE_ALREADY_PARKED'));
    assert.equal(service.availability.freeSpots('MEDIUM'), 19);
  });

  it('same ticket at 20 exits at once: exactly one receipt, spot freed once', async () => {
    const { service } = createLot([{ floor: 0, medium: 1 }], { ticketRepository: new SlowTicketRepository() });
    const t = await service.checkIn(car('C1'));

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => service.checkOut({ ticketId: t.ticketId })),
    );

    assert.equal(fulfilled(results).length, 1);
    assert.ok(rejectedCodes(results).every((c) => c === 'TICKET_ALREADY_CLOSED'));
    assert.equal(service.availability.freeSpots('MEDIUM'), 1);
  });

  it('heavy mixed churn leaves every spot free and every counter at capacity', async () => {
    const { service, spots } = createLot(
      [
        { floor: 0, small: 5, medium: 10, large: 2 },
        { floor: 1, small: 5, medium: 10, large: 2 },
      ],
      { ticketRepository: new SlowTicketRepository() },
    );
    const types = ['MOTORCYCLE', 'CAR', 'BUS'];
    let cycles = 0;

    const gate = async (gateId) => {
      for (let r = 0; r < 40; r++) {
        try {
          const t = await service.checkIn({ licensePlate: `G${gateId}-${r}`, vehicleType: types[(gateId + r) % 3] });
          await service.checkOut({ ticketId: t.ticketId });
          cycles++;
        } catch (err) {
          if (err.code !== 'PARKING_FULL') throw err;
        }
      }
    };
    await Promise.all(Array.from({ length: 40 }, (_, g) => gate(g)));

    assert.ok(cycles > 0);
    assert.equal(service.availability.totalFreeSpots(), spots.length);
    assert.ok(spots.every((s) => s.isAvailable));
    assert.equal((await service.listActiveTickets()).length, 0);
  });
});

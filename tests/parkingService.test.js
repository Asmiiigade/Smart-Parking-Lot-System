import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AVAILABILITY_CHANGED } from '../src/availability/AvailabilityTracker.js';
import {
  TicketAlreadyClosedError,
  TicketNotFoundError,
  ValidationError,
  VehicleAlreadyParkedError,
} from '../src/errors/index.js';
import { car, createLot } from './helpers.js';

describe('Check-in and check-out', () => {
  it('records entry and exit times and returns a receipt with the fee', async () => {
    const { service, clock } = createLot([{ floor: 0, medium: 2 }]);
    const ticket = await service.checkIn(car('MH12AB1234'));
    assert.equal(ticket.status, 'ACTIVE');
    assert.equal(ticket.entryTime, '2026-12-15T08:00:00.000Z');

    clock.advance({ hours: 2, minutes: 20 });
    const receipt = await service.checkOut({ ticketId: ticket.ticketId });
    assert.equal(receipt.status, 'CLOSED');
    assert.equal(receipt.exitTime, '2026-12-15T10:20:00.000Z');
    assert.equal(receipt.durationMinutes, 140);
    assert.deepEqual(receipt.fee, { amount: '150.00', currency: 'INR' });
  });

  it('checks out by licence plate (normalised)', async () => {
    const { service } = createLot([{ floor: 0, medium: 1 }]);
    await service.checkIn(car('MH12AB1234'));
    const receipt = await service.checkOut({ licensePlate: ' mh12 ab1234 ' });
    assert.equal(receipt.licensePlate, 'MH12AB1234');
  });

  it('rejects a vehicle that is already parked', async () => {
    const { service } = createLot([{ floor: 0, medium: 3 }]);
    await service.checkIn(car('MH12AB1234'));
    await assert.rejects(service.checkIn(car('mh12ab1234')), VehicleAlreadyParkedError);
    assert.equal(service.availability.freeSpots('MEDIUM'), 2);
  });

  it('rejects a second check-out of the same ticket', async () => {
    const { service } = createLot([{ floor: 0, medium: 1 }]);
    const t = await service.checkIn(car('C1'));
    await service.checkOut({ ticketId: t.ticketId });
    await assert.rejects(service.checkOut({ ticketId: t.ticketId }), TicketAlreadyClosedError);
    assert.equal(service.availability.freeSpots('MEDIUM'), 1);
  });

  it('rejects unknown tickets and plates', async () => {
    const { service } = createLot([{ floor: 0, medium: 1 }]);
    await assert.rejects(service.checkOut({ ticketId: 'TKT-999999' }), TicketNotFoundError);
    await assert.rejects(service.checkOut({ licensePlate: 'XX00' }), TicketNotFoundError);
    await assert.rejects(service.checkOut({}), ValidationError);
  });

  it('validates vehicle input', async () => {
    const { service } = createLot([{ floor: 0, medium: 1 }]);
    await assert.rejects(service.checkIn({ licensePlate: 'AB12', vehicleType: 'TRUCK' }), ValidationError);
    await assert.rejects(service.checkIn({ licensePlate: '', vehicleType: 'CAR' }), ValidationError);
    await assert.rejects(service.checkIn({ vehicleType: 'CAR' }), ValidationError);
  });

  it('returns an estimated fee for an active ticket', async () => {
    const { service, clock } = createLot([{ floor: 0, medium: 1 }]);
    const t = await service.checkIn(car('C1'));
    clock.advance({ hours: 3 });
    const view = await service.getTicket(t.ticketId);
    assert.equal(view.status, 'ACTIVE');
    assert.deepEqual(view.estimatedFee, { amount: '150.00', currency: 'INR' });
  });
});

describe('Real-time availability', () => {
  it('updates counters and emits events on every change', async () => {
    const { service } = createLot([
      { floor: 0, small: 1, medium: 2 },
      { floor: 1, medium: 1 },
    ]);
    const events = [];
    service.availability.on(AVAILABILITY_CHANGED, (e) => events.push(e));

    assert.equal(service.availability.freeSpots('MEDIUM'), 3);
    const t = await service.checkIn(car('C1'));
    assert.equal(service.availability.freeSpots('MEDIUM', 0), 1);
    assert.equal(service.availability.freeSpots('MEDIUM'), 2);

    await service.checkOut({ ticketId: t.ticketId });
    assert.equal(service.availability.freeSpots('MEDIUM'), 3);
    assert.deepEqual(
      events.map((e) => [e.spotId, e.available, e.freeInLot]),
      [
        ['F0-M-002', false, 2],
        ['F0-M-002', true, 3],
      ],
    );
  });

  it('a failing listener does not break check-in', async () => {
    const { service } = createLot([{ floor: 0, medium: 1 }]);
    service.availability.on(AVAILABILITY_CHANGED, () => {
      throw new Error('display offline');
    });
    const original = console.error;
    console.error = () => {};
    try {
      const t = await service.checkIn(car('C1'));
      assert.equal(t.status, 'ACTIVE');
    } finally {
      console.error = original;
    }
  });
});

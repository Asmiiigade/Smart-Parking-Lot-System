import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MinHeap } from '../src/allocation/MinHeap.js';
import { ParkingFullError } from '../src/errors/index.js';
import { bus, car, createLot, moto } from './helpers.js';

describe('MinHeap', () => {
  it('pops items in ascending order', () => {
    const heap = new MinHeap((a, b) => a - b);
    const values = [9, 3, 7, 1, 8, 2, 6, 4, 5, 0];
    values.forEach((v) => heap.push(v));
    const out = [];
    while (heap.size) out.push(heap.pop());
    assert.deepEqual(out, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.equal(heap.pop(), undefined);
  });
});

describe('Spot allocation', () => {
  it('assigns the smallest compatible spot size (best fit)', async () => {
    const { service } = createLot([{ floor: 0, small: 1, medium: 1, large: 1 }]);
    assert.equal((await service.checkIn(moto('M1'))).spot.size, 'SMALL');
    assert.equal((await service.checkIn(car('C1'))).spot.size, 'MEDIUM');
    assert.equal((await service.checkIn(bus('B1'))).spot.size, 'LARGE');
  });

  it('assigns the lowest floor and lowest spot number first', async () => {
    const { service } = createLot([
      { floor: 2, medium: 2 },
      { floor: 0, medium: 2 },
    ]);
    assert.equal((await service.checkIn(car('C1'))).spot.id, 'F0-M-001');
    assert.equal((await service.checkIn(car('C2'))).spot.id, 'F0-M-002');
    assert.equal((await service.checkIn(car('C3'))).spot.id, 'F2-M-001');
  });

  it('upsizes to a larger spot when the best-fit pool is full', async () => {
    const { service } = createLot([{ floor: 0, small: 1, large: 1 }]);
    assert.equal((await service.checkIn(moto('M1'))).spot.size, 'SMALL');
    assert.equal((await service.checkIn(moto('M2'))).spot.size, 'LARGE');
    await assert.rejects(service.checkIn(moto('M3')), ParkingFullError);
  });

  it('does not upsize when upsizing is disabled', async () => {
    const { service } = createLot([{ floor: 0, small: 1, large: 1 }], { allowUpsizing: false });
    await service.checkIn(moto('M1'));
    await assert.rejects(service.checkIn(moto('M2')), ParkingFullError);
  });

  it('never puts a larger vehicle into a smaller spot', async () => {
    const { service } = createLot([{ floor: 0, small: 5, medium: 5 }]);
    await assert.rejects(service.checkIn(bus('B1')), ParkingFullError);
    assert.equal(service.availability.totalFreeSpots(), 10);
  });

  it('reuses a spot after the vehicle leaves', async () => {
    const { service } = createLot([{ floor: 0, medium: 1 }]);
    const first = await service.checkIn(car('C1'));
    await assert.rejects(service.checkIn(car('C2')), ParkingFullError);
    await service.checkOut({ ticketId: first.ticketId });
    assert.equal((await service.checkIn(car('C2'))).spot.id, first.spot.id);
  });
});

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { createLot } from './helpers.js';

describe('REST API', () => {
  let server;
  let baseUrl;
  let clock;

  before(async () => {
    const lot = createLot([
      { floor: 0, small: 2, medium: 20, large: 1 },
      { floor: 1, medium: 10 },
    ]);
    clock = lot.clock;
    server = createApp(lot.service).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => new Promise((resolve) => server.close(resolve)));

  const post = (path, body) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  it('GET /health', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'UP' });
  });

  it('full flow: check-in -> ticket lookup -> check-out', async () => {
    let res = await post('/api/v1/parking/check-in', { licensePlate: 'KA01AB0001', vehicleType: 'car' });
    assert.equal(res.status, 201);
    const ticket = await res.json();
    assert.equal(ticket.spot.size, 'MEDIUM');

    clock.advance({ hours: 1, minutes: 30 });
    res = await fetch(`${baseUrl}/api/v1/parking/tickets/${ticket.ticketId}`);
    assert.equal((await res.json()).estimatedFee.amount, '100.00');

    res = await post('/api/v1/parking/check-out', { ticketId: ticket.ticketId });
    assert.equal(res.status, 200);
    const receipt = await res.json();
    assert.equal(receipt.durationMinutes, 90);
    assert.equal(receipt.fee.amount, '100.00');
  });

  it('maps business errors to HTTP status codes', async () => {
    await post('/api/v1/parking/check-in', { licensePlate: 'KA01BUS01', vehicleType: 'BUS' });

    let res = await post('/api/v1/parking/check-in', { licensePlate: 'KA01BUS02', vehicleType: 'BUS' });
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error.code, 'PARKING_FULL');

    res = await post('/api/v1/parking/check-in', { licensePlate: 'KA01BUS01', vehicleType: 'BUS' });
    assert.equal((await res.json()).error.code, 'VEHICLE_ALREADY_PARKED');

    res = await post('/api/v1/parking/check-in', { licensePlate: 'KA01', vehicleType: 'TRUCK' });
    assert.equal(res.status, 400);

    res = await post('/api/v1/parking/check-in', '{bad json');
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'INVALID_JSON');

    res = await post('/api/v1/parking/check-out', { ticketId: 'TKT-404404' });
    assert.equal(res.status, 404);

    res = await fetch(`${baseUrl}/api/v1/unknown`);
    assert.equal(res.status, 404);
  });

  it('GET /api/v1/availability returns counts per floor', async () => {
    const res = await fetch(`${baseUrl}/api/v1/availability`);
    const body = await res.json();
    assert.deepEqual(body.capacity, { SMALL: 2, MEDIUM: 30, LARGE: 1 });
    assert.equal(body.floors.length, 2);
  });

  it('100 concurrent HTTP check-ins for the remaining medium spots never double-assign', async () => {
    const before = (await (await fetch(`${baseUrl}/api/v1/availability`)).json()).free.MEDIUM;
    const responses = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        post('/api/v1/parking/check-in', { licensePlate: `HTTP${i}`, vehicleType: 'CAR' }).then(async (r) => ({
          status: r.status,
          body: await r.json(),
        })),
      ),
    );
    const ok = responses.filter((r) => r.status === 201);
    // Cars may also upsize into a free LARGE spot (none free here: the bus holds it).
    assert.equal(ok.length, before);
    assert.equal(new Set(ok.map((r) => r.body.spot.id)).size, ok.length);
  });

  it('GET /api/v1/availability/stream pushes live events', async () => {
    const controller = new AbortController();
    const res = await fetch(`${baseUrl}/api/v1/availability/stream`, { signal: controller.signal });
    assert.equal(res.headers.get('content-type'), 'text/event-stream');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const readUntil = async (text) => {
      while (!buffer.includes(text)) {
        const { value } = await reader.read();
        buffer += decoder.decode(value);
      }
    };

    await readUntil('event: snapshot');
    await post('/api/v1/parking/check-in', { licensePlate: 'SSE001', vehicleType: 'MOTORCYCLE' });
    await readUntil('event: availability');
    assert.match(buffer, /"spotId":"F0-S-001"/);
    controller.abort();
  });
});

import { RateCard } from '../src/fee/RateCard.js';
import { InMemoryTicketRepository } from '../src/repositories/InMemoryTicketRepository.js';
import { buildLayout } from '../src/services/parkingLotLayout.js';
import { ParkingLotService } from '../src/services/ParkingLotService.js';
import { SimulatedClock } from '../src/utils/clock.js';

export const T0 = new Date('2026-12-15T08:00:00Z');

export function createLot(floors, { clock = new SimulatedClock(T0), ticketRepository, allowUpsizing } = {}) {
  const spots = buildLayout(floors);
  const service = ParkingLotService.create({ spots, rateCard: RateCard.standard(), clock, ticketRepository, allowUpsizing });
  return { service, spots, clock };
}

/**
 * Repository that waits a random 0-3 ms before every call, imitating database
 * latency so that concurrent requests genuinely interleave between awaits.
 */
export class SlowTicketRepository extends InMemoryTicketRepository {
  static #delay() {
    return new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 4)));
  }

  async saveIfVehicleNotParked(ticket) {
    await SlowTicketRepository.#delay();
    return super.saveIfVehicleNotParked(ticket);
  }

  async findById(id) {
    await SlowTicketRepository.#delay();
    return super.findById(id);
  }

  async findActiveByLicensePlate(plate) {
    await SlowTicketRepository.#delay();
    return super.findActiveByLicensePlate(plate);
  }

  async markClosed(ticket) {
    await SlowTicketRepository.#delay();
    return super.markClosed(ticket);
  }
}

export const car = (licensePlate) => ({ licensePlate, vehicleType: 'CAR' });
export const moto = (licensePlate) => ({ licensePlate, vehicleType: 'MOTORCYCLE' });
export const bus = (licensePlate) => ({ licensePlate, vehicleType: 'BUS' });

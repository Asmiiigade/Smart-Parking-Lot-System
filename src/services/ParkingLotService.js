import { BestFitAllocationStrategy } from '../allocation/BestFitAllocationStrategy.js';
import { AvailabilityTracker } from '../availability/AvailabilityTracker.js';
import {
  ParkingFullError,
  TicketAlreadyClosedError,
  TicketNotFoundError,
  ValidationError,
  VehicleAlreadyParkedError,
} from '../errors/index.js';
import { DurationBasedFeeCalculator } from '../fee/DurationBasedFeeCalculator.js';
import { formatMinor } from '../fee/RateCard.js';
import { ParkingTicket } from '../models/ParkingTicket.js';
import { normalizePlate, Vehicle } from '../models/Vehicle.js';
import { InMemoryTicketRepository } from '../repositories/InMemoryTicketRepository.js';
import { systemClock } from '../utils/clock.js';

/**
 * Facade used by entry gates, exit gates and the REST API. Coordinates
 * allocation, ticketing, fee calculation and availability updates.
 *
 * Concurrency model: every state change that must be atomic (taking a spot,
 * registering the plate, closing the ticket) is a synchronous check-and-set,
 * so it cannot interleave with another request even though the surrounding
 * flow is async. Where a later step fails, earlier steps are compensated.
 */
export class ParkingLotService {
  #allocation;
  #feeCalculator;
  #repository;
  #availability;
  #clock;
  #ticketSequence = 0;

  constructor({ allocationStrategy, feeCalculator, ticketRepository, availabilityTracker, clock = systemClock }) {
    this.#allocation = allocationStrategy;
    this.#feeCalculator = feeCalculator;
    this.#repository = ticketRepository;
    this.#availability = availabilityTracker;
    this.#clock = clock;
  }

  /** Wires the default components: best-fit allocation, in-memory storage. */
  static create({ spots, rateCard, clock = systemClock, allowUpsizing = true, ticketRepository }) {
    return new ParkingLotService({
      allocationStrategy: new BestFitAllocationStrategy(spots, { allowUpsizing }),
      feeCalculator: new DurationBasedFeeCalculator(rateCard),
      ticketRepository: ticketRepository ?? new InMemoryTicketRepository(),
      availabilityTracker: new AvailabilityTracker(spots, clock),
      clock,
    });
  }

  get availability() {
    return this.#availability;
  }

  /**
   * Entry gate: assigns a spot, records the entry time and issues a ticket.
   * @param {{licensePlate: string, vehicleType: string}} input
   */
  async checkIn({ licensePlate, vehicleType } = {}) {
    const vehicle = new Vehicle(licensePlate, vehicleType);

    // Fast rejection so a duplicate entry does not touch the spot pools.
    if (await this.#repository.findActiveByLicensePlate(vehicle.licensePlate)) {
      throw new VehicleAlreadyParkedError(vehicle.licensePlate);
    }

    const spot = this.#allocation.allocate(vehicle); // atomic claim
    if (!spot) throw new ParkingFullError(vehicle.type);

    const ticket = new ParkingTicket({
      id: this.#nextTicketId(),
      vehicle,
      spot,
      entryTime: this.#clock.now(),
    });

    let saved;
    try {
      // Authoritative duplicate check: two gates racing with the same plate.
      saved = await this.#repository.saveIfVehicleNotParked(ticket);
    } catch (err) {
      this.#allocation.release(spot, vehicle);
      throw err;
    }
    if (!saved) {
      this.#allocation.release(spot, vehicle);
      throw new VehicleAlreadyParkedError(vehicle.licensePlate);
    }

    this.#availability.spotOccupied(spot);
    return this.#toTicketView(ticket);
  }

  /**
   * Exit gate: records the exit time, calculates the fee and frees the spot.
   * Accepts either a ticket id or a licence plate (ANPR camera / lost ticket).
   * @param {{ticketId?: string, licensePlate?: string}} input
   */
  async checkOut({ ticketId, licensePlate } = {}) {
    const ticket = await this.#findTicketForExit({ ticketId, licensePlate });

    const exitTime = this.#clock.now();
    const feeMinor = this.#feeCalculator.calculate(ticket.vehicle.type, ticket.entryTime, exitTime);

    // Exactly one concurrent caller wins; the rest see a closed ticket.
    if (!ticket.close(exitTime, feeMinor)) throw new TicketAlreadyClosedError(ticket.id);

    await this.#repository.markClosed(ticket);
    this.#allocation.release(ticket.spot, ticket.vehicle);
    this.#availability.spotReleased(ticket.spot);
    return this.#toReceipt(ticket);
  }

  /** Ticket details, including the fee payable if the vehicle left now. */
  async getTicket(ticketId) {
    const ticket = await this.#repository.findById(ticketId);
    if (!ticket) throw new TicketNotFoundError(ticketId);
    if (ticket.exitTime) return this.#toReceipt(ticket);

    const now = this.#clock.now();
    const feeMinor = this.#feeCalculator.calculate(ticket.vehicle.type, ticket.entryTime, now);
    return {
      ...this.#toTicketView(ticket),
      durationMinutes: minutesBetween(ticket.entryTime, now),
      estimatedFee: this.#money(feeMinor),
    };
  }

  async listActiveTickets() {
    const tickets = await this.#repository.findAllActive();
    return tickets.map((t) => this.#toTicketView(t));
  }

  async #findTicketForExit({ ticketId, licensePlate }) {
    if (ticketId) {
      const ticket = await this.#repository.findById(String(ticketId));
      if (!ticket) throw new TicketNotFoundError(ticketId);
      return ticket;
    }
    if (licensePlate) {
      const plate = normalizePlate(licensePlate);
      const ticket = await this.#repository.findActiveByLicensePlate(plate);
      if (!ticket) throw new TicketNotFoundError(plate);
      return ticket;
    }
    throw new ValidationError('Either ticketId or licensePlate is required');
  }

  #nextTicketId() {
    // With PostgreSQL this is the parking_ticket identity column.
    this.#ticketSequence += 1;
    return `TKT-${String(this.#ticketSequence).padStart(6, '0')}`;
  }

  #money(minor) {
    return { amount: formatMinor(minor), currency: this.#feeCalculator.currency };
  }

  #toTicketView(ticket) {
    return {
      ticketId: ticket.id,
      licensePlate: ticket.vehicle.licensePlate,
      vehicleType: ticket.vehicle.type,
      spot: { id: ticket.spot.id, floor: ticket.spot.floor, number: ticket.spot.number, size: ticket.spot.size },
      entryTime: ticket.entryTime.toISOString(),
      status: ticket.status,
    };
  }

  #toReceipt(ticket) {
    return {
      ...this.#toTicketView(ticket),
      exitTime: ticket.exitTime.toISOString(),
      durationMinutes: minutesBetween(ticket.entryTime, ticket.exitTime),
      fee: this.#money(ticket.feeMinor),
    };
  }
}

function minutesBetween(from, to) {
  return Math.floor((to.getTime() - from.getTime()) / 60_000);
}

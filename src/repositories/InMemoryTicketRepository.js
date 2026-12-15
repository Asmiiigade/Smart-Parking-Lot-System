import { TicketStatus } from '../models/enums.js';

/**
 * In-memory ticket store. Methods are async so the service is written exactly
 * as it would be against a database; a PostgreSQL implementation with the same
 * method names can be dropped in (see db/schema.sql).
 *
 * Each method body is synchronous, so check-and-set operations such as
 * saveIfVehicleNotParked() are atomic within the Node.js process
 * (DB equivalent: partial unique index on active tickets).
 */
export class InMemoryTicketRepository {
  /** @type {Map<string, import('../models/ParkingTicket.js').ParkingTicket>} */
  #ticketsById = new Map();
  /** @type {Map<string, import('../models/ParkingTicket.js').ParkingTicket>} */
  #activeByPlate = new Map();

  /** @returns {Promise<boolean>} false if the vehicle already has an active ticket */
  async saveIfVehicleNotParked(ticket) {
    const plate = ticket.vehicle.licensePlate;
    if (this.#activeByPlate.has(plate)) return false;
    this.#activeByPlate.set(plate, ticket);
    this.#ticketsById.set(ticket.id, ticket);
    return true;
  }

  async findById(ticketId) {
    return this.#ticketsById.get(ticketId) ?? null;
  }

  async findActiveByLicensePlate(licensePlate) {
    return this.#activeByPlate.get(licensePlate) ?? null;
  }

  async markClosed(ticket) {
    if (ticket.status !== TicketStatus.CLOSED) throw new Error(`Ticket ${ticket.id} is not closed`);
    if (this.#activeByPlate.get(ticket.vehicle.licensePlate) === ticket) {
      this.#activeByPlate.delete(ticket.vehicle.licensePlate);
    }
  }

  async findAllActive() {
    return [...this.#activeByPlate.values()];
  }
}

/**
 * Business errors. Each carries a stable machine-readable code and the HTTP
 * status the API layer should answer with.
 */
export class ParkingError extends Error {
  constructor(message, code, httpStatus) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export class ValidationError extends ParkingError {
  constructor(message) {
    super(message, 'VALIDATION_ERROR', 400);
  }
}

export class ParkingFullError extends ParkingError {
  constructor(vehicleType) {
    super(`No free spot available for vehicle type ${vehicleType}`, 'PARKING_FULL', 409);
  }
}

export class VehicleAlreadyParkedError extends ParkingError {
  constructor(licensePlate) {
    super(`Vehicle ${licensePlate} is already parked`, 'VEHICLE_ALREADY_PARKED', 409);
  }
}

export class TicketNotFoundError extends ParkingError {
  constructor(reference) {
    super(`No ticket found for ${reference}`, 'TICKET_NOT_FOUND', 404);
  }
}

export class TicketAlreadyClosedError extends ParkingError {
  constructor(ticketId) {
    super(`Ticket ${ticketId} is already checked out`, 'TICKET_ALREADY_CLOSED', 409);
  }
}

import { ValidationError } from '../errors/index.js';
import { isVehicleType } from './enums.js';

const PLATE_PATTERN = /^[A-Z0-9-]{2,15}$/;

/**
 * Normalises a licence plate so that " mh12 ab 1234" and "MH12AB1234" are the
 * same vehicle: trimmed, upper-cased, inner spaces removed.
 */
export function normalizePlate(licensePlate) {
  if (typeof licensePlate !== 'string') {
    throw new ValidationError('licensePlate must be a string');
  }
  const plate = licensePlate.replace(/\s+/g, '').toUpperCase();
  if (!PLATE_PATTERN.test(plate)) {
    throw new ValidationError('licensePlate must be 2-15 characters: letters, digits or "-"');
  }
  return plate;
}

export class Vehicle {
  /**
   * @param {string} licensePlate
   * @param {string} type one of VehicleType
   */
  constructor(licensePlate, type) {
    const normalizedType = typeof type === 'string' ? type.trim().toUpperCase() : type;
    if (!isVehicleType(normalizedType)) {
      throw new ValidationError('vehicleType must be one of MOTORCYCLE, CAR, BUS');
    }
    this.licensePlate = normalizePlate(licensePlate);
    this.type = normalizedType;
    Object.freeze(this);
  }
}

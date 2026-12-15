/**
 * Physical size of a parking spot, ordered smallest to largest.
 * The rank is used by the allocation strategy for best-fit ordering.
 */
export const SpotSize = Object.freeze({
  SMALL: 'SMALL',
  MEDIUM: 'MEDIUM',
  LARGE: 'LARGE',
});

export const SPOT_SIZE_ORDER = Object.freeze([SpotSize.SMALL, SpotSize.MEDIUM, SpotSize.LARGE]);

export const VehicleType = Object.freeze({
  MOTORCYCLE: 'MOTORCYCLE',
  CAR: 'CAR',
  BUS: 'BUS',
});

/** Smallest spot size each vehicle type physically fits into. */
const MINIMUM_SPOT_SIZE = Object.freeze({
  [VehicleType.MOTORCYCLE]: SpotSize.SMALL,
  [VehicleType.CAR]: SpotSize.MEDIUM,
  [VehicleType.BUS]: SpotSize.LARGE,
});

export const TicketStatus = Object.freeze({
  ACTIVE: 'ACTIVE',
  CLOSED: 'CLOSED',
});

export function isVehicleType(value) {
  return Object.hasOwn(VehicleType, value);
}

export function minimumSpotSize(vehicleType) {
  return MINIMUM_SPOT_SIZE[vehicleType];
}

/**
 * Spot sizes a vehicle can occupy, best fit first.
 * MOTORCYCLE -> [SMALL, MEDIUM, LARGE], CAR -> [MEDIUM, LARGE], BUS -> [LARGE]
 */
export function compatibleSpotSizes(vehicleType) {
  const start = SPOT_SIZE_ORDER.indexOf(MINIMUM_SPOT_SIZE[vehicleType]);
  return SPOT_SIZE_ORDER.slice(start);
}

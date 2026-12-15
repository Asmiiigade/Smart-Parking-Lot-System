import { Router } from 'express';
import { createAvailabilityController } from '../controllers/availabilityController.js';
import { createParkingController } from '../controllers/parkingController.js';

/**
 * @param {import('../services/ParkingLotService.js').ParkingLotService} service
 */
export function createRouter(service) {
  const router = Router();
  const parking = createParkingController(service);
  const availability = createAvailabilityController(service.availability);

  router.post('/parking/check-in', parking.checkIn);
  router.post('/parking/check-out', parking.checkOut);
  router.get('/parking/tickets', parking.listActive);
  router.get('/parking/tickets/:ticketId', parking.getTicket);

  router.get('/availability', availability.snapshot);
  router.get('/availability/stream', availability.stream);

  return router;
}

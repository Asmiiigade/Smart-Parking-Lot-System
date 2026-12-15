/**
 * HTTP handlers. They only translate between HTTP and the service; all
 * business rules live in ParkingLotService. Express 5 forwards rejected
 * promises to the error handler, so no try/catch is needed here.
 *
 * @param {import('../services/ParkingLotService.js').ParkingLotService} service
 */
export function createParkingController(service) {
  return {
    async checkIn(req, res) {
      const { licensePlate, vehicleType } = req.body ?? {};
      const ticket = await service.checkIn({ licensePlate, vehicleType });
      res.status(201).json(ticket);
    },

    async checkOut(req, res) {
      const { ticketId, licensePlate } = req.body ?? {};
      const receipt = await service.checkOut({ ticketId, licensePlate });
      res.json(receipt);
    },

    async getTicket(req, res) {
      res.json(await service.getTicket(req.params.ticketId));
    },

    async listActive(req, res) {
      const tickets = await service.listActiveTickets();
      res.json({ count: tickets.length, tickets });
    },
  };
}

import express from 'express';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRouter } from './routes/index.js';

/**
 * Builds the Express application around a ParkingLotService instance.
 * Kept separate from server.js so tests can start it on a random port.
 *
 * @param {import('./services/ParkingLotService.js').ParkingLotService} service
 */
export function createApp(service) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  app.get('/health', (req, res) => res.json({ status: 'UP' }));
  app.use('/api/v1', createRouter(service));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

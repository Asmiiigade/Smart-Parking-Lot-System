import { createApp } from './app.js';
import { config } from './config/index.js';
import { buildLayout } from './services/parkingLotLayout.js';
import { ParkingLotService } from './services/ParkingLotService.js';

const spots = buildLayout(config.floors);
const service = ParkingLotService.create({
  spots,
  rateCard: config.rateCard,
  allowUpsizing: config.allowUpsizing,
});

const server = createApp(service).listen(config.port, () => {
  console.log(`Smart Parking Lot API listening on http://localhost:${config.port}`);
  console.log(`Spots: ${spots.length} across ${config.floors.length} floors`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

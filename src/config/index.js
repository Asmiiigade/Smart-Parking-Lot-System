import { RateCard } from '../fee/RateCard.js';

/**
 * Runtime configuration. Values can be overridden with environment variables;
 * the floor plan and tariff would normally be read from the database.
 */
export const config = Object.freeze({
  port: Number(process.env.PORT ?? 3000),
  allowUpsizing: process.env.ALLOW_UPSIZING !== 'false',

  // Default floor plan: 3 floors.
  floors: [
    { floor: 0, small: 10, medium: 30, large: 5 },
    { floor: 1, small: 10, medium: 40, large: 0 },
    { floor: 2, small: 20, medium: 40, large: 0 },
  ],

  rateCard: RateCard.standard(),
});

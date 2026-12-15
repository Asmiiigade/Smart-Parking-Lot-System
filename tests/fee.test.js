import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DurationBasedFeeCalculator } from '../src/fee/DurationBasedFeeCalculator.js';
import { formatMinor, RateCard } from '../src/fee/RateCard.js';
import { T0 } from './helpers.js';

const calculator = new DurationBasedFeeCalculator(RateCard.standard());
const MIN = 60_000;
const HOUR = 60 * MIN;

const fee = (type, durationMs) => formatMinor(calculator.calculate(type, T0, new Date(T0.getTime() + durationMs)));

describe('Fee calculation', () => {
  it('is free within the 10-minute grace period', () => {
    assert.equal(fee('CAR', 0), '0.00');
    assert.equal(fee('CAR', 10 * MIN), '0.00');
  });

  it('charges every started hour', () => {
    assert.equal(fee('CAR', 11 * MIN), '50.00');
    assert.equal(fee('CAR', 60 * MIN), '50.00');
    assert.equal(fee('CAR', 61 * MIN), '100.00');
    assert.equal(fee('CAR', HOUR + 1000), '100.00');
  });

  it('differs by vehicle type', () => {
    assert.equal(fee('MOTORCYCLE', 3 * HOUR), '60.00');
    assert.equal(fee('CAR', 3 * HOUR), '150.00');
    assert.equal(fee('BUS', 3 * HOUR), '300.00');
  });

  it('applies the daily cap', () => {
    assert.equal(fee('CAR', 15 * HOUR), '500.00');
    assert.equal(fee('CAR', 24 * HOUR), '500.00');
  });

  it('handles multi-day stays', () => {
    assert.equal(fee('CAR', 26 * HOUR), '600.00'); // 500 + 2 x 50
    assert.equal(fee('BUS', 72 * HOUR), '3000.00'); // 3 x 1000
  });

  it('rejects an exit before the entry', () => {
    assert.throws(() => calculator.calculate('CAR', T0, new Date(T0.getTime() - 1)));
  });
});

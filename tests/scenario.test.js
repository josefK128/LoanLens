import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSnapshot } from '../src/snapshot.js';
import { amortizingPayment, createScenario, projectScenario } from '../src/scenario.js';

test('scenario copies snapshot values and does not mutate its source', async () => {
  const snapshot = await loadSnapshot(new URL('../fixtures/aave-healthy.json', import.meta.url));
  const scenario = createScenario(snapshot, { annualAppreciationPercent: 25, years: 1 });
  scenario.startingValues.collateralValueUsd = 125000;
  assert.equal(snapshot.metrics.collateralValueUsd, 100000);
});

test('one-year appreciation scenario projects collateral, debt and equity', async () => {
  const snapshot = await loadSnapshot(new URL('../fixtures/aave-healthy.json', import.meta.url));
  const result = projectScenario(createScenario(snapshot, {
    annualAppreciationPercent: 25,
    years: 1
  }));
  assert.equal(result.projected.collateralValueUsd, 125000);
  assert.equal(result.projected.debtValueUsd, 42400);
  assert.equal(result.projected.equityUsd, 82600);
  assert.equal(result.projected.profitUsd, 22600);
});

test('zero-rate amortization is principal divided by months', () => {
  assert.equal(amortizingPayment(12000, 0, 12), 1000);
});

test('positive-rate amortization matches a known value', () => {
  const payment = amortizingPayment(40000, 6, 12);
  assert.ok(Math.abs(payment - 3442.66) < 0.01);
});

test('scenario applies payments and reports projected risk crossings', async () => {
  const snapshot = await loadSnapshot(new URL('../fixtures/aave-healthy.json', import.meta.url));
  const result = projectScenario(createScenario(snapshot, {
    annualAppreciationPercent: -50, annualBorrowRatePercent: 6, years: 2,
    monthlyPaymentUsd: 500, oneTimeDebtPaymentUsd: 2000
  }));
  assert.equal(result.timeline.length, 25);
  assert.ok(result.projected.debtValueUsd < 40000);
  assert.ok(result.projected.ltvPercent > snapshot.metrics.currentLtvPercent);
  assert.ok(result.projected.healthFactor < snapshot.metrics.healthFactor);
  assert.ok(result.projected.warningMonth !== null);
});

test('scenario rejects impossible loss rates and negative payments', async () => {
  const snapshot = await loadSnapshot(new URL('../fixtures/aave-healthy.json', import.meta.url));
  assert.throws(() => createScenario(snapshot, { annualAppreciationPercent: -101 }), /annualAppreciationPercent/);
  assert.throws(() => createScenario(snapshot, { monthlyPaymentUsd: -1 }), /monthlyPaymentUsd/);
});

test('total collateral loss remains JSON-safe and crosses liquidation', async () => {
  const snapshot = await loadSnapshot(new URL('../fixtures/aave-healthy.json', import.meta.url));
  const result = projectScenario(createScenario(snapshot, { annualAppreciationPercent: -100, years: 1 }));
  assert.equal(result.projected.ltvPercent, 1e9);
  assert.equal(result.projected.liquidationMonth, 1);
  assert.doesNotThrow(() => JSON.stringify(result));
});

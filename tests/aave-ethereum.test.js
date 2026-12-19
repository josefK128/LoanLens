import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAaveSnapshot, buildConfiguredAaveSnapshot } from '../src/aave-ethereum.js';
import { resolveCapability } from '../src/capabilities.js';

test('Aave adapter scales token, oracle, bps, ray, and account values', () => {
  const snapshot = buildAaveSnapshot({
    borrower: '0x1111111111111111111111111111111111111111',
    block: { number: 24_000_000, hash: `0x${'ab'.repeat(32)}`, timestamp: 1_800_000_000 },
    account: {
      totalCollateralBase: 300_000_000_000n,
      totalDebtBase: 120_000_000_000n,
      availableBorrowsBase: 105_000_000_000n,
      currentLiquidationThreshold: 8050n,
      ltv: 7500n,
      healthFactor: 2_012_500_000_000_000_000n
    },
    weth: {
      currentATokenBalance: 1_000_000_000_000_000_000n,
      currentStableDebt: 0n,
      currentVariableDebt: 0n,
      usageAsCollateralEnabled: true
    },
    usdc: {
      currentATokenBalance: 0n,
      currentStableDebt: 0n,
      currentVariableDebt: 1_200_000_000n,
      usageAsCollateralEnabled: false
    },
    wethConfig: { decimals: 18n, ltv: 8000n, liquidationThreshold: 8300n },
    usdcVariableBorrowRate: 50_000_000_000_000_000_000_000_000n,
    prices: { weth: 300_000_000_000n, usdc: 100_000_000n },
    baseCurrencyUnit: 100_000_000n
  });

  assert.equal(snapshot.assets.collateral[0].quantity, 1);
  assert.equal(snapshot.assets.collateral[0].priceUsd, 3000);
  assert.equal(snapshot.assets.debt[0].quantity, 1200);
  assert.equal(snapshot.metrics.collateralValueUsd, 3000);
  assert.equal(snapshot.metrics.debtValueUsd, 1200);
  assert.equal(snapshot.metrics.currentLtvPercent, 40);
  assert.equal(snapshot.metrics.healthFactor, 2.0125);
  assert.equal(snapshot.metrics.protocolMaxLtvPercent, 80);
  assert.equal(snapshot.metrics.liquidationThresholdPercent, 83);
  assert.equal(snapshot.metrics.annualBorrowRatePercent, 5);
});

test('generalized Aave adapter reads configured collateral and debt decimals', () => {
  const snapshot = buildConfiguredAaveSnapshot({
    capability: resolveCapability({ protocol: 'aave-v3', network: 'ethereum', collateral: 'WBTC', debt: 'USDC' }),
    borrower: '0x1111111111111111111111111111111111111111',
    block: { number: 24_000_001, hash: `0x${'cd'.repeat(32)}`, timestamp: 1_800_000_001 },
    account: {
      totalCollateralBase: 600_000_000_000n,
      totalDebtBase: 150_000_000_000n,
      availableBorrowsBase: 300_000_000_000n,
      currentLiquidationThreshold: 7800n,
      ltv: 7300n,
      healthFactor: 3_120_000_000_000_000_000n
    },
    collateralReserve: { currentATokenBalance: 5_000_000n, currentStableDebt: 0n, currentVariableDebt: 0n, usageAsCollateralEnabled: true },
    debtReserve: { currentATokenBalance: 0n, currentStableDebt: 0n, currentVariableDebt: 1_500_000_000n, usageAsCollateralEnabled: false },
    collateralConfig: { decimals: 8n, ltv: 7300n, liquidationThreshold: 7800n },
    debtConfig: { decimals: 6n },
    debtVariableBorrowRate: 40_000_000_000_000_000_000_000_000n,
    prices: { collateral: 12_000_000_000_000n, debt: 100_000_000n },
    baseCurrencyUnit: 100_000_000n
  });

  assert.equal(snapshot.assets.collateral[0].symbol, 'WBTC');
  assert.equal(snapshot.assets.collateral[0].quantity, 0.05);
  assert.equal(snapshot.assets.collateral[0].priceUsd, 120000);
  assert.equal(snapshot.assets.debt[0].symbol, 'USDC');
  assert.equal(snapshot.assets.debt[0].quantity, 1500);
  assert.equal(snapshot.protocolData.selectedPair, 'WBTC-USDC');
  assert.equal(snapshot.protocolData.selectedCollateralValueUsd, 6000);
});

test('Aave adapter rejects missing prices and malformed base currency units', () => {
  const input = {
    capability: {
      protocol: 'aave-v3', network: 'base', chainId: 8453,
      deployment: { pool: '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5' },
      collateralAsset: { symbol: 'WETH' }, debtAsset: { symbol: 'USDC' },
      pair: { id: 'WETH-USDC' }
    },
    borrower: '0x1111111111111111111111111111111111111111',
    block: { number: 1, hash: `0x${'ab'.repeat(32)}`, timestamp: 1_800_000_000 },
    account: { totalCollateralBase: 1n, totalDebtBase: 1n, availableBorrowsBase: 0n, healthFactor: 10n ** 18n, ltv: 8000n, currentLiquidationThreshold: 8500n },
    collateralReserve: { currentATokenBalance: 1n, currentStableDebt: 0n, currentVariableDebt: 0n, usageAsCollateralEnabled: true },
    debtReserve: { currentATokenBalance: 0n, currentStableDebt: 0n, currentVariableDebt: 1n, usageAsCollateralEnabled: false },
    collateralConfig: { decimals: 18n, ltv: 8000n, liquidationThreshold: 8500n },
    debtConfig: { decimals: 6n }, debtVariableBorrowRate: 0n,
    prices: { collateral: 0n, debt: 100_000_000n }, baseCurrencyUnit: 100_000_000n
  };
  assert.throws(() => buildConfiguredAaveSnapshot(input), /oracle prices must be positive/);
  assert.throws(() => buildConfiguredAaveSnapshot({
    ...input, prices: { collateral: 1n, debt: 1n }, baseCurrencyUnit: 12n
  }), /power of ten/);
});

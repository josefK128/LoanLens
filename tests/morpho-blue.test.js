import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accrueMorphoMarket, buildMorphoSnapshot, computeMorphoMarketId,
  toBorrowAssetsUp, validateMorphoMarketId, wTaylorCompounded
} from '../src/morpho-blue.js';

const params = {
  loanToken: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  collateralToken: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
  oracle: '0x1111111111111111111111111111111111111111',
  irm: '0x2222222222222222222222222222222222222222',
  lltv: 860_000_000_000_000_000n
};
const marketId = computeMorphoMarketId(params);

test('Morpho market ID is derived from the exact five market parameters', () => {
  assert.match(marketId, /^0x[0-9a-f]{64}$/);
  assert.equal(validateMorphoMarketId(marketId, params), marketId);
  assert.throws(() => validateMorphoMarketId(`0x${'00'.repeat(32)}`, params), /hash to/);
});

test('borrow share conversion uses virtual values and rounds debt upward', () => {
  assert.equal(toBorrowAssetsUp(500_000n, 2_000_000n, 1_000_000n), 500_001n);
  assert.equal(toBorrowAssetsUp(0n, 2_000_000n, 1_000_000n), 0n);
});

test('market accrual applies Morpho Taylor-compounded interest at the target timestamp', () => {
  const rate = 1_000_000_000n;
  const market = {
    totalSupplyAssets: 2_000_000_000n,
    totalSupplyShares: 2_000_000_000n,
    totalBorrowAssets: 1_000_000_000n,
    totalBorrowShares: 1_000_000_000n,
    lastUpdate: 1_800_000_000n,
    fee: 0n
  };
  const accrued = accrueMorphoMarket(market, rate, 1_800_086_400n);
  const expectedInterest = market.totalBorrowAssets * wTaylorCompounded(rate, 86_400n) / 10n ** 18n;
  assert.equal(accrued.interest, expectedInterest);
  assert.equal(accrued.totalBorrowAssets, market.totalBorrowAssets + expectedInterest);
  assert.equal(market.totalBorrowAssets, 1_000_000_000n);
});

test('builds a normalized, isolated Morpho snapshot from accrued market state', () => {
  const snapshot = buildMorphoSnapshot({
    deployment: {
      network: 'ethereum', chainId: 1,
      morpho: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb'
    },
    marketId,
    borrower: '0x3333333333333333333333333333333333333333',
    block: { number: 24_000_000, hash: `0x${'ab'.repeat(32)}`, timestamp: 1_800_086_400 },
    params,
    position: { supplyShares: 0n, borrowShares: 400_000_000n, collateral: 1_000_000_000_000_000_000n },
    market: {
      totalSupplyAssets: 2_000_000_000n,
      totalSupplyShares: 2_000_000_000n,
      totalBorrowAssets: 1_000_000_000n,
      totalBorrowShares: 1_000_000_000n,
      lastUpdate: 1_800_086_400n,
      fee: 0n
    },
    oraclePrice: 3_000n * 10n ** 24n,
    borrowRate: 1_000_000_000n,
    loanToken: { symbol: 'USDC', decimals: 6n, usdPriceSource: 'fixture' },
    collateralToken: { symbol: 'WETH', decimals: 18n },
    loanTokenUsdPrice: 1
  });

  assert.equal(snapshot.positionRef.marketId, marketId);
  assert.equal(snapshot.assets.collateral[0].quantity, 1);
  assert.equal(snapshot.metrics.collateralValueUsd, 3000);
  assert.ok(Math.abs(snapshot.metrics.debtValueUsd - 399.600401) < 0.000001);
  assert.ok(Math.abs(snapshot.metrics.currentLtvPercent - 13.32) < 0.01);
  assert.ok(snapshot.metrics.healthFactor > 6.45 && snapshot.metrics.healthFactor < 6.46);
  assert.equal(snapshot.metrics.liquidationThresholdPercent, 86);
  assert.equal(snapshot.protocolData.liquidatable, false);
});

test('rejects missing oracle prices instead of presenting a healthy position', () => {
  assert.throws(() => buildMorphoSnapshot({
    deployment: { network: 'ethereum', chainId: 1, morpho: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb' },
    marketId,
    borrower: '0x3333333333333333333333333333333333333333',
    block: { number: 24_000_000, hash: `0x${'ab'.repeat(32)}`, timestamp: 1_800_086_400 },
    params,
    position: { supplyShares: 0n, borrowShares: 1n, collateral: 1n },
    market: { totalSupplyAssets: 1n, totalSupplyShares: 1n, totalBorrowAssets: 1n, totalBorrowShares: 1n, lastUpdate: 1_800_086_400n, fee: 0n },
    oraclePrice: 0n,
    borrowRate: 0n,
    loanToken: { symbol: 'USDC', decimals: 6n },
    collateralToken: { symbol: 'WETH', decimals: 18n }
  }), /oracle price must be positive/);
});

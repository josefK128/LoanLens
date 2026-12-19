import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLivePosition } from '../src/live-monitor.js';

test('normalizes user-entered live position details', () => {
  assert.deepEqual(normalizeLivePosition({
    protocol: 'AAVE-V3',
    network: 'Ethereum',
    loan: '0x1111111111111111111111111111111111111111',
    collateral: 'weth',
    debt: 'usdc'
  }), {
    protocol: 'aave-v3',
    network: 'ethereum',
    loan: '0x1111111111111111111111111111111111111111',
    collateral: 'WETH',
    debt: 'USDC'
  });
});

test('normalizes an exact Morpho market position without requiring asset symbols', () => {
  const marketId = `0x${'ab'.repeat(32)}`;
  assert.deepEqual(normalizeLivePosition({
    protocol: 'morpho-blue',
    network: 'Base',
    loan: '0x1111111111111111111111111111111111111111',
    marketId,
    loanTokenUsdPrice: '1.02'
  }), {
    protocol: 'morpho-blue',
    network: 'base',
    loan: '0x1111111111111111111111111111111111111111',
    marketId,
    loanTokenUsdPrice: 1.02
  });
});

test('rejects malformed Morpho market IDs before making an RPC call', () => {
  assert.throws(() => normalizeLivePosition({
    protocol: 'morpho-blue', network: 'ethereum',
    loan: '0x1111111111111111111111111111111111111111', marketId: '0x1234'
  }), /32-byte hex/);
});

test('accepts each configured Ethereum Aave collateral with USDC debt', () => {
  for (const collateral of ['WETH', 'WBTC', 'cbBTC']) {
    const position = normalizeLivePosition({
      protocol: 'aave-v3',
      network: 'ethereum',
      loan: '0x1111111111111111111111111111111111111111',
      collateral,
      debt: 'USDC'
    });
    assert.equal(position.collateral, collateral);
  }
});

test('accepts only configured Base Aave collateral and debt pairs', () => {
  for (const collateral of ['WETH', 'cbBTC']) {
    const position = normalizeLivePosition({
      protocol: 'aave-v3', network: 'base', loan: '0x1111111111111111111111111111111111111111',
      collateral, debt: 'USDC'
    });
    assert.equal(position.network, 'base');
    assert.equal(position.collateral, collateral);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { listCapabilities, resolveCapability, validateCapabilityRegistry } from '../src/capabilities.js';

test('capability registry advertises Aave pairs and Morpho borrower discovery', () => {
  assert.equal(validateCapabilityRegistry(), true);
  assert.deepEqual(listCapabilities(), [{
    protocol: 'aave-v3',
    protocolLabel: 'Aave V3',
    network: 'ethereum',
    networkLabel: 'Ethereum',
    chainId: 1,
    discovery: null,
    pairs: [
      { id: 'WETH-USDC', collateral: 'WETH', debt: 'USDC' },
      { id: 'WBTC-USDC', collateral: 'WBTC', debt: 'USDC' },
      { id: 'cbBTC-USDC', collateral: 'cbBTC', debt: 'USDC' }
    ]
  }, {
    protocol: 'aave-v3', protocolLabel: 'Aave V3', network: 'base', networkLabel: 'Base',
    chainId: 8453, discovery: null, pairs: [
      { id: 'WETH-USDC', collateral: 'WETH', debt: 'USDC' },
      { id: 'cbBTC-USDC', collateral: 'cbBTC', debt: 'USDC' }
    ]
  }, {
    protocol: 'morpho-blue', protocolLabel: 'Morpho Blue', network: 'ethereum',
    networkLabel: 'Ethereum', chainId: 1, discovery: 'borrower', pairs: []
  }, {
    protocol: 'morpho-blue', protocolLabel: 'Morpho Blue', network: 'base',
    networkLabel: 'Base', chainId: 8453, discovery: 'borrower', pairs: []
  }]);
});

test('resolves symbols case-insensitively to canonical assets', () => {
  const capability = resolveCapability({ protocol: 'AAVE-V3', network: 'Ethereum', collateral: 'cbbtc', debt: 'usdc' });
  assert.equal(capability.pair.id, 'cbBTC-USDC');
  assert.equal(capability.collateralAsset.symbol, 'cbBTC');
  assert.equal(capability.chainId, 1);
});

test('rejects a known-asset combination that is not an admissible pair', () => {
  assert.throws(() => resolveCapability({
    protocol: 'aave-v3', network: 'ethereum', collateral: 'USDC', debt: 'WETH'
  }), /Unsupported Ethereum Aave V3 pair/);
});

test('resolves the verified Base Aave deployment and rejects unavailable WBTC', () => {
  const capability = resolveCapability({ protocol: 'aave-v3', network: 'base', collateral: 'cbBTC', debt: 'USDC' });
  assert.equal(capability.chainId, 8453);
  assert.equal(capability.deployment.pool, '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5');
  assert.equal(capability.collateralAsset.address, '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf');
  assert.throws(() => resolveCapability({
    protocol: 'aave-v3', network: 'base', collateral: 'WBTC', debt: 'USDC'
  }), /Unsupported collateral/);
});

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const MARKET_ID = /^0x[0-9a-fA-F]{64}$/;

function requireString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required`);
  return value;
}

export function validatePositionRef(positionRef) {
  if (!positionRef || typeof positionRef !== 'object') throw new Error('positionRef is required');
  requireString(positionRef.id, 'positionRef.id');
  requireString(positionRef.protocol, 'positionRef.protocol');
  requireString(positionRef.deployment, 'positionRef.deployment');

  if (!Number.isInteger(positionRef.chainId) || positionRef.chainId <= 0) {
    throw new Error('positionRef.chainId must be a positive integer');
  }
  if (!ADDRESS.test(positionRef.borrower)) {
    throw new Error('positionRef.borrower must be a 20-byte EVM address');
  }
  if (!['aave-v3', 'morpho-blue'].includes(positionRef.protocol)) {
    throw new Error(`Unsupported protocol: ${positionRef.protocol}`);
  }
  if (positionRef.protocol === 'morpho-blue' && !MARKET_ID.test(positionRef.marketId ?? '')) {
    throw new Error('Morpho Blue positions require a 32-byte marketId');
  }

  return positionRef;
}

import { fetchAaveSnapshot } from './aave-ethereum.js';
import { resolveCapability } from './capabilities.js';
import { fetchMorphoSnapshot, MORPHO_BLUE_DEPLOYMENTS } from './morpho-blue.js';

const MARKET_ID = /^0x[0-9a-fA-F]{64}$/;

function normalized(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required`);
  return value.trim();
}

export function normalizeLivePosition(input) {
  const protocol = normalized(input.protocol, '--protocol').toLowerCase();
  const network = normalized(input.network, '--network').toLowerCase();
  const loan = normalized(input.loan, '--loan');

  if (protocol === 'morpho-blue') {
    if (!MORPHO_BLUE_DEPLOYMENTS[network]) throw new Error(`Unsupported Morpho network: ${network}`);
    const marketId = normalized(input.marketId, '--market-id');
    if (!MARKET_ID.test(marketId)) throw new Error('--market-id must be a 32-byte hex value');
    const position = { protocol, network, loan, marketId };
    if (input.loanTokenUsdPrice !== undefined && input.loanTokenUsdPrice !== '') {
      const price = Number(input.loanTokenUsdPrice);
      if (!Number.isFinite(price) || price <= 0) throw new Error('--loan-token-usd-price must be positive');
      position.loanTokenUsdPrice = price;
    }
    return position;
  }

  const position = {
    protocol,
    network,
    loan,
    collateral: normalized(input.collateral, '--collateral').toUpperCase(),
    debt: normalized(input.debt, '--debt').toUpperCase()
  };
  const capability = resolveCapability(position);
  position.collateral = capability.pair.collateral;
  position.debt = capability.pair.debt;
  return position;
}

export async function fetchLiveSnapshot({ position, rpcUrl, blockTag = 'latest' }) {
  const selected = normalizeLivePosition(position);
  if (selected.protocol === 'morpho-blue') {
    return fetchMorphoSnapshot({
      rpcUrl,
      borrower: selected.loan,
      network: selected.network,
      marketId: selected.marketId,
      loanTokenUsdPrice: selected.loanTokenUsdPrice,
      blockTag
    });
  }
  return fetchAaveSnapshot({
    rpcUrl,
    borrower: selected.loan,
    network: selected.network,
    collateral: selected.collateral,
    debt: selected.debt,
    blockTag
  });
}

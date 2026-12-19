import { getAddress } from 'ethers';
import { MORPHO_BLUE_DEPLOYMENTS } from './morpho-blue.js';

const MARKET_ID = /^0x[0-9a-fA-F]{64}$/;
const API_BASE = 'https://api.morpho.org';
const PAGE_LIMIT = 100;
const MAX_PAGES = 20;

function requireRecord(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Morpho API returned invalid ${label}`);
  return value;
}

function requireIntegerString(value, label) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new Error(`Morpho API returned invalid ${label}`);
  return value;
}

async function getJson(fetchImpl, url) {
  const response = await fetchImpl(url, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`Morpho API request failed (${response.status})`);
  return response.json();
}

async function marketDetails(fetchImpl, chainId, marketId) {
  const result = requireRecord(await getJson(fetchImpl, `${API_BASE}/v0/blue/markets/${chainId}:${marketId}`), 'market response');
  const data = requireRecord(result.data, 'market data');
  if (Number(data.chain_id) !== chainId || String(data.market_id).toLowerCase() !== marketId.toLowerCase()) {
    throw new Error('Morpho API returned mismatched market identity');
  }
  return data;
}

async function tokenSymbol(fetchImpl, chainId, address) {
  const result = requireRecord(await getJson(fetchImpl, `${API_BASE}/v0/tokens/${chainId}:${address}`), 'token response');
  const data = requireRecord(result.data, 'token data');
  return typeof data.symbol === 'string' && data.symbol.trim() ? data.symbol.trim() : null;
}

export async function discoverMorphoPositions({ borrower, network, fetchImpl = globalThis.fetch }) {
  if (typeof fetchImpl !== 'function') throw new Error('A fetch implementation is required for Morpho discovery');
  const deployment = MORPHO_BLUE_DEPLOYMENTS[String(network).toLowerCase()];
  if (!deployment) throw new Error(`Unsupported Morpho network: ${network}`);
  const user = getAddress(borrower);
  const rows = [];
  let cursor = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(`${API_BASE}/v0/blue/users/${user}/positions`);
    url.searchParams.set('chain_ids', String(deployment.chainId));
    url.searchParams.set('active_only', 'true');
    url.searchParams.set('limit', String(PAGE_LIMIT));
    if (cursor) url.searchParams.set('cursor', cursor);
    const result = requireRecord(await getJson(fetchImpl, url), 'position-list response');
    if (!Array.isArray(result.data)) throw new Error('Morpho API returned invalid position-list data');
    rows.push(...result.data);
    if (result.cursor === null || result.cursor === undefined || result.cursor === '') {
      cursor = null;
      break;
    }
    if (typeof result.cursor !== 'string') throw new Error('Morpho API returned an invalid pagination cursor');
    cursor = result.cursor;
  }
  if (cursor) throw new Error(`Morpho discovery exceeded ${MAX_PAGES * PAGE_LIMIT} positions`);

  const candidates = rows.filter((row) => {
    const item = requireRecord(row, 'position row');
    return Number(item.chain_id) === deployment.chainId && BigInt(requireIntegerString(item.borrow_shares, 'borrow_shares')) > 0n;
  });

  const unique = [...new Map(candidates.map((row) => {
    if (!MARKET_ID.test(row.market_id ?? '')) throw new Error('Morpho API returned an invalid market ID');
    return [row.market_id.toLowerCase(), row];
  })).values()];

  const positions = await Promise.all(unique.map(async (row) => {
    const details = await marketDetails(fetchImpl, deployment.chainId, row.market_id);
    const [loanSymbol, collateralSymbol] = await Promise.all([
      tokenSymbol(fetchImpl, deployment.chainId, details.loan_token),
      tokenSymbol(fetchImpl, deployment.chainId, details.collateral_token)
    ]);
    return {
      marketId: row.market_id,
      chainId: deployment.chainId,
      borrower: user,
      borrowShares: requireIntegerString(row.borrow_shares, 'borrow_shares'),
      collateralAssets: requireIntegerString(row.collateral_assets, 'collateral_assets'),
      loanToken: details.loan_token,
      collateralToken: details.collateral_token,
      loanSymbol,
      collateralSymbol,
      lltvPercent: Number(requireIntegerString(details.lltv, 'lltv')) / 1e16,
      lastIndexedBlock: row.last_indexed_block === undefined ? null : requireIntegerString(row.last_indexed_block, 'last_indexed_block')
    };
  }));

  return {
    protocol: 'morpho-blue',
    network: String(network).toLowerCase(),
    chainId: deployment.chainId,
    borrower: user,
    positions
  };
}

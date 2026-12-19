import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverMorphoPositions } from '../src/morpho-discovery.js';

const borrower = '0x1111111111111111111111111111111111111111';
const marketId = `0x${'ab'.repeat(32)}`;
const loanToken = '0x2222222222222222222222222222222222222222';
const collateralToken = '0x3333333333333333333333333333333333333333';

function response(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return data; } };
}

test('discovers active Morpho debt positions and enriches readable market identity', async () => {
  const urls = [];
  const fetchImpl = async (input) => {
    const url = String(input); urls.push(url);
    if (url.includes('/users/') && url.includes('/positions')) return response({ cursor: null, data: [
      { chain_id: 8453, market_id: marketId, borrow_shares: '123', collateral_assets: '456', last_indexed_block: '987' },
      { chain_id: 8453, market_id: `0x${'cd'.repeat(32)}`, borrow_shares: '0', collateral_assets: '1' }
    ] });
    if (url.includes(`/markets/8453:${marketId}`)) return response({ data: {
      chain_id: 8453, market_id: marketId, loan_token: loanToken,
      collateral_token: collateralToken, lltv: '860000000000000000'
    } });
    if (url.includes(loanToken)) return response({ data: { symbol: 'USDC' } });
    if (url.includes(collateralToken)) return response({ data: { symbol: 'cbBTC' } });
    throw new Error(`Unexpected URL ${url}`);
  };

  const result = await discoverMorphoPositions({ borrower, network: 'base', fetchImpl });
  assert.equal(result.positions.length, 1);
  assert.deepEqual(result.positions[0], {
    marketId, chainId: 8453, borrower, borrowShares: '123', collateralAssets: '456',
    loanToken, collateralToken, loanSymbol: 'USDC', collateralSymbol: 'cbBTC',
    lltvPercent: 86, lastIndexedBlock: '987'
  });
  assert.match(urls[0], /chain_ids=8453/);
  assert.match(urls[0], /active_only=true/);
});

test('follows Morpho discovery cursors and rejects malformed market identities', async () => {
  let pages = 0;
  const fetchImpl = async (input) => {
    const url = String(input);
    if (url.includes('/users/')) {
      pages += 1;
      return pages === 1
        ? response({ cursor: 'next page', data: [] })
        : response({ cursor: null, data: [{ chain_id: 1, market_id: 'bad', borrow_shares: '1', collateral_assets: '2' }] });
    }
    throw new Error('market detail should not be requested');
  };
  await assert.rejects(discoverMorphoPositions({ borrower, network: 'ethereum', fetchImpl }), /invalid market ID/);
  assert.equal(pages, 2);
});

test('surfaces Morpho API failures without treating them as empty discovery', async () => {
  await assert.rejects(discoverMorphoPositions({
    borrower, network: 'ethereum', fetchImpl: async () => response({}, 503)
  }), /failed \(503\)/);
});

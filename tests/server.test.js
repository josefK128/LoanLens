import test from 'node:test';
import assert from 'node:assert/strict';
import { handleLoanLensRequest } from '../src/server.js';

async function call(url, { method = 'GET', body } = {}) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))];
  const request = { method, url, async *[Symbol.asyncIterator]() { yield* chunks; } };
  const response = {
    status: 200, headers: {}, chunks: [],
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(chunk = '') { this.chunks.push(Buffer.from(chunk)); }
  };
  await handleLoanLensRequest(request, response);
  return { status: response.status, text: Buffer.concat(response.chunks).toString('utf8') };
}

test('dashboard and healthy fixture API are served', async () => {
  const page = await call('/');
  assert.equal(page.status, 200);
  assert.match(page.text, /Loan overview/);
  assert.match(page.text, /id="loan-network"/);
  assert.match(page.text, /id="loan-pair"/);
  assert.match(page.text, /id="projector"/);
  assert.match(page.text, /Observed on-chain baseline/);

  const response = await call('/api/fixtures/healthy');
  const result = JSON.parse(response.text);
  assert.equal(result.assessment.level, 'OK');
  assert.equal(result.snapshot.metrics.currentLtvPercent, 40);
});

test('capability API advertises only implemented loan pairs', async () => {
  const response = await call('/api/capabilities');
  const result = JSON.parse(response.text);
  assert.equal(response.status, 200);
  assert.deepEqual(result.capabilities[0].pairs.map((pair) => pair.id), ['WETH-USDC', 'WBTC-USDC', 'cbBTC-USDC']);
  assert.deepEqual(result.capabilities.filter((item) => item.protocol === 'morpho-blue').map((item) => item.network), ['ethereum', 'base']);
});

test('scenario API projects from a validated snapshot', async () => {
  const fixture = JSON.parse((await call('/api/fixtures/healthy')).text);
  const response = await call('/api/scenario', {
    method: 'POST',
    body: { snapshot: fixture.snapshot, annualAppreciationPercent: 25, years: 1 }
  });
  const result = JSON.parse(response.text);
  assert.equal(response.status, 200);
  assert.equal(result.projected.equityUsd, 82600);
  assert.equal(result.timeline.length, 13);
});

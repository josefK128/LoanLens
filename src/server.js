import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessSnapshot } from './assessment.js';
import { createScenario, projectScenario } from './scenario.js';
import { loadSnapshot, validateSnapshot } from './snapshot.js';
import { fetchLiveSnapshot, normalizeLivePosition } from './live-monitor.js';
import { listCapabilities } from './capabilities.js';
import { discoverMorphoPositions } from './morpho-discovery.js';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_DIR = join(APP_DIR, 'public');
const FIXTURE_DIR = join(APP_DIR, 'fixtures');
const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
});

function json(response, status, value) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  response.end(JSON.stringify(value));
}

async function body(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('Request body is too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('Request body must be valid JSON');
  }
}

function snapshotResult(snapshot) {
  return { snapshot, assessment: assessSnapshot(snapshot) };
}

async function api(request, response, url) {
  if (request.method === 'GET' && url.pathname === '/api/capabilities') {
    return json(response, 200, { capabilities: listCapabilities() });
  }

  if (request.method === 'GET' && url.pathname.startsWith('/api/fixtures/')) {
    const name = url.pathname.slice('/api/fixtures/'.length);
    if (!['healthy', 'warning'].includes(name)) return json(response, 404, { error: 'Fixture not found' });
    const snapshot = await loadSnapshot(join(FIXTURE_DIR, `aave-${name}.json`));
    return json(response, 200, snapshotResult(snapshot));
  }

  if (request.method === 'POST' && url.pathname === '/api/scenario') {
    const input = await body(request);
    const snapshot = validateSnapshot(input.snapshot);
    const result = projectScenario(createScenario(snapshot, {
      name: input.name,
      annualAppreciationPercent: Number(input.annualAppreciationPercent),
      annualBorrowRatePercent: input.annualBorrowRatePercent === undefined ? undefined : Number(input.annualBorrowRatePercent),
      years: Number(input.years),
      monthlyPaymentUsd: Number(input.monthlyPaymentUsd ?? 0),
      oneTimeDebtPaymentUsd: Number(input.oneTimeDebtPaymentUsd ?? 0),
      collateralAdjustmentUsd: Number(input.collateralAdjustmentUsd ?? 0)
    }));
    return json(response, 200, result);
  }

  if (request.method === 'POST' && url.pathname === '/api/live') {
    const input = await body(request);
    const rpcUrl = input.rpcUrl || (String(input.network).toLowerCase() === 'base' ? process.env.BASE_RPC_URL : process.env.ETHEREUM_RPC_URL);
    if (!rpcUrl) throw new Error(`Enter an RPC URL or set ${String(input.network).toLowerCase() === 'base' ? 'BASE_RPC_URL' : 'ETHEREUM_RPC_URL'} on the server`);
    const parsedRpcUrl = new URL(rpcUrl);
    if (!['http:', 'https:'].includes(parsedRpcUrl.protocol)) throw new Error('RPC URL must use HTTP or HTTPS');
    const position = normalizeLivePosition(input);
    const snapshot = await fetchLiveSnapshot({ position, rpcUrl });
    return json(response, 200, snapshotResult(snapshot));
  }

  if (request.method === 'POST' && url.pathname === '/api/morpho/discover') {
    const input = await body(request);
    const result = await discoverMorphoPositions({ borrower: input.loan, network: input.network });
    return json(response, 200, result);
  }

  return json(response, 404, { error: 'API route not found' });
}

async function staticFile(response, url) {
  const routes = { '/': 'index.html', '/app.js': 'app.js', '/styles.css': 'styles.css' };
  const file = routes[url.pathname];
  if (!file) return false;
  const contents = await readFile(join(PUBLIC_DIR, file));
  response.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'"
  });
  response.end(contents);
  return true;
}

export function createLoanLensServer() {
  return createServer(handleLoanLensRequest);
}

export async function handleLoanLensRequest(request, response) {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(request, response, url);
    if (await staticFile(response, url)) return;
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  } catch (error) {
    json(response, 400, { error: error.message });
  }
}

export function startServer({ host = '127.0.0.1', port = 4173 } = {}) {
  const server = createLoanLensServer();
  server.listen(port, host, () => {
    const address = server.address();
    console.log(`LoanLens is ready at http://${host}:${address.port}`);
    console.log('Press Ctrl+C to stop.');
  });
  return server;
}

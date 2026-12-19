const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const compactMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
let currentSnapshot;
let currentSource = 'healthy';
let scenarioTimer;
let projectorTimer;
let liveCapabilities = [];
const presets = {
  bear: { appreciation: -20, rateDelta: 2 },
  base: { appreciation: 0, rateDelta: 0 },
  bull: { appreciation: 20, rateDelta: -1 }
};

async function request(url, options) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed');
  return result;
}

function text(selector, value) { $(selector).textContent = value; }
function asset(snapshot, type) { return snapshot.assets?.[type]?.[0]; }
function shortAddress(value) { return value?.startsWith('0x') ? `${value.slice(0, 7)}…${value.slice(-5)}` : value; }

function render({ snapshot, assessment }) {
  currentSnapshot = snapshot;
  const m = snapshot.metrics;
  const collateral = asset(snapshot, 'collateral');
  const debt = asset(snapshot, 'debt');
  const equity = m.collateralValueUsd - m.debtValueUsd;
  const equityShare = Math.max(0, Math.min(100, equity / Math.max(m.collateralValueUsd, 1) * 100));
  const buffer = Math.max(0, m.collateralValueUsd * m.liquidationThresholdPercent / 100 - m.debtValueUsd);
  const risk = assessment.level.toLowerCase();

  text('#position-id', snapshot.positionRef.id);
  text('#health-factor', m.healthFactor.toFixed(2));
  text('#risk-pill', assessment.level);
  $('#risk-pill').className = `pill ${risk}`;
  text('#health-copy', m.healthFactor > 1.5 ? 'Comfortably above liquidation risk.' : m.healthFactor > 1.25 ? 'Monitor closely — safety margin is narrowing.' : 'Immediate attention recommended.');
  text('#collateral-value', money.format(m.collateralValueUsd));
  text('#debt-value', money.format(m.debtValueUsd));
  text('#borrow-rate', `${m.annualBorrowRatePercent.toFixed(2)}%`);
  text('#collateral-asset', collateral ? `${collateral.quantity.toLocaleString()} ${collateral.symbol}` : 'Account total');
  text('#debt-asset', debt ? `${debt.quantity.toLocaleString()} ${debt.symbol}` : 'Account total');
  text('#ltv', `${m.currentLtvPercent.toFixed(1)}%`);
  $('#ltv-marker').style.left = `${Math.min(100, m.currentLtvPercent)}%`;
  text('#max-ltv-label', `Max ${m.protocolMaxLtvPercent.toFixed(0)}%`);
  text('#liq-label', `Liquidation ${m.liquidationThresholdPercent.toFixed(0)}%`);
  text('#available', money.format(m.availableBorrowsUsd ?? 0));
  text('#buffer', money.format(buffer));
  text('#equity', money.format(equity));
  $('#assessment').className = `assessment ${risk}`;
  $('#assessment > span').textContent = assessment.level === 'OK' ? '✓' : '!';
  text('#assessment strong', assessment.level === 'OK' ? 'Position is within policy' : `${assessment.level} position`);
  text('#assessment p', assessment.reasons.join(' '));
  $('#donut').style.background = `conic-gradient(var(--green) 0 ${equityShare}%, var(--cream) ${equityShare}% 100%)`;
  text('#equity-share', `${equityShare.toFixed(0)}%`);
  text('#legend-equity', compactMoney.format(equity));
  text('#legend-debt', compactMoney.format(m.debtValueUsd));
  text('#protocol', snapshot.positionRef.protocol.replace('-', ' ').toUpperCase());
  text('#network', snapshot.positionRef.chainId === 1 ? 'Ethereum mainnet' : snapshot.positionRef.chainId === 8453 ? 'Base' : `Chain ${snapshot.positionRef.chainId}`);
  text('#borrower', shortAddress(snapshot.positionRef.borrower));
  $('#borrower').title = snapshot.positionRef.borrower;
  text('#block', snapshot.block.number.toLocaleString());
  text('#observed', new Date(snapshot.observedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }));
  $('#projector-rate').value = m.annualBorrowRatePercent.toFixed(2);
  renderProjectorBaseline();
  scheduleScenario();
  scheduleProjector();
}

async function loadFixture(name, quiet = false) {
  setLoading(true);
  try {
    const result = await request(`/api/fixtures/${name}`);
    currentSource = name;
    text('#source-label', 'Demo position');
    $$('[data-fixture]').forEach((button) => button.classList.toggle('active', button.dataset.fixture === name));
    render(result);
    if (!quiet) toast(name === 'healthy' ? 'Healthy demo loaded' : 'At-risk demo loaded');
  } catch (error) { toast(error.message, true); }
  finally { setLoading(false); }
}

function scheduleScenario() {
  if (!currentSnapshot) return;
  clearTimeout(scenarioTimer);
  text('#appreciation-output', `${Number($('#appreciation').value) > 0 ? '+' : ''}${$('#appreciation').value}%`);
  text('#years-output', `${$('#years').value} ${$('#years').value === '1' ? 'year' : 'years'}`);
  scenarioTimer = setTimeout(updateScenario, 120);
}

async function updateScenario() {
  try {
    const result = await request('/api/scenario', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ snapshot: currentSnapshot, annualAppreciationPercent: Number($('#appreciation').value), years: Number($('#years').value) })
    });
    const p = result.projected;
    text('#projected-collateral', money.format(p.collateralValueUsd));
    text('#projected-debt', money.format(p.debtValueUsd));
    text('#projected-equity', money.format(p.equityUsd));
    text('#monthly-payment', money.format(p.monthlyPaymentUsd));
    text('#projected-profit', `${p.profitUsd >= 0 ? '+' : '−'}${money.format(Math.abs(p.profitUsd))} · ${p.roiOnInitialEquityPercent.toFixed(1)}% ROI`);
    $('#projected-profit').className = p.profitUsd >= 0 ? 'positive' : 'negative';
  } catch (error) { toast(error.message, true); }
}

function setWorkspace(name) {
  const projector = name === 'projector';
  $('#overview-workspace').classList.toggle('hidden', projector);
  $('#projector').classList.toggle('hidden', !projector);
  text('#page-title', projector ? 'Scenario Projector' : 'Loan overview');
  $$('[data-workspace]').forEach((link) => link.classList.toggle('active', link.dataset.workspace === name));
  if (projector) { renderProjectorBaseline(); scheduleProjector(); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderProjectorBaseline() {
  if (!currentSnapshot) return;
  const m = currentSnapshot.metrics;
  text('#projector-baseline-id', currentSnapshot.positionRef.id);
  text('#baseline-collateral', money.format(m.collateralValueUsd));
  text('#baseline-debt', money.format(m.debtValueUsd));
  text('#baseline-health', m.healthFactor.toFixed(2));
  text('#baseline-observed', new Date(currentSnapshot.observedAt).toLocaleDateString([], { dateStyle: 'medium' }));
  text('#compare-current-collateral', money.format(m.collateralValueUsd));
  text('#compare-current-debt', money.format(m.debtValueUsd));
  text('#compare-current-ltv', `${m.currentLtvPercent.toFixed(1)}%`);
  text('#compare-current-buffer', money.format(Math.max(0, m.collateralValueUsd * m.liquidationThresholdPercent / 100 - m.debtValueUsd)));
}

function projectorInput() {
  return {
    snapshot: currentSnapshot,
    annualAppreciationPercent: Number($('#projector-appreciation').value),
    annualBorrowRatePercent: Number($('#projector-rate').value),
    years: Number($('#projector-years').value),
    monthlyPaymentUsd: Number($('#projector-payment').value),
    oneTimeDebtPaymentUsd: Number($('#projector-lump').value),
    collateralAdjustmentUsd: Number($('#projector-collateral-adjustment').value)
  };
}

function scheduleProjector() {
  if (!currentSnapshot) return;
  clearTimeout(projectorTimer);
  text('#projector-years-output', `${$('#projector-years').value} ${$('#projector-years').value === '1' ? 'year' : 'years'}`);
  const appreciation = Number($('#projector-appreciation').value);
  text('#projector-appreciation-output', `${appreciation > 0 ? '+' : ''}${appreciation}%`);
  projectorTimer = setTimeout(updateProjector, 100);
}

function chartPath(points, key, max) {
  const width = 700, height = 190, left = 10, top = 15;
  return points.map((point, index) => {
    const x = left + (points.length === 1 ? 0 : index / (points.length - 1) * width);
    const y = top + height - Math.max(0, point[key]) / max * height;
    return `${index ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

function renderProjection(result) {
  const p = result.projected;
  text('#projector-equity', money.format(p.equityUsd));
  text('#projector-profit', `${p.profitUsd >= 0 ? '+' : '−'}${money.format(Math.abs(p.profitUsd))} change in equity`);
  $('#projector-profit').className = p.profitUsd >= 0 ? 'positive' : 'negative';
  text('#projector-health', p.healthFactor >= 1e8 ? 'No debt' : p.healthFactor.toFixed(2));
  const riskCopy = p.liquidationMonth !== null ? `Liquidation boundary reached in month ${p.liquidationMonth}.`
    : p.warningMonth !== null ? `Warning range reached in month ${p.warningMonth}.`
      : 'Remains above the LoanLens warning threshold.';
  text('#projector-risk-copy', riskCopy);
  $('.projected-risk').className = `projected-risk ${p.liquidationMonth !== null ? 'critical' : p.warningMonth !== null ? 'warning' : 'ok'}`;
  text('#compare-projected-collateral', money.format(p.collateralValueUsd));
  text('#compare-projected-debt', money.format(p.debtValueUsd));
  text('#compare-projected-ltv', Number.isFinite(p.ltvPercent) ? `${p.ltvPercent.toFixed(1)}%` : '∞');
  text('#compare-projected-buffer', money.format(p.liquidationBufferUsd));
  const max = Math.max(1, ...result.timeline.flatMap((point) => [point.collateralValueUsd, point.debtValueUsd]));
  $('#collateral-path').setAttribute('d', chartPath(result.timeline, 'collateralValueUsd', max));
  $('#debt-path').setAttribute('d', chartPath(result.timeline, 'debtValueUsd', max));
}

async function scenarioForPreset(name) {
  const preset = presets[name];
  const input = projectorInput();
  input.annualAppreciationPercent = preset.appreciation;
  input.annualBorrowRatePercent = Math.max(0, currentSnapshot.metrics.annualBorrowRatePercent + preset.rateDelta);
  return request('/api/scenario', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
}

async function updateProjector() {
  try {
    const input = projectorInput();
    const [result, bear, base, bull] = await Promise.all([
      request('/api/scenario', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) }),
      scenarioForPreset('bear'), scenarioForPreset('base'), scenarioForPreset('bull')
    ]);
    renderProjection(result);
    for (const [name, value] of Object.entries({ bear, base, bull })) {
      text(`#${name}-equity`, money.format(value.projected.equityUsd));
      text(`#${name}-health`, `Health ${value.projected.healthFactor >= 1e8 ? 'No debt' : value.projected.healthFactor.toFixed(2)}`);
    }
  } catch (error) { toast(error.message, true); }
}

function applyPreset(name) {
  const preset = presets[name];
  $('#projector-appreciation').value = preset.appreciation;
  $('#projector-rate').value = Math.max(0, currentSnapshot.metrics.annualBorrowRatePercent + preset.rateDelta).toFixed(2);
  $$('[data-preset]').forEach((button) => button.classList.toggle('active', button.dataset.preset === name));
  scheduleProjector();
}

function resetProjector() {
  $('#projector-years').value = 1;
  $('#projector-payment').value = 0;
  $('#projector-lump').value = 0;
  $('#projector-collateral-adjustment').value = 0;
  applyPreset('base');
}

function setLoading(value) { $('#refresh').classList.toggle('loading', value); $('#refresh').disabled = value; }
function toast(message, error = false) {
  const element = $('#toast'); element.textContent = message; element.style.background = error ? '#8d3428' : '#101713'; element.classList.remove('hidden');
  setTimeout(() => element.classList.add('hidden'), 2800);
}

function option(value, label) {
  const element = document.createElement('option');
  element.value = value;
  element.textContent = label;
  return element;
}

function resetSelect(element, prompt, disabled = true) {
  element.replaceChildren(option('', prompt));
  element.disabled = disabled;
}

function uniqueBy(items, key) {
  return [...new Map(items.map((item) => [item[key], item])).values()];
}

function setBorrowerEnabled(enabled) {
  const borrower = $('#loan-borrower');
  borrower.disabled = !enabled;
  borrower.placeholder = enabled ? '0x…' : 'Select a loan first';
  if (!enabled) borrower.value = '';
  $('#analyze-position').disabled = true;
}

function updateAnalyzeState() {
  const borrower = $('#loan-borrower');
  const valid = !borrower.disabled && /^0x[a-fA-F0-9]{40}$/.test(borrower.value);
  const morpho = $('#loan-protocol').value === 'morpho-blue';
  $('#discover-morpho').disabled = !valid;
  $('#analyze-position').disabled = !valid || (morpho && !$('#loan-market-id').value);
}

function populateProtocols() {
  const network = $('#loan-network').value;
  const protocols = uniqueBy(liveCapabilities.filter((entry) => entry.network === network), 'protocol');
  resetSelect($('#loan-protocol'), protocols.length ? 'Select a protocol' : 'No supported protocols', protocols.length === 0);
  for (const entry of protocols) $('#loan-protocol').append(option(entry.protocol, entry.protocolLabel));
  resetSelect($('#loan-pair'), 'Select a protocol first');
  $('#loan-collateral').value = '';
  $('#loan-debt').value = '';
  $('#loan-market-id').value = '';
  $('#discover-morpho').classList.add('hidden');
  setBorrowerEnabled(false);
}

function populatePairs() {
  const capability = liveCapabilities.find((entry) =>
    entry.network === $('#loan-network').value && entry.protocol === $('#loan-protocol').value
  );
  const morpho = capability?.discovery === 'borrower';
  resetSelect($('#loan-pair'), morpho ? 'Enter a borrower, then discover markets' : capability ? 'Select a collateral / debt pair' : 'No supported pairs', morpho || !capability);
  for (const pair of capability?.pairs ?? []) {
    const item = option(pair.id, `${pair.collateral} collateral / ${pair.debt} debt`);
    item.dataset.collateral = pair.collateral;
    item.dataset.debt = pair.debt;
    $('#loan-pair').append(item);
  }
  $('#pair-help').textContent = morpho
    ? 'Borrower discovery finds active debt positions; the selected market is verified on-chain before display.'
    : capability
    ? `${capability.networkLabel} · ${capability.protocolLabel} · ${capability.pairs.length} verified pair${capability.pairs.length === 1 ? '' : 's'}`
    : 'Only implemented and verified pairs will appear.';
  $('#loan-collateral').value = '';
  $('#loan-debt').value = '';
  $('#loan-market-id').value = '';
  $('#discover-morpho').classList.toggle('hidden', !morpho);
  setBorrowerEnabled(Boolean(morpho));
  if (morpho) $('#loan-borrower').focus();
}

function selectPair() {
  const selected = $('#loan-pair').selectedOptions[0];
  const enabled = Boolean(selected?.value);
  $('#loan-collateral').value = selected?.dataset.collateral ?? '';
  $('#loan-debt').value = selected?.dataset.debt ?? '';
  $('#loan-market-id').value = selected?.dataset.marketId ?? '';
  if ($('#loan-protocol').value === 'morpho-blue') updateAnalyzeState();
  else {
    setBorrowerEnabled(enabled);
    if (enabled) $('#loan-borrower').focus();
  }
}

async function discoverMorpho() {
  const button = $('#discover-morpho');
  button.disabled = true;
  text('#form-message', 'Discovering active Morpho loans…');
  try {
    const result = await request('/api/morpho/discover', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ network: $('#loan-network').value, loan: $('#loan-borrower').value })
    });
    const select = $('#loan-pair');
    resetSelect(select, result.positions.length ? 'Select a discovered market' : 'No active debt positions found', result.positions.length === 0);
    for (const position of result.positions) {
      const symbols = position.collateralSymbol && position.loanSymbol
        ? `${position.collateralSymbol} / ${position.loanSymbol}` : 'Morpho market';
      const item = option(position.marketId, `${symbols} · LLTV ${position.lltvPercent.toFixed(1)}% · ${position.marketId.slice(0, 8)}…${position.marketId.slice(-6)}`);
      item.dataset.marketId = position.marketId;
      select.append(item);
    }
    $('#loan-market-id').value = '';
    text('#form-message', result.positions.length ? `${result.positions.length} active Morpho loan${result.positions.length === 1 ? '' : 's'} found. Choose one to analyze.` : 'No active Morpho debt positions were found for this borrower on the selected network.');
  } catch (error) { text('#form-message', error.message); }
  finally { updateAnalyzeState(); }
}

async function loadCapabilities() {
  try {
    const result = await request('/api/capabilities');
    liveCapabilities = result.capabilities;
    const networks = uniqueBy(liveCapabilities, 'network');
    resetSelect($('#loan-network'), 'Select a network', networks.length === 0);
    for (const entry of networks) $('#loan-network').append(option(entry.network, entry.networkLabel));
  } catch (error) {
    resetSelect($('#loan-network'), 'Capabilities unavailable');
    text('#form-message', error.message);
  }
}

$$('[data-fixture]').forEach((button) => button.addEventListener('click', () => loadFixture(button.dataset.fixture)));
$('#refresh').addEventListener('click', () => currentSource === 'live' ? $('#connect-panel').classList.remove('hidden') : loadFixture(currentSource));
$('#connect').addEventListener('click', () => { $('#connect-panel').classList.remove('hidden'); $('#loan-network').focus(); });
$('#close-connect').addEventListener('click', () => $('#connect-panel').classList.add('hidden'));
$('#loan-network').addEventListener('change', populateProtocols);
$('#loan-protocol').addEventListener('change', populatePairs);
$('#loan-pair').addEventListener('change', selectPair);
$('#loan-borrower').addEventListener('input', updateAnalyzeState);
$('#discover-morpho').addEventListener('click', discoverMorpho);
$('#appreciation').addEventListener('input', scheduleScenario);
$('#years').addEventListener('input', scheduleScenario);
$('#reset-scenario').addEventListener('click', () => { $('#appreciation').value = 0; $('#years').value = 1; scheduleScenario(); });
$$('[data-workspace]').forEach((link) => link.addEventListener('click', (event) => { event.preventDefault(); setWorkspace(link.dataset.workspace); }));
$('#open-projector').addEventListener('click', () => setWorkspace('projector'));
$$('[data-preset]').forEach((button) => button.addEventListener('click', () => applyPreset(button.dataset.preset)));
$('#projector-reset').addEventListener('click', resetProjector);
['#projector-years', '#projector-appreciation', '#projector-rate', '#projector-payment', '#projector-lump', '#projector-collateral-adjustment']
  .forEach((selector) => $(selector).addEventListener('input', scheduleProjector));
$('#live-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('button[type=submit]');
  const input = Object.fromEntries(new FormData(event.currentTarget));
  submit.disabled = true; text('#form-message', '');
  try {
    const result = await request('/api/live', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
    currentSource = 'live'; text('#source-label', 'Live position'); render(result); $('#connect-panel').classList.add('hidden'); toast('Live position updated');
  } catch (error) { text('#form-message', error.message); }
  finally { submit.disabled = false; }
});

loadFixture('healthy', true);
loadCapabilities();

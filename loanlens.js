#!/usr/bin/env node

import { loadSnapshot } from './src/snapshot.js';
import { assessSnapshot } from './src/assessment.js';
import { createScenario, projectScenario } from './src/scenario.js';
import { fetchLiveSnapshot, normalizeLivePosition } from './src/live-monitor.js';
import { startServer } from './src/server.js';

function usage() {
  console.log(`LoanLens prototype

Usage:
  node loanlens.js ui [--port <number>] [--host <address>]
  node loanlens.js monitor <fixture.json>
  node loanlens.js monitor-live --protocol aave-v3 --network <name> --loan <borrower> --collateral <symbol> --debt <symbol> [--origin-block <number>]
  node loanlens.js monitor-live --protocol morpho-blue --network <name> --loan <borrower> --market-id <bytes32> [--loan-token-usd-price <price>] [--origin-block <number>]
  node loanlens.js scenario <fixture.json> [--appreciation <percent>] [--years <years>]

Examples:
  npm start
  npm run monitor-fixture
  npm run scenario-fixture-appr
  npm test`);
}

function parseOptions(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token.startsWith('--')) throw new Error(`Unexpected argument: ${token}`);
    const name = token.slice(2);
    const value = args[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Missing value for --${name}`);
    }
    options[name] = value;
    index += 1;
  }
  return options;
}

function finiteOption(options, name, fallback, { min = -Infinity } = {}) {
  if (options[name] === undefined) return fallback;
  const value = Number(options[name]);
  if (!Number.isFinite(value) || value < min) {
    throw new Error(`--${name} must be a finite number${Number.isFinite(min) ? ` >= ${min}` : ''}`);
  }
  return value;
}

function money(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2
  }).format(value);
}

function printMonitor(snapshot, assessment) {
  const selectedCollateral = snapshot.assets?.collateral?.[0];
  const selectedDebt = snapshot.assets?.debt?.[0];
  console.log(`LoanLens Monitor - ${snapshot.positionRef.id}`);
  console.log(`Protocol: ${snapshot.positionRef.protocol} | Chain: ${snapshot.positionRef.chainId}`);
  console.log(`Observed: ${snapshot.observedAt} | Block: ${snapshot.block.number}`);
  console.log(`Collateral: ${money(snapshot.metrics.collateralValueUsd)}`);
  console.log(`Debt: ${money(snapshot.metrics.debtValueUsd)}`);
  if (snapshot.assets) {
    console.log(`Selected collateral: ${selectedCollateral.quantity.toFixed(8)} ${selectedCollateral.symbol} @ ${money(selectedCollateral.priceUsd)}`);
    console.log(`Selected debt: ${selectedDebt.quantity.toFixed(2)} ${selectedDebt.symbol} @ ${money(selectedDebt.priceUsd)}`);
  }
  console.log(`Current LTV: ${snapshot.metrics.currentLtvPercent.toFixed(2)}%`);
  console.log(`Protocol max LTV (${selectedCollateral?.symbol ?? 'selected collateral'}): ${snapshot.metrics.protocolMaxLtvPercent.toFixed(2)}%`);
  console.log(`Liquidation threshold / LLTV (${selectedCollateral?.symbol ?? 'selected collateral'}): ${snapshot.metrics.liquidationThresholdPercent.toFixed(2)}%`);
  if (snapshot.protocolData) {
    if (snapshot.positionRef.protocol === 'aave-v3') {
      console.log(`Effective account max LTV: ${snapshot.protocolData.accountMaxLtvPercent.toFixed(2)}%`);
      console.log(`Effective account liquidation threshold: ${snapshot.protocolData.accountLiquidationThresholdPercent.toFixed(2)}%`);
      const collateralDelta = Math.abs(snapshot.metrics.collateralValueUsd - snapshot.protocolData.selectedCollateralValueUsd);
      const debtDelta = Math.abs(snapshot.metrics.debtValueUsd - snapshot.protocolData.selectedDebtValueUsd);
      if (collateralDelta > 0.01 || debtDelta > 0.01) {
        const pair = snapshot.protocolData.selectedPair ?? `${selectedCollateral?.symbol}/${selectedDebt?.symbol}`;
        console.log(`Note: account totals include exposure outside the selected ${pair} pair.`);
      }
    } else if (snapshot.positionRef.protocol === 'morpho-blue') {
      console.log(`Morpho market ID: ${snapshot.positionRef.marketId}`);
      console.log(`Loan-token USD price source: ${snapshot.protocolData.loanTokenUsdPriceSource}`);
    }
  }
  console.log(`Health factor: ${snapshot.metrics.healthFactor.toFixed(4)}`);
  console.log(`Assessment: ${assessment.level}`);
  for (const reason of assessment.reasons) console.log(`- ${reason}`);
}

function printScenario(result) {
  console.log(`LoanLens Scenario Lab - ${result.scenario.name}`);
  console.log(`Based on: ${result.scenario.provenance.positionId} at block ${result.scenario.provenance.blockNumber}`);
  console.log(`Horizon: ${result.scenario.assumptions.years} year(s)`);
  console.log(`Annual collateral appreciation: ${result.scenario.assumptions.annualAppreciationPercent.toFixed(2)}%`);
  console.log(`Projected collateral: ${money(result.projected.collateralValueUsd)}`);
  console.log(`Projected debt: ${money(result.projected.debtValueUsd)}`);
  console.log(`Projected equity: ${money(result.projected.equityUsd)}`);
  console.log(`Projected equity profit: ${money(result.projected.profitUsd)} (${result.projected.roiOnInitialEquityPercent.toFixed(2)}%)`);
  console.log(`Monthly payment to amortize by horizon: ${money(result.projected.monthlyPaymentUsd)}`);
}

async function main() {
  const [command, subject, ...rest] = process.argv.slice(2);
  if (!command || command === 'ui') {
    const options = parseOptions(command === 'ui' ? process.argv.slice(3) : []);
    const allowed = new Set(['port', 'host']);
    for (const name of Object.keys(options)) {
      if (!allowed.has(name)) throw new Error(`Unknown option: --${name}`);
    }
    const port = finiteOption(options, 'port', Number(process.env.PORT) || 4173, { min: 0 });
    if (!Number.isInteger(port) || port > 65535) throw new Error('--port must be an integer between 0 and 65535');
    startServer({ host: options.host ?? process.env.HOST ?? '127.0.0.1', port });
    return;
  }
  if (command === '--help' || command === '-h') {
    usage();
    return;
  }
  if (command === 'monitor-live') {
    const options = parseOptions(process.argv.slice(3));
    const allowed = new Set([
      'protocol', 'network', 'loan', 'collateral', 'debt', 'market-id',
      'loan-token-usd-price', 'rpc-url', 'origin-block'
    ]);
    for (const name of Object.keys(options)) {
      if (!allowed.has(name)) throw new Error(`Unknown option: --${name}`);
    }
    const position = normalizeLivePosition({
      protocol: options.protocol,
      network: options.network,
      loan: options.loan,
      collateral: options.collateral,
      debt: options.debt,
      marketId: options['market-id'],
      loanTokenUsdPrice: options['loan-token-usd-price']
    });
    const rpcVariable = position.network === 'base' ? 'BASE_RPC_URL' : 'ETHEREUM_RPC_URL';
    const rpcUrl = options['rpc-url'] ?? process.env[rpcVariable];
    if (!rpcUrl) throw new Error(`Set ${rpcVariable} or pass --rpc-url`);
    const current = await fetchLiveSnapshot({ position, rpcUrl });
    printMonitor(current, assessSnapshot(current));

    if (options['origin-block'] !== undefined) {
      const originBlock = Number(options['origin-block']);
      const origin = await fetchLiveSnapshot({ position, rpcUrl, blockTag: originBlock });
      console.log('');
      console.log(`Origin baseline (caller-supplied block ${origin.block.number})`);
      console.log(`Original LTV: ${origin.metrics.currentLtvPercent.toFixed(2)}%`);
      console.log(`Initial health factor: ${origin.metrics.healthFactor.toFixed(4)}`);
    } else {
      console.log('Original LTV / initial health factor: unavailable without --origin-block');
    }
    return;
  }

  if (!subject) throw new Error(`${command} requires a fixture path`);

  const snapshot = await loadSnapshot(subject);

  if (command === 'monitor') {
    if (rest.length > 0) throw new Error(`Unexpected monitor arguments: ${rest.join(' ')}`);
    printMonitor(snapshot, assessSnapshot(snapshot));
    return;
  }

  if (command === 'scenario') {
    const options = parseOptions(rest);
    const allowed = new Set(['appreciation', 'years']);
    for (const name of Object.keys(options)) {
      if (!allowed.has(name)) throw new Error(`Unknown option: --${name}`);
    }
    const scenario = createScenario(snapshot, {
      annualAppreciationPercent: finiteOption(options, 'appreciation', 0),
      years: finiteOption(options, 'years', 1, { min: 1 / 12 })
    });
    printScenario(projectScenario(scenario));
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(`LoanLens error: ${error.message}`);
  process.exitCode = 1;
});

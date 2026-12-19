import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validatePositionRef } from './position-ref.js';

function finiteNumber(value, label, { min = -Infinity } = {}) {
  if (!Number.isFinite(value) || value < min) throw new Error(`${label} must be a finite number >= ${min}`);
}

export function validateSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') throw new Error('Snapshot must be an object');
  if (snapshot.schemaVersion !== 1) throw new Error('Unsupported snapshot schemaVersion');
  validatePositionRef(snapshot.positionRef);

  if (!snapshot.block || !Number.isInteger(snapshot.block.number) || snapshot.block.number <= 0) {
    throw new Error('block.number must be a positive integer');
  }
  if (Number.isNaN(Date.parse(snapshot.observedAt))) throw new Error('observedAt must be an ISO timestamp');

  const requiredMetrics = [
    ['collateralValueUsd', 0],
    ['debtValueUsd', 0],
    ['healthFactor', 0],
    ['currentLtvPercent', 0],
    ['protocolMaxLtvPercent', 0],
    ['liquidationThresholdPercent', 0],
    ['annualBorrowRatePercent', 0]
  ];
  for (const [name, min] of requiredMetrics) finiteNumber(snapshot.metrics?.[name], `metrics.${name}`, { min });
  if (snapshot.metrics.debtValueUsd > snapshot.metrics.collateralValueUsd && snapshot.metrics.healthFactor > 1) {
    throw new Error('Snapshot is internally inconsistent: debt exceeds collateral while healthFactor is above 1');
  }
  return snapshot;
}

export async function loadSnapshot(filePath) {
  const source = filePath instanceof URL ? filePath : resolve(filePath);
  const snapshot = JSON.parse(await readFile(source, 'utf8'));
  return validateSnapshot(snapshot);
}

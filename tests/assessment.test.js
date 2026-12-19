import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSnapshot } from '../src/snapshot.js';
import { assessSnapshot } from '../src/assessment.js';

test('healthy fixture evaluates as OK', async () => {
  const snapshot = await loadSnapshot(new URL('../fixtures/aave-healthy.json', import.meta.url));
  assert.equal(assessSnapshot(snapshot).level, 'OK');
});

test('warning fixture evaluates as WARNING', async () => {
  const snapshot = await loadSnapshot(new URL('../fixtures/aave-warning.json', import.meta.url));
  const assessment = assessSnapshot(snapshot);
  assert.equal(assessment.level, 'WARNING');
  assert.equal(assessment.reasons.length, 2);
});

test('critical health factor takes precedence', async () => {
  const snapshot = await loadSnapshot(new URL('../fixtures/aave-warning.json', import.meta.url));
  snapshot.metrics.healthFactor = 1.2;
  assert.equal(assessSnapshot(snapshot).level, 'CRITICAL');
});

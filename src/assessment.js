export const DEFAULT_POLICY = Object.freeze({
  warningHealthFactor: 1.5,
  criticalHealthFactor: 1.25,
  warningLtvPercent: 60
});

export function assessSnapshot(snapshot, policy = DEFAULT_POLICY) {
  const { healthFactor, currentLtvPercent } = snapshot.metrics;
  let level = 'OK';
  const reasons = [];

  if (healthFactor <= policy.criticalHealthFactor) {
    level = 'CRITICAL';
    reasons.push(`Health factor ${healthFactor.toFixed(4)} is at or below ${policy.criticalHealthFactor.toFixed(2)}.`);
  } else if (healthFactor <= policy.warningHealthFactor) {
    level = 'WARNING';
    reasons.push(`Health factor ${healthFactor.toFixed(4)} is at or below ${policy.warningHealthFactor.toFixed(2)}.`);
  }

  if (currentLtvPercent >= policy.warningLtvPercent) {
    if (level === 'OK') level = 'WARNING';
    reasons.push(`Current LTV ${currentLtvPercent.toFixed(2)}% is at or above ${policy.warningLtvPercent.toFixed(2)}%.`);
  }

  if (reasons.length === 0) reasons.push('Position is within the configured thresholds.');
  return { level, reasons, policy: { ...policy } };
}

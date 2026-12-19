function assertFinite(value, label, { min = -Infinity } = {}) {
  if (!Number.isFinite(value) || value < min) throw new Error(`${label} must be a finite number >= ${min}`);
}

export function createScenario(snapshot, overrides = {}) {
  const annualAppreciationPercent = overrides.annualAppreciationPercent ?? 0;
  const annualBorrowRatePercent = overrides.annualBorrowRatePercent ?? snapshot.metrics.annualBorrowRatePercent;
  const years = overrides.years ?? 1;
  const monthlyPaymentUsd = overrides.monthlyPaymentUsd ?? 0;
  const oneTimeDebtPaymentUsd = overrides.oneTimeDebtPaymentUsd ?? 0;
  const collateralAdjustmentUsd = overrides.collateralAdjustmentUsd ?? 0;
  assertFinite(annualAppreciationPercent, 'annualAppreciationPercent', { min: -100 });
  assertFinite(annualBorrowRatePercent, 'annualBorrowRatePercent', { min: 0 });
  assertFinite(years, 'years', { min: 1 / 12 });
  assertFinite(monthlyPaymentUsd, 'monthlyPaymentUsd', { min: 0 });
  assertFinite(oneTimeDebtPaymentUsd, 'oneTimeDebtPaymentUsd', { min: 0 });
  assertFinite(collateralAdjustmentUsd, 'collateralAdjustmentUsd');

  return {
    schemaVersion: 1,
    name: overrides.name ?? `${snapshot.positionRef.id} scenario`,
    provenance: {
      type: 'live-derived',
      positionId: snapshot.positionRef.id,
      protocol: snapshot.positionRef.protocol,
      chainId: snapshot.positionRef.chainId,
      blockNumber: snapshot.block.number,
      blockHash: snapshot.block.hash,
      observedAt: snapshot.observedAt
    },
    startingValues: {
      collateralValueUsd: snapshot.metrics.collateralValueUsd,
      debtValueUsd: snapshot.metrics.debtValueUsd,
      annualBorrowRatePercent: snapshot.metrics.annualBorrowRatePercent,
      liquidationThresholdPercent: snapshot.metrics.liquidationThresholdPercent,
      currentLtvPercent: snapshot.metrics.currentLtvPercent,
      healthFactor: snapshot.metrics.healthFactor
    },
    assumptions: {
      annualAppreciationPercent, annualBorrowRatePercent, years,
      monthlyPaymentUsd, oneTimeDebtPaymentUsd, collateralAdjustmentUsd
    }
  };
}

export function amortizingPayment(principal, annualRatePercent, months) {
  assertFinite(principal, 'principal', { min: 0 });
  assertFinite(annualRatePercent, 'annualRatePercent', { min: 0 });
  if (!Number.isInteger(months) || months <= 0) throw new Error('months must be a positive integer');
  if (principal === 0) return 0;
  const monthlyRate = annualRatePercent / 100 / 12;
  if (monthlyRate === 0) return principal / months;
  const growth = (1 + monthlyRate) ** months;
  return principal * monthlyRate * growth / (growth - 1);
}

export function projectScenario(scenario) {
  const { collateralValueUsd, debtValueUsd, liquidationThresholdPercent } = scenario.startingValues;
  const {
    annualAppreciationPercent, annualBorrowRatePercent, years,
    monthlyPaymentUsd = 0, oneTimeDebtPaymentUsd = 0, collateralAdjustmentUsd = 0
  } = scenario.assumptions;
  const months = Math.max(1, Math.round(years * 12));
  const collateralMonthlyRate = (1 + annualAppreciationPercent / 100) ** (1 / 12) - 1;
  const debtMonthlyRate = (1 + annualBorrowRatePercent / 100) ** (1 / 12) - 1;
  let projectedCollateral = Math.max(0, collateralValueUsd + collateralAdjustmentUsd);
  let projectedDebt = Math.max(0, debtValueUsd - oneTimeDebtPaymentUsd);
  const timeline = [{ month: 0, collateralValueUsd: projectedCollateral, debtValueUsd: projectedDebt }];
  for (let month = 1; month <= months; month += 1) {
    projectedCollateral *= 1 + collateralMonthlyRate;
    projectedDebt = Math.max(0, projectedDebt * (1 + debtMonthlyRate) - monthlyPaymentUsd);
    timeline.push({ month, collateralValueUsd: projectedCollateral, debtValueUsd: projectedDebt });
  }
  projectedCollateral = Math.round(projectedCollateral * 1e8) / 1e8;
  projectedDebt = Math.round(projectedDebt * 1e8) / 1e8;
  timeline[timeline.length - 1] = { month: months, collateralValueUsd: projectedCollateral, debtValueUsd: projectedDebt };
  const initialEquity = collateralValueUsd - debtValueUsd;
  const projectedEquity = projectedCollateral - projectedDebt;
  const profit = projectedEquity - initialEquity;
  const threshold = liquidationThresholdPercent / 100;
  const enrich = (point) => ({
    ...point,
    equityUsd: point.collateralValueUsd - point.debtValueUsd,
    ltvPercent: point.collateralValueUsd === 0 ? (point.debtValueUsd === 0 ? 0 : 1e9) : point.debtValueUsd / point.collateralValueUsd * 100,
    healthFactor: point.debtValueUsd === 0 ? 1e9 : point.collateralValueUsd * threshold / point.debtValueUsd
  });
  const enrichedTimeline = timeline.map(enrich);
  const projectedRisk = enrichedTimeline.at(-1);
  const warningPoint = enrichedTimeline.find((point) => point.healthFactor <= 1.5);
  const liquidationPoint = enrichedTimeline.find((point) => point.healthFactor <= 1);
  const payoffPrincipal = Math.max(0, debtValueUsd - oneTimeDebtPaymentUsd);

  return {
    scenario,
    projected: {
      collateralValueUsd: projectedCollateral,
      debtValueUsd: projectedDebt,
      equityUsd: projectedEquity,
      profitUsd: profit,
      roiOnInitialEquityPercent: initialEquity === 0 ? 0 : profit / initialEquity * 100,
      monthlyPaymentUsd: amortizingPayment(payoffPrincipal, annualBorrowRatePercent, months),
      ltvPercent: projectedRisk.ltvPercent,
      healthFactor: projectedRisk.healthFactor,
      liquidationBufferUsd: Math.max(0, projectedCollateral * threshold - projectedDebt),
      warningMonth: warningPoint?.month ?? null,
      liquidationMonth: liquidationPoint?.month ?? null
    },
    timeline: enrichedTimeline
  };
}

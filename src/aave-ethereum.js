import { Contract, JsonRpcProvider, formatUnits, getAddress } from 'ethers';
import { validateSnapshot } from './snapshot.js';
import { resolveCapability } from './capabilities.js';

const DEFAULT_CAPABILITY = resolveCapability({
  protocol: 'aave-v3', network: 'ethereum', collateral: 'WETH', debt: 'USDC'
});

export const AAVE_ETHEREUM = Object.freeze({
  chainId: DEFAULT_CAPABILITY.chainId,
  ...DEFAULT_CAPABILITY.deployment,
  weth: DEFAULT_CAPABILITY.collateralAsset.address,
  usdc: DEFAULT_CAPABILITY.debtAsset.address
});

const POOL_ABI = [
  'function getUserAccountData(address user) view returns (uint256 totalCollateralBase,uint256 totalDebtBase,uint256 availableBorrowsBase,uint256 currentLiquidationThreshold,uint256 ltv,uint256 healthFactor)'
];
const DATA_PROVIDER_ABI = [
  'function getUserReserveData(address asset,address user) view returns (uint256 currentATokenBalance,uint256 currentStableDebt,uint256 currentVariableDebt,uint256 principalStableDebt,uint256 scaledVariableDebt,uint256 stableBorrowRate,uint256 liquidityRate,uint40 stableRateLastUpdated,bool usageAsCollateralEnabled)',
  'function getReserveConfigurationData(address asset) view returns (uint256 decimals,uint256 ltv,uint256 liquidationThreshold,uint256 liquidationBonus,uint256 reserveFactor,bool usageAsCollateralEnabled,bool borrowingEnabled,bool stableBorrowRateEnabled,bool isActive,bool isFrozen)',
  'function getReserveData(address asset) view returns (uint256 unbacked,uint256 accruedToTreasuryScaled,uint256 totalAToken,uint256 totalStableDebt,uint256 totalVariableDebt,uint256 liquidityRate,uint256 variableBorrowRate,uint256 stableBorrowRate,uint256 averageStableBorrowRate,uint256 liquidityIndex,uint256 variableBorrowIndex,uint40 lastUpdateTimestamp)'
];
const ORACLE_ABI = [
  'function getAssetPrice(address asset) view returns (uint256)',
  'function BASE_CURRENCY_UNIT() view returns (uint256)'
];

const asNumber = (value, decimals) => Number(formatUnits(value, decimals));
const bpsPercent = (value) => Number(value) / 100;

function baseUnitDecimals(baseCurrencyUnit) {
  const unit = BigInt(baseCurrencyUnit);
  if (unit <= 0n) throw new Error('Aave base currency unit must be positive');
  const text = unit.toString();
  if (text[0] !== '1' || /[^0]/.test(text.slice(1))) {
    throw new Error('Aave base currency unit must be a power of ten');
  }
  return text.length - 1;
}

export function buildConfiguredAaveSnapshot({
  capability, borrower, block, account, collateralReserve, debtReserve,
  collateralConfig, debtConfig, debtVariableBorrowRate, prices, baseCurrencyUnit
}) {
  const baseDecimals = baseUnitDecimals(baseCurrencyUnit);
  if (BigInt(prices.collateral) <= 0n || BigInt(prices.debt) <= 0n) {
    throw new Error('Aave oracle prices must be positive');
  }
  const collateralQuantity = asNumber(collateralReserve.currentATokenBalance, Number(collateralConfig.decimals));
  const debtQuantity = asNumber(debtReserve.currentStableDebt + debtReserve.currentVariableDebt, Number(debtConfig.decimals));
  const collateralPriceUsd = asNumber(prices.collateral, baseDecimals);
  const debtPriceUsd = asNumber(prices.debt, baseDecimals);
  const totalCollateralUsd = asNumber(account.totalCollateralBase, baseDecimals);
  const totalDebtUsd = asNumber(account.totalDebtBase, baseDecimals);

  const snapshot = {
    schemaVersion: 1,
    source: `${capability.network}-rpc`,
    observedAt: new Date(Number(block.timestamp) * 1000).toISOString(),
    block: {
      number: block.number,
      hash: block.hash,
      timestamp: new Date(Number(block.timestamp) * 1000).toISOString()
    },
    positionRef: {
      id: `${capability.protocol}-${capability.network}:${borrower}`,
      protocol: capability.protocol,
      chainId: capability.chainId,
      deployment: capability.deployment.pool,
      borrower
    },
    metrics: {
      collateralValueUsd: totalCollateralUsd,
      debtValueUsd: totalDebtUsd,
      availableBorrowsUsd: asNumber(account.availableBorrowsBase, baseDecimals),
      healthFactor: asNumber(account.healthFactor, 18),
      currentLtvPercent: totalCollateralUsd === 0 ? 0 : (totalDebtUsd / totalCollateralUsd) * 100,
      protocolMaxLtvPercent: bpsPercent(collateralConfig.ltv),
      liquidationThresholdPercent: bpsPercent(collateralConfig.liquidationThreshold),
      annualBorrowRatePercent: asNumber(debtVariableBorrowRate, 25)
    },
    assets: {
      collateral: [{ symbol: capability.collateralAsset.symbol, quantity: collateralQuantity, priceUsd: collateralPriceUsd }],
      debt: [{ symbol: capability.debtAsset.symbol, quantity: debtQuantity, priceUsd: debtPriceUsd }]
    },
    protocolData: {
      accountMaxLtvPercent: bpsPercent(account.ltv),
      accountLiquidationThresholdPercent: bpsPercent(account.currentLiquidationThreshold),
      selectedCollateralEnabled: collateralReserve.usageAsCollateralEnabled,
      selectedCollateralValueUsd: collateralQuantity * collateralPriceUsd,
      selectedDebtValueUsd: debtQuantity * debtPriceUsd,
      selectedPair: capability.pair.id
    }
  };
  return validateSnapshot(snapshot);
}

export function buildAaveSnapshot({ borrower, block, account, weth, usdc, wethConfig, usdcVariableBorrowRate, prices, baseCurrencyUnit }) {
  return buildConfiguredAaveSnapshot({
    capability: DEFAULT_CAPABILITY,
    borrower,
    block,
    account,
    collateralReserve: weth,
    debtReserve: usdc,
    collateralConfig: wethConfig,
    debtConfig: { decimals: 6n },
    debtVariableBorrowRate: usdcVariableBorrowRate,
    prices: { collateral: prices.weth, debt: prices.usdc },
    baseCurrencyUnit
  });
}

export async function fetchAaveSnapshot({ rpcUrl, borrower, network = 'ethereum', collateral = 'WETH', debt = 'USDC', blockTag = 'latest' }) {
  const capability = resolveCapability({ protocol: 'aave-v3', network, collateral, debt });
  if (!rpcUrl) throw new Error(`An ${capability.networkLabel} RPC URL is required`);
  const user = getAddress(borrower);
  const provider = new JsonRpcProvider(rpcUrl, capability.chainId, { staticNetwork: true });
  const providerNetwork = await provider.getNetwork();
  if (providerNetwork.chainId !== BigInt(capability.chainId)) {
    throw new Error(`RPC is connected to chain ${providerNetwork.chainId}, expected ${capability.networkLabel} (${capability.chainId})`);
  }

  const resolvedBlock = blockTag === 'latest' ? await provider.getBlockNumber() : Number(blockTag);
  if (!Number.isSafeInteger(resolvedBlock) || resolvedBlock <= 0) throw new Error('blockTag must be a positive block number or latest');
  const callOptions = { blockTag: resolvedBlock };
  const pool = new Contract(capability.deployment.pool, POOL_ABI, provider);
  const dataProvider = new Contract(capability.deployment.dataProvider, DATA_PROVIDER_ABI, provider);
  const oracle = new Contract(capability.deployment.oracle, ORACLE_ABI, provider);

  const [block, accountResult, collateralResult, debtResult, collateralConfigResult, debtConfigResult, debtReserveResult, collateralPrice, debtPrice, baseCurrencyUnit] = await Promise.all([
    provider.getBlock(resolvedBlock),
    pool.getUserAccountData(user, callOptions),
    dataProvider.getUserReserveData(capability.collateralAsset.address, user, callOptions),
    dataProvider.getUserReserveData(capability.debtAsset.address, user, callOptions),
    dataProvider.getReserveConfigurationData(capability.collateralAsset.address, callOptions),
    dataProvider.getReserveConfigurationData(capability.debtAsset.address, callOptions),
    dataProvider.getReserveData(capability.debtAsset.address, callOptions),
    oracle.getAssetPrice(capability.collateralAsset.address, callOptions),
    oracle.getAssetPrice(capability.debtAsset.address, callOptions),
    oracle.BASE_CURRENCY_UNIT(callOptions)
  ]);
  if (!block) throw new Error(`Block ${resolvedBlock} was not found`);

  const account = {
    totalCollateralBase: accountResult.totalCollateralBase,
    totalDebtBase: accountResult.totalDebtBase,
    availableBorrowsBase: accountResult.availableBorrowsBase,
    currentLiquidationThreshold: accountResult.currentLiquidationThreshold,
    ltv: accountResult.ltv,
    healthFactor: accountResult.healthFactor
  };
  const reserve = (result) => ({
    currentATokenBalance: result.currentATokenBalance,
    currentStableDebt: result.currentStableDebt,
    currentVariableDebt: result.currentVariableDebt,
    usageAsCollateralEnabled: result.usageAsCollateralEnabled
  });
  return buildConfiguredAaveSnapshot({
    capability,
    borrower: user,
    block,
    account,
    collateralReserve: reserve(collateralResult),
    debtReserve: reserve(debtResult),
    collateralConfig: {
      decimals: collateralConfigResult.decimals,
      ltv: collateralConfigResult.ltv,
      liquidationThreshold: collateralConfigResult.liquidationThreshold
    },
    debtConfig: { decimals: debtConfigResult.decimals },
    debtVariableBorrowRate: debtReserveResult.variableBorrowRate,
    prices: { collateral: collateralPrice, debt: debtPrice },
    baseCurrencyUnit
  });
}

export function fetchAaveWethUsdcSnapshot(options) {
  return fetchAaveSnapshot({ ...options, network: 'ethereum', collateral: 'WETH', debt: 'USDC' });
}

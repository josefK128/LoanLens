import {
  AbiCoder, Contract, JsonRpcProvider, formatUnits, getAddress, keccak256
} from 'ethers';
import { validateSnapshot } from './snapshot.js';

const WAD = 10n ** 18n;
const ORACLE_PRICE_SCALE = 10n ** 36n;
const VIRTUAL_ASSETS = 1n;
const VIRTUAL_SHARES = 1_000_000n;
const SECONDS_PER_YEAR = 365n * 24n * 60n * 60n;
const MARKET_ID = /^0x[0-9a-fA-F]{64}$/;

export const MORPHO_BLUE_DEPLOYMENTS = Object.freeze({
  ethereum: Object.freeze({
    label: 'Ethereum',
    chainId: 1,
    morpho: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb'
  }),
  base: Object.freeze({
    label: 'Base',
    chainId: 8453,
    morpho: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb'
  })
});

const MORPHO_ABI = [
  'function idToMarketParams(bytes32 id) view returns (address loanToken,address collateralToken,address oracle,address irm,uint256 lltv)',
  'function position(bytes32 id,address user) view returns (uint256 supplyShares,uint128 borrowShares,uint128 collateral)',
  'function market(bytes32 id) view returns (uint128 totalSupplyAssets,uint128 totalSupplyShares,uint128 totalBorrowAssets,uint128 totalBorrowShares,uint128 lastUpdate,uint128 fee)'
];
const TOKEN_ABI = [
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)'
];
const ORACLE_ABI = ['function price() view returns (uint256)'];
const IRM_ABI = [
  'function borrowRateView((address loanToken,address collateralToken,address oracle,address irm,uint256 lltv) marketParams,(uint128 totalSupplyAssets,uint128 totalSupplyShares,uint128 totalBorrowAssets,uint128 totalBorrowShares,uint128 lastUpdate,uint128 fee) market) view returns (uint256)'
];

const mulDivDown = (x, y, d) => d === 0n ? 0n : x * y / d;
const mulDivUp = (x, y, d) => {
  if (d === 0n) throw new Error('Cannot divide by zero');
  if (x === 0n || y === 0n) return 0n;
  return (x * y - 1n) / d + 1n;
};

export function toBorrowAssetsUp(shares, totalBorrowAssets, totalBorrowShares) {
  return mulDivUp(shares, totalBorrowAssets + VIRTUAL_ASSETS, totalBorrowShares + VIRTUAL_SHARES);
}

export function wTaylorCompounded(ratePerSecond, elapsedSeconds) {
  const firstTerm = ratePerSecond * elapsedSeconds;
  const secondTerm = mulDivDown(firstTerm, firstTerm, 2n * WAD);
  const thirdTerm = mulDivDown(secondTerm, firstTerm, 3n * WAD);
  return firstTerm + secondTerm + thirdTerm;
}

export function accrueMorphoMarket(market, borrowRate, targetTimestamp) {
  const elapsed = BigInt(targetTimestamp) - BigInt(market.lastUpdate);
  if (elapsed <= 0n || borrowRate === 0n) return { ...market, interest: 0n, elapsed: elapsed > 0n ? elapsed : 0n };
  const interest = mulDivDown(
    BigInt(market.totalBorrowAssets),
    wTaylorCompounded(BigInt(borrowRate), elapsed),
    WAD
  );
  return {
    ...market,
    totalBorrowAssets: BigInt(market.totalBorrowAssets) + interest,
    totalSupplyAssets: BigInt(market.totalSupplyAssets) + interest,
    interest,
    elapsed
  };
}

export function computeMorphoMarketId(params) {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ['address', 'address', 'address', 'address', 'uint256'],
    [params.loanToken, params.collateralToken, params.oracle, params.irm, params.lltv]
  );
  return keccak256(encoded);
}

export function validateMorphoMarketId(marketId, params) {
  if (!MARKET_ID.test(marketId ?? '')) throw new Error('Morpho marketId must be a 32-byte hex value');
  const computed = computeMorphoMarketId(params);
  if (computed.toLowerCase() !== marketId.toLowerCase()) {
    throw new Error(`Morpho market parameters hash to ${computed}, not ${marketId}`);
  }
  return marketId;
}

function asNumber(value, decimals) {
  return Number(formatUnits(value, Number(decimals)));
}

export function buildMorphoSnapshot({
  deployment, marketId, borrower, block, params, position, market, oraclePrice,
  borrowRate, loanToken, collateralToken, loanTokenUsdPrice = 1
}) {
  validateMorphoMarketId(marketId, params);
  if (!Number.isFinite(loanTokenUsdPrice) || loanTokenUsdPrice <= 0) {
    throw new Error('loanTokenUsdPrice must be a positive finite number');
  }
  if (BigInt(market.lastUpdate) === 0n) throw new Error(`Morpho market ${marketId} does not exist`);
  if (BigInt(oraclePrice) <= 0n) throw new Error('Morpho oracle price must be positive');

  const accrued = accrueMorphoMarket(market, BigInt(borrowRate), BigInt(block.timestamp));
  const debtAssets = toBorrowAssetsUp(
    BigInt(position.borrowShares), accrued.totalBorrowAssets, BigInt(accrued.totalBorrowShares)
  );
  const collateralAssets = BigInt(position.collateral);
  const collateralValueLoanAssets = mulDivDown(collateralAssets, BigInt(oraclePrice), ORACLE_PRICE_SCALE);
  const collateralQuantity = asNumber(collateralAssets, collateralToken.decimals);
  const debtQuantity = asNumber(debtAssets, loanToken.decimals);
  const collateralValueLoan = asNumber(collateralValueLoanAssets, loanToken.decimals);
  const collateralValueUsd = collateralValueLoan * loanTokenUsdPrice;
  const debtValueUsd = debtQuantity * loanTokenUsdPrice;
  const lltv = Number(formatUnits(params.lltv, 18));
  const currentLtv = collateralValueLoanAssets === 0n
    ? (debtAssets === 0n ? 0 : 1e9)
    : Number(debtAssets * 10_000_000n / collateralValueLoanAssets) / 100_000;
  const healthFactor = debtAssets === 0n
    ? 1e9
    : Number(collateralValueLoanAssets * BigInt(params.lltv) * 1_000_000n / WAD / debtAssets) / 1_000_000;
  const headroomLoanAssets = collateralValueLoanAssets * BigInt(params.lltv) / WAD > debtAssets
    ? collateralValueLoanAssets * BigInt(params.lltv) / WAD - debtAssets
    : 0n;
  const liquidityLoanAssets = accrued.totalSupplyAssets > accrued.totalBorrowAssets
    ? accrued.totalSupplyAssets - accrued.totalBorrowAssets
    : 0n;
  const availableLoanAssets = headroomLoanAssets < liquidityLoanAssets ? headroomLoanAssets : liquidityLoanAssets;
  const annualBorrowRatePercent = Number(formatUnits(BigInt(borrowRate) * SECONDS_PER_YEAR, 18)) * 100;
  const collateralPriceUsd = collateralQuantity === 0 ? 0 : collateralValueUsd / collateralQuantity;

  return validateSnapshot({
    schemaVersion: 1,
    source: `${deployment.network}-rpc`,
    observedAt: new Date(Number(block.timestamp) * 1000).toISOString(),
    block: {
      number: block.number,
      hash: block.hash,
      timestamp: new Date(Number(block.timestamp) * 1000).toISOString()
    },
    positionRef: {
      id: `morpho-blue-${deployment.network}:${marketId}:${borrower}`,
      protocol: 'morpho-blue',
      chainId: deployment.chainId,
      deployment: deployment.morpho,
      marketId,
      borrower
    },
    metrics: {
      collateralValueUsd,
      debtValueUsd,
      availableBorrowsUsd: asNumber(availableLoanAssets, loanToken.decimals) * loanTokenUsdPrice,
      healthFactor,
      currentLtvPercent: currentLtv,
      protocolMaxLtvPercent: lltv * 100,
      liquidationThresholdPercent: lltv * 100,
      annualBorrowRatePercent
    },
    assets: {
      collateral: [{ symbol: collateralToken.symbol, quantity: collateralQuantity, priceUsd: collateralPriceUsd }],
      debt: [{ symbol: loanToken.symbol, quantity: debtQuantity, priceUsd: loanTokenUsdPrice }]
    },
    protocolData: {
      marketId,
      loanToken: params.loanToken,
      collateralToken: params.collateralToken,
      oracle: params.oracle,
      irm: params.irm,
      lltv: params.lltv.toString(),
      borrowShares: position.borrowShares.toString(),
      collateralAssets: position.collateral.toString(),
      totalBorrowAssetsBeforeAccrual: market.totalBorrowAssets.toString(),
      totalBorrowAssetsAfterAccrual: accrued.totalBorrowAssets.toString(),
      totalBorrowShares: accrued.totalBorrowShares.toString(),
      interestAccrued: accrued.interest.toString(),
      accrualSeconds: accrued.elapsed.toString(),
      oraclePrice: oraclePrice.toString(),
      loanTokenUsdPrice,
      loanTokenUsdPriceSource: loanToken.usdPriceSource ?? 'caller-supplied',
      liquidatable: debtAssets > collateralValueLoanAssets * BigInt(params.lltv) / WAD
    }
  });
}

export async function fetchMorphoSnapshot({
  rpcUrl, network = 'ethereum', marketId, borrower, blockTag = 'latest', loanTokenUsdPrice
}) {
  const deploymentEntry = MORPHO_BLUE_DEPLOYMENTS[String(network).toLowerCase()];
  if (!deploymentEntry) throw new Error(`Unsupported Morpho network: ${network}`);
  if (!rpcUrl) throw new Error(`A ${deploymentEntry.label} RPC URL is required`);
  if (!MARKET_ID.test(marketId ?? '')) throw new Error('Morpho marketId must be a 32-byte hex value');
  const user = getAddress(borrower);
  const provider = new JsonRpcProvider(rpcUrl, deploymentEntry.chainId, { staticNetwork: true });
  const providerNetwork = await provider.getNetwork();
  if (providerNetwork.chainId !== BigInt(deploymentEntry.chainId)) {
    throw new Error(`RPC is connected to chain ${providerNetwork.chainId}, expected ${deploymentEntry.label} (${deploymentEntry.chainId})`);
  }
  const resolvedBlock = blockTag === 'latest' ? await provider.getBlockNumber() : Number(blockTag);
  if (!Number.isSafeInteger(resolvedBlock) || resolvedBlock <= 0) throw new Error('blockTag must be a positive block number or latest');
  const call = { blockTag: resolvedBlock };
  const morpho = new Contract(deploymentEntry.morpho, MORPHO_ABI, provider);
  const [block, paramsResult, positionResult, marketResult] = await Promise.all([
    provider.getBlock(resolvedBlock),
    morpho.idToMarketParams(marketId, call),
    morpho.position(marketId, user, call),
    morpho.market(marketId, call)
  ]);
  if (!block) throw new Error(`Block ${resolvedBlock} was not found`);
  const params = {
    loanToken: paramsResult.loanToken,
    collateralToken: paramsResult.collateralToken,
    oracle: paramsResult.oracle,
    irm: paramsResult.irm,
    lltv: paramsResult.lltv
  };
  validateMorphoMarketId(marketId, params);
  const market = {
    totalSupplyAssets: marketResult.totalSupplyAssets,
    totalSupplyShares: marketResult.totalSupplyShares,
    totalBorrowAssets: marketResult.totalBorrowAssets,
    totalBorrowShares: marketResult.totalBorrowShares,
    lastUpdate: marketResult.lastUpdate,
    fee: marketResult.fee
  };
  const loanTokenContract = new Contract(params.loanToken, TOKEN_ABI, provider);
  const collateralTokenContract = new Contract(params.collateralToken, TOKEN_ABI, provider);
  const oracle = new Contract(params.oracle, ORACLE_ABI, provider);
  const metadataReads = [
    loanTokenContract.decimals(call), loanTokenContract.symbol(call),
    collateralTokenContract.decimals(call), collateralTokenContract.symbol(call),
    oracle.price(call)
  ];
  const rateRead = params.irm === '0x0000000000000000000000000000000000000000'
    ? Promise.resolve(0n)
    : new Contract(params.irm, IRM_ABI, provider).borrowRateView(params, market, call);
  const [loanDecimals, loanSymbol, collateralDecimals, collateralSymbol, oraclePrice, borrowRate] =
    await Promise.all([...metadataReads, rateRead]);
  const inferredStablePrice = ['USDC', 'USDT', 'GHO'].includes(loanSymbol) ? 1 : undefined;
  const usdPrice = loanTokenUsdPrice ?? inferredStablePrice;
  if (usdPrice === undefined) {
    throw new Error(`loanTokenUsdPrice is required for ${loanSymbol} debt markets`);
  }

  return buildMorphoSnapshot({
    deployment: { ...deploymentEntry, network: String(network).toLowerCase() },
    marketId,
    borrower: user,
    block,
    params,
    position: {
      supplyShares: positionResult.supplyShares,
      borrowShares: positionResult.borrowShares,
      collateral: positionResult.collateral
    },
    market,
    oraclePrice,
    borrowRate,
    loanToken: {
      symbol: loanSymbol,
      decimals: loanDecimals,
      usdPriceSource: loanTokenUsdPrice === undefined ? 'stablecoin-par-assumption' : 'caller-supplied'
    },
    collateralToken: { symbol: collateralSymbol, decimals: collateralDecimals },
    loanTokenUsdPrice: usdPrice
  });
}

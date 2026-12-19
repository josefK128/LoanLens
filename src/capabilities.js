const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export const CAPABILITY_REGISTRY = deepFreeze({
  networks: {
    ethereum: {
      id: 'ethereum',
      label: 'Ethereum',
      chainId: 1,
      nativeCurrency: 'ETH'
    },
    base: {
      id: 'base',
      label: 'Base',
      chainId: 8453,
      nativeCurrency: 'ETH'
    }
  },
  protocols: {
    'aave-v3': {
      id: 'aave-v3',
      label: 'Aave V3',
      networks: {
        ethereum: {
          deployment: {
            pool: '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2',
            dataProvider: '0x0a16f2FCC0D44FaE41cc54e079281D84A363bECD',
            oracle: '0x54586bE62E3c3580375aE3723C145253060Ca0C2'
          },
          assets: {
            WETH: { symbol: 'WETH', address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2' },
            WBTC: { symbol: 'WBTC', address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599' },
            cbBTC: { symbol: 'cbBTC', address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf' },
            USDC: { symbol: 'USDC', address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' }
          },
          pairs: [
            { id: 'WETH-USDC', collateral: 'WETH', debt: 'USDC' },
            { id: 'WBTC-USDC', collateral: 'WBTC', debt: 'USDC' },
            { id: 'cbBTC-USDC', collateral: 'cbBTC', debt: 'USDC' }
          ]
        },
        base: {
          deployment: {
            pool: '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5',
            dataProvider: '0x0F43731EB8d45A581f4a36DD74F5f358bc90C73A',
            oracle: '0x2Cc0Fc26eD4563A5ce5e8bdcfe1A2878676Ae156'
          },
          assets: {
            WETH: { symbol: 'WETH', address: '0x4200000000000000000000000000000000000006' },
            cbBTC: { symbol: 'cbBTC', address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf' },
            USDC: { symbol: 'USDC', address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' }
          },
          pairs: [
            { id: 'WETH-USDC', collateral: 'WETH', debt: 'USDC' },
            { id: 'cbBTC-USDC', collateral: 'cbBTC', debt: 'USDC' }
          ]
        }
      }
    },
    'morpho-blue': {
      id: 'morpho-blue',
      label: 'Morpho Blue',
      discovery: 'borrower',
      networks: {
        ethereum: { deployment: { morpho: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb' }, assets: {}, pairs: [] },
        base: { deployment: { morpho: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb' }, assets: {}, pairs: [] }
      }
    }
  }
});

function required(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required`);
  return value.trim();
}

function canonicalAssetSymbol(assets, value, label) {
  const requested = required(value, label).toLowerCase();
  const symbol = Object.keys(assets).find((candidate) => candidate.toLowerCase() === requested);
  if (!symbol) throw new Error(`Unsupported ${label}: ${value}`);
  return symbol;
}

export function resolveCapability({ protocol, network, collateral, debt }) {
  const protocolId = required(protocol, 'protocol').toLowerCase();
  const networkId = required(network, 'network').toLowerCase();
  const protocolEntry = CAPABILITY_REGISTRY.protocols[protocolId];
  if (!protocolEntry) throw new Error(`Unsupported protocol: ${protocol}`);
  const networkEntry = CAPABILITY_REGISTRY.networks[networkId];
  const deploymentEntry = protocolEntry.networks[networkId];
  if (!networkEntry || !deploymentEntry) {
    throw new Error(`${protocolEntry.label} is not supported on ${network}`);
  }
  const collateralSymbol = canonicalAssetSymbol(deploymentEntry.assets, collateral, 'collateral');
  const debtSymbol = canonicalAssetSymbol(deploymentEntry.assets, debt, 'debt');
  const pair = deploymentEntry.pairs.find(
    (candidate) => candidate.collateral === collateralSymbol && candidate.debt === debtSymbol
  );
  if (!pair) {
    const choices = deploymentEntry.pairs.map((candidate) => candidate.id).join(', ');
    throw new Error(`Unsupported ${networkEntry.label} ${protocolEntry.label} pair: ${collateralSymbol}-${debtSymbol}. Supported pairs: ${choices}`);
  }
  return {
    protocol: protocolId,
    protocolLabel: protocolEntry.label,
    network: networkId,
    networkLabel: networkEntry.label,
    chainId: networkEntry.chainId,
    deployment: deploymentEntry.deployment,
    pair,
    collateralAsset: deploymentEntry.assets[collateralSymbol],
    debtAsset: deploymentEntry.assets[debtSymbol]
  };
}

export function listCapabilities() {
  const capabilities = [];
  for (const [protocol, protocolEntry] of Object.entries(CAPABILITY_REGISTRY.protocols)) {
    for (const [network, deploymentEntry] of Object.entries(protocolEntry.networks)) {
      const networkEntry = CAPABILITY_REGISTRY.networks[network];
      capabilities.push({
        protocol,
        protocolLabel: protocolEntry.label,
        network,
        networkLabel: networkEntry.label,
        chainId: networkEntry.chainId,
        discovery: protocolEntry.discovery ?? null,
        pairs: deploymentEntry.pairs.map((pair) => ({ ...pair }))
      });
    }
  }
  return capabilities;
}

export function validateCapabilityRegistry() {
  for (const protocolEntry of Object.values(CAPABILITY_REGISTRY.protocols)) {
    for (const [network, deploymentEntry] of Object.entries(protocolEntry.networks)) {
      if (!CAPABILITY_REGISTRY.networks[network]) throw new Error(`Unknown network in capability registry: ${network}`);
      for (const [name, address] of Object.entries(deploymentEntry.deployment)) {
        if (!ADDRESS.test(address)) throw new Error(`Invalid ${name} address for ${network}`);
      }
      for (const asset of Object.values(deploymentEntry.assets)) {
        if (!ADDRESS.test(asset.address)) throw new Error(`Invalid ${asset.symbol} address for ${network}`);
      }
      for (const pair of deploymentEntry.pairs) {
        if (!deploymentEntry.assets[pair.collateral] || !deploymentEntry.assets[pair.debt]) {
          throw new Error(`Pair ${pair.id} references an unknown asset`);
        }
      }
    }
  }
  return true;
}


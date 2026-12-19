# Aave V3 guide

This guide explains how LoanLens interprets an Aave V3 borrowing position and what can be independently checked. It supplements the general [LoanLens README](../../README.md); installation, startup, shared dashboard terms, and scenario behavior remain documented there.

LoanLens is read-only. It does not connect a wallet, request signing authority, or submit transactions.

## Current LoanLens support

| Setting | Supported value |
| --- | --- |
| Protocol | Aave V3 |
| Network | Ethereum mainnet and Base |
| Collateral selection | Ethereum: WETH, WBTC, cbBTC; Base: WETH, cbBTC |
| Debt selection | USDC |
| Operation | Read-only, block-pinned inspection |

The adapter is registry-driven. Additional assets and networks should be added as verified capability entries rather than separate Aave adapters.

## Position identity

An Aave V3 position is identified by the EVM chain ID, the verified Aave Pool deployment on that chain, and the borrower account address.

The borrower address is used in Aave's account-data and reserve-data reads; it is not a separate loan-contract address. If a smart account, integration contract, or proxy owns the on-chain position, that contract address - not necessarily the human user's visible wallet - is the borrower to inspect.

The snapshot records chain ID, Pool deployment, borrower, block number, block hash, block timestamp, and observation time.

## Account-wide values versus selected assets

Aave reports risk for the borrower's complete account in one Pool deployment. LoanLens therefore shows two related but potentially different views:

1. **Account-wide values** come from `Pool.getUserAccountData`. They include all assets Aave counts as collateral and all debt in that Pool.
2. **Selected-asset values** come from reserve-level reads for the collateral and debt assets selected in LoanLens. Ethereum supports WETH, WBTC, or cbBTC collateral with USDC debt; Base supports WETH or cbBTC collateral with USDC debt.

If the borrower supplies or borrows other assets, selected collateral and USDC quantities will not necessarily add up to the account totals. The account-wide health factor remains Aave's liquidation-safety measure for that account.

## Terminology

### Pool

The Aave market contract through which account data and lending operations are exposed. A Pool deployment is chain- and market-specific. Its address must come from Aave's current official registry.

### Reserve

The configuration and accounting for one asset in an Aave market. It includes token decimals, collateral and borrowing eligibility, LTV, liquidation threshold, liquidation bonus, caps, and interest-rate data.

### Supplied balance and aToken

When an asset is supplied, the user's position is represented by an aToken balance. The current adapter reads the selected collateral's `currentATokenBalance`. A supplied asset contributes borrowing power only when eligible and enabled as collateral for that user.

### Debt balance and variable debt token

Aave debt is tracked per reserve. Variable debt grows as interest accrues. Some deployments also expose stable-debt fields. LoanLens adds the selected debt reserve's stable and variable debt balances for the selected quantity, while using Aave's account total debt for account risk. Both collateral and debt decimals are read from reserve configuration.

### Base currency

Aave returns account totals and oracle prices in a deployment-defined base unit. LoanLens reads and validates `BASE_CURRENCY_UNIT` before scaling Ethereum or Base results into USD. Do not assume oracle decimals without checking the deployment.

### Current LTV

```text
current LTV = total debt value / total collateral value
```

It describes current leverage, not the permitted maximum or liquidation boundary.

### Reserve LTV

The configured reserve LTV determines how much borrowing power collateral normally contributes. The displayed `Max` value comes from the selected reserve. A multi-collateral account's effective limit can differ because reserve weights and E-Mode apply across the account.

### Liquidation threshold

Each collateral reserve has a liquidation threshold. Aave combines enabled collateral and applicable configuration into the borrower's `currentLiquidationThreshold`. The selected reserve threshold is asset metadata; the account effective threshold is relevant to account health.

### Health factor

Conceptually:

```text
health factor = weighted collateral at liquidation threshold / total debt
```

- Above `1`: above the liquidation boundary.
- Equal to `1`: at the boundary.
- Below `1`: eligible for liquidation.

LoanLens's `OK`, `WARNING`, and `CRITICAL` labels are its own monitoring policy and do not replace Aave's liquidation rule.

### Available borrowing capacity

`availableBorrowsBase` is Aave's account-wide estimate of borrowing power remaining. It is not a recommended borrowing amount. Borrowing more reduces health, while prices, interest, configuration, and E-Mode can change the value.

### Liquidation buffer

LoanLens currently estimates:

```text
max(0, account collateral value x selected reserve liquidation threshold - account debt value)
```

This is simplified. In a multi-collateral or E-Mode account it can differ from the exact boundary because Aave uses the effective weighted threshold. Health factor and `currentLiquidationThreshold` are authoritative for account interpretation.

### Variable borrow APR

The adapter displays the selected debt reserve's current variable borrow rate as an APR. It is a point-in-time rate, not a forecast. Other debt reserves or rate types can accrue differently.

### E-Mode

Efficiency Mode applies category-specific permissions and risk parameters. Current Aave documentation describes categories with their own LTV, liquidation threshold, liquidation bonus, and asset permissions. Exact effective limits require the user's active E-Mode state and category, not only base reserve configuration.

### Isolation terminology and versioning

Legacy Aave V3 interfaces can contain Isolation Mode fields and debt ceilings. Current Aave documentation says legacy Isolation Mode was removed in V3.7 and replaced by isolated E-Mode categories. Treat these checks as deployment-version-sensitive.

## Current live-read process

LoanLens resolves one block and pins all reads to it. The generalized Aave adapter obtains:

1. block number, hash, and timestamp;
2. account totals, effective LTV and liquidation threshold, available borrowing, and health factor;
3. selected collateral and debt reserve balances;
4. decimals for both assets plus collateral LTV and liquidation threshold;
5. the selected debt reserve's variable borrow rate;
6. selected collateral and debt oracle prices; and
7. the oracle base-currency unit.

Pinning makes values consistent with one chain state. It does not make them current after a newer block appears.

## Verification checklist

### Identity and source

- [ ] RPC chain ID is expected.
- [ ] Pool, data-provider, and oracle match Aave's official registry.
- [ ] Borrower is the actual on-chain position owner.
- [ ] Block number, hash, and timestamp match the RPC.
- [ ] Every read uses the same block tag.

### Units and assets

- [ ] Token addresses match intended assets on that chain.
- [ ] Quantities use reported decimals, not symbol assumptions.
- [ ] Oracle values use the reported base-currency unit.
- [ ] Selected collateral is enabled for the borrower.
- [ ] Stable and variable debt are identified before combination.

### Account risk

- [ ] Totals, available borrowing, effective LTV, effective liquidation threshold, and health factor match `getUserAccountData` at the same block.
- [ ] Selected-asset quantities are separate from account totals.
- [ ] Active E-Mode and category parameters are checked.
- [ ] Legacy isolation fields are interpreted for the deployed version.
- [ ] A reserve threshold is not presented as the exact threshold of a mixed-asset account.

### Rates and freshness

- [ ] APR comes from the selected debt reserve and is labeled variable and point-in-time.
- [ ] Observation time is the block timestamp, not merely local fetch time.
- [ ] RPC failure, missing history, and stale data cannot become an `OK` result.

## Capability expansion policy

The completed registry-driven adapter follows these rules when adding another asset or network:

- resolve addresses and decimals per chain;
- fetch selected collateral configuration and debt balances/rates;
- retain account-wide totals and risk metrics;
- label selected-asset detail separately;
- include E-Mode and version checks; and
- add deterministic conversion tests and block-pinned fixtures.

## Official references

- [Aave V3 overview](https://www.aave.com/docs/aave-v3/overview)
- [Aave V3 Pool and `getUserAccountData`](https://aave.com/docs/aave-v3/smart-contracts/pool?language=en)
- [Aave V3 market data](https://www.aave.com/docs/aave-v3/markets/data)
- [Aave V3 user positions](https://www.aave.com/docs/aave-v3/markets/positions)
- [Aave contract addresses](https://www.aave.com/docs/reference/addresses)
- [Aave protocol parameters](https://aave.com/docs/reference/parameters)
- [Aave glossary](https://www.aave.com/docs/resources/glossary)
- [Aave E-Mode guide](https://aave.com/help/borrowing/e-mode)

Deployments and documentation change. Recheck official addresses, interfaces, and parameters whenever adding a network or asset.

# Morpho Blue guide

This guide defines the Morpho Blue concepts used by LoanLens and lists the information required to verify a live position. It supplements the general [LoanLens README](../../README.md).

LoanLens is read-only. It does not connect a wallet, request signing authority, or submit transactions.

## Current LoanLens support

LoanLens now has an exact-market, read-only adapter for Ethereum and Base. It accepts a borrower and 32-byte market ID, verifies the ID against the five recovered market parameters, pins reads to one block, accrues the market, converts borrow shares with Morpho rounding, and emits the shared LoanLens snapshot.

Borrower-based discovery is available in the browser UI. It queries Morpho's REST API for active positions on the selected network, retains positions with debt, and enriches them with market and token metadata so the borrower can choose a readable exact market. The selected market is then verified and analyzed through pinned on-chain reads. Exact-market monitoring also remains available through `monitor-live`.

## Position identity

A Morpho Blue borrowing position is identified by:

- the EVM chain ID;
- the verified Morpho Blue deployment on that chain;
- the exact 32-byte market ID; and
- the borrower or on-chain position-owner address.

All four values matter. A token pair is not unique: markets with the same loan and collateral tokens can use different oracles, interest-rate models, or liquidation loan-to-value values.

If a smart account, callback contract, proxy, or integration owns the position, that address - not necessarily the human user's visible wallet - must be read.

```text
protocol: morpho-blue
chainId: <positive integer>
deployment: <verified Morpho address>
marketId: <0x plus 64 hexadecimal characters>
borrower: <20-byte EVM address>
```

## An isolated market, not an account-wide loan

Morpho Blue positions are market-specific. Collateral in one market secures debt in that market and is not automatically cross-margined with another. A borrower can have independent positions with different assets, oracles, rates, and liquidation thresholds.

LoanLens should produce one snapshot per borrower and market ID. A portfolio view can aggregate above that boundary but must not merge independent liquidation calculations.

## The five market parameters

1. **Loan token** - the asset supplied by lenders and borrowed by borrowers.
2. **Collateral token** - the asset securing the loan.
3. **Oracle** - the contract pricing collateral in loan-token terms.
4. **IRM** - the interest-rate-model contract.
5. **LLTV** - the liquidation loan-to-value limit, stored with 18-decimal WAD scaling.

The market ID is the `bytes32` Keccak-256 hash of the encoded parameters. Morpho exposes `idToMarketParams` to recover parameters from an ID. An adapter must verify that supplied ID and recovered parameters agree.

## Terminology

### Market ID

The immutable identifier derived from the five parameters. It is not the deployment address, borrower address, or token-pair label. Displaying only `USDC / cbBTC` is insufficient.

### Market state

The market records total supply assets/shares, total borrow assets/shares, last update, and fee. Stored asset totals reflect interest accrued through the last accrual event; an accurate read applies expected accrual to the target block or uses an official accrued-state fetcher.

### Position

The borrower's state in one market. Relevant fields include collateral and borrow shares. Supply shares held by the same address are lender accounting and separate from collateral securing the borrow.

### Collateral

The amount of the market's collateral token supplied by the borrower. It is market-specific and, under Morpho Blue, does not itself earn supply yield.

### Loan token

The asset borrowed. Debt, interest, liquidity, and collateral value are expressed in loan-token units before optional USD conversion.

### Borrow shares

Debt participation stored by the position. Shares are not a token quantity. Current debt is calculated from borrower shares and the market's accrued total borrow assets/shares using Morpho's required rounding behavior.

### Accrued borrow assets

The current loan-token amount owed after converting shares with interest-accrued market state. This is the debt LoanLens should normalize. An indexer balance from the last event can understate debt after further interest accrual.

### Oracle price

The market oracle prices collateral in loan-token terms using Morpho scaling; it is not necessarily USD. Liquidation risk should first use the native collateral-to-loan relationship. USD display requires separately identified, block-consistent price sources.

### Collateral value in loan-token units

```text
collateral value in loan token = collateral amount x oracle price / oracle price scale
```

Use integer-safe arithmetic and applicable oracle semantics. Do not assume one implementation or decimal convention for every market.

### LTV

```text
LTV = accrued borrowed amount / collateral value in loan-token units
```

The result applies to one borrower in one market and must not incorporate another market's assets.

### LLTV

Liquidation loan-to-value is the immutable boundary. Morpho documents liquidation eligibility when LTV is greater than or equal to LLTV. It is stored as an 18-decimal WAD. LLTV is not a recommended borrowing target.

### Health factor

```text
health factor = collateral value in loan-token units x LLTV / accrued borrowed amount
```

- Above `1`: below the liquidation boundary.
- Equal to `1`: at the boundary.
- Below `1`: eligible for liquidation.
- No debt: not applicable or effectively unbounded, rather than an arbitrary finite number.

LoanLens policy labels can be shared across protocols, but the adapter must retain Morpho's exact LTV/LLTV rule.

### IRM

The interest-rate model determines variable borrow-rate behavior from market state such as utilization. Its address is part of market identity. The instantaneous rate is not guaranteed to remain constant over a scenario horizon.

### Utilization and liquidity

Utilization relates borrowed assets to supplied loan assets and influences the rate. Available liquidity affects new borrowing and withdrawals, but does not determine liquidation eligibility by itself.

### Market discovery

Discovery finds all market IDs in which an address may have a position. Morpho's API can locate candidates efficiently, but results are leads. Before monitoring, confirm chain, deployment, ID, parameters, borrower, balances, oracle, and accrued risk on-chain.

## Proposed live-read process

A Morpho adapter should pin canonical reads to one block and:

1. verify chain ID and deployment;
2. validate borrower and 32-byte market ID;
3. recover the five parameters and verify the market ID;
4. read the borrower's position;
5. read market totals, shares, update time, fee, and IRM state;
6. calculate accrued market state at the pinned block;
7. convert borrow shares into accrued loan assets with correct rounding;
8. read the market oracle at the same block;
9. calculate collateral value, LTV, LLTV, and health factor;
10. obtain token metadata and current variable rate; and
11. record block identity, parameters, raw inputs, and normalized outputs.

The official Morpho SDK's accrued entities are preferable to independently reimplementing every rounding and accrual rule, provided LoanLens pins the underlying block and verifies identity.

## Verification checklist

### Identity and source

- [ ] RPC chain ID is expected.
- [ ] Deployment matches Morpho's official information.
- [ ] Market ID is exactly 32 bytes.
- [ ] Borrower is the actual position owner.
- [ ] Recovered parameters resolve to the supplied market ID.
- [ ] Canonical and oracle reads use one block tag.
- [ ] Block number, hash, and timestamp are recorded.

### Market parameters

- [ ] Loan and collateral addresses match intended assets on the selected chain.
- [ ] Token decimals come from verified metadata/contracts, not symbols alone.
- [ ] Oracle, IRM, and LLTV match recovered parameters.
- [ ] LLTV uses 18-decimal WAD scaling.
- [ ] Token pair is never substituted for market ID.

### Position and accrual

- [ ] Raw collateral and borrow shares match the position read.
- [ ] Market totals and last-update data share the block context.
- [ ] Interest is accrued to the observation block before debt conversion.
- [ ] Share-to-asset conversion uses Morpho rounding rules.
- [ ] Zero debt avoids division by zero and has appropriate health semantics.

### Oracle and risk

- [ ] Oracle scaling follows applicable Morpho/oracle semantics.
- [ ] Collateral is valued in loan-token units before risk calculations.
- [ ] LTV is compared with the exact market LLTV.
- [ ] Liquidation eligibility uses the equality boundary correctly.
- [ ] Any USD values identify an additional price source and block.
- [ ] Missing/invalid price produces unavailable/error, never `OK`.

### Discovery and freshness

- [ ] Indexed candidates are validated on-chain before saving.
- [ ] Each candidate shows chain, deployment, market ID, borrower, assets, oracle, IRM, and LLTV.
- [ ] The UI distinguishes markets sharing a token pair.
- [ ] Indexer timestamps and canonical block are not conflated.
- [ ] Stale data, RPC failure, and accrual failure are explicit.

## Normalization into LoanLens

| LoanLens field | Morpho source or calculation |
| --- | --- |
| Position ID | Chain, deployment, market ID, and borrower |
| Collateral quantity | Position collateral in collateral-token units |
| Collateral value | Oracle-derived value; USD only with a separate source |
| Debt quantity | Accrued borrow assets in loan-token units |
| Current LTV | Accrued debt divided by collateral value in loan-token units |
| Liquidation LTV | Market LLTV |
| Health factor | Collateral value times LLTV divided by accrued debt |
| Borrow APR | Current rate from accrued market and IRM state |
| Available borrowing | Maximum permitted debt less accrued debt, subject to liquidity and rounding |
| Observation | Pinned block number, hash, timestamp, and fetch metadata |

Common field names do not make acquisition semantics identical. Retain protocol data so users can audit market ID, parameters, shares, oracle value, and accrual inputs.

## Recommended implementation stages

1. **Implemented:** accept exact chain, borrower, and market ID manually.
2. **Implemented:** validate identity and return an accrued, block-pinned snapshot.
3. Expand fixtures with no-debt, near-LLTV, equality, and liquidatable cases.
4. Reconcile selected live positions against the official SDK and interface.
5. Borrower-based discovery through Morpho's API is implemented; continue live reconciliation and operational monitoring of the REST schema.
6. Validate each discovered candidate on-chain before saving it.
7. Expose a curated set of verified markets in the browser UI.

## Official references

- [Morpho Blue contract reference](https://docs.morpho.org/developers/contracts/blue/)
- [Morpho collateral, LTV, LLTV, and health](https://docs.morpho.org/developers/blue/concepts/ltv/)
- [Morpho SDK and accrued entities](https://docs.morpho.org/developers/sdks/morpho-sdk/)
- [Morpho Blue concepts](https://docs.morpho.org/learn/concepts/blue/)
- [Morpho market-data tutorial](https://docs.morpho.org/developers/blue/tutorials/get-data/)
- [Morpho market-position health API](https://docs.morpho.org/api/markets/get-market-positions-health/)

Deployments, APIs, SDKs, and documentation can change. Verify official deployment addresses, SDK behavior, contract interfaces, and API freshness during implementation.

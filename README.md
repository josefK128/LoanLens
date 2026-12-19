# LoanLens

LoanLens is a local, read-only application with two workspaces: an on-chain position dashboard and a hypothetical Scenario Projector. Live adapters inspect supported Aave V3 and Morpho Blue positions on Ethereum and Base. Built-in fixtures let you use both interfaces without an RPC provider.

LoanLens never connects a wallet, requests a private key, or submits a transaction.

## Requirements

- Node.js 20 or newer
- npm
- An Ethereum and/or Base JSON-RPC endpoint for the live networks you intend to inspect; demo mode does not need one

Check your Node.js version:

```powershell
node --version
```

## Install and start

From the project directory (`loanlens`):

```powershell
npm install
npm start
```

Open <http://127.0.0.1:4173> in a browser. Stop the server with `Ctrl+C` in the terminal.

To select another port or listening address:

```powershell
node loanlens.js ui --port 8080
node loanlens.js ui --host 0.0.0.0 --port 8080
```

The default `127.0.0.1` address only exposes LoanLens to the local computer. Binding to `0.0.0.0` makes it reachable from the network; only do this on a network you trust.

## Use the dashboard

### Explore demo positions

LoanLens opens with a deterministic healthy position. Use the controls above the metrics to switch between:

- **Healthy** — 40% LTV and a 1.80 health factor
- **At risk** — 65% LTV and a 1.30 health factor

These fixtures are useful for demonstrations, screenshots, interface testing, and offline scenario analysis.

### Load a live position

1. Select **Load live position**.
2. Choose the network and protocol.
3. For Aave, choose a supported pair and enter the borrower. For Morpho, enter the borrower, discover active markets, and select the exact market.
4. Optionally enter the selected network's RPC URL. If the server has `ETHEREUM_RPC_URL` or `BASE_RPC_URL` configured, leave this field blank.
5. Select **Analyze position**.

To keep an RPC provider credential out of the browser and shell history, set it before starting LoanLens:

```powershell
$env:ETHEREUM_RPC_URL = 'https://your-ethereum-rpc.example'
$env:BASE_RPC_URL = 'https://your-base-rpc.example'
npm start
```

The dashboard reports:

- **Collateral and debt values** — the current USD value of everything Aave counts as collateral for the borrower and the borrower's total outstanding Aave debt. These are account-level values reported by Aave, not merely the value of the selected WETH collateral and USDC debt. The smaller asset labels show the selected WETH aToken balance and USDC stable-plus-variable debt balance; LoanLens values those quantities with Aave oracle prices, so they may not add up to the account totals when the borrower has other supplied or borrowed assets.
- **Current LTV** — the loan-to-value ratio, calculated as total debt value divided by total collateral value and expressed as a percentage. For example, $40,000 of debt against $100,000 of collateral is a 40% LTV. A higher LTV means less room for collateral prices to fall. The displayed `Max` value is the selected collateral reserve's protocol LTV setting: the normal borrowing limit for that asset, not the liquidation point and not necessarily the borrower's effective account-level limit when several collateral assets are present.
- **Health factor and risk assessment** — Aave's account-level measure of liquidation safety. Conceptually, it is the collateral value adjusted by the account's effective liquidation threshold, divided by total debt. A value above 1 means the account is above its liquidation boundary; 1 means it is at the boundary; below 1 means it is eligible for liquidation. LoanLens labels a position `OK`, `WARNING`, or `CRITICAL` using its own display policy: health factor at or below 1.50 is a warning, at or below 1.25 is critical, and an LTV at or above 60% is also a warning. These labels are LoanLens alerts, not Aave protocol states or guarantees against liquidation.
- **Available borrowing capacity** — Aave's estimate, in USD, of how much additional debt the account can take on before reaching its current borrowing limit. It reflects the whole account, its enabled collateral, asset LTV settings, and existing debt. It is not cash on hand, a promised credit line, or the amount that can be borrowed safely without reducing the health factor; market movements and protocol configuration can change it.
- **Liquidation buffer and threshold** — the threshold is the selected collateral reserve's liquidation-threshold percentage: the debt-to-collateral boundary beyond which collateral can become liquidatable. The buffer is LoanLens's USD estimate of the remaining distance to that boundary, calculated as `collateral value × liquidation threshold − debt value` and floored at zero. A larger buffer indicates more room, while zero means the estimate is at or beyond the boundary. For a multi-collateral account, Aave's health factor uses an account-weighted effective threshold, so the selected WETH threshold and this simplified buffer may differ from the account's exact liquidation boundary.
- **Net equity and capital allocation** — net equity is collateral value minus debt value: the account value notionally remaining after repaying all displayed debt at current oracle values, before transaction costs, slippage, interest changes, taxes, or liquidation penalties. The allocation chart splits total collateral value into that net-equity portion and the debt-financed portion. It is a balance-sheet visualization, not a recommendation for allocating an investment portfolio; if debt exceeds collateral, the chart floors the equity share at 0%.
- **Current variable borrow APR** — the selected USDC reserve's current annualized variable borrowing rate. APR describes the present rate without assuming intra-year compounding. LoanLens uses it as the rate on the scenario's entire starting debt, although an account containing stable-rate debt or debt in other assets may accrue at different rates. The rate can change after the observation block and is not a forecast.
- **Observation time and block** — the timestamp and block number of the Ethereum or Base block from which the live snapshot was read. All contract calls for a live read are pinned to that block, making the displayed values internally consistent with one blockchain state. The observation time is the block timestamp, not the user's local refresh time; a new block or later oracle update can produce different values.

Live reads are pinned to a single block so the displayed values are internally consistent.

### Run a scenario

The compact **Scenario Lab** starts with the currently loaded position and provides collateral-change and horizon controls. Select **Open full Scenario Projector** for the dedicated workspace, where you can adjust:

- **Annual collateral change** from −50% to +75% — the assumed compound annual percentage change in collateral value, converted to monthly-equivalent steps in the full Projector.
- **Projection horizon** from 1 to 10 years — the full Projector models the path in monthly steps and keeps the observed snapshot locked as its baseline.
- **Explicit assumptions** — collateral change, borrow rate, recurring debt payments, an immediate debt payment, and a collateral-value adjustment are editable and labeled as hypothetical.
- **Risk-aware results** — projected collateral, debt, equity, LTV, health factor, liquidation buffer, and the first warning or liquidation-boundary month are shown alongside the current values.
- **Scenario comparison** — Bear, Base, and Bull cases use the same baseline and payment assumptions so their outcomes can be compared consistently.

LoanLens recalculates projected collateral, debt with accrued interest and configured payments, equity, profit or loss, LTV, health factor, liquidation buffer, and risk-boundary timing. Scenario calculations do not alter the source position or submit transactions.

## Command-line usage

Show the complete command summary:

```powershell
node loanlens.js --help
```

### Monitor a fixture

```powershell
npm run monitor-fixture
```

Or supply a fixture directly:

```powershell
node loanlens.js monitor fixtures/aave-healthy.json
node loanlens.js monitor fixtures/aave-warning.json
```

### Run a fixture scenario

```powershell
npm run scenario-fixture-appr
```

Custom assumptions:

```powershell
node loanlens.js scenario fixtures/aave-healthy.json --appreciation 25 --years 3
```

`--appreciation` is an annual percentage. `--years` must be at least one month (`0.0833`).

### Monitor a live Aave account

```powershell
$env:ETHEREUM_RPC_URL = 'https://your-ethereum-rpc.example'
node loanlens.js monitor-live --protocol aave-v3 --network ethereum --loan 0xYourBorrowerAddress --collateral WETH --debt USDC
```

The endpoint can instead be supplied with `--rpc-url`, although an environment variable is safer because it avoids storing provider credentials in shell history:

```powershell
node loanlens.js monitor-live --protocol aave-v3 --network ethereum --loan 0xYourBorrowerAddress --collateral WETH --debt USDC --rpc-url https://your-ethereum-rpc.example
```

For Aave on Base, set `BASE_RPC_URL` and select one of the verified Base pairs:

```powershell
$env:BASE_RPC_URL = 'https://your-base-rpc.example'
node loanlens.js monitor-live --protocol aave-v3 --network base --loan 0xYourBorrowerAddress --collateral cbBTC --debt USDC
```

If you independently know the position's origination block, compare it with the current state:

```powershell
node loanlens.js monitor-live --protocol aave-v3 --network ethereum --loan 0xYourBorrowerAddress --collateral WETH --debt USDC --origin-block 12345678
```

LoanLens labels this as a caller-supplied baseline. Original LTV and health factor cannot be reliably inferred from current state alone.

The implemented Ethereum Aave pairs are `WETH-USDC`, `WBTC-USDC`, and `cbBTC-USDC`. The implemented Base pairs are `WETH-USDC` and `cbBTC-USDC`. The capability registry is exposed at `GET /api/capabilities`; UI selectors consume that endpoint rather than duplicating the pair list.

## Test

Run the complete test suite:

```powershell
npm test
```

The tests cover snapshot validation, assessments, scenario math, capability resolution, asset-decimal scaling, position normalization, dashboard delivery, and scenario API behavior.

## Protocol guides

The dashboard normalizes both protocols into a common position snapshot, but Aave V3 and Morpho Blue do not identify, account for, or liquidate positions in the same way. Read the guide for the protocol being inspected:

- [Aave V3 terminology and verification](docs/protocols/aave-v3.md)
- [Morpho Blue terminology and verification](docs/protocols/morpho-blue.md)

## Operating guides

- [Use the LoanLens monitoring microscope](docs/guides/monitor-existing-loan.md)
- [Use the LoanLens Scenario Projector telescope](docs/guides/scenario-projector.md)

The definitions in this README cover shared LoanLens concepts. The protocol guides define protocol-specific terms, identify which values are account-wide or market-specific, and provide checklists for independently verifying a live result.

## Supported live configuration

| Setting | Current support |
| --- | --- |
| Protocol | Aave V3; Morpho Blue exact-market adapter |
| Network | Aave and Morpho: Ethereum and Base |
| Position input | Aave: borrower plus supported pair; Morpho: borrower plus exact market ID |
| Browser UI | Aave pairs plus borrower-based Morpho market discovery |
| Operation | Read-only |

The exact-market Morpho adapter is available through `monitor-live`. The browser can discover a borrower's active Morpho debt positions on Ethereum or Base through Morpho's REST API, then analyzes the selected market using pinned on-chain reads. Discovery results are candidate market IDs, not the source of risk-critical values.

Aave reports account-level totals. If the borrower has assets or debts outside the selected pair, the account totals can differ from the displayed selected-asset quantities.

## Troubleshooting

### The page does not open

- Confirm the terminal says `LoanLens is ready at http://127.0.0.1:4173`.
- Keep that terminal running while using the dashboard.
- Try another port: `node loanlens.js ui --port 8080`.
- Confirm Node.js is version 20 or newer.

### Live analysis says an RPC URL is required

Enter an HTTPS RPC endpoint in the form or set `ETHEREUM_RPC_URL` for Ethereum and `BASE_RPC_URL` for Base before starting the server. Restart LoanLens after changing an environment variable.

### The live request fails

- Confirm the borrower is a 42-character Ethereum address beginning with `0x`.
- Check that the RPC endpoint serves the selected network and has not exceeded its rate limit.
- Confirm the account has the expected supported Aave exposure.
- Some providers restrict historical reads; this can affect `--origin-block`.

### PowerShell does not retain the RPC variable

PowerShell environment variables apply to the current terminal session. Set `$env:ETHEREUM_RPC_URL` or `$env:BASE_RPC_URL` and run LoanLens in the same terminal window.

## Project layout

```text
loanlens/
├── loanlens.js          # UI server and CLI entry point
├── public/              # Browser dashboard
├── src/                 # Snapshot, assessment, scenario, server, and Aave logic
├── fixtures/            # Deterministic demo positions
├── tests/               # Node.js test suite
└── docs/protocols/      # Aave and Morpho terminology and verification guides
```

## Safety and interpretation

LoanLens is decision-support software, not financial advice. Blockchain state, oracle prices, provider availability, and protocol configuration can change. Verify critical values directly with the protocol before making financial decisions.

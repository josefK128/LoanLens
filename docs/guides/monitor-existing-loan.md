# Use the LoanLens monitoring microscope

This guide explains how to start LoanLens locally and inspect an existing supported Aave V3 or Morpho Blue borrowing position. LoanLens is read-only: it reads public state and never requests a wallet connection, signature, or transaction.

## 1. What you need

- Windows PowerShell and Node.js 20 or newer.
- This LoanLens project on the same computer as the browser you will use.
- The borrower address that owns the on-chain position.
- For live reads, an HTTP or HTTPS JSON-RPC endpoint for the selected network.
- Internet access for Morpho borrower discovery.

Supported live choices:

| Network | Protocol | Choices |
| --- | --- | --- |
| Ethereum | Aave V3 | WETH/USDC, WBTC/USDC, cbBTC/USDC |
| Base | Aave V3 | WETH/USDC, cbBTC/USDC |
| Ethereum | Morpho Blue | Active debt markets discovered from the borrower |
| Base | Morpho Blue | Active debt markets discovered from the borrower |

An Aave pair selects the reserve-level detail shown; Aave risk totals remain account-wide. A Morpho market is an isolated position identified by its exact market ID.

## 2. Start LoanLens locally

Open PowerShell and change to the project directory:

```powershell
cd C:\public\xLoanLens
```

Install dependencies the first time, or after `package-lock.json` changes:

```powershell
npm install
```

Optional but recommended: keep RPC provider credentials out of the browser form by setting environment variables before starting LoanLens:

```powershell
$env:ETHEREUM_RPC_URL = 'https://your-ethereum-rpc.example'
$env:BASE_RPC_URL = 'https://your-base-rpc.example'
```

Set only the network or networks you intend to test. Do not commit RPC URLs, paste them into documentation, or share screenshots containing provider credentials.

Start the application:

```powershell
npm start
```

Wait for:

```text
LoanLens is ready at http://127.0.0.1:4173
```

Keep that PowerShell window open. In a browser on the **same computer**, open:

```text
http://127.0.0.1:4173
```

`127.0.0.1` and `localhost` refer to the computer and network environment running the browser. A remote browser, container, or another computer cannot normally reach this address. LoanLens does not need a public server for local testing.

To use a different port:

```powershell
node loanlens.js ui --port 8080
```

Then open `http://127.0.0.1:8080`.

## 3. Test without an RPC provider

The application initially loads the Healthy demonstration position. Use **Healthy** and **At risk** in the position workspace to confirm that:

- the dashboard renders;
- the assessment changes;
- the quick Scenario Lab responds; and
- the full Scenario Projector opens.

Fixtures are synthetic and do not test RPC communication or protocol deployment addresses.

## 4. Inspect an Aave position

1. Select **Load live position**.
2. Choose **Ethereum** or **Base**.
3. Choose **Aave V3**.
4. Choose one of the displayed collateral/debt pairs.
5. Enter the borrower address. Use the wallet, smart account, or contract that actually owns the Aave position.
6. If the appropriate server environment variable is configured, leave **RPC URL** blank. Otherwise enter the matching provider URL.
7. Select **Analyze position**.

LoanLens verifies the RPC chain ID and pins all reads to one block. The large collateral, debt, available-borrowing, LTV, and health values are account-wide Aave values. The smaller asset quantities describe the selected reserves. They can differ when the account uses additional assets.

## 5. Inspect a Morpho position

1. Select **Load live position**.
2. Choose **Ethereum** or **Base**.
3. Choose **Morpho Blue**.
4. Enter the borrower address.
5. Select **Discover Morpho loans**.
6. Choose one discovered market. Each row identifies the collateral/loan tokens, LLTV, and abbreviated exact market ID.
7. Supply the matching RPC URL through the environment or form.
8. Select **Analyze position**.

Discovery uses Morpho's API to find active positions with debt. Those results are candidates. LoanLens subsequently verifies the exact market parameters and reads balances, oracle price, rate, and risk at one pinned on-chain block.

An empty discovery result means that the API found no active debt positions for that borrower on the selected network. It is not proof that the address never used Morpho or has no closed position.

## 6. Read the position dashboard

- **Health factor**: estimated distance from liquidation after applying the protocol threshold. `1` is the liquidation boundary; below `1` is liquidatable under the modeled protocol rule.
- **Collateral value and outstanding debt**: account-wide for Aave; exact-market values for Morpho.
- **Borrow APR**: the selected debt reserve or market's current variable rate. It is not a forecast.
- **LTV**: current debt divided by collateral value.
- **Max / liquidation threshold or LLTV**: the selected Aave reserve settings or exact Morpho market boundary.
- **Available to borrow**: protocol-derived capacity constrained by the selected position and liquidity. It is not a recommended borrowing amount.
- **Liquidation buffer**: LoanLens's dollar estimate of remaining room to the displayed boundary.
- **Assessment**: LoanLens policy (`OK`, `WARNING`, or `CRITICAL`), not a protocol guarantee.
- **Provenance**: protocol, network, borrower, block, and observation time used for the snapshot.

For Aave accounts with several collateral assets or E-Mode, the account health factor and effective account threshold are more authoritative than the selected reserve's simplified liquidation buffer.

## 7. Suggested interactive acceptance record

For each tested position, record:

| Field | Value |
| --- | --- |
| Date and local time | |
| Network and protocol | |
| Borrower | |
| Selected Aave pair or Morpho market ID | |
| LoanLens block | |
| Collateral and debt | |
| LTV and threshold/LLTV | |
| Health factor and assessment | |
| Comparison source | Aave/Morpho interface, explorer, or pinned RPC read |
| Difference or usability issue | |

Do not publish an RPC credential in the record.

## 8. Troubleshooting

### The browser cannot open LoanLens

- Confirm the PowerShell window still says LoanLens is running.
- Use a browser on the same computer.
- Try `http://127.0.0.1:4173` rather than a remote or isolated browser.
- Check whether another process uses the port; try `--port 8080`.
- A public server is unnecessary for same-computer testing.

### LoanLens says an RPC URL is required

Set `ETHEREUM_RPC_URL` or `BASE_RPC_URL` **before** running `npm start`, then restart LoanLens. Alternatively, enter the URL in the form for that session.

### Chain mismatch

The RPC endpoint serves a different chain from the selected network. Use an Ethereum endpoint for Ethereum and a Base endpoint for Base.

### Unsupported pair or missing choice

LoanLens intentionally shows only registered combinations. A token existing on a chain does not establish that the selected Aave deployment supports the desired collateral/debt view.

### Morpho discovery fails

Check internet access and try again. API failure is reported as failure rather than an empty position list. If discovery succeeds but analysis fails, check the RPC provider and selected network.

### Historical or archive read fails

Some RPC plans do not retain old state. Current dashboard reads normally require only current state; CLI `--origin-block` comparisons may require an archive-capable provider.

### Values differ from a protocol interface

First confirm network, borrower, exact market or pair, and block time. Protocol interfaces may show a newer block, rounded values, or additional assets. Record the discrepancy before changing either code or documentation.

## 9. Stop LoanLens

Return to the PowerShell window and press `Ctrl+C`.


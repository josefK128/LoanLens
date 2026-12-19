# Use the LoanLens Scenario Projector telescope

The Scenario Projector explores deterministic “what-if” paths from a LoanLens snapshot. It does not predict prices, rates, protocol changes, liquidations, or future returns. Observed baseline values remain visually separated from editable assumptions.

## 1. Load a baseline

Start LoanLens and load either:

- a Healthy or At-risk fixture; or
- a live Aave or Morpho position using the [monitoring microscope guide](monitor-existing-loan.md).

Open **Scenario Projector** from the sidebar or select **Open full Scenario Projector** in the quick Scenario Lab.

The dark baseline strip is locked to the current snapshot. Confirm the position ID, collateral, debt, health factor, and observation date before changing assumptions.

## 2. Set assumptions

- **Projection horizon**: 1–10 years, modeled as monthly steps.
- **Annual collateral change**: constant annual percentage compounded through monthly-equivalent steps. `-100%` represents total modeled collateral-value loss.
- **Annual borrow rate**: constant rate applied to remaining debt. The field initially uses the observed current borrow APR.
- **Monthly debt payment**: subtracted after interest accrues in each monthly step, never reducing debt below zero.
- **Immediate debt payment**: subtracted at month zero, before monthly interest and payments.
- **Collateral value adjustment**: an immediate dollar change to modeled collateral value at month zero. It is not a token transaction and cannot reduce modeled collateral below zero.

Use **Reset** to return to one year, no payments or collateral adjustment, zero collateral appreciation, and the observed borrow rate.

## 3. Use presets and comparison cards

The preset buttons change the active assumptions:

| Preset | Annual collateral change | Borrow rate |
| --- | ---: | ---: |
| Bear | −20% | Observed rate + 2 percentage points |
| Base | 0% | Observed rate |
| Bull | +20% | Observed rate − 1 percentage point, floored at 0% |

The Bear/Base/Bull cards always compare these three standard price/rate cases using the selected horizon, payments, and collateral adjustment. Custom price or rate edits affect the main result but do not redefine the standard comparison cards.

## 4. Read projected results

- **Projected equity**: projected collateral minus projected debt.
- **Change in equity**: projected equity minus the original observed equity.
- **Projected health factor**: modeled threshold-adjusted collateral divided by projected debt.
- **Projected LTV**: projected debt divided by projected collateral.
- **Liquidation buffer**: projected collateral at the snapshot threshold minus projected debt, floored at zero.
- **Warning month**: first monthly point at or below LoanLens's `1.50` health-factor warning threshold.
- **Liquidation month**: first monthly point at or below health factor `1.00`.
- **Monthly path chart**: collateral and debt paths under the active assumptions.

“Liquidation boundary reached” means the deterministic monthly path crossed the modeled snapshot boundary. It does not assert that a historical or future liquidation transaction occurred.

## 5. Protocol interpretation

- **Aave**: the baseline collateral, debt, and health factor are account-wide. The projection applies the snapshot liquidation threshold displayed by the normalized position; mixed collateral and E-Mode can make real future behavior more complex.
- **Morpho**: the baseline and threshold belong to one isolated exact market. Other Morpho markets owned by the borrower are not cross-margined into the projection.

The Projector does not model future governance changes, oracle failure, liquidity changes, liquidation bonuses, fees, rate curves, E-Mode changes, stablecoin depegs, additional transactions, or intra-month threshold crossings.

## 6. Suggested interactive tests

Run these cases from both a healthy and an at-risk baseline:

1. Reset/Base: confirm one-year collateral is unchanged and debt grows at the entered rate when payments are zero.
2. Bear: confirm LTV rises, health falls, and the warning/liquidation message is plausible.
3. Bull: confirm collateral and equity rise relative to Base.
4. Monthly payment: confirm projected debt falls versus the same case with zero payment.
5. Immediate payment: confirm debt is reduced from month zero.
6. `-100%` collateral: confirm LTV becomes extreme and liquidation is reported rather than producing a blank or invalid result.
7. Large payment: confirm debt stops at zero and health displays **No debt**.
8. Reset: confirm all editable controls return to their default baseline assumptions.
9. Switch fixture or live position: confirm the locked baseline and observed borrow rate update before projecting again.
10. Narrow browser window: confirm controls, comparison values, and charts remain usable.

Record the baseline position ID and block, every assumption, the result that appeared incorrect, and the expected behavior. This allows the calculation and the guide to be corrected together.


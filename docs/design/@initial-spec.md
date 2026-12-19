LoanManger.js initial design spec

Use-case:
A software inspector of Aave and Morpho smart contract crypto loan state. t
probably exists on Sites and runs maybe evry hour chacking on the loan state and
specified conditions, sends an email report evry 24 hours, or instant enail
reports on financially dangerous conditions. It can be largely based on previous
software x-Aave-wbtc-usdc-monitor/src/monitor-aave.js, but needs
genereralization and sheduled behavior.


Scenarios:
  1.Protocols:      Aave,Morpho
  2.Networks:       Ethereum mainnet, Base Layer2 
  3.Collateral:     wETH, wBTC, cbBTC
  4.Loan:           USDC
  5.LTV*:           20%-80% (default 50%)
  6.LLTV*:         85%-Aave  86%-Morpho
  7.Interest Rate:  4%-5%
  *LTV=Loan-to-Value
  *LLTV=Liquidation-Loan-to-Value


Conditions: Scenario properties  
            Protocol contract properties 
            remaining loan to be paid
            current LTV, loan value, collateral value


Testing:    Live monitoring on real active contract positions
Simulation: Mathematical What-if scenarios        


NOTE: pdfs in /~docs may be useful

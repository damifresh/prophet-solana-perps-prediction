// types.ts — shared domain types for PROPHET.
export type Outcome = "YES" | "NO";
export type Side = "LONG" | "SHORT";

export interface Market {
  id: string;
  question: string;
  resolveAt: number;          // epoch ms
  entryPriceUSD: number;      // SOL price at commit
  stakeSol: number;
  outcome: Outcome | null;
  won: boolean | null;
  payoutSol: number;
  resolved: boolean;
  lockSig?: string;
  commitSig?: string;
  commitTo?: string;
  vaultUrl?: string;
  txUrl?: string;
  reasoning?: string;
}

export interface PerpPosition {
  id: string;
  n: number;
  side: Side;
  sizeSol: number;
  entryUSD: number;
  marginSol: number;          // margin the position holds now (decreases as price moves)
  initialMarginSol: number;
  liq: number;
  upnl: number;               // unrealized PnL in USD
}
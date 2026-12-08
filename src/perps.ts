// perps.ts — client-side perp engine (long/short, 1:1 margin, liq at 50% margin).
import type { PerpPosition } from "./types";

const MAINT_MARGIN_RATIO = 0.05; // 5% maintenance on notional

export class PerpsEngine {
  positions: PerpPosition[] = [];
  onLiquidation: (p: PerpPosition) => void = () => {};

  open(side: "LONG" | "SHORT", sizeSol: number, entryUSD: number): string {
    const id = "pos" + Math.random().toString(36).slice(2, 10);
    const p: PerpPosition = {
      id,
      n: 0,
      side,
      sizeSol,
      entryUSD,
      marginSol: sizeSol * MAINT_MARGIN_RATIO,
      initialMarginSol: sizeSol * MAINT_MARGIN_RATIO,
      liq: entryUSD * (side === "LONG" ? 1 - 2 * MAINT_MARGIN_RATIO : 1 + 2 * MAINT_MARGIN_RATIO),
      upnl: 0,
    };
    this.positions.push(p);
    return id;
  }

  upnlUSD(p: PerpPosition, price: number): number {
    const notional = p.sizeSol * price;
    const notional0 = p.sizeSol * p.entryUSD;
    return p.side === "LONG" ? notional - notional0 : notional0 - notional;
  }

  update(p: PerpPosition, price: number) {
    p.marginSol = Math.max(p.sizeSol * price * MAINT_MARGIN_RATIO, 0);
    p.liq =
      p.side === "LONG"
        ? p.entryUSD * (1 - 2 * MAINT_MARGIN_RATIO)
        : p.entryUSD * (1 + 2 * MAINT_MARGIN_RATIO);
    p.upnl = this.upnlUSD(p, price);
  }

  tick(price: number): number {
    this.positions = this.positions.filter((p) => {
      this.update(p, price);
      const eq = p.marginSol + p.upnl / price;
      // Liquidate if equity falls to below 30% of maintenance margin.
      const liq = eq < MIN_MARGIN_SOL + p.sizeSol * price * MAINT_MARGIN_RATIO * 0.3;
      if (liq) { this.onLiquidation(p); return false; }
      return true;
    });
  }

  buildBook(price: number, spreadFrac = 0.001) {
    const spread = price * spreadFrac;
    const asks: [number, number][] = Array.from({ length: 8 }, (_, i) => [
      price + spread * (i + 1),
      0.4 + Math.random() * 3.2,
    ]);
    const bids: [number, number][] = Array.from({ length: 8 }, (_, i) => [
      price - spread * (i + 1),
      0.4 + Math.random() * 3.2,
    ]);
    return { asks: asks.reverse(), bids };
  }

  close(id: string, price: number): { pnlUSD: number } {
    const p = this.positions.find((x) => x.id === id);
    if (!p) return { pnlUSD: 0 };
    const pnl = this.upnlUSD(p, price);
    this.positions = this.positions.filter((x) => x.id !== id);
    return { pnlUSD: pnl };
  }

  totalUpnl(price: number): number {
    let s = 0;
    for (const p of this.positions) s += this.upnlUSD(p, price);
    return s;
  }
}

const MIN_MARGIN_SOL = 5e-3;
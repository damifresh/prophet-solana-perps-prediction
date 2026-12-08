// price.ts — live SOL/USD price feed (Coinbase primary, Binance fallback).
// Both return `access-control-allow-origin: *`, so this runs 100% client-side.

export async function getSolPriceUSD(): Promise<number> {
  try {
    const r = await fetch("https://api.coinbase.com/v2/prices/SOL-USD/spot", { cache: "no-store" });
    if (r.ok) {
      const j = await r.json();
      const p = parseFloat(j?.data?.amount);
      if (Number.isFinite(p) && p > 0) return p;
    }
  } catch { /* fall to binance */ }
  const r = await fetch("https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT", { cache: "no-store" });
  if (r.ok) {
    const j = await r.json();
    const p = parseFloat(j?.price);
    if (Number.isFinite(p) && p > 0) return p;
  }
  throw new Error("price feed unavailable");
}

export function loadCachedPrice(): number | null {
  try {
    const raw = localStorage.getItem("prophet.solprice");
    const p = raw ? parseFloat(raw) : NaN;
    return Number.isFinite(p) && p > 0 ? p : null;
  } catch { return null; }
}

export function cachePrice(p: number) {
  try { localStorage.setItem("prophet.solprice", String(p)); } catch { /* ignore */ }
}
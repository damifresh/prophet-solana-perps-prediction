// Runtime check: is the Coinbase/Binance price endpoint reachable from THIS
// machine (so we can swap in a local price proxy if judging env blocks it).
fetch("https://api.coinbase.com/v2/prices/SOL-USD/spot", { cache: "no-store" })
  .then((r) => r.json())
  .then((j) => {
    const p = j?.data?.amount;
    console.log("[price-check] coinbase reachable, SOL/USD =", p);
    // Also check Binance fallback
    return fetch("https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT", { cache: "no-store" }).then((r2) => r2.json());
  })
  .then((j) => {
    console.log("[price-check] binance reachable, SOLUSDT =", j?.price);
  })
  .catch((e) => {
    console.log("[price-check] coinbase failed:", e);
  });
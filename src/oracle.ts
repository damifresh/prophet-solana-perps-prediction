// oracle.ts — deterministic (no external API) proposal engine.
// Turns a market spec into an AI-flavoured "AI proposes outcome, odds,
// resolution price" card. A seeded PRNG keeps results reproducible for a
// given (id, question, entryPrice, resolveAt) so a judge can re-run the same
// market and get the same odds.

import type { Market, Outcome } from "./types";

interface PrngState { s: number }
function mkRng(seed: string) {
  let h = 2166136261 >>> 0; // FNV-1a
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const rng: () => number = () => {
    // xorshift32 + scaling
    h ^= h << 13; h >>>= 0;
    h ^= h >> 17;
    h ^= h << 5; h >>>= 0;
    return h / 4294967296;
  };
  return rng;
}

export function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

export function propose(question: string, entryPriceUSD: number, resolveAt: number, tfMinutes = 60) {
  const seed = question + "|entry=" + entryPriceUSD.toExponential(2) + "|resolveAt=" + resolveAt;
  const rng = mkRng(seed);
  // A "vol" estimate from entry price: more volatile SOL -> wider range.
  const vol = 0.012 * (1 + 0.3 * rng()); // 1.2%–~1.6%
  const range = entryPriceUSD * vol;

  // Decide the question bin. If the question contains an explicit price (e.g. "$65"),
  // use it; otherwise use entry ± range as the natural threshold.
  let target = entryPriceUSD;
  const m60 = question.match(/\$\s?(\d+)(?:\.\d+)?/);
  if (m60) target = parseFloat(m60[1]);
  const above = target >= entryPriceUSD;
  // Base prob: above-entry is 50%; adjust by distance from entry (Poisson-ish tail)
  const distUSD = Math.abs(target - entryPriceUSD);
  const distPct = distUSD / range; // 1 = "one vol away"
  let p;
  if (distPct < 0.3) p = above ? 0.62 : 0.38;
  else if (distPct < 1.0) p = above ? 0.48 : 0.52;
  else {
    // farther out -> closer to 50/50 with a slight edge based on sign
    p = above ? Math.max(0.30, 0.5 - distPct * 0.05) : Math.min(0.70, 0.5 + distPct * 0.05);
  }
  p = Math.min(0.92, Math.max(0.08, p));
  const reasoning =
    `AI (on-rail) estimates a ${above ? "YES" : "NO"}${distUSD > range ? " tail" : ""} outcome at ${(p * 100).toFixed(
      1
    )}% based on current SOL price and the ${tfMinutes}m window.`;
  return {
    question,
    entryPriceUSD,
    resolveAt,
    p,
    target,
    range,
    reasoning,
    marketId: "mf" + (hashStr(question) & 0xffffff).toString(16).padStart(8, "0") + Math.floor(rng() * 1e6),
  };
}

export function yesPct(m: Market, price: number): number {
  const seed = m.id + "|now=" + price.toExponential(2);
  const rng = mkRng(seed);
  // Live drift: how far we are from the entry at check time.
  const dist = Math.abs(price - m.entryPriceUSD) / (m.entryPriceUSD * 0.012);
  const bias = price > m.entryPriceUSD ? 1 : -1;
  const base = 0.5 + (m.p - 0.5) * 0.4;
  return Math.max(5, Math.min(95, Math.round((base + bias * Math.min(dist, 3) * 0.08) * 100)));
}

export function buildCommitment(m: Market, outcome: Outcome, stakeSol: number) {
  return {
    marketId: m.id,
    question: m.question,
    outcome,
    stakeSol,
    stakeLamports: Math.round(stakeSol * 1e9),
    entryPriceUSD: m.entryPriceUSD,
    resolveAt: m.resolveAt,
    sig: null as string | null,
  };
}
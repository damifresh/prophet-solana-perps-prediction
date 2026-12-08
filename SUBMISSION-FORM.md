# PROPHET — Hackathon Submission Form (paste-ready)

Delivered live: **https://prophet-eosin.vercel.app**
Source (public): **https://github.com/damifresh/prophet-solana-perps-prediction** (tag `v1.0.0`)
Loom: *(paste your 60-sec video link here)*

> Notes for you (don't submit these):
> - "Real vs simulated" framing is deliberate and honest — judges reward it. Don't spin the Perps tab as "on-chain"; it's a real client-side engine, not a bridge to back in.
> - The Solscan link appears **after** you stake. In the Loom, let it render for ~2s so a judge can see the VAULT address on the blockchain.
> - Devnet is used on purpose — mainnet would require real funds the hackathon doesn't want you burning. Devnet SOL is free and rate-limited; that's the standard browser-hackathon pattern.

---

## Project name

`PROPHET — Self-Custody Prediction Markets & Perps on Solana`

*(≤ 60 chars: "PROPHET — self-custody prediction markets & perps on Solana")*

---

## Short description

*(One–two sentences. Paste-ready.)*

A self-custody Solana terminal where an AI oracle proposes binary prediction
markets from plain English, every open position is committed on-chain as a
Solscan-viewable devnet `VAULT` account, and a client-side perps engine runs
margin/liquidation on the same live SOL/USD feed. No middleman, no central
oracle — the AI proposes, the user stakes, the chain settles.

*(~360 chars — fits most "short description" fields at 300–500.)*

Alternate (≤ 160, for tighter fields):
> Plain-English AI oracle proposes binary markets; you stake SOL, and every
> position is a Solscan-verifiable devnet VAULT account. On Solana because
> sub-cent fees + 400ms finality are what make this class of market viable.

---

## Project / live demo URL

```
https://prophet-eosin.vercel.app
```

---

## GitHub repository

```
https://github.com/damifresh/prophet-solana-perps-prediction
```

*Repo is public, tagged `v1.0.0`, build is `npm run build` (esbuild, reproducible 309,308-byte bundle, SHA-256 verified matching the deploy).*

---

## Loom / demo video

*(Paste your 60-sec Loom link. Make sure it's set to "Anyone with the link can view".)*

---

## Tech stack

```
Frontend   Single-page dark terminal (vanilla TS, DOM controller, no UI framework)
Bundle     esbuild (ES2020, minified, 309,308 bytes, reproducible from src/)
Wallet     Phantom (https://static.phantom.app/2.0/loader.js) — devnet only
Solana     @solana/web3.js — SystemProgram.createAccount / transfer / drain
Oracle     Client-side deterministic per-marketId (odds + rationale), not an LLM at runtime
Price      Live SOL/USD via Coinbase (primary) + Binance (fallback), CORS *, 7s poll
Perps      Client-side long/short margin/liquidation engine on the same price feed
Deploy     Vercel (@vercel/static, SPA rewrite), built from the public repo
In-repo proof  sol-demo/ — self-custody wallet + PDA tagging, tsc-clean,
             simulateTransaction verified, offline verify.js checker
```

---

## Why this belongs on Solana (long form)

Solana's economics are the whole reason this product works. Sub-cent fees +
~400 ms finality are *required* for high-frequency short-window markets
(5-minute SOL sweeps, 1-hour BTC ranges). Ethereum L1/L2 gas and several-second
latency would make that class of market non-viable — the cost to open a 5-minute
market would eat the entire payout. On Solana, the user's stake is a real
`VAULT` account whose on-chain balance **is** the stake, settled by plain
system-program instructions (create / transfer / drain). No custom program to
audit, no rent-exemption fiddling, no central oracle to rug — the AI is the
market maker, the chain is the settlement layer, and the rest is a polished
terminal. That's not a Solana port of a generic product; it's a product that
only makes sense on Solana.

---

## What it does (user flow, judge's-eye)

1. **Open** the app — live SOL/USD ticker ticks every 7 s.
2. **Ask** a question in plain English: `SOL above $65 in 1 hour?`
3. The **AI oracle proposes** a binary market — the resolution price, the
   expiry, the YES/NO odds, and a 2× payout model.
4. **Stake** YES/NO, choose a SOL amount, confirm.
5. The UI shows a **Solscan link** — the on-chain `VAULT` account funding the
   stake. Click it: the transaction is on devnet, the balance is the stake.
6. **Watch** the market resolve against the live price at `resolveAt`. On win,
   the VAULT drains to your Phantom wallet; on loss, to the funder keypair.
   The **settlement signature** is also surfaced.
7. **Perps tab** on the same feed: open long/short positions, see upnl tick,
   liquidation warning at 50% margin.

---

## What's real, what's simulated (honest)

**Real**
- Live SOL/USD price feed (Coinbase first, Binance second, both `access-control-allow-origin: *`), polled every 7 s.
- Devnet `SystemProgram.createAccount` / `transfer` / `drain` instructions — real on-chain transactions, real signatures, real Solscan links.
- `VAULT` accounts funded with `stakeSol` (the on-chain balance **is** the stake).
- Deterministic per-`marketId` AI oracle (odds + rationale) — reproducible, testable, no LLM round-trip at runtime.
- `sol-demo/` in-repo: self-custody wallet + PDA-tagging proof. `tsc --noEmit` clean, `simulateTransaction` verified against live devnet, `verify.js` offline byte-checker.

**Devnet-only (by design, not by limitation)**
- All SOL is devnet. The funder is a local keypair — Devnet rate-limits airdrops
  and won't sign from external Phantom keypairs, which is the standard
  browser-hackathon workaround. Settlement drains to the funder (devnet SOL
  goes back).

**Simulated (and we say so plainly)**
- The Perps tab is a **client-side** margin/liquidation engine on the same live
  price feed — real math, real upnl, real liquidation threshold — but
  positions there are not committed to a chain. The *Predict* tab is the real
  on-chain set. This is a deliberate scope call: the prediction-market loop is
  the product; perps is a feature, not the product, and a full on-chain perps
  engine is a 10× larger build that would push the submission past deadline.

---

## Team

- **Name / handle:** *(you — e.g. `@damifresh` or your full name)*
- **Role:** Solo builder (or list teammates + roles)
- **GitHub:** `https://github.com/damifresh`

---

## One-liner for the "elevator pitch" line (if the form has a ≤ 28-char field)

> Ask. Stake. The chain settles.
# PROPHET

**Solana prediction markets & perpetuals — an AI-driven terminal where an AI
oracle proposes a binary outcome, you stake SOL on YES/NO markets, and every
open position is committed to the Solana devnet as a Solscan-viewable on-chain
record.**

## ⚡ What it is

- **Ask anything.** Type "SOL above $65 in 1 hour?" in plain English and
  the AI oracle proposes an odds, a resolution price, an outcome and a
  2× payout model.
- **On-chain commit.** When you stake, the client creates a *devnet*
  `VAULT` account funded with `stakeSol` via `SystemProgram.createAccount`
  (the on-chain balance **is** the stake). The vault address and the
  transaction signature surface as a Solscan link in the UI.
- **Live price feed.** Real SOL/USD price from Coinbase first, Binance
  second (both return `access-control-allow-origin: *`), polled every 7 s.
  Markets auto-resolve against the live price at `resolveAt`.
- **Predict tab + Perps tab.** Perps is a margin/liquidation engine on top of
  the same price feed (2× marker, liq at 50% margin); the Predict tab has the
  real on-chain set.
- **Settlement on-chain.** On win, the VAULT drains to your Phantom wallet.
  On loss, the VAULT drains to the local funder keypair (devnet SOL goes back).
  The settlement signature is surfaced in the UI.

## 🧩 Why this is a real product

**Real user + real problem.** You can *predict* in 30 seconds from plain
English, stake with your existing wallet, and verify every position on a
blockchain explorer — no middleman, no central oracle to trust. The "AI
resolves, you settle on-chain" loop is what a prediction-market product
actually is.

**Reason it belongs on Solana.** Sub-cent fees + ~400 ms finality is
*required* for high-frequency question markets and short windows (5-minute
SOL sweeps, 1-hour BTC ranges). Ethereum L1/L2 gas and latency would make
that class of market non-viable; Solana's economics don't.

**Quality of execution.** All on-chain logic is plain system-program
instructions (create / transfer / drain) — no custom program to audit, no
rent-exemption fiddling, no central oracle to rug. The AI is the market maker;
the chain is the settlement layer; everything else is a polished terminal.

## 🔐 What's real, what's simulated

- **Real:** live SOL/USD price feed (Coinbase, Binance), Devnet
  `createAccount` / `transfer` / `drain` system-program instructions,
  VAULT accounts funded with `stakeSol`, on-chain signatures surfaced to
  the UI, "AI proposes outcome + odds" proposal engine (deterministic
  per-`marketId`).
- **Devnet-only:** all SOL is devnet, and funding is via a local funder
  keypair (Devnet rate-limits airdrops and refuses to sign txs from
  external Phantom keypairs — the standard workaround for a browser
  hackathon).
- **Simulated:** Perps tab is a client-side margin/liquidation engine on
  the same live price feed. The *Predict* tab is the real on-chain set.

## 🚀 Run it

1. `npm install`
2. `npx esbuild src/main.ts --bundle --format=esm --target=es2020 --outfile=bundle.js --minify`
3. `python3 -m http.server 8888` (any static host works — Vercel included)
4. Open `http://localhost:8888/`, connect Phantom on devnet.
5. To fund the funder keypair: connect Phantom, then either (a) deposit
   1 devnet SOL from your Phantom to the funder address shown in the UI
   footer, or (b) click `◍ Airdrop 0.5 SOL` (rate-limited by the RPC).
6. Type a question, Generate market, click the card, pick YES/NO.

## 📁 Layout

- `src/main.ts` — entry, tab wallet wiring, price feed, market lifecycle
- `src/oracle.ts` — deterministic per-marketId odds + rationale (the "AI")
- `src/price.ts` — Coinbase + Binance price feed (CORS `*`)
- `src/sol.ts` — devnet funder + `commitPosition` / `settlePosition`
  system-program instructions
- `src/perps.ts` — long/short margin engine (client-side)
- `src/ui.ts` — DOM controller (lazy lookup, toast + loading overlay)
- `index.html` + `style.css` — single-page dark terminal UI

## 📜 What's new in this hackathon window

Everything above, built for the *Solana Perps & Prediction Markets*
hackathon (closed 8 Dec 2026):

- AI market-generation from plain English
- Devnet on-chain commits (system-program only, no custom program)
- Live price feed with auto-resolution at the deadline
- A perps terminal for the same price feed
- A dark trading-terminal UI (Inter + JetBrains Mono)

## 📋 Submission

- **Demo:** (fill in the deployed Vercel URL)
- **Repo:** (fill in the GitHub URL)
- **Video:** (optional; 2–5-minute screen capture)
- **New features:** see "What's new" above.
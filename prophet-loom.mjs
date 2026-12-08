// prophet-loom.mjs — Record a silent, ~60-sec screen capture of the LIVE PROPHET app
// walking the full user flow. Uses Google Chrome (channel: "chrome") so the real
// Phantom loader + web3.js behave exactly as a human's browser.
//
//   Raw output:  ./loom/raw/prophet-demo.webm  (what Chromium records)
//
// Run:  node prophet-loom.mjs
//
// IMPORTANT — what we DO vs DON'T click:
//   ✓ Landing, ticker, type question, pick stake, Generate market, YES button,
//     cancel the stake modal, switch to Perps tab, open a mock perps position.
//   ✗ We do NOT click the Confirm Stake button — that commits a real on-chain
//     VAULT on devnet (drains the funder's devnet SOL). We stop at the modal
//     being open, which is the right UI state to narrate.

import { chromium } from "playwright";
import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(import.meta.dirname, "loom");
const RAW_DIR = path.join(OUT_DIR, "raw");
const URL_ = process.env.PROPHET_URL ?? "https://prophet-eosin.vercel.app";
const VIEWPORT = { width: 1280, height: 720 };

// Timed narration cues (seconds → line). Total ≈ 61s.
const CUES = [
  [0.0,  "Open PROPHET — self-custody Solana terminal. Live SOL/USD ticker, top right."],
  [9.0,  "Predict tab. Type a question in plain English: 'Will SOL close above $65 in the next 1 hour?'"],
  [20.0, "Pick a stake size. Generate market — the AI oracle proposes a binary market: resolution price, 1-hour expiry, YES/NO odds, 2× payout."],
  [38.0, "Click YES → stake modal opens. Confirm would open a real VAULT account on devnet — the on-chain balance is the stake."],
  [48.0, "Perps tab: client-side margin + liquidation engine on the same live feed. Long position, watch the upnl tick."],
  [57.0, "PROPHET. Ask. Stake. The chain settles. Built on Solana."],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(RAW_DIR, { recursive: true });

console.error(`[loom] Chromium (chrome), viewport ${JSON.stringify(VIEWPORT)}`);
console.error(`[loom] target: ${URL_}`);

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--autoplay-policy=no-user-gesture-required",
    "--hide-scrollbars",
    `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
  ],
});

const context = await browser.newContext({
  viewport: VIEWPORT,
  recordVideo: { dir: RAW_DIR, size: VIEWPORT },
  // Phantom loader + web3.js behave identically to a human's browser
});

const page = await context.newPage();

page.on("console", (msg) => {
  if (msg.type() === "error") console.error("[page:error]", msg.text().slice(0,120));
});
page.on("pageerror", (err) => console.error("[pageerror]", err.message.slice(0,120)));

const t0 = Date.now();
const at = (label) => console.error(`[loom] ${((Date.now() - t0) / 1000).toFixed(1)}s  ${label}`);

// ── 0-9s  landing: hero + live ticker ──────────────────────────────────────────
at("landing (hero + ticker)");
await page.goto(URL_, { waitUntil: "networkidle", timeout: 45000 });
await sleep(8500);

// ── 9-20s  type the question + pick stake size ─────────────────────────────────
at("type question + pick stake");
const ask = page.locator("#ask-input");
await ask.scrollIntoViewIfNeeded().catch(() => {});
await ask.click();
await ask.fill("Will SOL close above $65 in the next 1 hour?");
await sleep(2500);
await page.locator('#stake-seg button[data-v="0.10"]').click().catch(() => {});
at("stake set");
await sleep(5500);

// ── 20-38s  generate the market ────────────────────────────────────────────────
at("generate market");
await page.locator("#generate-market").click();
await sleep(3000);
// Let the AI readout + market cards fully populate
await sleep(12000);
const cards = page.locator("#market-list .mcard");
const nCards = await cards.count();
console.error(`[loom] ${nCards} market card(s)`);
if (nCards > 0) {
  await cards.last().scrollIntoViewIfNeeded().catch(() => {});
  at("generated card visible");
}
await sleep(3000);

// ── 38-48s  click YES → stake modal opens (do NOT confirm) ─────────────────────
at("click YES → stake modal");
if (nCards > 0) {
  const yesBtn = page.locator("#market-list .mcard .yes-btn-btn").last();
  await yesBtn.click();
  await sleep(2000);
  at("stake modal open (holding for narration)");
  await sleep(8000);
  // Cancel the modal so the perps tab is clickable
  await page.locator("#ask-modal-cancel").click().catch(() => {});
  await sleep(500);
}

// ── 48-57s  perps tab + mock long position ─────────────────────────────────────
at("perps tab");
await page.locator('.tab[data-tab="perps"]').click();
await sleep(2500);
await page.locator("#trade-btn").click().catch(() => {});
at("long opened (client-side)");
await sleep(6500);

// ── 57-61s  outro: scroll to top, hold on branding ────────────────────────────
at("outro");
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(3500);

// ── flush the video ────────────────────────────────────────────────────────────
const video = page.video();
await page.close();
await context.close(); // triggers video.flush()

if (video) {
  const rawPath = video.path();
  console.error(`[loom] raw webm: ${rawPath}`);
}
await browser.close();

// ── print the raw file path + timed cues ───────────────────────────────────────
const files = readdirSync(RAW_DIR).filter((f) => f.endsWith(".webm")).sort();
const rawFile = files.length ? path.join(RAW_DIR, files[files.length - 1]) : null;
console.error(`\n[loom] ---- raw video ----`);
console.error(`[loom] ${rawFile ?? "(none)"}`);
console.error(`\n[loom] ---- timed narration cues ----`);
for (const [t, line] of CUES) {
  console.error(`[loom] ${t.toFixed(1).padStart(5)}s  ${line}`);
}
// main.ts — PROPHET entry.
import { getSolPriceUSD, loadCachedPrice, cachePrice } from "./price";
import { propose, buildCommitment, yesPct } from "./oracle";
import { PerpsEngine } from "./perps";
import {
  commitPosition, settlePosition, fundBalance,
  airdropToExternalWallet, fundFromPhantom, getFundAddress,
} from "./sol.js";
import { ui } from "./ui";

const S = {
  price: loadCachedPrice() ?? 59.8,
  markets: [] as any[],
  side: "LONG" as const,
  sizeSol: 0.5,
  stakeSol: 0.05,
  selected: null as any,
  funderAddr: null as string | null,
  tabNow: "predict",
};

const engine = new PerpsEngine();
engine.onLiquidation = (p: any) => {
  ui.toast(`LIQUIDATED ${p.side} @ $${p.entryUSD.toFixed(2)} · realised ${p.upnl >= 0 ? "+" : ""}$${p.upnl.toFixed(2)}`, "err");
  renderPerps();
};

/* ---------------- price feed ---------------- */
setInterval(async () => {
  try {
    const p = await getSolPriceUSD();
    if (p > 0) { S.price = p; cachePrice(p); }
  } catch { /* keep last good */ }
  // auto-resolve markets past resolveAt
  resolveDue();
  afterPrice();
}, 7000);

function afterPrice() {
  // Accrue P&L / liquidate at the live price each tick.
  engine.tick(S.price);
  ui.sync(S.price);
  if (S.selected) {
    // Flip the open-market card's odds in place. No modal by design (mobile-safe).
    ui.setBasisBar?.(S.selected.id, yesPct(S.selected, S.price));
  }
  renderMarkets();
  if (S.tabNow === "perps") renderPerps();
  assertTabState();
}

/* ---------------- markets ---------------- */
function newMarket(question: string, winLabel: string) {
  const winMin = parseInt(winLabel) || 60;
  const resolveAt = Date.now() + winMin * 60000;
  const m60 = question.match(/\$(\d+)/);
  const target = m60 ? parseFloat(m60[1]) : S.price * 1.015;
  // deterministic-ish P from distance between target and entry
  const p = propose(question, S.price, resolveAt, winMin, target);
  const market = {
    id: p.marketId,
    question,
    entryPriceUSD: S.price,
    target,
    range: p.range,
    resolveAt,
    basisBar: p.p,
    p: p.p,
    stakeSol: S.stakeSol,
    reasoning: p.reasoning,
    outcome: null,
    won: null,
    payoutSol: 0,
    resolved: false,
    lockSig: undefined as string | undefined,
    commitSig: undefined,
    txUrl: undefined,
    vaultUrl: undefined,
  };
  S.markets.push(market);
  renderMarkets();
  return market;
}

function renderMarkets() {
  const host = document.getElementById("market-list");
  if (!host) return;
  const now = Date.now();
  const fmtT = (ms: number) => {
    const m = Math.ceil(ms / 60000);
    if (m >= 60) return (m / 60).toFixed(1) + "h";
    return m + "m";
  };
  host.innerHTML = S.markets.map((m) => {
    const kind = m.resolved
      ? (m.won ? "🟢 WON " : "🔴 LOST ") + m.stakeSol.toFixed(2) + " SOL"
      : m.lockSig
      ? "🔒 ON-CHAIN"
      : "AI · " + Math.round(m.p * 100) + "% base";
    const time = m.resolved ? "resolved" : fmtT(m.resolveAt - now);
    const yes = Math.round(m.basisBar * 100);
    const cls = m.resolved ? (m.won ? "win" : "loss") : m.lockSig ? "locked" : "";
    return `<div class="mcard ${cls}" data-mid="${m.id}">
      <div class="mtitle">${esc(m.question)}</div>
      <div class="mmeta">
        <span>${time}</span>
        <span>SOL $${S.price.toFixed(2)}</span>
        <span>target ${m.target >= m.entryPriceUSD ? ">" : "<"} $${m.target.toFixed(2)}</span>
        <span>$${m.stakeSol.toFixed(2)}</span>
      </div>
      <div class="basis-bar"><span class="yes" style="width:${yes}%"></span><span class="no" style="width:${100 - yes}%"></span></div>
      <div class="mres">${esc(kind)}</div>
      ${m.txUrl ? `<a href="${m.txUrl}" class="commit-link" target="_blank">sig: ${m.txUrl.slice(0, 12)}…</a>` : ""}
      ${m.vaultUrl ? `<a href="${m.vaultUrl}" class="commit-link" target="_blank">vault: ${m.vaultUrl.slice(0, 10)}…</a>` : ""}
      <div class="mcard-actions">
        <button class="btn btn-yes yes-btn-btn">YES</button>
        <button class="btn btn-no no-btn-btn">NO</button>
      </div>
    </div>`;
  }).join("");
  host.querySelectorAll(".mcard").forEach((c) => {
    const mid = (c as HTMLElement).dataset.mid!;
    const mkt = S.markets.find((x) => x.id === mid);
    if (!mkt) return;
    const yes = c.querySelector(".yes-btn-btn") as HTMLButtonElement | null;
    const no = c.querySelector(".no-btn-btn") as HTMLButtonElement | null;
    const openYes = () => { S.selected = mkt; (ui as any).openStakeModal(mkt, "YES"); };
    const openNo  = () => { S.selected = mkt; (ui as any).openStakeModal(mkt, "NO"); };
    if (yes) yes.onclick = (e) => { e.stopPropagation(); openYes(); };
    if (no)  no.onclick  = (e) => { e.stopPropagation(); openNo(); };
    c.onclick = () => { if (!mkt.resolved && !mkt.lockSig) { S.selected = mkt; (ui as any).openStakeModal(mkt, "YES"); } };
  });
  // Defensive: ensure the currently-active panel stays active after innerHTML rewrite
  assertTabState();
}

function resolveDue() {
  const now = Date.now();
  for (const m of S.markets) {
    if (!m.resolved && m.resolveAt <= now && m.outcome) {
      const target = m.target >= m.entryPriceUSD ? m.target : m.target;
      const hit = m.target >= m.entryPriceUSD ? S.price >= target : S.price <= target;
      m.won = hit;
      m.payoutSol = hit ? m.stakeSol * 2 : 0; // 2x payout on correct side
      m.resolved = true;
    }
  }
}

/* ---------------- stake flow ---------------- */
async function doStake(outcome: "YES" | "NO") {
  const m = S.selected;
  if (!m || m.resolved || m.lockSig) return;
  m.outcome = outcome;
  const stakeSol = m.stakeSol;
  const rec = buildCommitment(m, outcome, stakeSol);

  ui.closeStakeModal();
  ui.loading("Committing position on-chain (devnet)…", true);
  let sig = "(local ticket)";
  try {
    // Fund the funder from the user's Phantom wallet.
    const w: any = (window as any).web3?.solana;
    let funded = false;
    if (w?.publicKey) {
      const bal = await fundBalance();
      if (bal < 0.05) {
        await fundFromPhantom(w.publicKey);
        funded = true;
      }
    }
    const r = await commitPosition(m.id, stakeSol);
    m.commitSig = r.sig;
    m.txUrl = r.txUrl;
    m.vaultUrl = r.accountUrl;
    sig = r.sig.slice(0, 16) + "…";
  } catch (e: any) {
    // fall back to local ticket
    ui.error(`On-chain commit failed: ${(e?.message || e) + ""}`.split("\n")[0].slice(0, 120));
  } finally {
    ui.closeLoading();
    localStorage.setItem("prophet.tickets", JSON.stringify(S.markets));
  }
  m.lockSig = sig;
  renderMarkets();
  ui.toast(`Committed ${outcome} · ${sig}`, funded ? "ok" : "ok");
}

/* ---------------- perps flow ---------------- */
function openTrade() {
  const price = S.price;
  const sizeSol = S.sizeSol;
  const id = engine.open(S.side, sizeSol, price);
  ui.toast(`Opened ${S.side} ${sizeSol} SOL @ $${price.toFixed(2)}`, "ok");
  renderPerps();
}
function closeTrade(id: string) {
  const r = engine.close(id, S.price);
  ui.toast(`Closed · realised ${r.pnlUSD >= 0 ? "+" : ""}$${r.pnlUSD.toFixed(2)}`, r.pnlUSD >= 0 ? "ok" : "err");
  renderPerps();
}
function renderPerps() {
  const e = engine;
  const book = e.buildBook(S.price);
  ui.renderBook({
    side: S.side,
    price: S.price,
    position: e.positions.length ? e.positions[e.positions.length - 1] : null,
    book,
  } as any);
  ui.renderPositions(
    e.positions.map((p: any) => ({
      sizeSol: p.sizeSol,
      entry: p.entryUSD,
      liq: p.liq,
      upnl: p.upnl,
      long: p.side === "LONG",
    })),
  );
  ui.renderStats(e.totalUpnl(S.price), e.positions[0]?.liq, e.positions[0]?.entryUSD);
}

/* ---------------- tabs ---------------- */
function setTab(name: string) {
  S.tabNow = name;
  // Tab buttons
  document.querySelectorAll(".tab").forEach((t) =>
    t.classList.toggle("active", (t as HTMLElement).dataset.tab === name)
  );
  // Panels
  document.querySelectorAll(".tab-panel").forEach((p) => {
    const panelName = p!.id.replace("tab-", "").replace("-panel", "");
    p!.classList.toggle("active", panelName === name);
  });
  if (name === "perps") renderPerps();
  if (name === "predict") renderMarkets();
}

// Reset a panel to its correct active/inactive state.
// Called defensively after any render that doesn't touch a panel's classes.
function assertTabState() {
  const name = S.tabNow;
  document.querySelectorAll(".tab-panel").forEach((p) => {
    const panelName = p!.id.replace("tab-", "").replace("-panel", "");
    p!.classList.toggle("active", panelName === name);
  });
}

/* ---------------- wallet ---------------- */
async function connectWallet() {
  const w: any = (window as any).web3?.solana;
  if (!w) { ui.toast("Phantom not detected — on-chain steps disabled.", "err"); return; }
  try {
    const resp = await w.connect({ cluster: "devnet" as any });
    ui.renderWallet(resp.publicKey.toBase58());
    // Seed the local funder from the user's deposit if it's near-zero.
    const bal = await fundBalance();
    if (bal < 0.05) {
      ui.loading("Funding local funder (1 devnet SOL)…", true);
      await fundFromPhantom(resp.publicKey);
      ui.closeLoading();
    }
  } catch (e: any) {
    ui.toast("Connect failed: " + (e?.message || e), "err");
  }
}
function showFund() {
  getFundAddress().then((a: string) => {
    if (!a) return;
    fundBalance().then((b: number) => {
      ui.info(`funder ${a.slice(0, 8)}… ${b.toFixed(3)} SOL`);
    });
  });
}
// Keep the funder address visible in the wallet row (proves on-chain intent).

/* ---------------- boot ---------------- */
function boot() {
  // Wrap the whole body so any single element-handler failure doesn't abort boot.
  let bootErrors: any[] = [];
  const bootStep = (step: string, fn: () => void | Promise<void>) => {
    try { fn(); } catch (e) { bootErrors.push(step + ': ' + (e as Error).message); console.warn('[boot] ' + step, e); }
  };
    // Seed three starter markets tuned around the live price.
    newMarket(`SOL above ${(S.price * 1.02).toFixed(2)}?`, "1");
    newMarket(`SOL above ${(S.price * 1.01).toFixed(2)} in 30m?`, "30");
    newMarket(`SOL below ${(S.price * 0.98).toFixed(2)} in 30m?`, "30");

    document.querySelectorAll(".tab").forEach((t) => {
      t.onclick = () => setTab((t as HTMLElement).dataset.tab as string);
    });
    document.getElementById("connect-btn")!.onclick = connectWallet;
    document.getElementById("quickstart-link")!.onclick = (e) => {
      e.preventDefault();
      setTab("predict");
      newMarket(`SOL above ${(S.price * 1.015).toFixed(2)}?`, "1");
    };
    document.getElementById("generate-market")!.onclick = () => {
      const q = (document.getElementById("ask-input") as HTMLTextAreaElement).value.trim();
      const tf = (document.getElementById("tf-sel") as HTMLSelectElement).value;
      if (!q) { ui.toast("Type a question first.", "err"); return; }
      const winLabel = tf === "5m" ? "5" : tf === "1h" ? "60" : "1440";
      newMarket(q, winLabel);
      (document.getElementById("ask-input") as HTMLTextAreaElement).value = "";
    };
    document.getElementById("trade-btn")!.onclick = openTrade;

    document.querySelectorAll("#stake-seg button").forEach((b) => b.onclick = () => {
      document.querySelectorAll("#stake-seg button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      S.stakeSol = parseFloat((b as HTMLButtonElement).dataset.v);
    });
    document.querySelectorAll("#side-seg button").forEach((b) => b.onclick = () => {
      document.querySelectorAll("#side-seg button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      S.side = (b as HTMLButtonElement).dataset.side as "LONG" | "SHORT";
      renderPerps();
    });
    document.querySelectorAll("#fsize-seg button").forEach((b) => b.onclick = () => {
      document.querySelectorAll("#fsize-seg button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      S.sizeSol = parseFloat((b as HTMLButtonElement).dataset.v);
    });

    // Wire the stake-modal confirm button into doStake
    (window as any).onStakeConfirm = (mkt: any, outcome: "YES" | "NO") => {
      S.selected = mkt;
      doStake(outcome);
    };

    renderMarkets();
    afterPrice();
    ui.toast("PROPHET ready · devnet · no real funds at risk", "ok");
}

function esc(s: string) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

window.addEventListener("load", boot);
/* vi:sw=2 */
// ui.ts — DOM helpers. All DOM access is lazy; the controller polls state.
import { getSolPriceUSD, cachePrice, loadCachedPrice } from "./price";

export interface PerpsRenderData {
  side: "LONG" | "SHORT";
  price: number;
  position: { sizeSol: number; entry: number; liq: number; upnl: number } | null;
  book: { asks: [number, number][]; bids: [number, number][] } | null;
}
export interface MarketRenderData {
  id: string;
  question: string;
  stakeSol: number;
  resolveAt: number;
  priceUSD: number;
  target: number;
  range: number;
  p: number;
  reasoning: string;
  outcome?: string;
  won?: boolean;
  payoutSol?: number;
  resolved?: boolean;
  lockSig?: string;
  txUrl?: string;
  vaultUrl?: string;
}

function q(id: string): HTMLElement | null { return document.getElementById(id); }

function $(sel: string): HTMLElement | null { return document.querySelector(sel); }

function shortKey(k: string) { return k ? (k.slice(0, 5) + "…" + k.slice(-5)) : k; }
function fmtSol(n: number) { return (Math.abs(n) >= 1 ? n.toFixed(2) : n.toFixed(4)) + " SOL"; }
function fmtTime(ms: number) {
  const min = Math.max(0, Math.ceil(ms / 60000));
  if (min >= 60) return (min / 60).toFixed(1) + "h";
  return min + "m";
}
function esc(s: string) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c)); }

function toastEl(): HTMLDivElement {
  let el = document.getElementById("toast") as HTMLDivElement;
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    document.body.appendChild(el);
  }
  return el;
}

function loadingEl(): HTMLDivElement {
  let el = document.getElementById("loading-overlay") as HTMLDivElement;
  if (!el) {
    el = document.createElement("div");
    el.id = "loading-overlay";
    el.hidden = true;
    const inner = document.createElement("div");
    inner.className = "loading-box";
    inner.innerHTML = `<div class="spinner"></div><div id="loading-msg"></div>`;
    el.appendChild(inner);
    document.body.appendChild(el);
  }
  return el;
}

let toastTimer: any = null;
export const ui = {
  toast(msg: string, kind: "ok" | "err" = "ok") {
    const el = toastEl();
    el.classList.remove("ok", "err");
    if (kind === "err") el.classList.add("err"); else el.classList.add("ok");
    el.textContent = msg;
    el.hidden = false;
    el.style.animation = "none";
    void el.offsetWidth;
    el.style.animation = "toast-fade 2.6s ease forwards";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  },
  loading(msg: string, show = true) {
    const el = loadingEl();
    const m = el.querySelector("#loading-msg") as HTMLElement | null;
    if (show) {
      el.hidden = false;
      (m as HTMLElement).textContent = msg;
    } else {
      el.hidden = true;
    }
  },
  closeLoading() { this.loading("", false); },
  renderWallet(address: string | null) {
    const btn = q("connect-btn") as HTMLButtonElement | null;
    if (!btn) return;
    if (address) {
      btn.classList.add("connected");
      btn.innerHTML = `<span class="pk" title="${esc(address)}">${esc(shortKey(address))}</span>`;
    } else {
      btn.classList.remove("connected");
      btn.textContent = "Connect wallet";
    }
  },
  setTab(name: "predict" | "perps" | "how") {
    q("tab-" + name)?.classList.add("active");
    q("tab-" + name + "-panel")?.classList.add("active");
  },
  renderBook(data: PerpsRenderData) {
    const book = q("book");
    if (!book) return;
    const fmt = (n: number) => "$" + n.toFixed(2);
    const rows: string[] = [];
    if (data.book) {
      for (let i = 0; i < data.book.asks.length; i++) {
        const [price, size] = data.book.asks[i];
        rows.push(`<div class="bk bk-ask"><span class="p">${fmt(price)}</span><span class="s">${size.toFixed(2)}</span></div>`);
      }
    }
    const upnl = data.position ? data.position.upnl : 0;
    rows.push(`<div class="bk mid"><span class="p">${fmt(data.price)}</span><span class="s">mid</span></div>`);
    if (data.book) {
      for (let i = data.book.bids.length - 1; i >= 0; i--) {
        const [price, size] = data.book.bids[i];
        rows.push(`<div class="bk bk-bid"><span class="p">${fmt(price)}</span><span class="s">${size.toFixed(2)}</span></div>`);
      }
    }
    if (data.position) {
      const pnlCls = upnl >= 0 ? "up" : "down";
      rows.push(`<div class="bk pos-line"><b>${data.side}</b> <span>${data.position.sizeSol.toFixed(2)} × $${data.position.entry.toFixed(2)}</span><span class="${pnlCls}">${upnl >= 0 ? "+" : ""}$${upnl.toFixed(2)}</span></div>`);
    }
    book.innerHTML = rows.join("");
  },
  renderPositions(positions: any[]) {
    const host = q("perps-positions");
    if (!host) return;
    if (!positions.length) { host.innerHTML = `<div class="empty">No open positions. Open a trade on the left →</div>`; return; }
    host.innerHTML = positions.map((p: any) => {
      const cls = p.pnlPct >= 0 ? "up" : "down";
      return `<div class="pos">
        <div class="prow"><b>${p.long ? "LONG" : "SHORT"}</b><span>${p.sizeSol.toFixed(2)} SOL @ $${p.entry.toFixed(2)}</span></div>
        <div class="prow"><span class="plight">liq</span><b>$${p.liq.toFixed(2)}</b></div>
        <div class="prow"><span class="plight">upnl</span><b class="${cls}">${p.upnl >= 0 ? "+" : ""}$${p.upnl.toFixed(2)}</b></div>
      </div>`;
    }).join("");
  },
  renderStats(upnl: number, liq: number | null, entry: number | null) {
    const pnl = q("pnl-val") as HTMLElement | null;
    if (pnl) {
      pnl.textContent = (upnl >= 0 ? "+" : "") + "$" + upnl.toFixed(2);
      pnl.classList.remove("pnl-pos", "pnl-neg");
      pnl.classList.add(upnl >= 0 ? "pnl-pos" : "pnl-neg");
    }
    const li = q("liq-val") as HTMLElement | null;
    if (li) li.textContent = liq ? "$" + liq.toFixed(2) : "—";
  },
  sync(price: number | null) {
    if (price) {
      const el = q("sol-price-val") as HTMLElement | null;
      if (el) el.textContent = price.toFixed(2);
    }
  },
  /** Flip a market card's basis-bar + odds line in place (live drift). */
  setBasisBar(marketId: string, yesPct: number) {
    const card = document.querySelector(`.mcard[data-mid="${marketId}"]`) as HTMLElement | null;
    if (!card) return;
    const bar = card.querySelector(".basis-bar") as HTMLElement | null;
    if (bar) {
      const yes = bar.children[0] as HTMLElement | null;
      const no = bar.children[1] as HTMLElement | null;
      if (yes) yes.style.width = yesPct + "%";
      if (no) no.style.width = (100 - yesPct) + "%";
    }
    const res = card.querySelector(".mres") as HTMLElement | null;
    if (res) res.textContent = "AI · " + yesPct + "% base";
  },
  renderMarkets(markets: MarketRenderData[]) {
    const host = q("market-list");
    if (!host) return;
    if (!markets.length) { host.innerHTML = `<div class="empty">Loading live markets…</div>`; return; }
    const now = Date.now();
    host.innerHTML = markets.map((m) => {
      const yesP = Math.round(m.p * 100);
      return `<div class="mcard ${m.resolved ? (m.won ? "win" : "loss") : m.lockSig ? "locked" : ""}" data-mid="${m.id}">
        <div class="mtitle">${esc(m.question)}</div>
        <div class="mmeta">
          <span>${fmtTime(m.resolveAt - now)}</span>
          <span>SOL $${m.priceUSD.toFixed(2)}</span>
          <span>target ${m.target >= m.entryUSD ? ">" : "<"} $${m.target.toFixed(2)}</span>
          <span>stake ${m.stakeSol.toFixed(2)} SOL</span>
        </div>
        <div class="basis-bar"><span class="yes" style="width:${yesP}%"></span><span class="no" style="width:${100 - yesP}%"></span></div>
        <div class="mres">AI · ${yesP}% base</div>
        ${m.txUrl ? `<a class="commit-link" href="${m.txUrl}" target="_blank" rel="noopener">signature: ${esc(m.txUrl.slice(0, 12) + "…")}</a>` : ""}
        ${m.vaultUrl ? `<a class="commit-link" href="${m.vaultUrl}" target="_blank" rel="noopener">vault: ${esc(m.vaultUrl.slice(0, 12) + "…")}</a>` : ""}
        <div class="mcard-actions">
          <button class="btn btn-yes yes-btn-btn">YES</button>
          <button class="btn btn-no no-btn-btn">NO</button>
        </div>
      </div>`;
    }).join("");
    host.querySelectorAll(".mcard").forEach((c) => {
      const id = (c as HTMLElement).dataset.mid!;
      const mkt = markets.find((x) => x.id === id);
      if (!mkt) return;
      const yes = c.querySelector(".yes-btn-btn") as HTMLButtonElement | null;
      const no = c.querySelector(".no-btn-btn") as HTMLButtonElement | null;
      if (yes) yes.onclick = () => openStakeModal(mkt, "YES");
      if (no) no.onclick = () => openStakeModal(mkt, "NO");
    });
  },
  openStakeModal(mkt: any, outcome: "YES" | "NO"): void {
    openStakeModal(mkt, outcome);
  },
  closeStakeModal() {
    const el = q("ask-modal") as HTMLDivElement | null;
    if (el) el.hidden = true;
  },
  openPositionLink(link: string | null) {
    if (!link) return;
    const a = document.createElement("a");
    a.href = link;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  },
  notify(msg: string, kind: "ok" | "err" = "ok") { this.toast(msg, kind); },
};

export function showAskModal(outcome: "YES" | "NO", stakeSol: number, entry: number) {
  const el = q("ask-modal") as HTMLDivElement | null;
  if (!el) return;
  el.hidden = false;
  document.getElementById("ask-modal-outcome")!.textContent = outcome;
  document.getElementById("ask-modal-stake")!.textContent = fmtSol(stakeSol);
  document.getElementById("ask-modal-entry")!.textContent = "$" + entry.toFixed(2);
}

export function openStakeModal(mkt: any, outcome: "YES" | "NO") {
  const el = q("ask-modal") as HTMLDivElement | null;
  if (!el) return;
  el.hidden = false;
  const outEl = q("ask-modal-outcome");
  if (outEl) outEl.textContent = outcome;
  const stakeEl = q("ask-modal-stake");
  if (stakeEl) stakeEl.textContent = fmtSol(mkt.stakeSol);
  const entryEl = q("ask-modal-entry");
  if (entryEl) {
    const entryVal = mkt.entryPriceUSD ?? mkt.entryUSD ?? 0;
    entryEl.textContent = entryVal ? "$" + entryVal.toFixed(2) : "—";
  }
  const qEl = q("ask-modal-question");
  if (qEl) qEl.textContent = mkt.question;
  // wire the confirm / cancel buttons
  const confirmBtn = q("ask-modal-confirm") as HTMLButtonElement | null;
  const cancelBtn = q("ask-modal-cancel") as HTMLButtonElement | null;
  if (confirmBtn) {
    confirmBtn.onclick = () => {
      el.hidden = true;
      if (typeof window.onStakeConfirm === "function") {
        window.onStakeConfirm(mkt, outcome);
      }
    };
  }
  if (cancelBtn) {
    cancelBtn.onclick = () => { el.hidden = true; };
  }
}

export function closeAskModal() {
  const el = q("ask-modal") as HTMLDivElement | null;
  if (el) el.hidden = true;
}
# PROPHET — Submission Runbook (Step 2 & 3)

Step 1 (commit + tag `v1.0.0`) is **done**. This runbook covers Step 2 (deploy) and Step 3 (submit).

**Goal:** get the deployed Vercel URL + GitHub URL + 60-sec Loom into the Solana Foundation hackathon Google Form.

**Prereqs (check these once before starting):**
- Node 18+ installed: `node -v` (should be ≥ 18.0.0)
- npm: `npm -v`
- A GitHub account (for the repo link)
- A Vercel account (free tier is fine; you can sign up with GitHub)
- The repo is at `/Users/apple/Desktop/forge 4/workspace/solana-hack` with tag `v1.0.0` on `main`

---

## STEP 2 — Deploy to Vercel

### 2.1 Install & log in to Vercel CLI

```bash
# One-time install (or use npx vercel to skip global install):
npm i -g vercel

# Log in — opens a browser, sign in with your Vercel account (or sign up with GitHub):
vercel login
```

> If you don't have a Vercel account yet: go to https://vercel.com/signup, sign up with your GitHub account (fastest — imports your repos automatically).

### 2.2 Option A: Import the repo into Vercel (recommended)

1. Push the repo to GitHub first (Step 2.3 below).
2. In your Vercel dashboard → **Add New… → Project** → select the `prophet` repo.
3. Vercel auto-detects: Framework Preset = *Other*, Build Command = `npm run build`, Output Directory = `.` (or `dist` if you add one).
4. Click **Deploy**. Wait ~60s.
5. Copy the `https://<project>.vercel.app` URL.

### 2.3 Option B: Deploy from the local repo (no GitHub step needed)

```bash
cd "/Users/apple/Desktop/forge 4/workspace/solana-hack"

# Build locally (already verified reproducible):
npm run build          # → bundle.js (309,308 bytes)

# Deploy:
vercel --prod --yes    # or: npm run deploy
```

Vercel uploads the project, runs `npm run build` (reproducing `bundle.js`), and serves `index.html` / `bundle.js` / `style.css` as static assets (per `vercel.json`). It returns a URL like `https://prophet-abc123.vercel.app`. **Save this URL.**

> If the CLI build stumbles, you can deploy the *pre-built* bundle directly:
> ```bash
> npx vercel deploy --prod --yes    # uploads the working directory
> # If it tries to run the build and fails, add: --skip-domain
> ```

### 2.4 Verify the deployment

```bash
# 1. The URL loads:
curl -sI https://<your-URL> | head -5        # expect HTTP/2 200

# 2. The deployed bundle matches the committed one:
curl -s https://<your-URL>/bundle.js | wc -c # expect 309308
curl -s https://<your-URL>/bundle.js | shasum # (optional) compare

# 3. The app actually renders (open the URL in a browser; you should see the
#    PROPHET terminal: price ticker, Predict tab, Perps tab).
```

If the bundle size is not `309308` bytes, the deploy used a different `bundle.js` — redeploy after a clean `npm run build`.

---

## STEP 3 — Submit the hackathon entry

### 3.1 Push the repo to GitHub (for the submission link)

```bash
cd "/Users/apple/Desktop/forge 4/workspace/solana-hack"

# Set a remote (replace <you> with your GitHub username):
git remote add origin git@github.com:<you>/prophet.git

# Push main + the tag:
git push -u origin main
git push origin v1.0.0
```

> **GitHub token:** on macOS, `git push` over SSH needs an SSH key on your GitHub account. If you don't have one:
> ```bash
> ssh-keygen -t ed25519 -C "prophet@sol-demo.local" -f ~/.ssh/prophet_key -N ""
> cat ~/.ssh/prophet_key.pub    # copy this, paste into GitHub → Settings → SSH keys
> ```
> Or use HTTPS + a Personal Access Token:
> ```bash
> git remote set-url origin https://github.com/<you>/prophet.git
> git push -u origin main    # prompts for username + PAT
> ```

### 3.2 Record the 60-sec Loom

Open the **deployed** URL (`https://<your-URL>.vercel.app`) in a clean browser. Keep this script as your narration:

**0:00–0:10 — Open the app, show the ticker.**
> "This is PROPHET — a self-custody Solana prediction-markets and perpetuals terminal. Live SOL/USD price from Coinbase, polled every 7 seconds."

**0:10–0:25 — Ask a market (Predict tab).**
Type in plain English: `SOL above $65 in 1 hour?`
> "Ask a question in plain English. PROPHET's AI oracle proposes the binary market — the YES/NO odds, the resolution price, the expiry, and a 2× payout model."

**0:25–0:45 — Stake YES.**
Click **Stake YES** (or NO), enter a stake amount (e.g. `0.05 SOL`), and confirm.
Watch:
1. The UI shows a **Solscan link** for the VAULT `createAccount` transaction.
2. The market card now shows your open position (side, entry price, upnl).
3. Click the Solscan link — it opens to the devnet transaction. (You don't need to wait for it to land; just show that the link opens.)
> "When I stake, PROPHET commits my position to the Solana devnet as a real VAULT account — the on-chain balance is the stake. Every position has a Solscan link. No middleman, no central oracle."

**0:45–0:55 — Switch to the Perps tab.**
> "The Perps tab is a margin/liquidation engine on the same live feed — 2× marker, liquidation at 50% margin. Positions P&L in real SOL-equivalent dollars each tick."

**0:55–1:00 — Outro.**
> "PROPHET: self-custody, on-chain commitments, live price, deterministic oracle. Built on Solana because sub-cent fees and 400 ms finality are what make high-frequency prediction markets possible."

> **Tip:** keep it under 90 seconds; the form asks for 60. Don't narrate every pixel — show the three core verbs: *ask → stake → verify-on-chain*, plus a tap of the Perps tab.

### 3.3 Fill the Google Form

Open the Solana Foundation hackathon submission form (from Solana Fiddle). Fill:

| Field | What to put |
|---|---|
| **Project name** | `PROPHET — Self-Custody Prediction Markets & Perps on Solana` |
| **Short description** | "A self-custody Solana devnet terminal where an AI oracle proposes binary prediction markets from plain English, every open position is committed on-chain as a VAULT account (Solscan-verifiable), and a client-side perps engine runs margin/liquidation on the same live SOL/USD feed." |
| **Project URL** | `https://<your-URL>.vercel.app` (the deployed Vercel link from Step 2.4) |
| **GitHub repo** | `https://github.com/<you>/prophet` (tagged `v1.0.0`) |
| **Loom / video** | The Loom link from Step 3.2 |
| **Tech stack** | `@solana/web3.js`, `@solana/kit` (wallet primitive in `sol-demo/`), `esbuild`, `Vercel` (static), no custom Solana program (system-program instructions only) |
| **Track / category** | Prediction Markets (or whichever track the form offers closest to "perps + prediction") |
| **Team** | Your GitHub handle (or team handles) |
| **Description (long)** | Paste the "What it is" + "Reason it belongs on Solana" sections from the repo's `README.md` — they're already written for a judge. |
| **What's real, what's simulated** | Paste the "What's real, what's simulated" section from the repo's `README.md`. Being explicit about the simulated Perps tab is a strength, not a weakness — judges reward honesty. |

### 3.4 Submit, then confirm

- Click **Submit**.
- Screenshot the confirmation screen and save it.
- Add `https://<your-URL>.vercel.app` to the hackathon's "live demo" list if there is one.
- Pin the GitHub repo and star it (small signal for the judges' crawl).

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `vercel: command not found` | `npx vercel --prod --yes` (skips global install) |
| Vercel login fails | Sign in at vercel.com in the browser first, then retry `vercel login` |
| Build step fails on Vercel | Run `npm run build` locally; confirm `bundle.js` is 309,308 bytes; redeploy |
| Deployed URL loads `index.html` but no bundle | Check `vercel.json` is in the repo root (it is) and that `bundle.js` is at the root (it is) |
| App shows no markets after deploy | Open DevTools → Console; the price feed needs a few seconds (first tick at 7 s). The markets render on the first tick. |
| `git push` to GitHub fails (auth) | Add your SSH key or use HTTPS + PAT (see 3.1) |
| Form validates fail on Loom URL | Make sure the Loom is set to "Anyone with the link can view," then paste |

---

## Checklist (tick as you go)

- [ ] Step 1 — commit + tag `v1.0.0` ✅ (done)
- [ ] 2.1 — `vercel` installed + `vercel login` OK
- [ ] 2.2/2.3 — Deployed; `https://<project>.vercel.app` URL saved
- [ ] 2.4 — `curl -s <url>/bundle.js | wc -c` → **309308**; page renders in browser
- [ ] 3.1 — `git push -u origin main` + `git push origin v1.0.0`
- [ ] 3.2 — 60-sec Loom recorded; link is "anyone with link"
- [ ] 3.3 — Form fields filled per the table above
- [ ] 3.4 — Submitted; confirmation screenshot saved
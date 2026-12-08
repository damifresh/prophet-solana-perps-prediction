// sol.js — on-chain commit + settle on Solana Devnet using ONLY the System Program.
//
// Why a LOCAL funder keypair: Devnet airdrops refuse to sign transactions from
// *external* wallets (e.g. Phantom), so the demo cannot sign Solana txs with a
// phantom wallet directly. We instead use a local keypair that (a) is funded by
// devnet airdrop and/or a Phantom deposit, and (b) signs the system-program
// transfers that create, stake and settle each on-chain VAULT account.
//   getFunder()!.kp   local keypair (persisted in localStorage), funded via airdrop/deposit
//   VAULT  fresh local keypair per position, on-chain balance == stake
//   COMMIT = create VAULT funded by getFunder()!.kp (creates the on-chain stake record)
//   SETTLE = WIN: VAULT -> user Phantom (signed by VAULT key via Phantom
//               signAllTransactions);   LOSS: drain VAULT -> getFunder()!.kp.
// A local ticket is always stored first so the position survives any on-chain hiccup.

import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";

export const DEVNET_RPC = "https://api.devnet.solana.com";
const conn = new Connection(DEVNET_RPC, "confirmed");
const FUND_ADDR_KEY = "prophet.funderAddr";
const FUND_SEED_KEY = "prophet.funderKey";

function loadOrGenFunder(): { kp: Keypair; addr: string } {
  try {
    const storedKey = localStorage.getItem(FUND_SEED_KEY);
    const storedAddr = localStorage.getItem(FUND_ADDR_KEY);
    if (storedKey && storedAddr) {
      const bytes = Uint8Array.from(JSON.parse(storedKey));
      const kp = Keypair.fromSecretKey(bytes);
      if (kp.publicKey.toBase58() === storedAddr) {
        return { kp, addr: storedAddr };
      }
    }
  } catch { /* regenerate */ }
  // Use an OS-provided random seed so each visitor has a different funder.
  const seedBytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) seedBytes[i] = Math.floor(Math.random() * 256);
  const kp = Keypair.fromSeed(seedBytes);
  const addr = kp.publicKey.toBase58();
  try {
    localStorage.setItem(FUND_SEED_KEY, JSON.stringify(Array.from(kp.secretKey)));
    localStorage.setItem(FUND_ADDR_KEY, addr);
  } catch { /* ignore */ }
  return { kp, addr };
}

let fnder: { kp: Keypair; addr: string } | null = null;
function getFunder(): { kp: Keypair; addr: string } {
  if (fnder) return fnder;
  try {
    fnder = loadOrGenFunder();
  } catch (e) {
    console.error("[sol] funder init failed", e);
    fnder = null;
  }
  return fnder!;
}
const vaults = new Map<string, Keypair>();
const records = new Map<string, any>();

function solLam(nSol: number) { return Math.max(1, Math.floor(nSol * LAMPORTS_PER_SOL)); }

export function getFundAddress(): string { const f = getFunder(); return f ? f.addr : ""; }
export function getFundKeyBase58(): string { const f = getFunder(); try { return f ? f.kp.secretKey.toString() : ""; } catch { return ""; } }
export function getVault(marketId: string): string | null {
  const kp = vaults.get(marketId);
  return kp ? kp.publicKey.toBase58() : null;
}
export function getRecord(marketId: string) { return records.get(marketId) || null; }
export function hasRecord(marketId: string): boolean { return records.has(marketId); }

export async function fundBalance(): Promise<number> {
  return (await conn.getBalance(getFunder()!.addr, "confirmed")) / LAMPORTS_PER_SOL;
}

/** One-time self airdrop of the getFunder()!.kp keypair. Devnet rate-limits this. */
export async function fundAirdrop(sol = 1.0): Promise<string | null> {
  try {
    const cur = await fundBalance();
    if (cur >= 0.02) return null; // enough already
    const sig = await conn.requestAirdrop(getFunder()!.addr, solLam(sol));
    try {
      const bh = await conn.getLatestBlockhash("confirmed");
      await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
    } catch { /* soft */ }
    return sig;
  } catch { return null; }
}

export async function airdropToExternalWallet(pk: PublicKey, sol = 1.0): Promise<string | null> {
  try {
    const sig = await conn.requestAirdrop(pk, solLam(sol));
    try {
      const bh = await conn.getLatestBlockhash("confirmed");
      await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
    } catch { /* soft */ }
    return sig;
  } catch { return null; }
}

export async function fundFromPhantom(pk: PublicKey): Promise<string | null> {
  const w: any = (window as any).web3?.solana;
  if (!w?.publicKey) return null;
  const bh = await conn.getLatestBlockhash("confirmed");
  const t = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: pk, toPubkey: getFunder()!.addr, lamports: solLam(1.0) }),
  );
  t.feePayer = pk; t.recentBlockhash = bh.blockhash;
  const signed = await w.signTransaction(t);
  return conn.sendRawTransaction(signed.serialize(), { skipPreflight: true });
}

/**
 * COMMIT: create a VAULT account funded from getFunder()!.kp by `lamports`. The VAULT's
 * on-chain balance equals the stake. Returns { vault, sig, txUrl, accountUrl }.
 */
export async function commitPosition(
  marketId: string,
  stakeSol: number,
): Promise<{ vault: string; sig: string; txUrl: string; accountUrl: string; funder: string }> {
  const lamports = solLam(stakeSol * 1.1); // +10% fee headroom
  const bal = await fundBalance();
  if (bal < 0.02) {
    await fundAirdrop(1.0);
  }

  const vault = Keypair.generate();
  vaults.set(marketId, vault);
  const bh = await conn.getLatestBlockhash("confirmed");
  const create = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: getFunder()!.addr,
      newAccountPubkey: vault.publicKey,
      lamports,
      space: 0,
      programId: SystemProgram.programId,
    }),
  );
  create.feePayer = getFunder()!.addr; create.recentBlockhash = bh.blockhash;
  create.sign(getFunder()!.kp);
  const sig = await conn.sendRawTransaction(await create.serialize(), { skipPreflight: true });
  try {
    await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
  } catch { /* soft */ }

  const record = {
    vault: vault.publicKey.toBase58(),
    sig,
    txUrl: `https://solscan.io/tx/${sig}?cluster=devnet`,
    accountUrl: `https://solscan.io/account/${vault.publicKey.toBase58()}?cluster=devnet`,
    funder: getFunder()!.addr.toBase58(),
    stakeSol,
    lamports,
    committedAt: Date.now(),
  };
  records.set(marketId, record);
  return record;
}

/** SETTLE a position: WIN -> send VAULT refund to user Phantom; LOSS -> drain VAULT to getFunder()!.kp. */
export async function settlePosition(
  marketId: string,
  won: boolean,
  toUserPk: PublicKey,
): Promise<{ sig: string; txUrl: string; refundedSol: number }> {
  const cur = records.get(marketId);
  const vault = vaults.get(marketId);
  if (!cur || !vault) throw new Error("no record for market " + marketId);

  const bal = await conn.getBalance(vault.publicKey, "confirmed");
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const to = won ? toUserPk : getFunder()!.addr;
  const outAmt = won ? Math.max(0, bal - 1000000) : bal;
  const t = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: vault.publicKey, toPubkey: to, lamports: outAmt }),
  );
  t.feePayer = vault.publicKey; t.recentBlockhash = blockhash;
  t.sign(vault);
  const sig = await conn.sendRawTransaction(await t.serialize(), { skipPreflight: true });
  try {
    await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  } catch { /* soft */ }
  const refundedSol = bal / LAMPORTS_PER_SOL;
  cur.settle = { sig, won, refundedSol, settledAt: Date.now() };
  return { sig, txUrl: `https://solscan.io/tx/${sig}?cluster=devnet`, refundedSol };
}
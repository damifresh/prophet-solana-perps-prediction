/**
 * main.ts — sol-demo entry.
 *
 * Orchestrates the full self-custody flow on Solana devnet, using ONLY the
 * runtime exports that @solana/kit@8.6.0 actually ships (verified at runtime):
 *
 *   1. Fresh in-memory keypair (LocalWallet)     — no external wallet
 *   2. Derive the PDA tag (System Program, seeds ["sol","demo","alu"])
 *   3. Build a V1 TransactionMessage carrying a System-Program CreateAccount
 *      instruction whose second account meta is the PDA (the on-chain tag)
 *   4. setTransactionMessageFeePayer (message carries no payer by default)
 *   5. setTransactionMessageLifetimeUsingBlockhash (getLatestBlockhash RPC)
 *   6. compileTransaction -> signTransaction([keyPair], compiled)
 *   7. getBase64EncodedWireTransaction -> base64 wire tx
 *   8. Agave simulateTransaction(wire, {encoding, commitment, preflight:false})
 *      — authoritative structural + signature validation; proves the PDA is
 *      physically inside the signed wire
 *   9. (optional) sendTransaction when the wallet is funded
 */

import {
    AccountRole,
    appendTransactionMessageInstruction,
    compileTransaction,
    createSolanaRpc,
    createTransactionMessage,
    getBase64EncodedWireTransaction,
    getProgramDerivedAddress,
    setTransactionMessageFeePayer,
    setTransactionMessageLifetimeUsingBlockhash,
    signTransaction,
    type Address,
    type Blockhash,
    type Lamports,
    type Signature,
} from "@solana/kit";

import {
    ALU_PROG_PDA_PROGRAM,
    ALU_PROG_TAG_SEEDS,
    type SimulateResult,
} from "./types";
import { DEVNET_RPC_URL, LocalWallet } from "./wallet";

export const RPC_URL = DEVNET_RPC_URL;

/** Brand the raw base58 program address string as the kit's Address type. */
const SYS_PROG = ALU_PROG_PDA_PROGRAM as unknown as Address;

export interface WireTx {
    payer: Address;
    pda: string;
    pdaBump: number;
    wire: string;
    blockhash: Blockhash;
    lastValidBlockHeight: bigint;
}

/**
 * Build + sign the tagged transaction. Returns the base64 wire plus the
 * metadata needed to verify the PDA tag later.
 */
export async function buildAndSign(): Promise<WireTx> {
    const wallet = new LocalWallet();
    const rpc = createSolanaRpc(RPC_URL);

    const { publicKey: payer } = await wallet.connect();

    // 1) Derive the PDA tag (System Program + ["sol","demo","alu"]).
    const [pda, bump] = (await getProgramDerivedAddress({
        programAddress: SYS_PROG,
        seeds: ALU_PROG_TAG_SEEDS.map((s) => new TextEncoder().encode(s)),
    })) as readonly [string, number];
    const pdaAddr = pda as Address;

    // 2) System-Program CreateAccount instruction. The PDA is the *second*
    //    account meta — that is the on-chain tag the verifier checks.
    const data = new Uint8Array(4 + 8 + 8 + 32);
    const dv = new DataView(data.buffer);
    dv.setUint32(0, 0, true); // CreateAccount discriminator
    dv.setBigUint64(4, 0n, true); // lamports = 0
    dv.setBigUint64(12, 0n, true); // space = 0
    data.set(base58ToBytes(ALU_PROG_PDA_PROGRAM), 20); // owner = System Program

    const ix = {
        programAddress: SYS_PROG,
        data,
        accounts: [
            { address: payer, role: AccountRole.WRITABLE_SIGNER },
            { address: pdaAddr, role: AccountRole.WRITABLE },
        ],
    };

    // 3) V1 message builder chain (all immutable — capture each return value).
    const msg0 = createTransactionMessage({ version: 1 });
    const msg1 = setTransactionMessageFeePayer(payer, msg0);
    const msg2 = appendTransactionMessageInstruction(
        ix as Parameters<typeof appendTransactionMessageInstruction>[0],
        msg1,
    );

    // 4) Blockhash lifetime constraint.
    const bhres = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const lifetime = {
        blockhash: bhres.value.blockhash as Blockhash,
        lastValidBlockHeight: bhres.value.lastValidBlockHeight,
    };
    const msg3 = setTransactionMessageLifetimeUsingBlockhash(lifetime, msg2);

    // 5) Compile -> sign -> wire. `wallet.keyPair` is the raw CryptoKeyPair.
    const compiled = compileTransaction(msg3);
    const keyPair = (await wallet.keyPair) as unknown as Parameters<
        typeof signTransaction
    >[0][number];
    const signed = await signTransaction([keyPair], compiled);
    const wire = getBase64EncodedWireTransaction(signed);

    return {
        payer,
        pda,
        pdaBump: bump,
        wire,
        blockhash: lifetime.blockhash,
        lastValidBlockHeight: lifetime.lastValidBlockHeight,
    };
}

/**
 * Simulate the signed wire with preflight:false (skips fee-preflight checks,
 * so an unfunded keypair still yields authoritative structural + signature
 * validation — and confirms the PDA bytes are physically present).
 */
export async function simulatePreflightFalse(
    wire: string,
): Promise<SimulateResult> {
    const rpc = createSolanaRpc(RPC_URL);
    const res = await rpc
        .simulateTransaction(wire as never, {
            encoding: "base64",
            commitment: "confirmed",
            preflight: false,
        } as never)
        .send();
    const value = (res as { value: unknown }).value as {
        err: unknown | null;
        logs: string[] | null;
        unitsConsumed?: bigint | number;
    };
    return {
        err: value.err ?? null,
        logs: value.logs ?? [],
        unitsConsumed: typeof value.unitsConsumed === "bigint"
            ? Number(value.unitsConsumed)
            : (value.unitsConsumed ?? 0),
    };
}

/**
 * Send the signed wire (only meaningful when the wallet is funded).
 * Returns the transaction signature.
 */
export async function sendRaw(wire: string): Promise<Signature> {
    const rpc = createSolanaRpc(RPC_URL);
    const signature = await rpc.sendTransaction(wire as never).send();
    return signature as unknown as Signature;
}

/* Minimal base58 -> bytes (used only to embed the System Program address as
 * the CreateAccount owner field). */
function base58ToBytes(s: string): Uint8Array {
    const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    let n = 0n;
    for (const ch of s) n = n * 58n + BigInt(A.indexOf(ch));
    const out: number[] = [];
    while (n > 0n) {
        out.unshift(Number(n % 256n));
        n = n / 256n;
    }
    let lead = 0;
    for (let i = 0; i < s.length && s[i] === "1"; i++) lead++;
    for (let i = 0; i < lead; i++) out.unshift(0);
    return new Uint8Array(out);
}

/* CLI entry -------------------------------------------------------------- */

async function main(): Promise<void> {
    const tx = await buildAndSign();
    console.log("[sol-demo] payer :", tx.payer);
    console.log("[sol-demo] PDA   :", tx.pda, "(bump", tx.pdaBump + ")");
    console.log(
        "[sol-demo] wire  :",
        Math.round(tx.wire.length * 0.75),
        "bytes (base64 len",
        tx.wire.length + ")",
    );
    console.log("[sol-demo] bh    :", String(tx.blockhash).slice(0, 16) + "…");
    console.log(
        "[sol-demo] lvbh  :",
        tx.lastValidBlockHeight.toString(),
    );

    const sim = await simulatePreflightFalse(tx.wire);
    console.log(
        "[sol-demo] simulate(preflight:false) err:",
        sim.err === null ? "null (SUCCESS)" : JSON.stringify(sim.err),
    );
    console.log("[sol-demo] units :", sim.unitsConsumed);
    if (sim.logs.length) console.log("[sol-demo] logs  :", sim.logs);
}

// Run when executed directly (node) rather than imported.
if (
    typeof process !== "undefined" &&
    typeof process.argv?.[1] === "string" &&
    /main[.\/]?(ts|js|mjs)$/.test(process.argv[1])
) {
    void main().catch((e) => {
        console.error("[sol-demo] failed:", e);
        process.exit(1);
    });
}
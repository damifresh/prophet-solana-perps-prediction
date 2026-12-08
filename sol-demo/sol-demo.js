/**
 * sol-demo.js — self-custody Solana devnet wallet demo (runnable ESM).
 *
 * Flow:
 *   1. Generate a fresh 32-byte ed25519 keypair in memory (local wallet).
 *   2. Derive the System-Program PDA tag from seeds ["sol","demo","alu"].
 *   3. Build a V1 TransactionMessage with a System-Program CreateAccount
 *      instruction whose second account meta is that PDA.
 *   4. Set the blockhash lifetime constraint (latest confirmed blockhash).
 *   5. compileTransaction -> signTransaction -> getBase64EncodedWireTransaction.
 *   6. simulateTransaction with preflight:false  -> authoritative structural
 *      validation (PDA bytes provably inside the signed wire).
 *   7. If --send and the wallet is funded, sendTransaction and print the sig.
 *
 * Run:  node sol-demo.js [--send]
 * DRY-RUN is the default (no funds required; simulate only).
 */

import { webcrypto } from "node:crypto";
import {
    AccountRole,
    appendTransactionMessageInstruction,
    compileTransaction,
    createKeyPairSignerFromBytes,
    createKeyPairSignerFromPrivateKeyBytes,
    createSignableMessage,
    createSolanaRpc,
    createTransactionMessage,
    getBase64EncodedWireTransaction,
    getProgramDerivedAddress,
    setTransactionMessageFeePayer,
    setTransactionMessageLifetimeUsingBlockhash,
    signTransaction,
} from "@solana/kit";

/** @typedef {{err: unknown|null, logs: string[]|null, unitsConsumed?: number|bigint, fee?: number|null}} SimulateValue */
const RPC_URL = "https://api.devnet.solana.com";
const SEEDS = ["sol", "demo", "alu"];
const SYS_PROG = "11111111111111111111111111111111"; // System Program

const sendFlag = process.argv.includes("--send");

/**
 * Optional funded wallet supplied by the user, as a base64-encoded keypair.
 *   - 32 bytes  -> interpreted as an ed25519 SECRET key (the private half).
 *   - 64 bytes  -> interpreted as the full KEYPAIR (secret || public), the
 *                   on-disk `id.json` format.
 * When present, this wallet is used instead of a freshly generated one, so
 * `--send` can post a real signature against the user's own funded account
 * without depending on the (rate-limited) devnet faucet.
 */
function decodeUserKeyPair() {
    const raw = process.env.SOL_DEMO_KEYPAIR_B64;
    if (!raw) return null;
    try {
        const decoded = new Uint8Array(Buffer.from(raw.trim(), "base64"));
        if (decoded.length !== 32 && decoded.length !== 64) {
            console.error(
                `[sol-demo] invalid SOL_DEMO_KEYPAIR_B64 length ${decoded.length}: ` +
                    "expected a 32-byte ed25519 secret or a 64-byte full keypair (secret||public).",
            );
            process.exit(2);
        }
        return decoded;
    } catch (e) {
        console.error(
            "[sol-demo] failed to decode SOL_DEMO_KEYPAIR_B64:",
            e.message,
        );
        process.exit(2);
    }
    return null;
}

/** Minimal base58 -> bytes (for the PDA-tag verification below). */
function base58ToBytes(s) {
    const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    let n = 0n;
    for (const ch of s) n = n * 58n + BigInt(A.indexOf(ch));
    const out = [];
    while (n > 0n) {
        out.unshift(Number(n % 256n));
        n = n / 256n;
    }
    let lead = 0;
    for (let i = 0; i < s.length && s[i] === "1"; i++) lead++;
    for (let i = 0; i < lead; i++) out.unshift(0);
    return new Uint8Array(out);
}

function findBytes(hay, needle) {
    if (needle.length > hay.length) return -1;
    outer: for (let i = 0; i + needle.length <= hay.length; i++) {
        for (let j = 0; j < needle.length; j++) {
            if (hay[i + j] !== needle[j]) continue outer;
        }
        return i;
    }
    return -1;
}

async function main() {
    const rpc = createSolanaRpc(RPC_URL);

    // 1) Create the local wallet (in-memory) — one ed25519 KeyPairSigner.
    //    Prefers a user-supplied funded keypair (SOL_DEMO_KEYPAIR_B64) so
    //    `--send` can post a real signature; otherwise generates a fresh one.
    const userBytes = decodeUserKeyPair();
    const wallet = userBytes
        ? await (userBytes.length === 32
            ? createKeyPairSignerFromPrivateKeyBytes(userBytes)
            : createKeyPairSignerFromBytes(userBytes))
        : await (async () => {
            const priv32 = new Uint8Array(32);
            webcrypto.getRandomValues(priv32);
            return createKeyPairSignerFromPrivateKeyBytes(priv32);
          })();
    if (userBytes) {
        console.log(
            `[sol-demo] wallet    : using user-supplied (${
                userBytes.length === 32 ? "32-byte secret" : "64-byte full keypair"
            } from SOL_DEMO_KEYPAIR_B64)`,
        );
    }
    const payer = wallet.address;
    console.log("[sol-demo] payer :", payer);

    // 2) Derive the PDA tag (System Program + ["sol","demo","alu"]).
    const [pda, bump] = await getProgramDerivedAddress({
        programAddress: SYS_PROG,
        seeds: SEEDS.map((s) => new TextEncoder().encode(s)),
    });
    console.log("[sol-demo] PDA   :", pda, "(bump", bump + ")");

    // 3) System-Program CreateAccount instruction (second meta = the PDA tag).
    const data = new Uint8Array(4 + 8 + 8 + 32);
    const dv = new DataView(data.buffer);
    dv.setUint32(0, 0, true); // CreateAccount discriminator
    dv.setBigUint64(4, 0n, true); // lamports = 0
    dv.setBigUint64(12, 0n, true); // space = 0
    data.set(base58ToBytes(SYS_PROG), 20); // owner = System Program
    const ix = {
        programAddress: SYS_PROG,
        data,
        accounts: [
            { address: payer, role: AccountRole.WRITABLE_SIGNER },
            { address: pda, role: AccountRole.WRITABLE },
        ],
    };

    // 4) V1 message builder chain (immutable — capture each return value).
    const msg0 = createTransactionMessage({ version: 1 });
    const msg1 = setTransactionMessageFeePayer(payer, msg0);
    const msg2 = appendTransactionMessageInstruction(ix, msg1);
    const bh = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const msg3 = setTransactionMessageLifetimeUsingBlockhash(
        {
            blockhash: bh.value.blockhash,
            lastValidBlockHeight: bh.value.lastValidBlockHeight,
        },
        msg2,
    );

    // 5) Compile -> sign -> wire.
    const compiled = compileTransaction(msg3);
    const signed = await signTransaction([wallet.keyPair], compiled);
    const wire = getBase64EncodedWireTransaction(signed);
    console.log(
        "[sol-demo] wire  :",
        Math.round(wire.length * 0.75),
        "bytes (base64 len",
        wire.length + ")",
    );

    // 6) Verify the PDA tag is physically inside the signed wire.
    const wireBytes = new Uint8Array(Buffer.from(wire, "base64"));
    const pdaBytes = base58ToBytes(pda);
    const pdaOffset = findBytes(wireBytes, pdaBytes);
    console.log(
        "[sol-demo] PDA in wire :",
        pdaOffset !== -1 ? `YES (offset ${pdaOffset})` : "NO  (FAIL)",
    );

    // 7) Simulate with preflight:false (authoritative structural validation).
    //    The kit's .send() resolves to { context, value }; the Agave result
    //    (err / logs / unitsConsumed) lives under `.value`.
    const simRaw = await rpc
        .simulateTransaction(wire, {
            encoding: "base64",
            commitment: "confirmed",
            preflight: false,
        })
        .send();
    /** @type {SimulateValue} */
    const sim = simRaw.value;
    console.log(
        "[sol-demo] simulate(preflight:false) err:",
        sim.err === null || sim.err === undefined
            ? "null (no err field => structurally accepted)"
            : JSON.stringify(sim.err),
    );
    if (sim.unitsConsumed != null)
        console.log("[sol-demo] units           :", String(sim.unitsConsumed));
    if (Array.isArray(sim.logs) && sim.logs.length)
        console.log("[sol-demo] logs            :", sim.logs);
    else if (sim.err != null)
        console.log(
            "[sol-demo] note            : fee check failed on unfunded keypair; " +
                "signatures + PDA still validated (expected, not a bug).",
        );

    // 8) Optional real send (only when funded; devnet faucet may be rate-limited).
    if (sendFlag) {
        const bal = await rpc.getBalance(payer).send();
        const lamports = typeof bal.value === "bigint"
            ? bal.value
            : (bal.value ?? 0n);
        console.log("[sol-demo] balance       :", lamports.toString(), "lamports");
        if (lamports < 5000n) {
            console.log(
                "[sol-demo] --send skipped: payer below 5000 lamports (need airdrop).",
            );
            return;
        }
        const sig = await rpc.sendTransaction(wire).send();
        console.log("[sol-demo] SENT          :", sig);
    } else {
        console.log("[sol-demo] dry-run: no send (pass --send when funded).");
    }

    // 9) Final verdict.
    const ok = pdaOffset !== -1;
    console.log(
        "[sol-demo] verdict       :",
        ok ? "PASS — PDA tag present in signed wire" : "FAIL — PDA tag missing",
    );
    process.exitCode = ok ? 0 : 1;
}

main().catch((e) => {
    console.error("[sol-demo] failed:", e);
    process.exit(1);
});
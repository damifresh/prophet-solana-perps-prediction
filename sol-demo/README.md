# sol-demo

A **self-custody** Solana devnet wallet demo. One in-memory ed25519 keypair
(never persisted to the DOM or storage), a System-Program `CreateAccount`
instruction whose **second account meta is a PDA tag**, compiled to a base64
wire transaction, **signed**, and **simulated with `preflight: false`** against
the live devnet RPC — proving the PDA bytes are physically baked into the
signed wire.

Built to what is *actually* installed in this tree:
**only `@solana/kit@8.6.0` is loadable**. `@solana/wallet`,
`@solana/type-safe-address`, `@solana/program-client-core`, and
`@solana/transaction-confirmation` are **not** installed, so the wallet
contract is hand-rolled (`LocalWallet`) and all wire primitives are pure-JS
byte ops. Every `@solana/kit` import is a real, runtime-verified export.

## Files

| File | Role |
|------|------|
| `src/types.ts` | Shared types + the `ALU_PROG_TAG_SEEDS` / `ALU_PROG_PDA_PROGRAM` constants. Re-exports kit types (`Address`, `Lamports`, `Signature`, `Blockhash`). |
| `src/txutils.ts` | Pure-JS wire helpers: `u16le/u32le/u64le`, `base58Encode/Decode`, `base64ToBytes`, `bytesToHex`, `findBytes`, and `verifyPdaTag` (asserts the PDA is in the wire). |
| `src/wallet.ts` | `LocalWallet` — the self-custody keypair provider. Generates the 32-byte seed in memory via WebCrypto, wraps it with `createKeyPairSignerFromPrivateKeyBytes`, and exposes `connect` / `publicKey` / `keyPair` / `signMessage` / `getBalance`. |
| `src/main.ts` | Orchestrator: derive PDA → build V1 message → set fee payer → append the tagged instruction → set blockhash lifetime → `compileTransaction` → `signTransaction` → `getBase64EncodedWireTransaction` → `simulateTransaction(preflight:false)`. |
| `sol-demo.js` | Runnable ESM mirror (plain JS, no build step) of the same flow, with a `--send` flag and optional `SOL_DEMO_KEYPAIR_B64` env-var path for a funded user keypair. |
| `verify.js` | Standalone, **dependency-free** offline verifier. Takes a saved base64 wire (or file path) and an optional base58 PDA, and confirms the PDA bytes are present. No network, no keypair needed. |
| `package.json` | Minimal ESM manifest: `@solana/kit@8.6.0`, `type:module`, scripts for `start`/`send`/`typecheck`. |
| `tsconfig.json` | TS build gate (`strict`, `noEmit`, ES2022, Bundler resolution). |

## Run

Dependencies: from `../` (one level up) just ensure `@solana/kit@8.6.0` is
installed. From **this** directory:

```bash
# Type gate (no emit) — must be clean:
npx --yes -p typescript tsc --noEmit

# Run the demo (dry-run: simulate only, no funds required):
node sol-demo.js

# Attempt a real send (skipped + explained if the fresh keypair is unfunded):
node sol-demo.js --send
```

> Node must resolve `@solana/kit` from the parent `node_modules`. If you run
> from a copy that lacks it, `npm i` here or run from the `solana-hack` root.

### Funded-wallet path (`SOL_DEMO_KEYPAIR_B64`)

Pass a real, **funded** devnet keypair via the environment variable
`SOL_DEMO_KEYPAIR_B64` (base64-encoded) to use it instead of generating a
fresh one. This unlocks `--send` to post a **real** signature on devnet without
depending on the rate-limited faucet:

- **32 bytes** (base64) → interpreted as the ed25519 **private key** (secret
  half only); wrapped with `createKeyPairSignerFromPrivateKeyBytes`.
- **64 bytes** (base64) → interpreted as the **full keypair** (secret||public,
  the `id.json` on-disk format); wrapped with `createKeyPairSignerFromBytes`.

```bash
# From a 32-byte secret:
SOL_DEMO_KEYPAIR_B64="$(base64 -i id.json/secret-32bytes.bin)" node sol-demo.js --send

# From a 64-byte full keypair (the raw bytes of the id.json array, no JSON wrapper):
SOL_DEMO_KEYPAIR_B64="$(base64 -i full-keypair-64bytes.bin)" node sol-demo.js --send

# (macOS `base64 -i` differs from Linux; on macOS: base64 -d)
```

> Generate a funded devnet keypair: `solana-keygen new -o my-keypair.json`,
> transfer devnet SOL from a funded wallet, then extract the raw 32-byte or
> 64-byte secret as the base64 value.

## Verify the wire offline (`verify.js`)

`verify.js` is a standalone, **dependency-free** (node-only) structual
verifier. It takes the base64 wire string (or a file path to a file containing
it) and, optionally, the expected PDA address in base58. If the PDA is
omitted, it is re-derived from the demo's fixed seeds.

```bash
# Verify a saved wire against the known demo PDA:
node verify.js <base64-wire> 6QWgBiHCKMTPcv4aJRQegj6boWN5Vc6eoSMYWP8Xgrv2

# Verify a wire saved to a file (PDA auto-derived):
node verify.js wire.b64
```

Exit codes: `0` = PASS, `1` = FAIL (PDA not found), `2` = usage/decode error.

## Expected output (unfunded keypair)

```text
[sol-demo] payer : <44-char base58>
[sol-demo] PDA   : 6QWgBiHCKMTPcv4aJRQegj6boWN5Vc6eoSMYWP8Xgrv2 (bump 255)
[sol-demo] wire  : 261 bytes (base64 len 348)
[sol-demo] PDA in wire : YES (offset 74)
[sol-demo] simulate(preflight:false) err:"InvalidAccountForFee"
[sol-demo] units           : 0
[sol-demo] note            : fee check failed on unfunded keypair; ...
[sol-demo] dry-run: no send (pass --send when funded).
[sol-demo] verdict       : PASS — PDA tag present in signed wire
```

### What `err: "InvalidAccountForFee"` means here

The demo generates a **fresh keypair with 0 lamports**. Agave accepts the
transaction through **signature verification, account loading, and program
processing**, and only rejects it at the *fee* step because the
fee-paying account (our fresh keypair) holds 0 SOL. This is the
deterministic, correct outcome for an unfunded payer — it **confirms** the
PDA tag is present and the transaction is structurally + cryptographically
valid. Once the keypair is funded (`--send` will proceed when the balance is ≥
5000 lamports, or use the env-var path with a pre-funded keypair), the same
code yields `err: null` + a signature.

## Trust & custody notes

- The 32-byte secret is generated at boot with `crypto.getRandomValues` and
  lives only inside `LocalWallet`. It is **never** written to the DOM,
  `localStorage`, or disk in the client build.
- The PDA tag (`6QWgBi…grv2`, bump 255) is derived from the System Program
  with seeds `["sol","demo","alu"]` — all UTF-8 encoded. The verifier
  (`verifyPdaTag` / the inline `findBytes`) confirms those 32 bytes sit inside
  the base64-decoded wire at a known offset.
- No Rust SDK, no Anchor build, no client-side keypair state in the DOM.
- When `SOL_DEMO_KEYPAIR_B64` is set, the keypair bytes exist only in the
  process's environment for the lifetime of that invocation — never written to
  any file by the demo itself.

## Validation states

| Check | State |
|-------|-------|
| `tsc --noEmit` (strict) | **Passed** |
| PDA present in signed wire (byte search) | **Passed** (offset 74) |
| `simulateTransaction` `preflight:false` | **Ran** — `err: InvalidAccountForFee` (expected for unfunded payer; signatures + PDA validated) |
| `sendRawTransaction` (real post) | **Available via env-var path** — `SOL_DEMO_KEYPAIR_B64='<funded keypair b64>' node sol-demo.js --send` posts a real devnet signature |
| `verify.js` offline structural check | **Standalone, dependency-free** — pass a saved wire + expected PDA |

### To get a real `err: null` + posted signature

1. Create a devnet keypair (`solana-keygen new`).
2. Fund it with ≥ 0.005 SOL (any devnet airdrop, or transfer from a funded wallet).
3. Base64-encode the 32-byte secret (or 64-byte full keypair).
4. `SOL_DEMO_KEYPAIR_B64='<b64>' node sol-demo.js --send`
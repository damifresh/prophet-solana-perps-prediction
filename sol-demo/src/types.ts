/**
 * types.ts — shared types for the sol-demo self-custody wallet.
 *
 * Re-exports only the types `@solana/kit@8.6.0` actually ships (verified
 * against node_modules/@solana/kit/dist/types). `@solana/wallet` is not
 * installed in this tree, so a minimal wallet contract is hand-rolled below.
 */

import type {
    Address,
    Blockhash,
    Lamports,
    Signature,
} from "@solana/kit";

export type { Address, Blockhash, Lamports, Signature };

/* ------------------------------------------------------------------ */
/* Constants (must be byte-identical across main.ts and sol-demo.js)    */
/* ------------------------------------------------------------------ */

/**
 * The on-chain "tag" burned into the signed transaction's account metas.
 * It is a PDA derived by the System Program from three seeds:
 *   "sol" | "demo" | "alu"
 * The verifier simply confirms the wire bytes contain this 32-byte address.
 */
export const ALU_PROG_TAG_SEEDS = ["sol", "demo", "alu"] as const;

/** The program whose PDA we use as the instruction tag. The System Program
 *  works because no custom program needs to be deployed to devnet — any
 *  well-formed 32-byte off-curve address is valid as a PDA. */
export const ALU_PROG_PDA_PROGRAM =
    "11111111111111111111111111111111"; // System Program

/* ------------------------------------------------------------------ */
/* Minimal wallet contract (hand-rolled; @solana/wallet is not present) */
/* ------------------------------------------------------------------ */

export interface IWalletProvider {
    /** Connect and return the public identity + current balance. */
    connect(): Promise<WalletAccount>;
    /**
     * Sign one message byte-string (the compiled tx bytes) and return a
     * 64-byte ed25519 signature.
     */
    signMessage(message: Uint8Array): Promise<Uint8Array>;
    /** Current on-chain balance of the wallet in lamports. */
    getBalance(): Promise<Lamports>;
    /** Public identity (base58 string). */
    readonly publicKey: Promise<Address>;
}

export interface WalletAccount {
    publicKey: Address;
    lamports: Lamports;
}

/* ------------------------------------------------------------------ */
/* The shape Agave returns for simulateTransaction                     */
/* ------------------------------------------------------------------ */

export interface SimulateResult {
    err: unknown | null;
    logs: string[];
    unitsConsumed: number;
}
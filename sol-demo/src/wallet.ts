/**
 * wallet.ts — self-custody in-memory wallet provider.
 *
 * This is the "keypair lives only inside the program bytes" wallet from the
 * spec. A fresh ed25519 keypair is generated in memory at boot, never written
 * to the DOM or localStorage in the client bundle, and used exclusively to
 * sign the bytes of the compiled transaction before they are shipped as the
 * base64 wire transaction.
 *
 * Uses only `@solana/kit` runtime exports that are loadable in this tree:
 *   - createKeyPairSignerFromPrivateKeyBytes(priv32) -> Promise<KeyPairSigner>
 *   - createSolanaRpc(url) for balance lookups
 *   - createSignableMessage(bytes) to wrap bytes for the signer
 */

import type {
    Address,
    Lamports,
    WalletAccount,
} from "./types";
import {
    createKeyPairSignerFromPrivateKeyBytes,
    createSignableMessage,
    createSolanaRpc,
    type SignableMessage,
    type SignatureDictionary,
} from "@solana/kit";

export const DEVNET_RPC_URL = "https://api.devnet.solana.com";

/**
 * The raw keypair shape that JS code outside the kit's nominal types expects.
 * Bridges the kit's `CryptoKeyPair` to a plain object so it can be passed to
 * `signTransaction` (which internally accepts either form at runtime).
 */
export type SignableKeyPair = {
    privateKey: Uint8Array | CryptoKey;
    publicKey: Uint8Array | CryptoKey;
};

type KeyPairSigner = Awaited<
    ReturnType<typeof createKeyPairSignerFromPrivateKeyBytes>
>;

/**
 * A self-custody wallet: one in-memory ed25519 keypair, no external signer.
 *
 * The 32-byte seed is generated with WebCrypto `getRandomValues`, wrapped into
 * a keypair-signer via the SDK, and the derived keypair is handed to
 * `signTransaction`. The seed never leaves this object.
 */
export class LocalWallet {
    readonly #rpc = createSolanaRpc(DEVNET_RPC_URL);
    readonly #priv32: Uint8Array;
    #adapter: Promise<KeyPairSigner> | null = null;

    constructor() {
        const crypt: Crypto =
            globalThis.crypto ??
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            (require("node:crypto").webcrypto as Crypto);
        this.#priv32 = new Uint8Array(32);
        crypt.getRandomValues(this.#priv32 as never);
    }

    /** Connect: resolve the public identity + current balance. */
    async connect(): Promise<WalletAccount> {
        const adapter = await this.#getAdapter();
        const lamports = await this.getBalance();
        return {
            publicKey: adapter.address as Address,
            lamports,
        };
    }

    /** Public identity (base58 string). */
    get publicKey(): Promise<Address> {
        return this.#getAdapter().then((a) => a.address as Address);
    }

    /**
     * The raw keypair for `signTransaction`. Extractable form is preferred so
     * the signer can produce a plain 64-byte signature.
     */
    get keyPair(): Promise<SignableKeyPair> {
        return this.#getAdapter().then((a) => a.keyPair as SignableKeyPair);
    }

    /**
     * Sign one message byte-string and return the 64-byte ed25519 signature.
     *
     * `signMessages` expects `SignableMessage[]` (`{content, signatures}`) and
     * returns `SignatureDictionary[]` (`Record<Address, SignatureBytes>`). We
     * wrap the bytes, sign, then pull the signature for this wallet's address.
     */
    async signMessage(message: Uint8Array): Promise<Uint8Array> {
        const adapter = await this.#getAdapter();
        const signable: SignableMessage = createSignableMessage(message);
        const [dict] = await adapter.signMessages([signable]);
        const byAddr = dict as SignatureDictionary;
        const sig = byAddr[adapter.address as Address];
        if (!sig) throw new Error("wallet: signMessages returned no signature");
        return new Uint8Array(sig as Uint8Array);
    }

    /** Current on-chain balance of the wallet in lamports. */
    async getBalance(): Promise<Lamports> {
        const adapter = await this.#getAdapter();
        try {
            const res = await this.#rpc
                .getBalance(adapter.address as Address)
                .send();
            return (res as { value: Lamports }).value;
        } catch {
            // Fresh keypair is unfunded; 0 is the honest balance.
            return 0n as Lamports;
        }
    }

    #getAdapter(): Promise<KeyPairSigner> {
        if (!this.#adapter) {
            this.#adapter = createKeyPairSignerFromPrivateKeyBytes(this.#priv32);
        }
        return this.#adapter;
    }
}
/**
 * txutils.ts — low-level wire helpers and the PDA-tag verifier.
 *
 * Pure-JS byte operations (no codec package dependency). Used by both the
 * client build and the standalone verify script:
 *   - u16le / u32le / u64le : little-endian integer encoders
 *   - base58Encode / base58Decode
 *   - base64ToBytes / bytesToHex
 *   - findBytes             : raw byte-subarray search
 *   - verifyPdaTag          : assert the PDA is baked into the signed wire
 */

export function u16le(v: number): Uint8Array {
    const out = new Uint8Array(2);
    new DataView(out.buffer).setUint16(0, v, true);
    return out;
}

export function u32le(v: number): Uint8Array {
    const out = new Uint8Array(4);
    new DataView(out.buffer).setUint32(0, v, true);
    return out;
}

export function u64le(v: bigint): Uint8Array {
    const out = new Uint8Array(8);
    new DataView(out.buffer).setBigUint64(0, v, true);
    return out;
}

const B58_ALPHABET =
    "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Encode(bytes: Uint8Array): string {
    let num = 0n;
    for (const b of bytes) num = (num << 8n) | BigInt(b);
    let out = "";
    while (num > 0n) {
        const rem = Number(num % 58n);
        num = (num - BigInt(rem)) / 58n;
        out = B58_ALPHABET[rem] + out;
    }
    let lead = 0;
    for (let i = 0; i < bytes.length && bytes[i] === 0; i++) lead++;
    return B58_ALPHABET[0].repeat(lead) + out;
}

export function base58Decode(s: string): Uint8Array {
    let num = 0n;
    for (const ch of s) {
        const idx = B58_ALPHABET.indexOf(ch);
        if (idx < 0) throw new Error("invalid base58 char: " + ch);
        num = num * 58n + BigInt(idx);
    }
    const bytes: number[] = [];
    while (num > 0n) {
        bytes.unshift(Number(num % 256n));
        num = num / 256n;
    }
    let lead = 0;
    for (let i = 0; i < s.length && s[i] === "1"; i++) lead++;
    for (let i = 0; i < lead; i++) bytes.unshift(0);
    return new Uint8Array(bytes);
}

export function base64ToBytes(b64: string): Uint8Array {
    if (typeof Buffer !== "undefined") {
        return new Uint8Array(Buffer.from(b64, "base64"));
    }
    const bin = globalThis.atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

export function bytesToHex(bytes: Uint8Array): string {
    return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}

/**
 * Find `needle` inside `haystack` (byte subarray search).
 * Returns the first matching offset, or -1 if not found.
 */
export function findBytes(haystack: Uint8Array, needle: Uint8Array): number {
    if (needle.length > haystack.length || needle.length === 0) return -1;
    outer: for (let i = 0; i + needle.length <= haystack.length; i++) {
        for (let j = 0; j < needle.length; j++) {
            if (haystack[i + j] !== needle[j]) continue outer;
        }
        return i;
    }
    return -1;
}

export interface PdaVerifyResult {
    ok: boolean;
    pdaPresent: boolean;
    pdaOffset: number;
    wireBytes: number;
}

/**
 * Verify that the PDA tag is physically present in the signed wire
 * transaction. This is the on-chain proof: the base64 wire, when decoded,
 * contains the 32-byte PDA address in the account-metas region.
 */
export function verifyPdaTag(
    pdaAddr: string,
    wire: string,
): PdaVerifyResult {
    const wireBytes = base64ToBytes(wire);
    const pdaBytes = base58Decode(pdaAddr);
    const offset = findBytes(wireBytes, pdaBytes);
    return {
        ok: offset !== -1,
        pdaPresent: offset !== -1,
        pdaOffset: offset,
        wireBytes: wireBytes.length,
    };
}
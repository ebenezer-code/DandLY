import { describe, expect, it } from "vitest";
import { decryptBytes, deriveKey, encryptBytes, fromBase64, PBKDF2_ITERATIONS, toBase64 } from "./aes";
import { createWorkspaceKeys, unlockWorkspaceKeys, WrongPassphraseError } from "./workspace-keys";
import { decrypt, encrypt } from "./paillier";

const PASSPHRASE = "correct horse battery staple";

describe("AES-256-GCM", () => {
  it("round-trips bytes and hides the plaintext", async () => {
    const key = await deriveKey("a passphrase", fromBase64(toBase64(new Uint8Array(16))), 1000);
    const plain = new TextEncoder().encode("Revenue,1200.50");
    const { iv, ciphertext } = await encryptBytes(key, plain);

    expect(new TextDecoder().decode(ciphertext)).not.toContain("Revenue");
    expect(new TextDecoder().decode(await decryptBytes(key, iv, ciphertext))).toBe("Revenue,1200.50");
  });

  it("uses a fresh IV for every encryption", async () => {
    const key = await deriveKey("a passphrase", new Uint8Array(new ArrayBuffer(16)), 1000);
    const data = new TextEncoder().encode("same data");
    const a = await encryptBytes(key, data);
    const b = await encryptBytes(key, data);
    expect(a.iv).not.toBe(b.iv);
    expect(fromBase64(a.iv)).toHaveLength(12); // 96-bit nonce
  });

  it("derives keys that cannot be exported from the browser", async () => {
    const key = await deriveKey("a passphrase", new Uint8Array(new ArrayBuffer(16)), 1000);
    expect(key.extractable).toBe(false);
    expect(key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });

  it("detects tampering", async () => {
    const key = await deriveKey("a passphrase", new Uint8Array(new ArrayBuffer(16)), 1000);
    const { iv, ciphertext } = await encryptBytes(key, new TextEncoder().encode("secret"));
    ciphertext[0] ^= 1;
    await expect(decryptBytes(key, iv, ciphertext)).rejects.toThrow();
  });

  it("round-trips base64", () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255]);
    expect(Array.from(fromBase64(toBase64(bytes)))).toEqual([0, 1, 127, 128, 255]);
  });
});

describe("workspace keys", () => {
  it("stores nothing that reveals the passphrase or private key", async () => {
    const { stored, unlocked } = await createWorkspaceKeys(PASSPHRASE);
    const serialized = JSON.stringify(stored);

    expect(stored.iterations).toBe(PBKDF2_ITERATIONS);
    expect(serialized).not.toContain(PASSPHRASE);
    expect(serialized).not.toContain(unlocked.paillierPrivateKey.p);
    expect(serialized).not.toContain(unlocked.paillierPrivateKey.q);
  });

  it("unlocks with the right passphrase and recovers working keys", async () => {
    const { stored } = await createWorkspaceKeys(PASSPHRASE);
    const keys = await unlockWorkspaceKeys(stored, PASSPHRASE);

    const ciphertext = encrypt(keys.paillierPublicKey, 31337n);
    expect(decrypt(keys.paillierPublicKey, keys.paillierPrivateKey, ciphertext)).toBe(31337n);

    const { iv, ciphertext: aes } = await encryptBytes(keys.aesKey, new TextEncoder().encode("hi"));
    expect(new TextDecoder().decode(await decryptBytes(keys.aesKey, iv, aes))).toBe("hi");
  });

  it("rejects a wrong passphrase", async () => {
    const { stored } = await createWorkspaceKeys(PASSPHRASE);
    await expect(unlockWorkspaceKeys(stored, "wrong passphrase")).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("gives every workspace its own random salt and keys", async () => {
    const [a, b] = await Promise.all([createWorkspaceKeys(PASSPHRASE), createWorkspaceKeys(PASSPHRASE)]);
    expect(fromBase64(a.stored.salt)).toHaveLength(16);
    expect(a.stored.salt).not.toBe(b.stored.salt);
    expect(a.stored.paillierPublicKey.n).not.toBe(b.stored.paillierPublicKey.n);
  });
});

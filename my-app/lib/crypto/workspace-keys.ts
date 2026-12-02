/**
 * A workspace's key bundle. Everything here runs in the browser.
 *
 *   passphrase ──PBKDF2(salt)──▶ AES key ──┬─▶ encrypts every file (AES-256-GCM)
 *                                          ├─▶ encrypts the Paillier private key
 *                                          └─▶ encrypts a known "key check" string
 *
 * The server stores the salt, the Paillier PUBLIC key, and the two encrypted blobs.
 * It never sees the passphrase, the AES key, or the Paillier private key.
 */
import { decryptText, deriveKey, encryptText, type EncryptedText, PBKDF2_ITERATIONS, randomBytes, toBase64, fromBase64 } from "./aes";
import { generateKeyPair, type PaillierPrivateKey, type PaillierPublicKey } from "./paillier";

const KEY_CHECK_TEXT = "dandly-key-check-v1";

/** What the server stores for a workspace (matches the workspaceKeys table). */
export type StoredWorkspaceKeys = {
  salt: string;
  iterations: number;
  keyCheck: EncryptedText;
  paillierPublicKey: PaillierPublicKey;
  encryptedPaillierPrivateKey: EncryptedText;
};

/** Keys held in memory while a workspace is unlocked. */
export type UnlockedKeys = {
  aesKey: CryptoKey;
  paillierPublicKey: PaillierPublicKey;
  paillierPrivateKey: PaillierPrivateKey;
};

export class WrongPassphraseError extends Error {
  constructor() {
    super("Incorrect passphrase");
  }
}

export async function createWorkspaceKeys(passphrase: string): Promise<{ stored: StoredWorkspaceKeys; unlocked: UnlockedKeys }> {
  const salt = randomBytes(16);
  const aesKey = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const { publicKey, privateKey } = generateKeyPair();

  return {
    stored: {
      salt: toBase64(salt),
      iterations: PBKDF2_ITERATIONS,
      keyCheck: await encryptText(aesKey, KEY_CHECK_TEXT),
      paillierPublicKey: publicKey,
      encryptedPaillierPrivateKey: await encryptText(aesKey, JSON.stringify(privateKey)),
    },
    unlocked: { aesKey, paillierPublicKey: publicKey, paillierPrivateKey: privateKey },
  };
}

export async function unlockWorkspaceKeys(stored: StoredWorkspaceKeys, passphrase: string): Promise<UnlockedKeys> {
  const aesKey = await deriveKey(passphrase, fromBase64(stored.salt), stored.iterations);
  try {
    if ((await decryptText(aesKey, stored.keyCheck)) !== KEY_CHECK_TEXT) throw new WrongPassphraseError();
  } catch {
    throw new WrongPassphraseError();
  }
  const paillierPrivateKey = JSON.parse(await decryptText(aesKey, stored.encryptedPaillierPrivateKey)) as PaillierPrivateKey;
  return { aesKey, paillierPublicKey: stored.paillierPublicKey, paillierPrivateKey };
}

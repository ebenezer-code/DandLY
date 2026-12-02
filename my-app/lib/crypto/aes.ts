/**
 * AES-256-GCM file encryption and PBKDF2 passphrase key derivation, using the
 * browser's built-in Web Crypto API. Runs in the browser only.
 */

export const PBKDF2_ITERATIONS = 600_000; // OWASP recommendation for PBKDF2-HMAC-SHA256
const IV_BYTES = 12; // standard GCM nonce size

// Byte arrays backed by a regular ArrayBuffer, which is what Web Crypto accepts.
export type Bytes = Uint8Array<ArrayBuffer>;

export function randomBytes(length: number): Bytes {
  const bytes = new Uint8Array(new ArrayBuffer(length));
  crypto.getRandomValues(bytes);
  return bytes;
}

export function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i += 0x8000) {
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(base64: string): Bytes {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Derives a non-extractable AES-256-GCM key from a passphrase. */
export async function deriveKey(passphrase: string, salt: Bytes, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export type EncryptedBlob = { iv: string; ciphertext: Bytes };

export async function encryptBytes(key: CryptoKey, data: ArrayBuffer | Bytes): Promise<EncryptedBlob> {
  const iv = randomBytes(IV_BYTES);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return { iv: toBase64(iv), ciphertext: new Uint8Array(ciphertext) };
}

/** Throws if the key is wrong or the data was tampered with (GCM authentication). */
export async function decryptBytes(key: CryptoKey, iv: string, ciphertext: ArrayBuffer | Bytes): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, key, ciphertext);
}

export type EncryptedText = { iv: string; ciphertext: string };

export async function encryptText(key: CryptoKey, text: string): Promise<EncryptedText> {
  const { iv, ciphertext } = await encryptBytes(key, new TextEncoder().encode(text));
  return { iv, ciphertext: toBase64(ciphertext) };
}

export async function decryptText(key: CryptoKey, encrypted: EncryptedText): Promise<string> {
  const plain = await decryptBytes(key, encrypted.iv, fromBase64(encrypted.ciphertext));
  return new TextDecoder().decode(plain);
}

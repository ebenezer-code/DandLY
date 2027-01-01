/**
 * Paillier partially homomorphic encryption (PHE).
 *
 * Paillier is additively homomorphic: multiplying two ciphertexts (mod n²) gives a
 * ciphertext of the SUM of the two plaintexts. DandLY uses this so the server can add
 * up encrypted numbers (file sizes, CSV column values) without ever decrypting them.
 *
 *   Key generation:  n = p·q (p, q large random primes),  g = n + 1
 *   Encryption:      c = g^m · r^n  mod n²        (r random, 0 < r < n)
 *   Addition:        E(m1)·E(m2) mod n² = E(m1 + m2)
 *   Decryption:      m = L(c^λ mod n²) · μ  mod n,  λ = lcm(p−1, q−1),  μ = λ⁻¹ mod n,
 *                    L(x) = (x − 1) / n
 *
 * This module has no browser or Node dependencies, so the Convex server can import it
 * for homomorphic addition. Only key generation and encryption need randomness
 * (globalThis.crypto.getRandomValues), and those only run in the browser.
 *
 * Values are passed around as lowercase hex strings so they fit in JSON and Convex.
 */

export const PAILLIER_KEY_BITS = 2048;

export type PaillierPublicKey = { n: string };
export type PaillierPrivateKey = { p: string; q: string };

// ---------- bigint helpers ----------

export function toHex(x: bigint): string {
  return x.toString(16);
}

export function fromHex(hex: string): bigint {
  return BigInt("0x" + hex);
}

/** (base ^ exponent) mod modulus using a 4-bit fixed window. */
export function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  if (modulus === 1n) return 0n;
  base %= modulus;
  if (base < 0n) base += modulus;

  const table: bigint[] = [1n];
  for (let i = 1; i < 16; i++) table[i] = (table[i - 1] * base) % modulus;

  let result = 1n;
  for (const digit of exponent.toString(16)) {
    result = (result * result) % modulus;
    result = (result * result) % modulus;
    result = (result * result) % modulus;
    result = (result * result) % modulus;
    const d = parseInt(digit, 16);
    if (d) result = (result * table[d]) % modulus;
  }
  return result;
}

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

/** Modular inverse of a mod m (extended Euclid). */
export function modInverse(a: bigint, m: bigint): bigint {
  let [oldR, r] = [((a % m) + m) % m, m];
  let [oldS, s] = [1n, 0n];
  while (r) {
    const q = oldR / r;
    [oldR, r] = [r, oldR - q * r];
    [oldS, s] = [s, oldS - q * s];
  }
  if (oldR !== 1n) throw new Error("Value has no modular inverse");
  return ((oldS % m) + m) % m;
}

function randomBigInt(bits: number): bigint {
  const bytes = new Uint8Array(Math.ceil(bits / 8));
  globalThis.crypto.getRandomValues(bytes);
  let x = 0n;
  for (const b of bytes) x = (x << 8n) | BigInt(b);
  return x >> BigInt(bytes.length * 8 - bits);
}

/** Uniform random bigint in [1, max). */
function randomBelow(max: bigint): bigint {
  const bits = max.toString(2).length;
  for (;;) {
    const x = randomBigInt(bits);
    if (x > 0n && x < max) return x;
  }
}

// ---------- prime generation ----------

const SMALL_PRIMES: bigint[] = (() => {
  const primes: bigint[] = [];
  const sieve = new Uint8Array(2000);
  for (let i = 2; i < sieve.length; i++) {
    if (sieve[i]) continue;
    primes.push(BigInt(i));
    for (let j = i * i; j < sieve.length; j += i) sieve[j] = 1;
  }
  return primes;
})();

/** Miller–Rabin probabilistic primality test. */
export function isProbablePrime(n: bigint, rounds = 40): boolean {
  if (n < 2n) return false;
  for (const p of SMALL_PRIMES) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n;
  let s = 0;
  while (d % 2n === 0n) {
    d /= 2n;
    s++;
  }
  witness: for (let i = 0; i < rounds; i++) {
    const a = 2n + randomBelow(n - 3n);
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let j = 1; j < s; j++) {
      x = (x * x) % n;
      if (x === n - 1n) continue witness;
    }
    return false;
  }
  return true;
}

function generatePrime(bits: number): bigint {
  for (;;) {
    // Set the top two bits so p·q has exactly 2·bits bits, and the low bit so it's odd.
    const candidate = randomBigInt(bits) | (3n << BigInt(bits - 2)) | 1n;
    if (isProbablePrime(candidate)) return candidate;
  }
}

// ---------- Paillier ----------

export function generateKeyPair(bits = PAILLIER_KEY_BITS): {
  publicKey: PaillierPublicKey;
  privateKey: PaillierPrivateKey;
} {
  for (;;) {
    const p = generatePrime(bits / 2);
    const q = generatePrime(bits / 2);
    if (p === q) continue;
    const n = p * q;
    // Required for g = n + 1 to be valid; true for same-size primes, but check anyway.
    if (gcd(n, (p - 1n) * (q - 1n)) !== 1n) continue;
    return { publicKey: { n: toHex(n) }, privateKey: { p: toHex(p), q: toHex(q) } };
  }
}

/** Encrypts using only the public key. */
export function encrypt(publicKey: PaillierPublicKey, m: bigint): string {
  const n = fromHex(publicKey.n);
  const n2 = n * n;
  const plain = ((m % n) + n) % n;
  const r = randomBelow(n);
  // g^m = (n + 1)^m = 1 + m·n (mod n²): no exponentiation needed for this half.
  const gm = (1n + plain * n) % n2;
  return toHex((gm * modPow(r, n, n2)) % n2);
}

/**
 * Prepares fast encryption for someone who holds the private key (the uploader does,
 * because the workspace is unlocked). Computes r^n mod n² via the Chinese Remainder
 * Theorem over p² and q², which is noticeably faster than working mod n² directly.
 * The ciphertexts are identical in form to `encrypt`.
 */
export function createFastEncryptor(publicKey: PaillierPublicKey, privateKey: PaillierPrivateKey) {
  const n = fromHex(publicKey.n);
  const n2 = n * n;
  const p = fromHex(privateKey.p);
  const q = fromHex(privateKey.q);
  const p2 = p * p;
  const q2 = q * q;
  const expP = n % (p * (p - 1n)); // reduce exponent by φ(p²)
  const expQ = n % (q * (q - 1n)); // reduce exponent by φ(q²)
  const q2InvModP2 = modInverse(q2, p2);

  return (m: bigint): string => {
    const plain = ((m % n) + n) % n;
    const r = randomBelow(n);
    const a = modPow(r % p2, expP, p2);
    const b = modPow(r % q2, expQ, q2);
    const rn = b + q2 * ((((a - b) % p2) + p2) % p2 * q2InvModP2 % p2);
    const gm = (1n + plain * n) % n2;
    return toHex((gm * rn) % n2);
  };
}

export function decrypt(publicKey: PaillierPublicKey, privateKey: PaillierPrivateKey, ciphertext: string): bigint {
  const n = fromHex(publicKey.n);
  const n2 = n * n;
  const p = fromHex(privateKey.p);
  const q = fromHex(privateKey.q);
  const lambda = ((p - 1n) * (q - 1n)) / gcd(p - 1n, q - 1n);
  const mu = modInverse(lambda, n);
  const x = modPow(fromHex(ciphertext), lambda, n2);
  return (((x - 1n) / n) * mu) % n;
}

/**
 * Homomorphic addition: returns a ciphertext of the sum of all the plaintexts.
 * This is what the server runs. It never needs, and never has, the private key.
 */
export function addEncrypted(publicKey: PaillierPublicKey, ciphertexts: string[]): string {
  const n = fromHex(publicKey.n);
  const n2 = n * n;
  let product = 1n; // 1 is a valid encryption of 0 (with r = 1)
  for (const c of ciphertexts) product = (product * fromHex(c)) % n2;
  return toHex(product);
}

// ---------- signed fixed-point encoding ----------

/** Maps a signed integer into Z_n (negatives wrap to the top half). */
export function encodeSigned(publicKey: PaillierPublicKey, value: bigint): bigint {
  const n = fromHex(publicKey.n);
  return ((value % n) + n) % n;
}

/** Inverse of encodeSigned: values in the top half of Z_n are negative. */
export function decodeSigned(publicKey: PaillierPublicKey, value: bigint): bigint {
  const n = fromHex(publicKey.n);
  return value > n / 2n ? value - n : value;
}

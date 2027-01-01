import { beforeAll, describe, expect, it } from "vitest";
import {
  addEncrypted,
  createFastEncryptor,
  decodeSigned,
  decrypt,
  encodeSigned,
  encrypt,
  fromHex,
  generateKeyPair,
  isProbablePrime,
  modInverse,
  modPow,
  type PaillierPrivateKey,
  type PaillierPublicKey,
} from "./paillier";

let publicKey: PaillierPublicKey;
let privateKey: PaillierPrivateKey;

beforeAll(() => {
  // Full-size keys, as used in production.
  ({ publicKey, privateKey } = generateKeyPair());
});

const roundTrip = (m: bigint) =>
  decodeSigned(publicKey, decrypt(publicKey, privateKey, encrypt(publicKey, encodeSigned(publicKey, m))));

describe("number theory helpers", () => {
  it("computes modular exponentiation", () => {
    expect(modPow(4n, 13n, 497n)).toBe(445n);
    expect(modPow(2n, 0n, 7n)).toBe(1n);
    expect(modPow(5n, 3n, 1n)).toBe(0n);
  });

  it("computes modular inverses", () => {
    expect(modInverse(3n, 11n)).toBe(4n);
    expect((modInverse(17n, 3120n) * 17n) % 3120n).toBe(1n);
    expect(() => modInverse(6n, 9n)).toThrow();
  });
});

describe("Miller–Rabin primality test", () => {
  it("accepts primes, including large known primes", () => {
    for (const p of [2n, 3n, 97n, 7919n, 2n ** 127n - 1n, 2n ** 521n - 1n]) expect(isProbablePrime(p)).toBe(true);
  });

  it("rejects composites, including Carmichael numbers that fool simpler tests", () => {
    for (const c of [1n, 4n, 561n, 1105n, 41041n, 825265n, (2n ** 127n - 1n) * (2n ** 89n - 1n)]) {
      expect(isProbablePrime(c)).toBe(false);
    }
  });
});

describe("Paillier key generation", () => {
  it("produces a 2048-bit modulus from two distinct primes", () => {
    const n = fromHex(publicKey.n);
    const p = fromHex(privateKey.p);
    const q = fromHex(privateKey.q);
    expect(n.toString(2)).toHaveLength(2048);
    expect(p * q).toBe(n);
    expect(p).not.toBe(q);
    expect(isProbablePrime(p)).toBe(true);
    expect(isProbablePrime(q)).toBe(true);
  });
});

describe("Paillier encryption", () => {
  it.each([0n, 1n, 42n, 1_048_576n, 123_456_789_012_345n])("round-trips %s", (m) => {
    expect(roundTrip(m)).toBe(m);
  });

  it("round-trips negative numbers", () => {
    expect(roundTrip(-1n)).toBe(-1n);
    expect(roundTrip(-30025n)).toBe(-30025n);
  });

  it("is probabilistic: the same value encrypts differently each time", () => {
    expect(encrypt(publicKey, 5n)).not.toBe(encrypt(publicKey, 5n));
  });

  it("fast (CRT) encryption produces ciphertexts the normal decryption accepts", () => {
    const fast = createFastEncryptor(publicKey, privateKey);
    for (const m of [0n, 7n, 99_999n, encodeSigned(publicKey, -12n)]) {
      expect(decrypt(publicKey, privateKey, fast(m))).toBe(m);
    }
  });
});

describe("homomorphic addition", () => {
  it("adds encrypted values without decrypting them", () => {
    const fast = createFastEncryptor(publicKey, privateKey);
    const values = [125050n, -30025n, 9999n, 0n];
    const sum = addEncrypted(publicKey, values.map((v) => fast(encodeSigned(publicKey, v))));
    expect(decodeSigned(publicKey, decrypt(publicKey, privateKey, sum))).toBe(105024n);
  });

  it("returns an encryption of zero for an empty list", () => {
    expect(decrypt(publicKey, privateKey, addEncrypted(publicKey, []))).toBe(0n);
  });

  it("only needs the public key on the server side", () => {
    // addEncrypted's signature takes no private key; this guards against regressions.
    expect(addEncrypted.length).toBe(2);
  });
});

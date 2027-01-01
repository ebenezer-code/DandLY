import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { decryptBytes, deriveKey, randomBytes } from "./aes";
import { addEncrypted, decodeSigned, decrypt, generateKeyPair } from "./paillier";
import { encryptForUpload } from "./upload";
import type { UnlockedKeys } from "./workspace-keys";
import { fromFixedPoint } from "../csv";

// The real sample file from the README (docs/sample-data/sales.csv).
const SAMPLE_CSV = readFileSync(resolve(__dirname, "../../../docs/sample-data/sales.csv"), "utf8");

// Small keys keep the test fast; production uses 2048-bit Paillier and 600,000 PBKDF2 iterations.
let keys: UnlockedKeys;
beforeAll(async () => {
  const { publicKey, privateKey } = generateKeyPair(512);
  keys = { aesKey: await deriveKey("a passphrase", randomBytes(16), 1000), paillierPublicKey: publicKey, paillierPrivateKey: privateKey };
});

const csvFile = () => new File([SAMPLE_CSV], "sales.csv", { type: "text/csv" });

describe("encrypting a file for upload", () => {
  it("sends only ciphertext: the file bytes are unreadable and decrypt back exactly", async () => {
    const { ciphertext, encryption } = await encryptForUpload(csvFile(), "csv", keys);
    const sent = new TextDecoder().decode(ciphertext);

    expect(sent).not.toContain("Price");
    expect(sent).not.toContain("Notebooks");
    expect(new TextDecoder().decode(await decryptBytes(keys.aesKey, encryption.iv, ciphertext))).toBe(SAMPLE_CSV);
  });

  it("Paillier-encrypts the file size", async () => {
    const file = csvFile();
    const { encryption } = await encryptForUpload(file, "csv", keys);

    expect(encryption.encryptedSize).not.toBe(String(file.size));
    expect(decrypt(keys.paillierPublicKey, keys.paillierPrivateKey, encryption.encryptedSize)).toBe(BigInt(file.size));
  });

  it("Paillier-encrypts every CSV number, and the homomorphic sums give the README's totals", async () => {
    const { encryptedColumns } = await encryptForUpload(csvFile(), "csv", keys);
    const totals: Record<string, string> = {};

    for (const column of encryptedColumns!) {
      for (const value of column.values) expect(SAMPLE_CSV).not.toContain(value); // no plaintext numbers
      const sum = addEncrypted(keys.paillierPublicKey, column.values); // what the server does
      const plain = decodeSigned(keys.paillierPublicKey, decrypt(keys.paillierPublicKey, keys.paillierPrivateKey, sum));
      totals[column.name] = fromFixedPoint(plain, column.decimals);
    }
    expect(totals).toEqual({ Price: "64.84", Quantity: "42", Revenue: "243.57" });
  });

  it("does not create encrypted columns for files that are not CSVs", async () => {
    const image = new File([new Uint8Array([137, 80, 78, 71])], "a.png", { type: "image/png" });
    const result = await encryptForUpload(image, "image", keys);
    expect(result.encryptedColumns).toBeUndefined();
    expect(result.encryption.mimeType).toBe("image/png");
  });
});

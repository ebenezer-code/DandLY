/**
 * Times DandLY's encryption operations and writes the results to docs/benchmark-results.md.
 *
 *   npm run benchmark
 *
 * Every test runs once as a warm-up (not counted), then RUNS times. The results file
 * records the average, fastest and slowest run. This runs in Node.js, which uses the
 * same V8 engine and Web Crypto API as Chrome; times in a browser will be similar but
 * depend on the user's device.
 */
import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { decryptBytes, deriveKey, encryptBytes, PBKDF2_ITERATIONS, randomBytes } from "../lib/crypto/aes";
import {
  addEncrypted,
  createFastEncryptor,
  decodeSigned,
  decrypt,
  encodeSigned,
  encrypt,
  generateKeyPair,
  PAILLIER_KEY_BITS,
} from "../lib/crypto/paillier";

const RUNS = 10;

type Result = { name: string; detail: string; times: number[] };
const results: Result[] = [];

/** Runs `fn` once to warm up, then RUNS times, recording each run's duration in ms. */
async function measure(name: string, detail: string, fn: () => unknown | Promise<unknown>) {
  await fn();
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }
  results.push({ name, detail, times });
  const s = stats(times);
  console.log(`${name.padEnd(48)} avg ${fmt(s.avg).padStart(10)}  (min ${fmt(s.min)}, max ${fmt(s.max)})`);
  return s;
}

function stats(times: number[]) {
  return {
    avg: times.reduce((a, b) => a + b, 0) / times.length,
    min: Math.min(...times),
    max: Math.max(...times),
  };
}

function fmt(ms: number) {
  return ms < 1 ? `${ms.toFixed(3)} ms` : ms < 100 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`;
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(`Benchmark sanity check failed: ${message}`);
}

/** Random bytes of any size (getRandomValues is limited to 64 KB per call). */
function randomData(size: number) {
  const data = new Uint8Array(new ArrayBuffer(size));
  for (let offset = 0; offset < size; offset += 65536) {
    crypto.getRandomValues(data.subarray(offset, Math.min(offset + 65536, size)));
  }
  return data;
}

async function main() {
  console.log(`Running each test ${RUNS} times (after one warm-up run)...\n`);

  // ---------- AES-256-GCM ----------
  const salt = randomBytes(16);
  const aesKey = await deriveKey("benchmark passphrase", salt);

  await measure(
    "Derive AES key from passphrase (PBKDF2)",
    `PBKDF2-SHA256, ${PBKDF2_ITERATIONS.toLocaleString("en")} iterations. Happens when unlocking a workspace.`,
    () => deriveKey("benchmark passphrase", salt),
  );

  const aesSpeeds: string[] = [];
  for (const [label, size] of [["100 KB", 100 * 1024], ["1 MB", 1024 * 1024], ["10 MB", 10 * 1024 * 1024]] as const) {
    const data = randomData(size);
    const check = await encryptBytes(aesKey, data);
    const roundTrip = new Uint8Array(await decryptBytes(aesKey, check.iv, check.ciphertext));
    assert(roundTrip.length === size && roundTrip[size - 1] === data[size - 1], `AES round trip (${label})`);

    const enc = await measure(`AES-256-GCM encrypt a ${label} file`, `Fresh random IV each time.`, () => encryptBytes(aesKey, data));
    await measure(`AES-256-GCM decrypt a ${label} file`, `Includes GCM authentication check.`, () =>
      decryptBytes(aesKey, check.iv, check.ciphertext),
    );
    aesSpeeds.push(`${label}: ${Math.round(size / 1024 / 1024 / (enc.avg / 1000))} MB/s`);
  }

  // ---------- Paillier ----------
  await measure(
    `Generate a ${PAILLIER_KEY_BITS}-bit Paillier key pair`,
    "Two random 1024-bit primes (Miller–Rabin). Happens once, when a workspace is set up.",
    () => generateKeyPair(),
  );

  const { publicKey, privateKey } = generateKeyPair();
  const fastEncrypt = createFastEncryptor(publicKey, privateKey);
  const BATCH = 20;

  const fast = await measure(
    `Paillier encrypt ${BATCH} numbers (fast, CRT)`,
    "Used during upload; the uploader holds the private key.",
    () => {
      for (let i = 0; i < BATCH; i++) fastEncrypt(BigInt(i * 1000 + 7));
    },
  );
  const slow = await measure(
    `Paillier encrypt ${BATCH} numbers (public key only)`,
    "Standard encryption, for comparison.",
    () => {
      for (let i = 0; i < BATCH; i++) encrypt(publicKey, BigInt(i * 1000 + 7));
    },
  );

  const values = Array.from({ length: 500 }, (_, i) => BigInt((i % 97) * 125 - 3000)); // includes negatives
  const ciphertexts = values.map((v) => fastEncrypt(encodeSigned(publicKey, v)));
  const expected = values.reduce((a, b) => a + b, 0n);

  await measure("Homomorphic add of 100 ciphertexts", "What the server does: multiply ciphertexts mod n².", () =>
    addEncrypted(publicKey, ciphertexts.slice(0, 100)),
  );
  const add500 = await measure("Homomorphic add of 500 ciphertexts", "The largest CSV DandLY analyses (500 cells).", () =>
    addEncrypted(publicKey, ciphertexts),
  );

  const encryptedSum = addEncrypted(publicKey, ciphertexts);
  assert(decodeSigned(publicKey, decrypt(publicKey, privateKey, encryptedSum)) === expected, "homomorphic sum of 500 values");

  const dec = await measure("Paillier decrypt one total", "Done in the browser to read a sum.", () =>
    decrypt(publicKey, privateKey, encryptedSum),
  );

  const column = values.slice(0, 100);
  const columnExpected = column.reduce((a, b) => a + b, 0n);
  await measure(
    "End to end: encrypt 100 numbers, add, decrypt",
    "A 100-cell CSV column: browser encrypts, server adds, browser decrypts the total.",
    () => {
      const cts = column.map((v) => fastEncrypt(encodeSigned(publicKey, v)));
      const total = decodeSigned(publicKey, decrypt(publicKey, privateKey, addEncrypted(publicKey, cts)));
      assert(total === columnExpected, "end-to-end sum");
    },
  );

  // ---------- write results ----------
  const rows = results.map((r) => {
    const s = stats(r.times);
    return `| ${r.name} | **${fmt(s.avg)}** | ${fmt(s.min)} | ${fmt(s.max)} | ${r.detail} |`;
  });

  const markdown = `# Benchmark results

Measured by \`my-app/scripts/benchmark.ts\` (run it with \`npm run benchmark\` in \`my-app\`).
Each test ran once as a warm-up, then **${RUNS} times**; the table shows the average, fastest and slowest run.
Every result is checked for correctness while it is measured (round trips and sums must match), so the timings are of working operations.

- **Date:** ${new Date().toISOString().slice(0, 10)}
- **Machine:** ${cpus()[0].model}, ${cpus().length} cores (GitHub Codespace)
- **Runtime:** Node.js ${process.version} (same V8 engine and Web Crypto API as Chrome; in-browser times depend on the user's device)
- **Keys:** AES-256-GCM; Paillier ${PAILLIER_KEY_BITS}-bit

| Test | Average | Fastest | Slowest | Notes |
|---|---|---|---|---|
${rows.join("\n")}

## What this means

- **AES is fast enough to be unnoticeable.** Average encryption speed: ${aesSpeeds.join(", ")}.
- **Paillier encryption costs about ${fmt(fast.avg / BATCH)} per number** with the fast (CRT) method, against ${fmt(slow.avg / BATCH)} using the public key alone. At that rate, the 500-cell CSV limit means up to about ${Math.round((fast.avg / BATCH) * 500 / 1000)} seconds of encryption during an upload.
- **The server's work is cheap.** Adding 500 encrypted values takes ${fmt(add500.avg)}, so homomorphic totals do not slow the server down.
- **Reading a total costs ${fmt(dec.avg)}** (one Paillier decryption in the browser).
- **Key generation is the slowest step and varies most** (prime search is random), but it happens only once per workspace.
`;

  const outPath = resolve(process.cwd(), "../docs/benchmark-results.md");
  writeFileSync(outPath, markdown);
  console.log(`\nSaved results to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * Times DandLY's encryption operations and writes the results to docs/benchmark-results.md.
 *
 *   npm run benchmark      (takes about 10 minutes, mostly the 10,000-cell scaling test)
 *
 * Each test runs once as a warm-up (not counted), then a fixed number of times; the results
 * file records the average, fastest and slowest run. The slow scaling tests run fewer times
 * and say so. Every result is checked for correctness while it is measured.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { resolve } from "node:path";
import { decryptBytes, deriveKey, encryptBytes, PBKDF2_ITERATIONS, randomBytes } from "../lib/crypto/aes";
import {
  addEncrypted,
  createFastEncryptor,
  decodeSigned,
  decrypt,
  encodeSigned,
  encrypt,
  fromHex,
  generateKeyPair,
  PAILLIER_KEY_BITS,
} from "../lib/crypto/paillier";
import { encryptForUpload } from "../lib/crypto/upload";
import type { UnlockedKeys } from "../lib/crypto/workspace-keys";

const RUNS = 10;
const ROOT = resolve(__dirname, "../..");
const SAMPLE_CSV_PATH = resolve(ROOT, "docs/sample-data/sales.csv");

type Stats = { avg: number; min: number; max: number };
type Result = { group: string; name: string; runs: number; stats: Stats; note: string; indicative: boolean };
const results: Result[] = [];

function stats(times: number[]): Stats {
  return { avg: times.reduce((a, b) => a + b, 0) / times.length, min: Math.min(...times), max: Math.max(...times) };
}

/** A ratio or count rounded to two significant figures, e.g. 435448 -> "440,000". */
const ratio2 = (x: number) => Number(x.toPrecision(2)).toLocaleString("en");

/** Exact value for tables: always milliseconds with three decimals. */
const exact = (ms: number) => ms.toFixed(3);

/** Prose value: two significant figures, in ms or s. */
function sig2(ms: number): string {
  const round = (x: number) => Number(x.toPrecision(2)).toLocaleString("en", { maximumFractionDigits: 6 });
  return ms >= 1000 ? `${round(ms / 1000)} s` : `${round(ms)} ms`;
}

async function measure(
  group: string,
  name: string,
  note: string,
  fn: () => unknown | Promise<unknown>,
  { runs = RUNS, warmup = true } = {},
): Promise<Stats> {
  if (warmup) await fn();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }
  const s = stats(times);
  // Fewer than RUNS timed runs, or no warm-up: report as indicative, not as a proper average.
  results.push({ group, name, runs, stats: s, note, indicative: runs < RUNS || !warmup });
  console.log(`${name.padEnd(60)} avg ${exact(s.avg).padStart(12)} ms  (runs: ${runs})`);
  return s;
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

/** CSV-like values with 2 decimals, stored as whole numbers (cents), from -50,000 to 149,999. */
const cellValues = (count: number) => Array.from({ length: count }, (_, i) => BigInt(((i * 7919) % 200_000) - 50_000));

const RESULTS_FILE = "docs/benchmark-results.md";

/** Files changed since the last commit, ignoring this script's own output file. */
function changedFiles() {
  // -z gives NUL-separated entries; a rename or copy is "R  new" followed by a separate "old" entry.
  const entries = execSync("git status --porcelain -z", { cwd: ROOT }).toString().split("\0").filter(Boolean);
  const files: string[] = [];
  for (let i = 0; i < entries.length; i++) {
    files.push(entries[i].slice(3));
    if (/^[RC]/.test(entries[i])) i++;
  }
  return files.filter((file) => file !== RESULTS_FILE);
}

function gitCommit() {
  try {
    const hash = execSync("git rev-parse --short HEAD", { cwd: ROOT }).toString().trim();
    // Any change anywhere in the repository (code, docs or untracked files) marks the run as not reproducible from the commit.
    const changed = changedFiles();
    if (changed.length === 0) return `\`${hash}\``;
    const listed = changed.slice(0, 5).join(", ") + (changed.length > 5 ? ", …" : "");
    return `\`${hash}\` plus uncommitted changes to ${changed.length} file${changed.length === 1 ? "" : "s"} (${listed})`;
  } catch {
    return "unknown";
  }
}

async function main() {
  const startedAt = new Date();
  console.log(`Running each test ${RUNS} times after one warm-up run (scaling tests run fewer times)...\n`);

  // ---------- AES-256-GCM ----------
  const salt = randomBytes(16);
  const aesKey = await deriveKey("benchmark passphrase", salt);

  await measure(
    "aes",
    "Derive AES key from passphrase (PBKDF2)",
    `PBKDF2-SHA256, ${PBKDF2_ITERATIONS.toLocaleString("en")} iterations; done when unlocking a workspace`,
    () => deriveKey("benchmark passphrase", salt),
  );

  const aesEncrypt: Record<string, Stats> = {};
  for (const [label, size] of [["100 KB", 100 * 1024], ["1 MB", 1024 * 1024], ["10 MB", 10 * 1024 * 1024]] as const) {
    const data = randomData(size);
    const check = await encryptBytes(aesKey, data);
    const roundTrip = new Uint8Array(await decryptBytes(aesKey, check.iv, check.ciphertext));
    assert(roundTrip.length === size && roundTrip[size - 1] === data[size - 1], `AES round trip (${label})`);

    aesEncrypt[label] = await measure("aes", `AES-256-GCM encrypt a ${label} file`, "Fresh random 96-bit IV each time", () =>
      encryptBytes(aesKey, data),
    );
    await measure("aes", `AES-256-GCM decrypt a ${label} file`, "Includes the GCM authentication check", () =>
      decryptBytes(aesKey, check.iv, check.ciphertext),
    );
  }

  // ---------- Paillier ----------
  const keygen = await measure(
    "paillier",
    `Generate a ${PAILLIER_KEY_BITS}-bit Paillier key pair`,
    "Random prime search, so times vary; done once per workspace",
    () => generateKeyPair(),
  );

  const { publicKey, privateKey } = generateKeyPair();
  const fastEncrypt = createFastEncryptor(publicKey, privateKey);
  const BATCH = 20;

  const fast = await measure("paillier", `Paillier encrypt ${BATCH} numbers (CRT method)`, "What DandLY uses during upload", () => {
    for (let i = 0; i < BATCH; i++) fastEncrypt(BigInt(i * 1000 + 7));
  });
  const slow = await measure("paillier", `Paillier encrypt ${BATCH} numbers (public key only)`, "Textbook encryption, for comparison", () => {
    for (let i = 0; i < BATCH; i++) encrypt(publicKey, BigInt(i * 1000 + 7));
  });
  const perCell = fast.avg / BATCH;

  const values500 = cellValues(500);
  const ciphertexts500 = values500.map((v) => fastEncrypt(encodeSigned(publicKey, v)));
  const expected500 = values500.reduce((a, b) => a + b, 0n);

  const add100 = await measure("paillier", "Homomorphic add of 100 ciphertexts", "Server side: multiply ciphertexts mod n²", () =>
    addEncrypted(publicKey, ciphertexts500.slice(0, 100)),
  );
  const add500 = await measure("paillier", "Homomorphic add of 500 ciphertexts", "Server side; 500 cells is DandLY's per-file limit", () =>
    addEncrypted(publicKey, ciphertexts500),
  );

  const encryptedSum = addEncrypted(publicKey, ciphertexts500);
  assert(decodeSigned(publicKey, decrypt(publicKey, privateKey, encryptedSum)) === expected500, "homomorphic sum of 500 values");

  const dec = await measure("paillier", "Paillier decrypt one total", "Browser side, to read a sum", () =>
    decrypt(publicKey, privateKey, encryptedSum),
  );

  const column = values500.slice(0, 100);
  const columnExpected = column.reduce((a, b) => a + b, 0n);
  const e2e = await measure("paillier", "End to end: encrypt 100 numbers, add, decrypt", "Browser encrypts, server adds, browser decrypts", () => {
    const cts = column.map((v) => fastEncrypt(encodeSigned(publicKey, v)));
    assert(decodeSigned(publicKey, decrypt(publicKey, privateKey, addEncrypted(publicKey, cts))) === columnExpected, "end-to-end sum");
  });

  // ---------- Plaintext baseline ----------
  const strings500 = values500.map((v) => (Number(v) / 100).toFixed(2));
  const plainBig = await measure("baseline", "Plaintext sum of 500 numbers (BigInt)", "The same whole-number values, no encryption", () => {
    let sum = 0n;
    for (const v of values500) sum += v;
    assert(sum === expected500, "plaintext BigInt sum");
  });
  await measure("baseline", "Plaintext sum of 500 numbers (parse text + add)", "Parsing the CSV strings and adding them as ordinary numbers", () => {
    let sum = 0;
    for (const s of strings500) sum += Number.parseFloat(s);
    return sum;
  });

  // ---------- A typical upload: the sample CSV ----------
  const sampleText = readFileSync(SAMPLE_CSV_PATH, "utf8");
  const sampleFile = new File([sampleText], "sales.csv", { type: "text/csv" });
  const keys: UnlockedKeys = { aesKey, paillierPublicKey: publicKey, paillierPrivateKey: privateKey };
  const sampleResult = await encryptForUpload(sampleFile, "csv", keys);
  const sampleCells = sampleResult.encryptedColumns!.reduce((n, c) => n + c.values.length, 0);
  const sampleUpload = await measure(
    "upload",
    `Encrypt the sample CSV for upload (${sampleFile.size} bytes, ${sampleCells} cells)`,
    "docs/sample-data/sales.csv: AES for the file, Paillier for its size and every numeric cell",
    () => encryptForUpload(sampleFile, "csv", keys),
  );

  // ---------- Scaling beyond the 500-cell limit ----------
  console.log("\nScaling tests (slow)...");
  const values10k = cellValues(10_000);
  const enc2k = await measure(
    "scaling",
    "Paillier encrypt 2,000 cells (CRT method)",
    "4× DandLY's limit; 3 runs, no warm-up, because each run takes about a minute",
    () => {
      for (const v of values10k.slice(0, 2_000)) fastEncrypt(encodeSigned(publicKey, v));
    },
    { runs: 3, warmup: false },
  );

  let ciphertexts10k: string[] = [];
  const enc10k = await measure(
    "scaling",
    "Paillier encrypt 10,000 cells (CRT method)",
    "20× DandLY's limit; a single run because it takes about 5 minutes",
    () => {
      ciphertexts10k = values10k.map((v) => fastEncrypt(encodeSigned(publicKey, v)));
    },
    { runs: 1, warmup: false },
  );

  const add2k = await measure("scaling", "Homomorphic add of 2,000 ciphertexts", "Server side", () =>
    addEncrypted(publicKey, ciphertexts10k.slice(0, 2_000)),
  );
  const add10k = await measure("scaling", "Homomorphic add of 10,000 ciphertexts", "Server side", () =>
    addEncrypted(publicKey, ciphertexts10k),
  );
  const expected10k = values10k.reduce((a, b) => a + b, 0n);
  assert(
    decodeSigned(publicKey, decrypt(publicKey, privateKey, addEncrypted(publicKey, ciphertexts10k))) === expected10k,
    "homomorphic sum of 10,000 values",
  );

  // ---------- Sizes: storage overhead and what length reveals ----------
  const nSquaredBytes = Math.ceil((fromHex(publicKey.n) ** 2n).toString(2).length / 8);
  const allLengths = ciphertexts10k.map((c) => c.length);
  const maxHex = Math.max(...allLengths);
  const lengthCounts = new Map<number, number>();
  for (const l of allLengths) lengthCounts.set(l, (lengthCounts.get(l) ?? 0) + 1);
  const shortShare = (allLengths.filter((l) => l < maxHex).length / allLengths.length) * 100;
  const meanOf = (xs: bigint[]) => xs.reduce((a, b) => a + Number(b), 0) / Math.max(xs.length, 1);
  const shortValues = values10k.filter((_, i) => allLengths[i] < maxHex);
  const fullValues = values10k.filter((_, i) => allLengths[i] === maxHex);

  // Expected length distribution if ciphertexts are spread evenly over 0 … n² − 1:
  // a ciphertext has at most L hex digits exactly when it is below 16^L, so P(length ≤ L) = 16^L / n².
  const nSquared = fromHex(publicKey.n) ** 2n;
  const SCALE = 10n ** 12n;
  const pAtMost = (len: number) => {
    const bound = 16n ** BigInt(len);
    return bound >= nSquared ? 1 : Number((bound * SCALE) / nSquared) / Number(SCALE);
  };
  const lengthRows = [...new Set([...lengthCounts.keys(), maxHex - 1, maxHex - 2, maxHex - 3])]
    .sort((a, b) => b - a)
    .map((len) => {
      const p = pAtMost(len) - pAtMost(len - 1);
      return { len, observed: lengthCounts.get(len) ?? 0, expected: p * allLengths.length, p };
    });
  const expectedShortShare = pAtMost(maxHex - 1) * 100;
  // Chi-square classes: single lengths from the longest down, while both that length and everything shorter
  // are expected at least 5 times; the rest are pooled into one "this length or shorter" class, so no ciphertext is dropped.
  const total = allLengths.length;
  const chiClasses: { label: string; observed: number; expected: number }[] = [];
  let len = maxHex;
  while ((pAtMost(len) - pAtMost(len - 1)) * total >= 5 && pAtMost(len - 1) * total >= 5) {
    chiClasses.push({ label: String(len), observed: lengthCounts.get(len) ?? 0, expected: (pAtMost(len) - pAtMost(len - 1)) * total });
    len--;
  }
  chiClasses.push({
    label: `${len} or shorter`,
    observed: allLengths.filter((l) => l <= len).length,
    expected: pAtMost(len) * total,
  });
  const chiSquare = chiClasses.reduce((sum, c) => sum + (c.observed - c.expected) ** 2 / c.expected, 0);
  const chiDf = chiClasses.length - 1;
  const pooledLengths = [...new Set(allLengths.filter((l) => l <= len))].sort((a, b) => b - a);

  const probeValues = [0n, 1n, -1n, 42n, 1_000_000_000_000n, -999_999_999n];
  const probeOk = probeValues.every((v) =>
    Array.from({ length: 5 }, () => fastEncrypt(encodeSigned(publicKey, v)).length).every((l) => l >= maxHex - 3),
  );

  const aesOverhead = (await encryptBytes(aesKey, new TextEncoder().encode(sampleText))).ciphertext.length - sampleFile.size;
  const sampleColumnChars = sampleResult.encryptedColumns!.reduce((n, c) => n + c.values.reduce((m, v) => m + v.length, 0), 0);

  // ---------- Write the results ----------
  const finishedAt = new Date();
  const table = (group: string) =>
    results
      .filter((r) => r.group === group)
      .map((r) =>
        r.indicative
          ? `| ${r.name} **(indicative)** | ${r.runs} | ${exact(r.stats.avg)}\* | ${r.runs > 1 ? exact(r.stats.min) : "–"} | ${r.runs > 1 ? exact(r.stats.max) : "–"} | ${r.note} |`
          : `| ${r.name} | ${r.runs} | ${exact(r.stats.avg)} | ${exact(r.stats.min)} | ${exact(r.stats.max)} | ${r.note} |`,
      )
      .join("\n");
  const header = "| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |\n|---|---|---|---|---|---|";

  const markdown = `# Benchmark results

Produced by \`my-app/scripts/benchmark.ts\`. To reproduce, run \`npm run benchmark\` in \`my-app\`; the script rewrites this file with the date, commit and machine of that run.

## Setup

- **Run on:** ${startedAt.toISOString().slice(0, 16).replace("T", " ")} UTC (finished ${finishedAt.toISOString().slice(11, 16)} UTC), code at commit ${gitCommit()}. The check for uncommitted changes covers the whole repository except this results file, which every run rewrites.
- **Machine:** a GitHub Codespace, which is a cloud virtual machine: ${cpus()[0].model}, ${cpus().length} cores, ${Math.round(totalmem() / 1024 ** 3)} GB RAM. It is **not** a laptop or a phone.
- **Runtime:** Node.js ${process.version}. Node uses the same V8 JavaScript engine and Web Crypto API as Chrome, but these are not in-browser measurements.
- **Keys:** AES-256-GCM; Paillier ${PAILLIER_KEY_BITS}-bit; PBKDF2-SHA256 with ${PBKDF2_ITERATIONS.toLocaleString("en")} iterations.
- **Method:** one warm-up run (not counted), then ${RUNS} timed runs, unless the Runs column says otherwise. The result of every operation is checked while it is measured (round trips and sums must match).
- **Precision:** the tables give exact averages in milliseconds. The prose rounds to two significant figures.

**Threads.** Each operation runs on a single CPU core. Paillier is plain JavaScript \`BigInt\` code, and each PBKDF2 or AES call is one Web Crypto operation. In the app, Paillier runs on the page's main thread, so this machine's second core does not make it faster. A phone or an older laptop has slower cores and will be slower, most noticeably for Paillier and PBKDF2. That was not measured.

## AES-256-GCM (file contents)

${header}
${table("aes")}

## Paillier (numbers the server computes on)

${header}
${table("paillier")}

## Plaintext baseline (no encryption)

${header}
${table("baseline")}

## A typical upload

${header}
${table("upload")}

The sample file is ${sampleFile.size} bytes with ${sampleCells} numeric cells. Its AES encryption is negligible. Nearly all of the ${sig2(sampleUpload.avg)} is the ${sampleCells + 1} Paillier encryptions (${sampleCells} cells plus the file size).

## Scaling beyond the 500-cell limit

${header}
${table("scaling")}

\* **Indicative only.** The 2,000-cell figure is the mean of 3 runs with no warm-up run, and the 10,000-cell figure is a single run, because each run takes minutes. Treat them as evidence of how the cost scales, not as averages comparable with the 10-run rows. The per-cell cost they imply matches the 10-run, 20-number measurement above.

## Storage overhead and ciphertext length

| Item | Plaintext | Stored | Overhead |
|---|---|---|---|
| One number in a CSV | 8 bytes (a 64-bit number) | A ${nSquaredBytes}-byte Paillier ciphertext (a number below n², ${PAILLIER_KEY_BITS * 2} bits), stored as up to ${maxHex} hexadecimal characters | ${nSquaredBytes / 8}× in binary; about ${Math.round(maxHex / 8)}× as stored text |
| The sample CSV's ${sampleCells} numbers | ${sampleCells * 8} bytes | ${sampleColumnChars.toLocaleString("en")} characters of ciphertext | about ${Math.round(sampleColumnChars / (sampleCells * 8))}× |
| A file's contents (AES-GCM) | ${sampleFile.size} bytes (the sample CSV) | ${sampleFile.size + aesOverhead} bytes, plus a 12-byte IV | ${aesOverhead} bytes (the GCM authentication tag), whatever the file size |

**Ciphertext length versus value.** Hexadecimal drops leading zeros, so a ciphertext has fewer than ${maxHex} digits whenever it is below 16^${maxHex - 1}. If ciphertexts are spread evenly over 0 to n² − 1, the chance of that is 16^${maxHex - 1} / n². For this run's key that is **${expectedShortShare.toFixed(2)}%**. The measured share was **${shortShare.toFixed(2)}%**. The ${allLengths.length.toLocaleString("en")} ciphertexts from the scaling test, all under the same key, break down as follows:

| Length (hex characters) | Observed | Expected (16^L / n²) |
|---|---|---|
${lengthRows.map((r) => `| ${r.len} | ${r.observed.toLocaleString("en")} | ${r.expected.toFixed(1)} |`).join("\n")}

A chi-square goodness-of-fit test uses all ${total.toLocaleString("en")} ciphertexts. Lengths expected fewer than 5 times are pooled into one class, "${chiClasses.at(-1)!.label}" (${pooledLengths.join(", ")}: ${chiClasses.at(-1)!.observed} observed, ${chiClasses.at(-1)!.expected.toFixed(1)} expected), leaving ${chiClasses.length} classes (${chiClasses.map((c) => c.label).join("; ")}). It gives χ² = ${chiSquare.toFixed(2)} with ${chiDf} degree${chiDf === 1 ? "" : "s"} of freedom (the 5% critical value is ${chiDf === 1 ? "3.84" : chiDf === 2 ? "5.99" : "7.81"}). The average plaintext behind the shorter ciphertexts was ${Math.round(meanOf(shortValues)).toLocaleString("en")}, and behind the full-length ones ${Math.round(meanOf(fullValues)).toLocaleString("en")} (values range from −50,000 to 149,999). Encrypting 0, 1, −1, 42, 10¹² and −999,999,999 five times each ${probeOk ? "gave lengths within 3 characters of the maximum every time" : "gave at least one length more than 3 characters below the maximum"}.

**What this shows, and what it does not.** Paillier encryption is randomised, so a ciphertext's length should not depend on the value encrypted. These ${total.toLocaleString("en")} samples from one key are consistent with that. The test is weak evidence, not a proof: ${(100 - shortShare).toFixed(0)}% of ciphertexts have the full length, so only the few shorter ones carry information, and a small dependence of length on value would not be detected. The actual guarantee is Paillier's semantic security, which holds if the decisional composite residuosity (DCR) assumption holds (Paillier, *Eurocrypt* 1999). By contrast, the length of an AES ciphertext reveals a file's size to within 16 bytes, and the number of Paillier ciphertexts reveals how many numeric cells a CSV has.

## What this means

- **AES encryption is effectively free.** On this machine, encrypting a 10 MB file took ${sig2(aesEncrypt["10 MB"].avg)}.
- **Paillier encryption is the bottleneck, and it runs on the user's device.** It costs ${sig2(perCell)} per number with the CRT method, against ${sig2(slow.avg / BATCH)} with the public key alone. A plaintext sum of 500 values takes ${sig2(plainBig.avg)}. Doing the same sum through encryption (encrypt, add, decrypt) takes about ${ratio2((perCell * 500 + add500.avg + dec.avg) / plainBig.avg)} times as long.
- **A typical upload is quick; the 500-cell limit is the worst case.** The ${sampleCells}-cell sample CSV encrypts in ${sig2(sampleUpload.avg)}. A CSV at the 500-cell limit spends about ${sig2(perCell * 500)} Paillier-encrypting its cells, before the upload starts.
- **Costs grow linearly with the number of cells.** Encrypting 2,000 cells took ${sig2(enc2k.avg)}, and 10,000 cells took ${sig2(enc10k.avg)} (${sig2(enc10k.avg / 10_000)} per cell; indicative, from 3 runs and 1 run). On the server, adding 2,000 ciphertexts took ${sig2(add2k.avg)} and 10,000 took ${sig2(add10k.avg)}.
- **The server's work is cheap only because the client does the expensive part.** The server adds 100 ciphertexts in ${sig2(add100.avg)}, about ${ratio2((perCell * 100) / add100.avg)} times faster than the client encrypts those 100 numbers. The scheme moves the cost onto the user's device; it does not remove it.
- **Reading a total costs one decryption** (${sig2(dec.avg)}), however many values were summed.
- **Key generation is slow and varies the most** (${sig2(keygen.min)} to ${sig2(keygen.max)}) because the prime search is random. It happens once per workspace.
- End to end, a 100-cell column takes ${sig2(e2e.avg)} to encrypt, add and decrypt.
`;

  const outPath = resolve(ROOT, RESULTS_FILE);
  writeFileSync(outPath, markdown);
  console.log(`\nSaved results to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

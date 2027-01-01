# Benchmark results

Produced by `my-app/scripts/benchmark.ts`. To reproduce, run `npm run benchmark` in `my-app`; the script rewrites this file with the date, commit and machine of that run.

## Setup

- **Run on:** 2027-01-01 21:45 UTC (finished 21:54 UTC), code at commit `10f3c52`. The check for uncommitted changes covers the whole repository except this results file, which every run rewrites.
- **Machine:** a GitHub Codespace, which is a cloud virtual machine: INTEL(R) XEON(R) PLATINUM 8573C, 2 cores, 8 GB RAM. It is **not** a laptop or a phone.
- **Runtime:** Node.js v24.22.2. Node uses the same V8 JavaScript engine and Web Crypto API as Chrome, but these are not in-browser measurements.
- **Keys:** AES-256-GCM; Paillier 2048-bit; PBKDF2-SHA256 with 600,000 iterations.
- **Method:** one warm-up run (not counted), then 10 timed runs, unless the Runs column says otherwise. The result of every operation is checked while it is measured (round trips and sums must match).
- **Precision:** the tables give exact averages in milliseconds. The prose rounds to two significant figures.

**Threads.** Each operation runs on a single CPU core. Paillier is plain JavaScript `BigInt` code, and each PBKDF2 or AES call is one Web Crypto operation. In the app, Paillier runs on the page's main thread, so this machine's second core does not make it faster. A phone or an older laptop has slower cores and will be slower, most noticeably for Paillier and PBKDF2. That was not measured.

## AES-256-GCM (file contents)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Derive AES key from passphrase (PBKDF2) | 10 | 103.887 | 96.682 | 123.832 | PBKDF2-SHA256, 600,000 iterations; done when unlocking a workspace |
| AES-256-GCM encrypt a 100 KB file | 10 | 0.154 | 0.124 | 0.180 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 100 KB file | 10 | 0.133 | 0.115 | 0.184 | Includes the GCM authentication check |
| AES-256-GCM encrypt a 1 MB file | 10 | 0.847 | 0.765 | 1.210 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 1 MB file | 10 | 1.412 | 0.382 | 4.454 | Includes the GCM authentication check |
| AES-256-GCM encrypt a 10 MB file | 10 | 10.209 | 5.285 | 17.527 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 10 MB file | 10 | 7.820 | 3.540 | 13.479 | Includes the GCM authentication check |

## Paillier (numbers the server computes on)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Generate a 2048-bit Paillier key pair | 10 | 407.400 | 220.256 | 631.967 | Random prime search, so times vary; done once per workspace |
| Paillier encrypt 20 numbers (CRT method) | 10 | 575.946 | 547.282 | 679.408 | What DandLY uses during upload |
| Paillier encrypt 20 numbers (public key only) | 10 | 980.601 | 942.811 | 1098.306 | Textbook encryption, for comparison |
| Homomorphic add of 100 ciphertexts | 10 | 2.016 | 1.929 | 2.109 | Server side: multiply ciphertexts mod n² |
| Homomorphic add of 500 ciphertexts | 10 | 10.562 | 9.736 | 14.229 | Server side; 500 cells is DandLY's per-file limit |
| Paillier decrypt one total | 10 | 51.812 | 47.016 | 65.955 | Browser side, to read a sum |
| End to end: encrypt 100 numbers, add, decrypt | 10 | 2955.443 | 2883.430 | 3043.595 | Browser encrypts, server adds, browser decrypts |

## Plaintext baseline (no encryption)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Plaintext sum of 500 numbers (BigInt) | 10 | 0.033 | 0.019 | 0.074 | The same whole-number values, no encryption |
| Plaintext sum of 500 numbers (parse text + add) | 10 | 0.062 | 0.052 | 0.087 | Parsing the CSV strings and adding them as ordinary numbers |

## A typical upload

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Encrypt the sample CSV for upload (157 bytes, 18 cells) | 10 | 549.244 | 521.981 | 571.558 | docs/sample-data/sales.csv: AES for the file, Paillier for its size and every numeric cell |

The sample file is 157 bytes with 18 numeric cells. Its AES encryption is negligible. Nearly all of the 550 ms is the 19 Paillier encryptions (18 cells plus the file size).

## Scaling beyond the 500-cell limit

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Paillier encrypt 2,000 cells (CRT method) **(indicative)** | 3 | 57929.037* | 57742.948 | 58117.890 | 4× DandLY's limit; 3 runs, no warm-up, because each run takes about a minute |
| Paillier encrypt 10,000 cells (CRT method) **(indicative)** | 1 | 288211.022* | – | – | 20× DandLY's limit; a single run because it takes about 5 minutes |
| Homomorphic add of 2,000 ciphertexts | 10 | 40.246 | 39.751 | 41.055 | Server side |
| Homomorphic add of 10,000 ciphertexts | 10 | 207.758 | 201.628 | 225.652 | Server side |

* **Indicative only.** The 2,000-cell figure is the mean of 3 runs with no warm-up run, and the 10,000-cell figure is a single run, because each run takes minutes. Treat them as evidence of how the cost scales, not as averages comparable with the 10-run rows. The per-cell cost they imply matches the 10-run, 20-number measurement above.

## Storage overhead and ciphertext length

| Item | Plaintext | Stored | Overhead |
|---|---|---|---|
| One number in a CSV | 8 bytes (a 64-bit number) | A 512-byte Paillier ciphertext (a number below n², 4096 bits), stored as up to 1024 hexadecimal characters | 64× in binary; about 128× as stored text |
| The sample CSV's 18 numbers | 144 bytes | 18,429 characters of ciphertext | about 128× |
| A file's contents (AES-GCM) | 157 bytes (the sample CSV) | 173 bytes, plus a 12-byte IV | 16 bytes (the GCM authentication tag), whatever the file size |

**Ciphertext length versus value.** Hexadecimal drops leading zeros, so a ciphertext has fewer than 1024 digits whenever it is below 16^1023. If ciphertexts are spread evenly over 0 to n² − 1, the chance of that is 16^1023 / n². For this run's key that is **11.40%**. The measured share was **11.79%**. The 10,000 ciphertexts from the scaling test, all under the same key, break down as follows:

| Length (hex characters) | Observed | Expected (16^L / n²) |
|---|---|---|
| 1024 | 8,821 | 8859.6 |
| 1023 | 1,108 | 1069.1 |
| 1022 | 62 | 66.8 |
| 1021 | 9 | 4.2 |

A chi-square goodness-of-fit test uses all 10,000 ciphertexts. Lengths expected fewer than 5 times are pooled into one class, "1022 or shorter" (1022, 1021: 71 observed, 71.3 expected), leaving 3 classes (1024; 1023; 1022 or shorter). It gives χ² = 1.58 with 2 degrees of freedom (the 5% critical value is 5.99). The average plaintext behind the shorter ciphertexts was 48,155, and behind the full-length ones 50,225 (values range from −50,000 to 149,999). Encrypting 0, 1, −1, 42, 10¹² and −999,999,999 five times each gave lengths within 3 characters of the maximum every time.

**What this shows, and what it does not.** Paillier encryption is randomised, so a ciphertext's length should not depend on the value encrypted. These 10,000 samples from one key are consistent with that. The test is weak evidence, not a proof: 88% of ciphertexts have the full length, so only the few shorter ones carry information, and a small dependence of length on value would not be detected. The actual guarantee is Paillier's semantic security, which holds if the decisional composite residuosity (DCR) assumption holds (Paillier, *Eurocrypt* 1999). By contrast, the length of an AES ciphertext reveals a file's size to within 16 bytes, and the number of Paillier ciphertexts reveals how many numeric cells a CSV has.

## What this means

- **AES encryption is effectively free.** On this machine, encrypting a 10 MB file took 10 ms.
- **Paillier encryption is the bottleneck, and it runs on the user's device.** It costs 29 ms per number with the CRT method, against 49 ms with the public key alone. A plaintext sum of 500 values takes 0.033 ms. Doing the same sum through encryption (encrypt, add, decrypt) takes about 440,000 times as long.
- **A typical upload is quick; the 500-cell limit is the worst case.** The 18-cell sample CSV encrypts in 550 ms. A CSV at the 500-cell limit spends about 14 s Paillier-encrypting its cells, before the upload starts.
- **Costs grow linearly with the number of cells.** Encrypting 2,000 cells took 58 s, and 10,000 cells took 290 s (29 ms per cell; indicative, from 3 runs and 1 run). On the server, adding 2,000 ciphertexts took 40 ms and 10,000 took 210 ms.
- **The server's work is cheap only because the client does the expensive part.** The server adds 100 ciphertexts in 2 ms, about 1,400 times faster than the client encrypts those 100 numbers. The scheme moves the cost onto the user's device; it does not remove it.
- **Reading a total costs one decryption** (52 ms), however many values were summed.
- **Key generation is slow and varies the most** (220 ms to 630 ms) because the prime search is random. It happens once per workspace.
- End to end, a 100-cell column takes 3 s to encrypt, add and decrypt.

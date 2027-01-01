# Benchmark results

Produced by `my-app/scripts/benchmark.ts`. To reproduce, run `npm run benchmark` in `my-app`; the script rewrites this file with the date, commit and machine of that run.

## Setup

- **Run on:** 2027-01-01 15:39 UTC (finished 15:50 UTC), code at commit `6b6a034`
- **Machine:** a GitHub Codespace, which is a cloud virtual machine: Intel(R) Xeon(R) Platinum 8370C CPU @ 2.80GHz, 2 cores, 8 GB RAM. It is **not** a laptop or a phone.
- **Runtime:** Node.js v24.22.2. Node uses the same V8 JavaScript engine and Web Crypto API as Chrome, but these are not in-browser measurements.
- **Keys:** AES-256-GCM; Paillier 2048-bit; PBKDF2-SHA256 with 600,000 iterations.
- **Method:** one warm-up run (not counted), then 10 timed runs, unless the Runs column says otherwise. The result of every operation is checked while it is measured (round trips and sums must match).
- **Precision:** the tables give exact averages in milliseconds. The prose rounds to two significant figures.

**Threads.** Each operation runs on a single CPU core. Paillier is plain JavaScript `BigInt` code, and each PBKDF2 or AES call is one Web Crypto operation. In the app, Paillier runs on the page's main thread, so this machine's second core does not make it faster. A phone or an older laptop has slower cores and will be slower, most noticeably for Paillier and PBKDF2. That was not measured.

## AES-256-GCM (file contents)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Derive AES key from passphrase (PBKDF2) | 10 | 124.893 | 115.367 | 147.538 | PBKDF2-SHA256, 600,000 iterations; done when unlocking a workspace |
| AES-256-GCM encrypt a 100 KB file | 10 | 0.223 | 0.181 | 0.281 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 100 KB file | 10 | 0.160 | 0.141 | 0.207 | Includes the GCM authentication check |
| AES-256-GCM encrypt a 1 MB file | 10 | 0.798 | 0.736 | 1.087 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 1 MB file | 10 | 1.061 | 0.365 | 4.439 | Includes the GCM authentication check |
| AES-256-GCM encrypt a 10 MB file | 10 | 11.363 | 6.773 | 17.625 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 10 MB file | 10 | 8.147 | 4.510 | 13.632 | Includes the GCM authentication check |

## Paillier (numbers the server computes on)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Generate a 2048-bit Paillier key pair | 10 | 479.972 | 215.312 | 1361.833 | Random prime search, so times vary; done once per workspace |
| Paillier encrypt 20 numbers (CRT method) | 10 | 642.904 | 606.794 | 682.663 | What DandLY uses during upload |
| Paillier encrypt 20 numbers (public key only) | 10 | 1109.909 | 1041.995 | 1207.572 | Textbook encryption, for comparison |
| Homomorphic add of 100 ciphertexts | 10 | 2.244 | 1.961 | 4.181 | Server side: multiply ciphertexts mod n² |
| Homomorphic add of 500 ciphertexts | 10 | 11.880 | 9.930 | 18.456 | Server side; 500 cells is DandLY's per-file limit |
| Paillier decrypt one total | 10 | 60.744 | 48.576 | 82.941 | Browser side, to read a sum |
| End to end: encrypt 100 numbers, add, decrypt | 10 | 3319.233 | 3195.304 | 3441.014 | Browser encrypts, server adds, browser decrypts |

## Plaintext baseline (no encryption)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Plaintext sum of 500 numbers (BigInt) | 10 | 0.032 | 0.020 | 0.081 | The same whole-number values, no encryption |
| Plaintext sum of 500 numbers (parse text + add) | 10 | 0.081 | 0.042 | 0.123 | Parsing the CSV strings and adding them as ordinary numbers |

## A typical upload

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Encrypt the sample CSV for upload (157 bytes, 18 cells) | 10 | 619.150 | 587.119 | 649.640 | docs/sample-data/sales.csv: AES for the file, Paillier for its size and every numeric cell |

The sample file is 157 bytes with 18 numeric cells. Its AES encryption is negligible. Nearly all of the 620 ms is the 19 Paillier encryptions (18 cells plus the file size).

## Scaling beyond the 500-cell limit

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Paillier encrypt 2,000 cells (CRT method) **(indicative)** | 3 | 65109.319* | 64821.534 | 65509.614 | 4× DandLY's limit; 3 runs, no warm-up, because each run takes about a minute |
| Paillier encrypt 10,000 cells (CRT method) **(indicative)** | 1 | 329477.871* | – | – | 20× DandLY's limit; a single run because it takes about 5 minutes |
| Homomorphic add of 2,000 ciphertexts | 10 | 45.902 | 39.677 | 58.060 | Server side |
| Homomorphic add of 10,000 ciphertexts | 10 | 237.989 | 219.555 | 261.763 | Server side |

* **Indicative only.** The 2,000-cell figure is the mean of 3 runs with no warm-up run, and the 10,000-cell figure is a single run, because each run takes minutes. Treat them as evidence of how the cost scales, not as averages comparable with the 10-run rows. The per-cell cost they imply matches the 10-run, 20-number measurement above.

## Storage overhead and ciphertext length

| Item | Plaintext | Stored | Overhead |
|---|---|---|---|
| One number in a CSV | 8 bytes (a 64-bit number) | A 512-byte Paillier ciphertext (a number below n², 4096 bits), stored as up to 1024 hexadecimal characters | 64× in binary; about 128× as stored text |
| The sample CSV's 18 numbers | 144 bytes | 18,427 characters of ciphertext | about 128× |
| A file's contents (AES-GCM) | 157 bytes (the sample CSV) | 173 bytes, plus a 12-byte IV | 16 bytes (the GCM authentication tag), whatever the file size |

**Ciphertext length versus value.** Hexadecimal drops leading zeros, so a ciphertext has fewer than 1024 digits whenever it is below 16^1023. If ciphertexts are spread evenly over 0 to n² − 1, the chance of that is 16^1023 / n². For this run's key that is **10.41%**. The measured share was **10.44%**. The 10,000 ciphertexts from the scaling test, all under the same key, break down as follows:

| Length (hex characters) | Observed | Expected (16^L / n²) |
|---|---|---|
| 1024 | 8,956 | 8958.5 |
| 1023 | 966 | 976.4 |
| 1022 | 72 | 61.0 |
| 1021 | 4 | 3.8 |
| 1020 | 2 | 0.2 |

A chi-square comparison of the rows with at least 5 expected ciphertexts gives χ² = 2.09 with 2 degrees of freedom (the 5% critical value is 5.99). The average plaintext behind the shorter ciphertexts was 50,164, and behind the full-length ones 49,959 (values range from −50,000 to 149,999). Encrypting 0, 1, −1, 42, 10¹² and −999,999,999 five times each gave lengths within 3 characters of the maximum every time.

**What this shows, and what it does not.** Paillier encryption is randomised, so a ciphertext's length should not depend on the value encrypted. These 10,000 samples from one key are consistent with that. They are not a proof. The actual guarantee is Paillier's semantic security, which holds if the decisional composite residuosity (DCR) assumption holds (Paillier, *Eurocrypt* 1999). By contrast, the length of an AES ciphertext reveals a file's size to within 16 bytes, and the number of Paillier ciphertexts reveals how many numeric cells a CSV has.

## What this means

- **AES encryption is effectively free.** On this machine, encrypting a 10 MB file took 11 ms.
- **Paillier encryption is the bottleneck, and it runs on the user's device.** It costs 32 ms per number with the CRT method, against 55 ms with the public key alone. A plaintext sum of 500 values takes 0.032 ms. Doing the same sum through encryption (encrypt, add, decrypt) takes about 500,000 times as long.
- **A typical upload is quick; the 500-cell limit is the worst case.** The 18-cell sample CSV encrypts in 620 ms. A CSV at the 500-cell limit spends about 16 s Paillier-encrypting its cells, before the upload starts.
- **Costs grow linearly with the number of cells.** Encrypting 2,000 cells took 65 s, and 10,000 cells took 330 s (33 ms per cell; indicative, from 3 runs and 1 run). On the server, adding 2,000 ciphertexts took 46 ms and 10,000 took 240 ms.
- **The server's work is cheap only because the client does the expensive part.** The server adds 100 ciphertexts in 2.2 ms, about 1,400 times faster than the client encrypts those 100 numbers. The scheme moves the cost onto the user's device; it does not remove it.
- **Reading a total costs one decryption** (61 ms), however many values were summed.
- **Key generation is slow and varies the most** (220 ms to 1.4 s) because the prime search is random. It happens once per workspace.
- End to end, a 100-cell column takes 3.3 s to encrypt, add and decrypt.

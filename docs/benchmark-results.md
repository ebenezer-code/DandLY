# Benchmark results

Produced by `my-app/scripts/benchmark.ts`. To reproduce, run `npm run benchmark` in `my-app`; the script rewrites this file with the date, commit and machine of that run.

## Setup

- **Run on:** 2027-01-01 15:09 UTC (finished 15:18 UTC), code at commit `285696c` plus uncommitted changes in `my-app`
- **Machine:** a GitHub Codespace, which is a cloud virtual machine: Intel(R) Xeon(R) Platinum 8370C CPU @ 2.80GHz, 2 cores, 8 GB RAM. It is **not** a laptop or a phone.
- **Runtime:** Node.js v24.22.2. Node uses the same V8 JavaScript engine and Web Crypto API as Chrome, but these are not in-browser measurements.
- **Keys:** AES-256-GCM; Paillier 2048-bit; PBKDF2-SHA256 with 600,000 iterations.
- **Method:** one warm-up run (not counted), then 10 timed runs, unless the Runs column says otherwise. The result of every operation is checked while it is measured (round trips and sums must match).
- **Precision:** the tables give exact averages in milliseconds. The prose rounds to two significant figures.

**Threads.** Each operation runs on a single CPU core. Paillier is plain JavaScript `BigInt` code, and each PBKDF2 or AES call is one Web Crypto operation. In the app, Paillier runs on the page's main thread, so this machine's second core does not make it faster. A phone or an older laptop has slower cores and will be slower, most noticeably for Paillier and PBKDF2. That was not measured.

## AES-256-GCM (file contents)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Derive AES key from passphrase (PBKDF2) | 10 | 117.095 | 109.098 | 134.916 | PBKDF2-SHA256, 600,000 iterations; done when unlocking a workspace |
| AES-256-GCM encrypt a 100 KB file | 10 | 0.200 | 0.171 | 0.242 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 100 KB file | 10 | 0.162 | 0.139 | 0.212 | Includes the GCM authentication check |
| AES-256-GCM encrypt a 1 MB file | 10 | 0.938 | 0.760 | 1.385 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 1 MB file | 10 | 1.478 | 0.371 | 8.857 | Includes the GCM authentication check |
| AES-256-GCM encrypt a 10 MB file | 10 | 9.933 | 4.486 | 15.799 | Fresh random 96-bit IV each time |
| AES-256-GCM decrypt a 10 MB file | 10 | 7.755 | 4.169 | 15.391 | Includes the GCM authentication check |

## Paillier (numbers the server computes on)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Generate a 2048-bit Paillier key pair | 10 | 498.223 | 285.040 | 844.457 | Random prime search, so times vary; done once per workspace |
| Paillier encrypt 20 numbers (CRT method) | 10 | 584.377 | 551.937 | 649.535 | What DandLY uses during upload |
| Paillier encrypt 20 numbers (public key only) | 10 | 1000.895 | 938.018 | 1123.612 | Textbook encryption, for comparison |
| Homomorphic add of 100 ciphertexts | 10 | 1.977 | 1.959 | 1.996 | Server side: multiply ciphertexts mod n² |
| Homomorphic add of 500 ciphertexts | 10 | 10.079 | 9.811 | 11.123 | Server side; 500 cells is DandLY's per-file limit |
| Paillier decrypt one total | 10 | 47.444 | 47.029 | 48.402 | Browser side, to read a sum |
| End to end: encrypt 100 numbers, add, decrypt | 10 | 2975.440 | 2896.231 | 3047.347 | Browser encrypts, server adds, browser decrypts |

## Plaintext baseline (no encryption)

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Plaintext sum of 500 numbers (BigInt) | 10 | 0.034 | 0.022 | 0.068 | The same whole-number values, no encryption |
| Plaintext sum of 500 numbers (parse text + add) | 10 | 0.078 | 0.042 | 0.100 | Parsing the CSV strings and adding them as ordinary numbers |

## A typical upload

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Encrypt the sample CSV for upload (157 bytes, 18 cells) | 10 | 564.514 | 527.329 | 652.172 | docs/sample-data/sales.csv: AES for the file, Paillier for its size and every numeric cell |

The sample file is 157 bytes with 18 numeric cells. Its AES encryption is negligible. Nearly all of the 560 ms is the 19 Paillier encryptions (18 cells plus the file size).

## Scaling beyond the 500-cell limit

| Test | Runs | Average (ms) | Fastest (ms) | Slowest (ms) | Notes |
|---|---|---|---|---|---|
| Paillier encrypt 2,000 cells (CRT method) | 3 | 58457.604 | 58242.224 | 58565.919 | 4× DandLY's limit; 3 runs, no warm-up, because each run takes about a minute |
| Paillier encrypt 10,000 cells (CRT method) | 1 | 292830.560 | 292830.560 | 292830.560 | 20× DandLY's limit; a single run because it takes about 5 minutes |
| Homomorphic add of 2,000 ciphertexts | 10 | 42.064 | 39.097 | 62.726 | Server side |
| Homomorphic add of 10,000 ciphertexts | 10 | 206.570 | 196.954 | 223.191 | Server side |

## Storage overhead and what ciphertext length reveals

| Item | Plaintext | Stored | Overhead |
|---|---|---|---|
| One number in a CSV | 8 bytes (a 64-bit number) | A 512-byte Paillier ciphertext (a number below n², 4096 bits), stored as up to 1024 hexadecimal characters | 64× in binary; about 128× as stored text |
| The sample CSV's 18 numbers | 144 bytes | 18,431 characters of ciphertext | about 128× |
| A file's contents (AES-GCM) | 157 bytes (the sample CSV) | 173 bytes, plus a 12-byte IV | 16 bytes (the GCM authentication tag), whatever the file size |

**Ciphertext length versus value.** The 10,000 ciphertexts from the scaling test had these lengths: 1024 characters (9,216), 1023 characters (727), 1022 characters (54), 1021 characters (3). About 7.8% are shorter than 1024 characters. That is what chance predicts: a ciphertext is a random number below n², and hexadecimal drops leading zeros. The average plaintext behind the shorter ciphertexts was 49,220, and behind the full-length ones 50,045 (values range from −50,000 to 149,999). Encrypting 0, 1, −1, 42, 10¹² and −999,999,999 five times each gave lengths within 3 characters of the maximum every time. **The length of a Paillier ciphertext does not reveal its value.** By contrast, the length of an AES ciphertext reveals the file's size to within 16 bytes, and the number of Paillier ciphertexts reveals how many numeric cells a CSV has.

## What this means

- **AES encryption is effectively free.** On this machine, encrypting a 10 MB file took 9.9 ms.
- **Paillier encryption is the bottleneck, and it runs on the user's device.** It costs 29 ms per number with the CRT method, against 50 ms with the public key alone. A plaintext sum of 500 values takes 0.034 ms. Doing the same sum through encryption (encrypt, add, decrypt) takes about 440,000 times as long.
- **A typical upload is quick; the 500-cell limit is the worst case.** The 18-cell sample CSV encrypts in 560 ms. A CSV at the 500-cell limit spends about 15 s Paillier-encrypting its cells, before the upload starts.
- **Costs grow linearly with the number of cells.** Encrypting 2,000 cells took 58 s, and 10,000 cells took 290 s (29 ms per cell). On the server, adding 2,000 ciphertexts took 42 ms and 10,000 took 210 ms.
- **The server's work is cheap only because the client does the expensive part.** The server adds 100 ciphertexts in 2 ms, about 1,500 times faster than the client encrypts those 100 numbers. The scheme moves the cost onto the user's device; it does not remove it.
- **Reading a total costs one decryption** (47 ms), however many values were summed.
- **Key generation is slow and varies the most** (290 ms to 840 ms) because the prime search is random. It happens once per workspace.
- End to end, a 100-cell column takes 3 s to encrypt, add and decrypt.

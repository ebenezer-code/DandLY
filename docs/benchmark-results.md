# Benchmark results

Measured by `my-app/scripts/benchmark.ts` (run it with `npm run benchmark` in `my-app`).
Each test ran once as a warm-up, then **10 times**; the table shows the average, fastest and slowest run.
Every result is checked for correctness while it is measured (round trips and sums must match), so the timings are of working operations.

- **Date:** 2027-01-01
- **Machine:** Intel(R) Xeon(R) Platinum 8370C CPU @ 2.80GHz, 2 cores (GitHub Codespace)
- **Runtime:** Node.js v24.22.2 (same V8 engine and Web Crypto API as Chrome; in-browser times depend on the user's device)
- **Keys:** AES-256-GCM; Paillier 2048-bit

| Test | Average | Fastest | Slowest | Notes |
|---|---|---|---|---|
| Derive AES key from passphrase (PBKDF2) | **119 ms** | 108 ms | 140 ms | PBKDF2-SHA256, 600,000 iterations. Happens when unlocking a workspace. |
| AES-256-GCM encrypt a 100 KB file | **0.197 ms** | 0.176 ms | 0.223 ms | Fresh random IV each time. |
| AES-256-GCM decrypt a 100 KB file | **0.162 ms** | 0.145 ms | 0.211 ms | Includes GCM authentication check. |
| AES-256-GCM encrypt a 1 MB file | **0.795 ms** | 0.723 ms | 1.1 ms | Fresh random IV each time. |
| AES-256-GCM decrypt a 1 MB file | **1.2 ms** | 0.713 ms | 4.3 ms | Includes GCM authentication check. |
| AES-256-GCM encrypt a 10 MB file | **11.4 ms** | 4.9 ms | 18.1 ms | Fresh random IV each time. |
| AES-256-GCM decrypt a 10 MB file | **8.3 ms** | 4.0 ms | 16.4 ms | Includes GCM authentication check. |
| Generate a 2048-bit Paillier key pair | **400 ms** | 209 ms | 708 ms | Two random 1024-bit primes (Miller–Rabin). Happens once, when a workspace is set up. |
| Paillier encrypt 20 numbers (fast, CRT) | **577 ms** | 553 ms | 642 ms | Used during upload; the uploader holds the private key. |
| Paillier encrypt 20 numbers (public key only) | **990 ms** | 943 ms | 1095 ms | Standard encryption, for comparison. |
| Homomorphic add of 100 ciphertexts | **2.7 ms** | 1.9 ms | 4.3 ms | What the server does: multiply ciphertexts mod n². |
| Homomorphic add of 500 ciphertexts | **15.2 ms** | 9.8 ms | 41.1 ms | The largest CSV DandLY analyses (500 cells). |
| Paillier decrypt one total | **51.0 ms** | 46.9 ms | 73.9 ms | Done in the browser to read a sum. |
| End to end: encrypt 100 numbers, add, decrypt | **2965 ms** | 2897 ms | 3044 ms | A 100-cell CSV column: browser encrypts, server adds, browser decrypts the total. |

## What this means

- **AES is fast enough to be unnoticeable.** Average encryption speed: 100 KB: 496 MB/s, 1 MB: 1258 MB/s, 10 MB: 878 MB/s.
- **Paillier encryption costs about 28.8 ms per number** with the fast (CRT) method, against 49.5 ms using the public key alone. At that rate, the 500-cell CSV limit means up to about 14 seconds of encryption during an upload.
- **The server's work is cheap.** Adding 500 encrypted values takes 15.2 ms, so homomorphic totals do not slow the server down.
- **Reading a total costs 51.0 ms** (one Paillier decryption in the browser).
- **Key generation is the slowest step and varies most** (prime search is random), but it happens only once per workspace.

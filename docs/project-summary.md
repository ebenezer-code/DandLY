# DandLY: Research Summary

DandLY is a web app for storing and sharing team files. Files are encrypted in the user's browser, and the server can still add up numbers in the stored data without decrypting them. Live at https://dand-ly.vercel.app; code and all measurements at https://github.com/ebenezer-code/DandLY.

## 1. Problem and research questions

Most cloud storage providers hold the keys to the files they store, so a breach or a dishonest administrator exposes everything. End-to-end encryption removes that risk, but then the server cannot compute anything on the data, not even a total. This project tests whether partially homomorphic encryption (Paillier) can restore simple server-side computation in an end-to-end encrypted store, and at what cost.

| Research question | How it is answered |
|---|---|
| **RQ1.** How much latency does client-side Paillier encryption add to a storage workflow, compared with AES alone and with no encryption? | Timed AES and Paillier operations, a plaintext baseline, and a real upload of the sample CSV |
| **RQ2.** How is the computational cost split between client and server, and how does it grow with the number of values? | Client encryption against server addition, at 100 to 10,000 values |
| **RQ3.** What can the server learn from what it stores, including from the length of ciphertexts? | Inventory of stored fields; measured ciphertext lengths for 10,000 values |

## 2. System and threat model

**Stack:** Next.js website on Vercel, Convex backend (database, file storage, server functions), Clerk for sign-in. All encryption runs in the browser, using the Web Crypto API and a Paillier implementation written for this project.

- **Keys.** An admin sets a workspace passphrase. PBKDF2-SHA256 (600,000 iterations, random salt) turns it into an AES-256 key. The browser also generates a 2048-bit Paillier key pair. The Paillier private key is stored on the server only after being encrypted with the AES key. Unlocked keys stay in browser memory.
- **Upload.** The file is encrypted with AES-256-GCM. Its size and up to 500 numeric CSV cells are encrypted with Paillier. Only ciphertext is sent.
- **Computation.** Multiplying Paillier ciphertexts yields an encryption of the sum of the plaintexts. The server computes encrypted storage totals and column sums; the browser decrypts only the totals.

**Threat model.** The server is *honest but curious*: it may read everything it stores and receives, but it runs the protocol correctly and returns correct results.

## 3. What the server can and cannot see (RQ3)

| The server **can** see | The server **cannot** see |
|---|---|
| File names, types, upload dates, uploaders; workspace membership and roles | File contents |
| Each file's size, to within 16 bytes, from the AES ciphertext length | The file sizes stored in the database (Paillier-encrypted) |
| CSV column headings, decimal places per column, and the number of numeric cells | The numbers in CSV files |
| The PBKDF2 salt and iteration count; the Paillier public key | The passphrase, the AES key, the Paillier private key |
| The encrypted totals it computes | The values of those totals |

**Ciphertext length does not leak values.** Of 10,000 Paillier ciphertexts, 92% were exactly 1,024 hexadecimal characters long and the rest were 1 to 3 characters shorter. That is the rate expected by chance, because hexadecimal drops leading zeros. The average plaintext behind shorter and full-length ciphertexts was almost the same (49,220 against 50,045). Very small and very large values gave the same lengths.

## 4. Results (RQ1, RQ2)

All figures are averages of 10 runs, except where noted. They were measured in Node.js 24 on a GitHub Codespace, a cloud virtual machine with a 2-core Intel Xeon, not a laptop or phone. Each operation uses one core. Full tables: `docs/benchmark-results.md`.

| Measurement | Result |
|---|---|
| AES-256-GCM, encrypt a 1 MB / 10 MB file | 0.94 ms / 9.9 ms |
| Paillier, encrypt one number (CRT method / public key only) | 29 ms / 50 ms |
| Upload encryption of the sample CSV (157 bytes, 18 numeric cells) | 560 ms |
| Client: encrypt 2,000 cells (3 runs) / 10,000 cells (1 run) | 58 s / 290 s |
| Server: add 100 / 500 / 2,000 / 10,000 ciphertexts | 2.0 / 10 / 42 / 210 ms |
| Client: decrypt one total | 47 ms |
| Plaintext sum of 500 numbers, for comparison | 0.034 ms |
| Storage per number: plaintext / Paillier ciphertext | 8 bytes / 512 bytes |

- **RQ1.** AES adds almost nothing. Paillier dominates: a typical upload like the sample CSV takes about half a second to encrypt, and a CSV at the 500-cell limit takes about 15 s. Summing 500 numbers through encryption (encrypt, add, decrypt) costs about 440,000 times as much as a plaintext sum, and each number takes 64 times more storage.
- **RQ2.** Both costs grow linearly (29 ms per cell on the client, about 0.02 ms per ciphertext on the server). Encrypting a value costs the client about 1,500 times what adding it costs the server. **The server's work is cheap only because the expensive step has moved to the user's device**, which is also where the slowest hardware is. Reading any total costs one decryption (47 ms), however many values it covers.

## 5. Validation

- **62 automated tests**, run by GitHub Actions on every push. They cover the cryptography, the encryption done before upload, a scan confirming the app never writes keys to browser storage, the server's access rules, and homomorphic sums on an in-memory database.
- **Claims audit.** Every claim in the README is mapped to named tests in `docs/claims-evidence.md`. A test fails if that document cites a test that does not exist. The audit found claims that nothing proved, including untested hardware requirements, performance figures not produced by a repeatable script, and UI behaviour without tests. They were removed or reworded, and the document records each correction.
- **Sabotage checks.** Deliberately breaking access control, and separately sending files unencrypted, made the relevant tests fail.

## 6. Relation to the 2024 project report

In the 2024 prototype, a separate encryption server encrypted files after upload and decrypted them for download, so that server handled plaintext. The report concluded that homomorphic encryption should not be used for files at rest, and recommended symmetric encryption for files with homomorphic encryption protecting the keys.

The current system follows the first recommendation: files are encrypted with AES, in the browser. It departs from the second: keys are protected by standard AES key wrapping, because nobody needs to compute on a key. Homomorphic encryption is used only for the numbers the server must add, and the 500-cell limit caps its measured cost.

## 7. Limitations and next steps

- **Integrity of results.** Outside this threat model, a malicious server could return a wrong encrypted total undetected. Verifiable computation or client-side spot checks would address this.
- **Measurements on real devices.** The benchmarks ran in Node.js on a cloud machine. The next step is to run them in browsers on mid-range phones and laptops, and to move Paillier into a Web Worker so it does not block the page.
- **Leakage.** Metadata, column headings, cell counts and approximate file sizes are visible (section 3). Padding and encrypted metadata would reduce this.
- **Scheme choice.** Paillier allows only addition, and it is not post-quantum: its security rests on factoring. Lattice-based schemes (BFV, CKKS) support more operations and resist quantum attacks, at a higher cost. Comparing them in the same workflow is a natural extension.
- **Key management and review.** There is no passphrase recovery or key rotation, and the passphrase is shared outside the app. The Paillier code has not been independently audited, so a production system should use a reviewed library. Files uploaded before encryption was added remain unencrypted.

# DandLY: Research Summary

DandLY is a web app for storing and sharing team files. Files are encrypted in the user's browser, and the server can still add up numbers in the stored data without decrypting them. Live at https://dand-ly.vercel.app; code and all measurements at https://github.com/ebenezer-code/DandLY.

## 1. Problem and research questions

Most cloud storage providers hold the keys to the files they store, so a breach or a dishonest administrator exposes everything. End-to-end encryption removes that risk, but then the server cannot compute anything on the data, not even a total. This project tests whether partially homomorphic encryption (Paillier) can restore simple server-side computation in an end-to-end encrypted store, and at what cost.

- **RQ1.** How much client-side computation does Paillier encryption add to an upload, compared with AES alone and with no encryption? Network transfer and storage latency are not measured.
- **RQ2.** How is the computational cost split between client and server, and how does it grow with the number of values?
- **RQ3.** What can the server learn from what it stores, including from the length of ciphertexts?

## 2. Related work

**Paillier (1999)** is additively homomorphic: multiplying ciphertexts adds the plaintexts. It is semantically secure under the decisional composite residuosity (DCR) assumption. **Fully homomorphic encryption** began with Gentry's bootstrapping (2009) and became more practical with BGV (2011), BFV (2012) and CKKS (2017), as implemented in libraries such as Microsoft SEAL. These schemes support arbitrary computation and are believed to resist quantum attacks, but their ciphertexts, keys and running times are far larger. **CryptDB** (Popa et al., 2011) is the closest system: an encrypted SQL database that uses Paillier for `SUM` queries against an honest-but-curious database server. It relies on a trusted proxy that holds the keys. End-to-end encrypted storage services take the opposite approach: files are opaque to the server, so it computes nothing on them.

**Where DandLY fits.** DandLY combines end-to-end encrypted file storage with CryptDB-style Paillier sums, without a trusted proxy. Keys come from a passphrase, exist only in the browser, and encryption runs in ordinary web JavaScript. The contribution is this integration and a measurement of what it costs, not new cryptography.

## 3. System and threat model

- **Keys.** An admin sets a workspace passphrase. PBKDF2-SHA256 (600,000 iterations, random salt) turns it into an AES-256 key. The browser also generates a 2048-bit Paillier key pair. The Paillier private key is encrypted with AES-256-GCM under the passphrase-derived key before it is stored on the server.
- **Upload.** The file is encrypted with AES-256-GCM. Its size and up to 500 numeric CSV cells are encrypted with Paillier. The contents and these numbers are sent only as ciphertext; metadata such as the file name and CSV headings is not encrypted (Table 1).
- **Computation.** The server multiplies ciphertexts to produce encrypted storage totals and column sums. The browser decrypts only the totals.
- **Stack.** Next.js on Vercel; Convex for the database, storage and server functions; Clerk for sign-in.

**Threat model.** The server is *honest but curious*: it may read everything it stores and receives, but it runs the protocol correctly. **The integrity of computed results is therefore out of scope**: a server that deviates from the protocol, for example by returning a wrong total, is not covered (section 8).

## 4. What the server can and cannot see

*Table 1. Information visible to the server.*

| The server **can** see | The server **cannot** see |
|---|---|
| File names, types, upload dates, uploaders; workspace membership and roles | File contents |
| Each file's size, to within 16 bytes, from the AES ciphertext length | The file sizes stored in the database (Paillier-encrypted) |
| CSV column headings, decimal places per column, number of numeric cells | The numbers in CSV files |
| PBKDF2 salt and iteration count; the Paillier public key | The passphrase, the AES key, the Paillier private key |
| The encrypted totals it computes | The values of those totals |

**Ciphertext length.** Hexadecimal drops leading zeros, so a ciphertext is shorter than 1,024 digits when it is below 16^1023. For the benchmark key, evenly spread ciphertexts would fall below that 11.40% of the time. The measured rate over 10,000 ciphertexts was 11.79%. A chi-square test on all 10,000, with lengths expected fewer than 5 times pooled into a class "1022 or shorter", gave χ² = 1.58 (2 degrees of freedom; 5% critical value 5.99). Shorter and full-length ciphertexts hid similar average values (48,155 and 50,225). This is consistent with length being independent of the value, but it is weak evidence, not a proof: 88% of ciphertexts have the full length, so only a large effect would show. The guarantee is Paillier's semantic security under DCR.

## 5. Results and answers

Averages of 10 runs, measured with `npm run benchmark` at commit `10f3c52` in Node.js 24. The machine was a GitHub Codespace (a cloud virtual machine with a 2-core Intel Xeon Platinum 8573C), not a laptop or phone, and each operation uses one core. Timings depend on the hardware: the previous run, at commit `6b6a034` on a Xeon Platinum 8370C, took 643 ms to encrypt 20 numbers (32 ms each), against 576 ms (29 ms) here. Full tables are in `docs/benchmark-results.md`.

*Table 2. Timing and storage results.*

| Measurement | Result |
|---|---|
| AES-256-GCM, encrypt a 1 MB / 10 MB file | 0.85 ms / 10 ms |
| Paillier, encrypt one number (CRT method / public key only) | 29 ms / 49 ms |
| Upload encryption of the sample CSV (157 bytes, 18 numeric cells) | 550 ms |
| Client: encrypt 2,000 / 10,000 cells (*indicative*: 3 runs / 1 run) | 58 s / 290 s |
| Server: add 100 / 500 / 2,000 / 10,000 ciphertexts | 2.0 / 11 / 40 / 210 ms |
| Client: decrypt one total | 52 ms |
| Plaintext sum of 500 numbers, for comparison | 0.033 ms |
| Storage per number: plaintext / Paillier ciphertext | 8 bytes / 512 bytes |

**Answer to RQ1.** These are computation times on the user's device, before the upload starts; network and database time are not included. AES adds almost nothing. Paillier adds about 29 ms per number, so a typical upload like the sample CSV takes 0.55 s to encrypt and a file at the 500-cell limit about 14 s. A sum through encryption costs about 440,000 times a plaintext sum, and each number takes 64 times more storage. *(Table 2, rows 1–3 and 7–8.)*

**Answer to RQ2.** The client does about 1,400 times more work per value than the server (29 ms to encrypt against about 0.02 ms to add), and both costs grow linearly. The server's work is cheap only because the expensive step has moved to the user's device, where hardware is slowest. Reading any total costs one decryption. *(Table 2, rows 2 and 4–6.)*

**Answer to RQ3.** The server learns the metadata and sizes listed in Table 1, but not file contents, CSV values, totals or keys. Ciphertext lengths were close to the rate expected by chance, so they gave no sign of leaking values, though the test can only detect a large effect. *(Table 1 and the ciphertext-length result above.)*

## 6. Validation

- **63 automated tests**, run by GitHub Actions on every push. They cover the cryptography, the encryption done before upload, the server's access rules, and homomorphic sums on an in-memory database. One test is a static scan of the source code for browser-storage APIs. It checks that keys are never written to storage in the app's own code, but it does not run the app.
- **Claims audit.** Each claim in the README cites test IDs in `docs/claims-evidence.md`. Tests fail if that document cites a test that is not declared under its exact name and group, or if its index count is wrong. Claims that nothing proved were removed or reworded, with each correction recorded. Deliberately breaking access control, and separately sending files unencrypted, made the relevant tests fail.

## 7. Relation to the 2024 project report

In the 2024 prototype, a separate encryption server handled every file in plaintext. That report recommended symmetric encryption for files and homomorphic encryption for keys. The current system keeps the first part, but in the browser. For keys, it encrypts the Paillier private key with the passphrase-derived AES key instead, because nobody needs to compute on a key.

## 8. Limitations and next steps

- **Integrity (out of scope).** A malicious server could return a wrong total undetected. Verifiable computation or client-side spot checks would address this.
- **Real devices.** Next, measure in browsers on mid-range phones and laptops, and move Paillier into a Web Worker so it does not block the page.
- **Leakage.** Metadata, column headings, cell counts and approximate file sizes are visible; padding and encrypted metadata would reduce this.
- **Scheme choice.** Paillier supports only addition and is not post-quantum. Comparing BFV or CKKS in the same workflow is a natural extension.
- **Key management and review.** There is no passphrase recovery or key rotation. The Paillier code has not been independently audited. Files uploaded before encryption was added remain unencrypted.

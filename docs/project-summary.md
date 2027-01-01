# DandLY: Project Summary

DandLY is a web app where teams store and share files. It encrypts files in the user's browser, and its server can still do simple arithmetic on the encrypted data. Live at https://dand-ly.vercel.app.

## 1. The problem

Most cloud storage services can read the files they store. The provider holds the keys, so a leaked backup, a breached database or a dishonest administrator exposes everything. End-to-end encryption fixes this, but the usual price is that the server can no longer *do* anything with the data. It cannot even count it.

DandLY aims to offer both:
- **Privacy:** the server stores only data it cannot read.
- **Useful computation:** the server can still add up numbers in the data, such as the total storage a workspace uses or the column totals of an uploaded spreadsheet, without ever seeing the numbers.

## 2. How the system works

**Stack:**
- Next.js website, hosted on Vercel
- Convex backend: database, file storage and server functions
- Clerk for sign-in and organizations
- All encryption runs in the browser, using the Web Crypto API and a Paillier implementation written for this project

**Keys.** Each workspace (a personal space or an organization) has a passphrase chosen by an admin and shared with teammates. The browser turns it into an AES-256 key using PBKDF2-SHA256 (600,000 iterations, random salt). The browser also generates a 2048-bit Paillier key pair. The Paillier private key is encrypted with the AES key before it is stored on the server. Unlocking a workspace re-derives the AES key in the browser. The keys are kept in memory and never written to browser storage.

**Uploading a file:**
1. The browser encrypts the file with **AES-256-GCM** and a fresh random IV. GCM also detects any tampering.
2. The browser encrypts the file's size with **Paillier**. For CSV files it also encrypts up to 500 numeric cells.
3. Only ciphertext is sent to the server.

**Computing on encrypted data.** Paillier is *additively homomorphic*: multiplying two ciphertexts gives an encryption of the sum of the two numbers. The server multiplies ciphertexts to produce an encrypted storage total and encrypted column totals. The browser decrypts only those totals and shows the sums and averages. Encryption is randomised, so the same number encrypts differently every time and the server cannot tell when two values are equal.

**Access control.** Every server function checks workspace membership and role. Only the uploader or an admin can trash, restore or delete a file. Only an admin can set up encryption, and only once.

## 3. What the server can and cannot see

| The server **can** see | The server **cannot** see |
|---|---|
| File names, types, upload dates and uploader names | File contents |
| Who belongs to which workspace, and their roles | The numbers inside CSV files |
| The approximate size of each encrypted file (from the storage blob) | The file sizes stored in the database (Paillier-encrypted) |
| The PBKDF2 salt and iteration count, and the Paillier public key | The passphrase, the AES key or the Paillier private key |
| Encrypted totals it computed | The values of those totals |
| Which files are favorites or in the trash | |

## 4. Test results

**Automated tests: 60, all passing.** They run in GitHub Actions on every push, along with type checking and linting.

- **Cryptography (25 tests):**
  - Paillier round trips, including negative numbers
  - Randomised encryption
  - Homomorphic addition using only the public key
  - 2048-bit keys
  - Miller–Rabin primality testing, including Carmichael numbers
  - AES round trips, tamper detection and fresh 96-bit IVs
  - Non-extractable keys
  - Wrong-passphrase rejection
  - A random salt for each workspace
- **Upload encryption (4 tests):** these use the real sample CSV. The uploaded bytes contain no readable text. The encrypted size decrypts correctly. The encrypted CSV cells, added homomorphically, give the expected totals (Price 64.84, Quantity 42, Revenue 243.57).
- **Key storage (1 test):** scans the source code to confirm the app never uses local storage, session storage, IndexedDB or cookies.
- **Server rules (16 tests, in-memory Convex database):**
  - Role-based permissions
  - Outsiders see nothing
  - Uploads are refused until encryption is set up
  - The server refuses to receive a passphrase or an unencrypted private key
  - Encrypted totals are correct
  - The 500-cell limit is enforced
  - Permanent deletion removes every related record
- **CSV handling (14 tests).**

Two deliberate sabotage checks showed that the tests catch real faults:
- Allowing every user to manage any file made the role test fail.
- Uploading files unencrypted made the upload test fail.

Every claim in the README is mapped to its test in `docs/claims-evidence.md`.

**Performance.** Averages of 10 runs on a 2-core Intel Xeon, with full results in `docs/benchmark-results.md`:

| Operation | Average |
|---|---|
| AES-encrypt a 1 MB file / a 10 MB file | 0.8 ms / 11 ms |
| Unlock a workspace (PBKDF2) | 119 ms |
| Generate a Paillier key pair (once) | 400 ms |
| Paillier-encrypt one number (CRT method) | 29 ms |
| Server adds 500 encrypted numbers | 15 ms |
| Decrypt one total | 51 ms |
| Encrypt 100 numbers, add, decrypt | 3.0 s |

AES costs almost nothing. Paillier encryption is the bottleneck, at about 29 ms per number, which is why only the first 500 CSV cells are encrypted for analysis. The server's share of the work is cheap.

## 5. What is still missing

- **Metadata is visible.** File names, types, dates and uploaders are not encrypted.
- **Passphrase management.** A lost passphrase cannot be recovered. The passphrase cannot be changed and keys cannot be rotated. Teammates receive the passphrase outside the app, and removing a member does not revoke what they already know.
- **Only addition.** Paillier supports sums and averages but not multiplication, comparison or search on encrypted data. Encrypting more than 500 cells per CSV would need a faster scheme or background processing.
- **Totals are not verified.** A dishonest server could return a wrong encrypted total, and the browser cannot detect it.
- **Trust in the website code.** As with all browser-based encryption, users trust the JavaScript the site serves. A compromised host could serve code that leaks the passphrase.
- **No independent review.** The Paillier code was written for this project and has not been audited. A production system should use a reviewed library.
- **Testing gaps.** There are no automated browser tests. Interface behaviour (the Lock button, the sign-in redirect, upload progress) is shown by screenshots and manual checks only. Benchmarks ran in Node.js; browser times depend on the device.
- **Older files.** Files uploaded before encryption was added remain unencrypted.

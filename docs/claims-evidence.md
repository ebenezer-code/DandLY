# README claims and the evidence for them

Every security or behaviour claim in the [README](../README.md) is listed below with the tests that check it. Tests are cited by an ID such as **P10**. The [test index](#test-index) at the end maps each ID to its file and its exact name in the code, so you can search for it. To run one test:

```bash
cd my-app
npx vitest run lib/crypto/paillier.test.ts -t "adds encrypted values without decrypting them"
```

All 63 tests run with `npm test`, and GitHub Actions runs them on every push. Three of them (`my-app/lib/claims-evidence.test.ts`) check this document. They fail if the index has a different number of rows from the count it states, if a test it names is not declared under that exact name in the named `describe` block, or if a claim cites an ID that is not in the index.

## Encryption

| README claim | Proven by |
|---|---|
| New files are AES-encrypted in the browser before upload; the server stores only the encrypted contents (metadata such as file names is not encrypted) | U01; S06 (the server refuses uploads without encryption details) |
| The server can add encrypted numbers without decrypting them | P10, P12, S13, S14 |
| Only people with the passphrase can read results; a wrong passphrase is rejected | W07, W08 |
| PBKDF2-SHA256 with 600,000 iterations and a random salt | W06 (checks 600,000), W09, S05 |
| The server stores the salt, the public key, and an AES-encrypted private key and key check, and nothing that reveals the passphrase or private key | W06 |
| The passphrase and the AES key never leave the browser | S04, W03 |
| Unlocked keys are held in memory only; the app never writes to browser storage | K01. This is a **static check**: it scans the source code of the app, components, library and backend for browser-storage APIs (local storage, session storage, IndexedDB, cookies, Cache API). It does not run the app, so it would miss storage reached through a third-party library or code built at runtime |
| AES-256-GCM with a fresh random 96-bit IV; tampering makes decryption fail | W02 (also checks 12 bytes), W04, W03 (checks AES-GCM, 256 bits) |
| Paillier with 2048-bit keys built from two primes | P05 |
| Primes are checked with Miller–Rabin | P03, P04 |
| Encryption, decryption and addition follow the Paillier formulas | P06, P07, P10, P11 |
| The same number encrypts differently each time | P08 |
| CRT speeds up encryption and gives normal ciphertexts | P09. Speed-up: [benchmark](benchmark-results.md) (CRT against public-key-only rows) |
| Negative numbers and decimals are stored exactly | P07, C03, C04 |
| Storage used is totalled from Paillier-encrypted file sizes | U02, S13 |
| CSV numbers are Paillier-encrypted and summed by the server | U03, S14 |
| Only the first 500 numeric cells of a CSV are Paillier-encrypted; the whole file is always AES-encrypted | C07, S15; U01 (decrypts the whole file) |
| The sample CSV's totals are Price 64.84, Quantity 42, Revenue 243.57 | C06; U03 (the same totals after real encryption and homomorphic addition) |
| Performance figures | [benchmark-results.md](benchmark-results.md), produced by `npm run benchmark` (timed runs, results checked for correctness) |
| Paillier ciphertext lengths are consistent with being independent of the value | [benchmark-results.md](benchmark-results.md), section "Storage overhead and ciphertext length": measured share of shorter ciphertexts compared with the expected share 16^L / n² for the same key. This is a measurement from 10,000 samples under one key, not a unit test or a proof. The guarantee itself is Paillier's semantic security under the decisional composite residuosity assumption (Paillier, 1999) |

## Access control

| README claim | Proven by |
|---|---|
| Only the uploader or an organization admin can trash, restore or delete a file; other members can view | S09 |
| Files go to the trash and can be restored or deleted forever | S10, S11 |
| Only an admin can set up encryption, once | S01, S02 |
| A user's personal space is their own | S03 |
| The server returns a workspace's files, keys and totals only to its members | S07, S08, S16 |
| Favorites are per person | S12 |

## Design choice: where homomorphic encryption is used, and how this differs from the 2024 report

The 2024 project report (Chapter 5.1.2) concluded: *"This study does not recommend the use of homomorphic encryption for file storage systems using the data at rest state. The study recommends the use of symmetric encryption algorithm for file encryption and homomorphic encryption for securing keys created by the symmetric algorithm."*

The current design agrees with half of that and departs from the other half:

| | 2024 recommendation | Current design | Reason | Evidence |
|---|---|---|---|---|
| File contents | Symmetric encryption | AES-256-GCM in the browser | Agrees. Paillier encrypts one number at a time and costs milliseconds per number, so it cannot encrypt whole files | U01; benchmark: AES and Paillier tables |
| Protecting keys | Homomorphic encryption | The Paillier private key and a key-check value are encrypted with AES-256-GCM, using the AES key derived from the passphrase by PBKDF2 | Departs. Nobody needs to compute on a key, so a homomorphic scheme would add cost and no benefit | W06, W07 |
| Numbers stored at rest | Not recommended | Paillier, for file sizes and up to 500 CSV cells per file | Departs. This is data at rest, but it is the data the server must compute on (storage totals, column sums). Homomorphic encryption is kept to that data, and the 500-cell limit caps its cost | U02, U03, S13, S14, S15; benchmark: scaling table |

So the change is narrower than it first looks. Homomorphic encryption is not used to store files; it is used only for the numbers a server must add up without seeing them.

## Claims shown by screenshots, not automated tests

These claims describe what the interface looks like. There are no browser tests yet, so the screenshots in `docs/screenshots/` are the evidence.

| README claim | Screenshot |
|---|---|
| Landing page sections and wording | `landing-hero.png`, `landing-features.png`, `landing-security.png` |
| Sign-in pop-up | `sign-in.png` |
| Dashboard layout, "End-to-end encrypted" and "Not encrypted" badges, storage used in the sidebar | `dashboard-unlocked.png` |
| Set-up banner and dialog, locked workspace banner | `encryption-banner.png`, `encryption-setup.png`, `workspace-locked.png` |
| Encrypted column totals dialog, showing ciphertexts | `csv-column-totals.png` |

## Claims removed or reworded after this audit

This audit found claims in the earlier README that nothing proved, or that were wrong. They were corrected rather than left in place. The table records each change.

| Old wording | Why it changed | New wording |
|---|---|---|
| Hardware (Core i3, 8 GB RAM) and OS list (Windows 10, Fedora 9.0, CentOS 7…) | Never tested on these | The environments the app was actually built, tested and benchmarked on |
| "Distributed… enhances the ability to handle higher loads and improve performance"; "very secure access control system" | No load test exists | What the system does: Clerk for sign-in, role checks in every Convex function, hosted on Vercel and Convex |
| "Every file" is encrypted; the server "only ever" stores ciphertext | Older files are not encrypted (listed under Limitations) | "Every new file"; "stores only the encrypted contents", with unencrypted metadata listed under Limitations |
| Keys are forgotten "when the user signs out, or clicks Lock" | No test covers sign-out or Lock | Keys are held in memory only, and the source code contains no browser-storage calls, so they are gone on reload (K01, a static check) |
| "Image previews and downloads are decrypted in the browser" | No browser test | "The server has no key, so previews and downloads can only be decrypted in the browser" (follows from W03, W06, S04) |
| Visitors who are not signed in "are redirected to the landing page" | No automated test of the redirect | The server returns data only to members of the workspace (S07, S08, S16) |
| Performance: keys "about 1 second", encrypt "about 35 ms", decrypt "about 60 ms" | Not measured by a repeatable script | The averages from `npm run benchmark` |

## Test index

| ID | File | Group (`describe`) | Exact test name in the code |
|---|---|---|---|
| P01 | `my-app/lib/crypto/paillier.test.ts` | number theory helpers | `computes modular exponentiation` |
| P02 | `my-app/lib/crypto/paillier.test.ts` | number theory helpers | `computes modular inverses` |
| P03 | `my-app/lib/crypto/paillier.test.ts` | Miller–Rabin primality test | `accepts primes, including large known primes` |
| P04 | `my-app/lib/crypto/paillier.test.ts` | Miller–Rabin primality test | `rejects composites, including Carmichael numbers that fool simpler tests` |
| P05 | `my-app/lib/crypto/paillier.test.ts` | Paillier key generation | `produces a 2048-bit modulus from two distinct primes` |
| P06 | `my-app/lib/crypto/paillier.test.ts` | Paillier encryption | `round-trips %s` |
| P07 | `my-app/lib/crypto/paillier.test.ts` | Paillier encryption | `round-trips negative numbers` |
| P08 | `my-app/lib/crypto/paillier.test.ts` | Paillier encryption | `is probabilistic: the same value encrypts differently each time` |
| P09 | `my-app/lib/crypto/paillier.test.ts` | Paillier encryption | `fast (CRT) encryption produces ciphertexts the normal decryption accepts` |
| P10 | `my-app/lib/crypto/paillier.test.ts` | homomorphic addition | `adds encrypted values without decrypting them` |
| P11 | `my-app/lib/crypto/paillier.test.ts` | homomorphic addition | `returns an encryption of zero for an empty list` |
| P12 | `my-app/lib/crypto/paillier.test.ts` | homomorphic addition | `only needs the public key on the server side` |
| W01 | `my-app/lib/crypto/workspace-keys.test.ts` | AES-256-GCM | `round-trips bytes and hides the plaintext` |
| W02 | `my-app/lib/crypto/workspace-keys.test.ts` | AES-256-GCM | `uses a fresh IV for every encryption` |
| W03 | `my-app/lib/crypto/workspace-keys.test.ts` | AES-256-GCM | `derives keys that cannot be exported from the browser` |
| W04 | `my-app/lib/crypto/workspace-keys.test.ts` | AES-256-GCM | `detects tampering` |
| W05 | `my-app/lib/crypto/workspace-keys.test.ts` | AES-256-GCM | `round-trips base64` |
| W06 | `my-app/lib/crypto/workspace-keys.test.ts` | workspace keys | `stores nothing that reveals the passphrase or private key` |
| W07 | `my-app/lib/crypto/workspace-keys.test.ts` | workspace keys | `unlocks with the right passphrase and recovers working keys` |
| W08 | `my-app/lib/crypto/workspace-keys.test.ts` | workspace keys | `rejects a wrong passphrase` |
| W09 | `my-app/lib/crypto/workspace-keys.test.ts` | workspace keys | `gives every workspace its own random salt and keys` |
| U01 | `my-app/lib/crypto/upload.test.ts` | encrypting a file for upload | `sends only ciphertext: the file bytes are unreadable and decrypt back exactly` |
| U02 | `my-app/lib/crypto/upload.test.ts` | encrypting a file for upload | `Paillier-encrypts the file size` |
| U03 | `my-app/lib/crypto/upload.test.ts` | encrypting a file for upload | `Paillier-encrypts every CSV number, and the homomorphic sums give the README's totals` |
| U04 | `my-app/lib/crypto/upload.test.ts` | encrypting a file for upload | `does not create encrypted columns for files that are not CSVs` |
| K01 | `my-app/lib/crypto/key-storage.test.ts` | key storage | `finds no browser-storage calls in the source code (static check), so unlocked keys live in memory only` |
| C01 | `my-app/lib/csv.test.ts` | parseCsv | `handles quoted fields, escaped quotes, commas and CRLF` |
| C02 | `my-app/lib/csv.test.ts` | parseCsv | `skips blank lines` |
| C03 | `my-app/lib/csv.test.ts` | fixed-point conversion | `converts %s with %i decimals` |
| C04 | `my-app/lib/csv.test.ts` | fixed-point conversion | `formats %s with %i decimals` |
| C05 | `my-app/lib/csv.test.ts` | extractNumericColumns | `finds numeric columns and skips text and empty cells` |
| C06 | `my-app/lib/csv.test.ts` | extractNumericColumns | `matches the totals of the sample CSV in docs/sample-data` |
| C07 | `my-app/lib/csv.test.ts` | extractNumericColumns | `stops at 500 cells, using whole rows` |
| C08 | `my-app/lib/csv.test.ts` | extractNumericColumns | `returns nothing for a CSV without numeric columns` |
| S01 | `my-app/convex/files.test.ts` | workspace encryption setup | `lets an admin set up encryption once` |
| S02 | `my-app/convex/files.test.ts` | workspace encryption setup | `does not let a member set up encryption` |
| S03 | `my-app/convex/files.test.ts` | workspace encryption setup | `treats a user's personal space as their own, with admin rights` |
| S04 | `my-app/convex/files.test.ts` | workspace encryption setup | `refuses to receive a passphrase or an unencrypted private key` |
| S05 | `my-app/convex/files.test.ts` | workspace encryption setup | `rejects weak key derivation settings` |
| S06 | `my-app/convex/files.test.ts` | uploads | `are refused until the workspace has encryption set up` |
| S07 | `my-app/convex/files.test.ts` | uploads | `are refused for people outside the workspace` |
| S08 | `my-app/convex/files.test.ts` | uploads | `hide the workspace's files from outsiders` |
| S09 | `my-app/convex/files.test.ts` | role-based file management | `lets the uploader and admins manage a file, but not other members` |
| S10 | `my-app/convex/files.test.ts` | role-based file management | `moves files to the trash and restores them` |
| S11 | `my-app/convex/files.test.ts` | role-based file management | `deletes a file forever along with its stored bytes, favorites and encrypted columns` |
| S12 | `my-app/convex/files.test.ts` | favorites | `are per person and toggle on and off` |
| S13 | `my-app/convex/files.test.ts` | homomorphic computation on the server | `totals encrypted file sizes without decrypting them` |
| S14 | `my-app/convex/files.test.ts` | homomorphic computation on the server | `sums encrypted CSV columns, across storage chunks` |
| S15 | `my-app/convex/files.test.ts` | homomorphic computation on the server | `refuses more than 500 encrypted cells per file` |
| S16 | `my-app/convex/files.test.ts` | homomorphic computation on the server | `returns nothing to outsiders` |

The index lists 50 tests. `my-app/lib/claims-evidence.test.ts` checks this file on every test run. The number of rows must match that count. Each test must be declared under its exact name (as `it("…"`, `test("…"` or after `it.each`) inside the named `describe` block of the named file. Every ID cited above the index must be in the index. The reverse is not required: some indexed tests are not cited by any claim.

P06, C03 and C04 are `it.each` tests. The name in the code contains `%s` or `%i`, which Vitest fills in for each case (P06 runs for 0, 1, 42, 1,048,576 and 123,456,789,012,345). To run them, use part of the name: `-t "round-trips"`, `-t "converts"` or `-t "formats"`.

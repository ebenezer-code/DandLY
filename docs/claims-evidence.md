# README claims and the evidence for them

Every security or behaviour claim in the [README](../README.md) is listed here with the check that proves it. Run the tests with `npm test` in `my-app` (60 tests); GitHub Actions runs them on every push.

Test files:
- **P**: `my-app/lib/crypto/paillier.test.ts`
- **W**: `my-app/lib/crypto/workspace-keys.test.ts` (AES and workspace keys)
- **U**: `my-app/lib/crypto/upload.test.ts` (encryption before upload)
- **S**: `my-app/lib/crypto/key-storage.test.ts` (browser storage)
- **C**: `my-app/lib/csv.test.ts`
- **X**: `my-app/convex/files.test.ts` (server rules, with an in-memory Convex database)

## Encryption

| README claim | Proven by |
|---|---|
| New files are AES-encrypted in the browser before upload; the server stores only ciphertext | U: "sends only ciphertext: the file bytes are unreadable and decrypt back exactly". X: "are refused until the workspace has encryption set up" (the server rejects uploads without encryption details) |
| The server can add encrypted numbers without decrypting them | P: "adds encrypted values without decrypting them", "only needs the public key on the server side". X: "totals encrypted file sizes without decrypting them", "sums encrypted CSV columns, across storage chunks" |
| Only people with the passphrase can read results; a wrong passphrase is rejected | W: "unlocks with the right passphrase and recovers working keys", "rejects a wrong passphrase" |
| PBKDF2-SHA256 with 600,000 iterations and a random salt | W: "stores nothing that reveals the passphrase or private key" (checks 600,000), "gives every workspace its own random salt and keys". X: "rejects weak key derivation settings" |
| The server stores the salt, the public key, and an AES-encrypted private key and key check, and nothing that reveals the passphrase or private key | W: "stores nothing that reveals the passphrase or private key" |
| The passphrase and the AES key never leave the browser | X: "refuses to receive a passphrase or an unencrypted private key". W: "derives keys that cannot be exported from the browser" |
| Unlocked keys are held in memory only and the app never writes to browser storage | S: "never writes anything to browser storage, so unlocked keys live in memory only" (scans all app, component, library and backend code) |
| AES-256-GCM with a fresh random 96-bit IV; tampering makes decryption fail | W: "uses a fresh IV for every encryption" (also checks 12 bytes), "detects tampering", "derives keys that cannot be exported from the browser" (checks AES-GCM, 256 bits) |
| Paillier with 2048-bit keys built from two primes | P: "produces a 2048-bit modulus from two distinct primes" |
| Primes are checked with Miller–Rabin | P: "accepts primes…", "rejects composites, including Carmichael numbers…" |
| Encryption, decryption and addition follow the Paillier formulas | P: every test in "Paillier encryption" and "homomorphic addition" |
| The same number encrypts differently each time | P: "is probabilistic: the same value encrypts differently each time" |
| CRT speeds up encryption and gives normal ciphertexts | P: "fast (CRT) encryption produces ciphertexts the normal decryption accepts". Speed-up: [benchmark](benchmark-results.md) (29 ms vs 50 ms per number) |
| Negative numbers and decimals are stored exactly | P: "round-trips negative numbers". C: all "fixed-point conversion" tests |
| Storage used is totalled from Paillier-encrypted file sizes | U: "Paillier-encrypts the file size". X: "totals encrypted file sizes without decrypting them" |
| CSV numbers are Paillier-encrypted and summed by the server | U: "Paillier-encrypts every CSV number, and the homomorphic sums give the README's totals". X: "sums encrypted CSV columns, across storage chunks" |
| Only the first 500 numeric cells of a CSV are Paillier-encrypted; the whole file is always AES-encrypted | C: "stops at 500 cells, using whole rows". X: "refuses more than 500 encrypted cells per file". U: the first test decrypts the whole file |
| The sample CSV's totals are Price 64.84, Quantity 42, Revenue 243.57 | C: "matches the totals of the sample CSV in docs/sample-data". U: the same totals after real Paillier encryption and homomorphic addition |
| Performance figures | [benchmark-results.md](benchmark-results.md), produced by `npm run benchmark` (10 runs each, results checked for correctness) |

## Access control

| README claim | Proven by |
|---|---|
| Only the uploader or an organization admin can trash, restore or delete a file; other members can view | X: "lets the uploader and admins manage a file, but not other members" |
| Files go to the trash and can be restored or deleted forever | X: "moves files to the trash and restores them", "deletes a file forever along with its stored bytes, favorites and encrypted columns" |
| Only an admin can set up encryption, once | X: "lets an admin set up encryption once", "does not let a member set up encryption" |
| A user's personal space is their own | X: "treats a user's personal space as their own, with admin rights" |
| The server returns a workspace's files, keys and totals only to its members | X: "hide the workspace's files from outsiders", "are refused for people outside the workspace", "returns nothing to outsiders" |
| Favorites are per person | X: "are per person and toggle on and off" |

## Claims shown by screenshots, not automated tests

These describe what the interface looks like. There are no browser tests yet, so the screenshots in `docs/screenshots/` are the evidence.

| README claim | Screenshot |
|---|---|
| Landing page sections and wording | `landing-hero.png`, `landing-features.png`, `landing-security.png` |
| Sign-in pop-up | `sign-in.png` |
| Dashboard layout, "End-to-end encrypted" and "Not encrypted" badges, storage used in the sidebar | `dashboard-unlocked.png` |
| Set-up banner and dialog, locked workspace banner | `encryption-banner.png`, `encryption-setup.png`, `workspace-locked.png` |
| Encrypted column totals dialog, showing ciphertexts | `csv-column-totals.png` |

## Claims removed or reworded

| Old wording | Why it changed | New wording |
|---|---|---|
| Hardware (Core i3, 8 GB RAM) and OS list (Windows 10, Fedora 9.0, CentOS 7…) | Never tested on these | The environments the app was actually built, tested and benchmarked on |
| "Distributed… enhances the ability to handle higher loads and improve performance"; "very secure access control system" | No load test exists | What the system does: Clerk for sign-in, role checks in every Convex function, hosted on Vercel and Convex |
| Files "every file", server "only ever" stores ciphertext | Older files are not encrypted (listed under Limitations) | "every new file", "stores only ciphertext" |
| Keys are forgotten "when the user signs out, or clicks Lock" | No test covers the sign-out or Lock behaviour | Keys are held in memory only and never written to browser storage, so they are gone on reload (tested) |
| "Image previews and downloads are decrypted in the browser" | No browser test | "The server has no key, so previews and downloads can only be decrypted in the browser" (follows from the key tests) |
| Visitors who are not signed in "are redirected to the landing page" | No automated test of the redirect | The server returns data only to members of the workspace (tested) |
| Performance: keys "about 1 second", encrypt "about 35 ms", decrypt "about 60 ms" | Not measured by a repeatable script | The averages from `npm run benchmark` |

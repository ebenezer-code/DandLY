# DandLY
DandLY is a file storage system for teams, built with Next.js, Tailwind CSS, Convex (backend) and Clerk (sign-in and user management). Files are encrypted in the browser, and a partially homomorphic encryption (PHE) scheme lets the server add up encrypted numbers without decrypting them.

- **Live site:** https://dand-ly.vercel.app
- **Research summary (2 pages):** [docs/project-summary.pdf](docs/project-summary.pdf): research questions, related work, threat model, results and limitations
- **Evidence:** [docs/claims-evidence.md](docs/claims-evidence.md) links each claim below to the tests that check it; [docs/benchmark-results.md](docs/benchmark-results.md) has the full measurements

## Software Development Life Cycle
The methodology for this project is a combination of Agile and waterfall. Agile in the development of the web portion of the system because of flexibility and waterfall for the development of the encryption module because of rigidity.
![image](https://github.com/user-attachments/assets/564ed399-b1b3-4bc7-89f2-99450a0e946e)

## System Requirements
DandLY runs in a modern web browser (it needs the Web Crypto API and JavaScript `BigInt`). To develop or run it yourself you need Node.js 20.9 or later.

It has been built and tested on:
•	Ubuntu Linux in GitHub Actions (Node.js 22), where every push is typechecked, linted and tested
•	a GitHub Codespace with a 2-core Intel Xeon Platinum 8573C and Node.js 24, where the [benchmarks](docs/benchmark-results.md) were measured

## System Architecture
This project uses a monolithic application structure, in which all parts of the app are written and deployed together - frontend, backend + database. Separate modules are where each of the functionalities is carried out within this monolithic structure. Frontend is built on Next.js and produces an orchestrated user interface. Back-end uses Convex that takes care of the application logic as well as putting interactions with database. Clerk handles sign-in and organization membership, and the Convex functions check that membership and the user's role before every read or change. The website is hosted on Vercel and the backend on Convex, so the code lives in one repository but runs on two hosted services.
![image](https://github.com/user-attachments/assets/aceb38d3-7830-42fb-9274-968ddc6976e2)

## Security Design: End-to-End Encryption and the PHE Scheme
DandLY combines two kinds of encryption:

- **AES-256-GCM** protects the contents of every new file. Files are encrypted in the user's browser before upload, so the server stores only the encrypted contents. Metadata such as file names is not encrypted (see Limitations).
- **Paillier partially homomorphic encryption (PHE)** protects numbers the server needs to calculate with. The server can add encrypted numbers together without decrypting them, and only users with the workspace passphrase can read the result.

AES is used for the files themselves because Paillier works on numbers, not files, and is far too slow for bulk data. Paillier is used where the server must compute on data it is not allowed to see.

### Threat model
The design assumes the server and database can be read by an attacker (for example, through a leaked backup or a malicious administrator). Under that assumption, the attacker must not be able to read:
- the contents of any uploaded file,
- the numeric values inside uploaded CSV files,
- the workspace passphrase or any decryption key.

The server is assumed to be *honest but curious*: it may read everything it stores and everything sent to it, but it runs the code as written and returns correct results. A server that deliberately returned a wrong encrypted total would not be detected (see Limitations).

Authentication (Clerk) and role-based access control (Convex) still decide *who may* upload, view and delete files. Encryption adds protection for the data *itself*, even if those controls are bypassed.

### Keys and the workspace passphrase
Every workspace (a personal account or an organization) has its own keys. An admin creates them by choosing a **workspace passphrase**, which teammates need in order to open files.

```
passphrase ──PBKDF2-SHA256 (600,000 iterations, random salt)──▶ AES-256 key
                                                                  │
                         ┌────────────────────────────────────────┼──────────────────────────┐
                         ▼                                        ▼                          ▼
              encrypts every file                encrypts the Paillier private key   encrypts a "key check" value
              (AES-256-GCM)                      (so it can be stored on the server)  (to detect a wrong passphrase)
```

What the server stores:

| Stored on the server | Readable by the server? |
|---|---|
| File names, types, upload dates, uploaders; CSV column headings | Yes (see Limitations) |
| PBKDF2 salt and iteration count | Yes (not secret) |
| Paillier **public** key *n* | Yes (public by design) |
| Paillier **private** key (*p*, *q*), AES-encrypted | No |
| Key-check value, AES-encrypted | No |
| File contents, AES-encrypted | No |
| File sizes and CSV values, Paillier-encrypted | No |

The passphrase and the AES key never leave the browser: the server refuses any request that tries to send a passphrase or an unencrypted private key, and the AES key is created as non-extractable, so even the page's own code cannot export it. When a user unlocks a workspace, the browser derives the AES key, decrypts the key-check value to confirm the passphrase is correct, and decrypts the Paillier private key. Unlocked keys are held **in memory only**. The app's source code contains no calls to browser storage (local storage, session storage, IndexedDB or cookies), so the keys are gone when the page is reloaded. A static check of the source code enforces this.

### File encryption (AES-256-GCM)
Each file is encrypted with the workspace AES key and a fresh random 96-bit IV (nonce), using the browser's built-in Web Crypto API. GCM is an *authenticated* mode: if a single bit of the stored file is changed, decryption fails instead of returning corrupted data. The server has no key, so image previews and downloads can only be decrypted in the browser.

### The PHE scheme (Paillier)
Paillier encryption is **additively homomorphic**: multiplying two ciphertexts produces a ciphertext of the *sum* of the two plaintexts. DandLY's implementation is written from scratch using JavaScript `BigInt`, with 2048-bit keys.

| Step | Formula |
|---|---|
| Key generation | Pick two random 1024-bit primes $p, q$. Public key $n = pq$, with $g = n + 1$. Private key $\lambda = \text{lcm}(p-1, q-1)$, $\mu = \lambda^{-1} \bmod n$ |
| Encryption of $m$ | $c = g^{m} \cdot r^{n} \bmod n^2$, with a fresh random $r$ each time |
| Homomorphic addition | $E(m_1) \cdot E(m_2) \bmod n^2 = E(m_1 + m_2)$ |
| Decryption | $m = L(c^{\lambda} \bmod n^2) \cdot \mu \bmod n$, where $L(x) = \frac{x - 1}{n}$ |

Because $r$ is random, encrypting the same number twice gives different ciphertexts, so the server cannot tell when two values are equal. Primes are generated with a Miller–Rabin test (40 rounds). Negative numbers are stored as $n - |m|$, and decimals are stored as exact whole numbers (for example, 12.50 is stored as 1250 with 2 decimal places) so no rounding errors occur.

DandLY uses the PHE scheme for two features:

1. **Storage used.** When a file is uploaded, its size in bytes is Paillier-encrypted. The server multiplies the encrypted sizes of all the workspace's files to produce an encrypted total, which the browser decrypts and shows in the dashboard sidebar.
2. **Encrypted CSV column totals.** When a CSV file is uploaded, every number in its numeric columns is Paillier-encrypted. The server computes the encrypted sum of each column, and the browser decrypts the sums and calculates the averages. The **Encrypted column totals** dialog also shows the ciphertexts the server actually worked with.

### Upload and analysis flow
```mermaid
sequenceDiagram
    participant B as Browser (holds keys)
    participant S as Convex server (no keys)
    B->>B: Encrypt file bytes with AES-256-GCM
    B->>B: Paillier-encrypt the file size and each CSV number
    B->>S: Upload ciphertext + encrypted numbers
    Note over S: Stores data it cannot read
    B->>S: Request column totals / storage used
    S->>S: Multiply ciphertexts (homomorphic addition)
    S->>B: Encrypted totals
    B->>B: Decrypt totals with the Paillier private key
```

### Performance
Averages of 10 runs with 2048-bit Paillier keys, measured by `npm run benchmark` at commit `10f3c52`. The machine was a GitHub Codespace (a cloud virtual machine with a 2-core Intel Xeon) running Node.js 24, not a laptop or phone. Each operation runs on one CPU core, so a phone or older laptop will be slower, especially for Paillier. Full results, including fastest and slowest runs, a plaintext baseline, scaling to 10,000 cells and storage overhead, are in [docs/benchmark-results.md](docs/benchmark-results.md).

| Operation | Average time |
|---|---|
| Unlocking a workspace (PBKDF2, 600,000 iterations) | 100 ms |
| Generating a Paillier key pair (once per workspace) | 410 ms (varied from 220 ms to 630 ms) |
| AES-encrypting a 1 MB file | 0.85 ms |
| AES-encrypting a 10 MB file | 10 ms |
| Paillier-encrypting one number (CRT method) | 29 ms |
| Paillier-encrypting one number (public key only) | 49 ms |
| Encrypting the sample CSV for upload (157 bytes, 18 numeric cells) | 550 ms |
| Paillier-encrypting 500 cells, the per-file limit (estimated from the per-number cost) | 14 s |
| Server adding 500 encrypted numbers | 11 ms |
| Decrypting one total | 52 ms |
| Plaintext sum of the same 500 numbers, for comparison | 0.033 ms |

The server's additions are cheap only because the expensive step, Paillier encryption, happens on the user's device. Each encrypted number takes 512 bytes, against 8 bytes for the plain number.

Encryption uses the Chinese Remainder Theorem with the private primes to speed up the expensive $r^n \bmod n^2$ step. Even so, to keep uploads quick, only the **first 500 numeric cells** of a CSV are Paillier-encrypted for analysis. The whole file is always AES-encrypted.

### Limitations
- **Metadata is not encrypted.** File names (needed for search), file types, upload dates and uploader names are visible to the server. For CSV files, so are the column headings, the number of decimal places in each column, and how many numeric cells were encrypted.
- **Encrypted totals are not verified.** The browser trusts the server to multiply the right ciphertexts. A dishonest server could return a wrong total, and the browser cannot detect it.
- **Paillier is not post-quantum.** Its security rests on factoring the 2048-bit modulus, which a large quantum computer could do. AES-256 is not affected in the same way.
- **File sizes are only partly hidden.** The database never sees a file's size in plaintext, but the storage service can estimate it from the size of the encrypted file. The Paillier-encrypted sizes demonstrate homomorphic addition; the CSV values are the data that stays fully hidden.
- **A lost passphrase cannot be recovered.** No one, including the developers, can decrypt the files without it. There is currently no way to change the passphrase or rotate keys.
- **The passphrase is shared outside the app.** Team members must receive it directly from an admin.
- **Older files are not encrypted.** Files uploaded before encryption was introduced remain readable by the server and are labelled "Not encrypted" in the dashboard.

### Where the code lives
| File | Purpose |
|---|---|
| `my-app/lib/crypto/paillier.ts` | Paillier key generation, encryption, decryption and homomorphic addition |
| `my-app/lib/crypto/aes.ts` | AES-256-GCM encryption and PBKDF2 key derivation |
| `my-app/lib/crypto/workspace-keys.ts` | Creating and unlocking a workspace's keys |
| `my-app/lib/crypto/upload.ts` | Encrypting a file, its size and its CSV numbers before upload |
| `my-app/scripts/benchmark.ts` | Timing the AES and Paillier operations |
| `my-app/lib/csv.ts` | CSV parsing and conversion of numbers to exact whole numbers |
| `my-app/convex/encryption.ts` | Server-side homomorphic sums for storage and CSV columns |
| `my-app/app/dashboard/encryption-provider.tsx` | Holds unlocked keys in browser memory |

## Implementation Results
### The User Interface
The user interface is built with Next.js, Tailwind CSS, shadcn/ui components and Lucide icons, using an indigo colour theme. It is divided into the following parts:
•	Landing Page
•	Sign-in and Registration
•	Dashboard (All files, Favorites and Trash)
•	Encryption setup and unlock
•	Encrypted CSV analysis

#### Landing Page
The landing page (`/`) introduces DandLY as end-to-end encrypted file storage. It contains:
•	**Hero section** with the headline "Your team's files, encrypted before they leave your device", sign-up buttons and an illustrated preview of the dashboard.
•	**Features** covering end-to-end encryption, computing on encrypted data, teams, role-based access, favorites, and trash and restore.
•	**Security section** explaining the workspace passphrase, AES-256-GCM file encryption and the Paillier scheme, with an illustration of what the server sees: encrypted CSV values, their encrypted sum, and the total, which only a browser with the workspace passphrase can decrypt.
•	**How it works** in three steps: create an account, set a workspace passphrase, and upload.
•	**Call to action and footer.**

The header stays at the top while scrolling and links to each section. Signed-in users see an "Open dashboard" button instead of the sign-in buttons.
![Landing page hero](docs/screenshots/landing-hero.png)
![Landing page features](docs/screenshots/landing-features.png)
![Landing page security section](docs/screenshots/landing-security.png)

#### Sign-in and Registration
Sign-in and registration are provided by Clerk as pop-up dialogs, opened from the header or the landing page buttons. After signing in, users are taken straight to their files. The server returns a workspace's files, keys and totals only to signed-in members of that workspace.
![Sign-in dialog](docs/screenshots/sign-in.png)

#### Dashboard
The dashboard (`/dashboard/files`) is where users manage their files. On the left, a sidebar shows:
•	the current **workspace**: the user's personal space, or an organization selected with the switcher in the header,
•	links to **All files**, **Favorites** and **Trash**,
•	the workspace's **encryption status**, a **Lock** button, and the **storage used**, which the server totals using Paillier encryption and only the browser can decrypt.

The main area lists the files as cards in a grid that adjusts from one to four columns depending on screen size, with a search box that filters by name. Each file card shows:
•	a preview: a decrypted thumbnail for images, or a coloured icon for PDF, CSV and Word files,
•	the file name, type and upload date,
•	an "End-to-end encrypted" badge, or "Not encrypted" for files uploaded before encryption was introduced,
•	the uploader's name and profile picture,
•	a menu with Download, Add to favorites, Move to trash, and (for CSV files) Encrypted column totals.

Deleted files move to the **Trash**, where they can be restored or deleted forever. The application uses RBAC (role-based access control): only the person who uploaded a file or an organization admin can move it to the trash, restore it or delete it. Other members can view and download files. These rules are enforced by the server, not only hidden in the interface.
![Unlocked dashboard with encrypted and older files, and storage used in the sidebar](docs/screenshots/dashboard-unlocked.png)

#### Encryption setup and unlock
The first time a workspace is used, an admin is asked to **set up encryption** by choosing a passphrase of at least 10 characters and confirming they understand it cannot be recovered. The browser then generates the workspace's AES and Paillier keys (see [Security Design](#security-design-end-to-end-encryption-and-the-phe-scheme)).

When the page is reloaded, the workspace is **locked**, and anyone with the passphrase can unlock it from the banner at the top of the file list. A wrong passphrase is rejected. Uploading is disabled until the workspace is unlocked.

The upload dialog encrypts the file in the browser and shows its progress ("Encrypting file…", "Encrypting CSV values with Paillier… 120/400", "Uploading encrypted file…") before anything is sent to the server.
![Banner asking the admin to set up encryption](docs/screenshots/encryption-banner.png)
![Set up end-to-end encryption dialog](docs/screenshots/encryption-setup.png)
![Locked workspace banner](docs/screenshots/workspace-locked.png)

#### Encrypted CSV analysis
For CSV files, the **Encrypted column totals** dialog shows the sum and average of each numeric column. The server calculates the sums on Paillier-encrypted values without decrypting them, and the browser decrypts only the totals. The dialog also shows a stored ciphertext and the encrypted sum, to demonstrate what the server actually works with.
To try it, upload the sample file [`docs/sample-data/sales.csv`](docs/sample-data/sales.csv). The expected totals are Price 64.84, Quantity 42 and Revenue 243.57.

![Encrypted column totals dialog](docs/screenshots/csv-column-totals.png)

## Running the Project
### Prerequisites
•	Node.js 20.9 or later and npm
•	A [Convex](https://convex.dev) account
•	A [Clerk](https://clerk.com) application with Organizations enabled, and a JWT template named `convex`

### Setup
1. Install the dependencies:
   ```bash
   cd my-app
   npm ci
   ```
2. Start the Convex backend. The first run asks you to log in and choose a project, and writes `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` to `my-app/.env.local`:
   ```bash
   npx convex dev
   ```
3. Add the Clerk keys to `my-app/.env.local`:
   ```
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_...
   CLERK_SECRET_KEY=sk_...
   ```
4. In the Convex dashboard, under **Settings → Environment Variables**, add:
   •	`CLERK_HOSTNAME`: your Clerk Frontend API hostname, for example `your-app.clerk.accounts.dev`
   •	`CLERK_WEBHOOK_SECRET`: the signing secret of the Clerk webhook below
5. In Clerk, under **Webhooks**, add an endpoint at `https://<your-deployment>.convex.site/clerk` with these events: `user.created`, `user.updated`, `organizationMembership.created`, `organizationMembership.updated` and `organizationMembership.deleted`.
6. In a second terminal, start the website and open http://localhost:3000:
   ```bash
   cd my-app
   npm run dev
   ```

### Running the tests
```bash
cd my-app
npm test            # 63 tests: encryption library, upload encryption, Convex backend rules and docs/claims-evidence.md
npm run typecheck   # TypeScript for the app and the Convex functions
npm run lint
npm run benchmark   # times AES and Paillier; writes docs/benchmark-results.md
```
The tests cover the Paillier and AES code, passphrase handling, CSV parsing, the encryption done before upload, and a static scan of the source code for browser-storage APIs (`lib/**/*.test.ts`), plus the backend's access rules and homomorphic sums using an in-memory Convex database (`convex/files.test.ts`). GitHub Actions runs the first three checks on every push and pull request. [docs/claims-evidence.md](docs/claims-evidence.md) lists each claim in this README and the tests that check it.

### Deployment
The app is deployed on Vercel with the root directory set to `my-app`. The Vercel project needs `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` as environment variables. Every push to `main` deploys automatically.

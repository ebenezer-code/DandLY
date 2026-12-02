## DandLY is a file storage system clone built using NextTS, Tailwind CSS, Convex backend and Clerk for authentication and User Management, and a PHE scheme for the data.
## Software Development Life Cycle
The methodology for this project is a combination of Agile and waterfall. Agile in the development of the web portion of the system because of flexibility and waterfall for the development of the encryption module because of rigidity.
![image](https://github.com/user-attachments/assets/564ed399-b1b3-4bc7-89f2-99450a0e946e)

## System Requirements
The system requirements are divided into two: Hardware and software requirements.
Hardware Requirements
•	Intel Core I3 
•	2.5GHz
•	8Gb RAM
•	100GB HDD space

## Software Requirements
•	Windows 10
•	Ubuntu 18.3
•	Mac OS x
•	Fedora 9.0
•	RedHat 8
•	Centos 7

## System Architecture
This project uses a monolithic application structure, in which all parts of an app were written and deployed together - frontend, backend + database. Separate modules are where each of the functionalities is carried out within this monolithic structure. Frontend is built on Next.js and produces an orchestrated user interface. Back-end uses Convex that takes care of the application logic as well as putting interactions with database. The ecosystem utilizes Clerk for strong authentication and authorization making it a very secure access control system. Even though a monolith - is distributed because it will be expected to span multiple servers or services.
This distributed approach enhances the application’s ability to handle higher loads and improve performance while maintaining the simplicity and coherence of a single, unified application.
![image](https://github.com/user-attachments/assets/aceb38d3-7830-42fb-9274-968ddc6976e2)

## Security Design: End-to-End Encryption and the PHE Scheme
DandLY combines two kinds of encryption:

- **AES-256-GCM** protects the contents of every file. Files are encrypted in the user's browser before upload, so the server only ever stores ciphertext.
- **Paillier partially homomorphic encryption (PHE)** protects numbers the server needs to calculate with. The server can add encrypted numbers together without decrypting them, and only users with the workspace passphrase can read the result.

AES is used for the files themselves because Paillier works on numbers, not files, and is far too slow for bulk data. Paillier is used where the server must compute on data it is not allowed to see.

### Threat model
The design assumes the server and database can be read by an attacker (for example, through a leaked backup or a malicious administrator). Under that assumption, the attacker must not be able to read:
- the contents of any uploaded file,
- the numeric values inside uploaded CSV files,
- the workspace passphrase or any decryption key.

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

The server stores only:

| Stored on the server | Readable by the server? |
|---|---|
| PBKDF2 salt and iteration count | Yes (not secret) |
| Paillier **public** key *n* | Yes (public by design) |
| Paillier **private** key (*p*, *q*), AES-encrypted | No |
| Key-check value, AES-encrypted | No |
| File contents, AES-encrypted | No |
| File sizes and CSV values, Paillier-encrypted | No |

The passphrase and the AES key never leave the browser. When a user unlocks a workspace, the browser derives the AES key, decrypts the key-check value to confirm the passphrase is correct, and decrypts the Paillier private key. Unlocked keys are held **in memory only** and are forgotten when the page is reloaded, the user signs out, or the user clicks **Lock**.

### File encryption (AES-256-GCM)
Each file is encrypted with the workspace AES key and a fresh random 96-bit IV (nonce), using the browser's built-in Web Crypto API. GCM is an *authenticated* mode: if a single bit of the stored file is changed, decryption fails instead of returning corrupted data. Image previews and downloads are decrypted in the browser.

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
Measured with 2048-bit Paillier keys on the development machine:

| Operation | Time |
|---|---|
| Creating workspace keys (Paillier key pair + PBKDF2) | about 1 second |
| Unlocking a workspace (PBKDF2) | about 0.1 seconds |
| Paillier-encrypting one number | about 35 ms |
| Decrypting one total | about 60 ms |

Encryption uses the Chinese Remainder Theorem with the private primes to speed up the expensive $r^n \bmod n^2$ step. Even so, to keep uploads quick, only the **first 500 numeric cells** of a CSV are Paillier-encrypted for analysis. The whole file is always AES-encrypted.

### Limitations
- **Metadata is not encrypted.** File names (needed for search), file types, upload dates and uploader names are visible to the server.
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
| `my-app/lib/csv.ts` | CSV parsing and conversion of numbers to exact whole numbers |
| `my-app/convex/encryption.ts` | Server-side homomorphic sums for storage and CSV columns |
| `my-app/app/dashboard/encryption-provider.tsx` | Holds unlocked keys in browser memory |

## Implementation Results
### The User Interface
The pages of the user interface are divided into the following:
•	Landing Page
•	Register Page
•	Dashboard
#### Landing Page
The landing page of the application is built using next Js, tailwind CSS, shadcn and lucide. Next Js is used to display the user interface and interactivity of the application. Because of the properties of next like server-side rendering, speed, parallel fetching and folder routing, this framework is employed. Tailwind is used for adding the styling, looks and feel of the application. Shadcn and lucide helps to also support tailwind with the looks of the application.
![image](https://github.com/user-attachments/assets/7a8532ab-72e1-45fe-90c5-7c735149748b)

#### Register page
This page is built using clerk. Clerk automatically provides authentication and register modal.
![image](https://github.com/user-attachments/assets/2af5b60a-3f73-4396-bbd1-77a2032e1579)

#### Dashboard
The dashboard was built using Next Js and clerk. It has so many features like file upload, file restore, and display favorite files. In the dashboard, users can switch between personal accounts and organizations. The application utilizes RBAC (Role based access control) that helps only authorized users perform CRUD (Create Read Update and Delete) processes. Files are end-to-end encrypted: an admin sets a workspace passphrase, and members unlock the workspace with it before viewing or uploading files (see [Security Design](#security-design-end-to-end-encryption-and-the-phe-scheme)).
![image](https://github.com/user-attachments/assets/636db32f-e20c-4722-8ed1-3c4afe38c096)




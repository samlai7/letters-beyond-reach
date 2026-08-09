# Cryptography

## Status and scope

This document records the current implementation so that it can be reviewed and changed deliberately. It is not a protocol standard, an independent audit, or a security certification. The project has **not undergone an independent security audit**.

Cryptography is provided by the browser's Web Crypto API. The application does not implement its own cipher, hash, random-number generator, or padding scheme.

## Primitives and constants

| Purpose | Primitive | Current parameter |
| --- | --- | --- |
| Record encryption | AES-GCM | 256-bit key, random 12-byte IV, default 128-bit authentication tag |
| Data-key wrapping | AES-KW | 256-bit key |
| Passphrase derivation | PBKDF2-HMAC-SHA-256 | new configurations: 600,000 iterations, random 16-byte salt |
| Backup encryption | AES-GCM | 256-bit derived key, random 12-byte IV, default 128-bit tag |
| Backup key derivation | PBKDF2-HMAC-SHA-256 | exports: 600,000 iterations, random 16-byte salt |
| Randomness | `crypto.getRandomValues` / `crypto.randomUUID` | browser-provided CSPRNG |
| Text representation | UTF-8 JSON | encrypted before persistence |
| Binary representation | canonical base64 | encoding only; not a security measure |

The reader accepts stored/imported PBKDF2 iteration counts from 100,000 through 2,000,000 for format compatibility and resource bounding. Newly created material currently uses 600,000. Changing the creation constant must not silently break older material.

## Key hierarchy

```mermaid
flowchart TD
  DEK["256-bit AES-GCM data-encryption key"] -->|"encrypts"| Records["Recipient, draft, and letter records"]
  DeviceKEK["Device mode: non-extractable AES-KW key in IndexedDB"] -->|"wraps"| DEK
  Password["Passphrase mode: user passphrase"] --> PBKDF["PBKDF2-SHA-256 + salt + iterations"]
  PBKDF --> PassKEK["Non-extractable AES-KW wrapping key"]
  PassKEK -->|"wraps"| DEK
  BackupPassword["Independent backup password"] --> BackupKDF["PBKDF2-SHA-256 + independent salt"]
  BackupKDF --> BackupKey["AES-GCM backup key"]
  BackupKey -->|"encrypts"| Backup["Versioned backup payload"]
```

Only one vault mode is active at a time. Switching modes rewraps the same data-encryption key rather than re-encrypting every stored record.

Web Crypto requires the data key to be extractable while it is being wrapped. Initial creation and explicit rewrapping therefore involve a temporarily extractable key handle. The key unwrapped into a normal open `VaultSession` is requested as non-extractable. JavaScript and browser memory do not offer guaranteed zeroization; dropping a reference is not proof that all copies have been erased.

## Device mode

On first use, the app generates a 256-bit AES-GCM data-encryption key and a non-extractable 256-bit AES-KW device key. The AES-KW key is stored as a `CryptoKey` in IndexedDB's `keys` store; the wrapped data key is stored in `meta`. Because both are accessible to trusted code in the same origin, the vault opens automatically.

Device mode is not password protection and not a defense against malicious same-origin code, a compromised deployment, hostile browser extensions, an unlocked browser profile, or full device compromise. It prevents content from being stored as ordinary plaintext JSON and raises the bar above casual raw-database inspection.

## Passphrase mode

When passphrase mode is enabled, the device key is removed and a wrapping key is derived from the passphrase, per-vault salt, and stored iteration count. The derived AES-KW key unwraps the data-encryption key.

New private passphrases and backup passwords must contain at least 12 characters and at most 1,024 characters. The code retains support for previously created inputs of at least 8 characters when opening or importing older material. These checks are compatibility and misuse guards, not strength estimates. Use a unique, high-entropy passphrase—preferably several randomly chosen words or a password-manager-generated value.

There is no recovery key, escrow, account, or reset service. A forgotten passphrase makes the stored letters unreadable. An attacker who copies the wrapped key, salt, and iteration count can guess offline.

## Record encryption

Every recipient, draft, and sealed letter is serialized as JSON and encrypted independently with AES-GCM. Each encryption obtains a new random 12-byte IV. The authentication tag is included in the Web Crypto ciphertext output.

Associated authenticated data binds the cipher envelope to clear record identity:

```text
letters-to-faraway:v1:${kind}:${storageKey}:${revision}
```

This detects changes to the bound record kind, storage key, revision, ciphertext, or IV. It does not prevent an attacker from replacing the entire database with an older, internally valid snapshot. Clear storage keys, kinds, revisions, IVs, algorithms, and ciphertext lengths remain metadata.

AES-GCM IV uniqueness is probabilistic and relies on the browser CSPRNG. Reusing a data key across many independently randomized IVs is an accepted design dependency; there is no application-managed nonce counter.

## Backup encryption

Backups do not reuse the vault data-encryption key. A separate AES-GCM key is derived directly from the backup password with a new salt. Backup authenticated data is the fixed UTF-8 string:

```text
letters-to-faraway:encrypted-backup:v1
```

The outer backup object is not secret and carries the parameters required for decryption. The encrypted payload and tag provide authenticity only to someone who knows the backup password; there is no public signature identifying who created a backup. See [BACKUP_FORMAT.md](BACKUP_FORMAT.md).

## Integrity beyond cryptography

After decryption, the vault validates exact object keys, identifiers, dates, bounds, state transitions, revisions, recipient references, and duplicate IDs. IndexedDB transactions and compare-and-swap checks provide atomicity and stale-record detection. Each write also checks a vault generation; key rewrapping and full restore/recovery rotate it so an older session cannot keep writing. Legacy configs without an explicit generation fall back to the wrapped-key value until the next rotation. These semantic checks are separate from AES-GCM authentication and are necessary even for authentic ciphertext.

## Deployment dependency

All cryptography executes after JavaScript has been delivered by the application origin. A malicious or compromised build can read plaintext after the user unlocks the vault or can capture a newly entered password. CSP reduces some injection paths but does not make authorized same-origin JavaScript trustworthy. Reproducible review, deployment controls, HTTPS, dependency review, and secure release processes remain part of the cryptographic system.

## Change policy

Do not change algorithm identifiers, AAD strings, serialization, KDF ranges, iteration counts, key extractability, IV lengths, or format versions as a cosmetic refactor. Any change requires compatibility fixtures, import/migration tests, threat-model review, changelog entry, and an explicit statement about which existing data remains readable.

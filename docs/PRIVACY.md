# Privacy

This document describes the behavior of the source code in this repository. It is not a promise about every deployment, browser, operating system, extension, printer, CDN, or host. A public operator must publish deployment-specific information about contact details, server logs, retention, jurisdiction, and any modifications.

## What the application does not require

The application has no account system, advertising SDK, analytics SDK, runtime API for letter content, or third-party font dependency. The repository's application code does not intentionally send letter bodies, recipient names, handwriting, vault passwords, or backup passwords to a server.

The application itself does not use cookies. A hosting provider or reverse proxy may still set cookies or collect request data; that behavior is outside the unmodified client code and must be disclosed by the operator.

## Data kept in the browser

The browser origin stores an IndexedDB database named `letters-to-faraway-vault` with `meta`, `keys`, and `records` object stores.

Encrypted record payloads contain recipient details, drafts, sealed letters, titles, timestamps, typed content, and handwriting paths. Record envelopes retain some clear structural metadata: `storageKey`, `kind`, `revision`, the cipher version and algorithm, the IV, and ciphertext length.

The application also stores non-content preferences in `localStorage`:

- `jiyuan:locale`;
- `jiyuan:lastBackupAt` (the time when the current mailbox most recently matched an exported or successfully restored backup, without letter content);
- `jiyuan:letterface`;
- `jiyuan:editorRail`;
- `jiyuan:sound`.

The service worker uses Cache Storage for same-origin static application assets. It is not intended to cache letters or backups.

## Encryption modes

In default **device mode**, the browser stores a non-extractable AES key next to the wrapped data-encryption key. This prevents casual plaintext inspection of IndexedDB but does not create a login boundary: anyone or anything able to run trusted code in the same browser origin may be able to open the vault.

In **passphrase mode**, the data-encryption key is wrapped with a key derived from the user's passphrase. The application cannot recover a forgotten passphrase. An attacker with a copy of the stored material can make password guesses offline, so a long, unique passphrase is important.

These modes and their parameters are documented in [CRYPTOGRAPHY.md](CRYPTOGRAPHY.md). The project has not undergone an independent security audit.

## Network and hosting metadata

Opening, installing, or updating the app requests same-origin HTML, JavaScript, CSS, manifests, icons, and service-worker files. Even though letter content is not part of those requests, a host, CDN, DNS provider, network administrator, or browser may observe metadata such as IP address, user agent, time, referrer behavior, and requested paths. The bundled policy asks browsers not to send referrers, but server logs remain an operator responsibility.

A modified deployment that adds analytics, error reporting, remote fonts, APIs, or other third-party requests changes this privacy description and must disclose the change before collecting data.

## Exports, printing, and backups

A `.jiyuan` backup encrypts its payload with a separately chosen backup password. The outer JSON still reveals the format and version, PBKDF2 parameters, salt, IV, and approximate ciphertext size. A weak backup password permits offline guessing.

Printing or saving a PDF creates plaintext outside IndexedDB. It may be retained by the operating system, browser download history, cloud-synced folders, print spoolers, shared printers, or PDF tools. The application cannot revoke those copies.

## Deletion and retention

Deleting a letter removes the current logical IndexedDB record. A reset from an open vault atomically clears its configuration, key, and record stores only if the vault generation is still current; recovery/reset without an open session may instead request deletion of the origin's vault database. Clearing site data can also remove the database, preferences, and cached app shell.

None of these actions guarantees forensic erasure from flash storage, device snapshots, browser synchronization, system backups, exported files, print queues, or copies held by another person. There is no server-side content account for this unmodified application to delete.

## Sensitive support requests

Never attach real letters, screenshots showing real letter text, vault passwords, backup passwords, browser profiles, IndexedDB dumps, or `.jiyuan` backup files to public issues. Use synthetic examples. Suspected vulnerabilities belong in the private reporting channel described in [SECURITY.md](../.github/SECURITY.md).

## Well-being boundary

This is a writing tool, not therapy, medical advice, diagnosis, crisis intervention, or a substitute for professional care. The application does not analyze emotions and does not simulate a reply from the recipient.

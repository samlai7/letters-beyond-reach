# Encrypted backup format

## Contract and status

Encrypted backups normally use the `.jiyuan` extension and JSON media type. The extension is a user-facing convention; the `format` and `version` fields are the protocol identifiers.

Version 1 is an application compatibility contract. Changing field names, accepted limits, KDF rules, serialization, or authenticated data can make people's only recovery copy unreadable. Format changes require a versioned reader, migration tests, and a non-sensitive golden fixture.

This design has **not undergone an independent security audit**.

## Outer file

The complete file is one UTF-8 JSON object with exactly these top-level keys:

```json
{
  "format": "letters-to-faraway-encrypted-backup",
  "version": 1,
  "kdf": {
    "name": "PBKDF2",
    "hash": "SHA-256",
    "iterations": 600000,
    "salt": "<canonical-base64-encoded-16-byte-salt>"
  },
  "cipher": {
    "version": 1,
    "algorithm": "AES-GCM",
    "iv": "<canonical-base64-encoded-12-byte-iv>",
    "ciphertext": "<canonical-base64-ciphertext-and-authentication-tag>"
  }
}
```

New exports use PBKDF2-HMAC-SHA-256 with 600,000 iterations and a random 16-byte salt to derive a 256-bit AES-GCM key. Import accepts iteration counts from 100,000 through 2,000,000 so already produced variants can remain readable without allowing unbounded work. The cipher uses a random 12-byte IV and the Web Crypto default 128-bit authentication tag.

The fixed additional authenticated data is:

```text
letters-to-faraway:encrypted-backup:v1
```

Outer fields are plaintext metadata. Anyone with the file can see the format, version, KDF choice, iteration count, salt, IV, and approximate encrypted payload size. They can also make password guesses offline.

## Decrypted payload

After successful AES-GCM authentication, the plaintext must be a JSON object with exactly these keys:

```json
{
  "format": "letters-to-faraway-vault",
  "version": 1,
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "recipients": [],
  "letters": [],
  "draft": null
}
```

The example timestamp is synthetic. An actual export uses the current ISO timestamp.

A recipient has:

```json
{
  "id": "recipient_<safe-id>",
  "displayName": "Fictional recipient",
  "revision": 1,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

A letter has `id`, `recipientId`, `mode`, `body`, `strokes`, `canvasAspect`, optional `title`, `state`, `revision`, `createdAt`, `updatedAt`, and—when sealed—`sealedAt`. `mode` is `typed` or `handwritten`; `state` is `draft` or `sealed`. A point in a stroke is `{ "x": 0..1, "y": 0..1, "pressure": 0..1, "t": nonnegative-number }`.

The `letters` array may contain only sealed letters. `draft` is either `null` or the sole draft. Every letter and draft must reference a recipient in the same payload, and IDs may not be duplicated.

## Import limits

Version 1 rejects:

- files larger than 25 MiB (`25 * 1024 * 1024` bytes in the UI and serialized-size check);
- more than 1,000 recipients or 20,000 sealed letters;
- recipient names over 80 characters;
- letter bodies over 1,000,000 characters;
- more than 100,000 strokes or 2,000,000 points in one letter;
- titles over 120 characters;
- IDs outside the allowed safe identifier syntax or over 128 characters;
- invalid ISO timestamps, revisions, state combinations, canvas ratios, point values, references, or duplicate identifiers;
- unknown or missing keys in the versioned outer and payload objects;
- salts, IVs, ciphertexts, algorithms, versions, or base64 encodings outside the documented form.

These limits are parser and resource-safety boundaries, not promises that every browser can comfortably handle a file close to each maximum.

## Restore semantics

The v0.2 settings flow first authenticates and validates the selected file without reading or mutating the current vault. It shows only the backup export time, recipient count, sealed-letter count and draft presence next to an in-memory snapshot of the current mailbox counts. That preview does not lock or freeze either mailbox. Final confirmation repeats authentication and validation before the ordinary import below.

For an ordinary import into an open vault, the implementation:

1. checks file size and parses the outer object;
2. derives the backup key and authenticates/decrypts the full payload;
3. validates every object and cross-reference;
4. reserves a restore-only vault generation and asks cooperating peer tabs to lock;
5. re-encrypts all imported records under the current vault data key;
6. replaces the records and rotates to a fresh normal generation in one IndexedDB transaction.

A wrong password, tampered file, invalid record, or re-encryption failure leaves the existing records unchanged. After a caught failure following reservation, the implementation rolls forward to another normal generation before reporting the error. An IndexedDB transaction failure aborts the replacement. Older sessions fail the generation check if they attempt to write; cooperating tabs receive lock requests at reservation and completion. If the page itself is terminated while the restore-only marker is active, other pages wait rather than opening through the marker; the interrupted-restore screen can later cancel that exact marker with compare-and-swap and reopen the untouched original records.

The separate **unreadable-vault recovery** flow has a different boundary: it snapshots the current configuration and complete encrypted-record key/revision set, fully authenticates and validates the chosen backup, prepares a fresh device-mode key and encrypted records in memory, then replaces configuration, key material, and records together in one IndexedDB transaction only if that whole observed snapshot is still current. A concurrent normal write, reset, or recovery therefore wins instead of being silently overwritten. A failure before or during the transaction leaves the previous database transactionally unchanged. The external `.jiyuan` file remains the recovery source, so the user must retain it until the replacement vault has opened and been checked.

## Password handling

New backup passwords must be 12–1,024 characters. The reader retains support for legacy passwords of at least 8 characters. Minimum length is not proof of strength. Use a unique password with high entropy, store it separately from the backup, and test restoration on a disposable profile.

There is no recovery service. Losing the password makes the backup unreadable; revealing it makes offline decryption possible.

## Compatibility requirements

Before a release that touches backups:

- retain at least one generated, non-personal version-1 golden backup and its test password in test fixtures;
- prove that the previous released reader can read an old fixture and the new reader can read all supported fixtures;
- test wrong passwords, changed ciphertext, changed IV, changed AAD, truncated JSON, oversized values, duplicate IDs, missing recipients, and unsupported versions;
- document whether older applications can read newly exported backups;
- never replace compatibility with an unannounced constant change.

Do not attach a real backup to a public issue or pull request, even if it is encrypted.

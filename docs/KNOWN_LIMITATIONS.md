# Known limitations — 0.2.0

This document records boundaries that should be visible before anyone relies on the application. It is not a vulnerability list and does not replace [SECURITY.md](../.github/SECURITY.md).

## Security review status

- Version 0.2.0 has **not received an independent security audit**.
- Open source review and automated tests improve transparency but do not prove that the application is secure.
- The official hosted build, if one exists, is only as trustworthy as its deployment pipeline, origin, service worker, and future updates.

## Local storage and loss

- Letters live in one browser profile. There is no account, cloud sync, or server-side recovery.
- Browser-data clearing, private-browsing behavior, storage eviction, profile corruption, device loss, and some browser migrations can erase the mailbox.
- Autosave reduces loss risk but a browser or operating system may terminate a page before its final asynchronous write completes.
- While an editor change is still unsaved or a save has failed, v0.2 asks supporting browsers to confirm a refresh or tab close. Browsers control that generic prompt and may suppress it; crashes, forced termination, and mobile lifecycle eviction can still lose changes that never reached the confirmed “saved” state.
- In private-lock mode, moving the page to the background drops the in-memory key immediately. Edits that had not reached the confirmed “saved” state can therefore be lost; privacy takes priority over waiting on a lifecycle promise that the browser may freeze.
- Encrypted backups are the recovery mechanism. A forgotten private passphrase or backup password cannot be recovered by the application.

## Draft model

- Version 0.2 supports exactly one unfinished draft across the whole mailbox. Starting a letter to another recipient while a non-empty draft exists requires either continuing the existing draft or separately confirming its permanent deletion.
- Multiple simultaneous drafts and an explicit relationship between a sealed letter and a later follow-up letter require a future storage and backup-format migration; v0.2 does not imply such a relationship.

## Default device mode

- Without a private passphrase, encrypted records and a non-extractable device wrapping key are both held by the same browser origin. This prevents plaintext records from being written to IndexedDB, but it is not a defense against hostile code executing in that origin or against an already-unlocked device.
- With a passphrase enabled, the data key is not stored unwrapped. Weak passphrases remain susceptible to offline guessing.
- JavaScript cannot reliably erase strings, decrypted objects, canvas data, or cryptographic material from memory.

## Metadata and deletion

- Record types, record counts, revisions, identifiers, ciphertext lengths, language and appearance preferences, and access timing may remain visible even though names and letter contents are encrypted.
- Permanent deletion means the current application can no longer retrieve the record. It does not promise forensic erasure from browser databases, backups, crash data, swap, print queues, SSDs, or synchronized system backups.
- Existing `.jiyuan` files and printed or PDF copies are not deleted when the browser mailbox is reset.

## Concurrent tabs

- Multiple open tabs are discouraged. Cooperative tabs receive a lock request after key changes, restore, or reset; every write also verifies the current vault generation inside its database transaction.
- A non-cooperating old tab cannot write into a newer generation, but content already rendered in that tab cannot be remotely erased. There is no cross-device or server-side session revocation protocol.

## Browser and installation behavior

- A comprehensive cross-browser certification matrix has not been published. WebCrypto, IndexedDB, PWA installation, storage persistence, printing, and dynamic manifest behavior differ by browser and operating system.
- The production PWA currently assumes deployment at the origin root (`/`). Subpath hosting is unsupported without changing asset, manifest, scope, and service-worker paths.
- An installed application's displayed name may remain cached by the operating system after the interface language changes.

## Printing and exports

- Browser print engines control pagination, system font substitution, print queues, and PDF metadata. Results can differ by browser and printer.
- Printed and PDF letters are plaintext outside the encrypted mailbox.

## Well-being boundary

This is a private writing tool, not therapy, diagnosis, medical care, emergency monitoring, or a crisis service. It does not analyze a person's emotions and it cannot detect or respond to danger.

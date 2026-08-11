# Architecture

## Purpose and shape

寄往远方 / Letters Beyond Reach is a static, local-first React progressive web application. The unmodified app has no application backend, user accounts, analytics endpoint, or runtime API for letter content. Vite builds a fixed set of HTML, JavaScript, CSS, manifests, icons, and a service worker for deployment at an origin root.

```mermaid
flowchart TD
  User["Person writing or reading"] --> UI["React screens and components"]
  UI --> Session["VaultSession domain boundary"]
  Session --> Crypto["Web Crypto: AES-GCM, AES-KW, PBKDF2"]
  Session --> DB["IndexedDB: meta, keys, records"]
  UI --> Prefs["localStorage: display preferences"]
  UI --> Print["Browser print / PDF path"]
  Browser["Browser navigation and install lifecycle"] --> UI
  SW["Same-origin service worker"] --> Cache["Cache Storage: static app shell"]
  Host["Static HTTPS host / CDN"] --> Browser
  Host --> SW
```

## Runtime layers

### Presentation

`src/App.tsx` owns boot state, the in-memory view model, navigation, autosave coordination, locking, installation prompts, and multi-tab presence. Screen components render home, editor, mailbox, reader, settings, recovery/system, completion, and unlock experiences. Reusable components cover dialogs, icons, handwriting input, and printable handwriting.

The app does not use URL routes for individual letters. It keeps the current screen in `history.state` while preserving `window.location.pathname`. Letter and recipient identifiers are held in application memory rather than exposed in URLs.

`src/i18n.tsx` owns simplified Chinese, traditional Chinese, and English strings and locale selection. The chosen locale is a display preference, not letter content.

### Domain and persistence

`src/lib/vault.ts` is the public domain boundary for recipients, one draft, sealed letters, passphrase changes, backup export/import, and reset/recovery. It validates decrypted values and maps lower-level database and cryptography failures to stable application error categories.

`src/lib/db.ts` owns IndexedDB transactions and compare-and-swap behavior. The database is `letters-to-faraway-vault`, schema version 1, with three object stores:

| Store | Purpose | Cleartext structure |
| --- | --- | --- |
| `meta` | vault configuration and wrapped data-encryption key | schema version, key mode, wrapped key, vault generation, optional KDF salt/iterations |
| `keys` | device-mode wrapping key | a non-extractable Web Crypto `CryptoKey` |
| `records` | recipients, the sole draft, and sealed letters | storage key, kind, revision, authenticated cipher envelope |

A sealed letter has no update API. Sealing moves the sole draft to a sealed record in one IndexedDB transaction and rechecks that its recipient still exists. Permanent deletion is the only supported mutation to a sealed letter. Ordinary draft writes cannot change an existing draft's recipient. Empty-draft reassignment and the separately confirmed discard-and-replace operation are explicit compare-and-swap transactions that recheck the target recipient, draft revision, and vault generation together. Recipient deletion decrypts one consistent record snapshot to inspect references, then deletes only if that complete key/revision snapshot is still current.

Record writes use revisions and compare-and-swap checks. Every write transaction also checks the session's expected vault `generation`. Key-mode changes, successful full imports, and replacement-vault recovery rotate that generation, so a session from the previous generation cannot write afterward. A full import first reserves a restore-only generation and requests that peer tabs lock; ordinary sessions cannot open that marker. It then commits the replacement under a fresh normal generation. A caught preparation/commit failure rolls the reservation forward without changing records. If the page itself disappears mid-restore, the UI eventually offers a compare-and-swap cancellation that removes only the reservation and reopens the untouched original records; backup replacement and confirmed reset remain available. Legacy configuration records without `generation` temporarily use `wrappedDek` as their generation value until the next generation-changing mutation.

### Cryptography

`src/lib/crypto.ts` is a small Web Crypto wrapper. A data-encryption key encrypts validated JSON records. AES key wrapping protects that key in device or passphrase mode. Backup encryption uses a separate password-derived AES-GCM key. Exact parameters and boundaries are in [CRYPTOGRAPHY.md](CRYPTOGRAPHY.md).

### Offline application shell

`public/sw.js` handles only same-origin GET requests. During production build, a Vite plugin injects an exact app-shell list and a content-derived cache name. Navigation is network-first with an offline fallback to cached `index.html`; listed static assets are cache-first. Old application-shell caches with the project prefix are removed on activation.

The service worker is registered as `/sw.js`, and precached URLs are root-relative. This is one reason the current build supports origin-root deployment only.

### Print boundary

Typed letters remain text in the print layout, while handwriting is rendered as scalable paths. Printing and “Save as PDF” leave the encrypted storage boundary and may create plaintext in operating-system or printer infrastructure.

## Main data flows

### First use

1. The app checks Web Crypto and IndexedDB support.
2. If no vault exists, it creates a data-encryption key and a device wrapping key.
3. The wrapped data key and non-extractable device key are stored locally.
4. The app opens automatically in device mode.

### Autosave and sealing

1. Editing changes the in-memory draft immediately.
2. Autosave is debounced at 800 ms with a 2-second maximum delay.
3. `VaultSession` validates and encrypts a complete snapshot.
4. IndexedDB compare-and-swap rejects a stale revision.
5. Sealing validates non-empty content and atomically replaces the draft with a sealed record.

A browser or power failure can still occur between a visible edit and the final durable write. The application attempts to flush before ordinary in-app navigation. In passphrase mode, background/page-hide events instead cross the privacy boundary synchronously: queued saves are cancelled, any already-running save is detached from UI state, and the in-memory session key and plaintext view model are dropped. An edit that had not reached the confirmed saved state may therefore be lost.

### Passphrase locking

Enabling or changing a passphrase rewraps the existing data-encryption key; it does not decrypt and rewrite every letter. When a passphrase-protected page becomes hidden, the in-memory session drops its key immediately without waiting for a lifecycle save promise. Browser memory cannot be reliably zeroized from JavaScript.

### Backups

Export decrypts and validates current records inside the open vault, constructs a versioned payload, and encrypts it with a separately derived backup key. Backup inspection parses, authenticates and validates the external file without opening or mutating the current vault, then exposes only counts, draft presence and export time. Normal import repeats authentication and validation; it then reserves a restore generation, re-encrypts the records, and performs one atomic replacement transaction under a fresh generation. See [BACKUP_FORMAT.md](BACKUP_FORMAT.md).

## Cross-tab coordination

Tabs exchange only `probe` and `active` presence messages plus `restore-start` and `invalidate` signals over `BroadcastChannel` name `jiyuan:vault-presence`; letter content is not sent through the channel. The UI warns when another tab is active. Key-material changes, full restore/recovery, and reset operations broadcast invalidation, causing cooperating tabs to drop their in-memory key immediately and reopen or return to the unlock boundary. IndexedDB revision and generation checks remain the final write-conflict control. Browsers without `BroadcastChannel` lack the immediate cooperative warning/lock layer, but stale generations are still rejected at write time.

## Build and deployment

Vite targets ES2022 and disables production source maps. The build-time plugin injects a production CSP meta value and the service-worker precache list. The Vite preview server demonstrates the intended response headers, but static hosts do not inherit Vite configuration automatically. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Architectural non-goals

The current architecture does not provide cloud sync, accounts, shared editing, recipient delivery, generated replies, sentiment analysis, server-side recovery, remote key escrow, or anonymity from the hosting/network layer. Adding any of these is a material product, privacy, and threat-model change—not a transparent implementation detail.

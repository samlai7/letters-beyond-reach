# Threat model

## Status

This is a living engineering threat model for the current source tree. The project has **not undergone an independent security audit**, penetration test, or formal cryptographic verification.

## Assets

The primary sensitive assets are:

- recipient names and relationships implied by them;
- typed letter text, titles, drafts, follow-up letters, and timestamps;
- handwriting paths, which may be personally identifying;
- vault and backup passwords;
- data-encryption and wrapping keys;
- encrypted backups and printed/PDF copies;
- the fact and approximate volume of a person's use of the application.

## Security goals

The implementation aims to:

1. avoid sending letter content to an application server;
2. prevent casual plaintext inspection of browser storage;
3. provide an optional passphrase boundary when the vault is closed;
4. detect ciphertext or bound-metadata tampering through authenticated encryption;
5. reject malformed or unauthenticated backups before ordinary restore changes current records;
6. reduce stale-tab overwrites with revisions and compare-and-swap transactions;
7. make destructive actions explicit in the product flow.

These are design goals, not guarantees.

## Non-goals

The current application does not promise:

- protection from a compromised browser, operating system, device, extension, origin, build pipeline, or hosting account;
- confidentiality while content is displayed, printed, copied, or present in process memory;
- protection in device mode from someone who can use the same unlocked browser profile;
- resistance to all offline password guessing;
- forensic erasure from storage hardware, backups, sync services, or print infrastructure;
- traffic anonymity from a host, CDN, DNS provider, ISP, or local network;
- availability after browser-data clearing, quota eviction, device loss, corruption, or forgotten passwords;
- multi-device sync, remote recovery, key escrow, or delivery to a recipient.

## Trust boundaries

```mermaid
flowchart LR
  subgraph TrustedDevice["User-controlled device boundary"]
    Person["Person"] --> UI["Loaded application UI"]
    UI --> Memory["Decrypted session memory"]
    UI --> IDB["Origin-scoped IndexedDB"]
    UI --> Print["Print / PDF subsystem"]
  end
  Origin["HTTPS origin and deployed JavaScript"] --> UI
  Supply["Dependencies and release pipeline"] --> Origin
  Browser["Browser, extensions, OS"] --> TrustedDevice
  HostLogs["Host / CDN request logs"] <-->|"static asset metadata"| UI
  Backup["Encrypted .jiyuan file"] <--> UI
```

The cryptographic boundary is inside the same browser that loads JavaScript from the deployment origin. Therefore origin integrity, build integrity, browser integrity, and device access are foundational assumptions.

## Adversaries and controls

| Adversary or failure | Existing control | Residual risk |
| --- | --- | --- |
| Casual viewer of raw IndexedDB | Record payloads use AES-GCM | Device-mode keys are stored in the same origin; a capable profile attacker may still use them |
| Person using an unlocked device/browser | Optional passphrase mode; background lock | Content already on screen, remembered keystrokes, OS capture, and browser compromise remain possible |
| Thief obtaining closed passphrase-mode profile | PBKDF2-SHA-256 and AES-KW | Offline guessing is possible; strength depends heavily on passphrase entropy |
| Thief obtaining `.jiyuan` backup | PBKDF2-SHA-256 and AES-GCM | Offline guessing and metadata/size observation remain possible |
| Database tampering or record swapping | AES-GCM and AAD binding kind, storage key, and revision | Rollback to an older internally valid database snapshot is not cryptographically prevented |
| Malformed backup | Strict schema, size/count limits, authentication, full validation, atomic whole-vault recovery | Parser/resource issues may still exist; the external backup remains essential until recovery is verified |
| Stale or concurrent tab | Broadcast warning and immediate invalidation lock, record revision CAS, vault-generation checks, atomic transactions | Cooperative warning/lock is unavailable without BroadcastChannel; last unsaved UI changes can still be lost |
| Malicious same-origin script or compromised host | CSP, no third-party runtime resources, reviewable static build | CSP cannot protect against an authorized malicious same-origin bundle; deployment integrity is critical |
| Host/CDN observer | Letter content is absent from runtime requests; no-referrer policy | IP, user agent, time, and asset requests may be logged |
| Network attacker | HTTPS requirement | Misissued certificates, compromised endpoints, and an operator serving altered code remain outside the app's control |
| Cross-site framing and injection | `frame-ancestors 'none'`, frame denial, strict production scripts, no objects | Headers must actually be configured by the production host; meta CSP cannot express frame ancestors |
| Storage eviction, deletion, corruption, device loss | Encrypted export and backup reminder | No server recovery; users can lose all local content or forget the backup password |
| Printer/PDF/file observer | Explicit print/export action | Output is plaintext and may be retained or shared outside the application |
| Forensic recovery after deletion | Logical IndexedDB/database deletion | Flash translation, snapshots, sync, backups, and exported copies are not securely erased |

## Default device mode

Device mode is the initial configuration because it offers a low-friction local writing experience. A non-extractable AES-KW key and the wrapped data-encryption key are both kept in the application's IndexedDB origin. The app opens them without a password.

This is encryption at rest with a same-origin key-management boundary. It should not be described as zero-knowledge, end-to-end encryption, or protection from the browser profile itself. It primarily avoids durable plaintext letter records and makes raw database inspection less revealing.

## Passphrase and backup guessing

There is no online authentication server and therefore no server rate limit. Copies of wrapped key material and encrypted backups permit offline guesses. The current KDF raises the cost per guess but cannot rescue a common or reused password. New passwords must pass a length check, but length validation alone is not an entropy guarantee.

## Metadata exposure

Even where content is encrypted, an observer of local storage may infer:

- whether the vault uses device or passphrase mode;
- record count, record kind, storage key, and revision;
- ciphertext and backup size;
- KDF parameters, salt, IV, cipher identifiers, and format version;
- locale, display, sound, and backup-reminder preferences;
- installation/cache presence and update timing.

The host or network layer may additionally observe ordinary static-resource request metadata. No anonymity claim is made.

## Supply-chain and deployment risks

A malicious build can access decrypted content after the user opens the vault. Reviewers should treat dependency changes, lockfile changes, build actions, deployment credentials, CSP changes, service-worker changes, and new network endpoints as security-sensitive.

Production deployments must use immutable reviewed artifacts, HTTPS, response security headers, correct cache policy, and a root path. A service worker increases persistence of both good and malicious releases; rollback and cache behavior must be tested.

## Abuse and well-being considerations

The application deliberately does not generate a recipient's reply, score emotion, or encourage compulsive streaks. It is not a crisis service. Product copy should not make clinical outcomes or guaranteed “energy” claims. Public support channels should never solicit real grief narratives or real letters.

## Review triggers

Update this model before merging any change that adds remote APIs, analytics, error-report uploads, sync, accounts, sharing, recipient delivery, collaborative editing, generated content, new cryptographic formats, new origin permissions, a subpath deployment mode, or a different backup/deletion flow.

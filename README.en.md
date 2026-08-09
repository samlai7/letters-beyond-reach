# Letters Beyond Reach

[简体中文](README.md)

A quiet place to write to someone who cannot receive your letters.

Letters Beyond Reach is a local-first, installable web app designed for both phones and computers. It does not simulate replies, analyse emotions, require an account, or include analytics, advertising, or a letter-upload API in the application source.

## What v0.1 includes

- Typed letters and real pen, mouse, or touch handwriting.
- Typed and handwritten pages in one sealed letter. Sealed letters are immutable, but remain readable and permanently deletable.
- A single local draft. Only treat it as durable after the interface says it has been saved; browsers can still clear local storage.
- Simplified Chinese, Traditional Chinese, and English, selected from the home page.
- A4 print/PDF output with searchable typed text and vector handwriting.
- An installable PWA whose service worker caches same-origin static app files for offline use.

## Privacy and security boundaries

Recipient names, titles, text, and handwriting are encrypted with Web Crypto before being stored in IndexedDB. In the default auto-open mode, the device wrapping key lives in the same browser origin. This prevents plaintext-at-rest records, but it does **not** protect against malicious same-origin code, browser extensions, an unlocked device, or someone who can use the same browser profile. Enable a private passphrase when separate access control is needed.

Encrypted backups use a separate password. Anyone who obtains a backup can guess that password offline without a rate limit, so new backups require at least 12 characters and should use a unique, memorable long password. Maintainers cannot recover forgotten private passphrases or backup passwords.

A host or CDN may still log IP addresses, times, and static-file requests. Ciphertext length, record counts, and revision metadata are visible locally. Printed and PDF copies leave the encrypted mailbox. Permanent deletion is not forensic erasure.

This project has not received an independent security audit. Read the [threat model](docs/THREAT_MODEL.md), [cryptography notes](docs/CRYPTOGRAPHY.md), [backup format](docs/BACKUP_FORMAT.md), and [known limitations](KNOWN_LIMITATIONS.md). Follow [SECURITY.md](SECURITY.md) for vulnerability reports, and never attach real letters, screenshots, or `.jiyuan` files to public issues.

## Run locally

Node.js 22 (pinned to 22.23.1) and npm 10 are required.

```bash
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`.

## Reproduce the checks

```bash
npm run verify
npm run verify:reproducible
npm run audit:deps
```

Install Chromium once before the browser and accessibility journeys:

```bash
npx playwright install chromium
npm run test:e2e
```

`npm run verify` covers type checking, 33 unit, UI, database, and encrypted-vault integration tests (including a public v1 backup compatibility fixture), a production build, CSP/PWA artifact checks, the public-source boundary, and dependency licenses. See [testing](docs/TESTING.md) for the broader browser and manual matrix.

## Deploy

v0.1 supports a dedicated origin at the root path `/`; subpath hosting such as a default GitHub Pages project URL is not supported. Production requires HTTPS, a dedicated origin, and host-level security headers. The repository includes an auditable `vercel.json`; follow the [deployment guide](docs/DEPLOYMENT.md) and [release checklist](docs/RELEASE_CHECKLIST.md), including a link from the deployed version to its exact public source revision.

## Licence and contributions

Code and repository-distributed assets are licensed under the [GNU Affero General Public License v3.0 or later](LICENSE). Names and marks remain subject to the separate [trademark policy](TRADEMARKS.md). See [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before contributing.

The product deliberately does not offer an AI impersonation or present letter-writing as therapy. If there is an immediate risk of harm to yourself or someone else, contact local emergency services or a trusted person nearby now.

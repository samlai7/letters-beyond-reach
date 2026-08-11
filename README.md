# Letters Beyond Reach

[简体中文](README.zh-CN.md)

> A quiet place to write to someone who cannot receive your letters.

Some people are gone, some relationships belong to the past, and some words simply have nowhere to arrive. This app does not reply on anyone's behalf. It offers a quiet sheet of paper for what remains unsaid.

Letters Beyond Reach is a local-first, installable web app for phones and computers. It requires no account, analyses no emotions, includes no advertising or analytics, and never uses AI to impersonate the person you miss.

![Letters Beyond Reach home screen](docs/assets/product-en-home-desktop.webp)

_Every product screenshot was created in an isolated browser with fictional names and fictional letter text. None depicts a real person, letter, or experience._

## What kind of writing tool is this?

- **Only letter-writing.** No feed, likes, streaks, or public memorial pages.
- **Real handwriting when you want it.** Type, or use a pen, mouse, or finger. One letter can contain both typed and handwritten pages.
- **Sealing has meaning.** A sealed letter cannot be edited, but it can still be reread, printed, or permanently deleted.
- **The content remains yours.** Names, text, and strokes are encrypted before being stored in the current browser profile. The application source contains no letter-upload API.
- **No illusion that the recipient “received” it.** The product simulates no replies and makes no therapeutic or energy claims.

## From the first line to a sealed letter

Start with the name you naturally use. A restrained set of prompts is available when words are hard to find, and the desktop writing rail folds away when you want a quieter page. The same flow adapts to a phone.

<table>
  <tr>
    <td width="70%"><img src="docs/assets/product-en-editor-desktop.webp" alt="Desktop writing screen with a collapsible prompt rail"></td>
    <td width="30%"><img src="docs/assets/product-en-editor-mobile.webp" alt="Mobile writing screen"></td>
  </tr>
  <tr>
    <td align="center">Desktop: paper, prompts, and the sealing action</td>
    <td align="center">Mobile: the same letter, adapted to a narrow screen</td>
  </tr>
</table>

After sealing, the letter enters the local mailbox. It is immutable but remains readable. Sealed typed text can be printed on A4 paper or saved as a searchable PDF; handwriting is emitted as vector lines.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/product-en-mailbox-desktop.webp" alt="A sealed letter in the faraway mailbox"></td>
    <td width="50%"><img src="docs/assets/product-en-reader-desktop.webp" alt="Rereading a sealed letter"></td>
  </tr>
  <tr>
    <td align="center">The faraway mailbox</td>
    <td align="center">A sealed letter</td>
  </tr>
</table>

## What v0.2 can do

- Type, handwrite, or keep both forms in one letter.
- Collapse the writing rail on desktop and use a purpose-built responsive layout on mobile.
- Pause and resume the one unfinished draft without exposing its recipient or text on the home screen.
- Start a letter to someone else without silently readdressing existing words; discarding an unfinished letter requires a separate confirmation.
- Retry a failed save or copy typed text to the system clipboard before leaving; long typed letters grow with the page instead of scrolling inside a box.
- Seal, reread, write another letter, or permanently delete.
- Print on A4 paper or save as PDF, with searchable text and vector handwriting.
- Use Simplified Chinese, Traditional Chinese, or English; language selection lives on the home screen.
- Install as a PWA and reopen the application shell offline after its first load.
- Export a password-protected encrypted backup and inspect a backup summary before explicitly replacing the current mailbox.

## Where are the letters stored?

Using this app does not automatically send letter content to the project maintainers or an application server. Recipient names, titles, text, and handwriting are encrypted with Web Crypto before being written to IndexedDB in the current browser. Non-content preferences such as interface language and rail state remain local as well.

Important boundaries:

- In the default auto-open mode, the device wrapping key lives in the same browser origin. This avoids plaintext-at-rest records, but it does not protect against malicious same-origin code, browser extensions, an unlocked device, or someone who can use the same browser profile.
- Enable a private passphrase when separate access control is needed. Maintainers cannot recover a forgotten private passphrase or backup password.
- Browsers can still clear local data. Leave only after the draft says it has been saved, and create an encrypted backup for important letters.
- A host or CDN may still log IP addresses, access times, and static-file requests. Printed and PDF copies have left the encrypted mailbox and must be protected separately.
- This project has not received an independent security audit.

Read the [privacy notice](docs/PRIVACY.md), [threat model](docs/THREAT_MODEL.md), [cryptography notes](docs/CRYPTOGRAPHY.md), [backup format](docs/BACKUP_FORMAT.md), and [known limitations](docs/KNOWN_LIMITATIONS.md). Follow the [security policy](.github/SECURITY.md) for vulnerability reports, and never attach real letters, screenshots, or `.jiyuan` files to public issues.

## Run locally

Node.js 22 (pinned to 22.23.1) and npm 10 are required.

```bash
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`.

## Verify and deploy

```bash
npm run verify
npm run verify:reproducible
npm run audit:deps
```

Install Chromium once before running the browser and accessibility journeys:

```bash
npx playwright install chromium
npm run test:e2e
```

`npm run verify` covers type checking, 53 unit, UI, database, and encrypted-vault integration tests, a production build, CSP/PWA artifact checks, the public-source boundary, and dependency licences. See [testing](docs/TESTING.md) for the full matrix.

v0.2 supports a dedicated origin at the root path `/`; default GitHub Pages project subpaths are not supported. Production requires HTTPS, a dedicated origin, and host-level security headers. The repository includes an auditable `vercel.json`; follow the [deployment guide](docs/DEPLOYMENT.md) and [release checklist](docs/RELEASE_CHECKLIST.md) before publishing a hosted build.

## Open source and contributing

Code and repository-distributed assets are licensed under the [GNU Affero General Public License v3.0 or later](LICENSE). Names and marks remain subject to the separate [trademark policy](docs/TRADEMARKS.md). Read the [contribution guide](.github/CONTRIBUTING.md) and [Code of Conduct](.github/CODE_OF_CONDUCT.md) before contributing.

If there is an immediate risk of harm to yourself or someone else, contact local emergency services or a trusted person nearby. This app is not a therapy or crisis-intervention service.

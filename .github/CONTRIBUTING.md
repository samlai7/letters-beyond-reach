# Contributing

Thank you for helping make 寄往远方 / Letters Beyond Reach calmer, safer, and more durable. Changes should preserve the project's central promise: people can write privately without an account, without emotional profiling, and without a simulated reply.

## Before opening a change

For a bug or feature discussion, use only fictional recipients, synthetic letter text, and disposable encrypted backups. Do not upload real letters, real handwriting, passwords, browser profiles, IndexedDB dumps, or screenshots containing personal content.

Report possible vulnerabilities privately according to [SECURITY.md](SECURITY.md), not in a public issue.

## Development setup

Use the Node.js and npm ranges declared in `package.json`; `.nvmrc` records the release baseline. Install exactly the locked dependency graph:

```sh
npm ci
```

Run the development server:

```sh
npm run dev
```

Before submitting a pull request, run:

```sh
npm run typecheck
npm run typecheck:e2e
npm run test:run
npm run build
npm run verify:public
npm run verify:dist
npm run check:licenses
npm run verify:reproducible
```

For the committed Chromium browser journeys, install the Playwright Chromium binary once and run:

```sh
npx playwright install chromium
npm run test:e2e
```

Do not claim that linting, broad browser certification, or an independent security audit has run unless the repository contains and executes that evidence. The committed Playwright suite covers Chromium desktop and mobile-emulation journeys; it is not cross-browser certification.

## Design and product constraints

Contributions should:

- work on narrow mobile screens and desktop layouts;
- retain simplified Chinese, traditional Chinese, and English behavior when user-facing text changes;
- keep language selection available on the first screen;
- preserve typed and handwritten writing, accessible text, A4 printing, and offline recovery paths;
- avoid defaulting the recipient to “妈妈” or any other relationship;
- avoid gamification, engagement pressure, sentiment scoring, ads, tracking, and generated replies;
- keep destructive actions explicit, understandable, and recoverable where the data model permits;
- update threat, privacy, backup, deployment, and migration documentation when their assumptions change.

Historical design images, when present in a development workspace, are references rather than tests and are not automatically authoritative over the current application.

## Security-sensitive changes

Changes to encryption, key derivation, key storage, IndexedDB schema, backup parsing, service workers, CSP, imports, deletion, or multi-tab behavior require focused tests and a clear threat-model note. Do not replace established cryptographic primitives with custom algorithms.

Backup compatibility is a user-data contract. If a format or KDF parameter changes, retain a tested migration/import path and add a non-sensitive golden fixture. Imports must authenticate and validate the entire payload before replacing existing records.

Dependencies and external network requests require justification. Prefer browser capabilities and local assets. A new network destination must be reflected in the CSP, privacy disclosure, threat model, deployment documentation, and tests.

## Pull requests

Keep each pull request reviewable. Explain the user-facing outcome, security and privacy impact, compatibility impact, manual checks, and automated commands run. Include screenshots only when they contain synthetic content. Update `CHANGELOG.md` for user-visible or compatibility-relevant changes.

By contributing, you state that you have the right to submit the work and license it under the repository's GNU AGPL-3.0-or-later terms. Third-party material must retain its notices and use a compatible license. The project does not currently require a separate contributor license agreement.

## Conduct

Participation is governed by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). The subject of this product can be emotionally sensitive; review other people's wording with particular care and do not ask contributors to reveal personal experiences as proof of a product need.

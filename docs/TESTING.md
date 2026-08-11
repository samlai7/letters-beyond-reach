# Testing

## Current automated baseline

The repository contains 53 Vitest cases covering cryptographic helpers, locale preference behavior, recovery UI, application lifecycle boundaries, local-calendar rollover and resume behavior, editor save recovery and long-letter layout, two-stage backup preview, IndexedDB atomic operations, and vault integration against `fake-indexeddb`. The application tests exercise delayed unlock while hidden, continued restore-marker revalidation, source-aware Settings return, browser-history save failure, the unsaved-change unload guard, and draft-intent conflicts. The database and vault suites exercise encrypted persistence, draft/seal/delete flows, recipient-reference invariants, explicit empty-draft reassignment, atomic draft replacement, passphrase transitions, generation reservation/invalidation, generation-checked reset, blocked deletion, conflict handling, non-destructive backup inspection, backup authentication, tamper rejection, atomic recovery, and non-destructive cancellation of an interrupted restore.

A Playwright suite runs the built production application in desktop Chromium and a Chromium mobile emulation. It covers first-screen language placement, the core local letter journey and reload recovery, local-midnight draft-date rollover with a sealed-date freeze, the persistent collapsible writing sidebar and compact mobile prompts, draft-recipient conflict safety and Settings continuity, backup-reminder freshness, non-destructive backup preview, high-impact axe accessibility checks on home/settings, reviewed preview headers, service-worker offline reopening, key-change and restore behavior across two tabs, hidden-page locking and fresh unlock, unreadable-vault recovery, and A4 mixed typed/vector-handwriting print output. At the current verified workspace revision, `npm run test:e2e` reports 20 passed cases and eight intentional mobile-project skips: the header, three multi-tab/hidden-lock, offline, recovery, PDF/print, and desktop download/reminder contracts run once in desktop Chromium instead of being duplicated in mobile emulation. Treat that count as a snapshot, not a permanent target.

Repository verification scripts also check the public-file boundary and official-registry lockfile, production CSP/manifests/service-worker output, the dependency-license allowlist, and deterministic output across two consecutive builds.

This is useful evidence, but it is not broad cross-browser certification, full accessibility conformance, comprehensive print validation, deployment-header verification, penetration testing, or an independent security audit. Do not describe it as certification.

## Required local checks

Install exactly the lockfile graph and run:

```sh
npm ci
npm run typecheck
npm run typecheck:e2e
npm run test:run
npm run build
npm run verify:public
npm run verify:dist
npm run check:licenses
npm run verify:reproducible
```

Install the pinned Playwright Chromium binary once, then run the browser suite:

```sh
npx playwright install chromium
npm run test:e2e
```

The production build already runs type checking again. CI reads the Node 22.23.1 release baseline from `.nvmrc`, runs the repository/artifact/license/reproducibility checks, installs Chromium for desktop and mobile-emulation journeys, and performs a high-severity npm audit. Registry and vulnerability results can change over time; a clean audit is not proof that dependencies are safe.

There is no committed lint command at present. Do not invent one in release evidence. Playwright currently exercises Chromium only; continue to record manual Firefox and Safari/WebKit results separately rather than implying they ran in CI.

## Test-data policy

All automated and manual testing must use synthetic content:

- fictional recipient names;
- generated letter text without real personal history;
- generated handwriting paths;
- unique throwaway passwords;
- disposable browser profiles and generated backups.

Never upload a real letter, real handwriting, `.jiyuan` backup, backup password, vault password, IndexedDB dump, browser profile, printout, or screenshot with personal content to an issue, pull request, CI artifact, or third-party testing service.

## Manual acceptance matrix

Before a release, test at least one supported Chromium, Firefox, and WebKit/Safari-family browser where the required APIs are available. Record exact browser/OS versions and any skipped case rather than claiming broad support.

### Responsive and language

- Use a narrow phone viewport around 320 CSS pixels and a desktop viewport around 1440 CSS pixels.
- Verify the first screen exposes language selection before entering settings.
- Verify the desktop/tablet writing sidebar can collapse and reopen without changing the draft, and that the mobile prompt disclosure remains independent.
- Exercise simplified Chinese, traditional Chinese, and English, including long strings, dates, dialogs, empty states, print headers, and installed-app manifest naming.
- Verify no recipient defaults to “妈妈” or another relationship.
- Check keyboard-only navigation, visible focus, dialog focus handling, zoom/reflow, reduced motion, accessible names, and contrast.

### Core journey

- Create, rename, switch, and conditionally delete fictional recipients.
- Create typed, handwritten, and mixed-content letters.
- Reload during editing and verify the last confirmed autosave; also exercise an abrupt close to document the residual loss window.
- Force a save failure, verify in-app navigation stays on the editor, the generic browser unload confirmation is requested, retry succeeds, and the confirmation is then removed.
- Confirm the two-step seal flow and that a sealed letter cannot be edited.
- Re-read, start another letter, and permanently delete.
- Verify private mailbox cards do not expose body previews.

### Locking and concurrency

- Enable passphrase mode with a throwaway high-entropy value, reload, unlock with correct and incorrect inputs, change it, and disable it.
- Put a passphrase-protected page in the background and confirm it locks; test page-hide/back-forward-cache behavior where supported.
- Open two tabs, observe the presence warning, attempt conflicting edits, and confirm stale revisions fail without silent overwrite.
- Change a passphrase and restore a backup while another tab is open; confirm the other tab drops its key immediately and that a non-cooperating stale session still fails the vault-generation check on write.
- Repeat in a browser without `BroadcastChannel` support if that environment is claimed; record the reduced warning behavior.

### Backups and recovery

- Export a new `.jiyuan` file and restore it into a disposable vault.
- Test wrong passwords, changed ciphertext, changed IV, truncated JSON, extra keys, unsupported versions, duplicate IDs, missing recipient references, excessive counts, and a file over 25 MiB.
- Confirm an ordinary failed import leaves the current encrypted records byte-for-byte unchanged.
- Exercise unreadable-vault recovery and verify that the external backup remains available until the new vault is checked.
- Simulate an interrupted normal restore, cancel its restore-only generation, and verify that the original encrypted records reopen unchanged.
- Read every supported versioned golden fixture; never use a personal backup as a fixture.

### Offline and updates

- Start from an empty disposable profile, load online once, then reopen installed and browser modes offline.
- Verify navigation fallback and every precached icon, manifest, script, and style.
- Deploy a second build and observe service-worker waiting/activation behavior with an older tab open.
- Roll back to the known-good build and confirm mixed-version assets are not served.
- Inspect the network panel: normal writing, locking, reading, backup, and print actions must not send letter content or make third-party requests.

### Print and PDF

- Test A4 output for short and long typed letters, multiple handwritten pages, and mixed typed/handwritten content.
- Confirm typed text remains searchable/selectable in a saved PDF and handwriting remains legible as scalable output.
- Check page breaks, margins, clipping, titles, dates, blank pages, print backgrounds, and browser-specific headers/footers.
- Confirm the privacy warning and treat generated PDF files and print queues as plaintext.

### Deployed security profile

- Verify HTTPS and every header in [DEPLOYMENT.md](DEPLOYMENT.md) on the actual public URL, not only Vite preview.
- Confirm `frame-ancestors 'none'` is in the response header and embedding fails.
- Confirm production script and style CSPs contain no `unsafe-inline`.
- Confirm the current build works at `/` and is not advertised as subpath-compatible.
- Review host/CDN logs and operator privacy disclosure; do not assume no logs exist.

## Evidence to retain

For a release, retain command results, revision, Node version, dependency lockfile digest, browser/OS matrix, header capture, synthetic screenshots where needed, and hashes of distributed artifacts. Sanitize paths and machine names. Do not retain real user data as evidence.

## Adding tests

Security and compatibility fixes should begin with a failing regression test when practical. Prefer assertions on observable contracts over implementation details. Cryptographic tests should cover parameter lengths, extractability, AAD/tamper failure, and compatibility; they must never claim that test vectors alone establish overall security.

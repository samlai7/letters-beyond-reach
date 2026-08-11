# Release checklist

No public release should be inferred from this checklist or from the package version. Complete and record each applicable item for the exact revision being released.

## 1. Ownership, legal, and community readiness

- [ ] Confirm who is authorized to release and sign artifacts.
- [ ] Record an accurate copyright-holder name and year if a collective project notice is used; do not infer identity from a local account or repository handle.
- [ ] Verify `LICENSE` is the official GNU AGPL version 3 text and project notices state AGPL-3.0-or-later.
- [ ] Review `NOTICE.md`, `docs/THIRD_PARTY_NOTICES.md`, and the dependency license inventory against the lockfile and shipped bundle.
- [ ] Confirm every included image, icon, font, text, and generated artifact may be redistributed; remove personal or test artifacts from the release tree.
- [ ] Review `docs/TRADEMARKS.md` and avoid implying endorsement of forks.
- [ ] Enable private vulnerability reporting and verify that the Code of Conduct points to GitHub's current private abuse-reporting flow without publishing a personal mailbox by default.
- [ ] Publish a real operator contact and deployment-specific privacy/log-retention notice.
- [ ] Configure a visible Corresponding Source link for the exact running version; do not ship a placeholder repository URL.

## 2. Claims and documentation

- [ ] Keep the statement that the project has **not undergone an independent security audit** unless a verifiable audit is actually published.
- [ ] Confirm `.github/SECURITY.md`, `docs/PRIVACY.md`, `docs/KNOWN_LIMITATIONS.md`, threat model, cryptography, backup, deployment, and testing docs match the code.
- [ ] Confirm public copy does not call device mode a login boundary, zero-knowledge system, or protection from hostile same-origin code.
- [ ] Disclose offline password guessing, clear metadata, host/CDN logging, plaintext print/PDF copies, deletion limits, autosave risk, and root-path-only deployment.
- [ ] Confirm product copy makes no guaranteed clinical, therapeutic, grief-recovery, or “energy” outcome claim.
- [ ] Move completed changes from `Unreleased` to the release entry and set the real release date only at publication.

## 3. Source and dependency hygiene

- [ ] Review the complete tracked-file list from a clean checkout.
- [ ] Confirm no `.env`, token, certificate, private key, browser profile, local log, IndexedDB dump, `.jiyuan` backup, PDF, real letter, or personal screenshot is tracked.
- [ ] Review every lockfile and dependency diff; justify new runtime dependencies and network destinations.
- [ ] Confirm package metadata does not claim a repository, author, funding destination, homepage, or support address that has not been established.
- [ ] Resolve or consciously accept high/critical dependency advisories and document exceptions.
- [ ] Confirm third-party license notices and source-offer obligations are satisfied in source and distributed artifacts.

## 4. Reproducible verification

From a clean checkout using the Node version in `.nvmrc`:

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
npm run test:e2e
npm audit --registry=https://registry.npmjs.org --audit-level=high
```

- [ ] All commands pass and their output is retained without personal paths or data.
- [ ] CI passes on the Node 22.23.1 release baseline declared by `.nvmrc` and permitted by `package.json`.
- [ ] CodeQL completes and findings are triaged.
- [ ] The exact clean revision produces the files being released.
- [ ] Generate and retain checksums for release artifacts.
- [ ] Generate an SBOM or equivalent locked dependency inventory when the release channel supports it.

## 5. Security and compatibility gates

- [ ] Run all manual checks in [TESTING.md](TESTING.md) with synthetic data.
- [ ] Confirm cryptographic random values, IV length, salt length, AAD, KDF ranges, and key extractability tests.
- [ ] Restore every supported non-personal golden backup fixture.
- [ ] Test wrong-password, tampered, truncated, oversized, duplicate, and unsupported backup cases.
- [ ] Confirm ordinary failed import leaves the current vault unchanged.
- [ ] Cancel a synthetic interrupted restore and confirm the original vault reopens without record changes.
- [ ] Test device-to-passphrase, passphrase change, passphrase-to-device, background lock, and forgotten-password recovery flows.
- [ ] Test two-tab conflicts, immediate invalidation lock after key/restore changes, generation rejection of stale sessions, and the reduced behavior where `BroadcastChannel` is unavailable.
- [ ] Review any IndexedDB schema or backup-format migration for rollback and forward/backward compatibility.

## 6. User experience gates

- [ ] Test at approximately 320 px and 1440 px widths without clipping or hidden critical actions.
- [ ] Test simplified Chinese, traditional Chinese, and English, including first-screen language selection and localized manifest behavior.
- [ ] Confirm no default recipient such as “妈妈”.
- [ ] Test keyboard access, focus, dialogs, reduced motion, zoom/reflow, accessible names, and contrast.
- [ ] Test typed, handwritten, and mixed letters through write, autosave, pause/resume, draft-recipient conflict, seal, read, write-another, delete, backup inspection, and restore.
- [ ] Check A4 printing/PDF output across claimed browsers and disclose that output is plaintext.

## 7. Production deployment

- [ ] Deploy one complete immutable build to the origin root, not a subpath.
- [ ] Verify HTTPS and redirects.
- [ ] Verify CSP, `frame-ancestors`, Permissions Policy, Referrer Policy, nosniff, and frame denial on the public URL.
- [ ] Verify caching: HTML, service worker, and manifests revalidate; hashed assets may be immutable.
- [ ] Verify correct MIME types for JavaScript, CSS, SVG/PNG, manifests, and `sw.js`.
- [ ] Test first load, install, offline reopen, update with an old tab open, and rollback.
- [ ] Inspect normal-use network traffic for third-party requests or letter content.
- [ ] Confirm operator logging and retention match the published deployment privacy notice.
- [ ] Confirm the public source link resolves to the Corresponding Source for the deployed revision.

## 8. Publication and follow-up

- [ ] Tag the exact verified commit only after all blocking items pass.
- [ ] Publish release notes that distinguish features, fixes, security changes, migrations, and known limitations.
- [ ] Attach only reviewed artifacts, checksums, and optional SBOM—never real letters or backups.
- [ ] Verify the downloadable artifact from the public release, not only the local build.
- [ ] Monitor the configured private security channel and dependency alerts.
- [ ] Retain the prior known-good artifact and rollback instructions.
- [ ] Re-run header, offline, backup, and source-link checks after CDN propagation.

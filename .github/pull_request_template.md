## Outcome

<!-- What changes for the person using the app? Keep examples fictional. -->

## Why

<!-- Describe the user need, defect, or maintenance reason. -->

## Verification

- [ ] `npm run typecheck`
- [ ] `npm run typecheck:e2e`
- [ ] `npm run test:run`
- [ ] `npm run build`
- [ ] `npm run verify:public`, `npm run verify:dist`, and `npm run check:licenses`
- [ ] `npm run verify:reproducible`
- [ ] `npm run test:e2e` when the change can affect browser behavior
- [ ] Relevant mobile and desktop checks
- [ ] Relevant simplified Chinese, traditional Chinese, and English checks
- [ ] Relevant print, offline, install, backup, lock, and multi-tab checks

List exact browsers, operating systems, commands, and any checks not run:

## Privacy and safety

- [ ] This change and its evidence contain only synthetic letter content and disposable backups.
- [ ] No real letter, handwriting, password, browser profile, IndexedDB dump, `.jiyuan` file, or personal screenshot is attached.
- [ ] New network destinations, permissions, telemetry, logs, or third-party assets are absent—or are explained and documented below.
- [ ] Security-sensitive details are being handled privately under `.github/SECURITY.md`, not disclosed in this pull request.

## Compatibility and documentation

- [ ] Existing local vaults and versioned backups remain readable, or a tested migration is included.
- [ ] Security, privacy, threat-model, cryptography, backup, deployment, testing, and limitation docs are updated where assumptions changed.
- [ ] `CHANGELOG.md` is updated for user-visible or compatibility-relevant changes.
- [ ] Third-party licenses and notices are updated for dependency or asset changes.

## Risk and rollback

<!-- Identify the likeliest failure, affected data, and a safe rollback. Do not include secrets or personal content. -->

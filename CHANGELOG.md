# Changelog

All notable changes to this project will be documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Version numbers are intended to follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once public releases begin.

## [Unreleased]

### Added

- Product-led Chinese and English READMEs with independently localized, privacy-reviewed desktop and mobile screenshots generated from explicitly fictional content.
- English is now the default repository introduction, with the complete simplified-Chinese introduction retained as `README.zh-CN.md`.
- A cleaner repository layout that keeps community health files under `.github/` and supporting product, engineering, privacy, and legal documentation under `docs/`.
- Public-maintenance policies covering security, privacy, contributions, community conduct, trademarks, third-party notices, and known limitations.
- Technical documentation for architecture, threat boundaries, cryptography, backups, deployment, testing, and releases.
- Repository hygiene, continuous integration, CodeQL scanning, dependency updates, and issue and pull-request templates.

### Fixed

- Editing drafts now show the current local calendar day, update at local midnight or when the page resumes, and keep the date fixed once the letter is sealed.

## [0.1.0] - Unreleased

This section describes the initial release candidate. It is not evidence that `0.1.0` has been published or independently audited.

### Added

- Local-first writing for typed and handwritten letters on mobile and desktop.
- Simplified Chinese, traditional Chinese, and English interfaces with first-screen language selection.
- Recipient management, one autosaved draft, two-step sealing, private mailbox reading, postscripts, and permanent deletion.
- A persistent, accessible collapsible writing sidebar on desktop and tablet layouts, with the existing compact prompt disclosure retained on mobile.
- A4 print and PDF-oriented layouts, including searchable typed text and vector handwriting.
- IndexedDB storage with AES-GCM-encrypted record payloads, default device mode, and optional passphrase mode.
- Password-protected encrypted `.jiyuan` backups with authenticated validation before replacement.
- Installable, offline-capable PWA assets without runtime analytics, third-party fonts, or a letter-content API.

### Security

- Documented that the project has not undergone an independent security audit.
- Documented same-origin limits of device mode, offline password guessing, metadata leakage, host logging, print/PDF exposure, and root-path deployment constraints.
- Added per-vault generations so sessions opened before a password change, restore, or reset cannot write stale data.
- Added cooperative cross-tab invalidation, background locking for passphrase-protected vaults, and conflict-safe draft writes.
- Added an authenticated recovery path for unreadable local vaults and strict bounds/schema checks for backup files.
- Raised new private passphrases and backup passwords to a 12-character minimum while retaining read compatibility with earlier version-1 backups.
- Added strict production security headers and deterministic public-boundary checks.
- Added desktop-and-mobile core and accessibility journeys, plus desktop-only checks for preview headers, offline reopening, cross-tab and hidden-page locking, unreadable-vault recovery, and vector print output.

# Changelog

All notable changes to this project will be documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Version numbers are intended to follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once public releases begin.

## [Unreleased]

No changes are recorded after v0.2.0.

## [0.2.0] - 2026-08-11

This section describes the v0.2.0 source release. It does not by itself establish a hosted service or an independent security audit.

### Added

- A home-screen continuation state that reveals neither the unfinished letter's recipient nor its text, plus an explicit path to start another letter.
- A shared two-stage draft-intent flow across the home screen, editor, mailbox, and sealed-letter reader. The safe default continues the existing draft; permanent loss requires a second confirmation.
- Save-failure recovery with an explicit retry and a typed-text clipboard rescue path. Long typed letters now grow with the paper instead of scrolling inside the text field.
- Source-aware Settings navigation, preserving the current writing context and restoring a reasonable editor scroll position.
- A quiet, session-scoped backup reminder that becomes relevant again after a newer letter is sealed.
- Non-destructive encrypted-backup inspection and a content-free comparison of current and backup mailbox counts before an explicit replacement confirmation.
- A staged product review and v0.2 acceptance contract under `docs/product/`.
- Focused regression coverage for draft ownership, settings continuity, save recovery, long letters, backup freshness, backup preview, local-date rollover, and desktop/mobile journeys.

### Changed

- System actions now describe their actual state changes: pause, seal and put away, write another letter, leave for now, and remind next time. They no longer imply delivery, a linked postscript, therapeutic progress, or guaranteed storage safety.
- Device-oriented privacy copy now says the mailbox is stored in the current browser and not uploaded.
- The first sealed letter appears before the optional backup task in the mailbox.
- Editing drafts show the current local calendar day, update at local midnight or when the page resumes, and keep the date fixed once the letter is sealed.
- Product documentation now presents English by default, retains a complete simplified-Chinese introduction, and uses independently localized screenshots made only from explicitly fictional content.

### Security and integrity

- Ordinary autosave can no longer change the recipient of an existing draft, even if a UI caller is faulty.
- Empty-draft reassignment and permanent draft replacement use explicit compare-and-swap operations that recheck the recipient, revision, and vault generation atomically.
- Backup inspection authenticates and validates the file without rotating keys, changing records, or touching the current vault; confirmation still repeats validation before the existing atomic import.
- IndexedDB schema version 1, encrypted-record AAD, and `.jiyuan` backup version 1 remain unchanged and compatibility-tested.

## [0.1.0] - Unreleased

This section describes the initial release candidate. It is not evidence that `0.1.0` has been published or independently audited.

### Added

- Local-first writing for typed and handwritten letters on mobile and desktop.
- Simplified Chinese, traditional Chinese, and English interfaces with first-screen language selection.
- Recipient management, one autosaved draft, two-step sealing, private mailbox reading, follow-up letters, and permanent deletion.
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

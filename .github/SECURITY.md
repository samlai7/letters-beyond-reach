# Security policy

## Security status

This project has **not undergone an independent security audit**. Its cryptographic design and implementation should be treated as reviewable engineering work, not as a certification or guarantee. See [the threat model](../docs/THREAT_MODEL.md), [cryptography notes](../docs/CRYPTOGRAPHY.md), and [known limitations](../docs/KNOWN_LIMITATIONS.md) before relying on it for sensitive material.

There is no published stable release at this time. Security fixes are made on the development branch until a release is tagged. When releases exist, this table must be updated with the branches or versions receiving fixes.

| Version | Supported |
| --- | --- |
| Unreleased development branch | Yes |
| Published tagged releases | None yet |

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Use the repository host's private vulnerability-reporting feature from the repository's **Security** page. Private reporting must be enabled before this repository is announced publicly.

If no private channel is visible, do not post exploit details, passwords, real letters, encrypted backups, browser-profile data, or IndexedDB dumps in an issue. A missing private channel is a release blocker; maintainers must configure one before accepting sensitive reports.

A useful report contains:

- the affected revision or release;
- the browser, operating system, and deployment model;
- a minimal reproduction using synthetic content only;
- the security impact and the assumptions needed to reproduce it;
- any suggested mitigation, if known.

Maintainers should acknowledge privately, reproduce the issue, agree on a disclosure window with the reporter, and publish a fix and advisory when appropriate. No fixed response-time guarantee is currently offered.

## In scope

Examples include:

- plaintext letter content reaching the network or durable storage unexpectedly;
- bypassing vault passphrase or backup authentication;
- record or backup tampering that is accepted as authentic;
- cross-site scripting, unsafe service-worker behavior, or security-header regressions;
- destructive import, deletion, or concurrency behavior that violates documented guarantees;
- dependency or build-pipeline compromise affecting distributed artifacts.

## Important boundaries

The default **device mode** is designed for encryption at rest, not for access control. Its non-extractable wrapping key and wrapped data key are stored in the same browser origin, so the vault opens automatically. It does not defend against malicious same-origin JavaScript, a compromised hosting origin, a hostile browser extension, an unlocked device, or an attacker controlling the browser profile.

Passphrase and backup protection use PBKDF2-HMAC-SHA-256. An attacker who obtains the stored wrapped key or an encrypted backup can attempt guesses offline; weak passwords remain weak. There is no password recovery service.

Letter bodies, recipient names, and handwriting paths are encrypted in IndexedDB. Some structural metadata remains observable, including record type, storage key, revision, ciphertext length, application preferences, and encrypted-backup parameters. Hosting and CDN operators can also retain ordinary request logs such as IP address, user agent, timestamps, and requested asset paths.

Printed letters and PDFs are plaintext outside the vault. Browser storage deletion may not amount to forensic erasure on every storage device or backup system.

## Deployment responsibilities

Security properties depend on the exact files served. Production operators must:

- use HTTPS;
- serve the security headers documented in [deployment guidance](../docs/DEPLOYMENT.md), rather than relying only on HTML meta tags;
- deploy at the web origin root unless the application's absolute paths are changed and retested;
- preserve the no-runtime-API and no-third-party-resource architecture unless the privacy policy and threat model are deliberately updated;
- publish the Corresponding Source offer required for a modified network deployment under the GNU AGPL;
- state their own logging, retention, incident-response, and contact practices.

## Handling reports and test data

Security tests and disclosures must use generated names, generated letter text, generated handwriting, and disposable browser profiles. Never upload a real `.jiyuan` backup or real letter to an issue, pull request, CI artifact, screenshot, or third-party analysis service.

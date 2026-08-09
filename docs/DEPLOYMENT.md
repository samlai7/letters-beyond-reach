# Deployment

## Supported shape

The current product is a static Vite PWA intended for a dedicated HTTPS origin or the root path of an existing origin. It does not require a letter-content API or server-side database.

The build is **root-path only**. The HTML, service-worker registration, precache entries, icons, manifest `start_url`, and manifest scope use absolute paths beginning with `/`. Deploying under `/some/subpath/` without source changes will break installation, caching, or asset loading. Subpath support is a code-and-test change, not a hosting toggle.

## Build

Use the Node.js version in `.nvmrc` and the committed lockfile:

```sh
npm ci
npm run typecheck
npm run test:run
npm run build
```

Deploy the generated `dist/` directory from a clean, reviewed revision. Do not deploy `node_modules`, local browser profiles, `.jiyuan` files, screenshots containing real content, `.env` files, or development logs.

For a public network deployment, set these build-time values to the exact public source revision:

```sh
export VITE_SOURCE_URL="<exact public HTTPS source URL for this revision>"
export VITE_SOURCE_REVISION="<exact tag or commit>"
npm run build
```

The settings screen shows the corresponding-source link only when `VITE_SOURCE_URL` is non-empty. The repository's `.env.example` intentionally contains no invented repository address. Do not deploy a placeholder URL.

After building the public artifact, enforce the link in the verification gate:

```sh
REQUIRE_SOURCE_LINK=1 npm run verify:dist
```

## HTTPS

Production must use HTTPS. Web Crypto, service workers, origin isolation, and safe updates all depend on a secure context and a correctly controlled origin. Redirect HTTP to HTTPS and avoid mixed content.

The included `vercel.json` opts the chosen host into one year of HSTS without `includeSubDomains`. Review that commitment for the real host before deployment: the host must remain HTTPS for the advertised lifetime. Add `includeSubDomains` only after confirming that every subdomain can make the same commitment; otherwise remove or shorten the template policy before first public launch.

## Required response headers

Vite's development and preview servers demonstrate the intended headers, but most static hosts do not read `vite.config.ts`. Configure the production host or reverse proxy explicitly.

Recommended production responses:

```text
Content-Security-Policy: default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self'; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; frame-src 'none'; frame-ancestors 'none'
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
```

The built HTML also contains a meta CSP with `connect-src 'none'`. The response header intentionally permits same-origin connections so the service worker can fetch and populate the static app shell. Do not weaken other directives merely to make a deployment warning disappear.

`frame-ancestors` works only in an HTTP response header; a meta tag is not a substitute. Verify headers on the real public URL after all CDN and proxy layers.

A bare static-host product that cannot set custom response headers—including an unproxied default GitHub Pages setup—does not satisfy this deployment profile. Choose a host or controlled proxy that can attach and preserve the headers. This repository does not assume or endorse a particular provider.

## Cache policy

Use different policies for entry points and content-addressed assets:

| Path class | Suggested policy | Reason |
| --- | --- | --- |
| `/index.html` and `/` | `no-cache` or short revalidation | allows the browser to discover new builds |
| `/sw.js` | `no-cache` and no immutable caching | service-worker update checks must see new bytes |
| `/*.webmanifest` | `no-cache` or short revalidation | localized name and icon metadata can change |
| `/assets/<hashed-name>` | `public, max-age=31536000, immutable` | filename changes with content |
| icons and other unhashed files | revalidate or use a conservative lifetime | URLs may stay stable while bytes change |

The service worker precaches an exact build-generated app shell under a content-derived cache name. A new worker may wait until old pages release the previous worker. Test update and rollback behavior; do not assume a deploy instantly replaces every open tab.

Never make HTML or `sw.js` permanently immutable. Do not mix assets from different builds during an atomic deploy.

## Privacy and logging

The unmodified client does not send letter content to an application API, but opening and updating the site still reaches the host. Hosting, CDN, WAF, and proxy logs may contain IP addresses, user agents, timestamps, request paths, and error details.

Before public launch, the operator must publish deployment-specific privacy information covering:

- operator identity and a real contact channel;
- processors such as host or CDN;
- what request and security logs are retained and for how long;
- the applicable jurisdiction and user-request process;
- any modifications that add analytics, monitoring, APIs, cookies, or third-party assets.

Do not configure error pages, analytics, session replay, or support uploads that capture letter text without an explicit new design and disclosure.

## GNU AGPL network obligations

The code is offered under GNU AGPL-3.0-or-later. If users interact remotely with a modified version over a network, section 13 requires a prominent opportunity to receive the Corresponding Source for that running version. Before a public deployment, configure a visible source link that points to the exact public repository/revision or an equivalent compliant source offer.

No repository URL is hard-coded in these documents because none has been established here. Launching without a real source destination is a release blocker. Preserve `LICENSE`, `NOTICE.md`, third-party notices, and applicable copyright information in distributions.

## Operational checklist

1. Build from a clean checkout with the lockfile and supported Node version.
2. Review the dependency diff and generated `dist/` file list.
3. Upload one complete build atomically to the origin root.
4. Verify HTTPS, MIME types, CSP and all response headers with the public URL.
5. Confirm `/sw.js`, all localized manifests, icons, and hashed assets return the intended build.
6. Test first load, install, offline reopen, online update, and rollback in a disposable browser profile.
7. Test backup export/import and A4 print using synthetic content.
8. Confirm no runtime request leaves the origin during normal use.
9. Confirm the visible Corresponding Source link and operator privacy/contact information.
10. Retain the prior known-good artifact and a documented rollback procedure.

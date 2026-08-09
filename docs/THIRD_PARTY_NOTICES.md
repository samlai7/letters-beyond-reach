# Third-party notices

This project depends on third-party software. Those components remain under their own licenses; the project license does not replace them.

## Runtime components

The production application currently bundles:

| Component | License | Upstream |
| --- | --- | --- |
| React | MIT | `react` package |
| React DOM | MIT | `react-dom` package |
| Scheduler | MIT | `scheduler` package, included through React DOM |

React, React DOM, and Scheduler carry the following common notice:

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Consult the installed packages and lockfile for exact versions and any package-specific notices.

## Development and test components

Build and test dependencies are declared in `package.json` and fixed by `package-lock.json`. Their current license identifiers include MIT, ISC, MIT-0, Apache-2.0, BSD-2-Clause, BSD-3-Clause, MPL-2.0, and CC-BY-4.0. `caniuse-lite`, used by the development toolchain, identifies its data under CC-BY-4.0.

`@playwright/test` is used for browser automation and is licensed under Apache-2.0. `@axe-core/playwright` and its `axe-core` dependency are used for accessibility checks and identify their license as MPL-2.0. `fake-indexeddb` is used for automated storage tests and is licensed under Apache-2.0. These development tools are not bundled into the production application.

The lockfile is the authoritative inventory for exact versions. Before each release, maintainers must regenerate a license report from a clean install and review any new or changed license; this document is not a substitute for that check.

## Community documentation

`.github/CODE_OF_CONDUCT.md` is adapted from Contributor Covenant version 2.1 and retains its attribution. Contributor Covenant 2.1 is licensed under Creative Commons Attribution 4.0 International (`CC-BY-4.0`).

## Icons, fonts, and network resources

The application does not load third-party fonts, analytics, advertisements, or icon packages at runtime. Interface SVG paths are maintained in the source tree and the application uses local system font stacks. If any asset is later derived from a third-party source, its provenance and license must be recorded here before release.

## Distribution requirement

When distributing a production bundle, make the applicable third-party notices available with that bundle or from a clearly linked legal-notices page. A source-tree notice alone may not satisfy every third-party license for every form of distribution.

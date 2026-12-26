# Contributing to jiwa

Thank you for your interest in contributing to `jiwa`. This guide covers architectural guardrails, verification gates, licensing, and our Contributor License Agreement.

## Architecture & Verification

Before opening a pull request, preserve the core layer boundaries:

1. **Pure Go Core (`pkg/core`):** Keep it stdlib-only with exact rational beat arithmetic (never floating-point beats) and zero DOM, browser, or network side effects.
2. **Command-Driven Web UI (`web/`):** Dispatch every score mutation as a typed Command to `pkg/core` rather than mutating the musical AST directly.
3. **Delegated Engraving (`Engraver` port):** Keep Western staff engraving behind the narrow `Engraver` interface (`Score -> RenderedSVG + hit-map`) and keep the semantic AST notation-agnostic.

Run all verification suites locally before submitting:

```bash
go test -race -count=1 ./...
cd web && npm run typecheck && npm test && npm run build && npm run test:e2e
```

## License & Contributor License Agreement (CLA)

`jiwa` is licensed under the **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)** — see [LICENSE](./LICENSE).

To keep `jiwa` sustainably maintained while remaining open source, all external contributions require agreement to the following lightweight CLA. By opening a pull request or submitting a patch to `edCariadhy/jiwa`, you confirm that:

1. **Originality and authority:** Your contribution is your original work (or you have explicit permission to submit it under these terms) and does not knowingly infringe third-party rights.
2. **Retained ownership:** You retain copyright ownership of your contribution.
3. **Grant of rights:** You grant the project maintainer (Edgar Malewi Cariadhi) a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright and patent license to reproduce, prepare derivative works of, publicly display, publicly perform, sublicense, and distribute your contribution under `AGPL-3.0-only` as well as alternative open-source or commercial licenses.
4. **No warranty:** Unless required by applicable law, your contribution is provided on an "AS IS" basis without warranties or conditions of any kind.

Maintainers may ask contributors to include an explicit confirmation line (for example, `I agree to the jiwa CLA in CONTRIBUTING.md.`) in the pull request description before merging.

## Third-Party Runtime Notices

- **Verovio (`verovio@4.5.1`):** Dynamically loaded under `web/public/vendor/verovio/` and licensed under `LGPL-3.0-only` ([rism-digital/verovio](https://github.com/rism-digital/verovio)). Keep upstream attribution and license metadata intact when updating vendored builds.

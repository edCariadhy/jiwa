# jiwa

A web-native, keyboard-first music score editor backed by a canonical symbolic musical AST.

`jiwa` is a client-heavy open-source score editor built for fast keyboard editing, expressive ensemble playback, and zero-server-cost rehearsal preparation.

## Architecture

`jiwa` strictly separates **musical semantics**, **visual engraving**, and **interactive UI/audio**:

- **`pkg/core/` (Pure Go):** Canonical semantic AST (`Score`, `Part`, `Staff`, `Measure`, `Voice`, `Event`) with stable node IDs, exact rational `Fraction` beat arithmetic (zero floats), validated Command/Mutation engine (auto-rest invariants, undo/redo), and pure `PlaybackCompiler`. Compiles to WebAssembly (`cmd/jiwa-wasm`) and a native CLI (`cmd/jiwa-cli`).
- **`web/` (TypeScript):** Calm single-sheet viewport, SVG overlay (beat cursor, selection highlight, 60fps playhead), Sibelius-style keyboard entry, delegated Verovio WASM staff engraving (`Engraver` port), and Web Audio playback.

## Quick Start

### Prerequisites

- **Go** `1.27+`
- **Node.js** `22+` and **npm**

### 1. Build the Go WASM Core

`web/public/jiwa-core.wasm` is gitignored, so build it from the repo root before starting the web app:

```bash
GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm
```

### 2. Run the Web Editor

```bash
cd web
npm install
npm run dev
```

Open `http://127.0.0.1:4173` in your browser.

### 3. CLI Usage (Optional)

```bash
go run ./cmd/jiwa-cli <validate|replay|compile-playback|lint|import-xml|export-xml|encode-link|decode-link|mcp> [flags] [path|-]

# Run the stateless MCP 2024-11-05 JSON-RPC 2.0 server over stdio
go run ./cmd/jiwa-cli mcp
```

In browser builds, the same stateless MCP router is exposed via `globalThis.__jiwaMcp.handleMcpRequest(jsonStr)`. See [web/public/llms.txt](./web/public/llms.txt) and [web/public/ai.json](./web/public/ai.json) for agent discovery docs and verbatim tool schemas.

## Verification & Tests

Run all three verification suites before submitting changes:

```bash
# Go core, CLI, and WASM protocol tests (with race detector)
go test -race -count=1 ./...

# TypeScript typecheck and Vitest unit/contract suite
cd web && npm run typecheck && npm test

# Playwright end-to-end browser suite (requires built web/dist or dev server)
cd web && npm run build && npm run test:e2e
```

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for architecture guardrails, local verification gates, and our Contributor License Agreement (CLA).

1. **Preserve strict layer boundaries:**
   - Keep `pkg/core` stdlib-only with zero DOM, browser, network, or UI side effects.
   - Dispatch all score edits from `web/` as typed Commands to `pkg/core` — never mutate the musical AST directly.
   - Keep Western staff engraving delegated behind the `Engraver` port (`Score -> RenderedSVG + Map<eventId, BBox>`).
2. **Branch & PR workflow:** Fork or branch from `main`, keep changes focused, and ensure `go test -race -count=1 ./...`, `npm run typecheck`, `npm test`, and `npm run test:e2e` all pass before opening a Pull Request.

## Support jiwa

`jiwa` is free, open-source choral software built for choirs and independent arrangers. If it helps your rehearsals or arrangements, you can support ongoing development through [GitHub Sponsors](https://github.com/sponsors/edCariadhy) or Indonesian QRIS/GoPay tip-jar platforms ([Saweria](https://saweria.co/edCariadhy) · [Trakteer](https://trakteer.id/edCariadhy)).

## License

`jiwa` is licensed under **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)** — see [LICENSE](./LICENSE).

Bundled Verovio WebAssembly assets (`web/public/vendor/verovio/`) are dynamically loaded under **`LGPL-3.0-only`** ([rism-digital/verovio](https://github.com/rism-digital/verovio)).

## Documentation

- [AGENTS.md](./AGENTS.md) — Core architecture rules, stack boundaries, and verification gates.
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Contribution workflow, CLA terms, and third-party notices.
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Shipped foundations and upcoming open-source milestones.
- [docs/epics/single-score-mvp/00-seed.md](./docs/epics/single-score-mvp/00-seed.md) — Seed specification and domain seams for Epic 1.
- [web/public/llms.txt](./web/public/llms.txt) — Static agent discovery guide for `.jiwa.json` v2.0, `Command`, CLI subcommands, browser WASM bridge, and MCP tools.
- [web/public/ai.json](./web/public/ai.json) — Machine-readable MCP `2024-11-05` manifest and verbatim tool JSON Schemas.

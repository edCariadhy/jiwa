# AGENTS.md — jiwa Engineering Rules

> Harness-agnostic architectural guardrails and engineering rules for human contributors and AI coding assistants.

## 1. Core Architecture (Option B)

`jiwa` strictly separates **musical semantics**, **visual engraving**, and **interactive UI/audio**:

1. **Pure Go Core (`pkg/core`):**
   - Owns the canonical semantic musical AST (`Score`, `MeasureMap`, `Part`, `Staff`, `Measure`, `Voice`, `Event`), exact rational beat arithmetic (`Fraction` — **never** floating-point beats), validated Command/Mutation engine (bar auto-rest invariants, undo/redo), and pure timed-event playback compilation.
   - Zero DOM, browser, network, or UI side effects.
   - Dual-target compilation: compiles to WebAssembly (`GOOS=js GOARCH=wasm`) for client-side browser execution and as a native Go CLI/library for headless verification and future agent tooling.
2. **TypeScript Web UI (`web/`):**
   - Owns the score viewport, interactive SVG/Canvas overlay (beat cursor, selection highlight, playback playhead), Sibelius-style keyboard input, and Web Audio SoundFont playback.
   - Never mutates the musical AST directly; all edits dispatch typed Commands to `pkg/core`.
3. **Delegated Staff Engraving (`Engraver` Port):**
   - Delegate Western staff engraving behind a narrow `Engraver` port (`Score -> RenderedSVG + Map<eventId, BBox>`) using an existing open-source engraver (**Verovio WASM** via MEI-to-SVG or **VexFlow**).
   - Do **not** build a custom Western staff-engraving engine from scratch in Epic 1+.
   - Keep the semantic AST strictly notation-agnostic (pitch, key, rational duration, lyrics) so alternative renderers (such as Indonesian numbered musical notation / *notasi angka*) can be added later without altering the AST.
   - Keep *notasi angka* strictly as an optional pluggable Lens Extension with zero core/default UI footprint (not a main feature or default toolbar control).
   - **Cache-bust unbundled runtime assets:** Any static asset fetched alongside Vite-hashed JS (such as `jiwa-core.wasm` and `wasm_exec.js`) must carry a build-time content hash query parameter (`?v=<sha256>`) to prevent JS↔WASM version skew behind CDN caches.

## 2. Clean Repository & Spec Conventions

- Keep specifications under `docs/epics/<slug>/` as plain Markdown and text-native diagrams (`Mermaid` or optional `.c4`) with zero proprietary YAML frontmatter or workflow state files.
- Give every structural AST node a stable ID (`measureId`, `voiceId`, `eventId`) so UI hit-testing, audio playhead sync, and future agentic diffs stay deterministic.

## 3. Deterministic Verification Gates

Before marking any task complete:
1. **Go Core:** `go test -race -count=1 ./...` passes with pure unit, invariant, and golden fixture tests.
2. **Engraving Contract:** Every AST `eventId` in a rendered score resolves to a valid non-zero bounding box in the hit-map.
3. **Web UI:** TypeScript typecheck, unit tests, and end-to-end keyboard/playback browser checks pass with zero errors. Demo and golden-score E2E tests must invoke the real user entry point (e.g., clicking the Demo button) and assert actual rendered musical content (e.g., SVG `g.note` count and score metadata), not just container visibility.

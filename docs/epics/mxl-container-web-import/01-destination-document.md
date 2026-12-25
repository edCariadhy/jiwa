# 01. Destination Document — `mxl-container-web-import`

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)  
> **Workflow Track:** `--type swe` (multi-layer vertical slice: `musicxml-core`, `wasm-cli-bridge`, `web-editor-import`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

---

## Essential Problem & Outcome

### The Problem
Fourteen of the sixteen public-domain scores in `jiwa`'s benchmark corpus (`testdata/corpus/**`) are distributed as compressed MusicXML `.mxl` ZIP containers — the standard interchange format exported by MuseScore, Sibelius, Dorico, CPDL, and OpenScore. Today, `pkg/core/musicxml/import.go` explicitly rejects every `PK\x03\x04` payload with `ErrUnsupportedMusicXML ("compressed .mxl ZIP container is not supported")`, `BrowserFileAdapter.pickTextFile` decodes selected files as UTF-8 text (which corrupts binary ZIP bytes), the WASM bridge (`cmd/jiwa-wasm`) only accepts UTF-8 strings, and the Web UI file picker only accepts `.musicxml,.xml`. As a result, `jiwa` currently scores `4.17%` (`1/24` checks) on `./scripts/goal-corpus-oracle.sh`, with all 14 `.mxl` corpus files and `pillar:mxl-web` blocked.

### Target Outcome & Exit Criterion
Deliver the first end-to-end vertical slice of `corpus-mxl-ensemble-support`: secure, stdlib-only compressed `.mxl` container support from `pkg/core/musicxml` through `cmd/jiwa-cli`, `cmd/jiwa-wasm`, `web/src/core-client`, and `web/src/editor` so real-world `.mxl` scores import, validate, and engrave cleanly in both CLI and live browser sessions.

- **Measurable Exit Criterion:**
  1. **Pure-Go `.mxl` Container Codec (`pkg/core/musicxml`):** `MusicXMLCodec.Import(raw []byte)` transparently detects ZIP containers (`PK\x03\x04`), resolves the root MusicXML score via `META-INF/container.xml` (`<rootfile full-path="...">`) using stdlib `archive/zip` only, enforces path-traversal and zip-bomb bounds safe for real MusicXML compression ratios, and cleans up dangling import spans so `bach-bwv1.6.mxl`, `chorale-with-parallels.mxl`, `monteverdi-madrigal-3-1.mxl`, and `mozart-k155-mvt1.mxl` import and validate cleanly.
  2. **CLI & WASM Binary Parity (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `web/src/core-client`):** `jiwa-cli import-xml <file.mxl>` works directly on `.mxl` files, and the JS↔WASM bridge transfers raw binary `.mxl` bytes (`Uint8Array` / `js.CopyBytesToGo`, keeping string `.musicxml`/`.xml` backward-compatible) without UTF-8 corruption while keeping `gzip -9 jiwa-core.wasm < 2.5 MB` (Gate #2).
  3. **Web UI `.mxl` Upload & Live Pages Pillar (`web/src/editor`):** The Web UI accepts `.mxl`, `.musicxml`, and `.xml` files via the `jiwa ▾` import menu (`Import .musicxml / .mxl…`) and empty-state button, decouples fatal import errors (`data-testid="import-error-banner"`) from non-fatal MusicXML warnings, renders `>= 20` engraved SVG `g.note` elements with valid bounding boxes within `< 4s` for both `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`, and passes `./scripts/goal-corpus-oracle.sh` (`pillar:mxl-web` + newly unblocked `.mxl` corpus scores) and `./scripts/goal-verify.sh` with zero console, page, or HTTP `>= 400` errors.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Option B & Ontology Purity (`docs/ontology.cue` — Do Not Modify):** `pkg/core/musicxml` remains 100% Go stdlib-only (`INV-MUSICXML-PURE` — use `archive/zip`, `encoding/xml`, `bytes`, `io`, `path`; zero external dependencies) and uses exact rational beat arithmetic (`INV-RATIONAL-BEATS-MUSICXML` — zero `float64`).
2. **Delegated Engraving Only:** Never modify or replace delegated Verovio WASM engraving behind `EngraverPort`; imported `.mxl` scores must flow through the existing canonical `Score` AST and `MeiSerializer`.
3. **Cache-Busted WASM Assets (`AGENTS.md`):** Rebuilt `jiwa-core.wasm` and `wasm_exec.js` retain build-time SHA-256 `?v=<sha256>` cache-busting query parameters so live GitHub Pages never hits JS↔WASM version skew.
4. **Frozen Oracle & Corpus Boundary (`charter.md`):** Never edit `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, or `docs/ontology.cue`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires production code changes across Go core (`pkg/core/musicxml`), Go WASM bridge (`cmd/jiwa-wasm`), TypeScript core client (`web/src/core-client`), and TypeScript editor UI (`web/src/editor`), verified against both native CLI and live Playwright browser checks.
- **`fe_needed: true`**: Requires binary file picking in `BrowserFileAdapter`, `.mxl` file-chooser wiring in `chromeHeaderView.ts` / `emptyPresetView.ts` / `editorShell.ts`, and separating fatal import errors from non-fatal MusicXML warnings in the banner UI.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. `.mxl` container extraction and import is a stateless request/response pipeline (read bytes → validate ZIP bounds → resolve `container.xml` → parse XML → replace active `Score` → render) with no new multi-state lifecycles, status transitions, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code falsification run against all 14 `.mxl` files in `testdata/corpus/**` (extracting each archive in Python and piping raw XML into the existing `jiwa-cli import-xml -`) surfaced **six critical risks** that naive `.mxl` ZIP extraction alone would miss:

1. **Unzipping `.mxl` Alone Fails `pillar:mxl-web` (`mozart-k155-mvt1.mxl` Fails with `ErrInvalidSpan`)**
   - *Empirical finding:* After unzipping, `bach-bwv1.6.mxl` (`5 parts, 21 bars, 0 warnings`), `chorale-with-parallels.mxl` (`4 parts, 7 bars, 0 warnings`), and `monteverdi-madrigal-3-1.mxl` (`5 parts, 102 bars, 0 warnings`) already pass `import-xml`. However, **`mozart-k155-mvt1.mxl`** — explicitly required by `pillar:mxl-web` — **fails** with `ErrInvalidSpan: span dyn_2024 startEventId e_2023 not found`. The exact same dangling dynamic-span error also fails 4 other `.mxl` scores (`mozart-k458-mvt2`, `schumann-op41no1-mvt2`, `verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`).
   - *Challenge:* Treating this epic as "pure ZIP wrapper only" will leave `pillar:mxl-web` red on `mozart-k155-mvt1.mxl`.
   - *Required Stage 2 Decision:* Specify deterministic dangling-span reconciliation/pruning in `pkg/core/musicxml` before `s.Validate()` (dropping or emitting `WarnUnclosedSpan` for dynamic/wedge spans whose target event was skipped/trimmed) while keeping full chord/voice/grace/repeat features strictly scoped to subsequent epics.

2. **`import-error-banner` Conflates Non-Fatal Warnings with Fatal Errors (False-Positive Failure in `pillar:mxl-web`)**
   - *Empirical finding:* `web/src/editor/adapters/importErrorBannerView.ts` renders `snap.warnings` inside `data-testid="import-error-banner"`. Meanwhile, `scripts/goal-corpus-oracle.sh` (`pillar:mxl-web`) immediately fails the upload check if `getByTestId("import-error-banner").isVisible()` is true.
   - *Challenge:* Any `.mxl` file that succeeds with non-fatal warnings (e.g., `mozart-k155-mvt1.mxl` emitting warnings for unsupported elements not yet built in Slice 1) will make `import-error-banner` visible and fail `pillar:mxl-web` even when 20+ SVG notes render cleanly.
   - *Required Stage 2 Decision:* Reserve `data-testid="import-error-banner"` strictly for fatal `snap.errorBanner` failures (`ok: false`), and route non-fatal `snap.warnings` to a separate non-error warning surface (`data-testid="import-warning-banner"`).

3. **UTF-8 Text Transport Corrupts Binary `.mxl` Payloads Across Browser → WASM**
   - *Empirical finding:* `BrowserFileAdapter.pickTextFile()` calls `file.text()`, and `WasmScoreCoreClient.importMusicXml(rawXml: string)` + `cmd/jiwa-wasm/main.go` (`args[0].String()`) pass UTF-8 JS strings across `syscall/js`. Any binary ZIP byte `>= 0x80` is irreversibly mangled into `U+FFFD`.
   - *Challenge:* Trying to smuggle `.mxl` through `file.text()` or naive `String.fromCharCode` breaks ZIP checksums and headers.
   - *Required Stage 2 Decision:* Freeze the binary transport contract across `BrowserFilePort` (`ArrayBuffer`/`Uint8Array`), `ScoreCorePort` (`importMusicXmlBytes(raw: Uint8Array)` or union `string | Uint8Array`), and `cmd/jiwa-wasm` (`js.CopyBytesToGo` on `Uint8Array`), preserving 100% backward compatibility with existing string `importMusicXml(rawXml: string)` callers and tests.

4. **Naive Zip-Bomb Thresholds Will Reject Real Corpus `.mxl` Scores**
   - *Empirical finding:* Real MusicXML XML is highly repetitive and compresses 25x–40x (`mozart-k155-mvt1.mxl`: `18.4 KB` → `706.8 KB`, **38.4x**; `weber-concertino-clarinet.mxl`: `69.9 KB` → `2.04 MB`, **29.2x**).
   - *Challenge:* Standard tutorial zip-bomb caps like `1 MB` uncompressed or `20x` compression ratio will reject valid corpus files.
   - *Required Stage 2 Decision:* Freeze corpus-safe, deterministic limits in `pkg/core/musicxml`: compressed input cap (e.g., `<= 16 MiB`), uncompressed rootfile cap via `io.LimitReader` (e.g., `<= 32 MiB`), max entry count (e.g., `<= 128`), max ratio guard (`>= 200x` or hard uncompressed cap), strict path-traversal rejection (`..`, absolute `/`, `\`, NUL), and `META-INF/container.xml` `<rootfile full-path="...">` resolution (handling `media-type="application/vnd.recordare.musicxml+xml"`, leading `./`, and clean `ErrUnsupportedMusicXML` on missing/corrupt/unsafe archives).

5. **WASM Binary Size Budget (`< 2.5 MB` Gzipped), CI Parity Hook Timeout & Engraving Latency (`< 4s` Poll Window)**
   - *Empirical finding:* `web/public/jiwa-core.wasm` is currently `6.3 MB` uncompressed; `pillar:mxl-web` polls up to `4,000 ms` after file selection for `>= 20` engraved SVG `g.note` elements with valid bounding boxes on both `bach-bwv1.6.mxl` (5 parts, 21 bars) and `mozart-k155-mvt1.mxl` (4 parts, full movement). Additionally, CI on PR #10 surfaced a cold-cache timeout in `web/src/core-client/__tests__/gate2Parity.test.ts:162` (`beforeAll` runs `go build -o cliBin ./cmd/jiwa-cli` with Vitest's default `10000ms` `hookTimeout`).
   - *Challenge:* Adding `archive/zip` must not breach Gate #2 (`gzip -9 jiwa-core.wasm < 2.5 MB`), `gate2Parity.test.ts` will flake on cold CI runners unless `beforeAll` carries an explicit timeout (e.g., `60_000ms`), and engraving a full Mozart quartet movement (`mozart-k155-mvt1.mxl`, ~700 KB XML) in Verovio WASM must complete within the 4-second live Pages poll budget without `EngraverInputSpec` rejection or runtime console errors.
   - *Required Stage 2 Decision:* Verify `EngraverInputSpec` + Verovio render time on both `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`, confirm `gzip -9 jiwa-core.wasm` remains well under `2.5 MB`, and require an explicit `60_000ms` `beforeAll` hook timeout when `wasm-bridge` extends `gate2Parity.test.ts` with `.mxl` parity cases.

6. **UI File-Chooser Selector & Live GitHub Pages Verification**
   - *Empirical finding:* `scripts/goal-corpus-oracle.sh` clicks `jiwa ▾` then `.jiwa-dropdown-menu button` matching `/import.*(musicxml|mxl)/i` and sets `.mxl` files on the file chooser. Both `goal-corpus-oracle.sh` (`pillar:mxl-web`) and `goal-verify.sh` test against live `https://edcariadhy.github.io/jiwa/` (configurable via `JIWA_PAGES_URL` during local verification before merge/deploy).
   - *Required Stage 2 Decision:* Update the file input `accept` filter to include `.mxl,.musicxml,.xml`, update menu copy to `Import .musicxml / .mxl…`, add Vitest + Playwright E2E tests for `.mxl` import locally, and confirm deploy pipeline rebuilds and publishes the new `jiwa-core.wasm` + hashed web bundle.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Corpus `.mxl` Unzip + Span-Hygiene Gate (Go CLI):** Verify all 14 `.mxl` ZIP containers extract cleanly via stdlib `archive/zip` + `META-INF/container.xml`, reject crafted zip-bomb / path-traversal fixtures with `ErrUnsupportedMusicXML`, and confirm `bach-bwv1.6.mxl`, `chorale-with-parallels.mxl`, `monteverdi-madrigal-3-1.mxl`, and `mozart-k155-mvt1.mxl` pass `import-xml -> validate -> compile-playback -> export-xml -> re-import`.
2. **Gate 2 — WASM Binary Transfer & Payload Budget Gate:** Build `GOOS=js GOARCH=wasm go build ./cmd/jiwa-wasm`, verify `gzip -9 jiwa-core.wasm < 2.5 MB`, and verify binary `Uint8Array` round-trip parity between `jiwa-cli` and `WasmScoreCoreClient` on `.mxl` fixtures.
3. **Gate 3 — Local Preview & Live Pages `.mxl` Engraving Gate:** Run Playwright upload of `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl` against local preview (`JIWA_PAGES_URL=http://127.0.0.1:...`) and post-deploy live GitHub Pages (`./scripts/goal-verify.sh` + `./scripts/goal-corpus-oracle.sh`), verifying `>= 20` `g.note` elements with valid bounding boxes in `< 4s` and zero fatal error banner / console / page / HTTP `>= 400` errors.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`mxl-container-web-import`):**
- Stdlib `archive/zip` `.mxl` container extraction in `pkg/core/musicxml` with `META-INF/container.xml` rootfile resolution, path-traversal guards, and corpus-safe zip-bomb bounds.
- Bounded dangling-span reconciliation in `pkg/core/musicxml` so `mozart-k155-mvt1.mxl` (and sibling `.mxl` scores) do not fail validation with `ErrInvalidSpan` on unanchored dynamic spans.
- Native CLI (`cmd/jiwa-cli import-xml`) direct `.mxl` file support (already reads raw bytes from file/stdin; add CLI `.mxl` tests).
- WASM bridge (`cmd/jiwa-wasm`) and TS core client (`web/src/core-client`) binary `Uint8Array` import path while preserving string `.musicxml`/`.xml` backward compatibility.
- Web editor (`web/src/editor`) binary file picker (`.mxl,.musicxml,.xml`), updated `Import .musicxml / .mxl…` trigger, and separation of fatal `import-error-banner` from non-fatal MusicXML warnings.
- Unit, security (path-traversal / zip-bomb / corrupt ZIP), WASM parity, Vitest, and Playwright E2E tests for `.mxl` import.

**Explicitly Out of Scope (Deferred to Later Epics in `corpus-mxl-ensemble-support`):**
- `.mxl` **export** (writing compressed `.mxl` archives) — `charter.md` and `goal-corpus-oracle.sh` export uncompressed `<score-partwise>` XML; `.mxl` export is not required here.
- Multi-note chords (`pillar:chords`) and lifting the 2-voice cap to 4+ voices (`pillar:multi-voice`) — Slice 2.
- Articulations, fermatas, ornaments (`pillar:articulations-fermata-ornaments`), grace notes (`pillar:grace-notes`), repeats/voltas (`pillar:repeats-voltas`), expanded ensemble `PartRole`/`InstrumentKind` (`pillar:ensemble-instruments-transposition`), tuplets/pedal/ottava/harmony/metronome, and new editor mutation commands (`pillar:editor-commands`) — Slices 3–8.
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, or `scripts/goal-verify.sh`.

### Planned Domain Fan-Out (Post-Design)
1. `musicxml-core` (`pkg/core/musicxml` + `cmd/jiwa-cli` tests): `.mxl` ZIP container extractor, security bounds, dangling-span cleanup, unit & corpus tests.
2. `wasm-bridge` (`cmd/jiwa-wasm` + `web/src/contracts` + `web/src/core-client`): binary `Uint8Array` WASM bridge method, `ScoreCorePort` / `WasmScoreCoreClient` wiring, parity & payload budget verification.
3. `web-editor-import` (`web/src/editor`): binary file picker adapter, `.mxl` menu/empty-state UI, fatal-vs-warning banner separation, Vitest + Playwright `.mxl` engraving tests.

---

## Nominated Research Council Experts

`nominated_personas: [musicxml-interop-specialist, go-wasm-security-engineer, web-editor-ux-engineer]`

1. **`musicxml-interop-specialist`**: Specifies MusicXML 3.1/4.0 `.mxl` container resolution (`META-INF/container.xml`, `media-type`, multiple `<rootfile>` selection, UTF-8/UTF-16 BOM handling, fallback rules) and deterministic dangling-span reconciliation in `pkg/core/musicxml` so `mozart-k155-mvt1.mxl` and sibling `.mxl` scores validate without expanding scope into later feature slices.
2. **`go-wasm-security-engineer`**: Designs stdlib-only `archive/zip` path-traversal and zip-bomb bounds calibrated to real 25x–40x MusicXML compression ratios, freezes the zero-corruption `Uint8Array` ↔ `syscall/js` (`js.CopyBytesToGo`) binary contract in `cmd/jiwa-wasm` and `web/src/core-client`, and verifies Gate #2 (`gzip -9 jiwa-core.wasm < 2.5 MB`) + `INV-MUSICXML-PURE`.
3. **`web-editor-ux-engineer`**: Designs `BrowserFilePort` binary file picking, decouples fatal `import-error-banner` from non-fatal MusicXML warning surfaces so `pillar:mxl-web` never false-fails on valid warnings, verifies `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl` engraving within the 4-second Verovio render window, and defines the Vitest + Playwright E2E verification plan.

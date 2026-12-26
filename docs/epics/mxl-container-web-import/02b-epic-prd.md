# 02b. Epic PRD — `mxl-container-web-import`

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(no new screens/wireframes; surgical UI updates to existing file menu and banner specified below)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `musicxml-core`, `wasm-bridge`, `web-editor-import`  
> **Research Council Roster:** Product Manager, Software Architect, MusicXML Interop Specialist, Go WASM Security & Red-Team Engineer, Web Editor UX Engineer

---

## In Three Sentences

Fourteen of `jiwa`'s sixteen benchmark scores are compressed `.mxl` ZIP containers, which currently fail across the Go parser, WASM bridge, and browser picker. This epic ships hardened stdlib-only `.mxl` extraction with dangling-span cleanup in pure Go, zero-corruption binary `Uint8Array` transfer into WASM, and a `.mxl`-aware web importer that separates fatal errors from non-fatal warnings. Slice 1 stays strictly bounded to container import, span integrity, and live web engraving — deferring chords, 4+ voices, grace notes, repeats, and `.mxl` export to later slices.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Slice** | Vertical Slice 1 of `corpus-mxl-ensemble-support` (unblocks `pillar:mxl-web` + corpus `.mxl` scores) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false` (surgical menu/banner edits only), `state_diagram_needed: false` |
| **Core Security Bounds** | Stdlib `archive/zip` only; `16 MiB` zip cap, `32 MiB` XML cap, `128` entries, `200x` ratio, strict Zip-Slip rejection |
| **Binary Bridge Contract** | Widen `importMusicXml(raw: string or Uint8Array)` + `pickBinaryFile` (preserves ISP `<= 4` methods, 15 ports) |
| **Banner Separation** | `import-error-banner` (`role="alert"`) for fatal errors only; `import-warning-banner` (`role="status"`) for warnings |
| **Out of Scope** | `.mxl` export, chords, >2 voices, articulations, grace notes, repeats, new roles, frozen oracle/corpus/ontology edits |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement
Standard notation tools (MuseScore, Sibelius, Dorico, OpenScore, CPDL) distribute scores as compressed `.mxl` ZIP containers. Today, `jiwa` scores `4.17%` (`1/24` checks) on `./scripts/goal-corpus-oracle.sh` because four stacked gaps block `.mxl` files:

1. `pkg/core/musicxml/import.go` rejects every `PK\x03\x04` payload with `ErrUnsupportedMusicXML`.
2. `pkg/core/musicxml/import_measure.go` attaches dynamics and wedges to rest or trimmed events whose IDs are later discarded during `NormalizeGaps`, causing `mozart-k155-mvt1.mxl` (and 4 sibling `.mxl` scores) to fail `Score.Validate()` with `ErrInvalidSpan`.
3. `BrowserFileAdapter.pickTextFile`, `WasmScoreCoreClient.importMusicXml`, and `cmd/jiwa-wasm/main.go` pass UTF-8 strings, corrupting binary ZIP bytes `>= 0x80` into `U+FFFD`.
4. `ImportErrorBannerView` renders non-fatal `snap.warnings` inside `data-testid="import-error-banner"`, causing any valid score with warnings to trip `pillar:mxl-web`'s fatal-error check.

### Concrete Worked Example (End-to-End `.mxl` Upload)
1. **Select file:** Arranger "Budi" clicks `jiwa ▾` then `Import .musicxml / .mxl…` and selects `mozart-k155-mvt1.mxl` (`18,428 B`, 4 parts, 119 bars).
2. **Pre-flight client guard:** `BrowserFileAdapter.pickBinaryFile` verifies `0 < size <= 16 MiB` for `.mxl`, reads `file.arrayBuffer()`, and wraps the raw bytes in a `Uint8Array` with zero UTF-8 decoding.
3. **Zero-copy-corruption WASM transfer:** `WasmScoreCoreClient.importMusicXml(bytes)` passes the `Uint8Array` to `__jiwaCore.importMusicXml`, which validates `byteLength <= 32 MiB` before allocating Go memory and copying via `js.CopyBytesToGo`.
4. **Hardened `.mxl` extraction:** `pkg/core/musicxml` verifies `16 MiB` zip cap, `<= 128` entries, clean paths, `META-INF/container.xml` (`<= 64 KiB`), resolves `<rootfile full-path="movement1.xml"/>` (handling omitted `media-type`), and inflates `706,640 B` (`38.35x` ratio, safely under `200x` / `32 MiB`) via `io.LimitReader`.
5. **Span-safe parsing & reconciliation:** Dynamics preceding rests defer to the next pitched note on that staff (or emit `WarnUnclosedSpan` at bar end), `reconcileImportedSpans` prunes any remaining invalid spans, and `Score.Validate()` succeeds.
6. **Clean engraving & warning banner:** Verovio WASM engraves `>= 20` `g.note` elements (`~2,490` notes, `411.6 ms` Verovio WASM baseline) well within `< 4s`; `import-error-banner` stays hidden while `import-warning-banner` politely reports non-fatal Slice 1 warnings.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Slice 1 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choral / Chamber Arranger ("Budi")** | Desktop browser on macOS or Linux | Open real `.mxl` files from MuseScore, CPDL, or OpenScore directly in `jiwa` without manually unzipping them | One-click `.mxl`/`.musicxml` upload, clean Verovio engraving, clear separation of fatal errors vs non-fatal warnings |
| **CLI / Agentic Maintainer ("Nadia")** | Native Go CLI and CI runners | Import, validate, compile playback, and round-trip `.mxl` corpus files identically across CLI and WASM | Native `jiwa-cli import-xml <file.mxl>`, hardened stdlib `archive/zip` codec, byte-identical CLI-WASM parity |

### North-Star Measurable Exit Criterion
1. **Pure-Go `.mxl` Codec & Span Hygiene (`pkg/core/musicxml` + `cmd/jiwa-cli`):** `MusicXMLCodec.Import` extracts valid `.mxl` archives via Go stdlib `archive/zip` only, rejects all 11 red-team negative ZIP classes with `ErrUnsupportedMusicXML`, and reconciles dangling spans so `bach-bwv1.6.mxl`, `chorale-with-parallels.mxl`, `monteverdi-madrigal-3-1.mxl`, and `mozart-k155-mvt1.mxl` (plus `mozart-k458-mvt2`, `schumann-op41no1-mvt2`, `verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`) pass `import-xml -> validate -> compile-playback -> export-xml -> re-import`.
2. **WASM Binary Parity & Budget (`cmd/jiwa-wasm` + `web/src/core-client`):** `importMusicXml(raw: string or Uint8Array)` transfers binary `.mxl` payloads via `js.CopyBytesToGo` with zero UTF-8 corruption, byte-identical CLI-WASM parity on `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`, `gzip -9 jiwa-core.wasm < 2.5 MB`, and `?v=<sha256>` cache-busting intact.
3. **Web UI & Live Pages Pillar (`web/src/editor`):** File menu (`Import .musicxml / .mxl…`) and empty-state button accept `.mxl`, `.musicxml`, and `.xml`, reserve `import-error-banner` strictly for fatal errors, engrave `>= 20` SVG `g.note` elements with valid bounding boxes in `< 4s` for both `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`, and pass `./scripts/goal-corpus-oracle.sh` (`pillar:mxl-web` + newly unblocked `.mxl` scores) and `./scripts/goal-verify.sh` with zero console, page, or HTTP `>= 400` errors.

---

## 2. Research Council Decisions (Resolving All 6 Destination Challenges)

### Decision 1 (Challenge #1): Per-Staff Pitch-Anchored Spans & Post-Import Reconciliation
Empirical inspection of `testdata/corpus/` confirmed that `mozart-k155-mvt1.mxl` has `3` instances of `<direction><dynamics>` immediately before `<note><rest/>` (P2 m=83, P3 m=68, P4 m=29), and 2-staff parts (`verdi`, `joplin`) suffer cross-staff leakage because `pendingDyn`, `pendingWedgeStart`, and `pendingWedgeStop` are scalar fields on `measureParseState` rather than staff-indexed.

**Binding two-layer fix strictly inside `pkg/core/musicxml` (zero edits to `pkg/core/score/span.go`):**
- **Layer A — Per-staff, pitch-anchored capture (`import.go`, `import_measure.go`):**
  1. Replace scalar `pendingDyn`, `pendingWedgeStart`, `pendingWedgeStop` with staff-indexed slices (`len == staffCount`) populated at `dirStaffIdx`.
  2. In `handleImportedNote`, when `ev.IsRest()` (`xn.Rest != nil || xn.Pitch == nil`), do **not** consume `pendingDynByStaff[sIdx]` or `pendingWedgeStartByStaff[sIdx]`, do **not** overwrite `lastEmittedIDByStaff[sIdx]`, and do **not** close `pendingWedgeStopByStaff[sIdx]`. Leave them pending for the next pitched note on `sIdx`.
  3. At `finalizeImportedMeasure`, if `pendingDynByStaff[sIdx]` remains unconsumed (rest-only or trailing-rest bar), clear it and append `Warning{Code: WarnUnclosedSpan, MeasureNumber: st.mNum, PartName: st.pName, Element: "dynamic", ...}`. Keep `pendingWedgeStartByStaff` and `openWedge` scoped per staff across measures in `parseXMLPart`; any unclosed wedge at end-of-part emits `WarnUnclosedSpan` (`Element: "wedge"`).
- **Layer B — Deterministic post-import `reconcileImportedSpans(s *score.Score) []Warning`:**
  - Runs in `pkg/core/musicxml/import.go` immediately before `s.Validate()`.
  - Builds a rational-beat event timeline index from `s.Parts` using `s.EffectiveCapacity(mIdx)` and filters `s.Spans` in stable order against every `score.SpanIntegritySpec` invariant: valid `sp.Validate()`, matching `StaffID` and `VoiceSlot`, contiguous same-pitch non-branching `SpanTie` (stripping lyrics on surviving continuations), strictly ordered pitched `SpanSlur`, deduplicated `(StaffID, StartEventID)` `SpanDynamic`, and non-overlapping ordered `SpanHairpin`.
  - Every dropped span appends `WarnUnclosedSpan` (`Element: string(sp.Kind)`), sorted deterministically via `sortWarnings`.
- **Strict Scope Boundary:** Do **not** alter `NormalizeGaps` overlap handling for multi-voice/chord scores (`weber-concertino-clarinet`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2` — Slice 2) and do **not** suppress `WarnUnsupportedElement` warnings for features deferred to Slices 2–8.

### Decision 2 (Challenge #2): Fatal Error Banner vs. Non-Fatal Warning Banner Split
`scripts/goal-corpus-oracle.sh` (`pillar:mxl-web`) fails immediately if `data-testid="import-error-banner"` is visible. Because `mozart-k155-mvt1.mxl` emits valid Slice 1 non-fatal warnings (35 chords, 18 grace notes, repeats), fatal errors and warnings MUST occupy distinct DOM surfaces:

- **`ImportErrorBannerView` (`web/src/editor/adapters/importErrorBannerView.ts`):**
  - Retains `data-testid="import-error-banner"`, `role="alert"`, red styling (`#FEF2F2` / `#DC2626`).
  - Renders **only** `snap.errorBanner` (`hidden = !snap.errorBanner`). Dismiss dispatches `{ type: "DismissError" }`.
- **New `ImportWarningBannerView` (`web/src/editor/adapters/importWarningBannerView.ts`):**
  - Exposes `data-testid="import-warning-banner"`, `role="status"` (polite non-error status), subtle amber styling via existing `tokens.css` variables (`var(--lint-amber-bg)`, `var(--lint-amber)`, `var(--text-primary)`).
  - Renders **only** when `snap.warnings.length > 0`, displaying count plus first warning summary (`Imported with N MusicXML warning(s): <first message>`) and a Dismiss button (`data-testid="dismiss-warnings-btn"`) dispatching `{ type: "DismissWarnings" }`.
  - Mounted in `EditorShell.mount()` directly after `ImportErrorBannerView` and updated in `renderViews()`.
- **State Independence (`actions.ts`, `editorSession.ts`):**
  - Add `{ readonly type: "DismissWarnings" }` to `EditorAction`.
  - `DismissError` clears `errorBanner: null` and `overflowActive: false` without wiping `warnings`.
  - `DismissWarnings` clears `warnings: []` without wiping `errorBanner`.
  - `DispatchSucceeded` (`origin === "load"`) clears `errorBanner: null` and replaces `warnings` with `action.warnings ?? []`; `BootSucceeded` clears `warnings: []`.
  - `editorSession.ts` stays safely below the `500`-LOC purity ratchet in `domainPurity.test.ts` (currently 463 lines, ~466 after change).
  - `EditorShell.executeRender` wraps `engraver.render()` in `try/catch` so unexpected `EngraverError` failures surface in `errorBanner` rather than throwing uncaught `pageerror` exceptions.

### Decision 3 (Challenge #3): Zero-Corruption Binary Transport Preserving ISP `<= 4` Methods
Static audit (`web/src/editor/domain/__tests__/valueObjects.test.ts:442-451`) enforces **both** `15` interfaces in `web/src/editor/domain/ports.ts` and `<= 4` methods per interface. Both `ScoreInteropPort` and `BrowserFilePort` are already at 4 methods.

- **`ScoreCorePort` (`web/src/contracts/ports.ts`) & `ScoreInteropPort` (`web/src/editor/domain/ports.ts`):**
  - Widen `importMusicXml(raw: string | Uint8Array): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] }`. Preserves 4 methods and 100% backward compatibility with string callers and existing tests.
- **`WasmCommandBridge` (`web/src/core-client/types.ts`) & `WasmScoreCoreClient` (`wasmClient.ts`, `wasmLoader.ts`):**
  - Widen `call(method: WasmMethod, arg?: string | Uint8Array): string` and `RawGlobalBridge` accordingly (stays at 3 methods, zero new `WasmMethod` entries).
- **Go WASM Bridge (`cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`):**
  - Add `BridgeHandler.ImportMusicXMLBytes(raw []byte) string` and delegate `ImportMusicXML(rawXML string)` to it.
  - In `main.go`, `importMusicXml` checks `args[0]` against cached `Uint8Array`:
    - If `Uint8Array`: check `byteLen := args[0].Get("byteLength").Int()` **before** allocating Go memory; reject `byteLen <= 0` or `byteLen > 32 MiB` with `ErrUnsupportedMusicXML` (blocks WASM linear-memory OOM DoS); allocate `buf := make([]byte, byteLen)`, copy via `js.CopyBytesToGo(buf, args[0])`, verify `n == byteLen`, and call `ImportMusicXMLBytes(buf)`.
    - If `js.TypeString`: guard `length <= 32 MiB` before `.String()` and call `ImportMusicXML`.
    - Otherwise return `ErrUnsupportedMusicXML`.
- **Binary File Picking (`BrowserFilePort` & `BrowserFileAdapter`):**
  - Define `export type PickedBinaryFile = { readonly name: string; readonly size: number; readonly bytes: Uint8Array }` (using `type`, not `export interface`, so the `ports.ts` interface regex stays at `15`).
  - Replace `pickTextFile` with `pickBinaryFile(accept: string): Promise<PickedBinaryFile | null>` on `BrowserFilePort` (keeps 4 methods and 15 interfaces; only 2 callers exist in `editorShell.ts`).
  - `PickAndLoadJson` decodes UTF-8 via `new TextDecoder("utf-8", { fatal: true }).decode(f.bytes)` (invalid UTF-8 dispatches `DispatchFailed`); `PickAndImportMusicXml` passes `f.bytes` directly to `coreInterop.importMusicXml(f.bytes)`.
  - `BrowserFileAdapter.pickBinaryFile` fixes the unresolved cancel-Promise leak using a `settled` guard on `input.addEventListener("cancel", ...)` + a `300ms` `window.focus` fallback, and rejects `file.size === 0` or oversized files (`> 16 MiB` for `.mxl`, `> 32 MiB` for `.musicxml`/`.xml`) **before** calling `file.arrayBuffer()`, surfacing a typed error dispatched as `DispatchFailed` (`ErrUnsupportedMusicXML`).

### Decision 4 (Challenge #4): MusicXML 3.1/4.0 `.mxl` Container Spec & Red-Team ZIP Bounds
Empirical probe of all 14 corpus `.mxl` files proved two critical facts: (a) **every** corpus `.mxl` omits `media-type` on `<rootfile full-path="..."/>`, and (b) real MusicXML compression reaches **38.35x** (`mozart-k155-mvt1.mxl`: `18.4 KB` -> `706.6 KB`) and **2.04 MB** uncompressed (`weber-concertino-clarinet.mxl`: `69.9 KB` -> `2.04 MB`, `29.2x`).

#### Magic Bytes, `container.xml` Resolution & Character Encodings (`pkg/core/musicxml`)
- **Magic bytes (before `TrimSpace` or BOM strip):**
  - Empty/whitespace -> `ErrUnsupportedMusicXML`.
  - `PK\x05\x06` (empty ZIP), `PK\x07\x08` (spanned ZIP), or unrecognized `PK*` -> `ErrUnsupportedMusicXML`.
  - `PK\x03\x04` -> `.mxl` ZIP extraction pipeline.
- **`META-INF/container.xml` lookup & 4-tier `<rootfile>` selection:**
  - Prefer exact normalized `"META-INF/container.xml"`; allow unique case-insensitive `"meta-inf/container.xml"` fallback.
  - Decode `<container><rootfiles><rootfile full-path="..." media-type="..."/>` and skip `media-type == "application/vnd.recordare.musicxml"` (nested archive) and non-XML MIME types (`application/pdf`, `image/*`, `audio/*`). Select first match in strict priority:
    1. `media-type` == `"application/vnd.recordare.musicxml+xml"`
    2. `media-type` == `""` and `full-path` ends in `.musicxml` or `.xml` (case-insensitive)
    3. `media-type` == `""` (any non-empty safe `full-path`)
    4. `media-type` == `"application/xml"` or `"text/xml"`
- **BOM & Charset Handling (both `container.xml` and extracted rootfile XML):**
  - Strip UTF-8 BOM (`\xEF\xBB\xBF`).
  - Detect UTF-16 BE (`\xFE\xFF`) or LE (`\xFF\xFE`) BOM, validate even remaining byte length, and decode to UTF-8 via stdlib `encoding/binary` + `unicode/utf16` + `unicode/utf8`.
  - Configure `xml.Decoder.CharsetReader` for `utf-8`, `utf-16`, `utf-16le`, `utf-16be`, `us-ascii`, and `iso-8859-1` / `latin1`; reject unknown charsets with `ErrUnsupportedMusicXML`.

#### Hardened Integer-Only ZIP Security Bounds (`INV-MUSICXML-PURE` & `INV-RATIONAL-BEATS-MUSICXML`)
All bounds use stdlib packages (`archive/zip`, `io`, `io/fs`, `path`) and integer arithmetic only (zero `float32`/`float64`):

| Bound | Constant | Value | Enforcement Rule |
| :--- | :--- | :--- | :--- |
| Max compressed `.mxl` | `maxMXLCompressedBytes` | `16 MiB` (`16 << 20`) | Checked on `len(raw)` before `zip.NewReader` |
| Max `container.xml` | `maxMXLContainerXMLBytes` | `64 KiB` (`64 << 10`) | Read via `io.LimitReader(rc, max+1)` |
| Max uncompressed XML | `maxMXLRootfileBytes` | `32 MiB` (`32 << 20`) | Enforced on rootfile via `io.LimitReader` and raw XML |
| Max ZIP entries | `maxMXLEntryCount` | `128` | Checked on `len(zr.File)` before indexing |
| Max compression ratio | `maxMXLCompressionRatio` | `200` (`200x`) | Overflow-safe integer division with `1 KiB` basis floor |
| Max total decompressed | `maxMXLTotalUncompressedBytes` | `32 MiB` (`32 << 20`) | Cumulative cap across `container.xml` + rootfile |

**Mandatory Red-Team Guards (all return `ErrUnsupportedMusicXML`, zero panics):**
1. **Never trust `f.UncompressedSize64` alone:** Fast-reject oversized headers, AND always enforce actual inflated bytes via `io.LimitReader(rc, limit+1)`.
2. **Strict Zip-Slip rejection (`validateMXLPath`):** Applied to every non-directory ZIP entry AND `<rootfile full-path>`. Reject empty paths, NUL (`\x00`), control chars (`< 0x20`), backslashes (`\`), leading `/`, Windows drive prefixes (`C:`), trailing `/`, and any `".."` segment before `path.Clean`. Strip leading `./` only after segment checks.
3. **Duplicate/shadowing rejection:** Reject archives where two non-directory entries normalize to the same path or collide case-insensitively on `meta-inf/container.xml`.
4. **Encrypted, symlink, nested-ZIP, and XXE guards:** Reject `f.Flags&0x1 != 0`, `f.Mode()&fs.ModeSymlink != 0`, extracted rootfiles starting with `PK\x03\x04` or `PK\x05\x06`, and rely on Go `encoding/xml` with `Entity == nil` (rejecting external DTD/entity expansion).

### Decision 5 (Challenge #5): WASM Payload Budget, Parity Timeout & `< 4s` Engraving Budget
- **WASM Size Budget:** Current `web/public/jiwa-core.wasm` is `6.28 MiB` raw / **`1.67 MiB` (`1,755,781 B`) gzip-9**, providing **`~865 KB` headroom** under Gate #2's `2.5 MB` (`2,621,440 B`) hard ceiling. `compress/flate` is already linked by `rehearsal_link.go`, so adding `archive/zip` stays safely within budget.
- **Measured Verovio Render Latency:** Local benchmark against vendored Verovio 4.5.1 WASM measured:
  - `bach-bwv1.6.mxl` (5 parts, 21 bars): **`111.4 ms`** (`1` page, `498` `g.note` elements).
  - `mozart-k155-mvt1.mxl` (4 parts, 119 bars): **`411.6 ms`** (`1` page, `2,490` `g.note` elements).
  Both leave comfortable headroom inside the `4,000 ms` `pillar:mxl-web` poll window; Playwright E2E must verify full end-to-end upload -> WASM import -> MEI serialization -> Verovio render -> `SvgDomGeometryExtractor` DOM mount completes in `< 4,000 ms`.
- **Parity Test & Cache-Busting:** Preserve the `60_000ms` `beforeAll` hook timeout in `web/src/core-client/__tests__/gate2Parity.test.ts` and extend it with binary `.mxl` parity cases (`bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`) plus negative binary bridge checks. Rebuild `web/public/jiwa-core.wasm` (`GOOS=js GOARCH=wasm go build -ldflags="-s -w"`) so `vite.config.ts` embeds the updated SHA-256 `?v=<sha256>` cache-buster in `deploy.yml` and local builds.

### Decision 6 (Challenge #6): UI Selectors & Live GitHub Pages Verification
- **Dropdown Menu (`chromeHeaderView.ts`):** Update label from `"Import .musicxml…"` to `"Import .musicxml / .mxl…"` with `data-testid="import-musicxml-btn"` (matches `scripts/goal-corpus-oracle.sh`'s `/import.*(musicxml|mxl)/i` selector).
- **Empty-State Picker (`emptyPresetView.ts`):** Update label from `"Import .musicxml"` to `"Import .musicxml / .mxl"` with `data-testid="empty-import-musicxml-btn"`.
- **File `accept` Attribute (`editorShell.ts`):** Set `".mxl,.musicxml,.xml,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml,application/xml,text/xml"`.
- **Pre-Merge & Post-Deploy Verification:** Verify locally with `JIWA_PAGES_URL=http://127.0.0.1:4173` against `vite preview` before merge, and run `./scripts/goal-verify.sh` + `./scripts/goal-corpus-oracle.sh` against live GitHub Pages (`https://edcariadhy.github.io/jiwa/`) after deploy.

---

## 3. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `musicxml-core` | Import standard MusicXML 3.1/4.0 `.mxl` archives (omitted `media-type`, `./`, multi-rootfile, UTF-8/UTF-16 BOM) in stdlib Go |
| **US-2** | **P0** | `musicxml-core` | Reject malformed, encrypted, symlink, nested, Zip-Slip, and zip-bomb `.mxl` payloads while passing 38.4x–40x real scores |
| **US-3** | **P0** | `musicxml-core` | Anchor dynamics before rests safely and prune invalid spans with `WarnUnclosedSpan` instead of failing with `ErrInvalidSpan` |
| **US-4** | **P0** | `wasm-bridge` | Transfer raw `.mxl` `Uint8Array` bytes into Go WASM via `js.CopyBytesToGo` with CLI parity and `< 2.5 MB` gz budget |
| **US-5** | **P0** | `web-editor-import` | Upload `.mxl`/`.musicxml`/`.xml` via `jiwa ▾` menu or empty state, cancel cleanly, and engrave in `< 4s` |
| **US-6** | **P0** | `web-editor-import` | Show fatal errors in red `import-error-banner` (`role="alert"`) and non-fatal warnings in amber `import-warning-banner` (`role="status"`) |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass/fail and serves as the independent black-box specification for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

### Core & CLI Criteria (`musicxml-core`)
- **AC-1 (US-1 — Container & Rootfile Resolution):** `MusicXMLCodec.Import` extracts valid `.mxl` archives covering omitted `media-type`, `./score.xml` prefix, multi-`<rootfile>` manifests where `application/pdf` or `application/vnd.recordare.musicxml` precedes `application/vnd.recordare.musicxml+xml`, and UTF-8 BOM + UTF-16 LE/BE BOM XML rootfiles.
- **AC-2 (US-2 — Red-Team Negative ZIP Suite):** All 11 crafted attack fixtures return `score.ErrUnsupportedMusicXML` with zero panics: zip bomb (`> 200x` or `> 32 MiB`), bogus `UncompressedSize64`, `../escape.xml` Zip-Slip, absolute `/etc/passwd` + backslash + drive letter + NUL, duplicate/shadowed paths, `129` entries, corrupt/truncated ZIP + `PK\x05\x06` + `PK\x07\x08`, missing `container.xml` or target entry, nested `.mxl`, XXE DTD entity, and `> 16 MiB` zip + encrypted + symlink entries.
- **AC-3 (US-3 — Dangling-Span Prevention & Reconciliation):** Dynamics before intra-bar rests attach to the next pitched note on the same staff with zero cross-staff leakage on 2-staff parts; dynamics before trailing rests and pruned over-capacity, duplicate, or overlapping spans emit deterministic sorted `WarnUnclosedSpan` warnings and pass `Score.Validate()`.
- **AC-4 (US-1, US-3 — Corpus `.mxl` End-to-End Suite):** `jiwa-cli import-xml <path>` succeeds and passes `validate -> compile-playback -> export-xml -> re-import` (exact part and bar counts, `>= 98%` pitched tone retention) on `bach-bwv1.6.mxl`, `chorale-with-parallels.mxl`, `monteverdi-madrigal-3-1.mxl`, `mozart-k155-mvt1.mxl`, `mozart-k458-mvt2.mxl`, `schumann-op41no1-mvt2.mxl`, `verdi-la-donna-e-mobile.mxl`, and `joplin-maple-leaf-rag.mxl`.
- **AC-5 (US-1, US-2 — Core Purity & Rational Invariants):** `go test -race -count=1 ./...` and `bizwf ontology check` pass; `pkg/core/musicxml` stays 100% Go stdlib-only (`INV-MUSICXML-PURE`), uses zero `float32`/`float64` (`INV-RATIONAL-BEATS-MUSICXML`), keeps `XMLCodec <= 2` methods, and makes zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, or `pkg/core/score/span.go`.

### WASM Bridge Criteria (`wasm-bridge`)
- **AC-6 (US-4 — Binary Transport & OOM Guard):** `__jiwaCore.importMusicXml` accepts both `string` and `Uint8Array`, validates `byteLength` (`1..32 MiB`) before Go allocation, copies raw bytes via `js.CopyBytesToGo`, keeps existing string callers intact, and rejects corrupt or `> 32 MiB` `Uint8Array` payloads with `ErrUnsupportedMusicXML` without trapping WASM or corrupting subsequent calls.
- **AC-7 (US-4 — CLI-WASM `.mxl` Byte Parity & Payload Budget):** `web/src/core-client/__tests__/gate2Parity.test.ts` (preserving the `60_000ms` `beforeAll` hook timeout) verifies `gzip -9 web/public/jiwa-core.wasm < 2,621,440 B` (`2.5 MB`) and proves byte-identical `score`, `warnings`, `exportJson`, `compilePlayback`, `lint`, `exportMusicXml`, and `encodeRehearsalLink` parity between `jiwa-cli` and `WasmScoreCoreClient.importMusicXml(Uint8Array)` on `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`.

### Web Editor & Live Pages Criteria (`web-editor-import`)
- **AC-8 (US-5 — ISP-Safe Binary File Picker):** `web/src/editor/domain/ports.ts` retains `15` interfaces and `<= 4` methods per interface (`valueObjects.test.ts` and `domainPurity.test.ts` pass); `BrowserFileAdapter.pickBinaryFile` preserves raw binary bytes (`PK\x03\x04\xff\x00`), resolves `null` cleanly on dialog cancel or focus fallback, and rejects `0 B` or oversized files before `file.arrayBuffer()`.
- **AC-9 (US-6 — Error vs. Warning Banner Separation):** `ImportErrorBannerView` (`data-testid="import-error-banner"`, `role="alert"`) renders only `snap.errorBanner`; `ImportWarningBannerView` (`data-testid="import-warning-banner"`, `role="status"`) renders only `snap.warnings`; `DismissError` and `DismissWarnings` operate independently; successful load clears prior `errorBanner`.
- **AC-10 (US-5, US-6 — Local Offline `.mxl` E2E `ac21-mxl-import.spec.ts`):** Uploading `bach-bwv1.6.mxl` via `jiwa ▾` then `Import .musicxml / .mxl…` renders `>= 20` `.jiwa-page svg g.note` elements with positive bounding boxes in `< 4,000 ms` with both banners hidden. Uploading `mozart-k155-mvt1.mxl` (and via empty-state button) renders `>= 20` valid `g.note` elements in `< 4,000 ms` with `import-error-banner` hidden and `import-warning-banner` visible and dismissible. Uploading corrupt, empty, or oversized `.mxl` shows `import-error-banner`, preserves the active score, and emits zero uncaught console or page errors.
- **AC-11 (US-4, US-5 — Cache-Busted WASM Bundle):** `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` followed by `npm run typecheck && npm test && npm run build` passes with zero errors and embeds updated SHA-256 `?v=<sha256>` cache-busting hashes in the built bundle.
- **AC-12 (All — Goal Oracle & Live Pages Gate):** Local preview (`JIWA_PAGES_URL=http://127.0.0.1:4173`) and post-deploy live GitHub Pages (`https://edcariadhy.github.io/jiwa/`) pass `./scripts/goal-verify.sh` and `./scripts/goal-corpus-oracle.sh` with `pillar:mxl-web` passing, newly unblocked `.mxl` corpus scores passing (strictly raising `BIZWF_ORACLE_METRIC` above `4.17%`), and zero console, page, or HTTP `>= 400` errors. |

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`musicxml-core`** | `pkg/core/musicxml/**`, `cmd/jiwa-cli/**` | `.mxl` ZIP extractor (`mxl.go`), BOM/UTF-16 decoder, red-team bounds, per-staff span anchoring + `reconcileImportedSpans`, unit/security/corpus/CLI tests |
| **`wasm-bridge`** | `cmd/jiwa-wasm/**`, `web/src/contracts/ports.ts`, `web/src/core-client/**`, `web/public/jiwa-core.wasm` | `ImportMusicXMLBytes`, OOM-guarded `Uint8Array` `syscall/js` bridge, widened `importMusicXml(string or Uint8Array)`, rebuilt WASM + `gate2Parity.test.ts` `.mxl` parity |
| **`web-editor-import`** | `web/src/editor/**`, `web/e2e/ac21-mxl-import.spec.ts` | `pickBinaryFile` + cancel/size guards, `Import .musicxml / .mxl…` copy & `accept` filter, `ImportWarningBannerView` + `DismissWarnings`, render error guard, Vitest + Playwright E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Security** | Zip-bomb & traversal rejection | 100% of 11 negative fixtures | `0` panics, `0` OOM allocations `> 32 MiB` |
| **Payload** | `gzip -9 web/public/jiwa-core.wasm` | `~1.72–1.80 MiB` | `< 2.5 MB` (`2,621,440 B`) |
| **Latency** | `.mxl` upload to `>= 20` SVG `g.note` (`bach`, `mozart`) | `< 1,500 ms` | `< 4,000 ms` (`pillar:mxl-web` poll ceiling) |
| **Determinism** | Native CLI vs. WASM output on `.mxl` fixtures | Byte-identical JSON/XML/warnings | `0` diffs across `bach` and `mozart` |
| **Purity & ISP** | Go stdlib-only / TS domain purity / port methods | `0` external deps, `<= 4` methods | `TestStaticCorePurity` + `domainPurity` + `valueObjects` green |

### Build-vs-Buy & 12-Factor App Constraints
- **Build vs. Buy:** Use Go stdlib `archive/zip` (zero third-party JS zip libraries like JSZip in `web/`; keeps `.mxl` extraction single-sourced inside `pkg/core/musicxml` so CLI and browser WASM share identical security bounds and byte-for-byte behavior). Retain delegated Verovio WASM engraving behind `EngraverPort`.
- **Stateless & Local-First (12-Factor):** Zero server-side upload endpoints, zero external CDN requests, deterministic builds via pinned `go.mod` + `web/package-lock.json`, and content-hashed `?v=<sha256>` static WASM assets preventing stale CDN version skew.

### Explicit Out-of-Scope Guardrails (Deferred to Slices 2–8)
- `.mxl` **export** (writing compressed ZIP containers).
- Multi-note chords (`pillar:chords`) and lifting the 2-voice/staff cap to 4+ voices (`pillar:multi-voice`) — including `overlapping pinned spans in NormalizeGaps` on `weber-concertino-clarinet`, `handel-lascia-chio-pianga`, and `schumann-dichterliebe-no2`.
- Articulations, fermatas, ornaments, grace notes, repeats/voltas, expanded ensemble `PartRole`/`InstrumentKind`, tuplets, pedals, ottavas, harmony, metronome, and new editor mutation commands.
- Any edits to frozen files: `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, or `pkg/core/score/span.go`.

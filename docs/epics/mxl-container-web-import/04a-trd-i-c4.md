# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`mxl-container-web-import`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [musicxml-core, wasm-bridge, web-editor-import]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Real-world sheet music arrives as compressed archives that our parser rejects, our browser bridge corrupts into text, and our banner mistakes for fatal errors whenever harmless warnings appear. This design keeps archive unpacking and span cleanup inside our pure Go core, widens the browser bridge for raw binary bytes, and separates fatal errors from warnings in the editor. We deliver in three ordered waves so shared contracts and the browser binary stay aligned while leaving engraving, playback, and ontology untouched.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains** | `musicxml-core` (Wave 1), `wasm-bridge` (Wave 2), `web-editor-import` (Wave 3) |
| **Ontology Delta** | Zero changes — `docs/ontology.cue` remains frozen and 100% compliant |
| **Core Extraction** | Go stdlib `archive/zip` only; integer bounds (`16 MiB` zip, `32 MiB` XML, `128` entries, `200x` ratio) |
| **Binary Wire Contract** | Widen `importMusicXml` to accept `string` or `Uint8Array`; copy via `js.CopyBytesToGo` |
| **UI Banner Split** | Fatal `import-error-banner` (`role="alert"`) decoupled from amber `import-warning-banner` (`role="status"`) |
| **Amendment (`04b`)** | None required — full Option B, rational-beat, ISP, and cache-busting compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Before diving into diagrams and contracts, follow how arranger "Budi" opens a compressed Mozart string quartet (`mozart-k155-mvt1.mxl`, `18,428 B`, 4 parts, 119 bars):

1. **Trigger & size guard:** Budi clicks `jiwa ▾`, chooses `Import .musicxml / .mxl…`, and selects the file. The browser file adapter checks `0 < size <= 16 MiB` before allocating memory and reads raw bytes with `file.arrayBuffer()`.
2. **Binary WASM crossing:** The core client passes the raw `Uint8Array` into the browser bridge (`__jiwaCore.importMusicXml`). Go checks `byteLength <= 32 MiB` before allocating a slice and copies raw bytes using `js.CopyBytesToGo`.
3. **Hardened extraction:** The Go MusicXML package detects the ZIP signature (`PK\x03\x04`), validates entry counts and safe paths before `path.Clean`, reads `META-INF/container.xml` (`<= 64 KiB`), and inflates `movement1.xml` (`706,640 B`, `38.35x` ratio) via `io.LimitReader`.
4. **Span-safe parsing:** Dynamics preceding rests wait on their own staff for the next pitched note, and a deterministic reconciler prunes any remaining invalid spans with sorted `WarnUnclosedSpan` warnings before `Score.Validate()`.
5. **Engraving & feedback:** The editor receives a valid canonical score plus non-fatal warnings, engraves `2,490` notes through unchanged Verovio WASM (`~412 ms`, well under `< 4s`), keeps the red error banner hidden, and shows the dismissible amber warning banner.

### Non-Negotiable Architectural Invariants

- **Strict Option B & Pure Go Core:** `pkg/core/musicxml` stays 100% Go standard library (`INV-MUSICXML-PURE`) with zero floating-point arithmetic (`INV-RATIONAL-BEATS-MUSICXML`), guaranteeing byte-identical native CLI and browser WASM behavior.
- **Zero External JS Zip Dependencies:** Archive parsing lives solely in Go (`archive/zip`), never duplicated in TypeScript (`web/`), so security bounds cannot drift between CLI and browser.
- **ISP & Domain Purity Budgets:** `web/src/editor/domain/ports.ts` preserves exactly `15` interfaces with `<= 4` methods each, and `editorSession.ts` stays strictly under `500` lines (`domainPurity.test.ts`).
- **Delegated Engraving & Cache-Busting:** `VerovioEngraver` behind `EngraverPort` remains untouched; rebuilt `jiwa-core.wasm` stays under `2.5 MB` gzipped and retains build-time SHA-256 `?v=<sha256>` cache-busting (`AGENTS.md`).
- **Frozen Governance Boundary:** Zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, or `pkg/core/score/span.go`.

---

## 2. C4 Level 1 — System Context

`jiwa` executes wholly locally in desktop web browsers and as a native Go CLI binary, importing standard `.mxl` ZIP containers with zero backend servers or external network requests.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choral / Chamber Arranger ("Budi")** | Primary User | Uploads `.mxl`, `.musicxml`, or `.xml` in desktop browser; inspects engraved SVG and banners |
| **CLI / Agentic Maintainer ("Nadia")** | Secondary User | Runs `jiwa-cli import-xml`, parity suites, `bizwf ontology check`, and corpus oracles |
| **Local Score Files** | Local Storage | MusicXML 3.1/4.0 `.mxl` ZIP containers, plain `.musicxml`/`.xml`, and `.jiwa.json` files |
| **Browser Runtime & Audio** | Host Platform | Provides file chooser (`ArrayBuffer`), WASM runtime, SVG DOM, and Web Audio API |
| **GitHub Pages Static Host** | Distribution | Serves Vite-hashed JS/CSS and SHA-256 `?v=<sha256>` cache-busted WASM assets |
| **Remote Backend / External CDN** | Excluded | Strictly blocked; zero uploads and zero external CDN calls enforced offline |

---

## 3. C4 Level 2 — Containers & Bounded Domains

The vertical slice decomposes into **3 strictly bounded domains** (`domains: [musicxml-core, wasm-bridge, web-editor-import]`) with **zero overlapping write paths**, consuming unchanged Option B siblings (`VerovioEngraver`, `WebAudioPlayer`, and frozen `pkg/core/score`) strictly through existing ports.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** `.mxl` import is a stateless request/response pipeline (read bytes -> validate ZIP -> parse XML -> replace active score -> render) with no new multi-state cross-domain lifecycle; `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix & Wave Sequencing

| Domain (Wave) | Exclusive Write Paths | Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`musicxml-core` (Wave 1)** | `pkg/core/musicxml/**`, `cmd/jiwa-cli/**` | Go 1.27 stdlib; read-only `measure`, `note`, `score` | `pkg/core/score/span.go`, `docs/ontology.cue`, `web/**`, floats |
| **`wasm-bridge` (Wave 2)** | `cmd/jiwa-wasm/**`, `web/src/contracts/ports.ts`, `web/src/core-client/**`, `web/public/jiwa-core.wasm` | Wave 1 `pkg/core/musicxml`; `syscall/js` in `cmd/jiwa-wasm` only | `web/src/editor/**`, `web/src/engraver/**`, `pkg/core/**` |
| **`web-editor-import` (Wave 3)** | `web/src/editor/**`, `web/e2e/ac21-mxl-import.spec.ts` | Wave 2 widened `ScoreCorePort` & rebuilt `jiwa-core.wasm` | `web/src/contracts/**`, `web/src/core-client/**`, `pkg/core/**` |

### Why Wave 1 -> Wave 2 -> Wave 3 Ordering Is Mandatory

1. **WASM binary dependency:** `web/public/jiwa-core.wasm` compiles `pkg/core/musicxml` and `cmd/jiwa-wasm` together, so Wave 2 depends on Wave 1 landing cleanly.
2. **TypeScript parameter contravariance:** `valueObjects.test.ts` statically asserts `const _int: ScoreInteropPort = core` (`ScoreCorePort`). Widening `ScoreInteropPort.importMusicXml` to accept `string` or `Uint8Array` in Wave 3 compiles cleanly only once Wave 2 widens `ScoreCorePort.importMusicXml` in `web/src/contracts/ports.ts`.
3. **Real browser E2E:** `ac21-mxl-import.spec.ts` uploads real `.mxl` corpus files through the rebuilt `jiwa-core.wasm` from Wave 2.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Compliant)

`docs/ontology.cue` is frozen by the goal charter (`AC-5`) and already models every domain, entity, and invariant touched by this epic.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Go Domains** | Unchanged | `musicxml` already allows `["measure", "note", "score"]` with `pure: true` |
| **TS Domains** | Unchanged | `web_contracts`, `web_core_client`, and `web_editor` keep exact `web_contracts` dependency edges |
| **Entities** | Unchanged | `MusicXMLCodec`, `WasmScoreCoreClient`, and `EditorSession` already own all modified behaviors |
| **Invariants** | Unchanged | `INV-MUSICXML-PURE` (stdlib-only) and `INV-RATIONAL-BEATS-MUSICXML` (no `float64`) remain intact |
| **Actions** | Unchanged | Zero new AST `Command` types; `.mxl` import uses existing `Session.LoadScore` path |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Deep Modules:** New `pkg/core/musicxml/mxl.go` encapsulates ZIP detection, bounds enforcement, path validation, `container.xml` resolution, and BOM/charset decoding behind `MusicXMLCodec.Import([]byte)` (`XMLCodec` stays at `2` methods).
- **Flat Guard Clauses:** Go validation and fallback paths in `mxl.go`, `import.go`, and `cmd/jiwa-wasm/main.go` use early returns and guard clauses (`nesting <= 3`, `fn <= 50 LOC`).
- **Parse-Don't-Validate at Boundaries:** Both `BrowserFileAdapter.pickBinaryFile` and `cmd/jiwa-wasm` reject empty or oversized payloads *before* copying buffers across memory boundaries.
- **Consumer-Owned ISP Ports:** `web/src/editor/domain/ports.ts` stays at `15` interfaces with `<= 4` methods each; `PickedBinaryFile` uses a TypeScript `type` alias rather than `export interface` so the static regex gate stays exact.

---

## 5. Frozen Cross-Domain Contracts & Schemas

### 5.1 Contract A — Pure-Go `.mxl` Container Extractor (`musicxml-core`)

`pkg/core/musicxml/mxl.go` runs inside `importMusicXML(raw []byte)` before XML token scanning and returns `score.ErrUnsupportedMusicXML` on every negative case with zero panics.

#### Magic Bytes & Container Lookup
1. Inspect raw prefix *before* `TrimSpace` or BOM stripping: empty/whitespace, `PK\x05\x06`, `PK\x07\x08`, or unrecognized `PK*` bytes immediately return `ErrUnsupportedMusicXML`.
2. `PK\x03\x04` enters ZIP extraction via Go stdlib `archive/zip.NewReader(bytes.NewReader(raw), int64(len(raw)))`.
3. Resolve `META-INF/container.xml` by preferring exact normalized path `"META-INF/container.xml"` and allowing a single unique case-insensitive `"meta-inf/container.xml"` fallback (rejecting duplicates).
4. Select `<rootfile full-path="..." media-type="..."/>` in strict 4-tier priority, skipping nested archive MIME (`application/vnd.recordare.musicxml`) and non-XML MIME types (`application/pdf`, `image/*`, `audio/*`):
   - **Priority 1:** `media-type == "application/vnd.recordare.musicxml+xml"`.
   - **Priority 2:** `media-type == ""` and `full-path` ends in `.musicxml` or `.xml` (case-insensitive).
   - **Priority 3:** `media-type == ""` with any safe non-empty `full-path`.
   - **Priority 4:** `media-type == "application/xml"` or `"text/xml"`.

#### Integer-Only Security Bounds & Encoding Rules

| Bound | Constant | Hard Limit | Enforcement |
| :--- | :--- | :---: | :--- |
| Compressed `.mxl` | `maxMXLCompressedBytes` | `16 MiB` | Checked on `len(raw)` before `zip.NewReader` |
| `container.xml` | `maxMXLContainerXMLBytes` | `64 KiB` | Enforced via `io.LimitReader(rc, max+1)` |
| Rootfile XML | `maxMXLRootfileBytes` | `32 MiB` | Enforced via `io.LimitReader` and raw XML check |
| ZIP entry count | `maxMXLEntryCount` | `128` | Checked on `len(zr.File)` before indexing |
| Compression ratio | `maxMXLCompressionRatio` | `200x` | Integer division using `max(compressed, 1024)` floor |
| Total decompressed | `maxMXLTotalUncompressedBytes` | `32 MiB` | Cumulative cap across `container.xml` and rootfile |

- **Mandatory Red-Team Guards (`FX-2.1`–`FX-2.11`):** Never trust `f.UncompressedSize64` alone (always cap live reads with `io.LimitReader`). Run `validateMXLPath` on every non-directory entry and `full-path` *before* `path.Clean`, rejecting empty paths, NUL, control chars (`< 0x20`), backslashes, leading `/`, Windows drives (`C:`), trailing `/`, and any `".."` segment (stripping `./` only afterward). Reject duplicate normalized paths, encrypted entries (`f.Flags&0x1 != 0`), symlinks (`f.Mode()&fs.ModeSymlink != 0`), and nested ZIP rootfiles (`PK\x03\x04` or `PK\x05\x06`).
- **BOM & Charset Decoding (`FX-1.6`–`FX-1.10`):** Strip UTF-8 BOM (`\xEF\xBB\xBF`), decode UTF-16 LE/BE BOM payloads (rejecting odd remaining byte length) using stdlib `encoding/binary` and `unicode/utf16`, and supply an `xml.Decoder.CharsetReader` supporting `utf-8`, `utf-16*`, `us-ascii`, and `iso-8859-1`/`latin1` while rejecting unknown encodings. Rely on default Go `encoding/xml` (`Entity == nil`) to block XXE DTD expansion.

---

### 5.2 Contract B — Per-Staff Span Capture & Post-Import Reconciliation (`musicxml-core`)

`pkg/core/score/span.go` is frozen; all span hygiene lives strictly inside `pkg/core/musicxml/import.go` and `import_measure.go`:

1. **Staff-Indexed Pending State:** Replace scalar `pendingDyn`, `pendingWedgeStart`, and `pendingWedgeStop` on `measureParseState` with per-staff slices sized to `staffCount`. Persist `pendingWedgeStartByStaff` and `openWedge` across measure boundaries in `parseXMLPart`.
2. **Pitch-Anchored Rest Deferral:** In `handleImportedNote`, when `ev.IsRest()` (`xn.Rest != nil || xn.Pitch == nil`), leave `pendingDynByStaff[sIdx]`, `pendingWedgeStartByStaff[sIdx]`, `pendingWedgeStopByStaff[sIdx]`, and `lastEmittedIDByStaff[sIdx]` untouched so directions attach to the next pitched note on that staff.
3. **Unconsumed Span Warnings:** In `finalizeImportedMeasure`, clear any remaining `pendingDynByStaff[sIdx]` and append `Warning{Code: WarnUnclosedSpan, MeasureNumber: st.mNum, PartName: st.pName, Element: "dynamic", ...}`. At end of `parseXMLPart`, emit `WarnUnclosedSpan` (`Element: "wedge"`) for any unclosed `openWedge` or unconsumed `pendingWedgeStartByStaff`.
4. **Post-Import `reconcileImportedSpans(s *score.Score) []Warning`:** Run immediately before `s.Validate()`. Mirror every invariant of `score.SpanIntegritySpec` using an exact rational-beat event timeline (`s.EffectiveCapacity(mIdx)`): prune broken, cross-staff, wrong-voice, non-contiguous/mismatched ties, invalid slurs, duplicate dynamics, and overlapping hairpins in stable order; strip lyrics on surviving tie continuations; append deterministic `WarnUnclosedSpan` (`Element: string(sp.Kind)`) for every dropped span and sort via `sortWarnings`.

---

### 5.3 Contract C — Binary JS↔WASM Wire Protocol (`wasm-bridge`)

Existing string callers remain 100% compatible while binary `.mxl` files cross the WASM boundary with zero UTF-8 encoding.

#### TypeScript Contracts (`web/src/contracts/ports.ts` & `web/src/core-client/types.ts`)

```ts
// web/src/contracts/ports.ts (widened signature on ScoreCorePort)
importMusicXml(
  rawXml: string | Uint8Array,
): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] };

// web/src/core-client/types.ts (widened signature on WasmCommandBridge)
export interface WasmCommandBridge {
  call(method: WasmMethod, arg?: string | Uint8Array): string;
  isReady(): boolean;
  release(): void;
}
```

#### Go WASM Bridge (`cmd/jiwa-wasm/protocol.go` & `cmd/jiwa-wasm/main.go`)
- Add `BridgeHandler.ImportMusicXMLBytes(raw []byte) string`; delegate `ImportMusicXML(rawXML string)` directly to `ImportMusicXMLBytes([]byte(rawXML))`.
- Cache `uint8ArrayCtor := js.Global().Get("Uint8Array")` once at boot in `main.go`.
- On `__jiwaCore.importMusicXml(arg)`:
  1. Guard `handler != nil && len(args) >= 1`.
  2. If `args[0].InstanceOf(uint8ArrayCtor)`: read `byteLen := args[0].Get("byteLength").Int()` **before** allocating Go memory; reject `byteLen <= 0 || byteLen > 32<<20` with `ErrUnsupportedMusicXML`; allocate `buf := make([]byte, byteLen)`, copy with `n := js.CopyBytesToGo(buf, args[0])`, verify `n == byteLen`, and call `handler.ImportMusicXMLBytes(buf)`.
  3. Else if `args[0].Type() == js.TypeString`: reject `args[0].Length() > 32<<20` before calling `.String()`, then call `handler.ImportMusicXML(args[0].String())`.
  4. Else return `ErrUnsupportedMusicXML` JSON without panicking or mutating active session state.
- **Asset Build & Cache-Busting:** Rebuild `web/public/jiwa-core.wasm` via `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`, verify `gzip -9 < 2,621,440 B`, and preserve `vite.config.ts` SHA-256 `?v=<sha256>` injection.

---

### 5.4 Contract D — Binary Picker, Banner Split & Render Guard (`web-editor-import`)

#### ISP-Preserving Ports (`web/src/editor/domain/ports.ts`)

```ts
export type PickedBinaryFile = {
  readonly name: string;
  readonly size: number;
  readonly bytes: Uint8Array;
};

// ScoreInteropPort (4 methods — unchanged count)
export interface ScoreInteropPort {
  importMusicXml(raw: string | Uint8Array): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] };
  exportMusicXml(): string;
  encodeRehearsalLink(params: RehearsalLinkParams): RehearsalLinkEncodeResult;
  decodeRehearsalLink(hash: string): RehearsalLinkDecodeResult & {
    readonly history?: HistoryMeta;
    readonly diagnostics?: readonly LintDiagnostic[];
  };
}

// BrowserFilePort (4 methods — replaces pickTextFile with pickBinaryFile)
export interface BrowserFilePort {
  downloadTextFile(filename: string, content: string, mimeType: string): void;
  pickBinaryFile(accept: string): Promise<PickedBinaryFile | null>;
  copyToClipboard(text: string): Promise<boolean>;
  setDirtyUnloadGuard(isDirty: boolean): void;
}
```

#### Adapter & Reducer Rules
- **`BrowserFileAdapter.pickBinaryFile(accept)`:** Uses a single `settled` guard across `change`, `cancel`, and a `300ms` `window.focus` fallback so canceled dialogs resolve `null` without leaking Promises. Before calling `file.arrayBuffer()`, rejects `file.size === 0` or oversized files (`> 16 MiB` for `.mxl`, `> 32 MiB` for `.musicxml`/`.xml`) with a typed error caught by `EditorShell` and dispatched as `DispatchFailed` (`ErrUnsupportedMusicXML`).
- **`EditorShell` File Dispatch & Render Guard:**
  - `PickAndLoadJson` decodes `f.bytes` via `new TextDecoder("utf-8", { fatal: true }).decode(f.bytes)`, dispatching `DispatchFailed` on invalid UTF-8.
  - `PickAndImportMusicXml` opens `.mxl,.musicxml,.xml,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml,application/xml,text/xml` and passes `f.bytes` directly to `coreInterop.importMusicXml(f.bytes)`.
  - `executeRender` wraps `engraver.render()` in `try/catch` and dispatches `DispatchFailed` on `EngraverError` so no uncaught `pageerror` escapes.
- **UI Copy & Selectors:** `ChromeHeaderView` updates menu item to `"Import .musicxml / .mxl…"` (`data-testid="import-musicxml-btn"`); `EmptyPresetView` updates button to `"Import .musicxml / .mxl"` (`data-testid="empty-import-musicxml-btn"`).
- **Split Error vs. Warning Banners:**
  - `ImportErrorBannerView` (`data-testid="import-error-banner"`, `role="alert"`) renders **only** `snap.errorBanner` and dispatches `{ type: "DismissError" }`.
  - New `ImportWarningBannerView` (`data-testid="import-warning-banner"`, `role="status"`, amber tokens `var(--lint-amber-bg)`, `var(--lint-amber)`, `var(--text-primary)`) renders **only** `snap.warnings` with dismiss button `data-testid="dismiss-warnings-btn"` dispatching `{ type: "DismissWarnings" }`.
  - In `EditorSession`, `DismissError` clears `errorBanner` and `overflowActive` without wiping `warnings`; `DismissWarnings` clears `warnings` without wiping `errorBanner`; `BootSucceeded` clears `warnings`; `DispatchSucceeded` (`origin === "load"`) clears `errorBanner` and replaces `warnings`.

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Artifact or Path | Baseline / Measured | Hard Ceiling | Verification Fixture |
| :--- | :---: | :---: | :--- |
| `gzip -9 web/public/jiwa-core.wasm` | `1.67 MiB` (`1,755,781 B`) | `< 2.5 MB` (`2,621,440 B`) | `FX-7.1`, `AC-7` |
| `bach-bwv1.6.mxl` full upload to SVG | `~111 ms` Verovio render | `< 4,000 ms` end-to-end | `FX-10.1`, `AC-10` |
| `mozart-k155-mvt1.mxl` full upload to SVG | `~412 ms` Verovio render | `< 4,000 ms` end-to-end | `FX-10.2`, `AC-10` |
| `gate2Parity.test.ts` `beforeAll` hook | `go build ./cmd/jiwa-cli` | `>= 60,000 ms` timeout | `FX-7.4`, `AC-7` |
| `web/src/editor/domain/editorSession.ts` | `463` LOC | `<= 500` LOC ratchet | `FX-8.1`, `AC-8` |

### Gate Mapping to `03c-test-fixtures.md`

1. **Gate 1 (`musicxml-core` — `FX-1.*` to `FX-5.*`):** All 10 container/encoding tests, all 11 red-team negative ZIP classes, all 6 span-hygiene/reconciliation cases, all 8 corpus `.mxl` round-trips via `jiwa-cli`, `go test -race -count=1 ./...`, `bizwf ontology check`, and zero diffs on frozen files.
2. **Gate 2 (`wasm-bridge` — `FX-6.*`, `FX-7.*`, `FX-11`):** Binary `Uint8Array` + string backward compatibility, pre-allocation `32 MiB` OOM guard, `gzip -9 jiwa-core.wasm < 2.5 MB`, byte-identical CLI-WASM parity on `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`, and updated `?v=<sha256>` query hashes.
3. **Gate 3 (`web-editor-import` — `FX-8.*` to `FX-12.*`):** Static ISP (`15` interfaces, `<= 4` methods) and purity tests, `BrowserFileAdapter` cancel/size/binary tests, independent error/warning banner tests, Playwright `web/e2e/ac21-mxl-import.spec.ts`, and local preview + live Pages `goal-verify.sh` / `goal-corpus-oracle.sh` (`pillar:mxl-web` passing, `BIZWF_ORACLE_METRIC > 4.17`).

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `mxl-container-web-import` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero external Go dependencies (`INV-MUSICXML-PURE`); zero third-party JS zip libraries; pinned `go.mod` and `web/package-lock.json` |
| **Config & Backing Services (III, IV)** | Zero server endpoints, secrets, or databases; preview target overrides cleanly via `JIWA_PAGES_URL` during local verification |
| **Build/Release & Statelessness (V, VI)** | Immutable static bundle (`vite build`) with SHA-256 `?v=<sha256>` WASM cache-busting; `MusicXMLCodec.Import` is 100% pure and stateless |
| **Dev/Prod Parity (X)** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile identical `pkg/core/musicxml` source, proven byte-identical by `gate2Parity.test.ts` |
| **Diagnostics & Agentic Tools (XI, 12-Factor Agent)** | Pure Go emits zero stdout; structured `DomainError` and sorted `MusicXMLWarning[]` cross explicit typed ports with deterministic `NodeID`s |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Stdlib `archive/zip` only, zero `float32`/`float64`, zero DOM/network/OS I/O, identical native CLI and WASM compilation |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; raw `Uint8Array` bytes dispatch through `ScoreInteropPort` and `ScoreCorePort` into `pkg/core` |
| **1.3 Delegated Engraving & Cache-Busting** | **PASS** | `VerovioEngraver` untouched behind `EngraverPort`; rebuilt `jiwa-core.wasm` preserves build-time `?v=<sha256>` query hashes |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/mxl-container-web-import/` with paired Excalidraw diagrams and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race`, 100% `eventId -> BBox` check, TS typecheck/unit tests, and real file-chooser Playwright E2E asserting `>= 20` SVG `g.note` elements |

**Determination:** Zero repository architecture standards require modification; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Briefs for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes across **3 strictly bounded domains** in wave order:

1. **`domains/musicxml-core/` (Wave 1 — `pkg/core/musicxml/**`, `cmd/jiwa-cli/**`):**
   - Implement `pkg/core/musicxml/mxl.go` (magic bytes, integer ZIP bounds, pre-clean Zip-Slip guard, 4-tier `<rootfile>` selection, UTF-8/UTF-16/Latin-1 decoding).
   - Upgrade `import.go` and `import_measure.go` to staff-indexed pending dynamics/wedges with rest deferral and post-import `reconcileImportedSpans` before `s.Validate()`.
   - Deliver Go unit, 11-class security, span-reconciliation, and 8-score CLI corpus tests (`FX-1.*`–`FX-5.*`).
2. **`domains/wasm-bridge/` (Wave 2 — `cmd/jiwa-wasm/**`, `web/src/contracts/ports.ts`, `web/src/core-client/**`, `web/public/jiwa-core.wasm`):**
   - Add `ImportMusicXMLBytes` and OOM-guarded `Uint8Array` + `string` dispatch via `js.CopyBytesToGo` in `cmd/jiwa-wasm`.
   - Widen `ScoreCorePort.importMusicXml` and `WasmCommandBridge.call` to accept `string` or `Uint8Array` without breaking string callers.
   - Rebuild `web/public/jiwa-core.wasm`, verify `< 2.5 MB` gz and `?v=<sha256>`, and extend `gate2Parity.test.ts` (preserving `60_000ms` timeout) with `bach` and `mozart` `.mxl` parity + negative binary checks (`FX-6.*`, `FX-7.*`, `FX-11`).
3. **`domains/web-editor-import/` (Wave 3 — `web/src/editor/**`, `web/e2e/ac21-mxl-import.spec.ts`):**
   - Replace `pickTextFile` with `pickBinaryFile` (`PickedBinaryFile` type alias) on `BrowserFilePort` (`15` interfaces, `<= 4` methods), adding pre-read size validation and cancel/focus cleanup.
   - Split `ImportErrorBannerView` (`role="alert"`) and new `ImportWarningBannerView` (`role="status"`), add `DismissWarnings` in `EditorSession` (`< 500` LOC), update menu/empty-state labels and `accept` filter, and wrap `executeRender` in `try/catch`.
   - Deliver Vitest suites, `web/e2e/ac21-mxl-import.spec.ts`, and local preview verification against `goal-verify.sh` and `goal-corpus-oracle.sh` (`FX-8.*`–`FX-12.*`).

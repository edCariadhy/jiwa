# 05a. TRD II — Domain & Essential Complexity Design (`web-editor-import`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1, Wave 3)  
> **Bounded Domain:** `web-editor-import` (`web_editor` in `docs/ontology.cue`)  
> **Upstream Human Gates:** `04a-trd-i-c4.md` (`status: approved`, `approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Workflow Flags:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false` *(no new lifecycle states; orthogonal banner dismissal and stateless file validation only)*  
> **Exclusive Write Paths:** `web/src/editor/**`, `web/e2e/ac21-mxl-import.spec.ts`  
> **Wave Prerequisite:** Wave 2 (`wasm-bridge`) merged (`ScoreCorePort.importMusicXml` widened to `string` or `Uint8Array`, rebuilt `web/public/jiwa-core.wasm` present)

---

## In Three Sentences

Today, the web editor corrupts compressed `.mxl` files by reading them as UTF-8 text, leaks unresolved Promises when users cancel the file picker, and renders harmless MusicXML warnings inside the fatal red error banner. This domain design moves file-size and format validation into a pure domain policy, replaces text picking with an ISP-safe binary picker, and splits fatal errors from non-fatal amber warnings with independent dismissal in `EditorSession`. Every browser and DOM detail stays trapped behind existing ports so domain purity, interface limits, and Verovio engraving remain untouched.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Additions** | `ImportFileDescriptor`, `ImportFilePolicy`, `IsValidImportFileSpec`, `DismissWarnings` action |
| **ISP Port Budget** | Exact `15` interfaces in `ports.ts`, `<= 4` methods each (`PickedBinaryFile` uses `type` alias) |
| **Size Guard Rule** | Reject `0 B`, `> 16 MiB` (`.mxl`), or `> 32 MiB` (`.musicxml`, `.xml`, `.json`) before `arrayBuffer()` |
| **Banner Separation** | Red `import-error-banner` (`role="alert"`) vs. amber `import-warning-banner` (`role="status"`) |
| **Render Safety** | Wrap `engraver.render()` in `try/catch`, routing failures to `DispatchFailed` (`0` `pageerror`s) |
| **State Diagram** | `state_diagram_needed: false` — extends existing `EditorSession` without new states |

---

## 1. First-Principles Domain Invariants

### Worked End-to-End Flow Inside `web-editor-import`

Follow arranger "Budi" uploading `mozart-k155-mvt1.mxl` (`18,428 B`, 4 parts, 119 bars) after opening a blank score:

1. **Menu trigger:** Budi opens `jiwa ▾` and clicks `Import .musicxml / .mxl…` (`data-testid="import-musicxml-btn"`), dispatching `ImportMusicXmlRequested`.
2. **Effect emission:** `EditorSession` transitions cleanly without mutating the score and emits `PickAndImportMusicXml`.
3. **Pre-read metadata gate:** `BrowserFileAdapter.pickBinaryFile` receives the selected file, validates `{ name, size }` via `ImportFilePolicy` (`0 < 18,428 <= 16 MiB`) *before* calling `file.arrayBuffer()`, and resolves raw `Uint8Array` bytes.
4. **WASM import crossing:** `EditorShell` passes the raw `Uint8Array` directly to `coreInterop.importMusicXml(f.bytes)`, receiving a valid canonical `ScoreDTO` and non-fatal Slice 1 warnings.
5. **State commit & split banners:** `EditorSession` handles `DispatchSucceeded` (`origin: "load"`), clears `errorBanner` to `null`, stores `warnings`, and schedules one coalesced render. Verovio renders `>= 20` SVG `g.note` elements in `< 4s`; `import-error-banner` stays hidden while `import-warning-banner` shows the dismissible warning count.

### Irreducible Domain Truths

Before naming DOM elements or browser APIs, `web-editor-import` obeys six irreducible invariants:

- **INV-WEI-1 (Raw Byte Fidelity):** Compressed `.mxl` bytes MUST NEVER undergo UTF-8 text decoding inside `web/src/editor/`. Only `.jiwa.json` payloads decode to UTF-8, and they MUST use strict fatal decoding (`fatal: true`) so invalid byte sequences fail cleanly.
- **INV-WEI-2 (Pre-Allocation Size & Emptiness Guard):** File metadata validation MUST execute strictly before reading file contents into memory. Every file MUST satisfy `size > 0` and `size <= maxBytes(extension)` (`16 MiB` for `.mxl`, `32 MiB` for `.musicxml`, `.xml`, and `.json`).
- **INV-WEI-3 (Fatal vs. Non-Fatal Surface Orthogonality):** Fatal error state (`errorBanner: string | null`) and non-fatal warning state (`warnings: readonly MusicXMLWarning[]`) are independent state channels. Dismissing one MUST NEVER clear the other, and warnings alone MUST NEVER trigger a fatal error surface.
- **INV-WEI-4 (Zero-Mutation Failure Preservation):** Any rejected file pick, invalid UTF-8 JSON payload, core import error, or engraving exception MUST leave the active `score`, `cursor`, and `history` completely untouched while surfacing the error message.
- **INV-WEI-5 (Cancel-Safe Resource Disposal):** Every interactive file-pick operation MUST settle deterministically (`PickedBinaryFile` or `null` or typed rejection) and detach all event listeners and timers on settlement or shell disposal.
- **INV-WEI-6 (Ontology, Purity & ISP Ceilings):** `docs/ontology.cue` stays frozen (`web_editor` imports only `web_contracts`). Every file under `web/src/editor/domain/*.ts` stays `<= 500` LOC with zero DOM, browser global, WASM, or adapter imports. `web/src/editor/domain/ports.ts` stays at `15` interfaces with `<= 4` methods per interface.

### Pure Reducer State Transitions (`State_t × Command → State_{t+1} ∪ Error`)

`EditorSession` retains its existing finite-state topology (`Booting`, `EmptyPresetPicker`, `NoteEntry`, `ChordStack`, `Navigate`); therefore `state_diagram_needed: false` holds. Only the orthogonal banner/warning transition equations change:

| Action (`Command`) | Precondition | Next Banner & Warning State (`State_{t+1}`) | Emitted Effects |
| :--- | :--- | :--- | :--- |
| `ImportMusicXmlRequested` | Any | Unchanged (`errorBanner`, `warnings`, `score`) | `[PickAndImportMusicXml]` |
| `DismissError` | Any | `errorBanner: null`, `overflowActive: false`, `warnings` unchanged | `[]` |
| `DismissWarnings` | Any | `warnings: []`, `errorBanner` unchanged, `overflowActive` unchanged | `[]` |
| `BootSucceeded` | Boot phase | `errorBanner: null`, `warnings: []` | Render, unload guard, focus |
| `DispatchSucceeded` (`load` or `preset`) | Core returned `ok: true` | `errorBanner: null`, `overflowActive: false`, `warnings: action.warnings ?? []` | Coalesced render, unload guard |
| `DispatchSucceeded` (`edit`, `chord-stack`, `dsl`) | Core returned `ok: true` | `errorBanner: null`, `overflowActive: false`, `warnings` preserved | Hot-swap (if playing), render |
| `DispatchFailed` | Picker, decode, core, or engraver error | `score` & `cursor` untouched; `errorBanner` set (unless `ErrDslSyntax`); `warnings` preserved | Assertive announce (+ flash if overflow) |

---

## 2. Essential Complexity (Pure Domain Core)

All pure domain logic lives strictly under `web/src/editor/domain/` and imports only `../../contracts` and sibling domain modules (`domainPurity.test.ts` verified).

### 2.1 `ImportFileDescriptor` & `ImportFilePolicy` (`web/src/editor/domain/importFilePolicy.ts`)

A dedicated pure module owns file-format classification, integer byte ceilings, `accept` filter strings, and typed domain-error rejection mapping without referencing `File`, `Blob`, `window`, or `document`.

- **Byte Ceilings (Integer Constants):**
  - `MAX_MXL_IMPORT_BYTES = 16 * 1024 * 1024` (`16,777,216 B` — mirrors Go `maxMXLCompressedBytes`)
  - `MAX_TEXT_IMPORT_BYTES = 32 * 1024 * 1024` (`33,554,432 B` — mirrors Go `maxMXLRootfileBytes` for `.musicxml`, `.xml`, and `.jiwa.json`)
- **Canonical `accept` Filters:**
  - `MUSICXML_FILE_ACCEPT = ".mxl,.musicxml,.xml,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml,application/xml,text/xml"`
  - `JIWA_JSON_FILE_ACCEPT = ".json,.jiwa.json"`
- **`ImportFileDescriptor` (Rich Value Object):**
  - Wraps `{ readonly name: string; readonly size: number }` via `ImportFileDescriptor.fromMetadata(meta)`.
  - Methods: `kind()` (`"mxl" | "musicxml" | "json" | "unknown"`), `maxBytes()`, `isEmpty()`, `exceedsLimit()`, and `toRejectionError(): DomainError | null`.
  - Uses case-insensitive suffix checks (`.mxl` -> `16 MiB`, `.musicxml` / `.xml` / `.json` -> `32 MiB`, unknown -> `32 MiB`).
- **`ImportFilePolicy` (Domain Policy / Strategy):**
  - `validateMetadata(meta: ImportFileMetadata): ImportFileValidationResult` evaluates `IsValidImportFileSpec` and returns `{ ok: true, descriptor }` or `{ ok: false, error: DomainError }`.
  - Produces `code: "ErrUnsupportedMusicXML"` with actionable human-readable messages (`"Cannot import empty file."` or `"File exceeds maximum allowed size (16 MiB for .mxl, 32 MiB for XML/JSON)."`).
  - Exports `ImportFileRejectedError extends Error` carrying `readonly domainError: DomainError` so adapters can reject Promises with structured domain semantics.

### 2.2 `IsValidImportFileSpec` (`web/src/editor/domain/specifications.ts`)

Extends the existing `BaseSpec<ImportFileMetadata>` family so import pre-flight validation follows the exact composable `Specification<T>` pattern already established in `web_editor`:

- `isSatisfiedBy(meta: ImportFileMetadata): boolean` returns `true` iff `Number.isFinite(meta.size) && meta.size > 0 && meta.size <= ImportFileDescriptor.fromMetadata(meta).maxBytes()`.

### 2.3 Orthogonal Warning Dismissal (`actions.ts` & `editorSession.ts`)

- **`web/src/editor/domain/actions.ts`:** Add `{ readonly type: "DismissWarnings" }` to `EditorAction`.
- **`web/src/editor/domain/editorSession.ts` (463 LOC -> ~466 LOC, strictly `<= 500` LOC):**
  - `DismissError`: returns `{ ...next, errorBanner: null, overflowActive: false }` (leaves `warnings` untouched).
  - `DismissWarnings`: returns `{ ...next, warnings: [] }` (leaves `errorBanner` and `overflowActive` untouched).
  - `handleBootSucceeded`: sets `errorBanner: null, warnings: []`.
  - `handleDispatchSucceeded`: replaces `warnings` with `action.warnings ?? []` when `action.origin === "load" || action.origin === "preset"`, preserving `next.warnings` on incremental edits so the 600ms overflow flash timer or normal typing never hides unread import warnings.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser DOM APIs, file-chooser listeners, `TextDecoder`, CSS tokens, and Verovio error boundaries live strictly inside `web/src/editor/adapters/`.

### 3.1 `BrowserFileAdapter` (`web/src/editor/adapters/browserFileAdapter.ts`)

Replaces `pickTextFile` with `pickBinaryFile(accept: string): Promise<PickedBinaryFile | null>` while keeping `downloadTextFile`, `copyToClipboard`, and `setDirtyUnloadGuard` unchanged.

- **Single-Settlement Lifecycle:** Track `let settled = false` and `let focusTimer: ReturnType<typeof setTimeout> | null = null`. A single `settle(action)` helper guards against duplicate settlement, removes `change`, `cancel`, and `window.focus` listeners, clears `focusTimer`, and invokes the callback once.
- **Pre-Read Metadata Gate:** Inside the `change` handler, read `const file = input.files?.[0]`. If absent, settle `resolve(null)`. Otherwise call `ImportFilePolicy.validateMetadata({ name: file.name, size: file.size })` **before** `file.arrayBuffer()`. On failure, settle `reject(new ImportFileRejectedError(verdict.error))` so `file.arrayBuffer()` is invoked `0` times (`FX-8.5`, `FX-8.6`).
- **Binary Read:** On valid metadata, call `file.arrayBuffer()` and settle `resolve({ name: file.name, size: file.size, bytes: new Uint8Array(buf) })` without any string conversion (`FX-8.2`).
- **Dual Cancel Protection:**
  - Attach `input.addEventListener("cancel", () => settle(() => resolve(null)))` for modern Chromium/Firefox (`FX-8.3`).
  - Attach `window.addEventListener("focus", onWindowFocus)` scheduling a `300ms` timer that settles `resolve(null)` if `!settled && !(input.files && input.files.length > 0)` for browsers lacking `cancel` (`FX-8.4`).

### 3.2 Split Banner Views (`importErrorBannerView.ts` & `importWarningBannerView.ts`)

| View Adapter | Selector & ARIA Role | Visibility Condition | Styling Tokens | Dismiss Action |
| :--- | :--- | :--- | :--- | :--- |
| `ImportErrorBannerView` | `import-error-banner`, `role="alert"` | `!snap.errorBanner` hides | `#FEF2F2` bg, `#DC2626` border | `{ type: "DismissError" }` |
| `ImportWarningBannerView` | `import-warning-banner`, `role="status"` | `snap.warnings.length === 0` hides | `var(--lint-amber-bg)`, `var(--lint-amber)`, `var(--text-primary)` | `{ type: "DismissWarnings" }` (`dismiss-warnings-btn`) |

- **`ImportErrorBannerView`:** Strips all `snap.warnings` logic; sets `this.root.hidden = !snap.errorBanner` and `this.textEl.textContent = snap.errorBanner ?? ""`.
- **`ImportWarningBannerView` (new):** Sets `className = "jiwa-warning-banner"`, `dataset.testid = "import-warning-banner"`, `role = "status"`, and `aria-live = "polite"`. Formats text as `Imported with ${n} MusicXML warning(s): ${firstMessage}` and binds `data-testid="dismiss-warnings-btn"` to `{ type: "DismissWarnings" }`.

### 3.3 Entry-Point Copy & Selectors (`chromeHeaderView.ts` & `emptyPresetView.ts`)

- **`ChromeHeaderView`:** Update menu item label from `"Import .musicxml…"` to `"Import .musicxml / .mxl…"` and attach `item.dataset.testid = "import-musicxml-btn"` (satisfies `pillar:mxl-web`'s `/import.*(musicxml|mxl)/i` probe and `FX-10.1`).
- **`EmptyPresetView`:** Update button label from `"Import .musicxml"` to `"Import .musicxml / .mxl"` and attach `b.dataset.testid = "empty-import-musicxml-btn"` (`FX-10.3`).

### 3.4 `EditorShell` Wiring & Render Guard (`web/src/editor/adapters/editorShell.ts`)

- **Banner Mounting:** Instantiate `this.warningBanner = new ImportWarningBannerView(dispatch)`, mount it immediately after `this.banner.root` inside `app`, and call `this.warningBanner.render(snap)` in `renderViews(snap)`.
- **`PickAndLoadJson`:** Calls `this.deps.files.pickBinaryFile(JIWA_JSON_FILE_ACCEPT)`. Checks `if (!f || this.disposed) return;`, decodes UTF-8 strictly via `new TextDecoder("utf-8", { fatal: true }).decode(f.bytes)`, and passes text to `corePersist.loadJson(content)`. Both UTF-8 decode throws and picker rejections route to `dispatchFileError` (`DispatchFailed`, zero unhandled rejections).
- **`PickAndImportMusicXml`:** Calls `this.deps.files.pickBinaryFile(MUSICXML_FILE_ACCEPT)`. Checks `if (!f || this.disposed) return;`, passes `f.bytes` directly to `this.deps.coreInterop.importMusicXml(f.bytes)`, forwards `res.warnings` to `handleCoreResult("load", res, res.warnings)`, and routes picker rejections to `dispatchFileError`.
- **`executeRender` Guard:** Wraps `this.deps.engraver.render(...)` in `try/catch`. On any thrown `EngraverError` or runtime error, dispatches `{ type: "DispatchFailed", error: { code: "ErrInvalidScore", message } }` and returns early without mutating `this.rendered` or leaking an uncaught `pageerror` (`FX-9.8`). Because `DispatchFailed` never emits `CoalescedRenderScore`, this path cannot loop.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 ISP & DIP Verification (`web/src/editor/domain/ports.ts`)

`web/src/editor/domain/ports.ts` stays at **exactly `15` `export interface` declarations**, each with **`<= 4` methods**, owned strictly by the `web_editor` consumer domain (DIP). `PickedBinaryFile` uses `export type` so the static regex check in `valueObjects.test.ts` remains exact.

```ts
// web/src/editor/domain/ports.ts (modified slices only; all other 13 interfaces unchanged)

export type PickedBinaryFile = {
  readonly name: string;
  readonly size: number;
  readonly bytes: Uint8Array;
};

/** 4. MusicXML & JW1 Rehearsal Link interop slice of ScoreCorePort (4 methods) */
export interface ScoreInteropPort {
  importMusicXml(
    rawXml: string | Uint8Array,
  ): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] };
  exportMusicXml(): string;
  encodeRehearsalLink(params: RehearsalLinkParams): RehearsalLinkEncodeResult;
  decodeRehearsalLink(hash: string): RehearsalLinkDecodeResult & {
    readonly history?: HistoryMeta;
    readonly diagnostics?: readonly LintDiagnostic[];
  };
}

/** 14. Local file I/O, clipboard & dirty unload guard contract (4 methods) */
export interface BrowserFilePort {
  downloadTextFile(filename: string, content: string, mimeType: string): void;
  pickBinaryFile(accept: string): Promise<PickedBinaryFile | null>;
  copyToClipboard(text: string): Promise<boolean>;
  setDirtyUnloadGuard(isDirty: boolean): void;
}
```

### 4.2 Pure Domain Policy Schema (`web/src/editor/domain/importFilePolicy.ts`)

```ts
import type { DomainError } from "../../contracts";

export type ImportFileKind = "mxl" | "musicxml" | "json" | "unknown";

export interface ImportFileMetadata {
  readonly name: string;
  readonly size: number;
}

export type ImportFileValidationResult =
  | { readonly ok: true; readonly descriptor: ImportFileDescriptor }
  | { readonly ok: false; readonly error: DomainError };

export const MAX_MXL_IMPORT_BYTES = 16 * 1024 * 1024;
export const MAX_TEXT_IMPORT_BYTES = 32 * 1024 * 1024;
export const MUSICXML_FILE_ACCEPT =
  ".mxl,.musicxml,.xml,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml,application/xml,text/xml";
export const JIWA_JSON_FILE_ACCEPT = ".json,.jiwa.json";

export class ImportFileRejectedError extends Error {
  public readonly domainError: DomainError;
  public constructor(domainError: DomainError) {
    super(domainError.message);
    this.name = "ImportFileRejectedError";
    this.domainError = domainError;
  }
}

export class ImportFileDescriptor {
  public readonly name: string;
  public readonly size: number;
  private constructor(name: string, size: number) { ... }
  public static fromMetadata(meta: ImportFileMetadata): ImportFileDescriptor { ... }
  public kind(): ImportFileKind { ... }
  public maxBytes(): number { ... }
  public isEmpty(): boolean { ... }
  public exceedsLimit(): boolean { ... }
  public toRejectionError(): DomainError | null { ... }
}

export class ImportFilePolicy {
  public static validateMetadata(meta: ImportFileMetadata): ImportFileValidationResult { ... }
  public static toDomainError(err: unknown, fallbackCode?: DomainError["code"]): DomainError { ... }
}
```

### 4.3 SOLID Audit Summary

| Principle | Enforcement in `web-editor-import` |
| :--- | :--- |
| **SRP** | `ImportFilePolicy` owns size/format rules; `BrowserFileAdapter` owns DOM file input; error and warning banners own separate DOM surfaces |
| **OCP** | New file format ceilings extend `ImportFileDescriptor.kind()` without modifying `BrowserFileAdapter` or `EditorShell` |
| **LSP** | `BrowserFileAdapter` and `FakeFiles` both honor `pickBinaryFile` returning `PickedBinaryFile`, `null` on cancel, or typed rejection |
| **ISP** | `ports.ts` stays at `15` interfaces, max `4` methods each; `ScoreInteropPort` stays structurally assignable from `ScoreCorePort` |
| **DIP** | Pure `web/src/editor/domain/` owns `BrowserFilePort` and `ScoreInteropPort`; adapters depend inward on domain contracts |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `web-editor-import` |
| :--- | :--- |
| **Dependencies (II)** | Zero new npm packages or third-party JS zip libraries; native browser `File.arrayBuffer()`, `Uint8Array`, and `TextDecoder` only |
| **Config (III)** | Zero hardcoded server URLs or secrets; E2E and oracle scripts target local `vite preview` or `JIWA_PAGES_URL` cleanly |
| **Stateless Processes (VI)** | `ImportFilePolicy` and `EditorSession.applyAction` are pure deterministic functions with zero ambient I/O |
| **Disposability (IX)** | `BrowserFileAdapter.pickBinaryFile` detaches `change`, `cancel`, and `window.focus` listeners and clears its `300ms` timer on every exit path; `EditorShell` guards async picker callbacks with `this.disposed` |
| **Structured Diagnostics (XI)** | Zero `console.error` or uncaught `pageerror`; fatal errors route to `role="alert"` + assertive live region, while non-fatal warnings route to polite `role="status"` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new and modified core type carries cohesive domain behavior; zero anemic `0`-method data structs are introduced.

- **Aggregate Root (`EditorSession`):** Enforces transactional state consistency across `score`, `history`, `errorBanner`, `overflowActive`, and `warnings`. Guarantees independent `DismissError` vs. `DismissWarnings`, clean reset on `BootSucceeded` / `load` / `preset`, and zero score mutation on `DispatchFailed`.
- **Value Object (`ImportFileDescriptor`):** Immutable parsed wrapper over file metadata exposing `kind()`, `maxBytes()`, `isEmpty()`, `exceedsLimit()`, and `toRejectionError()` — applying parse-don't-validate at the file-input boundary.
- **Specification (`IsValidImportFileSpec`):** Extends `BaseSpec<ImportFileMetadata>` (`isSatisfiedBy`, `and`, `or`, `not`) to keep pre-read size and emptiness invariants composable and unit-testable in pure Node without jsdom.
- **Policy / Strategy (`ImportFilePolicy`):** Centralizes extension-to-ceiling lookup (`16 MiB` `.mxl` vs. `32 MiB` XML/JSON), `accept` filter constants, and `unknown -> DomainError` normalization (`ImportFileRejectedError`), preventing duplicated validation branches across `BrowserFileAdapter` and `EditorShell`.
- **Segregated Consumer-Owned Ports (`ScoreInteropPort`, `BrowserFilePort`):** Isolates pure editor state transitions from WASM transport and browser file-dialog mechanics while staying strictly within the `<= 4` methods ISP budget.

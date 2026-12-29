# 05a. TRD II — Domain & Essential Complexity Design (`web-editor-stem-export-ui`)

> **Epic:** `offline-wav-stem-export` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 4 — Final Epic)  
> **Domain:** `web-editor-stem-export-ui` (Wave 2 — executes after Wave 1 `web-playback-stem-exporter` merges onto `main`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `04a-trd-i-c4.md` (`approved_by: goal-charter:free-choral-wedge`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a -> 02b -> 01 -> false`: stem export UI wiring is a pure functional request projection behind a single `idle`/`busy` concurrency guard, not a multi-stage lifecycle or approval state machine)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor` imports `web_contracts` only; `main.ts` injects Wave 1's `createPureStemExporter()`)  
> **Owner:** `tech-lead-domain` (`web-editor-stem-export-ui`)  
> **Downstream Consumers:** `swe-agent` (`web-editor-stem-export-ui`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-4`, `AC-5`, `AC-6`, `AC-7`, `AC-8`, `AC-9`, `AC-10` (`FX-04a`–`FX-07c`, `E2E-1`–`E2E-4`)

---

## In Three Sentences

Wave 1 builds the offline audio synthesizer and its shared port, yet the editor still hides Practice Audio buttons in the Share Sheet and only downloads text files. Wave 2 widens the browser file port for binary audio without breaking its interface cap, wires lazy playback compilation into the editor shell, and injects the exporter from the app entry point. Every export runs locally with zero network calls, honors the active loop and tempo, keeps playback working afterwards, and completes all eleven rehearsal checks.

## At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/main.ts`, `ports.ts`, `browserFileAdapter.ts`, `shareSheetView.ts`, `editorShell.ts`, `editor.css`, editor tests, `ac29`, `ac30` |
| **Must Never Touch** | `web/src/contracts/**`, `web/src/playback/**`, `web/src/editor/domain/{actions,effects,editorSession,rehearsal*}.ts`, `pkg/core/**`, protected paths |
| **ISP Port Ratchet** | Widen `BrowserFilePort.downloadTextFile` to `string or Uint8Array`; preserve `15` interfaces (`<= 4` methods each) |
| **Lazy Compile Guard** | Compile `cachedPlan` lazily on export; track `planLoadedInPlayback` so post-export Play still calls `loadPlan` |
| **Share Sheet Slot** | Dynamic `getStemExportSlot`, `aria-busy`, `full` and `hard-solo` empty-mute overrides, single-flight `finally` guard |
| **Certification Bar** | Go race, ontology check, typecheck, Vitest, `ac29`, `ac30`, and `11/11` (`100.00%`) rehearsal UX oracle |

---

## Concrete Worked Example (Offline Commute Pack Without Pressing Play)

1. **Frame a loop before playback:** Choir director Nadia opens *Abide With Me* (`96 BPM`, `4/4`), enters Rehearse mode (`\`), and sets the loop stepper to bars `1` through `2` (`5.0s` canonical span) while `cachedPlan` is still `null`.
2. **Export Full Mix:** Nadia clicks **Share**, sees the active Practice Audio section, and clicks **Download Full Mix (.wav)**. `EditorShell` compiles `cachedPlan` lazily from Go WASM (without calling `loadPlan`), builds a `StemExportTarget` for `"full"` with empty mutes, invokes `StemExportPort.renderStem`, and triggers `abide-with-me-full.wav` via `BrowserFileAdapter`.
3. **Export isolated parts back to back:** Because `stemBusyTarget` clears immediately in `finally` while `share-sheet` stays open, Nadia clicks **Soprano** and then **Bass**. Each click dispatches `"hard-solo"` with empty mutes, downloading `abide-with-me-soprano.wav` and `abide-with-me-bass.wav` (`rms > 0.003`, `diffRms > 0.005`) while deferred `URL.revokeObjectURL` (`5000ms`) prevents Chromium download truncation.
4. **Press Play afterwards:** Nadia presses `Space`. `StartPlayback` sees `cachedPlan !== null` and `planLoadedInPlayback === false`, loads the already-compiled plan into playback once without a duplicate WASM compile, and plays normally.
5. **Slow down and isolate eight-part divisi:** Singer Rafi switches practice tempo to `75%` to export a `> 20%` longer track, or opens `ssaattbb-choir` and exports distinct `s1` and `s2` stems keyed by `partId` with zero external requests and zero console or HTTP errors.

---

## 1. First-Principles Domain Invariants

Before naming DOM elements, Blob APIs, or browser timers, Wave 2 is governed by four pure transformations and one single-flight UI transition:

```text
ResolveTarget:    (ScoreTitle, ExportChoice)                        -> StemExportTarget
BuildExportReq:   (StemExportTarget, PlaybackPlan, RehearsalState)  -> StemExportRequest
ProjectShareSlot: (EditorSnapshot, ShareSheetStemExportSlot | null) -> ShareSheetViewModel
ExportGuard:      (BusyState_t, ExportClick)                        -> BusyState_{t+1} U Ignored
```

### 1.1 Irreducible Domain Invariants (`SE-1` – `SE-9`)

1. **`SE-1` — Strict `docs/ontology.cue` & Zero AST Mutation (`AGENTS.md` §1.2):**
   - `web_editor` (`web/src/editor/**`) may import ONLY `web_contracts` (`../../contracts`). `EditorShell` MUST NEVER import `createPureStemExporter` or any symbol from `web/src/playback/**`.
   - `web/src/main.ts` is the sole composition root importing `createPureStemExporter` from `./playback` and injecting it into `EditorShellDeps.stemExporter`.
   - Wave 2 never modifies `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, or `web/src/editor/domain/{actions,effects,editorSession,rehearsalPolicy,rehearsalState}.ts`.
2. **`SE-2` — Frozen `15`-Interface ISP Port Ratchet (`AC-4`, `FX-04a`, `M4.1`):**
   - `web/src/editor/domain/ports.ts` MUST preserve strictly `15` `export interface` declarations with `<= 4` methods each (`valueObjects.test.ts:453`).
   - Binary WAV downloads widen `BrowserFilePort.downloadTextFile(filename: string, content: string | Uint8Array, mimeType: string): void` in place rather than adding a fifth method or sixteenth interface.
3. **`SE-3` — Subarray-Safe Binary Blob Copy & Deferred URL Revoke (`AC-4`, `FX-04b`–`FX-04d`, `M4.2`–`M4.3`):**
   - When `content` is a `Uint8Array`, `BrowserFileAdapter` copies it via `new Uint8Array(content)` before passing it to `new Blob([payload], { type: mimeType })`. This prevents subarray buffer leakage (`M4.3`) and avoids strict TypeScript `SharedArrayBuffer` errors.
   - `BrowserFileAdapter` defers `URL.revokeObjectURL(url)` by `5000ms` when `typeof setTimeout === "function"` (falling back to immediate revoke otherwise) so rapid back-to-back Chromium downloads never truncate (`M4.2`). Plain `string` text downloads stay backward-compatible.
4. **`SE-4` — Lazy Plan Compile & `planLoadedInPlayback` Post-Export Play Guard (`AC-5`, `FX-05a`–`FX-05c`, `M5.1`–`M5.3`):**
   - Exporting a stem when `cachedPlan === null` and `snap.score !== null` compiles `PlaybackPlan` lazily via `coreQuery.compilePlayback()` without calling `pbPlan.loadPlan()` (preventing unwanted sample prefetch — `FX-05a`, `M5.1`).
   - `EditorShell` tracks `planLoadedInPlayback = false`. `StartPlayback` calls `pbPlan.loadPlan(this.cachedPlan)` whenever `!this.planLoadedInPlayback` (and sets it `true`) so pressing Play after a stem export loads the cached plan once without recompiling (`FX-05b`, `M5.2`).
   - `handleCoreResult` (edits, loads, presets, timbre) and successful `HydrateRehearsalLink` reset `this.cachedPlan = null`, `this.planLoadedInPlayback = false`, and `this.stemStatusText = ""` (`FX-05c`, `M5.3`). `CompileAndHotSwapPlan` sets `this.planLoadedInPlayback = true`.
5. **`SE-5` — Explicit Mix-Mode Overrides & `ReadonlyMap -> Record` Stage Projection (`AC-6`, `FX-06b`–`FX-06c`, `M6.1`):**
   - Full Mix (`export-stem-full`) always builds `mix: { mode: "full", focusedPartId: null, mutedPartIds: [] }` so rehearsal mutes never silently blank the full choir track (`M6.1`).
   - Per-part buttons (`export-stem-part-<slug>`) always build `mix: { mode: "hard-solo", focusedPartId: partId, mutedPartIds: [] }` for strict per-part isolation (including 8-voice `S1` vs `S2`).
   - Active `rehearsal.loopBracket`, `rehearsal.tempoTrainer`, and `rehearsal.stagePositions` (converted from `ReadonlyMap<string, StagePosition>` to a plain `Record<string, StagePosition>` via `Object.fromEntries`) flow verbatim into `StemExportRequest`.
6. **`SE-6` — Deterministic Slug-Based `.wav` Filenames (`AC-6`, `FX-06b`–`FX-06d`):**
   - Sanitize `score.metadata.title` to lowercase ASCII `[a-z0-9]+` joined by `-`, trimming leading/trailing dashes, falling back to `"score"` when empty or punctuation-only (`"!!!" -> "score-full.wav"`).
   - Part exports append the collision-free slug from Wave 1's `resolvePartShareSlugs(score)` (fallback `"part"`), yielding `<score-slug>-full.wav`, `<score-slug>-soprano.wav`, or `<score-slug>-t2.wav`.
7. **`SE-7` — Dynamic Slot Binding, Single-Flight Guard & Safe Error Recovery (`AC-6`, `FX-06a`, `FX-06e`–`FX-06f`, `M6.2`–`M6.4`):**
   - `ShareSheetView` resolves its slot dynamically on every `render()` via `getStemExportSlot?.() ?? stemExportSlot ?? null`, storing `activeAudioSlot` so button click handlers never read stale closures (`M6.2`). When neither callback nor static slot is provided, `share-audio-slot` stays hidden with `0` buttons (`FX-06a`).
   - `share-audio-slot` syncs `aria-busy="true"` or `"false"` to `vm.isAudioBusy()`. `stem-export-status` retains `role="status"` and `aria-live="polite"`.
   - `EditorShell` ignores concurrent export clicks while `stemBusyTarget !== null` (`M6.3`), clears `stemBusyTarget = null` in `finally` (`M6.4`), keeps `share-sheet` open across back-to-back clicks, and catches exporter failures into `stemStatusText` with zero uncaught rejections and zero `console.error` (`FX-06f`).
8. **`SE-8` — Mobile `390×844` Layout Fit & Zero Rehearse Jargon (`AC-7`, `FX-07a`–`FX-07c`, `M7.1`–`M7.2`):**
   - With `share-audio-slot` active on both SATB and 8-voice `ssaattbb-choir`, `390×844` keeps `scrollWidth - clientWidth <= 1px`, `.jiwa-share-sheet` scrollable within viewport bounds, `.jiwa-header <= 40px` with `<= 6` control groups, and zero forbidden Rehearse jargon (`"Share #s="`, `"Cmd+K"`, `"Fork to Arrange"`).
   - `.jiwa-btn:disabled` renders clear disabled affordance, and `.jiwa-share-audio-status` uses `overflow-wrap: anywhere` so long `.wav` filenames never cause horizontal overflow.
9. **`SE-9` — Offline E2E Certification & `11/11` Goal Completion (`AC-8`, `AC-9`, `AC-10`):**
   - Update legacy Epic 3 hidden-slot assertions in `editorShell.test.ts` (line 270) and `ac29` (lines 159–163) to assert the live active audio slot.
   - Author `web/e2e/ac30-offline-wav-stem-export.spec.ts` covering `E2E-1` through `E2E-4` (including HTTP `>= 400` response tracking alongside `bootSatbEditorOffline`), and certify `11/11` (`100.00%`) in `./scripts/goal-rehearsal-ux-oracle.sh` with zero diffs outside allowed paths.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Stem export has no persistent multi-stage lifecycle: each click executes synchronously inside a single-flight `idle -> busy -> idle` guard (`try { ... } finally { this.stemBusyTarget = null; }`), so no Excalidraw state diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

Wave 2 modifies only one line in `web/src/editor/domain/ports.ts` (widening `BrowserFilePort.downloadTextFile`) and leaves every other file under `web/src/editor/domain/**` untouched. Its pure request-building, filename-sanitization, and presentation projection logic lives inside two zero-DOM Value Objects in `web/src/editor/adapters/shareSheetView.ts` (preserving the exact file write scope from `04a-trd-i-c4.md`).

```text
Read-Only Upstream Pure Core:
  web/src/contracts/playback.ts       # StemExportRequest, StemExportResult, StemExportPort (Wave 1)
  web/src/editor/domain/rehearsalState.ts # RehearsalState, PartShareSlugEntry, resolvePartShareSlugs
  web/src/editor/domain/editorSession.ts  # EditorSession Aggregate Root (untouched)

Wave 2 Port Widening:
  web/src/editor/domain/ports.ts      # BrowserFilePort.downloadTextFile(name, string | Uint8Array, mime)

Wave 2 Pure Zero-DOM Presentation & Export Value Objects (web/src/editor/adapters/shareSheetView.ts):
  StemExportTarget                    # Immutable Value Object + Factories (full/part filename, mixState, toExportRequest)
  ShareSheetViewModel                 # Immutable Presentation Value Object (fromSnapshot, partSignature, isAudioSlotVisible, isAudioBusy, ariaBusyValue)
```

### 2.1 `StemExportTarget` Value Object (`web/src/editor/adapters/shareSheetView.ts`)

An immutable, zero-DOM Value Object encapsulating all deterministic export metadata, mix-mode overrides, and `ReadonlyMap -> Record` stage conversion:

- **Static Factories:**
  - `StemExportTarget.full(scoreTitle: string): StemExportTarget` — constructs a Full Mix target (`kind = "full"`, `partId = null`, `partSlug = "full"`, `scoreSlug = sanitizeStemSlug(scoreTitle, "score")`).
  - `StemExportTarget.part(scoreTitle: string, partId: string, partSlug: string): StemExportTarget` — constructs an Isolated Solo target (`kind = "part"`, `partId`, `partSlug = sanitizeStemSlug(partSlug, "part")`, `scoreSlug = sanitizeStemSlug(scoreTitle, "score")`).
- **Behavioral Domain Methods:**
  - `busyKey(): string` — returns `"full"` for Full Mix or `"part:${this.partId}"` for a voice part.
  - `filename(): string` — returns `"${this.scoreSlug}-${this.partSlug}.wav"` (e.g., `"abide-with-me-full.wav"`, `"abide-with-me-soprano.wav"`, `"score-full.wav"`).
  - `mixState(): MixState` — returns `{ mode: "full", focusedPartId: null, mutedPartIds: [] }` for Full Mix or `{ mode: "hard-solo", focusedPartId: this.partId, mutedPartIds: [] }` for part export.
  - `toExportRequest(plan: PlaybackPlan, rehearsal: RehearsalState): StemExportRequest` — builds the exact Wave 1 contract payload, converting `rehearsal.stagePositions` (`ReadonlyMap<string, StagePosition>`) into a plain object via `Object.fromEntries(rehearsal.stagePositions.entries())` and forwarding `rehearsal.loopBracket` and `rehearsal.tempoTrainer`.
  - `downloadedStatus(): string` — returns `"Downloaded ${this.filename()}"`.

### 2.2 `ShareSheetViewModel` Value Object (`web/src/editor/adapters/shareSheetView.ts`)

Extends the existing immutable zero-DOM presentation model cleanly:

- Retains `fromSnapshot(snap, audioSlot)`, `partSignature()`, `isAudioSlotVisible()`, and `isAudioBusy()`.
- Adds `ariaBusyValue(): "true" | "false"` returning `this.isAudioBusy() ? "true" : "false"` so `ShareSheetView` keeps `aria-busy` synchronized without inline ternary logic.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Composition Root Injection (`web/src/main.ts`)

- Import `createPureStemExporter` alongside `createWebAudioPlayer` from `./playback`.
- Instantiate `const stemExporter = createPureStemExporter();` and pass `stemExporter` inside `new EditorShell({ ..., stemExporter })`.
- Preserves strict `docs/ontology.cue` compliance because `main.ts` sits outside `web_editor` as the application composition root.

### 3.2 Binary Download Adapter (`web/src/editor/adapters/browserFileAdapter.ts`)

- Widen `downloadTextFile(filename: string, content: string | Uint8Array, mimeType: string): void`:
  - Compute `const payload: BlobPart = content instanceof Uint8Array ? new Uint8Array(content) : content;` so sliced views copy cleanly into an owned `ArrayBuffer`-backed `Uint8Array` (`M4.3`).
  - Create `new Blob([payload], { type: mimeType })`, `URL.createObjectURL(blob)`, append temporary `<a download>`, click, and remove.
  - Defer `URL.revokeObjectURL(url)` via `setTimeout(() => URL.revokeObjectURL(url), 5000)` guarded by `typeof setTimeout === "function"` (falling back to immediate revoke otherwise — `M4.2`).

### 3.3 Dynamic Audio Slot Binding (`web/src/editor/adapters/shareSheetView.ts`)

- Extend `ShareSheetCallbacks` with optional `readonly getStemExportSlot?: () => ShareSheetStemExportSlot | null;` while keeping `stemExportSlot?: ShareSheetStemExportSlot | null` for backward compatibility.
- Maintain `private activeAudioSlot: ShareSheetStemExportSlot | null = null;` updated at the start of `render(snap)` from `this.cb.getStemExportSlot ? this.cb.getStemExportSlot() : (this.cb.stemExportSlot ?? null)`.
- Route `export-stem-full` and `export-stem-part-<slug>` click handlers through `this.activeAudioSlot?.onExportFull()` and `this.activeAudioSlot?.onExportPart(entry.partId, entry.slug)` so dynamic updates never invoke stale closures (`M6.2`).
- In `renderAudioSlot(vm, sig)`:
  - When hidden (`!visible || !vm.audioSlot`), remove `aria-busy` (or set `"false"`), clear children if previously visible, and return early (`FX-06a`).
  - When visible, set `this.audioSlotEl.setAttribute("aria-busy", vm.ariaBusyValue())`, sync `disabled = vm.isAudioBusy()` across `audioFullBtn` and every button in `audioPartButtons`, and sync `audioStatusEl.textContent` + `audioStatusEl.hidden`.

### 3.4 Coordinator Lifecycle & Lazy Compile (`web/src/editor/adapters/editorShell.ts`)

- Add `readonly stemExporter?: StemExportPort;` to `EditorShellDeps` (importing `StemExportPort` strictly from `../../contracts`).
- Add three private fields on `EditorShell`:
  - `private planLoadedInPlayback = false;`
  - `private stemBusyTarget: string | null = null;`
  - `private stemStatusText = "";`
- Instantiate `ShareSheetView` in `mount()` with dynamic getter:
  - `this.shareSheet = new ShareSheetView({ dispatch, getStemExportSlot: () => this.resolveStemExportSlot() });`
- **`resolveStemExportSlot(): ShareSheetStemExportSlot | null`:**
  - Returns `null` when `!this.deps.stemExporter` (preserving graceful hidden degradation if an isolated harness omits `stemExporter`).
  - Otherwise returns `{ enabled: true, busyTarget: this.stemBusyTarget, statusText: this.stemStatusText, onExportFull: () => this.handleStemExport(null, null), onExportPart: (partId, slug) => this.handleStemExport(partId, slug) }`.
- **`ensureCachedPlan(): PlaybackPlan`:**
  - If `this.cachedPlan === null`, calls `this.recordCoreCall()`, sets `this.cachedPlan = this.deps.coreQuery.compilePlayback()`, and leaves `this.planLoadedInPlayback = false`. Returns `this.cachedPlan`.
- **`handleStemExport(partId: string | null, slug: string | null): void`:**
  - Guard clauses (flat early returns): return immediately if `this.disposed`, `!this.deps.stemExporter`, `this.stemBusyTarget !== null`, or `snap.score === null`.
  - Construct `target` via `StemExportTarget.full(snap.score.metadata.title)` or `StemExportTarget.part(snap.score.metadata.title, partId, slug ?? partId)`.
  - Set `this.stemBusyTarget = target.busyKey()`, `this.stemStatusText = "Rendering ${target.filename()}..."`, and call `this.shareSheet.render(snap)`.
  - Inside `try`: obtain `plan = this.ensureCachedPlan()`, build `req = target.toExportRequest(plan, snap.rehearsal)`, call `res = this.deps.stemExporter.renderStem(req)`, call `this.deps.files.downloadTextFile(target.filename(), res.wavBytes, "audio/wav")`, and set `this.stemStatusText = target.downloadedStatus()`.
  - Inside `catch (err)`: set `this.stemStatusText = err instanceof Error && err.message ? "Export failed: ${err.message}" : "Export failed."` with zero `console.error` and zero rethrow (`FX-06f`).
  - Inside `finally`: set `this.stemBusyTarget = null` and call `this.shareSheet.render(this.session.snapshot())` (`M6.4`) while leaving `activePopover === "share-sheet"` open.
- **Cache & Playhead Lifecycle Sync:**
  - `StartPlayback`: call `this.ensureCachedPlan()`; if `!this.planLoadedInPlayback`, call `this.deps.pbPlan.loadPlan(this.cachedPlan)` and set `this.planLoadedInPlayback = true`; then `void this.deps.pbCtrl.play(eff.fromSec);`.
  - `CompileAndHotSwapPlan`: after `hotSwapPlan(nextPlan)`, set `this.planLoadedInPlayback = true`.
  - `handleCoreResult` (when `res.ok`) and `HydrateRehearsalLink` (when `res.ok`): reset `this.cachedPlan = null`, `this.planLoadedInPlayback = false`, and `this.stemStatusText = ""`.

### 3.5 Stylesheet Polish (`web/src/styles/editor.css`)

- Add `.jiwa-btn:disabled` styling (`opacity: 0.55; cursor: not-allowed; pointer-events: none;`) so busy export triggers show clear disabled visual state.
- Add `overflow-wrap: anywhere; word-break: break-word;` to `.jiwa-share-audio-status` so long filenames wrap cleanly inside `340px` desktop and `390×844` mobile sheets without pushing horizontal scroll width beyond `1px`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Contracts (`ports.ts` Locked at `15` Interfaces, `<= 4` Methods)

| Contract | File Location | Methods / Shape | ISP Budget |
| :--- | :--- | :--- | :---: |
| `BrowserFilePort` | `web/src/editor/domain/ports.ts` | `downloadTextFile(filename, string or Uint8Array, mimeType)`, `pickBinaryFile`, `copyToClipboard`, `setDirtyUnloadGuard` | `4 / 4` |
| `StemExportPort` *(Wave 1)* | `web/src/contracts/playback.ts` | `renderStem(request: StemExportRequest): StemExportResult` | `1 / 4` |
| `ShareSheetCallbacks` | `web/src/editor/adapters/shareSheetView.ts` | `dispatch`, optional `stemExportSlot`, optional `getStemExportSlot` | `2 / 4` |
| `ShareSheetStemExportSlot` | `web/src/editor/adapters/shareSheetView.ts` | `onExportFull`, `onExportPart` + `enabled`, `busyTarget`, `statusText` | `2 / 4` |

### 4.2 Frozen Selector, ARIA & Filename Contracts

| Hook / Contract | Owner | Deterministic Behavior |
| :--- | :--- | :--- |
| `[data-testid="share-audio-slot"]` | `ShareSheetView` | Visible when `stemExporter` injected; `aria-busy="true"` during render, `"false"` idle |
| `[data-testid="export-stem-full"]` | `ShareSheetView` | Renders `mode: "full"`, `mutedPartIds: []`, downloads `<score-slug>-full.wav` |
| `[data-testid="export-stem-part-<slug>"]` | `ShareSheetView` | Renders `mode: "hard-solo"`, `mutedPartIds: []`, downloads `<score-slug>-<slug>.wav` |
| `[data-testid="stem-export-status"]` | `ShareSheetView` | `role="status"`, `aria-live="polite"`, shows `"Downloaded <file>.wav"` or `"Export failed..."` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `web-editor-stem-export-ui` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm or Go dependencies; reuses Wave 1 pure exporter via `web_contracts` |
| **III. Config & IV. Backing Services** | Zero external network requests, servers, or secrets; browser Blob download isolated behind `BrowserFilePort` |
| **V. Build, Release, Run** | Unchanged Vite bundle & `?v=<sha256>` WASM hashing; production `vite build` certified offline by oracle |
| **VI. Stateless Pure Logic** | `StemExportTarget` and `ShareSheetViewModel` are pure zero-DOM Value Objects with deterministic outputs |
| **IX. Disposability** | Deferred `URL.revokeObjectURL` timer is self-cleaning; zero global DOM listeners added |
| **X. Dev/Prod Parity** | Vitest jsdom fakes and offline Playwright Chromium (`ac29`, `ac30`, oracle) test identical contracts |
| **XI. Diagnostics & Agentic Hooks** | Frozen `data-testid` selectors, `aria-busy`, polite live status text, zero silent catches, zero `console.error` |

---

## 6. Domain Design Patterns & Behavioral Richness

Wave 2 pairs behaviorally rich, zero-DOM Value Objects with segregated ports and a thin adapter coordinator, avoiding anemic `0`-method structs or duplicated export logic:

- **Immutable Value Object & Static Factories (`StemExportTarget`):** Encapsulates score/part slug sanitization (`"score"` / `"part"` fallbacks), deterministic `.wav` filename formatting, explicit mix-mode overrides (`full` vs `hard-solo` with empty mutes), `busyKey()`, status copy, and `ReadonlyMap -> Record` `stagePositions` conversion inside `toExportRequest(plan, rehearsal)`.
- **Immutable Presentation Value Object (`ShareSheetViewModel`):** Projects `EditorSnapshot` and dynamic `ShareSheetStemExportSlot` into `partSignature()`, `isAudioSlotVisible()`, `isAudioBusy()`, and `ariaBusyValue()`, keeping `ShareSheetView.render()` flat (`<= 3` nesting depth) and directly unit-testable.
- **Segregated Consumer Ports (`BrowserFilePort`, `StemExportPort`):** Keep all browser Blob/download I/O behind `BrowserFilePort` (`4` methods; `ports.ts` locked at `15` interfaces) and all offline audio synthesis behind `StemExportPort` (`1` method in `web_contracts`), enabling deterministic Vitest testing with `FakeFiles` and `FakeStemExporter`.
- **Dynamic Extension Slot Strategy (`ShareSheetStemExportSlot` + `getStemExportSlot`):** Decouples `ShareSheetView` from `EditorShell` while eliminating stale closure state on dynamic busy/status updates and keeping isolated `ShareSheetView` instances hidden by default.
- **Adapter Coordinator / Facade (`EditorShell`):** Coordinates lazy `PlaybackPlan` compilation, `planLoadedInPlayback` Play safety, single-flight `stemBusyTarget` guards, `finally` recovery, and cache/status invalidation across score edits, loads, presets, timbre changes, and `#s=` link hydration.

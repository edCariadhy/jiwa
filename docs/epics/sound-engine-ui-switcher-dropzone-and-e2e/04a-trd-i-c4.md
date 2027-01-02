# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`sound-engine-ui-switcher-dropzone-and-e2e`)

> **Epic:** `sound-engine-ui-switcher-dropzone-and-e2e` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 5 of 5 — Final)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: true`, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [sound-engine-ui-and-e2e]` *(single cohesive wave, 2 ordered internal implementation phases)*  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails (see Section 8).

---

## In Three Sentences

All four playback engines already work under the hood, yet musicians only see a two-option quality dropdown with no way to choose CC0 Acoustic, drop a SoundFont file, or inspect loading status. This architecture wires the playback control port structurally into the lazy Playback Timbre drawer, isolates all new UI inside the lazy Timbre chunk, and adds offline Chromium E2E tests. Musicians keep instant offline startup and backward compatibility while lifting the soundbanks oracle from `75.00%` (`6/8`) to `100.00%` (`8/8`).

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain** | Single cohesive domain `sound-engine-ui-and-e2e` across 2 ordered phases |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue` (`231` files, `0` diagnostics) |
| **Boundary Firewall** | Type-only `EditorSoundEnginePort` keeps `web_editor` decoupled from `web_playback` |
| **Lazy Chunk Isolation** | All switcher, dropzone, and status code stays in lazy `timbre-*.js` |
| **Cold-Boot Budget** | Zero eager engine tokens in `main.ts`; `index-*.js` stays below `160 KB` |
| **Goal Oracle Exit** | Lift `goal-pluggable-soundbanks-oracle.sh` from `6/8` (`75.00%`) to `8/8` (`100.00%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choirmaster Raka as he boots `jiwa`, switches sound engines during live rehearsal, survives an unreachable network, and drops a personal `18 MB` choir SoundFont without mutating the score:

1. **Instant offline cold boot:** Raka opens `jiwa` and clicks `Abide With Me (Demo)`. The app renders over `20` visible notes while issuing `0` remote soundbank fetches and keeping the lazy Timbre, CC0, and SoundFont chunks unloaded.
2. **Open the lazy Timbre drawer without network I/O:** Raka opens Playback Timbre. The lazy coordinator dynamically loads `timbre-*.js`, syncs the active engine and local bank metadata, and shows the four engine buttons, dropzone, status banner, and legacy quality dropdown with `0` fetches.
3. **Switch engines during active playback:** Raka presses Play and clicks `CC0 Acoustic`. The lazy coordinator unlocks Web Audio synchronously inside the click gesture, streams download progress into the status banner, keeps audio running through the swap, and saves the engine preference in browser storage.
4. **Recover cleanly from HTTP 503 or synth lock:** When a remote soundbank host returns HTTP `503` or the page loads with `?audio=synth`, the banner explains the fallback clearly while playback stays active on `Fast Offline` with zero uncaught errors and untouched saved preferences.
5. **Drop, validate, and clear a personal SoundFont:** Raka drops `test-choir.sf2` onto the dropzone. The UI validates extension and file size pre-read, fences concurrent async drops, stores the bank privately in the browser, displays filename, format, preset count, and size, rejects corrupt files safely, and clears the bank cleanly on demand.

### Non-Negotiable Architectural Invariants

- **Strict editor-to-playback firewall:** Code under `web/src/editor/` must never import runtime modules or types from `web/src/playback/`. The editor-local structural port mirrors playback contracts without crossing ontology boundaries.
- **Locked domain ports and clean entry file:** Keep `web/src/editor/domain/ports.ts` untouched at exactly `15` exported interfaces. Keep `web/src/main.ts` free of any `soundfont`, `cc0Acoustic`, or `cc0-acoustic` tokens, even inside comments.
- **Zero cold-boot I/O and lazy chunk isolation:** Booting the app or opening Playback Timbre performs `0` remote soundbank requests. All new switcher DOM, status formatting, and drag-and-drop logic lives inside the lazy `timbre` chunk so `index-*.js` gains under `1 KB`.
- **Backward compatibility and read-only parity:** Keep `[data-testid="playback-quality-select"]` working identically for existing tests and keep `TimbrePanelHandle.syncSoundEngineStatus` optional. On read-only `#s=` links, keep all sound engine controls enabled while score timbre sliders remain locked.
- **Frozen upstream and charter guardrails:** Never modify `pkg/core/**`, `web/src/playback/**`, `web/src/contracts/**`, `web/public/audio/**`, `docs/ontology.cue`, or frozen goal scripts.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 5, `jiwa` exposes its already-implemented four-engine playback stack through the lazy Playback Timbre drawer and verifies every user journey end to end in offline Chromium. Go core, Verovio engraving, and playback engine internals stay frozen.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Raka (Choirmaster)** | End User | Switches engines, drops personal banks, reads status on desktop and phone |
| **Sinta (Choir Singer)** | Rehearsal User | Opens read-only `#s=` links and switches sound engines without edits |
| **Dian (OSS Maintainer)** | Quality Gate | Enforces port caps, bundle ceilings, zero cold-boot I/O, and `8/8` oracle |
| **jiwa-soundbanks Host** | External Static Host | Optional CORS manifests and packs; `0` boot fetches; mocked offline in CI |
| **Browser Platform** | Web Runtime | Provides Web Audio, File API, IndexedDB, Cache API, `localStorage`, dynamic `import()` |
| **Frozen Foundations** | Upstream Runtime | `web_playback`, Go WASM core, Verovio engraver, local samples; untouched |
| **Vitest, Playwright & Oracle** | Verification Suite | Certifies 6 UI testids, fallback, local drop, synth lock, `8/8` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domain

All runtime, CSS, bundler, and test changes live inside **one cohesive bounded domain** (`domains: [sound-engine-ui-and-e2e]`) executed across two ordered internal phases.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission (`state_diagram_needed: true`, `1` bounded domain):** Although `state_diagram_needed: true`, Epic 5 ships within one bounded domain (`sound-engine-ui-and-e2e`, fewer than `2` domains). User-facing engine selection and dropzone lifecycles are captured in [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw), while internal UI reducer and generation-fencing mechanics belong to Stage 5 TRD-II (`05a`), so `04a-state-handoff.excalidraw` is intentionally omitted.

### Why One Bounded Domain (`sound-engine-ui-and-e2e`)

- **Atomic goal completion:** Both remaining failing oracle checks (`check:ui-sound-engine-switcher-and-dropzone` and `check:e2e-pluggable-sound-engines-and-fallback`) verify the same UI surface and testids. Shipping UI wiring and Playwright E2E in one cohesive domain avoids cross-PR merge stalls and lands a single green `100.00%` PR.
- **Zero cross-domain coupling risk:** All production code changes stay inside `web_editor`, `main.ts`, `editor.css`, and one Rollup matcher in `web/vite.config.ts`, while `web_playback` stays completely read-only.
- **Clean internal checkpoints:** Splitting Stage 6 into Phase 1 (structural port, lazy UI, CSS, Vitest) and Phase 2 (Playwright E2E, regression, `8/8` oracle) gives Tech Lead and SWE clear verification gates.

### Bounded Domain Ownership & Internal Execution Phases

| Internal Phase | Exclusive Write Paths | Key Deliverable |
| :--- | :--- | :--- |
| **Phase 1: Wiring, UI, CSS & Vitest** | `web/src/editor/adapters/editorSoundEnginePort.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `timbreSoundEngineSection.ts`, `timbrePanelView.ts`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/vite.config.ts`, `timbre.test.ts`, `lazyStudioPanels.test.ts` | Structural port, 4-mode UI, dropzone, status VM, CSS, Vitest |
| **Phase 2: Offline E2E & Oracle Gate** | `web/e2e/pluggable-sound-engines.spec.ts` | 4-engine E2E, HTTP 503 fallback, SF2 drop, synth lock, `8/8` oracle |

**Read-Only Dependencies:** `web/src/playback/ports.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/domFocusAdapter.ts`, `web/e2e/helpers/offlineHarness.ts`, `web/e2e/natural-playback.spec.ts`.

**Must Never Touch:** `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, `web/src/editor/domain/ports.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes cleanly (`231` checked files, `0` diagnostics). Every new editor module belongs to `web_editor` and obeys its strict import rule (`allowed_imports: ["web_contracts"]`).

| Ontology Domain | Declared `allowed_imports` | Epic 5 Compliance |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | Hosts structural port, lazy wiring, switcher UI, status VM |
| **`web_playback`** | `["web_contracts"]` | Untouched — `WebAudioPlayer` satisfies port structurally |
| **`web_contracts`** | `[]` | Untouched — zero contract schema edits |
| **`web_core_client`, `web_engraver`** | `["web_contracts"]` | Untouched — zero WASM or Verovio edits |
| **`pkg/core/*`** | Pure Go stdlib | Untouched — zero Go core AST or playback changes |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **File-size and complexity discipline (`COMPLEXITY_OVERLOAD`):** Both `lazyStudioPanels.ts` (`481` LOC) and `timbrePanelView.ts` (`498` LOC) are right at the `500` LOC ceiling. Extracting type-only `editorSoundEnginePort.ts` (`~90` LOC, `0 B` emitted JS) and focused `timbreSoundEngineSection.ts` (`~320` LOC, routed into the lazy `timbre` chunk) keeps every touched adapter file `<= 500` LOC with flat guard clauses and functions `<= 50` LOC.
- **Pure presentation vs. impure DOM shell (`IO_IN_PURE_CORE`):** Extract a zero-DOM `SoundEngineStatusViewModel` inside `timbreSoundEngineSection.ts` to format labels, progress, fallback reasons, and local bank metadata deterministically. Keep DOM listeners, `File.arrayBuffer()`, and `localStorage` strictly in the view layer (never inside `web/src/editor/domain/*.ts`).
- **Consumer-owned structural ports (`LEAKY_BOUNDARY`):** `editorSoundEnginePort.ts` defines the exact structural surface consumed by `LazyStudioPanels` and `TimbrePanelView`, keeping `web/src/editor/domain/ports.ts` locked at `15` interfaces and preventing type drift across editor adapters.
- **Test through public interfaces:** Vitest suites drive `TimbrePanelView` and `LazyStudioPanels` through real DOM events and structural port fakes (never mocking private methods), while Playwright drives the real `Abide With Me (Demo)` and `#s=` user entry points.

---

## 5. Frozen Module, UI & Verification Contracts

### 5.1 Structural Port & Entry Composition Wiring

#### A. Type-Only Structural Port (`web/src/editor/adapters/editorSoundEnginePort.ts`)

Create a 100% type-only file (`0` runtime imports, `0 B` emitted JS) mirroring `SoundEngineControlPort` in `web/src/playback/ports.ts` so `WebAudioPlayer` is structurally assignable with zero cross-domain imports:

```ts
export type EditorPlaybackQualityMode = "fast-offline" | "studio-samples";

export interface EditorPlaybackQualityPort {
  getQualityMode(): EditorPlaybackQualityMode;
  setQualityMode(mode: EditorPlaybackQualityMode): void;
  onQualityModeChange(cb: (mode: EditorPlaybackQualityMode) => void): () => void;
}

export type EditorSoundEngineId = "fast-offline" | "studio-samples" | "cc0-acoustic" | "soundfont";
export type EditorSoundEnginePhase = "idle" | "loading" | "ready" | "fallback" | "error";

export type EditorSoundEngineFallbackReason =
  | "force-synth-locked"
  | "not-registered"
  | "load-failed"
  | "activation-failed"
  | "offline"
  | "http-error"
  | "timeout"
  | "invalid-manifest"
  | "cancelled"
  | "disposed";

export interface EditorSoundbankProgress {
  readonly engineId?: EditorSoundEngineId;
  readonly phase: "manifest" | "asset";
  readonly assetPath: string;
  readonly loadedBytes: number;
  readonly totalBytes: number | null;
  readonly fraction: number | null;
  readonly fromCache: boolean;
}

export interface EditorSoundEngineStatus {
  readonly activeEngineId: EditorSoundEngineId;
  readonly requestedEngineId: EditorSoundEngineId;
  readonly phase: EditorSoundEnginePhase;
  readonly progress: EditorSoundbankProgress | null;
  readonly fallbackReason?: EditorSoundEngineFallbackReason;
  readonly detail?: string;
  readonly generation: number;
}

export type EditorLocalSoundFontStorageTier = "indexeddb" | "cache" | "memory";

export type EditorLocalSoundFontErrorReason =
  | "empty-buffer"
  | "size-limit-exceeded"
  | "invalid-soundfont"
  | "force-synth-locked"
  | "disposed"
  | "storage-error";

export interface EditorLocalSoundFontMetadata {
  readonly name: string;
  readonly bytes: number;
  readonly format: "sf2" | "sf3";
  readonly presetCount: number;
  readonly updatedAt: number;
  readonly storage: EditorLocalSoundFontStorageTier;
}

export type EditorSoundEngineActivationResult =
  | { readonly ok: true; readonly activeEngineId: EditorSoundEngineId; readonly status: EditorSoundEngineStatus }
  | {
      readonly ok: false;
      readonly activeEngineId: EditorSoundEngineId;
      readonly reason: EditorSoundEngineFallbackReason;
      readonly detail: string;
      readonly status: EditorSoundEngineStatus;
    };

export interface EditorLoadLocalSoundFontOptions {
  readonly activate?: boolean;
}

export type EditorLoadLocalSoundFontResult =
  | {
      readonly ok: true;
      readonly metadata: EditorLocalSoundFontMetadata;
      readonly activation?: EditorSoundEngineActivationResult;
    }
  | {
      readonly ok: false;
      readonly reason: EditorLocalSoundFontErrorReason;
      readonly detail: string;
    };

export type EditorClearLocalSoundFontResult =
  | {
      readonly ok: true;
      readonly cleared: boolean;
      readonly activation?: EditorSoundEngineActivationResult;
    }
  | {
      readonly ok: false;
      readonly reason: "disposed" | "storage-error";
      readonly detail: string;
    };

export interface EditorSoundEnginePort {
  getSoundEngine(): EditorSoundEngineId;
  setSoundEngine(id: EditorSoundEngineId): Promise<EditorSoundEngineActivationResult>;
  getSoundEngineStatus(): EditorSoundEngineStatus;
  onSoundEngineStatus(cb: (status: EditorSoundEngineStatus) => void): () => void;
  loadLocalSoundFont(
    buffer: ArrayBuffer,
    name: string,
    options?: EditorLoadLocalSoundFontOptions
  ): Promise<EditorLoadLocalSoundFontResult>;
  clearLocalSoundFont(): Promise<EditorClearLocalSoundFontResult>;
  getLocalSoundFont(): EditorLocalSoundFontMetadata | null;
}
```

#### B. Composition Root & Lazy Coordinator Plumbing (`main.ts`, `editorShell.ts`, `lazyStudioPanels.ts`)

- **`web/src/main.ts` (1-line addition):** Pass `pbSoundEngine: playback` alongside `pbQuality: playback` when constructing `EditorShell`. Include zero mentions of `soundfont`, `cc0Acoustic`, or `cc0-acoustic` anywhere in the file.
- **`web/src/editor/adapters/editorShell.ts` (minimal passthrough):** Add `readonly pbSoundEngine?: EditorSoundEnginePort` to `EditorShellDeps` and pass `pbSoundEngine: this.deps.pbSoundEngine` into `new LazyStudioPanels(...)`.
- **`web/src/editor/adapters/lazyStudioPanels.ts` (gesture unlock & disposal):**
  - Re-export `EditorPlaybackQualityMode`, `EditorPlaybackQualityPort`, `EditorSoundEnginePort`, and companion types from `./editorSoundEnginePort` so existing imports remain unbroken and `lazyStudioPanels.ts` stays `<= 500` LOC.
  - Keep `syncSoundEngineStatus?(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null): void` **optional** on `TimbrePanelHandle` so existing mock handles in `lazyStudioPanels.test.ts` remain valid.
  - In `createDefaultLoaders().timbrePanel`, whenever `pbSoundEngine` is present, wire callbacks that invoke `this.deps.pbCtrl.unlock()` **synchronously inside the user gesture** before delegating to `pbSoundEngine.setSoundEngine(id)`, `pbSoundEngine.loadLocalSoundFont(buffer, name)`, or `pbSoundEngine.clearLocalSoundFont()`.
  - In `mountTimbre(view)`, immediately push `pbSoundEngine.getSoundEngineStatus()` and `pbSoundEngine.getLocalSoundFont()` via `view.syncSoundEngineStatus?.(...)`, clear any prior subscription, and subscribe `this.pbSoundEngineUnsub = pbSoundEngine.onSoundEngineStatus(...)`.
  - In `dispose()`, invoke and null out `this.pbSoundEngineUnsub` alongside `this.pbQualityUnsub`.

---

### 5.2 Lazy Timbre Sound Engine Section & Pure Status View Model

#### A. Dedicated Section Module (`web/src/editor/adapters/timbreSoundEngineSection.ts`)

Keep all switcher, dropzone, status formatting, and `localStorage` preference logic in `timbreSoundEngineSection.ts`, and update `TIMBRE_RE` in `web/vite.config.ts` to `/\/src\/editor\/adapters\/(timbrePanelView|timbreSoundEngineSection)(\.|$)/` so both files compile into the single lazy `timbre-*.js` chunk.

```ts
export const SOUND_ENGINE_STORAGE_KEY = "jiwa.soundEngine.v1";
export const MAX_LOCAL_SOUNDFONT_BYTES = 128 * 1024 * 1024; // 134,217,728 B

export interface TimbreSoundEngineCallbacks {
  readonly getSoundEngineStatus: () => EditorSoundEngineStatus;
  readonly onSelectSoundEngine: (id: EditorSoundEngineId) => Promise<EditorSoundEngineActivationResult>;
  readonly getLocalSoundFont: () => EditorLocalSoundFontMetadata | null;
  readonly onLoadLocalSoundFont: (
    buffer: ArrayBuffer,
    name: string
  ) => Promise<EditorLoadLocalSoundFontResult>;
  readonly onClearLocalSoundFont: () => Promise<EditorClearLocalSoundFontResult>;
}
```

- **Pure `SoundEngineStatusViewModel` (zero DOM):** Projects `(status, localMeta, savedEngine, localNotice)` into:
  - Human-readable `statusText` displaying active engine label (`Fast Offline`, `Studio Samples`, `CC0 Acoustic`, or `SoundFont`), download progress (`percent` when `fraction !== null` or formatted byte count when `totalBytes === null`), fallback reason and detail (`?audio=synth` lock, offline/HTTP failure, invalid manifest, timeout), and local bank summary.
  - Structured attributes on `[data-testid="soundbank-status"]`: `data-engine`, `data-phase`, `data-fallback-reason` (omitted when none), and `data-saved-engine` (omitted when none).
  - Compact local metadata text (`<name> · SF2/SF3 · <N> presets · <size>`) and clear-button visibility (`localMeta !== null`).
- **Required DOM & ARIA Contract:**

| Control | `data-testid` | Element & ARIA Rules |
| :--- | :--- | :--- |
| **Mode group** | `sound-engine-group` | `<div role="group" aria-label="Sound Engine">`, 2x2 CSS grid |
| **4 Mode buttons** | `sound-engine-mode-{fast-offline, studio-samples, cc0-acoustic, soundfont}` | Native `<button type="button">`, `aria-pressed`, `data-active`, `data-loading` |
| **Dropzone & input** | `soundfont-dropzone`, `soundfont-local-file-input` | `<input type="file" accept=".sf2,.sf3">` with accessible label |
| **Dropzone actions** | `soundfont-local-pick-btn`, `soundfont-local-clear-btn` | Native `<button type="button">`; clear button hidden without local bank |
| **Local metadata** | `soundfont-local-meta` | Truncated filename, format, preset count, and formatted size |
| **Live status** | `soundbank-status` | `<p role="status" aria-live="polite">` with structured `data-*` attributes |

- **Post-settlement pull sync (empirical `WebAudioPlayer` invariant):** Because `WebAudioPlayer.clearLocalSoundFont()` (when another engine is active) and rejected `loadLocalSoundFont()` calls do not emit `onSoundEngineStatus`, `TimbreSoundEngineSectionView` **must** also pull `getSoundEngineStatus()` and `getLocalSoundFont()` after each async switch, load, or clear settles (guarded by `gen === this.requestGen`).
- **Dropzone validation, reset & request fencing:**
  - Maintain a monotonic `requestGen` counter incremented on every mode click, file pick/drop, and clear action; ignore stale async continuations whenever `gen !== this.requestGen`.
  - On `<input>` `change` or dropzone `drop`, wrap reading in `try / finally` and reset `fileInput.value = ""` inside `finally` so re-picking the same file after clearing always triggers `change`.
  - Pre-read validate extension (`/\.(sf2|sf3)$/i`), non-empty size (`size > 0`), and ceiling (`size <= 128 MiB`), surfacing errors cleanly inside `soundbank-status` without unhandled rejections.
  - Toggle `.is-dragover` cleanly on `dragenter`, `dragover`, `dragleave`, and `drop` with `preventDefault()`.
- **Safe `localStorage` preference (`jiwa.soundEngine.v1`):** Read and write strictly inside `timbreSoundEngineSection.ts` wrapped in `try/catch`. Persist **only** when a user switch or local SoundFont activation succeeds (`ok === true`). Never trigger automatic remote soundbank fetches on cold boot or drawer open; only expose the stored ID via `data-saved-engine` and passive status hint.

#### B. Drawer Shell & Coexistence (`web/src/editor/adapters/timbrePanelView.ts`)

- Extend `TimbrePanelCallbacks` with optional `TimbreSoundEngineCallbacks` fields while keeping existing `getQualityMode` and `onSelectQualityMode` unchanged.
- Mount `TimbreSoundEngineSectionView` only when all sound engine callbacks are supplied, and keep `[data-testid="playback-quality-select"]` mounted whenever quality callbacks are supplied.
- Implement `syncSoundEngineStatus(status, localMeta)` delegating to the section view while keeping `syncQualityMode(mode)` intact.
- Keep `timbrePanelView.ts` strictly `<= 500` LOC (re-exporting `EditorPlaybackQualityMode` and `EditorPlaybackQualityPort` from `./editorSoundEnginePort`).
- In `render(snap)`, keep all sound engine buttons, dropzone controls, and `playback-quality-select` enabled even when `vm.readOnly` is `true` (`#s=` rehearsal links), while score timbre presets and sliders stay disabled.

#### C. Responsive Drawer Styles (`web/src/styles/editor.css`)

- Style `.jiwa-sound-engine-grid` as a 2x2 grid (`grid-template-columns: repeat(2, minmax(0, 1fr))`, `gap: 6px`) inside the `300px` floating drawer and docked Arrange inspector using existing tokens (`--accent-primary`, `--border-subtle`, `--bg-canvas`, `--text-muted`).
- Apply `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 32px` on `.jiwa-sound-engine-btn`, ellipsis truncation on `.jiwa-soundfont-meta`, and `min-width: 0; overflow-wrap: anywhere` on `.jiwa-soundbank-status`.
- Under `@media (max-width: 767px)`, bump `.jiwa-sound-engine-btn` to `min-height: var(--touch-target-min)` so `scrollWidth <= innerWidth + 1` and header height `<= 44px` hold on both `1440x900` and `390x844`.

---

### 5.3 Offline Playwright E2E Contract (`web/e2e/pluggable-sound-engines.spec.ts`)

`web/e2e/pluggable-sound-engines.spec.ts` runs 100% offline with zero binary audio fixtures committed to `web/public/audio/**` and asserts real musical rendering (`.jiwa-page svg g.note` count `>= 20` with positive bounding boxes):

| Scenario | Route & Fixture Strategy | Required Assertions |
| :--- | :--- | :--- |
| **1. Zero-Fetch Boot & 4-Engine Switch** | `attachOfflineGuard` + LIFO `**/jiwa-soundbanks/**` mock manifest & 44-byte PCM WAV | `0` soundbank fetches on boot/open; switch across all 4 engines during play; `playback-quality-select` syncs; `0` errors |
| **2. Offline / HTTP 503 Fallback** | Return HTTP `503` for `**/jiwa-soundbanks/**`; strict custom error collector | Active engine stays `fast-offline`; `soundbank-status` shows fallback; playback uninterrupted; `0` `pageerror`s and `0` app `console.error`s |
| **3. Local `.sf2` Drop, Reject & Clear** | Programmatic in-memory RIFF/`sfbk` `.sf2` buffer via `setInputFiles` | Shows filename, `SF2`, presets, size; activates `soundfont`; rejects corrupt drop safely; clear removes local bank |
| **4. `?audio=synth` Lock** | Boot `/?audio=synth` with request counter on soundbanks and studio audio | Clicking `cc0-acoustic`/`soundfont` or uploading `.sf2` stays `fast-offline`, shows lock notice, `0` soundbank fetches |
| **5. Read-Only `#s=` Link & Storage** | Generate `#s=` share URL, reload, verify persistence and drawer geometry | Engine switcher and dropzone enabled; timbre sliders disabled; `jiwa.soundEngine.v1` saved; `0` cold-boot fetches; `0 px` overflow on desktop and `390x844` |

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 5 |
| :--- | :--- |
| **Config via Environment (12-Factor III)** | Soundbank origin stays externalized via `VITE_SOUNDBANK_BASE_URL` |
| **Backing Stores & Privacy (12-Factor IV)** | Zero audio binaries committed; local `.sf2`/`.sf3` drops stay client-side |
| **Pure Presentation vs. Impure DOM** | Zero DOM inside `SoundEngineStatusViewModel`; zero `localStorage` in `editor/domain` |
| **Disposability (12-Factor IX)** | `LazyStudioPanels.dispose()` unsubscribes `pbSoundEngine` cleanly |
| **Fault-Isolated Degradation** | HTTP `503`, offline, corrupt `.sf2`, and `?audio=synth` degrade with zero crashes |
| **12-Factor Agent Determinism** | Single bounded domain, frozen contracts, and machine-checkable `8/8` oracle |

---

## 7. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Goal Oracle** | `8/8` checks (`100.00%`) | Exit code `0`, all `8` checks `PASS` |
| **Entry Bundle (`index-*.js`)** | `~101 KB` raw / `~28 KB` gz | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Lazy Timbre Chunk** | `timbrePanelView` + `timbreSoundEngineSection` | Isolated in `timbre-*.js`, `0` eager `main.ts` refs |
| **Cold Boot I/O** | `0` remote soundbank requests | Strictly `0` until explicit mode click |
| **Viewport Fit** | `0 px` horizontal overflow | `scrollWidth <= innerWidth + 1`, header `<= 44 px` |
| **File & Port Caps** | `ports.ts` = `15`, touched adapters `<= 500` LOC | Exact `15` interfaces in `editor/domain/ports.ts` |

### Mandatory Stage 6 Verification Gates

1. **Go Core & TypeScript Gates:** `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run typecheck` exit `0`.
2. **Vitest Unit & Coordinator Suites:** `npm --prefix web run test` passes `web/src/editor/timbre.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, and all existing suites.
3. **Production Build & Chunk Isolation:** `npm --prefix web run build` emits `>= 4` chunks including isolated `timbre-*.js`, `cc0-acoustic-*.js`, and `soundfont-*.js`, with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gz.
4. **Playwright E2E Suites:** `npx playwright test e2e/pluggable-sound-engines.spec.ts` and `npx playwright test e2e/natural-playback.spec.ts` both pass cleanly in headless Chromium.
5. **Final Goal Oracle, Live Verify & Ontology Proof:** `./scripts/goal-pluggable-soundbanks-oracle.sh` exits `0` with `8/8` (`BIZWF_ORACLE_METRIC=100.00`), `./scripts/goal-verify.sh` passes on desktop and mobile, `bizwf ontology check --json` reports `0` diagnostics, and every diff stays within Charter Allowed Paths.

---

## 8. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B separation (`AGENTS.md` Section 1):** Pure Go core (`pkg/core`), Verovio engraving, and playback engine internals remain untouched; all new UI lives inside `web/src/editor/adapters/` behind a structural port.
- **Cache-busting & chunk isolation (`AGENTS.md` Section 1):** Vite content-hashes the isolated `timbre-*.js` chunk automatically via `TIMBRE_RE`, and zero static runtime assets are added.
- **Ontology boundaries (`docs/ontology.cue`):** `web_editor` keeps `allowed_imports: ["web_contracts"]` with zero cross-domain playback imports and zero edits to `docs/ontology.cue`.
- **Clean spec conventions (`AGENTS.md` Section 2):** All specs reside under `docs/epics/sound-engine-ui-switcher-dropzone-and-e2e/` as plain Markdown and paired Excalidraw v2 scenes with zero proprietary YAML frontmatter.

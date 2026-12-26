# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`web-editor-timbre-ui`)

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:customizable-playback-timbre`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [editor-timbre-domain, editor-timbre-ui-e2e]`  
> **Execution Waves:** `domain_waves: [editor-timbre-domain:1, editor-timbre-ui-e2e:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Musicians can synthesize fourteen instrument sounds in the audio engine today, yet the score editor lacks controls to pick presets, shape tone, or save personal sounds. This architecture delivers a pure timbre domain policy and browser storage adapter in Wave 1, followed by a floating timbre drawer, header trigger, focus isolation, and browser checks in Wave 2. All controls fit inside the existing header with zero extra network calls, leaving the Go core and audio engine untouched.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Ordered waves: `editor-timbre-domain` (Wave 1) then `editor-timbre-ui-e2e` (Wave 2) |
| **Ontology Delta** | Zero changes — frozen `docs/ontology.cue` passes cleanly (174 files, 0 diagnostics) |
| **Domain Purity & LOC** | Pure `timbrePolicy.ts`, `editorSession.ts <= 500` LOC, `ports.ts` stays at 15 interfaces |
| **Header & Mobile Budget** | Trigger inside `palette` group (`<= 6` groups, `<= 40px` tall, `390x844` safe) |
| **Persistence & Undo** | Dual AST + `localStorage` via `TimbreStoragePort`, atomic `BatchCommand`, deduped undo |
| **Amendment (`04b`)** | None required — full Option B, purity, cache-busting, and boundary compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how choir director "Budi" customizes a rehearsal sound on the `Abide With Me (Demo)` score (`8` bars, `4` SATB parts) and reuses it after reloading the browser:

1. **Load and open the drawer:** Budi loads the demo score and clicks **Timbre** inside the header's palette group; Soprano starts on its role default `Choir Aah` (`choir-aah`).
2. **Switch presets and shape tone:** Budi selects `Flute` (`flute`), moves **Brightness** to `85%`, and moves **Vibrato Depth** to `15 ct`; two-layer deduplication records strictly `3` undo steps with zero redundant sheet re-renders.
3. **Play live and undo cleanly:** Budi presses `Space` right on the slider to start playback, hears the shaped flute update immediately, pauses with `Space`, and presses `Control+z` three times to revert back to `Choir Aah`.
4. **Save a personal preset:** Budi types `"Warm Rehearsal"` into the custom name input (fully isolated from canvas shortcuts) and clicks **Save Preset**, persisting `"warm-rehearsal"` into both the score AST and browser storage.
5. **Reload and rehydrate atomically:** Budi reloads the browser and reopens the demo score; `"Warm Rehearsal"` remains in the preset dropdown and rehydrates into the new score in one atomic undoable batch when selected.

### Non-Negotiable Architectural Invariants

- **Strict command-only AST mutation (`AGENTS.md`):** The web editor never mutates `ScoreDTO` directly. Every timbre assignment, save, reset, or delete dispatches typed Go Core commands through `EditorSession` and `coreCmd.dispatch`.
- **Pure editor domain and 500-LOC ratchet:** Every file under `web/src/editor/domain/*.ts` must stay at or under 500 lines with zero browser or DOM globals (`domainPurity.test.ts`). Because `editorSession.ts` sits at 486 lines today, all 14-preset metadata, bounds validation, slugging, and deduplication belong in `timbrePolicy.ts`.
- **Frozen `ports.ts` 15-interface contract:** `valueObjects.test.ts` asserts strictly `15` exported interfaces with at most `4` methods each in `ports.ts`. Declare `TimbreStoragePort` as an exported type alias matching existing `PickedBinaryFile`.
- **Chrome Detox and Playwright selector safety:** Keep `.jiwa-header` at or under `40px`, `.jiwa-header-control` at or under `6` groups, and `[data-control-group="transport"] button` at count `1` so `ac06`, `ac11`, `ac14`, and `ac17` never regress.
- **Frozen and protected paths:** Never modify `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 4, `jiwa` exposes the frozen Go timbre schema and offline Web Audio synthesizer through a modeless editor drawer, pure domain policy, and resilient browser storage library.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choir Director ("Budi")** | End User | Switches 14 presets, tweaks 6 sliders mid-playback, saves personal presets |
| **Score Arranger ("Sari")** | End User | Uses keyboard-first Arrange shortcuts, `Control+z` undo, and chord audition |
| **Browser `localStorage` & Web Audio** | Runtime Host | Stores `jiwa.customTimbres.v1` offline and renders built-in DSP audio |
| **Go Core WASM & Playback DSP** | Frozen Upstream | Validates commands, runs atomic batches, and hot-swaps audio in 15 ms |
| **Vitest, Playwright & Timbre Oracle** | Verification Gate | Certifies `12/12` checks (`100.00%`) and Chrome Detox zero regressions |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes across **two sequentially ordered bounded domains** (`domains: [editor-timbre-domain, editor-timbre-ui-e2e]`, `domain_waves: [editor-timbre-domain:1, editor-timbre-ui-e2e:2]`) aligned with `web_editor` in `docs/ontology.cue`.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** The Timbre drawer is a modeless boolean overlay (`timbrePanelOpen` plus `timbreTargetPartId`) operating on existing `EditorSession` postures and transport with zero new cross-domain lifecycles, so `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix (Ordered Wave 1 -> Wave 2)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`editor-timbre-domain` (Wave 1)** | `web/src/editor/domain/{timbrePolicy,actions,effects,ports,editorSession}.ts`, `web/src/editor/adapters/timbreStorageAdapter.ts`, `web/src/editor/__tests__/fakes.ts`, `web/src/editor/timbre.test.ts` (domain, session, storage, parity) | Frozen `web/src/contracts/**`, `web/src/playback/core/timbrePresets.ts` (test parity only) | `web/src/editor/adapters/*View.ts`, `editorShell.ts`, `domFocusAdapter.ts`, `editor.css`, `main.ts`, `web/e2e/**`, frozen paths |
| **`editor-timbre-ui-e2e` (Wave 2)** | `web/src/editor/adapters/{timbrePanelView,chromeHeaderView,commandPaletteView,domFocusAdapter,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/main.ts`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`, UI/focus block in `web/src/editor/timbre.test.ts` | Wave 1 exports merged on `main`, frozen `web/src/contracts/**` | `web/src/editor/domain/**`, `timbreStorageAdapter.ts`, `pkg/core/**`, `web/src/playback/**`, frozen paths |

### Architectural Rationale for Ordered Waves (`editor-timbre-domain:1` -> `editor-timbre-ui-e2e:2`)

1. **Compile-time session and action dependency:** Wave 2 views (`TimbrePanelView`, `ChromeHeaderView`, `CommandPaletteView`) and `EditorShell` depend directly on the four new `EditorSnapshot` fields, nine `EditorAction` variants, `PersistCustomTimbres` effect, `TimbreStoragePort` type, and `TimbrePolicy` helpers exported by Wave 1.
2. **Zero merge-conflict surface:** Wave 1 lands and merges its pure domain policy, `EditorSession` delegation, storage adapter, and domain unit tests onto `main` first. Wave 2 branches cleanly from `main`, builds the UI views, shell wiring, focus guard, and Playwright suite, and appends UI/focus assertions to `timbre.test.ts` with zero merge friction.
3. **Early purity certification:** Running Wave 1 independently proves `domainPurity.test.ts` (`<= 500` LOC, zero DOM globals) and `valueObjects.test.ts` (`15` interfaces in `ports.ts`) before any DOM view code is written.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Verified Compliant)

`docs/ontology.cue` is protected by the goal charter and already models `web_editor` (`path: "web/src/editor"`, `allowed_imports: ["web_contracts"]`). Running `bizwf ontology check --json` passes across `174` checked files with zero diagnostics.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **`web_editor` Domain** | Unchanged | All production files under `web/src/editor/**` import only `web_contracts` |
| **`EditorSession` Entity** | Unchanged | Remains aggregate root at `web/src/editor/domain/editorSession.ts` |
| **Go & Playback Domains** | Unchanged | `pkg/core/**`, `web/src/contracts/**`, and `web/src/playback/**` stay untouched |
| **Invariants & Actions** | Unchanged | Zero Go AST mutations added; test-only parity cross-import follows `gate2Parity.test.ts` |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** All 14 built-in preset defaults, integer clamping, slug normalization, deduplication, and command builders live in pure `web/src/editor/domain/timbrePolicy.ts`. Browser `localStorage` I/O and DOM rendering stay strictly inside `web/src/editor/adapters/`.
- **Deep module and LOC hygiene:** Delegating all nine timbre actions through a single `TimbrePolicy.applyAction(action, next)` call keeps `editorSession.ts` near `492` lines (under the `500`-line hard ratchet) while keeping `timbrePolicy.ts` cohesive and under `500` lines.
- **Parse-don't-validate at boundaries:** `TimbreStorageAdapter.loadCustomTimbres()` parses raw `localStorage` JSON inside `try/catch` and runs every entry through `TimbrePolicy.sanitizeCustomPresets()`, degrading corrupt payloads or storage errors safely to an empty list.
- **Pragmatic ISP preservation:** Extending `PlaybackAuditionPort.auditionChord` with an optional trailing `timbre?: PartTimbrePlan` preserves its single-method signature, and defining `TimbreStoragePort` as a two-method exported type preserves the `15`-interface invariant in `ports.ts`.

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Wave 1 Domain: `editor-timbre-domain`

#### Pure Policy Surface (`web/src/editor/domain/timbrePolicy.ts`)

`TimbrePolicy` imports strictly from `../../contracts` and sibling domain types (zero imports from `../../playback/` or `../adapters/`). Its 14 built-in preset defaults mirror `pkg/core/score/timbre_catalog.go` verbatim and are verified 1:1 against `BUILTIN_TIMBRE_PRESETS` inside `web/src/editor/timbre.test.ts`.

| Responsibility | Deterministic Contract & Invariants |
| :--- | :--- |
| **Preset Catalog & Role Defaults** | Encodes all 14 built-in specs and `defaultPresetForRole(role)` (`vocal`/`melody` -> `choir-aah`, `piano` -> `grand-piano`, `strings` -> `bowed-strings`, `clarinet` -> `clarinet`, `horn` -> `french-horn`, `organ` -> `pipe-organ`) |
| **Bounds & Normalization** | Rounds and clamps all 7 integer fields (`brightnessPct` `0..100`, `attackMs` `1..500`, `releaseMs` `10..2000`, `vibratoDepthCents` `0..50`, `vibratoRateTenthsHz` `0..100`, `warmthPct` `0..100`, `vowelMorphPct` `0..100`); prunes defaults while keeping explicit `0` overrides; collapses `{}` to `undefined` |
| **Slug & Name Validation** | Trims name (`1..80` runes), slugs `"Warm Rehearsal"` -> `"warm-rehearsal"`, enforces `^[a-z0-9][a-z0-9-]{0,39}$`, rejects empty or non-alphanumeric names with polite feedback |
| **Two-Layer Deduplication** | Deep-compares normalized candidate `PartTimbre` against current part timbre; returns zero effects on no-op so slider `input` + `change` emits at most 1 undoable command (`3` total undos in Check 11) |
| **Atomic Rehydration** | Selecting a `localStorage`-only `custom:<id>` absent from `score.customTimbres` emits `BatchCommand([SaveCustomTimbre, SetPartTimbre])` so Go `Validate()` never sees a dangling reference |
| **Custom Base Unwrapping** | Saving a custom preset unwraps `basePresetId` to the underlying built-in preset (even from default `undefined` or another `custom:*`) and merges effective shape overrides |
| **Resolved Audition Plan** | `resolvePartTimbrePlan(score, partId)` returns a 12-key `PartTimbrePlan` for `AuditionChord` effects across all note and chord-entry paths |

#### Domain Actions, Snapshot, Effects & Ports (`actions.ts`, `effects.ts`, `ports.ts`, `editorSession.ts`)

```ts
// web/src/editor/domain/ports.ts (type alias keeps export interface count strictly at 15)
export type TimbreStoragePort = {
  loadCustomTimbres(): readonly CustomTimbrePreset[];
  saveCustomTimbres(presets: readonly CustomTimbrePreset[]): void;
};

// PlaybackAuditionPort (still 1 method; optional trailing timbre preserves all callers)
export interface PlaybackAuditionPort {
  auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void;
}
```

| File | Frozen Additions & Invariants |
| :--- | :--- |
| **`actions.ts`** | Add 4 snapshot fields (`timbrePanelOpen`, `timbreTargetPartId`, `storedCustomTimbres`, `hydratedCustomTimbreIds`), 9 timbre actions, and `"timbre"` to `DispatchSucceeded.origin` |
| **`effects.ts`** | Add `PersistCustomTimbres` effect, `"timbre"` to `DispatchCommand.origin`, and optional `timbre?: PartTimbrePlan` on `AuditionChord` |
| **`editorSession.ts`** | Delegate 9 timbre actions via `TimbrePolicy.applyAction(action, next)` before `handleArrangeAction`; stay `<= 495` LOC |
| **`timbreStorageAdapter.ts`** | Implement `TimbreStoragePort` over `localStorage` key `jiwa.customTimbres.v1` with `try/catch` and `TimbrePolicy.sanitizeCustomPresets` |
| **`fakes.ts`** | Add `FakeTimbreStorage` and record `lastAuditionTimbre?: PartTimbrePlan` on `FakePlayback` |

The nine timbre actions handled before `handleArrangeAction` are: `HydrateStoredCustomTimbres`, `ToggleTimbrePanel`, `CloseTimbrePanel`, `SelectTimbrePart`, `SetPartTimbrePreset`, `UpdatePartTimbreShape`, `ResetPartTimbre`, `SaveCustomTimbre`, and `DeleteCustomTimbre`.

#### Posture, Hot-Swap & Storage Reconciliation Rules

- **Dual-posture mutation (`CanMutateTimbre`):** Allow timbre edits whenever `score !== null && !rehearsal.readOnlyHashLock` across both `Arrange` and `Rehearse` postures without modifying `CanMutateInPostureSpec` or `CanHotEditWhilePlayingSpec`. On read-only `#s=` links, keep the drawer inspectable while politely blocking mutations.
- **Zero-reflow live hot-swap:** Never call `stopIfPaused` on timbre actions. In `handleDispatchSucceeded`, emit `CompileAndHotSwapPlan` whenever `hotEditSpec` passes or `action.origin === "timbre" && next.transport === "Playing"`, and skip both `ChordVoicePolicy` cursor reconciliation and `CoalescedRenderScore` when `action.origin === "timbre"`.
- **Storage reconciliation across loads, deletes, and undo/redo:**
  - `HydrateStoredCustomTimbres` populates `storedCustomTimbres` and `hydratedCustomTimbreIds` without dirtying the score.
  - `"load"` and `"preset"` dispatches preserve `storedCustomTimbres` untouched so reloading Demo never drops saved presets.
  - Explicit `DeleteCustomTimbre` on a `localStorage`-only preset removes it directly from `storedCustomTimbres` and emits `PersistCustomTimbres` without triggering a Go `ErrInvalidTarget` error; when present in `score.customTimbres`, it dispatches Go `DeleteCustomTimbre` and removes the ID from both `storedCustomTimbres` and `hydratedCustomTimbreIds`.
  - On `"edit"` (Undo/Redo), sync in-session custom preset additions/removals to `storedCustomTimbres` while protecting pre-existing `hydratedCustomTimbreIds` when undoing a rehydrate-assign batch.

---

### 5.2 Wave 2 Domain: `editor-timbre-ui-e2e`

#### Modeless `TimbrePanelView`, Header Trigger & Mobile CSS

- **Header placement (`chromeHeaderView.ts`):** Mount `[data-testid="timbre-trigger"]` inside the existing `[data-control-group="palette"]` group right beside `Cmd+K`. Hide it only when `snap.score === null`; show it in both `Arrange` and `Rehearse` postures with synced `aria-expanded` and `aria-pressed`. Keep `.jiwa-header-control` at strictly `6` groups and `[data-control-group="transport"] button` at count `1`.
- **Modeless drawer (`timbrePanelView.ts`):** Render `<aside id="jiwa-timbre-panel" data-testid="timbre-panel" role="region" aria-label="Playback Timbre" tabindex="-1">` at `300px` desktop width (`z-index: 32`, `108px` bottom clearance above the Rehearse dock, full-width on `<= 767px`) keeping `focusScope === "Canvas"`.
- **Command Palette (`commandPaletteView.ts`):** Add `"Toggle Timbre Panel"` and `"Reset Active Part Timbre"` commands.
- **Mobile `390x844` compaction (`editor.css`):** Add `@media (max-width: 767px)` header compaction (tighter padding, `11px` font, hidden `.jiwa-bar-readout`, horizontal overflow scroll) preserving `.jiwa-header` height `<= 40px`, visible `Share #s=`, and `.jiwa-rehearse-dock .jiwa-mobile-tap >= 44x44px`.

#### Stable `data-testid` Contract (Zero Drift From Oracle & PRD)

| `data-testid` | Control Type | Behavior & Constraints |
| :--- | :--- | :--- |
| `timbre-trigger` | `<button>` in `palette` | Toggles drawer, hidden iff `score === null` |
| `timbre-panel` | `<aside role="region">` | Visible iff `timbrePanelOpen && score !== null` |
| `timbre-part-select` | `<select>` | Selects active part (defaults to cursor part or `parts[0]`) |
| `timbre-preset-select` | `<select>` | 14 Built-In options + merged Custom options (`custom:<id>`) |
| `timbre-slider-brightness` | `<input type="range">` | `0..100` (`%` `<output>`), `UpdatePartTimbreShape` |
| `timbre-slider-attack` | `<input type="range">` | `1..500` (`ms` `<output>`), `UpdatePartTimbreShape` |
| `timbre-slider-release` | `<input type="range">` | `10..2000` (`ms` `<output>`), `UpdatePartTimbreShape` |
| `timbre-slider-vibrato-depth` | `<input type="range">` | `0..50` (`ct` `<output>`), `UpdatePartTimbreShape` |
| `timbre-slider-warmth` | `<input type="range">` | `0..100` (`%` `<output>`), `UpdatePartTimbreShape` |
| `timbre-slider-vowel-morph` | `<input type="range">` | `0..100` (vowel hint `<output>`), always enabled |
| `timbre-reset-btn` | `<button>` | Dispatches `ResetPartTimbre` (`timbre: null`) |
| `timbre-save-custom-name` | `<input type="text">` | `maxlength="80"`, `Enter` saves, isolated from canvas keys |

Companion controls in `TimbrePanelView`: `timbre-save-custom-btn` (validates and dispatches `SaveCustomTimbre`), `timbre-delete-custom-btn` (enabled when active part uses `custom:<id>` and not read-only), `timbre-close-btn` (closes drawer and focuses canvas), and `timbre-validation-feedback` (inline error text).

#### Keyboard Focus & Native-Control Isolation (`domFocusAdapter.ts`, `editorShell.ts`)

- **Narrowed `DomFocusAdapter.isEditingTextInput`:** Return `true` for `contentEditable`, `TEXTAREA`, and text-entry `<input>` types (`text`, `search`, `email`, `url`, `tel`, `password`, `number`, or omitted type); return `false` for `<input type="range">`, `checkbox`, `radio`, `button`, and `<select>`.
- **Native-control guard in `EditorShell.handleKeyDown`:** When `focusScope === "Canvas"` and focus is on `<input type="range">` or `<select>`, forward only `Space` (play/pause) and `Cmd/Ctrl + Z / Y / K` to `KeyIntentPolicy`, returning early for arrows, `Home`, `End`, `PageUp`, `PageDown`, `Enter`, and printable keys so native slider stepping and dropdown selection stay intact. Let unmodified `Enter` on `<button>` elements activate natively.
- **Drawer `Escape` handler (`timbrePanelView.ts`):** Handle `Escape` on the `timbre-panel` root with `preventDefault()` and `stopPropagation()`, dispatching `CloseTimbrePanel` (which emits `FocusCanvas`) from any focused child including `timbre-save-custom-name`.
- **Shell & bootstrap wiring (`editorShell.ts`, `main.ts`):** Add optional `timbreStorage?: TimbreStoragePort` to `EditorShellDeps` (preserving existing `editorShell.test.ts` callers), wire `new TimbreStorageAdapter()` in `main.ts`, hydrate stored custom presets on mount, execute `PersistCustomTimbres`, forward `eff.timbre` in `AuditionChord`, and include `"timbre"` in `handleCoreResult`.

---

## 6. Performance, Envelopes & Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :---: |
| **Frozen Timbre Oracle** | `12/12` checks (`100.00%`) | 0 regressions on Checks 1–8 | `AC-10` |
| **Domain Purity & LOC** | `0` DOM refs, `<= 495` LOC | Every `editor/domain/*.ts` `<= 500` LOC | `AC-2` |
| **ISP `ports.ts` Guard** | `15` interfaces + `1` type | Strictly `15` `export interface` blocks | `AC-2` |
| **Chrome Detox Geometry** | `36px` height, `6` groups | `<= 40px` height, `<= 6` groups, `1` transport btn | `AC-5` |
| **Hot-Swap & Reflow** | `< 10 ms`, `0` Verovio renders | `< 20 ms`, `0` rAF WASM calls, `0` net calls | `AC-3`, `AC-9` |

### Ordered Verification Sequence (Wave 1 -> Wave 2 -> Integration Gate)

1. **Wave 1 Gate (`editor-timbre-domain`, `AC-1`–`AC-4`, `AC-8`):** Run `npm --prefix web run typecheck && npm --prefix web run test`, verifying `timbre.test.ts`, `domainPurity.test.ts`, `valueObjects.test.ts`, and `editorShell.test.ts` pass with zero errors, plus `bizwf ontology check --json` (`status: "ok"`).
2. **Wave 2 Gate (`editor-timbre-ui-e2e`, `AC-5`–`AC-9`):** Run `npm --prefix web run typecheck && npm --prefix web run test` (including UI/focus assertions in `timbre.test.ts`) and Playwright E2E over `ac27-customizable-playback-timbre.spec.ts`, `ac06`, `ac11`, `ac14`, `ac15`, `ac17`, and `ac26` with zero console, page, or HTTP `>= 400` errors.
3. **Final Epic Certification Gate (Stage 7, `AC-10`):** Run `go test -race -count=1 ./...`, `bizwf ontology check --json`, and `./scripts/goal-timbre-oracle.sh`, confirming `12/12` checks pass (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`) with zero diffs on forbidden or protected paths.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `web-editor-timbre-ui` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm or Go dependencies; vanilla TypeScript DOM views only |
| **Config & Backing Services (III, IV)** | Zero secrets, servers, or CDN fetches; browser `localStorage` isolated behind `TimbreStoragePort` |
| **Build/Release Parity (V, X)** | Existing `?v=<sha256>` WASM cache-busting stays untouched; offline Vite build matches E2E oracle |
| **Stateless Pure Core (VI)** | `TimbrePolicy` and `EditorSession` transitions are pure functions with explicit effect descriptors |
| **Diagnostics & Agentic Tools (XI, 12-Factor)** | Stable `data-testid` contract, deterministic `partId` routing, polite ARIA feedback, and headless-safe fakes |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Completely untouched in Epic 4; all edits stay inside `web/src/editor/**` and `web/e2e/**` |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; all edits dispatch typed Go commands through `EditorSession` |
| **1.3 Delegated Engraving & Asset Hashing** | **PASS** | Zero engraver or *notasi angka* coupling; `?v=<sha256>` WASM contract untouched; `0` SVG reflows on timbre edit |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/web-editor-timbre-ui/` with paired Excalidraw scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Typecheck, Vitest (`domainPurity`, `valueObjects`, `timbre.test.ts`), Playwright `ac27` + regressions, and `12/12` oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **two ordered waves** with clear dependency boundaries:

1. **Wave 1 — `domains/editor-timbre-domain/` (`web/src/editor/domain/{timbrePolicy,actions,effects,ports,editorSession}.ts`, `web/src/editor/adapters/timbreStorageAdapter.ts`, `web/src/editor/__tests__/fakes.ts`, `web/src/editor/timbre.test.ts`):**
   - Implement pure `TimbrePolicy` (`<= 500` LOC, importing only `../../contracts` and sibling domain types) with all 14 built-in presets, role defaults, integer bounds, slug validation, two-layer deduplication, custom base unwrapping, atomic `BatchCommand([SaveCustomTimbre, SetPartTimbre])` rehydration, `resolvePartTimbrePlan`, and `reconcileStoredCustomTimbres`.
   - Extend `actions.ts`, `effects.ts`, `ports.ts` (adding `export type TimbreStoragePort` while keeping strictly `15` `export interface` blocks and extending `PlaybackAuditionPort.auditionChord` with optional `timbre?: PartTimbrePlan`), and delegate from `editorSession.ts` while keeping `editorSession.ts <= 500` LOC.
   - Implement `TimbreStorageAdapter` (`jiwa.customTimbres.v1` with corrupt-JSON resilience), update `fakes.ts`, and author `web/src/editor/timbre.test.ts` proving `BUILTIN_TIMBRE_PRESETS` parity, bounds, slugging, dedup, Arrange/Rehearse hot-swap, zero-reflow, audition forwarding, rehydration, and storage resilience.
2. **Wave 2 — `domains/editor-timbre-ui-e2e/` (`web/src/editor/adapters/{timbrePanelView,chromeHeaderView,commandPaletteView,domFocusAdapter,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/main.ts`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`, UI/focus tests in `web/src/editor/timbre.test.ts` — begins after Wave 1 merges onto `main`):**
   - Build modeless `TimbrePanelView` exposing all required `data-testid` hooks, live `<output>` readouts, inline validation feedback, read-only `#s=` disabling, and drawer `Escape` closing.
   - Mount `[data-testid="timbre-trigger"]` inside `[data-control-group="palette"]` in `ChromeHeaderView` (keeping `transport` at `1` button and `.jiwa-header-control` at `6`), add Command Palette entries, and add `@media (max-width: 767px)` compaction in `editor.css`.
   - Narrow `DomFocusAdapter.isEditingTextInput`, add native-control keyboard guards and storage/audition effect wiring in `EditorShell` and `main.ts`, append `TimbrePanelView` and `DomFocusAdapter` tests to `timbre.test.ts`, and certify `ac27-customizable-playback-timbre.spec.ts`, `ac06/11/14/15/17/26`, and `12/12` `./scripts/goal-timbre-oracle.sh`.

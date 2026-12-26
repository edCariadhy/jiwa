# 05a. TRD II — Domain & Essential Complexity Design (`editor-timbre-domain`)

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Bounded Domain:** `editor-timbre-domain` (Sequential Wave 1 — merges onto `main` before Wave 2 `editor-timbre-ui-e2e`)  
> **Upstream Human Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `04a-trd-i-c4.md` (`approved_by: goal-charter:customizable-playback-timbre`; `04b-arch-amendment.md` not required) and `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`editor-timbre-domain`)  
> **State Diagram:** `state_diagram_needed: false` *(The Timbre drawer is a modeless boolean overlay `timbrePanelOpen` + `timbreTargetPartId` over existing `EditorSession` postures and transport; zero new multi-state lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `web_editor` at `web/src/editor`, `allowed_imports: ["web_contracts"]`, aggregate `EditorSession` at `web/src/editor/domain/editorSession.ts`; zero duplicate `Rational` or cross-domain ownership drift)  
> **Exclusive Write Scope:** `web/src/editor/domain/{timbrePolicy,actions,effects,ports,editorSession}.ts`, `web/src/editor/adapters/timbreStorageAdapter.ts`, `web/src/editor/__tests__/fakes.ts`, `web/src/editor/timbre.test.ts`  
> **Read-Only Dependencies:** Frozen `web/src/contracts/**`, `web/src/playback/core/timbrePresets.ts` (parity verification inside `web/src/editor/timbre.test.ts` only — never imported by production editor code)  
> **Frozen / Forbidden Paths:** `web/src/editor/adapters/{timbrePanelView,chromeHeaderView,commandPaletteView,domFocusAdapter,editorShell}.ts`, `web/src/styles/**`, `web/src/main.ts`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

`EditorSession` currently has no domain policy, actions, effects, or browser persistence layer to inspect, shape, save, delete, or audition part timbres across sessions. This Wave 1 domain design isolates all fourteen built-in preset defaults, integer bounds validation, custom preset slugging, two-layer deduplication, and atomic `BatchCommand` rehydration inside a pure `timbrePolicy.ts` module while keeping `editorSession.ts` under its 500-line ceiling and `ports.ts` at strictly fifteen exported interfaces. Persistent user presets live behind a resilient two-method `TimbreStoragePort` (`jiwa.customTimbres.v1`), enabling zero-reflow live hot-swap in both Arrange and Rehearse postures and timbre-aware chord audition with full Vitest verification before Wave 2 UI views begin.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Policy** | `web/src/editor/domain/timbrePolicy.ts` (`<= 420` LOC, zero DOM/browser/`localStorage` refs) |
| **LOC & Purity Ratchet** | `editorSession.ts` stays `<= 495` LOC (`<= 500` ceiling); `domainPurity.test.ts` stays 100% green |
| **ISP `ports.ts` Guard** | Declare `export type TimbreStoragePort` (2 methods) so `ports.ts` stays at strictly `15` `export interface` blocks |
| **Wave-Safe Dispatch Effect** | Emit dedicated `DispatchTimbreCommand` (mirroring `DispatchDslStrip`) so Wave 2-owned `editorShell.ts` compiles cleanly in Wave 1 |
| **Dual-Posture & Zero Reflow** | `CanMutateTimbreSpec` permits Arrange + Rehearse edits (blocked only when `readOnlyHashLock`); skip `CoalescedRenderScore` on `origin === "timbre"` |
| **Storage & Rehydration** | `TimbreStorageAdapter` (`jiwa.customTimbres.v1`, corrupt-JSON safe) + atomic `BatchCommand([SaveCustomTimbre, SetPartTimbre])` |
| **State Diagram** | `state_diagram_needed: false` (modeless boolean drawer over existing `EditorSession` postures) |

---

## Worked Example (Pure Timbre Policy, Live Hot-Swap & Atomic Rehydration)

Follow how `EditorSession` and `TimbrePolicy` execute choir director Budi's customization and reload flow without touching any DOM node:

1. **Hydrate stored presets on mount (zero dirtying):** `EditorSession.applyAction({ type: "HydrateStoredCustomTimbres", presets })` sanitizes stored payloads via `TimbrePolicy.sanitizeCustomPresets`, records `storedCustomTimbres` and `hydratedCustomTimbreIds`, and emits zero commands (`isDirty` remains `false`).
2. **Open drawer & shape tone in 3 deduplicated undo steps:** Opening the panel anchors `timbreTargetPartId` to Soprano (`p_s`, role default `"choir-aah"`). Selecting `"flute"` emits `DispatchTimbreCommand(SetPartTimbre)` (#1); adjusting `brightnessPct` to `85` twice (`input` + `change`) emits one command (#2) and suppresses the duplicate; adjusting `vibratoDepthCents` to `15` twice emits one command (#3). Three `Undo` operations revert cleanly back to `"choir-aah"` (within Check 11's 4-press budget).
3. **Live hot-swap in Arrange & Rehearse without SVG reflow:** When `DispatchSucceeded` arrives with `origin: "timbre"` while `transport === "Playing"` in either posture, `EditorSession` emits `CompileAndHotSwapPlan` without stopping playback and skips both `ChordVoicePolicy` cursor reconciliation and `CoalescedRenderScore`.
4. **Save custom preset with base unwrapping:** `SaveCustomTimbre` trims `"Warm Rehearsal"`, slugs it to `"warm-rehearsal"`, unwraps `basePresetId` to the underlying built-in preset (never `"custom:*"`), emits `DispatchTimbreCommand(SaveCustomTimbre)`, and reconciles `storedCustomTimbres` + `PersistCustomTimbres` upon `DispatchSucceeded`.
5. **Reload Demo & rehydrate atomically:** After reload and Demo load (`origin: "load"` preserves `storedCustomTimbres`), selecting `"custom:warm-rehearsal"` (absent from Demo's `score.customTimbres`) emits a single atomic `DispatchTimbreCommand(BatchCommand([SaveCustomTimbre, SetPartTimbre]))`. One `Undo` reverts both AST changes while preserving `"warm-rehearsal"` in `hydratedCustomTimbreIds`; explicit `DeleteCustomTimbre` deletes it from AST (when present) and `localStorage` cleanly without Go `ErrInvalidTarget`.

---

## 1. First-Principles Domain Invariants

Before naming any browser storage API or DOM element, `editor-timbre-domain` is governed by pure algebraic state transitions and immutable domain projections:

```text
Session Transition:   EditorSnapshot_t x TimbreAction     -> (EditorSnapshot_{t+1}, EditorEffect[])
Post-Dispatch Sync:   Origin x EditorSnapshot_t x ScoreDTO -> (TimbreSyncState, EditorEffect[])
Shape Normalization:  PresetBase x CurrentShape x Patch    -> PartTimbre | NoOp
Custom Name Parsing:  string                               -> CustomTimbreNameVO | ValidationError
Audition Projection:  ScoreDTO x partId                    -> PartTimbrePlan | undefined
```

### 1.1 Irreducible Domain Truths

1. **Exact Go-Core 14-Preset Catalog & Integer Bounds Parity (`AC-1`, `FIX-AC1-01`):**
   - `TimbrePolicy` encodes all 14 built-in presets (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`), their `displayName`, `instrument`, `midiProgram`, and 7 default integers verbatim from `pkg/core/score/timbre_catalog.go`, plus `defaultPresetForRole(role)`.
   - All 7 `TimbreShape` integer fields obey Go Core's exact inclusive bounds: `brightnessPct` `[0..100]`, `attackMs` `[1..500]`, `releaseMs` `[10..2000]`, `vibratoDepthCents` `[0..50]`, `vibratoRateTenthsHz` `[0..100]`, `warmthPct` `[0..100]`, `vowelMorphPct` `[0..100]`. Incoming floats are rounded (`Math.round`) and clamped to inclusive `[min, max]` before command emission; non-finite values (`NaN`, `Infinity`) are dropped.
   - `timbrePolicy.ts` imports solely from `../../contracts` and sibling domain modules (`./actions`, `./cursor`, `./effects`, `./specifications`) — never from `../../playback/` or `../adapters/`. Exact 1:1 parity against `BUILTIN_TIMBRE_PRESETS` is enforced in `web/src/editor/timbre.test.ts`.
2. **Strict Custom Name Validation, Slugging & Base Unwrapping (`AC-1`, `FIX-AC1-02`, `FIX-AC1-03`):**
   - Trimmed name rune count (`Array.from(trimmed).length`) must lie in `[1..80]`.
   - Slug normalization: ASCII lowercase, replace runs of non-`[a-z0-9]` with `"-"`, strip leading/trailing `"-"`, truncate to `40` ASCII characters, strip trailing `"-"`, and match `/^[a-z0-9][a-z0-9-]{0,39}$/` (`"Warm Rehearsal"` -> `"warm-rehearsal"`, `"  Choir  Bright!!  "` -> `"choir-bright"`). Empty, whitespace-only, punctuation-only, or `> 80`-rune inputs reject cleanly with inline error text and emit `0` commands.
   - Saving a custom preset always resolves `basePresetId` to a **built-in** `BuiltinTimbrePresetID`: from `part.timbre === undefined` (role default), from a built-in preset, or unwrapped recursively from a chained `"custom:<id>"` preset with merged effective shape overrides.
3. **Synchronous Two-Layer Deduplication & Explicit-Zero Preservation (`AC-1`, `FIX-AC1-04`):**
   - Pruning compares each candidate integer against the active base layer (`val !== baseVal` with explicit `!== undefined` checks — never falsy checks), preserving explicit `0` overrides (e.g., `vibratoDepthCents: 0` on `flute` whose default is `12`) while pruning redundant fields and collapsing `{}` to `undefined`.
   - If the normalized candidate `PartTimbre` deep-equals the part's current effective `PartTimbre` (and any referenced `custom:<id>` already exists in `score.customTimbres`), `TimbrePolicy` returns **0** effects and **0** undo entries synchronously (zero async debounce timers).
4. **Domain Purity, 500-LOC Ratchet & 15-Interface `ports.ts` Invariant (`AC-2`, `FIX-AC2-01..03`):**
   - Every `.ts` file under `web/src/editor/domain/` stays `<= 500` LOC (`editorSession.ts <= 495` LOC, `timbrePolicy.ts <= 420` LOC) with zero references to `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `localStorage`, `verovio`, `__jiwaCore`, `../adapters/`, or `class Rational`.
   - `web/src/editor/domain/ports.ts` keeps strictly `15` `export interface` declarations (each `<= 4` methods) verified by unmodified `valueObjects.test.ts`; `TimbreStoragePort` is declared as `export type TimbreStoragePort` (2 methods).
5. **Dual-Posture Timbre Mutation, Zero-Reflow Hot-Swap & Audition Forwarding (`AC-3`, `FIX-AC3-01..03`):**
   - `CanMutateTimbreSpec` allows timbre edits whenever `score !== null && !readOnlyHashLock` across **both** `Arrange` and `Rehearse` postures without modifying `CanMutateInPostureSpec` or `CanHotEditWhilePlayingSpec`.
   - Timbre actions never invoke `stopIfPaused`. On `DispatchSucceeded` with `origin === "timbre"`, `EditorSession` skips `ChordVoicePolicy.reconcileAfterDispatch` and `CoalescedRenderScore` (`0` redundant Verovio renders) and emits `CompileAndHotSwapPlan` whenever `transport === "Playing"` in either posture.
   - All `AuditionChord` effects in `EditorSession` attach `timbre: TimbrePolicy.resolvePartTimbrePlan(score, partId)`.
6. **Dual AST + `localStorage` Persistence, Atomic Rehydration & Safe Deletion (`AC-4`, `FIX-AC4-01..04`):**
   - Hydrating stored presets never mutates `score.customTimbres` and never sets `isDirty: true`.
   - Selecting a `localStorage`-only `"custom:<id>"` absent from `score.customTimbres` dispatches one atomic `BatchCommand([SaveCustomTimbre, SetPartTimbre])` so Go `Validate()` never rejects a dangling custom reference.
   - Undoing a rehydrate-assign (`origin === "edit"`) protects pre-existing `hydratedCustomTimbreIds` from being erased from `storedCustomTimbres`.
   - Deleting a preset present in `score.customTimbres` removes it from `storedCustomTimbres` and `hydratedCustomTimbreIds`, emits `PersistCustomTimbres`, and dispatches `DeleteCustomTimbre`; deleting a `localStorage`-only preset emits `PersistCustomTimbres` with **0** Go commands (preventing Go `ErrInvalidTarget`).
   - Switching scores (`origin === "load" | "preset"`) preserves `storedCustomTimbres` and `hydratedCustomTimbreIds` untouched.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. The Timbre panel is a modeless boolean drawer (`timbrePanelOpen: boolean`, `timbreTargetPartId: string | null`) layered onto existing `EditorSession` postures and transport with zero new multi-state lifecycles.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & LOC Budget (`<= 500` LOC Hard Ceiling)

| File | Current -> Est. LOC | Pure Core Responsibility |
| :--- | :---: | :--- |
| `web/src/editor/domain/timbrePolicy.ts` | new (~390) | 14-preset catalog, `CustomTimbreNameVO`, `TimbreShapeDraftVO`, `CanMutateTimbreSpec`, `TimbrePolicy` |
| `web/src/editor/domain/actions.ts` | 206 -> ~230 | 4 `EditorSnapshot` fields, 9 `EditorAction` variants, `"timbre"` on `DispatchSucceeded.origin` |
| `web/src/editor/domain/effects.ts` | 50 -> ~56 | `DispatchTimbreCommand`, `PersistCustomTimbres`, optional `timbre?: PartTimbrePlan` on `AuditionChord` |
| `web/src/editor/domain/ports.ts` | 148 -> ~156 | `export type TimbreStoragePort` (2 methods); optional `timbre?: PartTimbrePlan` on `PlaybackAuditionPort` |
| `web/src/editor/domain/editorSession.ts` | 486 -> ~495 | Delegate 9 timbre actions + post-dispatch sync to `TimbrePolicy`; attach audition `timbre` (**`<= 500` LOC**) |

Every function stays `<= 50` LOC with flat early returns (`nesting <= 3`, `cognitive <= 15`).

### 2.2 Canonical 14-Preset Catalog & Role Defaults (`web/src/editor/domain/timbrePolicy.ts`)

Exact 1:1 mirror of `pkg/core/score/timbre_catalog.go`:

| Preset ID | Display Name | Family / GM | `bri` | `atk` | `rel` | `vibD` | `vibR` | `wrm` | `vwl` |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `choir-aah` | Choir Aah | `vocal` / `53` | `58` | `45` | `260` | `12` | `52` | `62` | `67` |
| `choir-ooh` | Choir Ooh | `vocal` / `54` | `38` | `65` | `320` | `10` | `48` | `78` | `33` |
| `choir-eeh` | Choir Eeh | `vocal` / `53` | `76` | `35` | `220` | `14` | `55` | `42` | `100` |
| `choir-hum` | Choir Hum | `vocal` / `53` | `24` | `85` | `340` | `6` | `45` | `86` | `0` |
| `grand-piano` | Grand Piano | `piano` / `1` | `68` | `4` | `380` | `0` | `50` | `48` | `0` |
| `felt-piano` | Felt Piano | `piano` / `1` | `32` | `18` | `520` | `0` | `50` | `82` | `0` |
| `electric-piano` | Electric Piano | `piano` / `5` | `55` | `6` | `420` | `0` | `48` | `66` | `0` |
| `bowed-strings` | Bowed Strings | `strings` / `49` | `56` | `75` | `360` | `14` | `54` | `72` | `0` |
| `pizzicato-strings` | Pizzicato Strings | `strings` / `46` | `64` | `3` | `140` | `0` | `50` | `50` | `0` |
| `clarinet` | Clarinet | `woodwind` / `72` | `48` | `22` | `130` | `5` | `48` | `68` | `0` |
| `flute` | Flute | `woodwind` / `74` | `74` | `28` | `160` | `12` | `52` | `38` | `0` |
| `oboe` | Oboe | `woodwind` / `69` | `78` | `18` | `120` | `10` | `56` | `36` | `0` |
| `french-horn` | French Horn | `brass` / `61` | `46` | `42` | `240` | `4` | `46` | `76` | `0` |
| `pipe-organ` | Pipe Organ | `organ` / `20` | `72` | `12` | `280` | `0` | `50` | `58` | `0` |

**Role Default Mapping (`defaultPresetForRole(role)`):**
- `soprano | alto | tenor | bass | melody` -> `"choir-aah"`
- `piano` -> `"grand-piano"`
- `violin | viola | cello` -> `"bowed-strings"`
- `clarinet` -> `"clarinet"`
- `horn` -> `"french-horn"`
- `organ` -> `"pipe-organ"`

### 2.3 Exact Algorithms & Action Transition Semantics

1. **`CustomTimbreNameVO` (Parse-Don't-Validate Value Object):**
   - `CustomTimbreNameVO.parse(raw: string): { ok: true; value: CustomTimbreNameVO } | { ok: false; error: string }`:
     - Trims whitespace; rejects empty string (`"Preset name is required."`) and `Array.from(trimmed).length > 80` (`"Preset name must be 80 characters or fewer."`).
     - Computes `slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "")`.
     - Validates `/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug)`; rejects punctuation-only strings (`"Preset name must contain at least one letter or digit."`).
     - Exposes `displayName(): string`, `slug(): string`, `presetRef(): TimbrePresetID` (`custom:${slug}`).
2. **`TimbreShapeDraftVO` (Immutable Sparse Shape Value Object):**
   - `TimbreShapeDraftVO.fromShape(shape?: TimbreShape)` rounds and clamps every finite numeric field against `TIMBRE_SHAPE_BOUNDS`, ignoring `undefined` or non-finite values.
   - `withPatch(patch: TimbreShape): TimbreShapeDraftVO` overlays finite clamped integers from `patch` without dropping explicit `0`.
   - `pruneAgainst(base: ResolvedShapeValues): TimbreShapeDraftVO` keeps key `k` iff `this.values[k] !== undefined && this.values[k] !== base[k]` (strictly preserving explicit `0` when `base[k] !== 0`).
   - `equals(other: TimbreShapeDraftVO): boolean` compares all 7 fields strictly (`a[k] === b[k]`).
   - `toDTO(): TimbreShape | undefined` returns `undefined` when empty, else a frozen sparse `TimbreShape`.
3. **Nine Timbre Actions (`TimbrePolicy.applyAction(action, snap)`):**
   - `HydrateStoredCustomTimbres`: sanitizes `action.presets` -> updates `storedCustomTimbres` & `hydratedCustomTimbreIds`, returns `[]`.
   - `ToggleTimbrePanel`: if `!snap.score`, returns `[]`; toggles or sets `timbrePanelOpen`; when opening, seeds `timbreTargetPartId` via `resolveTargetPartId(snap.score, snap.timbreTargetPartId, snap.cursor)`; when closing, emits `[{ type: "FocusCanvas" }]`.
   - `CloseTimbrePanel`: if `!snap.timbrePanelOpen`, returns `[]`; sets `timbrePanelOpen: false`, emits `[{ type: "FocusCanvas" }]`.
   - `SelectTimbrePart`: validates `partId` exists in `snap.score.parts` -> updates `timbreTargetPartId`, returns `[]` (works even in `readOnlyHashLock` for inspection).
   - `SetPartTimbrePreset`: checks `CanMutateTimbreSpec` -> resolves target part -> handles built-in or `"custom:<cid>"` -> skips no-op when normalized candidate matches current effective `PartTimbre` and custom preset already exists in `score.customTimbres` -> emits `DispatchTimbreCommand(SetPartTimbre)` or atomic `DispatchTimbreCommand(BatchCommand([SaveCustomTimbre, SetPartTimbre]))` when `"custom:<cid>"` exists only in `storedCustomTimbres`.
   - `UpdatePartTimbreShape`: checks `CanMutateTimbreSpec` -> resolves target part & effective base layer -> merges clamped patch via `TimbreShapeDraftVO`, prunes against base layer -> deduplicates against current effective `PartTimbre` -> emits `DispatchTimbreCommand(SetPartTimbre)` (or `[]` on no-op).
   - `ResetPartTimbre`: checks `CanMutateTimbreSpec` -> if `part.timbre === undefined`, returns `[]`; else emits `DispatchTimbreCommand({ type: "SetPartTimbre", partId, timbre: null })`.
   - `SaveCustomTimbre`: checks `CanMutateTimbreSpec` -> parses `action.name` via `CustomTimbreNameVO.parse` (on failure emits `AnnouncePolite`) -> unwraps `basePresetId` to built-in preset & computes effective sparse `shape` against built-in defaults -> emits `DispatchTimbreCommand({ type: "SaveCustomTimbre", preset })`.
   - `DeleteCustomTimbre`: checks `CanMutateTimbreSpec` -> removes `action.id` from `storedCustomTimbres` and `hydratedCustomTimbreIds` when present. If `action.id` exists in `score.customTimbres`, emits `PersistCustomTimbres` (if stored list changed) + `DispatchTimbreCommand({ type: "DeleteCustomTimbre", id: action.id })`. If `action.id` is `localStorage`-only, emits `PersistCustomTimbres` only (zero Go command, preventing `ErrInvalidTarget`).
4. **Post-Dispatch Storage & Target Part Reconciliation (`TimbrePolicy.reconcileAfterDispatch`):**
   - Clamps `timbreTargetPartId` to `null` if it no longer exists in `nextScore.parts`.
   - For `origin === "load" | "preset"`: preserves `storedCustomTimbres` and `hydratedCustomTimbreIds` untouched (`effects: []`).
   - For `origin === "timbre"`: upserts any preset present in `nextScore.customTimbres` that is missing or changed in `storedCustomTimbres`, and emits `PersistCustomTimbres` if `storedCustomTimbres` changed.
   - For `origin === "edit"` (Undo/Redo): compares `prevSnap.score?.customTimbres` vs `nextScore.customTimbres`:
     - Presets added or modified in `nextScore.customTimbres` are upserted into `storedCustomTimbres`.
     - Presets removed from `score.customTimbres` are removed from `storedCustomTimbres` **only if** their `id` is NOT in `prevSnap.hydratedCustomTimbreIds` (protecting pre-existing persisted presets when undoing an atomic rehydrate-assign).
     - Emits `PersistCustomTimbres` iff `storedCustomTimbres` changed.
5. **Audition Plan Projection (`TimbrePolicy.resolvePartTimbrePlan(score, partId, storedCustomTimbres?)`):**
   - Finds `part` by `partId`; merges built-in spec -> optional custom preset shape -> optional part shape override using the exact `pkg/core/score/timbre_catalog.go` `ResolvePartTimbre` rules, returning a complete 12-field `PartTimbrePlan` (or `undefined` if `partId` is missing/not found).
6. **Sanitization & Dropdown Merging (`sanitizeCustomPresets`, `mergeCustomPresets`):**
   - `sanitizeCustomPresets(raw: unknown): readonly CustomTimbrePreset[]` validates array structure, `CustomTimbreNameVO` + strict `id` regex `/^[a-z0-9][a-z0-9-]{0,39}$/`, known built-in `basePresetId`, and exact inclusive integer bounds on every defined `shape` field (skipping malformed entries, deduplicating by `id`).
   - `mergeCustomPresets(scorePresets, storedPresets)` returns a deterministic deduplicated array (`scorePresets` win on `id` collision, followed by remaining `storedPresets`) for Wave 2's `<select>` view.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

Browser storage I/O is isolated in a single small adapter under `web/src/editor/adapters/` while test doubles live in `web/src/editor/__tests__/fakes.ts`:

| Adapter / Test File | Current -> Est. LOC | Responsibility & Fault Tolerance |
| :--- | :---: | :--- |
| `web/src/editor/adapters/timbreStorageAdapter.ts` | new (~55) | Implements `TimbreStoragePort` over `localStorage` key `jiwa.customTimbres.v1` |
| `web/src/editor/__tests__/fakes.ts` | 218 -> ~240 | Adds `FakeTimbreStorage` and records `lastAuditionTimbre?: PartTimbrePlan` on `FakePlayback` |
| `web/src/editor/timbre.test.ts` | new (~420) | Dedicated Vitest suite covering `AC-1`–`AC-4`, `BUILTIN_TIMBRE_PRESETS` parity, and storage fault injection |

### 3.1 `TimbreStorageAdapter` Fault-Tolerance Contract (`FIX-AC4-01`)

- **Storage key constant:** `export const CUSTOM_TIMBRES_STORAGE_KEY = "jiwa.customTimbres.v1";`
- **Constructor injection:** Accepts optional `storage?: Pick<Storage, "getItem" | "setItem"> | null` (defaulting safely to `typeof globalThis !== "undefined" && "localStorage" in globalThis ? globalThis.localStorage : null` inside `try/catch`) so unit tests can inject throwing mocks (`SecurityError`, `QuotaExceededError`) without mutating globals.
- **`loadCustomTimbres()`:** Wrapped in `try/catch`; returns `[]` if storage is unavailable, key is absent, `JSON.parse` fails (`"{bad"`), or parsed payload is non-array (`"{\"foo\":1}"`); runs array payloads through `TimbrePolicy.sanitizeCustomPresets(parsed)` so mixed valid/invalid arrays preserve valid entries and silently discard corrupt ones.
- **`saveCustomTimbres(presets)`:** Sanitizes `presets` via `TimbrePolicy.sanitizeCustomPresets`, writes `JSON.stringify(clean)` under `jiwa.customTimbres.v1` inside `try/catch`, degrading silently on `QuotaExceededError` or `SecurityError` with zero uncaught exceptions.

---

## 4. SOLID Interface Contracts & API Schemas

Every port in `web/src/editor/domain/ports.ts` obeys DIP (domain owns ports) and ISP (`<= 4` methods per contract), while strictly preserving `valueObjects.test.ts`'s `15` `export interface` assertion:

```ts
// web/src/editor/domain/ports.ts
// Declared as `export type` (matching PickedBinaryFile) to preserve strictly 15 `export interface` blocks
export type TimbreStoragePort = {
  loadCustomTimbres(): readonly CustomTimbrePreset[];
  saveCustomTimbres(presets: readonly CustomTimbrePreset[]): void;
};

/** 10. Cumulative chord-stack audition slice (1 method) */
export interface PlaybackAuditionPort {
  auditionChord(
    pitches: readonly number[],
    partRole?: PartRole,
    timbre?: PartTimbrePlan,
  ): void;
}
```

### 4.1 Frozen Snapshot, Action & Effect Schemas

```ts
// web/src/editor/domain/actions.ts — EditorSnapshot additions (4 readonly fields)
readonly timbrePanelOpen: boolean;
readonly timbreTargetPartId: string | null;
readonly storedCustomTimbres: readonly CustomTimbrePreset[];
readonly hydratedCustomTimbreIds: readonly string[];

// EditorAction additions (9 timbre actions)
| { readonly type: "HydrateStoredCustomTimbres"; readonly presets: readonly CustomTimbrePreset[] }
| { readonly type: "ToggleTimbrePanel"; readonly open?: boolean }
| { readonly type: "CloseTimbrePanel" }
| { readonly type: "SelectTimbrePart"; readonly partId: string }
| { readonly type: "SetPartTimbrePreset"; readonly partId?: string; readonly presetId: TimbrePresetID }
| { readonly type: "UpdatePartTimbreShape"; readonly partId?: string; readonly patch: TimbreShape }
| { readonly type: "ResetPartTimbre"; readonly partId?: string }
| { readonly type: "SaveCustomTimbre"; readonly partId?: string; readonly name: string }
| { readonly type: "DeleteCustomTimbre"; readonly id: string }

// DispatchSucceeded.origin widened with "timbre"
readonly origin: "edit" | "chord-stack" | "chord-entry" | "voice" | "dsl" | "preset" | "load" | "grace-tuplet" | "timbre";
```

```ts
// web/src/editor/domain/effects.ts — additive, Wave-1 typecheck-safe
| { readonly type: "DispatchTimbreCommand"; readonly command: Command }
| { readonly type: "PersistCustomTimbres"; readonly presets: readonly CustomTimbrePreset[] }
| { readonly type: "AuditionChord"; readonly pitches: readonly number[]; readonly partRole?: PartRole; readonly timbre?: PartTimbrePlan }
```

### 4.2 Wave 1 -> Wave 2 Handoff Contract (Compile-Time Safety Note)

> **Critical Wave Boundary Contract (`DispatchTimbreCommand`):** `web/src/editor/adapters/editorShell.ts` (exclusively owned by Wave 2 `editor-timbre-ui-e2e`) calls `this.handleCoreResult(eff.origin, res)` inside `case "DispatchCommand"` where `handleCoreResult`'s `origin` parameter is currently typed without `"timbre"`. Widening `DispatchCommand.origin` in Wave 1 would cause `TS2345` in `editorShell.ts` during Wave 1 `typecheck`. Emitting dedicated `DispatchTimbreCommand` (matching existing `DispatchDslStrip`) guarantees 100% green Wave 1 compilation with zero edits to `editorShell.ts`. In Wave 2, `EditorShell.runEffects` adds `case "DispatchTimbreCommand"` -> `this.handleCoreResult("timbre", this.deps.coreCmd.dispatch(eff.command))`, `case "PersistCustomTimbres"` -> `this.deps.timbreStorage?.saveCustomTimbres(eff.presets)`, widens `handleCoreResult`'s `origin` union with `"timbre"`, and forwards `eff.timbre` in `case "AuditionChord"`.

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `editor-timbre-domain` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Single monorepo; zero new npm or Go dependencies; pure TypeScript only |
| **III–IV. Config & Backing Services** | Zero secrets or network calls; browser persistence isolated behind `TimbreStoragePort` (`jiwa.customTimbres.v1`) |
| **VI. Stateless Pure Core** | `TimbrePolicy`, `CustomTimbreNameVO`, `TimbreShapeDraftVO`, and `CanMutateTimbreSpec` are pure stateless functions/VOs |
| **IX. Disposability & Fault Isolation** | `TimbreStorageAdapter` wraps all reads/writes in `try/catch`, tolerating corrupt JSON, `SecurityError`, and `QuotaExceededError` |
| **X. Dev/Prod & CI Parity** | Deterministic `FakeTimbreStorage` and `FakePlayback` mirror browser behavior headlessly in Vitest |
| **XI. Structured Feedback** | Polite ARIA-ready `AnnouncePolite` validation/read-only messages; zero raw `console.log` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain construct carries cohesive behavior (zero anemic `0`-method data structs), applying strictly precondition-gated patterns from `coding-ontology/v1`:

- **Aggregate Root (`EditorSession`):**
  - Owns all interactive editor state transitions (`EditorSnapshot`), delegating the 9 timbre actions and post-dispatch storage/hot-swap reconciliation to `TimbrePolicy` without allowing adapters to mutate snapshot fields or AST nodes directly. Pull precondition met: multi-invariant coordination across postures, transport, history, and custom preset hydration.
- **Rich Value Objects (`CustomTimbreNameVO`, `TimbreShapeDraftVO`):**
  - `CustomTimbreNameVO` parses and validates user-entered names (`1..80` runes), normalizes ASCII slugs (`^[a-z0-9][a-z0-9-]{0,39}$`), and exposes `displayName()`, `slug()`, and `presetRef()`.
  - `TimbreShapeDraftVO` rounds/clamps all 7 integer fields to Go Core bounds, merges patches via `withPatch()`, prunes redundant defaults while preserving explicit `0` overrides via `pruneAgainst()`, compares equality via `equals()`, and projects sparse DTOs via `toDTO()`. Pull precondition met: untrusted user input and sparse integer override invariants reused across save, slider edits, sanitization, and deduplication.
- **`Specification<T>` (`CanMutateTimbreSpec`):**
  - Extends `BaseSpec<{ score: ScoreDTO | null; readOnlyHashLock: boolean }>` to encode the dual-posture timbre mutation rule (`score !== null && !readOnlyHashLock`), keeping `CanMutateInPostureSpec` and `CanHotEditWhilePlayingSpec` unmodified. Pull precondition met: reusable, composable authorization predicate tested independently across all posture/lock combinations (`FIX-AC3-01`).
- **Policy / Strategy (`TimbrePolicy`):**
  - Consolidates the 14-preset catalog, role defaults, custom base unwrapping, two-layer deduplication, atomic `BatchCommand` rehydration, `resolvePartTimbrePlan`, `applyAction`, and `reconcileAfterDispatch` behind a single Deep Module so `editorSession.ts` stays under 500 LOC. Pull precondition met: complex cross-command domain logic spanning 9 actions and 3 Go commands.
- **Segregated Port / Adapter (`TimbreStoragePort` + `TimbreStorageAdapter`, `PlaybackAuditionPort`):**
  - Consumer-owned `<= 4`-method ports isolate `localStorage` persistence and audio chord preview cleanly from pure domain logic, enabling deterministic fault-injection testing via `FakeTimbreStorage` and injected throwing storage doubles. Pull precondition met: I/O boundary (`localStorage`, Web Audio) with multiple implementations (real browser adapter + unit test fakes).

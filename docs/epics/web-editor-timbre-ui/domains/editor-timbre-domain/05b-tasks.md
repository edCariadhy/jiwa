# 05b. Implementation Task DAG — `editor-timbre-domain` (`web-editor-timbre-ui`)

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Bounded Domain:** `editor-timbre-domain` (Sequential Wave 1 — merges onto `main` before Wave 2 `editor-timbre-ui-e2e`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/editor/domain/{timbrePolicy,actions,effects,ports,editorSession}.ts`, `web/src/editor/adapters/timbreStorageAdapter.ts`, `web/src/editor/__tests__/fakes.ts`, `web/src/editor/timbre.test.ts`  
> **Read-Only Dependencies:** Frozen `web/src/contracts/**`, `web/src/playback/core/timbrePresets.ts` (parity verification inside `web/src/editor/timbre.test.ts` only)  
> **Frozen / Forbidden Paths:** `web/src/editor/adapters/{timbrePanelView,chromeHeaderView,commandPaletteView,domFocusAdapter,editorShell}.ts`, `web/src/styles/**`, `web/src/main.ts`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan breaks the Wave 1 editor timbre domain into four dependency-ordered steps with self-contained compile and test oracles at every step. First we build the pure 14-preset policy, immutable value objects, and specification in `timbrePolicy.ts`, then add the resilient `localStorage` storage adapter, two-method `TimbreStoragePort`, and test fakes, and next wire all nine timbre actions, dual-posture hot-swap, zero-reflow guards, and audition timbre resolution into `EditorSession` while keeping `editorSession.ts` under 500 lines. Finally we certify the entire Wave 1 domain against domain purity, interface counts, ontology checks, and the frozen timbre oracle (turning Check 8 green with zero regressions).

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`ETD-01`** | Pure 14-Preset Catalog, Value Objects, `CanMutateTimbreSpec` & `TimbrePolicy` Helpers | `[]` | `AC-1` (`FIX-AC1-01..04`) |
| **`ETD-02`** | `TimbreStoragePort`, `PlaybackAuditionPort`, Resilient `TimbreStorageAdapter` & Fakes | `["ETD-01"]` | `AC-2`, `AC-4` (`FIX-AC2-02`, `FIX-AC4-01`) |
| **`ETD-03`** | Snapshot/Action/Effect Contracts & `EditorSession` Timbre, Hot-Swap & Audition Wiring | `["ETD-02"]` | `AC-2`, `AC-3`, `AC-4` (`FIX-AC2-01..03`, `FIX-AC3-01..03`, `FIX-AC4-02..04`) |
| **`ETD-04`** | Full Wave 1 Certification: Unit Suite, Purity/LOC, `15`-Interface Guard, Ontology & Oracle | `["ETD-03"]` | `AC-1`–`AC-4`, `AC-8`, `AC-10` (Check 8 green) |

---

## 2. Detailed Task Specifications

### `ETD-01` — Pure 14-Preset Catalog, Value Objects, `CanMutateTimbreSpec` & `TimbrePolicy` Helpers
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/timbrePolicy.ts` *(new — pure domain core, strictly `<= 420` LOC, zero DOM/browser/`localStorage` references, zero imports from `../../playback/` or `../adapters/`)*
  - `web/src/editor/timbre.test.ts` *(new — initial unit tests covering `FIX-AC1-01..04` + 1:1 `BUILTIN_TIMBRE_PRESETS` parity + zero `../../playback/` import guard)*
- **Implementation Requirements:**
  - Encode `EDITOR_BUILTIN_TIMBRE_PRESETS` (all 14 presets matching `pkg/core/score/timbre_catalog.go` verbatim: `id`, `displayName`, `instrument`, `midiProgram`, and 7 default integers), `TIMBRE_SHAPE_BOUNDS`, and `defaultPresetForRole(role)`.
  - Implement immutable Value Objects (zero anemic `0`-method structs):
    - `CustomTimbreNameVO` (`parse(raw)` enforcing trimmed `1..80` runes and slug `/^[a-z0-9][a-z0-9-]{0,39}$/`, `displayName()`, `slug()`, `presetRef()`).
    - `TimbreShapeDraftVO` (`fromShape(shape?)`, `withPatch(patch)` rounding/clamping finite integers to Go Core bounds, `pruneAgainst(base)` preserving explicit `0` overrides where `base[k] !== 0`, `equals(other)`, `toDTO()` collapsing `{}` to `undefined`).
  - Implement `CanMutateTimbreSpec` extending `BaseSpec<{ score: ScoreDTO | null; readOnlyHashLock: boolean }>` (leaving `specifications.ts` unmodified).
  - Implement pure `TimbrePolicy` static methods: `lookupBuiltin`, `defaultPresetForRole`, `isBuiltinPresetId`, `extractCustomId`, `resolveTargetPartId`, `resolveEffectiveTimbre`, `resolvePartTimbrePlan`, `sanitizeCustomPresets`, `mergeCustomPresets`, `buildSetPresetCommand`, `buildUpdateShapeCommand`, `buildSaveCustomPreset`, `buildResetCommand`.
  - Keep every function `<= 50` LOC and `nesting <= 3`.
  - Author initial `web/src/editor/timbre.test.ts` verifying:
    - 1:1 parity of all 14 presets and defaults against `BUILTIN_TIMBRE_PRESETS` (`web/src/playback/core/timbrePresets.ts`, imported in test only) and verifying `timbrePolicy.ts` source contains zero `../../playback/` or `localStorage` references.
    - All 7 inclusive integer bounds, float rounding (`84.6 -> 85`, `12.4 -> 12`), and out-of-range clamping (`FIX-AC1-01`).
    - Name trimming, slugging (`"Warm Rehearsal"` -> `"warm-rehearsal"`, `"  Choir  Bright!!  "` -> `"choir-bright"`, `"42 Alto Pad (v2)"` -> `"42-alto-pad-v2"`, 80-char name -> 40-char slug), and rejection of `""`, `"   "`, `"!!!"`, 81-char name (`FIX-AC1-02`).
    - `basePresetId` unwrapping from default `undefined`, built-in preset, and chained `"custom:*"` preset (`FIX-AC1-03`).
    - Base-default pruning, explicit-`0` preservation (`vibratoDepthCents: 0` on `flute`), empty-shape collapse to `undefined`, and duplicate suppression (`FIX-AC1-04`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/timbre.test.ts editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `typecheck`, `timbre.test.ts`, and `domainPurity.test.ts` pass with `timbrePolicy.ts <= 500` LOC and zero forbidden tokens.

---

### `ETD-02` — `TimbreStoragePort`, `PlaybackAuditionPort`, Resilient `TimbreStorageAdapter` & Fakes
- **`deps`:** `["ETD-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/ports.ts` *(modify — keep strictly `15` `export interface` blocks, each `<= 4` methods)*
  - `web/src/editor/adapters/timbreStorageAdapter.ts` *(new — `<= 80` LOC)*
  - `web/src/editor/__tests__/fakes.ts` *(modify — add `FakeTimbreStorage` and `FakePlayback.lastAuditionTimbre`)*
  - `web/src/editor/timbre.test.ts` *(expand — add `FIX-AC4-01` storage round-trip and all 5 fault-injection tests)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/ports.ts`:
    - Add `export type TimbreStoragePort = { loadCustomTimbres(): readonly CustomTimbrePreset[]; saveCustomTimbres(presets: readonly CustomTimbrePreset[]): void; };` (MUST be `export type`, never `export interface`, preserving `valueObjects.test.ts`'s `15`-interface check).
    - Extend `PlaybackAuditionPort.auditionChord` with optional trailing `timbre?: PartTimbrePlan` (stays 1 method; keeps `PlaybackPort` and Wave 2-owned `editorShell.ts` compiling cleanly).
  - In `web/src/editor/adapters/timbreStorageAdapter.ts`:
    - Export `CUSTOM_TIMBRES_STORAGE_KEY = "jiwa.customTimbres.v1"` and `class TimbreStorageAdapter implements TimbreStoragePort`.
    - Accept optional injected `storage?: Pick<Storage, "getItem" | "setItem"> | null` (falling back safely to `globalThis.localStorage` inside `try/catch`).
    - Implement `loadCustomTimbres()` and `saveCustomTimbres(presets)` with `try/catch` fault isolation and `TimbrePolicy.sanitizeCustomPresets` filtering.
  - In `web/src/editor/__tests__/fakes.ts`:
    - Add `export class FakeTimbreStorage implements TimbreStoragePort` recording stored presets and `saveCount`.
    - Update `FakePlayback.auditionChord` to accept optional `timbre?: PartTimbrePlan` and record `public lastAuditionTimbre: PartTimbrePlan | undefined = undefined`.
  - Expand `web/src/editor/timbre.test.ts` with `FIX-AC4-01` tests: valid round-trip under `jiwa.customTimbres.v1`, malformed JSON `"{bad"`, non-array JSON `"{\"foo\":1}"`, mixed valid/invalid entry array, throwing `QuotaExceededError` on `setItem`, and throwing `SecurityError` on `getItem`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/timbre.test.ts editor/domain/__tests__/valueObjects.test.ts editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `typecheck`, `timbre.test.ts`, unmodified `valueObjects.test.ts` (proving strictly `15` `export interface` blocks in `ports.ts`), and `domainPurity.test.ts` all pass.

---

### `ETD-03` — Snapshot/Action/Effect Contracts & `EditorSession` Timbre, Hot-Swap & Audition Wiring
- **`deps`:** `["ETD-02"]`
- **`blast_radius`:**
  - `web/src/editor/domain/actions.ts` *(modify)*
  - `web/src/editor/domain/effects.ts` *(modify)*
  - `web/src/editor/domain/timbrePolicy.ts` *(modify — add `applyAction` and `reconcileAfterDispatch`, keeping `<= 450` LOC)*
  - `web/src/editor/domain/editorSession.ts` *(modify — **strictly `<= 495` LOC**, hard ceiling `<= 500` LOC)*
  - `web/src/editor/timbre.test.ts` *(expand — add `FIX-AC2-01..03`, `FIX-AC3-01..03`, `FIX-AC4-02..04` session transition tests)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/actions.ts`:
    - Add `timbrePanelOpen`, `timbreTargetPartId`, `storedCustomTimbres`, and `hydratedCustomTimbreIds` to `EditorSnapshot`.
    - Add the 9 timbre actions (`HydrateStoredCustomTimbres`, `ToggleTimbrePanel`, `CloseTimbrePanel`, `SelectTimbrePart`, `SetPartTimbrePreset`, `UpdatePartTimbreShape`, `ResetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`) to `EditorAction`.
    - Add `"timbre"` to `DispatchSucceeded["origin"]`.
  - In `web/src/editor/domain/effects.ts`:
    - Add `{ readonly type: "DispatchTimbreCommand"; readonly command: Command }` (keeping `DispatchCommand.origin` unchanged so Wave 2-owned `editorShell.ts:360` compiles cleanly in Wave 1).
    - Add `{ readonly type: "PersistCustomTimbres"; readonly presets: readonly CustomTimbrePreset[] }`.
    - Add optional `readonly timbre?: PartTimbrePlan` to `AuditionChord`.
  - In `web/src/editor/domain/timbrePolicy.ts`:
    - Implement `TimbrePolicy.applyAction(action, snap)` for all 9 actions (enforcing `CanMutateTimbreSpec`, two-layer deduplication, atomic `BatchCommand([SaveCustomTimbre, SetPartTimbre])` rehydration for `localStorage`-only custom presets, and safe `DeleteCustomTimbre` handling for both AST-present and `localStorage`-only presets).
    - Implement `TimbrePolicy.reconcileAfterDispatch(origin, prevSnap, nextScore)` preserving `storedCustomTimbres` on `"load"`/`"preset"`, upserting on `"timbre"`, syncing Undo/Redo on `"edit"` while protecting `hydratedCustomTimbreIds`, and clamping stale `timbreTargetPartId`.
  - In `web/src/editor/domain/editorSession.ts` (**keep `<= 495` LOC**):
    - Initialize the 4 snapshot fields in `EditorSessionFactory.createBooting`.
    - Route all 9 timbre actions in `applyAction` before `handleArrangeAction` via `TimbrePolicy.applyAction(action, next)` (never calling `stopIfPaused`).
    - In `handleDispatchSucceeded`: skip `ChordVoicePolicy.reconcileAfterDispatch` and `CoalescedRenderScore` when `action.origin === "timbre"`; emit `CompileAndHotSwapPlan` whenever `hotEditSpec` passes OR `action.origin === "timbre" && next.transport === "Playing"`; apply `TimbrePolicy.reconcileAfterDispatch` and push its effects.
    - Populate `timbre: TimbrePolicy.resolvePartTimbrePlan(score, partId)` on all 3 `AuditionChord` effect literals (`handleChordOrVoice` and `handleNoteEntry`).
  - Expand `web/src/editor/timbre.test.ts` with tests for:
    - `CanMutateTimbreSpec` full 5-row truth table (`FIX-AC3-01`: `null` score, Arrange unlocked, Rehearse unlocked, Arrange locked, Rehearse locked).
    - Dual-posture live hot-swap (`Arrange` + `Rehearse`), zero `StopPlayback`, zero `CoalescedRenderScore`, zero cursor reset on `origin === "timbre"` (`FIX-AC3-02`).
    - Resolved `PartTimbrePlan` populated on `AuditionChord` effects and recorded by `FakePlayback.lastAuditionTimbre` (`FIX-AC3-03`).
    - Check 11 3-step deduplicated undo count (`flute` + `brightness: 85` x2 + `vibratoDepthCents: 15` x2 = 3 dispatches) (`FIX-AC1-04`).
    - Clean mount hydration (`isDirty === false`, score AST unmutated) (`FIX-AC4-02`).
    - Atomic `BatchCommand([SaveCustomTimbre, SetPartTimbre])` rehydration + undo preserving `hydratedCustomTimbreIds` (`FIX-AC4-03`).
    - Deletion of AST-present preset vs `localStorage`-only preset (0 Go commands) + `"load"`/`"preset"` preservation of `storedCustomTimbres` (`FIX-AC4-04`).
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 500 && \
  test "$(wc -l < web/src/editor/domain/timbrePolicy.ts)" -le 500 && \
  npm --prefix web run typecheck && \
  npm --prefix web run test -- editor/timbre.test.ts editor/domain/__tests__/ editor/__tests__/editorShell.test.ts
  ```
- **`done_when`:** `editorSession.ts <= 500` LOC, `timbrePolicy.ts <= 500` LOC, `typecheck` passes with zero errors, and `timbre.test.ts`, `domainPurity.test.ts`, `valueObjects.test.ts`, `editorSession.test.ts`, and `editorShell.test.ts` all pass.

---

### `ETD-04` — Full Wave 1 Certification: Unit Suite, Purity/LOC, `15`-Interface Guard, Ontology & Oracle
- **`deps`:** `["ETD-03"]`
- **`blast_radius`:**
  - `web/src/editor/timbre.test.ts` *(verify & finalize — add static guard asserting zero `localStorage` tokens in `web/src/editor/domain/*.ts` and zero `../../playback/` imports in `web/src/editor/domain/timbrePolicy.ts`)*
- **Implementation Requirements:**
  - Run full Web typecheck and full Vitest test suite (`npm --prefix web run typecheck && npm --prefix web run test`).
  - Confirm every non-test `.ts` file under `web/src/editor/domain/` is `<= 500` LOC with zero DOM, browser global, or `localStorage` tokens.
  - Run `bizwf ontology check` and confirm `status: ok` with `0` diagnostics.
  - Verify zero diffs on Wave 2-owned files and all frozen/protected paths (`web/src/editor/adapters/timbrePanelView.ts`, `chromeHeaderView.ts`, `commandPaletteView.ts`, `domFocusAdapter.ts`, `editorShell.ts`, `web/src/styles`, `web/src/main.ts`, `web/e2e`, `pkg/core`, `cmd`, `web/src/contracts`, `web/src/playback`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus`, `docs/ontology.cue`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`).
  - Run `./scripts/goal-timbre-oracle.sh` and confirm Check 8 (`check:web-typecheck-and-unit-tests`) now PASSES alongside Checks 1–7 and 9 (`>= 9/12`, `BIZWF_ORACLE_METRIC >= 75.00`) with zero regressions (Checks 10–12 remain expected Wave 2 work).
- **`oracle`:**
  ```bash
  test -f web/src/editor/timbre.test.ts && \
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' web/src/editor/domain/*.ts && \
  ! grep -rn '\blocalStorage\b' web/src/editor/domain/*.ts && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  bizwf ontology check && \
  test -z "$(git diff --name-only -- web/src/editor/adapters/chromeHeaderView.ts web/src/editor/adapters/commandPaletteView.ts web/src/editor/adapters/domFocusAdapter.ts web/src/editor/adapters/editorShell.ts web/src/styles web/src/main.ts web/e2e pkg/core cmd web/src/contracts web/src/playback scripts/goal-timbre-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  ./scripts/goal-timbre-oracle.sh | tee /tmp/timbre-oracle-etd.out && \
  ! grep -q '^\[FAIL\] check:web-typecheck-and-unit-tests:' /tmp/timbre-oracle-etd.out && \
  awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 75.0)}' /tmp/timbre-oracle-etd.out
  ```
- **`done_when`:** Typecheck, entire Vitest suite (`timbre.test.ts`, `domainPurity.test.ts`, `valueObjects.test.ts`, `editorSession.test.ts`, `editorShell.test.ts`, and all playback/engraver suites), LOC & purity checks, `bizwf ontology check`, boundary zero-diff check, and `./scripts/goal-timbre-oracle.sh` (Check 8 passing, `>= 9/12`, `BIZWF_ORACLE_METRIC >= 75.00`, zero regressions) all exit `0`.

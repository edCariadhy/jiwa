# 05a. TRD II — Domain & Essential Complexity Design (`web-editor-ensemble`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Domain:** `web-editor-ensemble` (Wave 3 — `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/editor/**` excl. `rehearsalState.ts` & `ports.ts`, `web/src/main.ts`, `web/e2e/**`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required), Wave 1 (`score-core`, `engraver-mei-playback`) & Wave 2 (`musicxml-playback`) contracts frozen in `04a-trd-i-c4.md` §5.1–§5.3  
> **Classification:** `state_diagram_needed: false` *(inherits `04a` -> `02b` -> `01` -> `false`: part instrument and transposition edits dispatch atomic undoable commands through the existing `EditorSession` `Arrange <-> Rehearse` state machine without adding new postures, substates, focus scopes, or transport lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor` and `web_core_client` import `web_contracts` only; `cmd/jiwa-wasm` compiles pure `pkg/core/**` with zero external deps)  
> **Owner:** `tech-lead-domain` (`web-editor-ensemble`)  
> **Downstream Consumers:** `swe-agent` (`web-editor-ensemble`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-11`, `AC-12`, `AC-13`, `AC-14` (`FIX-AC11-01..02`, `FIX-AC12-01..04`, `FIX-AC13-01..05`, `FIX-AC14-01..02`)

---

## In Three Sentences

Wave 3 completes Final Vertical Slice 6 by wiring Wave 1 (`score-core`, `engraver-mei-playback`) and Wave 2 (`musicxml-playback`) into the browser WASM binary, CLI-WASM parity suite, pure ensemble editor policy, and collision-free on-canvas part controls. Today `web/src/contracts/commands.ts` lacks `SetPartInstrument`, `SetPartTransposition`, and optional `AddPart.transpose`; `editorSession.ts` sits at `479/500` LOC while passing concert keys into `ChordVoicePolicy` and written MIDI into `AuditionChord`; and neither chamber presets (`String Quartet`, `Clarinet + Piano`) nor part instrument/transposition selectors exist in the editor UI. This design mirrors the ensemble command wire contracts, rebuilds cache-busted `jiwa-core.wasm` strictly under `2.5 MB` gzip-9 with byte-identical CLI-WASM parity, extracts pure `ensemblePartPolicy.ts` to keep `editorSession.ts <= 488` LOC while adding written-key chord stacking and sounding audition, appends collision-free presets and `<select>` part controls without touching `KeyIntentPolicy` or `ports.ts`, and locks full-stack verification in `web/e2e/ac26-ensemble-instruments-transposition.spec.ts` and the `100.0` (`16/16`, `8/8`) corpus oracle.

### At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/editor/**` (excl. `rehearsalState.ts` & `ports.ts`), `web/src/main.ts`, `web/e2e/**` |
| **Must Never Touch** | `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,playback,interop,index}.ts`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/{ports,rehearsalState,keyIntentPolicy}.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.{mod,sum}` |
| **New Pure Core Module** | `web/src/editor/domain/ensemblePartPolicy.ts` (`EnsemblePartPolicy`, `EnsemblePartBadgeSpec`, `TranspositionSelectModel`) |
| **Collision-Free UX** | Zero new single-key shortcuts; append 2 presets after `"New: Single Melody"`; append 2 `<select>` controls after `clefSelect` (`button.jiwa-token-chip` indices `0..5` intact); `Cmd+K` actions; Micro-HUD badge only when transposed |
| **Hard Budgets & Ratchets** | `gzip -9 jiwa-core.wasm < 2,621,440 B` (`?v=<sha256>`), `editorSession.ts <= 488` LOC (`<= 500` cap), `ports.ts` untouched (`15` ports, `<= 4` methods), `ChromeHeaderView <= 6` groups (`<= 40px`), `0` new audio samples, `state_diagram_needed: false` |

---

## 1. First-Principles Domain Invariants

Before naming browser DOM elements, `<select>` listeners, or WebAssembly bindings, the `web-editor-ensemble` bounded domain is governed by **eight irreducible domain truths** over its pure reducer transitions:

$$\text{ApplyAction}: \text{EditorSnapshot}_t \times \text{EditorAction} \longrightarrow (\text{EditorSnapshot}_{t+1} \times \text{EditorEffect}^*) \;\cup\; \text{PoliteRejection}$$

$$\text{WrittenKey}: \text{KeySignature}_{\text{concert}} \times \text{PartTransposition} \longrightarrow \text{KeySignature}_{\text{written}} \in [-7..+7]$$

$$\text{SoundingMidi}: \text{Midi}_{\text{written}} \times \text{PartTransposition} \longrightarrow \text{clamp}_{[21..108]}(\text{Midi}_{\text{written}} + \text{Semitones})$$

### 1.1 Irreducible Domain Invariants (`WE-1` – `WE-8`)

1. **`WE-1` — Command-Only Mutation & Exact Go Wire Parity (`AGENTS.md` §1.2, `AC-11`, `AC-12`):**
   - `web/src/editor/` MUST NEVER mutate `PartDTO.role`, `PartDTO.name`, `PartDTO.shortName`, `PartDTO.staves`, or `PartDTO.transpose` in place; every instrument or transposition edit dispatches `SetPartInstrument` or `SetPartTransposition` whose JSON keys match Wave 1 `pkg/core/score/command_ensemble.go` 1:1.
   - `SetPartInstrument` and `SetPartTransposition` MUST live in production TypeScript under `web/src/editor/` (outside `__tests__`), ensuring `pillar:editor-commands` detects all **5/5 Go** and **5/5 Web** command families.
2. **`WE-2` — Exact Integer Written-Key & Sounding-Audition Math (`AC-12`, `FIX-AC12-03`, `FIX-AC13-03`):**
   - `EnsemblePartPolicy.resolveWrittenKeySignature(score, partId, measureIndex)` MUST compute written key signatures using the exact integer lattice formula from Contract A (`FifthsDelta = 7*Chromatic - 12*Diatonic`, `0` for octave-only shifts, canonical least-accidentals fifths when `Diatonic == 0`; `wrapFifths(concert.fifths - fifthsDelta)` wrapped into `[-7..+7]`, zero floats).
   - `ChordVoicePolicy.buildAddChordToneByInterval` and `ChordVoicePolicy.buildAddChordToneByStep` in `EditorSession` MUST receive the active part's **written** key signature (not concert key), so stacking a `+3rd` or pitch step on a Bb Clarinet resolves diatonic accidentals in the written key (`FIX-AC13-03`).
   - Every `AuditionChord` effect emitted from `EditorSession` (same-staff chord interval, chord-mode step, and `ChordStack`) MUST pass **sounding** MIDI pitches shifted by `Semitones = Chromatic + 12*OctaveChange` clamped to `[21..108]`.
3. **`WE-3` — Zero-Normalization & Dynamic Custom Transposition Fidelity (`AC-12`, `FIX-AC12-02`):**
   - Setting transposition to Concert C (`(0, 0, 0)` or `null`) MUST normalize to `transpose: null` on the dispatched `SetPartTransposition` command.
   - `TranspositionSelectModel` MUST map the 6 canonical presets (`Concert C`, `Bb (-2)`, `F (-7)`, `Eb (-9)`, `A (-3)`, `Octave Down (-12)`) losslessly AND synthesize a temporary `Custom (...)` option whenever an imported `.mxl` part carries a non-preset transposition, without overwriting or coercing the part's underlying `PartTranspositionDTO`.
4. **`WE-4` — Zero Global Shortcut Collisions & Selector Index Stability (`AC-12`, `FIX-AC12-01`, `FIX-AC12-02`, `FIX-AC13-05`):**
   - `web/src/editor/domain/keyIntentPolicy.ts` MUST NOT add any new global single-key shortcuts (protecting sacred `A–G`, `Shift+A..G` ban, `Alt+*` ban, and all existing Arrange/Rehearse bindings).
   - `ChromeHeaderView` MUST keep `<= 6` top-level `.jiwa-header-control` groups (`<= 40px` height) and MUST NOT rename `"jiwa ▾"` or `"New: Single Melody"` (protecting live oracle `pillar:mxl-web`).
   - `EmptyPresetView` MUST NOT rename `"New SATB Choir"`, `"New SATB + Piano"`, or `"Single Melody"` (protecting existing E2E specs).
   - `OnCanvasTokenView` MUST append `part-instrument-select` and `part-transposition-select` as `<select class="jiwa-token-chip">` strictly *after* `clefSelect` so `.jiwa-token-bar button.jiwa-token-chip` indices `0..5` (`Title`, `Composer`, `Key`, `Meter`, `Pickup`, `Tempo`) stay 100% invariant, and MUST return keyboard focus to `.jiwa-sheet` immediately after every `<select>` change.
5. **`WE-5` — Zero Concert-C Visual Noise in Micro-HUD (`AC-12`, `FIX-AC12-03`):**
   - `EnsemblePartBadgeSpec.fromPart(part)` MUST return an empty spec (`isEmpty() === true`, `tokens() === []`) whenever `part.transpose` is omitted or zero, guaranteeing byte-identical `.jiwa-micro-hud` text on all Concert C scores while rendering `in Bb (-2)` (or matching canonical/custom label) whenever the active part is transposed.
6. **`WE-6` — Deterministic WASM Payload, Cache-Busting & CLI Parity (`AC-11`, `FIX-AC11-01`, `FIX-AC11-02`):**
   - Rebuilt `web/public/jiwa-core.wasm` MUST stay strictly **`< 2,621,440` bytes (`2.5 MB`) gzip-9** and carry Vite's build-time `?v=<sha256>` cache-busting query parameter (`AGENTS.md` §1.3).
   - Native `jiwa-cli` and browser `jiwa-core.wasm` MUST produce byte-identical `.jiwa.json`, `PlaybackPlan` (humanized & clean), `LintDiagnostic[]`, exported MusicXML, and `JW1` rehearsal hashes across `PresetStringQuartet`, `PresetClarinetPiano`, `SetPartInstrument`, `SetPartTransposition`, `AddPart` with `transpose`, `weber-concertino-clarinet.mxl`, and `mozart-k155-mvt1.mxl`, with `pendingTimeouts() === 0` on dispose.
7. **`WE-7` — Real User-Path Offline E2E & Full `100.0` Oracle Gate (`AGENTS.md` §3, `AC-13`, `AC-14`, `FIX-AC13-01..05`, `FIX-AC14-01..02`):**
   - Playwright `web/e2e/ac26-ensemble-instruments-transposition.spec.ts` MUST exercise real UI controls (Empty Picker, `"jiwa ▾"` dropdown, `?preset=`, on-canvas `<select>` controls, `Cmd+K`, keyboard chord entry, Undo/Redo, real `.mxl` file chooser uploads of `weber-concertino-clarinet.mxl` and `mozart-k155-mvt1.mxl`, and playback), asserting real SVG `g.staff` / `g.note` / `g.keySig` / `g.grpSym` elements with positive bounding boxes and zero console, page, or HTTP `>= 400` errors.
   - `./scripts/goal-corpus-oracle.sh` MUST achieve **`scores=16/16`, `pillars=8/8`, `threshold_ok=True`, `BIZWF_ORACLE_METRIC=100.0`**, and post-deploy `./scripts/goal-verify.sh` on live GitHub Pages MUST pass with zero errors.
8. **`WE-8` — Domain Purity, LOC Ratchets, ISP Freeze & Protected-Path Law (`AC-12`, `AC-14`, `FIX-AC12-04`, `FIX-AC14-02`):**
   - Every file under `web/src/editor/domain/*.ts` MUST remain `<= 500` LOC (`editorSession.ts <= 488` LOC via `ensemblePartPolicy.ts`) with zero DOM/browser/WASM/Verovio/adapter imports and zero duplicate `Rational` classes (`domainPurity.test.ts`).
   - `web/src/editor/domain/ports.ts` (`15` interfaces, `<= 4` methods each) and `web/src/editor/domain/rehearsalState.ts` (owned by Wave 1) MUST remain untouched.
   - Zero new binary audio assets (`.mp3`/`.wav`) under `web/public/`, and zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Switching a part's instrument or transposition dispatches atomic undoable commands (`SetPartInstrument`, `SetPartTransposition`) inside the existing `EditorSession` `Arrange <-> Rehearse` postures, `NoteEntry / Navigate / ChordStack` substates, `Canvas / CommandPalette` focus scopes, and `Stopped / Playing / Paused` transport lifecycle without introducing any new lifecycle states or cross-domain handoff transitions.

---

## 2. Essential Complexity (Pure Domain Core)

All active-part resolution, ensemble command construction, exact integer written-key / sounding-MIDI math, transposition `<select>` view-model resolution, and Micro-HUD badge formatting live in **100% pure TypeScript modules** importing `web/src/contracts` only (zero DOM, browser, WASM, Verovio, or adapter imports):

```text
web/src/contracts/
  commands.ts                     # UPGRADED (~294 LOC): add SetPartInstrument, SetPartTransposition, optional AddPart.transpose

web/src/editor/domain/            # PURE DOMAIN CORE (0 DOM/WASM/Verovio/adapter imports, EVERY file <= 500 LOC)
  ensemblePartPolicy.ts           # NEW (~180 LOC): EnsemblePartAction, EnsemblePartBadgeSpec, TranspositionSelectModel, EnsemblePartPolicy
  actions.ts                      # UPGRADED (~204 LOC): add SetPartInstrument, SetPartTransposition, optional AddPart.transpose
  editorSession.ts                # UPGRADED (~486 LOC, <= 488 < 500): delegate ensemble actions; pass written key & sounding MIDI
  ports.ts                        # UNTOUCHED (148 LOC, 15 interfaces, <= 4 methods each)
  rehearsalState.ts               # UNTOUCHED (Wave 1 engraver-mei-playback exclusive owner — already 12-role compliant)
  keyIntentPolicy.ts              # UNTOUCHED (256 LOC — zero new single-key shortcuts)
  chordVoicePolicy.ts | cursor.ts | repeatVoltaPolicy.ts | expressionPolicy.ts | graceTupletPolicy.ts |
    overlayProjector.ts | selection2d.ts | shadowRhythm.ts | specifications.ts | effects.ts |
    chordStack.ts | durationSelection.ts | hitTestIndex.ts | importFilePolicy.ts  # UNTOUCHED
```

### 2.1 Core Algorithm Designs

#### A. Pure `EnsemblePartPolicy`, `EnsemblePartBadgeSpec` & `TranspositionSelectModel` Deep Module (`web/src/editor/domain/ensemblePartPolicy.ts`, ~180 LOC)

Extracting all ensemble part taxonomy, exact transposition math, command construction, dropdown value-model mapping, and Micro-HUD badge formatting into one pure deep module keeps `editorSession.ts` well below the `500`-LOC ratchet (`~486` LOC) and keeps `domainPurity.test.ts` green.

1. **Canonical Role & Transposition Tables:**
   ```ts
   export const CANONICAL_PART_ROLES: readonly PartRole[] = [
     "soprano", "alto", "tenor", "bass", "piano", "melody",
     "violin", "viola", "cello", "clarinet", "horn", "organ",
   ];

   export interface TranspositionPresetOption {
     readonly id: "concert" | "bb" | "f" | "eb" | "a" | "octave-down";
     readonly label: string;
     readonly badgeLabel: string;
     readonly transpose: PartTranspositionDTO | null;
   }

   export const TRANSPOSITION_PRESETS: readonly TranspositionPresetOption[] = [
     { id: "concert", label: "Concert C (0)", badgeLabel: "", transpose: null },
     { id: "bb", label: "Bb (-2)", badgeLabel: "in Bb (-2)", transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 } },
     { id: "f", label: "F (-7)", badgeLabel: "in F (-7)", transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 } },
     { id: "eb", label: "Eb (-9)", badgeLabel: "in Eb (-9)", transpose: { diatonic: -5, chromatic: -9, octaveChange: 0 } },
     { id: "a", label: "A (-3)", badgeLabel: "in A (-3)", transpose: { diatonic: -2, chromatic: -3, octaveChange: 0 } },
     { id: "octave-down", label: "Octave Down (-12)", badgeLabel: "8vb (-12)", transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 } },
   ];
   ```

2. **Exact Integer Lattice Math (Zero Floats, Matches Contract A):**
   - `isZeroTransposition(tr?: PartTranspositionDTO | null): boolean`: returns `true` iff `!tr` or `(tr.diatonic ?? 0) === 0 && (tr.chromatic ?? 0) === 0 && (tr.octaveChange ?? 0) === 0`.
   - `semitonesOf(tr?: PartTranspositionDTO | null): number`: returns `(tr?.chromatic ?? 0) + 12 * (tr?.octaveChange ?? 0)`.
   - `fifthsDeltaOf(tr?: PartTranspositionDTO | null): number`:
     - Returns `0` if `isZeroTransposition(tr)`.
     - Let `d = tr.diatonic ?? 0`, `c = tr.chromatic ?? 0`.
     - If `d === 0 && c === 0`, return `0` (octave-only shift).
     - If `d !== 0`, return `7 * c - 12 * d`.
     - Otherwise (`d === 0`), return canonical least-accidentals fifths for `((c % 12) + 12) % 12` from `[0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5]`.
   - `wrapFifths(fifths: number): number`: wraps any integer into `[-7..+7]` via `±12` shifts (identical to Go `wrapFifths`).
   - `clampMidi(midi: number): number`: clamps into `[21..108]`.

3. **Immutable Value Object — `EnsemblePartBadgeSpec`:**
   - `static fromPart(part: PartDTO | null | undefined): EnsemblePartBadgeSpec`:
     - If `!part || isZeroTransposition(part.transpose)`, returns empty spec (`badge = null`).
     - Matches against `TRANSPOSITION_PRESETS` by `(diatonic, chromatic, octaveChange)` equality; if matched, uses `preset.badgeLabel` (`"in Bb (-2)"`, `"in F (-7)"`, `"in Eb (-9)"`, `"in A (-3)"`, `"8vb (-12)"`).
     - Otherwise formats `"in Custom (${semi > 0 ? "+" : ""}${semi})"`.
   - Behavioral methods: `isEmpty(): boolean`, `tokens(): readonly string[]`, `format(): string`.

4. **Immutable Value Object — `TranspositionSelectModel`:**
   - `static fromPart(part: PartDTO | null | undefined): TranspositionSelectModel`:
     - Resolves `selectedValue`: `"concert"` when untransposed, matching preset `id` (`"bb"`, `"f"`, `"eb"`, `"a"`, `"octave-down"`) when canonical, or `"custom:<d>:<c>:<o>"` when non-preset.
     - Exposes `customOption(): { readonly value: string; readonly label: string } | null` (`label: "Custom (${semi > 0 ? "+" : ""}${semi})"`) so `OnCanvasTokenView` displays unlisted `.mxl` transpositions without losing data.
   - `static parseOptionValue(value: string): { readonly ok: true; readonly transpose: PartTranspositionDTO | null } | { readonly ok: false }`:
     - Parses `"concert"` -> `null`, canonical preset IDs -> canonical DTO, and `"custom:<d>:<c>:<o>"` -> validated integer triple.

5. **Pure Strategy — `EnsemblePartPolicy`:**
   - `resolveActivePart(score, cursor, selection): PartDTO | null`:
     1. If `!score || score.parts.length === 0`, return `null`.
     2. If `selection?.primaryEventId`, resolve `CursorPosition.findEventById(score, selection.primaryEventId)` and return its owning `PartDTO`.
     3. If `cursor.partId`, return `score.parts.find((p) => p.partId === cursor.partId) ?? null`.
     4. If `cursor.staffId`, return `score.parts.find((p) => p.staves.some((s) => s.staffId === cursor.staffId)) ?? null`.
     5. Fallback: `score.parts[0] ?? null`.
   - `buildCommand(action: EnsemblePartAction, score, cursor, selection): Command | null`:
     - Resolves target part (`action.partId` if provided, else `resolveActivePart(...)`). If `!part`, return `null`.
     - For `SetPartInstrument`: returns `{ type: "SetPartInstrument", partId: part.partId, role: action.role, ...(action.name !== undefined ? { name: action.name } : {}), ...(action.shortName !== undefined ? { shortName: action.shortName } : {}) }`.
     - For `SetPartTransposition`: normalizes zero transposition to `null` and returns `{ type: "SetPartTransposition", partId: part.partId, transpose: normalized }`.
   - `resolveWrittenKeySignature(score, partId, measureIndex = 0): KeySignature`:
     - Scans `score.measureMap[0..min(measureIndex, len-1)]` for the latest defined `keySignature` (default `{ fifths: 0, mode: "major" }`).
     - Applies `wrapFifths(concert.fifths - fifthsDeltaOf(part?.transpose))` while preserving `concert.mode`.
   - `toSoundingMidiPitches(score, partId, writtenMidis): readonly number[]`:
     - Returns `writtenMidis` directly when `shift === 0`; otherwise maps every pitch to `clampMidi(m + shift)`.
   - `rejectionMessage(action: EnsemblePartAction): string`:
     - Returns `"Select a part to change its instrument or transposition."`.

#### B. `EditorSession` Integration & LOC Budget Hygiene (`web/src/editor/domain/editorSession.ts`, ~486 LOC `<= 488 < 500`)
- Add 1 import (`EnsemblePartPolicy`) and 1 compact `case` block (`6` lines) in `handleArrangeAction`:
  ```ts
  case "SetPartInstrument": case "SetPartTransposition": {
    const cmd = score ? EnsemblePartPolicy.buildCommand(action, score, next.cursor, next.selection) : null;
    if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: EnsemblePartPolicy.rejectionMessage(action) }]);
    next = this.stopIfPaused(next, effects);
    return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]);
  }
  ```
- Inline replacements with **0 net added lines** in `handleChordOrVoice` and `handleNoteEntry`:
  - Pass `EnsemblePartPolicy.resolveWrittenKeySignature(score, loc.partId, loc.measureIndex)` into `ChordVoicePolicy.buildAddChordToneByInterval` and `ChordVoicePolicy.buildAddChordToneByStep`.
  - Pass `EnsemblePartPolicy.toSoundingMidiPitches(score, partId, pitches)` into every `AuditionChord` effect (`AddChordInterval`, `RemoveTopChordTone`, same-staff chord-mode step, and `ChordStack`).
- `SetPartInstrument` and `SetPartTransposition` dispatch with existing `origin: "edit"` cleanly: Wave 1 returns `StructureChanged: true`, causing `BridgeHandler.outcomeResponse` to emit `FullScore`, `WasmScoreCoreClient` to replace its cached snapshot, `ChordVoicePolicy.reconcileAfterDispatch` to keep cursor valid (even if Undo collapses a synthesized 2nd piano staff), and `EditorShell` to invalidate `cachedPlan` and re-render Verovio via `CoalescedRenderScore`.
- Keeps `editorSession.ts` at **~486 LOC** (`14` lines under the `500`-LOC ratchet in `domainPurity.test.ts`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All WASM compilation, URL bootstrap parsing, DOM controls, and Playwright harnesses stay strictly outside `web/src/editor/domain/`:

### 3.1 Go WASM Bridge, Rebuild & CLI-WASM Parity (`cmd/jiwa-wasm/`, `web/public/jiwa-core.wasm`, `web/src/core-client/`)
- **`cmd/jiwa-wasm/protocol.go`:** Zero protocol edits required — `BridgeHandler.Dispatch` already routes through `score.UnmarshalCommand` and returns `FullScore` whenever `outcome.Patch.StructureChanged == true`.
- **`cmd/jiwa-wasm/protocol_test.go`:** Add unit tests covering `NewPreset("string-quartet")`, `NewPreset("clarinet-piano")`, `BridgeHandler.Dispatch` for `SetPartInstrument` (1-staff melody -> 2-staff piano + Undo; 2-staff piano -> organ), `SetPartTransposition` (Bb -> Concert C + Undo/Redo), `AddPart` with `transpose`, and `ImportMusicXMLBytes` + `CompilePlayback` on `weber-concertino-clarinet.mxl` (`RoleClarinet` + `Transpose{-1,-2,0}`, concert key `-3`, `0` `WarnTranspositionApplied`, `woodwind` + `piano` instruments) and `mozart-k155-mvt1.mxl` (`[violin, violin, viola, cello]`, `strings` instrument).
- **WASM Rebuild (`web/public/jiwa-core.wasm`):**
  ```bash
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm
  ```
  - Assert `gzip -9 -c web/public/jiwa-core.wasm | wc -c < 2621440` (`2.5 MB`, `FIX-AC11-01`).
  - `web/vite.config.ts` automatically computes `__JIWA_WASM_HASH__` and emits `jiwa-core.wasm?v=<sha256>` in `web/dist/assets/*.js` (`AGENTS.md` §1.3).
- **`web/src/core-client/__tests__/gate2Parity.test.ts`:**
  - Add Slice 6 Fixture #9 replaying `PresetStringQuartet`, `PresetClarinetPiano`, `SetPartInstrument`, `SetPartTransposition`, `AddPart` with `transpose`, `Undo`, and `Redo`, asserting byte-identical CLI <-> WASM `.jiwa.json`, `PlaybackPlan` (humanized & clean), `LintDiagnostic[]`, exported MusicXML, `JW1` rehearsal hash (5-col Concert C and 6-col `tr=-1:-2:0`), and `WasmScoreCoreClient` snapshot parity (`client.getScore()` deep-equals `JSON.parse(client.exportJson())`, `FIX-AC11-02`).
  - Strengthen Test #6 corpus checks on `ensemble/weber-concertino-clarinet.mxl`, `chamber/mozart-k155-mvt1.mxl`, and `chamber/corelli-op3no1-grave.mxl` asserting exact inferred `PartRole`s, `Part.Transpose`, concert key `-3` on Weber, `0` `WarnTranspositionApplied`, 6-family `InstrumentKind` validation through `ValidatedPlaybackPlan.fromDTO`, and `pendingTimeouts() === 0`.

### 3.2 Thin Web UI View & Bootstrap Updates (`web/src/main.ts`, `web/src/editor/adapters/`)
- **`web/src/main.ts`:** Widen `parseConfig()` `?preset=` parser to accept `"string-quartet"` and `"clarinet-piano"` alongside the three legacy presets (`FIX-AC12-01`).
- **`web/src/editor/adapters/chromeHeaderView.ts`:** Append `["New: String Quartet", { type: "SelectPreset", preset: "string-quartet" }]` and `["New: Clarinet + Piano", { type: "SelectPreset", preset: "clarinet-piano" }]` strictly *after* `"New: Single Melody"` inside the `"jiwa ▾"` dropdown menu. Keep `"jiwa ▾"`, `"New: Single Melody"`, and the `6` `.jiwa-header-control` groups (`<= 40px`) untouched (`FIX-AC12-01`, `FIX-AC12-04`).
- **`web/src/editor/adapters/emptyPresetView.ts`:** Append `["New: String Quartet", { type: "SelectPreset", preset: "string-quartet" }]` and `["New: Clarinet + Piano", { type: "SelectPreset", preset: "clarinet-piano" }]` strictly *after* `"Single Melody"` (`FIX-AC12-01`). Keep existing button labels untouched.
- **`web/src/editor/adapters/onCanvasTokenView.ts`:** Append two `<select class="jiwa-token-chip">` controls strictly *after* `clefSelect` (preserving `button.jiwa-token-chip` indices `0..5` verbatim, `FIX-AC12-02`):
  1. `part-instrument-select` (`data-testid="part-instrument-select"`, `aria-label="Active Part Instrument"`): populated from `CANONICAL_PART_ROLES` / `PART_ROLE_LABELS`; dispatches `SetPartInstrument` and calls `this.cb.focusCanvas()`.
  2. `part-transposition-select` (`data-testid="part-transposition-select"`, `aria-label="Active Part Transposition"`): populated from `TRANSPOSITION_PRESETS` plus a dynamic `Custom (...)` option synced from `TranspositionSelectModel.fromPart(activePart)` in `render(snap)`; dispatches `SetPartTransposition` and calls `this.cb.focusCanvas()`.
- **`web/src/editor/adapters/commandPaletteView.ts`:** Append searchable entries for `"New: String Quartet"`, `"New: Clarinet + Piano"`, all 12 `"Set Part Instrument: <Role>"` actions, and all 6 `"Transpose Part: <Preset>"` actions (`FIX-AC12-01`, `FIX-AC13-03`).
- **`web/src/editor/adapters/cursorMicroHudView.ts`:** Resolve active part via `EnsemblePartPolicy.resolveActivePart(...)` and prepend `EnsemblePartBadgeSpec.fromPart(part).tokens()` to the Micro-HUD badge list (`in Bb (-2)` when transposed; `[]` when Concert C, leaving Concert C output byte-identical, `FIX-AC12-03`).
- **`web/src/editor/adapters/editorShell.ts`:** **UNTOUCHED** — existing `"edit"` origin already invalidates `cachedPlan`, updates `ScoreDTO` from `res.fullScore`, triggers `CompileAndHotSwapPlan` if playing, and coalesces Verovio re-render.

### 3.3 Playwright Offline E2E & Full-Stack Oracle (`web/e2e/ac26-ensemble-instruments-transposition.spec.ts`)
- Drives real Chromium interactions with `attachOfflineGuard(page)` covering all five cases in `03c-test-fixtures.md` (`FIX-AC13-01`..`FIX-AC13-05`), asserting positive SVG bounding boxes (`g.staff`, `g.note`, `g.keySig`, `g.grpSym`), exported JSON roles/transposition, Micro-HUD badges, Undo/Redo restoration, `Cmd+K` chord entry in written key, real menu uploads of `weber-concertino-clarinet.mxl` and `mozart-k155-mvt1.mxl` with playback start/stop, header `<= 6` groups, intact `button.jiwa-token-chip` indices `0..5`, and `guard.assertZeroErrors()`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned ISP Ports (`web/src/editor/domain/ports.ts` — Untouched)

All `15` consumer-owned interfaces in `web/src/editor/domain/ports.ts` stay strictly frozen (`<= 4` methods per interface; `DIP`: pure domain owns ports, adapters implement them):

| Port Interface | Methods | ISP Budget | Changes in Slice 6 |
| :--- | :---: | :---: | :--- |
| `CommandDispatcherPort` (`dispatch`, `parseDslAndApply`, `undo`, `redo`) | `4` | `4 / 4` | None (generic `Command` union) |
| `ScoreQueryPort` (`getScore`, `getHistoryMeta`, `lint`, `compilePlayback`) | `4` | `4 / 4` | None |
| `ScorePersistencePort` (`newPreset`, `exportJson`, `loadJson`, `markClean`) | `4` | `4 / 4` | None (accepts widened `EnsemblePreset`) |
| `ScoreInteropPort` (`importMusicXml`, `exportMusicXml`, `encodeRehearsalLink`, `decodeRehearsalLink`) | `4` | `4 / 4` | None |
| `AsyncLifecyclePort` (`init`, `dispose`) | `2` | `2 / 4` | None |
| `ScoreEngraverPort` (`init`, `render`, `dispose`) | `3` | `3 / 4` | None |
| `PlaybackControlPort`, `PlaybackPlanPort`, `PlaybackRehearsePort`, `PlaybackObserverPort` | `4` each | `4 / 4` | None |
| `PlaybackAuditionPort`, `ViewportScrollPort` | `1` each | `1 / 4` | None (`auditionChord` accepts widened 12-role `PartRole`) |
| `SheetOverlayViewPort`, `BrowserFilePort`, `UiInteractionPort` | `4` each | `4 / 4` | None |

### 4.2 Frozen Command Wire Schema (`web/src/contracts/commands.ts`)

Exact 1:1 TypeScript mirror of Wave 1 `pkg/core/score/command_ensemble.go` (importing `PartTranspositionDTO` from `./score` added by Wave 1 `engraver-mei-playback`; `web/src/contracts/index.ts` already re-exports `Command`):

```ts
  | {
      readonly type: "AddPart";
      readonly role: PartRole;
      readonly name: string;
      readonly shortName: string;
      readonly clefs: readonly ClefKind[];
      readonly transpose?: PartTranspositionDTO;
    }
  | {
      readonly type: "SetPartInstrument";
      readonly partId: string;
      readonly role: PartRole;
      readonly name?: string;
      readonly shortName?: string;
    }
  | {
      readonly type: "SetPartTransposition";
      readonly partId: string;
      readonly transpose: PartTranspositionDTO | null;
    }
```

### 4.3 Frozen Editor Action & Control Contract

| User Trigger | `EditorAction` | Dispatched `Command` | Post-Action UX Guarantee |
| :--- | :--- | :--- | :--- |
| Empty Picker / `"jiwa ▾"` / `Cmd+K` / `?preset=` | `SelectPreset("string-quartet" \| "clarinet-piano")` | `newPreset(preset)` | 4 staves (Quartet) / 3 staves (Clarinet+Piano); canvas focused |
| `part-instrument-select` (`<select>`) | `SetPartInstrument({ partId, role })` | `SetPartInstrument` | 1-staff -> `piano` adds bass staff; 1-step Undo; canvas focused |
| `part-transposition-select` (`<select>`) | `SetPartTransposition({ partId, transpose })` | `SetPartTransposition` | Written pitches unchanged; `g.keySig` & Micro-HUD update; canvas focused |
| `Cmd+K` `"Set Part Instrument: ..."` | `SetPartInstrument({ role })` | `SetPartInstrument` (active part) | Polite announcement if no score/part; 1-step Undo |
| `Cmd+K` `"Transpose Part: ..."` | `SetPartTransposition({ transpose })` | `SetPartTransposition` (active part) | Zero normalized to `null`; Concert C hides HUD badge |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `web-editor-ensemble` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new Go or npm dependencies; zero new binary audio samples under `web/public/` |
| **III. Config & IV. Backing Services** | Zero backend servers, secrets, or external CDNs; URL query `?preset=` and env `JIWA_PAGES_URL` configure runtime cleanly |
| **V. Build, Release, Run** | Reproducible `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` + `npm run build` embedding content-hashed `jiwa-core.wasm?v=<sha256>` (`AGENTS.md` §1.3) |
| **VI. Stateless Processes** | `EnsemblePartPolicy`, `EnsemblePartBadgeSpec`, and `TranspositionSelectModel` are 100% pure stateless modules; `EditorSession` holds UI state strictly in immutable `EditorSnapshot` transitions |
| **IX. Disposability** | `EditorShell.dispose()` and `WasmScoreCoreClient.dispose()` cleanly cancel timers, listeners, and Go runtime timeouts (`pendingTimeouts() === 0` in `gate2Parity.test.ts`) |
| **X. Dev/Prod Parity** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile identical `pkg/core/**` source, enforced byte-for-byte in `gate2Parity.test.ts` across ensemble presets, commands, and corpus `.mxl` imports |
| **XI. Logs & 12-Factor Agent** | Zero `console.error`, `pageerror`, or HTTP `>= 400` responses (enforced by `attachOfflineGuard` and `goal-verify.sh`); deterministic `partId`/`eventId`s and typed `DomainError`s |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type in `web-editor-ensemble` encapsulates real domain invariants and behavioral methods (zero anemic `0`-method data structs):

- **Aggregate Root (`EditorSession`):** Enforces posture mutability (`CanMutateInPostureSpec`), paused-transport stop discipline (`RequiresStopBeforeEditSpec`), hot-edit plan recompilation (`CanHotEditWhilePlayingSpec`), written-key chord stacking, sounding MIDI audition, and single-entry `applyAction(action) -> TransitionResult` across `SetPartInstrument` and `SetPartTransposition` while staying `<= 488` LOC.
- **Rich Value Objects (`EnsemblePartBadgeSpec`, `TranspositionSelectModel`):**
  - `EnsemblePartBadgeSpec` (`fromPart`, `isEmpty`, `tokens`, `format`) encapsulates canonical and custom Micro-HUD transposition labels while guaranteeing empty Concert C output (`FIX-AC12-03`).
  - `TranspositionSelectModel` (`fromPart`, `selectedValue`, `customOption`, `parseOptionValue`) encapsulates bidirectional canonical-preset and dynamic custom-transposition mapping for `.mxl` scores without mutating or coercing arbitrary `PartTranspositionDTO` values (`FIX-AC12-02`).
- **Strategy Pattern (`EnsemblePartPolicy`):**
  - `EnsemblePartPolicy` (`resolveActivePart`, `buildCommand`, `resolveWrittenKeySignature`, `toSoundingMidiPitches`, `rejectionMessage`) encapsulates active-part target resolution, zero-transposition normalization, exact integer circle-of-fifths written-key derivation, and `[21..108]` clamped sounding audition shifts.
- **Specification Pattern (`CanMutateInPostureSpec`, `CanHotEditWhilePlayingSpec`, `RequiresStopBeforeEditSpec`):** Composable predicate objects guarding every ensemble command mutation boundary without duplicating posture or transport checks inside view adapters.
- **Adapter / Facade Pattern (`OnCanvasTokenView`, `ChromeHeaderView`, `EmptyPresetView`, `CommandPaletteView`, `CursorMicroHudView`, `EditorShell`, `BridgeHandler`):** Isolate DOM `<select>` controls, menu items, palette filtering, focus restoration, and Go WASM JSON envelopes behind the 15 untouched ISP ports in `ports.ts`.

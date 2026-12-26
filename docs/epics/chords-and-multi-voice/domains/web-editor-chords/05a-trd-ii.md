# 05a. TRD II — Domain & Essential Complexity Design (`web-editor-chords`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Bounded Domain:** `web-editor-chords` (`web_contracts` partial, `web_core_client`, `web_playback`, `web_editor` in `docs/ontology.cue`)  
> **Upstream Gates Verified:** `04a-trd-i-c4.md` (`status: approved`, `approved_by: goal-charter:corpus-mxl-ensemble-support`), `04b-arch-amendment.md` (not required), `03c-test-fixtures.md`, `docs/ontology.cue` (read-only law), `AGENTS.md`  
> **Wave & Dependencies:** Wave 3 — consumes Wave 1 (`score-core`, `engraver-mei`) and Wave 2 (`musicxml-playback`)  
> **State Diagram:** `state_diagram_needed: false` *(extends existing `EditorSession` command reducer with a boolean `chordInputMode` toggle and 4-voice slot navigation; introduces no new multi-stage workflow or approval lifecycle)*

---

## In Three Sentences

Today the web playback validator, cursor model, and editor session reject voices three and four and offer no way to stack or edit same-staff chords. This domain widens the command and playback contracts, rebuilds the shared Go WebAssembly binary under budget, and adds collision-free chord and four-voice editing in pure domain modules. All existing Epic 2 shortcuts, port counts, and file-size limits stay intact while every mutation still routes through typed core commands with atomic Undo.

## At-a-Glance Snapshot

| Dimension | Domain Decision |
| :--- | :--- |
| **Exclusive Write Scope** | `commands.ts`, `playback.ts`, `cmd/jiwa-wasm`, `jiwa-core.wasm`, `core-client`, `playback`, `editor`, `e2e` |
| **Frozen Files Never Edited** | `ports.ts` (15 interfaces), `chromeHeaderView.ts` (6 controls), `docs/ontology.cue`, `engraver/**` |
| **Pure Core Extraction** | New `chordVoicePolicy.ts` (~180 LOC) keeps `editorSession.ts` well below the 500-LOC cap |
| **Collision-Free UX** | `Q` chord mode, `Shift+Digit2..8` interval stack, `Shift+Backspace` pop, `V`/`Shift+V` voices |
| **WASM & Playback Gate** | `gzip -9 jiwa-core.wasm < 2.5 MB` with `?v=<sha256>`, `voiceSlot` `0..3`, live chord hot-swap |
| **Linked QA Oracles** | `AC-11`, `AC-12`, `AC-13`, `AC-14` (`F-11*`–`F-14*`, mutants `M-11`, `M-19`, `M-20`) |

---

## Worked Domain Example (Same-Staff Chord + 4-Voice Flow)

Arranger "Budi" opens a single-melody 4/4 bar and builds a C-major triad above a three-voice piano texture:

1. **Enter chord mode:** Budi presses `Q`, setting `chordInputMode = true` while keeping the cursor on beat 1 rest (`Micro-HUD` shows `Chord Entry (Q)`).
2. **Place root and stack triad:** Pressing `C` dispatches `PutEvent` with origin `"chord-entry"` so the caret stays anchored on `C4`. Pressing `Shift+3` and `Shift+5` dispatches `AddChordTone` for `E4` and `G4`, auditioning `[60, 64, 67]` via `AuditionChord`.
3. **Pop tone and undo:** Pressing `Shift+Backspace` dispatches `RemoveChordTone` for top pitch `G4`, and pressing it again downgrades `[C4, E4]` back to single note `C4`. Pressing `Cmd+Z` restores the full triad in one atomic step.
4. **Add and manage four voices:** Pressing `Shift+V` three times dispatches `AddVoice` up to slot `3` (`V4/4` in the HUD). Pressing `V` cycles `V1/4` through `V4/4`, and running `Remove Active Voice (V2–V4)` from `Cmd+K` removes `V2` and reconciles the caret to `V1`.
5. **Hot-swap during playback:** Editing a chord while playing compiles a new `PlaybackPlan` with four-voice slots `0..3` and triggers `HotSwapReconciler`, keeping unchanged sustaining tones ringing while starting only newly added pitches.

---

## 1. First-Principles Domain Invariants

Every state mutation in `web-editor-chords` follows the deterministic pure transition function `State_t × Action -> (State_{t+1}, Effects)` with zero direct AST mutation. All musical mutations serialize as typed `Command` values dispatched across `CommandDispatcherPort` to `pkg/core`.

### Irreducible Domain Truths (`INV-WEC-1` – `INV-WEC-8`)

| ID | Invariant Statement | Boundary Enforcement |
| :--- | :--- | :--- |
| **INV-WEC-1** | Voice slot domain is strictly integer `0..3` (`VoiceSlot`) across playback, cursor, and selection | `validatePlaybackPlanDTO`, `CursorPosition`, `Selection2D` |
| **INV-WEC-2** | Same-staff chord tones stay strictly ascending in MIDI `[21..108]` with zero enharmonic duplicates | `ChordPitchStack` pre-check + `pkg/core` validation |
| **INV-WEC-3** | `Q` chord mode and `X` SATB `ChordStack` are mutually exclusive; `Esc`, `Q`, `ArrowRight`, or posture switch exits `Q` | `EditorSession` transition guards |
| **INV-WEC-4** | `A–G` stays sacred in Arrange; `Alt+*` is globally rejected; `Shift+A..G` is never bound in Arrange | `KeyIntentPolicy.resolve` + `keyIntentPolicy.test.ts` |
| **INV-WEC-5** | `Shift+Digit2..8` matches physical `ev.code` first so US `#` and UK `£` shift-symbols behave identically | `KeyIntentPolicy.resolveArrange` |
| **INV-WEC-6** | Primary voice slot `0` (`V1`) is never removable; removing `V2–V4` always reconciles cursor to a valid voice | `ChordVoicePolicy.buildRemoveActiveVoiceCommand` |
| **INV-WEC-7** | Partially-tied chords are active attacks (not tied continuations); fully-tied chords match every MIDI pitch | `CursorPosition.findTiedContinuationIds` |
| **INV-WEC-8** | Live chord hot-swap keeps sustaining tones whose `(partId, staffId, voiceSlot, midiPitch, remainingDur)` match | `HotSwapReconciler.reconcile` |

### Pure Transition Contract (`EditorSnapshot × EditorAction`)

- **`ToggleSameStaffChordMode` (`Q`):** Allowed only in Arrange (`CanMutateInPostureSpec`). Flips `chordInputMode`, clears `chordStack`, enters `NoteEntry`, anchors cursor on selected event if coming from `Navigate`, and emits `RenderOverlay`.
- **`EnterPitch` while `chordInputMode === true`:** If cursor is on a rest or ghost-end, dispatches `PutEvent` (or `AppendMeasureAndPutEvent`) with `origin: "chord-entry"` so `DispatchSucceeded` holds the cursor at the root offset. If cursor is on a pitched event, computes the nearest ascending key-diatonic pitch via `ChordPitchStack` and dispatches `AddChordTone` (`origin: "chord-entry"`) plus `AuditionChord`.
- **`AddChordInterval` (`Shift+Digit2..8`):** Resolves the target pitched event (selection, cursor slot, last entered, or previous event), computes the key-diatonic interval above top pitch via `ChordPitchStack`, and dispatches `AddChordTone` (`origin: "chord-entry"`) plus `AuditionChord`.
- **`RemoveTopChordTone` (`Shift+Backspace` / `Shift+Delete` without Cmd/Ctrl):** Requires a `ChordEventDTO` target (`CanPopChordToneSpec`); dispatches `RemoveChordTone` for the top pitch (`origin: "chord-entry"`). Leaves `KindNote` and `KindRest` untouched with a polite status announcement.
- **`CycleVoiceSlot` (`V`) and `SwitchVoiceSlot` (`Cmd+K`):** Cycles `(voiceSlot + 1) % measure.voices.length` across existing `V1..VN` (or jumps to explicit slot `0..3`), announcing a polite hint when only one voice exists or the target slot is absent.
- **`AddVoice` (`Shift+V`) and `RemoveActiveVoice` (`Cmd+K`):** Enforces `CanAddVoiceSpec` (`voices.length < 4`) and `CanRemoveVoiceSpec` (`voiceSlot > 0`), dispatching `AddVoice` or `RemoveVoice` with `origin: "voice"` and reconciling the cursor onto the created or fallback voice on `DispatchSucceeded`.
- **Exit and Undo hygiene:** `CancelOrNavigate` (`Esc`), `MoveSelection` (`ArrowLeft`/`ArrowRight`), `TogglePosture`, `Load`, and `Preset` always clear `chordInputMode = false`. Any `DispatchSucceeded` (including `Undo`/`Redo`) reconciles cursor voice bounds via `ChordVoicePolicy.reconcileCursorAfterVoiceMutation`.

---

## 2. Essential Complexity (Pure Domain Core)

Pure domain logic has zero DOM, Web Audio, WASM, Verovio, or adapter imports and must pass both `web/src/editor/domain/__tests__/domainPurity.test.ts` and `web/src/playback/core/__tests__/purity.test.ts` (including the hard `<= 500` LOC cap per file).

### Pure Editor Domain (`web/src/editor/domain/`)

- **`chordVoicePolicy.ts` (NEW, ~180 LOC):** Houses the immutable `ChordPitchStack` Value Object and `ChordVoicePolicy` Strategy. Owns MIDI conversion, circle-of-fifths key-diatonic accidental lookup, ascending pitch stacking, `AddChordTone` / `RemoveChordTone` / `SetChordPitches` / `PutChord` / `AddVoice` / `RemoveVoice` builders, multi-pitch chord tie batching, and post-mutation cursor reconciliation.
- **`cursor.ts` (Updated):** Replaces all `0 | 1` types with `VoiceSlot`, fixes the `vSlotIdx === 1 ? 1 : 0` collapse bug in `flattenEvents` so voices `0..3` preserve exact slots, updates `toggleVoiceSlot` to modulo `measure.voices.length`, adds `switchToVoiceSlot`, and updates `findTiedContinuationIds` for partial chord ties.
- **`selection2d.ts` and `shadowRhythm.ts` (Updated):** Widen `voiceSlot` to `VoiceSlot`. Update `buildTransposeBatch`, `buildDeleteBatch`, and Soprano shadow-rhythm detection to treat both `"note"` and `"chord"` as pitched events while keeping `resolveVocalSliceInfo` strictly single-note `"note"`.
- **`keyIntentPolicy.ts`, `actions.ts`, `effects.ts`, `specifications.ts`, `editorSession.ts` (Updated):** Add `chordInputMode`, six new `EditorAction` variants, `"chord-entry"` / `"voice"` dispatch origins, `CanAddVoiceSpec`, `CanRemoveVoiceSpec`, and `CanPopChordToneSpec`. Delegate all chord/voice math to `ChordVoicePolicy` so `editorSession.ts` stays below `480` LOC.

### Pure Playback Core (`web/src/playback/core/`)

- **`planValidation.ts` (Updated):** Replaces `ev.voiceSlot !== 0 && ev.voiceSlot !== 1` with integer range validation `0..3` (`ErrInvalidPlaybackPlan` on `-1`, `4`, floats, or `NaN`), while continuing to allow simultaneous `TimedEvent`s sharing `eventId` and `startSec`.
- **`hotSwap.ts` (Updated):** Widens `ScheduledVoiceRecord.voiceSlot` to `VoiceSlot`. Preserves existing per-pitch reconciliation so adding or removing one tone in a sustaining chord only fades removed tones and schedules added tones.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser APIs, WASM marshaling, DOM views, and E2E harnesses remain isolated in adapters outside pure domain directories.

### Editor & Header Adapters (`web/src/editor/adapters/`)

- **`cursorMicroHudView.ts`:** Remains text-only `role="status"`. Displays `V2/4` when `measure.voices.length > 1` (keeping `V1` on single-voice bars), `Chord Entry (Q)` when `chordInputMode` is active, and `Select (chord · N)` when a chord of `N` tones is selected.
- **`commandPaletteView.ts` and `shortcutModalView.ts`:** Expose palette actions for same-staff chord mode, `+3rd`/`+5th`/`+Octave` tone stacking, `Remove Top Chord Tone`, `Add Voice to Staff (up to 4)`, `Remove Active Voice (V2–V4)`, and `Switch to Voice 1..4`, plus matching legend rows.
- **`editorShell.ts`:** Propagates `"chord-entry"` and `"voice"` dispatch origins through `handleCoreResult` so `EditorSession` applies chord-anchor and voice-slot cursor rules cleanly.
- **`chromeHeaderView.ts` (Untouched):** Keeps the exact `36px` header height and `<= 6` top-level controls (`AC-12`).

### WASM Bridge, Core Client & Playback Ports (`cmd/jiwa-wasm/`, `web/src/core-client/`, `web/src/playback/`)

- **`cmd/jiwa-wasm/` and `web/public/jiwa-core.wasm`:** Recompile `jiwa-core.wasm` (`GOOS=js GOARCH=wasm`, `-ldflags="-s -w"`) bundling Wave 1 and Wave 2 Go core updates; verify `gzip -9 < 2,621,440 B`. `protocol.go` routes commands dynamically through `score.UnmarshalCommand`, so only `protocol_test.go` adds chord and 4-voice verification tests.
- **`web/src/core-client/`:** `vite.config.ts` computes `__JIWA_WASM_HASH__` from `public/jiwa-core.wasm` SHA-256 and `wasmLoader.ts` appends `?v=<sha256>`. Verify `ImmutableDeltaScoreCache` applies `ChordEventDTO`, 4-voice measures, and `TieSpanDTO.tiePitch` deltas byte-identically to `exportJson()`, and extend `gate2Parity.test.ts` with chord/4-voice and Joplin/Weber `.mxl` parity.
- **`web/src/playback/ports.ts`:** Widen `ScheduledNoteCommand.voiceSlot` to `VoiceSlot`; zero new port methods needed since `PlaybackAuditionPort.auditionChord` already supports up to 8 simultaneous pitches with RMS gain scaling.

---

## 4. SOLID Interface Contracts & API Schemas

### ISP & DIP Compliance (`ports.ts` Frozen)

- **Zero changes to `web/src/editor/domain/ports.ts`:** All **15** consumer-owned interfaces remain intact, each with `<= 4` methods, verified by static source inspection in `web/src/editor/domain/__tests__/valueObjects.test.ts`.
- **Playback port stability:** Every interface in `web/src/playback/ports.ts` remains `<= 4` methods (`ScheduledNoteCommand` is a widened command DTO, not a new method).
- **Ontology boundary compliance (`docs/ontology.cue`):** `web_editor`, `web_playback`, and `web_core_client` import strictly from `web_contracts` (`web/src/contracts`), never across sibling web domains.

### Frozen Wave 3 Contract Deltas

#### `web/src/contracts/commands.ts`

```ts
import type { VoiceSlot, Pitch, Fraction } from "./score";

// AddSpanPayload widens tie & slur voiceSlot to VoiceSlot and adds tiePitch?: Pitch on tie
export type TieAddSpanPayload = {
  readonly kind: "tie";
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly startEventId: string;
  readonly endEventId: string;
  readonly tiePitch?: Pitch;
};

// New Command union variants mirroring pkg/core/score/command_chord.go
export type ChordCommand =
  | {
      readonly type: "AddChordTone";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly pitch: Pitch;
    }
  | {
      readonly type: "RemoveChordTone";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly pitch: Pitch;
    }
  | {
      readonly type: "SetChordPitches";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly pitches: readonly Pitch[];
    }
  | {
      readonly type: "PutChord";
      readonly partId?: string;
      readonly staffId?: string;
      readonly measureId: string;
      readonly voiceId: string;
      readonly offset: Fraction;
      readonly duration: Fraction;
      readonly pitches: readonly Pitch[];
      readonly autoTie?: boolean;
    };
```

#### `web/src/contracts/playback.ts`

```ts
import type { Fraction, PartRole, VoiceSlot } from "./score";

// TimedEvent widens voiceSlot from 0 | 1 to VoiceSlot (0 | 1 | 2 | 3)
export interface TimedEvent {
  readonly eventId: string;
  readonly tiedEventIds?: readonly string[];
  readonly partId: string;
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly measureId: string;
  readonly instrument: InstrumentKind;
  readonly startBeat: Fraction;
  readonly durationBeat: Fraction;
  readonly startSec: number;
  readonly durationSec: number;
  readonly timingOffsetUs: number;
  readonly midiPitch: number;
  readonly velocity: number;
  readonly endVelocity: number;
}
```

#### `web/src/editor/domain/actions.ts` (Additive Snapshot & Action Delta)

```ts
// Added to EditorSnapshot:
// readonly chordInputMode: boolean;

// Added to EditorAction union:
export type ChordVoiceEditorAction =
  | { readonly type: "ToggleSameStaffChordMode" }
  | { readonly type: "AddChordInterval"; readonly interval: 2 | 3 | 4 | 5 | 6 | 7 | 8 }
  | { readonly type: "RemoveTopChordTone" }
  | { readonly type: "AddVoice" }
  | { readonly type: "RemoveActiveVoice" }
  | { readonly type: "SwitchVoiceSlot"; readonly voiceSlot: VoiceSlot };
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Dimension | Domain Enforcement in `web-editor-chords` |
| :--- | :--- |
| **Build, Release, Run (V)** | `vite.config.ts` embeds SHA-256 `?v=<sha256>` on `jiwa-core.wasm` and `wasm_exec.js` at build time to prevent CDN skew |
| **Stateless Processes (VI)** | `ChordVoicePolicy`, `KeyIntentPolicy`, `validatePlaybackPlanDTO`, and `HotSwapReconciler` hold zero mutable global state |
| **Disposability (IX)** | `EditorShell.dispose()` and `BrowserWasmLoader.dispose()` release listeners, timers, and Go runtime timeouts cleanly (`pendingTimeouts === 0`) |
| **Dev / Prod Parity (X)** | `gate2Parity.test.ts` proves byte-identical outputs between native `jiwa-cli` and browser `jiwa-core.wasm` on chord/4-voice and `.mxl` inputs |
| **Logs & Agent Diagnostics (XI)** | Structured `DomainError`, `MusicXMLWarning`, `aria-live` announcements, and `window.__jiwaMetrics`; zero silent catches |

---

## 6. Domain Design Patterns & Behavioral Richness

All selected patterns satisfy `coding-ontology/v1` Pull Preconditions and prevent anemic `0`-method structs or procedural branch soup inside `EditorSession`.

- **Aggregate Root (`EditorSession`):** Enforces posture read-only guards, mutual exclusion between `Q` same-staff chord mode and `X` SATB chord stack, paused-transport stop rules, and cursor voice-slot consistency across every `DispatchSucceeded` and `Undo`/`Redo` transition.
- **Value Object (`ChordPitchStack`, `CursorPosition`, `Selection2D`):** Immutable domain objects carrying real musical invariants and behavior (`resolveNextPitchAbove`, `resolveDiatonicIntervalAbove`, `withAppendedMidi`, `toggleVoiceSlot`, `switchToVoiceSlot`, `findTiedContinuationIds`, `buildTransposeBatch`, `buildDeleteBatch`). Zero anemic data bags.
- **Strategy / Policy (`ChordVoicePolicy`, `KeyIntentPolicy`, `HotSwapReconciler`):** Encapsulate key-diatonic interval math, collision-free 4-scope key resolution (`ev.code` Digit matching), command construction, and beat-boundary polyphonic audio reconciliation behind cohesive pure modules, keeping `editorSession.ts` well below `500` LOC.
- **Specification (`CanAddVoiceSpec`, `CanRemoveVoiceSpec`, `CanPopChordToneSpec` extending `BaseSpec<T>`):** Composable declarative business rules governing voice cap (`< 4`), primary voice protection (`voiceSlot > 0`), and chord-tone pop eligibility (`pitches.length >= 2`).
- **Command (`AddChordTone`, `RemoveChordTone`, `SetChordPitches`, `PutChord`, `AddVoice`, `RemoveVoice`):** Typed immutable command envelopes ensuring 100% of chord and voice mutations execute atomically inside `pkg/core` with deterministic 1-step Undo/Redo.

# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: false` *(pure single-step reducer `(Score, Command) -> (Score, Patch) | DomainError` extending existing AST & command dispatch; zero new multi-stage lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `note` allows `["measure"]`, `score` allows `["measure", "note"]`, `lint` and `dsl` allow `["measure", "note", "score"]`; all `pure: true`, `INV-RATIONAL-BEATS-*`, `INV-*-PURE`)  
> **Exclusive Write Scope:** `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. First-Principles Domain Invariants

Before referencing JSON codecs, rehearsal URLs, CLI/WASM bridges, or UI controllers, `score-core` is governed by **eight irreducible domain truths** across a pure, copy-on-write state reducer:

$$\text{Apply}: \text{Score}_t \times \text{Command} \longrightarrow (\text{Score}_{t+1} \times \text{Patch} \times \text{AffectedMeasureIDs} \times \text{CreatedID}) \;\cup\; \text{DomainError}$$

$$\text{Undo/Redo}: \text{Patch.ApplyReverse}(\text{Score}_{t+1}) \equiv \text{Score}_t \quad\land\quad \text{Patch.ApplyForward}(\text{Score}_t) \equiv \text{Score}_{t+1}$$

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time ($\mathbb{Q}$, Zero Floats — `INV-RATIONAL-BEATS-{NOTE,SCORE,LINT,DSL}`):**
   - Every event duration, voice offset, measure capacity, and tie contiguity check (`startSlot.endBeat.Equal(endSlot.onsetBeat)`) uses canonical reduced `measure.Fraction`. Zero `float32` or `float64` identifiers may appear in any non-test file under `pkg/core/{note,score,lint,dsl}/`.
2. **Disjoint Event Kind Sum Type (`KindRest | KindNote | KindChord`):**
   - Every `note.Event` satisfies strictly one of three mutually exclusive structural states:
     - `KindRest`: `Pitch == nil`, `len(Pitches) == 0`, `len(Lyrics) == 0`.
     - `KindNote`: `Pitch != nil`, `Pitch.Validate() == nil`, `len(Pitches) == 0`.
     - `KindChord`: `Pitch == nil`, `len(Pitches) >= 2`, every `p.Validate() == nil`, and **strictly ascending sounding MIDI** ($\forall i \in [1, n): \text{Pitches}[i-1].\text{MIDI}() < \text{Pitches}[i].\text{MIDI}()$). Enharmonic MIDI duplicates (e.g., `C#4` + `Db4`, both MIDI 61) are structurally forbidden.
   - Single-note `.jiwa.json` v1/v2 documents and `#s=1.` rehearsal links remain **100% byte-compatible** (`"pitches"` and `"tiePitch"` omitted whenever empty/`nil`).
3. **Staff Polyphony Cap (`MaxVoicesPerStaff = 4`, Local Slots `0..3`):**
   - Every `score.Measure` holds $1 \le |\text{Voices}| \le \text{MaxVoicesPerStaff}$ (`4`), each voice summing exactly to `Score.EffectiveCapacity(measureIdx)`.
   - Every `SpanTie` and `SpanSlur` carries `VoiceSlot` in `[0, MaxVoicesPerStaff)` (`0..3`). Primary voice `0` is permanently protected from deletion (`RemoveVoiceCommand` rejects `vIdx == 0` with `ErrInvalidTarget`).
   - Deleting any non-primary voice `vIdx` in `1..3` shifts surviving voices `v > vIdx` down by `1` in that measure, decrements `VoiceSlot` on same-measure spans whose `VoiceSlot > vIdx`, prunes deleted-voice spans and broken cross-bar spans via `reconcileSpans()`, and emits `Patch.SpansChanged = true` with deep-cloned `BeforeSpans`/`AfterSpans`.
4. **Pitch-Resolved Partial Chord Ties (`Span.TiePitch` & `Span.ResolveTieMIDI`):**
   - `TiePitch` is optional (`*note.Pitch`, omitted in JSON when `nil`) and valid **only** on `SpanTie`; any non-nil `TiePitch` on `SpanSlur`, `SpanDynamic`, or `SpanHairpin` is rejected with `ErrInvalidSpan`.
   - Tie pitch resolution follows a single canonical rule across validation, reconciliation, linting, MusicXML, and playback:
     - Both `StartEvent` and `EndEvent` must satisfy `IsPitched()`, belong to the same `(StaffID, VoiceSlot)`, and be beat-contiguous (`start.endBeat == end.onsetBeat`).
     - If `TiePitch != nil`: valid iff `TiePitch.Validate() == nil` and both endpoints satisfy `ContainsMIDI(TiePitch.MIDI())`.
     - If `TiePitch == nil`: valid for `KindNote -> KindNote` (equal MIDI) and `KindNote <-> KindChord` (chord contains the note's MIDI); `KindChord -> KindChord` with `TiePitch == nil` is ambiguous and rejected with `ErrInvalidSpan`.
   - Tie branching uniqueness is keyed by `(EventID, MIDI)` — never `EventID` alone — allowing multiple distinct-MIDI ties between two chords while rejecting two outgoing or two incoming ties on the same `(EventID, MIDI)`.
   - `SpanSlur` endpoints widen from `IsNote()` to `IsPitched()` so slurs attach to both single notes and chords.
5. **Two-Pass Partially-Tied Lyrics Rule & Atomic Undo Capture:**
   - Lyrics are permitted on any pitched event (`KindNote` or `KindChord`) **except** fully-tied continuation events where **every** pitch in `ev.AllPitches()` has an incoming `SpanTie`. Partially-tied chords (at least one newly attacked pitch) retain lyrics cleanly.
   - Both `SpanIntegritySpec` and `reconcileSpans()` evaluate incoming ties in **Pass 1** before checking/stripping lyrics in **Pass 2**, guaranteeing order-independence regardless of `Score.Spans` ordering.
   - Whenever `reconcileSpans()` strips lyrics from an event, it clones the owning `Measure` before mutating `ev.Lyrics = nil` (preventing aliasing of the pre-command `Score`) and records that `(partIdx, staffIdx, measureIdx)` in `Patch.Touched` so 1-step Undo restores stripped lyrics byte-identically.
6. **Value-Based Deep Isolation (Zero Pointer/Slice Aliasing):**
   - `Event.Clone()` deep-copies `Pitch`, `Pitches`, and `Lyrics`.
   - `Span.Clone()` deep-copies `TiePitch`, and `Span.Equal(other Span)` compares `TiePitch` by value. `Score.Clone()`, `cloneSpans()`, and `spansEqual()` exclusively use `Span.Clone()` and `Span.Equal()` so Copy-on-Write transitions, `BatchCommand` diffs, and Undo/Redo patches never alias mutable state or miss `TiePitch` mutations.
7. **Identity Preservation Across Note $\leftrightarrow$ Chord Transitions:**
   - Upgrading `KindNote -> KindChord` (`AddChordToneCommand`, `SetChordPitchesCommand`) preserves `EventID`, `Duration`, and `Lyrics`, and materializes `TiePitch = &origPitch` on any legacy `TiePitch == nil` `SpanTie` touching that `EventID` (when `origPitch.MIDI()` remains present) so existing ties stay valid and unwind back to `TiePitch == nil` in 1 Undo step.
   - Downgrading a 2-note `KindChord -> KindNote` (`RemoveChordToneCommand`, 1-pitch `SetChordPitchesCommand`) preserves `EventID`, `Duration`, and `Lyrics`, letting `reconcileSpans()` prune ties on removed pitches.
8. **Stdlib-Only Purity & Protected-Path Law (`INV-*-PURE`, `docs/ontology.cue`):**
   - All four packages import Go 1.27 stdlib + ontology-permitted internal domains only; `TestStaticCorePurity` and `bizwf ontology check` stay green with zero edits to `docs/ontology.cue` or any frozen/forbidden path.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Every mutation in `score-core` executes the existing single-step atomic reducer (`Validate -> Guard -> CoW -> reconcileSpans + Validate -> Patch`) without introducing any multi-stage workflow or stateful lifecycle machine.

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core/{note,score,lint,dsl}`)

### 2.1 File Layout & LOC Discipline (`coding-ontology/v1` `<= 500` LOC)

| File | Action | Responsibility | Est. LOC |
| :--- | :---: | :--- | :---: |
| `pkg/core/note/pitch.go` | Modify | `Pitch.Compare`, `NormalizeChordPitches` (ascending unique MIDI) | ~345 |
| `pkg/core/note/event.go` | Modify | `KindChord`, `Pitches`, `NewChord`, `IsChord`/`IsPitched`/`AllPitches`/`ContainsMIDI`/`TopPitch`/`BottomPitch`/`WithPitches`/`AddPitch`/`RemovePitch`/`EqualPitches`, deep `Clone()`, widened `WithLyrics()` | ~310 |
| `pkg/core/note/voice.go` | Modify | `HasNotesPast` -> `IsPitched()`, `LastNoteBefore` -> `TopPitch()` | ~190 |
| `pkg/core/score/part.go` | Modify | Export `MaxVoicesPerStaff = 4`, lift `Measure.Validate` cap `2 -> 4` | ~240 |
| `pkg/core/score/span.go` | Modify | `Span.TiePitch`, `MarshalJSON`, `Clone`, `Equal`, `ResolveTieMIDI`, `Score.TiedIncomingMIDIs`, updated `TiedContinuationIDs`, two-pass `reconcileSpans` returning stripped measure refs | ~460 |
| `pkg/core/score/validate.go` | Modify | Two-pass `SpanIntegritySpec` using `ResolveTieMIDI`, `(eventID, midi)` tie keys, `IsPitched()` slurs, fully-tied-only lyrics rejection | ~345 |
| `pkg/core/score/score.go` | Modify | `Score.Clone()` calls `cloneSpans(s.Spans)` instead of shallow `copy` | ~302 |
| `pkg/core/score/delta.go` | Modify | `cloneSpans` calls `Span.Clone()`; `spansEqual` calls `Span.Equal()` | ~355 |
| `pkg/core/score/command.go` | Modify | Register 4 `Cmd*` chord constants + `commandDecoders`; lift `AppendMeasureAndPutEventCommand.VoiceSlot` to `0..3` | ~440 |
| `pkg/core/score/command_v2.go` | Modify | Wire 4 chord commands in `applyWithoutReconcile`; merge `reconcileSpans()` stripped-lyric measures into `Patch.Touched` | ~435 |
| `pkg/core/score/command_chord.go` | **New** | `AddChordToneCommand`, `RemoveChordToneCommand`, `SetChordPitchesCommand`, `PutChordCommand` structs + `Validate()` | ~135 |
| `pkg/core/score/apply_chord.go` | **New** | `applyAddChordTone`, `applyRemoveChordTone`, `applySetChordPitches`, `applyPutChord`, `applyPutChordAutoTie`, `materializeLegacyTies`, `provisionVoiceSlot` | ~250 |
| `pkg/core/score/apply_event.go` | Modify | `collectSurvivingNotes` -> `IsPitched()`, `applyPutEventAutoTie` uses `provisionVoiceSlot`, `applyTransposeEvent` supports chords + rejects clamping MIDI collision | ~460 |
| `pkg/core/score/apply_structure.go` | Modify | `applyAddVoice` cap `4`; `applyRemoveVoice` (`1..3`) with same-measure shifted-voice `VoiceSlot` decrement & cross-bar pruning; `applyAddSpan` uses `c.Span.Clone()` | ~250 |
| `pkg/core/score/apply_helpers.go` | Modify | `measureEqual` compares `Event` pitches via `ea.EqualPitches(eb)` | ~215 |
| `pkg/core/score/apply_voicing.go` | Verify/Guard | Keep SATB voicing transform skipping `KindChord` safely (`ev.IsNote() && ev.Pitch != nil`) | ~330 |
| `pkg/core/score/jw1.go` | Modify | Encode/decode `c:<p1>,<p2>:dur[:lyrics]` chords and optional 7th tab `<tiePitch>` on `S\ttie` | ~435 |
| `pkg/core/lint/lint.go` | Modify | `(eventID, midi)` tie maps via `Span.ResolveTieMIDI`, tessitura across `AllPitches()`, voice-leading via `TopPitch()`/`BottomPitch()` | ~410 |
| `pkg/core/dsl/lyric.go` | Modify | `parseLyricStrip` targets `ev.IsPitched() && !tieStops[ev.EventID]` | ~220 |

### 2.2 Detailed Core Algorithms & Edge Cases

#### A. Pure Chord Pitch Normalization & Event Transitions (`pkg/core/note/`)
- **`Pitch.Compare(other Pitch) int`:** Orders by `p.MIDI() - other.MIDI()`; breaks enharmonic ties deterministically by `p.DiatonicPosition() - other.DiatonicPosition()`, then `p.Alter - other.Alter`.
- **`NormalizeChordPitches(pitches []Pitch) ([]Pitch, error)`:**
  - Rejects `len(pitches) == 0` with `ErrInvalidEvent`.
  - Validates every element via `p.Validate()`, copies into a fresh slice, sorts with `Pitch.Compare`, and rejects adjacent equal MIDI (`sorted[i-1].MIDI() == sorted[i].MIDI()`) with `ErrInvalidEvent`. Never mutates caller's slice.
- **`Event.AddPitch(p Pitch) (Event, bool, error)`:**
  - Guard: `!e.IsPitched()` -> `ErrInvalidTarget`; `p.Validate()` -> error.
  - Scan `e.AllPitches()`:
    - Exact match `ex == p` -> return `(e, false, nil)` (idempotent no-op).
    - Same MIDI different spelling `ex.MIDI() == p.MIDI()` -> return `ErrInvalidTarget` (enharmonic collision, `F-02N1`, kills `M-03`).
  - Append `p` and delegate to `e.WithPitches(...)` -> sorted `KindChord` preserving `EventID`, `Duration`, `Lyrics`.
- **`Event.RemovePitch(p Pitch) (Event, error)`:**
  - Guard: `!e.IsChord()` -> `ErrInvalidTarget` (rejects `KindNote` and `KindRest`, `F-02N3`).
  - Find exact match `ex == p` in `e.Pitches`; if absent -> `ErrInvalidTarget`.
  - Delegate remaining pitches to `e.WithPitches(...)`: if `len == 1`, cleanly downgrades to `KindNote{Pitch: &rem[0], Pitches: nil}` preserving `EventID`, `Duration`, `Lyrics` (`F-02B`, kills `M-04`).
- **`Voice.HasNotesPast` & `Voice.LastNoteBefore`:**
  - `HasNotesPast` checks `ev.IsPitched() && end.Cmp(limit) > 0` so `SetTimeSignatureCommand` / `SetPickupDurationCommand` never silently truncate chords.
  - `LastNoteBefore` reads `p, ok := ev.TopPitch()` so nearest-octave resolution works smoothly after chords.

#### B. Partial Chord Ties, `ResolveTieMIDI` & Two-Pass Reconciliation (`pkg/core/score/span.go`, `validate.go`)
- **`(sp Span) ResolveTieMIDI(startEv, endEv note.Event) (int, error)`:**
  - Guard `sp.Kind == SpanTie` and `startEv.IsPitched() && endEv.IsPitched()`.
  - If `sp.TiePitch != nil`:
    - Validate `sp.TiePitch.Validate()`.
    - Require `startEv.ContainsMIDI(midi) && endEv.ContainsMIDI(midi)`; return `midi, nil`.
  - If `sp.TiePitch == nil`:
    - `KindNote -> KindNote`: require `startEv.Pitch.MIDI() == endEv.Pitch.MIDI()`; return `midi, nil`.
    - `KindNote -> KindChord`: require `endEv.ContainsMIDI(startEv.Pitch.MIDI())`; return `midi, nil`.
    - `KindChord -> KindNote`: require `startEv.ContainsMIDI(endEv.Pitch.MIDI())`; return `midi, nil`.
    - `KindChord -> KindChord`: return `ErrInvalidSpan` (ambiguous untyped chord-to-chord tie, `F-04N2`).
- **`Span.Validate()`:**
  - If `sp.Kind != SpanTie && sp.TiePitch != nil` -> `ErrInvalidSpan` (`F-04N1`, kills `M-08`).
  - If `sp.TiePitch != nil`: validate `sp.TiePitch.Validate()`.
  - For `SpanTie`, `SpanSlur`: require `sp.VoiceSlot >= 0 && sp.VoiceSlot < MaxVoicesPerStaff` (`0..3`).
- **Two-Pass Validation & Reconciliation (`tieMIDIKey{eventID NodeID, midi int}`):**
  - **Pass 1:** Iterate `s.Spans` in order. For `SpanTie`, resolve `midi, err := sp.ResolveTieMIDI(startSlot.event, endSlot.event)`, check contiguity and `tieOut[tieMIDIKey{sp.StartEventID, midi}] || tieIn[tieMIDIKey{sp.EndEventID, midi}]`, record `tieInByEvent[sp.EndEventID][midi] = true`. For `SpanSlur`, check `startSlot.event.IsPitched() && endSlot.event.IsPitched()`.
  - **Pass 2 (order-independent lyrics rule):** For every `eventID, tiedMIDIs := range tieInByEvent`, test `isFullyTied(slot.event, tiedMIDIs)` (true iff every `p` in `slot.event.AllPitches()` has `tiedMIDIs[p.MIDI()] == true`).
    - In `SpanIntegritySpec`: if `isFullyTied && len(slot.event.Lyrics) > 0` -> return `ErrInvalidSpan` (`F-04N4`).
    - In `reconcileSpans()`: if `isFullyTied && len(slot.event.Lyrics) > 0`, **clone** `s.Parts[slot.partIdx].Staves[slot.staffIdx].Measures[slot.measureIdx]` into a fresh `Measure` before setting `ev.Lyrics = nil`, and return a deduplicated list of `strippedMeasureRef{partIdx, staffIdx, measureIdx}` to `Score.Apply()`.
  - **`Score.Apply()` Patch Merge:** When `reconcileSpans()` returns non-empty `strippedRefs`, merge each `(pIdx, sIdx, mIdx)` into `patch.Touched` (updating `AfterMeasure` if already touched, or appending a new `StaffMeasureDeltaEntry` with `BeforeMeasure: s.Parts[pIdx].Staves[sIdx].Measures[mIdx].Clone()` and `AfterMeasure: next.Parts[pIdx].Staves[sIdx].Measures[mIdx].Clone()`), and append `MeasureID` to `affected`. This eliminates shallow-clone mutation bugs on `s` and guarantees 1-step Undo restores stripped lyrics byte-identically (`F-04N4`, kills `M-10`).
- **Public Query Helpers on `*Score`:**
  - `TiedIncomingMIDIs() map[string]map[int]bool`: resolves every valid `SpanTie` via `ResolveTieMIDI` and maps `endEventID -> set of tied MIDI integers` (consumed by `score`, `lint`, Wave 2 `playback`, and Wave 2 `musicxml`).
  - `TiedContinuationIDs() map[string]bool`: returns ONLY `EventID`s where `isFullyTied(ev, tiedMIDIs)` is true (used by `applySetEventLyrics`, `applyVoicingTransform`, and `dsl.parseLyricStrip`).

#### C. Typed `*Chord*Command` Family & `AutoTie` Voice Provisioning (`command_chord.go`, `apply_chord.go`, `apply_event.go`)
- **`materializeLegacyTies(next *Score, eventID NodeID, origPitch note.Pitch, remaining note.Event)`:**
  - Called whenever `AddChordToneCommand` or `SetChordPitchesCommand` upgrades `KindNote -> KindChord`.
  - If `remaining.ContainsMIDI(origPitch.MIDI())`, iterates `next.Spans` (already cloned by `cloneScoreShallow` using deep `Span.Clone()`) and sets `p := origPitch; next.Spans[i].TiePitch = &p` on every `SpanTie` with `TiePitch == nil` and `(StartEventID == eventID || EndEventID == eventID)`.
  - `Score.Apply()` detects `!spansEqual(beforeSpans, next.Spans)`, populating `Patch.SpansChanged = true`, `BeforeSpans` (`TiePitch == nil`), and `AfterSpans` (`TiePitch == &origPitch`) so Undo restores the exact pre-upgrade state (`F-02A`).
- **`provisionVoiceSlot(next *Score, pIdx, sIdx, mIdx, vIdx int)`:**
  - Shared by `applyPutEventAutoTie` (fixing the latent `Voices[vIdx]` index panic when spilling a voice `1..3` note across barlines) and `applyPutChordAutoTie`.
  - Appends rest-filled `note.Voice`s with minted `PrefixVoice` IDs while `len(m.Voices) <= vIdx`.
  - When `mIdx` is an existing bar (not newly appended), `BeforeMeasure` is captured **before** provisioning so Undo removes the auto-provisioned voices cleanly (`F-02D`).
- **`applyPutChordAutoTie`:**
  - Splits `c.Duration` across consecutive measures starting at `(mIdx, c.Offset)` (appending synchronized measures as needed and calling `provisionVoiceSlot`).
  - At every segment boundary `prevSegID -> segID`, emits `len(normPitches)` `SpanTie` spans in ascending MIDI order, each carrying a distinct `&pCopy` in `TiePitch` (`F-02D`).
- **`applyTransposeEvent` (`apply_event.go`):**
  - Widens from `locateNoteEvent` to `locatePitchedEvent`.
  - On `KindNote`: unchanged behavior.
  - On `KindChord`: transposes every pitch (`p.TransposeOctaves(c.Octaves).TransposeDiatonic(c.DiatonicSteps, key)`), checks if every pitch equals its original (no-op if unchanged), then validates uniqueness via `note.NormalizeChordPitches(transposed)` — if clamping at `MinMIDIPitch`/`MaxMIDIPitch` causes two tones to collide onto the same MIDI, returns `ErrOutOfRange` without mutating state (`F-02N4`, kills `M-05`).

#### D. 4-Voice Cap Lift & `RemoveVoiceCommand` Slot Remapping (`apply_structure.go`)
- **`applyAddVoice`:** Guard lifted from `len(origM.Voices) >= 2` to `len(origM.Voices) >= MaxVoicesPerStaff` (`4`, `F-03A`, `F-03N1`, kills `M-06`).
- **`applyRemoveVoice`:**
  1. Locate `pIdx, sIdx, mIdx` and find `vIdx` matching `c.VoiceID` in `origM.Voices`. If not found -> `ErrInvalidTarget`.
  2. If `vIdx == 0` -> return `ErrInvalidTarget` ("cannot remove primary voice 0", `F-03N2`).
  3. Build `afterM` deleting index `vIdx` (`append(voices[:vIdx], voices[vIdx+1:]...)`).
  4. Build `inMeasure := make(map[NodeID]bool)` containing every `EventID` across `origM.Voices`.
  5. Remap `next.Spans` on `c.StaffID` for `SpanTie` and `SpanSlur`:
     - If `sp.VoiceSlot > vIdx && inMeasure[sp.StartEventID] && inMeasure[sp.EndEventID]`: decrement `sp.VoiceSlot--` (same-measure shifted voice, `F-03B`, kills `M-07`).
     - If one endpoint is in `origM` and the other is in a different measure (broken cross-bar span on `VoiceSlot > vIdx`), leave `sp.VoiceSlot` unchanged so `reconcileSpans()` detects `startSlot.voiceSlot != endSlot.voiceSlot` and prunes it cleanly (`F-03B`).
     - Deleted-voice spans (`sp.VoiceSlot == vIdx`) and dynamics/hairpins anchored to deleted events are pruned cleanly by `reconcileSpans()`.
  6. `Score.Apply()` sets `Patch.SpansChanged = true` with `BeforeSpans`/`AfterSpans` whenever spans were remapped or pruned, guaranteeing 1-step Undo restores exact voice order and `VoiceSlot`s (`F-03B`, `F-03C`).

#### E. Compact `jw1` Links, Chord-Safe `lint` & `dsl` (`jw1.go`, `lint.go`, `lyric.go`)
- **`jw1.go`:**
  - Serialize `KindChord` as `c:<p1>,<p2>,...:<num>/<den>[:<lyrics>]` (e.g., `c:C4,E4,G4:1/4:1:s:Hal`); `KindNote` and `KindRest` formats stay byte-identical.
  - Serialize `SpanTie` with `TiePitch != nil` as 7 tab-separated columns `S\ttie\t<sSeq>\t<vSlot>\t<e1>\t<e2>\t<compactPitch>`; when `TiePitch == nil`, emit the exact legacy 6 columns.
  - Parse `c:...` via `decodeCompactPitch` + `note.NewChord` and accept 6-or-7 column `S\ttie` lines (rejecting 7th column on `S\tslur`).
- **`pkg/core/lint/lint.go`:**
  - Build `eventMIDIKey{eventID string, midi int}` tie maps via `sp.ResolveTieMIDI(startEv, endEv)` (using an event lookup map by `EventID`).
  - **Tessitura & strain spans:** Iterate every pitch `p` in `ev.AllPitches()` with `!tiePrev[eventMIDIKey{ev.EventID, p.MIDI()}]`, coalescing tied duration along `tieNext[eventMIDIKey{curID, midi}]` so every chord pitch is checked for `TESSITURA_HIGH`/`TESSITURA_LOW`/`TESSITURA_STRAIN` (`F-04N5`).
  - **Voice-leading grid:** Build one `voiceLeadSpan{topMIDI, bottomMIDI}` per pitched event using `ev.TopPitch()` and `ev.BottomPitch()` (identical to `ev.Pitch.MIDI()` for `KindNote`; never dereferences nil `ev.Pitch` on `KindChord`). Check crossing as `u.bottomMIDI < l.topMIDI` and parallels on outer voice intervals `(u.topMIDI, l.bottomMIDI)`.
- **`pkg/core/dsl/lyric.go`:**
  - Replace `ev.IsNote() && !tieStops[ev.EventID]` with `ev.IsPitched() && !tieStops[ev.EventID]` so lyric strips flow onto chords and partially-tied chords while skipping fully-tied continuations.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`score-core` contains **zero** infrastructure, I/O, CLI, WASM, DOM, network, or persistence code. All accidental complexity lives strictly outside `score-core`'s write boundary:

- **Downstream Core Consumers (Wave 2 — `musicxml-playback`):** `pkg/core/musicxml` and `pkg/core/playback` consume `note.KindChord`, `Event.AllPitches()`, `MaxVoicesPerStaff`, `Span.TiePitch`, `Span.ResolveTieMIDI`, and `Score.TiedIncomingMIDIs()` purely via exported Go types and methods.
- **Native CLI & Browser WASM Bridges (Wave 2 / Wave 3):** `cmd/jiwa-cli` and `cmd/jiwa-wasm` dispatch JSON commands generically through `score.UnmarshalCommand` and `Score.Apply` / `Session.Apply`; adding the four `*Chord*Command` decoders in `pkg/core/score/command.go` automatically makes them available over CLI/WASM without `score-core` touching `cmd/**`.
- **Web Engraver & Web Editor (Wave 1 / Wave 3):** Mirror the frozen JSON wire contracts in TypeScript under `web/src/contracts/**`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: All `<= 2` Methods `<= 4`)

No existing interface gains new methods; all interfaces remain strictly within ISP (`<= 4` methods) and owned by the pure domain packages (`DIP`):

| Package | Interface | Methods | ISP Budget |
| :--- | :--- | :--- | :---: |
| `pkg/core/note` | `RestDecompositionStrategy` | `Supports`, `Decompose` | `2 / 4` |
| `pkg/core/score` | `Command` | `CommandType`, `Validate` | `2 / 4` |
| `pkg/core/score` | `Specification[T]` | `IsSatisfiedBy` | `1 / 4` |
| `pkg/core/score` | `ScoreCodec` | `EncodeScore`, `DecodeScore` | `2 / 4` |
| `pkg/core/score` | `LinkCodec` | `Encode`, `Decode` | `2 / 4` |
| `pkg/core/score` | `VoicingTransformStrategy` | `Kind`, `Transform` | `2 / 4` |
| `pkg/core/lint` | `Linter` | `Analyze` | `1 / 4` |
| `pkg/core/dsl` | `Parser` | `Parse` | `1 / 4` |

### 4.2 Frozen Go & JSON Wire Schemas

```go
// pkg/core/note/event.go
const (
    KindNote  EventKind = "note"
    KindChord EventKind = "chord"
    KindRest  EventKind = "rest"
)

type Event struct {
    EventID  string           `json:"eventId"`
    Kind     EventKind        `json:"kind"`
    Duration measure.Fraction `json:"duration"`
    Pitch    *Pitch           `json:"pitch,omitempty"`
    Pitches  []Pitch          `json:"pitches,omitempty"`
    Lyrics   []Lyric          `json:"lyrics,omitempty"`
}

// pkg/core/score/part.go & span.go
const MaxVoicesPerStaff = 4

type Span struct {
    SpanID       NodeID           `json:"spanId"`
    Kind         SpanKind         `json:"kind"`
    StaffID      NodeID           `json:"staffId"`
    VoiceSlot    int              `json:"voiceSlot"`
    StartEventID NodeID           `json:"startEventId"`
    EndEventID   NodeID           `json:"endEventId,omitempty"`
    TiePitch     *note.Pitch      `json:"tiePitch,omitempty"`
    Level        DynamicLevel     `json:"level,omitempty"`
    Direction    HairpinDirection `json:"direction,omitempty"`
}

// pkg/core/score/command_chord.go
const (
    CmdAddChordTone    CommandKind = "AddChordTone"
    CmdRemoveChordTone CommandKind = "RemoveChordTone"
    CmdSetChordPitches CommandKind = "SetChordPitches"
    CmdPutChord        CommandKind = "PutChord"
)

type AddChordToneCommand struct {
    MeasureID NodeID     `json:"measureId"`
    VoiceID   NodeID     `json:"voiceId"`
    EventID   NodeID     `json:"eventId"`
    Pitch     note.Pitch `json:"pitch"`
}

type RemoveChordToneCommand struct {
    MeasureID NodeID     `json:"measureId"`
    VoiceID   NodeID     `json:"voiceId"`
    EventID   NodeID     `json:"eventId"`
    Pitch     note.Pitch `json:"pitch"`
}

type SetChordPitchesCommand struct {
    MeasureID NodeID       `json:"measureId"`
    VoiceID   NodeID       `json:"voiceId"`
    EventID   NodeID       `json:"eventId"`
    Pitches   []note.Pitch `json:"pitches"`
}

type PutChordCommand struct {
    PartID    NodeID           `json:"partId,omitempty"`
    StaffID   NodeID           `json:"staffId,omitempty"`
    MeasureID NodeID           `json:"measureId"`
    VoiceID   NodeID           `json:"voiceId"`
    Offset    measure.Fraction `json:"offset"`
    Duration  measure.Fraction `json:"duration"`
    Pitches   []note.Pitch     `json:"pitches"`
    AutoTie   bool             `json:"autoTie,omitempty"`
}
```

### 4.3 Frozen Error Mapping Table

| Failure Condition | Returned `DomainErrorCode` |
| :--- | :--- |
| Invalid/empty/unsorted/duplicate-MIDI `KindChord` in `Event.Validate()` or `SetChordPitches`/`PutChord` | `ErrInvalidScore` (or `ErrOutOfRange` for invalid pitch bounds) |
| Enharmonic MIDI collision (`C#4` + `Db4`) on `AddChordToneCommand` | `ErrInvalidTarget` |
| `RemoveChordToneCommand` on `KindNote`/`KindRest` or absent pitch | `ErrInvalidTarget` |
| `TransposeEventCommand` clamping two chord pitches to identical MIDI | `ErrOutOfRange` |
| `PutChordCommand` overflow with `AutoTie: false` (or `Offset >= capacity`) | `ErrBarOverflow` (with `BarOverflowDetails`) |
| `AddVoiceCommand` when `len(Voices) == 4` or `RemoveVoiceCommand` on primary voice `0` | `ErrInvalidTarget` |
| Non-nil `TiePitch` on non-tie span, ambiguous `Chord -> Chord` tie with `TiePitch == nil`, same-MIDI branching tie, or lyrics on fully-tied chord | `ErrInvalidSpan` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `score-core` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; 100% Go 1.27 stdlib only (`INV-CORE-PURE`, `INV-LINT-PURE`, `INV-DSL-PURE`); frozen `go.mod` |
| **III. Config & IV. Backing Services** | Zero env vars, flags, databases, or network sockets; all inputs passed explicitly as Go values |
| **VI. Stateless Processes** | Every reducer transition (`Score.Apply`), validator (`Score.Validate`), codec (`EncodeJSON`/`DecodeJSON`/`RehearsalLinkCodec`), `ChoralLinter.Analyze`, and `DslParser.Parse` is strictly pure and referentially transparent |
| **X. Dev/Prod Parity** | Identical Go source compiles to native CLI (`linux/darwin`) and browser WASM (`GOOS=js GOARCH=wasm`) with byte-identical JSON and deterministic `NodeID`s |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes; structured typed `*DomainError` and `lint.Diagnostic` values anchored to deterministic `eventId`/`voiceId`/`spanId` cross explicit command/query ports |

---

## 6. Domain Design Patterns & Behavioral Richness

All core domain types are behaviorally rich (verified automatically by `TestStaticCorePurity` requiring `>= 1` receiver method per core type; zero anemic `0`-method structs):

- **Aggregate Root (`score.Score`):** Enforces all cross-entity invariants (monotonic `NextID`, synchronized `MeasureMap`, 4-voice bar capacities, span integrity, and atomic `Patch` emission) through the single `Score.Apply(cmd Command)` mutation boundary; external callers never mutate `Score.Parts`, `Voices`, `Events`, or `Spans` directly.
- **Rich Value Objects (`note.Pitch`, `note.Event`, `score.Span`):** Immutable-by-convention value objects owning their own invariants and transitions (`Pitch.Compare`, `Event.Validate`, `Event.AddPitch`, `Event.RemovePitch`, `Event.WithPitches`, `Event.Clone`, `Span.Validate`, `Span.Clone`, `Span.Equal`, `Span.ResolveTieMIDI`) — applying "parse, don't validate" at domain boundaries so invalid chords or aliased `TiePitch` pointers cannot exist.
- **Specification Pattern (`score.Specification[*Score]`):** Composable `CompositeSpec` (`HeaderSpec`, `UniqueIDSpec`, `MultistaffCapacitySpec`, two-pass `SpanIntegritySpec`) isolates structural, ID, 4-voice capacity, and partial-chord-tie validation into single-responsibility predicates (`<= 1` method).
- **Command Pattern (`score.Command` + `*Chord*Command`):** `AddChordToneCommand`, `RemoveChordToneCommand`, `SetChordPitchesCommand`, `PutChordCommand`, and `RemoveVoiceCommand` encapsulate validated intent (`CommandType()`, `Validate()`) and yield invertible `Patch` values guaranteeing byte-identical 1-step Undo/Redo.
- **Factory Pattern (`note.NewChord`, `note.NormalizeChordPitches`):** Centralizes chord sorting, pitch bounds validation, and strict ascending-MIDI deduplication in one pure constructor rather than duplicating sort/check loops across commands and parsers.
- **`coding-ontology/v1` Craft Budgets:** Every modified and new file stays strictly `< 500` LOC (`command_chord.go` and `apply_chord.go` split cleanly out of `command.go` and `apply_event.go`), functions stay `<= 50` LOC with flat early-return guard clauses (`nesting <= 3`), and every Go interface obeys `ISP <= 4` methods.

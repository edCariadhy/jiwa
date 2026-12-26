# 05b. Implementation Task DAG — `score-core` (`chords-and-multi-voice`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures / Mutants |
| :--- | :--- | :--- | :--- |
| **`SC-01`** | Pure `note` Chord Value Model, Normalization & Voice Queries | `[]` | `AC-1` (`F-01A`, `F-01B`, `F-01N1`–`F-01N5`; `M-01`, `M-02`) |
| **`SC-02`** | 4-Voice Cap, Partial Chord-Tie `Span` Model, Value-Equality & Two-Pass Reconciliation | `["SC-01"]` | `AC-3`, `AC-4` (`F-03N4`, `F-04A`–`F-04C`, `F-04N1`–`F-04N4`; `M-06`, `M-08`, `M-09`, `M-10`) |
| **`SC-03`** | Typed `*Chord*Command` Family, Auto-Tie Voice Provisioning & Chord-Safe Event Mutations | `["SC-02"]` | `AC-2` (`F-02A`–`F-02D`, `F-02N1`–`F-02N4`; `M-03`, `M-04`, `M-05`) |
| **`SC-04`** | 4-Voice `AddVoiceCommand` & Arbitrary `RemoveVoiceCommand` (`1..3`) Span-Slot Remapping | `["SC-02"]` | `AC-3` (`F-03A`–`F-03C`, `F-03N1`–`F-03N4`; `M-06`, `M-07`) |
| **`SC-05`** | `jw1` Chord/Partial-Tie Rehearsal Links & Chord-Safe `lint` / `dsl` Alignment | `["SC-03", "SC-04"]` | `AC-1`, `AC-4` (`F-01B`, `F-01C`, `F-04N5`) |
| **`SC-06`** | Full Core Race Suite, Purity, Ontology & Frozen-Boundary Verification Gate | `["SC-05"]` | `AC-5` (`F-05A`, `F-05N1`; `M-11`) |

> **Parallelism Note:** After `SC-02` lands, `SC-03` (`command_chord.go`, `apply_chord.go`, `apply_event.go`, `command.go`, `command_v2.go`) and `SC-04` (`apply_structure.go`) touch disjoint files and can proceed cleanly in sequence or parallel before converging at `SC-05`.

---

## 2. Detailed Task Specifications

### `SC-01` — Pure `note` Chord Value Model, Normalization & Voice Queries
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/note/pitch.go`
  - `pkg/core/note/event.go`
  - `pkg/core/note/voice.go`
  - `pkg/core/note/chord_test.go` *(new — covers `F-01A`, `F-01B`, `F-01N1`–`F-01N5`, `M-01`, `M-02`)*
- **Implementation Requirements:**
  - In `pkg/core/note/pitch.go`:
    - Add `(p Pitch) Compare(other Pitch) int` ordering by `MIDI()`, breaking ties deterministically by `DiatonicPosition()`, then `Alter`.
    - Add `NormalizeChordPitches(pitches []Pitch) ([]Pitch, error)`: validates non-empty input and every `p.Validate()`, sorts a defensive copy ascending via `Pitch.Compare`, and rejects any adjacent equal MIDI (`sorted[i-1].MIDI() == sorted[i].MIDI()`) with `ErrInvalidEvent` (never mutates caller's slice).
  - In `pkg/core/note/event.go`:
    - Add `KindChord EventKind = "chord"` and `Pitches []Pitch` (`json:"pitches,omitempty"`).
    - Add factory `NewChord(id string, duration measure.Fraction, pitches []Pitch) (Event, error)` enforcing `len(pitches) >= 2`, normalized ascending MIDI, and `Event.Validate()`.
    - Add pure query and transformation methods: `IsChord()`, `IsPitched()`, `AllPitches()` (defensive copy), `ContainsMIDI(midi int)`, `TopPitch() (Pitch, bool)`, `BottomPitch() (Pitch, bool)`, `WithPitches(pitches []Pitch) (Event, error)`, `AddPitch(p Pitch) (Event, bool, error)` (exact duplicate -> no-op `false, nil`; same-MIDI different spelling -> `ErrInvalidTarget`), `RemovePitch(p Pitch) (Event, error)` (rejects non-chord or absent pitch with `ErrInvalidTarget`; downgrades 2-note chord to `KindNote` preserving `EventID`, `Duration`, `Lyrics`), and `EqualPitches(other Event) bool`.
    - Update `Event.Validate()` to enforce disjoint `KindRest`/`KindNote`/`KindChord` invariants (`KindChord` requires `Pitch == nil`, `len(Pitches) >= 2`, strictly ascending `MIDI()`; `KindNote` requires `Pitch != nil && len(Pitches) == 0`; `KindRest` requires `Pitch == nil && len(Pitches) == 0 && len(Lyrics) == 0`).
    - Widen `Event.WithLyrics` guard from `!e.IsNote()` to `!e.IsPitched()`.
    - Update `Event.Clone()` to deep-copy `Pitches` (`append([]Pitch(nil), e.Pitches...)`).
  - In `pkg/core/note/voice.go`:
    - Update `Voice.HasNotesPast` to check `ev.IsPitched()`.
    - Update `Voice.LastNoteBefore` to use `ev.TopPitch()`.
  - Author `pkg/core/note/chord_test.go` covering `F-01A` (valid 3-tone C-major chord JSON marshal/unmarshal + queries), `F-01B` (single-note JSON omits `"pitches"`), `F-01N1`–`F-01N4` (disjointness, `< 2` pitches, descending/duplicate/enharmonic MIDI — kills `M-01`), `F-01N5` (deep `Clone()` mutation isolation — kills `M-02`), and `AddPitch`/`RemovePitch`/`WithPitches`/`HasNotesPast`/`LastNoteBefore`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/note/...
  ```
- **`done_when`:** All new and existing tests in `pkg/core/note/...` pass with `-race`, `KindChord` disjoint/ascending-MIDI invariants and deep `Clone()` isolation are proven, and zero `float32`/`float64` identifiers exist.

---

### `SC-02` — 4-Voice Cap, Partial Chord-Tie `Span` Model, Value-Equality & Two-Pass Reconciliation
- **`deps`:** `["SC-01"]`
- **`blast_radius`:**
  - `pkg/core/score/part.go`
  - `pkg/core/score/span.go`
  - `pkg/core/score/validate.go`
  - `pkg/core/score/score.go`
  - `pkg/core/score/delta.go`
  - `pkg/core/score/command.go` *(lift `AppendMeasureAndPutEventCommand.VoiceSlot` to `0..3`)*
  - `pkg/core/score/command_v2.go` *(merge `reconcileSpans()` stripped-lyric measures into `Patch.Touched` & `affected`)*
  - `pkg/core/score/apply_helpers.go` *(`measureEqual` compares chord `Pitches` via `EqualPitches`)*
  - `pkg/core/score/span_chord_test.go` *(new — covers `F-03N4`, `F-04A`–`F-04C`, `F-04N1`–`F-04N4`, `M-06`, `M-08`, `M-09`, `M-10`)*
- **Implementation Requirements:**
  - In `pkg/core/score/part.go`:
    - Export `const MaxVoicesPerStaff = 4`.
    - Update `Measure.Validate()` from `len(m.Voices) > 2` to `len(m.Voices) > MaxVoicesPerStaff`.
  - In `pkg/core/score/span.go`:
    - Add `TiePitch *note.Pitch` (`json:"tiePitch,omitempty"`) to `Span`.
    - Update `Span.MarshalJSON()` to include `TiePitch *note.Pitch` (`json:"tiePitch,omitempty"`) on `spanWithVoice` (omitted when `nil` so legacy single-note `.jiwa.json` v2.0 remains byte-identical).
    - Update `Span.Clone()` to deep-copy `TiePitch`, and add `(sp Span) Equal(other Span) bool` deep-comparing `TiePitch` by value.
    - Update `Span.Validate()`: reject non-nil `TiePitch` on `SpanSlur`/`SpanDynamic`/`SpanHairpin` with `ErrInvalidSpan` (`F-04N1`, kills `M-08`); validate `TiePitch.Validate()` when set; lift `VoiceSlot` check for `SpanTie`/`SpanSlur` to `0 <= sp.VoiceSlot && sp.VoiceSlot < MaxVoicesPerStaff` (`F-03N4`).
    - Export `(sp Span) ResolveTieMIDI(startEv, endEv note.Event) (int, error)` enforcing `IsPitched()`, explicit `TiePitch` containment on both endpoints, `KindNote <-> KindChord` / `KindNote -> KindNote` legacy `TiePitch == nil` resolution, and rejecting `KindChord -> KindChord` with `TiePitch == nil` (`ErrInvalidSpan`, `F-04N2`).
    - Export `(s *Score) TiedIncomingMIDIs() map[string]map[int]bool` and update `(s *Score) TiedContinuationIDs() map[string]bool` to return **only** fully-tied `EventID`s where every pitch in `ev.AllPitches()` has an incoming tie (`F-04A`).
    - Update `reconcileSpans()` to two-pass reconciliation: Pass 1 validates ties via `ResolveTieMIDI` with `(eventID, midi)` branching maps (`tieOut`/`tieIn`) and widens `SpanSlur` endpoints to `IsPitched()`; Pass 2 strips lyrics **only** on fully-tied events (`isFullyTied`), deep-cloning the owning `Measure` before setting `ev.Lyrics = nil` (never aliasing pre-command `Score`), and returns `[]strippedMeasureRef` so `Score.Apply()` merges stripped measures into `Patch.Touched` and `affected` (`F-04B`, `F-04N4`, kills `M-10`).
  - In `pkg/core/score/validate.go`:
    - Update `SpanIntegritySpec.IsSatisfiedBy` to mirror the exact two-pass logic: Pass 1 validates ties via `ResolveTieMIDI`, checks `(eventID, midi)` branching (`F-04N3`, kills `M-09`), widens `SpanSlur` to `IsPitched()` (`F-04C`); Pass 2 rejects lyrics **only** on fully-tied events (`F-04B`, `F-04N4`).
  - In `pkg/core/score/score.go`, `delta.go`, `apply_helpers.go`, `command.go`, `command_v2.go`:
    - Update `Score.Clone()`, `cloneSpans()`, and `spansEqual()` to use `Span.Clone()` and `Span.Equal()`.
    - Update `measureEqual()` to compare pitches via `ea.EqualPitches(eb)`.
    - Lift `AppendMeasureAndPutEventCommand.Validate()` `VoiceSlot` range to `0 <= c.VoiceSlot && c.VoiceSlot < MaxVoicesPerStaff`.
    - Merge `reconcileSpans()` stripped-lyric measures into `patch.Touched` in `Score.Apply()`.
  - Author `pkg/core/score/span_chord_test.go` covering `F-01B` (byte-identical legacy `.jiwa.json` encode/decode), `F-03N4`, `F-04A`, `F-04B`, `F-04C`, `F-04N1`–`F-04N4`, deep `Span.Clone()`/`Equal()` pointer isolation, and Undo restoring `reconcileSpans()`-stripped lyrics.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(SpanChord|PartialTie|Validate|Codec|Abide)' ./pkg/core/score/... ./pkg/core
  ```
- **`done_when`:** All partial-chord-tie, 4-voice validation, legacy JSON byte-compatibility, and two-pass lyric-stripping Undo tests pass with `-race`, and `span.go` + `validate.go` remain `< 500` LOC.

---

### `SC-03` — Typed `*Chord*Command` Family, Auto-Tie Voice Provisioning & Chord-Safe Event Mutations
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/command_chord.go` *(new)*
  - `pkg/core/score/apply_chord.go` *(new)*
  - `pkg/core/score/command.go` *(register `CmdAddChordTone`, `CmdRemoveChordTone`, `CmdSetChordPitches`, `CmdPutChord` & `commandDecoders`)*
  - `pkg/core/score/command_v2.go` *(dispatch the 4 new commands in `applyWithoutReconcile`)*
  - `pkg/core/score/apply_event.go` *(`collectSurvivingNotes` -> `IsPitched()`, `applyPutEventAutoTie` uses `provisionVoiceSlot`, `applyTransposeEvent` handles chords & clamping collision)*
  - `pkg/core/score/command_chord_test.go` *(new — covers `F-02A`–`F-02D`, `F-02N1`–`F-02N4`, `M-03`, `M-04`, `M-05`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/command_chord.go` defining `AddChordToneCommand`, `RemoveChordToneCommand`, `SetChordPitchesCommand`, and `PutChordCommand` (matching `05a` Section 4.2 exact JSON tags), each implementing `CommandType() CommandKind` and `Validate() error`.
  - Register all four commands in `commandDecoders` (`command.go`) and `applyWithoutReconcile` (`command_v2.go`).
  - Author `pkg/core/score/apply_chord.go`:
    - `applyAddChordTone`: locates pitched event (`KindNote` or `KindChord`, rejecting `KindRest`), delegates to `ev.AddPitch(c.Pitch)` (exact duplicate -> no-op; enharmonic collision -> `ErrInvalidTarget`, `F-02N1`, kills `M-03`), preserves `EventID`/`Duration`/`Lyrics`, and calls `materializeLegacyTies` when upgrading `KindNote -> KindChord` so legacy `TiePitch == nil` ties materialize `TiePitch: &origPitch` and revert to `nil` on 1-step Undo (`F-02A`).
    - `applyRemoveChordTone`: delegates to `ev.RemovePitch(c.Pitch)` (rejecting `KindNote`/`KindRest` or absent pitch with `ErrInvalidTarget`, `F-02N3`; downgrading 2-note chord to `KindNote` preserving `EventID`/`Duration`/`Lyrics`, `F-02B`, kills `M-04`); `reconcileSpans()` prunes removed-pitch ties cleanly.
    - `applySetChordPitches`: normalizes `c.Pitches` (`len >= 1`, unique valid MIDI, `F-02N2`), returns no-op if unchanged, preserves `EventID`/`Duration`/`Lyrics`, and calls `materializeLegacyTies` on `KindNote -> KindChord` upgrade (`F-02C`).
    - `applyPutChord` & `applyPutChordAutoTie`: inserts normalized `KindChord` (`len >= 2`) at `c.Offset`; when overflowing bar capacity with `AutoTie: false` (or `c.Offset >= cap`), returns `ErrBarOverflow` with `BarOverflowDetails`; when `AutoTie: true`, splits across barlines, calls `provisionVoiceSlot(next, pIdx, sIdx, curMIdx, vIdx)` on spilled/appended measures (capturing `BeforeMeasure` prior to provisioning), and emits per-pitch `SpanTie{TiePitch: &pCopy}` in ascending MIDI order (`F-02D`).
  - Update `pkg/core/score/apply_event.go`:
    - `collectSurvivingNotes`: change `ev.IsNote()` to `ev.IsPitched()` so editing adjacent events never deletes chords.
    - `applyPutEventAutoTie`: call `provisionVoiceSlot` before indexing `Voices[vIdx]` (capturing `BeforeMeasure` prior to provisioning), fixing the latent multi-voice panic.
    - `applyTransposeEvent`: widen to `locatePitchedEvent`; on `KindChord`, transpose every pitch, return no-op if identical, and reject clamping MIDI collisions via `NormalizeChordPitches` returning `ErrOutOfRange` (`F-02N4`, kills `M-05`).
  - Author `pkg/core/score/command_chord_test.go` covering `F-02A`–`F-02D`, `F-02N1`–`F-02N4`, JSON round-trip via `UnmarshalCommand`, `BatchCommand` containing chord commands, and byte-exact 1-step Undo/Redo via `Patch.ApplyReverse`/`ApplyForward`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(ChordCommand|PutChord|TransposeChord|PutEventAutoTie)' ./pkg/core/score/...
  ```
- **`done_when`:** All four `*Chord*Command` structs marshal/unmarshal via `UnmarshalCommand`, satisfy `F-02A`–`F-02D` and `F-02N1`–`F-02N4` with byte-identical 1-step Undo/Redo, and `apply_event.go` + `command.go` + `command_v2.go` stay `< 500` LOC.

---

### `SC-04` — 4-Voice `AddVoiceCommand` & Arbitrary `RemoveVoiceCommand` (`1..3`) Span-Slot Remapping
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/apply_structure.go`
  - `pkg/core/score/voice_4_test.go` *(new — covers `F-03A`–`F-03C`, `F-03N1`–`F-03N4`, `M-06`, `M-07`)*
- **Implementation Requirements:**
  - In `pkg/core/score/apply_structure.go`:
    - Update `applyAddVoice`: lift voice cap check from `len(origM.Voices) >= 2` to `len(origM.Voices) >= MaxVoicesPerStaff` (`4`, `F-03A`, `F-03N1`, kills `M-06`).
    - Update `applyRemoveVoice`:
      - Locate `vIdx` matching `c.VoiceID` in `origM.Voices`; return `ErrInvalidTarget` if absent or if `vIdx == 0` (`F-03N2`).
      - Remove `origM.Voices[vIdx]` cleanly (`1 <= vIdx < len(origM.Voices)`).
      - Collect `inMeasure := map[NodeID]bool` for all events in `origM`.
      - For `SpanTie`/`SpanSlur` on `c.StaffID` in `next.Spans`: if `sp.VoiceSlot > vIdx && inMeasure[sp.StartEventID] && inMeasure[sp.EndEventID]`, decrement `sp.VoiceSlot--` (`F-03B`, kills `M-07`). Leave deleted-voice spans (`sp.VoiceSlot == vIdx`) and broken cross-bar spans for `reconcileSpans()` to prune cleanly.
      - Verify `Score.Apply()` populates `Patch.SpansChanged = true`, `BeforeSpans`, and `AfterSpans` so Undo/Redo and incremental `Delta` stay byte-identical.
    - Update `applyAddSpan`: use `sp := c.Span.Clone()` so caller's `TiePitch` pointer is never aliased.
  - Author `pkg/core/score/voice_4_test.go` covering `F-03A` (add up to 4 voices), `F-03B` (remove middle voice `vIdx = 1` with deleted-voice slur, shifted slot `2 -> 1` tie, shifted slot `3 -> 2` slur, broken cross-bar tie, `Patch.SpansChanged == true`, and byte-exact 1-step Undo), `F-03C` (remove outer voice `vIdx = 3`), `F-03N1` (reject 5th voice), `F-03N2` (reject voice `0`), `F-03N3` (unknown/invalid voice ID), and `F-03N4` (spans on slots `2` and `3`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(FourVoice|RemoveVoice)' ./pkg/core/score/...
  ```
- **`done_when`:** All 4-voice creation, arbitrary `1..3` removal, same-measure span-slot remapping, cross-bar span pruning, and byte-exact Undo/Redo tests pass with `-race`.

---

### `SC-05` — `jw1` Chord/Partial-Tie Rehearsal Links & Chord-Safe `lint` / `dsl` Alignment
- **`deps`:** `["SC-03", "SC-04"]`
- **`blast_radius`:**
  - `pkg/core/score/jw1.go`
  - `pkg/core/score/jw1_chord_test.go` *(new — covers `F-01B`, `F-01C`, chord + partial tie `#s=1.` round-trip, and SATB voicing chord skip)*
  - `pkg/core/lint/lint.go`
  - `pkg/core/lint/lint_test.go` *(add `F-04N5` chord tessitura, partial-tie strain, and chord voice-leading safety tests)*
  - `pkg/core/dsl/lyric.go`
  - `pkg/core/dsl/dsl_test.go` *(add lyric strip targeting chord & partially-tied chord while skipping fully-tied chord)*
- **Implementation Requirements:**
  - In `pkg/core/score/jw1.go`:
    - Serialize `KindChord` as `c:<p1>,<p2>,...:<num>/<den>[:<lyrics>]`; keep `KindNote` and `KindRest` byte-identical.
    - Serialize `SpanTie` with `TiePitch != nil` with an optional 7th tab column `<step><alter><oct>`; keep `TiePitch == nil` strictly 6 columns.
    - Parse `c:...` tokens via `decodeCompactPitch` + `note.NewChord` (preserving lyrics), and parse optional 7th column on `S\ttie` (rejecting 7th column on `S\tslur`).
  - In `pkg/core/lint/lint.go`:
    - Build `(eventID, midi)` tie maps (`tieNext`, `tiePrev`) via `sp.ResolveTieMIDI(startEv, endEv)`.
    - Iterate every pitch in `ev.AllPitches()` for tessitura (`TESSITURA_HIGH`, `TESSITURA_LOW`) and tie-coalesced `TESSITURA_STRAIN` (`F-04N5`).
    - Build voice-leading grid spans from `ev.TopPitch()`/`ev.BottomPitch()` (zero nil-`Pitch` panics on `KindChord`; identical behavior on single-note SATB).
  - In `pkg/core/dsl/lyric.go`:
    - Update `parseLyricStrip` target collection from `ev.IsNote()` to `ev.IsPitched()` (already skips fully-tied `s.TiedContinuationIDs()`).
  - Verify `pkg/core/score/apply_voicing.go` skips `KindChord` cleanly without panicking via a unit test in `jw1_chord_test.go` (or `commands_test.go`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/score/... ./pkg/core/lint/... ./pkg/core/dsl/...
  ```
- **`done_when`:** `F-01C` (`#s=1.` chord + partial-tie round-trip + legacy link compat), `F-04N5` (chord tessitura detection with zero panics), chord-aware lyric strip, and all existing `score`/`lint`/`dsl` tests pass with `-race`.

---

### `SC-06` — Full Core Race Suite, Purity, Ontology & Frozen-Boundary Verification Gate
- **`deps`:** `["SC-05"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-1`–`AC-5` and `F-05A`/`F-05N1`/`M-11`).
- **Implementation Requirements:**
  - Run the complete Go test suite with race detection across the entire repository (`./...`), including `TestStaticCorePurity` and `TestAbideWithMeGolden` (verifying zero regressions in `session`, `playback`, `musicxml`, `cli`, and `wasm` compilation).
  - Verify `GOOS=js GOARCH=wasm go build ./cmd/jiwa-wasm` compiles cleanly (without writing `web/public/jiwa-core.wasm` — rebuild belongs strictly to Wave 3 `web-editor-chords`; compile to `/dev/null` or `go vet`).
  - Run `bizwf ontology check` to confirm 100% compliance with frozen `docs/ontology.cue`.
  - Verify `pillar:editor-commands` Go structural check: `pkg/core/score/command_chord.go` exports `*Chord*Command` structs and `pkg/core/score/part.go` has zero `len(m.Voices) > 2` checks.
  - Confirm `git diff --name-only` touches **only** `pkg/core/{note,score,lint,dsl}/**` (and `docs/epics/chords-and-multi-voice/domains/score-core/**`), with zero edits to any frozen/forbidden path (`F-05N1`, kills `M-11`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm && bizwf ontology check && test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/musicxml pkg/core/playback pkg/core/session pkg/core/purity_test.go cmd web testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** Every test in `./...` (including `TestStaticCorePurity` and all `F-01*`–`F-05*` fixtures), WASM compile check, `bizwf ontology check`, and the frozen-boundary diff check exit `0` with zero warnings or regressions.

# 06. Software Implementation — `score-core` (`chords-and-multi-voice`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** `in_review` (`ready_for_review`) — all `SC-01`–`SC-06` verification gates green

---

## 1. Summary of Changes

Implemented the pure Go chord, partial-tie, and 4-voice polyphony domain core strictly within `pkg/core/{note,score,lint,dsl}/`:

- **`SC-01` — Pure `note` chord value model & voice queries (`pkg/core/note/`):**
  - Added `Pitch.Compare` (MIDI ascending, deterministic diatonic/alter tie-breaker) and `NormalizeChordPitches` (defensive sort, non-empty, rejects duplicate/enharmonic MIDI with `ErrInvalidEvent`) in `pitch.go`.
  - Added `KindChord`, `Pitches []Pitch` (`json:"pitches,omitempty"`), `NewChord`, `IsChord`, `IsPitched`, `AllPitches`, `ContainsMIDI`, `TopPitch`, `BottomPitch`, `WithPitches`, `AddPitch` (no-op on exact duplicate, `ErrInvalidTarget` on enharmonic collision), `RemovePitch` (2→1 downgrade preserving `EventID`/`Duration`/`Lyrics`), and `EqualPitches` in `event.go`.
  - Enforced disjoint `KindRest | KindNote | KindChord` invariants in `Event.Validate()`, widened `WithLyrics` to `IsPitched()`, and deep-copied `Pitches` in `Event.Clone()`.
  - Updated `Voice.HasNotesPast` to `IsPitched()` and `Voice.LastNoteBefore` to `TopPitch()` in `voice.go`.
  - Added `pkg/core/note/chord_test.go` covering `F-01A`, `F-01B`, `F-01N1`–`F-01N5`, `M-01`, `M-02`.

- **`SC-02` — 4-voice cap, partial chord ties, value equality & two-pass reconciliation (`pkg/core/score/`):**
  - Exported `MaxVoicesPerStaff = 4` and lifted `Measure.Validate` cap from `2` to `4` in `part.go`.
  - Added `Span.TiePitch *note.Pitch` (`json:"tiePitch,omitempty"`), updated `Span.MarshalJSON` (omits `tiePitch` when `nil`), deep `Span.Clone()`, value `Span.Equal()`, `Span.ResolveTieMIDI()`, `Score.TiedIncomingMIDIs()`, and updated `Score.TiedContinuationIDs()` to return **only** fully-tied continuation `EventID`s in `span.go`.
  - Updated `SpanIntegritySpec` (`validate.go`) and `reconcileSpans()` (`span.go`) to two-pass `(eventID, midi)` validation/reconciliation: Pass 1 validates ties & widens slurs to `IsPitched()`; Pass 2 enforces/strips lyrics **only** on fully-tied events (deep-cloning owning `Measure` before mutation and returning stripped measure refs).
  - Updated `Score.Clone()` (`score.go`), `cloneSpans`/`spansEqual` (`delta.go`), `measureEqual` (`apply_helpers.go`), `AppendMeasureAndPutEventCommand.Validate()` (`command.go`), and merged stripped-lyric measures into `Patch.Touched` & `affected` in `Score.Apply()` (`command_v2.go`).
  - Added `pkg/core/score/span_chord_test.go` covering `F-01B`, `F-03N4`, `F-04A`–`F-04C`, `F-04N1`–`F-04N4`, `M-06`, `M-08`, `M-09`, `M-10` (both span orders for lyric-strip reconciliation + 1-step Undo).

- **`SC-03` — Typed `*Chord*Command` family, auto-tie voice provisioning & chord-safe event mutations (`pkg/core/score/`):**
  - Added `command_chord.go` defining `AddChordToneCommand`, `RemoveChordToneCommand`, `SetChordPitchesCommand`, and `PutChordCommand` (registered in `command.go` `commandDecoders` and `command_v2.go` `applyWithoutReconcile`).
  - Added `apply_chord.go` with `locatePitchedEvent`, `materializeLegacyTies` (materializes `TiePitch: &origPitch` on legacy `nil`-`TiePitch` ties when upgrading `KindNote -> KindChord`), `provisionVoiceSlot` (shared with `applyPutEventAutoTie`), `applyAddChordTone`, `applyRemoveChordTone`, `applySetChordPitches`, `applyPutChord`, and `applyPutChordAutoTie` (emits per-pitch `SpanTie`s in ascending MIDI order; captures `BeforeMeasure` prior to provisioning for byte-exact Undo).
  - Updated `apply_event.go`: `collectSurvivingNotes` uses `IsPitched()`, `applyPutEventAutoTie` calls `provisionVoiceSlot`, and `applyTransposeEvent` transposes chords while rejecting clamping MIDI collisions with `ErrOutOfRange`.
  - Added `pkg/core/score/command_chord_test.go` covering `F-02A`–`F-02D`, `F-02N1`–`F-02N4`, `M-03`–`M-05`, JSON `UnmarshalCommand`, `BatchCommand`, and `PutEvent` auto-tie voice provisioning.

- **`SC-04` — 4-voice `AddVoiceCommand` & arbitrary `RemoveVoiceCommand` (`1..3`) span-slot remapping (`pkg/core/score/`):**
  - Lifted `applyAddVoice` cap to `MaxVoicesPerStaff` (`4`) in `apply_structure.go`.
  - Updated `applyRemoveVoice` to remove any non-primary voice `vIdx` in `1..3` (rejecting `vIdx == 0` and absent IDs with `ErrInvalidTarget`), decrement `VoiceSlot` on same-measure `SpanTie`/`SpanSlur` with `VoiceSlot > vIdx`, and let `reconcileSpans()` prune deleted-voice and broken cross-bar spans cleanly.
  - Updated `applyAddSpan` to use `c.Span.Clone()`.
  - Added `pkg/core/score/voice_4_test.go` covering `F-03A`–`F-03C`, `F-03N1`–`F-03N3`, `M-06`, `M-07`.

- **`SC-05` — `jw1` chord/partial-tie links & chord-safe `lint` / `dsl` alignment:**
  - Updated `pkg/core/score/jw1.go` to encode/decode `c:<p1>,<p2>,...:<dur>[:<lyrics>]` chords and optional 7th tab column `<tiePitch>` on `S\ttie` (rejecting 7th column on `S\tslur`, keeping legacy single-note links byte-identical).
  - Updated `pkg/core/lint/lint.go` to resolve `(eventID, midi)` ties via `ResolveTieMIDI`, check tessitura and tie-coalesced strain across all `ev.AllPitches()`, and compute voice-leading crossings/parallels from `ev.TopPitch()`/`ev.BottomPitch()`.
  - Updated `pkg/core/dsl/lyric.go` `parseLyricStrip` from `ev.IsNote()` to `ev.IsPitched()`.
  - Verified `apply_voicing.go` safely skips `KindChord` (`ev.IsNote() && ev.Pitch != nil`).
  - Added `pkg/core/score/jw1_chord_test.go` (`F-01C` + voicing skip), `F-04N5` test in `pkg/core/lint/lint_test.go`, and chord/partially-tied-chord lyric-strip test in `pkg/core/dsl/dsl_test.go`.

---

## 2. Verification Evidence (`SC-06`)

All oracle commands passed with exit code `0`:

| Gate | Command | Result |
| :--- | :--- | :--- |
| Full Go race suite (incl. `TestStaticCorePurity`, `TestAbideWithMeGolden`, `musicxml`, `playback`, `session`, `cli`, `wasm`) | `go test -race -count=1 ./...` | PASS (11/11 packages) |
| Browser WASM compilation | `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` | PASS |
| Ontology guardrail check | `bizwf ontology check` | `OK ontology check passed (132 files checked)` |
| Go vet | `go vet ./...` | PASS |
| Frozen-boundary diff | `git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/musicxml pkg/core/playback pkg/core/session pkg/core/purity_test.go cmd web testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum` | Clean (empty) |
| Domain file LOC budget (`<= 500`) | `wc -l` across all 18 modified/new non-test files | PASS (max `496` LOC: `pkg/core/score/span.go`) |

---

## 3. Shared-Worktree Branch Note for Tier 2 Tech Lead Review

> **Heads-up:** While `score-core` was running in the shared repository worktree, the parallel `engraver-mei` domain agent executed `bizwf handoff` at `2026-12-26T10:06:47+07:00`, creating commit `4e8a111` (`epic/chords-and-multi-voice/05-engraver-mei-impl`). That commit swept up our already-saved `SC-01` and `SC-02` edits (`pkg/core/note/{pitch,event,voice}.go`, `chord_test.go`, `pkg/core/score/{part,span,validate,score,delta,apply_helpers,command,command_v2}.go`, `span_chord_test.go`). The remaining `SC-03`–`SC-05` edits remain clean in the working tree for `score-core`'s handoff commit. No `engraver-mei` or frozen files were edited by `score-core`.

- Pre-existing grep note: `float64` appears only in two explanatory comments in untouched `pkg/core/score/rehearsal_link.go` lines 38 and 56; zero `float32`/`float64` identifiers exist in any non-test file under `pkg/core/{note,score,lint,dsl}/`.

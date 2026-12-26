# 05b. Implementation Task DAG — `score-core` (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures / Mutants |
| :--- | :--- | :--- | :--- |
| **`SC-01`** | Pure `note` Grace & Tuplet Value Model, Validation, Deep Clone & Stable `Voice` Normalization | `[]` | `AC-1`, `AC-2` (`F-01A`, `F-01B`, `F-01C`, `F-01N1`–`F-01N5`, `F-02A`, `F-02B`, `F-02N1`, `F-02N4`; `M-01`, `M-02`, `M-04`, `M-05`, `M-06`) |
| **`SC-02`** | Measure Tuplet Contiguity, Chronological Grace-Slur Ordering, Tie Ban, Tuplet-Rest Pinning & Bar-Shrinkage Clipping | `["SC-01"]` | `AC-1`, `AC-2` (`F-01N6`, `F-02B`, `F-02C`, `F-02N2`, `F-02N3`, `F-02N4`; `M-03`, `M-06`, `M-07`, `M-09`) |
| **`SC-03`** | Typed Grace & Tuplet Commands (`InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, `RemoveTuplet`), Tuplet-Rest Delete & Atomic Undo/Redo | `["SC-02"]` | `AC-3` (`F-03A`–`F-03D`, `F-03N1`–`F-03N3`; `M-08`, `M-09`) |
| **`SC-04`** | Grace-Note Non-Interference Across SATB Voicing, Choral Linting & Lyric Strip DSL | `["SC-02"]` | `AC-2` (`F-02D`) |
| **`SC-05`** | Lossless `jw1` Rehearsal Link Grace/Tuplet Records & Legacy Byte-Compatibility | `["SC-03"]` | `AC-1` (`F-01C`, `F-01D`; `M-04`) |
| **`SC-06`** | Full Core Race Suite, Purity, Ontology, WASM Compile, `pillar:editor-commands` Regex & Frozen-Boundary Gate | `["SC-04", "SC-05"]` | `AC-4` (`F-04A`, `F-04N1`; `M-10`) |

---

## 2. Detailed Task Specifications

### `SC-01` — Pure `note` Grace & Tuplet Value Model, Validation, Deep Clone & Stable `Voice` Normalization
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/note/grace_tuplet.go` *(new)*
  - `pkg/core/note/event.go`
  - `pkg/core/note/expression.go`
  - `pkg/core/note/voice.go`
  - `pkg/core/note/grace_tuplet_test.go` *(new — covers `F-01A`, `F-01B`, `F-01C` JSON `omitempty`, `F-01N1`–`F-01N5`, `F-02A`, `F-02B`, `F-02N1`, `F-02N4`, `M-01`, `M-02`, `M-04`, `M-05`, `M-06`)*
- **Implementation Requirements:**
  - Author `pkg/core/note/grace_tuplet.go` defining:
    - `GraceKind` (`GraceAcciaccatura = "acciaccatura"`, `GraceAppoggiatura = "appoggiatura"`) with `IsValid() bool`.
    - `GraceMeta` (`Kind`, `DisplayDuration`) with `Validate() error`, `Clone() *GraceMeta`, `Equal(other *GraceMeta) bool`, and `Toggled() GraceMeta`.
    - `TupletShowNumber` (`TupletShowActual = "actual"`, `TupletShowBoth = "both"`, `TupletShowNone = "none"`) with `IsValid() bool` (accepts `""`, `"actual"`, `"both"`, `"none"`).
    - `TupletMeta` (`GroupID`, `ActualNotes`, `NormalNotes`, `WrittenDuration`, `Bracket *bool`, `ShowNumber`) with `Validate(eventDur measure.Fraction) error`, `Clone() *TupletMeta` (deep-copying `Bracket`), `Equal(other *TupletMeta) bool`, and `SameRatio(other *TupletMeta) bool`.
    - Pure helpers `IsValidGraceDisplayDuration(f measure.Fraction) bool` (`1/4`..`1/64` undotted or single-dotted `3/8`..`3/128`), `IsValidWrittenDuration(f measure.Fraction) bool` (`1/1`..`1/64` undotted, single-dotted `3/2`..`3/128`, double-dotted `7/4`..`7/128`), and `NewGraceNote(id string, kind GraceKind, displayDur measure.Fraction, pitch Pitch) (Event, error)`.
    - Pure `Event` methods: `IsGrace() bool`, `IsTuplet() bool`, `ToggleGraceSlash() (Event, error)` (rejects `!e.IsGrace()` with `ErrInvalidTarget`), `EqualGraceTuplet(other Event) bool`, and `validateGraceAndTuplet() error`.
  - Update `pkg/core/note/event.go` and `pkg/core/note/expression.go`:
    - Add `Grace *GraceMeta` (`json:"grace,omitempty"`) and `Tuplet *TupletMeta` (`json:"tuplet,omitempty"`) on `Event`.
    - Delegate duration + grace/tuplet checks in `Event.Validate()` to `e.validateGraceAndTuplet()` (enforcing `0/1` duration, pitched-only, zero lyrics/fermata/tuplet on grace notes `F-01N1`/`F-01N2`/`M-01`; exact `Duration == WrittenDuration * NormalNotes / ActualNotes` on tuplets `F-01N4`/`M-02`; valid ratios `F-01N5`).
    - Guard grace immutability in `Event.WithDuration`, `Event.WithLyrics`, and `Event.WithFermata` (`e.IsGrace()` rejected with `ErrInvalidTarget`).
    - Deep-copy `Grace` and `Tuplet` inside `Event.Clone()`.
  - Update `pkg/core/note/voice.go`:
    - Switch `NormalizeGaps` from `sort.Slice` to `sort.SliceStable` placing zero-metric grace spans before non-grace spans at equal offset while preserving relative grace-run order (`F-02A`, kills `M-05`) and accepting trailing *Nachschlag* at `offset == capacity` (`F-02B`, kills `M-06`).
    - Add `HasMetricNotesPast(limit measure.Fraction) (bool, measure.Fraction, Event)` checking only `!ev.IsGrace()` pitched events (while preserving `HasNotesPast` behavior for `F-02B` and `F-02N1`).
    - Skip `ev.IsGrace()` inside `LastNoteBefore`.
  - Author `pkg/core/note/grace_tuplet_test.go` killing `M-01`, `M-02`, `M-04` (JSON `omitempty`), `M-05`, and `M-06`, including all four corpus tuplet ratios (`3:2`, `9:6`, `11:12`, `13:12`) on notes, chords, and rests, plus `NormalizeGaps` multi-note grace runs, trailing *Nachschlag*, and pinned tuplet rests (`F-02N4`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/note/...
  ```
- **`done_when`:** All tests in `pkg/core/note/...` pass with `-race`, `grace_tuplet.go` + `event.go` + `expression.go` + `voice.go` stay `<= 500` LOC, zero `float32`/`float64` identifiers exist, and mutants `M-01`, `M-02`, `M-04` (JSON), `M-05`, and `M-06` are killed.

---

### `SC-02` — Measure Tuplet Contiguity, Chronological Grace-Slur Ordering, Tie Ban, Tuplet-Rest Pinning & Bar-Shrinkage Clipping
- **`deps`:** `["SC-01"]`
- **`blast_radius`:**
  - `pkg/core/score/part.go`
  - `pkg/core/score/validate.go`
  - `pkg/core/score/span.go`
  - `pkg/core/score/apply_event.go`
  - `pkg/core/score/apply_score.go`
  - `pkg/core/score/apply_helpers.go`
  - `pkg/core/score/grace_tuplet_core_test.go` *(new — covers `F-01N6`, `F-02B`, `F-02C`, `F-02N2`, `F-02N3`, `F-02N4`, `M-03`, `M-06`, `M-07`, `M-09`)*
- **Implementation Requirements:**
  - In `pkg/core/score/part.go`:
    - Add `validateVoiceTupletGroups(mID NodeID, v note.Voice) error` called from `Measure.Validate`, rejecting non-contiguous `GroupID` runs and mismatched `(ActualNotes, NormalNotes)` ratios (`F-01N6`, kills `M-03`) while treating intervening zero-metric grace notes (`ev.IsGrace()`) as transparent (matching Weber P1 m86).
  - In `pkg/core/score/validate.go` and `pkg/core/score/span.go`:
    - Add `slotBefore(a, b eventTimelineSlot) bool` in `validate.go` comparing `(onsetBeat, measureIdx, eventIdx)`.
    - Update `SpanSlur` ordering check in both `SpanIntegritySpec` (`validate.go`) and `reconcileSpans` (`span.go`) to `!slotBefore(startSlot, endSlot)` (`F-02C`, kills `M-07`).
    - Update `Span.ResolveTieMIDI` in `span.go` (0 net LOC added; keep `span.go` at `496` LOC) to reject `startEv.IsGrace() || endEv.IsGrace()` (`F-02N3`, kills `M-07`).
  - In `pkg/core/score/apply_event.go`, `apply_score.go`, and `apply_helpers.go`:
    - Pin `ev.Tuplet != nil` alongside pitched events and fermata rests in `collectSurvivingNotes` (`F-02N4`).
    - Skip grace events with `p.Offset.Cmp(cap) > 0` in `collectSurvivingWithinCapacity` and use `v.HasMetricNotesPast(newCap)` in `applySetTimeSignature` and `applySetPickupDuration` so shrinking `4/4 -> 3/4` clips trailing grace notes cleanly (`F-02N2`).
    - Compare `ea.EqualGraceTuplet(eb)` in `measureEqual` (`apply_helpers.go`, kills `M-09`).
  - Author `pkg/core/score/grace_tuplet_core_test.go` covering `F-01N6` (including valid grace-inside-tuplet Weber m86 case vs invalid metric split and ratio mismatch), `F-02B`, `F-02C` (all 3 grace-slur shapes + cross-bar trailing grace slur + reversed-slur rejection), `F-02N2`, `F-02N3` (tie ban on grace endpoints), `F-02N4` (tuplet rest surviving `PutEvent` / `NormalizeGaps`), and `measureEqual` grace/tuplet sensitivity.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(TupletContiguity|GraceSlur|GraceTieBan|TrailingGrace|TupletRestPinning|MeasureEqualGraceTuplet)' ./pkg/core/score/...
  ```
- **`done_when`:** All tests pass with `-race`, `span.go` stays `<= 500` LOC (`496` LOC), every touched file stays `<= 500` LOC, and mutants `M-03`, `M-06`, `M-07`, and `M-09` (diff equality) are killed.

---

### `SC-03` — Typed Grace & Tuplet Commands (`InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, `RemoveTuplet`), Tuplet-Rest Delete & Atomic Undo/Redo
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/id.go` *(add `PrefixTuplet = "tup"`)*
  - `pkg/core/score/command_grace_tuplet.go` *(new)*
  - `pkg/core/score/apply_grace_tuplet.go` *(new)*
  - `pkg/core/score/command.go` *(register 4 commands in `commandDecoders`)*
  - `pkg/core/score/command_v2.go` *(dispatch 4 commands in `applyWithoutReconcile`)*
  - `pkg/core/score/apply_event.go` *(delegate grace deletion and tuplet-note rest substitution in `applyDeleteEvent`)*
  - `pkg/core/score/command_grace_tuplet_test.go` *(new — covers `F-03A`–`F-03D`, `F-03N1`–`F-03N3`, `M-08`, `M-09`)*
- **Implementation Requirements:**
  - Add `PrefixTuplet = "tup"` in `pkg/core/score/id.go`.
  - Author `pkg/core/score/command_grace_tuplet.go` exporting `CmdInsertGraceNote`, `CmdToggleGraceSlash`, `CmdApplyTuplet`, `CmdRemoveTuplet`, `InsertGraceNoteCommand`, `ToggleGraceSlashCommand`, `ApplyTupletCommand`, and `RemoveTupletCommand` matching `05a` Section 4.2 exact JSON tags and implementing `CommandType() CommandKind` and `Validate() error`.
  - Register all four commands in `commandDecoders` (`command.go`) and `Score.applyWithoutReconcile` (`command_v2.go`).
  - Author `pkg/core/score/apply_grace_tuplet.go` implementing:
    - `applyInsertGraceNote`: inserts before `TargetEventID` or trailing at measure end when `TargetEventID == ""`, defaulting `DisplayDuration` to `1/8` when nil, returning minted `createdID` and atomic 1-step Undo/Redo `Patch` (`F-03A`).
    - `applyToggleGraceSlash`: delegates to `origEv.ToggleGraceSlash()`, rejecting non-grace targets with `ErrInvalidTarget` (`F-03B`, `F-03N1`, kills `M-08`).
    - `applyApplyTuplet`: converts single metric target event into `ActualNotes` exact-rational slots (`WrittenDuration = origEv.Duration / NormalNotes`, slot 0 preserving target event, remaining slots minted tuplet rests) OR groups `ActualNotes` contiguous equal-duration events with shared minted `tup_*` `GroupID`, rejecting grace notes (`F-03N2`) and existing tuplet members (`F-03C`).
    - `applyRemoveTuplet`: dissolves `GroupID` across exact span `[groupStart, groupEnd)` back to standard metric notation (sole pitched note promoted to `span` when valid; multi-note groups placed at `WrittenDuration` up to `floor(span / writtenDur)` with canonical rest refill), rejecting unknown `GroupID` with `ErrInvalidTarget` and zero mutation (`F-03C`, `F-03N3`).
    - `applyDeleteGraceEvent` and `applyDeleteTupletNote`: called from `applyDeleteEvent` (`apply_event.go`) so deleting a grace note removes it without shifting metric events and deleting a pitched tuplet note substitutes a matching tuplet rest retaining `Duration` and `Tuplet` metadata (`F-03D`).
  - Author `pkg/core/score/command_grace_tuplet_test.go` covering `F-03A`–`F-03D` (including `UnmarshalCommand` JSON round-trips, `BatchCommand` diff patches, and byte-identical 1-step Undo/Redo via `Patch.ApplyReverse`/`ApplyForward`) and `F-03N1`–`F-03N3`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(InsertGraceNote|ToggleGraceSlash|ApplyTuplet|RemoveTuplet|DeleteTupletNote|DeleteGraceNote|BatchGraceTuplet)' ./pkg/core/score/...
  ```
- **`done_when`:** All `F-03A`–`F-03D` and `F-03N1`–`F-03N3` tests pass with `-race`, every touched file stays `<= 500` LOC, `command_grace_tuplet.go` exports `InsertGraceNoteCommand` and `ToggleGraceSlashCommand`, and mutants `M-08` and `M-09` are killed.

---

### `SC-04` — Grace-Note Non-Interference Across SATB Voicing, Choral Linting & Lyric Strip DSL
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/apply_voicing.go`
  - `pkg/core/lint/lint.go`
  - `pkg/core/dsl/lyric.go`
  - `pkg/core/score/grace_tuplet_core_test.go` *(or dedicated voicing test case)*
  - `pkg/core/lint/lint_test.go`
  - `pkg/core/dsl/dsl_test.go`
- **Implementation Requirements:**
  - Update `applyVoicingTransform` (`pkg/core/score/apply_voicing.go`), `ChoralLinter.Analyze` (`pkg/core/lint/lint.go`), and `parseLyricStrip` (`pkg/core/dsl/lyric.go`) to skip `ev.IsGrace()`.
  - Add targeted unit tests proving `F-02D`:
    - `ApplyVoicingTransformCommand` on an SATB slice with a leading grace note in Soprano leaves the grace note untouched and transforms the main beat-0 SATB notes cleanly.
    - `ChoralLinter.Analyze` on an SATB score containing a leading grace note at beat 0 emits zero spurious parallel-5th, parallel-octave, voice-crossing, or tessitura diagnostics caused by the grace note.
    - `DslParser.Parse` with `"L: Glo-ry"` on a measure opening with a grace note before two quarter notes assigns `"Glo"` to the first main note and `"ry"` to the second main note, leaving the grace note with zero lyrics and `Score.Validate() == nil`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/lint/... ./pkg/core/dsl/... && go test -race -count=1 -v -run 'TestVoicing.*Grace' ./pkg/core/score/...
  ```
- **`done_when`:** All `lint`, `dsl`, and grace-voicing tests pass with `-race` (`F-02D` green) and all touched files stay `<= 500` LOC.

---

### `SC-05` — Lossless `jw1` Rehearsal Link Grace/Tuplet Records & Legacy Byte-Compatibility
- **`deps`:** `["SC-03"]`
- **`blast_radius`:**
  - `pkg/core/score/jw1.go`
  - `pkg/core/score/jw1_grace_tuplet.go` *(new — keeps `jw1.go < 500` LOC)*
  - `pkg/core/score/jw1_grace_tuplet_test.go` *(new — covers `F-01C`, `F-01D`, `M-04`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/jw1_grace_tuplet.go` with:
    - `encodeJW1GraceTuplet(b *strings.Builder, s *Score, evSeqMap map[NodeID]int)` emitting `G\t<evSeq>\t<kind>\t<dispNum>/<dispDen>\n` and `T\t<evSeq>\t<escapedGroupId>\t<actual>\t<normal>\t<wNum>/<wDen>\t<bracket>\t<showNumber>\n` **only** when `ev.Grace != nil` or `ev.Tuplet != nil` (zero lines emitted for plain scores; `F-01C`, kills `M-04`).
    - `parseJW1Grace(s *Score, cols []string, evLocBySeq []jw1EventLoc) error` and `parseJW1Tuplet(s *Score, cols []string, evLocBySeq []jw1EventLoc) error` validating column counts, bounds-checking `evSeq`, parsing fractions/ratios/optional `bracket` and `showNumber`, and attaching metadata onto the located event prior to `s.Validate()`.
  - Update `pkg/core/score/jw1.go`:
    - Call `encodeJW1GraceTuplet(&b, s, evSeqMap)` in `serializeJW1`.
    - Dispatch `case "G":` and `case "T":` in `parseJW1`.
    - In `decodeJW1Event` for `"c"` (chord), construct zero-duration chord events via `note.NormalizeChordPitches` without premature `Event.Validate()` so grace chords round-trip cleanly and still undergo full `s.Validate()` at the end of `parseJW1`.
  - Author `pkg/core/score/jw1_grace_tuplet_test.go` covering:
    - `F-01C`: existing plain `.jiwa.json` fixtures and `#s=1.` rehearsal links decode cleanly and re-encode **byte-identically** with zero `"grace"`/`"tuplet"` JSON keys and zero `G\t`/`T\t` `jw1` lines (kills `M-04`).
    - `F-01D`: score containing an acciaccatura, an appoggiatura, a grace chord, a trailing *Nachschlag*, a `3:2` triplet (2 notes + 1 rest), and a `9:6` non-coprime tuplet round-trips losslessly through `RehearsalLinkCodec.Encode`/`Decode` and `EncodeJSON`/`DecodeJSON`.
    - Negative `jw1` cases: malformed `G`/`T` lines (bad column count, out-of-bounds `evSeq`, invalid kind/ratio, `0/1` chord missing `G` line) rejected cleanly with `ErrInvalidScore`/`ErrInvalidDuration`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(JW1GraceTuplet|RehearsalLink|Codec|Abide)' ./pkg/core/score/... ./pkg/core
  ```
- **`done_when`:** All `jw1` grace/tuplet round-trip, legacy byte-compatibility (`F-01C`, `F-01D`, `M-04`), and golden codec tests pass with `-race`, and `jw1.go` + `jw1_grace_tuplet.go` stay `<= 500` LOC.

---

### `SC-06` — Full Core Race Suite, Purity, Ontology, WASM Compile, `pillar:editor-commands` Regex & Frozen-Boundary Gate
- **`deps`:** `["SC-04", "SC-05"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-1`–`AC-4` and `F-04A`/`F-04N1`/`M-10`).
- **Implementation Requirements:**
  - Run the complete Go test suite with `-race` across `./...`, including `TestStaticCorePurity` and `TestAbideWithMeGolden` (verifying zero regressions in `session`, `playback`, `musicxml`, `cli`, and `wasm`).
  - Verify `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` compiles cleanly (without modifying `web/public/jiwa-core.wasm` — WASM rebuild belongs strictly to Wave 3 `web-editor-rhythm`).
  - Run `bizwf ontology check` to confirm 100% compliance with frozen `docs/ontology.cue`.
  - Verify `pillar:editor-commands`'s Go structural regex matches `InsertGraceNoteCommand` and `ToggleGraceSlashCommand` in `pkg/core/score/command_grace_tuplet.go`.
  - Confirm every touched non-test Go file under `pkg/core/{note,score,lint,dsl}/` is strictly `<= 500` LOC (`coding-ontology/v1`).
  - Confirm `git diff --name-only` touches **only** `pkg/core/{note,score,lint,dsl}/**` (and `docs/epics/grace-notes-and-tuplets/domains/score-core/**`), with zero edits to any frozen or forbidden path (`F-04N1`, kills `M-10`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm && bizwf ontology check && grep -Eq 'type [A-Za-z0-9_]*Grace[A-Za-z0-9_]*Command struct' pkg/core/score/command*.go && test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/musicxml pkg/core/playback pkg/core/session pkg/core/purity_test.go cmd web testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** Every test in `./...` (including `TestStaticCorePurity` and all `F-01*`–`F-04*` fixtures), WASM compile check, `bizwf ontology check`, Go `pillar:editor-commands` regex check, `<= 500` LOC check, and frozen-boundary diff check exit `0` with zero warnings or regressions.

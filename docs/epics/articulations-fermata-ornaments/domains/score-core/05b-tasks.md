# 05b. Implementation Task DAG — `score-core` (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/note/**`, `pkg/core/score/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures / Mutants |
| :--- | :--- | :--- | :--- |
| **`SC-01`** | Pure `note` Expression Value Model, Canonical Normalization & Validation | `[]` | `AC-1` (`F-01A`, `F-01B`, `F-01C`, `F-01D`, `F-01N1`–`F-01N5`; `M-01`, `M-02`, `M-03`) |
| **`SC-02`** | Rest-Fermata Pinning Across Normalization, Edits, Bar Shrinking & Diff Equality | `["SC-01"]` | `AC-2` (`F-02A`, `F-02B`, `F-02C`, `F-02N1`, `F-02N2`; `M-04`, `M-05`, `M-07`) |
| **`SC-03`** | Typed Expression Commands (`ToggleArticulation`, `SetFermata`, `ToggleOrnament`) & Atomic Undo/Redo | `["SC-02"]` | `AC-3` (`F-03A`–`F-03D`, `F-03N1`–`F-03N4`; `M-06`, `M-07`) |
| **`SC-04`** | Lossless `jw1` Rehearsal Link Expression Records & Legacy Byte-Compatibility | `["SC-03"]` | `AC-1` (`F-01C`, `F-01D`; `M-03`) |
| **`SC-05`** | Full Core Race Suite, Purity, Ontology, WASM Compile & Frozen-Boundary Verification Gate | `["SC-04"]` | `AC-4` (`F-04A`, `F-04N1`; `M-08`) |

---

## 2. Detailed Task Specifications

### `SC-01` — Pure `note` Expression Value Model, Canonical Normalization & Validation
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/note/expression.go` *(new)*
  - `pkg/core/note/event.go`
  - `pkg/core/note/expression_test.go` *(new — covers `F-01A`, `F-01B`, `F-01C` JSON `omitempty`, `F-01D`, `F-01N1`–`F-01N5`, `M-01`, `M-02`, `M-03`)*
- **Implementation Requirements:**
  - Author `pkg/core/note/expression.go` defining:
    - Closed enums `ArticulationKind` (`staccato`, `accent`, `marcato`, `tenuto`), `FermataKind` (`normal`, `angled`, `square`), and `OrnamentKind` (`trill`, `turn`, `mordent`) with `IsValid() bool` and canonical `Rank() int` methods (`staccato=0 < accent=1 < marcato=2 < tenuto=3`; `trill=0 < turn=1 < mordent=2`).
    - Pure normalizers `NormalizeArticulations(items []ArticulationKind) ([]ArticulationKind, error)` and `NormalizeOrnaments(items []OrnamentKind) ([]OrnamentKind, error)` returning `nil, nil` on empty input, rejecting invalid enums with `ErrInvalidEvent`, deduplicating repeated tags, and returning freshly allocated canonically ordered slices without mutating caller slices (`F-01D`).
    - Pure `Event` methods: `HasExpressions() bool`, `ToggleArticulation(a ArticulationKind) (Event, error)` (rejects rests with `ErrInvalidTarget`, rejects invalid enum with `ErrInvalidEvent`, sets `nil` when empty), `WithFermata(f *FermataKind) (Event, bool, error)` (allowed on `KindNote`, `KindChord`, and `KindRest`; returns `changed=false` when unchanged; deep-copies pointer), `ToggleOrnament(o OrnamentKind) (Event, error)` (rejects rests with `ErrInvalidTarget`, sets `nil` when empty), `EqualExpressions(other Event) bool`, and `validateExpressions() error`.
  - Update `pkg/core/note/event.go`:
    - Add `Articulations []ArticulationKind` (`json:"articulations,omitempty"`), `Fermata *FermataKind` (`json:"fermata,omitempty"`), and `Ornaments []OrnamentKind` (`json:"ornaments,omitempty"`) to `Event`.
    - Invoke `e.validateExpressions()` in `Event.Validate()` across `KindNote`, `KindChord`, and `KindRest` (rejecting invalid enums `F-01N1`, rejecting `Articulations`/`Ornaments` on `KindRest` `F-01N2`/`M-01`, allowing `Fermata` on `KindRest` `F-01B`, and rejecting unsorted or duplicate slices `F-01N3`/`M-02`).
    - Deep-copy `Articulations`, `Fermata`, and `Ornaments` inside `Event.Clone()` (`F-01N4`).
  - Author `pkg/core/note/expression_test.go` covering `F-01A` (note + chord JSON round-trip with all 4 articulations, fermata, and all 3 ornaments), `F-01B` (all 3 fermata shapes on `KindRest`), `F-01C` (plain note/rest JSON omits `"articulations"`, `"fermata"`, `"ornaments"` — kills `M-03`), `F-01D` (`NormalizeArticulations` and `NormalizeOrnaments` dedup/sorting without caller mutation), `F-01N1`–`F-01N3` (kills `M-01`, `M-02`), `F-01N4` (deep `Clone()` mutation isolation), and `F-01N5` (`EqualExpressions` sensitivity).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/note/...
  ```
- **`done_when`:** All new and existing tests in `pkg/core/note/...` pass with `-race`, `event.go` and `expression.go` stay `< 500` LOC, zero `float32`/`float64` identifiers exist, and mutants `M-01`, `M-02`, and `M-03` (JSON `omitempty`) are killed.

---

### `SC-02` — Rest-Fermata Pinning Across Normalization, Edits, Bar Shrinking & Diff Equality
- **`deps`:** `["SC-01"]`
- **`blast_radius`:**
  - `pkg/core/score/apply_event.go`
  - `pkg/core/score/apply_score.go`
  - `pkg/core/score/apply_helpers.go`
  - `pkg/core/score/rest_fermata_test.go` *(new — covers `F-02A`, `F-02B`, `F-02C`, `F-02N1`, `F-02N2`, `M-04`, `M-05`, `M-07`)*
- **Implementation Requirements:**
  - In `pkg/core/score/apply_event.go`:
    - Update `collectSurvivingNotes` retention predicate to `(ev.IsPitched() || ev.Fermata != nil) && ev.EventID != skipID` so fermata-bearing rests survive `NormalizeGaps` across neighboring `PutEvent`, `PutChord`, `DeleteEvent`, and `SetEventDuration` edits while overlapping edits still replace them cleanly (`F-02A`, `F-02N2`, kills `M-04`).
    - Add `collectSurvivingWithinCapacity(v note.Voice, cap measure.Fraction) []note.PinnedSpan` filtering out any `p.Event.IsRest()` whose `p.Offset + p.Event.Duration > cap`.
  - In `pkg/core/score/apply_score.go`:
    - Update `applySetTimeSignature` and `applySetPickupDuration` to call `collectSurvivingWithinCapacity(origV, next.EffectiveCapacity(i))` (and `next.EffectiveCapacity(0)` for pickup) instead of raw `collectSurvivingNotes`, preserving fitting rest fermatas (`F-02B`) without overflowing when shrinking a bar past a trailing rest fermata (`F-02N1`, kills `M-05`).
  - In `pkg/core/score/apply_helpers.go`:
    - Update `measureEqual` to check `if !ea.EqualExpressions(eb) { return false }` so `buildDiffPatch` detects expression-only measure edits (`M-07`).
  - Author `pkg/core/score/rest_fermata_test.go` covering:
    - `F-02A`: 4/4 measure with fermata quarter rest at `offset=0` surviving neighboring `PutEvent`, `DeleteEvent`, and `SetEventDuration` with identical `EventID` and `Fermata`.
    - `F-02B`: 4/4 measure with `angled` half-rest fermata at `offset=0` surviving `SetTimeSignature(3/4)` with `Score.Validate() == nil`.
    - `F-02C`: expressive note (`["staccato"]`, `normal`, `["trill"]`) preserving all three expression fields across `SetEventPitch`, `AddChordTone`, `SetEventDuration`, and `SetEventLyrics`.
    - `F-02N1`: 4/4 measure with trailing `normal` quarter-rest fermata at `offset=3/4` cleanly unpinned on `SetTimeSignature(2/4)` and `SetPickupDuration(1/2)` with `Score.Validate() == nil` (no overflow error).
    - `F-02N2`: `PutEvent` overlapping a fermata rest resolves deterministically with `Score.Validate() == nil`.
    - `measureEqual` / `buildDiffPatch` detecting an expression-only difference between two otherwise identical measures.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(RestFermata|PreserveExpressions|MeasureEqual)' ./pkg/core/score/...
  ```
- **`done_when`:** All `F-02A`–`F-02C`, `F-02N1`–`F-02N2`, and `measureEqual` tests pass with `-race`, `apply_event.go` + `apply_score.go` + `apply_helpers.go` stay `< 500` LOC, and mutants `M-04`, `M-05`, and `M-07` are killed.

---

### `SC-03` — Typed Expression Commands (`ToggleArticulation`, `SetFermata`, `ToggleOrnament`) & Atomic Undo/Redo
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/command_expression.go` *(new)*
  - `pkg/core/score/apply_expression.go` *(new)*
  - `pkg/core/score/command.go` *(register `CmdToggleArticulation`, `CmdSetFermata`, `CmdToggleOrnament` in `commandDecoders`)*
  - `pkg/core/score/command_v2.go` *(dispatch all 3 commands in `applyWithoutReconcile`)*
  - `pkg/core/score/command_expression_test.go` *(new — covers `F-03A`–`F-03D`, `F-03N1`–`F-03N4`, `M-06`, `M-07`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/command_expression.go` exporting:
    - `CmdToggleArticulation CommandKind = "ToggleArticulation"`, `CmdSetFermata CommandKind = "SetFermata"`, `CmdToggleOrnament CommandKind = "ToggleOrnament"`.
    - `ToggleArticulationCommand`, `SetFermataCommand` (`Fermata *note.FermataKind` with `json:"fermata"`), and `ToggleOrnamentCommand` matching `05a` Section 4.2 exact JSON tags and implementing `CommandType() CommandKind` and `Validate() error` (rejecting invalid IDs or invalid enum values with `ErrInvalidTarget`).
  - Register all three commands in `commandDecoders` (`pkg/core/score/command.go`) and `Score.applyWithoutReconcile` (`pkg/core/score/command_v2.go`).
  - Author `pkg/core/score/apply_expression.go`:
    - `locateAnyEvent(mID, vID, eID NodeID)` locating any note, chord, or rest event in the target measure/voice.
    - `applyToggleArticulation`: calls `locatePitchedEvent` (rejects `KindRest` with `ErrInvalidTarget`, `F-03N1`, kills `M-06`), delegates to `origEv.ToggleArticulation(c.Articulation)`, commits via `replaceSingleEvent`.
    - `applySetFermata`: calls `locateAnyEvent` (allows note, chord, and rest), delegates to `origEv.WithFermata(c.Fermata)`, returns no-op `(s, Patch{}, nil, "", false, nil)` when `!changed` (`F-03B`), commits via `replaceSingleEvent`.
    - `applyToggleOrnament`: calls `locatePitchedEvent` (rejects `KindRest` with `ErrInvalidTarget`, `F-03N2`, kills `M-06`), delegates to `origEv.ToggleOrnament(c.Ornament)`, commits via `replaceSingleEvent`.
  - Author `pkg/core/score/command_expression_test.go` covering:
    - `F-03A`: `ToggleArticulationCommand` toggling `tenuto` -> `staccato` (canonical `["staccato", "tenuto"]`) -> `staccato` off (`["tenuto"]`), `UnmarshalCommand` JSON round-trip, and byte-identical 1-step Undo/Redo via `Patch.ApplyReverse`/`ApplyForward`.
    - `F-03B`: `SetFermataCommand` on `KindNote`, `KindChord`, and `KindRest`, replacing `normal` -> `angled`, idempotent re-set `angled` (`changed == false`), clearing with `nil`, `UnmarshalCommand` round-trip (including `"fermata": null`), and byte-identical 1-step Undo/Redo.
    - `F-03C`: `ToggleOrnamentCommand` toggling `mordent` -> `trill` (canonical `["trill", "mordent"]`) -> `mordent` off (`["trill"]`), `UnmarshalCommand` round-trip, and byte-identical 1-step Undo/Redo.
    - `F-03D`: `BatchCommand` combining `ToggleArticulationCommand` + `SetFermataCommand` producing a non-empty `Patch.Touched` diff and unwinding both events byte-identically in 1 Undo step (kills `M-07`).
    - `F-03N1`–`F-03N3`: `ToggleArticulation`/`ToggleOrnament` on `KindRest` -> `ErrInvalidTarget` (kills `M-06`); invalid enum strings and nonexistent `EventID` fail cleanly without mutating state.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(ExpressionCommand|ToggleArticulation|SetFermata|ToggleOrnament|BatchExpression)' ./pkg/core/score/...
  ```
- **`done_when`:** All `F-03A`–`F-03D` and `F-03N1`–`F-03N4` tests pass with `-race`, `command.go` + `command_v2.go` + `command_expression.go` + `apply_expression.go` stay `< 500` LOC, and `pkg/core/score/command_expression.go` exports `ToggleArticulationCommand`, `SetFermataCommand`, and `ToggleOrnamentCommand`.

---

### `SC-04` — Lossless `jw1` Rehearsal Link Expression Records & Legacy Byte-Compatibility
- **`deps`:** `["SC-03"]`
- **`blast_radius`:**
  - `pkg/core/score/jw1.go`
  - `pkg/core/score/jw1_expression.go` *(new — keeps `jw1.go < 500` LOC)*
  - `pkg/core/score/jw1_expression_test.go` *(new — covers `F-01C`, `F-01D`, `M-03`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/jw1_expression.go` with:
    - `jw1EventLoc` (`pIdx`, `sIdx`, `mIdx`, `vIdx`, `evIdx`) struct.
    - `encodeJW1Expressions(b *strings.Builder, s *Score, evSeqMap map[NodeID]int)` emitting `E\t<evSeq>\t<articCSV>\t<fermata>\t<ornCSV>\n` **only** for events where `ev.HasExpressions()` is true (zero `E` lines emitted when a score has no expressions).
    - `parseJW1Expression(s *Score, cols []string, evLocBySeq []jw1EventLoc) error` validating `len(cols) == 5`, bounds-checking `evSeq`, parsing comma-separated `Articulations`, optional `Fermata`, and comma-separated `Ornaments`, and attaching them onto the located `Event` prior to `s.Validate()`.
  - Update `pkg/core/score/jw1.go`:
    - Call `encodeJW1Expressions(&b, s, evSeqMap)` in `serializeJW1`.
    - Populate `evLocBySeq` alongside `evIDBySeq` in `case "V":` and dispatch `case "E":` to `parseJW1Expression` in `parseJW1`.
  - Author `pkg/core/score/jw1_expression_test.go` covering:
    - `F-01C`: existing plain v1/v2 `.jiwa.json` fixtures and `#s=1.` rehearsal links decode cleanly and re-encode **byte-identically** with zero `"articulations"`/`"fermata"`/`"ornaments"` JSON keys and zero `E\t` `jw1` lines (kills `M-03`).
    - `F-01D`: expressive score containing note articulations, chord articulations+lyrics (including colons/pipes in lyric text), rest fermata (`normal`/`angled`/`square`), and note ornaments round-trips losslessly through `RehearsalLinkCodec.Encode`/`Decode` and `EncodeJSON`/`DecodeJSON` with `EqualExpressions == true`.
    - Negative `jw1` cases: malformed `E` line (wrong column count, out-of-bounds `evSeq`, rest with articulation, unsorted/invalid enum) rejected cleanly with `ErrInvalidScore`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(JW1Expression|RehearsalLink|Codec|Abide)' ./pkg/core/score/... ./pkg/core
  ```
- **`done_when`:** All `jw1` expression round-trip, legacy byte-compatibility (`F-01C`, `F-01D`, `M-03`), and golden codec tests pass with `-race`, and `jw1.go` + `jw1_expression.go` stay `< 500` LOC.

---

### `SC-05` — Full Core Race Suite, Purity, Ontology, WASM Compile & Frozen-Boundary Verification Gate
- **`deps`:** `["SC-04"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-1`–`AC-4` and `F-04A`/`F-04N1`/`M-08`).
- **Implementation Requirements:**
  - Run the complete Go test suite with `-race` across `./...`, including `TestStaticCorePurity` and `TestAbideWithMeGolden` (verifying zero regressions in `session`, `playback`, `lint`, `dsl`, `musicxml`, `cli`, and `wasm`).
  - Verify `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` compiles cleanly (without writing `web/public/jiwa-core.wasm` — WASM rebuild belongs strictly to Wave 3 `web-editor-expression`).
  - Run `bizwf ontology check` to confirm 100% compliance with frozen `docs/ontology.cue`.
  - Verify `pillar:editor-commands` Go structural regex matches `ToggleArticulationCommand`, `SetFermataCommand`, and `ToggleOrnamentCommand` in `pkg/core/score/command_expression.go`.
  - Confirm every touched Go non-test file under `pkg/core/{note,score}/` is strictly `<= 500` LOC (`coding-ontology/v1`).
  - Confirm `git diff --name-only` touches **only** `pkg/core/{note,score}/**` (and `docs/epics/articulations-fermata-ornaments/domains/score-core/**`), with zero edits to any frozen or forbidden path (`F-04N1`, kills `M-08`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm && bizwf ontology check && grep -Eq 'type [A-Za-z0-9_]*(Articulation|Fermata|Ornament)[A-Za-z0-9_]*Command struct' pkg/core/score/command*.go && test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/musicxml pkg/core/playback pkg/core/session pkg/core/lint pkg/core/dsl pkg/core/purity_test.go cmd web testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** Every test in `./...` (including `TestStaticCorePurity` and all `F-01*`–`F-04*` fixtures), WASM compile check, `bizwf ontology check`, Go `pillar:editor-commands` regex check, `< 500` LOC check, and frozen-boundary diff check exit `0` with zero warnings or regressions.

# 05b. Implementation Task DAG — `score-core` (`core-ast-dynamics-directions-and-director-notes`)

> **Epic:** `core-ast-dynamics-directions-and-director-notes` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 1)  
> **Bounded Domain:** `score-core` (Wave 1 of 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/codec_test.go`, `cmd/jiwa-cli/main_test.go`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/purity_test.go`, `pkg/core/playback/**`, production `pkg/core/musicxml/*.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs |
| :--- | :--- | :--- | :--- |
| **`SC-01`** | 13-Token `DynamicLevel`, Accent Helpers, `SpanDirection` Model & JSON Codec | `[]` | `AC-1`, `AC-3` |
| **`SC-02`** | `DirectorNote` Entity, `Score.DirectorNotes`, `UniqueIDSpec` & `DirectorNotesSpec` | `["SC-01"]` | `AC-5`, `AC-7` |
| **`SC-03`** | Four New Commands, `Patch`/`Delta` Ordering & Central Reconciliation | `["SC-02"]` | `AC-2`, `AC-4`, `AC-6`, `AC-8`, `AC-9` |
| **`SC-04`** | Comprehensive `score-core` Unit, Boundary, Undo/Redo, `Delta` & `BatchCommand` Tests | `["SC-03"]` | `AC-1`–`AC-9` |
| **`SC-05`** | Mini-DSL `SetDynamicCommand` Emission & Legacy DSL/MusicXML Test Parity | `["SC-03"]` | `AC-10` |
| **`SC-06`** | CLI Integration Parity Tests & Full Purity, Ontology, and Frozen Oracle Certification | `["SC-04", "SC-05"]` | `AC-11`, `AC-12` |

---

## 2. Detailed Task Specifications

### `SC-01` — 13-Token `DynamicLevel`, Accent Helpers, `SpanDirection` Model & JSON Codec
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/score/id.go` *(modify)*
  - `pkg/core/score/direction.go` *(create)*
  - `pkg/core/score/span.go` *(modify — keep `<= 500` LOC)*
  - `pkg/core/score/apply_structure.go` *(modify — normalize span in `applyAddSpan`)*
  - `pkg/core/score/validate.go` *(modify — `SpanIntegritySpec` co-location for `SpanDirection`)*
- **Implementation Requirements:**
  - In `pkg/core/score/id.go`, add `PrefixDirection = "dir"` and `PrefixDirectorNote = "dn"`.
  - Create `pkg/core/score/direction.go` (pure stdlib `fmt`, `strings`, `unicode/utf8`; zero float tokens in code, strings, or comments) owning:
    - `MaxDirectionTextRunes = 120`.
    - All 13 `DynamicLevel` constants (`DynPPP`..`DynFFF`, `DynSFZ`, `DynSF`, `DynFZ`, `DynFP`, `DynSFP`), canonical integer `dynamicVelocities` map (`26, 38, 54, 70, 86, 102, 116, 124, 114, 114, 114, 108, 108`), and receiver methods `IsValid()`, `Velocity()` (default `86`), `IsAccent()`, `IsSustaining()`, `SettleLevel()`, and `ResolveAttackVelocity(activeVel int)` (`sfz`/`sf`/`fz`: `clamp(max(active+28, 114), 1, 127)`; `fp`/`sfp`: `clamp(max(active+22, 108), 1, 127)`).
    - `DirectionCategory` (`technique`, `expression`, `tempo`, `rehearsal`) with `IsValid()` and `DefaultPlacement()` (`above` for `technique`/`tempo`/`rehearsal`, `below` for `expression`).
    - `DirectionPlacement` (`above`, `below`) with `IsValid()`.
    - `Span.IsDirection()`, `Span.EffectivePlacement()`, `Span.Normalize()` (trims text and fills default placement on `SpanDirection`), and `validateDirectionSpan(sp Span) error`.
  - In `pkg/core/score/span.go` (removing the moved `DynamicLevel` block so `span.go` stays `<= 500` LOC):
    - Add `SpanDirection SpanKind = "direction"`.
    - Add `Category DirectionCategory`, `Text string`, and `Placement DirectionPlacement` (`omitempty`) to `Span` and `spanWithoutVoice` inside `Span.MarshalJSON()` (leaving `spanWithVoice` untouched).
    - Update `Span.Prefix()` (`case SpanDirection: return PrefixDirection`), `Span.Equal()` (compare `Category`, `Text`, `Placement`), `Span.Validate()` (reject direction fields on non-direction spans; delegate `case SpanDirection:` to `validateDirectionSpan` forbidding `EndEventID`, `TiePitch`, `Level`, `Direction` and validating category, 1..120 trimmed UTF-8 runes, and empty-or-valid placement), and `reconcileSpans()` (`case SpanDirection: kept = append(kept, sp)` allowing co-located directions on notes, chords, rests, and grace notes while pruning orphans).
  - In `pkg/core/score/apply_structure.go`, update `applyAddSpan` to normalize via `sp := c.Span.Clone().Normalize()`.
  - In `pkg/core/score/validate.go`, add explicit `case SpanDirection:` in `SpanIntegritySpec.IsSatisfiedBy` permitting multiple co-located directions on any live event on the target staff.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/score/... && test "$(wc -l < pkg/core/score/span.go)" -le 500
  ```
- **`done_when`:** `pkg/core/score` compiles and passes all existing tests with `-race`, `span.go` stays `<= 500` LOC, and zero float tokens appear in `pkg/core/score/*.go`.

---

### `SC-02` — `DirectorNote` Entity, `Score.DirectorNotes`, `UniqueIDSpec` & `DirectorNotesSpec`
- **`deps`:** `["SC-01"]`
- **`blast_radius`:**
  - `pkg/core/score/director_note.go` *(create)*
  - `pkg/core/score/score.go` *(modify)*
  - `pkg/core/score/validate.go` *(modify)*
- **Implementation Requirements:**
  - Create `pkg/core/score/director_note.go` owning:
    - `MaxDirectorNoteTextRunes = 280`.
    - `DirectorNote` struct (`NoteID NodeID`, `MeasureID NodeID`, `PartID NodeID` `omitempty`, `Text string`) with rich receiver methods `Clone() DirectorNote`, `Equal(other DirectorNote) bool`, `Normalize() DirectorNote` (trims `Text`), and `Validate() error` (validates optional `NoteID` syntax + `"dn"` prefix, valid `MeasureID`, optional valid `PartID`, and trimmed `Text` in `1..280` UTF-8 runes via `strings.TrimSpace` + `utf8.RuneCountInString`, returning `ErrInvalidScore`).
    - Pure slice helpers `cloneDirectorNotes(src []DirectorNote) []DirectorNote` (returns `nil` when empty) and `directorNotesEqual(a, b []DirectorNote) bool`.
    - `(*Score).reconcileDirectorNotes()` pruning notes whose `MeasureID` is missing from `MeasureMap` or whose non-empty `PartID` is missing from `Parts` (normalizing empty results to `nil`).
    - `DirectorNotesSpec` implementing `Specification[*Score]` checking `dn.Validate()`, live `MeasureID` in `MeasureMap`, and optional live `PartID` in `Parts` (`ErrInvalidScore`).
  - In `pkg/core/score/score.go`, add `DirectorNotes []DirectorNote` with `json:"directorNotes,omitempty"` to `Score` and copy via `cloneDirectorNotes(s.DirectorNotes)` inside `Score.Clone()`.
  - In `pkg/core/score/validate.go`:
    - Extend `UniqueIDSpec.IsSatisfiedBy` to validate every `dn.NoteID` (non-empty, prefix `PrefixDirectorNote`, valid syntax, `< Score.NextID`, globally unique across all score nodes).
    - Register `DirectorNotesSpec{}` at the end of `scoreValidationSpec`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/score/...
  ```
- **`done_when`:** `pkg/core/score` passes all existing tests with `-race`, existing `.jiwa.json` fixtures remain byte-identical (`omitempty`), and `director_note.go` / `validate.go` / `score.go` stay `<= 500` LOC.

---

### `SC-03` — Four New Commands, `Patch`/`Delta` Ordering & Central Reconciliation
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/command.go` *(modify)*
  - `pkg/core/score/command_direction.go` *(create)*
  - `pkg/core/score/apply_direction.go` *(create)*
  - `pkg/core/score/delta.go` *(modify)*
  - `pkg/core/score/apply_helpers.go` *(modify)*
  - `pkg/core/score/command_v2.go` *(modify — keep `<= 500` LOC)*
- **Implementation Requirements:**
  - Create `pkg/core/score/command_direction.go` defining `CmdSetDynamic`, `CmdUpsertDirection`, `CmdUpsertDirectorNote`, `CmdRemoveDirectorNote` and their 4 `Command` structs (`SetDynamicCommand`, `UpsertDirectionCommand`, `UpsertDirectorNoteCommand`, `RemoveDirectorNoteCommand`):
    - `SetDynamicCommand.Level` MUST be `*DynamicLevel` with tag `` `json:"level"` `` (NO `omitempty`).
    - Enforce exact error codes (`ErrInvalidTarget` vs `ErrInvalidSpan` vs `ErrInvalidScore`) per TRD II Section 4.2.
  - Register all four commands in `commandDecoders` inside `pkg/core/score/command.go`.
  - Create `pkg/core/score/apply_direction.go` implementing flat guard-clause handlers (`<= 50` LOC each, `nesting <= 3`):
    - `applySetDynamic`: verify `StartEventID` on `StaffID`; `Level == nil` clears existing dynamic (no-op if absent); non-nil updates existing `SpanDynamic.Level` in-place preserving `SpanID`/`NextID` (no-op if equal) or mints `PrefixDynamic` (`dyn_*`); emits non-structural `Patch` (`SpansChanged: true`, `affected: [measureID]`).
    - `applyUpsertDirection`: verify `StartEventID` on `StaffID`; normalize text and default placement; omit `SpanID` to mint `PrefixDirection` (`dir_*`); provide `SpanID` to update in-place preserving `SpanID` (reject unknown or `Kind != SpanDirection` with `ErrInvalidTarget`; no-op when normalized equal); include both prior and target measure IDs in `affected` if moved; emit non-structural `Patch` (`SpansChanged: true`).
    - `applyUpsertDirectorNote`: verify live `MeasureID` and optional live `PartID` (`ErrInvalidTarget`); omit `NoteID` to mint `PrefixDirectorNote` (`dn_*`); provide `NoteID` to perform full replacement (allowing `PartID: ""` to promote bar-wide; reject missing `NoteID` with `ErrInvalidTarget`; no-op when normalized equal); emit non-structural `Patch` (`DirectorNotesChanged: true`).
    - `applyRemoveDirectorNote`: locate `NoteID` (`ErrInvalidTarget` if missing), remove and normalize empty slice to `nil` via `cloneDirectorNotes`, emit non-structural `Patch` (`DirectorNotesChanged: true`).
  - Update `pkg/core/score/delta.go`:
    - Add `DirectorNotesChanged bool` (`omitempty`) and `DirectorNotes []DirectorNote` (`omitempty`) to `Delta`, populated in `Patch.ToDelta()`.
    - Add `DirectorNotesChanged`, `BeforeDirectorNotes`, and `AfterDirectorNotes` to `Patch`.
    - Apply `if p.DirectorNotesChanged` **before** `if p.StructureChanged { return next }` in both `Patch.ApplyForward()` and `Patch.ApplyReverse()`.
    - Copy `DirectorNotes: cloneDirectorNotes(s.DirectorNotes)` in `cloneScoreShallow()`.
  - Update `pkg/core/score/apply_helpers.go`:
    - Wire `DirectorNotesChanged`, `BeforeDirectorNotes`, `AfterDirectorNotes` into both `buildStructuralPatch()` and `buildDiffPatch()`.
    - Add `syncReconciledPatch(before, next *Score, patch *Patch, affected []string) []string` running `reconcileSpans()` + `mergeStrippedMeasuresIntoPatch()` and `reconcileDirectorNotes()` with the `else if` stale-patch reset guard on both `SpansChanged` and `DirectorNotesChanged`.
  - Update `pkg/core/score/command_v2.go`:
    - Route all 4 new commands in `applyWithoutReconcile`.
    - Delegate post-apply reconciliation in `Score.Apply()` to `syncReconciledPatch(s, next, &patch, affected)` so `command_v2.go` stays `<= 500` LOC.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/score/... && test "$(wc -l < pkg/core/score/command_v2.go)" -le 500
  ```
- **`done_when`:** All 4 commands decode, apply, reconcile, validate, and undo/redo cleanly; `command_v2.go` and every modified file in `pkg/core/score/` stay `<= 500` LOC; `go test -race -count=1 ./pkg/core/score/...` passes.

---

### `SC-04` — Comprehensive `score-core` Unit, Boundary, Undo/Redo, `Delta` & `BatchCommand` Tests
- **`deps`:** `["SC-03"]`
- **`blast_radius`:**
  - `pkg/core/score/direction_test.go` *(create)*
- **Implementation Requirements:**
  - Cover every fixture and mutant-killing case from `03c-test-fixtures.md` Sections 3.1–3.9 (`AC-1` through `AC-9`):
    1. **`AC-1` (`AC1-B1..B7`):** Exhaustive 13-token table verifying `IsValid`, `Velocity`, `IsAccent`, `IsSustaining`, `SettleLevel`, and `ResolveAttackVelocity` at `54`, `86`, `87`, `90`, `110`, `127`, `-50`, plus invalid tokens (`""`, `"ultra-loud"`, `"rfz"`, `"pppp"`, `"SFZ"`).
    2. **`AC-2` (`AC2-B1..B7`):** `SetDynamic` JSON unmarshal (`level: null` vs `""` vs `"ultra-loud"`), marshal preserving `"level":null`, insert (`dyn_*`), in-place replace preserving `SpanID` and `NextID`, idempotent no-op, clear, absent clear no-op, invalid targets, and 3-step Undo/Redo byte-exact JSON checks.
    3. **`AC-3` (`AC3-B1..B9`):** `SpanDirection` JSON serialization without `voiceSlot`, v2.0 byte-identical JSON for tie/slur/dynamic/hairpin, 4-category default placements, 4 co-located directions on one event + rest/grace anchoring, orphan pruning in `reconcileSpans()`, 120 vs 121 multi-byte rune bounds, forbidden cross-kind fields, and wrong `SpanID` prefix.
    4. **`AC-4` (`AC4-B1..B7`):** `UpsertDirection` insert with whitespace trim & omitted placement defaults, in-place update preserving `SpanID`, move across measures returning both affected measure IDs, normalized no-op, unknown & non-direction `spanId` (`ErrInvalidTarget`), `RemoveSpan` + Undo/Redo, and `AddSpan` normalization.
    5. **`AC-5` (`AC5-B1..B4`):** Empty `DirectorNotes` omitted in JSON, bar-wide & part-scoped round-trip, 280 vs 281 multi-byte UTF-8 runes (`♪` / `é`), and trim-before-count validation.
    6. **`AC-6` (`AC6-B1..B7`):** `UpsertDirectorNote` insert, in-place update promoting part-scoped to bar-wide (`partId: ""`), normalized no-op, `RemoveDirectorNote` normalizing last-removed slice to `nil`, and all negative target/text error cases.
    7. **`AC-7` (`AC7-B1..B8`):** Direct `Score.Validate()` tests for missing/wrong-prefix/malformed/duplicate/`>= NextID` `NoteID`, dangling `MeasureID`/`PartID`, and blank/oversized text.
    8. **`AC-8` & `AC-9`:** `DeleteMeasure` and `RemovePart` auto-pruning + single-step Undo/Redo byte-exact restoration; `Score.Clone()` and unrelated `PutEvent`/`SetTempo` deep-copy isolation; `Patch.ToDelta()` projection (present when changed, omitted when unchanged); and `BatchCommand` add-then-prune stale-patch reset tests for both `DirectorNote` and `SpanDirection`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test.*Dynamic|Test.*Direction|Test.*DirectorNote' ./pkg/core/score/...
  ```
- **`done_when`:** All subtests in `direction_test.go` and the full `pkg/core/score/...` suite pass with `-race`.

---

### `SC-05` — Mini-DSL `SetDynamicCommand` Emission & Legacy DSL/MusicXML Test Parity
- **`deps`:** `["SC-03"]`
- **`blast_radius`:**
  - `pkg/core/dsl/dsl.go` *(modify)*
  - `pkg/core/dsl/dsl_test.go` *(modify)*
  - `pkg/core/musicxml/codec_test.go` *(modify — zero edits to production `pkg/core/musicxml/*.go`)*
- **Implementation Requirements:**
  - In `pkg/core/dsl/dsl.go` (`parseNoteDSL`), replace `AddSpanCommand` dynamic emission with `SetDynamicCommand` copying the loop variable first (`lvl := pendingDyn; dynCmd := score.SetDynamicCommand{StaffID: staffID, StartEventID: score.NodeID(createdID), Level: &lvl}`).
  - In `pkg/core/dsl/dsl_test.go`:
    - Update line `151` from `{"@fff c4:4", 1, "@fff"}` to genuinely invalid tokens (`{"@ultra c4:4", 1, "@ultra"}` and `{"@rfz c4:4", 1, "@rfz"}`).
    - Add positive unit tests covering `@sfz`, `@SFZ`, `@fp`, `@ppp`, `@fff`, and multi-note `"@ppp c4:4 @fff d4:4"` verifying two distinct `SetDynamicCommand`s with non-aliased `DynPPP` and `DynFFF` levels that apply and validate cleanly.
  - In `pkg/core/musicxml/codec_test.go`:
    - Update line `86` in the warning-matrix fixture from `<dynamics><sfz/></dynamics>` to `<dynamics><rfz/></dynamics>` so `WarnDynamicCoerced` continues to be verified without editing production `pkg/core/musicxml/*.go`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/dsl/... ./pkg/core/musicxml/...
  ```
- **`done_when`:** Both `pkg/core/dsl` and `pkg/core/musicxml` suites pass with `-race`, `dsl.go` stays `<= 500` LOC, and zero production files in `pkg/core/musicxml/` are modified.

---

### `SC-06` — CLI Integration Parity Tests & Full Purity, Ontology, and Frozen Oracle Certification
- **`deps`:** `["SC-04", "SC-05"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main_test.go` *(modify — zero edits to `cmd/jiwa-cli/main.go`)*
- **Implementation Requirements:**
  - Add CLI integration tests in `cmd/jiwa-cli/main_test.go` covering `AC-12`:
    1. `replay` + `validate` for a script exercising all 13 dynamics via `SetDynamic`, in-place replace, explicit `level: null` clear, `UpsertDirection` (insert, co-location with omitted placement, in-place update), `RemoveSpan`, `UpsertDirectorNote` (bar-wide, part-scoped, in-place update), `RemoveDirectorNote`, and `DeleteMeasure` pruning.
    2. `undo` and `redo` verification confirming byte-identical score JSON across the log.
    3. Negative CLI cases (`SetDynamic` with `"ultra-loud"`, `UpsertDirection` with `"   "`, `UpsertDirectorNote` with missing `measureId`) exiting non-zero and emitting typed `DomainError` JSON (`ErrInvalidSpan` / `ErrInvalidTarget`) on stderr.
  - Run all deterministic verification gates:
    - Full Go core & CLI race suite (`go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...`) including `TestStaticCorePurity`.
    - Static zero-float scan across non-test `pkg/core/{measure,note,score,lint,dsl,musicxml}/*.go` (including string literals and block comments).
    - LOC ceiling check (`<= 500` LOC on all modified/created non-test Go files).
    - `bizwf ontology check --json` (`status: "ok"`, `0` diagnostics, `docs/ontology.cue` unmodified).
    - Protected-path diff check confirming zero changes to forbidden/out-of-scope files.
    - Frozen goal oracle `./scripts/goal-expressive-directions-oracle.sh` confirming `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, and `check:corpus-and-ontology-zero-regression` all PASS (`>= 3/11`, `BIZWF_ORACLE_METRIC >= 27.27`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/... && \
  ! grep -rnE '\bfloat(32|64)\b' pkg/core/measure pkg/core/note pkg/core/score pkg/core/lint pkg/core/dsl pkg/core/musicxml --include='*.go' --exclude='*_test.go' && \
  bizwf ontology check --json && \
  test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/purity_test.go pkg/core/playback pkg/core/musicxml/codec.go pkg/core/musicxml/import*.go pkg/core/musicxml/export*.go cmd/jiwa-cli/main.go cmd/jiwa-wasm web testdata/corpus scripts/goal-expressive-directions-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-expressive-directions-oracle.sh || true) | grep -E 'BIZWF_ORACLE_METRIC=|EXPRESSIVE_DIRECTIONS_SUMMARY:|FAIL check:(ast-|corpus-)'
  ```
- **`done_when`:** All Go tests and `TestStaticCorePurity` pass with `-race`, zero float tokens exist, `bizwf ontology check --json` reports `status: "ok"`, zero protected paths are touched, and `./scripts/goal-expressive-directions-oracle.sh` passes `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, and `check:corpus-and-ontology-zero-regression` (`>= 3/11`, `BIZWF_ORACLE_METRIC >= 27.27`).

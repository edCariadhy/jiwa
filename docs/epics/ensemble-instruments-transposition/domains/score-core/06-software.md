# 06. Software Delivery — `score-core` (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Status:** Complete — ready for Tech Lead review  
> **Exclusive Write Scope:** `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`  
> **Upstream Specs:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## 1. Summary of Changes

All five tasks (`SC-01` through `SC-05`) were implemented via TDD Red-Green-Refactor strictly inside `score-core`'s pure stdlib-only write scope:

- **`SC-01` — 12 Canonical `PartRole`s, `PartTransposition` Integer Lattice, `Part` Schema, Validation, Deep Clone & Diff Sensitivity**
  - Updated [`pkg/core/score/score.go`](../../../../../pkg/core/score/score.go) to declare all 12 canonical `PartRole` constants with explicit `Role<Name> PartRole = "<slug>"` syntax (`soprano`, `alto`, `tenor`, `bass`, `piano`, `melody`, `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`), extend `IsValid()` while keeping `IsVocal()` strictly SATB, declare `PresetStringQuartet` and `PresetClarinetPiano`, and add `(*Score).ActivePartKeySignature(partIdx, measureIdx)`.
  - Added [`pkg/core/score/transposition.go`](../../../../../pkg/core/score/transposition.go) defining bounds constants, `PartTransposition` (`omitempty`), `NewPartTranspositionFromChromatic` (folding octave overflow into `OctaveChange`), nil-safe methods (`IsZero`, `Normalize`, `Clone`, `Equal`, `Validate`, `Semitones`, `DiatonicSteps`, `FifthsDelta`, `WrittenKeySignature`, `ConcertKeySignature`), and pure integer helpers (`canonicalFifthsForChromatic`, `wrapFifths`, `absInt`).
  - Updated [`pkg/core/score/part.go`](../../../../../pkg/core/score/part.go) to add `Transpose *PartTransposition` (`json:"transpose,omitempty"`), deep-copy in `Part.Clone()`, and validate in `Part.Validate()` while enforcing `RolePiano == 2` staves and `RoleOrgan in 1..2` staves.
  - Updated [`pkg/core/score/delta.go`](../../../../../pkg/core/score/delta.go) to clone `Transpose` in `cloneScoreShallow`.
  - Updated [`pkg/core/score/apply_helpers.go`](../../../../../pkg/core/score/apply_helpers.go) to compare `!a[i].Transpose.Equal(b[i].Transpose)` in `partsStructureEqual`.
  - Added [`pkg/core/score/transposition_test.go`](../../../../../pkg/core/score/transposition_test.go) (`FIX-AC1-01`, `FIX-AC1-02`, `FIX-AC2-01..04`, `FIX-AC3-04`).

- **`SC-02` — Chamber Presets, Typed Ensemble Commands & Atomic Undo/Redo**
  - Updated [`pkg/core/score/factory.go`](../../../../../pkg/core/score/factory.go) with `partTemplate.transpose`, `PresetStringQuartet`, and `PresetClarinetPiano`, cloning template transpositions onto constructed parts.
  - Added [`pkg/core/score/command_ensemble.go`](../../../../../pkg/core/score/command_ensemble.go) defining `CmdSetPartInstrument`, `CmdSetPartTransposition`, `SetPartInstrumentCommand`, and `SetPartTranspositionCommand`.
  - Added [`pkg/core/score/apply_ensemble.go`](../../../../../pkg/core/score/apply_ensemble.go) implementing `applySetPartInstrument` (rest-filled bass 2nd-staff synthesis for 1-staff -> `RolePiano`, non-destructive 2-staff retention for 2-staff -> non-piano, idempotent no-op, `buildStructuralPatch`) and `applySetPartTransposition` (zero normalization to `nil`, written pitches preserved, idempotent no-op, `buildStructuralPatch`).
  - Registered decoders in [`pkg/core/score/command.go`](../../../../../pkg/core/score/command.go), extended `AddPartCommand` with `Transpose` and dispatched both new commands in [`pkg/core/score/command_v2.go`](../../../../../pkg/core/score/command_v2.go), and stored `c.Transpose.Normalize()` in [`pkg/core/score/apply_structure.go`](../../../../../pkg/core/score/apply_structure.go).
  - Added [`pkg/core/score/command_ensemble_test.go`](../../../../../pkg/core/score/command_ensemble_test.go) (`FIX-AC3-01..03`).

- **`SC-03` — Written-Key Propagation & `ChoralLinter` Isolation + Vocal Shift**
  - Switched `ResolveNearestOctaveForVoice` ([`pkg/core/score/score.go`](../../../../../pkg/core/score/score.go)), `applyTransposeEvent` ([`pkg/core/score/apply_event.go`](../../../../../pkg/core/score/apply_event.go)), and `resolveDslPitch` ([`pkg/core/dsl/lyric.go`](../../../../../pkg/core/dsl/lyric.go)) to `ActivePartKeySignature(partIdx, measureIdx)`.
  - Updated [`pkg/core/lint/lint.go`](../../../../../pkg/core/lint/lint.go) to apply `partShift := p.Transpose.Semitones()` to vocal `topMIDI`, `bottomMIDI`, and `vocalSpan.midi` while keeping `tiePrev`/`tieNext` lookups keyed on `writtenMIDI`.
  - Added written-key DSL tests in [`pkg/core/dsl/dsl_test.go`](../../../../../pkg/core/dsl/dsl_test.go) and instrumental isolation + transposed vocal tie-coalescing tests in [`pkg/core/lint/lint_test.go`](../../../../../pkg/core/lint/lint_test.go).

- **`SC-04` — Backward-Compatible 5/6-Column `JW1` Codec & 12-Role `RehearsalLinkParams`**
  - Added [`pkg/core/score/jw1_ensemble.go`](../../../../../pkg/core/score/jw1_ensemble.go) with `formatJW1PartTranspose` and `parseJW1PartTranspose`.
  - Updated [`pkg/core/score/jw1.go`](../../../../../pkg/core/score/jw1.go) to emit legacy 5-column `P\t` lines when `Transpose == nil`, append optional 6th column `tr=<d>:<c>:<o>` when transposed, and decode both 5- and 6-column formats.
  - Updated [`pkg/core/score/rehearsal_link.go`](../../../../../pkg/core/score/rehearsal_link.go) to accept all 12 valid `PartRole` values in `RehearsalLinkParams.Validate`.
  - Added [`pkg/core/score/jw1_ensemble_test.go`](../../../../../pkg/core/score/jw1_ensemble_test.go) (`FIX-AC2-05`).

---

## 2. File Inventory & LOC Budget (`<= 500` LOC)

| File | LOC | Status |
| :--- | :---: | :--- |
| `pkg/core/score/score.go` | 318 | Modified |
| `pkg/core/score/transposition.go` | 177 | New |
| `pkg/core/score/part.go` | 319 | Modified |
| `pkg/core/score/delta.go` | 353 | Modified |
| `pkg/core/score/apply_helpers.go` | 253 | Modified |
| `pkg/core/score/factory.go` | 182 | Modified |
| `pkg/core/score/command_ensemble.go` | 44 | New |
| `pkg/core/score/apply_ensemble.go` | 78 | New |
| `pkg/core/score/command.go` | 448 | Modified |
| `pkg/core/score/command_v2.go` | 487 | Modified |
| `pkg/core/score/apply_structure.go` | 244 | Modified |
| `pkg/core/score/apply_event.go` | 476 | Modified |
| `pkg/core/score/jw1_ensemble.go` | 40 | New |
| `pkg/core/score/jw1.go` | 494 | Modified |
| `pkg/core/score/rehearsal_link.go` | 344 | Modified |
| `pkg/core/lint/lint.go` | 400 | Modified |
| `pkg/core/dsl/lyric.go` | 218 | Modified |

---

## 3. Verification Oracle Evidence

All `score-core` tasks and repository verification gates passed:

- **TDD Red Phase:** Confirmed compilation failure on new test suites before domain implementation.
- **`go test -race -count=1 ./...` — PASS** (11/11 packages):
  - `cmd/jiwa-cli` (`15.545s`), `cmd/jiwa-wasm` (`7.866s`)
  - `pkg/core` (`1.201s`), `pkg/core/dsl` (`1.032s`), `pkg/core/lint` (`1.023s`), `pkg/core/measure` (`1.029s`), `pkg/core/musicxml` (`15.865s`), `pkg/core/note` (`1.021s`), `pkg/core/playback` (`1.403s`), `pkg/core/score` (`1.381s`), `pkg/core/session` (`1.346s`)
- **`GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` — PASS**
- **`bizwf ontology check` — PASS** (`OK ontology check passed (165 files checked)`)
- **Oracle Regex Checks — PASS:**
  - `PartRole` constants in `pkg/core/score/score.go`: `12` (`>= 9`)
  - `type SetPart(Instrument|Transposition)Command struct` in `pkg/core/score/command*.go`: matched
- **Frozen-Path Diff Check:** 0 diffs across `docs/ontology.cue`, `pkg/core/measure`, `pkg/core/note`, `pkg/core/musicxml`, `pkg/core/playback`, `pkg/core/session`, `pkg/core/purity_test.go`, `cmd`, `testdata/corpus`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`.
- **Workspace Note:** Concurrent Wave 1 `engraver-mei-playback` edits under `web/` (`web/src/contracts/*`, `web/src/editor/domain/rehearsalState.ts`, `web/src/engraver/*`) were left completely untouched.
- **CI Self-Heal Attempt 1/3 (PR #59, `be7db24`):** Initial commit `be7db24` accidentally swept 12 in-flight `web/` files from concurrent Wave 1 `engraver-mei-playback`, causing `tsc --noEmit` to fail with 5 `TS2322` errors in `src/playback/{core/mixAndStage.ts,core/policies.ts,webAudioPlayer.ts}`. Rebuilt `epic/ensemble-instruments-transposition/05-score-core-impl` from `origin/main` (`e2cddd1`) inside an isolated temporary worktree so `web/**` matches `origin/main` byte-for-byte and PR #59 contains **only** `pkg/core/{score,lint,dsl}/**` and `docs/epics/ensemble-instruments-transposition/**`. PR #60 (`6f1d098`, `engraver-mei-playback`) retains its full `web/**` changes untouched.

---

## 4. Fixture Coverage (`AC-1`–`AC-4`)

- `FIX-AC1-01` (`TestPartRoleTaxonomyAndVocalIsolation`): all 12 roles valid; `IsVocal()` true strictly for SATB.
- `FIX-AC1-02` (`TestPartStaffCountValidationMatrix`): `piano` requires 2 staves; `organ` accepts 1–2 and rejects 3+; strings/winds accept 1–2.
- `FIX-AC1-03` (`TestChoralLinterSkipsInstrumentsAndShiftsTransposedVocal`): `violin`+`cello` parallel octaves yield 0 findings; transposed Bb `soprano` evaluates sounding MIDI (`written - 2`) with written-MIDI tie coalescing.
- `FIX-AC2-01` (`TestPartTranspositionLatticeAndConstructors`): exact integer math across Concert C, Bb, F, Eb, A, Octave Down, chromatic-only fifths, `NewPartTranspositionFromChromatic` octave folding, and `wrapFifths`.
- `FIX-AC2-02` (`TestPartTranspositionValidationBoundaries`): rejects non-nil zero struct, out-of-bounds fields/semitones, and inconsistent intervals.
- `FIX-AC2-03` (`TestCloneAndDiffTransposePreservation`): `cloneScoreShallow` preserves `Transpose`; `Part.Clone` avoids aliasing; `partsStructureEqual` detects `Transpose` diffs.
- `FIX-AC2-04` (`TestTransposeJSONBackwardCompatibility`): legacy JSON omits `"transpose"`; transposed JSON round-trips losslessly.
- `FIX-AC2-05` (`TestJW1EnsemblePartTranspositionRoundTrip`, `TestRehearsalLinkParamsAcceptsAll12Roles`, `TestJW1EnsembleMalformedTransposeRejected`): 5/6-column `P\t` compatibility, byte-identical legacy `#s=1.` hash, 12-role focus validation, and negative tuple rejection.
- `FIX-AC3-01..02` (`TestEnsemblePresetsStringQuartetAndClarinetPiano`): both chamber presets validate via `NewPreset` and `InitEnsemblePresetCommand`.
- `FIX-AC3-03` (`TestSetPartInstrumentCommandAndUndoRedo`, `TestSetPartTranspositionCommandAndUndoRedo`, `TestAddPartTransposeAndUnmarshalEnsembleCommands`): JSON decoding, `StructureChanged: true`, 2nd-staff synthesis, non-destructive retention, zero normalization, `BatchCommand` diff detection, and byte-identical 1-step Undo/Redo.
- `FIX-AC3-04` (`TestPartTranspositionWrittenKeyResolution`, `dsl_test.go`): `ActivePartKeySignature`, `ResolveNearestOctaveForVoice`, `applyTransposeEvent`, and Note DSL resolve against written F major (`-1`) for Bb Clarinet in concert Eb (`-3`).
- `FIX-AC4-01`: `TestStaticCorePurity`, `bizwf ontology check`, WASM compile, LOC ceilings (`<= 500`), and frozen-path guard all pass.

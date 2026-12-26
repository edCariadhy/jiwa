# 05b. Implementation Task DAG — `score-core` (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`SC-01`** | 12 Canonical `PartRole`s, `PartTransposition` Integer Lattice, `Part` Schema, Validation, Deep Clone & Diff Sensitivity | `[]` | `AC-1`, `AC-2` (`FIX-AC1-01`, `FIX-AC1-02`, `FIX-AC2-01..04`) |
| **`SC-02`** | Chamber Presets (`PresetStringQuartet`, `PresetClarinetPiano`), Typed Ensemble Commands (`SetPartInstrument`, `SetPartTransposition`, `AddPart.Transpose`) & Undo/Redo | `["SC-01"]` | `AC-3` (`FIX-AC3-01..03`) |
| **`SC-03`** | Written-Key Propagation (`ActivePartKeySignature` in Note Entry, `TransposeEvent`, `dsl/lyric.go`) & `ChoralLinter` Isolation + Vocal Shift | `["SC-02"]` | `AC-1`, `AC-3` (`FIX-AC1-03`, `FIX-AC3-04`) |
| **`SC-04`** | Backward-Compatible 5/6-Column `JW1` Part Transposition Codec & 12-Role `RehearsalLinkParams` | `["SC-02"]` | `AC-2` (`FIX-AC2-05`) |
| **`SC-05`** | Full Core Race Suite, Purity, Ontology, WASM Compile, Oracle Regexes, LOC Ceilings & Frozen-Boundary Gate | `["SC-03", "SC-04"]` | `AC-4` (`FIX-AC4-01`) |

---

## 2. Detailed Task Specifications

### `SC-01` — 12 Canonical `PartRole`s, `PartTransposition` Integer Lattice, `Part` Schema, Validation, Deep Clone & Diff Sensitivity
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/score/score.go` *(add 6 `PartRole`s, update `IsValid()`, add `PresetStringQuartet`/`PresetClarinetPiano`, add `ActivePartKeySignature`)*
  - `pkg/core/score/transposition.go` *(new)*
  - `pkg/core/score/part.go` *(add `Transpose *PartTransposition`, deep-copy in `Part.Clone()`, validate in `Part.Validate()`)*
  - `pkg/core/score/delta.go` *(copy `Transpose: p.Transpose.Clone()` in `cloneScoreShallow`)*
  - `pkg/core/score/apply_helpers.go` *(compare `!a[i].Transpose.Equal(b[i].Transpose)` in `partsStructureEqual`)*
  - `pkg/core/score/transposition_test.go` *(new — covers `FIX-AC1-01`, `FIX-AC1-02`, `FIX-AC2-01..04`)*
- **Implementation Requirements:**
  - In `pkg/core/score/score.go`:
    - Declare all 12 canonical roles with explicit `Role<Name> PartRole = "<slug>"` syntax (`RoleSoprano`, `RoleAlto`, `RoleTenor`, `RoleBass`, `RolePiano`, `RoleMelody`, `RoleViolin`, `RoleViola`, `RoleCello`, `RoleClarinet`, `RoleHorn`, `RoleOrgan`) so `pillar:ensemble-instruments-transposition` detects `12 >= 9` constants.
    - Update `PartRole.IsValid()` for all 12 roles; keep `PartRole.IsVocal()` true strictly for `{soprano, alto, tenor, bass}` (`FIX-AC1-01`).
    - Add `PresetStringQuartet EnsemblePreset = "string-quartet"` and `PresetClarinetPiano EnsemblePreset = "clarinet-piano"`.
    - Add `(*Score).ActivePartKeySignature(partIdx, measureIdx int) note.KeySignature`.
  - Author `pkg/core/score/transposition.go` defining:
    - Bounds constants (`Min/MaxTranspositionDiatonic = ±14`, `Chromatic = ±24`, `OctaveChange = ±2`, `Semitones = ±36`).
    - `PartTransposition` struct (`Diatonic`, `Chromatic`, `OctaveChange` with `omitempty` JSON tags).
    - Nil-safe methods: `IsZero()`, `Normalize()`, `Clone()`, `Equal(other)`, `Validate()`, `Semitones()`, `DiatonicSteps()`, `FifthsDelta()`, `WrittenKeySignature(concert)`, `ConcertKeySignature(written)`.
    - Pure integer helpers: `NewPartTranspositionFromChromatic(chromatic int) *PartTransposition` (folds octave overflow and computes exact `(7*rem - f) / 12`), `canonicalFifthsForChromatic(c int) int`, and `wrapFifths(f int) int` into `[-7..+7]`.
  - In `pkg/core/score/part.go`:
    - Add `Transpose *PartTransposition` (`json:"transpose,omitempty"`) to `Part`.
    - Copy `Transpose: p.Transpose.Clone()` in `Part.Clone()`.
    - Validate `p.Transpose.Validate()` in `Part.Validate()`, preserving `RolePiano == 2` staves and `RoleOrgan in 1..2` staves (`FIX-AC1-02`).
  - In `pkg/core/score/delta.go`: copy `Transpose: p.Transpose.Clone()` inside `cloneScoreShallow` (`FIX-AC2-03`).
  - In `pkg/core/score/apply_helpers.go`: compare `!a[i].Transpose.Equal(b[i].Transpose)` inside `partsStructureEqual` (`FIX-AC2-03`).
  - Author `pkg/core/score/transposition_test.go` covering:
    - `FIX-AC1-01`: all 12 roles valid; `IsVocal()` true strictly for SATB.
    - `FIX-AC1-02`: staff-count validation matrix (`piano` 1/2/3, `organ` 1/2/3, strings/winds 1/2/3).
    - `FIX-AC2-01`: exact integer lattice table across Concert C, Bb, F, Eb, A, Octave Down, plus `NewPartTranspositionFromChromatic` (`-2`, `-3`, `-7`, `-9`, `-12`, `-14`) and `wrapFifths` wrap-around (`+8 -> -4`, `-8 -> +4`).
    - `FIX-AC2-02`: non-nil zero struct rejection, out-of-bounds `Diatonic`/`Chromatic`/`OctaveChange`/`Semitones()`, and inconsistent `(1, 10, 0)` interval rejection.
    - `FIX-AC2-03`: non-structural edit (`SetEventPitchCommand`) preserves `Part.Transpose` through `cloneScoreShallow`, and `partsStructureEqual` returns `false` when only `Transpose` differs.
    - `FIX-AC2-04`: legacy `.jiwa.json` without `transpose` decodes to `nil` and re-encodes without `"transpose"`; transposed part round-trips losslessly.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(PartRole|PartTransposition|PartStaffCount|CloneAndDiffTranspose|TransposeJSON)' ./pkg/core/score/...
  ```
- **`done_when`:** All `FIX-AC1-01`, `FIX-AC1-02`, and `FIX-AC2-01..04` tests pass with `-race`, zero `float32`/`float64` identifiers exist, and all touched files remain `<= 500` LOC.

---

### `SC-02` — Chamber Presets (`PresetStringQuartet`, `PresetClarinetPiano`), Typed Ensemble Commands (`SetPartInstrument`, `SetPartTransposition`, `AddPart.Transpose`) & Undo/Redo
- **`deps`:** `["SC-01"]`
- **`blast_radius`:**
  - `pkg/core/score/factory.go` *(add `transpose` on `partTemplate`, `PresetStringQuartet`, `PresetClarinetPiano`)*
  - `pkg/core/score/command_ensemble.go` *(new)*
  - `pkg/core/score/apply_ensemble.go` *(new)*
  - `pkg/core/score/command.go` *(register 2 commands in `commandDecoders`)*
  - `pkg/core/score/command_v2.go` *(add `Transpose` on `AddPartCommand` + validate; dispatch 2 commands in `applyWithoutReconcile`)*
  - `pkg/core/score/apply_structure.go` *(assign `Transpose: c.Transpose.Normalize()` in `applyAddPart`)*
  - `pkg/core/score/command_ensemble_test.go` *(new — covers `FIX-AC3-01..03`)*
- **Implementation Requirements:**
  - In `pkg/core/score/factory.go`:
    - Add `transpose *PartTransposition` to `partTemplate` and clone it onto constructed `Part`s inside `NewPreset`.
    - Add `PresetStringQuartet` (Violin I treble, Violin II treble, Viola alto, Cello bass; all `Transpose == nil`; `FIX-AC3-01`) and `PresetClarinetPiano` (Bb Clarinet treble `{-1, -2, 0}` + Piano treble/bass `nil`; `FIX-AC3-02`).
  - Author `pkg/core/score/command_ensemble.go`:
    - Export `CmdSetPartInstrument = "SetPartInstrument"`, `CmdSetPartTransposition = "SetPartTransposition"`, `SetPartInstrumentCommand`, and `SetPartTranspositionCommand` implementing `Command` (`CommandType()`, `Validate()`).
  - Author `pkg/core/score/apply_ensemble.go`:
    - Implement `applySetPartInstrument`: updates role and optional `*string` `Name`/`ShortName`; when switching 1-staff -> `RolePiano`, deterministically synthesizes a rest-filled `ClefBass` 2nd staff across `next.MeasureMap`; when switching 2-staff -> another role (e.g., `RoleOrgan`), retains both staves non-destructively; returns idempotent no-op when unchanged; commits via `buildStructuralPatch` (`StructureChanged: true`).
    - Implement `applySetPartTransposition`: normalizes zero `(0, 0, 0)` to `nil`; preserves written event pitches unchanged; returns idempotent no-op when equal; commits via `buildStructuralPatch` (`StructureChanged: true`).
  - Register `CmdSetPartInstrument` and `CmdSetPartTransposition` in `commandDecoders` (`command.go`) and dispatch both in `Score.applyWithoutReconcile` (`command_v2.go`).
  - Extend `AddPartCommand` (`command_v2.go` & `apply_structure.go`) with optional `Transpose *PartTransposition` (`json:"transpose,omitempty"`), validating and storing `c.Transpose.Normalize()`.
  - Author `pkg/core/score/command_ensemble_test.go` covering:
    - `FIX-AC3-01` & `FIX-AC3-02`: `NewPreset` and `InitEnsemblePresetCommand` for `PresetStringQuartet` and `PresetClarinetPiano` pass `Score.Validate()` with exact roles, clefs, staff counts, and transpositions.
    - `FIX-AC3-03`: `UnmarshalCommand` JSON round-trip for both new commands + extended `AddPartCommand`; `StructureChanged == true`; 1-staff `melody -> piano` 2nd-staff synthesis and byte-identical 1-step Undo/Redo; 2-staff `piano -> organ` non-destructive retention; `SetPartTransposition` preserving written `C5`, normalizing `{0,0,0}` to `nil`, clearing to Concert C, and byte-identical 1-step Undo/Redo (standalone and inside `BatchCommand`); invalid `partId`, invalid `role`, and out-of-range transposition rejections with zero mutation.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(EnsemblePreset|SetPartInstrument|SetPartTransposition|AddPartTranspose|UnmarshalEnsemble)' ./pkg/core/score/...
  ```
- **`done_when`:** All `FIX-AC3-01..03` tests pass with `-race`, and `factory.go`, `command_ensemble.go`, `apply_ensemble.go`, `command.go`, `command_v2.go`, and `apply_structure.go` all stay `<= 500` LOC.

---

### `SC-03` — Written-Key Propagation (`ActivePartKeySignature` in Note Entry, `TransposeEvent`, `dsl/lyric.go`) & `ChoralLinter` Isolation + Vocal Shift
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/score.go` *(update `ResolveNearestOctaveForVoice` to call `s.ActivePartKeySignature(partIdx, measureIdx)`)*
  - `pkg/core/score/apply_event.go` *(update `applyTransposeEvent` to call `s.ActivePartKeySignature(pIdx, mIdx)`)*
  - `pkg/core/dsl/lyric.go` *(update `resolveDslPitch` to call `s.ActivePartKeySignature(pIdx, mIdx)`)*
  - `pkg/core/lint/lint.go` *(apply `partShift := p.Transpose.Semitones()` to vocal `vocalSpan`/`voiceLeadSpan` MIDI while preserving written-MIDI tie lookup)*
  - `pkg/core/score/transposition_test.go` *(add `FIX-AC3-04` tests for `ResolveNearestOctaveForVoice` and `TransposeEventCommand`)*
  - `pkg/core/dsl/dsl_test.go` *(add `FIX-AC3-04` test for transposed part Note-DSL pitch/degree resolution)*
  - `pkg/core/lint/lint_test.go` *(add `FIX-AC1-03` tests for instrumental parallel-octave/fifth silence and transposed vocal MIDI shift + tied-note coalescing)*
- **Implementation Requirements:**
  - Wire `s.ActivePartKeySignature(partIdx, measureIdx)` into `ResolveNearestOctaveForVoice` (`score.go`), `applyTransposeEvent` (`apply_event.go`), and `resolveDslPitch` (`dsl/lyric.go`).
  - In `pkg/core/lint/lint.go`: compute `partShift := p.Transpose.Semitones()` for each vocal part, keep `tiePrev`/`tieNext` lookup keyed on `writtenMIDI := pt.MIDI()`, and store sounding MIDI (`writtenMIDI + partShift`, `top.MIDI() + partShift`, `bot.MIDI() + partShift`) for tessitura, strain, voice-crossing, and parallel-fifth/octave checks.
  - Add targeted unit tests proving:
    - `FIX-AC3-04`: on Bb Clarinet (`-1, -2, 0`) in concert Eb (`-3`), `ActivePartKeySignature(0, 0)` returns written F major (`-1`); `PutEvent` (`PitchInput`), `TransposeEventCommand`, and `DslParser.Parse` resolve written `B` -> `Bb`, `E` -> `E` natural, and degree `4` -> `Bb`.
    - `FIX-AC1-03`: `violin` + `cello` in parallel octaves/fifths produce 0 lint findings; transposed `soprano` (`-1, -2, 0`) evaluates sounding MIDI (`written - 2`) cleanly including across tied vocal notes.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/score/... ./pkg/core/lint/... ./pkg/core/dsl/...
  ```
- **`done_when`:** All `FIX-AC1-03` and `FIX-AC3-04` tests pass with `-race`, and `score.go`, `apply_event.go`, `dsl/lyric.go`, and `lint/lint.go` remain `<= 500` LOC.

---

### `SC-04` — Backward-Compatible 5/6-Column `JW1` Part Transposition Codec & 12-Role `RehearsalLinkParams`
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/jw1_ensemble.go` *(new — keeps `jw1.go <= 500` LOC)*
  - `pkg/core/score/jw1.go` *(emit optional 6th column `tr=<d>:<c>:<o>` on `P\t` lines; decode 5- and 6-column `P\t` lines)*
  - `pkg/core/score/rehearsal_link.go` *(accept all 12 `PartRole`s in `RehearsalLinkParams.Validate`)*
  - `pkg/core/score/jw1_ensemble_test.go` *(new — covers `FIX-AC2-05`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/jw1_ensemble.go` with `formatJW1PartTranspose(tr *PartTransposition) string` and `parseJW1PartTranspose(col string) (*PartTransposition, error)`.
  - Update `pkg/core/score/jw1.go`:
    - Emit legacy 5-column `P\t` line when `p.Transpose == nil` (byte-identical to existing `#s=1.` links).
    - Append `\ttr=<d>:<c>:<o>` as 6th column when `p.Transpose != nil`.
    - Accept `len(cols) == 5 || len(cols) == 6` in `parseJW1`, parsing and validating `cols[5]` when present.
  - Update `pkg/core/score/rehearsal_link.go` so `RehearsalLinkParams.Validate` accepts `""`, `"all"`, legacy aliases `"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, and every valid `PartRole` (`PartRole(p.Focus).IsValid()`).
  - Author `pkg/core/score/jw1_ensemble_test.go` covering `FIX-AC2-05`:
    - Legacy untransposed score encodes 5-column `P\t` and re-encodes `#s=1.` byte-identically.
    - `PresetClarinetPiano` and `PresetStringQuartet` round-trip losslessly through `RehearsalLinkCodec.Encode`/`Decode` with `tr=-1:-2:0` on Bb Clarinet and 5-column `P\t` on Concert C parts.
    - Every one of the 12 canonical `PartRole`s validates as `RehearsalLinkParams.Focus`, while unknown focus strings fail with `ErrInvalidTarget`.
    - Malformed 6th columns (`tr=bad`, `tr=0:0:0`, `tr=1:2`, `foo=1:2:0`, out-of-range `tr=0:0:9`) fail decode cleanly.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(JW1Ensemble|RehearsalLink|Codec|Abide)' ./pkg/core/score/... ./pkg/core
  ```
- **`done_when`:** All `FIX-AC2-05` round-trip, backward-compatibility, and negative decode tests pass with `-race`, and `jw1.go` + `jw1_ensemble.go` + `rehearsal_link.go` remain `<= 500` LOC.

---

### `SC-05` — Full Core Race Suite, Purity, Ontology, WASM Compile, Oracle Regexes, LOC Ceilings & Frozen-Boundary Gate
- **`deps`:** `["SC-03", "SC-04"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-1`–`AC-4` and `FIX-AC4-01`).
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./...`, including `TestStaticCorePurity` and `TestAbideWithMeGolden`, proving zero regressions across all Go packages.
  - Verify `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` compiles cleanly (without modifying `web/public/jiwa-core.wasm` — binary rebuild belongs to Wave 3 `web-editor-ensemble`).
  - Run `bizwf ontology check` to confirm 100% compliance with frozen `docs/ontology.cue`.
  - Confirm `pillar:ensemble-instruments-transposition` `PartRole` regex finds `>= 9` (exact 12) constants in `pkg/core/score/score.go`, and `pillar:editor-commands` finds `SetPartInstrumentCommand` and `SetPartTranspositionCommand` in `pkg/core/score/command*.go`.
  - Confirm every touched non-test Go file under `pkg/core/{score,lint,dsl}/` stays strictly `<= 500` LOC (`coding-ontology/v1`).
  - Confirm `git diff --name-only` touches **only** `pkg/core/{score,lint,dsl}/**` (and `docs/epics/ensemble-instruments-transposition/domains/score-core/**`), with zero edits to any frozen or forbidden path (`FIX-AC4-01`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm && bizwf ontology check && test "$(grep -Ec '\bRole[A-Z][A-Za-z0-9_]*[[:space:]]+PartRole[[:space:]]*=' pkg/core/score/score.go)" -ge 9 && grep -Eq 'type SetPart(Instrument|Transposition)Command struct' pkg/core/score/command*.go && test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/note pkg/core/musicxml pkg/core/playback pkg/core/session pkg/core/purity_test.go cmd web testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All tests, WASM compile, `bizwf ontology check`, oracle regex gates, LOC ceilings (`<= 500`), and frozen-path guard pass with exit code `0` (`AC-1`–`AC-4`, `FIX-AC4-01`).

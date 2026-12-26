# 05b. Implementation Task DAG — `score-core` (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/score/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures / Mutants |
| :--- | :--- | :--- | :--- |
| **`SC-01`** | Canonical `BarlineStyle`, `VoltaMeta`, `MeasureMeta` Schema, Deep Clone & `HeaderSpec` Validation | `[]` | `AC-1`, `AC-2` (`F-01A`, `F-01B`, `F-01C` JSON, `F-01N1`–`F-01N6`, `F-02A`; `M-01`, `M-02`, `M-03`, `M-04`, `M-05`) |
| **`SC-02`** | `measureMetaEqual` Diff Sensitivity, O(k) Meta Patch Builder & Structural Insert/Delete Volta Contiguity | `["SC-01"]` | `AC-2` (`F-02B`, `F-02C`, `F-02N1`–`F-02N3`; `M-05`, `M-06`) |
| **`SC-03`** | Typed Repeat, Volta & Barline Commands (`SetBarline`, `ToggleRepeat`, `SetVolta`, `ClearVolta`), Split-Volta Healing & Atomic Undo/Redo | `["SC-02"]` | `AC-3` (`F-03A`–`F-03D`, `F-03N1`–`F-03N3`; `M-05`, `M-07`, `M-08`) |
| **`SC-04`** | Backward-Compatible `JW1` Rehearsal Link Barline/Repeat/Volta Codec (`bl=`, `br=`, `rt=`, `vo=`) | `["SC-03"]` | `AC-1` (`F-01C`, `F-01D`; `M-04`) |
| **`SC-05`** | Full Core Race Suite, Purity, Ontology, WASM Compile, `pillar:editor-commands` Regex & Frozen-Boundary Gate | `["SC-04"]` | `AC-4` (`F-04A`, `F-04N1`; `M-09`) |

---

## 2. Detailed Task Specifications

### `SC-01` — Canonical `BarlineStyle`, `VoltaMeta`, `MeasureMeta` Schema, Deep Clone & `HeaderSpec` Validation
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/score/id.go` *(add `PrefixVolta = "vol"`)*
  - `pkg/core/score/repeat_volta.go` *(new)*
  - `pkg/core/score/part.go` *(extend `MeasureMeta`, `MeasureMeta.Clone()`, add `ValidateBarlines()`, `HasRepeatOrVolta()`)*
  - `pkg/core/score/validate.go` *(call `validateMeasureMapRepeatsAndVoltas(s.MeasureMap)` in `HeaderSpec.IsSatisfiedBy`)*
  - `pkg/core/score/repeat_volta_test.go` *(new — covers `F-01A`, `F-01B`, `F-01C` JSON `omitempty`, `F-01N1`–`F-01N6`, `F-02A`, `M-01`–`M-05`)*
- **Implementation Requirements:**
  - Add `PrefixVolta = "vol"` to `pkg/core/score/id.go`.
  - Author `pkg/core/score/repeat_volta.go` defining:
    - Bounds constants `MinRepeatTimes = 2`, `MaxRepeatTimes = 16`, `MinVoltaNumber = 1`, `MaxVoltaNumber = 16`.
    - `BarlineStyle` constants (`BarlineRegular = ""`, `BarlineDouble = "double"`, `BarlineFinal = "final"`, `BarlineRepeatStart = "repeat-start"`, `BarlineRepeatEnd = "repeat-end"`, `BarlineRepeatBoth = "repeat-both"`) with `IsValidLeft() bool`, `IsValidRight() bool`, and `IsRepeatEnd() bool`.
    - `RepeatSide` constants (`RepeatSideStart = "start"`, `RepeatSideEnd = "end"`) with `IsValid() bool`.
    - `VoltaMeta` (`GroupID`, `Numbers`, `Text`, `OpenRight`) with `Validate() error`, `Clone() *VoltaMeta` (allocating a fresh `Numbers` slice so clones never alias; kills `M-05`), `Equal(other *VoltaMeta) bool` (nil-safe), `SameDefinition(other *VoltaMeta) bool`, `ContainsPass(pass int) bool`, and `MaxNumber() int`.
    - Pure `validateVoltaNumbers(nums []int, code DomainErrorCode) error` enforcing non-empty, strictly ascending unique integers in `[1..16]`.
    - Pure `validateMeasureMapRepeatsAndVoltas(mm []MeasureMeta) error` verifying `meta.ValidateBarlines()` on every bar and ensuring every `Volta.GroupID` forms one contiguous slice with identical `(Numbers, Text, OpenRight)` (`F-01N6`, kills `M-03`).
  - Update `pkg/core/score/part.go`:
    - Add `BarlineLeft BarlineStyle`, `BarlineRight BarlineStyle`, `RepeatTimes int`, and `Volta *VoltaMeta` (all `omitempty` JSON tags) to `MeasureMeta`.
    - Deep-copy `Volta` inside `MeasureMeta.Clone()` (`F-02A`).
    - Add `(mm MeasureMeta) ValidateBarlines() error` and `(mm MeasureMeta) HasRepeatOrVolta() bool`.
  - Update `pkg/core/score/validate.go`:
    - Call `validateMeasureMapRepeatsAndVoltas(s.MeasureMap)` inside `HeaderSpec.IsSatisfiedBy`.
  - Author `pkg/core/score/repeat_volta_test.go` covering:
    - `F-01A`: orthogonal barlines, `repeatTimes: 3`, grouped volta JSON round-trip across all valid left/right styles.
    - `F-01B`: 4-bar closed 1st ending (`m48..m51`, `openRight: false`) + 1-bar open 2nd ending (`m52`, `openRight: true`).
    - `F-01C` (JSON): legacy `.jiwa.json` fixtures decode cleanly and re-encode byte-identically without `barlineLeft`, `barlineRight`, `repeatTimes`, or `volta` keys (kills `M-04`).
    - `F-01N1`–`F-01N6`: invalid left/right placements (`M-01`), `repeatTimes` on non-repeat right barline or outside `2..16` (`M-02`), empty/whitespace `groupId`, empty/out-of-range/unsorted/duplicate `numbers`, non-contiguous `groupId`, and mismatched `numbers`/`text`/`openRight` within one `groupId` (`M-03`).
    - `F-02A`: mutating `cloned.Volta.Numbers[0]` leaves original `meta.Volta.Numbers[0]` unchanged (`M-05`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(MeasureMetaRepeatVolta|HeaderSpecRepeatVolta|VoltaMetaClone)' ./pkg/core/score/...
  ```
- **`done_when`:** All tests pass with `-race`, `id.go` + `repeat_volta.go` + `part.go` + `validate.go` stay `<= 500` LOC, zero `float32`/`float64` identifiers exist, and mutants `M-01`, `M-02`, `M-03`, `M-04` (JSON), and `M-05` (clone) are killed.

---

### `SC-02` — `measureMetaEqual` Diff Sensitivity, O(k) Meta Patch Builder & Structural Insert/Delete Volta Contiguity
- **`deps`:** `["SC-01"]`
- **`blast_radius`:**
  - `pkg/core/score/apply_helpers.go` *(update `measureMetaEqual`, `insertSynchronizedMeasure`, add `buildMeasureMetaPatch`)*
  - `pkg/core/score/repeat_volta_test.go` *(extend with `F-02B`, `F-02C`, `F-02N1`–`F-02N3`, killing `M-05` and `M-06`)*
- **Implementation Requirements:**
  - In `pkg/core/score/apply_helpers.go`:
    - Update `measureMetaEqual(a, b MeasureMeta) bool` to compare `BarlineLeft`, `BarlineRight`, `RepeatTimes`, and `a.Volta.Equal(b.Volta)` cleanly with nil-safety (`F-02B`, `F-02N3`, kills `M-05`).
    - Update `insertSynchronizedMeasure(next *Score, ts measure.TimeSignature, idx int)` so inserting at `0 < idx < len(next.MeasureMap)` between two bars sharing a `Volta.GroupID` assigns `meta.Volta = left.Clone()` (`F-02C`, kills `M-06`), while inserting outside a volta or at its boundary keeps `meta.Volta == nil` (`F-02N1`).
    - Add `buildMeasureMetaPatch(before, after *Score, indices []int) Patch` constructing one `StaffMeasureDeltaEntry` per touched measure index (`PartIdx: 0, StaffIdx: 0`, cloning `BeforeMeta`/`AfterMeta` and staff 0's `Measure`), matching `buildBar0MetaPatch`.
  - Add targeted tests in `pkg/core/score/repeat_volta_test.go` proving:
    - `F-02B` & `F-02N3`: `measureMetaEqual` / `buildDiffPatch` detects deltas in each of `BarlineLeft`, `BarlineRight`, `RepeatTimes`, and `Volta` (`GroupID`, `Numbers`, `Text`, `OpenRight`, and `nil` vs. non-`nil` without panic).
    - `F-02C`, `F-02N1`, `F-02N2`: `AppendMeasureCommand` inside a 2-bar volta inherits `Volta` and passes `Score.Validate()`; `AppendMeasureCommand` after a volta when the next bar has `Volta == nil` leaves `Volta == nil`; `DeleteMeasureCommand` on an edge bar or middle bar of a multi-bar volta leaves remaining bars contiguous and valid; `DeleteMeasureCommand` on the sole bar of a volta removes it cleanly; every structural edit unwinds byte-identically via `Patch.ApplyReverse`/`ApplyForward`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(MeasureMetaEqual|AppendMeasureVolta|DeleteMeasureVolta)' ./pkg/core/score/...
  ```
- **`done_when`:** All `F-02B`, `F-02C`, and `F-02N1`–`F-02N3` tests pass with `-race`, `apply_helpers.go` stays `<= 500` LOC (~255 LOC), and mutants `M-05` and `M-06` are killed.

---

### `SC-03` — Typed Repeat, Volta & Barline Commands (`SetBarline`, `ToggleRepeat`, `SetVolta`, `ClearVolta`), Split-Volta Healing & Atomic Undo/Redo
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/command_repeat_volta.go` *(new)*
  - `pkg/core/score/apply_repeat_volta.go` *(new)*
  - `pkg/core/score/command.go` *(register 4 commands in `commandDecoders`)*
  - `pkg/core/score/command_v2.go` *(dispatch 4 commands in `Score.applyWithoutReconcile`)*
  - `pkg/core/score/command_repeat_volta_test.go` *(new — covers `F-03A`–`F-03D`, `F-03N1`–`F-03N3`, split-volta healing, `BatchCommand` undo/redo, kills `M-05`, `M-07`, `M-08`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/command_repeat_volta.go` exporting `CmdSetBarline`, `CmdToggleRepeat`, `CmdSetVolta`, `CmdClearVolta`, `SetBarlineCommand`, `ToggleRepeatCommand`, `SetVoltaCommand`, and `ClearVoltaCommand` matching `05a` Section 4.2 exact JSON tags and implementing `CommandType() CommandKind` and `Validate() error`.
  - Register all four commands in `commandDecoders` (`pkg/core/score/command.go`) and dispatch all four in `Score.applyWithoutReconcile` (`pkg/core/score/command_v2.go`).
  - Author `pkg/core/score/apply_repeat_volta.go` implementing:
    - `applySetBarline`: updates specified left/right side without clobbering the other; automatically resets `RepeatTimes = 0` when changing right side to a non-repeat barline; rejects non-zero `RepeatTimes` on a non-repeat right barline; returns idempotent no-op if unchanged; commits via `buildMeasureMetaPatch` (`F-03A`).
    - `applyToggleRepeat`: toggles `"start"` (`BarlineRepeatStart <-> BarlineRegular`) or `"end"` (`BarlineRepeatEnd/BarlineRepeatBoth -> BarlineRegular` resetting `RepeatTimes = 0`, else `BarlineRepeatEnd` with optional `Times`; kills `M-07`); commits via `buildMeasureMetaPatch` (`F-03B`).
    - `applySetVolta`: resolves all `MeasureIDs`, checks strict contiguity (rejecting gaps with `ErrInvalidTarget`; kills `M-08`), mints deterministic `PrefixVolta` `GroupID`, writes cloned `VoltaMeta` across `[firstIdx..lastIdx]`, heals any split enclosing volta via `healSplitVoltaAfterRange`, and commits via `buildMeasureMetaPatch` returning `createdID = groupID` (`F-03C`).
    - `applyClearVolta`: returns idempotent no-op when target measure has `Volta == nil`; clears entire group when `WholeGroup == true`, or clears only `mIdx` and heals any middle split via `healSplitVoltaAfterRange` when `WholeGroup == false`; commits via `buildMeasureMetaPatch` (`F-03D`).
    - `healSplitVoltaAfterRange(before, next *Score, firstIdx, lastIdx int) []int`: if `firstIdx > 0` and `lastIdx+1 < len(before.MeasureMap)` both had the same `GroupID`, mints a fresh `PrefixVolta` `GroupID` across the contiguous right tail `[lastIdx+1..tailEnd]` and returns those indices so `Patch` and `Delta.UpdatedMeasures` cover every touched bar.
  - Author `pkg/core/score/command_repeat_volta_test.go` covering:
    - `F-03A` (`SetBarline` partial & full updates, repeat-times auto-reset, `Delta.UpdatedMeasures`, 1-step Undo/Redo).
    - `F-03B` (`ToggleRepeat` `"start"` and `"end"` with `times: 3`, toggle-off resets `RepeatTimes = 0`, 1-step Undo/Redo).
    - `F-03C` (`SetVolta` multi-bar contiguous group, deterministic `vol_*` ID, split-enclosing-volta healing, 1-step Undo/Redo).
    - `F-03D` (`ClearVolta` `wholeGroup: true`, `wholeGroup: false` on boundary bar and middle bar of 3-bar volta, no-op on measure without volta, plus `UnmarshalCommand` JSON round-trip for all 4 commands).
    - `BatchCommand` combining `SetBarline` + `ToggleRepeat` + `SetVolta` + `ClearVolta` with byte-identical 1-step Undo/Redo via `session.Session` / `Patch.ApplyReverse`/`ApplyForward` (`F-02B`, `M-05`).
    - `F-03N1`–`F-03N3`: missing `measureId`, empty or non-contiguous `measureIds` in `SetVolta`, invalid `ToggleRepeat` `side: "middle"`, `times` on `"start"`, `times: 1`/`17`, all returning typed errors with zero mutation.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(SetBarline|ToggleRepeat|SetVolta|ClearVolta|BatchRepeatVolta|UnmarshalRepeatVolta)' ./pkg/core/score/...
  ```
- **`done_when`:** All `F-03A`–`F-03D` and `F-03N1`–`F-03N3` tests pass with `-race`, `command_repeat_volta.go`, `apply_repeat_volta.go`, `command.go`, and `command_v2.go` all stay `<= 500` LOC, and mutants `M-05`, `M-07`, and `M-08` are killed.

---

### `SC-04` — Backward-Compatible `JW1` Rehearsal Link Barline/Repeat/Volta Codec (`bl=`, `br=`, `rt=`, `vo=`)
- **`deps`:** `["SC-03"]`
- **`blast_radius`:**
  - `pkg/core/score/jw1.go` *(wire `appendJW1MeasureRepeats` and `parseJW1MeasureRepeatKV`)*
  - `pkg/core/score/jw1_repeat_volta.go` *(new — keeps `jw1.go <= 500` LOC)*
  - `pkg/core/score/jw1_repeat_volta_test.go` *(new — covers `F-01C`, `F-01D`, malformed `JW1` rejection, kills `M-04`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/jw1_repeat_volta.go` implementing:
    - `appendJW1MeasureRepeats(segs []string, mm MeasureMeta) []string`: appends `bl=`, `br=`, `rt=`, and `vo=` segments **only** when non-empty/non-zero (`vo=<percentEscape(GroupID)>:<n1+n2>:<0|1>:<percentEscape(Text)>`).
    - `parseJW1MeasureRepeatKV(mm *MeasureMeta, k, v string) (bool, error)`: parses `bl`, `br`, `rt`, and `vo` cleanly, returning `ErrInvalidScore` on malformed integer, invalid `openRight` flag (`!= "0" && != "1"`), or wrong `vo` field count.
  - Update `pkg/core/score/jw1.go`:
    - Call `segs = appendJW1MeasureRepeats(segs, mm)` in `serializeJW1` before `strings.Join(segs, ",")`.
    - Call `parseJW1MeasureRepeatKV(&s.MeasureMap[i], k, v)` in `parseJW1Measures`'s `default:` branch.
  - Author `pkg/core/score/jw1_repeat_volta_test.go` covering:
    - `F-01C`: existing plain scores and `#s=1.` rehearsal links decode cleanly and re-encode **byte-identically** with zero `bl=`, `br=`, `rt=`, or `vo=` tokens (kills `M-04`).
    - `F-01D`: score containing `barlineLeft: "repeat-start"`, `barlineRight: "repeat-end"`, `repeatTimes: 3`, multi-bar closed 1st ending (`text: "1., 2."`, `numbers: [1, 2]`, `openRight: false`), open 2nd ending (`openRight: true`), double/final barlines, and special punctuation in `Text` (`"1., 2.; fine"`) round-trips losslessly through `RehearsalLinkCodec.Encode`/`Decode` and `EncodeJSON`/`DecodeJSON`.
    - Negative `JW1` cases: malformed `rt=abc`, invalid `bl=final`, `rt=17`, malformed `vo=bad`, bad `openRight` flag, and non-contiguous `vo` group IDs all rejected with `ErrInvalidScore`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(JW1RepeatVolta|RehearsalLink|Codec|Abide)' ./pkg/core/score/... ./pkg/core
  ```
- **`done_when`:** All `JW1` repeat/volta round-trip, legacy byte-compatibility (`F-01C`, `F-01D`, `M-04`), and golden codec tests pass with `-race`, and `jw1.go` + `jw1_repeat_volta.go` stay `<= 500` LOC.

---

### `SC-05` — Full Core Race Suite, Purity, Ontology, WASM Compile, `pillar:editor-commands` Regex & Frozen-Boundary Gate
- **`deps`:** `["SC-04"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-1`–`AC-4` and `F-04A`/`F-04N1`/`M-09`).
- **Implementation Requirements:**
  - Run the complete Go test suite with `-race` across `./...`, including `TestStaticCorePurity` and `TestAbideWithMeGolden` (verifying zero regressions in `measure`, `note`, `session`, `playback`, `musicxml`, `lint`, `dsl`, `cli`, and `wasm`).
  - Verify `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` compiles cleanly (without modifying `web/public/jiwa-core.wasm` — WASM binary rebuild belongs strictly to Wave 3 `web-editor-repeats`).
  - Run `bizwf ontology check` to confirm 100% compliance with frozen `docs/ontology.cue`.
  - Verify `pillar:editor-commands`'s Go structural regex matches `SetBarlineCommand`, `ToggleRepeatCommand`, `SetVoltaCommand`, and `ClearVoltaCommand` in `pkg/core/score/command_repeat_volta.go`.
  - Confirm every touched non-test Go file under `pkg/core/score/` is strictly `<= 500` LOC (`coding-ontology/v1`).
  - Confirm `git diff --name-only` touches **only** `pkg/core/score/**` (and `docs/epics/repeats-and-voltas/domains/score-core/**`), with zero edits to any frozen or forbidden path (`F-04N1`, kills `M-09`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm && bizwf ontology check && grep -Eq 'type [A-Za-z0-9_]*(Repeat|Volta|Barline)[A-Za-z0-9_]*Command struct' pkg/core/score/command*.go && test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/note pkg/core/musicxml pkg/core/playback pkg/core/session pkg/core/lint pkg/core/dsl pkg/core/purity_test.go cmd web testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All tests, WASM compile, `bizwf ontology check`, `pillar:editor-commands` regex check, LOC checks (`<= 500`), and frozen-path guard pass with exit code `0` (`AC-1`–`AC-4`, `F-04A`, `F-04N1`, `M-09`).

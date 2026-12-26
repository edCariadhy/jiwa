# 06. Software Delivery Record — `score-core` (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Specs:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Write Scope Verified:** `pkg/core/score/**` only (zero edits to `docs/ontology.cue` or any frozen/forbidden path)

---

## 1. Summary of Changes

Implemented pure, stdlib-only, float-free repeat, volta, and barline semantics in `pkg/core/score/`:

- **`SC-01` (Schema, Deep Clone & `HeaderSpec` Validation):**
  - Added `PrefixVolta = "vol"` in `pkg/core/score/id.go`.
  - Added `pkg/core/score/repeat_volta.go` defining `MinRepeatTimes`/`MaxRepeatTimes` (`2..16`), `MinVoltaNumber`/`MaxVoltaNumber` (`1..16`), `BarlineStyle` (`IsValidLeft`, `IsValidRight`, `IsRepeatEnd`), `RepeatSide` (`IsValid`), `VoltaMeta` (`Validate`, `Clone`, `Equal`, `SameDefinition`, `ContainsPass`, `MaxNumber`), `validateVoltaNumbers`, and `validateMeasureMapRepeatsAndVoltas`.
  - Extended `MeasureMeta` in `pkg/core/score/part.go` with `BarlineLeft`, `BarlineRight`, `RepeatTimes`, and `Volta` (`omitempty` JSON tags), deep-copied `Volta` in `MeasureMeta.Clone()`, and added `ValidateBarlines()` and `HasRepeatOrVolta()`.
  - Invoked `validateMeasureMapRepeatsAndVoltas(s.MeasureMap)` inside `HeaderSpec.IsSatisfiedBy` (`pkg/core/score/validate.go`).
- **`SC-02` (Diff Sensitivity, O(k) Meta Patch & Structural Edit Contiguity):**
  - Updated `measureMetaEqual` in `pkg/core/score/apply_helpers.go` to compare `BarlineLeft`, `BarlineRight`, `RepeatTimes`, and `Volta.Equal(other)` nil-safely.
  - Updated `insertSynchronizedMeasure` to inherit a deep copy of `Volta` when inserting strictly between two measures sharing a `Volta.GroupID` (leaving outer boundary / outside inserts `nil`).
  - Added `buildMeasureMetaPatch(before, after *Score, indices []int) Patch` for O(k) atomic undo/redo patches and exact `Delta.UpdatedMeasures` emission.
- **`SC-03` (Typed Commands, Split-Volta Healing & Undo/Redo):**
  - Added `pkg/core/score/command_repeat_volta.go` exporting `CmdSetBarline`, `CmdToggleRepeat`, `CmdSetVolta`, `CmdClearVolta`, `SetBarlineCommand`, `ToggleRepeatCommand`, `SetVoltaCommand`, and `ClearVoltaCommand` matching `05a-trd-ii.md` §4.2 JSON tags and error codes.
  - Added `pkg/core/score/apply_repeat_volta.go` implementing `applySetBarline`, `applyToggleRepeat`, `applySetVolta`, `applyClearVolta`, and `healSplitVoltaAfterRange`.
  - Registered all four command decoders in `pkg/core/score/command.go` and dispatched them in `Score.applyWithoutReconcile` (`pkg/core/score/command_v2.go`).
- **`SC-04` (`JW1` Rehearsal Link Codec):**
  - Added `pkg/core/score/jw1_repeat_volta.go` (`appendJW1MeasureRepeats`, `encodeJW1Volta`, `parseJW1MeasureRepeatKV`, `parseJW1Volta`) emitting `bl=`, `br=`, `rt=`, and `vo=` only when non-empty/non-zero so legacy links remain byte-identical.
  - Wired into `serializeJW1` and `parseJW1Measures` in `pkg/core/score/jw1.go`.

### Files Created / Modified (`pkg/core/score/**`)

| File | Action | LOC |
| :--- | :---: | :---: |
| `pkg/core/score/id.go` | Modified | 100 |
| `pkg/core/score/repeat_volta.go` | Created | 198 |
| `pkg/core/score/part.go` | Modified | 306 |
| `pkg/core/score/validate.go` | Modified | 332 |
| `pkg/core/score/apply_helpers.go` | Modified | 252 |
| `pkg/core/score/command_repeat_volta.go` | Created | 125 |
| `pkg/core/score/apply_repeat_volta.go` | Created | 169 |
| `pkg/core/score/command.go` | Modified | 446 |
| `pkg/core/score/command_v2.go` | Modified | 482 |
| `pkg/core/score/jw1.go` | Modified | 485 |
| `pkg/core/score/jw1_repeat_volta.go` | Created | 97 |
| `pkg/core/score/repeat_volta_test.go` | Created | — |
| `pkg/core/score/command_repeat_volta_test.go` | Created | — |
| `pkg/core/score/jw1_repeat_volta_test.go` | Created | — |

All 11 non-test Go files stay strictly `<= 500` LOC (`coding-ontology/v1`).

---

## 2. Verification Evidence

- **`SC-01` Oracle:** `go test -race -count=1 -v -run 'Test(MeasureMetaRepeatVolta|HeaderSpecRepeatVolta|VoltaMetaClone)' ./pkg/core/score/...` — **PASS** (`1.017s`).
- **`SC-02` Oracle:** `go test -race -count=1 -v -run 'Test(MeasureMetaEqual|AppendMeasureVolta|DeleteMeasureVolta)' ./pkg/core/score/...` — **PASS** (`1.014s`).
- **`SC-03` Oracle:** `go test -race -count=1 -v -run 'Test(SetBarline|ToggleRepeat|SetVolta|ClearVolta|BatchRepeatVolta|UnmarshalRepeatVolta)' ./pkg/core/score/...` — **PASS** (`1.023s`).
- **`SC-04` Oracle:** `go test -race -count=1 -v -run 'Test(JW1RepeatVolta|RehearsalLink|Codec|Abide)' ./pkg/core/score/... ./pkg/core` — **PASS** (`1.015s`).
- **`SC-05` Full Core Suite:** `go test -race -count=1 ./...` — **PASS** (all 11 Go packages green, including `cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `pkg/core/musicxml`, `pkg/core/playback`, `pkg/core/score`, `pkg/core/session`).
- **WASM Build:** `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` — **PASS**.
- **Ontology Check:** `bizwf ontology check` — **PASS** (`157 files checked`).
- **`pillar:editor-commands` Regex:** `grep -Eq 'type [A-Za-z0-9_]*(Repeat|Volta|Barline)[A-Za-z0-9_]*Command struct' pkg/core/score/command*.go` — **PASS**.
- **Blast Radius Note:** `score-core` touched **only** `pkg/core/score/**` and `docs/epics/repeats-and-voltas/domains/score-core/06-software.md`. Unrelated diffs present in `web/src/contracts/**` and `web/src/engraver/**` belong to the concurrent Wave 1 `engraver-mei` domain agent sharing this workspace.

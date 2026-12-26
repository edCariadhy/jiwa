# 06. Software Implementation — `score-core` (`core-ast-timbre-schema`)

> **Epic:** `core-ast-timbre-schema` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 1)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Status:** Complete — Ready for Tier 2 Tech Lead Review  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## 1. Summary of Implemented Changes

Implemented the pure-Go timbre schema, 14-preset built-in catalog, 12-role default mapping, 3-layer `ResolvePartTimbre` resolver, two-layer validation (`Part.Validate` + `TimbreSpec`), deep copy-on-write snapshot/patch isolation, three atomic undoable commands (`SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`), optional `AddPartCommand.Timbre`, and CLI integration parity tests strictly within the declared `score-core` blast radius.

### New Files
- `pkg/core/score/timbre.go` (364 LOC): `TimbrePresetID`, `CustomTimbrePrefix`, inclusive integer bound constants, hand-written ASCII slug validator (zero `regexp`), `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, rich receiver methods (`IsBuiltIn`, `IsCustom`, `CustomID`, `IsEmpty`, `Clone`, `Normalize`, `Equal`, `Merge`, `Validate`), and slice helpers (`cloneCustomTimbres` normalizing empty slices to `nil`, `customTimbresEqual`).
- `pkg/core/score/timbre_catalog.go` (165 LOC): `TimbrePresetSpec`, `ResolvedTimbre`, `ToResolved`, `ApplyShape`, canonical 14-preset built-in catalog, `BuiltinTimbrePresets` (defensive copy), `LookupBuiltinTimbre`, `DefaultTimbrePresetForRole` (12 roles + fallback), and 3-layer `ResolvePartTimbre`.
- `pkg/core/score/command_timbre.go` (45 LOC): `CmdSetPartTimbre`, `CmdSaveCustomTimbre`, `CmdDeleteCustomTimbre`, and typed command structs implementing `Command` (`SetPartTimbreCommand.Timbre` omits `omitempty` so explicit `null` survives `BatchCommand.MarshalJSON`).
- `pkg/core/score/apply_timbre.go` (84 LOC): `findCustomTimbreIndex`, `validateCustomTimbreRef`, `applySetPartTimbre`, `applySaveCustomTimbre` (in-place upsert preserving slice order), and `applyDeleteCustomTimbre` (atomic base + merged-shape detachment).
- `pkg/core/score/timbre_test.go`: Unit and invariant tests covering `FIX-AC1-01..03`, `FIX-AC2-01..04`, `FIX-AC3-01..03`, `FIX-AC4-01..04`, `FIX-AC7-01..05`, and `FIX-AC8-02..04`.
- `pkg/core/score/command_timbre_test.go`: Command, cross-command, pointer isolation, and `BatchCommand` tests covering `FIX-AC5-01..04`, `FIX-AC6-01..06`, `FIX-AC7-06`, `FIX-AC8-01`, and `FIX-AC8-05`.

### Modified Files (all `<= 500` LOC)
- `pkg/core/score/score.go` (320 LOC): Added optional `CustomTimbres []CustomTimbrePreset` (`omitempty`) and deep clone in `Score.Clone()`.
- `pkg/core/score/part.go` (324 LOC): Added optional `Timbre *PartTimbre` (`omitempty`), deep clone in `Part.Clone()`, and `p.Timbre.Validate()` in `Part.Validate()`.
- `pkg/core/score/validate.go` (363 LOC): Added `TimbreSpec` implementing `Specification[*Score]` after `HeaderSpec` in `scoreValidationSpec` (keeping `UniqueIDSpec` independent of custom slugs).
- `pkg/core/score/delta.go` (364 LOC): Added `CustomTimbresChanged` / `BeforeCustomTimbres` / `AfterCustomTimbres` on `Patch`, applied strictly before `if p.StructureChanged { return next }` in both `ApplyForward` and `ApplyReverse`, and deep-copied `Timbre` and `CustomTimbres` in `cloneScoreShallow`.
- `pkg/core/score/apply_helpers.go` (259 LOC): Updated `partsStructureEqual`, `buildStructuralPatch`, and `buildDiffPatch` for `Part.Timbre` and `Score.CustomTimbres`.
- `pkg/core/score/command.go` (451 LOC): Registered all 3 timbre command decoders in `commandDecoders`.
- `pkg/core/score/command_v2.go` (497 LOC): Added optional `Timbre *PartTimbre` + validation to `AddPartCommand` and dispatched the 3 timbre commands in `applyWithoutReconcile`.
- `pkg/core/score/apply_structure.go` (249 LOC): Normalized `c.Timbre` and validated custom ref in `applyAddPart`.
- `cmd/jiwa-cli/main_test.go` (346 LOC): Added `TestCLITimbreSubcommands` covering `FIX-AC10-01..03` (zero edits to `cmd/jiwa-cli/main.go`).

---

## 2. Task Completion Checklist (`05b-tasks.md`)

- [x] **`SC-01`** — Timbre value objects, ASCII slug validator, 14-preset catalog, 12-role defaults, and 3-layer `ResolvePartTimbre`
- [x] **`SC-02`** — AST schema (`Part.Timbre`, `Score.CustomTimbres`), two-layer validation (`Part.Validate` + `TimbreSpec`), deep clone, and atomic `Patch` wiring
- [x] **`SC-03`** — Undoable timbre commands (`SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`), `AddPart.Timbre`, cross-command & `BatchCommand` isolation tests
- [x] **`SC-04`** — CLI integration parity tests (`cmd/jiwa-cli/main_test.go`)
- [x] **`SC-05`** — Full core race suite, purity/float/`regexp` scans, WASM compile, ontology check, LOC ceilings, protected-path check, and frozen timbre oracle (`4/12`, `BIZWF_ORACLE_METRIC=33.33`)

---

## 3. Verification Evidence

| Gate | Command | Result |
| :--- | :--- | :--- |
| Go core race suite | `go test -race -count=1 ./...` | PASS (all `pkg/core/...` and `cmd/jiwa-wasm` green) |
| CLI parity tests | `go test -race -count=1 ./cmd/jiwa-cli/...` | PASS (13.821s) |
| Float & `regexp` scan (new timbre files) | `! grep -rnE 'float32\|float64' pkg/core/score/timbre*.go pkg/core/score/command_timbre.go pkg/core/score/apply_timbre.go` | PASS (0 matches; note: 2 pre-existing comment lines in untouched `rehearsal_link.go` mention `float64`) |
| `regexp` import scan (`pkg/core/score/`) | `! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/score/` | PASS (0 matches) |
| WASM compile | `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` | PASS |
| Ontology check | `bizwf ontology check` | PASS (`172 files checked`) |
| File LOC ratchet (`<= 500`) | `awk` check on non-test `pkg/core/score/*.go` | PASS (max `command_v2.go` at `497` LOC) |
| Protected paths | `git diff --name-only -- <frozen paths>` | PASS (empty diff) |
| Frozen timbre oracle | `./scripts/goal-timbre-oracle.sh` | PASS for Epic 1 (`4/12`, `BIZWF_ORACLE_METRIC=33.33`; only downstream Epic 2–4 checks fail as expected) |

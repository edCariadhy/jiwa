# 05b. Implementation Task DAG — `score-core` (`core-ast-timbre-schema`)

> **Epic:** `core-ast-timbre-schema` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 1)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/score/**`, `cmd/jiwa-cli/main_test.go`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/playback/**`, `pkg/core/musicxml/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`SC-01`** | Timbre Value Objects, ASCII Slug Validator, 14-Preset Catalog, 12-Role Defaults & 3-Layer `ResolvePartTimbre` | `[]` | `AC-2`, `AC-3`, `AC-4` (`FIX-AC2-01..04`, `FIX-AC3-01..03`, `FIX-AC4-01..04`) |
| **`SC-02`** | AST Schema (`Part.Timbre`, `Score.CustomTimbres`), Two-Layer Validation (`Part.Validate` + `TimbreSpec`), Deep Clone & Atomic `Patch` Wiring | `["SC-01"]` | `AC-1`, `AC-7`, `AC-8` (`FIX-AC1-01..03`, `FIX-AC7-01..05`, `FIX-AC8-02..04`) |
| **`SC-03`** | Undoable Timbre Commands (`SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`), `AddPart.Timbre`, Cross-Command & `BatchCommand` Isolation Tests | `["SC-02"]` | `AC-5`, `AC-6`, `AC-7`, `AC-8` (`FIX-AC5-01..04`, `FIX-AC6-01..06`, `FIX-AC7-06`, `FIX-AC8-01..05`) |
| **`SC-04`** | CLI Integration Parity Tests (`cmd/jiwa-cli/main_test.go`) | `["SC-03"]` | `AC-10` (`FIX-AC10-01..03`) |
| **`SC-05`** | Full Core Race Suite, Purity & Zero-Float/Zero-`regexp` Scan, WASM Compile, Ontology Check, LOC Ceilings & Frozen Timbre Oracle Gate (`>= 4/12`) | `["SC-04"]` | `AC-9`, `AC-10` (`FIX-AC9-01..03`, `FIX-AC10-04`) |

---

## 2. Detailed Task Specifications

### `SC-01` — Timbre Value Objects, ASCII Slug Validator, 14-Preset Catalog, 12-Role Defaults & 3-Layer `ResolvePartTimbre`
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/score/timbre.go` *(new)*
  - `pkg/core/score/timbre_catalog.go` *(new)*
  - `pkg/core/score/timbre_test.go` *(new — covers `FIX-AC2-01..04`, `FIX-AC3-01..03`, `FIX-AC4-01..04`, `FIX-AC7-01..03`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/timbre.go` (stdlib-only, zero `regexp`, zero literal `float32`/`float64` tokens even in comments/strings):
    - Export `TimbrePresetID`, `CustomTimbrePrefix = "custom:"`, inclusive bound constants (`BrightnessPct 0..100`, `AttackMs 1..500`, `ReleaseMs 10..2000`, `VibratoDepthCents 0..50`, `VibratoRateTenthsHz 0..100`, `WarmthPct 0..100`, `VowelMorphPct 0..100`, `MaxCustomTimbreIDLen = 40`, `MaxCustomTimbreNameRunes = 80`), `TimbreShape`, `PartTimbre`, and `CustomTimbrePreset`.
    - Implement hand-written ASCII slug validator `isValidCustomTimbreID(id string) bool` matching `^[a-z0-9][a-z0-9-]{0,39}$`.
    - Implement rich receiver methods: `TimbrePresetID.{IsBuiltIn, IsCustom, CustomID, Validate}`, nil-safe `(*TimbreShape).{IsEmpty, Clone, Normalize, Equal, Merge, Validate}` (fresh `cloneIntPtr` allocations; `Equal` treats `nil` and `&TimbreShape{}` as equal while keeping explicit `0` distinct from `nil`), nil-safe `(*PartTimbre).{Clone, Normalize, Equal, Validate}`, `CustomTimbrePreset.{Clone, Normalize, Equal, Validate}` (trims `Name` and validates `1..80` runes via `utf8.RuneCountInString`, requires built-in `BasePresetID`), plus `cloneCustomTimbres` (normalizes empty slice to `nil`) and `customTimbresEqual`.
  - Author `pkg/core/score/timbre_catalog.go`:
    - Export `TimbrePresetSpec` (with `ToResolved(presetID TimbrePresetID) ResolvedTimbre`) and `ResolvedTimbre` (with `ApplyShape(shape *TimbreShape) ResolvedTimbre`).
    - Populate all 14 mandatory built-in presets with exact `DisplayName`, `InstrumentFamily`, GM `MIDIProgram`, and 7 integer defaults frozen in `04a-trd-i-c4.md` Section 5.2 (including vocal formant continuum `0/33/67/100` and straight-tone latent `VR 48..50`).
    - Export `BuiltinTimbrePresets() []TimbrePresetSpec` (defensive copy), `LookupBuiltinTimbre(id TimbrePresetID) (TimbrePresetSpec, bool)`, `DefaultTimbrePresetForRole(role PartRole) TimbrePresetID` (all 12 `PartRole`s + fallback `"choir-aah"`), and `ResolvePartTimbre(part Part, customTimbres []CustomTimbrePreset) (ResolvedTimbre, error)` (3-layer merge with explicit-`0` override and error on unknown/dangling/chained presets).
  - Author unit tests in `pkg/core/score/timbre_test.go` covering `FIX-AC2-01..04`, `FIX-AC3-01..03`, `FIX-AC4-01..04`, and `FIX-AC7-01..03`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(TimbreShape|TimbrePresetID|CustomTimbrePreset|BuiltinTimbre|DefaultTimbrePreset|ResolvePartTimbre)' ./pkg/core/score/...
  ```
- **`done_when`:** All `FIX-AC2-01..04`, `FIX-AC3-01..03`, `FIX-AC4-01..04`, and `FIX-AC7-01..03` tests pass with `-race`, and `timbre.go` and `timbre_catalog.go` are each `<= 500` LOC with zero `regexp` or float tokens.

---

### `SC-02` — AST Schema (`Part.Timbre`, `Score.CustomTimbres`), Two-Layer Validation (`Part.Validate` + `TimbreSpec`), Deep Clone & Atomic `Patch` Wiring
- **`deps`:** `["SC-01"]`
- **`blast_radius`:**
  - `pkg/core/score/score.go` *(add `CustomTimbres []CustomTimbrePreset`, clone in `Score.Clone()`)*
  - `pkg/core/score/part.go` *(add `Timbre *PartTimbre`, clone in `Part.Clone()`, validate in `Part.Validate()`)*
  - `pkg/core/score/validate.go` *(add `TimbreSpec` after `HeaderSpec` in `scoreValidationSpec`)*
  - `pkg/core/score/delta.go` *(add `CustomTimbresChanged`/`Before`/`After` on `Patch`, apply before `StructureChanged` early return, deep-copy in `cloneScoreShallow`)*
  - `pkg/core/score/apply_helpers.go` *(update `partsStructureEqual`, `buildStructuralPatch`, `buildDiffPatch`)*
  - `pkg/core/score/timbre_test.go` *(add `FIX-AC1-01..03`, `FIX-AC7-04..05`, `FIX-AC8-02..04` tests)*
- **Implementation Requirements:**
  - Add `CustomTimbres []CustomTimbrePreset` (`json:"customTimbres,omitempty"`) to `Score` (`score.go`) and copy via `cloneCustomTimbres(s.CustomTimbres)` in `Score.Clone()`.
  - Add `Timbre *PartTimbre` (`json:"timbre,omitempty"`) to `Part` (`part.go`), copy via `p.Timbre.Clone()` in `Part.Clone()`, and validate `p.Timbre.Validate()` in `Part.Validate()`.
  - Author `TimbreSpec` in `pkg/core/score/validate.go` implementing `Specification[*Score]` and register it after `HeaderSpec` in `scoreValidationSpec`: validates every `CustomTimbrePreset`, rejects duplicate custom IDs (`ErrInvalidScore`), and rejects any part referencing an undefined `custom:<id>` (`ErrInvalidScore`). Leave `UniqueIDSpec` independent of custom slugs (`FIX-AC7-05`).
  - In `pkg/core/score/delta.go`:
    - Add `CustomTimbresChanged bool`, `BeforeCustomTimbres []CustomTimbrePreset`, and `AfterCustomTimbres []CustomTimbrePreset` to `Patch`.
    - Apply `if p.CustomTimbresChanged` **strictly before** `if p.StructureChanged { return next }` in both `ApplyForward` and `ApplyReverse` (`FIX-AC8-04`).
    - Copy `Timbre: p.Timbre.Clone()` and `CustomTimbres: cloneCustomTimbres(s.CustomTimbres)` inside `cloneScoreShallow` (`FIX-AC8-03`).
  - In `pkg/core/score/apply_helpers.go`:
    - Compare `!a[i].Timbre.Equal(b[i].Timbre)` in `partsStructureEqual`.
    - Populate `CustomTimbresChanged`/`BeforeCustomTimbres`/`AfterCustomTimbres` in `buildStructuralPatch`.
    - Route `buildDiffPatch` to `buildStructuralPatch` whenever `!customTimbresEqual(before.CustomTimbres, after.CustomTimbres)`.
  - Expand `pkg/core/score/timbre_test.go` covering:
    - `FIX-AC1-01..03`: `omitempty` JSON omission, populated JSON round-trip with explicit `0`s, legacy demo/fixture and `#s=1.` (`JW1`) backward compatibility.
    - `FIX-AC7-04..05`: `Part.Validate()` standalone vs. `Score.Validate()` (`TimbreSpec`) split, duplicate custom IDs, dangling `custom:<id>`, and `UniqueIDSpec` independence.
    - `FIX-AC8-02..04`: post-clone mutation isolation, `cloneScoreShallow` preservation across `PutEvent`/`SetTempo`, and `Patch.ApplyForward`/`ApplyReverse` restoring `CustomTimbres` when `StructureChanged == true`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(TimbreJSON|TimbreLegacy|TimbreSpec|TimbreValid|TimbreClone|TimbrePatch|Abide|JW1)' ./pkg/core/score/... ./pkg/core
  ```
- **`done_when`:** All `FIX-AC1-01..03`, `FIX-AC7-04..05`, and `FIX-AC8-02..04` tests pass with `-race`, existing golden/JW1 tests remain green, and every modified file stays `<= 500` LOC.

---

### `SC-03` — Undoable Timbre Commands (`SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`), `AddPart.Timbre`, Cross-Command & `BatchCommand` Isolation Tests
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/score/command_timbre.go` *(new)*
  - `pkg/core/score/apply_timbre.go` *(new)*
  - `pkg/core/score/command.go` *(register 3 timbre commands in `commandDecoders`)*
  - `pkg/core/score/command_v2.go` *(add `Timbre *PartTimbre` on `AddPartCommand` + validate; dispatch 3 timbre commands in `applyWithoutReconcile`; keep `<= 500` LOC)*
  - `pkg/core/score/apply_structure.go` *(normalize `c.Timbre` and verify `custom:<id>` in `applyAddPart`)*
  - `pkg/core/score/command_timbre_test.go` *(new — covers `FIX-AC5-01..04`, `FIX-AC6-01..06`, `FIX-AC7-06`, `FIX-AC8-01`, `FIX-AC8-05`)*
- **Implementation Requirements:**
  - Author `pkg/core/score/command_timbre.go`:
    - Export `CmdSetPartTimbre = "SetPartTimbre"`, `CmdSaveCustomTimbre = "SaveCustomTimbre"`, `CmdDeleteCustomTimbre = "DeleteCustomTimbre"`, and concrete command types `SetPartTimbreCommand` (omit `omitempty` on `Timbre` so `timbre: null` survives `BatchCommand.MarshalJSON`), `SaveCustomTimbreCommand`, and `DeleteCustomTimbreCommand` implementing `Command` (`CommandType()`, `Validate()`).
  - Author `pkg/core/score/apply_timbre.go`:
    - Implement `findCustomTimbreIndex`, `validateCustomTimbreRef` (`ErrInvalidTarget` on missing `custom:<id>`), `applySetPartTimbre` (normalize, no-op when equal, structural patch with empty `affected`), `applySaveCustomTimbre` (trim `Name`, normalize `Shape`, in-place update preserving slice order or append, no-op when equal, empty `createdID`), and `applyDeleteCustomTimbre` (missing ID -> `ErrInvalidTarget`, remove normalizing empty slice to `nil`, detach referencing parts to `&PartTimbre{PresetID: deleted.BasePresetID, Shape: deleted.Shape.Merge(pt.Shape).Normalize()}`, structural patch with empty `affected`).
  - Wire decoders in `command.go`, dispatch + `AddPartCommand.Timbre` in `command_v2.go` (strictly `<= 500` LOC), and `applyAddPart` custom-reference check in `apply_structure.go`.
  - Author `pkg/core/score/command_timbre_test.go` covering:
    - `FIX-AC5-01..04`: `UnmarshalCommand`, built-in + 7-field shape apply/undo/redo, `"timbre": null` reset, no-op on equal (`&TimbreShape{}` vs `nil`), error codes (`ErrInvalidTarget`, `ErrInvalidScore`, `ErrOutOfRange`), empty-shape normalization on persist, and empty `affected` measures with `StructureChanged: true`.
    - `FIX-AC6-01..06`: `SaveCustomTimbre` append/trim/normalize/empty `createdID`, in-place update order preservation & no-op, `DeleteCustomTimbre` atomic merged-shape detachment + identical resolved acoustics + 1-step byte-identical Undo/Redo, missing ID `ErrInvalidTarget`, `AddPartCommand.Timbre` valid/dangling/out-of-range cases, `SetPartInstrumentCommand` preserving `Part.Timbre`, and `InitEnsemblePresetCommand` resetting & undoing `CustomTimbres`.
    - `FIX-AC7-06`, `FIX-AC8-01`, `FIX-AC8-05`: `SaveCustomTimbre` negative validation, post-apply caller `*int` mutation isolation, and `BatchCommand` `[SaveCustomTimbre, SetPartTimbre]` + `[DeleteCustomTimbre]` 1-step Undo/Redo atomicity via `session.Session`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(SetPartTimbre|SaveCustomTimbre|DeleteCustomTimbre|AddPartTimbre|SetPartInstrumentTimbre|InitEnsembleTimbre|TimbreBatch|TimbreIsolation|UnmarshalTimbre)' ./pkg/core/score/... ./pkg/core/session/...
  ```
- **`done_when`:** All `FIX-AC5-01..04`, `FIX-AC6-01..06`, `FIX-AC7-06`, `FIX-AC8-01`, and `FIX-AC8-05` tests pass with `-race`, and `command_v2.go`, `command.go`, `command_timbre.go`, `apply_timbre.go`, and `apply_structure.go` all remain `<= 500` LOC.

---

### `SC-04` — CLI Integration Parity Tests (`cmd/jiwa-cli/main_test.go`)
- **`deps`:** `["SC-03"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main_test.go` *(modify — zero edits to `cmd/jiwa-cli/main.go`)*
- **Implementation Requirements:**
  - Add `TestCLITimbreSubcommands` in `cmd/jiwa-cli/main_test.go` exercising the real `run(...)` CLI entry point on `web/src/editor/adapters/demoAbideWithMe.json`:
    1. `FIX-AC10-01`: `SetPartTimbre` with all 7 shaping fields (including explicit `0` overrides) -> JSON round-trip -> `validate` -> `compile-playback --no-humanize` -> `undo` (confirms `Timbre == nil`) -> `redo` (confirms byte-identical restoration).
    2. `FIX-AC10-02`: `SaveCustomTimbre("velvet-choir")` -> `SetPartTimbre("p_1", "custom:velvet-choir")` -> `DeleteCustomTimbre("velvet-choir")` -> `validate` (confirms detached `choir-aah` with merged shape and omitted `customTimbres`) -> `undo` (confirms both `velvet-choir` and `custom:velvet-choir` restored) -> `redo`.
    3. `FIX-AC10-03`: Loop all 14 mandatory built-in preset IDs through `replay`, `validate`, and `compile-playback --no-humanize` (all exit `0`), plus negative exit-1 `DomainError` JSON checks for unknown built-in preset, dangling `custom:<id>`, duplicate custom IDs, invalid custom ID (`"-Bad_ID"`), blank / `>80`-rune name, custom-on-custom `basePresetId`, and out-of-range shaping (`attackMs: 0`, `brightnessPct: 150`, `releaseMs: 5`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestCLI' ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All `FIX-AC10-01..03` CLI integration subtests pass with `-race`, and `cmd/jiwa-cli/main.go` remains untouched.

---

### `SC-05` — Full Core Race Suite, Purity & Zero-Float/Zero-`regexp` Scan, WASM Compile, Ontology Check, LOC Ceilings & Frozen Timbre Oracle Gate (`>= 4/12`)
- **`deps`:** `["SC-04"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-1`–`AC-10`, `FIX-AC9-01..03`, `FIX-AC10-04`).
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./...` (including `TestStaticCorePurity`, `TestAbideWithMeGolden`, and all CLI tests).
  - Verify zero literal `float32`/`float64` tokens and zero `"regexp"` imports in non-test `pkg/core/score/*.go` (`FIX-AC9-01`).
  - Verify `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` compiles cleanly without modifying `web/public/jiwa-core.wasm`.
  - Run `bizwf ontology check` (`status: ok`, 0 diagnostics).
  - Confirm every non-test Go file in `pkg/core/score/` is strictly `<= 500` LOC (`coding-ontology/v1`).
  - Confirm `git diff --name-only` touches zero frozen/protected paths (`FIX-AC9-03`).
  - Run `./scripts/goal-timbre-oracle.sh` and confirm `check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, and `check:corpus-zero-regression` all PASS (`>= 4/12` checks, `BIZWF_ORACLE_METRIC >= 33.33`; `FIX-AC10-04`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && ! grep -rnE 'float32|float64' --include='*.go' --exclude='*_test.go' pkg/core/score/ && ! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/score/ && GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm && bizwf ontology check && awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' $(ls pkg/core/score/*.go | grep -v '_test.go$') && test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/note pkg/core/playback pkg/core/musicxml pkg/core/session pkg/core/lint pkg/core/dsl pkg/core/purity_test.go cmd/jiwa-cli/main.go cmd/jiwa-wasm web testdata/corpus scripts/goal-timbre-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && ./scripts/goal-timbre-oracle.sh | tee /tmp/timbre-oracle.out && grep -q 'BIZWF_ORACLE_METRIC=' /tmp/timbre-oracle.out && awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 33.33)}' /tmp/timbre-oracle.out
  ```
- **`done_when`:** All Go race tests, purity/float/`regexp` scans, WASM compile, `bizwf ontology check`, `<= 500` LOC check, protected-path check, and `./scripts/goal-timbre-oracle.sh` (`>= 4/12`, `BIZWF_ORACLE_METRIC >= 33.33`, zero regression on `check:corpus-zero-regression`) pass with exit code `0`.

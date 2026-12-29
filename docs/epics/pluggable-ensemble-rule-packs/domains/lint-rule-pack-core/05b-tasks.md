# 05b. Implementation Task DAG — `lint-rule-pack-core` (`pluggable-ensemble-rule-packs`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `lint-rule-pack-core` (Sequential Wave 1 — merges onto `main` before Wave 2 `cli-wasm-rule-pack-bridge` and Wave 3 `web-rule-pack-editor-ui`)  
> **Specifications:** [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope (3 files):** `pkg/core/lint/rulepack.go`, `pkg/core/lint/lint.go`, `pkg/core/lint/lint_test.go`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/score/**`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/session/**`, `pkg/core/playback/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/**`, `pkg/core/purity_test.go`, `pkg/core/abide_golden_test.go`, `cmd/**`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`LINT-01`** | `RulePack` Value Objects, Built-In Registry & `ParseRulePackJSON` | `[]` | `pkg/core/lint/rulepack.go` with `RulePack`, `PartRangeRule`, `VoiceLeadingConfig`, `RulePackSummary`, `RulePackRegistry`, `RulePackCatalog`, `DefaultRulePackRegistry()`, fail-closed `ParseRulePackJSON()` |
| **`LINT-02`** | Multi-Staff & Per-Part `AnalyzeWithPack` Engine + `Diagnostic.RulePackID` | `["LINT-01"]` | `pkg/core/lint/lint.go` with `Diagnostic.RulePackID`, `AnalyzeWithPack()`, multi-staff/multi-voice range + chord dedup, per-`(partIdx, staffIdx)` ordered voice-leading tracks, zero-clone `ChoralLinter` delegation |
| **`LINT-03`** | Comprehensive RulePack, Multi-Ensemble & Fail-Closed Parser Unit Tests | `["LINT-02"]` | `pkg/core/lint/lint_test.go` covering `AC-1`, `AC-2`, `AC-3`, all `03c` boundary & mutant-killing cases (`M-AC1-*`, `M-AC2-*`, `M-AC3-*`) |
| **`LINT-04`** | Wave 1 Race, Purity, Benchmark, WASM Size, Ontology & Scope Gate | `["LINT-03"]` | Deterministic verification of `AC-1`–`AC-3`, zero floats, `< 2.5 MB` WASM gzip, `bizwf ontology check`, and Oracle Checks 1–2 (`2/7`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Floating-Point Types & Stdlib-Only Purity:** Never use `float32` or `float64` anywhere in non-test `pkg/core/lint/*.go`, and never import `"regexp"`, `"os"`, `"time"`, `"net*"`, `"math/rand*"`, `"crypto/rand"`, or `"syscall/js"` (enforced by `pkg/core/purity_test.go`, `bizwf ontology check`, and `scripts/goal-rule-packs-oracle.sh`).
2. **Canonical Ontology Ownership (`docs/ontology.cue`):** Keep `Diagnostic` and `ChoralLinter` canonically defined in `pkg/core/lint/lint.go`. Do not modify `docs/ontology.cue` or `pkg/core/score/**`.
3. **Zero Anemic Structs & ISP `<= 4`:** Every exported struct in `pkg/core/lint` must have `>= 1` cohesive receiver method (`PartRangeRule`, `VoiceLeadingConfig`, `RulePack`, `RulePackSummary`, `RulePackRegistry`, `Diagnostic`, `ChoralLinter`). Every `interface` (`Linter`, `RulePackCatalog`) must have `<= 4` methods.
4. **Canonical `04a` JSON Keys:** Use `parallelFifths`, `parallelOctaves`, `voiceCrossing`, `roleOrder`, `minMidi`, `maxMidi`, `strainMidi`, `strainDuration`, `builtIn`, and `rulePackId` verbatim as frozen in `04a-trd-i-c4.md`.
5. **Complexity & File-Size Ceilings:** Keep `pkg/core/lint/rulepack.go` and `pkg/core/lint/lint.go` strictly `<= 500` LOC each, functions `<= 50` LOC, nesting `<= 3`, and cognitive complexity `<= 15` using flat early-return guard clauses.

---

## 3. Detailed Task Specifications

### `LINT-01` — `RulePack` Value Objects, Built-In Registry & `ParseRulePackJSON`
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/lint/rulepack.go` *(new — pure Go, stdlib-only, zero floats, zero `regexp`, `<= 500` LOC)*
- **Implementation Requirements:**
  - Define constants: `PackIDChoral = "choral"`, `PackIDStrings = "strings"`, `PackIDKeyboard = "keyboard"`, `PackIDNone = "none"`, `MaxRulePackJSONBytes = 64 << 10`, `MaxRulePackRanges = 32`, `MaxRulePackIDLen = 64`, `MaxRulePackNameRunes = 128`, `MaxRulePackDescRunes = 512`.
  - Define rich domain types and receiver methods per `05a-trd-ii.md` Section 4.2 & Section 6:
    - `PartRangeRule` (`MinMIDI`, `MaxMIDI`, `StrainMIDI`, `StrainDuration`) with `Validate() error`, `EffectiveStrainDuration() measure.Fraction` (default `3/4`), `EvaluatePitch(soundingMIDI int, dur measure.Fraction) (LintCode, LintSeverity, bool)`, and `Clone() PartRangeRule`.
    - `VoiceLeadingConfig` (`ParallelFifths`, `ParallelOctaves`, `VoiceCrossing`, `RoleOrder`) with `Validate() error`, `HasChecks() bool`, `RoleRank(role score.PartRole) (int, bool)`, and `Clone() VoiceLeadingConfig`.
    - `RulePack` (`ID`, `Name`, `Description`, `BuiltIn`, `Ranges`, `VoiceLeading`) with `Validate() error`, `Summary() RulePackSummary`, `RangeFor(role score.PartRole) (PartRangeRule, bool)`, `IsDisabled() bool`, `Analyze(s *score.Score) []Diagnostic` (implementing `Linter`), and `Clone() RulePack`.
    - `RulePackSummary` (`ID`, `Name`, `Description`, `BuiltIn`) with `Validate() error` and `IsBuiltIn() bool`.
    - `RulePackCatalog` interface (`List() []RulePackSummary`, `Get(id string) (RulePack, bool)` — `2` methods, ISP `<= 4`).
    - `RulePackRegistry` with `List() []RulePackSummary` (canonical order `choral`, `strings`, `keyboard`, `none`), `Get(id string) (RulePack, bool)` (returning defensive `Clone()`), and `Default() RulePack`.
  - Define package-private immutable built-in packs (`builtinChoralPack`, `builtinStringsPack`, `builtinKeyboardPack`, `builtinNonePack`) matching `05a-trd-ii.md` Section 2.2 and export `DefaultRulePackRegistry() *RulePackRegistry`.
  - Implement `ParseRulePackJSON(raw []byte) (RulePack, error)` using flat guard clauses:
    1. Reject `len(raw) > MaxRulePackJSONBytes` (`ErrPayloadTooLarge`) and empty/whitespace input (`ErrInvalidScore`).
    2. Scan JSON tokens (`rejectDuplicateJSONKeys`) rejecting non-object roots, nesting depth `> 16`, duplicate keys at any object level, and trailing tokens (`ErrInvalidScore`).
    3. Decode with `json.NewDecoder` + `DisallowUnknownFields()` and verify trailing `io.EOF` (`ErrInvalidScore`).
    4. Normalize: force `BuiltIn = false`, normalize nil `Ranges` to non-nil empty map, normalize `StrainMIDI == -1` to `nil`, reject `StrainDuration` with `Num <= 0 || Den <= 0` (`ErrInvalidDuration`) and reduce via `measure.NewFraction`, default blank `Name` to `ID` after validating `ID` (`[a-zA-Z0-9._-]`, `1..64`, no padding), and validate sorted `Ranges` + `VoiceLeading` + `pack.Validate()` returning exact frozen `*score.DomainError` codes.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/lint/... && \
  go test -race -count=1 -run TestStaticCorePurity ./pkg/core/...
  ```
- **`done_when`:** `pkg/core/lint/rulepack.go` compiles cleanly, passes `TestStaticCorePurity` (zero floats, stdlib-only, ISP `<= 4`), stays `<= 500` LOC, and exports all required symbols and literals (`type RulePack`, `DefaultRulePackRegistry`, `ParseRulePackJSON`, `"choral"`, `"strings"`, `"keyboard"`, `"none"`).

---

### `LINT-02` — Multi-Staff & Per-Part `AnalyzeWithPack` Engine + `Diagnostic.RulePackID`
- **`deps`:** `["LINT-01"]`
- **`blast_radius`:**
  - `pkg/core/lint/lint.go` *(modify — keep `Diagnostic` and `ChoralLinter` canonically here, `<= 500` LOC)*
- **Implementation Requirements:**
  - Add `RulePackID string` (`json:"rulePackId,omitempty"`) to `Diagnostic` while preserving `Key()` and `Validate()`.
  - Implement `AnalyzeWithPack(s *score.Score, pack RulePack) []Diagnostic` using modular helpers (`<= 50` LOC each, nesting `<= 3`):
    - Fast-path return `[]Diagnostic{}` when `s == nil || len(s.MeasureMap) == 0 || pack.IsDisabled()`.
    - Build exact rational `barStarts` and cycle-safe `tieNext`/`tiePrev` maps across **all staves** (`p.Staves`) and **all voices** (`m.Voices`) of parts relevant to `pack.Ranges` or `pack.VoiceLeading`.
    - Evaluate range and sustained rational strain (`soundingMIDI = writtenMIDI + p.Transpose.Semitones()`) across all staves and all voices of parts matching `pack.Ranges[p.Role]`, deduplicating violations per `(code, headEventID)` keeping the most extreme offending pitch (highest for `CodeTessituraHigh`/`CodeTessituraStrain`, lowest for `CodeTessituraLow`; tie-break longest duration) so every `Diagnostic.ID` is strictly unique on multi-pitch chords.
    - Format `CodeTessituraStrain` messages as `fmt.Sprintf("%s sustained top-of-range MIDI %d >= %s", role, midi, strainDur.String())` preserving byte-identical `>= 3/4` phrasing on `choral`.
    - When `pack.VoiceLeading.HasChecks()` and `len(pack.VoiceLeading.RoleOrder) > 0`, build one `voiceLeadTrack` per `(partIdx, staffIdx)` for matching roles (primary voice `m.Voices[0]`), stably sorted by `(roleRank, partIdx, staffIdx)` so duplicate-role parts (`Violin I`/`Violin II`, `SSAATTBB`) keep separate sorted beat timelines.
    - Respect `pack.VoiceLeading.VoiceCrossing`, `pack.VoiceLeading.ParallelFifths`, and `pack.VoiceLeading.ParallelOctaves` individually.
    - Stamp `RulePackID: pack.ID` on every emitted `Diagnostic`, sort canonically by `(mIdx, startBeat, Code, ID)`, and guarantee a non-nil slice.
  - Delegate `(ChoralLinter).Analyze(s *score.Score)` directly to `AnalyzeWithPack(s, builtinChoralPack)` (zero per-call map/pack allocation).
  - Verify `RulePack.Analyze(s)` delegates to `AnalyzeWithPack(s, p)`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/...
  ```
- **`done_when`:** All existing `pkg/core/lint/lint_test.go`, `pkg/core/abide_golden_test.go`, and `pkg/core/purity_test.go` tests pass with `-race`, `Abide With Me` produces `0` diagnostics, and `pkg/core/lint/lint.go` stays `<= 500` LOC with zero floats.

---

### `LINT-03` — Comprehensive RulePack, Multi-Ensemble & Fail-Closed Parser Unit Tests
- **`deps`:** `["LINT-02"]`
- **`blast_radius`:**
  - `pkg/core/lint/lint_test.go` *(modify — keep all existing tests intact and append comprehensive Wave 1 test suites)*
- **Implementation Requirements:**
  - Add `TestRulePackRegistryAndBuiltIns` (`F-AC1-REG`, `F-AC1-STAMP`, `M-AC1-1..3`):
    - Assert exact canonical order `["choral", "strings", "keyboard", "none"]` and `BuiltIn == true` for all four.
    - Verify exact MIDI bounds, `choral` strain thresholds (`79` and `67` at `3/4`), `VoiceLeading` flags, and `RoleOrder` for each built-in pack.
    - Verify defensive cloning: mutating a `RulePack` returned by `reg.Get("choral")` does not affect subsequent `reg.Get("choral")` calls.
    - Verify `Diagnostic.RulePackID` is populated and marshals as `"rulePackId":"choral"` / `"rulePackId":"strings"` in JSON.
  - Add `TestAnalyzeWithPackMultiEnsembleAndEdgeCases` (`F-AC2-STRINGS`, `F-AC2-KBD`, `F-AC2-NONE`, `F-AC2-CHORD`, `F-AC2-TRANSPOSE`, `M-AC2-1..6`):
    - **Strings duplicate-role quartet (`F-AC2-STRINGS`):** Violin I + Violin II parallel fifths (`G5->A5` over `C5->D5`) + Cello MIDI `35 < 36` detected under `strings` (`rulePackId == "strings"`), while `choral` emits `0` diagnostics on the same score.
    - **SSAATTBB 8-voice divisi (`choral`):** Verify duplicate vocal roles (`S1`, `S2`, `A1`, `A2`, `T1`, `T2`, `B1`, `B2`) evaluate cleanly on independent tracks without binary-search corruption.
    - **Keyboard 2-staff Piano (`F-AC2-KBD`):** Staff 0 parallel fifths/octaves emit `0` voice-leading diagnostics; Staff 1 (`Staves[1]`) MIDI `20 < 21` emits `1` `TESSITURA_LOW` with `rulePackId == "keyboard"`.
    - **None pack (`F-AC2-NONE`):** Returns non-nil empty slice marshaling to `"[]"` (not `"null"`) even on a score with violations.
    - **Multi-pitch chord deduplication (`F-AC2-CHORD`):** Single soprano chord with MIDI `81, 83, 84` emits `1` `TESSITURA_HIGH` citing MIDI `84`; chord with MIDI `57, 58, 81, 84` emits `1` `TESSITURA_LOW` (`57`) and `1` `TESSITURA_HIGH` (`84`); all `Diagnostic.ID`s strictly unique.
    - **Inclusive range boundaries (`M-AC2-6`):** Soprano MIDI `60` and `79` (quarter note) emit `0` range violations; `59` and `80` emit `1` each.
    - **Transposed part (`F-AC2-TRANSPOSE`):** Written MIDI `77` with `+4` semitones sounds MIDI `81` -> triggers `TESSITURA_HIGH`.
    - **Custom rational strain threshold:** Custom pack with `minMidi: 60, maxMidi: 76, strainMidi: 74, strainDuration: 2/4` flags MIDI `75` sustained `1/2` as `TESSITURA_STRAIN` with `" >= 1/2"` in message.
  - Add `TestParseRulePackJSON` (`F-AC3-VALID`, `F-AC3-NEG-STRAIN`, and full `F-AC3-*` / `M-AC3-1..4` table):
    - Valid custom packs: blank `name` defaults to `id`, `2/4` reduces to `1/2`, `strainMidi: -1` normalizes to `nil`, `builtIn: true` in input forced to `BuiltIn == false`, exact `65536`-byte valid JSON succeeds, exact `64`-char ID succeeds.
    - Fail-closed table testing every `03c` rejection vector (`F-AC3-EMPTY`, `F-AC3-OVER64K` `65537` bytes -> `ErrPayloadTooLarge`, `F-AC3-MALFORMED`, `F-AC3-TRAILING`, `F-AC3-UNKNOWN-FIELD`, `F-AC3-DUP-KEY` at root and nested inside `ranges`, `F-AC3-EMPTY-ID`, `F-AC3-PADDED-ID`, `F-AC3-LONG-ID` `65` chars, `F-AC3-BAD-ID-CHAR`, `F-AC3-LONG-NAME` `129` chars, `F-AC3-LONG-DESC` `513` chars, `F-AC3-TOO-MANY-RANGES` `33` entries, `F-AC3-BAD-ROLE`, `F-AC3-MIDI-LOW`, `F-AC3-MIDI-HIGH`, `F-AC3-MIDI-INVERTED`, `F-AC3-STRAIN-RANGE-LOW`, `F-AC3-STRAIN-RANGE-HIGH`, `F-AC3-STRAIN-BELOW-NEG1`, `F-AC3-STRAIN-DUR-ZERO-DEN`, `F-AC3-STRAIN-DUR-NEG-NUM`, `F-AC3-STRAIN-DUR-ZERO-NUM`, duplicate role in `roleOrder`, invalid role in `roleOrder`) asserting `*score.DomainError` and exact `Code`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/lint/...
  ```
- **`done_when`:** All unit tests in `pkg/core/lint/lint_test.go` pass with `-race`, covering 100% of `AC-1`, `AC-2`, `AC-3`, and `M-AC1-*` / `M-AC2-*` / `M-AC3-*` mutants.

---

### `LINT-04` — Wave 1 Race, Purity, Benchmark, WASM Size, Ontology & Scope Gate
- **`deps`:** `["LINT-03"]`
- **`blast_radius`:** Verification-only (zero file edits; proves Wave 1 readiness before PR handoff to Wave 2).
- **Implementation Requirements:**
  - Run full Go race suite (`go test -race -count=1 ./pkg/core/... ./cmd/...`) confirming zero regressions across `abide_golden_test.go`, `purity_test.go`, `cmd/jiwa-cli`, and `cmd/jiwa-wasm`.
  - Run `BenchmarkLint` (`go test -bench=BenchmarkLint -benchmem -count=1 ./pkg/core/lint/...`) verifying sub-millisecond (`< 1ms`) hot-loop latency.
  - Verify zero `float32`/`float64` tokens and zero `"regexp"` imports in non-test `pkg/core/lint/*.go`, and `<= 500` LOC on both `rulepack.go` and `lint.go`.
  - Verify `GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core-w1.wasm ./cmd/jiwa-wasm` compiles strictly below `2,621,440` bytes (`2.5 MB`) gzipped, then delete `/tmp/jiwa-core-w1.wasm`.
  - Verify `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics).
  - Verify `./scripts/goal-rule-packs-oracle.sh` passes `check:go-core-zero-regression` and `check:rule-pack-engine-and-json-validation` (both Wave 1 checks green; `checks >= 2/7`).
  - Verify `git diff --name-only` stays strictly within `pkg/core/lint/{rulepack,lint,lint_test}.go` and `docs/epics/pluggable-ensemble-rule-packs/**`, with zero edits to protected or out-of-scope paths.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./cmd/... && \
  go test -bench=BenchmarkLint -benchmem -count=1 ./pkg/core/lint/... && \
  ! grep -rnE --exclude='*_test.go' '\b(float32|float64)\b|"regexp"' pkg/core/lint/ && \
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' pkg/core/lint/rulepack.go pkg/core/lint/lint.go && \
  GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core-w1.wasm ./cmd/jiwa-wasm && \
  GZ_BYTES=$(gzip -c /tmp/jiwa-core-w1.wasm | wc -c) && rm -f /tmp/jiwa-core-w1.wasm && test "$GZ_BYTES" -lt 2621440 && \
  bizwf ontology check --json && \
  test -z "$(git diff --name-only -- pkg/core/score pkg/core/measure pkg/core/note pkg/core/session pkg/core/playback pkg/core/dsl pkg/core/musicxml pkg/core/purity_test.go pkg/core/abide_golden_test.go cmd web docs/ontology.cue testdata/corpus scripts/goal-rule-packs-oracle.sh scripts/goal-verify.sh .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-rule-packs-oracle.sh || true) | tee /tmp/lint-w1-oracle.out && \
  ! grep -q 'FAIL check:go-core-zero-regression' /tmp/lint-w1-oracle.out && \
  ! grep -q 'FAIL check:rule-pack-engine-and-json-validation' /tmp/lint-w1-oracle.out && \
  rm -f /tmp/lint-w1-oracle.out
  ```
- **`done_when`:** All commands in the oracle exit `0`, `go test -race` passes across core and cmd, `BenchmarkLint` stays `< 1 ms/op`, WASM gzip size is `< 2,621,440` bytes, `bizwf ontology check --json` reports `0` diagnostics, Wave 1 oracle checks 1 and 2 pass, and zero out-of-scope or protected paths are touched.

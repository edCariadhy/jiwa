# 06. Software Delivery Report — `lint-rule-pack-core` (`pluggable-ensemble-rule-packs`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `lint-rule-pack-core` (Sequential Wave 1)  
> **Stage:** 5 — SWE Agent (`06-software.md`)  
> **Status:** Complete — Ready for Tier 2 Tech Lead review  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [docs/ontology.cue](../../../../ontology.cue)

---

## 1. Summary of Changes (Exclusive Write Scope)

Only the 3 files declared in `05b-tasks.md` were created or modified (plus this delivery report):

| File | Action | LOC | Summary |
| :--- | :--- | :---: | :--- |
| `pkg/core/lint/rulepack.go` | Added | 458 | Pure-Go, stdlib-only, zero-float `RulePack`, `PartRangeRule`, `VoiceLeadingConfig`, `RulePackSummary`, `RulePackCatalog` (2 methods), immutable `RulePackRegistry`, `DefaultRulePackRegistry()` (`choral`, `strings`, `keyboard`, `none`), and fail-closed `ParseRulePackJSON()` with `64 KiB` cap, depth-bounded duplicate-key token scan, `DisallowUnknownFields()`, trailing-token rejection, canonical `measure.Fraction` reduction, and sorted deterministic error reporting. |
| `pkg/core/lint/lint.go` | Modified | 494 | Added `Diagnostic.RulePackID` (`json:"rulePackId,omitempty"`), retained `Diagnostic` and `ChoralLinter` canonically per `docs/ontology.cue`, implemented `AnalyzeWithPack(s, pack)` scanning all `p.Staves` and `m.Voices` with cycle-safe tie coalescing, chord deduplication by `(code, headEventID)` keeping extremes, per-`(partIdx, staffIdx)` ordered voice-leading tracks (fixing duplicate roles like Violin I/II and SSAATTBB divisi), and zero-clone `ChoralLinter.Analyze` delegation to `builtinChoralPack`. |
| `pkg/core/lint/lint_test.go` | Modified | — | Preserved all existing `ChoralLinter` tests and added `TestRulePackRegistryAndBuiltIns`, `TestAnalyzeWithPackMultiEnsembleAndEdgeCases`, and `TestParseRulePackJSON` covering `AC-1`, `AC-2`, `AC-3`, and `03c` boundary / mutant-killing fixtures. |

---

## 2. Task Completion Checklist (`LINT-01` – `LINT-04`)

- **`LINT-01` (Done):** `RulePack` value objects, rich receiver methods, `RulePackCatalog` (`2` methods, ISP `<= 4`), immutable built-in catalog (`choral`, `strings`, `keyboard`, `none` with defensive `Clone()`), and fail-closed `ParseRulePackJSON()`.
- **`LINT-02` (Done):** `Diagnostic.RulePackID`, `AnalyzeWithPack()`, multi-staff/multi-voice range evaluation, chord deduplication with unique `Diagnostic.ID`s, per-`(partIdx, staffIdx)` ordered voice-leading tracks, `>= 3/4` strain message parity, and zero-clone `ChoralLinter` delegation.
- **`LINT-03` (Done):** Full unit test coverage for registry order/cloning/stamping, Strings duplicate violin parallel fifths + Cello low, SSAATTBB divisi tracks, Keyboard `Staves[1]` range scan + suppressed voice leading, `none` non-nil `[]` JSON output, chord extreme deduplication, inclusive `60`/`79` boundaries, transposition shifting, custom rational strain (`2/4 -> 1/2`), `65536`/`65537` byte boundary, `64`/`65` ID boundary, duplicate keys (root & nested), unknown fields, invalid roles/MIDI/strain/durations, and `builtIn: true` spoofing normalized to `false`.
- **`LINT-04` (Done):** All race, purity, LOC, benchmark, WASM gzip size, ontology, protected-path diff, and goal oracle checks green.

---

## 3. Verified Oracle Evidence

| Check | Result |
| :--- | :--- |
| `wc -l pkg/core/lint/rulepack.go pkg/core/lint/lint.go` | `458` / `494` (both `<= 500` LOC after `gofmt`) |
| Float / `regexp` scan (non-test `pkg/core/lint/*.go`) | `0` matches |
| `go test -race -count=1 -v ./pkg/core/lint/...` | PASS (all existing + new Wave 1 test suites) |
| `go test -race -count=1 ./pkg/core/... ./cmd/...` | PASS (`core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`, `cmd/jiwa-cli`, `cmd/jiwa-wasm`) |
| `go test -bench=BenchmarkLint -benchmem -count=1 ./pkg/core/lint/...` | `236,564 ns/op` (`0.237 ms/op`, well below `< 1.0 ms` SLA) |
| `GOOS=js GOARCH=wasm go build` + `gzip -c` | `2,129,499` bytes (`< 2,621,440` bytes / `2.5 MB` budget) |
| `bizwf ontology check --json` | `status: "ok"`, `checked_files: 184`, `diagnostics: null` |
| Protected / out-of-scope `git diff --name-only` | Empty (zero edits outside `pkg/core/lint/{rulepack,lint,lint_test}.go`) |
| `./scripts/goal-rule-packs-oracle.sh` | `checks=3/7` (`BIZWF_ORACLE_METRIC=42.86`) — `check:go-core-zero-regression` PASS, `check:rule-pack-engine-and-json-validation` PASS, `check:web-typecheck-and-unit-tests` PASS; remaining 4 checks belong to Wave 2 (`cli-wasm-rule-pack-bridge`), Wave 3 (`web-rule-pack-editor-ui`), and Epic 2 (engraved header) |

---

## 4. Notable Implementation Details for Tech Lead & Wave 2/3

1. **Keyboard `Staves[1]` MIDI 20 Test Constraint:** `pkg/core/note/pitch.go` enforces `MinMIDIPitch = 21` (`A0`) inside `PutEventCommand`. In `keyboard_scans_staff_1_and_suppresses_voice_leading`, we verify (a) valid command-dispatched `A0` on `Staves[1]` + parallel fifths on `Staves[0]` emits `0` diagnostics under `keyboard`, (b) a cloned snapshot with `G#0` (`MIDI 20`) on `Staves[1]` emits exactly `1` `TESSITURA_LOW` with `rulePackId: "keyboard"` and `0` voice-leading diagnostics, and (c) a custom command-dispatched keyboard pack (`minMidi: 48`) flags command-dispatched `A0` on `Staves[1]`. No read-only files in `pkg/core/note/` were touched.
2. **Canonical `04a` JSON Keys Enforced:** `VoiceLeadingConfig` uses `parallelFifths`, `parallelOctaves`, `voiceCrossing`, and `roleOrder` as frozen in `04a-trd-i-c4.md`, with `DisallowUnknownFields()`.
3. **Zero-Allocation Untied Fast Path:** `coalesceTieDuration` lazily allocates its cycle-guard `visited` map only when an event actually starts a tie chain, preserving `0.237 ms/op` hot-edit performance.
4. **Handoff Note for Wave 2 (`cli-wasm-rule-pack-bridge`):** Wave 2 can consume `lint.DefaultRulePackRegistry()`, `lint.ParseRulePackJSON(raw)`, `lint.AnalyzeWithPack(s, pack)`, and `lint.RulePackSummary` directly with canonical `04a` JSON tags.

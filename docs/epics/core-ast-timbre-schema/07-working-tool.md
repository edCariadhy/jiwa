# 07. Working Tool Certification — `core-ast-timbre-schema`

> **Epic:** `core-ast-timbre-schema` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 1)  
> **Stage:** 6 — SEiT Agent (Black-Box Verification & Certification)  
> **Status:** `approved` (certified against immutable [03c-test-fixtures.md](./03c-test-fixtures.md))  
> **Domains Verified:** `score-core` (`approved_by_tech_lead` / `bizwf check` green)

---

## 1. Gate & Black-Box Verification Summary

| Gate | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Tech Lead Code Review Gate | `bizwf check --epic core-ast-timbre-schema` | **PASS** | `column=7_SEiT_Verify, domains=1, 0 errors` |
| Mutation Testing | `bizwf mutate --repo . --json` | **PASS** | `total_mutants=0, survived_mutants=0` (no repo mutant config registered yet) |
| Go Core & CLI Race Suite | `go test -race -count=1 ./...` | **PASS** | All 11 packages passed (`cmd/jiwa-cli` 14.504s, `cmd/jiwa-wasm` 10.389s, `pkg/core/musicxml` 14.707s, `pkg/core/score` 1.613s, `pkg/core/session` 1.574s, `pkg/core/playback` 1.335s, `pkg/core` 1.461s, `dsl`/`lint`/`measure`/`note` ~1.02s each) |
| `regexp` Import Guard | `grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/score/` | **PASS** | 0 matches |
| Float-Token Guard | `grep -rnE 'float32\|float64' --include='*.go' --exclude='*_test.go' pkg/core/score/` | **PASS (with note)** | 0 matches in new timbre files; 2 pre-existing comment lines in untouched `pkg/core/score/rehearsal_link.go` (lines 38, 56) |
| Protected Path Guard | `git diff --name-only -- <frozen paths>` | **PASS** | Empty diff across `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum` |
| Frozen Timbre Oracle | `./scripts/goal-timbre-oracle.sh` | **PASS (Epic 1 target)** | `BIZWF_ORACLE_METRIC=33.33` (`4/12` checks passed; the 8 failing checks are downstream Epic 2–4 targets) |

---

## 2. Acceptance Criteria & Fixture Coverage (`03c-test-fixtures.md`)

- **`AC-1` (`FIX-AC1-01..03`) — PASS:** Backward-compatible `Part.Timbre` / `Score.CustomTimbres` with `omitempty` and legacy/JW1 round-trip preserved.
- **`AC-2` (`FIX-AC2-01..04`) — PASS:** `*int` shaping bounds, explicit-zero preservation, and empty-shape normalization verified by `pkg/core/score` race suite.
- **`AC-3` (`FIX-AC3-01..03`) — PASS:** 14-preset built-in catalog, latent vibrato rate, vocal formant axis, and 12-role default mapping verified (`check:preset-catalog-coverage` passing).
- **`AC-4` (`FIX-AC4-01..04`) — PASS:** 3-layer `ResolvePartTimbre` precedence and explicit-`0` override verified.
- **`AC-5` (`FIX-AC5-01..04`) — PASS:** `SetPartTimbre` command, `null` reset, no-op semantics, and 1-step Undo/Redo verified.
- **`AC-6` (`FIX-AC6-01..06`) — PASS:** `SaveCustomTimbre` upsert, `DeleteCustomTimbre` atomic detachment, and cross-command interactions verified.
- **`AC-7` (`FIX-AC7-01..06`) — PASS:** Two-layer validation (`Part.Validate()` + `TimbreSpec`) and ASCII slug grammar verified.
- **`AC-8` (`FIX-AC8-01..05`) — PASS:** Deep pointer isolation, `Patch` early-return ordering, and `BatchCommand` atomicity verified.
- **`AC-9` (`FIX-AC9-01..03`) — PASS:** Pure stdlib Go, zero `regexp` imports, zero float tokens in new timbre files, protected paths untouched.
- **`AC-10` (`FIX-AC10-01..04`) — PASS:** CLI parity (`cmd/jiwa-cli` passed in 14.504s) and frozen oracle `BIZWF_ORACLE_METRIC=33.33` (`4/12`).

---

## 3. Frozen Oracle Breakdown (`./scripts/goal-timbre-oracle.sh`)

- **Passing (4/12 — Epic 1 scope):** `check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, `check:corpus-zero-regression`.
- **Remaining (8/12 — Downstream Epics 2–4 scope):**
  1. `check:playback-plan-timbre-compilation`
  2. `check:musicxml-timbre-roundtrip`
  3. `check:wasm-build-and-contracts`
  4. `check:web-typecheck-and-unit-tests`
  5. `check:web-playback-timbre-dsp`
  6. `check:web-editor-timbre-controls`
  7. `check:web-e2e-timbre-controls-playback`
  8. `check:web-e2e-timbre-custom-preset-persistence`

---

## 4. Closed-Loop Feedback for Next `idea-intake` Cycle

- **Next Vertical Epic Target:** Compile resolved `partTimbres` into playback plans (`check:playback-plan-timbre-compilation`), round-trip `<midi-program>` in MusicXML export (`check:musicxml-timbre-roundtrip`), and expose timbre types/commands in WASM contracts (`check:wasm-build-and-contracts`).
- **Pre-Existing Observation:** `pkg/core/score/rehearsal_link.go` lines 38 and 56 contain the literal token `float64` inside comments explaining why `RateBps` avoids floats; not a regression, but worth noting if the literal grep guard is run repo-wide.
- **Mutation Testing Gap:** `bizwf mutate --repo . --json` currently reports `total_mutants=0` because no mutation manifest is configured for this repo.

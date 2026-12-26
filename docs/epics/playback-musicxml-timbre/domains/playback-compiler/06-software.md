# 06. Software Implementation Report — `playback-compiler` (`playback-musicxml-timbre`)

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Bounded Domain:** `playback-compiler` (Parallel Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md)  
> **Status:** Complete & Verified — ready for Tech Lead review

---

## Summary

Implemented per-part resolved timbre compilation inside the pure Go playback compiler (`pkg/core/playback`) and added disjoint CLI integration tests (`cmd/jiwa-cli/timbre_playback_test.go`) covering `compile-playback --no-humanize`. Every part in `Score.Parts` now produces an ordered, integer-only `PartTimbrePlan` entry (with explicit `0` values serialized verbatim), and every pitched `TimedEvent` routes its `Instrument` family from the resolved timbre while keeping transposition, written-key ornaments, and MIDI clamping `[21..108]` intact.

---

## 1. Files Modified & Added (Strict Blast Radius)

| File | Action | LOC | Purpose |
| :--- | :--- | :---: | :--- |
| [instrument.go](file:///home/edcariadhy/projects/jiwa/pkg/core/playback/instrument.go) | Modified | 167 | Added `PartTimbrePlan` (12 integer/string JSON keys, zero floats, zero `omitempty` on numeric fields), `Validate()`, `HasVibrato()`, `validateTimbreIntRange()`, updated `newPartSoundProfile(p, customTimbres)`, and added `buildPartTimbreProfiles(parts, customTimbres)` preserving `s.Parts` order |
| [playback.go](file:///home/edcariadhy/projects/jiwa/pkg/core/playback/playback.go) | Modified | 460 | Added `Plan.PartTimbres []PartTimbrePlan` (`json:"partTimbres,omitempty"`), extended `Plan.Validate()` with entry validation and duplicate `PartID` rejection (keeping `nil`/empty slices valid), and precomputed per-part profiles once before the repeat-unroll step loop |
| [timbre_playback_test.go](file:///home/edcariadhy/projects/jiwa/pkg/core/playback/timbre_playback_test.go) | Added | 553 | TDD unit, boundary, ordering, 3-layer override, determinism, instrument routing (all 14 presets + custom `french-horn`), Bb Clarinet transposition/trill, and `pipe-organ` clamping tests (`AC-1`–`AC-3`) |
| [timbre_playback_test.go](file:///home/edcariadhy/projects/jiwa/cmd/jiwa-cli/timbre_playback_test.go) | Added | 191 | Disjoint CLI integration tests (`TestCLITimbreSubcommandsPlayback`) against `demoAbideWithMe.json` covering built-in presets + untimbred `P3`, custom preset + explicit `0` overrides, byte-identical determinism across 2 runs, and exit-1 `DomainError` JSON on dangling `custom:missing` |

**Protected / Forbidden Paths Untouched:** Confirmed zero edits under `pkg/core/score/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/**`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`. (Parallel Wave 1 peer edits in `pkg/core/musicxml/**` and `cmd/jiwa-cli/timbre_musicxml_test.go` were not touched by this domain.)

---

## 2. Task DAG Completion (`PC-01` – `PC-04`)

| Task | Status | Evidence |
| :--- | :---: | :--- |
| **`PC-01`** | Done | Red-Green TDD: `TestPartTimbrePlanValidate` (all 22 rows of `FIX-AC2-02`) and `TestPartTimbrePlanHasVibrato` (`FIX-AC1-02`) failed on undefined `PartTimbrePlan`, then passed with `-race`; `instrument.go` is 167 LOC (`<= 200`) with zero float fields and zero `regexp` |
| **`PC-02`** | Done | `Plan.PartTimbres`, duplicate-ID guard in `Plan.Validate()`, and single-pass `buildPartTimbreProfiles` wired in `playback.go` (460 LOC, `<= 500`); all `FIX-AC1-01..03`, `FIX-AC2-01..04`, and `FIX-AC3-01..03` tests pass with `-race` |
| **`PC-03`** | Done | `TestCLITimbreSubcommandsPlayback` and existing `TestCLITimbreSubcommands` both pass with `-race` (`cmd/jiwa-cli` 1.156s) with zero edits to `main.go` or `main_test.go` |
| **`PC-04`** | Done | Purity, zero-float (`instrument.go`), WASM build, `bizwf ontology check`, `<= 500` LOC ratchet, protected-path check, and `./scripts/goal-timbre-oracle.sh` all passed (`BIZWF_ORACLE_METRIC=50.0`, 6/12 checks) |

### Domain Design Fidelity (`05a-trd-ii.md` §6)

- **Value Objects (`PartTimbrePlan`, `partSoundProfile`):** Immutable value types with `Validate()`, `HasVibrato()`, `isTransposed()`, and `soundingMIDI(int)` — zero anemic `0`-method structs.
- **Aggregate Read-Model Root (`Plan`):** `Plan.Validate()` enforces cross-entry `PartID` uniqueness while preserving backward compatibility for `nil`/empty `PartTimbres` literals.
- **Factory (`newPartSoundProfile`, `buildPartTimbreProfiles`):** Single-pass parse-don't-validate resolution via `score.ResolvePartTimbre`, defensive fallback to `instrumentForRole(p.Role)` on unknown family strings, and immediate error propagation.
- **Port (`Compiler`):** Existing 1-method ISP-compliant interface preserved unchanged (`<= 4` methods).

---

## 3. Verification Oracle Output

- `go test -race -count=1 ./pkg/core/playback/...`: **PASS** (`ok github.com/jiwa/jiwa/pkg/core/playback 1.177s`)
- `go test -race -count=1 -v -run 'TestCLITimbreSubcommands' ./cmd/jiwa-cli/...`: **PASS** (`TestCLITimbreSubcommands`, `TestCLITimbreSubcommandsMusicXML`, `TestCLITimbreSubcommandsPlayback` — `ok 1.156s`)
- `go test -race -count=1 ./...`: **PASS** (11/11 packages green, 0 failures — `cmd/jiwa-cli` 14.331s, `cmd/jiwa-wasm` 10.054s, `pkg/core` 1.206s, `dsl` 1.018s, `lint` 1.020s, `measure` 1.013s, `musicxml` 14.582s, `note` 1.018s, `playback` 1.205s, `score` 1.337s, `session` 1.301s)
- `! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/playback/`: **PASS** (0 matches)
- `! grep -rnE '\b(float32|float64)\b' pkg/core/playback/instrument.go`: **PASS** (0 matches)
- `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm`: **PASS** (exit 0)
- `bizwf ontology check`: **PASS** (`OK ontology check passed (173 files checked)`)
- Non-test file LOC ceiling (`<= 500` LOC): **PASS** (largest non-test file in `pkg/core/playback/` is `playback.go` at `460` LOC; `instrument.go` is `167` LOC)
- Protected-path diff check: **PASS** (empty diff)
- `./scripts/goal-timbre-oracle.sh`:
  - `BIZWF_ORACLE_METRIC=50.0`
  - `TIMBRE_SUMMARY: checks=6/12 threshold_ok=False`
  - `check:playback-plan-timbre-compilation`: **PASS**
  - `check:musicxml-timbre-roundtrip`: **PASS** (peer domain)
  - Remaining 6 failures are strictly downstream Epics 3 & 4 (`check:wasm-build-and-contracts`, `check:web-*`).

---

## 4. Test Fixture Notes & Deviations

- **`FIX-AC1-03` node IDs:** `score.NodeID` enforces `^[a-z]+_[1-9][0-9]*$`, so the non-lexicographic part-order test uses `p_60, p_2, p_30, p_10, p_9, p_1` (neither lexicographically nor numerically sorted) instead of alphabetic suffixes.
- **`FIX-AC3-03` extreme pitch clamping:** `Score.Validate()` rejects written pitches outside `[21..108]`, so the clamping test verifies valid extreme written notes pushed past bounds by transposition (`A0` with `OctaveChange: -1` -> clamped `21`; `C8` with `OctaveChange: +1` -> clamped `108`) under `pipe-organ` (`InstrumentOrgan`).
- **Non-blocking note (`coding-ontology/v1`):** `pkg/core/playback/timbre_playback_test.go` is 553 LOC (test-only file; production files are 167 and 460 LOC). No production complexity or interface violations found.

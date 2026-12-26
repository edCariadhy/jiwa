# 05b. Implementation Task DAG — `playback-compiler` (`playback-musicxml-timbre`)

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Bounded Domain:** `playback-compiler` (Parallel Wave 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/playback/**`, `cmd/jiwa-cli/timbre_playback_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/musicxml/**`, `pkg/core/score/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/**`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan sequences the playback timbre compiler into four small, verifiable steps with zero write overlap against the parallel MusicXML domain. First we build and unit-test the integer timbre value object and per-part profile factory, then wire precomputed profiles into playback compilation, and finally verify CLI parity and the frozen goal oracle. Every task carries an exact blast radius and deterministic verification command so implementation stays fast, pure, and race-free.

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`PC-01`** | `PartTimbrePlan` Value Object, Validation & `buildPartTimbreProfiles` Factory | `[]` | `AC-1`, `AC-2` (`FIX-AC1-02`, `FIX-AC2-02`) |
| **`PC-02`** | Wire `Plan.PartTimbres`, Duplicate Guard, Precomputed Profiles & Full Unit Suite | `["PC-01"]` | `AC-1`–`AC-3` (`FIX-AC1-01..03`, `FIX-AC2-01..04`, `FIX-AC3-01..03`) |
| **`PC-03`** | Disjoint CLI `compile-playback` Timbre Integration Tests | `["PC-02"]` | `AC-2`, `AC-10` (`FIX-AC2-04`, `FIX-AC10-02(a)`) |
| **`PC-04`** | Race Suite, Purity, WASM Build, Ontology Check, LOC Ceilings & Frozen Oracle | `["PC-03"]` | `AC-9`, `AC-10` (`FIX-AC9-01..02`, `FIX-AC10-03`) |

---

## 2. Detailed Task Specifications

### `PC-01` — `PartTimbrePlan` Value Object, Validation & `buildPartTimbreProfiles` Factory
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/playback/instrument.go` *(modify — keep `<= 200` LOC)*
  - `pkg/core/playback/timbre_playback_test.go` *(new — initial unit tests for `PartTimbrePlan.Validate`, `HasVibrato`, and factory behavior)*
- **Implementation Requirements:**
  - Add exported `PartTimbrePlan` struct in `pkg/core/playback/instrument.go` with exact 12 JSON tags (`partId`, `presetId`, `basePresetId`, `instrument`, `midiProgram`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`), zero float fields, and zero `omitempty` on numeric fields.
  - Implement `(pt PartTimbrePlan) Validate() error`: reject empty `PartID`/`PresetID`/`BasePresetID` (`score.ErrInvalidScore`), invalid `pt.Instrument` (`score.ErrInvalidScore`), `MIDIProgram` outside `1..128` (`score.ErrOutOfRange`), and all 7 integer shaping bounds using `score.MinTimbre*` / `score.MaxTimbre*` via a clean `validateTimbreIntRange` helper (`score.ErrOutOfRange`).
  - Implement `(pt PartTimbrePlan) HasVibrato() bool`: return `pt.VibratoDepthCents > 0 && pt.VibratoRateTenthsHz > 0`.
  - Update `newPartSoundProfile(p score.Part, customTimbres []score.CustomTimbrePreset) (partSoundProfile, PartTimbrePlan, error)` to call `score.ResolvePartTimbre(p, customTimbres)`, propagate any error immediately, map `InstrumentKind(resolved.InstrumentFamily)` with defensive fallback to `instrumentForRole(p.Role)` if invalid, preserve `p.Transpose.Semitones()`, validate the built `PartTimbrePlan`, and return `(profile, planEntry, nil)`.
  - Add `buildPartTimbreProfiles(parts []score.Part, customTimbres []score.CustomTimbrePreset) ([]partSoundProfile, []PartTimbrePlan, error)` preserving exact `parts` slice order.
  - Keep every function `<= 50` LOC and nesting `<= 3` via flat guard clauses.
  - Author initial unit tests in `pkg/core/playback/timbre_playback_test.go` covering every boundary row of `FIX-AC2-02` (missing IDs, invalid instrument, `midiProgram` `0`/`129`, all 7 shaping min-1 / max+1 violations, plus valid min and max extremes) and `HasVibrato()` truth table (`FIX-AC1-02`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestPartTimbrePlan(Validate|HasVibrato)' ./pkg/core/playback/...
  ```
- **`done_when`:** All `FIX-AC2-02` validation boundary cases and `HasVibrato()` cases pass with `-race`, `instrument.go` has zero float fields and zero `regexp`/external imports, and `instrument.go` is `<= 200` LOC.

---

### `PC-02` — Wire `Plan.PartTimbres`, Duplicate Guard, Precomputed Profiles & Full Unit Suite
- **`deps`:** `["PC-01"]`
- **`blast_radius`:**
  - `pkg/core/playback/playback.go` *(modify — keep `<= 500` LOC)*
  - `pkg/core/playback/timbre_playback_test.go` *(expand — full `AC-1`, `AC-2`, `AC-3` fixture coverage)*
- **Implementation Requirements:**
  - Add `PartTimbres []PartTimbrePlan` (`json:"partTimbres,omitempty"`) to `Plan` in `pkg/core/playback/playback.go`.
  - Extend `(p Plan) Validate() error`: validate every entry in `p.PartTimbres` via `pt.Validate()` and reject duplicate `PartID` values with `score.ErrInvalidScore`; allow `nil` or empty `PartTimbres` so hand-built test literals keep passing (`FIX-AC2-03`).
  - In `compilePlan`: call `partProfiles, partTimbres, err := buildPartTimbreProfiles(s.Parts, s.CustomTimbres)` once before the unrolled measure loop, return `Plan{}, err` on failure, replace `sound := newPartSoundProfile(p)` inside the loop with `sound := partProfiles[pIdx]`, and set `PartTimbres: partTimbres` on the returned `Plan`.
  - Keep `p.Transpose.Semitones()`, written-key trill realization (`ActivePartKeySignature`), and MIDI clamping `[21..108]` untouched.
  - Expand `pkg/core/playback/timbre_playback_test.go` to cover all remaining fixtures from `03c-test-fixtures.md`:
    - `FIX-AC1-01`: 4-part mixed SATB score (`flute`, untimbred `nil`, `choir-ooh`, `pizzicato-strings`) verifying exact length 4, `s.Parts` order, and all 12 fields.
    - `FIX-AC1-02`: Explicit-`0` overrides serialized verbatim in `MarshalPlan` raw JSON (zero dropped keys).
    - `FIX-AC1-03`: 6-part non-lexicographic IDs (`p_zeta`, `p_alpha`, `p_mu`, `p_beta`, `p_omega`, `p_gamma`) preserving exact `s.Parts` order.
    - `FIX-AC2-01`: 3-layer override precedence (`flute` -> `custom:dry-flute` -> part shape) honoring explicit `0` at both custom and part layers.
    - `FIX-AC2-03`: `Plan.Validate()` duplicate `PartID` rejection, empty/`nil` literal acceptance, and `playback.Compile` error on `custom:nonexistent` and `not-a-preset`.
    - `FIX-AC2-04`: 5 consecutive `Compile` + `MarshalPlan` runs under `Humanize: false` are byte-identical.
    - `FIX-AC3-01`: All 14 built-in presets + `custom:<id>` based on `french-horn` routing every `TimedEvent.Instrument` (never stuck on `soprano`'s `vocal`).
    - `FIX-AC3-02`: Bb Clarinet (`-2` semitones) with `flute` timbre keeps sounding `Bb4` (`70`) for written `C5` and preserves written-key trill realization identically to untimbred compilation.
    - `FIX-AC3-03`: `pipe-organ` timbre on extreme notes (`C0`, `C9`) emits `organ` and clamps MIDI to `[21..108]`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/playback/...
  ```
- **`done_when`:** All new and existing `pkg/core/playback` tests pass with `-race`, and `playback.go` stays strictly `<= 500` LOC.

---

### `PC-03` — Disjoint CLI `compile-playback` Timbre Integration Tests
- **`deps`:** `["PC-02"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/timbre_playback_test.go` *(new — zero edits to `cmd/jiwa-cli/main.go` or `cmd/jiwa-cli/main_test.go`)*
- **Implementation Requirements:**
  - Author `TestCLITimbreSubcommandsPlayback` in `cmd/jiwa-cli/timbre_playback_test.go` (named with prefix `TestCLITimbreSubcommands` so it avoids colliding with Epic 1's `TestCLITimbreSubcommands` in `main_test.go` while still executing under `go test -run TestCLITimbreSubcommands`).
  - Exercise `run([]string{"replay", "-"}, ...)` and `run([]string{"compile-playback", "--no-humanize", "-"}, ...)` against `web/src/editor/adapters/demoAbideWithMe.json`:
    1. Apply built-in presets (`flute` with explicit shaping on `P1`, `choir-ooh` on `P2`, `pizzicato-strings` on `P4`), leave `P3` untimbred (`nil`), plus a second scenario with a custom preset (`custom:dry-flute`) and explicit `0` overrides (`brightnessPct: 0`, `vibratoDepthCents: 0`, `vibratoRateTenthsHz: 0`, `warmthPct: 0`, `vowelMorphPct: 0`).
    2. Assert `compile-playback --no-humanize` returns byte-identical stdout across two consecutive invocations (`FIX-AC2-04`).
    3. Assert `partTimbres` preserves exact `s.Parts` order, carries all 12 JSON keys including explicit `0`s verbatim in raw JSON, and routes `P1` events to `"woodwind"` and `P4` events to `"strings"` (`FIX-AC10-02(a)`).
    4. Assert `compile-playback --no-humanize` exits `1` with JSON `DomainError` when given a score with a dangling `custom:missing` reference.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestCLITimbreSubcommands' ./cmd/jiwa-cli/...
  ```
- **`done_when`:** `TestCLITimbreSubcommandsPlayback` and existing `TestCLITimbreSubcommands` both pass with `-race`, and neither `cmd/jiwa-cli/main.go` nor `cmd/jiwa-cli/main_test.go` is modified.

---

### `PC-04` — Race Suite, Purity, WASM Build, Ontology Check, LOC Ceilings & Frozen Oracle
- **`deps`:** `["PC-03"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-1`–`AC-3`, `AC-9`, `AC-10`).
- **Implementation Requirements:**
  - Run the full repository Go race suite (`go test -race -count=1 ./...`), confirming `TestStaticCorePurity` and `TestCorpusMXLRoundTripCLI` (all 16 corpus scores) pass with zero regressions.
  - Verify zero `"regexp"` imports in non-test `pkg/core/playback/*.go` and verify `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` compiles cleanly without modifying `web/public/jiwa-core.wasm`.
  - Run `bizwf ontology check` (`status: ok`, 0 diagnostics).
  - Verify every non-test Go file in `pkg/core/playback/` is strictly `<= 500` LOC (`coding-ontology/v1`).
  - Confirm `git diff --name-only` touches zero forbidden/protected paths (strictly confined to `pkg/core/playback/**`, `cmd/jiwa-cli/timbre_playback_test.go`, and this domain's spec artifacts).
  - Run `./scripts/goal-timbre-oracle.sh` and confirm `check:playback-plan-timbre-compilation` PASSES alongside all four prior checks (`>= 5/12` checks, `BIZWF_ORACLE_METRIC >= 41.67` from `playback-compiler` alone; `>= 6/12` once `musicxml-codec` lands).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && \
  ! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/playback/ && \
  GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm && \
  bizwf ontology check && \
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' $(ls pkg/core/playback/*.go | grep -v '_test.go$') && \
  test -z "$(git diff --name-only -- pkg/core/musicxml pkg/core/score pkg/core/purity_test.go cmd/jiwa-cli/main.go cmd/jiwa-cli/main_test.go cmd/jiwa-wasm web docs/ontology.cue testdata/corpus scripts/goal-timbre-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  ./scripts/goal-timbre-oracle.sh | tee /tmp/timbre-oracle-pc.out && \
  ! grep -q '^\[FAIL\] check:playback-plan-timbre-compilation:' /tmp/timbre-oracle-pc.out && \
  grep -q 'BIZWF_ORACLE_METRIC=' /tmp/timbre-oracle-pc.out && \
  awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 41.67)}' /tmp/timbre-oracle-pc.out
  ```
- **`done_when`:** All Go race tests, `TestStaticCorePurity`, WASM compile check, `bizwf ontology check`, `<= 500` LOC check, protected-path check, and `./scripts/goal-timbre-oracle.sh` (`check:playback-plan-timbre-compilation` green, zero regressions on prior 4 checks) pass with exit code `0`.

# 05b. Implementation Task DAG — `playback-core` (`playback-and-musicxml-expressive-directions`)

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2)  
> **Bounded Domain:** `playback-core` (Wave 1 of 1 — parallel with `musicxml-core`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/playback/expression.go`, `pkg/core/playback/playback.go`, `pkg/core/playback/expression_playback_test.go`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/purity_test.go`, `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/**`, `pkg/core/playback/{instrument.go,repeats.go,grace.go,ornament.go,tie_graph.go,fermata.go}`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs |
| :--- | :--- | :--- | :--- |
| **`PC-01`** | Two-Table `expressionTables` Dynamics, `ppp..fff` Hairpin Bounds & Velocity Delegation | `[]` | `AC-1`, `AC-2`, `AC-3`, `AC-4` |
| **`PC-02`** | `TimedEvent.TimbrePresetID` Contract & Repeat-Unrolled `pizz.`/`arco` Timeline | `["PC-01"]` | `AC-5`, `AC-6` |
| **`PC-03`** | Comprehensive Playback Unit & Mutant-Killing Tests (`AC-1`–`AC-6`) | `["PC-02"]` | `AC-1`–`AC-6` |
| **`PC-04`** | Purity, Ontology, LOC Ceiling, Protected-Path & Frozen Goal Oracle Certification | `["PC-03"]` | `AC-11`, `AC-12` |

---

## 2. Detailed Task Specifications

### `PC-01` — Two-Table `expressionTables` Dynamics, `ppp..fff` Hairpin Bounds & Velocity Delegation
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/playback/expression.go` *(modify — keep `<= 500` LOC)*
  - `pkg/core/playback/playback.go` *(modify — keep `<= 500` LOC)*
- **Implementation Requirements:**
  - In `pkg/core/playback/expression.go`, replace the tuple return `(map[string][]dynPoint, map[string][]hairpinRange)` of `buildExpressionTables` with a cohesive `expressionTables` struct storing `dynsByStaff`, `hairpinsByStaff`, `accentsByStepEvent`, and `accentsByStaff`.
  - Add `strictAfter bool` and receiver method `appliesAt(beat measure.Fraction, includeStrictAfter bool) (matched, past bool)` on `dynPoint`:
    - Sustaining dynamics (`sp.Level.IsSustaining()`) append `dynPoint{beat: t.onsetBeat, velocity: sp.Level.Velocity(), strictAfter: false}`.
    - Accents (`sp.Level.IsAccent()`) record `accentsByStepEvent[stepEventKey{stepIdx: k, eventID: startID}] = sp.Level`; non-grace events (`!t.event.IsGrace()`) also append `accentPoint{beat: t.onsetBeat, level: sp.Level}` to `accentsByStaff[staffID]`.
    - Settle accents (`settle, ok := sp.Level.SettleLevel()`) additionally append `dynPoint{beat: t.onsetBeat, velocity: settle.Velocity(), strictAfter: true}`.
    - Sort `dynsByStaff` via `sort.SliceStable` (primary `beat` ascending, tie-break `!strictAfter` before `strictAfter`); sort `accentsByStaff` via `sort.SliceStable` by `beat` ascending.
  - Upgrade dynamic & hairpin helpers:
    - `activeDynamicVel(beat, list, includeStrictAfter)` MUST break only when `cmp > 0`, never on `cmp == 0`.
    - `dynamicAtOrNear(beat, list)` MUST match only `!d.strictAfter` points so `p < fp` and `p < sfz` never flatten onto `54`.
    - Hairpin `startVel` MUST query `activeDynamicVel(ts.onsetBeat, sList, true)` so `fp < f` starts at `54`.
    - Widen `clampDynVelocity` from `[38, 116]` to `[score.DynPPP.Velocity(), score.DynFFF.Velocity()]` (`[26, 124]`).
    - Give `hairpinRange` receiver methods `overlaps(startBeat, endBeat measure.Fraction) bool` (`startBeat < hp.endBeat && endBeat > hp.startBeat`) and `interpolate(beat measure.Fraction, isEnd bool) (int, bool)` so arrival notes immediately following a hairpin are never misclassified as inside it.
  - Add three cohesive query methods on `expressionTables` (with compact value query structs so every function stays `<= 4` params, `<= 50` LOC, `nesting <= 3`):
    - `resolveNoteVelocity(q noteVelocityQuery) (startVel, endVel int, hasAccent bool)`: resolves base velocity at written `pos`, applies `ResolveAttackVelocity` for `accentsByStepEvent` or `accentsByStaff` fallback, sets `endVel` to hairpin target if overlapping a hairpin, else `settle.Velocity() + humanizeDelta` for `fp`/`sfp`, else `startVel`.
    - `resolveOrnamentSliceVelocity(q ornamentSliceQuery) (startVel, endVel int)`: preserves host velocity on slice `0` (and all slices when `!hasAccent`); for accented slices `1..N-1`, resolves velocity at `slStart` without re-spiking (letting `fp` settle to `54` and `sfz` return to base).
    - `resolveGraceVelocity(q graceVelocityQuery) (startVel, endVel int)`: queries **only** `accentsByStepEvent` (never `accentsByStaff`) so leading grace notes never double-spike from host `sfz`, while grace-anchored accents still spike cleanly.
  - In `pkg/core/playback/playback.go`, update `compilePlan` to build `expr := buildExpressionTables(...)` and delegate grace, pitched, and ornament velocity calculations to `expr` methods. Keep zero new float fields and keep `playback.go <= 500` LOC.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/playback/... && \
  test "$(wc -l < pkg/core/playback/expression.go)" -le 500 && \
  test "$(wc -l < pkg/core/playback/playback.go)" -le 500
  ```
- **`done_when`:** All existing playback tests pass with `-race`, both `expression.go` and `playback.go` stay `<= 500` LOC, and zero new float fields or duplicated dynamic tables exist.

---

### `PC-02` — `TimedEvent.TimbrePresetID` Contract & Repeat-Unrolled `pizz.`/`arco` Timeline
- **`deps`:** `["PC-01"]`
- **`blast_radius`:**
  - `pkg/core/playback/expression.go` *(modify — keep `<= 500` LOC)*
  - `pkg/core/playback/playback.go` *(modify — keep `<= 500` LOC)*
- **Implementation Requirements:**
  - In `pkg/core/playback/expression.go`:
    - Add canonical constants `timbrePresetPizzicato score.TimbrePresetID = "pizzicato-strings"` and `timbrePresetBowed score.TimbrePresetID = "bowed-strings"`.
    - Add value object `techniqueSwitch` (`techNone`, `techPizzicato`, `techArco`) with receiver method `resolvePreset(basePreset score.TimbrePresetID) score.TimbrePresetID`:
      - `techPizzicato` -> `"pizzicato-strings"`.
      - `techArco` -> `"bowed-strings"` when `basePreset == "pizzicato-strings"`, else `""`.
      - `techNone` -> `""`.
    - Add `parseTechniqueSwitch(text string) (techniqueSwitch, bool)` normalizing via `strings.TrimSpace(strings.TrimRight(strings.ToLower(strings.TrimSpace(text)), ".,:;!"))` and matching `"pizz"`/`"pizzicato"` -> `techPizzicato`, `"arco"`/`"coll'arco"`/`"col arco"` -> `techArco`, all else -> `(techNone, false)`.
    - Populate `techniquesByStaff map[string][]techniquePoint` inside `buildExpressionTables` strictly from `sp.Kind == score.SpanDirection && sp.Category == score.DirectionTechnique` across all unrolled `stepsByEventID[startID]`, sorted per staff via `sort.SliceStable` by `beat` ascending.
    - Add receiver method `(et expressionTables) resolveTimbreOverride(staffID string, beat measure.Fraction, basePreset score.TimbrePresetID) score.TimbrePresetID` scanning `techniquesByStaff[staffID]` up to `beat` (`<= 0`, breaking on `> 0`) and returning `active.resolvePreset(basePreset)`.
  - In `pkg/core/playback/playback.go`:
    - Add `TimbrePresetID score.TimbrePresetID` with JSON tag `` `json:"timbrePresetId,omitempty"` `` directly after `Instrument` on `TimedEvent`, plus receiver method `HasTimbreOverride() bool`.
    - Inside `compilePlan`, pass `basePreset := partTimbres[pIdx].BasePresetID` and set `TimbrePresetID` via `expr.resolveTimbreOverride(string(st.StaffID), ..., basePreset)` on all three `TimedEvent` emission paths: grace slices (`sl.start`), ornament slices (`slStart`), and standard/chord/tied notes (`pos`). Keep `TimedEvent.Instrument` untouched.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/playback/... && \
  test "$(wc -l < pkg/core/playback/expression.go)" -le 500 && \
  test "$(wc -l < pkg/core/playback/playback.go)" -le 500
  ```
- **`done_when`:** All existing playback tests (including `timbre_playback_test.go` and `playback_test.go` JSON baselines) pass with `-race`, `TimbrePresetID` omits cleanly when empty, and both files remain `<= 500` LOC.

---

### `PC-03` — Comprehensive Playback Unit & Mutant-Killing Tests (`AC-1`–`AC-6`)
- **`deps`:** `["PC-02"]`
- **`blast_radius`:**
  - `pkg/core/playback/expression_playback_test.go` *(modify)*
- **Implementation Requirements:**
  - Implement deterministic unit and mutant-killing tests covering every fixture and boundary case in `03c-test-fixtures.md` Sections 3.1–3.6:
    1. **`AC-1` (`FX-AC1-EXTREMES`, `AC1-B1..B4`):** `ppp` (`26`) and `fff` (`124`) velocities; fallback diminuendo from `pp` (`38`) reaching `26` (killing legacy `[38, 116]` lower clamp); fallback crescendo from `ff` (`116`) reaching `124` (killing legacy upper clamp); fallback diminuendo from `ppp` staying at `26`; fallback crescendo from `fff` staying at `124`.
    2. **`AC-2` (`FX-AC2-SFZ`, `AC2-B1..B4`):** Parameterized `sfz`, `sf`, `fz` non-latching spikes from `p` (`54` -> `114` -> `54`), `mf` (`86` -> `114` -> `86`), and `f` (`102` -> `127` -> `102`), verifying `EndVelocity == Velocity` outside hairpins and verifying `p < sfz` ramps cleanly on middle note before spiking.
    3. **`AC-3` (`FX-AC3-FP`, `FX-AC3-HAIRPIN-A/B/C`, `AC3-B1..B4`):** Parameterized `fp` and `sfp` attack (`108` from `p`, `127` from `ff`), `EndVelocity == 54` outside hairpins (and `clamp(54 + h, 1, 127)` with humanization), subsequent settle to `54` until `mf` overrides; `p < fp` (`e1..e2` crescendo arriving at `e3=fp`: `e2 > 54`, `e3` spikes, `e3.EndVelocity == 54`); `fp < f` (`e1=fp`, `e1..e2` crescendo arriving at `e3=f`: `e1=108`, `e2` strictly in `(54, 102)`, `e3=102`); same-beat `mf` + `fp` across two voices (`AC3-B1`); `fp` with no preceding dynamic (`AC3-B2`); `fp` inside a hairpin following hairpin `EndVelocity` (`AC3-B4`).
    4. **`AC-4` (`AC4-V1/V2`, `AC4-G1/G2`, `AC4-O1/O2`, `AC4-T1`, `AC4-R1`, `AC4-REP`):** Chord `sfz` spiking all pitches; two-voice simultaneous beat `sfz` via `accentsByStaff`; leading grace note NOT double-spiked by host `sfz` (`AC4-G1`) while grace-anchored `sfz` spikes grace only (`AC4-G2`); ornamented note `sfz` and `fp` spiking slice `0` only while slices `1..N-1` return to base / settle to `54`; tied continuation `fp` settling next note without re-articulating; rest-anchored `fp` settling next note; repeat bar `|: p sfz none :|` matching on pass 1 and pass 2.
    5. **`AC-5` (`FX-AC5-PIZZ`, `AC5-B1..B5`):** `pizz.` -> `"pizzicato-strings"` and `arco` -> `""` (omitted in `MarshalPlan` JSON); case/punctuation variants (`"PIZZ."`, `"pizz"`, `"Pizzicato!"`, `"pizz.,"`, `"ARCO"`, `"arco."`, `"coll'arco"`, `"col arco:"`); pizzicato-base part reverting to `"bowed-strings"` on `arco` (`AC5-B3`); baseline score omitting `"timbrePresetId"` in JSON (`AC5-B4`); co-located `"pizz."` then `"arco"` deterministically resolving to `"arco"` (`AC5-B5`).
    6. **`AC-6` (`AC6-S1..S8`):** Non-technique categories (`expression`, `tempo`, `rehearsal`) with `"pizz."` ignored; `"con sord."` and `"trem."` preserving active `"pizzicato-strings"`; vocal part role accepting `"pizz."` without mutating `Instrument`; two-staff part isolating `pizz.` to target staff; rest-anchored `pizz.`; propagation across chords, tied pairs, grace notes, and ornament slices; repeat bar `|: none pizz. :|` keeping pass 1 beat 1 default and pass 2 beat 1 `"pizzicato-strings"`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/playback/...
  ```
- **`done_when`:** Every new subtest and all existing tests in `pkg/core/playback/...` pass with `-race` and zero flaky/order-dependent assertions.

---

### `PC-04` — Purity, Ontology, LOC Ceiling, Protected-Path & Frozen Goal Oracle Certification
- **`deps`:** `["PC-03"]`
- **`blast_radius`:** *(verification-only; zero new production files)*
- **Implementation Requirements:**
  - Run full pure-Go core race suite (`go test -race -count=1 ./pkg/core/...`) including `TestStaticCorePurity` (verifying stdlib-only imports, zero cross-imports, zero new float fields, `ISP <= 4`, and anti-anemic receiver counts).
  - Verify `bizwf ontology check --repo . --json` reports `0` diagnostics and `docs/ontology.cue` is unmodified.
  - Verify non-test Go file ceilings (`expression.go <= 500` LOC, `playback.go <= 500` LOC).
  - Verify `git diff --name-only` touches only `pkg/core/playback/{expression.go,playback.go,expression_playback_test.go}` and `docs/epics/playback-and-musicxml-expressive-directions/domains/playback-core/**` (zero protected or sibling-domain files).
  - Run `./scripts/goal-expressive-directions-oracle.sh` and confirm `check:playback-sfz-fp-and-pizz-arco` passes alongside `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, and `check:corpus-and-ontology-zero-regression` (`>= 4/11` solo, `>= 5/11` once `musicxml-core` merges).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  bizwf ontology check --repo . --json && \
  test "$(wc -l < pkg/core/playback/expression.go)" -le 500 && \
  test "$(wc -l < pkg/core/playback/playback.go)" -le 500 && \
  test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/purity_test.go pkg/core/score pkg/core/dsl pkg/core/musicxml cmd web testdata/corpus scripts/goal-expressive-directions-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-expressive-directions-oracle.sh || true) | grep -E 'BIZWF_ORACLE_METRIC=|EXPRESSIVE_DIRECTIONS_SUMMARY:|FAIL check:(ast-|playback-|corpus-)'
  ```
- **`done_when`:** Full core test suite and `TestStaticCorePurity` pass with `-race`, `bizwf ontology check --repo . --json` exits `0`, both non-test files stay `<= 500` LOC, zero protected/out-of-scope paths are touched, and `check:playback-sfz-fp-and-pizz-arco` plus all three Epic 1 checks pass in the frozen goal oracle (zero `FAIL check:(ast-|playback-|corpus-)` lines).

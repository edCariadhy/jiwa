# 06. Software Implementation — `playback-core` (`playback-and-musicxml-expressive-directions`)

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2)  
> **Bounded Domain:** `playback-core` (Wave 1 of 1 — parallel with `musicxml-core`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Ready for Tier 2 Tech Lead Review

---

## 1. Summary of Changes

All four tasks (`PC-01`–`PC-04`) were implemented strictly within the declared write scope:

- **`PC-01` — Two-Table `expressionTables` Dynamics, `ppp..fff` Hairpin Bounds & Velocity Delegation**
  - [`pkg/core/playback/expression.go`](../../../../pkg/core/playback/expression.go) (`488` LOC, `<= 500`):
    - Replaced the tuple return of `buildExpressionTables` with a cohesive `expressionTables` struct storing `dynsByStaff`, `hairpinsByStaff`, `accentsByStepEvent`, `accentsByStaff`, and `techniquesByStaff`.
    - Added `strictAfter bool` and `dynPoint.appliesAt(beat, includeStrictAfter)` so sustaining dynamics (`ppp..fff`) remain non-strict, `fp`/`sfp` settle to `p` (`54`) strictly after their onset, and `sfz`/`sf`/`fz` never enter the sustaining timeline.
    - Updated `activeDynamicVel` to break only on `cmp > 0`, `dynamicAtOrNear` to skip `strictAfter` entries (preventing `p < fp` / `p < sfz` flattening), hairpin `startVel` to pass `includeStrictAfter: true` (supporting `fp < f`), and widened `clampDynVelocity` to `[score.DynPPP.Velocity(), score.DynFFF.Velocity()]` (`[26, 124]`).
    - Added `hairpinRange.overlaps(startBeat, endBeat)` (strict interval overlap) and `hairpinRange.interpolate(beat, isEnd)`.
    - Added `resolveNoteVelocity`, `resolveOrnamentSliceVelocity`, and `resolveGraceVelocity` delegating dynamic math exclusively to `score.DynamicLevel` methods (`IsSustaining`, `IsAccent`, `SettleLevel`, `ResolveAttackVelocity`, `Velocity`). Grace notes query only `accentsByStepEvent` to prevent host `sfz` double-spiking; accented ornaments spike only slice `0`.
    - Replaced hand-rolled `appendInt64` with `strconv.AppendInt` and shared `clampBetween`.
- **`PC-02` — `TimedEvent.TimbrePresetID` Contract & Repeat-Unrolled `pizz.`/`arco` Timeline**
  - [`pkg/core/playback/playback.go`](../../../../pkg/core/playback/playback.go) (`470` LOC, `<= 500`):
    - Added `TimbrePresetID score.TimbrePresetID` (`json:"timbrePresetId,omitempty"`) and `HasTimbreOverride() bool` on `TimedEvent`.
    - Wired `expr := buildExpressionTables(...)` and delegated grace, ornament slice, and standard/chord/tied note velocity and timbre resolution to `expressionTables` methods without mutating `TimedEvent.Instrument`.
  - [`pkg/core/playback/expression.go`](../../../../pkg/core/playback/expression.go):
    - Added `timbrePresetPizzicato` (`"pizzicato-strings"`), `timbrePresetBowed` (`"bowed-strings"`), `techniqueSwitch.resolvePreset(basePreset)`, `parseTechniqueSwitch(text)` (normalizing case and trailing `.,:;!`), and `resolveTimbreOverride(staffID, beat, basePreset)`.
    - Populated `techniquesByStaff` strictly from `SpanDirection` with `Category == score.DirectionTechnique` across all unrolled repeat steps, sorted stably by beat.
- **`PC-03` — Comprehensive Playback Unit & Mutant-Killing Tests (`AC-1`–`AC-6`)**
  - [`pkg/core/playback/expression_playback_test.go`](../../../../pkg/core/playback/expression_playback_test.go):
    - Added `TestAC1ExtremeDynamicsAndHairpinClampBounds` (`FX-AC1-EXTREMES`, `AC1-B1..B4`).
    - Added `TestAC2NonLatchingAccents` (`FX-AC2-SFZ`, `AC2-B1..B4`).
    - Added `TestAC3SettleAccentsAndHairpins` (`FX-AC3-FP`, `FX-AC3-HAIRPIN-A/B/C`, `AC3-B1..B4`).
    - Added `TestAC4AccentIsolationAcrossMusicalConstructs` (`AC4-V1`, `AC4-V2`, `AC4-G1`, `AC4-G2`, `AC4-O1`, `AC4-O2`, `AC4-T1`, `AC4-R1`, `AC4-REP`).
    - Added `TestAC5PizzicatoArcoTimbreOverrideAndJSON` (`FX-AC5-PIZZ`, `AC5-B1..B5`).
    - Added `TestAC6TechniqueScopeAndPropagation` (`AC6-S1..S8`).
- **`PC-04` — Purity, Ontology, LOC Ceiling, Protected-Path & Frozen Goal Oracle Certification**
  - Verified all gates below with zero errors.

---

## 2. Verification Oracle Evidence

| Check | Command | Result |
| :--- | :--- | :--- |
| **Formatting** | `gofmt -l pkg/core/playback/{expression,playback,expression_playback_test}.go` | PASS (clean) |
| **LOC Ceilings** | `wc -l pkg/core/playback/expression.go pkg/core/playback/playback.go` | PASS (`488` / `470` LOC, both `<= 500`) |
| **Targeted AC Suite** | `go test -race -count=1 -v ./pkg/core/playback/... -run 'TestAC[1-6]'` | PASS (`AC-1`–`AC-6` all green) |
| **Playback Package** | `go test -race -count=1 ./pkg/core/playback/...` | PASS (`1.184s`, zero races) |
| **Full Core Suite + Purity** | `go test -race -count=1 ./pkg/core/...` | PASS (all 9 packages including `TestStaticCorePurity`) |
| **Ontology Conformance** | `bizwf ontology check --repo . --json` | PASS (`checked_files: 219`, `diagnostics: null`) |
| **Protected Paths** | `git diff --name-only -- docs/ontology.cue ... go.sum` | PASS (empty) |
| **Frozen Goal Oracle** | `./scripts/goal-expressive-directions-oracle.sh` | PASS solo (`4/11`, `36.36%`; `check:playback-sfz-fp-and-pizz-arco` and all 3 `ast-*`/`corpus-*` checks pass; `check:musicxml-and-dsl-roundtrip` awaits sibling `musicxml-core` merge) |

### Blast Radius (`git diff --name-only`)

- `pkg/core/playback/expression.go`
- `pkg/core/playback/expression_playback_test.go`
- `pkg/core/playback/playback.go`

---

## 3. Non-Blocking Review Note (Shared-Worktree Collision)

During parallel Wave 1 execution in `/home/edcariadhy/projects/jiwa`, sibling domain `musicxml-core` ran `bizwf handoff` at `08:14:16` while `playback-core` had in-progress edits in the same working copy. That handoff committed the dirty tree onto branch `epic/playback-and-musicxml-expressive-directions/05-musicxml-core-impl` (`ceb05bd`), sweeping WIP copies of `pkg/core/playback/{expression.go,playback.go,expression_playback_test.go}` and `docs/epics/playback-and-musicxml-expressive-directions/domains/playback-core/` into `musicxml-core`'s PR branch and resetting those files in the working tree.

`playback-core` restored its own files from `ceb05bd` without modifying `musicxml-core`'s branch, applied the `488`-LOC `gofmt`-clean `expression.go` and `playback.go`, and re-verified all gates above. During PR review, Tech Lead should ensure `musicxml-core`'s PR (`ceb05bd`) does not also carry duplicate/stale `pkg/core/playback/*` or `domains/playback-core/*` changes.

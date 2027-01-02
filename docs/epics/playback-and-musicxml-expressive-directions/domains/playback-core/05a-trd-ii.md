# 05a. TRD II — Domain & Essential Complexity Design (`playback-core`)

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2)  
> **Bounded Domain:** `playback-core` (Wave 1 of 1 — parallel with `musicxml-core`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`playback-core`)  
> **State Diagram:** `state_diagram_needed: false` *(pure stateless snapshot-to-plan compilation with zero multi-stage domain lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `playback` [`pkg/core/playback`, `allowed_imports: ["measure", "note", "score"]`, `pure: true`])  
> **Exclusive Write Scope:** `pkg/core/playback/expression.go`, `pkg/core/playback/playback.go`, `pkg/core/playback/expression_playback_test.go`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/purity_test.go`, `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/**`, `pkg/core/playback/{instrument.go,repeats.go,grace.go,ornament.go,tie_graph.go,fermata.go}`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today the playback compiler records every dynamic into one sustaining timeline, leaving sudden accents latched forever while mid-piece plucked markings do nothing. This design introduces a cohesive expression engine that separates sustaining dynamics from single-attack accents, widens hairpin fallback bounds to extreme levels, and tracks per-staff string switches across unrolled repeats. All logic stays standard-library Go inside two existing files under five hundred lines each, keeping baseline JSON byte-identical and unblocking downstream Web Audio integration.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Dynamic Model** | Two-table sustaining (`strictAfter`) vs. two-tier accent lookup |
| **Hairpin Bounds** | Widen fallback clamp to `ppp..fff` (`[26, 124]`) and fix overlap check |
| **Attack & Tail** | `sfz`/`sf`/`fz` spike only; `fp`/`sfp` spike then settle to `54` |
| **Timbre Override** | Optional `TimedEvent.timbrePresetId` toggled by `pizz.` and `arco` |
| **Craft & Purity** | Stdlib-only Go, zero new float fields, `<= 500` LOC per file |
| **State Diagram** | `state_diagram_needed: false` (pure snapshot-to-schedule projection) |

---

## 1. First-Principles Domain Invariants

Before naming any synthesizer, browser runtime, or transport adapter, `playback-core` is governed by **seven irreducible domain truths** over its pure projection function:

```text
PlaybackCompiler:  Compile:  Score_t x Revision x CompileOptions -> Plan | DomainError
Determinism:       MarshalPlan(Compile(S, r, o)) == MarshalPlan(Compile(S, r, o))  (byte-identical)
ZeroMutation:      Compile treats *score.Score as strictly read-only
ExactBeats:        All timeline comparisons, hairpins, accents, and switches use measure.Fraction
```

### Concrete Worked Example (String Quartet Expressive Compilation)

1. Arranger Sari writes eight quarter notes across two 4/4 bars for Violin I (default preset `"bowed-strings"`).
2. She marks bar 1 beat 1 `p` (`54`), beat 2 `sfz`, beat 4 `fp`, and bar 2 beat 1 `mf` (`86`).
3. The compiler emits beat 1 at velocity `54`, spikes beat 2 to `114` (`endVelocity: 114`), returns beat 3 to `54`, and spikes beat 4 to `108` with tail velocity `54` while settling subsequent notes to `54` until `mf` overrides it.
4. She marks bar 2 beat 1 with technique `"pizz."` and beat 3 with `"arco"`.
5. Compiled events on bar 2 beats 1–2 carry `timbrePresetId: "pizzicato-strings"`, while beat 3 clears the override (omitted in JSON) so playback restores the part's bowed preset.

### 1.1 Irreducible Domain Truths

1. **Pure Stdlib Go, Zero Cross-Imports & Zero New Float Fields (`INV-PLAYBACK-PURE`, `AC-11`):**
   - `pkg/core/playback` imports only Go stdlib packages plus `measure`, `note`, and `score` (never `musicxml`, `dsl`, `lint`, `session`, `os`, `time`, or `math/rand`).
   - All internal expression tables, timeline comparisons, and velocity calculations use exact `measure.Fraction` and pure integer arithmetic.
   - Zero new `float32` or `float64` fields may be added to any struct in `pkg/core/playback/*.go` (enforced by `pkg/core/purity_test.go`).
2. **Single Source of Truth in `pkg/core/score` (`AC-1`, `AC-2`, `AC-3`):**
   - Dynamic classification and attack math delegate exclusively to `score.DynamicLevel` methods (`IsSustaining()`, `IsAccent()`, `SettleLevel()`, `ResolveAttackVelocity(activeVel)`, `Velocity()`).
   - Never duplicate dynamic velocity lookup tables or accent boost constants inside `pkg/core/playback`.
3. **Sustaining Timeline with `strictAfter` Settle & Loop-Break Guard (`AC-2`, `AC-3`):**
   - Sustaining dynamics (`ppp..fff`) append `dynPoint{beat, velocity, strictAfter: false}`.
   - Settle accents (`fp`, `sfp`, where `SettleLevel()` returns `DynP, true`) append `dynPoint{beat, velocity: 54, strictAfter: true}` so the settle activates strictly *after* the accent's own onset.
   - Non-latching accents (`sfz`, `sf`, `fz`) never append a `dynPoint` to the sustaining timeline.
   - Per-staff `[]dynPoint` sorts via `sort.SliceStable` by `beat` ascending, placing `!strictAfter` before `strictAfter` on equal beats.
   - `activeDynamicVel` iterates in order, breaks **only** when `d.beat.Cmp(beat) > 0`, and accepts entries matching `cmp < 0 || includeStrictAfter || !d.strictAfter`. A same-beat `strictAfter` entry never short-circuits or hides a same-beat sustaining mark.
4. **Hairpin Bounds (`[26, 124]`), Non-Polluted Targets & Strict Interval Overlap (`AC-1`, `AC-3`):**
   - `clampDynVelocity` clamps fallback hairpin targets to `[score.DynPPP.Velocity(), score.DynFFF.Velocity()]` (`[26, 124]`).
   - `dynamicAtOrNear(endBeat)` matches **only** `!d.strictAfter` points so `p < fp` and `p < sfz` ramp upward instead of flattening onto a `54` settle point.
   - Hairpin `startVel` queries `activeDynamicVel` with `includeStrictAfter: true` so `fp < f` begins its crescendo at `p` (`54`) and ramps cleanly to `f` (`102`).
   - Hairpin membership uses strict interval overlap (`startBeat < hp.endBeat && endBeat > hp.startBeat`) instead of inclusive endpoint checks, preventing an arrival `fp` or `sfz` immediately following a hairpin from being treated as inside that hairpin.
5. **Two-Tier Accent Keying & Grace / Ornament / Tie / Repeat Isolation (`AC-4`):**
   - `accentsByStepEvent` (`map[stepEventKey]score.DynamicLevel`) stores every accent span (including grace-anchored) per unrolled repeat step.
   - `accentsByStaff` (`map[string][]accentPoint`) stores non-grace accent spans only (`!t.event.IsGrace()`), sorted stably by beat.
   - Non-grace pitched events query written `pos` (never grace-shifted `noteStart`), checking `accentsByStepEvent` first and falling back to `accentsByStaff` at `pos` so chords, simultaneous multi-voice attacks, and rest-anchored staff accents work cleanly.
   - Grace notes check **only** `accentsByStepEvent`, preventing a host note's `sfz` from double-spiking a leading grace note sharing `onsetBeat`.
   - Outside hairpins, `sfz`/`sf`/`fz` set `EndVelocity = Velocity`; `fp`/`sfp` set `EndVelocity = clampVelocity(settle.Velocity() + humanizeDelta)` (`54`). Inside overlapping hairpins, `EndVelocity` tracks the hairpin end velocity.
   - On accented ornamented notes, only slice `0` receives the accent spike; slices `1..N-1` evaluate hairpin, `fp` settle (`54`), or sustaining velocity at `slStart` without re-spiking.
   - Tied continuations are skipped as today while `fp` anchored to a continuation or rest still registers its `strictAfter` settle point; repeats/voltas re-evaluate per unrolled step.
6. **Mid-Piece `pizz.` / `arco` Timbre Override & Byte-Identical Baseline (`AC-5`, `AC-6`):**
   - `TimedEvent` carries optional `TimbrePresetID score.TimbrePresetID` (`json:"timbrePresetId,omitempty"`), keeping JSON byte-identical when no technique switch is active.
   - Only `SpanDirection` spans with `Category == score.DirectionTechnique` participate; text normalizes by trimming whitespace, lowercasing, trimming trailing `.,:;!`, and re-trimming.
   - `"pizz"` and `"pizzicato"` switch to `"pizzicato-strings"`. `"arco"`, `"coll'arco"`, and `"col arco"` revert to `""` (omitted), except when the part's `BasePresetID == "pizzicato-strings"`, in which case `"arco"` emits `"bowed-strings"`.
   - All other technique text (`"con sord."`, `"trem."`) and non-technique categories (`expression`, `tempo`, `rehearsal`) are ignored without changing state.
   - Switches are tracked per staff (`techniquesByStaff`) along the unrolled repeat timeline via `sort.SliceStable`, apply on any part role without altering `TimedEvent.Instrument`, work on rest-anchored directions, and propagate to notes, chords, tied chains, grace notes, and ornament slices.
7. **Strict Write Boundaries & File Ceiling (`AC-11`, `AC-12`):**
   - Exclusive write paths are `pkg/core/playback/expression.go`, `pkg/core/playback/playback.go`, and `pkg/core/playback/expression_playback_test.go`.
   - Both non-test files must remain `<= 500` LOC (`playback.go` starts at `460` LOC; `expression.go` starts at `274` LOC).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Playback compilation is a pure, deterministic snapshot-to-schedule projection over immutable `*score.Score` values with zero persistent state transitions or human approval lifecycles.

---

## 2. Essential Complexity (Pure Domain Core)

All essential complexity resides inside `pkg/core/playback/expression.go` and `pkg/core/playback/playback.go` using flat package structure (`purity_test.go` forbids subpackages).

### 2.1 File Decomposition & `<= 500` LOC Budget (`coding-ontology/v1`)

Because `pkg/core/playback/playback.go` is already `460` LOC, all dynamic, accent, hairpin, and technique timeline resolution is encapsulated as cohesive receiver methods on `expressionTables` in `expression.go`. `compilePlan` in `playback.go` delegates through three compact query calls, keeping `playback.go` near `470` LOC and `expression.go` near `430` LOC:

| File | Responsibility | Current / Est. LOC |
| :--- | :--- | :---: |
| `pkg/core/playback/expression.go` | `expressionTables`, `dynPoint`, `accentPoint`, `hairpinRange`, `techniqueSwitch`, `techniquePoint`, velocity & timbre resolution methods, widened `[26, 124]` clamp | `274` -> `~435` |
| `pkg/core/playback/playback.go` | Add `TimedEvent.TimbrePresetID` + `HasTimbreOverride()`; delegate grace, note, ornament velocity and timbre lookup to `expressionTables` | `460` -> `~475` |
| `pkg/core/playback/expression_playback_test.go` | Unit and mutant-killing tests covering `AC-1` through `AC-6` | `348` -> `~780` *(test)* |

### 2.2 Detailed Pure-Core Algorithms & Edge Cases

#### A. Building `expressionTables` (`buildExpressionTables`)

Single pass over `s.Spans` (preserving document order for `sort.SliceStable`):
1. **`SpanDynamic`:** For each unrolled step `k` in `stepsByEventID[startID]` with `t := evTiming[{k, startID}]`:
   - If `sp.Level.IsSustaining()`: append `dynPoint{beat: t.onsetBeat, velocity: sp.Level.Velocity(), strictAfter: false}` to `dynsByStaff[staffID]`.
   - Else if `sp.Level.IsAccent()`:
     - Store `accentsByStepEvent[stepEventKey{stepIdx: k, eventID: startID}] = sp.Level`.
     - If `!t.event.IsGrace()`: append `accentPoint{beat: t.onsetBeat, level: sp.Level}` to `accentsByStaff[staffID]`.
     - If `settle, ok := sp.Level.SettleLevel(); ok`: append `dynPoint{beat: t.onsetBeat, velocity: settle.Velocity(), strictAfter: true}` to `dynsByStaff[staffID]`.
2. **`SpanDirection` (`Category == score.DirectionTechnique`):** Parse `sw, ok := parseTechniqueSwitch(sp.Text)`. If `ok`, for each `k` in `stepsByEventID[startID]` with `t := evTiming[{k, startID}]`, append `techniquePoint{beat: t.onsetBeat, sw: sw}` to `techniquesByStaff[staffID]`.
3. **Stable sorting:**
   - Sort each `dynsByStaff[staffID]` via `sort.SliceStable`: primary `a.beat.Cmp(b.beat) < 0`, tie-break `!a.strictAfter && b.strictAfter`.
   - Sort each `accentsByStaff[staffID]` via `sort.SliceStable` by `a.beat.Cmp(b.beat) < 0`.
   - Sort each `techniquesByStaff[staffID]` via `sort.SliceStable` by `a.beat.Cmp(b.beat) < 0`.
4. **`SpanHairpin`:** Preserve existing step-unroll loop with three targeted upgrades:
   - `startVel := activeDynamicVel(ts.onsetBeat, sList, true)` (includes `strictAfter: true` so `fp < f` starts at `54`).
   - `dynamicAtOrNear(te.endBeat, sList)` skips any `d.strictAfter` point so `p < fp` ramps upward.
   - Fallback delta uses widened `clampDynVelocity` (`[26, 124]`).

#### B. Note, Grace & Ornament Velocity Resolution (`expressionTables`)

Using small typed value queries (`noteVelocityQuery`, `graceVelocityQuery`, `ornamentSliceQuery`) keeps every function `<= 4` parameters, `<= 50` LOC, and `nesting <= 3`:

- **`resolveNoteVelocity(q noteVelocityQuery) (startVel, endVel int, hasAccent bool)`:**
  1. Compute `baseStart := et.resolveVelocityAt(q.staffID, q.onsetBeat, false)`.
  2. Look up accent `lvl, hasAccent := et.accentFor(q.staffID, q.key, q.onsetBeat, false)` (checks `accentsByStepEvent[q.key]` first, then `accentAtBeat(q.onsetBeat, accentsByStaff[q.staffID])`).
  3. If `hasAccent`, replace `baseStart = lvl.ResolveAttackVelocity(baseStart)`.
  4. `startVel = clampVelocity(baseStart + q.articDelta + q.humanizeDelta)`.
  5. Check `inHairpin := et.overlapsHairpin(q.staffID, q.onsetBeat, q.totalEndBeat)`:
     - If `inHairpin`: `endVel = clampVelocity(et.resolveVelocityAt(q.staffID, q.totalEndBeat, true) + q.articDelta + q.humanizeDelta)`.
     - Else if `hasAccent`: if `settle, ok := lvl.SettleLevel(); ok`, `endVel = clampVelocity(settle.Velocity() + q.humanizeDelta)`; else `endVel = startVel`.
     - Else: `endVel = startVel`.
- **`resolveOrnamentSliceVelocity(q ornamentSliceQuery) (startVel, endVel int)`:**
  - If `q.sliceIdx == 0 || !q.hasAccent`: return `(q.hostStartVel, q.hostEndVel)` (preserves 100% baseline behavior for non-accented ornaments and applies spike strictly to slice `0`).
  - For `q.sliceIdx > 0 && q.hasAccent`: compute `slBase := et.resolveVelocityAt(q.staffID, q.sliceStart, false)` (no accent! Since `q.sliceStart > q.hostOnset`, any `fp`/`sfp` `strictAfter` settle at `hostOnset` automatically yields `54`, and `sfz` yields the sustaining base). Set `startVel = clampVelocity(slBase + q.articDelta + q.humanizeDelta)`. If `et.overlapsHairpin(q.staffID, q.sliceStart, q.sliceEnd)`, compute `endVel = clampVelocity(et.resolveVelocityAt(q.staffID, q.sliceEnd, true) + q.articDelta + q.humanizeDelta)`; else `endVel = startVel`.
- **`resolveGraceVelocity(q graceVelocityQuery) (startVel, endVel int)`:**
  - Compute `base := et.resolveVelocityAt(q.staffID, q.sliceStart, false)`.
  - Look up accent via `et.accentFor(q.staffID, q.key, q.sliceStart, true)` — when `isGrace == true`, checks **only** `accentsByStepEvent[q.key]` (never `accentsByStaff`).
  - If `hasAccent`, apply `base = lvl.ResolveAttackVelocity(base)`.
  - `startVel = clampVelocity(base + q.articDelta + q.humanizeDelta)`.
  - If `hasAccent` and `settle, ok := lvl.SettleLevel(); ok` and `!et.overlapsHairpin(q.staffID, q.sliceStart, q.sliceEnd)`: `endVel = clampVelocity(settle.Velocity() + q.humanizeDelta)`; else `endVel = startVel`.

#### C. Per-Staff Technique Override Resolution (`resolveTimbreOverride`)

- `parseTechniqueSwitch(text string) (techniqueSwitch, bool)`:
  - `norm := strings.TrimSpace(strings.TrimRight(strings.ToLower(strings.TrimSpace(text)), ".,:;!"))`
  - `"pizz"`, `"pizzicato"` -> `(techPizzicato, true)`
  - `"arco"`, `"coll'arco"`, `"col arco"` -> `(techArco, true)`
  - Otherwise -> `(techNone, false)`
- `et.resolveTimbreOverride(staffID string, beat measure.Fraction, basePreset score.TimbrePresetID) score.TimbrePresetID`:
  - Walk `et.techniquesByStaff[staffID]`: break on `tp.beat.Cmp(beat) > 0`; update `active = tp.sw` on `<= 0`.
  - Return `active.resolvePreset(basePreset)`:
    - `techPizzicato` -> `score.TimbrePresetID("pizzicato-strings")`
    - `techArco` -> `"bowed-strings"` if `basePreset == "pizzicato-strings"`, else `""`
    - `techNone` -> `""`
- In `compilePlan`: pass `partTimbres[pIdx].BasePresetID` and query `expr.resolveTimbreOverride(staffID, sl.start, basePreset)` for grace slices, `expr.resolveTimbreOverride(staffID, pos, basePreset)` for pitched/chord/tied events, and `expr.resolveTimbreOverride(staffID, slStart, basePreset)` for ornament slices.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All runtime adapters remain strictly decoupled from `pkg/core/playback` and require **zero edits** in Vertical Epic 2:

- **CLI Adapter (`cmd/jiwa-cli/main.go`):** Unmodified. Already calls `playback.DefaultPlaybackCompiler{}.Compile(...)` and `playback.MarshalPlan(...)`, automatically emitting `"timbrePresetId"` when non-empty and omitting it otherwise.
- **WASM Bridge (`cmd/jiwa-wasm/protocol.go`):** Unmodified. Compiles the same `pkg/core/playback` package; WASM bundle rebuild and TypeScript contract updates (`web/src/contracts/playback.ts`) are scoped to Vertical Epic 3.
- **Web Audio Player (`web/src/playback/`):** Unmodified. Consumes `TimedEvent.timbrePresetId` in Vertical Epic 3 (`check:web-playback-midpiece-pizzicato`).
- **MusicXML Codec (`pkg/core/musicxml/`):** Unmodified by `playback-core` (owned exclusively by parallel Wave 1 domain `musicxml-core`; zero cross-imports allowed).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Narrow Interfaces (`ISP <= 4`, `DIP`)

`playback-core` introduces **zero new interfaces** and preserves the existing 1-method compilation port:

| Interface (Package) | Methods | ISP | Epic 2 Delta |
| :--- | :--- | :---: | :--- |
| `Compiler` (`playback`) | `Compile(s, revision, opts) (Plan, error)` | `1 / 4` | Unchanged; implemented by `DefaultPlaybackCompiler` |

### 4.2 Exact Go Types, Methods & JSON Wire Schemas

#### `pkg/core/playback/playback.go` (Additive Field & Method on `TimedEvent`)

```go
type TimedEvent struct {
    EventID        string               `json:"eventId"`
    TiedEventIDs   []string             `json:"tiedEventIds,omitempty"`
    PartID         string               `json:"partId"`
    StaffID        string               `json:"staffId"`
    VoiceSlot      int                  `json:"voiceSlot"`
    MeasureID      string               `json:"measureId"`
    Instrument     InstrumentKind       `json:"instrument"`
    TimbrePresetID score.TimbrePresetID `json:"timbrePresetId,omitempty"`
    StartBeat      measure.Fraction     `json:"startBeat"`
    DurationBeat   measure.Fraction     `json:"durationBeat"`
    StartSec       float64              `json:"startSec"`
    DurationSec    float64              `json:"durationSec"`
    TimingOffsetUs int                  `json:"timingOffsetUs"`
    MIDIPitch      int                  `json:"midiPitch"`
    Velocity       int                  `json:"velocity"`
    EndVelocity    int                  `json:"endVelocity"`
    partIdx        int
    staffIdx       int
    tailStepIdx    int
}

// HasTimbreOverride reports whether this event overrides its part's default timbre preset.
func (te TimedEvent) HasTimbreOverride() bool { return te.TimbrePresetID != "" }
```

#### `pkg/core/playback/expression.go` (Internal Value Objects & Cohesive Engine)

```go
const (
    timbrePresetPizzicato score.TimbrePresetID = "pizzicato-strings"
    timbrePresetBowed     score.TimbrePresetID = "bowed-strings"
)

type dynPoint struct {
    beat        measure.Fraction
    velocity    int
    strictAfter bool
}
// Method: appliesAt(beat measure.Fraction, includeStrictAfter bool) (matched bool, past bool)

type accentPoint struct {
    beat  measure.Fraction
    level score.DynamicLevel
}

type hairpinRange struct {
    startBeat measure.Fraction
    endBeat   measure.Fraction
    startVel  int
    endVel    int
}
// Methods: overlaps(startBeat, endBeat measure.Fraction) bool
//          interpolate(beat measure.Fraction, isEnd bool) (int, bool)

type techniqueSwitch uint8

const (
    techNone techniqueSwitch = iota
    techPizzicato
    techArco
)
// Method: resolvePreset(basePreset score.TimbrePresetID) score.TimbrePresetID

type techniquePoint struct {
    beat measure.Fraction
    sw   techniqueSwitch
}

type expressionTables struct {
    dynsByStaff        map[string][]dynPoint
    hairpinsByStaff    map[string][]hairpinRange
    accentsByStepEvent map[stepEventKey]score.DynamicLevel
    accentsByStaff     map[string][]accentPoint
    techniquesByStaff  map[string][]techniquePoint
}
// Methods:
//   resolveNoteVelocity(q noteVelocityQuery) (startVel, endVel int, hasAccent bool)
//   resolveOrnamentSliceVelocity(q ornamentSliceQuery) (startVel, endVel int)
//   resolveGraceVelocity(q graceVelocityQuery) (startVel, endVel int)
//   resolveTimbreOverride(staffID string, beat measure.Fraction, basePreset score.TimbrePresetID) score.TimbrePresetID
```

#### Dynamic & Timbre Realization Matrix

| Input Marking | Attack (`Velocity`) | Tail (`EndVelocity`, no hairpin) | Sustaining / Timbre Effect |
| :--- | :--- | :--- | :--- |
| **`ppp..fff`** | `lvl.Velocity()` (`26..124`) | Same as `Velocity` | Latches at `lvl.Velocity()` |
| **`sfz`, `sf`, `fz`** | `ResolveAttackVelocity(base)` | Same as `Velocity` | Non-latching (sustaining unchanged) |
| **`fp`, `sfp`** | `ResolveAttackVelocity(base)` | `54` (`p`, + humanize) | Settles strictly after onset to `54` |
| **Technique `pizz.`** | Unchanged | Unchanged | `timbrePresetId = "pizzicato-strings"` |
| **Technique `arco`** | Unchanged | Unchanged | `""` (or `"bowed-strings"` if base is pizzicato) |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `playback-core` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single repo; 100% Go stdlib in `pkg/core/playback`; `go.mod` and `go.sum` untouched |
| **III. Config & IV. Backing Services** | Zero env vars, filesystem I/O, clocks, randomness, or network calls |
| **VI. Stateless Processes** | `DefaultPlaybackCompiler.Compile` holds zero mutable global or instance state |
| **IX. Disposability & X. Dev/Prod Parity** | Identical pure Go engine compiles natively for `jiwa-cli` and to WASM for browsers |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes in core; deterministic `MarshalPlan` JSON with `omitempty` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type carries rich behavioral methods (zero anemic `0`-method structs for core behavior):

- **Value Object (`Plan`, `TimedEvent`, `PartTimbrePlan`, `dynPoint`, `hairpinRange`, `articulationProfile`, `techniqueSwitch`):** Immutable schedule and expression value objects owning their invariants and calculations (`Plan.Validate`, `TimedEvent.IsTiedChain`, `TimedEvent.HasTimbreOverride`, `dynPoint.appliesAt`, `hairpinRange.overlaps`, `hairpinRange.interpolate`, `articulationProfile.velocityDelta`, `articulationProfile.gateFactor`, `techniqueSwitch.resolvePreset`).
- **Domain Service / Facade (`expressionTables` constructed via `buildExpressionTables`):** Encapsulates all five expression timelines (sustaining dynamics, hairpins, step-event accents, staff accents, and string technique switches) behind four cohesive query methods, keeping `compilePlan` linear, readable, and under the `500`-LOC file ceiling.
- **Port & Strategy (`Compiler` / `DefaultPlaybackCompiler`):** Preserves the narrow 1-method compilation port (`ISP = 1/4`) so CLI, WASM, and test harnesses depend on the domain contract without coupling to internal expression tables.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/playback-core/06-software.md`, reject immediately if **any** of the following occur:

- Any non-stdlib import, any cross-import to `musicxml`/`dsl`/`lint`/`session`, any new `float32`/`float64` struct field in `pkg/core/playback/*.go`, or any violation of `docs/ontology.cue` or `TestStaticCorePurity`.
- `pkg/core/playback/expression.go` or `pkg/core/playback/playback.go` exceeds `500` LOC, any new/modified function exceeds `50` LOC or `nesting > 3` or `4` positional parameters, or any new core domain type is an anemic `0`-method struct.
- Velocity lookup tables or accent boost math are duplicated instead of delegating to `score.DynamicLevel` (`IsSustaining`, `IsAccent`, `SettleLevel`, `ResolveAttackVelocity`, `Velocity`).
- `clampDynVelocity` still clamps to `[38, 116]` instead of `[26, 124]`, `activeDynamicVel` breaks on `cmp == 0` (hiding same-beat sustaining entries), `dynamicAtOrNear` matches `strictAfter: true` (flattening `p < fp`), or hairpin start ignores `strictAfter: true` (breaking `fp < f`).
- Hairpin membership still uses inclusive `isInsideHairpin(pos) || isInsideHairpin(totalEnd)` instead of strict interval overlap (`startBeat < hp.endBeat && endBeat > hp.startBeat`).
- Grace notes query `accentsByStaff` (double-spiking on host `sfz`), ornament slices `1..N-1` re-spike on `sfz`/`fp`, or `fp`/`sfp` outside hairpins leave `EndVelocity == Velocity` instead of settling to `54` (+ humanize).
- `TimedEvent.TimbrePresetID` lacks `omitempty` (breaking byte-identical JSON for baseline scores), mutates `TimedEvent.Instrument`, fails to emit `"bowed-strings"` for `arco` on a `"pizzicato-strings"` base part, ignores non-string part roles, leaks across staves, or reacts to non-technique directions (`expression`/`tempo`/`rehearsal`) or unrelated technique text (`con sord.`, `trem.`).
- Any file outside `pkg/core/playback/{expression.go,playback.go,expression_playback_test.go}` or any protected path is modified.
- `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check`, or `check:playback-sfz-fp-and-pizz-arco` in `./scripts/goal-expressive-directions-oracle.sh` fails.

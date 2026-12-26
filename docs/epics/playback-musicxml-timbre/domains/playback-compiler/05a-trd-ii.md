# 05a. TRD II — Domain & Essential Complexity Design (`playback-compiler`)

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Bounded Domain:** `playback-compiler` (Parallel Wave 1)  
> **Upstream Human Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `04a-trd-i-c4.md` (`approved_by: goal-charter:customizable-playback-timbre`; `04b-arch-amendment.md` not required) and `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`playback-compiler`)  
> **State Diagram:** `state_diagram_needed: false` *(pure stateless projection from immutable Score snapshot to immutable playback Plan; zero multi-stage lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `playback` at `pkg/core/playback`, `allowed_imports: ["measure", "note", "score"]`, `pure: true`, enforcing `INV-PLAYBACK-PURE`)  
> **Exclusive Write Scope:** `pkg/core/playback/**`, `cmd/jiwa-cli/timbre_playback_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/musicxml/**`, `pkg/core/score/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/**`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today the playback compiler ignores every part's saved instrument preset and shaping overrides, mapping every note's sound family strictly from its static part role. This design adds an ordered integer timbre plan to the compiled playback schedule and routes every note event to its part's resolved timbre family while keeping transposition, ornaments, and clamping untouched. Both packages stay pure standard-library Go, produce byte-identical JSON across runs, and lock the wire contract for Epic 3 browser audio synthesis.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Scope** | `pkg/core/playback/instrument.go` and `playback.go` (stdlib-only) |
| **Compiled Timbre Plan** | Ordered `Plan.PartTimbres` slice with 12 keys and zero float fields |
| **Single Source of Truth** | Consumes `score.ResolvePartTimbre` and score bound constants directly |
| **Event Family Routing** | Precomputed `partSoundProfile` sets `TimedEvent.Instrument` per part |
| **CLI Test Isolation** | Disjoint `cmd/jiwa-cli/timbre_playback_test.go` avoids Wave 1 collisions |
| **State Diagram** | `state_diagram_needed: false` (pure stateless compilation transform) |

---

## Worked Example (Rehearsal Playback Compilation)

Follow choir director Budi compiling *Abide With Me* with custom timbres before rehearsal:

1. **Assign part timbres:** Budi sets Soprano (`p_1`) to `flute` with brightness 85, attack 25 ms, and vibrato depth 15 cents, leaves Alto (`p_2`) untimbred (`nil`), sets Tenor (`p_3`) to `choir-ooh` with vowel morph 85, and sets Bass (`p_4`) to `pizzicato-strings` with release 120 ms.
2. **Validate and precompute once:** The compiler validates the score and resolves each of the four parts once via `score.ResolvePartTimbre` before unrolling repeats.
3. **Emit ordered timbre table:** The compiled plan records four entries in exact score order (`p_1` through `p_4`), filling Alto from its `choir-aah` role default and keeping every integer key serialized.
4. **Route note families cleanly:** Every Soprano note carries `woodwind`, every Alto and Tenor note carries `vocal`, and every Bass note carries `strings`, while any transposing part still shifts written pitches by its exact semitone offset.
5. **Verify deterministic output:** Running `compile-playback --no-humanize` twice returns byte-identical JSON ready for downstream Web Audio synthesis.

---

## 1. First-Principles Domain Invariants

Before naming any CLI flag, WASM bridge, or Web Audio node, `playback-compiler` is governed by a pure, deterministic projection over immutable snapshots:

```text
Compile: Score x Revision x CompileOptions -> Plan | DomainError
Determinism: MarshalPlan(Compile(s, rev, {Humanize: false})) is byte-identical across runs
```

### 1.1 Irreducible Domain Truths

1. **Single Source of Truth in Score Core (`AC-1`, `AC-2`):**
   - Playback never duplicates the 14-preset catalog, 12-role defaults, or shaping bounds.
   - Every part's effective timbre comes exclusively from `score.ResolvePartTimbre` and validates against `score.MinTimbre*` and `score.MaxTimbre*` constants.
2. **Ordered Deterministic `Plan.PartTimbres` Slice (`AC-1`):**
   - `Plan.PartTimbres` is always ordered strictly by `s.Parts` index (never a Go map).
   - Every part in `s.Parts` receives an entry, including untimbred parts (`Part.Timbre == nil`) resolved to their canonical role default (`FIX-AC1-01`, `FIX-AC1-03`).
3. **Exact Integer Shaping & Explicit-Zero Serialization (`AC-1`, `AC-2`):**
   - `PartTimbrePlan` contains zero floating-point fields (`float32` or `float64`) and omits `omitempty` on all eight numeric keys.
   - Explicit `0` overrides (such as `vibratoDepthCents: 0` or `brightnessPct: 0`) always appear verbatim in marshaled JSON (`FIX-AC1-02`, `FIX-AC2-01`).
4. **Strict Validation & Backward-Compatible Test Literals (`AC-2`):**
   - `PartTimbrePlan.Validate()` rejects empty IDs, invalid instrument kinds, GM programs outside `1..128`, and any shaping integer outside its inclusive score bounds (`FIX-AC2-02`).
   - `Plan.Validate()` validates every `PartTimbres` entry and rejects duplicate `PartID`s while still allowing `nil` or empty `PartTimbres` on hand-built test literals (`FIX-AC2-03`).
5. **Resolved Family Routing on Every Timed Event (`AC-3`):**
   - Every pitched `TimedEvent` (regular notes, chord tones, grace slices, and subdivided ornaments) takes its `Instrument` from the part's resolved timbre `InstrumentFamily`.
   - If a resolved family string is ever unrecognized, construction defensively falls back to `instrumentForRole(p.Role)` (`FIX-AC3-01`).
6. **Transposition, Written-Key Trill & Clamping Preservation (`AC-3`):**
   - Changing a part's timbre never alters `Part.Transpose.Semitones()`, written-key ornament realization (`ActivePartKeySignature`), or sounding MIDI clamping `[21..108]` (`FIX-AC3-02`, `FIX-AC3-03`).
7. **Fail-Fast Error Propagation & Core Purity (`AC-2`, `AC-9`):**
   - Any error from `s.Validate()` or `score.ResolvePartTimbre` aborts compilation immediately with its typed `DomainError`.
   - `pkg/core/playback` imports only Go standard library plus `measure`, `note`, and `score`, with zero `regexp`, I/O, randomness, or wall-clock calls.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Playback compilation is a pure single-pass projection with no mutable lifecycle states or human approval transitions.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 File Layout & LOC Budget (`coding-ontology/v1` `<= 500` LOC)

| File | Current -> Est. LOC | Pure Domain Responsibility |
| :--- | :---: | :--- |
| `pkg/core/playback/instrument.go` | 53 -> ~155 | `PartTimbrePlan`, receivers, `newPartSoundProfile`, `buildPartTimbreProfiles` |
| `pkg/core/playback/playback.go` | 441 -> ~462 | `Plan.PartTimbres`, `Plan.Validate()` checks, precomputed loop wiring |
| `pkg/core/playback/timbre_playback_test.go` | new (~320) | Unit, boundary, transposition, and determinism tests (`AC-1`–`AC-3`) |
| `cmd/jiwa-cli/timbre_playback_test.go` | new (~160) | Disjoint CLI `compile-playback` integration tests (`AC-2`, `AC-10`) |

Placing `PartTimbrePlan` and the profile builder in `instrument.go` keeps both production files well under the 500-line ceiling. Every new function stays at or under 50 lines with flat guard clauses (nesting at most 3).

### 2.2 Detailed Core Algorithms & Edge Cases

#### A. `PartTimbrePlan` Construction & Validation (`instrument.go`)

- **`buildPartTimbreProfiles(parts, customTimbres)`:** Allocates `profiles := make([]partSoundProfile, len(parts))` and `timbres := make([]PartTimbrePlan, len(parts))`, looping `parts` in exact slice order. Each iteration calls `newPartSoundProfile(p, customTimbres)` and returns immediately on any error.
- **`newPartSoundProfile(p, customTimbres)`:**
  1. Calls `resolved, err := score.ResolvePartTimbre(p, customTimbres)`; returns error immediately if non-nil.
  2. Resolves `inst := InstrumentKind(resolved.InstrumentFamily)`; if `!inst.IsValid()`, assigns `inst = instrumentForRole(p.Role)`.
  3. Builds `profile := partSoundProfile{instrument: inst, semitones: p.Transpose.Semitones()}`.
  4. Builds `planEntry` copying `PartID`, `PresetID`, `BasePresetID`, `inst`, `MIDIProgram`, and all seven integer shaping fields from `resolved`.
  5. Calls `planEntry.Validate()` as a defense-in-depth invariant check before returning `(profile, planEntry, nil)`.
- **`PartTimbrePlan.Validate()`:** Checks non-empty `PartID`, `PresetID`, and `BasePresetID` (`ErrInvalidScore`), checks `pt.Instrument.IsValid()` (`ErrInvalidScore`), and checks `MIDIProgram` (`1..128`) plus all seven shaping bounds (`ErrOutOfRange`) via a concise `validateTimbreIntRange` helper.
- **`PartTimbrePlan.HasVibrato()`:** Returns `pt.VibratoDepthCents > 0 && pt.VibratoRateTenthsHz > 0`.

#### B. Precomputed Step Loop & Plan Assembly (`playback.go`)

- **Precomputation before repeat unrolling loop:** After `s.Validate()` and `newRepeatUnroller().unroll(s)`, invoke `partProfiles, partTimbres, err := buildPartTimbreProfiles(s.Parts, s.CustomTimbres)` once. This avoids redundant timbre lookups across repeated measures and guarantees deterministic `s.Parts` ordering.
- **Step loop lookup:** Inside `for _, stp := range steps { for pIdx, p := range s.Parts { ... } }`, replace `sound := newPartSoundProfile(p)` with `sound := partProfiles[pIdx]`. Every grace slice, chord tone, ornament subdivision, and standard note automatically receives `sound.instrument` and `sound.soundingMIDI(...)`.
- **`Plan.Validate()` duplicate guard:** Preserve existing tempo (`40..240`) and `TotalDurationBeat` checks. Then iterate `p.PartTimbres`, calling `pt.Validate()` and tracking seen `PartID`s in a local map; return `ErrInvalidScore` on duplicates. Empty or `nil` slices pass cleanly.

#### C. Edge Cases Explicitly Handled

- **Untimbred parts (`Part.Timbre == nil`):** Still populate `Plan.PartTimbres` via `score.DefaultTimbrePresetForRole(p.Role)` so downstream audio always has complete integer parameters for every part.
- **Non-lexicographic part IDs:** Slice construction preserves `s.Parts` order verbatim (never sorted or map-iterated; `FIX-AC1-03`).
- **Explicit `0` overrides across 3 layers:** Inherited straight from `score.ResolvePartTimbre`; because `PartTimbrePlan` omits `omitempty` on numeric fields, `0` values serialize unconditionally (`FIX-AC1-02`, `FIX-AC2-01`).
- **Unresolvable references:** Both `s.Validate()` and `score.ResolvePartTimbre` reject unknown presets and dangling `custom:<id>` references with `ErrInvalidScore` (`FIX-AC2-03`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

| Adapter Boundary | Role in Epic 2 | Production Code Delta |
| :--- | :--- | :--- |
| **CLI (`cmd/jiwa-cli/main.go`)** | Runs `compile-playback --no-humanize` via `DefaultPlaybackCompiler` and `MarshalPlan` | **Zero edits** (already wired) |
| **CLI Tests (`timbre_playback_test.go`)** | Exercises `run(...)` end-to-end on `demoAbideWithMe.json` and custom fixtures | New disjoint test file only |
| **WASM (`cmd/jiwa-wasm`)** | Dual-target compile check (`GOOS=js GOARCH=wasm go build -o /dev/null`) | **Zero edits** (Epic 3 rebuild) |
| **Web Audio DSP (`web/src/playback`)** | Future consumer of `Plan.PartTimbres` JSON contract | **Out of scope** (Epic 3) |

Keeping `cmd/jiwa-cli/timbre_playback_test.go` disjoint from `cmd/jiwa-cli/main_test.go` avoids Wave 1 merge conflicts with `musicxml-codec`. Naming the test function `TestCLITimbreSubcommandsPlayback` avoids colliding with Epic 1's `TestCLITimbreSubcommands` in `main_test.go` while still matching `go test -run TestCLITimbreSubcommands` from `03c-test-fixtures.md`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Segregated Domain Port (ISP `<= 4` Methods, DIP Owned by `playback`)

The pure domain already owns its single narrow port; zero new speculative interfaces are added:

```go
// Compiler defines the 1-method playback compilation port (ISP: 1 <= 4 methods).
type Compiler interface {
	Compile(s *score.Score, revision int, opts CompileOptions) (Plan, error)
}
```

### 4.2 Exact `PartTimbrePlan` & `Plan` JSON Wire Contract

```go
// PartTimbrePlan carries fully resolved integer timbre parameters for one Score Part.
type PartTimbrePlan struct {
	PartID              string               `json:"partId"`
	PresetID            score.TimbrePresetID `json:"presetId"`
	BasePresetID        score.TimbrePresetID `json:"basePresetId"`
	Instrument          InstrumentKind       `json:"instrument"`
	MIDIProgram         int                  `json:"midiProgram"`
	BrightnessPct       int                  `json:"brightnessPct"`
	AttackMs            int                  `json:"attackMs"`
	ReleaseMs           int                  `json:"releaseMs"`
	VibratoDepthCents   int                  `json:"vibratoDepthCents"`
	VibratoRateTenthsHz int                  `json:"vibratoRateTenthsHz"`
	WarmthPct           int                  `json:"warmthPct"`
	VowelMorphPct       int                  `json:"vowelMorphPct"`
}
```

`Plan` adds one ordered slice field:

```go
	PartTimbres []PartTimbrePlan `json:"partTimbres,omitempty"`
```

### 4.3 Typed Validation Error Contract

| Failure Condition | Returned Error Code | Guard Location |
| :--- | :--- | :--- |
| Empty `partId`, `presetId`, or `basePresetId` | `score.ErrInvalidScore` | `PartTimbrePlan.Validate()` |
| Invalid `InstrumentKind` (`!IsValid()`) | `score.ErrInvalidScore` | `PartTimbrePlan.Validate()` |
| `midiProgram` outside `1..128` | `score.ErrOutOfRange` | `PartTimbrePlan.Validate()` |
| Any shaping int outside `score.MinTimbre*..MaxTimbre*` | `score.ErrOutOfRange` | `PartTimbrePlan.Validate()` |
| Duplicate `partId` in `Plan.PartTimbres` | `score.ErrInvalidScore` | `Plan.Validate()` |
| Unknown preset or dangling `custom:<id>` | `score.ErrInvalidScore` | `Score.Validate()`, `ResolvePartTimbre` |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `playback-compiler` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Single repo; 100% Go stdlib + `{measure, note, score}` DAG; zero `regexp` or external deps |
| **III–IV. Config & Backing Services** | Zero env vars, secrets, sockets, or DBs; immutable `Score` and `CompileOptions` inputs only |
| **VI & IX. Stateless & Disposable** | Zero package-level mutable state, goroutines, files, or clocks; instant safe execution |
| **X. Dev/Prod Parity** | Native `jiwa-cli` and future `jiwa-core.wasm` compile the exact same `pkg/core/playback` code |
| **XI. Structured Logs & Errors** | Pure package writes zero stdout/stderr; returns typed `score.DomainError` values to callers |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type carries cohesive behavior (`>= 1` receiver method; zero anemic `0`-method data structs), pulling only precondition-gated patterns from `coding-ontology/v1`:

- **Value Object (`PartTimbrePlan`, `partSoundProfile`):** Immutable value types carrying domain invariants and acoustic queries (`PartTimbrePlan.Validate()`, `PartTimbrePlan.HasVibrato()`, `partSoundProfile.isTransposed()`, `partSoundProfile.soundingMIDI(int)`). Pull precondition met: 12-field wire schema with strict integer bounds and transposition clamping that must never drift across callers.
- **Aggregate Read-Model Root (`Plan`):** Immutable compiled schedule whose `Plan.Validate()` enforces cross-entry uniqueness of `PartID` alongside tempo and rational duration invariants. Pull precondition met: cross-slice invariants across `PartTimbres` cannot live on an individual entry alone.
- **Factory (`newPartSoundProfile`, `buildPartTimbreProfiles`):** Parse-don't-validate constructors resolving `score.Part` and `[]score.CustomTimbrePreset` through `score.ResolvePartTimbre` into validated `(partSoundProfile, PartTimbrePlan)` pairs once per part. Pull precondition met: eliminates duplicated resolution inside the nested step loop and guarantees defensive fallback plus validation at the domain boundary.
- **Port / Strategy (`Compiler` + `DefaultPlaybackCompiler`):** Existing 1-method DIP interface isolating pure compilation from CLI and WASM adapters. Pull precondition met: dual-target compilation boundary (`cmd/jiwa-cli` and `cmd/jiwa-wasm`).

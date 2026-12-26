# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`core-ast-timbre-schema`)

> **Epic:** `core-ast-timbre-schema` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 1)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:customizable-playback-timbre`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [score-core]`  
> **Execution Waves:** `domain_waves: [score-core:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today every part in a score is locked to a fixed default sound because the core data model lacks per-part timbre overrides, score-scoped custom presets, and undoable timbre commands. This architecture adds a backward-compatible timbre schema, fourteen curated instrument presets with integer defaults, two-layer validation, and three atomic undoable commands inside the pure Go score package. Existing score files, rehearsal links, and corpus fixtures stay untouched, while audio playback rendering, MusicXML round-tripping, and browser controls wait for later vertical epics.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain & Wave** | Single Wave 1 domain `score-core` (`pkg/core/score/**`, `cmd/jiwa-cli/main_test.go`) |
| **Ontology Delta** | Zero changes — frozen `docs/ontology.cue` passes cleanly (168 files, 0 diagnostics) |
| **Canonical AST** | Optional `Part.Timbre` and `Score.CustomTimbres`, bounded `*int` shaping, zero floats |
| **Catalog & Resolution** | 14 built-in presets, 12 role defaults, 3-layer `ResolvePartTimbre` helper |
| **Commands & Undo** | `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre` with atomic structural `Patch` |
| **Amendment (`04b`)** | None required — full Option B, stdlib-only, rational-beat, and ISP compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how maintainer "Nadia" verifies choir director "Budi"'s voice-customization workflow through the pure Go engine and native CLI before downstream audio and UI epics arrive:

1. **Assign a built-in preset with explicit shaping:** Nadia feeds *Abide With Me* (`demoAbideWithMe.json`) into `jiwa-cli replay`, setting Soprano (`p_1`) to `choir-ooh` with brightness 72, attack 35 ms, release 220 ms, vibrato depth 18 cents, vibrato rate 55 tenths-Hz, warmth 60, and vowel morph 80. The pure core validates bounds, normalizes empty shapes, and writes `Part.Timbre` via an atomic structural patch.
2. **Revert and reapply in one step:** Running `undo` restores Soprano's timbre to `nil` (omitted from JSON), and running `redo` restores the exact `choir-ooh` payload byte-identically with zero pointer aliasing across history snapshots.
3. **Save and apply a reusable custom preset:** Nadia dispatches `SaveCustomTimbre` for `"Velvet Choir"` (`id: "velvet-choir"`, base `choir-aah`, brightness 40, warmth 85, vowel morph 30) and assigns `custom:velvet-choir` to Soprano. Score-level validation confirms unique ASCII slug syntax, a built-in base preset, and resolved custom references.
4. **Delete the custom preset without breaking the score:** Nadia dispatches `DeleteCustomTimbre` for `velvet-choir`. The core removes the entry from `Score.CustomTimbres` (collapsing an empty slice to `nil`) and atomically detaches Soprano to `choir-aah` with merged shaping parameters so `jiwa-cli validate` passes immediately.
5. **Restore both preset and part reference atomically:** One `undo` step restores both `velvet-choir` in `Score.CustomTimbres` and Soprano's original `custom:velvet-choir` reference, because `Patch` restores custom timbres before the structural early return.

### Non-Negotiable Architectural Invariants

- **Strict Option B and zero-float purity:** Packages under `pkg/core/score` stay 100% Go standard library with zero external dependencies, zero `regexp` imports, and zero `float32` or `float64` tokens in non-test source files (including string literals, guarded by `scripts/goal-timbre-oracle.sh`).
- **8-domain acyclic DAG preservation:** `pkg/core/score` may import only `pkg/core/measure` and `pkg/core/note` (never `playback` or `musicxml`). Catalog entries store canonical family strings (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`) and GM MIDI programs (`1..128`) as the single source of truth for Epic 2.
- **Notation-agnostic AST and backward compatibility:** Timbre metadata lives solely on `Part.Timbre` and `Score.CustomTimbres` with `omitempty` tags so existing `.jiwa.json` fixtures, `#s=1.` links, and future notation renderers stay unaffected.
- **File LOC and ISP ratchets:** Keep every interface at or under 4 methods, give every new timbre type rich receiver methods, keep `command_v2.go` at or under 500 lines (487 today) by placing new commands in `command_timbre.go` and appliers in `apply_timbre.go`, and keep every new file at or under 500 lines.
- **Frozen governance and protected paths:** Never modify `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1, `jiwa` executes locally as a pure Go library and native CLI binary with zero network calls, zero external dependencies, and full backward compatibility across existing score files and corpus benchmarks.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Core & CLI Maintainer ("Nadia")** | Primary User | Runs `jiwa-cli` replay/validate/compile, purity tests, and frozen timbre oracle |
| **Choir Director / Arranger ("Budi")** | Downstream User | Consumes presets, custom timbres, and 1-step Undo/Redo via Epics 3–4 |
| **Local Score Files & Corpus** | Local Storage | Reads/writes `.jiwa.json` v2.0, legacy demos, `#s=1.` links, and 4 `.mxl` files |
| **Downstream Epics 2–4 Consumers** | Out of Scope | Epic 2 playback/MusicXML, Epic 3 WASM/Web Audio DSP, Epic 4 Web UI |
| **Remote Servers, Floats & 3rd-Party Deps** | Excluded | Blocked by `AGENTS.md` and `purity_test.go`; zero network or `regexp` imports |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic delivers a single bounded domain (`domains: [score-core]`, `domain_waves: [score-core:1]`) inside `pkg/core/score/**` plus CLI integration tests in `cmd/jiwa-cli/main_test.go`, requiring zero edits to `cmd/jiwa-cli/main.go`, `pkg/core/session`, `cmd/jiwa-wasm`, or `web/`.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Timbre assignments and custom presets are declarative AST values mutated by atomic undoable commands inside a single bounded domain (`score-core`) with no cross-domain lifecycle handoffs; `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`score-core` (Wave 1)** | `pkg/core/score/**`, `cmd/jiwa-cli/main_test.go` | Go 1.27 stdlib; `pkg/core/measure`, `pkg/core/note` | `playback/**`, `musicxml/**`, `session/**`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/**`, `web/**`, frozen paths |

### Why Single-Domain Scoping Eliminates Cross-Layer Churn

1. **Zero wire-protocol or session edits:** All three timbre commands return structural patches (`StructureChanged: true`) with empty `affected` measures, because timbre changes never alter staff engraving. `session.Session` automatically sets `FullScoreReset: true`, and `cmd/jiwa-wasm/protocol.go` automatically emits `FullScore` without altering `Delta`, `session.go`, or `protocol.go`.
2. **Zero CLI production edits:** `cmd/jiwa-cli/main.go` already routes `validate`, `replay`, and `compile-playback` through `score.DecodeJSON`, `score.UnmarshalCommand`, and `session.Session`. Adding integration tests to `cmd/jiwa-cli/main_test.go` proves full end-to-end CLI parity immediately.
3. **Clean handoff to Epic 2:** Exporting `TimbrePresetSpec`, `ResolvedTimbre`, `BuiltinTimbrePresets`, `DefaultTimbrePresetForRole`, and `ResolvePartTimbre` from `pkg/core/score` lets Epic 2 (`pkg/core/playback` and `pkg/core/musicxml`) consume one authoritative table with zero schema churn.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Verified Compliant)

`docs/ontology.cue` is protected by the goal charter and already models the pure `score` domain (`pkg/core/score`, allowed imports `["measure", "note"]`, `pure: true`). Verified `bizwf ontology check --json` reports `status: "ok"` across 168 checked files with 0 diagnostics.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Go Domains** | Unchanged | All new Go files live inside `pkg/core/score` (`allowed_imports: ["measure", "note"]`) |
| **Entities** | Unchanged | `Score` and `Part` remain owned by `score`; new timbre value objects live in `score` |
| **Invariants** | Unchanged | `INV-CORE-PURE` (stdlib-only) and `INV-RATIONAL-BEATS-SCORE` (zero floats) stay enforced |
| **Actions** | Unchanged | Three new timbre commands live under `score.Command` with zero new domain edges |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Deep modules with anti-anemic receivers:** `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `TimbrePresetSpec`, and `ResolvedTimbre` each own their domain behavior (`Validate`, `Clone`, `Equal`, `Normalize`, `Merge`, `ApplyShape`) rather than delegating to scattered helper bags.
- **Parse-don't-validate at command and JSON boundaries:** Command `Validate()` methods and `Score.Validate()` reject malformed slugs, out-of-range integers, custom-on-custom chains, and dangling references before mutation or resolution logic runs.
- **Flat guard clauses and complexity ceilings:** Keep every function under 50 lines and nesting at or under 3 levels using flat early returns; keep `command_v2.go` at or under 500 lines (currently 487) and split `timbre_catalog.go` from `timbre.go` if the combined file exceeds 450 lines.
- **Zero premature abstractions:** Do not introduce new interfaces for catalog lookup or timbre storage; concrete value types and package functions satisfy the single pure-Go implementation cleanly while keeping existing `Command` (2 methods) and `Specification` (1 method) well under the 4-method ISP cap.

---

## 5. Frozen Architecture Contracts & Schemas (`score-core`)

### 5.1 Canonical AST Types, Integer Bounds & Normalization (`timbre.go`, `score.go`, `part.go`)

```go
// TimbrePresetID identifies a built-in preset slug or a "custom:<id>" reference.
type TimbrePresetID string

const CustomTimbrePrefix = "custom:"

// TimbreShape stores sparse bounded integer shaping overrides (nil = inherit, 0 = explicit zero).
type TimbreShape struct {
	BrightnessPct       *int `json:"brightnessPct,omitempty"`
	AttackMs            *int `json:"attackMs,omitempty"`
	ReleaseMs           *int `json:"releaseMs,omitempty"`
	VibratoDepthCents   *int `json:"vibratoDepthCents,omitempty"`
	VibratoRateTenthsHz *int `json:"vibratoRateTenthsHz,omitempty"`
	WarmthPct           *int `json:"warmthPct,omitempty"`
	VowelMorphPct       *int `json:"vowelMorphPct,omitempty"`
}

// PartTimbre attaches an optional preset reference and shaping overrides to a Part.
type PartTimbre struct {
	PresetID TimbrePresetID `json:"presetId"`
	Shape    *TimbreShape   `json:"shape,omitempty"`
}

// CustomTimbrePreset defines a reusable score-scoped preset derived from a built-in preset.
type CustomTimbrePreset struct {
	ID           string         `json:"id"`
	Name         string         `json:"name"`
	BasePresetID TimbrePresetID `json:"basePresetId"`
	Shape        *TimbreShape   `json:"shape,omitempty"`
}
```

- **AST field additions (`part.go`, `score.go`):** Add `Timbre *PartTimbre` (`json:"timbre,omitempty"`) on `Part` and `CustomTimbres []CustomTimbrePreset` (`json:"customTimbres,omitempty"`) on `Score`. Both omit cleanly when `nil` or empty so existing `.jiwa.json` exports remain byte-identical.
- **ASCII slug validator (zero `regexp`):** Validate custom IDs (`^[a-z0-9][a-z0-9-]{0,39}$`) via a hand-written ASCII byte loop checking length `1..40`, first byte in `a-z` or `0-9`, and remaining bytes in `a-z`, `0-9`, or `-`. Trimmed `CustomTimbrePreset.Name` must contain `1..80` runes (`utf8.RuneCountInString`).
- **Sparse `*int` normalization and merging:** `TimbreShape.IsEmpty()` returns true when `nil` or all seven pointers are `nil`. `Normalize()` returns `nil` when empty and a fresh deep copy (`cloneIntPtr`) otherwise. `base.Merge(overlay)` clones `base`, overlays every non-nil pointer from `overlay` (preserving explicit `0`), and returns the merged shape (caller normalizes as needed). `Equal()` treats `nil` and all-nil `&TimbreShape{}` as equal.

| Shaping Field | JSON Key | Inclusive Bounds | Explicit Zero Meaning |
| :--- | :--- | :---: | :--- |
| **Brightness** | `brightnessPct` | `0..100` | Darkest filter override |
| **Attack time** | `attackMs` | `1..500` | Invalid (`ErrOutOfRange`) |
| **Release time** | `releaseMs` | `10..2000` | Invalid (`ErrOutOfRange`) |
| **Vibrato depth** | `vibratoDepthCents` | `0..50` | Straight tone (disables vibrato) |
| **Vibrato rate** | `vibratoRateTenthsHz` | `0..100` | Zero modulation rate (`0.0..10.0` Hz) |
| **Warmth** | `warmthPct` | `0..100` | Minimum low-end warmth |
| **Vowel morph** | `vowelMorphPct` | `0..100` | Closed hum anchor (`choir-hum`) |

---

### 5.2 Single-Source 14-Preset Catalog, 12-Role Defaults & 3-Layer Resolver (`timbre.go`)

```go
// TimbrePresetSpec is an immutable canonical entry in the 14-preset built-in catalog.
type TimbrePresetSpec struct {
	ID                  TimbrePresetID
	DisplayName         string
	InstrumentFamily    string // "vocal" | "piano" | "strings" | "woodwind" | "brass" | "organ"
	MIDIProgram         int    // GM 1..128
	BrightnessPct       int
	AttackMs            int
	ReleaseMs           int
	VibratoDepthCents   int
	VibratoRateTenthsHz int
	WarmthPct           int
	VowelMorphPct       int
}

// ResolvedTimbre holds effective merged integer timbre parameters for a Part.
type ResolvedTimbre struct {
	PresetID            TimbrePresetID
	BasePresetID        TimbrePresetID
	InstrumentFamily    string
	MIDIProgram         int
	BrightnessPct       int
	AttackMs            int
	ReleaseMs           int
	VibratoDepthCents   int
	VibratoRateTenthsHz int
	WarmthPct           int
	VowelMorphPct       int
}
```

#### Vocal & Keyboard Built-In Presets (7)

Legend: **B** brightness, **A** attack ms, **R** release ms, **VD** vibrato cents, **VR** vibrato 0.1 Hz, **W** warmth, **VM** vowel morph.

| Preset ID | Display Name | Family (GM) | Integer Defaults |
| :--- | :--- | :--- | :--- |
| `choir-aah` | Choir Aah | `vocal` (53) | B58 A45 R260 VD12 VR52 W62 VM67 |
| `choir-ooh` | Choir Ooh | `vocal` (54) | B38 A65 R320 VD10 VR48 W78 VM33 |
| `choir-eeh` | Choir Eeh | `vocal` (53) | B76 A35 R220 VD14 VR55 W42 VM100 |
| `choir-hum` | Choir Hum | `vocal` (53) | B24 A85 R340 VD6 VR45 W86 VM0 |
| `grand-piano` | Grand Piano | `piano` (1) | B68 A4 R380 VD0 VR50 W48 VM0 |
| `felt-piano` | Felt Piano | `piano` (1) | B32 A18 R520 VD0 VR50 W82 VM0 |
| `electric-piano` | Electric Piano | `piano` (5) | B55 A6 R420 VD0 VR48 W66 VM0 |

#### Strings, Woodwind, Brass & Organ Built-In Presets (7)

| Preset ID | Display Name | Family (GM) | Integer Defaults |
| :--- | :--- | :--- | :--- |
| `bowed-strings` | Bowed Strings | `strings` (49) | B56 A75 R360 VD14 VR54 W72 VM0 |
| `pizzicato-strings` | Pizzicato Strings | `strings` (46) | B64 A3 R140 VD0 VR50 W50 VM0 |
| `clarinet` | Clarinet | `woodwind` (72) | B48 A22 R130 VD5 VR48 W68 VM0 |
| `flute` | Flute | `woodwind` (74) | B74 A28 R160 VD12 VR52 W38 VM0 |
| `oboe` | Oboe | `woodwind` (69) | B78 A18 R120 VD10 VR56 W36 VM0 |
| `french-horn` | French Horn | `brass` (61) | B46 A42 R240 VD4 VR46 W76 VM0 |
| `pipe-organ` | Pipe Organ | `organ` (20) | B72 A12 R280 VD0 VR50 W58 VM0 |

- **Catalog & role helpers:** Export `BuiltinTimbrePresets() []TimbrePresetSpec` (returning a fresh slice copy in canonical order above), `LookupBuiltinTimbre(id TimbrePresetID) (TimbrePresetSpec, bool)`, `DefaultTimbrePresetForRole(role PartRole) TimbrePresetID`, `ResolvedTimbre.ApplyShape(shape *TimbreShape) ResolvedTimbre`, and `ResolvePartTimbre(part Part, customTimbres []CustomTimbrePreset) (ResolvedTimbre, error)`.
- **12-role default mapping:** `soprano`, `alto`, `tenor`, `bass`, and `melody` map to `choir-aah`; `piano` maps to `grand-piano`; `violin`, `viola`, and `cello` map to `bowed-strings`; `clarinet` maps to `clarinet`; `horn` maps to `french-horn`; `organ` maps to `pipe-organ`; any unknown fallback returns `choir-aah`.
- **3-layer `ResolvePartTimbre` precedence:** Layer 1 seeds all fields from the resolved built-in `TimbrePresetSpec` (role default when `Part.Timbre == nil`, direct built-in ID, or `CustomTimbrePreset.BasePresetID`). Layer 2 overlays non-nil fields from `CustomTimbrePreset.Shape` when referencing `custom:<id>`. Layer 3 overlays non-nil fields from `Part.Timbre.Shape`, letting explicit `0` override lower layers.

---

### 5.3 Typed Commands, Atomic Detachment & Cross-Command Rules (`command_timbre.go`, `apply_timbre.go`, `command.go`, `command_v2.go`, `apply_structure.go`)

```go
const (
	CmdSetPartTimbre      CommandKind = "SetPartTimbre"
	CmdSaveCustomTimbre   CommandKind = "SaveCustomTimbre"
	CmdDeleteCustomTimbre CommandKind = "DeleteCustomTimbre"
)

type SetPartTimbreCommand struct {
	PartID NodeID      `json:"partId"`
	Timbre *PartTimbre `json:"timbre"` // explicit null clears override; do not tag omitempty
}

type SaveCustomTimbreCommand struct {
	Preset CustomTimbrePreset `json:"preset"`
}

type DeleteCustomTimbreCommand struct {
	ID string `json:"id"`
}
```

| Command | Validation & Target Errors | State Transition & Undo Contract |
| :--- | :--- | :--- |
| **`SetPartTimbre`** | Valid `partId`; non-nil `Timbre.Validate()`; missing part or `custom:<id>` returns `ErrInvalidTarget` | Normalizes `Timbre`; no-ops if equal; returns `buildStructuralPatch` with `affected: []` |
| **`SaveCustomTimbre`** | Trims `Name`; validates ID grammar, `Name` `1..80`, built-in `BasePresetID`, shape bounds | Upserts in-place (preserving order) or appends; no-ops if equal; returns empty `createdID` |
| **`DeleteCustomTimbre`** | Valid custom ID grammar; missing ID in `Score.CustomTimbres` returns `ErrInvalidTarget` | Removes preset (empty -> `nil`) and detaches referencing parts to base + merged shape |
| **`AddPartCommand`** (extended) | Adds optional `Timbre *PartTimbre` (`omitempty`); missing `custom:<id>` returns `ErrInvalidTarget` | Stores normalized `Timbre` on new `Part` inside `applyAddPart` (`apply_structure.go`) |

- **Detachment formula on `DeleteCustomTimbre`:** For every part whose `Timbre` references `custom:<deleted.ID>`, replace `Part.Timbre` with `&PartTimbre{PresetID: deleted.BasePresetID, Shape: deleted.Shape.Merge(p.Timbre.Shape).Normalize()}`. Detaching preserves exact resolved sound with zero dangling references, and 1-step Undo restores both `Score.CustomTimbres` and every unmerged `Part.Timbre`.
- **Cross-command preservation:** Keep `SetPartInstrumentCommand` (`apply_ensemble.go`) leaving `Part.Timbre` untouched (parts with `nil` inherit the new role default; explicit overrides persist). `InitEnsemblePresetCommand` starts with `CustomTimbres == nil`, while `buildStructuralPatch` records `BeforeCustomTimbres` so Undo restores prior custom presets losslessly.
- **Registry wiring (`command.go`, `command_v2.go`):** Register all three commands in `commandDecoders` and `Score.applyWithoutReconcile`. Omit `omitempty` on `SetPartTimbreCommand.Timbre` so `timbre: null` survives `BatchCommand.MarshalJSON()`.

---

### 5.4 Atomic `Patch`, Deep-Copy Isolation & Zero Wire-Protocol Churn (`delta.go`, `apply_helpers.go`)

- **Critical early-return ordering in `Patch` (`delta.go`):** Add `CustomTimbresChanged bool`, `BeforeCustomTimbres []CustomTimbrePreset`, and `AfterCustomTimbres []CustomTimbrePreset` to `Patch`. Apply `if p.CustomTimbresChanged` **strictly before** `if p.StructureChanged { return next }` in both `ApplyForward` and `ApplyReverse`, preventing `DeleteCustomTimbre` and `InitEnsemblePreset` undo/redo from silently dropping `CustomTimbres`.
- **Exhaustive deep-copy & nil-empty invariant (`timbre.go`, `part.go`, `score.go`, `delta.go`):** Allocate fresh integers via `cloneIntPtr` for all seven `*int` fields, and make `cloneCustomTimbres` return `nil` when `len == 0` so `nil` is the sole empty slice representation for `omitempty` JSON. Wire deep copies into `Part.Clone()`, `Score.Clone()`, and **`cloneScoreShallow()`** so unrelated edits (`PutEvent`, `SetTempo`) never wipe or alias `Part.Timbre` or `Score.CustomTimbres`.
- **Structural diff and `BatchCommand` (`apply_helpers.go`):** Update `partsStructureEqual` to compare `a[i].Timbre.Equal(b[i].Timbre)`, update `buildStructuralPatch` to populate `CustomTimbresChanged` and cloned before/after slices, and update `buildDiffPatch` to route to `buildStructuralPatch` whenever `!customTimbresEqual(before.CustomTimbres, after.CustomTimbres)`.

---

### 5.5 Two-Layer Validation Split & Frozen Error Codes (`part.go`, `validate.go`, `errors.go`)

| Validation Layer | Owner | Enforced Invariants & Error Codes |
| :--- | :--- | :--- |
| **Part-level** | `Part.Validate()` (`part.go`) | Validates non-nil `Part.Timbre`: rejects unknown built-in IDs and malformed `custom:<id>` slugs (`ErrInvalidScore`), and out-of-range `*int` shaping bounds (`ErrOutOfRange`) |
| **Score-level** | `TimbreSpec` (`validate.go`) | Runs after `HeaderSpec` in `scoreValidationSpec`: validates every `CustomTimbrePreset` (ID grammar, uniqueness, trimmed `Name`, built-in `BasePresetID`, shape bounds) and rejects any part referencing a missing `custom:<id>` (`ErrInvalidScore`) |
| **ID boundary** | `UniqueIDSpec` (`validate.go`) | Explicitly ignores `CustomTimbrePreset.ID` (user-facing slug, not a monotonic `NodeID` bounded by `NextID`) |

- **Zero error-code churn and legacy compatibility:** Reuse existing `ErrInvalidScore`, `ErrOutOfRange`, and `ErrInvalidTarget` with zero edits to `errors.go` or `jw1.go`. Legacy `.jiwa.json` scores and decoded `#s=1.` rehearsal links carry `Timbre == nil` and `CustomTimbres == nil` and pass validation unchanged.

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :---: |
| **Frozen Timbre Oracle** | `>= 4/12` checks (`>= 33.33%`) | 0 regressions on `corpus-zero-regression` | `AC-10` |
| **Go Core Purity** | 0 floats, 0 external deps, 0 `regexp` | `TestStaticCorePurity` & oracle regex green | `AC-9` |
| **WASM Size Delta** | Under 10 KB gzipped from Epic 1 | Under 2.5 MB (`2,621,440 B`) total WASM | `AC-9` |
| **Concurrency & Determinism** | `go test -race -count=1 ./...` 100% | 0 data races, 0 pointer aliasing | `AC-8`, `AC-9` |
| **File LOC Ratchets** | `command_v2.go <= 500`, new files `<= 500` | Every interface `<= 4` methods | `AC-9` |

### Required Verification Sequence (Wave 1 Exit Gate)

1. **Core unit, invariant & purity suite (`pkg/core/score/timbre_test.go`, `pkg/core/purity_test.go`):** Run `go test -race -count=1 ./pkg/core/...` covering `AC-1` through `AC-9` — JSON `omitempty` round-trip, `*int` exact min/max/min-1/max+1 bounds and explicit `0` overrides, all 14 built-in presets and 12 role defaults, 3-layer `ResolvePartTimbre`, all three commands + `AddPart.Timbre` + `BatchCommand` + `InitEnsemblePreset` undo/redo, post-mutation pointer isolation, and static purity.
2. **CLI integration parity (`cmd/jiwa-cli/main_test.go`):** Run `go test -race -count=1 ./cmd/jiwa-cli/...` covering `SetPartTimbre` with all 7 shaping fields (including explicit `0`), `SaveCustomTimbre` upsert -> `SetPartTimbre("custom:<id>")` -> `DeleteCustomTimbre` detachment -> `validate` -> `undo` -> `redo`, all 14 built-in presets across `replay`/`validate`/`compile-playback`, and exit-1 `DomainError` checks on invalid inputs (`AC-10`).
3. **Ontology & frozen goal oracle gates:** Run `bizwf ontology check --json` (`status: "ok"`, 0 diagnostics) and `./scripts/goal-timbre-oracle.sh`, confirming `check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, and `check:corpus-zero-regression` all pass (`BIZWF_ORACLE_METRIC >= 33.33`).

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `core-ast-timbre-schema` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; 100% Go stdlib in `pkg/core/score` (zero external deps, zero `regexp`); pinned `go.mod` |
| **Config & Backing Services (III, IV)** | Zero environment secrets, remote endpoints, or external stores; all state travels in canonical JSON |
| **Build/Release & Statelessness (V, VI)** | Pure copy-on-write transitions over `Score` with zero filesystem, clock, random, or global mutable state |
| **Dev/Prod Parity (X)** | Native `jiwa-cli` and future `jiwa-core.wasm` compile identical `pkg/core/score` source |
| **Diagnostics & Agentic Tools (XI, 12-Factor Agent)** | Pure Go emits zero stdout; deterministic `partId`s, custom slugs, and typed `DomainError`s cross narrow boundaries |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Stdlib-only, zero floats (integer `*int` shaping bounds), dual CLI/WASM compatible, copy-on-write undo/redo |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Untouched in Epic 1; future UI dispatches typed `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre` commands |
| **1.3 Delegated Engraving & Notation Agnosticism** | **PASS** | Timbre lives strictly on `Part` and `Score`, keeping the AST notation-agnostic with zero *notasi angka* or engraver coupling |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/core-ast-timbre-schema/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race -count=1 ./...`, `TestStaticCorePurity`, CLI parity tests, `bizwf ontology check`, and frozen oracle `>= 4/12` |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes a single Wave 1 domain:

1. **`domains/score-core/` (Wave 1 — `pkg/core/score/**`, `cmd/jiwa-cli/main_test.go`):**
   - Author `pkg/core/score/timbre.go` (splitting `timbre_catalog.go` if total length exceeds 450 lines) with `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `TimbrePresetSpec`, `ResolvedTimbre`, ASCII-only slug validation (zero `regexp`), the 14-preset built-in catalog, `DefaultTimbrePresetForRole` (12 roles), and 3-layer `ResolvePartTimbre`.
   - Extend `part.go`, `score.go`, and `validate.go` with optional `omitempty` `Part.Timbre` and `Score.CustomTimbres`, deep `Clone()`, `Part.Validate()`, and score-level `TimbreSpec` (keeping `UniqueIDSpec` independent of custom slugs and keeping `errors.go` and `jw1.go` untouched).
   - Author `command_timbre.go` and `apply_timbre.go` for `SetPartTimbre`, `SaveCustomTimbre` (in-place upsert), and `DeleteCustomTimbre` (atomic base+merged-shape detachment); register them in `command.go` and `command_v2.go` (keeping `command_v2.go <= 500` LOC); wire optional `AddPartCommand.Timbre` into `command_v2.go` and `apply_structure.go`.
   - Extend `delta.go` and `apply_helpers.go` with `CustomTimbresChanged` / `BeforeCustomTimbres` / `AfterCustomTimbres` applied **before** `if p.StructureChanged { return next }`, deep copy inside `cloneScoreShallow()`, and timbre comparisons in `partsStructureEqual`, `buildStructuralPatch`, and `buildDiffPatch`.
   - Deliver comprehensive pure-Go unit/invariant tests in `pkg/core/score/timbre_test.go` and CLI replay/validate/compile integration tests in `cmd/jiwa-cli/main_test.go`, ensuring zero `float32`/`float64` tokens in non-test `pkg/core/score/*.go` and proving `./scripts/goal-timbre-oracle.sh` passes `>= 4/12` checks (`>= 33.33%`) with `go test -race -count=1 ./...` green.

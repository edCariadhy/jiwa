# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`playback-musicxml-timbre`)

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:customizable-playback-timbre`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [playback-compiler, musicxml-codec]`  
> **Execution Waves:** `domain_waves: [playback-compiler:1, musicxml-codec:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today custom instrument choices and shaping tweaks saved inside a score are ignored during audio compilation and silently lost whenever a score is exported to or imported from MusicXML. This architecture wires per-part timbre resolution into the pure Go playback compiler and adds lossless MusicXML export and import with guarded General MIDI instrument mapping. Both pure Go packages run cleanly in parallel with zero overlap, while browser audio synthesis and editor sliders stay deferred to later epics.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Parallel Wave 1: `playback-compiler` and `musicxml-codec` (zero write overlap) |
| **Ontology Delta** | Zero changes — frozen `docs/ontology.cue` passes cleanly (172 files, 0 diagnostics) |
| **Playback Wire Contract** | Ordered `Plan.PartTimbres` (12 keys, zero floats) plus `TimedEvent.Instrument` family |
| **MusicXML Export** | Resolved `<midi-program>` plus one unified `<identification><miscellaneous>` block |
| **MusicXML Import** | Three-tier precedence (`jiwa:timbre:*`, guarded GM skipping program 1, role default) |
| **Amendment (`04b`)** | None required — full Option B, stdlib-only, DAG, and purity compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how choir director "Budi" and maintainer "Nadia" verify rehearsal playback and MusicXML exchange across the two pure Go compilers before browser synthesis arrives in Epic 3:

1. **Assign custom and built-in timbres:** Budi opens *Abide With Me*, assigns Soprano (`P1`) to `flute` with brightness 85, attack 25 ms, and vibrato depth 15 cents, sets Alto (`P2`) to `choir-ooh` with vowel morph 85, and sets Bass (`P4`) to `pizzicato-strings` with release 120 ms.
2. **Compile a deterministic playback schedule:** Nadia runs `compile-playback --no-humanize`. The playback compiler resolves all four parts once via `score.ResolvePartTimbre`, populates ordered `partTimbres` entries, switches Soprano notes to `woodwind` and Bass notes to `strings`, and returns byte-identical JSON across runs.
3. **Export standards-compliant MusicXML:** Nadia runs `export-xml`. The codec writes standard `<midi-program>` values (`74`, `54`, `46`) alongside a single `<identification>` block carrying composer metadata and `jiwa:timbre:*` fields keyed by XML part IDs (`P1..P4`).
4. **Re-import losslessly with zero warnings:** Nadia runs `import-xml` on the exported XML. The importer restores `Score.CustomTimbres` first, reattaches every part's exact preset and sparse integer overrides, validates the score, and emits zero `WarnUnsupportedElement` warnings.
5. **Import an external lead sheet safely:** Budi imports a third-party score with `<midi-program>74</midi-program>` and `<midi-program>5</midi-program>` and no custom tags. Tier-2 GM mapping assigns `flute` and `electric-piano`, while a DAW placeholder guard ignores program 1 so all 16 corpus scores keep their exact instrument families.

### Non-Negotiable Architectural Invariants

- **Strict Option B and zero-float purity:** Both `pkg/core/playback` and `pkg/core/musicxml` stay 100% Go standard library with zero external dependencies and zero `regexp` imports. Non-test files in `pkg/core/musicxml` contain zero `float32` or `float64` tokens (including string literals), and `PartTimbrePlan` contains zero float fields.
- **8-domain acyclic DAG preservation:** Both target domains import only `measure`, `note`, and `score` inside `pkg/core`. Neither `playback` nor `musicxml` may import the other, keeping the two Wave 1 slices decoupled by construction.
- **Single source of truth in `pkg/core/score`:** Never duplicate the 14-preset catalog, 12-role defaults, or shaping bounds inside `playback` or `musicxml`. Consume `score.ResolvePartTimbre` and the `score.MinTimbre*` / `score.MaxTimbre*` constants directly.
- **File LOC and complexity ceilings:** Keep every production file at or under 500 lines (`playback.go` sits at 441 LOC and `ensemble.go` sits at 459 LOC today). Place `PartTimbrePlan` in `instrument.go` (53 LOC), place MusicXML timbre helpers in new `timbre.go`, and place Wave 1 CLI tests in disjoint `timbre_playback_test.go` and `timbre_musicxml_test.go` files so `main_test.go` (346 LOC) stays untouched.
- **Protected paths frozen:** Never edit `pkg/core/score/**`, `cmd/jiwa-cli/main.go`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2, `jiwa` operates locally as two pure Go core compilers invoked through the native CLI binary, reading and writing local JSON and MusicXML files while freezing the wire contract for downstream browser epics.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choir Director ("Budi")** | End User | Shares MusicXML scores with timbres and expects accurate instrument families |
| **Core & Web Maintainer ("Nadia")** | Primary Operator | Runs `jiwa-cli` subcommands, purity tests, corpus suite, and timbre oracle |
| **Local Scores & 16-Score Corpus** | Local Storage | Reads/writes `.jiwa.json`, external MusicXML, and 16 frozen corpus benchmarks |
| **Downstream Epics 3–4 (WASM & Web)** | Out of Scope | Consumes locked `Plan.PartTimbres` JSON in Web Audio DSP and Editor UI |
| **Network, Floats & Protected Paths** | Excluded | Blocked by `AGENTS.md`, `purity_test.go`, and goal charter proof gates |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic fans out across **two strictly disjoint Wave 1 domains** (`domains: [playback-compiler, musicxml-codec]`, `domain_waves: [playback-compiler:1, musicxml-codec:1]`) over the frozen Epic 1 foundation in `pkg/core/score`.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Both `playback.Compile` and `MusicXMLCodec.{Export,Import}` are pure, stateless transformations over immutable `Score` values with zero cross-domain lifecycle handoffs; `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix (Parallel Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`playback-compiler` (Wave 1)** | `pkg/core/playback/**`, `cmd/jiwa-cli/timbre_playback_test.go` | Go 1.27 stdlib; `measure`, `note`, `score` | `musicxml/**`, `score/**`, `cmd/jiwa-cli/main.go`, `main_test.go`, `web/**`, frozen paths |
| **`musicxml-codec` (Wave 1)** | `pkg/core/musicxml/**`, `cmd/jiwa-cli/timbre_musicxml_test.go` | Go 1.27 stdlib; `measure`, `note`, `score` | `playback/**`, `score/**`, `cmd/jiwa-cli/main.go`, `main_test.go`, `web/**`, frozen paths |

### Architectural Rationale for Parallel Wave 1 & Disjoint CLI Tests

1. **Zero horizontal code dependency:** Neither `pkg/core/playback` nor `pkg/core/musicxml` imports the other, and both consume only frozen APIs already merged in `pkg/core/score` from Epic 1.
2. **Disjoint CLI integration files eliminate Wave 1 merge collisions:** `cmd/jiwa-cli/main.go` needs zero production edits because `compile-playback`, `export-xml`, and `import-xml` are already wired. Placing playback CLI tests in `cmd/jiwa-cli/timbre_playback_test.go` and MusicXML CLI tests in `cmd/jiwa-cli/timbre_musicxml_test.go` follows the existing `cmd/jiwa-cli/mxl_corpus_test.go` convention, keeps `cmd/jiwa-cli/main_test.go` at 346 lines, and lets both Wave 1 PRs merge in any order with zero conflicts.
3. **Zero cross-package contract drift:** Any cross-domain round-trip verification (`export-xml` -> `import-xml` -> `compile-playback`) runs automatically in Stage 7 (`seit-agent`) and `./scripts/goal-timbre-oracle.sh` once both Wave 1 PRs land on `main`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Verified Compliant)

`docs/ontology.cue` is protected by the goal charter and already declares both pure target domains (`playback` and `musicxml`, each with `allowed_imports: ["measure", "note", "score"]` and `pure: true`). Running `bizwf ontology check --json` reports `status: "ok"` across 172 checked files with zero diagnostics.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Go Domains** | Unchanged | Edits stay inside `pkg/core/playback` and `pkg/core/musicxml` |
| **Entities** | Unchanged | `Plan` stays in `playback`; `MusicXMLCodec` stays in `musicxml` |
| **Invariants** | Unchanged | `INV-PLAYBACK-PURE`, `INV-MUSICXML-PURE`, and `INV-RATIONAL-BEATS-MUSICXML` hold |
| **Actions** | Unchanged | Zero command or AST mutations added; `score` remains untouched |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Deep modules with anti-anemic receivers:** `PartTimbrePlan` owns `Validate() error` and `HasVibrato() bool`; `partSoundProfile` encapsulates resolved timbre family plus transposition clamping; MusicXML timbre serialization and 3-tier resolution live cleanly inside cohesive helpers in `pkg/core/musicxml/timbre.go`.
- **Parse-don't-validate at external boundaries:** `importTimbreMetadata` normalizes and validates `jiwa:timbre:custom` before decoding per-part fields, discarding malformed or dangling payloads into safe fallbacks before `Score.Validate()` executes.
- **Flat guard clauses and LOC discipline:** Keep every function at or under 50 lines and nesting at or under 3 levels via early returns. Place `PartTimbrePlan` in `pkg/core/playback/instrument.go` (currently 53 LOC) so `playback.go` stays under 465 LOC, and delegate MusicXML timbre logic to `pkg/core/musicxml/timbre.go` so `export.go` (418 LOC) and `ensemble.go` (459 LOC) stay safely under 500 LOC.
- **Zero premature interfaces:** Keep the existing 1-method `playback.Compiler` and 2-method `musicxml.XMLCodec` ports untouched (well below the 4-method ISP ceiling) with zero speculative abstractions.

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Domain 1: `playback-compiler` (`pkg/core/playback/instrument.go`, `playback.go`)

#### `PartTimbrePlan` Value Object & `Plan.PartTimbres` Wire Schema

Place `PartTimbrePlan` and its constructor/receivers in `pkg/core/playback/instrument.go` to keep `playback.go` under the 500-line ceiling:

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

| Contract Element | Specification & Invariant |
| :--- | :--- |
| **Serialization** | Zero `omitempty` on numeric keys so explicit `0` overrides serialize deterministically |
| **Ordering** | `Plan.PartTimbres []PartTimbrePlan` (`json:"partTimbres,omitempty"`) in exact `s.Parts` order |
| **`PartTimbrePlan.Validate()`** | Verifies non-empty `PartID`, `PresetID`, `BasePresetID`, valid `Instrument`, `MIDIProgram` in `1..128`, and all 7 integer bounds via `score.MinTimbre*` / `MaxTimbre*` |
| **`PartTimbrePlan.HasVibrato()`** | Returns `pt.VibratoDepthCents > 0 && pt.VibratoRateTenthsHz > 0` |
| **`Plan.Validate()`** | Validates every `PartTimbres` entry and rejects duplicate `PartID`s; allows empty slice on hand-built test literals |

#### Precomputed `partSoundProfile` & Transposition Preservation

- **Single resolution pass before the measure loop (`playback.go`, `instrument.go`):** Before iterating unrolled repeat steps, iterate `s.Parts` once to compute `partProfiles := make([]partSoundProfile, len(s.Parts))` and `partTimbres := make([]PartTimbrePlan, len(s.Parts))` via `newPartSoundProfile(p, s.CustomTimbres)` (returning `(partSoundProfile, PartTimbrePlan, error)`).
- **Error propagation & family fallback:** If `score.ResolvePartTimbre(p, customTimbres)` returns an error, abort `compilePlan` immediately and return that error. Convert `inst := InstrumentKind(resolved.InstrumentFamily)`; if `!inst.IsValid()`, defensively fall back to `instrumentForRole(p.Role)`.
- **Untouched pitch/ornament invariants:** Inside the measure loop, look up `sound := partProfiles[pIdx]` rather than recomputing per step. Keep `p.Transpose.Semitones()`, written-key trill realization (`ActivePartKeySignature`), and sounding MIDI clamping `[21..108]` completely unchanged.

---

### 5.2 Domain 2: `musicxml-codec` (`pkg/core/musicxml/timbre.go`, `export.go`, `ensemble.go`, `import_types.go`, `import.go`)

#### Unified `<identification>` & `jiwa:timbre:*` Wire Format

Extend `xmlIdentification` in `pkg/core/musicxml/import_types.go` with structural XML decoding so `<miscellaneous>` never emits `WarnUnsupportedElement`:

```go
type xmlIdentification struct {
	Creators      []xmlCreator      `xml:"creator"`
	Miscellaneous *xmlMiscellaneous `xml:"miscellaneous"`
}

type xmlMiscellaneous struct {
	Fields []xmlMiscellaneousField `xml:"miscellaneous-field"`
}

type xmlMiscellaneousField struct {
	Name string `xml:"name,attr"`
	Text string `xml:",chardata"`
}
```

| Miscellaneous Field Name | Payload & Emission Rule |
| :--- | :--- |
| `jiwa:timbre:custom` | Compact JSON of `s.CustomTimbres` (emitted only when `len(s.CustomTimbres) > 0`) |
| `jiwa:timbre:part:<pid>` | Compact JSON of `p.Timbre.Normalize()` keyed by XML `P1..Pn` (emitted only when `p.Timbre != nil`) |

- **Single valid `<identification>` block (`export.go`, `timbre.go`):** Replace the composer-only check in `exportMusicXML` with `writeIdentification(&buf, s)`. Omit `<identification>` completely when `s.Metadata.Composer == ""`, `len(s.CustomTimbres) == 0`, and all parts have `p.Timbre == nil`. Otherwise emit one `<identification>` with `<creator type="composer">` first (if non-empty), followed by `<miscellaneous>` containing `jiwa:timbre:custom` then `jiwa:timbre:part:P1..Pn` in deterministic order.
- **Deterministic zero-float encoding:** Marshal JSON using `json.NewEncoder` with `SetEscapeHTML(false)`, strip the trailing newline, and write through `xml.EscapeText`. Never introduce `float32`/`float64` anywhere in `pkg/core/musicxml/*.go` (including string literals).

#### Backward-Compatible `partInstrumentExporter` (`ensemble.go`)

Update `writePartInstruments` to `(buf *bytes.Buffer, pid string, p score.Part, customTimbres []score.CustomTimbrePreset)`:

| Part State | Exported `<score-instrument>` & `<midi-instrument>` Contract |
| :--- | :--- |
| **`p.Timbre == nil` (fast path)** | Preserves `exportInstrumentSpecs[p.Role]` verbatim: omits melody (11/11 count intact) and keeps Violin `41`, Viola `42`, Cello `43` |
| **`p.Timbre != nil`, non-melody role** | Keeps `spec.name` and `spec.sound` (so `PartRole` round-trips cleanly) and sets `<midi-program>` to `resolved.MIDIProgram` |
| **`p.Timbre != nil`, `score.RoleMelody`** | Emits `<score-instrument id="<pid>-I1"><instrument-name>Melody</instrument-name></score-instrument>` (no `<instrument-sound>`) plus `<midi-instrument>` carrying `resolved.MIDIProgram` |

#### Three-Tier Import Precedence, DAW Guard & Graceful Fallback (`import.go`, `timbre.go`)

1. **Custom presets parsed first (`import.go`):** Before calling `parseXMLPart`, call `parseImportedTimbreMeta(doc.Identification)` to decode `jiwa:timbre:custom`, normalize and validate each preset, deduplicate by `ID` (first valid entry wins), attach `s.CustomTimbres` (nil if empty), and return `(validCustomIDs, partTimbresByXMLID)`.
2. **Per-part three-tier precedence (inside `parseXMLPart`):**
   - **Tier 1 (`jiwa:timbre:part:<xp.ID>`):** Decode, normalize, validate via `PartTimbre.Validate()`, and confirm `custom:<id>` membership in `validCustomIDs`. On any malformed JSON, out-of-range integer, unknown preset, or dangling custom ID, silently discard Tier 1 and fall through to Tier 2.
   - **Tier 2 (External `<midi-program>`):** Inspect the first positive `mi.MidiProgram` in `meta.MidiInstruments` using `mapMIDIProgramToTimbre(prog)`. **Mandatory DAW guard:** `prog == 1` returns no match (`"", false`), protecting single-staff non-piano corpus scores (`bach-bwv1.6`, `corelli-op3no1-grave`, `monteverdi-madrigal-3-1`, `verdi-la-donna-e-mobile`) while two-staff `RolePiano` scores still resolve to `grand-piano` via role default.
   - **Tier 3 (Role default):** Leave `Part.Timbre = nil` so `score.ResolvePartTimbre` resolves via `DefaultTimbrePresetForRole(p.Role)`.

#### Canonical External GM Program Mapping (`mapMIDIProgramToTimbre`)

| GM Program(s) | Mapped `TimbrePresetID` | Corpus & Oracle Alignment |
| :--- | :--- | :--- |
| `1` | *(ignored — DAW guard)* | Protects non-piano corpus parts; `RolePiano` defaults to `grand-piano` |
| `2..4` | `grand-piano` | Bright, Electric Grand, and Honky-Tonk pianos |
| `5..6` | `electric-piano` | Required by `check:musicxml-timbre-roundtrip` (`5`) |
| `17..21` | `pipe-organ` | Drawbar, Percussive, Rock, Church (`20`), Reed Organ |
| `41..44`, `49..52` | `bowed-strings` | Solo strings (`41..43`) and string ensembles (`49`) |
| `46` | `pizzicato-strings` | Required by `check:musicxml-timbre-roundtrip` (`46`) |
| `53`, `55` | `choir-aah` | Choir Aahs (`53`, Handel/Schumann corpus) and Synth Voice |
| `54` | `choir-ooh` | Required by `check:musicxml-timbre-roundtrip` (`54`) |
| `61` | `french-horn` | French Horn (`61`) |
| `69..70` | `oboe` | Oboe (`69`) and English Horn (`70`) |
| `72` | `clarinet` | Clarinet (`72`, Weber corpus) |
| `73..76` | `flute` | Piccolo, Flute (`74` required), Recorder, Pan Flute |

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Frozen Timbre Oracle** | `>= 6/12` checks (`>= 50.00%`) | 0 regressions on all 4 prior checks | `AC-10` |
| **Go Core Purity** | 0 floats in `musicxml` and `PartTimbrePlan` | `TestStaticCorePurity` & oracle scan green | `AC-9` |
| **WASM Size Delta** | Under 8 KB gzipped from Epic 2 | Under 2.5 MB (`2,621,440 B`) total WASM | `NFR` |
| **Determinism & Races** | Byte-identical JSON & XML; 0 races | `go test -race -count=1 ./...` 100% green | `AC-2`, `AC-9` |
| **File LOC Ratchets** | Every modified/new file `<= 500` LOC | Every interface `<= 4` methods | `AC-9` |

### Required Verification Sequence (Parallel Wave 1 -> Integration Gate)

1. **`playback-compiler` Wave 1 Gate (`AC-1`–`AC-3`, `AC-9`, `AC-10`):** Run `go test -race -count=1 ./pkg/core/playback/... ./pkg/core ./cmd/jiwa-cli/...`, verifying `PartTimbrePlan` bounds/validation, all 14 presets + 3-layer custom overrides + explicit `0`, `TimedEvent.Instrument` family routing, transposition/trill preservation, and byte-identical `compile-playback --no-humanize`.
2. **`musicxml-codec` Wave 1 Gate (`AC-4`–`AC-10`):** Run `go test -race -count=1 ./pkg/core/musicxml/... ./pkg/core ./cmd/jiwa-cli/...`, verifying timbre-aware `<midi-program>` export, untimbred 11/11 role compatibility, unified `<identification>` export/import with zero `WarnUnsupportedElement`, external GM mapping with program-1 guard, malformed/dangling fallback, and all 16 corpus scores (`TestCorpusMXLRoundTripCLI`).
3. **Final Epic Integration & Frozen Oracle Gate (Stage 7):** Run `go test -race -count=1 ./...`, `bizwf ontology check --json` (`status: "ok"`, 0 diagnostics), and `./scripts/goal-timbre-oracle.sh`, confirming `check:playback-plan-timbre-compilation` and `check:musicxml-timbre-roundtrip` turn green alongside all four prior checks (`>= 6/12`, `BIZWF_ORACLE_METRIC >= 50.00`).

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `playback-musicxml-timbre` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; 100% Go stdlib in `playback` and `musicxml` (zero external deps, zero `regexp`); pinned `go.mod` |
| **Config & Backing Services (III, IV)** | Zero environment secrets, network sockets, or external state; all inputs arrive as immutable `Score` or XML bytes |
| **Build/Release & Statelessness (V, VI)** | Pure deterministic compilers with zero global mutable state, filesystem access, randomness, or wall-clock reads |
| **Dev/Prod Parity (X)** | Native `jiwa-cli` and future `jiwa-core.wasm` (Epic 3) execute identical `pkg/core/playback` and `pkg/core/musicxml` code |
| **Diagnostics & Agentic Tools (XI, 12-Factor Agent)** | Pure Go emits zero stdout; deterministic `partId`s, `P1..Pn` bindings, sorted `Warning`s, and typed `DomainError`s cross narrow ports |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Stdlib-only, zero floats in `musicxml` and `PartTimbrePlan`, rational beats untouched, dual CLI/WASM ready |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Untouched in Epic 2; locked `Plan.PartTimbres` wire contract prepares clean read-only consumption in Epics 3–4 |
| **1.3 Delegated Engraving & Notation Agnosticism** | **PASS** | Zero engraver or *notasi angka* coupling; timbre serialization stays confined to MusicXML metadata and playback compilation |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/playback-musicxml-timbre/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race -count=1 ./...`, `TestStaticCorePurity`, 16-score corpus suite, `bizwf ontology check`, and frozen oracle `>= 6/12` |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 dispatches **two parallel Wave 1 domains** with strictly disjoint write paths:

1. **`domains/playback-compiler/` (Wave 1 — `pkg/core/playback/**`, `cmd/jiwa-cli/timbre_playback_test.go`):**
   - Define `PartTimbrePlan`, `Validate()`, `HasVibrato()`, and updated `newPartSoundProfile(p score.Part, customTimbres []score.CustomTimbrePreset) (partSoundProfile, PartTimbrePlan, error)` in `pkg/core/playback/instrument.go` (keeping `playback.go <= 500` LOC and zero float fields on `PartTimbrePlan`).
   - Add `PartTimbres []PartTimbrePlan` (`json:"partTimbres,omitempty"`) to `Plan`, extend `Plan.Validate()` (checking every entry and rejecting duplicate `PartID`s while permitting empty slices on test literals), and precompute per-part profiles once before the unrolled measure loop in `compilePlan`.
   - Keep `p.Transpose.Semitones()`, written-key trill realization, and MIDI `[21..108]` clamping untouched.
   - Author unit/invariant tests in `pkg/core/playback/timbre_playback_test.go` and CLI integration tests in `cmd/jiwa-cli/timbre_playback_test.go` proving `AC-1`–`AC-3`, `AC-9`, and byte-identical `compile-playback --no-humanize`.
2. **`domains/musicxml-codec/` (Wave 1 — `pkg/core/musicxml/**`, `cmd/jiwa-cli/timbre_musicxml_test.go`):**
   - Author `pkg/core/musicxml/timbre.go` containing `writeIdentification`, `parseImportedTimbreMeta`, `resolveImportedPartTimbre`, and `mapMIDIProgramToTimbre` (with the mandatory `prog == 1` DAW guard and zero `float32`/`float64` tokens anywhere in code or string literals).
   - Extend `xmlIdentification` in `pkg/core/musicxml/import_types.go` with `xmlMiscellaneous` / `xmlMiscellaneousField` for structural zero-warning decoding.
   - Update `exportMusicXML` (`export.go`) to use unified `writeIdentification` and pass `p` + `s.CustomTimbres` into `partInstrumentExporter.writePartInstruments` (`ensemble.go`), preserving the untimbred `p.Timbre == nil` fast path verbatim and handling `RoleMelody` with explicit `Part.Timbre` cleanly.
   - Update `importMusicXML` and `parseXMLPart` (`import.go`) to load `s.CustomTimbres` before parts, apply 3-tier part timbre precedence with graceful malformed/dangling fallback, and preserve zero `WarnUnsupportedElement` warnings.
   - Author unit/round-trip/fallback tests in `pkg/core/musicxml/timbre_test.go` and CLI round-trip/external-MIDI tests in `cmd/jiwa-cli/timbre_musicxml_test.go` proving `AC-4`–`AC-10` and zero regression across all 16 corpus scores.

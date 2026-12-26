# 02b. Epic PRD — `playback-musicxml-timbre`

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:customizable-playback-timbre`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(pure-Go playback compiler, MusicXML codec, and CLI integration tests; WASM rebuild, TypeScript contracts, Web Audio DSP, and Web Editor UI are scoped to Epics 3 and 4)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `playback-compiler` (`pkg/core/playback`, `cmd/jiwa-cli/main_test.go`) and `musicxml-codec` (`pkg/core/musicxml`, `cmd/jiwa-cli/main_test.go`)  
> **Research Council Roster:** Product Manager, Software Architect, Playback Compiler Architect, MusicXML Interop Specialist, Go Core Purity Reviewer

---

## In Three Sentences

Today custom part timbres stored in a score are ignored during audio compilation and silently dropped whenever a score is exported to or imported from MusicXML. This second vertical epic wires per-part timbre resolution into the pure Go playback compiler and adds lossless MusicXML export and import with standard General MIDI program mapping. All existing corpus scores, transposing instruments, and role classifiers keep working unchanged, while browser audio synthesis and editor sliders remain deferred to Epics 3 and 4.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Epic** | Vertical Epic 2 of `customizable-playback-timbre` (4/12 to 6/12+ checks, 50.00%+) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false` |
| **Playback Plan** | Ordered `Plan.PartTimbres` slice plus `TimedEvent.Instrument` family override |
| **MusicXML Export** | Resolved `<midi-program>` plus unified `<identification><miscellaneous>` tags |
| **MusicXML Import** | Three-tier precedence: `jiwa:timbre:*`, guarded MIDI program, role default |
| **Out of Scope** | `pkg/core/score` edits, WASM rebuild, Web Audio DSP, Web UI, protected paths |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

In goal `customizable-playback-timbre`, `jiwa` currently passes **4 of 12** checks (`33.33%`). Epic 1 froze the canonical timbre AST, fourteen-preset catalog, and `score.ResolvePartTimbre` helper, yet neither downstream pure-Go compiler consumes them:

1. **Unwired playback compiler:** `Plan` emits no per-part timbre parameters, and `newPartSoundProfile` maps `TimedEvent.Instrument` strictly from `p.Role` while ignoring `Part.Timbre` and `Score.CustomTimbres`.
2. **Lossy MusicXML export:** `partInstrumentExporter` writes `<midi-program>` strictly from `p.Role`, and `exportMusicXML` writes no `jiwa:timbre:*` metadata, dropping custom presets and integer shaping overrides on export.
3. **Blind MusicXML import:** `xmlIdentification` skips `<miscellaneous><miscellaneous-field>` tags, and external `<midi-program>` values such as Flute (`74`) or Electric Piano (`5`) never populate `Part.Timbre`.

### Concrete Worked Example (Rehearsal Export & Playback)

1. **Assign built-in and custom timbres:** Choir director "Budi" opens *Abide With Me*, sets Soprano (`P1`) to `flute` with brightness 85, attack 25 ms, and vibrato depth 15 cents, sets Alto (`P2`) to `choir-ooh` with vowel morph 85, and sets Bass (`P4`) to `pizzicato-strings` with release 120 ms.
2. **Compile a deterministic playback plan:** Running `compile-playback --no-humanize` resolves all four parts via `score.ResolvePartTimbre`, producing ordered `partTimbres` entries and switching Soprano notes to `woodwind` and Bass notes to `strings`. Repeated runs return byte-identical JSON.
3. **Export standards-compliant MusicXML:** Running `export-xml` writes standard `<midi-program>` values (`74`, `54`, `46`) alongside a single `<identification>` block carrying composer metadata and `jiwa:timbre:*` miscellaneous fields keyed by `P1..P4`.
4. **Re-import with zero warnings:** Running `import-xml` restores `Score.CustomTimbres` and every part's exact `presetId` and sparse integer `TimbreShape` with zero `WarnUnsupportedElement` warnings.
5. **Import an external MusicXML file:** Budi imports a third-party lead sheet containing `<midi-program>74</midi-program>` and `<midi-program>5</midi-program>` with no `jiwa:timbre:*` tags. The importer assigns `flute` to `P1` and `electric-piano` to `P2` without regressing role classification or DAW-default corpus files.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 2 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Budi")** | Web Editor & MusicXML tools | Hear chosen instruments and share scores without losing timbre settings | Lossless MusicXML round-trip and accurate playback metadata |
| **Core & Web Engineer ("Nadia")** | Go CLI, WASM, Web Audio DSP | Consume one deterministic `Plan.PartTimbres` wire contract across CLI and Web | Locked integer wire schema with zero float drift |

### North-Star Measurable Exit Criteria

1. **Deterministic Playback Timbre Compilation (`playback-compiler`):** `pkg/core/playback` populates ordered `Plan.PartTimbres` via `score.ResolvePartTimbre`, updates `TimedEvent.Instrument` to each part's resolved timbre family, preserves `PartTransposition` untouched, and emits byte-identical JSON under `--no-humanize`.
2. **Lossless MusicXML Round-Trip & External Mapping (`musicxml-codec`):** `pkg/core/musicxml` emits resolved `<midi-program>` tags and unified `<identification><miscellaneous>` `jiwa:timbre:*` metadata, re-imports with zero `WarnUnsupportedElement` warnings, maps external `<midi-program>` values cleanly, and passes all 16 corpus scores with zero regression.
3. **Frozen Oracle & Purity Progress (`./scripts/goal-timbre-oracle.sh`):** `go test -race -count=1 ./...` and `TestStaticCorePurity` pass, and the frozen oracle turns `check:playback-plan-timbre-compilation` and `check:musicxml-timbre-roundtrip` green alongside all four prior checks (`>= 6/12`, `BIZWF_ORACLE_METRIC >= 50.00`).

---

## 2. Research Council Decisions (Resolving All 5 Destination Challenges)

Every decision below was verified against `pkg/core/playback/**`, `pkg/core/musicxml/**`, `pkg/core/score/timbre_catalog.go`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/**`, all 16 corpus `.mxl`/`.xml` scores, and `scripts/goal-timbre-oracle.sh`.

### Decision 1 (Challenge #1): `PartTimbrePlan` Wire Contract & Deterministic Compilation

- **Frozen `PartTimbrePlan` struct (`pkg/core/playback/playback.go`):** Export a pure-integer value object with zero floating-point fields and no `omitempty` on numeric fields so explicit `0` overrides serialize unconditionally.
- **Anti-anemic receivers:** Attach `(pt PartTimbrePlan) Validate() error` (checks non-empty IDs, `pt.Instrument.IsValid()`, `MIDIProgram` in `1..128`, and all seven integer bounds using `score.MinTimbre*` and `score.MaxTimbre*` constants) and `(pt PartTimbrePlan) HasVibrato() bool`.
- **`Plan` wire contract & validation:** Add `PartTimbres []PartTimbrePlan` (`json:"partTimbres,omitempty"`) ordered strictly by `s.Parts` (never a Go map). Extend `Plan.Validate()` to validate every entry and reject duplicate `PartID` values while still permitting empty `PartTimbres` on hand-built test literals.
- **Precomputed per-part wiring (`instrument.go`, `playback.go`):** Update `newPartSoundProfile(p, customTimbres)` to call `score.ResolvePartTimbre` once per part **before** the unrolled measure-step loop and propagate any error immediately. Map `InstrumentKind(resolved.InstrumentFamily)` with defensive fallback to `instrumentForRole(p.Role)` if invalid. Keep `p.Transpose.Semitones()`, written-key trill realization, and MIDI clamping `[21..108]` untouched.

| Field | Go Type | JSON Key | Notes |
| :--- | :--- | :--- | :--- |
| Part ID | `string` | `partId` | Matches `Part.PartID` |
| Preset ID | `score.TimbrePresetID` | `presetId` | Built-in or `custom:<slug>` |
| Base Preset ID | `score.TimbrePresetID` | `basePresetId` | Resolved built-in base |
| Instrument | `InstrumentKind` | `instrument` | Six canonical playback families |
| MIDI Program | `int` | `midiProgram` | GM program `1..128` |
| Brightness | `int` | `brightnessPct` | `0..100`, always serialized |
| Attack | `int` | `attackMs` | `1..500`, always serialized |
| Release | `int` | `releaseMs` | `10..2000`, always serialized |
| Vibrato Depth | `int` | `vibratoDepthCents` | `0..50`, explicit `0` preserved |
| Vibrato Rate | `int` | `vibratoRateTenthsHz` | `0..100` (`0.0..10.0` Hz) |
| Warmth | `int` | `warmthPct` | `0..100`, always serialized |
| Vowel Morph | `int` | `vowelMorphPct` | `0..100`, always serialized |

### Decision 2 (Challenge #2): Unified `<identification>` Writer & `jiwa:timbre:*` Schema

- **Structural XML decoding (`pkg/core/musicxml/import_types.go`):** Extend `xmlIdentification` with optional `Miscellaneous *xmlMiscellaneous` (`xml:"miscellaneous"`) containing `Fields []xmlMiscellaneousField` (`xml:"miscellaneous-field"`, `name` attribute plus `chardata`). Structural decoding ensures zero `WarnUnsupportedElement` warnings.
- **Deterministic field names & XML part-ID binding (`pkg/core/musicxml/timbre.go`):**
  - `jiwa:timbre:custom`: compact JSON of `s.CustomTimbres` (emitted only when non-empty).
  - `jiwa:timbre:part:<pid>`: compact JSON of `p.Timbre.Normalize()` keyed by exported XML part ID `P1..Pn` (emitted only when `p.Timbre != nil`). Keying by `P1..Pn` survives fresh internal `PartID` minting on re-import.
- **Single MusicXML 4.0-valid `<identification>` block (`pkg/core/musicxml/export.go`):** Replace the composer-only check with a unified `writeIdentification` helper. Omit `<identification>` completely when `Composer` is empty and no timbre fields exist; otherwise emit one `<identification>` with `<creator type="composer">` first (when non-empty), followed by `<miscellaneous>` containing XML-escaped fields in deterministic order (`custom` first, then `P1..Pn`). Use `json.NewEncoder` with `SetEscapeHTML(false)` (zero floats) before `xml.EscapeText`.

### Decision 3 (Challenge #3): Three-Tier Import Precedence & Guarded GM Program Mapping

- **Strict three-tier precedence per part (`pkg/core/musicxml/import.go`, `timbre.go`):**
  1. **Tier 1 (`jiwa:timbre:part:<xp.ID>`):** Exact `PartTimbre` restoration (preserving `custom:<id>`, `felt-piano` vs `grand-piano`, vocal variants, and sparse integer `TimbreShape`).
  2. **Tier 2 (External `<midi-program>`):** First positive `mi.MidiProgram` in `meta.MidiInstruments` mapped via the canonical GM table below when no valid Tier-1 field exists.
  3. **Tier 3 (Role default):** Leave `Part.Timbre = nil` so `score.ResolvePartTimbre` resolves via `DefaultTimbrePresetForRole(role)`.
- **Mandatory DAW `<midi-program>1</midi-program>` placeholder guard:** Auditing all 16 corpus scores proved that legacy DAW exports stamp `<midi-program>1</midi-program>` onto single-staff non-piano parts (`bach-bwv1.6` Horn and SATB, `corelli-op3no1-grave` Violins and Organ, `monteverdi-madrigal-3-1` voices). Therefore Tier 2 MUST ignore `prog == 1` (leaving `Part.Timbre = nil`): two-staff `RolePiano` scores still resolve to `grand-piano` via `DefaultTimbrePresetForRole`, while non-piano corpus parts never get overwritten with piano.
- **Canonical GM `<midi-program>` mapping table (non-1 programs):** Every other mapped program explicitly populates `Part.Timbre = &score.PartTimbre{PresetID: mapped}` without touching `partRoleClassifier`. Unknown programs (including `0`) return no match and leave `Part.Timbre = nil`.

| GM Program(s) | Mapped `TimbrePresetID` | Rationale |
| :--- | :--- | :--- |
| `1` | *(ignored — DAW guard)* | Protects non-piano corpus parts; `RolePiano` defaults to `grand-piano` |
| `2..4` | `grand-piano` | Bright, Electric Grand, Honky-Tonk piano |
| `5..6` | `electric-piano` | Electric Piano 1 & 2 (`check:musicxml-timbre-roundtrip`) |
| `17..21` | `pipe-organ` | Drawbar, Percussive, Rock, Church, Reed Organ |
| `41..44`, `49..52` | `bowed-strings` | Solo strings and string ensembles (`strings` family) |
| `46` | `pizzicato-strings` | Pizzicato Strings (`check:musicxml-timbre-roundtrip`) |
| `53`, `55` | `choir-aah` | Choir Aahs, Synth Voice |
| `54` | `choir-ooh` | Voice Oohs (`check:musicxml-timbre-roundtrip`) |
| `61` | `french-horn` | French Horn |
| `69..70` | `oboe` | Oboe, English Horn |
| `72` | `clarinet` | Clarinet |
| `73..76` | `flute` | Piccolo, Flute, Recorder, Pan Flute (`74` required) |

### Decision 4 (Challenge #4): `Score.CustomTimbres` Import Ordering & Malformed Fallback

- **Import ordering (`pkg/core/musicxml/import.go`):** Parse `jiwa:timbre:custom` from `doc.Identification.Miscellaneous` **before** calling `parseXMLPart` on any part. Normalize each entry via `CustomTimbrePreset.Normalize()`, validate via `CustomTimbrePreset.Validate()`, deduplicate by `ID` (first valid entry wins), populate `s.CustomTimbres`, and build a `validCustomIDs` lookup set.
- **Graceful per-part fallback:** When decoding `jiwa:timbre:part:<xp.ID>`, normalize and run `PartTimbre.Validate()`, and if `PresetID.CustomID()` is present, require membership in `validCustomIDs`. On malformed JSON, out-of-range integer shaping, unknown preset IDs, or dangling `custom:<id>` references, silently discard the invalid field and fall through to Tier 2 (`<midi-program>`) or `nil` so `s.Validate()` never fails on corrupt third-party metadata and zero `WarnUnsupportedElement` warnings are emitted.

### Decision 5 (Challenge #5): Backward-Compatible `partInstrumentExporter` Contract

- **Updated signature (`pkg/core/musicxml/ensemble.go`):** Change `writePartInstruments` to accept `(buf *bytes.Buffer, pid string, p score.Part, customTimbres []score.CustomTimbrePreset)`.
- **Untimbred fast path (`p.Timbre == nil`):** Keep `exportInstrumentSpecs[p.Role]` verbatim. This omits `<score-instrument>` and `<midi-instrument>` for `score.RoleMelody` (preserving `TestExportInstrumentMetadataRoundTripAllRoles` 11/11 counts) and preserves Violin `41`, Viola `42`, and Cello `43` so untimbred role round-trips remain byte-identical.
- **Explicit timbre path (`p.Timbre != nil`):** Resolve `resolved, err := score.ResolvePartTimbre(p, customTimbres)` to obtain `resolved.MIDIProgram`:
  - **11 non-melody roles (`spec, ok := exportInstrumentSpecs[p.Role]`):** Emit `<score-instrument id="<pid>-I1">` with `spec.name` and `spec.sound` (preserving `PartRole` via Tier-2 `<instrument-sound>` on re-import) plus `<midi-instrument id="<pid>-I1">` with `<midi-channel>1</midi-channel>` and `<midi-program><resolved.MIDIProgram></midi-program>`.
  - **`score.RoleMelody`:** Emit `<score-instrument id="<pid>-I1"><instrument-name>Melody</instrument-name></score-instrument>` (no `<instrument-sound>` or competing role keywords) plus `<midi-instrument id="<pid>-I1">` carrying `<midi-program><resolved.MIDIProgram></midi-program>`.

### Decision 6 (Purity & CLI Parity): Zero Floats, Zero Core Churn & CLI Test Matrix

- **Static purity (`pkg/core/purity_test.go`, `scripts/goal-timbre-oracle.sh`):** Zero `float32`/`float64` anywhere in non-test `pkg/core/musicxml/*.go` (including string literals scanned by `find_float64_in_go`) and zero float fields on `PartTimbrePlan` in `pkg/core/playback`. Keep imports strictly Go stdlib (zero `regexp`, zero forbidden packages) and respect the 8-domain DAG (`playback -> {measure, note, score}`, `musicxml -> {measure, note, score}`).
- **Zero production edits outside target domains:** Neither `pkg/core/score` nor `cmd/jiwa-cli/main.go` requires changes because `score.ResolvePartTimbre` and CLI `compile-playback`, `export-xml`, and `import-xml` are already wired.
- **CLI integration test additions (`cmd/jiwa-cli/main_test.go`):** Add subtests under `TestCLITimbreSubcommands` exercising (a) byte-identical `compile-playback --no-humanize` with built-in, custom, explicit-`0`, and `nil` part timbres, (b) `export-xml` -> `import-xml` round-trip verifying `<midi-program>` (`74`, `54`, `46`), custom presets, explicit `0` overrides, and zero `WarnUnsupportedElement`, and (c) external `<midi-program>` import (`74`, `5`, `46`, `54`) without `jiwa:timbre:*`.

---

## 3. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `playback-compiler` | Emit deterministic ordered `Plan.PartTimbres` via `score.ResolvePartTimbre` for every part |
| **US-2** | **P0** | `playback-compiler` | Route `TimedEvent.Instrument` from resolved timbre family while preserving transposition and clamping |
| **US-3** | **P0** | `musicxml-codec` | Export resolved `<midi-program>` and unified `<identification><miscellaneous>` `jiwa:timbre:*` metadata |
| **US-4** | **P0** | `musicxml-codec` | Import `jiwa:timbre:*` losslessly (zero warnings) and map external `<midi-program>` with DAW guard |
| **US-5** | **P0** | `playback-compiler`, `musicxml-codec` | Verify CLI parity, static purity, corpus zero regression, and frozen oracle (`>= 6/12`) |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass/fail and defines the black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Ordered `Plan.PartTimbres` & Explicit-Zero Serialization):** `playback.Compile` populates `Plan.PartTimbres` in exact `s.Parts` order for every part (including untimbred `Part.Timbre == nil` parts resolved to role defaults). All 12 JSON keys (`partId`, `presetId`, `basePresetId`, `instrument`, `midiProgram`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`) serialize deterministically, including explicit `0` overrides.
- **AC-2 (US-1 — Custom Preset Layering, Validation & Byte-Identical Determinism):** `playback.Compile` merges built-in defaults -> `CustomTimbrePreset.Shape` -> `Part.Timbre.Shape` via `score.ResolvePartTimbre` (honoring explicit `0` at every layer), returns an error on unresolvable references, passes `PartTimbrePlan.Validate()` and `Plan.Validate()`, and produces byte-identical `MarshalPlan` output across repeated `--no-humanize` runs.
- **AC-3 (US-2 — `TimedEvent.Instrument` Override & Transposition Preservation):** Every `TimedEvent.Instrument` matches its part's resolved timbre `InstrumentFamily` (for example `flute` -> `woodwind`, `pizzicato-strings` -> `strings`, `french-horn` -> `brass`, `pipe-organ` -> `organ`, `electric-piano` -> `piano`, `choir-ooh` -> `vocal`) across all 14 built-in presets and custom presets, while preserving `Part.Transpose.Semitones()`, written-key trill realization, and MIDI clamping `[21..108]` unchanged.
- **AC-4 (US-3 — Timbre-Aware `<midi-program>` Export & Untimbred Backward Compatibility):** `MusicXMLCodec.Export` emits `<midi-program>` matching `resolved.MIDIProgram` whenever `p.Timbre != nil` (`74` for `flute`, `54` for `choir-ooh`, `46` for `pizzicato-strings`, `5` for `electric-piano`, plus all remaining catalog presets) while keeping `<instrument-sound>` for non-melody roles. When `p.Timbre == nil`, output preserves `exportInstrumentSpecs[p.Role]` verbatim (`TestExportInstrumentMetadataRoundTripAllRoles` remains 11/11 with Violin `41`, Viola `42`, Cello `43`, and melody omitted).
- **AC-5 (US-3 — Unified `<identification><miscellaneous>` Export):** `MusicXMLCodec.Export` emits at most one `<identification>` element containing `<creator type="composer">` (when present) before `<miscellaneous>` carrying `jiwa:timbre:custom` (when `len(s.CustomTimbres) > 0`) and `jiwa:timbre:part:P1..Pn` (for every part with `p.Timbre != nil`), XML-escaped and deterministic across repeated runs. Scores with empty `Composer`, empty `CustomTimbres`, and all-nil `Part.Timbre` omit `<identification>` entirely.
- **AC-6 (US-4 — Lossless `jiwa:timbre:*` Round-Trip & Zero Warnings):** Re-importing a `jiwa`-exported MusicXML document restores `Score.CustomTimbres`, every part's exact `Part.Timbre.PresetID` (including `custom:<id>`, `felt-piano`, and `choir-eeh`/`choir-hum`), and every sparse `*int` `TimbreShape` override (including explicit `0`), passes `Score.Validate()`, and emits zero `WarnUnsupportedElement` warnings.
- **AC-7 (US-4 — External `<midi-program>` Mapping & DAW Program-1 Guard):** Importing external MusicXML without `jiwa:timbre:*` maps `<midi-program>` values per Decision 3 (`74 -> flute`, `5 -> electric-piano`, `46 -> pizzicato-strings`, `54 -> choir-ooh`, `69 -> oboe`, `72 -> clarinet`, `61 -> french-horn`, `20 -> pipe-organ`, `49`/`41..43` -> `bowed-strings`, `53 -> choir-aah`), while ignoring `prog == 1` (DAW default guard) and `prog == 0` / unmapped programs so non-piano corpus parts never receive `grand-piano` and `partRoleClassifier` does not regress.
- **AC-8 (US-4 — Malformed & Dangling Metadata Graceful Fallback):** Importing MusicXML containing invalid JSON in `jiwa:timbre:custom` or `jiwa:timbre:part:P1`, duplicate custom IDs, out-of-range shaping bounds, or a `custom:<missing>` reference never fails `MusicXMLCodec.Import` or `Score.Validate()`, emits zero `WarnUnsupportedElement` warnings, and safely falls back to valid Tier-2 `<midi-program>` or `nil`.
- **AC-9 (US-5 — Static Purity, DAG & Protected Paths):** `go test -race -count=1 ./...` and `TestStaticCorePurity` pass with zero `float32`/`float64` in non-test `pkg/core/musicxml/*.go` (including string literals), zero float fields on `PartTimbrePlan`, zero external or forbidden imports (including zero `regexp`), and zero edits to `pkg/core/score/**`, `cmd/jiwa-cli/main.go`, `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.
- **AC-10 (US-5 — Corpus Zero Regression, CLI Parity & Frozen Goal Oracle):** `TestCorpusMXLRoundTripCLI` (all 16 corpus scores) and new `TestCLITimbreSubcommands` subtests in `cmd/jiwa-cli/main_test.go` pass cleanly. Running `./scripts/goal-timbre-oracle.sh` passes `check:playback-plan-timbre-compilation` and `check:musicxml-timbre-roundtrip` alongside all four prior checks (`>= 6/12` checks, `BIZWF_ORACLE_METRIC >= 50.00`).

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`playback-compiler`** | `pkg/core/playback/**`, `cmd/jiwa-cli/main_test.go` | `PartTimbrePlan`, `Plan.PartTimbres`, `newPartSoundProfile` timbre family wiring, unit & CLI playback tests |
| **`musicxml-codec`** | `pkg/core/musicxml/**`, `cmd/jiwa-cli/main_test.go` | `timbre.go`, unified `<identification>` export/import, timbre-aware `partInstrumentExporter`, GM mapper, round-trip & CLI tests |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | `scripts/goal-timbre-oracle.sh` | `>= 6/12` checks (`>= 50.00%`) | Zero regression on all 4 prior checks |
| **Core Purity** | `pkg/core/purity_test.go` | Zero floats in `musicxml` & `PartTimbrePlan` | Zero `regexp` or external deps |
| **WASM Impact** | Gzipped delta from Epic 2 | `< 8 KB` gzipped | `< 2.5 MB` (`2,621,440 B`) total WASM |
| **Determinism** | `compile-playback`, `export-xml` | Byte-identical across runs | Zero map-order non-determinism |
| **Concurrency** | `go test -race -count=1 ./...` | `100%` pass | `0` data races or flaky tests |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Keep `pkg/core/playback` and `pkg/core/musicxml` 100% Go stdlib-only (`encoding/xml`, `encoding/json`) so native CLI and browser WASM share one small, deterministic implementation consuming `pkg/core/score` as the single source of truth.
- **Stateless & Reproducible (12-Factor):** Both `playback.Compile` and `MusicXMLCodec.{Export,Import}` are pure, stateless transforms with zero filesystem, clock, network, or global mutable state; builds remain pinned to `go.mod`.

### Explicit Out-of-Scope Guardrails (Deferred to Vertical Epics 3–4)

- Rebuilding `web/public/jiwa-core.wasm`, TypeScript contracts (`web/src/contracts`), and Web Audio DSP timbre synthesis (`web/src/playback` — Epic 3).
- Web Editor Timbre panel, shaping sliders, `localStorage` custom preset persistence, and Playwright E2E tests (`web/src/editor`, `web/e2e` — Epic 4).
- Any edits to `pkg/core/score/**`, `cmd/jiwa-cli/main.go`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

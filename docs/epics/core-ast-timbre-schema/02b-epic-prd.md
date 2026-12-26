# 02b. Epic PRD — `core-ast-timbre-schema`

> **Epic:** `core-ast-timbre-schema` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 1)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:customizable-playback-timbre`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(pure-Go core AST, catalog, validation, commands, and CLI integration tests; Web UI and TypeScript contracts are scoped to Epics 3 and 4)* | `state_diagram_needed: false`  
> **Planned Bounded Domain:** `score-core` (`pkg/core/score`, `cmd/jiwa-cli/main_test.go`)  
> **Research Council Roster:** Product Manager, Software Architect, Symbolic Music AST Architect, Go Core Purity Reviewer, Audio DSP Timbre Specialist

---

## In Three Sentences

Today every part is locked to a fixed default sound because the score model has no per-part timbre settings, no reusable preset library, and no undoable timbre commands. This first vertical epic adds a backward-compatible timbre schema, fourteen curated instrument presets with integer defaults, custom score presets, and atomic undoable commands in the pure Go core. Existing score files, rehearsal links, and corpus scores stay unchanged, while audio rendering, MusicXML round-tripping, and browser sliders wait for later epics.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Epic** | Vertical Epic 1 of `customizable-playback-timbre` (1/12 to 4/12 checks, 33.33%+) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false` |
| **Canonical AST** | Optional `Part.Timbre` and `Score.CustomTimbres`, bounded `*int` shaping, zero floats |
| **Preset Catalog** | 14 built-in presets, 12 role defaults, 3-layer `ResolvePartTimbre` helper |
| **Commands & Undo** | `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre` with atomic structural `Patch` |
| **Out of Scope** | Playback plan output, MusicXML tags, WASM rebuild, Web UI, protected paths |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

In goal `customizable-playback-timbre`, `jiwa` currently passes only **1 of 12** checks (`8.33%`, corpus regression only). Every remaining failure traces back to four missing core capabilities in `pkg/core/score`:

1. **No per-part timbre state:** `Part` carries no optional `Timbre` metadata, so parts cannot override their static role default.
2. **No score-level custom presets:** `Score` carries no `CustomTimbres` list, so user-defined presets cannot be saved inside a `.jiwa.json` document or shared across parts.
3. **No canonical built-in catalog:** The 14 curated instrument presets, their integer shaping defaults, GM MIDI programs, and 12-role fallback defaults do not exist in a single source of truth.
4. **No validated commands or undo patches:** `SetPartTimbre`, `SaveCustomTimbre`, and `DeleteCustomTimbre` are absent from command decoding, score application, `Score.Validate()`, and invertible `Patch` snapshots.

### Concrete Worked Example (Rehearsal Voice Customization)

1. **Assign a built-in preset with shaping:** Choir director "Budi" loads *Abide With Me* and dispatches a timbre update on Soprano (`p_1`) to `choir-ooh` with brightness 72, attack 35 ms, release 220 ms, vibrato depth 18 cents, vibrato rate 5.5 Hz, warmth 60, and vowel morph 80.
2. **Undo and redo cleanly:** Budi undoes the change and Soprano reverts to no timbre override (`nil`), then redoes it to restore the exact `choir-ooh` configuration.
3. **Save and apply a reusable custom preset:** Budi saves `"Velvet Choir"` (`id: "velvet-choir"`, base `choir-aah`, brightness 40, warmth 85, vowel morph 30) into the score's custom preset list and assigns `custom:velvet-choir` to Soprano.
4. **Delete the custom preset safely:** Budi deletes `velvet-choir`. The core removes it from the score list and detaches Soprano to `choir-aah` with the merged shaping values so validation passes immediately with uninterrupted sound.
5. **Restore in one undo step:** Budi presses undo once. Both `velvet-choir` in the score list and Soprano's original `custom:velvet-choir` reference return byte-identically.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 1 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director / Arranger ("Budi")** | Web Editor (via Epics 3–4) | Customize part voices and save reusable rehearsal timbres | Lossless custom presets, clean deletion, 1-step undo/redo |
| **Core & CLI Maintainer ("Nadia")** | Native Go CLI and CI runners | Validate, replay, and resolve timbres deterministically in pure Go | Single-source 14-preset catalog, strict integer AST, CLI parity |

### North-Star Measurable Exit Criterion

1. **Pure-Go AST, Catalog & Commands (`score-core`):** `pkg/core/score` exports the canonical timbre types, 14-preset built-in catalog, 12-role default resolver, two-layer validation, and three atomic undoable commands with zero floating-point types and zero external imports.
2. **CLI & Purity Verification (`cmd/jiwa-cli`, `pkg/core`):** `go test -race -count=1 ./...`, `TestStaticCorePurity`, and new CLI replay/validate integration tests pass with zero regressions on legacy `.jiwa.json` fixtures and rehearsal links.
3. **Frozen Oracle Progress (`./scripts/goal-timbre-oracle.sh`):** Checks `check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, and `check:corpus-zero-regression` all pass, advancing `BIZWF_ORACLE_METRIC` from `8.33%` to at least `33.33%` (`>= 4/12`).

---

## 2. Research Council Decisions (Resolving All 6 Destination Challenges)

Every decision below was verified against `pkg/core/score/**`, `pkg/core/purity_test.go`, `docs/ontology.cue`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/protocol.go`, and `scripts/goal-timbre-oracle.sh`.

### Decision 1 (Challenge #2): Canonical AST Types, Integer Bounds & Normalization

- **Backward-compatible AST fields:** Add optional `Timbre *PartTimbre` (`json:"timbre,omitempty"`) on `Part` and optional `CustomTimbres []CustomTimbrePreset` (`json:"customTimbres,omitempty"`) on `Score`. Omitting empty values keeps all existing `.jiwa.json` exports byte-identical, and a `nil` part timbre resolves to the part role's canonical default preset.
- **Anti-anemic domain types (`pkg/core/score/timbre.go`):**
  - `TimbrePresetID`: string identifier with prefix constant `CustomTimbrePrefix = "custom:"` plus receiver methods `IsBuiltIn()`, `IsCustom()`, `CustomID()`, and `Validate()`.
  - `TimbreShape`: holds seven `*int` pointers so explicit `0` (for example disabling vibrato) stays distinct from unset (`nil`). Owns `IsEmpty()`, `Clone()`, `Equal()`, `Normalize()`, `Merge()`, and `Validate()`.
  - `PartTimbre` (`PresetID`, optional `Shape`) and `CustomTimbrePreset` (`ID`, `Name`, `BasePresetID`, optional `Shape`): each owns `Clone()`, `Equal()`, `Normalize()`, and `Validate()`.
- **Empty-shape normalization:** `TimbreShape.IsEmpty()` returns true when nil or all seven pointers are nil, and `Normalize()` collapses empty shapes to `nil` while deep-copying non-empty shapes. Commands always normalize shapes before persisting so mutated scores never emit noisy `"shape":{}` blocks, while raw JSON decoding accepts `"shape":{}` as valid no-override input and `Equal()` treats `nil` and all-nil shapes as equal.

| Shaping Field | JSON Key | Inclusive Bounds |
| :--- | :--- | :--- |
| Brightness | `brightnessPct` | `0..100` (explicit `0` valid) |
| Attack time | `attackMs` | `1..500` (ms) |
| Release time | `releaseMs` | `10..2000` (ms) |
| Vibrato depth | `vibratoDepthCents` | `0..50` (explicit `0` disables) |
| Vibrato rate | `vibratoRateTenthsHz` | `0..100` (`0.0..10.0` Hz) |
| Warmth | `warmthPct` | `0..100` (explicit `0` valid) |
| Vowel morph | `vowelMorphPct` | `0..100` (vocal formant axis) |

### Decision 2 (Challenge #4): Single-Source-of-Truth 14-Preset Catalog & Role Resolution

- **8-domain DAG compliance:** Because `pkg/core/purity_test.go` forbids `score` from importing `playback`, catalog specs store `InstrumentFamily string` using the six canonical family names (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`). Downstream Epic 2 maps `InstrumentFamily` 1:1 into `playback.InstrumentKind` and reads GM `MIDIProgram` (`1..128`) directly from `pkg/core/score`.
- **Canonical catalog types & helpers:** Export `TimbrePresetSpec` (immutable catalog entry with `ID`, `DisplayName`, `InstrumentFamily`, `MIDIProgram`, and all seven integer defaults) and `ResolvedTimbre` (effective merged parameters with `PresetID`, `BasePresetID`, `InstrumentFamily`, `MIDIProgram`, and all seven integer fields). Provide `BuiltinTimbrePresets()`, `LookupBuiltinTimbre()`, `DefaultTimbrePresetForRole()`, `ResolvedTimbre.ApplyShape()`, and `ResolvePartTimbre()`.
- **Vocal formant axis & latent vibrato rate:** On vocal presets, `vowelMorphPct` encodes a 4-anchor formant continuum: `0` (`choir-hum`), `33` (`choir-ooh`), `67` (`choir-aah`), and `100` (`choir-eeh`). Straight-tone presets (`vibratoDepthCents: 0`) keep a latent `vibratoRateTenthsHz` of `48..50` (4.8–5.0 Hz) so raising Epic 4's Vibrato Depth slider immediately yields natural vibrato without requiring a separate rate slider.

#### Vocal & Keyboard Built-In Presets (7)

Legend for shaping columns: **B** = brightness, **A** = attack ms, **R** = release ms, **VD** = vibrato cents, **VR** = vibrato 0.1 Hz, **W** = warmth, **VM** = vowel morph.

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

- **12-role default mapping (`DefaultTimbrePresetForRole`):** `soprano`, `alto`, `tenor`, `bass`, and `melody` map to `choir-aah`; `piano` maps to `grand-piano`; `violin`, `viola`, and `cello` map to `bowed-strings`; `clarinet` maps to `clarinet`; `horn` maps to `french-horn`; `organ` maps to `pipe-organ`; any unknown fallback defaults to `choir-aah`.
- **3-layer `ResolvePartTimbre` precedence:** Seed from the built-in `TimbrePresetSpec` (role default when `Part.Timbre == nil`, direct built-in ID, or `CustomTimbrePreset.BasePresetID`), overlay non-nil fields from `CustomTimbrePreset.Shape` when referencing a custom preset, and finally overlay non-nil fields from `Part.Timbre.Shape`. Explicit `0` overrides lower layers.

### Decision 3 (Challenge #3): Custom Preset Grammar, Upsert & Detachment Semantics

- **ASCII-only ID validation (zero `regexp` import):** Importing Go's `regexp` package pulls Unicode syntax tables into `jiwa-core.wasm` (~40–60 KB gzipped). Validate custom preset IDs (`^[a-z0-9][a-z0-9-]{0,39}$`) using a small hand-written ASCII loop checking length `1..40`, first byte in `a-z`/`0-9`, and remaining bytes in `a-z`/`0-9`/`-`.
- **Custom preset metadata rules:** Trim leading/trailing whitespace on `Name` in commands and require `1..80` runes after trimming. `BasePresetID` must be a valid built-in preset ID (strictly rejecting `custom:...` chains to prevent cycles or indirection). Duplicate custom preset IDs in a score fail `Score.Validate()`.
- **Three undoable commands (`command_timbre.go`, `apply_timbre.go`):**
  - **`SetPartTimbre`:** Targets `partId` (`ErrInvalidTarget` if missing). Accepts `timbre: null` (resets `Part.Timbre` to `nil`; no-op if already `nil`) or a normalized `PartTimbre` (rejects missing `custom:<id>` with `ErrInvalidTarget`; no-op if equal to current value).
  - **`SaveCustomTimbre`:** Normalizes `Name` and `Shape`, validates metadata (`ErrInvalidScore`) and bounds (`ErrOutOfRange`), then upserts into `Score.CustomTimbres`. Updating an existing ID replaces in-place (preserving slice order) or no-ops when unchanged; a new ID appends deterministically. Returns empty `createdID` so UI never confuses preset slugs with canvas node IDs.
  - **`DeleteCustomTimbre`:** Missing `id` returns `ErrInvalidTarget` (consistent with `RemovePart` and `RemoveSpan`). Atomically removes the preset (normalizing an empty slice to `nil`) and detaches every part referencing `custom:<id>` to `&PartTimbre{PresetID: deleted.BasePresetID, Shape: deleted.Shape.Merge(p.Timbre.Shape).Normalize()}`. Detaching to the base preset with merged shaping preserves identical playback character without dangling references, while Undo restores both the deleted preset and every unmerged `Part.Timbre` byte-identically.
- **Cross-command interactions:**
  - `AddPartCommand`: add optional `Timbre *PartTimbre` (`json:"timbre,omitempty"`), validated on command ingress and checked against `Score.CustomTimbres` during `applyAddPart`.
  - `SetPartInstrumentCommand`: preserve `Part.Timbre` untouched (parts with `nil` naturally inherit the new role's default; explicit overrides survive instrument changes).
  - `InitEnsemblePresetCommand`: starts with `CustomTimbres == nil` (matching `Spans`), while `buildStructuralPatch` snapshots `BeforeCustomTimbres` so Undo restores them losslessly.

### Decision 4 (Challenge #1): Atomic Patch, Deep-Copy & Pointer-Aliasing Safety

- **`Patch` extension & early-return ordering (`delta.go`):** Add `CustomTimbresChanged bool`, `BeforeCustomTimbres []CustomTimbrePreset`, and `AfterCustomTimbres []CustomTimbrePreset` to `Patch`. Apply `if p.CustomTimbresChanged` **before** `if p.StructureChanged { return next }` in both `ApplyForward` and `ApplyReverse` so `DeleteCustomTimbre` undo/redo never drops `CustomTimbres` restoration.
- **Exhaustive deep-copy & nil-empty invariant:** Every `*int` pointer inside `TimbreShape` must allocate a fresh integer on clone (`cloneIntPtr`), and `cloneCustomTimbres` must return `nil` when empty so `nil` is the sole empty slice representation for `omitempty` JSON. Wire deep copies into `Part.Clone()`, `Score.Clone()`, and **`cloneScoreShallow()`** (preventing unrelated edits like `PutEvent` from wiping `Score.CustomTimbres` or aliasing pointers across undo history).
- **Structural diff & zero wire-protocol churn (`apply_helpers.go`):** Update `partsStructureEqual` to compare `Part.Timbre.Equal`, update `buildStructuralPatch` to snapshot `CustomTimbresChanged`/`Before`/`After`, and update `buildDiffPatch` (`BatchCommand`) to route to `buildStructuralPatch` whenever `!customTimbresEqual`. All three timbre commands emit `buildStructuralPatch(s, next)` with empty `affected` measures (timbre never alters staff engraving), which sets `FullScoreReset: true` in `session.Session` and causes `cmd/jiwa-wasm/protocol.go` to emit `FullScore` automatically with zero edits to `Delta`, `session.go`, or `protocol.go`.

### Decision 5 (Challenge #5): Two-Layer Validation Split & Legacy Compatibility

- **Part-level vs. score-level split (`part.go`, `validate.go`):**
  - `Part.Validate()` validates `Part.Timbre` whenever non-nil: rejects empty/unknown built-in IDs and malformed `custom:<id>` slugs (`ErrInvalidScore`), and enforces all seven `TimbreShape` bounds (`ErrOutOfRange`).
  - Score-level `TimbreSpec` (appended after `HeaderSpec` in `scoreValidationSpec`) validates every `CustomTimbrePreset` (ID grammar, uniqueness, trimmed display name, built-in `BasePresetID`, shape bounds) and rejects any `Part.Timbre` referencing a dangling `custom:<id>` (`ErrInvalidScore`).
- **Frozen compatibility & purity traps:**
  - `UniqueIDSpec` ignores `CustomTimbrePreset.ID` (user-facing slug, not a monotonic `NodeID` bounded by `NextID`).
  - Reuse existing error codes (`ErrInvalidScore`, `ErrOutOfRange`, `ErrInvalidTarget`) with zero additions to `errors.go`.
  - Keep `pkg/core/score/jw1.go` untouched; decoded rehearsal links leave `Timbre == nil` and `CustomTimbres == nil`, staying 100% backward-compatible.
  - **Scanner guard:** `scripts/goal-timbre-oracle.sh` scans non-test Go files in `pkg/core/score` for the literal float-type token even inside string literals, so never include that token in comments, code, or error strings.

### Decision 6 (Challenge #6): CLI Parity & Test Matrix

- `cmd/jiwa-cli/main.go` already executes `validate`, `replay`, and `compile-playback` through `score.DecodeJSON`, `score.UnmarshalCommand`, `session.Session`, and `score.EncodeJSON`, requiring **zero production CLI edits**.
- Add dedicated CLI integration tests in `cmd/jiwa-cli/main_test.go` covering:
  1. `SetPartTimbre` with all 7 shaping fields (including explicit `0` overrides) on `demoAbideWithMe.json`, JSON round-trip, `validate`, `compile-playback`, `undo`, and `redo`.
  2. `SaveCustomTimbre` upsert -> `SetPartTimbre("custom:<id>")` -> `DeleteCustomTimbre` detachment -> `validate` -> `undo` -> `redo`.
  3. All 14 built-in presets passing `replay`, `validate`, and `compile-playback`.
  4. Exit-1 `DomainError` rejection for unknown presets, dangling `custom:<id>`, duplicate custom IDs, invalid custom IDs/names, custom-on-custom `basePresetId`, and out-of-range integer shaping values.

---

## 3. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core` | Store optional `Part.Timbre` and `Score.CustomTimbres` with integer bounds and backward-compatible JSON |
| **US-2** | **P0** | `score-core` | Provide the 14-preset built-in catalog, 12-role defaults, and 3-layer `ResolvePartTimbre` helper |
| **US-3** | **P0** | `score-core` | Mutate part timbres and custom presets via atomic undoable commands (`SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`) |
| **US-4** | **P0** | `score-core` | Enforce strict part-level and score-level validation with deep pointer isolation across `Patch` and `BatchCommand` |
| **US-5** | **P0** | `score-core` | Verify CLI replay/validate/compile parity, zero-float purity, and frozen timbre oracle progress (`>= 4/12`) |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass/fail and defines the black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Backward-Compatible AST & JSON Codecs):** `Part.Timbre` (`omitempty`) and `Score.CustomTimbres` (`omitempty`) serialize cleanly when set and omit cleanly when `nil` or empty. Existing `.jiwa.json` fixtures (`happy-birthday.jiwa.json`, `demoAbideWithMe.json`) and `#s=1.` rehearsal links decode and re-encode with zero regressions.
- **AC-2 (US-1 — `*int` Shaping Bounds & Explicit-Zero Preservation):** `TimbreShape.Validate()` accepts exact boundary values (`brightnessPct` `0..100`, `attackMs` `1..500`, `releaseMs` `10..2000`, `vibratoDepthCents` `0..50`, `vibratoRateTenthsHz` `0..100`, `warmthPct` `0..100`, `vowelMorphPct` `0..100`) and rejects `min-1` and `max+1` with `ErrOutOfRange` (including `attackMs: 0`, `attackMs: -5`, `releaseMs: 5`, `brightnessPct: 150`). Explicit `0` survives JSON round-trip and overrides non-zero preset defaults, while all-nil `&TimbreShape{}` normalizes to `nil`.
- **AC-3 (US-2 — 14-Preset Catalog & 12-Role Defaults):** `BuiltinTimbrePresets()` returns all 14 mandatory presets (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`) with exact `InstrumentFamily`, GM `MIDIProgram`, and in-bounds integer defaults matching Decision 2. `DefaultTimbrePresetForRole` resolves every one of the 12 `PartRole` values to a valid built-in preset ID.
- **AC-4 (US-2 — 3-Layer `ResolvePartTimbre` Precedence):** `ResolvePartTimbre(part, customTimbres)` deterministically merges built-in preset defaults -> custom preset `Shape` -> part `Shape` override, honoring explicit `0` overrides at every layer and returning an error on unknown or dangling preset references.
- **AC-5 (US-3 — `SetPartTimbre` Command & 1-Step Undo/Redo):** `UnmarshalCommand` decodes `SetPartTimbre` with both preset+shape payloads and `timbre: null`. Applying sets or clears `Part.Timbre` (no-op when unchanged), rejects unknown `partId` or missing `custom:<id>` with `ErrInvalidTarget`, and unwinds/reapplies byte-identically in 1 Undo/Redo step.
- **AC-6 (US-3 — `SaveCustomTimbre` Upsert & `DeleteCustomTimbre` Detachment):** `SaveCustomTimbre` appends new custom presets and updates existing IDs in-place (preserving slice order, trimming `Name`, normalizing `Shape`, no-oping when equal). `DeleteCustomTimbre` rejects unknown `id` with `ErrInvalidTarget`, removes the preset (normalizing empty list to `nil`), and detaches every part referencing `custom:<id>` to `&PartTimbre{PresetID: deleted.BasePresetID, Shape: deleted.Shape.Merge(partShape).Normalize()}` so `Score.Validate()` passes immediately; 1-step Undo restores both `Score.CustomTimbres` and every unmerged `Part.Timbre`, and Redo reapplies identically.
- **AC-7 (US-4 — Strict Two-Layer Validation):** `Part.Validate()` and `Score.Validate()` (`TimbreSpec`) reject unknown built-in `presetId`, malformed custom IDs (uppercase, leading hyphen, empty, `> 40` chars), duplicate custom preset IDs, blank/whitespace-only or `> 80`-rune names, non-built-in `basePresetId` (including `custom:...`), dangling `custom:<id>` references on any part, and out-of-range integer shaping parameters.
- **AC-8 (US-4 — Deep Pointer Isolation, `Patch` Early-Return & `BatchCommand` Safety):** Mutating any `*int` or slice on an input command, cloned score, or post-apply score never mutates prior snapshots or undo history. `cloneScoreShallow()` preserves `Part.Timbre` and `Score.CustomTimbres` across unrelated edits (`PutEvent`, `SetTempo`). `BatchCommand` wrapping `[SaveCustomTimbre, SetPartTimbre]` or `[DeleteCustomTimbre]` and `InitEnsemblePresetCommand` undo/redo cleanly via `StructureChanged: true` patches.
- **AC-9 (US-5 — Pure Stdlib Go, Zero Floats, Zero `regexp` & Protected Paths):** `go test -race -count=1 ./...` and `TestStaticCorePurity` pass with zero `float32`/`float64` anywhere in `pkg/core/score/*.go` (including string literals), zero `regexp` or external imports, `<= 4` interface methods, anti-anemic receivers on new timbre types, and zero edits to `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.
- **AC-10 (US-5 — CLI Parity & Frozen Goal Oracle Gate):** `cmd/jiwa-cli/main_test.go` verifies `replay`, `validate`, and `compile-playback` across all 14 presets, custom preset lifecycle, undo/redo, and negative `DomainError` cases. Running `./scripts/goal-timbre-oracle.sh` passes `check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, and `check:corpus-zero-regression` (`>= 4/12` checks, `BIZWF_ORACLE_METRIC >= 33.33`).

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`score-core`** | `pkg/core/score/**`, `cmd/jiwa-cli/main_test.go` | Timbre AST types, 14-preset catalog & resolver, `TimbreSpec`, 3 commands, atomic `Patch` support, unit & CLI tests |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | `scripts/goal-timbre-oracle.sh` | `>= 4/12` checks (`>= 33.33%`) | Zero regression on `corpus-zero-regression` |
| **Core Purity** | `pkg/core/purity_test.go` | Zero floats, zero external deps | Zero `regexp` import in `pkg/core/score` |
| **WASM Impact** | Gzipped delta from Epic 1 | `< 10 KB` gzipped | `< 2.5 MB` (`2,621,440 B`) total WASM |
| **Determinism** | JSON, catalog order, undo/redo | Byte-identical across runs | Zero pointer aliasing across snapshots |
| **Concurrency** | `go test -race -count=1 ./...` | `100%` pass | `0` data races or flaky tests |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Keep `pkg/core/score` 100% Go stdlib-only (no `regexp`, no external schema libraries) so native CLI and browser WASM share one tiny, deterministic source of truth.
- **Stateless & Reproducible (12-Factor):** All timbre mutations are pure copy-on-write state transitions over canonical JSON with zero filesystem, clock, network, or global mutable state; builds remain strictly pinned to `go.mod`.

### Explicit Out-of-Scope Guardrails (Deferred to Vertical Epics 2–4)

- Playback plan `PartTimbres` emission and `TimedEvent.Instrument` override (`pkg/core/playback` — Epic 2).
- MusicXML `<midi-program>` and `jiwa:timbre:*` `<miscellaneous-field>` import/export round-trip (`pkg/core/musicxml` — Epic 2).
- Rebuilding `web/public/jiwa-core.wasm`, TypeScript contracts (`web/src/contracts`), and Web Audio DSP synthesis (`web/src/playback` — Epic 3).
- Web Editor Timbre panel, shaping sliders, `localStorage` custom preset persistence, and Playwright E2E tests (`web/src/editor`, `web/e2e` — Epic 4).
- Any edits to frozen or protected paths: `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

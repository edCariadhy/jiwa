# 01. Destination Document — `core-ast-timbre-schema`

> **Epic:** `core-ast-timbre-schema` (`jiwa` — Goal `customizable-playback-timbre`, `.bizwf/goals/customizable-playback-timbre/charter.md`, Vertical Epic 1)  
> **Workflow Track:** `--type swe` (single bounded core domain: `score-core` in `pkg/core/score` + `cmd/jiwa-cli/main_test.go`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `customizable-playback-timbre` (`.bizwf/goals/customizable-playback-timbre/charter.md`)
- **Rationale:** All 11 failing oracle checks currently stem from the missing canonical timbre schema, built-in preset catalog, custom presets, and undoable mutation commands in `pkg/core/score`. Delivering this pure-Go core foundation first (matching Vertical Epic 1 of the goal charter) directly turns `check:ast-timbre-schema`, `check:ast-custom-presets`, and `check:preset-catalog-coverage` green while keeping `check:corpus-zero-regression` green (advancing `BIZWF_ORACLE_METRIC` from `8.33%` to `33.33%`) and establishes the single source of truth for playback compilation, MusicXML round-trip, WASM/TS contracts, and Web UI controls in subsequent epics.

## Target Paths

- `pkg/core/score/timbre.go`
- `pkg/core/score/command_timbre.go`
- `pkg/core/score/apply_timbre.go`
- `pkg/core/score/score.go`
- `pkg/core/score/part.go`
- `pkg/core/score/validate.go`
- `pkg/core/score/command.go`
- `pkg/core/score/command_v2.go`
- `pkg/core/score/delta.go`
- `pkg/core/score/apply_helpers.go`
- `pkg/core/score/timbre_test.go`
- `cmd/jiwa-cli/main_test.go`
- `docs/epics/core-ast-timbre-schema/**`

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently passes only **1/12** checks in goal `customizable-playback-timbre` (`BIZWF_ORACLE_METRIC = 8.33%`, `check:corpus-zero-regression` only). In `pkg/core/score`:
- **`Part` (`pkg/core/score/part.go`)** has no `Timbre` field, so playback timbre cannot be customized per part beyond static `PartRole` defaults.
- **`Score` (`pkg/core/score/score.go`)** has no `CustomTimbres` slice, so user-defined timbre presets cannot be stored in `.jiwa.json` or shared across parts.
- **No canonical built-in preset catalog** exists for the 14 mandatory curated presets (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`), their default integer shaping parameters, or role-to-default-preset resolution.
- **No undoable commands** (`SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`) are registered in `UnmarshalCommand`, `Score.Apply`, or `Patch`/`Delta` (`pkg/core/score/delta.go`, `apply_helpers.go`), and `Score.Validate()` performs no timbre or custom-preset reference validation.

### Target Outcome & Measurable Exit Criteria
Deliver the **pure-Go canonical AST timbre schema, 14-preset built-in catalog, custom preset storage, strict integer validation, and atomic undoable commands** in `pkg/core/score` with CLI integration tests — advancing `customizable-playback-timbre` from **1/12 (`8.33%`)** to **>= 4/12 (`>= 33.33%`)** while keeping all existing tests and corpus scores green.

- **Measurable Exit Criteria:**
  1. **Canonical AST Types & Backward-Compatible JSON (`pkg/core/score/timbre.go`, `score.go`, `part.go`):**
     - Define `TimbrePresetID`, `PartTimbre`, `TimbreShape` (bounded `*int` fields, zero `float32`/`float64`), and `CustomTimbrePreset`.
     - Add optional `Part.Timbre *PartTimbre` (`json:"timbre,omitempty"`) and `Score.CustomTimbres []CustomTimbrePreset` (`json:"customTimbres,omitempty"`), preserving full backward compatibility with all existing `.jiwa.json` fixtures (`nil` means part role's canonical default preset).
     - Deep-copy `Part.Timbre` (including `*TimbreShape` and every `*int` pointer) and `Score.CustomTimbres` in `Part.Clone()`, `Score.Clone()`, and `cloneScoreShallow()`.
  2. **14-Preset Canonical Built-In Catalog (`pkg/core/score/timbre.go`):**
     - Implement all 14 mandatory built-in presets (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`) with default integer shaping metadata, canonical instrument-family tag (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`), and deterministic `DefaultTimbrePresetForRole(PartRole)` mapping across all 12 `PartRole` values plus `ResolvePartTimbre(Part, []CustomTimbrePreset)` for downstream Epic 2 playback/MusicXML consumers.
  3. **Undoable Commands & `Patch`/`Delta` Support (`command_timbre.go`, `apply_timbre.go`, `command.go`, `delta.go`, `apply_helpers.go`):**
     - Register and implement `SetPartTimbre`, `SaveCustomTimbre`, and `DeleteCustomTimbre` in `UnmarshalCommand`, `Score.Apply`, and `Patch` (`ApplyForward`, `ApplyReverse`, `buildStructuralPatch`, `buildDiffPatch`, `partsStructureEqual`).
     - `DeleteCustomTimbre` atomically removes the custom preset and detaches/resets every part referencing `custom:<id>` so `Score.Validate()` passes immediately; `Undo` restores both `Score.CustomTimbres` and every referencing `Part.Timbre` byte-identically, and `Redo` reapplies cleanly.
  4. **Strict Validation (`pkg/core/score/validate.go`, `timbre.go`):**
     - `Score.Validate()` rejects unknown built-in `presetId`, dangling `custom:<id>` references, invalid custom preset IDs (`^[a-z0-9][a-z0-9-]{0,39}$`), duplicate custom preset IDs, empty/invalid display names, non-built-in `basePresetId`, and out-of-range integer shaping fields (`brightnessPct` `0..100`, `attackMs` `1..500`, `releaseMs` `10..2000`, `vibratoDepthCents` `0..50`, `vibratoRateTenthsHz` `0..100`, `warmthPct` `0..100`, `vowelMorphPct` `0..100`).
  5. **Verification Gates:**
     - `go test -race -count=1 ./...` passes (including `pkg/core/purity_test.go` with zero `float32`/`float64` in `pkg/core/score` and `pkg/core/musicxml`, plus new `pkg/core/score/timbre_test.go` and `cmd/jiwa-cli/main_test.go` coverage).
     - `./scripts/goal-timbre-oracle.sh` passes `check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, and `check:corpus-zero-regression` (`>= 4/12` checks, `BIZWF_ORACLE_METRIC >= 33.33`).

### Core Architectural Invariants (Non-Negotiable)
1. **Pure Stdlib Go & Zero Floats (`AGENTS.md`, `pkg/core/purity_test.go`, `docs/ontology.cue`):** Zero `float32`/`float64` anywhere in non-test `pkg/core/score/*.go` or `pkg/core/musicxml/*.go`. Zero external dependencies or forbidden imports (`os`, `time`, `math/rand`, `net`, `syscall/js`). Respect the 8-domain acyclic DAG (`score` may only import `measure` and `note`, never `playback`).
2. **Anti-Anemic Domain Model & ISP (`<= 4` methods):** New value/entity types (`TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`) own their `Validate()`, `Clone()`, `Equal()`, and resolution methods; any interface stays `<= 4` methods.
3. **Notation-Agnostic AST & Backward Compatibility:** Timbre metadata lives solely on `Part` and `Score` keyed by stable `partId` and `custom:<id>`, with `omitempty` JSON so all existing `.jiwa.json` fixtures and notation renderers (*notasi angka*, Verovio MEI) remain unaffected.
4. **Protected Paths Untouched:** Never modify `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires production Go implementation in `pkg/core/score` (AST schema, 14-preset catalog, validation, commands, `Patch`/`Delta` undo/redo) and CLI integration tests in `cmd/jiwa-cli/main_test.go`.
- **`fe_needed: false`**: Vertical Epic 1 is strictly pure-Go core + CLI verification; TypeScript contracts, WASM bridge, Web Audio DSP, and Web Editor UI are scoped to Vertical Epics 3 and 4.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Timbre presets and per-part timbre assignments are declarative AST values mutated by atomic undoable commands with no multi-stage lifecycles, UI postures, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `pkg/core/score/**`, `pkg/core/purity_test.go`, `pkg/core/playback/playback.go`, `cmd/jiwa-cli/main.go`, and `scripts/goal-timbre-oracle.sh` surfaced **six concrete technical traps** that Stage 2 must freeze before implementation:

1. **`Patch.ApplyForward` / `ApplyReverse` Early-Return & `cloneScoreShallow` Pointer-Aliasing Trap**
   - *Empirical finding:* In `pkg/core/score/delta.go:79-83` and `115-119`, both `ApplyForward` and `ApplyReverse` execute `if p.StructureChanged { next.Parts = cloneParts(...); next.MeasureMap = ...; return next }` as an early return. Meanwhile, `cloneScoreShallow` (`delta.go:278-308`) manually reconstructs `Score` and `Part` structs field-by-field and does not copy `Part.Timbre` or `Score.CustomTimbres`. `buildStructuralPatch` and `partsStructureEqual` (`apply_helpers.go:100-170`) also ignore `Part.Timbre` and `Score.CustomTimbres`.
   - *Challenge:* `DeleteCustomTimbre` mutates **both** `Score.CustomTimbres` and any referencing `Part.Timbre`. If `CustomTimbresChanged` is applied after `if p.StructureChanged { return next }`, undo/redo of `DeleteCustomTimbre` will silently drop `CustomTimbres` restoration. Likewise, shallow-copying `*PartTimbre` or `*TimbreShape` or `*int` fields would alias pointers across undo history snapshots.
   - *Required Stage 2 Decision:* Freeze `Patch` fields (`CustomTimbresChanged`, `BeforeCustomTimbres`, `AfterCustomTimbres`), apply `CustomTimbresChanged` **before** `if p.StructureChanged { return next }` in both `ApplyForward` and `ApplyReverse`, update `cloneScoreShallow`, `Score.Clone`, `Part.Clone`, `partsStructureEqual`, `buildStructuralPatch`, and `buildDiffPatch`, and specify whether `Delta` also carries optional `CustomTimbresChanged`/`CustomTimbres` (or triggers structural reload via existing client cache rules).

2. **`*int` Unset vs. Explicit-Zero Semantics & Asymmetric Shaping Bounds**
   - *Empirical finding:* In `TimbreShape`, `AttackMs` (`1..500`) and `ReleaseMs` (`10..2000`) forbid `0`, whereas `BrightnessPct` (`0..100`), `VibratoDepthCents` (`0..50`), `VibratoRateTenthsHz` (`0..100`), `WarmthPct` (`0..100`), and `VowelMorphPct` (`0..100`) treat `0` as a valid explicit override (e.g., `vibratoDepthCents: 0` disables vibrato on a choir preset that defaults to non-zero vibrato).
   - *Challenge:* Using plain `int` would conflate "unset" with `0` and break explicit zero-vibrato overrides; using `*int` requires careful `Normalize()` / `Equal()` handling so `&TimbreShape{}` (all-nil fields) normalizes to `nil` (avoiding noisy `"shape":{}` diffs and false undo/redo mismatches).
   - *Required Stage 2 Decision:* Freeze `*int` field representation, exact inclusive min/max bounds for all 7 parameters, `TimbreShape.Normalize()` collapsing all-nil shapes to `nil`, and `PartTimbre.Equal()` / `TimbreShape.Equal()` semantics.

3. **Custom Preset ID Grammar, Non-Transitive `BasePresetID`, Upsert & `DeleteCustomTimbre` Detachment Semantics**
   - *Empirical finding:* The charter requires `CustomTimbrePreset.ID` to match `[a-z0-9][a-z0-9-]{0,39}`, non-empty `Name`, valid built-in `BasePresetID`, and `DeleteCustomTimbre` to leave the score valid with zero dangling `custom:<id>` references while `Undo` restores both the deleted preset and referencing parts.
   - *Challenge:* Three edge cases need an explicit contract:
     - (a) Duplicate `CustomTimbrePreset.ID` in a raw `.jiwa.json` passed to `Score.Validate()` must be rejected, while `SaveCustomTimbre` with an existing ID should perform an idempotent upsert (or no-op if unchanged).
     - (b) `BasePresetID` must be strictly a built-in preset ID (rejecting `custom:...`) to prevent cyclic or multi-hop chains.
     - (c) When `DeleteCustomTimbre` deletes `velvet-choir` and a part references `custom:velvet-choir`, should the part be detached to `&PartTimbre{PresetID: deleted.BasePresetID, Shape: mergedOrExisting}` or reset to `nil`? Also, should `DeleteCustomTimbre` for a non-existent ID return `ErrInvalidTarget` (matching `RemovePart`/`RemoveSpan`) or no-op?
   - *Required Stage 2 Decision:* Freeze ID/name validation rules, duplicate-ID rejection in `Validate()`, upsert/no-op behavior in `SaveCustomTimbre`, exact part-detachment rule in `DeleteCustomTimbre`, and missing-ID error code (`ErrInvalidTarget`).

4. **8-Domain DAG Constraint (`score` Cannot Import `playback`) & Single-Source-of-Truth Catalog Design**
   - *Empirical finding:* `pkg/core/purity_test.go:34-43` enforces `score -> {measure, note}` and `playback -> {measure, note, score}`. Thus `pkg/core/score` cannot import `playback.InstrumentKind`. Meanwhile, Epic 2 (`check:playback-plan-timbre-compilation` and `check:musicxml-timbre-roundtrip`) needs every preset's resolved integer shaping defaults, instrument family (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`), and GM MIDI program (`1`, `5`, `20`, `46`, `49`, `53`, `54`, `61`, `69`, `72`, `74`).
   - *Challenge:* Defining an incomplete catalog in Epic 1 would force Epic 2 to duplicate preset tables in `pkg/core/playback` and `pkg/core/musicxml`, risking drift.
   - *Required Stage 2 Decision:* Freeze the canonical `TimbrePresetSpec` / `ResolvedTimbre` struct and catalog table in `pkg/core/score/timbre.go` for all 14 mandatory presets (with sensible musical integer defaults, instrument family string, GM MIDI program, `DefaultTimbrePresetForRole` across all 12 `PartRole`s, and `ResolvePartTimbre(part, customTimbres)` layering: built-in defaults -> custom preset shape -> part-level shape override).

5. **`Score.Validate()` Composition & Zero Regression on Legacy `.jiwa.json` / Corpus / `JW1`**
   - *Empirical finding:* `cmd/jiwa-cli` `validate` calls `score.DecodeJSON` -> `Score.Validate()` (`CompositeSpec` in `pkg/core/score/validate.go`), and `check:corpus-zero-regression` validates `web/public/demos/happy-birthday.jiwa.json` plus 4 corpus `.mxl` files. `Part.Validate()` currently has no access to `Score.CustomTimbres`.
   - *Challenge:* Validating `Part.Timbre` inside `Part.Validate()` alone cannot detect dangling `custom:<id>` references because `Score.CustomTimbres` lives on `Score`. Conversely, validating built-in `presetId` and `TimbreShape` bounds inside `Part.Validate()` AND cross-checking `Score.CustomTimbres` + `custom:<id>` resolution in a score-level `TimbreSpec` (added to `CompositeSpec` in `Score.Validate()`) catches both standalone `Part.Validate()` errors and dangling score-level references cleanly.
   - *Required Stage 2 Decision:* Freeze the validation split between `Part.Validate()` (built-in ID syntax/membership + `TimbreShape` bounds) and score-level `TimbreSpec` (`CustomTimbres` uniqueness/validity + `custom:<id>` reference resolution), and confirm zero changes are required to `JW1` rehearsal links in Epic 1.

6. **CLI Replay / Compile Parity & Purity Gate Verification**
   - *Empirical finding:* `cmd/jiwa-cli/main.go` already routes `replay` through `score.UnmarshalCommand` + `session.Session` (`Dispatch`/`Undo`/`Redo`) and `validate` through `score.DecodeJSON`. No new CLI subcommands are needed for Epic 1, but `cmd/jiwa-cli/main_test.go` needs explicit tests exercising `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, undo/redo, and invalid-timbre rejection through the real CLI binary path.
   - *Required Stage 2 Decision:* Confirm zero CLI flag/subcommand changes are needed and define the exact CLI test matrix in `cmd/jiwa-cli/main_test.go`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Pure-Go Unit, Invariant & Purity Gate (`pkg/core`):** `go test -race -count=1 ./pkg/core/...` passes, covering: all 14 built-in presets, role defaults for all 12 `PartRole`s, `TimbreShape` boundary values (exact min/max accepted, min-1/max+1 rejected, explicit `0` vs `nil` preserved), `SetPartTimbre` / `SaveCustomTimbre` / `DeleteCustomTimbre` apply + undo + redo + pointer-isolation tests, `Score.Validate()` rejecting unknown presets / dangling `custom:<id>` / duplicate custom IDs / custom-on-custom `basePresetId`, JSON round-trip backward compatibility, and `pkg/core/purity_test.go` green with zero `float32`/`float64` in `pkg/core/score`.
2. **Gate 2 — CLI Replay & Validate Parity Gate (`cmd/jiwa-cli`):** `go test -race -count=1 ./cmd/jiwa-cli/...` passes, exercising `replay`, `validate`, and `compile-playback` on `demoAbideWithMe.json` with `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, `undo`, `redo`, and malformed timbre payloads.
3. **Gate 3 — Frozen Goal Oracle Gate (`./scripts/goal-timbre-oracle.sh`):** Running `./scripts/goal-timbre-oracle.sh` turns `check:ast-timbre-schema`, `check:ast-custom-presets`, and `check:preset-catalog-coverage` green while preserving `check:corpus-zero-regression` (`>= 4/12` checks passing, `BIZWF_ORACLE_METRIC >= 33.33`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`core-ast-timbre-schema` — Vertical Epic 1):**
- Canonical `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `TimbrePresetSpec`, and `ResolvedTimbre` types in `pkg/core/score/timbre.go`.
- Optional `Part.Timbre` (`omitempty`) and `Score.CustomTimbres` (`omitempty`) with deep `Clone()`, `Equal()`, and `Validate()`.
- Canonical 14-preset built-in catalog with integer default shaping parameters, instrument-family tags, GM MIDI program metadata, `DefaultTimbrePresetForRole`, and `ResolvePartTimbre`.
- Typed undoable commands `SetPartTimbre`, `SaveCustomTimbre`, and `DeleteCustomTimbre` registered in `UnmarshalCommand`, `Score.Apply`, and `Patch`/`Delta` (`ApplyForward`, `ApplyReverse`, `buildStructuralPatch`, `buildDiffPatch`, `partsStructureEqual`, `cloneScoreShallow`).
- Unit, invariant, purity, and CLI integration tests in `pkg/core/score/timbre_test.go` and `cmd/jiwa-cli/main_test.go`.

**Explicitly Out of Scope (Deferred to Vertical Epics 2–4):**
- Playback plan `PartTimbres` compilation and `TimedEvent.Instrument` override (`pkg/core/playback` — Vertical Epic 2).
- MusicXML `<midi-program>` and `jiwa:timbre:*` `<miscellaneous-field>` import/export round-trip (`pkg/core/musicxml` — Vertical Epic 2).
- `cmd/jiwa-wasm` rebuild, TypeScript contracts (`web/src/contracts`), and Web Audio DSP synthesis (`web/src/playback` — Vertical Epic 3).
- Web Editor Timbre panel, sliders, `localStorage` custom preset persistence, and Playwright E2E tests (`web/src/editor`, `web/e2e` — Vertical Epic 4).
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `score-core` (`pkg/core/score`, `cmd/jiwa-cli/main_test.go`): Canonical timbre AST types, 14-preset built-in catalog & resolution helpers, score-level & part-level validation, undoable `SetPartTimbre` / `SaveCustomTimbre` / `DeleteCustomTimbre` commands with atomic `Patch`/`Delta` support, unit/purity tests, and CLI replay/validate tests.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, go-core-purity-reviewer, audio-dsp-timbre-specialist]`

1. **`symbolic-music-ast-architect`**: Freezes the canonical `PartTimbre`, `TimbreShape`, `CustomTimbrePreset`, and `Score.CustomTimbres` schema, validation split (`Part.Validate` + `TimbreSpec`), `SaveCustomTimbre` upsert and `DeleteCustomTimbre` detachment semantics, and atomic `Patch`/`Delta` undo/redo invariants in `pkg/core/score`.
2. **`go-core-purity-reviewer`**: Audits zero-`float32`/`float64` integer bounds, `*int` pointer deep-copy/aliasing safety across `Clone`/`cloneScoreShallow`/`Patch`, 8-domain DAG compliance (`purity_test.go`), anti-anemic receiver coverage, ISP `<= 4` methods, and zero regression on existing `.jiwa.json` and CLI contracts.
3. **`audio-dsp-timbre-specialist`**: Validates the musical realism and integer parameter defaults of all 14 mandatory built-in presets (`brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`), role-to-default-preset mapping across all 12 `PartRole`s, instrument-family tags, and GM MIDI program metadata so Epic 2 (playback/MusicXML) and Epic 3 (Web Audio DSP) consume `pkg/core/score` as the single source of truth without schema churn.

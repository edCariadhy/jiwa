# 01. Destination Document — `playback-musicxml-timbre`

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, `.bizwf/goals/customizable-playback-timbre/charter.md`, Vertical Epic 2)  
> **Workflow Track:** `--type swe` (two pure-Go core domains: `playback-compiler` in `pkg/core/playback` and `musicxml-codec` in `pkg/core/musicxml`, plus CLI integration tests in `cmd/jiwa-cli/main_test.go`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `customizable-playback-timbre` (`.bizwf/goals/customizable-playback-timbre/charter.md`)
- **Rationale:** Vertical Epic 1 (`core-ast-timbre-schema`) delivered the pure-Go timbre AST, 14-preset built-in catalog, `score.ResolvePartTimbre`, and undoable commands in `pkg/core/score` (`4/12` checks, `33.33%`). Completing the remaining pure-Go backend vertical next — deterministic playback timbre compilation in `pkg/core/playback` and lossless MusicXML timbre round-trip in `pkg/core/musicxml` — turns `check:playback-plan-timbre-compilation` and `check:musicxml-timbre-roundtrip` green (`>= 6/12` checks, `>= 50.00%`) and locks down the compiled `Plan.PartTimbres` wire schema before crossing the WASM/TypeScript boundary in Epic 3.

## Target Paths

- `pkg/core/playback/playback.go`
- `pkg/core/playback/instrument.go`
- `pkg/core/playback/timbre_playback_test.go`
- `pkg/core/musicxml/timbre.go`
- `pkg/core/musicxml/export.go`
- `pkg/core/musicxml/ensemble.go`
- `pkg/core/musicxml/import_types.go`
- `pkg/core/musicxml/import.go`
- `pkg/core/musicxml/timbre_test.go`
- `cmd/jiwa-cli/main_test.go`
- `docs/epics/playback-musicxml-timbre/**`

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently passes **4/12** checks in goal `customizable-playback-timbre` (`BIZWF_ORACLE_METRIC = 33.33%`). While `pkg/core/score` now stores `Part.Timbre`, `Score.CustomTimbres`, and exposes `score.ResolvePartTimbre`, neither downstream pure-Go compiler consumes it:
- **Playback Compiler (`pkg/core/playback/playback.go`, `instrument.go`):** `Plan` has no `PartTimbres` field, and `newPartSoundProfile(p score.Part)` resolves `TimedEvent.Instrument` exclusively from `instrumentForRole(p.Role)`, ignoring `Part.Timbre` and `Score.CustomTimbres`.
- **MusicXML Export (`pkg/core/musicxml/export.go`, `ensemble.go`):** `partInstrumentExporter.writePartInstruments` emits `<score-instrument>` and `<midi-instrument><midi-program>` strictly from `p.Role` rather than the part's resolved timbre preset, and `exportMusicXML` emits no `jiwa:timbre:*` `<identification><miscellaneous>` fields, losing `Part.Timbre` (including `custom:<id>` and `TimbreShape`) and `Score.CustomTimbres` on export.
- **MusicXML Import (`pkg/core/musicxml/import_types.go`, `import.go`):** `xmlIdentification` does not decode `<miscellaneous><miscellaneous-field>`, so `jiwa:timbre:*` metadata is dropped, and external `<midi-instrument><midi-program>` values (e.g., `74` Flute, `5` Electric Piano, `46` Pizzicato Strings, `54` Choir Ooh) are never mapped to `Part.Timbre`.

### Target Outcome & Measurable Exit Criteria
Deliver **deterministic playback timbre compilation** (`pkg/core/playback`) and **lossless MusicXML timbre export/import** (`pkg/core/musicxml`) with CLI integration tests — advancing `customizable-playback-timbre` from **4/12 (`33.33%`)** to **>= 6/12 (`>= 50.00%`)** while keeping all existing tests and corpus scores green.

- **Measurable Exit Criteria:**
  1. **Deterministic Playback Timbre Compilation (`pkg/core/playback`):**
     - `Plan` exposes `PartTimbres []PartTimbrePlan` (`json:"partTimbres,omitempty"`) in deterministic `s.Parts` order, resolved via `score.ResolvePartTimbre(p, s.CustomTimbres)` for every part, carrying `partId`, `presetId`, `basePresetId`, `instrument`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, and `vowelMorphPct`.
     - `TimedEvent.Instrument` reflects the part's resolved timbre `InstrumentFamily` (e.g., `flute` -> `woodwind`, `pizzicato-strings` -> `strings`), while preserving `p.Transpose.Semitones()` sounding pitch calculation unchanged.
     - `compile-playback --no-humanize` produces byte-identical JSON across repeated runs.
  2. **Lossless MusicXML Export (`pkg/core/musicxml`):**
     - Emits standard `<score-instrument>` and `<midi-instrument><midi-program>` matching each part's resolved timbre preset (`MIDIProgram` from `score.ResolvePartTimbre`, e.g., `74` for `flute`, `54` for `choir-ooh`, `46` for `pizzicato-strings`, `5` for `electric-piano`).
     - Emits `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:...">` preserving `Score.CustomTimbres` and each part's exact `Part.Timbre` (`presetId` including `custom:<id>` and sparse integer `TimbreShape`) without duplicating `<identification>` when `Composer` is present or omitting it when `Composer` is empty.
  3. **MusicXML Import & External MIDI Program Mapping (`pkg/core/musicxml`):**
     - Restores `Score.CustomTimbres` and per-part `Part.Timbre` from `jiwa:timbre:*` `<miscellaneous-field>` tags with zero `WarnUnsupportedElement` warnings.
     - For external MusicXML parts without `jiwa:timbre:*`, maps `<midi-instrument><midi-program>` (including `74 -> flute`, `5 -> electric-piano`, `46 -> pizzicato-strings`, `54 -> choir-ooh`, and remaining canonical GM programs) to `Part.Timbre` without regressing `partRoleClassifier` or any corpus `.mxl` fixture.
  4. **Verification Gates:**
     - `go test -race -count=1 ./...` passes, including `pkg/core/purity_test.go` (zero `float32`/`float64` in `pkg/core/musicxml`, pure stdlib Go in `pkg/core/**`), new `pkg/core/playback/timbre_playback_test.go`, `pkg/core/musicxml/timbre_test.go`, and `cmd/jiwa-cli/main_test.go` tests.
     - `./scripts/goal-timbre-oracle.sh` passes `check:playback-plan-timbre-compilation` and `check:musicxml-timbre-roundtrip` alongside all 4 previously passing checks (`>= 6/12` checks, `BIZWF_ORACLE_METRIC >= 50.00`).

### Core Architectural Invariants (Non-Negotiable)
1. **Pure Stdlib Go & Zero Floats in `musicxml` (`AGENTS.md`, `pkg/core/purity_test.go`, `docs/ontology.cue`):** Zero `float32`/`float64` anywhere in non-test `pkg/core/musicxml/*.go` (and `pkg/core/score/*.go`). All timbre shaping fields in `Plan.PartTimbres` are exact `int`s. Respect the 8-domain acyclic DAG (`playback -> {measure, note, score}`, `musicxml -> {measure, note, score}`).
2. **Single Source of Truth in `pkg/core/score`:** Never duplicate the 14-preset catalog or default shaping tables in `pkg/core/playback` or `pkg/core/musicxml`; consume `score.ResolvePartTimbre`, `score.LookupBuiltinTimbre`, and `score.BuiltinTimbrePresets` directly.
3. **Notation-Agnostic AST & Zero Corpus Regression:** All 4 corpus `.mxl` scores (`bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `weber-concertino-clarinet.mxl`, `joplin-maple-leaf-rag.mxl`) and `happy-birthday.jiwa.json` must continue to import, validate, and compile playback cleanly.
4. **Protected Paths Untouched:** Never modify `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires production Go implementation in `pkg/core/playback` and `pkg/core/musicxml` plus CLI integration tests in `cmd/jiwa-cli/main_test.go`.
- **`fe_needed: false`**: Vertical Epic 2 is strictly pure-Go backend + CLI verification; WASM rebuild, TypeScript contracts, Web Audio DSP, and Web Editor UI are scoped to Vertical Epics 3 and 4.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Both `playback.Compile` and `musicxml` export/import are pure, stateless transformations with no lifecycles or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `pkg/core/score/timbre_catalog.go`, `pkg/core/playback/{playback,instrument}.go`, `pkg/core/musicxml/{export,ensemble,import_types,import}.go`, and `scripts/goal-timbre-oracle.sh` surfaced **five concrete technical traps** that Stage 2 must freeze before implementation:

1. **`Plan.PartTimbres` Wire Shape & Deterministic Ordering (`pkg/core/playback`)**
   - *Empirical finding:* `Plan` currently serializes `Events`, `PlayheadSpans`, and `MeasureSpans` as deterministic slices. `scripts/goal-timbre-oracle.sh` (`find_part_timbre_entry`) accepts either a slice of objects with `partId` or a map keyed by `partId`, and `check:playback-plan-timbre-compilation` asserts byte-identical `compile-playback --no-humanize` output.
   - *Challenge:* Using a deterministic `[]PartTimbrePlan` slice ordered by `s.Parts` avoids map-iteration hazards and matches `Plan`'s existing slice conventions, while ensuring every part in `s.Parts` has an entry even if `Part.Timbre == nil` (resolved to its role default via `score.ResolvePartTimbre`).
   - *Required Stage 2 Decision:* Freeze the exact `PartTimbrePlan` JSON field names (`partId`, `presetId`, `basePresetId`, `instrument`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`), error propagation if `score.ResolvePartTimbre` fails, and `newPartSoundProfile(p, customTimbres)` wiring so `TimedEvent.Instrument` uses `InstrumentKind(resolved.InstrumentFamily)` while keeping `p.Transpose.Semitones()` untouched.

2. **MusicXML `<identification>` Composition & `P1..Pn` Part-ID Binding (`pkg/core/musicxml/export.go`)**
   - *Empirical finding:* `exportMusicXML` (`export.go:79-83`) currently emits `<identification>` only when `s.Metadata.Composer != ""`. Meanwhile, parts are exported with sequential XML IDs `P1`, `P2`, ... (`export.go:88`), whereas `importMusicXML` mints fresh internal `PartID`s via `s.MintID(score.PrefixPart)`.
   - *Challenge:* Keying `jiwa:timbre:*` fields by internal `p.PartID` would break on re-import because `importMusicXML` mints new `PartID`s. Additionally, emitting `<identification>` in two separate `if` blocks would produce invalid MusicXML with duplicate `<identification>` elements when both `Composer` and timbre metadata exist.
   - *Required Stage 2 Decision:* Freeze a single unified `<identification>` writer that emits `<creator type="composer">` (when present) and `<miscellaneous><miscellaneous-field name="jiwa:timbre:...">` (when any custom timbre or explicit `Part.Timbre` exists), keying per-part timbre fields by XML `score-part id` (`P1`, `P2`, ...) and encoding `Score.CustomTimbres` + `Part.Timbre` in a deterministic, zero-float, XML-escaped format (e.g., compact JSON or deterministic key-value encoding).

3. **Precedence Between `jiwa:timbre:*` Metadata and `<midi-program>` Heuristic on Import (`pkg/core/musicxml/import.go`)**
   - *Empirical finding:* `xmlScorePart` already decodes `MidiInstruments []xmlMidiInstrument` (`import_types.go:40, 50-54`), and `partRoleClassifier` (`ensemble.go:77-92`) uses `matchTier3MIDI` as a fallback for `PartRole`.
   - *Challenge:* On re-import of a `jiwa`-exported file, both `jiwa:timbre:*` and `<midi-program>` are present; `jiwa:timbre:*` must win so exact `custom:<id>`, `felt-piano` vs `grand-piano` (both MIDI program `1`), `choir-aah`/`choir-eeh`/`choir-hum` (all MIDI program `53`), and sparse `TimbreShape` round-trip losslessly. On external MusicXML import (no `jiwa:timbre:*`), mapping `<midi-program>` to `Part.Timbre` must not break `partRoleClassifier` or fail `s.Validate()` on corpus `.mxl` files with unmapped or `0` MIDI programs.
   - *Required Stage 2 Decision:* Freeze the exact precedence rule (`jiwa:timbre:*` > `<midi-program>` lookup > `nil` role default), the exact GM `<midi-program>` -> `score.TimbrePresetID` table (ensuring `74 -> flute`, `5 -> electric-piano`, `46 -> pizzicato-strings`, `54 -> choir-ooh`, plus canonical mappings for the remaining built-in presets), and graceful fallback (never failing import on malformed `jiwa:timbre:*` or unknown `<midi-program>`).

4. **`CustomTimbres` Round-Trip Validation Ordering (`pkg/core/musicxml/import.go`)**
   - *Empirical finding:* `importMusicXML` calls `s.Validate()` at the end of import (`import.go:96`). `Score.Validate()` rejects any `Part.Timbre` referencing `custom:<id>` if `s.CustomTimbres` does not contain `id`.
   - *Challenge:* If `s.CustomTimbres` is populated after or without validating against imported `Part.Timbre` references (or if a malformed external file has a `jiwa:timbre:part:P1` referencing a missing custom preset), `s.Validate()` would fail the entire import.
   - *Required Stage 2 Decision:* Populate and validate `s.CustomTimbres` from `<identification><miscellaneous>` before attaching per-part `jiwa:timbre:part:<xmlPartID>` entries, and guard per-part attachment so invalid/dangling metadata safely falls back to `<midi-program>` or `nil` rather than breaking import.

5. **`partInstrumentExporter` Preservation of Existing `<score-instrument>` / `<midi-instrument>` Contract (`pkg/core/musicxml/ensemble.go`)**
   - *Empirical finding:* Existing `pkg/core/musicxml/ensemble_test.go` tests `<score-instrument>` and `<midi-instrument><midi-program>` output for ensemble roles.
   - *Challenge:* Updating `writePartInstruments` to derive `<midi-program>` (and `<instrument-name>`) from `score.ResolvePartTimbre(p, s.CustomTimbres)` must preserve existing role-default MIDI programs when `p.Timbre == nil` so zero existing `ensemble_test.go` assertions regress.
   - *Required Stage 2 Decision:* Audit `partInstrumentExporter` against `score.DefaultTimbrePresetForRole` + `score.BuiltinTimbrePresets` MIDI programs and freeze exact `<score-instrument>` / `<midi-instrument>` output for both `p.Timbre == nil` and explicit `p.Timbre != nil`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Pure-Go Unit, Invariant & Purity Gate (`pkg/core`):** `go test -race -count=1 ./pkg/core/...` passes, including `pkg/core/purity_test.go` (zero `float32`/`float64` in `pkg/core/musicxml`), `pkg/core/playback/timbre_playback_test.go` (all 14 presets, custom presets + shape overrides, `TimedEvent.Instrument` family override, transposition preservation, byte-identical determinism), and `pkg/core/musicxml/timbre_test.go` (MIDI program emission, lossless `custom:<id>` + `TimbreShape` round-trip with zero `WarnUnsupportedElement`, external `<midi-program>` mapping, corpus zero regression).
2. **Gate 2 — CLI Parity Gate (`cmd/jiwa-cli`):** `go test -race -count=1 ./cmd/jiwa-cli/...` passes, exercising `compile-playback --no-humanize`, `export-xml`, and `import-xml` with custom and built-in timbres.
3. **Gate 3 — Frozen Goal Oracle Gate (`./scripts/goal-timbre-oracle.sh`):** Passes `check:playback-plan-timbre-compilation` and `check:musicxml-timbre-roundtrip` alongside all 4 previously passing checks (`>= 6/12` checks, `BIZWF_ORACLE_METRIC >= 50.00`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`playback-musicxml-timbre` — Vertical Epic 2):**
- `Plan.PartTimbres` (`[]PartTimbrePlan`) compilation via `score.ResolvePartTimbre` and `TimedEvent.Instrument` family resolution in `pkg/core/playback`.
- MusicXML export of resolved `<score-instrument>` / `<midi-instrument><midi-program>` and `jiwa:timbre:*` `<identification><miscellaneous>` fields in `pkg/core/musicxml`.
- MusicXML import of `jiwa:timbre:*` metadata (with zero `WarnUnsupportedElement`) and external `<midi-program>` -> built-in preset mapping in `pkg/core/musicxml`.
- Unit, purity, round-trip, and CLI integration tests in `pkg/core/playback/timbre_playback_test.go`, `pkg/core/musicxml/timbre_test.go`, and `cmd/jiwa-cli/main_test.go`.

**Explicitly Out of Scope (Deferred to Vertical Epics 3–4):**
- `cmd/jiwa-wasm` rebuild, TypeScript contracts (`web/src/contracts`), and Web Audio DSP synthesis (`web/src/playback` — Vertical Epic 3).
- Web Editor Timbre panel, sliders, `localStorage` custom preset persistence, and Playwright E2E tests (`web/src/editor`, `web/e2e` — Vertical Epic 4).
- Any edits to `pkg/core/score` (already frozen in Epic 1), `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `playback-compiler` (`pkg/core/playback`, `cmd/jiwa-cli/main_test.go`): `PartTimbrePlan` + `Plan.PartTimbres`, `newPartSoundProfile` timbre family wiring, deterministic compilation tests, and CLI `compile-playback` tests.
2. `musicxml-codec` (`pkg/core/musicxml`, `cmd/jiwa-cli/main_test.go`): `timbre.go` (`jiwa:timbre:*` codec + GM `<midi-program>` mapper), `<identification><miscellaneous>` export/import, `partInstrumentExporter` timbre-aware MIDI program emission, round-trip & external import tests, and CLI `export-xml`/`import-xml` tests.

---

## Nominated Research Council Experts

`nominated_personas: [playback-compiler-architect, musicxml-interop-specialist, go-core-purity-reviewer]`

1. **`playback-compiler-architect`**: Freezes the `Plan.PartTimbres` (`PartTimbrePlan`) wire contract, `score.ResolvePartTimbre` integration in `pkg/core/playback`, `TimedEvent.Instrument` family resolution vs. `PartTransposition` preservation, and byte-identical `--no-humanize` determinism.
2. **`musicxml-interop-specialist`**: Freezes the `<identification><miscellaneous>` `jiwa:timbre:*` serialization schema (keyed by XML `score-part id`), `<score-instrument>` / `<midi-instrument><midi-program>` export compatibility with existing `ensemble_test.go`, external `<midi-program>` -> built-in preset mapping table, and zero-`WarnUnsupportedElement` / zero-corpus-regression import precedence.
3. **`go-core-purity-reviewer`**: Audits zero-`float32`/`float64` compliance in `pkg/core/musicxml`, pure stdlib Go and 8-domain DAG compliance (`purity_test.go`), exact integer shaping propagation in `Plan.PartTimbres`, and strict Charter Path Guardrail adherence.

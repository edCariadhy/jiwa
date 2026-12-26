# 01. Destination Document — `ensemble-instruments-transposition`

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, `.bizwf/goals/corpus-mxl-ensemble-support/charter.md`, Final Vertical Slice 6)  
> **Workflow Track:** `--type swe` (multi-domain vertical slice: `score-core`, `musicxml-playback`, `engraver-mei-playback`, `web-editor-ensemble`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

---

## Essential Problem & Outcome

### The Problem
`jiwa` now passes **16/16 corpus scores** and **7/8 full-stack feature pillars** (`BIZWF_ORACLE_METRIC = 95.83`), leaving **`pillar:ensemble-instruments-transposition`** as the sole remaining failing check in goal `corpus-mxl-ensemble-support`. Today:
- **`pkg/core/score/score.go`** defines only **6** `PartRole` constants (`soprano`, `alto`, `tenor`, `bass`, `piano`, `melody` — oracle requires `>= 9`) and **3** `EnsemblePreset` values (`satb-choir`, `satb-piano`, `single-melody`), with **no** `Part.Transpose` metadata and **no** typed commands to change a part's instrument/role or written-vs-sounding transposition.
- **`pkg/core/playback/playback.go`** defines only **2** `InstrumentKind` constants (`vocal`, `piano` — oracle requires `>= 4`), mapping every non-piano part (violins, violas, cellos, clarinets, horns, organ) to `InstrumentVocal`.
- **`pkg/core/musicxml/import.go`** only infers `soprano|alto|tenor|bass|piano` from `part-name`/`part-abbreviation` (ignoring `<instrument-name>` and `<midi-program>`), so every chamber, string, wind, brass, and organ part collapses to `RoleMelody`. Worse, when importing a transposing part such as `weber-concertino-clarinet.mxl` (Part P1 `Bb Clarinet`: written key `-1` / F major, `<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>`; Part P2 `Piano`: concert key `-3` / Eb major), `import.go` sets `Score.MeasureMap[0].KeySignature` from P1's written key (`-1`), bakes `-2` semitones into P1's pitches, discards `<transpose>`, emits `WarnTranspositionApplied`, and exports both parts in `-1` without `<transpose>`.
- **`web/src/playback/**`** (`planValidation.ts`, `mixAndStage.ts`, `audioCatalog.ts`, `partMixBus.ts`, `synthFallbackVoice.ts`, `hybridVoiceRenderer.ts`, `auditionVoice.ts`) hardcodes `"vocal" | "piano"` and the 6-role `PlaybackPartRole` map — `planValidation.ts` throws `ErrInvalidPlaybackPlan` for any new `InstrumentKind`.
- **`web/src/engraver/core/meiSerializer.ts`** lacks per-staff transposition (`trans.diat`, `trans.semi`, per-staff written `keysig`) and chamber/string `<staffGrp>` bracketing, and **`web/src/editor/`** lacks chamber ensemble presets (e.g., String Quartet, Clarinet + Piano) and part instrument/transposition controls.

### Target Outcome & Exit Criterion
Deliver **expanded ensemble `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), lossless part transposition preservation, delegated Verovio MEI transposing-staff engraving, multi-instrument Web Audio playback, and Web UI ensemble/instrument/transposition controls** end-to-end — advancing `corpus-mxl-ensemble-support` from **95.83** (`16/16` scores, `7/8` pillars) to **100.0** (`16/16` scores, `8/8` pillars, `threshold_ok=True`).

- **Measurable Exit Criterion:**
  1. **Pure-Go AST, Presets & Typed Undoable Commands (`pkg/core/score`):**
     - `pkg/core/score/score.go` defines **`>= 9`** canonical `Role[A-Z]\w* PartRole =` constants (retaining `RoleSoprano`, `RoleAlto`, `RoleTenor`, `RoleBass`, `RolePiano`, `RoleMelody` and adding chamber/ensemble roles covering the corpus: e.g., `RoleViolin`, `RoleViola`, `RoleCello`, `RoleClarinet`, `RoleHorn`, `RoleOrgan`), keeping `IsVocal()` true strictly for SATB vocal roles so `pkg/core/lint` (`ChoralLinter`) stays unaffected.
     - `Part` supports optional `Transpose *PartTransposition` (`Diatonic`, `Chromatic`, `OctaveChange`) with `omitempty` JSON backward compatibility, `Part.Clone()` / `Part.Validate()` bounds, and lossless backward-compatible `JW1` round-trip.
     - `ScoreFactory` / `NewPreset` adds ensemble preset(s) (including `PresetStringQuartet` and e.g. `PresetClarinetPiano`), and validated undoable typed commands (`SetPartInstrumentCommand` / `SetPartRoleCommand`, `SetPartTranspositionCommand` — matching `Ensemble|Instrument|Transpose` in `pkg/core/score/command*.go`) are registered in `UnmarshalCommand` with atomic `Patch` undo/redo and `go test -race -count=1 ./...` + `purity_test.go` green.
  2. **Lossless MusicXML Role/Transposition Round-Trip & Multi-Instrument Sounding Playback (`pkg/core/musicxml`, `pkg/core/playback`, `cmd/jiwa-cli`):**
     - `pkg/core/musicxml` infers expanded ensemble `PartRole`s (strings, clarinet, horn, organ, vocal, piano) using multi-signal metadata (`part-name`, `part-abbreviation`, `instrument-name`, `midi-program`, staff count) and losslessly imports and exports `<transpose>` (`<diatonic>`, `<chromatic>`, `<octave-change>`) and per-part written vs. concert `<key>` across all 16 corpus scores (`weber-concertino-clarinet`, `mozart-k155-mvt1`, `corelli-op3no1-grave`, `bach-bwv1.6`, etc.) with zero disallowed warnings.
     - `pkg/core/playback/playback.go` defines **`>= 4`** canonical `Instrument[A-Z]\w* InstrumentKind =` constants (e.g., `InstrumentVocal`, `InstrumentPiano`, `InstrumentStrings`, `InstrumentWoodwind`, `InstrumentBrass`, `InstrumentOrgan`), deterministically maps every `PartRole` to its `InstrumentKind`, and compiles exact sounding `MIDIPitch` (clamped to `[21..108]`) for transposed parts with `go test -race -count=1 ./...` and `purity_test.go` green.
  3. **Contracts, Multi-Instrument Web Playback & Delegated Verovio MEI 5.0 Engraving (`web/src/contracts`, `web/src/playback`, `web/src/engraver`):**
     - `web/src/contracts` mirrors all new `PartRole`, `EnsemblePreset`, `PartTranspositionDTO`, `InstrumentKind`, and typed command DTOs.
     - `web/src/playback` (`planValidation.ts`, `mixAndStage.ts`, `ports.ts`, `audioCatalog.ts`, `partMixBus.ts`, `synthFallbackVoice.ts`, `hybridVoiceRenderer.ts`, `auditionVoice.ts`) accepts and renders all new `InstrumentKind` and `PartRole` values with zero `ErrInvalidPlaybackPlan` errors and zero new binary audio sample bloat.
     - `web/src/engraver/core/meiSerializer.ts` emits valid Verovio MEI 5.0 transposing `<staffDef>` attributes (`trans.diat`, `trans.semi`, written `keysig`) and chamber/string `<staffGrp>` brackets while maintaining **100% 1:1 AST `eventId` hit-map bijection** (`HitMapCoverageSpec` green).
  4. **WASM Bridge, Web Editor & Live Verification (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/src/main.ts`, `web/e2e`):**
     - `cmd/jiwa-wasm` rebuilds cleanly (`gzip -9 jiwa-core.wasm < 2.5 MB`, cache-busted `?v=<sha256>`) with CLI/WASM parity.
     - `web/src/editor` exposes new ensemble presets (`New: String Quartet`, etc.) and part instrument/transposition controls via Command Palette and on-canvas part inspector without renaming existing preset labels (`New: Single Melody`, `New: SATB Choir`, `New: SATB + Piano`).
     - TypeScript typecheck, Vitest, Playwright E2E tests (exercising real user flows for ensemble presets, part instrument/transposition changes, undo/redo, and rendered SVG verification), `./scripts/goal-corpus-oracle.sh` (`scores=16/16`, `pillars=8/8`, `threshold_ok=True`, `BIZWF_ORACLE_METRIC=100.0`), and `./scripts/goal-verify.sh` on live GitHub Pages pass with zero console, page, or HTTP `>= 400` errors.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Option B & Ontology Purity (`docs/ontology.cue` — Protected, Do Not Modify):** `pkg/core/**` remains 100% Go stdlib-only (`INV-CORE-PURE`, `INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`) with exact rational beat arithmetic (`measure.Fraction` — zero `float64` in `measure`, `note`, `score`, `lint`, `dsl`, or `musicxml`) and `purity_test.go` passing.
2. **Delegated Engraving Only:** Western staff engraving remains strictly behind `EngraverPort` (Verovio WASM via MEI 5.0). Never build custom clef, key-signature, or staff-bracket SVG geometry in the editor.
3. **Notation-Agnostic AST & Stable IDs:** Part instrument role and written-to-sounding transposition live on canonical `Part` metadata keyed by stable `partId`, keeping `Voice`/`Event` purely notation-agnostic so alternative renderers (*notasi angka*) layer cleanly without AST changes.
4. **Charter Path Guardrails (Hard Proof Gate):**
   - **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
   - **Forbidden Paths:** `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
   - **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
5. **Cache-Busted WASM Assets (`AGENTS.md`):** Rebuilt `jiwa-core.wasm` and `wasm_exec.js` retain build-time `?v=<sha256>` cache-busting query parameters.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires full-stack production changes across Go core (`score`, `musicxml`, `playback`), CLI/WASM, TypeScript contracts, Verovio MEI 5.0 engraver, Web Audio playback validation/synthesis/mixing, and Web UI editor.
- **`fe_needed: true`**: Requires DTO/command contract expansion, Verovio MEI transposing `<staffDef>` and `<staffGrp>` serialization, Web Audio `InstrumentKind` validation/routing/timbres, Web UI ensemble presets + part instrument/transposition controls, and Playwright E2E coverage.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Part roles, instrument kinds, ensemble presets, and part transposition are declarative metadata mutated by atomic undoable commands, introducing no new UI postures, multi-stage lifecycles, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code empirical audit of all 16 scores in `testdata/corpus/**` plus `pkg/core/**` and `web/src/**` uncovered **seven concrete technical traps** that Stage 2 must resolve before implementation:

1. **Written-Pitch vs. Concert-Pitch AST & Key-Signature Skew in `weber-concertino-clarinet.mxl`**
   - *Empirical finding:* In `weber-concertino-clarinet.mxl`, Part P1 (`Bb Clarinet`) has `<key><fifths>-1</fifths><mode>major</mode></key>` (F major, written) and `<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>` (sounds a M2 lower = Eb major), while Part P2 (`Piano`) has `<key><fifths>-3</fifths><mode>major</mode></key>` (Eb major, concert) and no `<transpose>`.
   - *Challenge:* Today `pkg/core/musicxml/import.go` writes P1's written key (`-1`) into `Score.MeasureMap[0].KeySignature`, bakes `-2` semitones into P1's pitches (`import_measure.go:311`), drops `<transpose>`, emits `WarnTranspositionApplied`, and exports both parts in `-1` without `<transpose>`. Meanwhile `pkg/core/musicxml/codec_test.go:107-128` explicitly tests the legacy baking behavior. Storing **written pitches** on `Event` + `Part.Transpose` + **concert `MeasureMap.KeySignature`** matches MusicXML and MEI 5.0 semantics cleanly, but requires: (a) deriving concert `MeasureMap.KeySignature` on import from non-transposing parts (or adjusting written fifths by the transposition's fifths delta), (b) emitting per-part written `<key>` + `<transpose>` on MusicXML export, (c) applying `Part.Transpose.Semitones()` in `pkg/core/playback` (clamped to `[21..108]`), and (d) updating `codec_test.go` to verify preserved `Part.Transpose` and sounding MIDI playback instead of pitch-baking.
   - *Required Stage 2 Decision:* Freeze the canonical pitch/key convention (written-pitch AST + `Part.Transpose` + concert `MeasureMap.KeySignature`), concert-vs-written key-fifths math (including enharmonic wrap bounds `[-7..+7]`), `WarnTranspositionApplied` disposition, and MIDI `[21..108]` clamping behavior.

2. **Canonical `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`) Taxonomy & Multi-Signal MusicXML Role Inference**
   - *Empirical finding:* Across the 16 corpus scores, parts span:
     - **Strings:** `Violin I`/`1st Violin`/`Violino I.` (MIDI 41/49), `Viola`/`Vla.` (MIDI 42, alto clef `C/3`), `Cello`/`Violoncello`/`Vc.` (MIDI 43), `Violone e Organo` (`corelli-op3no1-grave`, 1 staff, bass clef `F/4`).
     - **Woodwinds:** `Bb Clarinet` (`weber-concertino-clarinet`, MIDI 72).
     - **Brass:** `Horn 2`/`Hn 2` (`bach-bwv1.6` P1).
     - **Keyboard/Vocal:** `Piano`/`Pno.` (MIDI 1, 2 staves), `Soprano`/`Alto`/`Tenor`/`Bass`, `Canto`/`Quinto`/`Basso` (`monteverdi-madrigal-3-1`), unnamed vocal parts with MIDI 53 (`Choir Aahs` in `handel-lascia-chio-pianga` and `schumann-dichterliebe-no2`).
   - *Challenge:* `inferPartRole(name, abbr)` ignores `<instrument-name>` and `<midi-program>`, so every chamber/wind/brass/organ part collapses to `RoleMelody`. Also `Part.Validate()` (`pkg/core/score/part.go:296`) and `web/src/engraver/core/validate.ts:273` require `len(Staves) == 2` for `RolePiano`; any `RoleOrgan` must allow 1..2 staves so `corelli-op3no1-grave` (`Violone e Organo`, 1 staff) validates cleanly.
   - *Required Stage 2 Decision:* Freeze the exact `>= 9` `PartRole` constants in `pkg/core/score/score.go`, the exact `>= 4` `InstrumentKind` constants in `pkg/core/playback/playback.go`, deterministic `PartRole -> InstrumentKind` mapping, and multi-signal MusicXML role inference priority (`part-name`/`part-abbreviation` -> `instrument-name` -> `midi-program` -> clef/staff-count fallback).

3. **`Part.Transpose` Validation, `JW1` Backward Compatibility & `ChoralLinter` Isolation**
   - *Empirical finding:* `pkg/core/score/jw1.go:147` strictly checks `if len(cols) != 5` on `P\t<role>\t<name>\t<shortName>\t<clefs>`. Any new `Part.Transpose` serialization must keep existing 5-column `JW1` rehearsal links 100% readable, and JSON must use `omitempty` so existing `.jiwa.json` fixtures remain byte-compatible. `PartRole.IsVocal()` already restricts `ChoralLinter` to `soprano|alto|tenor|bass`.
   - *Required Stage 2 Decision:* Freeze `PartTransposition` struct fields and validation bounds (`Diatonic`, `Chromatic`, `OctaveChange`; rejecting zero-struct vs normalizing nil), `JW1` encoding (e.g., optional 6th column `tr=dia:chr:oct` on `P\t` lines while accepting 5-column legacy lines), and confirm zero `ChoralLinter` regressions on instrumental scores.

4. **Hardcoded `"vocal" | "piano"` Exhaustiveness Across 7 Files in `web/src/playback/**`**
   - *Empirical finding:* Seven TypeScript files assume only 2 instruments (`"vocal" | "piano"`) and 6 `PlaybackPartRole` values:
     - `planValidation.ts:191` rejects any `ev.instrument` other than `"vocal"` or `"piano"` with `ErrInvalidPlaybackPlan`.
     - `mixAndStage.ts` defines exhaustive `Record<PlaybackPartRole, ...>` tables for `DEFAULT_STAGE_COORDS` and `FORMANT_SPECS` and checks `=== "vocal"` / `=== "piano"` for mix send gains.
     - `audioCatalog.ts`, `partMixBus.ts`, `synthFallbackVoice.ts`, `hybridVoiceRenderer.ts`, and `auditionVoice.ts` branch strictly on `"vocal"` vs `"piano"`.
   - *Challenge:* Expanding `InstrumentKind` in Go without updating all 7 files will crash Web Audio playback on every chamber/wind/brass/organ score. Meanwhile, bundling new multi-megabyte MP3/WAV sample banks would bloat the app and is unnecessary.
   - *Required Stage 2 Decision:* Freeze the Web Audio playback contract for all `>= 4` `InstrumentKind` and `>= 9` `PartRole` values: update `planValidation.ts` allowlist, extend `DEFAULT_STAGE_COORDS`/`FORMANT_SPECS` (and chamber seating defaults), route new instruments cleanly through `PartMixBus`, give `SynthFallbackVoiceAdapter` distinct lightweight oscillator/envelope/filter timbres per `InstrumentKind` (strings, woodwind, brass, organ, vocal, piano), and define clean `HybridSampleVoiceAdapter` routing (reusing existing decoded zones or delegating non-sampled instruments to synth synthesis without throwing).

5. **Verovio MEI 5.0 Transposing `<staffDef>`, Mid-Score Key Changes & `<staffGrp>` Bracketing**
   - *Empirical finding:* `web/src/engraver/core/meiSerializer.ts` currently brackets contiguous `VOCAL_ROLES`, braces `piano`, and emits `keysig` only on `<scoreDef>`. It emits no `trans.diat`/`trans.semi` or per-staff `keysig` on `<staffDef>`.
   - *Challenge:* When a score mixes concert-pitch parts (Piano in Eb major, `3f`) and transposing parts (Bb Clarinet in F major, `1f`, `trans.diat="-1" trans.semi="-2"`), Verovio MEI 5.0 must render the clarinet's written key signature on its staff while keeping Piano in concert key — including across mid-score `<scoreDef>` key changes — and preserve **100% 1:1 `HitMapCoverageSpec` bijection** for every `eventId`.
   - *Required Stage 2 Decision:* Freeze MEI 5.0 `<staffDef>` transposition attributes (`trans.diat`, `trans.semi`, per-staff written `keysig`), mid-score key-change handling for mixed transposing/concert scores, and `<staffGrp>` family grouping (vocal bracket, 2-staff keyboard brace, contiguous string/chamber bracket), verified against Verovio WASM on `weber-concertino-clarinet`, `mozart-k155-mvt1`, and `corelli-op3no1-grave`.

6. **Typed Part Instrument/Transposition Commands, Ensemble Presets & Live Oracle Selector Safety**
   - *Empirical finding:* `pkg/core/score/command_v2.go` already has `InitEnsemblePresetCommand`, `AddPartCommand`, `RemovePartCommand`, and `SetStaffClefCommand`, but no commands to mutate a part's instrument/role or transposition. In `web/src/editor/`, `scripts/goal-corpus-oracle.sh` (`pillar:mxl-web`) relies on clicking `"jiwa ▾"` -> `"New: Single Melody"`, and `keyIntentPolicy.ts` has most single-key Arrange shortcuts already occupied.
   - *Challenge:* Renaming or reordering existing preset buttons would break `pillar:mxl-web` on live GitHub Pages. Conversely, adding new presets (`New: String Quartet`, `New: Clarinet + Piano`) alongside existing presets and exposing part role/instrument + transposition selectors in the Command Palette and on-canvas part/staff inspector (`onCanvasTokenView.ts`, where `clefSelect` already lives) keeps UX discoverable and collision-free.
   - *Required Stage 2 Decision:* Freeze typed Go commands (`SetPartInstrumentCommand` / `SetPartRoleCommand`, `SetPartTranspositionCommand` — matching `Ensemble|Instrument|Transpose` in `pkg/core/score/command*.go`), new `EnsemblePreset` definitions (`PresetStringQuartet`, optionally `PresetClarinetPiano`), and Web UI controls (preset menu, EmptyPresetPicker, Command Palette, on-canvas part inspector) while keeping all existing preset labels and `KeyIntentPolicy` bindings intact.

7. **WASM Payload Budget (`< 2.5 MB` gzipped) & Cache-Busted Deployment Integrity**
   - *Empirical finding:* `pillar:mxl-web` and `./scripts/goal-verify.sh` test live GitHub Pages (`https://edcariadhy.github.io/jiwa/`) and Gate #2 enforces `gzip -9 jiwa-core.wasm < 2.5 MB`.
   - *Required Stage 2 Decision:* Confirm rebuilt `jiwa-core.wasm` stays well under `2.5 MB` gzipped, retains `?v=<sha256>` cache-busting, and preserves CLI/WASM command parity for all new presets and part commands.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Corpus 16-Score Role, Transposition & Sounding-Playback Gate (Go CLI):** Run `import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores and assert: **16/16 scores passing Part A**; `weber-concertino-clarinet` preserves `RoleClarinet` + `Transpose(-1, -2, 0)` + concert key `-3` on `MeasureMap` + sounding MIDI (`written - 2`) in playback + lossless `<transpose>` & written `<key>` on export/re-import; `mozart-k155-mvt1`, `mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `schumann-op41no1-mvt2` infer `violin`/`viola`/`cello` -> `InstrumentStrings`; `corelli-op3no1-grave` infers `violin` + `organ`/`cello`; `bach-bwv1.6` P1 infers `horn` -> `InstrumentBrass`; `score.go` has `>= 9` `PartRole` constants and `playback.go` has `>= 4` `InstrumentKind` constants; and `go test -race -count=1 ./...` + `purity_test.go` pass.
2. **Gate 2 — Verovio MEI 5.0 Transposition, Web Playback Validation & WASM Budget Gate (Vitest/Node + WASM):** Render `weber-concertino-clarinet`, `mozart-k155-mvt1`, and a `PresetStringQuartet` / `PresetClarinetPiano` fixture through `MeiSerializer` + Verovio WASM, asserting valid MEI `trans.diat`/`trans.semi`/per-staff written `keysig` and `<staffGrp>` output, `HitMapCoverageSpec` 1:1 bijection with non-zero SVG bounding boxes for every `eventId`, `validatePlaybackPlanDTO` accepting all `>= 4` `InstrumentKind` values with zero errors, and `gzip -9 jiwa-core.wasm < 2.5 MB`.
3. **Gate 3 — Web Editor E2E, Full 100.0 Corpus Oracle & Live Pages Gate:** Run Playwright E2E tests creating a String Quartet preset, switching a part's instrument/role and transposition (e.g., Concert C <-> Bb Clarinet) via UI/Command Palette, asserting rendered SVG updates + undo/redo + playback without console errors; run `./scripts/goal-corpus-oracle.sh` asserting **`scores=16/16`, `pillars=8/8`, `threshold_ok=True`, `BIZWF_ORACLE_METRIC=100.0`**; and verify `./scripts/goal-verify.sh` on live GitHub Pages with zero console, page, or HTTP `>= 400` errors.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`ensemble-instruments-transposition`):**
- Canonical `>= 9` `PartRole` constants in `pkg/core/score/score.go`, `Part.Transpose *PartTransposition` (`Diatonic`, `Chromatic`, `OctaveChange`) with `omitempty` JSON and backward-compatible `JW1` codec, new ensemble presets (`PresetStringQuartet`, etc.), and validated undoable typed commands (`SetPartInstrumentCommand` / `SetPartTranspositionCommand`) registered in `UnmarshalCommand`, CLI, and WASM.
- Canonical `>= 4` `InstrumentKind` constants in `pkg/core/playback/playback.go`, deterministic `PartRole -> InstrumentKind` mapping, and accurate sounding `MIDIPitch` compilation (clamped to `[21..108]`) for transposed parts.
- Multi-signal MusicXML `PartRole` inference and lossless `<transpose>` + per-part written/concert `<key>` import & export round-trip across all 16 corpus scores.
- TypeScript contract updates (`web/src/contracts`), full multi-instrument support across `web/src/playback/**` (`planValidation.ts`, `mixAndStage.ts`, `ports.ts`, `audioCatalog.ts`, `partMixBus.ts`, `synthFallbackVoice.ts`, `hybridVoiceRenderer.ts`, `auditionVoice.ts`), and delegated Verovio MEI 5.0 transposing `<staffDef>` + chamber `<staffGrp>` serialization with 100% 1:1 hit-map bijection.
- Web UI ensemble presets (`New: String Quartet`, etc.), part instrument/transposition controls in Command Palette & on-canvas part inspector, WASM parity, Vitest, and Playwright E2E tests.

**Explicitly Out of Scope (Deferred):**
- Downloading or bundling new multi-megabyte MP3/WAV SoundFont sample banks for strings/woodwinds/brass/organ (use lightweight deterministic synth timbres / existing hybrid routing to protect bundle size and load latency).
- Unpitched percussion staves, 1-line/percussion clefs, or `<transpose><double/>` (0 occurrences across all 16 corpus scores).
- Live "Concert Pitch vs. Transposed Score" global toggle mode if not needed for core part-transposition editing (can be added later on top of the exact same `Part.Transpose` AST without schema changes).
- Mid-piece instrument changes (`<attributes><transpose>` changing mid-movement — 0 occurrences across all 16 corpus scores).
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, or `Makefile`.

### Planned Domain Fan-Out (Post-Design)
1. `score-core` (`pkg/core/score`): Expand `PartRole` (`>= 9`), add `PartTransposition` with validation/Clone/`omitempty` JSON/backward-compatible `JW1`, add `PresetStringQuartet` (and optional `PresetClarinetPiano`), add typed undoable `SetPartInstrumentCommand` & `SetPartTranspositionCommand` registered in `UnmarshalCommand`, unit & purity tests.
2. `musicxml-playback` (`pkg/core/musicxml`, `pkg/core/playback`, `cmd/jiwa-cli`): Multi-signal `PartRole` inference, lossless `<transpose>` + concert/written `<key>` import/export (updating `codec_test.go`), expand `InstrumentKind` (`>= 4`) with deterministic `PartRole -> InstrumentKind` mapping and sounding MIDI pitch transposition, 16-score corpus round-trip & playback tests.
3. `engraver-mei-playback` (`web/src/contracts`, `web/src/engraver`, `web/src/playback`): Mirror new DTOs/commands, add MEI 5.0 `trans.diat`/`trans.semi`/per-staff written `keysig` and chamber `<staffGrp>` bracketing with Verovio WASM `HitMapCoverageSpec` tests, and update all 7 `web/src/playback/**` files for `>= 4` `InstrumentKind` and `>= 9` `PartRole` values.
4. `web-editor-ensemble` (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/src/main.ts`, `web/e2e`): WASM rebuild (`< 2.5 MB` gzipped) & parity tests, new ensemble presets (`New: String Quartet`, etc.), Command Palette & on-canvas part instrument/transposition controls, Vitest + Playwright E2E tests.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, musicxml-interop-specialist, music-engraving-specialist, web-audio-playback-engineer, notation-ux-keyboard-ergonomist]`

1. **`symbolic-music-ast-architect`**: Freezes the canonical `>= 9` `PartRole` taxonomy, `PartTransposition` schema/validation/written-vs-concert pitch semantics, backward-compatible `JW1` & JSON serialization, new `EnsemblePreset` definitions, typed undoable `SetPartInstrumentCommand` / `SetPartTranspositionCommand` with atomic `Patch`, and `purity_test.go` / `docs/ontology.cue` compliance.
2. **`musicxml-interop-specialist`**: Designs multi-signal `PartRole` inference (`part-name`, `part-abbreviation`, `instrument-name`, `midi-program`) and lossless `<transpose>` (`diatonic`, `chromatic`, `octave-change`) + concert/written `<key>` import and export across all 16 corpus scores (`weber-concertino-clarinet`, `mozart-k155-mvt1`, `corelli-op3no1-grave`, `bach-bwv1.6`) with zero disallowed warnings.
3. **`music-engraving-specialist`**: Specifies MEI 5.0 transposing `<staffDef>` (`trans.diat`, `trans.semi`, per-staff written `keysig`), mid-score key-change handling for mixed transposing/concert scores, and chamber/string `<staffGrp>` bracketing in `MeiSerializer`, guaranteeing clean Verovio rendering and 100% 1:1 `HitMapCoverageSpec` bijection.
4. **`web-audio-playback-engineer`**: Designs the `>= 4` `InstrumentKind` expansion and sounding MIDI transposition in `pkg/core/playback` and updates `web/src/playback/**` (`planValidation.ts`, `mixAndStage.ts`, `ports.ts`, `audioCatalog.ts`, `partMixBus.ts`, `synthFallbackVoice.ts`, `hybridVoiceRenderer.ts`, `auditionVoice.ts`) with clean multi-instrument routing, stage seating, and lightweight synth timbres with zero new binary asset bloat.
5. **`notation-ux-keyboard-ergonomist`**: Designs new ensemble presets (`New: String Quartet`, etc.) and part instrument/transposition controls in Command Palette and `onCanvasTokenView.ts` without disturbing existing `KeyIntentPolicy` bindings or live GitHub Pages oracle selectors (`New: Single Melody`), plus Vitest and Playwright E2E verification.

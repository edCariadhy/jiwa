# 03c. Independent Test Plan & Fixtures — `ensemble-instruments-transposition`

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures Author)  
> **Allowed Inputs Used:** `02b-epic-prd.md` (human-approved), `04a-trd-i-c4.md` (stub), `AGENTS.md`  
> **Information Asymmetry:** Authored strictly without reading implementation code (`internal/adapters/*`, `src/*`, or any Go/TS source files). All fixtures are derived solely from the PRD specification and serve as an independent oracle for `SEiT`.

---

## 1. Test Matrix Summary (`AC-1` – `AC-14`)

| AC | Domain | Focus | Fixture IDs | Mutant-Kill Strategy |
| :--- | :--- | :--- | :--- | :--- |
| **AC-1** | `score-core` | 12 `PartRole`s, `IsVocal()`, staff-count rules | `FIX-AC1-01..03` | Reject vocal leak into instruments; reject 1-staff piano & 3-staff organ |
| **AC-2** | `score-core` | `Part.Transpose` bounds, integer math, clone/diff, `JW1` | `FIX-AC2-01..05` | Reject non-nil zero struct, overflow, float drift, shallow-clone wipe, 5/6-col mismatch |
| **AC-3** | `score-core` | Chamber presets, typed commands, undo/redo, written-key entry | `FIX-AC3-01..04` | Verify `StructureChanged: true`, 1-step byte-identical undo, 2nd-staff synthesis |
| **AC-4** | `score-core` | Core purity, ontology check, protected-path guardrails | `FIX-AC4-01` | Fail on external deps, disallowed floats, `>4` interface methods, protected edits |
| **AC-5** | `musicxml-playback` | 4-tier role inference across all 16 corpus scores (46 parts) | `FIX-AC5-01..04` | Kill DAW-default `"Grand Piano"` false positive, `"alt"` match, violin/cello swap |
| **AC-6** | `musicxml-playback` | Lossless `<transpose>` & written/concert `<key>` round-trip | `FIX-AC6-01..03` | Kill baked-pitch regression, `WarnTranspositionApplied`, omitted `<diatonic>` crash |
| **AC-7** | `musicxml-playback` | 6 `InstrumentKind`s & sounding MIDI clamping | `FIX-AC7-01..03` | Kill tie/grace match on clamped sounding MIDI & concert-key ornament bugs |
| **AC-8** | `engraver-mei-playback` | Contracts mirror, two-mode `<scoreDef>`, written accidentals, `<staffGrp>` | `FIX-AC8-01..03` | Kill Verovio 4.5.1 double-natural cancellation bug & 500-LOC breach |
| **AC-9** | `engraver-mei-playback` | Golden Verovio 4.5.1 render & 1:1 hit-map bijection | `FIX-AC9-01..04` | Fail on any Verovio warning, missing `g.keySig`/`g.grpSym`, zero bbox |
| **AC-10** | `engraver-mei-playback` | 6-instrument Web Audio, zero new binary samples | `FIX-AC10-01..04` | Kill `ErrInvalidPlaybackPlan`, extra sample requests, formant bleed, `session.ts` bloat |
| **AC-11** | `web-editor-ensemble` | WASM payload budget & CLI-WASM parity | `FIX-AC11-01..02` | Fail if `gzip -9 >= 2,621,440 B` or CLI-WASM outputs diverge |
| **AC-12** | `web-editor-ensemble` | Presets, on-canvas `<select>`s, `Cmd+K`, Micro-HUD, ratchets | `FIX-AC12-01..04` | Kill shifted `button.jiwa-token-chip` indices `0..5`, renamed `"jiwa ▾"`, Concert C HUD noise |
| **AC-13** | `web-editor-ensemble` | Playwright offline E2E (`ac26-ensemble-instruments-transposition.spec.ts`) | `FIX-AC13-01..05` | Assert real SVG `g.note`/`g.keySig`, HUD text, Undo/Redo, zero console/page errors |
| **AC-14** | All | Full build, `100.0` corpus oracle & live GitHub Pages gate | `FIX-AC14-01..02` | Fail unless `16/16` scores, `8/8` pillars, `threshold_ok=True`, live HTTP `<400` |

---

## 2. Detailed Fixtures & Verification Oracles (`AC-1` – `AC-14`)

### AC-1 — 12 Canonical `PartRole`s & Staff-Count Rules (`score-core`)

**Expected canonical roles (12 total, satisfying oracle `>= 9`):**
`soprano`, `alto`, `tenor`, `bass`, `piano`, `melody`, `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`.

**`FIX-AC1-01` — `IsVocal()` Isolation:**
- Input roles: all 12 canonical roles.
- Expected: `IsVocal() == true` strictly for `{soprano, alto, tenor, bass}`; `false` for `{piano, melody, violin, viola, cello, clarinet, horn, organ}`.

**`FIX-AC1-02` — Staff-Count Validation Matrix:**
| Role | Staff Count = 1 | Staff Count = 2 | Staff Count = 3 |
| :--- | :---: | :---: | :---: |
| `piano` | **Reject** (error) | Pass | **Reject** (error) |
| `organ` | Pass | Pass | **Reject** (error) |
| `violin` / `viola` / `cello` / `clarinet` / `horn` | Pass | Valid per general AST | N/A |

**`FIX-AC1-03` — `ChoralLinter` Isolation & Transposed Vocal Shift (Mutant Killer):**
- Input: Score with `violin` + `cello` in parallel octaves/fifths -> Expected: `ChoralLinter` emits **0** voice-leading findings for instrumental parts.
- Input: `soprano` part with `Transpose{Diatonic: -1, Chromatic: -2, OctaveChange: 0}` -> Expected: `ChoralLinter` evaluates sounding MIDI (`written + (-2)`), not written MIDI.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... ./pkg/core/lint/...
```

---

### AC-2 — `Part.Transpose` Validation, Integer Key Math, Clone/Diff & `JW1` (`score-core`)

**`FIX-AC2-01` — Canonical Transposition Presets (Exact Integer Lattice):**
| Preset | `(Diatonic, Chromatic, OctaveChange)` | `Semitones()` | `DiatonicSteps()` | `FifthsDelta()` | Concert Eb (`-3`) -> Written Key |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Concert C | `nil` | `0` | `0` | `0` | `-3` (Eb major) |
| Bb | `(-1, -2, 0)` | `-2` | `-1` | `-2` | `-1` (F major) |
| F | `(-4, -7, 0)` | `-7` | `-4` | `-1` | `-2` (Bb major) |
| Eb | `(-5, -9, 0)` | `-9` | `-5` | `-3` | `0` (C major) |
| A | `(-2, -3, 0)` | `-3` | `-2` | `+3` | `-6` (Gb major) |
| Octave Down | `(0, 0, -1)` | `-12` | `-7` | `0` | `-3` (Eb major) |

*(Formula check: `FifthsDelta = 7*Chromatic - 12*Diatonic`; for Bb: `7*(-2) - 12*(-1) = -14 + 12 = -2`; written fifths = `wrapFifths(concert - FifthsDelta) = wrapFifths(-3 - (-2)) = -1`.)*

**`FIX-AC2-02` — Boundary & Invariant Violations (Mutant Killers):**
| Input `(Diatonic, Chromatic, OctaveChange)` | Expected | Reason |
| :--- | :---: | :--- |
| `(0, 0, 0)` non-nil pointer | **Reject** | Non-nil zero struct forbidden (must normalize to `nil` on ingress) |
| `(15, 25, 0)` / `(-15, -25, 0)` | **Reject** | Exceeds `Diatonic in [-14..14]` / `Chromatic in [-24..24]` |
| `(0, 0, 3)` / `(0, 0, -3)` | **Reject** | Exceeds `OctaveChange in [-2..2]` |
| `(-14, -24, -2)` | **Reject** | Total `Semitones() == -48` exceeds `[-36..36]` |
| `(1, 10, 0)` | **Reject** | `abs(7*10 - 12*1) = 58 > 7` when `Diatonic != 0` |
| `(-1, -2, 0)` | Pass | Canonical Bb transposition |

**`FIX-AC2-03` — Clone & Structural Diff Preservation (Mutant Killer):**
- Apply a non-structural command (e.g., edit note pitch) to a score whose part has `Transpose{-1, -2, 0}` -> `cloneScoreShallow()` MUST preserve `Transpose == {-1, -2, 0}` (not wipe to `nil`).
- Compare two scores identical except `Part[0].Transpose` (`nil` vs `{-1, -2, 0}`) -> `partsStructureEqual()` MUST return `false`.

**`FIX-AC2-04` — Backward-Compatible JSON:**
- Existing `.jiwa.json` without `transpose` field decodes to `Transpose == nil` and re-encodes without emitting `"transpose": null` (`omitempty`).
- Transposed part encodes `"transpose": {"diatonic": -1, "chromatic": -2, "octaveChange": 0}` (or omitted zero fields per struct tags) and round-trips losslessly.

**`FIX-AC2-05` — `JW1` 5-Column & 6-Column Compatibility:**
- Untransposed part (`Transpose == nil`) encodes legacy **5-column** `P\t...` line.
- Transposed part (`Transpose{-1, -2, 0}`) encodes **6-column** `P\t...\ttr=-1:-2:0`.
- Decoder accepts both 5-column (yielding `Transpose == nil`) and 6-column (yielding `Transpose{-1, -2, 0}`).
- `RehearsalLinkParams.Validate` accepts any of the 12 canonical `PartRole` values as focus.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-3 — Chamber Presets, Typed Commands & Written-Key Entry (`score-core`)

**`FIX-AC3-01` — `PresetStringQuartet` (`"string-quartet"`):**
- Expected parts (4): Violin I (`violin`, treble), Violin II (`violin`, treble), Viola (`viola`, alto), Cello (`cello`, bass). All `Transpose == nil`. `Score.Validate()` passes.

**`FIX-AC3-02` — `PresetClarinetPiano` (`"clarinet-piano"`):**
- Expected parts (2, 3 staves total):
  - P1: Bb Clarinet (`clarinet`, treble, `Transpose{-1, -2, 0}`).
  - P2: Piano (`piano`, 2 staves: treble + bass, `Transpose == nil`).
- `Score.Validate()` passes.

**`FIX-AC3-03` — `SetPartInstrumentCommand` & `SetPartTranspositionCommand` + Undo/Redo:**
- Both commands register in `UnmarshalCommand` and emit `StructureChanged: true`.
- Switching a 1-staff `melody` part to `RolePiano` synthesizes a rest-filled 2nd bass staff; 1-step Undo restores the exact original 1-staff `melody` score byte-identically.
- Switching a 2-staff `piano` part to `RoleOrgan` retains both staves non-destructively (does not delete staff 2).
- `SetPartTranspositionCommand` with `{-1, -2, 0}` on a part containing written `C5` leaves event pitch at `C5` (does not alter written pitches); setting `nil` restores Concert C. 1-step Undo/Redo is byte-identical.
- `AddPartCommand` with optional `Transpose` adds a transposed part cleanly.

**`FIX-AC3-04` — `ActivePartKeySignature` Written-Key Entry:**
- Given concert key Eb (`-3`) and Bb Clarinet (`-1, -2, 0`), `Score.ActivePartKeySignature(0, 0)` returns written F major (`-1`).
- `ResolveNearestOctaveForVoice`, `applyTransposeEvent`, and `pkg/core/dsl` (`lyric.go`) resolve pitches against written F major (`-1`), not concert Eb (`-3`).

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... ./pkg/core/dsl/...
```

---

### AC-4 — Core Purity & Protected-Path Guardrails (`score-core`)

**`FIX-AC4-01` — Purity, Ontology & Protected Paths:**
- `pkg/core/**` uses zero external dependencies, zero disallowed `float64` outside playback allowlist, and `<= 4` methods per interface.
- `bizwf ontology check` exits `0`.
- `git diff --name-only` contains **zero** edits to: `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, `go.sum`.

**Oracle Command:**
```bash
go test -race -count=1 ./... && bizwf ontology check
```

---

### AC-5 — 4-Tier Multi-Signal Role Inference Across All 16 Corpus Scores (`musicxml-playback`)

**`FIX-AC5-01` — Required Corpus Role Classifications:**
| Corpus Score | Expected Roles (in part order) |
| :--- | :--- |
| `mozart-k155`, `mozart-k458`, `haydn-op74no1`, `schumann-op41no1` | `[violin, violin, viola, cello]` |
| `corelli-op3no1-grave` | `[violin, violin, organ]` |
| `weber-concertino-clarinet` | `[clarinet, piano]` |
| `bach-bwv1.6` P1 | `horn` |
| Unnamed 2-staff (`verdi`, `mozart-k545`, `schumann-dichterliebe` P2) | `piano` |

**`FIX-AC5-02` — DAW-Default False-Positive Mutant Killer:**
- Input: Single-staff part with `<part-name>Part 1</part-name>`, `<instrument-name>Grand Piano</instrument-name>`, `<midi-program>1</midi-program>`, `<staves>1</staves>`.
- Expected: **NOT** `RolePiano` (falls back to `RoleMelody` or other non-piano signal). Tier 2 and Tier 3 may infer `RolePiano` only when `xmlStaffCount == 2`.

**`FIX-AC5-03` — Priority & Substring Disambiguation Mutant Killers:**
- `<part-name>Alt</part-name>` -> must NOT mis-match bare `"alt"` as alto if excluded by existing `mxl_test.go` rules.
- `<part-name>Violone e Organo</part-name>` -> `RoleOrgan` (check `"organ"` before strings).
- `<part-name>Violoncello</part-name>` -> `RoleCello` (check `"cello"`/`"violoncello"` before `"violin"`).

**`FIX-AC5-04` — Explicit Tier 1 `"Piano"` Backwards Compat:**
- Single-staff synthetic input with `<part-name>Piano</part-name>` (Tier 1) still forces 2 staves (`RolePiano`) to preserve existing synthetic tests.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/musicxml/...
```

---

### AC-6 — Lossless `<transpose>` & Written/Concert `<key>` Round-Trip (`musicxml-playback`)

**`FIX-AC6-01` — `weber-concertino-clarinet.mxl` Import:**
- P1 role: `RoleClarinet`, `Transpose == {-1, -2, 0}`.
- Event pitches remain **written** (not shifted by `-2`).
- `MeasureMap[0].KeySignature.Fifths == -3` (concert Eb major, derived from Piano, NOT `-1` from Clarinet).
- Zero `WarnTranspositionApplied` warnings emitted.

**`FIX-AC6-02` — Omitted `<diatonic>` Handling (`codec_test.go` Contract):**
- Input MusicXML with `<transpose><chromatic>-2</chromatic></transpose>` (no `<diatonic>` element).
- Expected: imports cleanly with `RoleClarinet`, preserved `Part.Transpose`, concert key `-2`, written AST pitch `C5`, and compiled sounding playback MIDI `70` (`Bb4`).
- Boundary: `<chromatic>-14</chromatic>` folds octave overflow (`|chromatic| >= 12`) into `OctaveChange: -1`.

**`FIX-AC6-03` — Round-Trip Export & Re-Import:**
- Export emits `<score-instrument>` and `<midi-instrument>` for non-`RoleMelody` parts (omitted for `RoleMelody`), per-part written `<key>` at bar 1 and on mid-score key changes, and `<transpose>` in bar 1 `<attributes>` after `<clef>`.
- Re-importing all 16 corpus scores preserves roles, transpositions, concert keys, and `>= 98%` tone retention.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/musicxml/...
```

---

### AC-7 — 6 `InstrumentKind`s & Sounding MIDI Compilation (`musicxml-playback`)

**`FIX-AC7-01` — Canonical Role-to-Instrument Mapping (6 constants, exceeding `>= 4`):**
| `InstrumentKind` | Mapped `PartRole`s |
| :--- | :--- |
| `vocal` | `soprano`, `alto`, `tenor`, `bass`, `melody` |
| `piano` | `piano` |
| `strings` | `violin`, `viola`, `cello` |
| `woodwind` | `clarinet` |
| `brass` | `horn` |
| `organ` | `organ` |

**`FIX-AC7-02` — Sounding MIDI Shift & `[21..108]` Clamping (Mutant Killer):**
- Bb Clarinet (`-2` semitones) written `C5` (MIDI `72`) -> compiled sounding `MIDIPitch == 70` (`Bb4`).
- Extreme low note written MIDI `22` with shift `-7` -> clamped to `21` (not `15`).
- Extreme high note written MIDI `107` with shift `+3` -> clamped to `108` (not `110`).
- Ties and grace continuations match on **written** MIDI prior to clamping/transposing.

**`FIX-AC7-03` — Written-Key Ornament Realization:**
- Trill on Bb Clarinet in concert Eb (`-3`, written F `-1`): `newOrnamentRealizer` uses written F major (`-1`) so neighbor pitch above written `A` is written `Bb` (sounding `Ab`), then shifts to sounding MIDI.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/playback/...
```

---

### AC-8 — Verovio 4.5.1 Transposing `<staffDef>`, Two-Mode `<scoreDef>` & Written Accidentals (`engraver-mei-playback`)

**`FIX-AC8-01` — Contract Mirroring:**
- `web/src/contracts/` mirrors all 12 `PartRole`s, 6 `InstrumentKind`s, 5 `EnsemblePreset`s, `PartTranspositionDTO`, `SetPartInstrument`, and `SetPartTransposition`.

**`FIX-AC8-02` — Two-Mode `<scoreDef>` (Verovio 4.5.1 Cancellation Mutant Killer):**
- **All-concert score** (`writtenDeltaFifths === 0` for all parts): emits legacy `<scoreDef keysig="..."/>`.
- **Mixed or transposing score** (any part with `writtenDeltaFifths !== 0`): omits `@keysig` on both root and mid-score `<scoreDef>`, emits explicit `keysig="<written>"` on every `<staffDef>`, and uses a flat child `<staffGrp>` on mid-score key changes.
- `trans.diat` = `diatonic + 7*octaveChange`, `trans.semi` = `chromatic + 12*octaveChange`. Never duplicates `clef.dis="8"` for `treble-8vb` alone.
- `BarAccidentalState` initializes and resets per staff using each staff's **written** key signature (Bb Clarinet in written F major draws zero bogus naturals on written E or A).

**`FIX-AC8-03` — Chamber `<staffGrp>` & LOC Ceilings:**
- Contiguous vocal parts: `<staffGrp symbol="bracket" bar.thru="false">`.
- Multi-staff keyboard (`piano` or 2-staff `organ`): `<staffGrp symbol="brace" bar.thru="true">`.
- 2+ contiguous strings, woodwinds, or brass: `<staffGrp symbol="bracket" bar.thru="true">`.
- Solitary instrumental staff or 1-staff `organ`: bare `<staffDef>`.
- LOC bounds: `web/src/engraver/core/meiSerializer.ts <= 500`, `validate.ts < 420`.

**Oracle Command:**
```bash
cd web && npm test -- src/engraver
```

---

### AC-9 — Golden Verovio 4.5.1 Render & 100% 1:1 Hit-Map Bijection (`engraver-mei-playback`)

**Fixtures:**
- `FIX-AC9-01`: `weber-concertino-clarinet` (mixed Bb Clarinet `keysig="1f"` + braced Piano `keysig="3f"`).
- `FIX-AC9-02`: Mixed mid-score key change (`1f -> 0` on Bb Clarinet verifying **1** natural cancellation, not 2).
- `FIX-AC9-03`: `mozart-k155-mvt1` (bracketed String Quartet).
- `FIX-AC9-04`: `corelli-op3no1-grave` (1-staff Organ + bracketed Violins).

**Expected for all 4:**
- **0** Verovio 4.5.1 log warnings.
- Accurate per-staff `g.keySig` glyphs and `g.grpSym` brackets/braces.
- 100% 1:1 `HitMapCoverageSpec` bijection (every AST `eventId` -> valid positive bbox).
- `architectureBoundary.test.ts` passes.

**Oracle Command:**
```bash
cd web && npm test -- src/engraver architectureBoundary
```

---

### AC-10 — 6-Instrument Web Audio & Zero Binary Asset Bloat (`engraver-mei-playback`)

**`FIX-AC10-01` — Validation & Zero-Sample-Bloat:**
- `planValidation.ts` accepts all 6 `InstrumentKind`s (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`) with zero `ErrInvalidPlaybackPlan`.
- `audioCatalog.ts` returns **0** required sample zones for `strings`, `woodwind`, `brass`, and `organ`. Mixed Clarinet+Piano still decodes Piano MP3s only.
- `git status` shows **0** new `.mp3`/`.wav` files under `web/public/`.

**`FIX-AC10-02` — Routing & Synth Fallback:**
- `partMixBus.ts` bypasses 3-band vocal formant nodes for non-vocal roles (`isVocalRole(role) == false`).
- `synthFallbackVoice.ts` defines 6 distinct timbres (`SYNTH_TIMBRES`).
- `hybridVoiceRenderer.ts` delegates `strings`, `woodwind`, `brass`, `organ` to its synth delegate and forwards `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, and `activeVoiceCount`.

**`FIX-AC10-03` — Hot-Swap & Audition:**
- `hotSwap.ts` checks `ev.instrument === voice.instrument` so live instrument changes crossfade cleanly.
- `auditionVoice.ts` maps role to distinct audition waveform.

**`FIX-AC10-04` — Ratchets & Purity:**
- `web/src/playback/core/session.ts <= 500` LOC.
- `purity.test.ts` passes.

**Oracle Command:**
```bash
cd web && npm test -- src/playback
```

---

### AC-11 — WASM Payload Budget & CLI-WASM Parity (`web-editor-ensemble`)

**`FIX-AC11-01` — Payload & Cache-Bust:**
- `gzip -9 -c web/public/jiwa-core.wasm | wc -c` is strictly **`< 2,621,440`** (`2.5 MB`).
- Fetched WASM carries build-time `?v=<sha256>` cache-busting query parameter.

**`FIX-AC11-02` — CLI-WASM Parity:**
- `gate2Parity.test.ts` confirms byte-identical CLI vs. WASM outputs for: `PresetStringQuartet`, `PresetClarinetPiano`, `SetPartInstrument`, `SetPartTransposition`, `weber-concertino-clarinet.mxl`, and `mozart-k155-mvt1.mxl`.

**Oracle Command:**
```bash
test $(gzip -9 -c web/public/jiwa-core.wasm | wc -c) -lt 2621440 && (cd web && npm test -- gate2Parity)
```

---

### AC-12 — Presets, On-Canvas Part Selectors, `Cmd+K` & Editor Ratchets (`web-editor-ensemble`)

**`FIX-AC12-01` — Presets:**
- `"New: String Quartet"` and `"New: Clarinet + Piano"` appear *after* `"New: Single Melody"` in `ChromeHeaderView`'s `"jiwa ▾"` dropdown and `EmptyPresetView`, in `CommandPaletteView`, and via `?preset=string-quartet` / `?preset=clarinet-piano`.
- `"jiwa ▾"` and `"New: Single Melody"` are NOT renamed.

**`FIX-AC12-02` — On-Canvas Selectors & Index Safety (Mutant Killer):**
- `data-testid="part-instrument-select"` (`aria-label="Active Part Instrument"`): all 12 `PartRole` options.
- `data-testid="part-transposition-select"` (`aria-label="Active Part Transposition"`): Concert C, Bb (`-2`), F (`-7`), Eb (`-9`), A (`-3`), Octave Down (`-12`), plus dynamic `Custom (...)` for unlisted transpositions.
- Both appended *after* `clefSelect` so `button.jiwa-token-chip` indices `0..5` remain unchanged. Focus returns to `.jiwa-sheet` on change.

**`FIX-AC12-03` — Micro-HUD:**
- `CursorMicroHudView` displays `in Bb (-2)` (or active transposition label) *only* when active part has non-zero transposition; Concert C renders byte-identically without a transposition badge.

**`FIX-AC12-04` — Ratchets:**
- `editorSession.ts <= 500` LOC, `ports.ts` at 15 interfaces (`<= 4` methods), `ChromeHeaderView <= 6` groups (`<= 40px`), `rehearsalState.ts` updated for all 12 roles.

**Oracle Command:**
```bash
cd web && npm run typecheck && npm test
```

---

### AC-13 — Playwright Offline E2E (`ac26-ensemble-instruments-transposition.spec.ts`)

| Case | User Entry Point | Hard Assertions |
| :--- | :--- | :--- |
| **`FIX-AC13-01`** | Empty Picker, `"jiwa ▾"` Dropdown, `?preset=` | String Quartet renders 4 staves, Clarinet+Piano renders 3 staves; exported JSON roles/transposition match |
| **`FIX-AC13-02`** | `part-instrument-select`, `part-transposition-select` | SVG `g.keySig` updates, Micro-HUD shows `in Bb (-2)`, Undo/Redo restores cleanly |
| **`FIX-AC13-03`** | `Cmd+K` actions + chord entry | Transposed chord entry produces written-key notes |
| **`FIX-AC13-04`** | Import `weber-concertino-clarinet.mxl` & `mozart-k155-mvt1.mxl` | `>= 20` positive-bbox `g.note` elements, preserved metadata, play/stop with 0 console/page errors |
| **`FIX-AC13-05`** | Header & token-chip layout | Header groups `<= 6`, `button.jiwa-token-chip` indices `0..5` intact |

**Oracle Command:**
```bash
cd web && npx playwright test e2e/ac26-ensemble-instruments-transposition.spec.ts
```

---

### AC-14 — Full Build, 100.0 Corpus Oracle & Live GitHub Pages Gate

**`FIX-AC14-01` — Local Corpus Oracle:**
- Expected stdout/metrics: `scores=16/16`, `pillars=8/8`, `threshold_ok=True`, `BIZWF_ORACLE_METRIC=100.0`.

**`FIX-AC14-02` — Live GitHub Pages Verify:**
- Target: `https://edcariadhy.github.io/jiwa/`.
- Expected: 0 console errors, 0 page errors, 0 HTTP `>= 400` responses, 0 forbidden-path edits.

**Oracle Command:**
```bash
go test -race -count=1 ./... && (cd web && npm run typecheck && npm test && npm run build) && ./scripts/goal-corpus-oracle.sh && ./scripts/goal-verify.sh
```

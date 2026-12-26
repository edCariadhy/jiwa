# 02b. Epic PRD — `ensemble-instruments-transposition`

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(matches sidecar state; no new screens or wireframes; surgical Web UI ensemble presets, On-Canvas part selectors, Command Palette actions, Micro-HUD badge, multi-instrument Web Audio routing, and Verovio MEI engraving are fully specified below)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `score-core`, `musicxml-playback`, `engraver-mei-playback`, `web-editor-ensemble`  
> **Research Council Roster:** Product Manager, Software Architect, Symbolic Music AST Architect, MusicXML Interop Specialist, Music Engraving Specialist, Web Audio Playback Engineer, Notation UX & Keyboard Ergonomist

---

## In Three Sentences

Today `jiwa` treats every violin, viola, cello, clarinet, horn, and organ as a generic vocal melody, and it destroys written key signatures on transposing instruments during import. This final vertical slice adds twelve canonical ensemble roles, six instrument playback families, lossless written-to-sounding part transposition, delegated transposing staff engraving, and on-canvas ensemble controls across the Go core and Web editor. Existing scores, rehearsal links, and audio bundles stay backward-compatible with zero new binary audio samples, while unpitched percussion and mid-piece instrument changes remain out of scope.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Slice** | Final Vertical Slice 6 of `corpus-mxl-ensemble-support` (target 100.0, 8 of 8 pillars) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false` (surgical canvas UX), `state_diagram_needed: false` |
| **Canonical AST** | 12 `PartRole` constants, `Part.Transpose` metadata, written pitches + concert `MeasureMap` |
| **Playback Model** | 6 `InstrumentKind` families, sounding MIDI transposition, 0 new sample assets |
| **MEI & Editor UX** | Per-staff Verovio `trans.diat`/`trans.semi`/`keysig`, String Quartet & Clarinet+Piano presets |
| **Out of Scope** | New audio sample banks, percussion staves, mid-piece instrument changes, protected paths |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement
`jiwa` already passes all 16 corpus scores and 7 of 8 full-stack quality pillars (`95.83`). One pillar remains red — `pillar:ensemble-instruments-transposition` — because four layers still assume a choir-plus-piano world:

1. **Narrow part and instrument taxonomy:** `pkg/core/score/score.go` defines only 6 part roles (oracle requires at least 9) and 3 ensemble presets, while `pkg/core/playback/playback.go` defines only 2 instrument kinds (oracle requires at least 4). Every string quartet, clarinet, horn, and organ part collapses to a generic vocal melody.
2. **Destructive transposition on import:** On Weber's Clarinet Concertino (`weber-concertino-clarinet.mxl`), Part 1 is Bb Clarinet in written F major (`-1`) with a major-second transposition (`-2` semitones), while Piano is in concert Eb major (`-3`). Today the importer copies the clarinet's written key onto the whole score, bakes `-2` semitones into clarinet notes, discards transposition metadata, and exports both parts in F major.
3. **Hardcoded two-instrument Web Audio and concert-only engraving:** Seven TypeScript playback files reject any instrument outside vocal and piano. Meanwhile, the MEI serializer lacks per-staff transposition attributes, per-staff written key signatures, and chamber family brackets.
4. **Missing chamber presets and part controls:** Arrangers cannot create a String Quartet or Clarinet + Piano score, nor can they switch a part's instrument or transposition inside the editor.

### Concrete Worked Example (Weber Clarinet Concertino & String Quartet)
1. **Import a real mixed-transposition score:** Arranger "Budi" uploads `weber-concertino-clarinet.mxl` (Bb Clarinet + Piano) or creates a new score via **New: Clarinet + Piano**.
2. **Preserve written pitches and concert key:** The importer detects `clarinet` and `piano`, stores written pitches on clarinet events, attaches `Part.Transpose(-1, -2, 0)`, and derives concert Eb major (`-3`) from the piano part for `MeasureMap`.
3. **Compile accurate multi-instrument playback:** The playback engine maps clarinet to `woodwind` and piano to `piano`, transposes written clarinet notes down 2 semitones to sounding MIDI (clamped to `[21..108]`), and routes clarinet through a lightweight woodwind synth while piano uses its existing samples.
4. **Engrave per-staff written keys via Verovio:** The engraver writes `trans.diat="-1" trans.semi="-2"` and `keysig="1f"` on the clarinet staff alongside `keysig="3f"` on the braced piano staves, resolving clarinet accidentals against written F major with zero Verovio warnings.
5. **Edit instrument and transposition on canvas:** Budi switches a single melody part to Bb Clarinet using the on-canvas part selectors or `Cmd+K`, sees the key signature update to written D major (2 sharps) and the Micro-HUD show `in Bb (-2)`, enters notes that audition at concert pitch, and undoes everything cleanly in one step.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Slice 6 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Arranger / Chamber Musician ("Budi")** | Desktop browser on macOS or Linux | Draft string quartets and transposing wind parts with faithful written keys and sounding playback | String Quartet & Clarinet+Piano presets, part selectors, `Cmd+K`, sounding audition |
| **CLI / Agentic Maintainer ("Nadia")** | Native Go CLI and CI runners | Round-trip chamber and transposing MusicXML losslessly across CLI, WASM, playback, and MEI | 12 roles, 6 instruments, lossless `<transpose>`, 16/16 scores, 8/8 pillars (`100.0`) |

### North-Star Measurable Exit Criterion
1. **Pure-Go AST, Presets & Typed Commands (`score-core`):** `pkg/core/score/score.go` defines 12 canonical `PartRole` constants, `Part.Transpose` with backward-compatible JSON and `JW1` codecs, two new ensemble presets (`PresetStringQuartet`, `PresetClarinetPiano`), and two typed undoable commands (`SetPartInstrumentCommand`, `SetPartTranspositionCommand`) passing race, purity, and ontology checks.
2. **Lossless MusicXML Round-Trip & Multi-Instrument Playback (`musicxml-playback`):** Multi-signal role inference classifies all 46 parts across the 16 corpus scores accurately, `<transpose>` and per-part written keys round-trip losslessly with zero `WarnTranspositionApplied`, and `pkg/core/playback/playback.go` defines 6 `InstrumentKind` constants compiling exact sounding MIDI pitches.
3. **Contracts, Multi-Instrument Web Audio & Verovio Engraving (`engraver-mei-playback`):** All 6 instruments and 12 roles validate and synthesize cleanly across `web/src/playback/**` with zero new binary samples, while `MeiSerializer` emits valid Verovio 4.5.1 per-staff `trans.diat`/`trans.semi`/`keysig` and chamber `<staffGrp>` brackets with 100% 1:1 hit-map bijection.
4. **WASM Parity, Web Editor & 100.0 Oracle (`web-editor-ensemble`):** Rebuilt `jiwa-core.wasm` stays under 2.5 MB gzip-9 with `?v=<sha256>` cache-busting, CLI-WASM parity passes, on-canvas selectors and `Cmd+K` preserve all existing presets and ratchets, Playwright E2E passes, `./scripts/goal-corpus-oracle.sh` reaches `100.0` (16/16 scores, 8/8 pillars), and live GitHub Pages `./scripts/goal-verify.sh` passes with zero errors.

---

## 2. Research Council Decisions (Resolving All 7 Destination Challenges)

Every decision below was empirically validated against all 16 corpus scores (46 parts), vendored Verovio 4.5.1 WASM, `pkg/core/purity_test.go`, `web/src/playback/core/__tests__/purity.test.ts`, `architectureBoundary.test.ts`, and `domainPurity.test.ts`.

### Decision 1 (Challenges #2 & #3): 12 Canonical `PartRole`s, `PartTransposition` AST & Compatibility
- **12 Canonical `PartRole` constants (`pkg/core/score/score.go`):** Retain the 6 existing roles (`RoleSoprano`, `RoleAlto`, `RoleTenor`, `RoleBass`, `RolePiano`, `RoleMelody`) and add 6 corpus-aligned ensemble roles (`RoleViolin`, `RoleViola`, `RoleCello`, `RoleClarinet`, `RoleHorn`, `RoleOrgan`). Every constant matches `pillar:ensemble-instruments-transposition`'s regex (`12 >= 9`).
- **Vocal isolation & staff-count rules:** Keep `PartRole.IsVocal()` true strictly for `soprano`, `alto`, `tenor`, and `bass` so `ChoralLinter` skips all instrumental parts. Keep `RolePiano` at exactly 2 staves; allow `RoleOrgan` 1 to 2 staves so Corelli's 1-staff `Violone e Organo` and 2-staff grand organ scores both validate cleanly.
- **Canonical written-pitch + concert-key AST (`pkg/core/score/transposition.go`):**
  - Store written pitches on `Event`, concert key signatures on `Score.MeasureMap`, and optional `Transpose *PartTransposition` (`Diatonic`, `Chromatic`, `OctaveChange`) with `omitempty` JSON on `Part`.
  - Normalize zero-value transposition (`0, 0, 0`) to `nil` on ingress; `Part.Validate()` rejects non-nil zero structs, enforces `Diatonic in [-14..14]`, `Chromatic in [-24..24]`, `OctaveChange in [-2..2]`, total `Semitones() in [-36..36]`, and checks `abs(7*Chromatic - 12*Diatonic) <= 7` when `Diatonic != 0`.
  - Exact integer lattice math (zero floats): `Semitones() = Chromatic + 12*OctaveChange`, `DiatonicSteps() = Diatonic + 7*OctaveChange`, and `FifthsDelta() = 7*Chromatic - 12*Diatonic` (returning `0` for octave-only shifts, or canonical least-accidentals fifths when `Diatonic == 0`). Compute written key via `wrapFifths(concert.Fifths - FifthsDelta())` wrapped into `[-7..+7]`.
- **Canonical transposition presets (verified against `FifthsDelta`):**
  - Concert C: `nil`; Bb: `(-1, -2, 0)` (`-2` semitones, `+2` written fifths); F: `(-4, -7, 0)` (`-7` semitones, `+1` written fifths); Eb: `(-5, -9, 0)` (`-9` semitones, `+3` written fifths); A: `(-2, -3, 0)` (`-3` semitones, `-3` written fifths); Octave Down: `(0, 0, -1)` (`-12` semitones, `0` written fifths).
- **Critical clone, diff, key-resolution & `JW1` traps caught by audit:**
  1. `cloneScoreShallow` (`pkg/core/score/delta.go`) constructs `Part` field-by-field and MUST copy `Transpose: p.Transpose.Clone()` so non-structural commands never wipe transposition.
  2. `partsStructureEqual` (`pkg/core/score/apply_helpers.go`) MUST compare `Transpose.Equal` so `BatchCommand` diff patches detect transposition edits.
  3. Add `Score.ActivePartKeySignature(partIdx, measureIdx)` and wire it into `ResolveNearestOctaveForVoice`, `applyTransposeEvent`, `pkg/core/dsl/lyric.go`, and `pkg/core/playback` (`newOrnamentRealizer`) so note entry, diatonic transposition, DSL, and written ornaments obey the part's written key.
  4. In `ChoralLinter` (`pkg/core/lint/lint.go`), add `p.Transpose.Semitones()` (0 when `nil`) to vocal MIDI reads so sounding SATB checks stay accurate even on transposed vocal staves.
  5. In `RehearsalLinkParams.Validate`, also accept any valid `PartRole` focus. In `pkg/core/score/jw1.go`, emit legacy 5-column `P\t` lines when `Transpose == nil`, append optional 6th column `tr=<d>:<c>:<o>` only when transposed, and decode both 5- and 6-column lines.

### Decision 2 (Challenges #1 & #2): Multi-Signal MusicXML Role Inference & Lossless `<transpose>` Round-Trip
- **4-Tier Role Inference (`pkg/core/musicxml/import.go`, `import_types.go`):**
  - Extend `xmlScorePart` to decode `<score-instrument>` (`<instrument-name>`, `<instrument-sound>`) and `<midi-instrument>` (`<midi-program>`), and pre-scan measure 1 `<attributes>` for `xmlStaffCount` and `primaryClef` before calling `inferPartRole`.
  - **Empirical DAW traps avoided:** Single-staff parts in Monteverdi, Haydn, Bach BWV 1.6, and Corelli carry bogus DAW defaults (`"Grand Piano"` or `midi-program=1`). Therefore Tier 2 and Tier 3 may infer `RolePiano` **only when `xmlStaffCount == 2`**, while explicit Tier 1 `"piano"` in `part-name` still forces 2 staves to preserve existing synthetic tests. Never match bare `"alt"` in `part-name` (`mxl_test.go` uses `"Alt"`). Check `"organ"` before strings (`"Violone e Organo"` -> `RoleOrgan`) and `"cello"`/`"violoncello"` before `"violin"`.
  - **Tier priority:** (1) non-generic `<part-name>` / `<part-abbreviation>`; (2) `<instrument-sound>` then `<instrument-name>`; (3) `<midi-program>` (`1..8` only if 2 staves, `17..21` organ, `41..43` strings, `49..52` clef-disambiguated strings, `53..55` clef-disambiguated vocal, `61` horn, `72` clarinet); (4) fallback `xmlStaffCount == 2` -> `RolePiano`, else `RoleMelody`.
- **Lossless `<transpose>` & Concert Key Import:**
  - Decode `Diatonic *int` in `xmlTranspose`. When `<diatonic>` is omitted (valid MusicXML 4.0, e.g. `codec_test.go`), derive canonical fifths and implied diatonic step from `<chromatic>` and fold `|chromatic| >= 12` overflow into `OctaveChange`.
  - Pre-pass all parts for each bar's `<key>`: Priority 1 picks the first non-transposing (`FifthsDelta == 0`) part's key directly (`weber-concertino-clarinet`: Piano `-3` wins over Clarinet `-1`); Priority 2 (all-transposing scores) converts the first transposing part's written key to concert via `wrapFifths(written + FifthsDelta)`.
  - Stop baking `transposeChromatic` into pitches in `resolveImportedPitch` (also covers grace notes); store written pitches on AST events. Keep `WarnTranspositionApplied` defined in Go and TypeScript for API compatibility, but stop emitting it when `<transpose>` is preserved losslessly. Update `codec_test.go` to verify preserved `RoleClarinet`, `Part.Transpose`, concert key `-2`, written AST pitch `C5`, and sounding playback MIDI `70` (`Bb4`).
- **Lossless Export (`pkg/core/musicxml/export.go`):**
  - Emit `<score-instrument>` and `<midi-instrument>` in `<part-list>` for all non-`RoleMelody` parts (omitted for `RoleMelody`) so renamed or generic parts retain exact `PartRole` across round-trip.
  - Emit per-part written `<key>` at bar 1 and on every mid-score key change, plus `<transpose>` in bar 1 `<attributes>` (in valid XSD order after `<clef>`) whenever `Part.Transpose != nil`.

### Decision 3 (Challenge #4): 6 `InstrumentKind`s, Sounding MIDI & Zero-Bloat Web Audio Playback
- **6 Canonical `InstrumentKind` constants (`pkg/core/playback/playback.go`):** Define `InstrumentVocal`, `InstrumentPiano`, `InstrumentStrings`, `InstrumentWoodwind`, `InstrumentBrass`, and `InstrumentOrgan` (`6 >= 4` oracle requirement) with deterministic `instrumentForRole(role)` mapping (`soprano/alto/tenor/bass/melody -> vocal`, `piano -> piano`, `violin/viola/cello -> strings`, `clarinet -> woodwind`, `horn -> brass`, `organ -> organ`).
- **Sounding MIDI compilation & tie/ornament invariants (`pkg/core/playback/`):**
  - Compute `partShift := p.Transpose.Semitones()` per part and clamp emitted `MIDIPitch` to `[21..108]` across notes, chords, grace notes, and ornament subdivisions.
  - Keep tie matching (`tie_graph.go`) and grace continuation checks (`grace.go`) strictly on **written** MIDI before transposing, preventing false collisions when extreme notes clamp.
  - Initialize `newOrnamentRealizer` with the part's **written** key signature (`ActivePartKeySignature`) so trills, turns, and mordents pick diatonic neighbor pitches in the written key before shifting to sounding MIDI.
- **Full 7-file Web Audio upgrade (`web/src/playback/**`) with zero new binary samples:**
  - `planValidation.ts`: validate `ev.instrument` against a 6-value `VALID_INSTRUMENTS` set (eliminating `ErrInvalidPlaybackPlan`).
  - `ports.ts` & `contracts/playback.ts`: widen `InstrumentKind` to all 6 families and alias `PlaybackPartRole = PartRole`; keep sample asset kinds (`DecodedAudioAsset.kind`) narrowly `"piano" | "vocal"`.
  - `audioCatalog.ts`: gate `requiredZonesFor` so `strings`, `woodwind`, `brass`, and `organ` add zero audio zones (zero HTTP requests or sample bloat; mixed Clarinet+Piano still decodes Piano MP3s).
  - `mixAndStage.ts`: add chamber seating coordinates for all 12 roles, convert `FORMANT_SPECS` to sparse vocal map + neutral fallback, preserve all non-vocal instruments in `PartProfileResolver`, and route non-vocal instruments to the clean direct bus (`vocalSendGain: 0, pianoSendGain: 1`).
  - `partMixBus.ts`: bypass the 3-band vocal formant node bank for non-vocal roles (`isVocalRole(role)`).
  - `synthFallbackVoice.ts`: replace binary vocal/piano branches with a 6-entry `SYNTH_TIMBRES` table providing distinct lightweight oscillator, envelope, and low-pass filter timbres for vocal, piano, strings, woodwind, brass, and organ.
  - `hybridVoiceRenderer.ts`: own a `SynthFallbackVoiceAdapter` delegate for `strings`, `woodwind`, `brass`, and `organ`, forwarding `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, and `activeVoiceCount`.
  - `hotSwap.ts` & `auditionVoice.ts`: check `ev.instrument === voice.instrument` during hot-swap reconciliation so live instrument changes crossfade cleanly; map role to distinct audition waveform. **Do NOT add lines to `web/src/playback/core/session.ts`** (currently 492 of 500 LOC).

### Decision 4 (Challenge #5): Verovio 4.5.1 Transposing `<staffDef>`, Mid-Score Keys, Accidentals & `<staffGrp>`
Live probes against vendored Verovio 4.5.1 confirmed zero log warnings, identical written notehead Y positions with or without `trans.diat`/`trans.semi`, and surfaced two critical engineering requirements:

- **Two-Mode `<scoreDef>` emission (avoids Verovio 4.5.1 cancellation bug):**
  - Empirically verified: mixing `<scoreDef keysig="2f">` with `<staffDef n="1" keysig="0"/>` makes Verovio 4.5.1 draw 2 naturals instead of 1 on a Bb Clarinet modulating `1f -> 0`.
  - **Rule:** When all parts have `writtenDeltaFifths === 0`, keep exact legacy `<scoreDef keysig="..."/>` output (100% existing test compatibility). When any part has `writtenDeltaFifths !== 0`, omit `@keysig` on both root and mid-score `<scoreDef>` and emit explicit `keysig="<written>"` on every `<staffDef>` (using a flat child `<staffGrp>` on mid-score key changes).
- **Per-staff `<staffDef>` transposition & `BarAccidentalState` fix:**
  - Emit `trans.diat` (`diatonic + 7*octaveChange`) and `trans.semi` (`chromatic + 12*octaveChange`) on `<staffDef>` whenever non-zero (never duplicate `clef.dis="8"` for `treble-8vb` alone).
  - Initialize and reset `BarAccidentalState` per staff using each staff's **written** key signature (`resolveWrittenKeySpec`) so Bb Clarinet in written F major never gets bogus naturals on written E or A.
- **Chamber `<staffGrp>` bracketing & 500-LOC hygiene:**
  - Group contiguous vocal parts in `<staffGrp symbol="bracket" bar.thru="false">`, multi-staff keyboards (`piano` or 2-staff `organ`) in `<staffGrp symbol="brace" bar.thru="true">`, and 2+ contiguous strings, woodwinds, or brass in `<staffGrp symbol="bracket" bar.thru="true">`; render solitary instrumental staves and 1-staff `organ` as bare `<staffDef>`.
  - `meiSerializer.ts` sits at **498 of 500 LOC** (`architectureBoundary.test.ts`). Extract `TranspositionSpec` and `<scoreDef>`/`<staffGrp>` builders into new pure module `web/src/engraver/core/scoreDef.ts`, dropping `meiSerializer.ts` to ~415 LOC while keeping `validate.ts` under 420 LOC (keeping `piano === 2` staves, allowing 1–2 staves for `organ`).
  - `SvgDomGeometryExtractor` and `HitMapCoverageSpec` require zero changes (`condense: "none"` retained).

### Decision 5 (Challenge #6): Typed Commands, Chamber Presets & Collision-Free Part UX
- **Two new presets (`pkg/core/score/factory.go` & `web/src/contracts/score.ts`):**
  - `PresetStringQuartet` (`"string-quartet"`): Violin I (treble), Violin II (treble), Viola (alto), Cello (bass).
  - `PresetClarinetPiano` (`"clarinet-piano"`): Bb Clarinet (`RoleClarinet`, treble, `Transpose{-1, -2, 0}`) + Piano (`RolePiano`, treble + bass).
- **Two typed Go commands (`pkg/core/score/command_ensemble.go` & `apply_ensemble.go`):**
  - `SetPartInstrumentCommand` (`"SetPartInstrument"`): sets `Role` and optional `*string` `Name`/`ShortName` on `PartID`. Switching a 1-staff part to `RolePiano` synthesizes a rest-filled 2nd bass staff deterministically; switching a 2-staff part to another role keeps both staves non-destructively.
  - `SetPartTranspositionCommand` (`"SetPartTransposition"`): sets normalized `Transpose` (`nil` for concert pitch) on `PartID` without altering written pitches.
  - Extend `AddPartCommand` with optional `Transpose *PartTransposition` (`omitempty`).
  - **Delta-cache requirement:** Both commands MUST return `buildStructuralPatch` (`StructureChanged: true`) so `cmd/jiwa-wasm/protocol.go` sends `FullScore` and `deltaCache.ts` refreshes part metadata cleanly. Both register in `commandDecoders` (`UnmarshalCommand`) and unwind byte-identically in 1 Undo/Redo step.
- **Collision-free Web UI controls (`web/src/editor/`):**
  - **Zero new global single-key shortcuts** in `KeyIntentPolicy` (protects sacred `A–G`, `Shift+A..G` ban, `Alt+*` ban, and existing Arrange bindings).
  - **Presets:** Append `"New: String Quartet"` and `"New: Clarinet + Piano"` *after* `"New: Single Melody"` in `ChromeHeaderView`'s `"jiwa ▾"` dropdown and `EmptyPresetView`, add them to `CommandPaletteView`, and accept `?preset=string-quartet` and `?preset=clarinet-piano` in `web/src/main.ts`. Never rename `"New: Single Melody"` or `"jiwa ▾"` (protects live oracle `pillar:mxl-web`).
  - **On-Canvas Part Controls (`onCanvasTokenView.ts`):** Existing E2E tests index `button.jiwa-token-chip` at `.nth(0..5)` (Title..Tempo). Append two `<select class="jiwa-token-chip">` controls *after* `clefSelect` (returning focus to `.jiwa-sheet` on change):
    1. `data-testid="part-instrument-select"` (`aria-label="Active Part Instrument"`): all 12 canonical `PartRole` options.
    2. `data-testid="part-transposition-select"` (`aria-label="Active Part Transposition"`): Concert C, Bb (`-2`), F (`-7`), Eb (`-9`), A (`-3`), Octave Down (`-12`), plus dynamic `Custom (...)` option for unlisted `.mxl` transpositions.
  - **Command Palette (`Cmd+K`) & Micro-HUD:** Add searchable `"Set Part Instrument: ..."` and `"Transpose Part: ..."` actions. Display `EnsemblePartBadgeSpec` (e.g. `in Bb (-2)`) in `CursorMicroHudView` *only* when the active part has non-zero transposition so Concert C views stay byte-identical.
  - **Pure domain module & ratchets:** Extract pure `web/src/editor/domain/ensemblePartPolicy.ts` (~150 LOC) handling active-part resolution, command building, written key math for `ChordVoicePolicy`, and sounding MIDI conversion for `AuditionChord`. Keep `editorSession.ts` `<= 500` LOC (479 -> ~486 LOC), `ports.ts` unchanged (15 interfaces, `<= 4` methods), `ChromeHeaderView` at `<= 6` header groups (`<= 40px`), and update `rehearsalState.ts` (`CHORAL_ARC_DEFAULTS`, `ROLE_TO_FOCUS`) for all 12 roles.

### Decision 6 (Challenge #7): WASM Payload Budget & Live Deployment Integrity
- Current `gzip -9 web/public/jiwa-core.wasm` is `1,997,889 B` (`1.91 MiB`) against the `2,621,440 B` (`2.5 MB`) hard ceiling (~623 KB headroom). Adding 6 roles, `PartTransposition`, 2 presets, 2 commands, and multi-signal XML inference adds `< 25 KB` gzipped, staying safely under `2.05 MiB`.
- Rebuilt `jiwa-core.wasm` retains Vite's build-time `?v=<sha256>` cache-busting query parameter and byte-identical CLI-WASM parity.

---

## 3. Prioritized User Stories (`US-1` – `US-7`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core` | Store 12 canonical `PartRole`s and `Part.Transpose` with backward-compatible JSON and `JW1` |
| **US-2** | **P0** | `score-core` | Create chamber presets and edit part instrument/transposition via undoable typed commands |
| **US-3** | **P0** | `musicxml-playback` | Infer all 12 roles via multi-signal metadata and round-trip `<transpose>` and written keys |
| **US-4** | **P0** | `musicxml-playback` | Compile 6 `InstrumentKind`s with clamped sounding MIDI and written-key ornaments |
| **US-5** | **P0** | `engraver-mei-playback` | Engrave Verovio transposing `<staffDef>`, per-staff written keys, and chamber `<staffGrp>` |
| **US-6** | **P0** | `engraver-mei-playback` | Validate and render all 6 instruments and 12 roles in Web Audio with zero new sample assets |
| **US-7** | **P0** | `web-editor-ensemble` | Expose String Quartet/Clarinet+Piano presets and part selectors with 100.0 oracle & live E2E |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-14`)

Every criterion below is strictly pass/fail and forms the independent black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

### Pure-Go Core, Presets & Typed Commands (`score-core`)
- **AC-1 (US-1 — 12 Canonical `PartRole`s & Staff-Count Rules):** `pkg/core/score/score.go` defines 12 `Role[A-Z]\w* PartRole =` constants (`soprano`, `alto`, `tenor`, `bass`, `piano`, `melody`, `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`), exceeding the oracle's `>= 9` gate. `IsVocal()` returns true strictly for `soprano|alto|tenor|bass` (`ChoralLinter` skips all instrumental parts and shifts vocal checks by `Transpose.Semitones()`). `RolePiano` enforces 2 staves while `RoleOrgan` validates cleanly with 1 or 2 staves.
- **AC-2 (US-1 — `Part.Transpose` Validation, Key Math, Clone/Diff & `JW1` Compat):** `PartTransposition` (`Diatonic`, `Chromatic`, `OctaveChange`) validates bounds (`[-14..14]`, `[-24..24]`, `[-2..2]`, total semitones `[-36..36]`, rejects non-nil zero structs), computes exact integer `Semitones()`, `DiatonicSteps()`, `FifthsDelta()`, and `WrittenKeySignature`/`ConcertKeySignature` wrapped to `[-7..+7]`, and survives `Part.Clone()`, `cloneScoreShallow()`, and `partsStructureEqual()`. Existing `.jiwa.json` fixtures and 5-column `#s=1.` links remain byte-compatible while transposed scores round-trip losslessly via JSON and 6-column `tr=<d>:<c>:<o>` `JW1` lines.
- **AC-3 (US-2 — New Chamber Presets, Typed Commands & Written-Key Entry):** `PresetStringQuartet` (Violin I, Violin II, Viola, Cello) and `PresetClarinetPiano` (Bb Clarinet `(-1,-2,0)` + Piano) construct valid scores via `NewPreset` and `InitEnsemblePresetCommand`. `pkg/core/score/command_ensemble.go` exports `SetPartInstrumentCommand` and `SetPartTranspositionCommand` registered in `UnmarshalCommand`, emitting `StructureChanged: true` patches with 1-step byte-identical Undo/Redo (including 1-staff -> `RolePiano` 2nd-staff synthesis and undo). `ActivePartKeySignature` governs `ResolveNearestOctaveForVoice`, `applyTransposeEvent`, and `dsl/lyric.go`.
- **AC-4 (US-1..US-2 — Core Purity & Protected-Path Guardrails):** `go test -race -count=1 ./...`, `TestStaticCorePurity`, and `bizwf ontology check` pass with zero external dependencies, zero `float64` outside allowlisted playback fields, `<= 4` interface methods, and zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

### MusicXML Interop & Multi-Instrument Playback (`musicxml-playback`)
- **AC-5 (US-3 — 4-Tier Multi-Signal Role Inference Across All 16 Corpus Scores):** `pkg/core/musicxml` decodes `<score-instrument>` and `<midi-instrument>` and classifies all 46 corpus parts accurately: string quartets (`mozart-k155`, `mozart-k458`, `haydn-op74no1`, `schumann-op41no1`) -> `[violin, violin, viola, cello]`; `corelli-op3no1-grave` -> `[violin, violin, organ]`; `weber-concertino-clarinet` -> `[clarinet, piano]`; `bach-bwv1.6` P1 -> `horn`; unnamed 2-staff scores (`verdi`, `mozart-k545`, `schumann-dichterliebe` P2) -> `piano`; and zero single-staff DAW-default `"Grand Piano"` parts misclassified as `RolePiano`.
- **AC-6 (US-3 — Lossless `<transpose>` & Written/Concert `<key>` Round-Trip):** Importing `weber-concertino-clarinet.mxl` preserves P1 `RoleClarinet`, `Transpose{-1, -2, 0}`, written pitches on AST events, concert `MeasureMap[0].KeySignature.Fifths == -3` (Eb major), and emits zero `WarnTranspositionApplied` or disallowed warnings. Exporting emits `<score-instrument>`, `<midi-instrument>` (for non-melody parts), per-part written `<key>` (including mid-score key changes), and `<transpose>` in bar 1, re-importing losslessly across all 16 corpus scores with preserved roles, transpositions, concert keys, and `>= 98%` tone retention. Updated `codec_test.go` verifies omitted `<diatonic>` handling, written AST pitch `C5`, concert key `-2`, and sounding playback MIDI `70`.
- **AC-7 (US-4 — 6 `InstrumentKind`s & Sounding MIDI Compilation):** `pkg/core/playback/playback.go` defines 6 `Instrument[A-Z]\w* InstrumentKind =` constants (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`, exceeding `>= 4`) and deterministically maps all 12 `PartRole`s. `playback.Compile` shifts notes, chords, grace notes, and ornament subdivisions by `Part.Transpose.Semitones()` clamped to `[21..108]`, matches ties and grace continuations on written MIDI before shifting, and initializes `newOrnamentRealizer` with `ActivePartKeySignature` so trills and turns follow the written key.

### Delegated Verovio MEI Engraving & Multi-Instrument Web Audio (`engraver-mei-playback`)
- **AC-8 (US-5 — Verovio 4.5.1 Transposing `<staffDef>`, Two-Mode `<scoreDef>` & Written Accidentals):** `web/src/contracts/` mirrors all 12 `PartRole`s, 6 `InstrumentKind`s, 5 `EnsemblePreset`s, `PartTranspositionDTO`, and new commands. Extracted `web/src/engraver/core/scoreDef.ts` emits `trans.diat`/`trans.semi`, per-staff written `keysig` (omitting `@keysig` on root and mid-score `<scoreDef>` whenever any part has non-zero `writtenDeltaFifths` to avoid Verovio 4.5.1's cancellation bug), and chamber `<staffGrp>` brackets/braces while keeping `meiSerializer.ts <= 500` LOC and `validate.ts < 420` LOC. `BarAccidentalState` initializes and resets per staff using each staff's written key signature.
- **AC-9 (US-5 — Golden Verovio Render & 100% 1:1 Hit-Map Bijection):** Rendering `weber-concertino-clarinet` (mixed Bb Clarinet + Piano), a mixed mid-score key-change fixture (`1f -> 0` verifying single natural cancellation), `mozart-k155-mvt1` (bracketed String Quartet), and `corelli-op3no1-grave` (1-staff Organ + bracketed Violins) in vendored Verovio 4.5.1 WASM produces **0 log warnings**, accurate per-staff `g.keySig` glyphs and `g.grpSym` brackets/braces, 100% 1:1 `HitMapCoverageSpec` bijection with positive bounding boxes, and passes `architectureBoundary.test.ts`.
- **AC-10 (US-6 — 6-Instrument Web Audio Playback & Zero Binary Asset Bloat):** `web/src/playback/**` accepts all 6 `InstrumentKind`s and 12 `PartRole`s with zero `ErrInvalidPlaybackPlan` errors. `audioCatalog.ts` requests 0 sample zones for `strings`/`woodwind`/`brass`/`organ`; `partMixBus.ts` skips vocal formant nodes for non-vocal roles; `synthFallbackVoice.ts` provides 6 distinct timbres; `hybridVoiceRenderer.ts` delegates non-sampled instruments cleanly to its synth delegate; `hotSwap.ts` checks `instrument` equality; `auditionVoice.ts` maps role waveforms; `web/src/playback/core/session.ts` stays `<= 500` LOC; and `purity.test.ts` passes with zero new audio files added to `web/public/`.

### WASM Bridge, Web Editor & Live Verification (`web-editor-ensemble`)
- **AC-11 (US-7 — WASM Parity & Payload Budget):** Rebuilt `web/public/jiwa-core.wasm` stays **`< 2,621,440 B` (`2.5 MB`) gzip-9** with updated `?v=<sha256>` cache-busting. `gate2Parity.test.ts` proves byte-identical CLI-WASM parity on `PresetStringQuartet`, `PresetClarinetPiano`, `SetPartInstrument`, `SetPartTransposition`, and `weber-concertino-clarinet.mxl` + `mozart-k155-mvt1.mxl` imports.
- **AC-12 (US-7 — Presets, On-Canvas Part Selectors, `Cmd+K` & Editor Ratchets):** `ChromeHeaderView`, `EmptyPresetView`, `CommandPaletteView`, and `web/src/main.ts` (`?preset=`) expose `New: String Quartet` and `New: Clarinet + Piano` without renaming `"jiwa ▾"` or `"New: Single Melody"`. `OnCanvasTokenView` appends `part-instrument-select` and `part-transposition-select` (`<select class="jiwa-token-chip">`) after `clefSelect` without shifting `button.jiwa-token-chip` indices `0..5` and restores canvas focus on change. `EnsemblePartPolicy` handles `SetPartInstrument`, `SetPartTransposition`, written-key chord stacking, and sounding audition MIDI while keeping `editorSession.ts <= 500` LOC, `ports.ts` at 15 interfaces (`<= 4` methods), `ChromeHeaderView <= 6` groups (`<= 40px`), and `rehearsalState.ts` updated for all 12 roles.
- **AC-13 (US-7 — Playwright Offline E2E `ac26-ensemble-instruments-transposition.spec.ts`):** End-to-end Chromium tests verify: (a) creating String Quartet and Clarinet + Piano via Empty Picker, File Dropdown, and `?preset=` renders 4 and 3 staves respectively with accurate exported JSON roles/transposition; (b) switching `part-instrument-select` and `part-transposition-select` updates rendered SVG `g.keySig`, Micro-HUD (`in Bb (-2)`), and Undo/Redo cleanly; (c) `Cmd+K` instrument/transposition actions + transposed chord entry produce written-key notes; (d) importing `weber-concertino-clarinet.mxl` and `mozart-k155-mvt1.mxl` renders `>= 20` positive-bbox `g.note` elements with preserved metadata and plays/stops cleanly with zero console/page errors; (e) header controls `<= 6` and `button.jiwa-token-chip` indices `0..5` remain intact.
- **AC-14 (All — Full Build, 100.0 Corpus Oracle & Live GitHub Pages Gate):** `go test -race -count=1 ./...`, `npm run typecheck && npm test && npm run build`, local Playwright E2E, `./scripts/goal-corpus-oracle.sh` (**`scores=16/16`, `pillars=8/8`, `threshold_ok=True`, `BIZWF_ORACLE_METRIC=100.0`**), and post-deploy `./scripts/goal-verify.sh` on live `https://edcariadhy.github.io/jiwa/` pass with zero console, page, or HTTP `>= 400` errors and zero forbidden-path edits.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`score-core`** | `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**` | 12 `PartRole`s, `PartTransposition`, `ActivePartKeySignature`, 2 presets, 2 commands, `JW1`, purity tests |
| **`musicxml-playback`** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**` | 4-tier role inference, lossless `<transpose>` + written/concert `<key>`, 6 `InstrumentKind`s, sounding MIDI |
| **`engraver-mei-playback`** | `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**` | Widened DTOs, `scoreDef.ts` transposing MEI + written accidentals, 6-instrument zero-bloat Web Audio |
| **`web-editor-ensemble`** | `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/editor/**`, `web/src/main.ts`, `web/e2e/**` | WASM rebuild & parity, `ensemblePartPolicy.ts`, presets, part `<select>`s, `Cmd+K`, HUD, Playwright E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Corpus & Pillars** | `scripts/goal-corpus-oracle.sh` | `16/16` scores, `8/8` pillars (`100.0`) | `threshold_ok=True` |
| **WASM Payload** | `gzip -9 web/public/jiwa-core.wasm` | `~1.93–2.03 MiB` (`1.91 MiB` base) | `< 2.5 MB` (`2,621,440 B`) |
| **Audio Assets** | New binary MP3/WAV samples added | `0 B` (lightweight synth timbres) | `0` new sample files |
| **Engraving** | Verovio 4.5.1 transposing warnings | `0` warnings, 100% 1:1 hit-map | `0` warnings, `< 4,000 ms` load |
| **Purity & LOC** | Go stdlib-only / TS core LOC / ISP | `0` ext deps, `<= 495` LOC, `<= 4` | All purity & boundary tests green |

### Build-vs-Buy & 12-Factor App Constraints
- **Build vs. Buy:** Delegate all Western transposing key-signature, cancellation-natural, clef, and chamber-bracket geometry strictly to vendored Verovio 4.5.1 WASM behind `EngraverPort`. Synthesize non-sampled instrument families (`strings`, `woodwind`, `brass`, `organ`) via lightweight deterministic Web Audio nodes rather than bundling multi-megabyte SoundFonts. Keep `pkg/core/**` 100% Go stdlib-only for CLI/WASM parity.
- **Stateless & Local-First (12-Factor):** Zero backend dependencies or external CDN requests; reproducible builds from pinned `go.mod` and `web/package-lock.json`; rebuilt `jiwa-core.wasm` retains Vite's build-time `?v=<sha256>` cache-buster to prevent JS-WASM version skew on GitHub Pages.

### Explicit Out-of-Scope Guardrails (Deferred Post-Goal)
- Downloading or bundling new MP3/WAV SoundFont sample banks for strings, woodwinds, brass, or organ.
- Unpitched percussion staves, 1-line percussion clefs, or `<transpose><double/>` (0 occurrences across all 16 corpus scores).
- Live global "Concert Pitch vs. Transposed Score" view toggle (can layer cleanly on `Part.Transpose` post-goal with zero AST changes).
- Mid-piece instrument changes (`<attributes><transpose>` changing mid-movement — 0 occurrences across all 16 corpus scores).
- *Notasi angka* lens UI and any edits to protected/forbidden paths: `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

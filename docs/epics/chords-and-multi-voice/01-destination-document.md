# 01. Destination Document — `chords-and-multi-voice`

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Workflow Track:** `--type swe` (multi-domain vertical slice: `score-core`, `musicxml-playback`, `engraver-mei`, `web-editor-chords`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently models every pitched event in `pkg/core/note/event.go` as a single monophonic `Pitch` (`KindNote`) and hard-caps every staff measure at **2 voices** across `pkg/core/score/part.go`, `pkg/core/score/span.go`, `pkg/core/score/apply_structure.go`, `web/src/contracts/score.ts`, `web/src/engraver/core/validate.ts`, `web/src/engraver/core/spanIndex.ts`, and `web/src/engraver/adapters/svgDomGeometryExtractor.ts`. Because of these two ceilings:
1. `pkg/core/musicxml/import_measure.go` fakes 2-note chords by shoving `<chord/>` tones into voice slot `1`, which **crashes** with `ErrInvalidScore: overlapping pinned spans in NormalizeGaps` whenever a staff has both a chord and a second voice — breaking **all 3 currently failing corpus imports** (`weber-concertino-clarinet`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`).
2. Any 3rd+ chord tone is dropped with `WarnChordTruncated` (548 warnings across `joplin-maple-leaf-rag`, `verdi-la-donna-e-mobile`, `mozart-k155-mvt1`, `schumann-op41no1-mvt2`, `mozart-k545-mvt1-expo`).
3. `import_measure.go` maps MusicXML `<voice>` numbers directly (`xn.Voice > 4` -> dropped), dropping **501 voices** with `WarnExtraVoiceDropped` on grand-staff scores (`verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`) that use standard MuseScore/MusicXML voice numbering (`5`, `6` on staff 2), and `export.go` hardcodes `voiceNum := sIdx*2 + vIdx + 1`.
4. `pkg/core/playback` cannot emit `>= 3` simultaneous pitches on a single staff from a chord event, `web/src/engraver` has no MEI `<chord>` serialization or 3–4 `<layer>` hit-map support, and `web/src/editor` has no typed same-staff chord editing commands or 4-voice navigation.

### Target Outcome & Exit Criterion
Deliver **true multi-note chord AST events** and **up to 4 voices per staff** end-to-end across Go core (`note`, `score`, `musicxml`, `playback`, `lint`), CLI/WASM, TypeScript contracts, delegated Verovio MEI engraving, and the Web UI editor — resolving all 3 `NormalizeGaps` corpus import failures, eliminating every `WarnChordTruncated` and `WarnExtraVoiceDropped` warning across all 16 corpus scores, and shipping the `chord` command family toward `pillar:editor-commands`.

- **Measurable Exit Criterion:**
  1. **Pure-Go Chord AST, 4-Voice Cap Lift & Typed Commands (`pkg/core/note`, `pkg/core/score`, `pkg/core/lint`):**
     - `note.Event` supports true multi-note chords (`2+` simultaneous pitches with deterministic ascending pitch order and deduplication) while preserving 100% backward compatibility with single-note `KindNote` events, `.jiwa.json` v1/v2 files, and `#s=...` rehearsal links.
     - Voice cap per staff is raised from `2` to `4` across `Measure.Validate()`, `Span.Validate()` (`voiceSlot` in `0..3`), `reconcileSpans()`, `AddVoiceCommand`, and `RemoveVoiceCommand` (supporting removal of any non-primary voice `1..3` with clean span reconciliation/remapping).
     - Typed `*Chord*Command` structs (e.g., `AddChordToneCommand`, `RemoveChordToneCommand`, `SetChordPitchesCommand` / `PutChordCommand`) are implemented with atomic undo/redo `Patch` semantics, JSON marshaling, and `go test -race -count=1 ./...` + `purity_test.go` green.
  2. **Lossless MusicXML Chord & 4-Voice Interop + Polyphonic Playback (`pkg/core/musicxml`, `pkg/core/playback`):**
     - All **16/16** corpus scores pass `import-xml -> validate -> compile-playback -> export-xml -> re-import` with **zero** `NormalizeGaps` errors, **zero** `WarnChordTruncated`, **zero** `WarnExtraVoiceDropped`, exact `parts` and `measureMap` counts, and `>= 98%` pitched tone retention (including partial chord ties in `weber-concertino-clarinet`, `schumann-dichterliebe-no2`, `haydn-op74no1-mvt3`, and `schumann-op41no1-mvt2`).
     - `pkg/core/playback` compiles multi-note chords into simultaneous `TimedEvent` entries (`>= 3` simultaneous playback pitches on a staff for 3+ tone chords in `joplin-maple-leaf-rag`, `mozart-k155-mvt1`, and `schumann-dichterliebe-no2`) with deterministic ordering and per-pitch tie coalescing.
  3. **Delegated Verovio MEI Engraving (`web/src/contracts`, `web/src/engraver`):**
     - `MeiSerializer` serializes multi-note chords as MEI `<chord xml:id="...">` (with per-tone `BarAccidentalState` resolution, lyrics, beaming, and ties) and up to 4 `<layer n="1..4">` elements per staff with clean stem-direction rules.
     - `EngraverInputSpec` lifts the voice cap to `4`, and `SvgDomGeometryExtractor` extracts `[id].chord` as the single AST `EventHitBox` (without double-counting Verovio's auto-generated child `<note>` IDs) and generalizes `layerN` to `1 | 2 | 3 | 4`, preserving `100%` 1:1 AST `eventId` hit-map bijection (`HitMapCoverageSpec` green).
  4. **WASM Bridge, Web Editor & Live Verification (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/e2e`):**
     - `web/src/editor` wires the typed `*Chord*Command` family (without colliding with `A–G` note entry or existing `X` SATB vertical `ChordStackSession`) and 4-voice navigation/creation/removal.
     - TypeScript typecheck, Vitest unit/WASM-parity tests, `gzip -9 jiwa-core.wasm < 2.5 MB` (Gate #2), Playwright E2E tests (asserting rendered SVG `g.chord` / `g.note` elements and hit-map coverage), and `./scripts/goal-verify.sh` on live GitHub Pages pass with zero console, page, or HTTP `>= 400` errors.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Option B & Ontology Purity (`docs/ontology.cue` — Protected, Do Not Modify):** `pkg/core/**` remains 100% Go stdlib-only (`INV-CORE-PURE`, `INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`, `INV-LINT-PURE`, `INV-DSL-PURE`) with exact rational beat arithmetic (`measure.Fraction` — zero `float64` outside `playback` seconds output fields) and `purity_test.go` passing.
2. **Delegated Engraving Only:** Western staff engraving remains strictly behind `EngraverPort` (Verovio WASM via MEI 5.0). Never build a custom Western staff engraver.
3. **Notation-Agnostic AST & Stable IDs:** Keep chord and voice semantics strictly notation-agnostic (pitch, rational duration, lyrics) with deterministic `measureId` / `voiceId` / `eventId` IDs so future *notasi angka* lenses and downstream slices (articulations, grace notes, repeats) layer on without AST redesign.
4. **Charter Path Guardrails (Hard Proof Gate):**
   - **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
   - **Forbidden Paths:** `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
   - **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
5. **Cache-Busted WASM Assets (`AGENTS.md`):** Rebuilt `jiwa-core.wasm` and `wasm_exec.js` retain build-time `?v=<sha256>` cache-busting query parameters.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires full-stack production changes across Go core (`note`, `score`, `musicxml`, `playback`, `lint`), CLI/WASM, TypeScript contracts, Verovio MEI engraver, and Web UI editor.
- **`fe_needed: true`**: Requires `ScoreDTO` / `Command` contract updates, Verovio MEI `<chord>` & 4-layer engraving + `SvgDomGeometryExtractor` hit-map updates, and Web UI chord-editing + 4-voice navigation controls & Playwright E2E coverage.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Multi-note chords and 4 voices per staff extend the AST data model, stateless codecs/serializers, and existing `EditorSession` command dispatch without introducing new multi-stage lifecycles, posture transitions, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code empirical probe across all 16 scores in `testdata/corpus/**` and an audit of `pkg/core/**` and `web/src/**` surfaced **seven concrete technical traps** that Stage 2 must resolve before implementation:

1. **Root Cause of All 3 `NormalizeGaps` Failures & Sparse MusicXML Voice IDs (`5`, `6` on Staff 2)**
   - *Empirical finding:* `import_measure.go` currently routes `<chord/>` notes into `vSlot = 1`, which directly collides with voice 2 on the same staff in `weber-concertino-clarinet`, `handel-lascia-chio-pianga`, and `schumann-dichterliebe-no2` (`overlapping pinned spans in NormalizeGaps`). Furthermore, our corpus probe revealed that grand-staff scores number left-hand voices as **`5` and `6`** (`handel-lascia-chio-pianga`: `{'1':['1','2'], '2':['5','6']}`; `verdi-la-donna-e-mobile`: `{'1':['1','2'], '2':['5','6']}`; `joplin-maple-leaf-rag`: `{'1':['1'], '2':['5','6']}`), NOT `3` and `4`. Hardcoding `xn.Voice > 4` drops 501 valid voices (`WarnExtraVoiceDropped`). Meanwhile, `export.go` hardcodes `voiceNum := sIdx*2 + vIdx + 1`, which will collide staff 0 voice 3 (`voiceNum=3`) with staff 1 voice 1 (`voiceNum=3`) once 4 voices per staff are supported.
   - *Challenge:* Simply raising the hardcoded check from `> 2` to `> 4` will STILL drop staff-2 voices `5` and `6` in Verdi, Handel, and Joplin!
   - *Required Stage 2 Decision:* Map distinct MusicXML `<voice>` IDs **dynamically per staff** into local voice slots `0..3` (deterministic ascending order) on import, group `<chord/>` notes onto the preceding note event in the same `(staff, voiceSlot)` rather than into a separate voice slot, and export `voiceNum := sIdx*4 + vIdx + 1` (1..4 for staff 0, 5..8 for staff 1).

2. **Partial Chord Ties Exist in 4 Corpus Scores (21 Occurrences)**
   - *Empirical finding:* Our corpus probe found partial chord ties (where only a subset of tones in a 2–4 note chord is tied to the next event) in `weber-concertino-clarinet` (12), `schumann-dichterliebe-no2` (5), `haydn-op74no1-mvt3` (2), and `schumann-op41no1-mvt2` (2). Currently `score.Span` (`SpanTie`) assumes a single pitch per `EventID` (`startSlot.event.Pitch.MIDI() != endSlot.event.Pitch.MIDI()`), rejects multiple outgoing/incoming ties on the same `EventID` (`tieOut[sp.StartEventID] || tieIn[sp.EndEventID]`), and `playback.Compile` coalesces the entire `EventID`.
   - *Challenge:* If a chord shares one `EventID` and `SpanTie` remains naive single-pitch event-to-event, `reconcileSpans()` will silently prune valid partial chord ties or `playback.Compile` will sustain untied chord tones.
   - *Required Stage 2 Decision:* Freeze chord-tie representation in `score.Span`, `reconcileSpans()`, `playback.Compile`, `musicxml` import/export, and `SpanIndex`/MEI `<tie>` (e.g., optional pitch-specific tie matching or per-MIDI pitch tie spans between two chord/note events) while preserving 100% backward compatibility with existing single-note `SpanTie` JSON.

3. **Canonical Chord AST Shape vs. Backward Compatibility (`KindNote` vs. `KindChord`)**
   - *Empirical finding:* `scripts/goal-corpus-oracle.sh:count_pitched_tones` accepts both `kind: "note"` with `pitch` and `kind: "chord"` with `pitches[]` (or `kind: "note"` with `pitches[]`). Existing `.jiwa.json` v1/v2 scores, `demoAbideWithMe.json`, `pkg/core/score/rehearsal_link.go`, `pkg/core/lint/lint.go`, `pkg/core/dsl/dsl.go`, and `pkg/core/score/apply_voicing.go` all inspect `ev.IsNote()` and `ev.Pitch`.
   - *Challenge:* Breaking the JSON shape of single-note events (`kind: "note"`, `pitch: {...}`) will break backward compatibility with Epic 1/2 `.jiwa.json` fixtures and `#s=...` rehearsal links; conversely, leaving `Pitch` and `Pitches` out of sync creates subtle dual-source-of-truth bugs across `lint`, `playback`, `musicxml`, and `engraver`.
   - *Required Stage 2 Decision:* Freeze the exact canonical representation in `pkg/core/note/event.go` and `web/src/contracts/score.ts` (including invariant: `KindNote` = 1 pitch in `Pitch`; `KindChord` = `>= 2` unique sorted pitches in `Pitches`, or unified `AllPitches()` / `IsPitched()` helpers), and define deterministic behavior when `RemoveChordToneCommand` reduces a 2-note chord back to a 1-note `KindNote` (preserving `EventID` and lyrics).

4. **Verovio MEI `<chord>` Hit-Map Bijection vs. `g.note` DOM Contract & Per-Tone Accidentals**
   - *Empirical finding:* `svgDomGeometryExtractor.ts` currently queries `[id].note, [id].rest, [id].mRest` and clamps `layerN` to `1 | 2`. In MEI 5.0, a chord serializes as `<chord xml:id="e_5" dur="4"><note pname="c" oct="4"/>...</chord>`, which Verovio renders as `<g class="chord" id="e_5">` containing child `<g class="note" id="note-...">` elements. Meanwhile, `BarAccidentalState.resolveMeasureVoices` returns only 1 `ResolvedAccidental` per `eventId`, and `MeiSerializer` only assigns `stem.dir` when `voiceCount === 2`.
   - *Challenge:* Querying `[id].note` indiscriminately will harvest Verovio's auto-generated child `<note>` IDs inside `<g class="chord">`, breaking `HitMapCoverageSpec` (`EventHitBox count !== AST event count`)! At the same time, `goal-corpus-oracle.sh` (`pillar:mxl-web`) counts `.jiwa-page svg g.note`, which still works because Verovio emits `g.note` children inside `g.chord`. Additionally, multi-pitch chords require per-pitch accidental resolution (including simultaneous same-step different-octave or split accidentals) and clean stem directions for 3–4 layers.
   - *Required Stage 2 Decision:* Freeze MEI `<chord>` serialization (child `<note>` accidental attributes, lyrics on `<chord>`, beaming of `<chord>`s, 3–4 layer `stem.dir` policy) and update `SvgDomGeometryExtractor` to extract `[id].chord` as the single AST `EventHitBox` (excluding nested `g.chord g.note` descendants from the event hit-map) and support `layerN: 1 | 2 | 3 | 4`.

5. **4-Voice Removal & Span `VoiceSlot` Remapping Invariants**
   - *Empirical finding:* `apply_structure.go` hardcodes `RemoveVoiceCommand` to `origM.Voices[1]` (`afterM.Voices = afterM.Voices[:1]`), and `span.go` rejects `sp.VoiceSlot` outside `{0, 1}`.
   - *Challenge:* Deleting voice index `1` when voices `[0, 1, 2]` exist shifts voice `2` down to index `1`, which will silently orphan every tie/slur `Span` with `VoiceSlot == 2` unless `RemoveVoiceCommand` remaps surviving `VoiceSlot` indices (and reverses that remap cleanly on Undo!).
   - *Required Stage 2 Decision:* Freeze `MaxVoicesPerStaff = 4` (`voiceSlot` in `0..3`), exact `RemoveVoiceCommand` deletion + span-slot remapping + undo/redo `Patch` invariants, and multi-voice bar-level `AutoTie` / `SetTimeSignature` behavior.

6. **Editor Chord Command Family & Keymap Hygiene vs. Existing SATB `ChordStackSession`**
   - *Empirical finding:* `web/src/editor/domain/chordStack.ts` already binds `X` to cross-staff SATB vertical chord stacking (`S->A->T->B`), which puts single notes on separate vocal staves. Meanwhile, `pillar:editor-commands` requires typed `*Chord*Command` structs in `pkg/core/score/command*.go` and matching `Chord` wiring in `web/src/editor/` (outside `__tests__`).
   - *Challenge:* Conflating cross-staff SATB `ChordStackSession` with same-staff multi-note chord entry — or binding a shortcut that collides with `A–G` note entry or `X` — will break existing Epic 2 workflows and E2E tests.
   - *Required Stage 2 Decision:* Freeze a collision-free keyboard/command-palette UX for same-staff chord-tone addition/removal (e.g., `Shift+A..G` or interval stack + `Cmd+K` chord actions) and 4-voice switching/creation/removal (`Alt+1..4` or voice cycle) while keeping `X` SATB `ChordStackSession` and `A–G` single-note entry 100% intact.

7. **Honest Scope Boundary vs. Composite `goal-corpus-oracle.sh` Pillar Checks**
   - *Empirical finding:* In `scripts/goal-corpus-oracle.sh`, `pillar:chords` and `pillar:multi-voice` require their target corpus scores (`joplin-maple-leaf-rag`, `mozart-k155-mvt1`, `schumann-dichterliebe-no2`, `weber-concertino-clarinet`, `handel-lascia-chio-pianga`, `verdi-la-donna-e-mobile`) to pass Part A with zero `WarnUnsupportedElement` for `grace`, `repeat`, `ending`, `articulations`, `ornaments`, `fermata`, `tuplet`, and `pedal` — which are explicitly scoped to **Slices 3–7**, NOT Slice 2!
   - *Challenge:* Treating the full composite `pillar:chords` / `pillar:multi-voice` green bit as achievable inside Slice 2 would force massive scope creep into Slices 3–7 (grace notes, repeats, articulations, tuplets, pedal).
   - *Required Stage 2 Decision:* Keep Slice 2 strictly scoped to **chords + 4 voices** and verify every Slice 2 chord/voice sub-criterion directly: `16/16` corpus scores import/validate/compile-playback/export/re-import with **0 `NormalizeGaps` errors**, **0 `WarnChordTruncated`**, **0 `WarnExtraVoiceDropped`**, `>= 3` simultaneous playback pitches on a staff, `<chord` in MEI + 1:1 hit-map bijection, `part.go` & `validate.ts` voice cap lifted to 4, typed `*Chord*Command` structs + Web UI wiring, and `./scripts/goal-verify.sh` green on live GitHub Pages.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Corpus 16/16 Chord & 4-Voice Round-Trip Gate (Go CLI):** Run `import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores and assert **0 `NormalizeGaps` errors**, **0 `WarnChordTruncated`**, **0 `WarnExtraVoiceDropped`**, `>= 98%` pitched tone retention, and `max_simul_staff >= 3` on `joplin-maple-leaf-rag`, `mozart-k155-mvt1`, and `schumann-dichterliebe-no2`.
2. **Gate 2 — Verovio MEI `<chord>` & 4-Layer Hit-Map Gate (Vitest/Node + WASM):** Render a golden 4-voice + 4-tone-chord MEI fixture (including partial chord ties, per-tone accidentals, and beamed chords) in Verovio WASM, verifying `HitMapCoverageSpec` 1:1 bijection, non-zero `EventHitBox` for every `g.chord`, `layerN` in `1..4`, and `gzip -9 jiwa-core.wasm < 2.5 MB`.
3. **Gate 3 — Web UI Chord/Voice E2E & Live Pages Verification:** Run Playwright E2E tests exercising same-staff chord entry/removal, 4-voice editing, and `.mxl` import of chord/multi-voice corpus scores (e.g., `joplin-maple-leaf-rag.mxl`, `weber-concertino-clarinet.mxl`), plus `./scripts/goal-verify.sh` on live GitHub Pages with zero console, page, or HTTP `>= 400` errors.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`chords-and-multi-voice`):**
- True multi-note chord AST events in `pkg/core/note` and `web/src/contracts/score.ts`, backward-compatible with single-note `KindNote` events, `.jiwa.json` v1/v2, and `#s=...` rehearsal links.
- Lifting staff voice cap from `2` to `4` across `pkg/core/score`, `pkg/core/musicxml`, `web/src/contracts`, `web/src/engraver`, and `web/src/editor`.
- Typed `*Chord*Command` structs in `pkg/core/score` with atomic undo/redo `Patch` support, plus 4-voice `AddVoiceCommand` / `RemoveVoiceCommand` with span-slot remapping.
- Per-staff dynamic MusicXML voice mapping (`0..3`), true `<chord/>` import/export, partial chord-tie handling, and `voiceNum := sIdx*4 + vIdx + 1` export numbering.
- Polyphonic `pkg/core/playback` compilation emitting simultaneous `TimedEvent`s per chord pitch with per-pitch tie coalescing.
- Delegated Verovio MEI `<chord>` & up to 4 `<layer>` serialization, per-tone accidental resolution, and `SvgDomGeometryExtractor` `[id].chord` + `layerN: 1..4` hit-map extraction.
- Web UI chord-tone editing & 4-voice navigation/creation/removal, WASM bridge parity, Vitest, and Playwright E2E tests.

**Explicitly Out of Scope (Deferred to Slices 3–8 of `corpus-mxl-ensemble-support`):**
- Articulations, fermatas, and ornaments (`pillar:articulations-fermata-ornaments`) — Slice 3.
- Grace notes (`pillar:grace-notes`) — Slice 4.
- Repeats, volta endings, and unrolled playback (`pillar:repeats-voltas`) — Slice 5.
- Expanded ensemble `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), and transposition UI (`pillar:ensemble-instruments-transposition`) — Slice 6.
- Tuplets, double-dotted durations, pedal, ottava, chord symbols, and metronome marks — Slice 7.
- Cross-staff chords (0 occurrences in the 16-score corpus) and heterorhythmic chords (0 occurrences in the 16-score corpus; represented via separate voices).
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, or `Makefile`.

### Planned Domain Fan-Out (Post-Design)
1. `score-core` (`pkg/core/note`, `pkg/core/score`, `pkg/core/lint`, `pkg/core/dsl`): chord AST event model, 4-voice cap lift, partial chord-tie span invariants, typed `*Chord*Command` family, `RemoveVoiceCommand` slot remapping, unit & purity tests.
2. `musicxml-playback` (`pkg/core/musicxml`, `pkg/core/playback`, `cmd/jiwa-cli`): per-staff dynamic voice mapping, `<chord/>` import/export, partial chord ties, polyphonic `TimedEvent` compilation & per-pitch tie coalescing, 16-score corpus round-trip tests.
3. `engraver-mei` (`web/src/contracts`, `web/src/engraver`): `ScoreDTO` chord & `voiceSlot: 0..3` contracts, `EngraverInputSpec` 4-voice lift, `MeiSerializer` `<chord>` + 4-layer + per-tone accidental serialization, `SvgDomGeometryExtractor` `[id].chord` & `layerN: 1..4` hit-map extraction, Verovio WASM Gate tests.
4. `web-editor-chords` (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/e2e`): WASM rebuild (`< 2.5 MB` gzipped) & parity tests, typed chord command wiring + 4-voice navigation/editing in Web UI, Vitest + Playwright E2E tests.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, musicxml-interop-specialist, music-engraving-specialist, web-audio-playback-engineer, notation-ux-keyboard-ergonomist]`

1. **`symbolic-music-ast-architect`**: Freezes the canonical chord AST representation (`KindChord` vs. `KindNote` backward compatibility), 4-voice cap lift (`voiceSlot: 0..3`), partial chord-tie `Span` invariants, `RemoveVoiceCommand` slot remapping, typed `*Chord*Command` family with atomic undo/redo, and `purity_test.go` / `docs/ontology.cue` compliance.
2. **`musicxml-interop-specialist`**: Designs per-staff dynamic `<voice>` -> slot `0..3` mapping (handling sparse voice IDs like `5`, `6` on staff 2), true `<chord/>` grouping that eliminates all 3 `NormalizeGaps` failures, partial chord-tie import/export, and `voiceNum := sIdx*4 + vIdx + 1` lossless round-trip across all 16 corpus scores.
3. **`music-engraving-specialist`**: Specifies MEI 5.0 `<chord xml:id="...">` serialization, per-chord-tone `BarAccidentalState` resolution, 3–4 `<layer>` stem-direction policy, and `SvgDomGeometryExtractor` `[id].chord` + `layerN: 1..4` extraction preserving 1:1 AST `eventId` hit-map bijection (`HitMapCoverageSpec`) without breaking `g.note` DOM assertions.
4. **`web-audio-playback-engineer`**: Designs polyphonic `TimedEvent` emission for multi-pitch chords (`>= 3` simultaneous pitches on a staff), deterministic pitch-sorted ordering, per-pitch tie coalescing for partial chord ties, and 1:1 `PlayheadSpan` tracking.
5. **`notation-ux-keyboard-ergonomist`**: Designs collision-free Web UI chord-tone editing and 4-voice navigation/creation/removal wired to the typed `*Chord*Command` family without shadowing `A–G` note entry or existing `X` SATB `ChordStackSession`, plus Playwright E2E coverage.

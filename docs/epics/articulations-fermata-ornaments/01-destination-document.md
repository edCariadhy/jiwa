# 01. Destination Document — `articulations-fermata-ornaments`

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Workflow Track:** `--type swe` (multi-domain vertical slice: `score-core`, `musicxml-playback`, `engraver-mei`, `web-editor-expression`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently has no AST, command, playback, MusicXML, MEI engraving, or Web UI representation for **articulations** (staccato, accent, strong-accent/marcato, tenuto), **fermatas**, or **ornaments** (trill, turn, mordent). In `pkg/core/musicxml/import_measure.go`, every `<articulations>`, `<fermata>`, and `<ornaments>` element inside `<notations>` falls through to `WarnUnsupportedElement` and is discarded. Across the 16-score benchmark corpus (`testdata/corpus/**`), this single gap accounts for **1,388 of the 1,698 remaining disallowed warnings (81.7%)**:
- `bach-bwv10.7` (16 fermatas), `bach-bwv101.7` (24 fermatas), and `mozart-k545-mvt1-expo` (1 ornament) are blocked **solely** by this slice.
- Eight additional corpus scores (`mozart-k155-mvt1`, `mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `schumann-op41no1-mvt2`, `weber-concertino-clarinet`, `handel-lascia-chio-pianga`, `verdi-la-donna-e-mobile`, `schumann-dichterliebe-no2`) lose 1,347 expression markings on import.
- `pillar:articulations-fermata-ornaments` is red (`meiSerializer.ts` lacks `<artic`, `<fermata`, and `<trill`/`<turn`/`<mordent>`), and `pillar:editor-commands` is stuck at `1/5` Go/Web command families (needs `>= 4/5` Go and `>= 3/5` Web).

### Target Outcome & Exit Criterion
Deliver **articulations, fermatas, and ornaments** end-to-end across Go core (`note`, `score`, `musicxml`, `playback`), CLI/WASM, TypeScript contracts, delegated Verovio MEI engraving, and the Web UI editor — eliminating all 1,388 `articulations`/`fermata`/`ornaments` warnings across the 16-score corpus, immediately unblocking 3 corpus scores (`bach-bwv10.7`, `bach-bwv101.7`, `mozart-k545-mvt1-expo`), turning `pillar:articulations-fermata-ornaments` green, and advancing `pillar:editor-commands` in both Go core and the Web editor.

- **Measurable Exit Criterion:**
  1. **Pure-Go AST & Typed Undoable Commands (`pkg/core/note`, `pkg/core/score`):**
     - `note.Event` represents canonical, deduplicated `Articulations` (`staccato`, `accent`, `marcato`, `tenuto`), `Fermata` (allowed on `KindNote`, `KindChord`, and `KindRest`), and `Ornaments` (`trill`, `turn`, `mordent`) with `omitempty` JSON serialization preserving 100% backward compatibility with v1/v2 `.jiwa.json` fixtures and `#s=...` rehearsal links.
     - Validated, undoable typed `*Command` structs for `Articulation`, `Fermata`, and `Ornament` live in `pkg/core/score/command*.go`, registered in `UnmarshalCommand`, with atomic `Patch` undo/redo semantics and `go test -race -count=1 ./...` + `purity_test.go` green.
  2. **Lossless MusicXML Round-Trip & Deterministic Playback (`pkg/core/musicxml`, `pkg/core/playback`):**
     - `pkg/core/musicxml` imports and exports `<articulations>`, `<fermata>`, and `<ornaments>` across all 16 corpus scores with **zero** `WarnUnsupportedElement` warnings for `articulations`, `fermata`, or `ornaments`, deduplicating repeated source tags (e.g., `haydn-op74no1-mvt3`) and preserving rest fermatas (e.g., `weber-concertino-clarinet` m37).
     - `pkg/core/playback` deterministically realizes staccato duration shortening, accent/marcato/tenuto velocity and sustain shaping, synchronized multi-part fermata hold extension, and key-aware diatonic trill/turn/mordent ornament realization with exact rational beat arithmetic (zero floating-point beat drift).
  3. **Delegated Verovio MEI 5.0 Engraving (`web/src/contracts`, `web/src/engraver`):**
     - `MeiSerializer` emits valid MEI 5.0 `<artic>` (inside `<note>`/`<chord>`), measure-level `<fermata>` (targeting notes, chords, rests, and `<mRest>`), and measure-level ornament tags (`<trill>`, `<turn>`, `<mordent>`) that Verovio renders cleanly while preserving 100% 1:1 AST `eventId` hit-map bijection (`HitMapCoverageSpec` green, valid non-zero bounding boxes for every `eventId`).
  4. **WASM Bridge, Web Editor & Live Verification (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/e2e`):**
     - `web/src/editor` provides collision-free keyboard shortcuts, Command Palette actions, and UI controls wired to the typed `Articulation`/`Fermata`/`Ornament` commands (matching `pillar:editor-commands` regex).
     - TypeScript typecheck, Vitest unit/WASM-parity tests, `gzip -9 jiwa-core.wasm < 2.5 MB` (Gate #2), Playwright E2E tests (exercising real user flows and asserting rendered SVG articulation/fermata/ornament elements), `./scripts/goal-corpus-oracle.sh` (`scores >= 7/16` including `bach-bwv10.7`, `bach-bwv101.7`, `mozart-k545-mvt1-expo`; `pillar:articulations-fermata-ornaments` green; `BIZWF_ORACLE_METRIC >= 37.5`), and `./scripts/goal-verify.sh` on live GitHub Pages pass with zero console, page, or HTTP `>= 400` errors.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Option B & Ontology Purity (`docs/ontology.cue` — Protected, Do Not Modify):** `pkg/core/**` remains 100% Go stdlib-only (`INV-CORE-PURE`, `INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`) with exact rational beat arithmetic (`measure.Fraction` — zero `float64` outside `playback` seconds output fields) and `purity_test.go` passing.
2. **Delegated Engraving Only:** Western staff engraving remains strictly behind `EngraverPort` (Verovio WASM via MEI 5.0). Never build custom staff-engraving glyphs or layout logic.
3. **Notation-Agnostic AST & Stable IDs:** Keep expression semantics strictly notation-agnostic on `Event` nodes with stable `eventId`s so downstream slices (grace notes, repeats, tuplets) and optional *notasi angka* lenses layer on without AST redesign.
4. **Charter Path Guardrails (Hard Proof Gate):**
   - **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
   - **Forbidden Paths:** `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
   - **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
5. **Cache-Busted WASM Assets (`AGENTS.md`):** Rebuilt `jiwa-core.wasm` and `wasm_exec.js` retain build-time `?v=<sha256>` cache-busting query parameters.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires full-stack production changes across Go core (`note`, `score`, `musicxml`, `playback`), CLI/WASM, TypeScript contracts, Verovio MEI engraver, and Web UI editor.
- **`fe_needed: true`**: Requires `EventDTO`/`Command` contract updates, Verovio MEI `<artic>`/`<fermata>`/`<trill>`/`<turn>`/`<mordent>` serialization, and Web UI keyboard shortcuts, Command Palette actions, toolbar/inspector controls, and Playwright E2E coverage.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Articulations, fermatas, and ornaments are stateless event-level attributes and atomic toggle/set commands dispatched through the existing `EditorSession` pipeline, with no new multi-stage lifecycles, posture transitions, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code empirical probe across all 16 scores in `testdata/corpus/**` and an audit of `pkg/core/**` and `web/src/**` surfaced **seven concrete technical traps** that Stage 2 must resolve before implementation:

1. **Fermatas on Rests & `NormalizeGaps` Silent Erasure (`weber-concertino-clarinet` m37)**
   - *Empirical finding:* Across the 16-score corpus, 52 fermatas appear (`50` on notes, **`2` on rests** in `weber-concertino-clarinet` m37). Today, `pkg/core/musicxml/import_measure.go` only passes `pn.ev.IsPitched()` into `note.Voice.NormalizeGaps(...)`, which discards every rest and regenerates fresh `KindRest` events. Fortunately, `note.Voice.NormalizeGaps` already supports pinning `KindRest` spans (`usedRestIDs[p.Event.EventID] = true`), so pinning fermata-bearing rests is safe.
   - *Challenge:* Modeling `Fermata` as pitched-only (like `Lyrics`) or forgetting to pin fermata-bearing rests during `NormalizeGaps` in `import_measure.go` (and `apply_event.go` / `apply_structure.go`) will silently erase `weber-concertino-clarinet`'s 2 rest fermatas and break lossless round-trip.
   - *Required Stage 2 Decision:* Allow `Fermata` on `KindNote`, `KindChord`, and `KindRest` (restricting `Articulations` and `Ornaments` to `IsPitched()`), and pin fermata-bearing rests (`ev.IsPitched() || ev.Fermata != nil`) during gap normalization unless explicitly overwritten.

2. **Duplicate Articulation Tags in Corpus (`haydn-op74no1-mvt3`) & Canonical Set Ordering**
   - *Empirical finding:* Corpus distribution is `staccato` (1,182), `accent` (91), `strong-accent(up)` (6), `trill-mark` (62), `turn` (2), and `fermata normal/upright` (52). Crucially, `haydn-op74no1-mvt3` m1–4 contains **7 notes with duplicate `<staccato/>` tags** inside the same `<articulations>` element (`['staccato', 'staccato']`). Meanwhile, the verification bar also includes `tenuto` and `mordent`.
   - *Challenge:* A single scalar articulation field cannot represent standard combinations (`staccato + accent`, `staccato + tenuto`), while naive strict validation without import-time deduplication will fail on `haydn-op74no1-mvt3`.
   - *Required Stage 2 Decision:* Freeze canonical, deduplicated, deterministically ordered enum slices on `note.Event`: `Articulations []ArticulationKind` (`staccato`, `accent`, `marcato`, `tenuto`), `Fermata *FermataKind` (e.g., `normal`, optional `angled`/`square` or `upright`/`inverted`), and `Ornaments []OrnamentKind` (`trill`, `turn`, `mordent`), with import-time deduplication and lossless MusicXML export (`<strong-accent type="up"/>` ↔ `marcato`, `<trill-mark/>` ↔ `trill`, `<turn/>` ↔ `turn`, `<mordent/>` / `<inverted-mordent/>` ↔ `mordent`).

3. **Multi-Part Ensemble Fermata Playback Synchronization Without Beat Drift**
   - *Empirical finding:* In `bach-bwv10.7` (16 fermatas = 4 simultaneous across SATB), `bach-bwv101.7` (24 fermatas = 6 simultaneous across SATB), and `weber-concertino-clarinet` m37 (fermata on rest in 2 parts, on note in another), fermatas occur simultaneously across parts or on a subset of parts.
   - *Challenge:* Extending `DurationBeat` on only the fermata-bearing voice would desynchronize parts in ensemble playback AND distort `totalDurationBeat` vs `written_dur` (which `pillar:repeats-voltas` relies on). Conversely, stretching `DurationSec` per-voice without shifting subsequent events across all parts causes voices to drift out of sync after the first fermata.
   - *Required Stage 2 Decision:* Freeze the exact fermata timing model in `pkg/core/playback`: compute a **global beat-interval hold map** in wall-clock seconds via exact `math/big.Rat` scaling (extending any beat slice overlapped by a fermata by a deterministic rational hold factor such as `3/2` or `2/1`), keeping `StartBeat`/`DurationBeat` strictly faithful to written rational beats and keeping `MeasureSpan`, `PlayheadSpan`, and `TimedEvent` `StartSec`/`DurationSec` 100% synchronized across all parts with zero floating-point beat drift.

4. **Key-Aware Diatonic Ornament Realization & Tied-Chain Staccato Shaping**
   - *Empirical finding:* The corpus has 62 trills (`mozart-k155-mvt1`, `mozart-k458-mvt2`, `weber-concertino-clarinet`, `mozart-k545-mvt1-expo`) and 2 turns (`weber-concertino-clarinet`).
   - *Challenge:* Hardcoding chromatic `+2` semitones for trills/turns/mordents produces out-of-key pitches (e.g., E4→F#4 in C major instead of E4→F4). Subdividing ornaments with `float64` introduces beat drift, and shortening a tied-chain start note for `staccato` instead of the release of the tied chain breaks legato ties.
   - *Required Stage 2 Decision:* Freeze deterministic playback realization rules:
     - `staccato`: shorten sounding duration by exact rational factor (e.g., `1/2`, applied to the sounding gate of the event/tied chain) without shifting `StartBeat` or `PlayheadSpan`.
     - `accent` / `marcato` / `tenuto`: deterministic velocity/gate shaping clamped to `[1..127]`.
     - `trill` / `turn` / `mordent`: subdivide pitched events using exact `measure.Fraction` slices into sequential `TimedEvent`s using **active `KeySignature` diatonic upper/lower neighbors** (defining chord ornament behavior cleanly), while maintaining 1:1 `PlayheadSpan` per AST `eventId`.

5. **MEI 5.0 Structural Rules (`<artic>` Child vs. Measure-Level `<fermata>`/`<trill>`/`<turn>`/`<mordent>`) & Hit-Map Bijection**
   - *Empirical finding:* `scripts/goal-corpus-oracle.sh` (`pillar:articulations-fermata-ornaments`) requires `<artic`, `<fermata`, and `<(trill|mordent|turn|ornam)` in `web/src/engraver/core/meiSerializer.ts`. In MEI 5.0 / Verovio, `<artic artic="stacc"/>` (space-separated tokens: `stacc`, `acc`, `marc`, `ten`) is a child element of `<note>` or `<chord>`, whereas `<fermata staff="N" startid="#e_id" place="above"/>`, `<trill>`, `<turn>`, and `<mordent>` are **measure-level control events** emitted after `</staff>` inside `<measure>` (supporting `<note>`, `<chord>`, `<rest>`, and `<mRest>`).
   - *Challenge:* Emitting `<fermata>` or `<trill>` as children of `<note>` violates MEI 5.0 and fails to render in Verovio; emitting colliding `xml:id`s on control events would break `SvgDomGeometryExtractor` and `HitMapCoverageSpec`.
   - *Required Stage 2 Decision:* Freeze exact MEI 5.0 serialization and attribute mapping in `MeiSerializer`, verify `<fermata>` on `<mRest>` and `<rest>` in Verovio WASM, and confirm `HitMapCoverageSpec` 1:1 AST `eventId` bijection remains 100% green.

6. **Typed Command Family, Undo/Redo `Patch` Purity & `pillar:editor-commands` Regex Contract**
   - *Empirical finding:* `scripts/goal-corpus-oracle.sh` (`pillar:editor-commands`) checks `pkg/core/score/command*.go` for `type (\w*Command) struct` matching `Articulation|Fermata|Ornament` and `web/src/editor/**/*.ts` (excluding `__tests__`) for `Articulation|Fermata|Ornament`.
   - *Challenge:* Mutating expression fields outside the `Command`/`Patch` pipeline breaks undo/redo atomicity, `Session.Apply`, WASM parity, and JSON backward compatibility.
   - *Required Stage 2 Decision:* Freeze typed command structs in `pkg/core/score/command_expression.go` (e.g., `ToggleArticulationCommand`, `SetFermataCommand`, `ToggleOrnamentCommand` or `Set*` equivalents), `UnmarshalCommand` registration, atomic undo/redo `Patch`, and full WASM/CLI round-trip parity.

7. **Collision-Free Keymap & UI Controls in `KeyIntentPolicy`**
   - *Empirical finding:* `web/src/editor/domain/keyIntentPolicy.ts` keeps `A–G` sacred (zero `Shift+A..G`), globally rejects `Alt+*`, and already binds `1–7`, `.`, `R`, `N`, `Q`, `X`, `V`, `T`, `S`, `<`, `>`, `I`, `[`, `]`, `Shift+P`, `Shift+M`, `=`, `-`, `0`, `` ` ``, `L`, `J`, `K`, `W`.
   - *Challenge:* Binding naive keys (`S`, `T`, `A`, `F`, `Alt+*`) will collide with existing bindings and break Epic 1/2/chords tests.
   - *Required Stage 2 Decision:* Freeze collision-free keyboard shortcuts (e.g., unassigned keys such as `Shift+S` staccato, `Shift+T` tenuto, `Shift+A` is forbidden so use e.g. `'`/`"` or `Shift+>` / `U` / `H` / `O` / `Y` / `Z`), Command Palette (`Cmd/Ctrl+K`) actions, and compact UI controls in `web/src/editor/` — verified with zero keymap collisions in Vitest and real-user Playwright E2E tests asserting rendered Verovio SVG expression elements.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Corpus 16-Score Expression Round-Trip & Playback Gate (Go CLI):** Run `import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores and assert **0 `WarnUnsupportedElement`** for `articulations`, `fermata`, or `ornaments`; `bach-bwv10.7`, `bach-bwv101.7`, and `mozart-k545-mvt1-expo` passing Part A (`>= 7/16` total scores); rest fermatas preserved in `weber-concertino-clarinet` m37; duplicate staccatos normalized in `haydn-op74no1-mvt3`; and deterministic playback shaping (staccato gate, accent/marcato velocity, synchronized fermata hold, diatonic trill/turn/mordent) passing `go test -race -count=1 ./...`.
2. **Gate 2 — Verovio MEI 5.0 Engraving & WASM Budget Gate (Vitest/Node + WASM):** Render a golden fixture containing all 4 articulations, stacked articulations, note/chord/rest/`mRest` fermatas, and trill/turn/mordent ornaments in Verovio WASM, asserting valid MEI `<artic>`, `<fermata>`, `<trill>`, `<turn>`, `<mordent>`, `HitMapCoverageSpec` 1:1 bijection with non-zero bounding boxes for every `eventId`, and `gzip -9 jiwa-core.wasm < 2.5 MB`.
3. **Gate 3 — Web Editor E2E, Corpus Oracle & Live Pages Gate:** Run Playwright E2E tests toggling articulations, fermatas, and ornaments via keyboard/palette/UI and asserting rendered SVG elements + undo/redo, run `./scripts/goal-corpus-oracle.sh` asserting `pillar:articulations-fermata-ornaments` green and `BIZWF_ORACLE_METRIC >= 37.5`, and verify `./scripts/goal-verify.sh` on live GitHub Pages with zero console, page, or HTTP `>= 400` errors.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`articulations-fermata-ornaments`):**
- Canonical `Articulations` (`staccato`, `accent`, `marcato`, `tenuto`), `Fermata` (on notes, chords, and rests), and `Ornaments` (`trill`, `turn`, `mordent`) on `note.Event` and `web/src/contracts/score.ts`, backward-compatible with v1/v2 `.jiwa.json` and `#s=...`.
- Validated, undoable typed `Articulation`, `Fermata`, and `Ornament` commands in `pkg/core/score` registered in `UnmarshalCommand`, CLI, and WASM.
- Lossless MusicXML `<articulations>`, `<fermata>`, and `<ornaments>` import (with tag deduplication and rest-fermata pinning) and export across all 16 corpus scores.
- Deterministic `pkg/core/playback` realization for staccato, accent, marcato, tenuto, synchronized multi-part fermatas, and key-aware diatonic trill/turn/mordent ornaments with zero floating-point beat drift.
- Delegated Verovio MEI 5.0 `<artic>`, `<fermata>`, `<trill>`, `<turn>`, and `<mordent>` serialization with 100% hit-map bijection.
- Web UI keyboard shortcuts, Command Palette actions, UI controls, WASM parity, Vitest, and Playwright E2E tests.

**Explicitly Out of Scope (Deferred to Slices 4–8 of `corpus-mxl-ensemble-support`):**
- Grace notes (`pillar:grace-notes`) — Slice 4.
- Repeats, volta endings, and unrolled playback (`pillar:repeats-voltas`) — Slice 5.
- Expanded ensemble `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), and transposition UI (`pillar:ensemble-instruments-transposition`) — Slice 6.
- Tuplets, double-dotted durations, pedal, ottava, chord symbols, and metronome marks — Slice 7.
- Rare/non-corpus articulation/ornament variants not needed for the corpus or core palette (e.g., jazz `doit`/`plop`/`scoop`/`falloff`, `schleifer`, `wavy-line` spanners spanning multiple bars) — gracefully ignored or mapped without blocking round-trip.
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, or `Makefile`.

### Planned Domain Fan-Out (Post-Design)
1. `score-core` (`pkg/core/note`, `pkg/core/score`): `Event` expression fields & validation, fermata-on-rest pinning in gap normalization, typed `Articulation`/`Fermata`/`Ornament` commands with atomic undo/redo `Patch`, `UnmarshalCommand` registration, unit & purity tests.
2. `musicxml-playback` (`pkg/core/musicxml`, `pkg/core/playback`, `cmd/jiwa-cli`): MusicXML `<articulations>`/`<fermata>`/`<ornaments>` import (dedup + rest-fermata pinning) & lossless export, deterministic playback realization (staccato, accent/marcato/tenuto, synchronized multi-part fermata holds, key-aware diatonic ornaments), 16-score corpus round-trip tests.
3. `engraver-mei` (`web/src/contracts`, `web/src/engraver`): `EventDTO` & command contracts, MEI 5.0 `<artic>`, measure-level `<fermata>` (including `<rest>`/`<mRest>`), and `<trill>`/`<turn>`/`<mordent>` serialization, Verovio WASM Gate & `HitMapCoverageSpec` tests.
4. `web-editor-expression` (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/e2e`): WASM rebuild (`< 2.5 MB` gzipped) & parity tests, collision-free `KeyIntentPolicy` shortcuts, Command Palette actions & UI controls wired to typed expression commands, Vitest + Playwright E2E tests.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, musicxml-interop-specialist, music-engraving-specialist, web-audio-playback-engineer, notation-ux-keyboard-ergonomist]`

1. **`symbolic-music-ast-architect`**: Freezes the canonical `Event` expression schema (`Articulations`, `Fermata` on pitched+rest events, `Ornaments`), deduplication/ordering invariants, fermata-rest pinning in `NormalizeGaps`, typed `Articulation`/`Fermata`/`Ornament` commands with atomic undo/redo `Patch`, and `purity_test.go` / `docs/ontology.cue` compliance.
2. **`musicxml-interop-specialist`**: Designs lossless `<articulations>`, `<fermata>`, and `<ornaments>` import/export across all 16 corpus scores, handling duplicate `<staccato/>` tags (`haydn-op74no1-mvt3`), rest fermatas (`weber-concertino-clarinet` m37), `<strong-accent>` ↔ `marcato`, and `<trill-mark>`/`<turn>`/`<mordent>` with zero `WarnUnsupportedElement` warnings.
3. **`music-engraving-specialist`**: Specifies MEI 5.0 `<artic>` child serialization on `<note>`/`<chord>` and measure-level `<fermata>`/`<trill>`/`<turn>`/`<mordent>` control events (including `<mRest>`/`<rest>` fermatas) in `MeiSerializer`, guaranteeing clean Verovio rendering and 100% 1:1 `HitMapCoverageSpec` bijection.
4. **`web-audio-playback-engineer`**: Designs exact-rational playback realization: staccato duration shortening (tied-chain aware), accent/marcato/tenuto velocity & sustain shaping, globally synchronized multi-part fermata holds via `math/big.Rat` wall-clock scaling (zero beat drift), and key-aware diatonic trill/turn/mordent subdivisions preserving 1:1 `PlayheadSpan`.
5. **`notation-ux-keyboard-ergonomist`**: Designs collision-free keyboard shortcuts (respecting sacred `A–G`, no `Alt+*`, and existing Epic 1–2/chords bindings), Command Palette actions, and UI controls for articulations, fermatas, and ornaments in `web/src/editor/`, plus Vitest and Playwright E2E verification.

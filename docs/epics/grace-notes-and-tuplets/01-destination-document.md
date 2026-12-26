# 01. Destination Document — `grace-notes-and-tuplets`

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Workflow Track:** `--type swe` (multi-domain vertical slice: `score-core`, `musicxml-playback`, `engraver-mei`, `web-editor-rhythm`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently has no canonical AST, typed command, playback realization, MusicXML codec, Verovio MEI engraving, or Web UI support for **grace notes** (acciaccatura / appoggiatura) or **tuplets / time-modification** (`3:2` triplets and arbitrary `actual:normal` ratios). Today:
- In `pkg/core/musicxml/import_measure.go`, every `<grace/>` note is skipped with `WarnUnsupportedElement:grace` (**89 warnings** across 5 corpus scores: `weber-concertino-clarinet` 34, `haydn-op74no1-mvt3` 30, `mozart-k155-mvt1` 18, `verdi-la-donna-e-mobile` 6, `mozart-k458-mvt2` 1).
- Every `<notations><tuplet>` element falls through to `WarnUnsupportedElement:tuplet` (**156 warnings** across 6 corpus scores: `weber-concertino-clarinet` 104, `haydn-op74no1-mvt3` 24, `verdi-la-donna-e-mobile` 14, `mozart-k458-mvt2` 6, `handel-lascia-chio-pianga` 6, `schumann-dichterliebe-no2` 2).
- Meanwhile, **258 `<time-modification>` notes** across those 6 scores have their `<duration>` imported as raw quantized division fractions (e.g., `341/4096`, `342/4096`, `118/4096` in `weber-concertino-clarinet` where `divisions=1024`), losing exact rational tuplet ratios (`1/12`, `3/104`, `3/88`) and corrupting MEI `<tuplet>` serialization and MusicXML round-trip.
- Together, these **245 warnings** are **100% of the remaining event-level disallowed warnings** across all 16 corpus scores:
  - 4 scores (`mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, `weber-concertino-clarinet`) are blocked **solely** by grace notes and/or tuplets.
  - 3 additional scores (`mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `verdi-la-donna-e-mobile`) lose 37 grace notes and 66 tuplet notes on import.
  - `pillar:editor-commands` is currently at `3/5` Go/Web command families (`chord`, `artic-ferm-orn`, `ensemble-inst-transp`) and needs `>= 4/5` Go (adding `Grace` turns it green immediately).

### Target Outcome & Exit Criterion
Deliver **grace notes** and **tuplets / time-modification** end-to-end across Go core (`note`, `score`, `musicxml`, `playback`), CLI/WASM, TypeScript contracts, delegated Verovio MEI engraving, and the Web UI editor — eliminating all 245 `grace`/`tuplet` warnings across the 16-score corpus, immediately unblocking 4 corpus scores (`11/16`), turning `pillar:editor-commands` green (`3/8` pillars, `BIZWF_ORACLE_METRIC >= 58.33`), and satisfying all grace-note engraving/codec prerequisites for `pillar:grace-notes`.

- **Measurable Exit Criterion:**
  1. **Pure-Go AST & Typed Undoable Commands (`pkg/core/note`, `pkg/core/score`):**
     - `note.Event` models grace notes (`acciaccatura` slashed / `appoggiatura` unslashed, with written display duration, **zero metric bar-capacity contribution**, and stable `eventId` — supporting single, consecutive multi-note runs, and end-of-measure trailing *Nachschlag* grace notes) and tuplet/time-modification metadata (`ActualNotes`, `NormalNotes`, optional `NormalType`/`Bracket`/`ShowNumber` and grouping boundaries) with exact rational `measure.Fraction` arithmetic and `omitempty` JSON backward compatibility.
     - Validated, undoable typed `*Grace*Command` (and tuplet command) structs live in `pkg/core/score/command*.go`, registered in `UnmarshalCommand`, with atomic `Patch` undo/redo semantics and `go test -race -count=1 ./...` + `purity_test.go` green.
  2. **Lossless MusicXML Round-Trip & Deterministic Playback (`pkg/core/musicxml`, `pkg/core/playback`):**
     - `pkg/core/musicxml` losslessly imports and exports `<grace/>` (preserving `slash="yes"` vs unslashed, written `<type>`, consecutive runs, trailing end-of-measure grace notes, and grace-anchored slurs), `<time-modification>`, and `<notations><tuplet>` (including tuplet rests and non-standard ratios `3:2`, `9:6`, `11:12`, `13:12`) across all 16 corpus scores with **zero** `WarnUnsupportedElement` warnings for `grace`, `tuplet`, or `time-modification`.
     - `pkg/core/playback` deterministically realizes grace notes without shifting the written metric beat grid (`totalDurationBeat` and `MeasureSpan` remain exact) and compiles tuplet events with exact rational timing (`math/big.Rat` — zero floating-point beat drift).
  3. **Delegated Verovio MEI 5.0 Engraving (`web/src/contracts`, `web/src/engraver`):**
     - `MeiSerializer` emits valid MEI 5.0 `grace="acc"` / `grace="unacc"` attributes on grace `<note>`/`<chord>` elements and grouped `<tuplet num="..." numbase="...">` containers (not single-note invisible wrappers) while maintaining **100% 1:1 AST `eventId` hit-map bijection** with valid non-zero bounding boxes (`HitMapCoverageSpec` green).
  4. **WASM Bridge, Web Editor & Live Verification (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/e2e`):**
     - `web/src/editor` exposes the `Grace` (and tuplet) command family via collision-free keyboard shortcuts, Command Palette actions, and UI controls (turning `pillar:editor-commands` green at `>= 4/5` Go and `>= 4/5` Web families).
     - TypeScript typecheck, Vitest unit/WASM-parity tests, `gzip -9 jiwa-core.wasm < 2.5 MB` (Gate #2), Playwright E2E tests (asserting rendered SVG grace notes and tuplets via real user flows), `./scripts/goal-corpus-oracle.sh` (`scores >= 11/16` including `mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, `weber-concertino-clarinet`; `pillars >= 3/8` with `mxl-web`, `articulations-fermata-ornaments`, `editor-commands` green; `BIZWF_ORACLE_METRIC >= 58.33`), and `./scripts/goal-verify.sh` on live GitHub Pages pass with zero console, page, or HTTP `>= 400` errors.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Option B & Ontology Purity (`docs/ontology.cue` — Protected, Do Not Modify):** `pkg/core/**` remains 100% Go stdlib-only (`INV-CORE-PURE`, `INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`) with exact rational beat arithmetic (`measure.Fraction` — zero `float64` in `measure`, `note`, `score`, `lint`, `dsl`, or `musicxml`) and `purity_test.go` passing.
2. **Delegated Engraving Only:** Western staff engraving remains strictly behind `EngraverPort` (Verovio WASM via MEI 5.0). Never build custom staff-engraving glyphs or layout logic.
3. **Notation-Agnostic AST & Stable IDs:** Every grace note and tuplet event carries a stable `eventId` and notation-agnostic rational/ornamental semantics so downstream slices (repeats/voltas, ensemble instruments) and optional *notasi angka* lenses layer on without AST redesign.
4. **Charter Path Guardrails (Hard Proof Gate):**
   - **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
   - **Forbidden Paths:** `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
   - **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
5. **Cache-Busted WASM Assets (`AGENTS.md`):** Rebuilt `jiwa-core.wasm` and `wasm_exec.js` retain build-time `?v=<sha256>` cache-busting query parameters.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires full-stack production changes across Go core (`note`, `score`, `musicxml`, `playback`), CLI/WASM, TypeScript contracts, Verovio MEI engraver, and Web UI editor.
- **`fe_needed: true`**: Requires `EventDTO`/command contract updates, Verovio MEI `grace=` and grouped `<tuplet>` serialization, and Web UI keyboard shortcuts, Command Palette actions, toolbar/inspector controls, and Playwright E2E coverage.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Grace notes and tuplets are stateless event/voice-level attributes and atomic undoable commands dispatched through the existing `EditorSession` pipeline, with no new multi-stage lifecycles, posture transitions, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code empirical audit of all 16 scores in `testdata/corpus/**` plus `pkg/core/**` and `web/src/**` uncovered **seven concrete technical traps** that Stage 2 must resolve before implementation:

1. **Trailing End-of-Measure Grace Notes (*Nachschlag*) & Multi-Note Grace Runs (`weber-concertino-clarinet`, `haydn-op74no1-mvt3`)**
   - *Empirical finding:* Across the corpus, 89 `<grace/>` notes appear (`33` slashed `slash="yes"`, `56` unslashed; written types `eighth` 37, `16th` 34, `32nd` 18). Consecutive runs reach 3 notes (`weber` max 3, `haydn` max 2). Crucially, **`weber-concertino-clarinet` has 8 grace notes at the very end of measures** (e.g., P1 m48, m84, m107 — 2 consecutive 16th grace notes *after* the final regular note in the measure, forming a trill termination before the barline).
   - *Challenge:* Modeling grace notes as a child slice attached only to a *following* host note inside the same measure will **fail on Weber's 8 trailing end-of-measure grace notes**. Conversely, modeling grace notes as first-class `Event`s in `Voice.Events` with zero metric bar contribution (`MetricDuration() == 0/1`) handles single grace notes, multi-note runs, and trailing *Nachschlag* uniformly — but requires auditing every site that iterates `Voice.Events` (`TotalDuration`, `OffsetOf`, `HasNotesPast`, `NormalizeGaps`, `SpanIntegritySpec`, `playback.compilePlan`, `MetricBeamPolicy`, `isWholeBarMRest`).
   - *Required Stage 2 Decision:* Freeze the canonical grace-note AST representation (first-class `Event` with `Grace *GraceMeta` and zero metric duration vs. alternative), guarantee `Voice.NormalizeGaps` uses `sort.SliceStable` (preventing zero-width grace notes from being reordered past their adjacent main note at equal metric offset), and verify Weber m48/m84/m107 round-trip losslessly.

2. **Grace-Anchored Slurs at Identical `onsetBeat` (`haydn-op74no1-mvt3`, `weber-concertino-clarinet`)**
   - *Empirical finding:* **30 grace notes carry `<slur>` notations** (`weber`: 18, `haydn`: 12), typically `<slur type="start"/>` on a grace note resolving to `<slur type="stop"/>` on the immediately following main note at the **exact same metric `onsetBeat`**.
   - *Challenge:* Today, both `pkg/core/score/validate.go` (`SpanIntegritySpec`) and `pkg/core/musicxml/reconcile.go` reject slurs where `start.onsetBeat.Cmp(end.onsetBeat) >= 0` as `"reversed or zero-length slur"`. Without event-index tie-breaking at equal `onsetBeat`, all 30 grace-to-main slurs will be dropped or fail `Score.Validate()`.
   - *Required Stage 2 Decision:* Freeze the exact span-ordering invariant for grace-anchored slurs (same-voice `(onsetBeat, eventIdx)` total order so a grace note preceding a main note at equal `onsetBeat` is strictly earlier) and confirm zero `WarnUnclosedSpan` regressions on `haydn-op74no1-mvt3` and `weber-concertino-clarinet`.

3. **MusicXML Integer `<duration>` Quantization vs. Exact Rational Tuplet Arithmetic (`weber-concertino-clarinet`)**
   - *Empirical finding:* Across 6 corpus scores, 258 `<time-modification>` notes appear with ratios **`3:2` (225)**, **`13:12` (13 in Weber m177)**, **`11:12` (11 in Weber)**, and **`9:6` (9 in Weber)**. In `weber-concertino-clarinet` (`divisions=1024`), MusicXML quantizes `3:2` eighth triplets as `<duration>` **`341, 342, 341`** (`sum=1024`) and `13:12` 32nd tuplets as **`118, 118, ..., 119`** (`sum=1536`).
   - *Challenge:* Today, `import_measure.go` computes `dur = xn.Duration / (4 * divisions)`, producing polluted fractions **`341/4096`**, **`342/4096`**, and **`118/4096`**! Feeding `341/4096` into `DurationSpec.fromRational` emits broken `<tuplet num="4096" numbase="2728">` in MEI, and destroys exact rational timing. Computing exact rational duration from `<type>` + `<dot>` + `<time-modification>` (`writtenDur * normalNotes / actualNotes`) yields exact **`1/12`** (`1/8 * 2/3`) and **`3/104`** (`1/32 * 12/13`), whose sums equal exact bar capacity (`3/12 = 1/4`, `39/104 = 3/8`) — and whose export `divisions` (`lcm` of reduced denominators) stays a clean small integer (`3432`) without `int64` overflow.
   - *Required Stage 2 Decision:* Freeze the exact MusicXML tuplet duration-derivation and fallback policy (use exact `writtenTypeDur * normalNotes / actualNotes` when `<type>` and `<time-modification>` are present and sum consistently within the measure; guard against `int64` `lcm` overflow in `computeExportDivisions`) and verify all 6 tuplet corpus scores validate with exact bar capacity and lossless round-trip.

4. **Tuplet Rests & `NormalizeGaps` Erasure (`weber-concertino-clarinet` m81, m83)**
   - *Empirical finding:* `weber-concertino-clarinet` m81 and m83 contain **3 tuplet rests** (each is a `3:2` eighth rest carrying `<tuplet type="start"/>` as the first member of a triplet).
   - *Challenge:* Today, `import_measure.go` only pins pitched events and fermata rests when calling `NormalizeGaps`. Unpinned tuplet rests would be discarded and regenerated by `DecomposeRests` (which only decomposes dyadic powers of 2!), breaking `1/12` bar capacity and erasing `<tuplet type="start"/>`.
   - *Required Stage 2 Decision:* Allow tuplet metadata on `KindRest` (as well as `KindNote`/`KindChord`), pin tuplet-bearing rests (`ev.Tuplet != nil`) in `NormalizeGaps` alongside fermata rests, and verify `weber-concertino-clarinet` m81/m83 round-trip with exact `1/12` rest durations and `<tuplet type="start"/>`.

5. **Grace-Note Playback Stealing Without Shifting the Written Beat Grid**
   - *Empirical finding:* `pkg/core/playback` maintains exact `MeasureSpan` and `PlayheadSpan` alignment with `totalDurationBeat == written_dur` (which `pillar:repeats-voltas` and `fermata.go` rely on). Grace notes occur before main notes (`mozart-k155`, `haydn`, `verdi`, `weber`) and at measure ends (`weber` m48/m84/m107).
   - *Challenge:* Advancing `pos` by a grace note's written duration would corrupt `TotalDurationBeat` and desynchronize all parts. Conversely, omitting grace notes from `Plan.Events` makes them silent, while naive negative `StartSec` at beat 0 of measure 0 produces invalid negative timestamps.
   - *Required Stage 2 Decision:* Freeze deterministic grace-note playback realization:
     - Zero impact on `TotalDurationBeat`, `MeasureSpan`, or main-note written `StartBeat`.
     - Deterministic wall-clock/rational stealing: **acciaccatura (slashed)** steals a short fixed/capped slice (e.g., pre-beat or rapid on-beat attack clamped at `StartSec >= 0`), **appoggiatura (unslashed)** steals a deterministic rational fraction of the following main note (e.g., `1/2`, or `1/3` on dotted notes) when a host note follows in the same voice, and **trailing end-of-measure grace notes** steal from the tail of the preceding note in the voice.
     - Tuplet events compile directly via their exact rational `StartBeat`/`DurationBeat` through the existing `math/big.Rat` `beatToSec` pipeline with zero beat drift.

6. **MEI 5.0 `grace=` Attributes, Grouped `<tuplet>` Containers & 1:1 Hit-Map Bijection**
   - *Empirical finding:* `scripts/goal-corpus-oracle.sh` (`pillar:grace-notes`) checks `web/src/engraver/core/meiSerializer.ts` for `"grace="`. Meanwhile, `web/src/engraver/core/duration.ts` (`DurationSpec.wrapXml`) currently wraps **every single non-dyadic note** in its own invisible `<tuplet num="..." numbase="..." bracket.visible="false" num.visible="false">`, which prevents real tuplet brackets/numerals and breaks beaming across tuplet groups.
   - *Challenge:* Wrapping each triplet note individually produces 3 separate invisible tuplets instead of one `<tuplet num="3" numbase="2">` group; beaming a grace note inside a regular `<beam>` or failing to handle a whole-bar measure that contains a grace note (`isWholeBarMRest`) breaks Verovio rendering; and any grace `<note>` whose `xml:id` doesn't map 1:1 to `ev.eventId` fails `HitMapCoverageSpec`.
   - *Required Stage 2 Decision:* Freeze MEI 5.0 serialization rules in `MeiSerializer`:
     - Emit `grace="acc"` (slashed) or `grace="unacc"` (unslashed) with written `dur="..."` on grace `<note>`/`<chord>` (grouping consecutive multi-note grace runs in `<beam>` if desired without mixing into main-note beams, and keeping `xml:id` equal to `ev.eventId`).
     - Group contiguous tuplet events sharing a tuplet span/group into a single `<tuplet num="..." numbase="..." bracket.visible="..." num.visible="...">` container (with inner `<beam>` where appropriate and fallback for isolated non-dyadic durations), using each event's written `dur`/`dots` rather than its scaled rational duration.
     - Verify Verovio WASM renders all grace notes and tuplets (`3:2`, `13:12`, tuplet rests, trailing grace notes) with **100% 1:1 AST `eventId` hit-map bijection** (`HitMapCoverageSpec` green).

7. **Typed `Grace` (and Tuplet) Commands, `pillar:editor-commands` & Collision-Free Keymap**
   - *Empirical finding:* `scripts/goal-corpus-oracle.sh` (`pillar:editor-commands`) checks `pkg/core/score/command*.go` for `type (\w*Command) struct` matching `Grace` and `web/src/editor/**/*.ts` (excluding `__tests__`) for `Grace`. Adding `Grace` advances both Go and Web from `3/5` to **`4/5`**, turning `pillar:editor-commands` green. In `web/src/editor/domain/keyIntentPolicy.ts`, `A–G` are sacred (zero `Shift+A..G`), `Alt+*` is globally rejected, and `1–7`, `Shift+2..8`, `.`, `R`/`Shift+R`, `N`, `Q`, `X`, `V`/`Shift+V`, `T`/`Shift+T`, `S`/`Shift+S`, `U`/`Shift+U`, `H`, `O`/`Shift+O`, `<`, `>`, `I`/`Shift+I`, `[`, `]`, `Shift+P`, `Shift+M`, `=`, `-`, `0`, `` ` ``, `L`, `J`/`Shift+J`, `K`/`Shift+K`, `W`/`Shift+W` are already bound.
   - *Challenge:* Binding naive keys (`G`, `Shift+G`, `T`, `3`, `Shift+3`, `Alt+*`) collides with sacred pitch entry, tie/tenuto, duration slot 3, or chord-interval stacking. Completely unassigned keys in Arrange mode include `Z`/`Shift+Z`, `Y`/`Shift+Y`, `/` (`Slash`), `;`, `'`, `Shift+N`, `Shift+H`, `Shift+L`, `P`, `M`.
   - *Required Stage 2 Decision:* Freeze typed Go commands (`InsertGraceNoteCommand` / `ToggleGraceCommand` / `RemoveGraceNoteCommand`, plus `SetTupletCommand` / `ToggleTupletCommand` or `ApplyTupletCommand`) with atomic undo/redo `Patch`, WASM/CLI parity, and collision-free `KeyIntentPolicy` shortcuts, Command Palette actions, and UI controls in `web/src/editor/`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Corpus 16-Score Grace & Tuplet Round-Trip + Playback Gate (Go CLI):** Run `import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores and assert **0 `WarnUnsupportedElement`** for `grace`, `tuplet`, or `time-modification`; `mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, and `weber-concertino-clarinet` all passing Part A (`>= 11/16` total scores); trailing grace notes (`weber` m48/m84/m107), grace slurs (`haydn`/`weber`), tuplet rests (`weber` m81/m83), and `13:12`/`11:12`/`9:6` tuplets preserved with exact rational durations; and deterministic playback passing `go test -race -count=1 ./...`.
2. **Gate 2 — Verovio MEI 5.0 Engraving & WASM Budget Gate (Vitest/Node + WASM):** Render a golden fixture containing acciaccatura (`grace="acc"`), appoggiatura (`grace="unacc"`), multi-note grace runs, trailing end-of-measure grace notes, `3:2` triplets (including tuplet rest), and `13:12` tuplets in Verovio WASM, asserting valid MEI `grace=` and grouped `<tuplet num= numbase=>`, `HitMapCoverageSpec` 1:1 bijection with non-zero bounding boxes for every `eventId`, and `gzip -9 jiwa-core.wasm < 2.5 MB`.
3. **Gate 3 — Web Editor E2E, Corpus Oracle & Live Pages Gate:** Run Playwright E2E tests inserting/toggling grace notes and tuplets via keyboard/palette/UI and asserting rendered Verovio SVG grace notes and tuplets + undo/redo, run `./scripts/goal-corpus-oracle.sh` asserting `scores >= 11/16`, `pillars >= 3/8` (`mxl-web`, `articulations-fermata-ornaments`, `editor-commands` green), zero grace/tuplet warnings across all 16 scores, and `BIZWF_ORACLE_METRIC >= 58.33`, and verify `./scripts/goal-verify.sh` on live GitHub Pages with zero console, page, or HTTP `>= 400` errors.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`grace-notes-and-tuplets`):**
- Grace-note AST model (`acciaccatura` slashed / `appoggiatura` unslashed, written duration, zero metric bar contribution, stable `eventId`, multi-note runs, end-of-measure trailing grace notes, grace-anchored slurs) on `note.Event` and `web/src/contracts/score.ts`, backward-compatible with existing `.jiwa.json` and `#s=...`.
- Tuplet / time-modification AST model (`ActualNotes`, `NormalNotes`, optional `NormalType`, display/bracket/grouping metadata, supported on notes, chords, and rests) with exact rational `measure.Fraction` durations.
- Validated, undoable typed `*Grace*Command` and tuplet commands in `pkg/core/score`, registered in `UnmarshalCommand`, CLI, and WASM.
- Lossless MusicXML `<grace/>`, `<time-modification>`, and `<notations><tuplet>` import (with exact rational derivation and tuplet-rest pinning) and export across all 16 corpus scores.
- Deterministic `pkg/core/playback` realization for acciaccatura, appoggiatura, trailing grace notes (without shifting written beat grid), and exact-rational tuplet events.
- Delegated Verovio MEI 5.0 `grace="acc"`/`grace="unacc"` and grouped `<tuplet num="..." numbase="...">` serialization with 100% 1:1 hit-map bijection.
- Web UI collision-free keyboard shortcuts, Command Palette actions, UI controls, WASM parity, Vitest, and Playwright E2E tests.

**Explicitly Out of Scope (Deferred to Remaining Slices of `corpus-mxl-ensemble-support`):**
- Repeats, volta endings, and unrolled playback (`pillar:repeats-voltas`, which will also flip `pillar:grace-notes` green once `schumann-op41no1-mvt2` and `joplin-maple-leaf-rag` pass).
- Expanded ensemble `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), and transposition UI (`pillar:ensemble-instruments-transposition`).
- Nested tuplets (0 occurrences across all 16 corpus scores — validate cleanly or reject with clear domain error rather than adding speculative nested-tuplet complexity).
- Pedal, ottava, chord symbols, and metronome marks (0 disallowed warnings in current 16-score corpus audit).
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, or `Makefile`.

### Planned Domain Fan-Out (Post-Design)
1. `score-core` (`pkg/core/note`, `pkg/core/score`): `Event` grace-note & tuplet schema/validation, zero-metric-duration accounting across `Voice`/`SpanIntegritySpec`/`NormalizeGaps` (`sort.SliceStable`, tuplet-rest pinning, equal-beat grace-slur ordering), typed `*Grace*Command` and tuplet commands with atomic undo/redo `Patch`, `UnmarshalCommand` registration, unit & purity tests.
2. `musicxml-playback` (`pkg/core/musicxml`, `pkg/core/playback`, `cmd/jiwa-cli`): MusicXML `<grace/>`, `<time-modification>`, and `<notations><tuplet>` import (exact rational derivation, trailing grace notes, tuplet-rest pinning, grace slurs) & lossless export (overflow-safe `divisions`), deterministic grace-note stealing & exact-rational tuplet playback compilation, 16-score corpus round-trip tests.
3. `engraver-mei` (`web/src/contracts`, `web/src/engraver`): `EventDTO` & command contracts, MEI 5.0 `grace="acc"`/`grace="unacc"` and grouped `<tuplet num="..." numbase="...">` serialization (updating `DurationSpec`/`MetricBeamPolicy`/`isWholeBarMRest`), Verovio WASM Gate & `HitMapCoverageSpec` 1:1 bijection tests.
4. `web-editor-rhythm` (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/e2e`): WASM rebuild (`< 2.5 MB` gzipped) & parity tests, collision-free `KeyIntentPolicy` shortcuts, Command Palette actions & UI controls wired to typed `Grace` and tuplet commands, Vitest + Playwright E2E tests.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, musicxml-interop-specialist, music-engraving-specialist, web-audio-playback-engineer, notation-ux-keyboard-ergonomist]`

1. **`symbolic-music-ast-architect`**: Freezes the canonical `Event` grace-note and tuplet/time-modification schema, zero-metric-duration invariants across `Voice`/`NormalizeGaps`/`SpanIntegritySpec` (including trailing end-of-measure grace notes, tuplet-rest pinning, and equal-beat grace-anchored slurs), typed `*Grace*Command` and tuplet commands with atomic undo/redo `Patch`, and `purity_test.go` / `docs/ontology.cue` compliance.
2. **`musicxml-interop-specialist`**: Designs lossless `<grace/>` (slashed/unslashed, multi-note runs, Weber trailing *Nachschlag*, grace slurs), `<time-modification>`, and `<notations><tuplet>` import/export across all 16 corpus scores, resolving MusicXML integer `<duration>` quantization (`341/342/341`, `118/119`) into exact rational fractions (`1/12`, `3/104`, `3/88`, `1/6`) and overflow-safe export `divisions` with zero disallowed warnings.
3. **`music-engraving-specialist`**: Specifies MEI 5.0 `grace="acc"`/`grace="unacc"` serialization (including consecutive grace runs and `isWholeBarMRest` interaction) and grouped `<tuplet num="..." numbase="...">` containers in `MeiSerializer`, replacing single-note invisible wrappers while guaranteeing clean Verovio rendering and 100% 1:1 `HitMapCoverageSpec` bijection.
4. **`web-audio-playback-engineer`**: Designs deterministic grace-note playback realization (acciaccatura, appoggiatura, trailing end-of-measure *Nachschlag*, clamped at `StartSec >= 0`) without shifting the written metric beat grid (`TotalDurationBeat`/`MeasureSpan` invariant), plus exact-rational tuplet timing via `math/big.Rat` with zero beat drift.
5. **`notation-ux-keyboard-ergonomist`**: Designs collision-free keyboard shortcuts (respecting sacred `A–G`, no `Alt+*`, and existing Epic 1–3 bindings), Command Palette actions, and UI controls for grace notes and tuplets in `web/src/editor/` (turning `pillar:editor-commands` green), plus Vitest and Playwright E2E verification.

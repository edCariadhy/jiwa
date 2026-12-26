# 02b. Epic PRD — `repeats-and-voltas`

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(matches sidecar state; no new screens or wireframes; surgical Web UI repeat, volta, and barline shortcuts, Command Palette actions, Micro-HUD badges, and Verovio MEI engraving are fully specified below)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `score-core`, `musicxml-playback`, `engraver-mei`, `web-editor-repeats`  
> **Research Council Roster:** Product Manager, Software Architect, Symbolic Music AST Architect, MusicXML Interop Specialist, Music Engraving Specialist, Web Audio Playback Engineer, Notation UX & Keyboard Ergonomist

---

## In Three Sentences

Today `jiwa` ignores every repeat sign, volta ending bracket, and structural barline on import, which leaves five classical and ragtime scores failing and blocks four of the five remaining quality pillars. This epic adds barline repeats, single- and multi-bar volta endings, structural barlines, and deterministic unrolled playback across the pure-Go core, MusicXML codec, Verovio engraving layer, and keyboard-first Web editor. Existing files and rehearsal links stay backward-compatible, while Da Capo or Dal Segno navigation jumps and expanded orchestral instrument families remain deferred.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Slice** | Vertical Slice 5 of `corpus-mxl-ensemble-support` (repeats, voltas, and barlines) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false` (surgical canvas UX), `state_diagram_needed: false` |
| **Canonical AST** | Orthogonal `barlineLeft`, `barlineRight`, `repeatTimes`, and grouped `volta` on `MeasureMeta` |
| **Playback Model** | Pure deterministic unrolling with cycle guard, step-indexed spans, and jump-safe ties |
| **MEI & Editor UX** | Verovio `rptstart` / `rptend` / `<ending>`; `{` `}` `;` `'` `Shift+L` + `Cmd+K` |
| **Out of Scope** | D.C./D.S./Segno/Coda jumps, mid-bar barlines, expanded instruments, protected file edits |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement
Classical minuets, scherzos, opera arias, and ragtime pieces rely on repeat signs, first- and second-ending brackets, and section barlines to define musical form. Today, four coupled gaps block every repeat and volta workflow across `jiwa`:

1. **Five corpus scores fail solely on repeats:** `import.go` emits 23 unsupported `repeat` warnings across Mozart K.458 mvt. 2, Haydn Op. 74 No. 1 mvt. 3, Schumann Op. 41 No. 1 mvt. 2, Verdi's *La donna è mobile*, and Joplin's *Maple Leaf Rag*. Meanwhile, all 27 `<ending>` tags and 52 `<bar-style>` tags are silently discarded and never exported.
2. **Four oracle pillars stay blocked:** Because those five scores fail, four of the five remaining feature pillars stay red — chords, multi-voice, grace notes, and repeats-voltas — capping the corpus score at 11 of 16.
3. **Linear playback assumes one pass per bar:** The playback compiler keys timing, fermatas, ties, dynamics, and grace notes by written measure index and assumes each bar plays once. Naively emitting repeated written indices breaks `planValidation.ts`, which requires strictly sequential `measureIndex` values.
4. **Missing engraving and editor commands:** The MEI serializer emits no repeat barlines or `<ending>` containers, and neither Go core nor the Web editor exposes typed repeat, volta, or barline commands.

### Concrete Worked Example (Schumann Op. 41 No. 1 mvt. 2 & Joplin *Maple Leaf Rag*)
1. **Import real multi-section scores:** Arranger "Budi" opens Schumann's String Quartet Op. 41 No. 1 mvt. 2 (4-bar first ending on bars 48–51, open second ending on bar 52, double barlines, and ties crossing repeat barlines at bars 35–36 and 51–52) and Joplin's *Maple Leaf Rag* (pickup bar plus four repeated strains, including an implicit second ending on bar 18).
2. **Normalize and validate without warnings:** The MusicXML importer maps every barline style, repeat sign, and volta span onto `MeasureMeta` with zero repeat or ending warnings. Orphan closing ending tags in Mozart K.458 and Haydn Op. 74 No. 1 normalize cleanly into first endings before explicit second endings.
3. **Unroll playback deterministically:** The playback engine expands repeats using exact rational fractions with a bounded cycle guard, turning Joplin's 85 written bars into 145 unrolled steps and Schumann's 83 bars into 103 steps. Ties break cleanly across repeat jumps while staying unbroken when pass 2 continues straight from bar 35 to bar 36.
4. **Engrave via delegated Verovio MEI 5.0:** The engraver writes standard barline attributes (`rptstart`, `rptend`, `dbl`, `end`) and wraps contiguous volta bars in `<ending>` containers. Verovio renders repeat dots, merged back-to-back repeat barlines, and volta brackets with 100% 1:1 event hit-map accuracy.
5. **Edit repeats fast from the keyboard:** Budi presses `{` or `}` to toggle repeat start or end on the active bar, `;` to cycle first or second endings, `'` to cycle double or final barlines, and `Shift+L` to clear a volta. Every edit undoes cleanly in one atomic step.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Slice 5 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Arranger / Pianist ("Budi")** | Desktop browser on macOS or Linux | Import classical and ragtime scores with full repeat form and edit endings fast | 16/16 corpus fidelity, unrolled playback, `{` `}` `;` `'` `Shift+L` + `Cmd+K` |
| **CLI / Agentic Maintainer ("Nadia")** | Native Go CLI and CI runners | Round-trip repeated MusicXML deterministically across CLI, WASM, playback, and MEI | Pure-Go `MeasureMeta` AST, typed commands, 16/16 scores, 7/8 pillars |

### North-Star Measurable Exit Criterion
1. **Pure-Go AST & Typed Undoable Commands (`score-core`):** `MeasureMeta` models orthogonal left and right structural barlines, repeat counts, and grouped volta endings with backward-compatible JSON and `JW1` rehearsal links. Four typed commands (`SetBarlineCommand`, `ToggleRepeatCommand`, `SetVoltaCommand`, `ClearVoltaCommand`) pass race, purity, and ontology checks without touching `docs/ontology.cue`.
2. **16/16 Corpus Round-Trip & Unrolled Playback (`musicxml-playback`):** All 16 corpus scores pass import, validate, compile-playback, export, and re-import with zero `repeat` or `ending` warnings, flipping all five blocked scores to PASS (16 of 16 green). Repeated scores compile with `totalDurationBeat > written_dur`, exact rational math, and jump-safe ties, fermatas, dynamics, and grace notes.
3. **Delegated Verovio 4.5.1 MEI 5.0 Engraving (`engraver-mei`):** `MeiSerializer` emits `rptstart`, `rptend`, `rptboth`, `dbl`, `end`, and grouped `<ending>` containers with zero Verovio log warnings and 100% 1:1 hit-map bijection.
4. **WASM Parity, Web Editor & Live Pages (`web-editor-repeats`):** Rebuilt `jiwa-core.wasm` stays under 2.5 MB gzip-9 with cache-busting, CLI-WASM parity passes, collision-free shortcuts reach 5 of 5 Go and Web command families, the corpus oracle reaches `>= 95.83` (16/16 scores, 7/8 pillars), and Playwright E2E plus live GitHub Pages checks pass with zero errors.

---

## 2. Research Council Decisions (Resolving All 7 Destination Challenges)

Every decision below was empirically verified against all 16 scores in `testdata/corpus/`, vendored Verovio 4.5.1 WASM, Go purity tests, TypeScript playback validation, and Web domain ratchets.

### Decision 1 (Challenge #4): Canonical `MeasureMeta` AST, Contiguity Invariants & Backward Compatibility
- **Single-source placement on `MeasureMeta` (`pkg/core/score/part.go`):**
  - Empirical audit of all 16 corpus scores confirmed 100% of barlines, repeats, and endings match identically across every part (`part_diff=False`). Storing them on `MeasureMeta` prevents cross-part drift.
  - Define `BarlineStyle` with six canonical values: empty (`""`, regular single barline, omitted in JSON), `"double"`, `"final"`, `"repeat-start"`, `"repeat-end"`, and `"repeat-both"`.
  - Add four `omitempty` fields on `MeasureMeta` (mirrored as optional fields on `MeasureMetaDTO`): `BarlineLeft`, `BarlineRight`, `RepeatTimes` (`int`), and `Volta` (`*VoltaMeta`).
  - Define `VoltaMeta` with `GroupID` (stable non-empty grouping ID), `Numbers` (sorted, unique positive integers in `[1..16]`), optional `Text` override, and `OpenRight` (`bool` for open `discontinue` brackets).
- **Illegal-state prevention & validation (`pkg/core/score/validate.go`):**
  - Restrict `BarlineLeft` to `""`, `"repeat-start"`, or `"double"`, and restrict `BarlineRight` to `""`, `"double"`, `"final"`, `"repeat-end"`, or `"repeat-both"`.
  - Allow `RepeatTimes` (`2..16`) only when `BarlineRight` is `"repeat-end"` or `"repeat-both"`; `0` means default two passes.
  - Enforce volta contiguity in `HeaderSpec`: all measures sharing a `Volta.GroupID` must be contiguous in `MeasureMap` with identical `Numbers`, `Text`, and `OpenRight`.
- **Clone, diff, structural edit & `JW1` compatibility:**
  - Deep-copy `Volta` (including its `Numbers` slice) in `MeasureMeta.Clone()` and compare all four fields in `measureMetaEqual` (`apply_helpers.go`) so `BatchCommand` undo/redo diffs detect barline and volta edits byte-identically.
  - When `AppendMeasureCommand` inserts between two bars sharing a `Volta.GroupID`, inherit that `Volta` so contiguity stays valid; when `DeleteMeasureCommand` removes one bar inside a multi-bar volta, remaining contiguous bars stay valid automatically.
  - Extend `JW1` measure-map tokens (`M\t...`) with optional `bl=`, `br=`, `rt=`, and `vo=` segments omitted when empty, keeping existing `#s=1.` links byte-identical.

### Decision 2 (Challenge #1): Lossless MusicXML Import Normalization & Multi-Part Export
- **Typed XML decoding (`pkg/core/musicxml/import_types.go`, `import.go`):**
  - Add typed structs for `<barline location>`, `<bar-style>`, `<repeat direction times>`, and `<ending number type>` so zero `WarnUnsupportedElement` warnings fire for `repeat` or `ending`.
  - Read barlines from part 0 as the canonical timeline authority (falling back to later parts only if a bar has no barline metadata yet) and ignore `<barline location="middle">` gracefully.
  - Map left `<repeat direction="forward"/>` to `BarlineRepeatStart`, right `<repeat direction="backward"/>` to `BarlineRepeatEnd` (recording `RepeatTimes` when `times >= 2`), right `light-heavy` to `BarlineFinal`, and `light-light` to `BarlineDouble`.
- **Corpus-proven `<ending>` normalization policy:**
  - **Standard single- and multi-bar voltas:** Pair `<ending type="start"/>` through `<ending type="stop|discontinue"/>` under one deterministic `GroupID`, setting `OpenRight = true` when closed by `discontinue` (Mozart m39/m63, Haydn m75, Schumann m52) and `false` when closed by `stop` (Schumann m48–51, Joplin m17/34/35/67/68/84/85).
  - **Orphan `<ending type="stop">` markers:** Empirical scan found three MuseScore exports where a backward-repeat bar carries an unmatched `<ending type="stop">` immediately before a `number="2"` volta: Mozart K.458 m38 (`number=""`), Mozart K.458 m62 (`number="2"`), and Haydn Op. 74 No. 1 m74 (`number=""`). In a deterministic post-pass, whenever an unmatched closing ending sits on a backward-repeat bar whose `number` is empty or duplicates the next bar's `2` ending, normalize that bar into a single-bar 1st-ending volta (`Numbers: [1]`) with zero warnings.
  - **Implicit second endings & unclosed starts:** Preserve Joplin m18 (`Volta == nil`) without fabricating a bracket on export or engraving; close any unclosed `<ending type="start">` cleanly at the next backward repeat or final bar (`OpenRight = true`).
- **Multi-part MusicXML export (`pkg/core/musicxml/export.go`):**
  - Emit `<barline location="left">` before `<attributes>` when `BarlineLeft` is set or a volta group begins on that bar, and `<barline location="right">` after notes when `BarlineRight` is set or a volta group ends on that bar.
  - Emit barlines on every `<part>`'s `<measure>` so exported XML stays valid for external notation tools. For editor-authored `repeat-both` on bar `k`, emit right backward repeat on bar `k` and left forward repeat on bar `k+1` (when present) for standard MusicXML round-trip fidelity.

### Decision 3 (Challenges #2 & #3): Deterministic Playback Unrolling & `planValidation.ts` Compatibility
- **Standard Western repeat-anchor scoping (`pkg/core/playback/repeats.go`):**
  - Walk `MeasureMap` with state `(m, repeatStart, pass, jumpCounts)` to produce `[]unrolledStep` (`stepIdx`, `writtenMeasureIdx`, `pass`, `startBeat`).
  - When entering an explicit `BarlineRepeatStart` at `m != repeatStart`, set `repeatStart = m` and reset `pass = 1`.
  - When encountering a measure with `Volta != nil` whose `Numbers` exclude `pass`, skip all contiguous bars in that `Volta.GroupID`; if skipping lands on a non-volta bar (Joplin m18 implicit second ending), reset `pass = 1` and update `repeatStart = m`.
  - At `BarlineRepeatEnd` or `BarlineRepeatBoth`, compute `totalPasses` (`RepeatTimes` if set, else max ending number across contiguous voltas or `2`). While `pass < totalPasses` and `jumpCounts[m] < totalPasses - 1`, increment both and jump to `repeatStart`; otherwise advance `m + 1`, reset `pass = 1`, and set `repeatStart = m + 1` (scoping implicit forward repeats cleanly for Mozart m28/m38, Haydn m74, and Schumann m51).
  - After finishing the last bar of a non-repeating volta (such as a second ending), advance `m + 1`, reset `pass = 1`, and set `repeatStart = m + 1`.
  - Enforce a hard cycle guard: max 16 jumps per repeat barline and max `max(len(MeasureMap)*8, 512)` total unrolled steps so adversarial nested repeats always terminate cleanly.
- **Step-indexed compilation & jump-safe musical state (`pkg/core/playback/`):**
  - Compile `MeasureSpans` with sequential `MeasureIndex = stepIdx` (`0..len-1`) while pointing `MeasureID` and `MeasureNumber` to the written bar. This satisfies `planValidation.ts`'s strict sequential invariant and moves the playhead back to repeated bars visually.
  - Key `evTiming` by `(stepIdx, eventID)` and build `fermataTimeline` across unrolled `steps` using exact `measure.Fraction` and `big.Rat` seconds.
  - **Jump-safe ties (empirically critical for Schumann m35–36 and m51–52):** Instantiate a written `SpanTie` between steps `(k, k')` only when `k' == k` or (`k' == k + 1` and `steps[k]` and `steps[k+1]` match the tie's written bars). Thus Schumann's tie at m35–36 breaks cleanly on pass 1's jump to m28 and rings continuously on pass 2, while m51–52 breaks cleanly at the first-ending jump.
  - **Per-occurrence dynamics, hairpins & grace notes:** Project dynamics per unrolled step, instantiate hairpins only across monotonic non-jumping step spans, and pass `stepIdx` into `grace.go` tail-trimming so pass-2 trailing grace notes never trim pass-1 notes.
  - Verify `ValidatedPlaybackPlan`, `LoopWindow`, and `HotSwapReconciler` in `web/src/playback/` handle repeated `measureId`s seamlessly without breaking existing playback contracts.

### Decision 4 (Challenge #5): Delegated Verovio 4.5.1 MEI 5.0 Engraving & 1:1 Hit-Map Bijection
Live probes against vendored Verovio 4.5.1 WASM verified **0 log warnings**, clean `<g class="ending systemMilestone"><g class="voltaBracket">` rendering, automatic merging of adjacent `right="rptend"` + `left="rptstart"` into thin-thick-thin back-to-back repeat barlines, and 100% note and measure ID retention across every pattern:

- **MEI barline & `<ending>` serialization (`web/src/engraver/core/meiSerializer.ts` & `repeats.ts`):**
  - Emit `left="rptstart"` or `left="dbl"` and `right="rptend"`, `right="rptboth"`, `right="dbl"`, or `right="end"` on `<measure>` directly inside `meiSerializer.ts` (satisfying `goal-corpus-oracle.sh`'s direct check for `rptstart`, `rptend`, and `<ending`).
  - Group contiguous measures sharing `volta.groupId` into one `<ending n="..." lendsym="angledown" rendsym="angledown|none">` container, using `rendsym="none"` when `openRight` is true and `"angledown"` otherwise.
  - Place any mid-score `<scoreDef>` occurring on a volta's opening bar immediately before `<ending>`, and emit any mid-volta `<scoreDef>` inside `<ending>` right before its measure (both verified warning-free in Verovio 4.5.1).
- **Hit-map & LOC boundaries:**
  - `SvgDomGeometryExtractor` already uses descendant `querySelectorAll("g.measure")`, preserving 100% 1:1 AST `eventId` hit-map bijection inside `<ending>` with zero extractor hacks.
  - Place barline/volta validation and `<ending>` grouping helpers in new pure module `web/src/engraver/core/repeats.ts` so `validate.ts` stays strictly `< 420` LOC (374 LOC today) and `meiSerializer.ts` stays `<= 500` LOC (450 LOC today).

### Decision 5 (Challenge #6): Out-of-Scope Navigation Guardrail
- Confirmed empirically: `handel-lascia-chio-pianga` (`<segno/>`, `Fine`, `D.S. al Fine.`) emits zero disallowed warnings and already passes Part A of the corpus oracle; no other corpus score contains Da Capo, Dal Segno, Segno, or Coda markers.
- D.C., D.S., Segno, Coda, Fine jumps, and mid-measure barlines (`location="middle"`, 0 corpus occurrences) remain explicitly out of scope for this epic.

### Decision 6 (Challenge #7): Typed Commands, 5/5 Command Families & Collision-Free Keymap
- **Typed Go commands (`pkg/core/score/command_repeat_volta.go` & `apply_repeat_volta.go`):**
  - `SetBarlineCommand` (`"SetBarline"`): sets left and/or right barline style and optional `repeatTimes` on `measureId`.
  - `ToggleRepeatCommand` (`"ToggleRepeat"`): toggles `"start"` (`repeat-start` on `barlineLeft`) or `"end"` (`repeat-end` on `barlineRight`, optional `times`) on `measureId`.
  - `SetVoltaCommand` (`"SetVolta"`): applies a volta bracket (`numbers`, optional `text`, `openRight`) across one or more contiguous `measureIds`, minting a deterministic `groupId`.
  - `ClearVoltaCommand` (`"ClearVolta"`): clears the volta bracket on `measureId` (or its entire contiguous `groupId` when `wholeGroup` is true).
  - Register all four structs in `commandDecoders` and `applyWithoutReconcile`, producing O(k) invertible `Patch` and `Delta.UpdatedMeasures` payloads with 1-step Undo/Redo. This moves Go to **5 of 5 command families** in `pillar:editor-commands`.
- **Collision-free Arrange keymap (`web/src/editor/domain/keyIntentPolicy.ts`):**
  Verified zero collisions with sacred `A–G`, `Shift+A..G` ban, `Alt+*` ban, US/UK layouts, or existing keymap tests:

| Shortcut | Action | Dispatched Command | Target Scope |
| :--- | :--- | :--- | :--- |
| **`{`** (`Shift+[`) | Toggle Repeat Start | `ToggleRepeat("start")` | Active measure |
| **`}`** (`Shift+]`) | Toggle Repeat End | `ToggleRepeat("end")` | Active measure |
| **`;`** | Cycle Volta (`1.` / `2.` / clear) | `SetVolta` or `ClearVolta` | Active or selected bars |
| **`'`** | Cycle Barline (reg / dbl / final) | `SetBarline` | Active measure |
| **`Shift+L`** | Clear Volta Ending | `ClearVolta(wholeGroup: true)` | Active measure's volta |

- **UI surfaces & 500-LOC / ISP ratchets:**
  - `editorSession.ts` sits at 472 of 500 LOC. Extract pure `web/src/editor/domain/repeatVoltaPolicy.ts` (containing `RepeatVoltaPolicy` and `RepeatVoltaBadgeSpec`, mirroring `graceTupletPolicy.ts`) so `editorSession.ts` stays `<= 495` LOC and `domainPurity.test.ts` stays green.
  - Keep `ports.ts` untouched (15 interfaces, `<= 4` methods) and `ChromeHeaderView` untouched (`<= 6` controls).
  - Add repeat, volta, and barline actions to `CommandPaletteView` (`Cmd+K`), document all five shortcuts in `ShortcutModalView` (`?`), and render active bar badges (`|:`, `:|`, `||`, `|]`, `1.`, `2.`) in `CursorMicroHudView`. Wiring these commands advances Web editor families to **5 of 5**.

---

## 3. Prioritized User Stories (`US-1` – `US-7`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core` | Store structural barlines, repeats, and grouped voltas on `MeasureMeta` with `JW1` support |
| **US-2** | **P0** | `score-core` | Edit barlines, repeats, and voltas atomically via 4 typed commands with 1-step Undo/Redo |
| **US-3** | **P0** | `musicxml-playback` | Import and export barlines, repeats, and voltas across all 16 corpus scores cleanly |
| **US-4** | **P0** | `musicxml-playback` | Unroll repeated sections and voltas deterministically with jump-safe ties and expressions |
| **US-5** | **P0** | `engraver-mei` | Engrave Verovio MEI `rptstart`/`rptend`/`dbl`/`end` and grouped `<ending>` with 1:1 hit-map |
| **US-6** | **P0** | `web-editor-repeats` | Toggle repeats, voltas, and barlines via `{` `}` `;` `'` `Shift+L`, `Cmd+K`, and Micro-HUD |
| **US-7** | **P0** | `web-editor-repeats` | Verify CLI-WASM parity, `< 2.5 MB` WASM, Playwright E2E, 16/16 oracle, and live Pages |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-14`)

Every criterion below is strictly pass/fail and forms the black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

### Pure-Go Core & Commands (`score-core`)
- **AC-1 (US-1 — Canonical `MeasureMeta` Schema & Backward Compatibility):** `MeasureMeta` stores `BarlineLeft`, `BarlineRight`, `RepeatTimes`, and grouped `Volta` (`GroupID`, `Numbers`, `Text`, `OpenRight`) with `omitempty` JSON tags. `HeaderSpec` validates placement rules, `RepeatTimes` bounds (`2..16` only on right repeats), positive sorted unique volta numbers, and contiguous matching `Volta.GroupID` spans. Existing `.jiwa.json` fixtures and `#s=1.` links decode byte-compatibly, and repeated/volta scores round-trip losslessly through JSON and `JW1`.
- **AC-2 (US-1 — Structural Edit & Diff Integrity):** `MeasureMeta.Clone()` deep-copies `Volta.Numbers`; `measureMetaEqual` detects every barline, repeat, and volta change for `BatchCommand` undo/redo; `AppendMeasureCommand` preserves volta contiguity when inserting inside a multi-bar volta; and `DeleteMeasureCommand` leaves remaining contiguous volta bars valid.
- **AC-3 (US-2 — Typed Repeat, Volta & Barline Commands + Atomic Undo/Redo):** `pkg/core/score/command_repeat_volta.go` exports `SetBarlineCommand`, `ToggleRepeatCommand`, `SetVoltaCommand`, and `ClearVoltaCommand` registered in `UnmarshalCommand` (bringing Go to 5 of 5 command families in `pillar:editor-commands`). Every command validates inputs, emits O(k) `Patch` and `Delta.UpdatedMeasures`, and unwinds byte-identically in 1 Undo/Redo step.
- **AC-4 (US-1..US-2 — Core Purity & Protected-Path Guardrails):** `go test -race -count=1 ./...`, `TestStaticCorePurity`, and `bizwf ontology check` pass with zero external deps, zero `float64` outside allowlisted `playback` fields, `<= 4` interface methods, and zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, or `Makefile`.

### MusicXML Interop & Deterministic Playback (`musicxml-playback`)
- **AC-5 (US-3 — Zero Repeat/Ending Warnings & 16/16 Corpus Scores Passing):** Running `jiwa-cli import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores produces zero `WarnUnsupportedElement` for `repeat` or `ending`. `mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `schumann-op41no1-mvt2`, `verdi-la-donna-e-mobile`, and `joplin-maple-leaf-rag` all pass Part A, reaching **16 of 16 passing corpus scores**.
- **AC-6 (US-3 — Corpus Edge-Case Normalization & Multi-Part Lossless Export):** Importing recovers all 23 repeat signs, 52 barline styles, Schumann's 4-bar 1st ending (m48–m51) plus open 2nd ending (m52), Joplin's 4 repeated strains including implicit 2nd ending (m18) and double/final barlines on 2nd endings (m68, m85), and normalizes orphan closing endings in Mozart K.458 (m38, m62) and Haydn Op. 74 No. 1 (m74) into 1st endings before m39/m63/m75. Exported MusicXML emits `<barline>` on every part and re-imports losslessly with `>= 98%` tone retention and preserved repeat/volta metadata.
- **AC-7 (US-4 — Deterministic Repeat/Volta Unrolling & Cycle Guard):** `playback.Compile` unrolls repeats and voltas using exact `measure.Fraction` arithmetic so all five repeated corpus scores satisfy `TotalDurationBeat > written_dur` with exact musical form (Verdi 70 bars, Mozart K.458 122 bars, Haydn Op. 74 No. 1 208 bars, Schumann Op. 41 No. 1 103 bars, Joplin 145 bars). Pathological user-authored nested repeats terminate deterministically under the bounded cycle guard with valid gapless plans.
- **AC-8 (US-4 — Sequential `MeasureSpans` & Jump-Safe Ties, Fermatas, Dynamics, Grace Notes):** Unrolled `MeasureSpans` carry strictly sequential `MeasureIndex` (`0..len-1`), gapless `StartSec`/`DurationSec`, and written `MeasureID`/`MeasureNumber`. `PlayheadSpans` form a strict gapless cover per staff across `[0, TotalDurationSec]`. Written ties across repeat jumps break cleanly on jump passes (Schumann m35–36 pass 1, m51–52) and sustain on linear continuation (Schumann m35–36 pass 2), while fermatas, dynamics, hairpins, and grace notes align accurately per occurrence.

### Delegated Verovio MEI 5.0 Engraving (`engraver-mei`)
- **AC-9 (US-5 — Verovio 4.5.1 MEI Barlines & Grouped `<ending>` Containers):** `web/src/contracts/score.ts` and `web/src/engraver/core/repeats.ts` mirror Go barline/volta invariants while keeping `validate.ts < 420` LOC and `meiSerializer.ts <= 500` LOC. `MeiSerializer` directly emits `left="rptstart"`, `right="rptend"`, `right="rptboth"`, `right="dbl"`, `right="end"`, and grouped `<ending n="..." lendsym="angledown" rendsym="angledown|none">` containers (placing mid-score `<scoreDef>` cleanly before or inside `<ending>`) with **0 Verovio 4.5.1 log warnings**, clearing `pillar:repeats-voltas`'s MEI check.
- **AC-10 (US-5 — Golden Verovio Render & 100% 1:1 Hit-Map Bijection):** Rendering a golden fixture covering `rptstart`, `rptend`, `rptboth`, `dbl`, `end`, a 2-bar closed 1st ending, an open `discontinue` 2nd ending, and a mid-score key change in vendored Verovio 4.5.1 WASM produces visible `g.voltaBracket` and `g.barLine` groups, passes `HitMapCoverageSpec` with 100% 1:1 AST `eventId` bijection and positive bounding boxes, and passes `architectureBoundary.test.ts`.

### WASM Bridge, Web Editor & Live Verification (`web-editor-repeats`)
- **AC-11 (US-7 — WASM Parity, Plan Validation & Payload Budget):** Rebuilt `web/public/jiwa-core.wasm` stays **`< 2,621,440 B` (2.5 MB) gzip-9** with updated `?v=<sha256>` cache-busting. `validatePlaybackPlanDTO` and `ValidatedPlaybackPlan` (`resolveFrameAt`, `LoopWindow`, `HotSwapReconciler`) validate all five unrolled repeated corpus scores with zero errors, and `gate2Parity.test.ts` proves byte-identical CLI-WASM parity on repeat/volta/barline commands and repeated `.mxl` imports.
- **AC-12 (US-6 — Collision-Free Shortcuts, Command Palette, Micro-HUD & Ratchets):** `web/src/editor/` wires `SetBarline`, `ToggleRepeat`, `SetVolta`, and `ClearVolta` outside `__tests__` (reaching 5 of 5 Go and 5 of 5 Web command families in `pillar:editor-commands`). `{`, `}`, `;`, `'`, and `Shift+L` work with zero collisions; `Cmd+K` exposes explicit repeat, volta, and barline actions; `ShortcutModalView` documents them; `CursorMicroHudView` displays active barline/repeat/volta badges; and `ports.ts` (15 interfaces, `<= 4` methods), `editorSession.ts <= 500` LOC (via `repeatVoltaPolicy.ts`), and 36px header (`<= 6` controls) remain intact.
- **AC-13 (US-6, US-7 — Playwright Offline E2E `ac25-repeats-and-voltas.spec.ts`):** End-to-end Chromium tests verify: (a) pressing `{` and `}` renders Verovio repeat barlines and updates the Micro-HUD, pressing `;` cycles 1st/2nd volta brackets (`g.voltaBracket` visible), pressing `'` cycles double/final barlines, `Shift+L` clears the volta, and Undo/Redo restores each state cleanly; (b) `Cmd+K` executes repeat/volta/barline actions; (c) uploading `joplin-maple-leaf-rag.mxl` and `schumann-op41no1-mvt2.mxl` renders engraved SVG notes and `g.voltaBracket` groups with hidden `import-error-banner`, zero repeat/ending warnings, unrolled playback advancing cleanly, and zero console/page errors.
- **AC-14 (All — Full Build, 16/16 Corpus Oracle & Live GitHub Pages Gate):** `go test -race -count=1 ./...`, `npm run typecheck && npm test && npm run build`, local Playwright E2E, `./scripts/goal-corpus-oracle.sh` (`scores = 16/16`, `pillars >= 7/8` with `mxl-web`, `chords`, `multi-voice`, `articulations-fermata-ornaments`, `grace-notes`, `repeats-voltas`, and `editor-commands` green, `BIZWF_ORACLE_METRIC >= 95.83`), and post-deploy `./scripts/goal-verify.sh` on live `https://edcariadhy.github.io/jiwa/` pass with zero console, page, or HTTP `>= 400` errors and zero forbidden-path edits.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`score-core`** | `pkg/core/score/**` | `MeasureMeta` barlines/repeats/voltas, `HeaderSpec`, `JW1`, 4 typed commands, `Patch`/diff, unit & purity tests |
| **`musicxml-playback`** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**` | Lossless `<barline>`/`<repeat>`/`<ending>` codec, orphan normalization, deterministic unroller & jump-safe ties |
| **`engraver-mei`** | `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**` | Barline/volta DTOs, `repeats.ts`, Verovio `rptstart`/`rptend`/`<ending>`, hit-map & repeated-plan tests |
| **`web-editor-repeats`** | `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/editor/**`, `web/e2e/**` | WASM rebuild & parity, `repeatVoltaPolicy.ts`, keymap + `Cmd+K` + HUD, Playwright E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Corpus Fidelity** | Repeat/ending warnings across 16 scores | `0` warnings; `16/16` scores, `7/8` pillars | `0` `repeat`/`ending` warnings |
| **WASM Payload** | `gzip -9 web/public/jiwa-core.wasm` | `~1.92–2.02 MiB` (`1.88 MiB` base) | `< 2.5 MB` (`2,621,440 B`) |
| **Engraving** | Verovio 4.5.1 repeat/volta warnings | `0` warnings, 100% 1:1 hit-map | `0` warnings, `< 4,000 ms` `.mxl` load |
| **Playback Safety** | Unrolled step termination & precision | Exact `Fraction` + cycle guard | `<= max(8*bars, 512)` steps, `<= 1e-6s` drift |
| **Purity & LOC** | Go stdlib-only / TS core LOC / ISP | `0` ext deps, `< 495` LOC, `<= 4` | `TestStaticCorePurity` + `domainPurity` + `architectureBoundary` |

### Build-vs-Buy & 12-Factor App Constraints
- **Build vs. Buy:** Delegate all Western repeat-dot, double/final barline, back-to-back repeat merging, and volta-bracket geometry strictly to vendored Verovio 4.5.1 WASM behind `EngraverPort` (zero custom engraving geometry). Keep `pkg/core/**` 100% Go stdlib-only so CLI and WASM share one canonical AST, MusicXML codec, and exact-rational unrolling playback compiler.
- **Stateless & Local-First (12-Factor):** Zero backend dependencies or external CDN requests; reproducible builds from pinned `go.mod` and `web/package-lock.json`; rebuilt `jiwa-core.wasm` retains Vite's build-time `?v=<sha256>` cache-buster to prevent JS-WASM version skew on GitHub Pages.

### Explicit Out-of-Scope Guardrails (Deferred to Final Slice or Post-Goal)
- Expanded `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), and transposition UI (`pillar:ensemble-instruments-transposition` — final vertical slice to reach 8 of 8 pillars and 100.0).
- Da Capo, Dal Segno, Segno, Coda, and Fine navigation jumps (`handel-lascia-chio-pianga` already passes Part A with zero disallowed warnings).
- Mid-measure barlines (`<barline location="middle">`, 0 occurrences across all 16 corpus scores).
- Pedal, ottava, chord symbols, metronome marks, and *notasi angka* lens UI.
- Any edits to frozen or protected paths: `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

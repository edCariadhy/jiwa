# 01. Destination Document — `repeats-and-voltas`

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, `.bizwf/goals/corpus-mxl-ensemble-support/charter.md`, Vertical Slice 5)  
> **Workflow Track:** `--type swe` (multi-domain vertical slice: `score-core`, `musicxml-playback`, `engraver-mei`, `web-editor-repeats`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently has no canonical AST, typed undoable commands, playback repeat/volta unrolling, MusicXML codec, Verovio MEI 5.0 engraving, or Web UI controls for **barline repeats**, **volta brackets (1st/2nd endings)**, or **structural barlines** (`double`, `final`, `repeat-start`, `repeat-end`, `repeat-both`). Today:
- In `pkg/core/musicxml/import.go`, every `<barline>` containing `<repeat>` emits `WarnUnsupportedElement:repeat` (**23 repeat signs** across 5 corpus scores: `joplin-maple-leaf-rag` 8, `haydn-op74no1-mvt3` 6, `mozart-k458-mvt2` 5, `schumann-op41no1-mvt2` 3, `verdi-la-donna-e-mobile` 1), while all **27 `<ending>` tags** and **52 `<bar-style>` tags** (`30 light-heavy`, `14 light-light`, `8 heavy-light`) are silently discarded on import and never exported.
- Those **5 remaining failing corpus scores** (`mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `schumann-op41no1-mvt2`, `verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`) fail **solely** because barline repeats and volta endings are unsupported.
- Because those 5 scores are blocked, **4 of the 5 remaining failing oracle pillars** are also blocked: `pillar:chords` (blocked on `joplin-maple-leaf-rag`), `pillar:multi-voice` (blocked on `verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`), `pillar:grace-notes` (blocked on `schumann-op41no1-mvt2`, `joplin-maple-leaf-rag`), and `pillar:repeats-voltas` (missing repeat/ending import, unrolled playback `total_dur > written_dur`, and MEI `rptstart`/`rptend`/`<ending>`).
- Delivering repeats, voltas, and structural barlines end-to-end unblocks **16/16 corpus scores** and advances the corpus oracle from **58.33** (`11/16` scores, `3/8` pillars) to **95.83** (`16/16` scores, `7/8` pillars), leaving only `pillar:ensemble-instruments-transposition` for the final vertical slice.

### Target Outcome & Exit Criterion
Deliver **repeats**, **volta brackets (1st/2nd/N-th endings)**, and **structural barlines** end-to-end across Go core (`score`, `musicxml`, `playback`), CLI/WASM, TypeScript contracts, delegated Verovio MEI 5.0 engraving, Web Audio playback validation, and the Web UI editor — passing **16/16 corpus scores** and **>= 7/8 oracle pillars** (`BIZWF_ORACLE_METRIC >= 95.83`).

- **Measurable Exit Criterion:**
  1. **Pure-Go AST & Typed Undoable Commands (`pkg/core/score`):**
     - `MeasureMeta` models left/right structural barline styles (`regular`, `double`/`light-light`, `final`/`light-heavy`, `heavy-light`, `repeat-start`, `repeat-end`, `repeat-both`), repeat directives (forward/backward + optional repeat count), and volta ending brackets (ending numbers, optional display text, `start`/`stop`/`discontinue` boundaries, supporting multi-measure voltas and implicit/open endings) with `omitempty` JSON backward compatibility and lossless `JW1` round-trip.
     - Validated, undoable typed `*Repeat*Command` / `*Volta*Command` / `*Barline*Command` structs live in `pkg/core/score/command*.go`, registered in `UnmarshalCommand`, with atomic `Patch` undo/redo semantics and `go test -race -count=1 ./...` + `purity_test.go` green.
  2. **Lossless MusicXML Round-Trip & Deterministic Repeat/Volta Playback Unrolling (`pkg/core/musicxml`, `pkg/core/playback`):**
     - `pkg/core/musicxml` losslessly imports and exports `<barline location="left|right">`, `<bar-style>`, `<repeat direction="forward|backward">`, and `<ending number="..." type="start|stop|discontinue">` across all 16 corpus scores (including implicit forward repeats, orphan `<ending type="stop" number=""/>` markers in Mozart K.458 / Haydn Op.74 No.1, implicit 2nd endings in Joplin, multi-bar voltas in Schumann Op.41 No.1, and open `discontinue` brackets) with **zero** `WarnUnsupportedElement` warnings for `repeat` or `ending`.
     - `pkg/core/playback` deterministically unrolls repeats and volta endings using exact rational `measure.Fraction` arithmetic (with bounded cycle guard) so repeated corpus scores compile with `totalDurationBeat > written_dur`, exact per-occurrence `fermataTimeline`/tie/expression/grace alignment, and valid gapless `MeasureSpans`, `PlayheadSpans`, and `TimedEvents` compatible with `web/src/playback/core/planValidation.ts`.
  3. **Delegated Verovio MEI 5.0 Engraving (`web/src/contracts`, `web/src/engraver`):**
     - `web/src/engraver/core/meiSerializer.ts` emits valid Verovio MEI 5.0 `left="rptstart"`, `right="rptend"`, `right="rptboth"`, `right="dbl"`, `right="end"` barline attributes and `<ending>` containers wrapping volta measures while maintaining **100% 1:1 AST `eventId` hit-map bijection** with valid non-zero SVG bounding boxes (`HitMapCoverageSpec` green).
  4. **WASM Bridge, Web Editor & Live Verification (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/playback`, `web/src/editor`, `web/e2e`):**
     - `web/src/editor` exposes the `Repeat`/`Volta`/`Barline` command family via collision-free keyboard shortcuts, Command Palette actions, and UI controls (reaching `5/5` Go and `5/5` Web command families in `pillar:editor-commands`).
     - TypeScript typecheck, Vitest unit/WASM-parity tests, `gzip -9 jiwa-core.wasm < 2.5 MB`, Playwright E2E tests (asserting real rendered SVG repeat barlines and volta brackets + unrolled playback + undo/redo via user flows), `./scripts/goal-corpus-oracle.sh` (`scores=16/16`, `pillars>=7/8`, `BIZWF_ORACLE_METRIC >= 95.83`), and `./scripts/goal-verify.sh` on live GitHub Pages pass with zero console, page, or HTTP `>= 400` errors.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Option B & Ontology Purity (`docs/ontology.cue` — Protected, Do Not Modify):** `pkg/core/**` remains 100% Go stdlib-only (`INV-CORE-PURE`, `INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`) with exact rational beat arithmetic (`measure.Fraction` — zero `float64` in `measure`, `note`, `score`, `lint`, `dsl`, or `musicxml`) and `purity_test.go` passing.
2. **Delegated Engraving Only:** Western staff engraving remains strictly behind `EngraverPort` (Verovio WASM via MEI 5.0). Never build custom barline, repeat-dot, or volta-bracket SVG geometry in the editor.
3. **Notation-Agnostic AST & Stable IDs:** Structural barlines, repeats, and voltas live on canonical `MeasureMeta` keyed by stable `measureId`, keeping `Voice`/`Event` purely notation-agnostic so alternative renderers (*notasi angka*) and downstream slices (`ensemble-instruments-transposition`) layer cleanly.
4. **Charter Path Guardrails (Hard Proof Gate):**
   - **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
   - **Forbidden Paths:** `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
   - **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
5. **Cache-Busted WASM Assets (`AGENTS.md`):** Rebuilt `jiwa-core.wasm` and `wasm_exec.js` retain build-time `?v=<sha256>` cache-busting query parameters.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires full-stack production changes across Go core (`score`, `musicxml`, `playback`), CLI/WASM, TypeScript contracts, Verovio MEI 5.0 engraver, Web Audio playback validation/cursor alignment, and Web UI editor.
- **`fe_needed: true`**: Requires `MeasureMetaDTO`/command contract updates, Verovio MEI `rptstart`/`rptend`/`<ending>` serialization, Web Audio `Plan` compatibility for repeated `measureId`s, and Web UI keyboard shortcuts, Command Palette actions, measure controls, and Playwright E2E coverage.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Repeats, voltas, and structural barlines are declarative measure-map metadata edited by atomic undoable commands and evaluated by a pure deterministic unrolling function in `pkg/core/playback`, introducing no new UI postures, multi-stage lifecycles, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code empirical audit of all 16 scores in `testdata/corpus/**` plus `pkg/core/**` and `web/src/**` uncovered **seven concrete technical traps** that Stage 2 must resolve before implementation:

1. **Malformed / Orphan `<ending type="stop">` Tags, Implicit 2nd Endings & Open `discontinue` Brackets in the Corpus**
   - *Empirical finding:* Across all 16 corpus scores, 23 `<repeat>` tags (`15 backward`, `8 forward`, `0 times`), 27 `<ending>` tags (`12 start`, `11 stop`, `4 discontinue`), and 52 `<bar-style>` tags (`30 light-heavy`, `14 light-light`, `8 heavy-light`) appear, 100% synchronized across all parts (`part_diff=False`). However, real-world MuseScore/MusicXML exports in the corpus contain three non-textbook patterns:
     - **Orphan `<ending type="stop">` with no `<ending type="start">`:** `mozart-k458-mvt2` m38 has `<ending type="stop" number=""/>` + backward repeat immediately before m39 (`number="2"` start/discontinue); `haydn-op74no1-mvt3` m74 has `<ending type="stop" number=""/>` + backward repeat immediately before m75 (`number="2"` start/discontinue); and `mozart-k458-mvt2` m62 has `<ending type="stop" number="2"/>` + backward repeat immediately before m63 (`number="2"` start/discontinue).
     - **Implicit 2nd ending (no `<ending number="2"/>`):** `joplin-maple-leaf-rag` m16 has `<ending number="1" start/stop/>` + backward repeat, followed by m17 with **no `<ending>` element** (pass 2 skips m16 and lands directly on m17).
     - **Open `discontinue` brackets & multi-measure voltas:** `mozart-k458-mvt2` m39/m63, `haydn-op74no1-mvt3` m75, and `schumann-op41no1-mvt2` m52 terminate 2nd endings with `type="discontinue"` (open right hook); `schumann-op41no1-mvt2` m48–m51 is a 4-bar 1st ending (`start` on m48, `stop` + backward repeat on m51).
   - *Challenge:* A strict MusicXML parser that requires every `<ending type="stop">` to match a prior `<ending type="start">` with a non-empty `number` will drop or fail validation on `mozart-k458-mvt2` and `haydn-op74no1-mvt3`, while a playback unroller that requires an explicit `<ending number="2">` after `<ending number="1">` will mishandle `joplin-maple-leaf-rag` m16–m17.
   - *Required Stage 2 Decision:* Freeze the exact MusicXML import normalization policy for orphan `<ending type="stop">` (e.g., normalizing single-bar orphan `stop` on a backward-repeat bar into a 1st-ending volta on that bar when followed by a `number="2"` ending, or preserving exact semantics cleanly without emitting warnings), multi-bar volta spans, `stop` vs. `discontinue` bracket closure, and lossless export round-trip.

2. **Implicit Forward Repeats & Multi-Section Repeat Anchor Scoping (`mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `verdi-la-donna-e-mobile`)**
   - *Empirical finding:* Four corpus scores contain backward repeats with no matching explicit forward repeat:
     - `verdi-la-donna-e-mobile`: single backward repeat at m35 → jumps to m1.
     - `mozart-k458-mvt2`: backward repeats at m8 (→ m1), m28 (→ **m9**, right after m8's backward repeat), m38 (→ **m29**), then explicit forward repeat at m40 paired with m62.
     - `haydn-op74no1-mvt3`: backward repeats at m14 (→ m1), explicit forward at m15 paired with m60, backward at m74 (→ **m61**, right after m60's backward repeat), explicit forward at m76 paired with m97.
   - *Challenge:* Jumping every unmatched backward repeat back to measure 0 would replay the entire movement from m1 at Mozart m28/m38 and Haydn m74, causing exponential replay bloat and wrong musical form. Conversely, user-authored scores may contain degenerate or nested repeat signs that could loop infinitely.
   - *Required Stage 2 Decision:* Freeze standard Western repeat-anchor resolution (jump to nearest preceding explicit forward repeat, else the measure immediately following the preceding backward repeat or score start m0) AND a deterministic cycle/step cap (e.g., max visits per repeat barline + global unrolled-measure cap) so playback compilation always terminates with exact `measure.Fraction` arithmetic.

3. **Playback Timeline Re-Indexing vs. `web/src/playback/core/planValidation.ts` Sequential `measureIndex` Invariant**
   - *Empirical finding:* `web/src/playback/core/planValidation.ts` (lines 68–73) strictly rejects any `PlaybackPlan` where `measureSpans[i].measureIndex !== i` (`ErrInvalidPlaybackPlan`), and `LoopWindow` / `sessionHelpers.ts` index `plan.measureSpans[measureIndex]`. Meanwhile, `pkg/core/playback/playback.go` currently keys `evTiming[ev.EventID]`, `newFermataTimeline`, `buildExpressionTables`, and `newTieGraph` by written `mIdx` and `ev.EventID` — assuming each measure and event occurs **at most once**.
   - *Challenge:* Naively emitting written `mIdx` (e.g. `0, 1, 2, 0, 1, 3`) into `MeasureSpan.MeasureIndex` will crash Web Audio playback on every repeated score with `ErrInvalidPlaybackPlan`. Likewise, overwriting `evTiming[ev.EventID]` on pass 2 corrupts tie chains, dynamics/hairpins, fermata time-stretching, and grace-note stealing on pass 1!
   - *Required Stage 2 Decision:* Freeze the unrolled playback compilation architecture:
     - Represent the unrolled execution sequence as `[]unrolledStep` (`stepIdx`, `writtenMeasureIdx`, `passNumber`, `startBeat`), compiling `fermataTimeline`, `evTiming` (keyed by `(stepIdx, eventId)`), ties (allowing ties only across consecutive written measures within the unrolled stream, breaking cleanly at repeat jumps), dynamics/hairpins, grace notes, `PlayheadSpans`, and `TimedEvents` per unrolled step.
     - Set `MeasureSpan.MeasureIndex = stepIdx` (`0..len(unrolled)-1`) while keeping `MeasureSpan.MeasureID` and `MeasureSpan.MeasureNumber` pointing to the written bar (so `planValidation.ts` and gapless playhead cursor tracking work seamlessly without breaking existing contracts), and verify how `LoopBracket` / hot-swap behaves on repeated plans.

4. **Canonical `MeasureMeta` Placement & `JW1` / JSON Backward Compatibility**
   - *Empirical finding:* Across all 16 corpus scores, 100% of barlines, repeats, and endings are identical across every part (`part_diff=False`). `Score.MeasureMap` (`MeasureMeta`) already owns all measure-global timeline properties (`TimeSignature`, `CapacityOverride`, `KeySignature`, `Tempo`), and `pkg/core/score/jw1.go` encodes them on the `M\t...` line using comma-separated key-value segments (`ts=`, `cap=`, `ks=`, `tp=`).
   - *Challenge:* Putting barlines/repeats on per-staff `Measure` would invite cross-part desynchronization during editing and complicate playback unrolling. Putting them on `MeasureMeta` guarantees single-source-of-truth consistency, but requires clean `MeasureMeta.Clone()`, `Score.Validate()` rules (e.g., valid barline styles, positive non-duplicate volta ending numbers, valid volta span contiguity), `omitempty` JSON tags (preserving all existing `.jiwa.json` fixtures), and backward-compatible `JW1` tokens on `M\t...`.
   - *Required Stage 2 Decision:* Freeze the exact Go & TypeScript `MeasureMeta` schema (`BarlineLeft`, `BarlineRight`, `RepeatStart`, `RepeatEnd`, `RepeatTimes`, `Volta`/`Ending` struct), validation invariants, `JW1` serialization grammar, and `MusicXML` multi-part emission rules (emitting `<barline>` on every part's `<measure>` so exported MusicXML stays valid for external notation apps like MuseScore/Finale/Verovio).

5. **MEI 5.0 `rptstart`/`rptend`/`<ending>` Structure, Mid-Score `<scoreDef>`, & 1:1 Hit-Map Bijection**
   - *Empirical finding:* `scripts/goal-corpus-oracle.sh` (`pillar:repeats-voltas`) explicitly checks `web/src/engraver/core/meiSerializer.ts` for `"rptstart"`, `"rptend"`, and `"<ending"`. In MEI 5.0 (Verovio), `<measure left="rptstart" right="rptend">` (plus `right="rptboth"`, `right="dbl"`, `right="end"`) encodes barline/repeat glyphs, whereas `<ending n="1." lendsym="angledown" rendsym="angledown|none">` wraps one or more `<measure>` elements as a child of `<section>`.
   - *Challenge:* Grouping consecutive measures that share a volta bracket into a single `<ending>...</ending>` container must properly handle: (a) multi-measure voltas (`schumann-op41no1-mvt2` m48–m51), (b) open `discontinue` brackets (`rendsym="none"` vs `rendsym="angledown"`), (c) mid-score `<scoreDef>` changes occurring inside or at the start of an `<ending>`, (d) `right="rptend"` immediately followed by `left="rptstart"` on the next measure vs. both on the same measure (`left="rptstart" right="rptend"`), and (e) **100% 1:1 `HitMapCoverageSpec` bijection** for every `eventId` inside `<ending><measure>...</measure></ending>` in Verovio WASM.
   - *Required Stage 2 Decision:* Freeze MEI 5.0 `<measure>` barline attribute mapping and `<ending>` grouping rules in `MeiSerializer`, and verify Verovio WASM renders all corpus repeat/volta patterns with valid non-zero bounding boxes for every `eventId`.

6. **Out-of-Scope Navigation Markers (`handel-lascia-chio-pianga` Segno / Fine / D.S. al Fine)**
   - *Empirical finding:* `handel-lascia-chio-pianga` contains `<segno/>` (m13), `Fine` (m42), and `D.S. al Fine.` (m54), yet emits **zero** disallowed warnings and already passes Part A of the corpus oracle. No other corpus score uses Segno/Coda/D.C./D.S.
   - *Challenge:* Pulling Da Capo / Dal Segno / Coda navigation jumps into this epic would double playback-unroller complexity and require extra MEI `<dir>`/`<dynam>` layout work without advancing any corpus score or oracle pillar.
   - *Required Stage 2 Decision:* Confirm D.C./D.S./Segno/Coda navigation markers remain explicitly out of scope for `repeats-and-voltas` (preserved as no-op / deferred to a future navigation slice).

7. **Typed `Repeat`/`Volta`/`Barline` Commands (`pillar:editor-commands` 5/5) & Collision-Free Keymap**
   - *Empirical finding:* `scripts/goal-corpus-oracle.sh` (`pillar:editor-commands`) checks `pkg/core/score/command*.go` for `type (\w*Command) struct` matching `Repeat|Volta|Barline` and `web/src/editor/**/*.ts` (excluding `__tests__`) for `Repeat|Volta|Barline`. Adding this family advances both Go and Web from `4/5` to **`5/5`**. In `web/src/editor/domain/keyIntentPolicy.ts`, `A–G` are sacred (zero `Shift+A..G`), `Alt+*` is globally rejected, and `1–7`, `Shift+2..8`, `.`, `R`/`Shift+R`, `N`/`Shift+N`, `Q`, `X`, `V`/`Shift+V`, `T`/`Shift+T`, `S`/`Shift+S`, `U`/`Shift+U`, `H`, `O`/`Shift+O`, `<`, `>`, `I`/`Shift+I`, `[`, `]`, `P`/`Shift+P`, `Shift+M`, `/`, `Y`/`Shift+Y`, `=`, `-`, `0`, `` ` ``, `L`, `J`/`Shift+J`, `K`/`Shift+K`, `W`/`Shift+W` are already bound.
   - *Challenge:* Naive bindings (`R`, `V`, `B`, `1`/`2`, `[`/`]`, `Alt+*`) collide with Rest, Voice, pitch `B`, duration slots, voicing spread, or global `Alt` rejection. Completely unassigned Arrange keys remain available: **`;`**, **`'`**, **`{`/`}`** (`Shift+[`/`Shift+]`), **`Z`/`Shift+Z`** (bare, without `Ctrl/Cmd`), **`Shift+H`**, **`Shift+L`**, and **`M`** (bare).
   - *Required Stage 2 Decision:* Freeze typed Go commands (`SetBarlineCommand`, `ToggleRepeatCommand` / `SetRepeatCommand`, `SetVoltaCommand` / `ClearVoltaCommand`) with atomic undo/redo `Patch`, WASM/CLI parity, and collision-free `KeyIntentPolicy` shortcuts, Command Palette actions, and measure-level UI controls in `web/src/editor/`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Corpus 16-Score Repeat/Volta Round-Trip & Unrolled Playback Gate (Go CLI):** Run `import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores and assert **0 `WarnUnsupportedElement`** for `repeat` or `ending`; **16/16 corpus scores passing Part A** (`mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `schumann-op41no1-mvt2`, `verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag` all newly green); `totalDurationBeat > written_dur` on repeated scores with exact rational `measure.Fraction` sums and valid gapless `MeasureSpans`/`PlayheadSpans`; and `go test -race -count=1 ./...` + `purity_test.go` green.
2. **Gate 2 — Verovio MEI 5.0 Engraving, Plan Validation & WASM Budget Gate (Vitest/Node + WASM):** Render a golden fixture containing `rptstart`, `rptend`, `rptboth`, `dbl`, `end`, 1st/2nd voltas (including multi-bar 1st ending and `discontinue` open 2nd ending) in Verovio WASM, asserting valid MEI `rptstart`/`rptend`/`<ending>` output, `HitMapCoverageSpec` 1:1 bijection with non-zero SVG bounding boxes for every `eventId`, `validatePlaybackPlanDTO` accepting unrolled repeated plans with zero errors, and `gzip -9 jiwa-core.wasm < 2.5 MB`.
3. **Gate 3 — Web Editor E2E, Corpus Oracle & Live Pages Gate:** Run Playwright E2E tests toggling repeat barlines, setting 1st/2nd volta endings, and cycling structural barlines via keyboard/palette/UI and asserting rendered Verovio SVG repeat/volta content + unrolled playback + undo/redo; run `./scripts/goal-corpus-oracle.sh` asserting `scores=16/16`, `pillars>=7/8` (`mxl-web`, `chords`, `multi-voice`, `articulations-fermata-ornaments`, `grace-notes`, `repeats-voltas`, `editor-commands` green; `BIZWF_ORACLE_METRIC >= 95.83`); and verify `./scripts/goal-verify.sh` on live GitHub Pages with zero console, page, or HTTP `>= 400` errors.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`repeats-and-voltas`):**
- Canonical `MeasureMeta` AST model for structural barlines (`regular`, `double`/`light-light`, `final`/`light-heavy`, `heavy-light`), forward/backward repeats (with optional repeat count), and volta endings (`numbers`, optional `text`, `start`/`stop`/`discontinue`, single-bar and multi-bar spans) in `pkg/core/score` and `web/src/contracts/score.ts`, backward-compatible with `.jiwa.json` and `JW1`/`#s=...`.
- Validated, undoable typed `*Repeat*Command`, `*Volta*Command`, and `*Barline*Command` structs in `pkg/core/score`, registered in `UnmarshalCommand`, CLI, and WASM.
- Lossless MusicXML `<barline>`, `<bar-style>`, `<repeat>`, and `<ending>` import (including implicit forward repeats, orphan `<ending type="stop">` normalization, implicit 2nd endings, multi-bar voltas, and `discontinue` brackets) and multi-part export across all 16 corpus scores.
- Deterministic `pkg/core/playback` repeat/volta unrolling with exact `measure.Fraction` arithmetic, bounded cycle guard, per-occurrence `fermataTimeline`/tie/expression/grace alignment, and `web/src/playback/core/planValidation.ts` compatibility.
- Delegated Verovio MEI 5.0 `rptstart`/`rptend`/`rptboth`/`dbl`/`end` barline attributes and grouped `<ending>` containers with 100% 1:1 hit-map bijection.
- Web UI collision-free keyboard shortcuts, Command Palette actions, measure-barline/volta UI controls, WASM parity, Vitest, and Playwright E2E tests.

**Explicitly Out of Scope (Deferred):**
- D.C., D.S., Segno, Coda, and Fine navigation jumps (`handel-lascia-chio-pianga` already passes Part A with zero disallowed warnings).
- Expanded ensemble `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), and transposition UI (`pillar:ensemble-instruments-transposition` — final vertical slice).
- Mid-measure barlines (`<barline location="middle">`, 0 occurrences across all 16 corpus scores).
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, or `Makefile`.

### Planned Domain Fan-Out (Post-Design)
1. `score-core` (`pkg/core/score`): `MeasureMeta` barline/repeat/volta schema, `Clone()`, `Validate()`, `JW1`/JSON backward-compatible codec, typed `*Barline*Command`/`*Repeat*Command`/`*Volta*Command` with atomic undo/redo `Patch` and `UnmarshalCommand` registration, unit & purity tests.
2. `musicxml-playback` (`pkg/core/musicxml`, `pkg/core/playback`, `cmd/jiwa-cli`): Lossless `<barline>`/`<bar-style>`/`<repeat>`/`<ending>` import (including orphan-stop normalization & multi-bar voltas) and multi-part export, deterministic repeat/volta unroller with bounded cycle guard and per-occurrence fermata/tie/expression/grace compilation, 16-score corpus round-trip & playback tests.
3. `engraver-mei` (`web/src/contracts`, `web/src/engraver`, `web/src/playback`): `MeasureMetaDTO` & command contracts, MEI 5.0 `rptstart`/`rptend`/`rptboth`/`dbl`/`end` and grouped `<ending>` serialization (handling mid-score `<scoreDef>` and `discontinue` hooks), Verovio WASM Gate + `HitMapCoverageSpec` 1:1 bijection tests, and `web/src/playback` verification for unrolled `MeasureSpans`/`PlayheadSpans`.
4. `web-editor-repeats` (`cmd/jiwa-wasm`, `web/src/core-client`, `web/src/editor`, `web/e2e`): WASM rebuild (`< 2.5 MB` gzipped) & parity tests, collision-free `KeyIntentPolicy` shortcuts, Command Palette actions & UI controls wired to typed `Repeat`/`Volta`/`Barline` commands, Vitest + Playwright E2E tests.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, musicxml-interop-specialist, music-engraving-specialist, web-audio-playback-engineer, notation-ux-keyboard-ergonomist]`

1. **`symbolic-music-ast-architect`**: Freezes the canonical `MeasureMeta` structural barline, repeat, and volta schema, `Score.Validate()` invariants (including multi-bar volta contiguity and `omitempty` JSON + `JW1` backward compatibility), typed `*Barline*Command`/`*Repeat*Command`/`*Volta*Command` with atomic undo/redo `Patch`, and `purity_test.go` / `docs/ontology.cue` compliance.
2. **`musicxml-interop-specialist`**: Designs lossless `<barline>`, `<bar-style>`, `<repeat direction="forward|backward">`, and `<ending number="..." type="start|stop|discontinue">` import and multi-part export across all 16 corpus scores, resolving Mozart K.458 / Haydn Op.74 No.1 orphan `<ending type="stop">` markers, Joplin implicit 2nd endings, and Schumann multi-bar voltas with zero disallowed warnings.
3. **`music-engraving-specialist`**: Specifies MEI 5.0 `left="rptstart"`, `right="rptend"`, `right="rptboth"`, `right="dbl"`, `right="end"` barline attributes and grouped `<ending>` containers in `MeiSerializer` (handling mid-score `<scoreDef>` and `discontinue` open hooks) while guaranteeing clean Verovio rendering and 100% 1:1 `HitMapCoverageSpec` bijection.
4. **`web-audio-playback-engineer`**: Designs deterministic repeat/volta unrolling in `pkg/core/playback` (implicit forward-repeat scoping, multi-section anchors, bounded cycle guard, per-occurrence `fermataTimeline`/tie/expression/grace alignment) and verifies gapless `MeasureSpans`/`PlayheadSpans` compatibility with `web/src/playback/core/planValidation.ts`, `LoopWindow`, and hot-swap scheduling.
5. **`notation-ux-keyboard-ergonomist`**: Designs collision-free keyboard shortcuts (respecting sacred `A–G`, no `Alt+*`, and existing Epic 1–4 bindings), Command Palette actions, and measure barline/repeat/volta UI controls in `web/src/editor/` (reaching `5/5` command families in `pillar:editor-commands`), plus Vitest and Playwright E2E verification.

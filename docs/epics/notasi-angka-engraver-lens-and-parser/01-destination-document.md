# Pure Notasi Angka Engraver Lens, Parser, and Hit-Map Contract

- **Goal:** `optional-notasi-angka-lens` (`.bizwf/goals/optional-notasi-angka-lens/charter.md`)
- **Rationale:** Implements the pure TypeScript Notasi Angka engraver lens (EngraverPort), movable-do projection, layout/SVG generator, companion text parser to typed Commands/ScoreDTO, and comprehensive unit/hit-map tests on Abide With Me SATB, advancing the oracle from 2/6 (33.33%) to 4/6 (66.67%) while keeping pkg/core untouched and honoring engraver architecture boundaries. Epic 2 will then wire lazy dynamic import() activation in Command Palette/View menu with zero default header footprint and add dual-viewport Playwright E2E to reach 6/6 (100%).

## Target Paths

- `web/src/engraver/core/notasiAngkaProjection.ts`
- `web/src/engraver/core/notasiAngkaParser.ts`
- `web/src/engraver/core/notasiAngkaLayout.ts`
- `web/src/engraver/core/notasiAngkaSvg.ts`
- `web/src/engraver/notasiAngkaEngraver.ts`
- `web/src/engraver/__tests__/notasiAngkaLens.test.ts`

## Verification Criteria

- NotasiAngkaEngraver implements EngraverPort (init, render, dispose) under web/src/engraver/notasiAngkaEngraver.ts with zero DOM dependencies and zero external font URLs, ready for dynamic import() lazy loading.
- Renders authentic Indonesian choral notasi angka SVG from notation-agnostic ScoreDTO: do=<Key> header metadata, movable-do degrees 1-7, accidental slashes, rest 0, sustain dots, octave dots above/below, single/double rhythm overbars, barlines, slurs, multi-stanza lyrics, and SATB vertical system stacking across desktop and mobile pageWidthPx.
- Pure notasiAngkaParser converts clean notasi angka text notation into typed Command[] and ScoreDTO without touching pkg/core/**.
- web/src/engraver/__tests__/notasiAngkaLens.test.ts passes via vitest and proves 100% of AST eventIds in Abide With Me SATB resolve to valid non-zero EventHitBox bounding boxes via buildRenderedScore/HitMapCoverageSpec, plus validates movable-do key/octave/overbar/accidental/lyric projection and parser conversion.
- npm --prefix web run typecheck and npm --prefix web run test (including architectureBoundary.test.ts with <=500 LOC per core file and zero cross-domain imports) pass cleanly.
- ./scripts/goal-notasi-angka-oracle.sh passes 4/6 checks (66.67%): check:go-core-ast-notation-agnostic, check:notasi-angka-lens-renderer-and-parser, check:notasi-angka-bbox-hitmap-contract, and check:web-typecheck-and-unit-tests.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document — `notasi-angka-engraver-lens-and-parser`

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, `.bizwf/goals/optional-notasi-angka-lens/charter.md`, Vertical Epic 1 of 2)  
> **Workflow Track:** `--type swe` (pure TypeScript engraver lens, movable-do projection, deterministic SVG layout, companion text parser, and hit-map contract tests under `web/src/engraver/**`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

## Essential Problem & Outcome

### The Problem
`jiwa` already maintains a strictly notation-agnostic musical AST in `pkg/core/score` and delegates Western staff engraving behind the narrow `EngraverPort` (`ScoreDTO -> RenderedScore`) in `web/src/contracts/engraver.ts`. Indonesian choral directors and singers, however, rehearse primarily in **numbered musical notation (*notasi angka*)**, and `jiwa` currently has no pluggable *notasi angka* renderer or text converter:

1. **No Pluggable *Notasi Angka* `EngraverPort` Renderer (`web/src/engraver/`):** `VerovioEngraver` is the only `EngraverPort` implementation. There is no pure TypeScript movable-do projection (`KeySignature` + `Pitch` + rational `Fraction` durations -> scale degrees `1–7`, chromatic slashes, octave dots, sustain dots `.`, and single/double rhythm overbars), no deterministic SATB vertical system layout engine, and no offline-safe SVG generator.
2. **No Hit-Map Parity Verification for *Notasi Angka*:** Rehearsal features (beat-clicking playhead, selection highlights, bar looping via `mNumBBox`, and 0ms CSS Spotlight via `g.staff[data-n]`) depend on 100% 1:1 AST-to-`EventHitBox` bijection enforced by `buildRenderedScore` and `HitMapCoverageSpec`. Without a verified *notasi angka* hit-map on `Abide With Me` SATB, Epic 2 cannot deliver rehearsal parity when switching lenses.
3. **No Pure *Notasi Angka* Text Parser:** There is no notation-agnostic parser converting clean Indonesian *notasi angka* text notation into typed `pkg/core` `Command[]` and `ScoreDTO` without touching `pkg/core/**`.

### Target Outcome & Measurable Exit Criteria
Deliver the complete, pure TypeScript *notasi angka* engraver lens (`NotasiAngkaEngraver` implementing `EngraverPort`), movable-do projection, deterministic responsive layout and SVG renderer, companion text parser (`notasiAngkaParser`), and comprehensive unit/hit-map test suite — advancing `./scripts/goal-notasi-angka-oracle.sh` from **2/6 (`33.33%`)** to **4/6 (`66.67%`)** while keeping `pkg/core/**` untouched and leaving zero default UI footprint for Western-staff users.

- **Measurable Exit Criteria:**
  1. **`NotasiAngkaEngraver` (`web/src/engraver/notasiAngkaEngraver.ts`):** Implements `EngraverPort` (`init`, `render`, `dispose`) with zero DOM dependencies, zero external font URLs, and zero static re-export in `web/src/engraver/index.ts` so Epic 2 can load it lazily via dynamic `import()`.
  2. **Authentic Movable-Do Projection (`web/src/engraver/core/notasiAngkaProjection.ts`):** Projects `ScoreDTO` (`KeySignature`, `TimeSignature`, `Pitch`, rational `Fraction` durations, ties, slurs, chords, multi-stanza lyrics) into `do=<Key>` header metadata, movable-do scale degrees `1–7`, raised/lowered chromatic accidental slashes, rest `0`, sustain dots (`.`), octave dots above/below, and single/double rhythm overbar groups (including dotted-beat pairs such as `3/8 + 1/8` in `4/4`).
  3. **Deterministic Responsive Layout & SVG (`web/src/engraver/core/notasiAngkaLayout.ts`, `web/src/engraver/core/notasiAngkaSvg.ts`):** Computes pure numeric beat-grid geometry without DOM `getBBox`, wraps measures into SATB vertically stacked systems respecting both desktop (`1200–1440px`) and mobile (`360–390px`) `pageWidthPx` with `page.width <= options.pageWidthPx`, and emits offline-safe inline SVG carrying `g.staff[data-n]`, `g.measure`, `g.note`, `g.rest`, `g.slur[data-staff]`, and `g.mNum` hooks for Spotlight and rehearsal parity.
  4. **Pure *Notasi Angka* Text Parser (`web/src/engraver/core/notasiAngkaParser.ts`):** Parses clean *notasi angka* text notation (headers, `do=<Key>`, time signature, tempo, SATB/single-part lines, degrees `1–7`, octave marks, accidental slashes, rests `0`, sustain dots `.`, overbar subdivisions, barlines `|`, and lyrics) into deterministic `ScoreDTO` and typed `Command[]` (`web/src/contracts/commands.ts`) with zero `pkg/core/**` modifications.
  5. **100% Hit-Map & Architecture Gates (`web/src/engraver/__tests__/notasiAngkaLens.test.ts`):** Passes via Vitest, proving all 91 AST `eventId`s across all 8 measures and 4 SATB staves of `Abide With Me` (`web/src/editor/adapters/demoAbideWithMe.json`) resolve to valid non-zero `EventHitBox` bounding boxes through `buildRenderedScore` / `HitMapCoverageSpec` on both desktop and mobile widths, validating projection edge cases and parser round-trips, and passing `npm --prefix web run typecheck`, `npm --prefix web run test` (including `architectureBoundary.test.ts`), and 4/6 checks in `./scripts/goal-notasi-angka-oracle.sh`.

### Core Architectural Invariants (Non-Negotiable)
1. **Notation-Agnostic Go Core (`pkg/core/**` Forbidden):** Zero edits to `pkg/core/**`. All movable-do logic lives strictly in `web/src/engraver/**` and consumes existing `ScoreDTO` fields.
2. **Engraver Purity & 500 LOC Ratchet (`architectureBoundary.test.ts`):** Every file in `web/src/engraver/core/**` must be `<= 500 LOC`, contain zero DOM tokens (`window`, `document`, `HTMLElement`, `SVGElement`, `DOMPoint`, `getBBox`, `getScreenCTM`), zero cross-domain imports (`pkg/core`, `/editor/`, `/playback/`, `/core-client/`), zero duplicate `Rational` definitions (import `Rational` from `../../contracts/rational`), zero `TODO`/`FIXME`/`NotImplemented` markers, and zero external `http(s)://` URLs.
3. **1:1 AST-to-HitBox Bijection (`HitMapCoverageSpec`):** `NotasiAngkaEngraver.render()` must pass through `buildRenderedScore(score, rawPages, durationMs)` so every page, system, staff, measure (`mNumBBox`), and event (`anchorX` strictly monotonic per voice) satisfies `HitMapCoverageSpec` with zero exceptions.
4. **Zero Default UI Footprint & Lazy-Load Readiness:** Epic 1 makes zero changes to `web/src/editor/**` or `web/src/engraver/index.ts`, ensuring zero impact on Western-staff users or the default entry bundle.
5. **Protected Paths Untouched:** Never modify `pkg/core/**`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires implementing four pure core modules (`notasiAngkaProjection.ts`, `notasiAngkaParser.ts`, `notasiAngkaLayout.ts`, `notasiAngkaSvg.ts`), the `NotasiAngkaEngraver` adapter (`notasiAngkaEngraver.ts`), and the Vitest suite (`notasiAngkaLens.test.ts`).
- **`fe_needed: false`**: Epic 1 is strictly a headless pure-TypeScript library + SVG string generator under `web/src/engraver/**` verified in Node via Vitest and TypeScript. Interactive UI activation (Command Palette / View menu) and dual-viewport Playwright E2E belong to Epic 2.
- **`state_diagram_needed: false`**: The lens is a pure deterministic pipeline (`ScoreDTO -> Projection -> Layout -> SVG + RawPageGeometry -> buildRenderedScore`) behind a trivial 3-method `EngraverPort` (`init`, `render`, `dispose`) with no multi-stage user workflow, modal lifecycle, or async approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/contracts/{engraver.ts,score.ts,commands.ts}`, `web/src/engraver/core/{hitMapCoverageSpec.ts,hitMapNormalizer.ts,keySignature.ts,errors.ts}`, `web/src/engraver/__tests__/architectureBoundary.test.ts`, `web/src/editor/adapters/{sheetViewport.ts,demoAbideWithMe.json}`, `web/src/styles/editor.css`, and `web/vite.config.ts` surfaced **six concrete technical traps** for Stage 2 to resolve before coding:

1. **`architectureBoundary.test.ts:78` Rejects Literal `xmlns="http://www.w3.org/2000/svg"`:**
   - *Empirical finding:* `web/src/engraver/__tests__/architectureBoundary.test.ts:78` asserts that no production file under `web/src/engraver/**` matches `/https?:\/\/(?!www\.music-encoding\.org\/ns\/mei|127\.0\.0\.1|localhost)/`.
   - *Challenge:* Writing `xmlns="http://www.w3.org/2000/svg"` inside `notasiAngkaSvg.ts` will immediately fail `architectureBoundary.test.ts`! Meanwhile, `sheetViewport.ts:136` mounts `page.svgMarkup` via HTML5 `pageEl.innerHTML = page.svgMarkup`, where `<svg viewBox="...">` requires no `xmlns` attribute at all.
   - *Required Stage 2 Decision:* Emit valid HTML5 inline `<svg viewBox="..." width="..." height="..." data-lens="notasi-angka">` without a literal `http://www.w3.org/2000/svg` URL so `architectureBoundary.test.ts` stays 100% unmodified and green.

2. **0ms CSS Spotlight & Rehearsal Parity Depend on Specific SVG Class/Attribute Hooks (`editor.css:331-358`, `sheetViewport.ts:136`):**
   - *Empirical finding:* `web/src/styles/editor.css:331-358` drives 0ms CSS Spotlight dimming using `.jiwa-sheet[data-spotlight-staff] g.staff[data-n]` and `[data-staff="<staffN>"]` (`1..12`), and `AGENTS.md §3` / Playwright E2E tests query `g.note` elements in rendered SVGs.
   - *Challenge:* If `notasiAngkaSvg.ts` invents non-standard SVG grouping without `g.staff[data-n="<staffN>"]`, `g.measure`, `g.note`, `g.rest`, `g.slur[data-staff="<staffN>"]`, and `g.mNum`, Epic 2's Spotlight and rehearsal E2E checks will fail or require rewriting `notasiAngkaSvg.ts`.
   - *Required Stage 2 Decision:* Freeze the exact SVG class/attribute contract in Epic 1 so `sheetViewport.ts` and `editor.css` Spotlight work out of the box in Epic 2 with zero CSS hacks.

3. **`HitMapCoverageSpec` Strict Bijection vs. Sustain Dots, Ties, Chords, and Monotonic `anchorX` (`hitMapCoverageSpec.ts:160-210`):**
   - *Empirical finding:* `buildRenderedScore` enforces `HitMapCoverageSpec`: `rendered.staves.length === systems.length * totalStaffCount`, every non-pickup bar has a positive finite `mNumBBox` (and pickup bar has `mNumBBox === null`), and every AST `eventId` maps 1:1 to an `EventHitBox` with strictly monotonic `anchorX` (`eBox.anchorX > prevAnchorX`) within each `(measureId, staffId, voiceId)`.
   - *Challenge:* In *notasi angka*, a half note (`1/2`) renders as `1 .` (2 beat slots), a dotted quarter + eighth (`3/8 + 1/8` — present in `Abide With Me`) shares an overbar on the sustain dot and eighth note, a tie renders as a sustain dot (`.`), and a chord stacks multiple digits vertically. Emitting extra hitboxes for sustain dots or omitting tied-event hitboxes will throw `ErrHitMapIncomplete`.
   - *Required Stage 2 Decision:* Freeze exact `EventHitBox` geometry rules: 1 hitbox per AST `eventId` (covering its primary glyph/cell with strictly increasing `anchorX` per voice), sustain dots rendered as visual non-hit children inside the owning note's `<g class="note" id="...">` (or tied continuation's own `<g class="note" id="...">`), chords stacked vertically within a single `EventHitBox`, and multi-voice layers (`layerN: 1..4`) offset cleanly without breaking per-voice `anchorX` monotonicity.

4. **Movable-Do Tonic Mapping, SATB Octave-Dot Anchor, & Dotted-Beat Overbars (`demoAbideWithMe.json`):**
   - *Empirical finding:* `web/src/editor/adapters/demoAbideWithMe.json` is an 8-measure SATB score (`91` events, `17` spans: `dynamic`, `tie`, `hairpin`, `slur`, 1 lyric verse, durations `1/2`, `1/4`, `1/8`, `3/4`, `3/8`) in **Eb major** (`fifths: -3, mode: "major"`), `4/4`, `bpm: 96`.
   - *Challenge:* Ambiguous movable-do conventions cause subtle bugs:
     - *Major vs. Minor:* Major tonic maps to `1` (`do = <MajorTonic>`); minor keys in Indonesian choral *notasi angka* typically map the relative major to `do` (tonic = `6` / `la`, header `do = <RelativeMajor> (la = <MinorTonic>)`).
     - *Octave-dot reference:* With `do = Eb` anchored at `Eb4` (`midi 63`, middle octave `Eb4..D5`), Soprano (`Eb4..Eb5`) sits naturally in the undotted middle octave, Alto/Tenor use 1 lower dot, and Bass uses 1–2 lower dots. Anchoring at `C4` vs. tonic-nearest-`C4` changes dot counts for high keys (`A`, `Bb`, `B`) vs. low keys (`C`, `D`, `Eb`).
     - *Chromatic slashes:* Raised scale degrees (`1/`, `2/`, `4/`, `5/`, `6/`) vs. lowered degrees (`2\`, `3\`, `5\`, `6\`, `7\`) must disambiguate enharmonic spelling using `Pitch.step` + `Pitch.alter` relative to the key's diatonic scale.
     - *Overbars:* Must handle pure eighth/sixteenth runs AND dotted-quarter (`3/8`) sustain-dot + eighth (`1/8`) beam groups cleanly using exact `Rational` beat arithmetic (zero floating-point beats).
   - *Required Stage 2 Decision:* Freeze the exact movable-do major/minor rule, octave-dot reference formula, chromatic slash disambiguation table, and rational beat-slot overbar algorithm.

5. **Pure *Notasi Angka* Text Parser Grammar & `ScoreDTO`/`Command[]` Determinism (`notasiAngkaParser.ts`):**
   - *Empirical finding:* `ScoreDTO` requires `schemaVersion: "2.0"`, deterministic IDs, exact rational `Fraction` durations summing to bar capacity, and valid `measureMap[0]` metadata; `Command[]` uses `InitEnsemblePreset`, `AddPart`, `SetKeySignature`, `SetTimeSignature`, `SetTempo`, `SetMetadata`, `AppendMeasure`, `PutEvent`, `SetEventLyrics`, and `AddSpan`.
   - *Challenge:* An underspecified text syntax leads to ambiguous beat division (e.g., `1 2 3 4` vs. beamed eighth pairs `(1 2)` or `1_2`, sustain dots `.`, ties, octave suffixes `'` / `,`, accidental slashes `/` / `\`, multi-part blocks `S:`/`A:`/`T:`/`B:`, and lyric lines `L:`). Furthermore, `notasiAngkaParser.ts` must stay `<= 500 LOC` and import zero `pkg/core` or `editor` modules.
   - *Required Stage 2 Decision:* Freeze a clean, minimal EBNF grammar for *notasi angka* text input, explicit error diagnostics on malformed input, deterministic ID synthesis for `ScoreDTO`, and the exact `Command[]` sequence emitted for replay through `pkg/core`.

6. **Lazy-Load Isolation (`engraver/index.ts` & `vite.config.ts`) and Mobile `pageWidthPx` Overflow Prevention:**
   - *Empirical finding:* `web/vite.config.ts:55` currently maps `/src/engraver/` to the `"engraver"` chunk (and `web/vite.config.ts` is outside Allowed Paths for this goal). Meanwhile, `web/src/engraver/index.ts` is imported by the default Western-staff path.
   - *Challenge:* Re-exporting `NotasiAngkaEngraver` from `web/src/engraver/index.ts` would eagerly pull it into the default bundle. Also, if `notasiAngkaLayout.ts` uses fixed wide bar widths instead of computing `measuresPerSystem` from `options.pageWidthPx`, mobile `390×844` rendering in Epic 2 will horizontally overflow.
   - *Required Stage 2 Decision:* Keep `web/src/engraver/notasiAngkaEngraver.ts` standalone (not re-exported from `web/src/engraver/index.ts`), and enforce `page.width <= options.pageWidthPx` across both desktop (`1200px`) and mobile (`360–390px`) widths in `notasiAngkaLayout.ts` and `notasiAngkaLens.test.ts`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Unit & Hit-Map Bijection (`vitest`):** `npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts` proves 100% `HitMapCoverageSpec` bijection on `Abide With Me` SATB (all 91 events, 8 measures, 4 staves) at both desktop (`1200px`) and mobile (`360px`) widths, plus movable-do projection, chromatic slash, octave-dot, overbar, lyric, slur, and parser round-trip tests.
2. **Gate 2 — Architecture Boundary & Full Web Suite:** `npm --prefix web run typecheck` and `npm --prefix web run test` (including `architectureBoundary.test.ts` enforcing `<= 500 LOC`, zero DOM/cross-domain imports, zero external URLs) pass with zero errors.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-notasi-angka-oracle.sh`):** Advances from `2/6 (33.33%)` to `4/6 (66.67%)`, passing `check:go-core-ast-notation-agnostic`, `check:notasi-angka-lens-renderer-and-parser`, `check:notasi-angka-bbox-hitmap-contract`, and `check:web-typecheck-and-unit-tests`.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`notasi-angka-engraver-lens-and-parser` — Vertical Epic 1):**
- `web/src/engraver/core/notasiAngkaProjection.ts`: Pure movable-do pitch/octave/accidental/rhythm/overbar/lyric/slur projection from `ScoreDTO`.
- `web/src/engraver/core/notasiAngkaParser.ts`: Pure *notasi angka* text parser producing `ScoreDTO` and typed `Command[]`.
- `web/src/engraver/core/notasiAngkaLayout.ts`: Pure deterministic beat-grid & responsive SATB system layout producing `RawPageGeometry` without DOM measurement.
- `web/src/engraver/core/notasiAngkaSvg.ts`: Pure offline-safe SVG markup generator with Spotlight-compatible `g.staff[data-n]`/`g.note`/`g.rest`/`g.mNum` hooks.
- `web/src/engraver/notasiAngkaEngraver.ts`: Standalone `NotasiAngkaEngraver` implementing `EngraverPort` (`init`, `render`, `dispose`) backed by `buildRenderedScore`.
- `web/src/engraver/__tests__/notasiAngkaLens.test.ts`: Comprehensive Vitest suite covering `Abide With Me` SATB hit-map bijection, desktop/mobile responsive wrapping, movable-do edge cases, and parser conversion/round-trips.

**Explicitly Out of Scope (Deferred to Epic 2 or Forbidden):**
- Command Palette / View menu lens switcher wiring, `editorShell.ts` dynamic `import()`, or any `web/src/editor/**` changes (Epic 2).
- Dual-viewport Playwright E2E `web/e2e/notasi-angka-lens.spec.ts` (Epic 2).
- Any edits to `pkg/core/**`, `web/src/engraver/index.ts`, `web/vite.config.ts`, `scripts/goal-*.sh`, `testdata/corpus/**`, `docs/ontology.cue`, or `.bizwf/goals/**`.

### Planned Domain Fan-Out (Post-Design)
1. `notasi-angka-projection-and-parser` (`web/src/engraver/core/notasiAngkaProjection.ts`, `web/src/engraver/core/notasiAngkaParser.ts`): Pure movable-do scale/octave/accidental/overbar/tie/lyric projection from `ScoreDTO` and companion *notasi angka* text parser emitting `ScoreDTO` + `Command[]` (`<= 500 LOC` each).
2. `notasi-angka-layout-svg-and-tests` (`web/src/engraver/core/notasiAngkaLayout.ts`, `web/src/engraver/core/notasiAngkaSvg.ts`, `web/src/engraver/notasiAngkaEngraver.ts`, `web/src/engraver/__tests__/notasiAngkaLens.test.ts`): Pure responsive SATB layout, offline-safe Spotlight-compatible SVG renderer, `EngraverPort` adapter via `buildRenderedScore`, and full `Abide With Me` SATB hit-map + projection + parser Vitest suite.

---

## Nominated Research Council Experts

`nominated_personas: [indonesian-choral-notasi-angka-specialist, engraver-architecture-and-hitmap-auditor, svg-layout-and-responsive-typography-architect]`

1. **`indonesian-choral-notasi-angka-specialist`**: Freezes authentic Indonesian choral *notasi angka* conventions — major/minor `do=<Key>` header & tonic mapping, SATB octave-dot reference anchor (verified against `Abide With Me` in Eb major), chromatic accidental slash disambiguation (`/` raised vs. `\` lowered), rational beat-slot sustain dots (`.`) and single/double rhythm overbars (including dotted-quarter `3/8 + 1/8` pairs), slurs, multi-stanza lyrics, and the clean EBNF grammar for `notasiAngkaParser.ts` emitting `ScoreDTO` + `Command[]`.
2. **`engraver-architecture-and-hitmap-auditor`**: Audits `NotasiAngkaEngraver` against `EngraverPort`, `buildRenderedScore`, and `HitMapCoverageSpec` (1:1 AST `eventId` bijection, monotonic `anchorX`, pickup vs. numbered `mNumBBox`, `staves.length === systems.length * totalStaffCount`), enforces `architectureBoundary.test.ts` (`<= 500 LOC` per core file, zero DOM/cross-domain imports, zero `http://www.w3.org/2000/svg` literal URLs, zero duplicate `Rational`), verifies Spotlight `g.staff[data-n]`/`g.note` compatibility, and preserves lazy-load isolation from `web/src/engraver/index.ts`.
3. **`svg-layout-and-responsive-typography-architect`**: Freezes the pure numeric beat-grid measurement model (zero DOM `getBBox`), responsive system-breaking formula for desktop (`1200–1440px`) and mobile (`360–390px`) `pageWidthPx` guaranteeing `page.width <= options.pageWidthPx`, vertical stacking clearances for SATB rows (overbars, upper/lower octave dots, slurs, multi-stanza lyrics, bar numbers), and offline-safe system monospace/serif SVG typography.

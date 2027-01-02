# 02b. Epic PRD — `notasi-angka-engraver-lens-and-parser`

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 1 of 2)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:optional-notasi-angka-lens`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `notasi-angka-projection-and-parser` (Wave 1) -> `notasi-angka-layout-svg-and-tests` (Wave 2), or single cohesive domain with ordered internal phases (Stage 4 TRD-I decides)  
> **Research Council Roster:** Product Manager, Software Architect, Indonesian Choral *Notasi Angka* Specialist, Engraver Architecture & Hit-Map Auditor, SVG Layout & Responsive Typography Architect, Security Red-Team Auditor

---

## In Three Sentences

Indonesian choir directors and singers rehearse primarily in numbered musical notation, yet today the app can only engrave Western five-line staves. This epic builds a standalone, pure TypeScript numbered-notation engraver and companion text parser directly over the existing notation-agnostic score model without touching the Go core or default editor toolbar. Singers get authentic movable-do choral notation with exact note click-targeting and responsive mobile wrapping, while Western-staff users see zero bundle bloat or interface clutter.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance oracle from `2/6` (`33.33%`) to `4/6` (`66.67%`) |
| **Core Isolation** | Zero edits to `pkg/core/**` or `web/src/engraver/index.ts` |
| **Movable-Do Model** | Relative major `do`, diatonic octave anchor, exact rational overbars |
| **Responsive SVG** | 1:1 pixel `viewBox`, offline typography, Spotlight-ready hooks |
| **Companion Parser** | Linear-time EBNF parser emitting valid score and typed commands |
| **Out of Scope** | Editor menu switcher and dual-viewport Playwright suite (Epic 2) |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

The Go musical core already keeps every score strictly notation-agnostic, storing pitches, key signatures, exact rational durations, spans, and lyrics independently of visual staff engraving. However, three gaps block optional numbered musical notation (*notasi angka*) support:

1. **Single engraver implementation:** Only the Western-staff adapter implements the engraver contract (`EngraverPort`). No pure projection exists to translate key signatures, pitches, ties, chords, and rational durations into numbered scale degrees, chromatic slashes, octave dots, and rhythm overbars.
2. **No verified hit-map or Spotlight parity:** Rehearsal tools such as beat-click playhead jumping, loop dragging, and voice Spotlight dimming depend on strict 1:1 event bounding boxes and specific markup hooks. Without deterministic layout and contract verification on four-part choral music, switching lenses in Epic 2 would break rehearsal controls.
3. **No text-to-score converter:** Choir arrangers often draft hymns in plain numbered text notation. No pure parser exists to convert clean *notasi angka* text into a validated score document and typed core commands.

### Concrete Worked Example (Engraving and Parsing *Abide With Me* SATB)

1. **Project the four-part score:** Choir director "Sari" opens *Abide With Me* (`8` measures, `91` events, `4` voices in `Eb` major at `96` BPM). The pure projection reads the key signature (`fifths: -3`), emits the header `do = Eb`, keeps all `20` Soprano notes undotted in the middle octave (`1` through `6`), marks Soprano's `A4` natural in bar `7` as a raised fourth (`4/`), and places Tenor (`-1` dot) and Bass (`-1` to `-2` dots) cleanly below.
2. **Build beat-grid overbars and ties:** In Bass bar `6`, the dotted quarter `Eb3` plus eighth `D3` splits cleanly across beat `3` and beat `4`, beaming the sustain dot and eighth note together under a single overbar. In Tenor bar `4`, the tied continuation note renders as a sustain dot inside its own hit-mapped note group so clicking beat `3` still moves the playhead accurately.
3. **Lay out responsively for desktop and phone:** At desktop width (`1200px`), the zero-DOM layout engine packs `2` systems of `4` measures (`1200 × ~550px`) with all four voices aligned vertically by beat column. At mobile width (`360px`), it automatically reflows into `4` systems of `2` measures (`page.width <= 360px`) with zero horizontal overflow.
4. **Verify hit-map bijection and Spotlight hooks:** The engraver normalizes all `91` events, `8` numbered bar badges, and `4` staves per system through `buildRenderedScore`. Every staff carries `g.staff[data-n]` while slurs, dynamics, and part labels sit as sibling `[data-staff]` groups so CSS Spotlight dims non-solo voices cleanly in Epic 2.
5. **Parse plain numbered text back to score and commands:** Sari pastes a `4`-voice numbered text excerpt into `parseNotasiAngka`. Within milliseconds, the parser validates every bar's exact rational capacity, outputs a valid score document and typed `Command[]`, and renders back through the same engraver with `100%` hit-map coverage.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Sari")** | Rehearsing Indonesian hymns | Authentic four-part *notasi angka* with beat-click rehearsal | Movable-do projection, exact hit-map, Spotlight parity |
| **Choral Arranger ("Budi")** | Drafting hymns in plain text | Convert numbered text into editable scores cleanly | Deterministic parser outputting score and typed commands |
| **Editor Maintainer ("Dian")** | Wiring lens switcher in Epic 2 | Lazy-load lens with zero Western-staff regressions | Standalone `EngraverPort` with zero entry-bundle impact |

### North-Star Measurable Exit Criteria

1. **Pure Movable-Do Projection & Companion Parser:** Implement `notasiAngkaProjection.ts` and `notasiAngkaParser.ts` under `web/src/engraver/core/`, each `<= 500` lines with zero DOM calls and exact rational arithmetic.
2. **Deterministic Responsive Layout & Offline SVG:** Implement `notasiAngkaLayout.ts`, `notasiAngkaSvg.ts`, and `notasiAngkaEngraver.ts` adhering to `EngraverPort` and `HitMapCoverageSpec` across desktop and mobile widths with zero external URLs.
3. **Full Test, Boundary & Oracle Verification:** Pass `notasiAngkaLens.test.ts` (all `91` events in *Abide With Me* SATB), `architectureBoundary.test.ts`, full web typecheck/tests, and `4/6` checks (`66.67%`) on the frozen goal oracle.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `web/src/contracts/**`, `web/src/engraver/**`, `web/src/editor/**`, `web/src/styles/editor.css`, `pkg/core/score/{id.go,factory.go}`, and the `Abide With Me` SATB fixture. Eight binding decisions resolve every technical and security trap before design and coding.

### Decision 1: Relative Movable-Do Tonic, Header & Mid-Score Key Changes (`notasiAngkaProjection.ts`)

Indonesian choral hymnals (*Kidung Jemaat*, *Puji Syukur*, *Madah Bakti*) use **relative movable-do**: major keys map the tonic to `1` (`do`), and minor keys map the relative major to `1` (`do`) so the minor tonic is `6` (`la`).

- **All 15 key signatures (`fifths: -7..+7`):** Map every `fifths` value deterministically to its major tonic name (`Cb, Gb, Db, Ab, Eb, Bb, F, C, G, D, A, E, B, F#, C#`) and relative minor tonic (`Ab, Eb, Bb, F, C, G, D, A, E, B, F#, C#, G#, D#, A#`).
- **Header metadata format:** Render `do = <MajorTonic>` for major keys (for example, `do = Eb`) and `do = <MajorTonic> (la = <MinorTonic>)` for minor keys (for example, `do = Eb (la = C)`).
- **Mid-score key changes:** Whenever `measureMap[i].keySignature` appears after measure `0`, update the active `KeySignatureSpec` from measure `i` onward and emit an inline key-change label above that bar.

### Decision 2: Diatonic Octave-Dot Anchor & Chromatic Slash Disambiguation (`notasiAngkaProjection.ts`)

Using semitone modulo-12 math breaks on enharmonic boundaries such as `Cb4` versus `B3` or `E#4` versus `F4`. Projection and parsing must therefore operate in **diatonic step space**.

- **Exact diatonic anchor formula:** Index letter steps `C=0..B=6` and define `diatonicNumber(step, octave) = octave * 7 + stepIndex`. Anchor the middle undotted octave (`octaveOffset = 0`) at `doBaseOctave = 4` for tonics `C` through `G`, and `3` for tonics `A` and `B` so every tonic sits close to `C4` (`Ab3..G#4`).
- **Degree and octave offset:** Compute `diff = diatonicNumber(step, octave) - tonicDiatonic`. Then `octaveOffset = Math.floor(diff / 7)` (`0` undotted, `+1/+2` dots above, `-1/-2` dots below) and `degree = (((diff % 7) + 7) % 7) + 1`.
- **Empirical check on *Abide With Me* (`do = Eb`):** Soprano (`Eb4..C5`) sits `100%` undotted (`0`), Alto (`D4..F4`) spans `-1..0`, Tenor (`F3..C4`) sits at `-1`, and Bass (`G2..Eb3`) spans `-2..-1`. This formula is also strictly invertible for lossless parser round-trips.
- **Chromatic accidental slashes:** Compare `pitch.alter` against `keySigSpec.defaultAlter(pitch.step)`. Delta `0` gives no slash; `+1` gives raised slash (`/`), mapping Soprano `A4` in `Eb` major cleanly to `4/`; `-1` gives lowered slash (`\`), mapping `Db4` to `7\`; `±2` maps to double-raised or double-lowered without crashing.

### Decision 3: Rational Beat-Slot Sustain Dots, Ties, Chords & Overbars (`notasiAngkaProjection.ts`)

All beat arithmetic must use `Rational` imported from `../../contracts/rational` with zero floating-point beat math and zero duplicate `Rational` types.

- **Active beat unit:** Derive `beatUnit = Rational.of(1, activeTimeSignature.beatType)` (`1/4` in `4/4`, `3/4`, `2/4`; `1/8` in `6/8`, `3/8`; `1/2` in `2/2`).
- **Beat-boundary splitting:** Each note or chord places its primary glyph at its exact rational onset. For every subsequent beat boundary strictly before `onset + duration`, emit a visual sustain dot (`.`) owned by that event; for rests, emit visual rest (`0`) markers per beat.
- **Dotted sub-beat splitting:** When a sub-beat slice equals `3/4` of a beat (such as `3/16` in `4/4`) or `3/8` of a beat (`3/32`), split into a half-beat primary glyph plus a quarter-beat sustain dot so dotted eighth-sixteenth pairs beam authentically.
- **Tied continuations & chords:** Use `SpanIndex.isTiedContinuation(eventId)` so tied continuation events (like Tenor `e_156` in bar `4`) render a primary sustain dot (`.`) inside their own `<g class="note">` and retain their own `EventHitBox`. Chords project as vertically ordered digits (highest pitch top to lowest bottom) inside a single `<g class="note chord">`.
- **Overbar levels & grouping:** Compare each slot's `slotDur.div(beatUnit)`: `>= 1/1` uses `0` bars; `[1/2, 1/1)` or triplet `1/3` uses `1` bar; `[1/4, 1/2)` uses `2` bars; `< 1/4` uses `3` bars. Group maximal contiguous runs per beat bucket (`Rational.bucketIndex(beatUnit)`) per level `1..3` — automatically beaming *Abide With Me* Bass bar `6`'s sustain dot and eighth note (`. 7`) under one overbar.

### Decision 4: Pure *Notasi Angka* Text Parser EBNF, Determinism & Dual Output (`notasiAngkaParser.ts`)

The companion parser converts clean plain-text *notasi angka* into both a complete canonical `ScoreDTO` and typed `Command[]` without importing `pkg/core` or editor modules.

```text
title: Abide With Me
composer: W. H. Monk
do = Eb
time: 4/4
tempo: 96
S: 3 . 3 2 | 1 . 5 . |
L1(S): A- bide with | me; fast |
A: 1 . 7, 7, | 1 . 1 . |
T: 5, . 5, 4, | 3, . 5, . |
B: 1, . 5,, 5,, | 6,, 5,, 3,, . |
```

- **Concise EBNF syntax:** Supports header lines (`title:`, `composer:`, `do = <Key>` with optional `(la = <Minor>)`, `time: N/D`, `tempo: BPM`), part lines (`S:`, `A:`, `T:`, `B:`, `M:`, `V1:`..`V4:`), barlines (single, double, repeat start/end/both), degrees `1`–`7`, slashes `/` (raised) and `\` (lowered), octave suffixes `'`/`''` (up) and `,`/`,,` (down), rest `0`, sustain dot `.`, parenthesized beat subdivisions `(a b)` (nested up to depth `3`, supporting binary and triplet splits), curly slur groups `{...}`, and verse lyric lines `L:` / `L1:`..`L4:` with optional `(PartTag)`.
- **Sustain & cross-bar ties:** A `.` inside a measure extends the preceding note's exact rational duration; a leading `.` immediately after a barline creates a tied continuation note matching the previous bar's final pitch plus a `TieSpanDTO`.
- **Canonical output contract:** Return a discriminated result (`{ ok: true, score, commands }` or `{ ok: false, errors }` with `{ code, line, column, message }`). Mint canonical IDs matching `^[a-z]+_[1-9][0-9]*$` (`m_`, `p_`, `s_`, `v_`, `e_`, `t_`, `sl_`), enforce `validateEngraverInput(score).length === 0`, and emit valid typed commands (`InitEnsemblePreset`, optional `AddPart`, `SetBarline`, `PutEvent`, `SetEventLyrics`, `AddSpan`).

### Decision 5: Zero-DOM Responsive Beat-Grid Layout & 1:1 Pixel ViewBox (`notasiAngkaLayout.ts`)

`SheetViewport` sizes each page wrapper directly from `page.width` and `page.height`, while `SvgOverlayRenderer`, `PlayheadInterpolationStrategy`, and `SpatialHitTestIndex` use raw pixel-scale viewBox offsets (`stroke-width: 2`, hit pad `6`, playhead `±12`).

- **1:1 CSS pixel `viewBox`:** Emit `viewBox="0 0 W H"` where `W = Math.max(1, Math.floor(config.pageWidthPx))`, strictly guaranteeing `page.width <= options.pageWidthPx` across desktop (`1200–1440px`) and mobile (`360–390px`). Support both `continuous` (default single tall page) and `paginated` (page-height chunked with globally contiguous `systemIndex`) modes plus `options.scale`.
- **Unified cross-staff beat grid:** For each measure, compute the sorted union of exact rational slot offsets across all staves and voices so simultaneous beats align vertically across Soprano, Alto, Tenor, and Bass — keeping the full-system vertical playhead exact during Tutti and Spotlight playback.
- **Responsive system wrapping:** Pack up to `4` measures per system on desktop (`[4, 4]` for *Abide With Me*) and `2` measures per system on mobile (`[2, 2, 2, 2]` at `360px` and `390px`), balancing trailing single-bar orphans and compressing columns proportionally when a dense bar exceeds available width so right edges never overflow `pageWidthPx`.
- **Pure numeric text & vertical lane budgeting:** Estimate syllable widths numerically (spreading wide syllables across sustained beat columns), collapse unused dynamic/slur/overbar/lyric lanes per `(system, staff)`, maintain `>= 24px` between systems (preventing `±12px` playhead overlap), and keep `mNumBBox` at least `6px` above Staff `1` so clicking Soprano notes never accidentally triggers `hitTestMeasureNumber` loop dragging.
- **Header de-duplication:** Because `EngravedScoreHeaderView` already renders the large title and composer above page `0`, emit an invisible `<title>` plus a compact `30px` archival header strip (`do = Eb` left, `4/4 · ♩ = 96` right) at the top of page `0`.

### Decision 6: Offline-Safe SVG, Spotlight Parity & CSS Pitfall Guards (`notasiAngkaSvg.ts`)

Auditing `web/src/styles/editor.css` and `architectureBoundary.test.ts` uncovered four subtle pitfalls that must be guarded by contract:

- **Zero literal `http(s)://` URLs:** `architectureBoundary.test.ts` scans raw source (including strings and comments) for external URLs. Omit `xmlns` on `<svg>` completely — HTML5 `innerHTML` mounts `<svg viewBox="..." width="..." height="..." data-lens="notasi-angka">` in the SVG namespace natively.
- **Avoid the Verovio volta CSS transform trap:** `editor.css` applies `transform: translateY(-340px)` to `g.ending + g.measure > g.mNum`. Never emit `<g class="ending">` before `<g class="measure">`; render volta brackets as `<g class="voltaBracket">` inside `g.measure`.
- **Avoid Spotlight double-dimming:** `editor.css` dims both `g.staff[data-n]` and `[data-staff]`. Place `g.labelAbbr`, `g.slur`, `g.dynam`, `g.hairpin`, and `g.dir` with `data-staff="${staffN}"` as **siblings outside** `g.staff[data-n="${staffN}"]`, and never attach `data-staff` to children inside `g.staff`.
- **Offline typography without slashed zeros:** Never use `JetBrains Mono` for numerals because its dotted/slashed zero mimics chromatic slashes. Render digits `1`–`7`, rest `0`, and sustain dots `.` in `var(--font-sans, "Plus Jakarta Sans", system-ui, -apple-system, sans-serif)` (`font-weight: 600; font-variant-numeric: tabular-nums`), and use `var(--font-score, "Newsreader", Georgia, serif)` for `do = <Key>`, lyrics (`g.syl`), bar numbers (`g.mNum`), and labels (`g.labelAbbr`). Use theme-aware `currentColor` and `var(--text-muted)` fills.

### Decision 7: `EngraverPort` Lifecycle, Hit-Map Bijection & Lazy Isolation (`notasiAngkaEngraver.ts`)

`NotasiAngkaEngraver` must behave identically to `VerovioEngraver` behind `EngraverPort` so Epic 2 can swap engravers without special-casing editor logic.

- **Exact lifecycle & error codes:** Track `"Uninitialized" | "Ready" | "Disposed"`. `init()` is idempotent and rejects with `ErrEngraverDisposed` after `dispose()`. `render()` throws `ErrEngraverNotReady` before `init()`, `ErrEngraverDisposed` after `dispose()`, `ErrInvalidScoreInput` on invalid `RenderConfig` or `validateEngraverInput(score)` failures, and `ErrHitMapIncomplete` via `buildRenderedScore(score, rawPages, durationMs)`. Failed renders leave state `"Ready"`.
- **100% `HitMapCoverageSpec` bijection:** Emit `1` `EventHitBox` per AST `eventId`, strictly monotonic `anchorX` per `(measureId, staffId, voiceId)` (offsetting grace notes left of their principal note and keeping sub-pixel precision on mobile), vertical sub-rows for multi-voice layers (`layerN: 1..4`), `mNumBBox = null` on pickup bar `0` and positive `mNumBBox` on every numbered bar, and `staves.length === systems.length * totalStaffCount`.
- **Lazy-load isolation:** Export `NotasiAngkaEngraver` and `createNotasiAngkaEngraver` strictly from `web/src/engraver/notasiAngkaEngraver.ts` with zero edits to `web/src/engraver/index.ts`, guaranteeing zero static import edges from the default Western-staff bundle.

### Decision 8: Security Red-Team Guardrails (SVG DOM-XSS & Parser DoS/ReDoS)

Because `SheetViewport` injects `page.svgMarkup` via `innerHTML` and `parseNotasiAngka` accepts untrusted text, both surfaces require defense-in-depth controls.

- **Zero SVG/DOM-XSS (`notasiAngkaSvg.ts`):** Pass every untrusted string (`title`, `composer`, part names, lyrics, directions, voltas, and structural IDs) through strict XML/HTML escaping (`&`, `<`, `>`, `"`, `'`) plus C0/DEL control-character stripping. Format every numeric coordinate strictly through a finite-number helper (`Number.isFinite` checked). Restrict emitted tags to `<svg>`, `<title>`, `<style>`, `<g>`, `<text>`, `<line>`, `<path>`, `<circle>`, `<rect>` with zero event handlers or `<foreignObject>`.
- **Zero parser DoS, ReDoS, or prototype pollution (`notasiAngkaParser.ts`):** Implement a linear-time `O(n)` character tokenizer and depth-bounded recursive-descent parser with zero backtracking regexes on unbounded input. Enforce hard ceilings (`65_536` chars, `2_000` lines, `12` parts, `256` measures, `64` events/bar-voice, `8_192` total events, `4` lyric verses, `3` beam nesting levels, MIDI `21..108`) and use `Map` (never plain objects indexed by untrusted keys).

---

## 3. Lifecycle Scope Note (`state_diagram_needed: false`)

This epic delivers a pure, headless TypeScript projection, layout, SVG, and parser library behind the existing `3`-method `EngraverPort` (`init`, `render`, `dispose`). Because it introduces zero interactive user workflows, modals, or multi-stage UI state machines, `state_diagram_needed` is `false` and no business-lifecycle diagram is authored in Stage 2. Interactive lens switching and rehearsal state transitions belong to Epic 2.

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Scope | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Projection | Project notation-agnostic scores into authentic movable-do *notasi angka* data |
| **US-2** | **P0** | Parser | Parse plain *notasi angka* text into validated scores and typed core commands |
| **US-3** | **P0** | Layout | Compute zero-DOM responsive SATB beat-grid geometry for desktop and mobile |
| **US-4** | **P0** | SVG | Generate offline-safe, Spotlight-compatible, XSS-hardened *notasi angka* SVG |
| **US-5** | **P0** | Adapter | Expose standalone lazy-loadable `NotasiAngkaEngraver` adhering to `EngraverPort` |
| **US-6** | **P0** | Verification | Prove 100% hit-map coverage, architecture purity, security, and oracle lift |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Movable-Do Key, Octave & Chromatic Projection):** `web/src/engraver/core/notasiAngkaProjection.ts` maps all `15` key signatures (`fifths: -7..+7`, major and minor) to relative major `do` headers (`do = Eb` for major, `do = Eb (la = C)` for C minor), computes diatonic octave offsets (`Abide With Me` Soprano `0`, Alto `-1..0`, Tenor `-1`, Bass `-2..-1`), disambiguates raised (`/`) and lowered (`\`) chromatic slashes (mapping Soprano `A4` in `Eb` major to `4/` and `Db4` to `7\`), handles mid-score key changes, and stays `<= 500` lines with zero DOM tokens.
- **AC-2 (US-1 — Exact Rational Sustain Dots, Ties, Chords & Overbars):** `notasiAngkaProjection.ts` imports `Rational` from `../../contracts/rational` (zero floating-point beat math), projects whole/half/dotted-half/quarter/eighth/sixteenth/dotted-quarter durations into beat-aligned sustain dots (`.`) and single/double/triple overbar groups within beat buckets (including `Abide With Me` Bass bar `6`'s `3/8 + 1/8` beamed `. 7` pair), renders tied continuations (Tenor bar `4` `e_156`) as `.` without dropping their AST event, projects rests as `0`, and stacks chord tones vertically.
- **AC-3 (US-2 — Pure *Notasi Angka* Text Parser & Round-Trip Determinism):** `web/src/engraver/core/notasiAngkaParser.ts` parses headers (`title`, `composer`, `do = <Key>`, `time`, `tempo`), single-part and SATB part lines, barlines, degrees `1`–`7`, slashes, octave suffixes, rests `0`, sustain dots `.` (intra-bar and cross-bar ties), parenthesized beat subdivisions, slur groups, and multi-verse lyrics (`L1`..`L4`) into a canonical v2.0 `ScoreDTO` passing `validateEngraverInput(score)` and typed `Command[]` (`InitEnsemblePreset`, `PutEvent`, `SetEventLyrics`, `AddSpan`, `SetBarline`), and stays `<= 500` lines.
- **AC-4 (US-2 — Parser Malformed-Input Diagnostics & DoS Guards):** `notasiAngkaParser.ts` uses an `O(n)` tokenizer/parser with zero backtracking regexes and zero plain-object prototype indexing, returning typed `{ ok: false, errors }` diagnostics (never crashing or hanging) on mismatched bar capacities, invalid keys/tokens, oversized inputs (`> 65_536` chars), deep nesting (`> 3` beam levels), out-of-range MIDI pitches (`< 21` or `> 108`), and `__proto__` part keys.
- **AC-5 (US-3 — Zero-DOM Responsive Beat-Grid Layout & Pagination):** `web/src/engraver/core/notasiAngkaLayout.ts` computes unified cross-staff rational beat grids without any DOM APIs, wraps *Abide With Me* into `<= 4` bars/system on desktop (`1200px`) and `<= 2` bars/system on mobile (`360px` and `390px`), guarantees `page.width <= options.pageWidthPx` with `1:1` pixel `viewBox`, supports `continuous` and `paginated` modes (contiguous global `systemIndex`), keeps `mNumBBox` at least `6px` above Staff `1`, handles pickup (`mNumBBox === null`), chords, grace notes, and `1..4` voice layers, and stays `<= 500` lines.
- **AC-6 (US-4 — Offline-Safe, Spotlight-Compatible SVG Generation):** `web/src/engraver/core/notasiAngkaSvg.ts` emits valid HTML5 inline `<svg viewBox="..." width="..." height="..." data-lens="notasi-angka">` with zero external `http(s)://` URLs (including zero `xmlns` attribute), offline font stacks avoiding slashed-zero monospace digits, `do = <Key>` header metadata, `g.staff[data-n]` groups with sibling `g.labelAbbr`/`g.slur`/`g.dynam`/`g.hairpin`/`g.dir` carrying `[data-staff]` (zero nested double-dimming), `1` `g.note` per note/chord, `g.rest` for rests, `g.mNum` on numbered bars, zero `<g class="ending">` before `<g class="measure">`, and stays `<= 500` lines.
- **AC-7 (US-4 — SVG DOM-XSS & Coordinate Hardening):** `notasiAngkaSvg.ts` XML/HTML-escapes and strips C0/DEL control characters from all untrusted strings (`title`, `composer`, part names, lyrics, directions, voltas, and IDs), formats all coordinates from finite numbers only, emits zero `<script>`, `<foreignObject>`, `<use>`, or `on*` attributes, and is verified by adversarial XSS injection tests in `notasiAngkaLens.test.ts`.
- **AC-8 (US-5 — Standalone Lazy-Loadable `NotasiAngkaEngraver`):** `web/src/engraver/notasiAngkaEngraver.ts` exports `NotasiAngkaEngraver` and `createNotasiAngkaEngraver` implementing `EngraverPort` (`init`, `render`, `dispose`) with `VerovioEngraver`-compatible lifecycle errors (`ErrEngraverNotReady`, `ErrEngraverDisposed`, `ErrInvalidScoreInput`, `ErrHitMapIncomplete`), non-poisoning render rollback, and `buildRenderedScore` enforcement — with zero re-exports in `web/src/engraver/index.ts`.
- **AC-9 (US-6 — 100% *Abide With Me* SATB Hit-Map Bijection):** `web/src/engraver/__tests__/notasiAngkaLens.test.ts` renders `web/src/editor/adapters/demoAbideWithMe.json` at both desktop (`1200px`) and mobile (`360px` and `390px`) widths and proves `validateHitMapCoverage(score, rendered)` returns `[]` across all `91` AST `eventId`s, `8` numbered measures (`mNumBBox` positive), and `4` SATB staves per system, with strictly monotonic `anchorX` per voice and `page.width <= options.pageWidthPx`.
- **AC-10 (US-6 — Comprehensive Projection, Parser & Edge-Case Suite):** `notasiAngkaLens.test.ts` verifies all `15` major/minor keys, mid-score key changes, chromatic slashes (`4/`, `7\`), octave dots, `3/8 + 1/8` and `1/16` overbars, tied continuations, chords, multi-voice layers, pickup bars (`mNumBBox === null`), grace notes, multi-stanza lyrics (`verses 1..4`), slurs, parser-to-engraver round-trips, SVG XSS sanitization, and parser DoS bounds.
- **AC-11 (US-6 — Architecture Boundary, Typecheck & Full Web Test Gate):** `npm --prefix web run typecheck` and `npm --prefix web run test` (including `architectureBoundary.test.ts` enforcing `<= 500` LOC per core file, zero DOM/cross-domain imports, zero external URLs, zero duplicate `Rational`, and zero stub markers) pass with `0` errors.
- **AC-12 (US-6 — Goal Oracle Lift & Charter Guardrails):** `./scripts/goal-notasi-angka-oracle.sh` passes `4/6` checks (`66.67%`): `check:go-core-ast-notation-agnostic`, `check:notasi-angka-lens-renderer-and-parser`, `check:notasi-angka-bbox-hitmap-contract`, and `check:web-typecheck-and-unit-tests`. All edits stay strictly inside Charter Allowed Paths (`web/src/**`, `docs/epics/**`), leaving `pkg/core/**`, `web/src/engraver/index.ts`, `web/src/editor/**`, and all Protected/Forbidden paths completely untouched.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain Architecture

All implementation files live exclusively under `web/src/engraver/`, strictly separated from `pkg/core/**` and `web/src/editor/**`. Because `notasiAngkaLayout.ts` consumes the projected model from `notasiAngkaProjection.ts`, Stage 4 (`04a-trd-i-c4.md`) can execute these as two wave-ordered domains or one cohesive domain with two ordered phases:

| Wave / Slice | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Wave 1** | `core/notasiAngkaProjection.ts`, `core/notasiAngkaParser.ts` | Movable-do projection, rational overbars, EBNF parser to `ScoreDTO` + `Command[]` |
| **Wave 2** | `core/notasiAngkaLayout.ts`, `core/notasiAngkaSvg.ts`, `notasiAngkaEngraver.ts`, `__tests__/notasiAngkaLens.test.ts` | Responsive layout, offline Spotlight SVG, `EngraverPort` adapter, full Vitest suite |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-notasi-angka-oracle.sh` | `4/6` checks (`66.67%`) | Checks 1, 2, 3, 4 `PASS` |
| **Core Purity** | LOC per `engraver/core/*.ts` file | `280`–`430` LOC | `<= 500` LOC (`architectureBoundary.test.ts`) |
| **Render Speed** | `Abide With Me` SATB render time | `< 15 ms` in Node | `< 50 ms` deterministic pure JS |
| **Mobile Fit** | `page.width` at `360px` / `390px` | `<= pageWidthPx` | Zero horizontal overflow (`<= pageWidthPx`) |
| **Hit-Map** | AST `eventId` coverage on demo SATB | `91/91` (`100%`) | `0` `HitMapCoverageSpec` violations |
| **Bundle Impact** | Default Western-staff entry delta | `0 B` (`index.ts` untouched) | `0` static edges from `editor/**` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** No open-source, MIT/Apache-compatible TypeScript *notasi angka* engraver exists that maps `jiwa`'s notation-agnostic `ScoreDTO` to `HitMapCoverageSpec`-compliant `EventHitBox` maps and `editor.css` Spotlight hooks offline. Building four focused pure TypeScript modules (`<= 500` LOC each) adds zero npm dependencies, zero WASM payload, and zero network fetches.
- **Strict Stateless Purity (`12-Factor VI` & Option B):** Projection, parsing, layout, and SVG serialization are 100% pure, deterministic, side-effect-free functions with zero global mutable state, zero browser DOM assumptions, and zero external URLs — ensuring identical execution in browser workers, Node Vitest, and headless CLI tooling.
- **Protected & Forbidden Path Guardrails:** Zero edits to `pkg/core/**`, `web/src/engraver/index.ts`, `web/src/editor/**`, `web/vite.config.ts`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

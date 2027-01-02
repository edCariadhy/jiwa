# 05a. TRD II — Domain & Essential Complexity Design (`notasi-angka-layout-svg-and-tests`)

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `notasi-angka-layout-svg-and-tests` (Sequential Wave 2 — executes after Wave 1 `notasi-angka-projection-and-parser` merges onto `main`)  
> **Upstream Human Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md` (`approved_by: goal-charter:optional-notasi-angka-lens`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required), and `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`notasi-angka-layout-svg-and-tests`)  
> **State Diagram:** `state_diagram_needed: false` *(Zero-DOM layout and SVG serialization are pure deterministic stateless transforms; `NotasiAngkaEngraver` implements only the existing three-method `EngraverPort` lifecycle already proven by `VerovioEngraver` with zero new multi-stage UI or async workflows)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — owns `web_engraver` at `web/src/engraver`, `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, zero duplicate `Rational`, zero cross-domain imports)  
> **Exclusive Write Scope:** `web/src/engraver/core/notasiAngkaLayout.ts`, `web/src/engraver/core/notasiAngkaSvg.ts`, `web/src/engraver/notasiAngkaEngraver.ts`, `web/src/engraver/__tests__/notasiAngkaLens.test.ts`  
> **Read-Only Dependencies:** Wave 1 frozen exports (`web/src/engraver/core/notasiAngkaProjection.ts`, `web/src/engraver/core/notasiAngkaParser.ts`), frozen contracts (`web/src/contracts/{engraver,score,commands,rational}.ts`), existing core modules (`web/src/engraver/core/{errors,renderConfig,validate,hitMapNormalizer,hitMapCoverageSpec,ports,spanIndex,keySignature}.ts`), fixture (`web/src/editor/adapters/demoAbideWithMe.json` loaded via Node `readFileSync` in tests only), and CSS Spotlight contract (`web/src/styles/editor.css`)  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/engraver/index.ts`, `web/src/engraver/verovioEngraver.ts`, `web/src/engraver/core/ports.ts`, `web/src/editor/**`, `web/src/styles/**`, `web/e2e/**`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`

---

## In Three Sentences

Wave 1 projects notation-agnostic scores into movable-do numbered data and parses plain-text *notasi angka*, but without zero-DOM responsive geometry, Spotlight-safe SVG generation, and an `EngraverPort` adapter, choir scores cannot render or satisfy rehearsal hit-mapping. Wave 2 delivers a pure rational beat-grid layout engine (`notasiAngkaLayout.ts`), an offline XSS-hardened SVG serializer (`notasiAngkaSvg.ts`), a standalone lazy-loadable adapter (`notasiAngkaEngraver.ts`), and the comprehensive `notasiAngkaLens.test.ts` oracle suite. Every pure core module stays below `500` lines with zero browser globals or external URLs, advancing the frozen goal oracle from `2/6` to `4/6` (`66.67%`) while leaving `pkg/core/**`, `web/src/engraver/index.ts`, and `web/src/editor/**` completely untouched.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Layout Core** | `notasiAngkaLayout.ts` (`~340–420` LOC): unified beat grid, desktop `[4, 4]` / mobile `[2, 2, 2, 2]` packing, `1:1` pixel `viewBox`, continuous & paginated modes |
| **Pure SVG Core** | `notasiAngkaSvg.ts` (`~320–400` LOC): inline HTML5 `<svg>` (no `xmlns`, zero external URLs), Spotlight sibling `[data-staff]` hooks, offline sans numerals, strict XSS escaping |
| **Standalone Adapter** | `notasiAngkaEngraver.ts` (`~110–150` LOC): implements `EngraverPort` (`init`, `render`, `dispose`) via `NotasiLensSession`, `validateEngraverInput`, and `buildRenderedScore` |
| **Hit-Map Bijection** | `91/91` AST events, `8` positive `mNumBBox` badges, `4` staves per system on *Abide With Me* at `1200px`, `390px`, and `360px` (`0` `HitMapCoverageSpec` errors) |
| **Lazy Bundle Isolation** | Zero edits to `web/src/engraver/index.ts`; `0 B` default Western-staff bundle impact |
| **Goal Oracle Exit** | `./scripts/goal-notasi-angka-oracle.sh` passes Checks `1–4` (`4/6`, `BIZWF_ORACLE_METRIC=66.67`) |

---

## Worked Example (Headless *Abide With Me* SATB Desktop & Mobile Render)

Follow how `NotasiAngkaEngraver` renders *Abide With Me* (`8` measures, `91` events, `4` SATB staves, `17` spans, `20` lyric syllables, `Eb` major, `4/4`, `96` BPM) with zero DOM access:

1. **Boundary guard & projection:** `NotasiAngkaEngraver.render(score, { pageWidthPx: 1200 })` checks `NotasiLensSession` is `"Ready"`, parses `RenderConfig.fromOptions(options)`, validates `validateEngraverInput(score)` (`0` failures), and calls Wave 1's `projectScoreToNotasiAngka(score)`.
2. **Responsive beat-grid packing:** `layoutNotasiAngkaScore(projected, config)` builds each measure's unified cross-staff rational beat grid from `measure.unifiedOffsets`. At `1200px`, `SystemPackingPolicy` packs `[4, 4]` (`2` systems of `4` bars, `page.width === 1200`, `page.height ≈ 550`). At `360px` and `390px`, it reflows to `[2, 2, 2, 2]` (`4` systems of `2` bars, `page.width <= pageWidthPx`), compressing dense columns proportionally without horizontal overflow.
3. **Lane budgeting & hit-box synthesis:** Every system reserves a compact `30px` archival header on page `0` (`do = Eb` left, `4/4 · ♩ = 96` right), places each numbered bar's `mNumBBox` at least `6px` above Staff `1`, aligns all four SATB voices on identical beat X coordinates, places Tenor bar `4`'s tied continuation `e_156` as its own hit-boxed `.`, and beams Bass bar `6`'s `. 7,,` under a single level-`1` overbar.
4. **Spotlight-safe SVG serialization:** `renderNotasiAngkaPages(layout)` emits `<svg viewBox="0 0 W H" width="W" height="H" data-lens="notasi-angka">` with zero `xmlns` or external URLs. Each voice sits in `<g class="staff" data-n="${staffN}">`, while `g.labelAbbr`, `g.slur`, `g.dynam`, `g.hairpin`, and `g.dir` carry `data-staff="${staffN}"` as **siblings outside** `g.staff` so CSS Spotlight dims non-solo parts once without double-dimming.
5. **Normalization & verification:** `buildRenderedScore(score, rawPages, durationMs)` normalizes all `91` events, `8` measures, `8` (desktop) or `16` (mobile) staves, and `2` or `4` systems, verifying `HitMapCoverageSpec` returns `[]` before transitioning `NotasiLensSession` back to `"Ready"`.

---

## 1. First-Principles Domain Invariants

Before any adapter or test harness runs, `notasi-angka-layout-svg-and-tests` is governed by pure algebraic transformations and one minimal lifecycle transition ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$):

```text
Layout Transform:      (ProjectedNotasiScore x RenderConfig x LayoutOptions?)
                         -> NotasiLayoutDocument
SVG Serialization:     NotasiLayoutDocument
                         -> RawPageGeometry[]
Hit-Map Normalization: (ScoreDTO x RawPageGeometry[] x durationMs)
                         -> RenderedScore | EngraverError(ErrHitMapIncomplete)
Lens Session State:    (SessionState_t in {Uninitialized, Ready, Rendering, Disposed})
                         x (init | beginRender | completeRender | abortRender | dispose)
                         -> SessionState_{t+1} | EngraverError
```

### 1.1 Irreducible Domain Truths

1. **Zero-Overflow `1:1` Pixel Geometry Invariant (`AC-5`, `AC-9`):**
   - For every page $p$: `pageWidth = Math.max(1, Math.floor(config.pageWidthPx))`, `p.width === pageWidth <= config.pageWidthPx`, `p.height > 0`, and `p.viewBox === "0 0 ${p.width} ${p.height}"`.
   - Every measure, staff, system, and event horizontal coordinate stays finite and bounded within `[0, pageWidth]`. When a dense bar (e.g., `16` sixteenth notes at `360px`) exceeds natural column width, column spacing scales proportionally to fit inside available bar width with zero right-edge clipping.
2. **Unified Cross-Staff Rational Beat-Grid Invariant (`AC-5`):**
   - Within a measure $m$, every rational offset $t \in m.\text{unifiedOffsets}$ maps to a single deterministic column X coordinate $x(m, t)$ shared across all staves and voices in $m$. Simultaneous beats in Soprano, Alto, Tenor, and Bass share identical `anchorX` so `SheetViewport`'s vertical playhead stays exact across Tutti and Spotlight rehearsal.
3. **Strict `HitMapCoverageSpec` Bijection & Monotonicity Invariant (`AC-5`, `AC-9`):**
   - **Events:** Exactly one `RawEventGeometry` per AST `eventId` (including tied continuations like `e_156`, rests, chords, grace notes, and multi-voice layers `1..4`), with finite positive `bbox`, finite `anchorX`, finite `noteheadCenterY`, and `staffTop < staffBottom`.
   - **Strict Per-Voice Monotonicity:** Within every `(measureId, staffId, voiceId)`, `eBox[i].anchorX > eBox[i - 1].anchorX`. Consecutive grace notes preceding a principal note at offset $t$ receive strictly increasing X coordinates to the left of the principal note's `anchorX`; sub-pixel precision is preserved on narrow mobile viewports so rounding never collapses adjacent anchors.
   - **Measures & Pickup Guard:** Exactly `score.measureMap.length` `RawMeasureGeometry` records. Pickup bar `0` (`isPickup === true`) emits `mNumBBox === null`; every numbered bar emits a positive finite `mNumBBox` satisfying `mNumBBox.y + mNumBBox.height <= staff1Top - 6` so Soprano note clicks never collide with `hitTestMeasureNumber` loop dragging.
   - **Staves & Systems:** `staves.length === systems.length * totalStaffCount`, every `(systemIndex, staffN)` unique, adjacent systems on the same page separated by `>= 24px` (preventing `±12px` playhead bar overlap), and `systemIndex` strictly contiguous `0..systems.length - 1` across all pages in both `continuous` and `paginated` modes.
4. **Responsive System Packing & Orphan Balance Invariant (`AC-5`):**
   - Desktop widths (`pageWidthPx >= 840px`) cap at `4` measures per system (`[4, 4]` on `8`-bar *Abide With Me*); narrow/mobile widths (`pageWidthPx < 560px`, including `360px` and `390px`) cap at `2` measures per system (`[2, 2, 2, 2]`); intermediate tablet widths (`560px..839px`) cap at `3` measures per system.
   - When packing leaves a trailing `1`-measure orphan on a multi-system score with a predecessor holding `>= 3` measures (e.g., `[4, 1]`), rebalance to `[3, 2]` while respecting the viewport max-bars cap and minimum width budget.
5. **Offline-Safe SVG, Spotlight & CSS Guard Invariant (`AC-6`):**
   - Root element is `<svg viewBox="0 0 W H" width="W" height="H" data-lens="notasi-angka">` with **no `xmlns` attribute** and **zero** `http://` or `https://` URLs anywhere in emitted SVG or production source files (including comments and string literals, enforced by `architectureBoundary.test.ts`).
   - Every voice's digits, octave dots, chromatic slashes, sustain dots, overbars, and lyrics sit inside `<g class="staff" data-n="${staffN}">`. **No descendant inside `g.staff` may carry `data-staff`.**
   - `g.labelAbbr`, `g.slur`, `g.dynam`, `g.hairpin`, and `g.dir` carry `data-staff="${staffN}"` strictly as **siblings outside** `g.staff[data-n]` so `.jiwa-sheet[data-spotlight-staff]` dims non-solo staves exactly once.
   - Never emit `<g class="ending">` before `<g class="measure">` (avoiding `editor.css`'s Verovio `-340px` transform trap); emit volta brackets inside `g.measure` as `<g class="voltaBracket">`.
   - Digits `1–7`, rests `0`, and sustain dots `.` render in `var(--font-sans, "Plus Jakarta Sans", system-ui, -apple-system, sans-serif)` (`font-weight: 600; font-variant-numeric: tabular-nums`; never `JetBrains Mono`). Headers (`do = <Key>`), lyrics (`g.syl`), bar numbers (`g.mNum`), labels (`g.labelAbbr`), and directions (`g.dir`) render in `var(--font-score, "Newsreader", Georgia, serif)`.
6. **SVG DOM-XSS & Finite Coordinate Safety Invariant (`AC-7`):**
   - Every untrusted string (`title`, `composer`, part names/shortNames, lyric syllables, direction text, volta labels, key labels, and structural IDs) passes through strict C0/DEL control-character stripping (`[\u0000-\u001f\u007f]`) and XML/HTML escaping (`&`, `<`, `>`, `"`, `'`).
   - Every emitted numeric attribute or path coordinate passes through `safeNum(n)` verifying `Number.isFinite(n)` (throwing `EngraverError("ErrInvalidScoreInput", ...)` on non-finite coordinates so `NaN`/`Infinity` can never reach SVG markup).
   - Emitted tag vocabulary is strictly restricted to `<svg>`, `<title>`, `<style>`, `<g>`, `<text>`, `<line>`, `<path>`, `<circle>`, `<rect>` with zero `<script>`, `<foreignObject>`, `<use>`, `javascript:`, or `on*` event attributes.
7. **Adapter Lifecycle Parity & Lazy Isolation Invariant (`AC-8`):**
   - `NotasiAngkaEngraver` tracks `"Uninitialized" | "Ready" | "Rendering" | "Disposed"` via `NotasiLensSession`.
   - `init()` resolves immediately and idempotently, rejecting with `ErrEngraverDisposed` after `dispose()`.
   - `render()` throws `ErrEngraverNotReady` before `init()`, `ErrEngraverDisposed` after `dispose()`, `ErrInvalidScoreInput` on invalid options or `validateEngraverInput(score)` failures, and `ErrHitMapIncomplete` on coverage failure. Any thrown render error rolls back `"Rendering" -> "Ready"` cleanly without poisoning subsequent renders.
   - `web/src/engraver/index.ts` remains completely untouched (zero static bundle coupling).

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Layout calculation and SVG serialization are pure deterministic stateless transforms, and `NotasiAngkaEngraver` implements only the existing three-method `EngraverPort` lifecycle already proven by `VerovioEngraver`. No paired `05a-notasi-angka-layout-svg-and-tests-state.excalidraw` diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & Exact LOC Budget (`<= 500` LOC Hard Ceiling)

| File | Target LOC | Hard Ceiling | Pure Core Responsibility |
| :--- | :---: | :---: | :--- |
| `web/src/engraver/core/notasiAngkaLayout.ts` | `340–420` | `<= 500` | `NotasiLayoutMetrics`, `SystemPackingPolicy`, unified beat-grid X allocation, multi-voice/chord/grace placement, vertical lane budgeting, continuous & paginated page assembly |
| `web/src/engraver/core/notasiAngkaSvg.ts` | `320–400` | `<= 500` | `SvgSafeWriter`, `NotasiSvgSafetySpec`, `<svg>` + `<title>` + `<style>` + header strip, `g.measure`/`g.staff`/`g.note`/`g.rest`/`g.mNum` rendering, chromatic slashes, octave dots, overbars, sibling Spotlight spans & labels, `RawPageGeometry[]` assembly |

Both files strictly obey `architectureBoundary.test.ts`:
- Zero browser globals (`window`, `document`, `HTMLElement`, `SVGElement`, `DOMPoint`, `getBBox`, `getScreenCTM`).
- Zero imports from `adapters/`, `verovio`, `editor/`, `playback/`, `core-client/`, or `pkg/core`.
- Zero external URLs (even in JSDoc comments — never write `http://` or `https://`).
- Zero duplicate `Rational` declarations (import `Rational` exclusively from `../../contracts/rational`).
- Zero `TODO`, `FIXME`, or `NotImplemented` markers; functions `<= 50` LOC with flat guard clauses (`nesting <= 3`, `cognitive <= 15`).

### 2.2 Pure Layout Engine Design (`web/src/engraver/core/notasiAngkaLayout.ts`)

#### A. Typography & Metric Scaling (`NotasiLayoutMetrics` Value Object)
- Encapsulates scale factor `fontScale = clamp(config.scale / 40, 0.72, 1.35)` (so default `scale = 40` yields `1.0`) and viewport compactness (`isCompact = pageWidth < 560`).
- **Margins & Gutter:** `marginX = isCompact ? 8 : 20`, `marginTop = 14`, `marginBottom = 20`, `labelGutterW = isCompact ? 22 : 34` (reserved on the left of each system for `g.labelAbbr` sibling part labels), `headerHeight = 30` (on page `0` only, plus `10px` gap below).
- **Digit & Row Metrics:** `digitFontPx = round(15 * fontScale)` (`13px` compact), `digitCellW = isCompact ? 13 : 20`, `lyricFontPx = round(11.5 * fontScale)`, `lyricRowH = round(15 * fontScale)`, `overbarLaneH = 5` per active level (`0..3`), `octaveDotH = 5` per active dot row above/below, `dynamicsLaneH = 15`, `slurLaneH = 11`, `mNumBandH = 14`, `mNumClearance = 6` (strictly guaranteeing `staff1Top - mNumBottom >= 6`), `systemGap = 28` (`>= 24px` hard invariant).
- **Numeric Syllable Width Estimation:** `estimateTextWidthPx(text, fontPx) = text.length * fontPx * 0.54` (pure arithmetic, zero `measureText`/DOM). Wide syllables spread their needed width across subsequent sustain slots in the same beat span before requesting extra column width.

#### B. Responsive System Packing (`SystemPackingPolicy` Strategy)
1. **Natural Measure Width Estimation:** For each `ProjectedMeasure`, compute natural column widths across `measure.unifiedOffsets` (accounting for digit width, chromatic slash width, grace-note lead gutter, multi-voice slot density, and lyric syllable width) plus left/right barline padding (`barPadL`, `barPadR`).
2. **Greedy Packing with Viewport Cap:**
   - `maxBarsPerSystem = pageWidth >= 840 ? 4 : pageWidth >= 560 ? 3 : 2`.
   - Pack consecutive measures while `row.length < maxBarsPerSystem` and `accumulatedNaturalW <= usableSystemW` (always accepting at least `1` measure per system even if a single bar is ultra-dense).
3. **Orphan Balancing:** If `systems.length >= 2`, the final system has `1` measure, and the penultimate system has `>= 3` measures, shift the last bar from penultimate to final (`[4, 1] -> [3, 2]`) so no single-bar orphan stretches awkwardly across the page.
4. **Exact Horizontal Fit & Proportional Compression:** For every system, scale its measures' widths proportionally to fill `usableSystemW = pageWidth - 2 * marginX - labelGutterW` cleanly so the final measure's right edge equals `pageWidth - marginX` and **never** exceeds `pageWidth`.

#### C. Unified Cross-Staff Beat Grid & Monotonic `anchorX`
- Inside each laid-out measure (`contentStartX..contentEndX`), map `measure.unifiedOffsets` (`Rational[]`, sorted ascending) onto strictly increasing column center positions `colXByOffsetKey: Map<string, number>`:
  - Weight each interval between consecutive offsets `(offset[k], offset[k + 1])` by `Math.max(minSlotW, naturalColW[k])`, then scale uniformly into `contentWidth = contentEndX - contentStartX` so every column stays strictly monotonic (`colX[k] > colX[k - 1]`).
- **Voice Layers (`layerN: 1..4`):**
  - Single-voice staves render layer `1` on the primary digit baseline.
  - Multi-voice staves (`voices.length > 1`) stack layers vertically on distinct sub-rows (`subRowY = baseY + (layerN - 1) * voiceSubRowH`) inside the staff's `[staffTop, staffBottom]` envelope so layers `1..4` never overlap.
- **Chords (`digits.length >= 2`):**
  - Stack digits top-to-bottom (highest pitch at smallest Y, lowest pitch at largest Y, spacing `chordStepY = digitFontPx * 1.15`) inside one single `LaidOutEvent` / `EventHitBox` whose `bbox` encloses the full vertical stack and whose `noteheadCenterY` sits at the vertical midpoint of the stack.
- **Grace Notes (`event.isGrace === true`):**
  - Group any consecutive run of $k$ grace notes immediately preceding a principal note (or ending a measure) at beat offset $t$.
  - Place grace note $j \in [0, k-1]$ strictly to the left of the principal note's column X inside the available left gutter `[prevAnchorX + minEps, principalX - minEps]` with evenly spaced strictly increasing `anchorX` (preserving sub-pixel precision).
- **Monotonicity Safety Guard:** Track `prevAnchorX` per `(measureId, staffId, voiceId)`. If extreme compression causes `candidateX <= prevAnchorX`, bump within `[prevAnchorX + 0.01, contentEndX - 0.01]` (shrinking slot padding as needed) so `HitMapCoverageSpec`'s `anchorX > prevAnchorX` invariant holds universally even for `16` sixteenths at `360px`.

#### D. Vertical Lane Budgeting & Pagination
- Per `(system, staff)`, inspect active musical features across all measures in that system and allocate only used lanes (collapsing unused lanes to `0px`):
  - Top bar-number / volta / key-change band (above Staff `1` only: `mNumBandH + mNumClearance >= 20px` above `staff1Top`).
  - Dynamic/hairpin/direction above lane (if any `dynamics`, `hairpins`, or `placement: "above"` `directions` target this staff in this system).
  - Slur arch lane (if any `slurs` touch this staff in this system).
  - Overbar lane (`maxOverbarLevel * overbarLaneH`).
  - Upper octave dots (`maxPosOctave * octaveDotH`).
  - Digit / chord / multi-voice core band (`staffTop..staffBottom`).
  - Lower octave dots (`maxNegOctave * octaveDotH`).
  - Lyric stanza lanes (`activeVerseCount * lyricRowH`, supporting verses `1..4` in order).
  - Direction below lane (if any `placement: "below"` `directions` target this staff in this system).
- **Pagination (`continuous` vs. `paginated`):**
  - In `continuous` mode, place all systems on page `0` separated by `systemGap` (`>= 24px`) with `page.height = lastSystemBottom + marginBottom`.
  - In `paginated` mode, pack systems sequentially onto pages bounded by `targetPageHeightPx = options?.pageHeightPx ?? 1200` (always placing at least `1` system on a page if a single system exceeds `targetPageHeightPx`), incrementing `systemIndex` globally (`0, 1, 2, ...`) across page boundaries so `HitMapCoverageSpec` contiguous `systemIndex` holds unconditionally.

### 2.3 Pure Offline Spotlight SVG Serializer Design (`web/src/engraver/core/notasiAngkaSvg.ts`)

#### A. Safe Writing & XSS Hardening (`SvgSafeWriter` & `NotasiSvgSafetySpec`)
- `sanitizeSvgText(raw: string): string`: strips all C0/DEL control characters (`[\u0000-\u001f\u007f]`), then escapes `& -> &amp;`, `< -> &lt;`, `> -> &gt;`, `" -> &quot;`, `' -> &#39;`. Applied to **every** text node and attribute value (including `id`, `title`, `composer`, `partShortName`, lyric text, direction text, volta text, key label).
- `safeNum(n: number): string`: asserts `Number.isFinite(n)` (throws `EngraverError("ErrInvalidScoreInput", ...)` otherwise) and formats cleanly (`Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "")`), ensuring zero `NaN` or `Infinity` tokens.
- `NotasiSvgSafetySpec` (`implements Specification<string>`): verifies serialized SVG contains zero `<script`, `<foreignObject`, `<use`, `javascript:`, `on[a-z]+=`, `xmlns`, `http://`, `https://`, C0/DEL bytes, or `NaN`/`Infinity` coordinates.

#### B. Structural SVG Hierarchy & Spotlight Anti-Double-Dimming
```xml
<svg viewBox="0 0 W H" width="W" height="H" data-lens="notasi-angka">
  <title>Abide With Me — W. H. Monk</title>
  <style>/* offline font stacks + tabular-nums + currentColor + --text-muted */</style>
  <!-- Page 0 compact archival header (30px) -->
  <g class="na-header">
    <text class="na-key" x="..." y="...">do = Eb</text>
    <text class="na-meta" x="..." y="..." text-anchor="end">4/4 · ♩ = 96</text>
  </g>
  <g class="system" data-system="0">
    <!-- Sibling part labels OUTSIDE g.staff to avoid Spotlight double-dimming -->
    <g class="labelAbbr" data-staff="1"><text ...>S</text></g>
    <g class="labelAbbr" data-staff="2"><text ...>A</text></g>
    <!-- Measures (NEVER preceded by g.ending) -->
    <g class="measure" id="m_1" data-n="1">
      <g class="mNum"><text ...>1</text></g>
      <!-- Optional volta rendered INSIDE g.measure as g.voltaBracket -->
      <!-- Optional key-change label -->
      <!-- Barlines (single, double, final, repeat-start/end/both with dots) -->
      <g class="staff" data-n="1">
        <!-- NO [data-staff] attributes anywhere inside g.staff! -->
        <g class="layer" data-n="1">
          <g class="note" id="e_101"><!-- digit, slash path, octave dot circles, articulations/fermata/ornament --></g>
          <g class="rest" id="e_105"><!-- 0 numeral --></g>
          <!-- sustain dot visual marks for multi-beat notes -->
          <!-- overbar horizontal <line> strokes for levels 1..3 -->
          <!-- multi-verse <g class="syl"> lyric texts -->
        </g>
      </g>
      <!-- Sibling musical spans OUTSIDE g.staff with [data-staff] -->
      <g class="slur" data-staff="1"><path .../></g>
      <g class="dynam" data-staff="1"><text ...>mp</text></g>
      <g class="hairpin" data-staff="1"><path .../></g>
      <g class="dir" id="sp_9" data-staff="1"><text ...>espressivo</text></g>
    </g>
  </g>
</svg>
```
- **Chromatic Slash Rendering:** Draw crisp vector `<line>` slashes diagonally through the numeral cell (single `/` bottom-left to top-right for `"raised"`, single `\` top-left to bottom-right for `"lowered"`, double parallel strokes for `"double-raised"` / `"double-lowered"`), keeping the underlying digit crisp and accessible.
- **Octave Dots:** Render filled `<circle>` dots centered horizontally over/under the numeral (`+1/+2` above, `-1/-2` below), never collapsing to Unicode superscripts that drift across fonts.
- **Cross-Measure Spans (`slur`, `hairpin`):** When a slur or hairpin spans measures within the same system, emit its sibling `<g class="slur" data-staff="${staffN}">` / `<g class="hairpin" data-staff="${staffN}">` at the system level outside all `g.staff` groups; when crossing a system break, split cleanly into outgoing-segment (to system right edge) and incoming-segment (from system left edge) arches/wedges on each respective system.
- **Embedded `<style>` Block (Zero External URLs):**
  - `.na-digit, .na-sustain, .na-rest { font-family: var(--font-sans, "Plus Jakarta Sans", system-ui, -apple-system, sans-serif); font-weight: 600; font-variant-numeric: tabular-nums; fill: currentColor; }`
  - `.na-key, .na-meta, g.syl text, g.labelAbbr text, g.mNum text, g.voltaBracket text, g.dir text, g.dynam text { font-family: var(--font-score, "Newsreader", Georgia, serif); }`
  - `g.mNum text, .na-meta, g.labelAbbr text { fill: var(--text-muted, #55607B); }`

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Standalone Lazy-Loadable Adapter (`web/src/engraver/notasiAngkaEngraver.ts`)
- **Zero WASM / Zero DOM / Zero Network:** Unlike `VerovioEngraver`, `NotasiAngkaEngraver` requires no external binary loader, browser DOM, or SVG CTM extractor.
- **Clock Injection:** Accepts `deps?: NotasiAngkaEngraverDeps` (`{ readonly now?: () => number }`) with safe fallback `typeof performance !== "undefined" ? performance.now() : Date.now()` so render duration is testable deterministically.
- **Pipeline Orchestration:**
  1. `this.session.beginRender()` (guards `ErrEngraverNotReady` / `ErrEngraverDisposed`, transitions `Ready -> Rendering`).
  2. `const config = RenderConfig.fromOptions(options);` (throws `ErrInvalidScoreInput` on invalid `pageWidthPx`, `scale`, or `layoutMode`).
  3. `const inputErrors = validateEngraverInput(score);` — if `inputErrors.length > 0`, throws `new EngraverError("ErrInvalidScoreInput", inputErrors.join("; "), { reasons: inputErrors })`.
  4. `const projected = projectScoreToNotasiAngka(score);`
  5. `const layout = layoutNotasiAngkaScore(projected, config);`
  6. `const rawPages = renderNotasiAngkaPages(layout);`
  7. `const rendered = buildRenderedScore(score, rawPages, Math.max(0, this.now() - startMs));` (enforces `HitMapCoverageSpec`, throwing `ErrHitMapIncomplete` on any violation).
  8. `this.session.completeRender()` in success path; `this.session.abortRender()` in `catch` path (leaving state `"Ready"` on invalid input or render error).
- **Entry Barrel Isolation:** Export `NotasiAngkaEngraver` and `createNotasiAngkaEngraver` exclusively from `web/src/engraver/notasiAngkaEngraver.ts`; never export from `web/src/engraver/index.ts`.

### 3.2 Black-Box & Integration Test Suite (`web/src/engraver/__tests__/notasiAngkaLens.test.ts`)
- **Ontology-Safe Fixture Loading:** Load `demoAbideWithMe.json` via Node `readFileSync(resolve(__dirname, "../../editor/adapters/demoAbideWithMe.json"), "utf8")` rather than a static TS `import` from `../../editor/...`, preserving zero cross-domain TypeScript import edges in both Vitest and `bizwf ontology check`.
- **Full `AC-1`–`AC-10` Verification:** Verifies Wave 1 projection & parser edge cases + Wave 2 layout, SVG, Spotlight hooks, XSS sanitization, `NotasiAngkaEngraver` lifecycle, parser-to-engraver round-trips, and `91/91` *Abide With Me* SATB hit-map bijection at `1200px`, `390px`, and `360px`.

---

## 4. SOLID Interface Contracts & API Schemas

Every interface adheres to **ISP (`<= 4` methods)** and **DIP** (pure core owns its contracts; adapters depend inward).

### 4.1 Upstream Frozen Contracts Consumed (Read-Only)
- `EngraverPort` (`web/src/contracts/engraver.ts` — 3 methods: `init`, `render`, `dispose`)
- `Rational` (`web/src/contracts/rational.ts` — canonical shared kernel)
- `RenderConfig` (`web/src/engraver/core/renderConfig.ts`), `validateEngraverInput` (`web/src/engraver/core/validate.ts`), `buildRenderedScore` (`web/src/engraver/core/hitMapNormalizer.ts`), `validateHitMapCoverage` (`web/src/engraver/core/hitMapCoverageSpec.ts`), `EngraverError` & `RawPageGeometry` (`web/src/engraver/core/errors.ts`), `Specification<T>` (`web/src/engraver/core/ports.ts`)
- Wave 1 exports (`web/src/engraver/core/notasiAngkaProjection.ts`): `ProjectedNotasiScore`, `ProjectedMeasure`, `ProjectedMeasureStaff`, `ProjectedVoice`, `ProjectedEvent`, `ProjectedSlot`, `ProjectedDigit`, `ProjectedOverbarGroup`, `ProjectedSpans`, `projectScoreToNotasiAngka`, `formatDoKeyLabel`, `projectPitchToNotasiDigit`
- Wave 1 parser (`web/src/engraver/core/notasiAngkaParser.ts`, tests only): `parseNotasiAngka`

### 4.2 Wave 2 Public & Core Schemas

#### A. Layout Core (`web/src/engraver/core/notasiAngkaLayout.ts`)
```ts
export interface NotasiLayoutOptions {
  readonly pageHeightPx?: number;
}

export interface SystemPackingStrategy {
  pack(
    measures: readonly MeasuredBarWidth[],
    usableSystemWidthPx: number,
    pageWidthPx: number
  ): readonly (readonly number[])[];
}

export interface LaidOutSlot {
  readonly slotKey: string;
  readonly ownerEventId: string;
  readonly kind: ProjectedSlot["kind"];
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly digits: readonly ProjectedDigit[];
  readonly overbarLevel: 0 | 1 | 2 | 3;
  readonly isPrimary: boolean;
}

export interface LaidOutEvent {
  readonly event: ProjectedEvent;
  readonly staffN: number;
  readonly layerN: LayerN;
  readonly measureId: string;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly anchorX: number;
  readonly noteheadCenterY: number;
  readonly staffTop: number;
  readonly staffBottom: number;
  readonly primarySlot: LaidOutSlot;
  readonly sustainSlots: readonly LaidOutSlot[];
  readonly lyricPositions: readonly { readonly verse: 1 | 2 | 3 | 4; readonly text: string; readonly syllabic: SyllabicKind; readonly x: number; readonly y: number }[];
}

export interface LaidOutOverbar {
  readonly level: 1 | 2 | 3;
  readonly x1: number;
  readonly x2: number;
  readonly y: number;
}

export interface LaidOutStaffMeasure {
  readonly staffN: number;
  readonly staffId: string;
  readonly partId: string;
  readonly staffTop: number;
  readonly staffBottom: number;
  readonly events: readonly LaidOutEvent[];
  readonly overbars: readonly LaidOutOverbar[];
}

export interface LaidOutMeasure {
  readonly measureId: string;
  readonly measureIndex: number;
  readonly measureNumber: number;
  readonly isPickup: boolean;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentStartX: number;
  readonly contentEndX: number;
  readonly mNumBBox: Rect | null;
  readonly staffTop: number;
  readonly staffBottom: number;
  readonly keyChangeLabel: string | null;
  readonly barlineLeft?: BarlineStyle;
  readonly barlineRight?: BarlineStyle;
  readonly repeatTimes?: number;
  readonly volta?: VoltaMetaDTO;
  readonly staves: readonly LaidOutStaffMeasure[];
}

export interface LaidOutSystem {
  readonly systemIndex: number;
  readonly pageIndex: number;
  readonly bbox: Rect;
  readonly firstMeasureId: string;
  readonly lastMeasureId: string;
  readonly staves: readonly {
    readonly staffN: number;
    readonly staffId: string;
    readonly partId: string;
    readonly shortName: string;
    readonly staffTop: number;
    readonly staffBottom: number;
    readonly leftX: number;
    readonly rightX: number;
    readonly labelX: number;
    readonly labelY: number;
  }[];
  readonly measures: readonly LaidOutMeasure[];
}

export interface LaidOutPage {
  readonly pageIndex: number;
  readonly width: number;
  readonly height: number;
  readonly headerStrip: {
    readonly keyLabel: string;
    readonly metaLabel: string;
    readonly y: number;
    readonly leftX: number;
    readonly rightX: number;
  } | null;
  readonly systems: readonly LaidOutSystem[];
}

export interface NotasiLayoutDocument {
  readonly title: string;
  readonly composer: string;
  readonly fontScale: number;
  readonly digitFontPx: number;
  readonly lyricFontPx: number;
  readonly pages: readonly LaidOutPage[];
  readonly spans: ProjectedSpans;
}

export function layoutNotasiAngkaScore(
  projected: ProjectedNotasiScore,
  config: RenderConfig,
  options?: NotasiLayoutOptions
): NotasiLayoutDocument;
```

#### B. SVG Serializer Core (`web/src/engraver/core/notasiAngkaSvg.ts`)
```ts
export function sanitizeSvgText(value: string): string;
export function formatSafeCoord(value: number): string;
export class NotasiSvgSafetySpec implements Specification<string> {
  isSatisfiedBy(svgMarkup: string): boolean;
  failureReasons(svgMarkup: string): readonly string[];
}
export function renderNotasiAngkaPages(layout: NotasiLayoutDocument): readonly RawPageGeometry[];
```

#### C. Standalone Adapter (`web/src/engraver/notasiAngkaEngraver.ts`)
```ts
export interface NotasiAngkaEngraverDeps {
  readonly now?: () => number;
}

export class NotasiAngkaEngraver implements EngraverPort {
  constructor(deps?: NotasiAngkaEngraverDeps);
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}

export function createNotasiAngkaEngraver(deps?: NotasiAngkaEngraverDeps): EngraverPort;
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Dimension | Wave 2 Implementation Guarantee |
| :--- | :--- |
| **II. Explicit Dependencies** | Zero new npm or Go dependencies; `web/package.json` and `go.mod` completely untouched |
| **III. Configuration** | All viewport width, scale, and layout mode parameters flow exclusively through validated `RenderConfig` (`pageWidthPx`, `scale`, `layoutMode`) |
| **VI. Stateless Processes** | `layoutNotasiAngkaScore` and `renderNotasiAngkaPages` are 100% pure, deterministic, side-effect-free functions identical in Node Vitest, workers, and browsers |
| **IX. Disposability** | `NotasiAngkaEngraver.dispose()` transitions immediately and idempotently to `"Disposed"` with zero leaked timers, listeners, or WASM heaps |
| **XI. Structured Logs / Errors** | Every rejection emits a typed `EngraverError` carrying an explicit `EngraverErrorCode` (`ErrEngraverNotReady`, `ErrEngraverDisposed`, `ErrInvalidScoreInput`, `ErrHitMapIncomplete`) and structured `details` |
| **12-Factor Agent Oracles** | Disjoint Wave 2 file ownership + deterministic Vitest, `architectureBoundary`, `bizwf ontology check`, and frozen `goal-notasi-angka-oracle.sh` (`4/6`) gates |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain abstraction encapsulates real invariants and behavior (zero anemic `0`-method classes):

- **Aggregate Root (`NotasiLensSession` in `notasiAngkaEngraver.ts`):** Owns the `"Uninitialized" | "Ready" | "Rendering" | "Disposed"` lifecycle state machine with atomic command methods (`init()`, `beginRender()`, `completeRender()`, `abortRender()`, `dispose()`, `getState()`). Guarantees idempotent `init()`, strict `ErrEngraverNotReady` / `ErrEngraverDisposed` guards, and non-poisoning `"Rendering" -> "Ready"` rollback on invalid inputs or failed renders.
- **Value Objects (`NotasiLayoutMetrics` in `notasiAngkaLayout.ts`, `SvgSafeWriter` in `notasiAngkaSvg.ts`):**
  - `NotasiLayoutMetrics` encapsulates scale-derived typography, compact-vs-desktop margins, `mNumClearance >= 6px`, `systemGap >= 24px`, and pure numeric text-width estimation (`forConfig(config)`, `estimateTextWidth(text, px)`, `maxBarsPerSystem()`, `usableSystemWidth()`).
  - `SvgSafeWriter` encapsulates allowlisted SVG element building, C0/DEL stripping, XML/HTML escaping, and finite-coordinate formatting (`openTag`, `closeTag`, `emptyTag`, `textElement`, `toString`) so raw unescaped string interpolation cannot bypass XSS defenses.
- **Strategy (`ResponsiveSystemPackingPolicy` implementing `SystemPackingStrategy` in `notasiAngkaLayout.ts`):** Encapsulates greedy width-aware measure packing, viewport bar caps (`4` desktop / `3` tablet / `2` mobile), and trailing single-bar orphan rebalancing (`[4, 1] -> [3, 2]`), keeping packing math decoupled from vertical lane layout.
- **Specification (`NotasiSvgSafetySpec` implementing `Specification<string>` in `notasiAngkaSvg.ts`, composing with `EngraverInputSpec` & `HitMapCoverageSpec`):** Independently certifies every emitted SVG page against forbidden tags/attributes, `xmlns`/external URLs, control bytes, and non-finite coordinates before `buildRenderedScore` runs `HitMapCoverageSpec`.
- **Factory (`createNotasiAngkaEngraver` in `notasiAngkaEngraver.ts`):** Constructs a clean `EngraverPort`-typed standalone lens instance with optional clock injection for Epic 2 lazy dynamic `import("./notasiAngkaEngraver")` wiring.

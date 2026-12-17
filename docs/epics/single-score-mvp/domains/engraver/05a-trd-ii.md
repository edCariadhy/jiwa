# 05a. TRD II — Domain & Essential Complexity Design (`engraver`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Domain:** `engraver` (`web/src/engraver/**`, `web/public/vendor/verovio/**`)  
> **Upstream Gates Verified:** `04a-trd-i-c4.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `03b-design.md`, `03c-test-fixtures.md`, `AGENTS.md` (`04b` not active)  
> **Owner:** `tech-lead-domain` (`engraver`)  
> **Downstream Consumer:** `swe-agent` (`engraver`), `seit-agent`  
> **Linked Acceptance Criteria:** `AC-6`, `AC-9`, `AC-14`, `AC-15`, `AC-16`, Pre-Implementation **Gate #1**

---

## 1. First-Principles Domain Invariants

The `engraver` bounded domain solves a single irreducible problem: **project a notation-agnostic semantic `ScoreDTO` into deterministic multi-page Western staff SVG plus an exact, zoom-invariant spatial index (`EventHitBox` and `MeasureHitBox`) in each page's root `viewBox` coordinate space**, without ever mutating musical semantics or re-implementing Western glyph layout from scratch (`AGENTS.md` §1.3).

### 1.1 Irreducible Domain Truths (Invariants `EI-1` – `EI-8`)

1. **`EI-1` — Strict 1:1 AST-to-HitBox Bijection (`AC-9`):**  
   Let $E(\text{Score})$ be the ordered set of all `eventId`s across every `Measure.voices[0].events` in `ScoreDTO`. Every successful `render(score, options)` MUST return `events: ReadonlyMap<string, EventHitBox>` such that $\text{keys}(\text{events}) = E(\text{Score})$ (cardinality `100%`, zero missing IDs, zero orphan IDs), and every `EventHitBox` satisfies finite `bbox.width > 0`, `bbox.height > 0`, finite `anchorX`, and `staffTop < staffBottom`.
2. **`EI-2` — Strict 1:1 `<mRest>` Rule:**  
   An MEI `<mRest xml:id="{eventId}"/>` MAY be emitted **if and only if** all four conditions hold:
   - `!isPickup(measureMeta)` (Bar `0` with `capacityOverride` NEVER uses `<mRest>`),
   - `events.length === 1`,
   - `events[0].kind === "rest"`, and
   - `Rational.from(events[0].duration).equals(effectiveCapacity(measureMeta))`.  
   Otherwise, every rest event emits an individual `<rest xml:id="{eventId}" .../>`. Thus an empty `4/4`, `2/4`, `5/10`, or `8/10` bar emits one `<mRest xml:id="e_k"/>`, while an empty `3/4` bar (`[Rest(1/2), Rest(1/4)]`) emits two distinct `<rest>` elements with two distinct `EventHitBox` entries.
3. **`EI-3` — Exact Rational Non-Dyadic Duration Equivalence (`AC-16`):**  
   Every positive reduced rational event duration $r = p / q$ ($p > 0, q > 0, \gcd(p, q) = 1$) maps deterministically to a single MEI element carrying `xml:id="{eventId}"`:
   - If $r = 1 / 2^k$ for $k \in \{0, 1, 2, 3, 4, 5\}$: plain dyadic `@dur="${2^k}"`.
   - Otherwise (non-dyadic beats such as `1/10`, `3/10`, `2/5`, `4/5`, `7/10` or residual rests): select the smallest dyadic base $b = 1 / 2^k \ge r$ (clamped $k \in [0..5]$, or $k = 0$ if $r > 1$), reduce the exact ratio $N / B = b / r = q / (p \cdot 2^k)$ by $\gcd$, and emit `<tuplet num="${N}" numbase="${B}" bracket.visible="false" num.visible="false"><note|rest xml:id="{eventId}" dur="${2^k}" .../></tuplet>`.  
   **Exactness proof:** Sounding duration is $(B / N) \cdot (1 / 2^k) = (r / b) \cdot b = r$ identically, with zero floating-point arithmetic. Example: $r = 1/10 \implies b = 1/8 \implies N/B = (1/8)/(1/10) = 5/4 \implies$ `<tuplet num="5" numbase="4" bracket.visible="false" num.visible="false"><note xml:id="..." dur="8" .../></tuplet>`.
4. **`EI-4` — Metric Beaming Partition Invariant:**  
   Only contiguous runs of `>= 2` **dyadic** `Note` events with `duration < 1/4` (`1/8`, `1/16`) that lie completely inside the **same** metric bucket relative to `metricPos = metricOrigin + offset` are wrapped in `<beam>...</beam>`. Rests, non-dyadic `<tuplet>` events, events crossing a bucket boundary, and barlines unconditionally break beams.
5. **`EI-5` — Sounding Pitch → Visual Accidental & Cautionary Law (`AC-6`):**  
   `ScoreDTO` stores canonical sounding `Pitch{step, alter, octave}`. Visible `@accid` glyphs are derived strictly by a pure per-`(step, octave)` bar-state reducer (`BarAccidentalState`):
   - Emit explicit `@accid` (`"ff"|"f"|"n"|"s"|"ss"`) whenever `pitch.alter !== activeBarAlter(step, octave)`.
   - Suppress redundant `@accid` on subsequent occurrences of the same `alter` in the same bar (preserving `@accid.ges` for sounding semantics).
   - If a `(step, octave)` slot finishes Bar $i$ with `finalAlter !== keySig.defaultAlter(step)`, the first occurrence reverting to `keySig.defaultAlter(step)` in Bar $i + 1$ emits a **cautionary `@accid`**. Cautionary state expires after one bar.
6. **`EI-6` — Unified-`viewBox` Coordinate & Notehead Anchor Invariant (`AC-9`):**  
   Every `EventHitBox` (`bbox`, `anchorX`, `staffTop`, `staffBottom`) and `MeasureHitBox` (`bbox`, `contentEndX`, `staffTop`, `staffBottom`) MUST be projected into the enclosing `PageRender`'s **root `<svg viewBox="0 0 W H">` coordinate space** — never Verovio's internal nested `<svg class="definition-scale">` space and never viewport CSS pixels. `anchorX` for a `Note` is the horizontal center of its `.notehead` glyph (excluding any leading `.accid` accidental). Within every measure, `anchorX` is strictly monotonically increasing across events (`anchorX[i] < anchorX[i+1]`).
7. **`EI-7` — Pickup Bar Visual Proportion & Unbounded Multi-Page Continuity (`AC-16`):**  
   Bar `0` with `capacityOverride` emits `<measure xml:id="{measureId}" n="0" metcon="false">`, rendering visually narrower than full bars (`pickupWidth < 0.75 * fullBarWidth`), and regular bars number from `n="1"`. Scores of arbitrary length (`>= 300` measures) paginate cleanly into sequential `PageRender` chunks (`pageIndex = 0..P-1`) with globally monotonic `systemIndex` across page breaks so `editor-ui` playhead interpolation never sweeps backward.
8. **`EI-8` — Pure Semantics Boundary & Toolkit Safety:**  
   `engraver` never mutates its input `ScoreDTO` (treated as deeply immutable). A failed `render()` (invalid `ScoreDTO`, Verovio rejection, or coverage spec failure) rolls `EngravingSession` back cleanly to `Ready` without poisoning the warm Verovio WASM toolkit instance.

### 1.2 Pure Reducer State Machines ($\text{State}_t \times \text{Action} \rightarrow \text{State}_{t+1} \cup \text{EngraverError}$)

Two coupled pure state machines govern the `engraver` domain:
- **Machine A (`EngravingSession` Lifecycle Reducer):** Governs `Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed` (plus retriable `InitFailed`) so WASM boot coalescing, `RenderConfig` option caching, rollback on render error, and deterministic resource disposal are mathematically closed.
- **Machine B (`BarAccidentalState` Pure Reducer):** Governs per-`(step, octave)` accidental emission (`KeyDefault <-> BarAltered(alter) -> CautionaryPending -> KeyDefault`) across barlines inside `MeiSerializer`.

![Engraver Domain Internal Pure Reducer State Machines](../../diagrams/05a-engraver-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-engraver-state.excalidraw](../../diagrams/05a-engraver-state.excalidraw)*

#### Machine A Transition Table (`EngravingSession`)

| Current State | Action | Guard | Next State | Output / Side-Effect Contract |
| :--- | :--- | :--- | :--- | :--- |
| `Uninitialized` | `beginInit()` | — | `Initializing` | Starts single `VerovioRuntimeLoaderPort.loadToolkit()` promise |
| `Uninitialized` | `render(...)` | — | `Uninitialized` | Throws `EngraverError("ErrEngraverNotReady")` |
| `Uninitialized` | `dispose()` | — | `Disposed` | Idempotent terminal transition |
| `Initializing` | `beginInit()` | `inFlightInit !== null` | `Initializing` | Returns existing `inFlightInit` promise (idempotent coalesce) |
| `Initializing` | `initSucceeded(tk)` | — | `Ready` | Stores warm `tk`, clears `inFlightInit`, `cachedConfig = null` |
| `Initializing` | `initFailed(err)` | — | `InitFailed` | Clears `inFlightInit`, surfaces `EngraverError("ErrVerovioInit")` |
| `InitFailed` | `beginInit()` | — | `Initializing` | Retries WASM load cleanly |
| `InitFailed` | `dispose()` | — | `Disposed` | Terminal transition |
| `Ready` | `beginInit()` | — | `Ready` | Immediate resolved `Promise.resolve()` (no-op) |
| `Ready` | `beginRender(score, opts)` | `EngraverInputSpec` holds | `Rendering` | Executes pure MEI -> Verovio -> CTM HitMap -> `HitMapCoverageSpec` |
| `Rendering` | `completeRender(cfg, out)` | `HitMapCoverageSpec` holds | `Ready` | Updates `cachedConfig = cfg`, returns immutable `RenderedScore` |
| `Rendering` | `abortRender(err)` | Any stage throws | `Ready` | Keeps warm toolkit unpoisoned; rethrows typed `EngraverError` |
| `Ready` | `dispose()` | — | `Disposed` | Calls `destroyToolkit(tk)` + `geometryExtractor.dispose()` |
| `Disposed` | `beginInit()` / `render()` | — | `Disposed` | Throws `EngraverError("ErrEngraverDisposed")` |
| `Disposed` | `dispose()` | — | `Disposed` | Safe idempotent no-op |

---

## 2. Essential Complexity (Pure Domain Core)

All pure domain logic lives under **`web/src/engraver/core/`** with **zero DOM APIs, zero `window`/`document` globals, zero Verovio imports, and zero I/O**. Every module in `web/src/engraver/core/` executes natively under Node in Vitest in milliseconds.

```text
web/src/engraver/
  core/                             # PURE DOMAIN CORE (0 DOM, 0 WASM, 0 Verovio imports)
    errors.ts                       # Typed EngraverError & EngraverErrorCode taxonomy
    rational.ts                     # Immutable Rational value object (exact GCD integer math)
    metricContext.ts                # MetricContext value object (effectiveCapacity, metricOrigin, displayBarNum, mRest rule)
    duration.ts                     # DurationSpec value object (dyadic + exact non-dyadic tuplet decomposition)
    keySignature.ts                 # KeySignatureSpec value object (fifths -7..+7 -> defaultAlter & MEI keysig)
    accidentals.ts                  # BarAccidentalState pure reducer (KeyDefault / BarAltered / CautionaryPending)
    beaming.ts                      # BeamBucketPolicy strategy & MetricBeamPolicy (4/4, 3/4, 6/8, 7/8, 5/10, 8/10)
    meiSerializer.ts                # Pure ScoreDTO -> MeiDocument (MEI 5.x XML) serializer + XML escaper
    renderConfig.ts                 # Immutable RenderConfig value object (pageWidthPx/scale -> VerovioRenderOptions)
    hitMapNormalizer.ts             # Pure RawPageGeometry -> EventHitBox / MeasureHitBox builder & monotonic check
    specs.ts                        # Specification<T>: EngraverInputSpec & HitMapCoverageSpec
    session.ts                      # EngravingSession Aggregate Root (lifecycle reducer + option cache)
    ports.ts                        # Domain-owned DIP ports (VerovioToolkitPort, VerovioRuntimeLoaderPort, SvgGeometryExtractorPort)
  adapters/                         # ACCIDENTAL COMPLEXITY (Verovio WASM + Browser SVG DOM)
    verovioLoader.ts                # Local non-Humdrum Verovio WASM loader (0 CDN requests)
    verovioToolkitAdapter.ts        # Thin VerovioToolkitPort wrapper over verovio toolkit instance
    svgDomGeometryExtractor.ts      # Offscreen measurement host + rootSvg.getScreenCTM() projection extractor
  verovioEngraver.ts                # Public EngraverPort facade + createVerovioEngraver() factory
  index.ts                          # Public domain barrel exporting createVerovioEngraver & pure core types
  __tests__/                        # Vitest pure unit tests + contract tests (Node + jsdom/Playwright)
web/public/vendor/verovio/          # Local non-Humdrum Verovio static WASM + ESM glue (<= 2.0 MB gz)
```

### 2.1 Core Algorithm Specifications

#### A. `Rational` (`core/rational.ts`)
- Immutable value object enforcing `den > 0`, `gcd(|num|, den) === 1`, and canonical zero `{ num: 0, den: 1 }` on construction via `Rational.of(num, den)` and `Rational.fromFraction(f)`.
- Throws `EngraverError("ErrInvalidScoreInput")` if `!Number.isInteger(num) || !Number.isInteger(den) || den <= 0`.
- Behavioral methods: `add(o)`, `sub(o)`, `mul(o)`, `div(o)`, `compareTo(o)`, `equals(o)`, `isLessThan(o)`, `isGreaterThan(o)`, `isDyadic()`, `bucketIndex(bucketSize: Rational): number` (exact integer `Math.floor((this.num * bucketSize.den) / (this.den * bucketSize.num))`).

#### B. `MetricBeamPolicy` (`core/beaming.ts`)
- Selects `bucketSize(ts: TimeSignature): Rational`:
  - `beats === 4 && beatType === 4` → `Rational.of(1, 2)` (half-bar buckets: beats 1–2 and 3–4).
  - `beatType === 8 && beats >= 6 && beats % 3 === 0` (`6/8`, `9/8`, `12/8`) → `Rational.of(3, 8)` (dotted-quarter compound buckets).
  - `beatType === 4` (`2/4`, `3/4`, `5/4`, and general `N/4`) → `Rational.of(1, 4)` (quarter-note beat buckets).
  - All other odd / arbitrary / non-dyadic meters (`7/8`, `5/10`, `8/10`, `N/D`) → `Rational.of(1, beatType)` (meter beat-unit buckets).
- Partition algorithm `partitionVoiceEvents(events, metricCtx)`:
  1. Walk `events` tracking exact rational `offset = Rational.ZERO`.
  2. For each event `ev`, let `dur = Rational.fromFraction(ev.duration)`, `metricStart = metricCtx.metricOrigin().add(offset)`, `metricEnd = metricStart.add(dur)`.
  3. Event is beamable **iff**:
     - `ev.kind === "note"`,
     - `dur.isDyadic()` (excludes non-dyadic `<tuplet>` notes so `<beam>` never wraps `<tuplet>`),
     - `dur.isLessThan(Rational.QUARTER)` (`1/8`, `1/16`),
     - `metricStart.bucketIndex(bucket) === metricEnd.sub(Rational.of(1, 1024 * 1024))` — written cleanly with pure rational arithmetic without epsilon: let `b = metricStart.bucketIndex(bucket)`; require `metricEnd.compareTo(bucket.mul(Rational.of(b + 1, 1))) <= 0`.
  4. Flush active run whenever an event is non-beamable or changes bucket `b`. If flushed run length `>= 2`, emit `{ kind: "beam", events: run }`; if length `=== 1`, emit `{ kind: "single", event: run[0] }`.
  5. **Verification on *Happy Birthday* (`3/4`, `1/4` pickup):**
     - Bar `0` pickup: `metricOrigin = 1/2`, `G4(1/8)` at `0/1` (`metricStart = 1/2`, bucket `2`, `metricEnd = 5/8 <= 3/4`) + `G4(1/8)` at `1/8` (`metricStart = 5/8`, bucket `2`, `metricEnd = 3/4 <= 3/4`) → **beamed `<beam>`**!
     - Bar `2` (`3/4`): `B4(1/2)` (single), `G4(1/8)` + `G4(1/8)` in bucket `2` → **beamed `<beam>`**!
     - Bar `6` (`3/4`): `B4(1/4)`, `A4(1/4)`, `F5(1/8)` + `F5(1/8)` in bucket `2` → **beamed `<beam>`**!

#### C. `MeiSerializer` (`core/meiSerializer.ts`)
- Emits deterministic, canonical MEI 5.0 XML (no timestamps, no random IDs, LF line endings):
  - Root: `<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">`
  - `<meiHead><fileDesc><titleStmt><title>{escapeXml(metadata.title)}</title></titleStmt><pubStmt/></fileDesc></meiHead>`
  - `<scoreDef keysig="{keySpec.toMeiKeySig()}" meter.count="{ts.beats}" meter.unit="{ts.beatType}">`
  - `<staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp>`
  - For each measure index `i`:
    - `<measure xml:id="{mMeta.measureId}" n="{metricCtx.displayBarNumber(i)}"{metricCtx.isPickup() ? ' metcon="false"' : ''}>`
    - `<staff n="1"><layer n="1">`
    - If `metricCtx.isWholeBarMRest(voice.events)` → `<mRest xml:id="{events[0].eventId}"/>`.
    - Else iterate partitioned voice items from `MetricBeamPolicy`:
      - Wrap `kind === "beam"` in `<beam>...</beam>`.
      - Each `NoteEventDTO`: resolve accidental via `BarAccidentalState.resolveNote(pitch)` and duration via `DurationSpec.fromRational(dur)`. Emit `<note xml:id="{eventId}" pname="{step.toLowerCase()}" oct="{octave}" dur="{spec.dur}"{dots}{accid}{accidGes}/>`, wrapped in `<tuplet num="{N}" numbase="{B}" bracket.visible="false" num.visible="false">...</tuplet>` when `spec.isTuplet()`.
      - Each `RestEventDTO`: resolve `DurationSpec.fromRational(dur)`, emit `<rest xml:id="{eventId}" dur="{spec.dur}"{dots}/>` (wrapped in `<tuplet ...>` if non-dyadic).
    - Advance `BarAccidentalState.advanceBar()` at measure close.

#### D. `HitMapNormalizer` & `HitMapCoverageSpec` (`core/hitMapNormalizer.ts`, `core/specs.ts`)
- Pure function `buildRenderedScore(score, rawPages, renderDurationMs): RenderedScore`:
  - Iterates `rawPages` (`0..P-1`), validates every `PageRender` has non-empty `svgMarkup`, valid positive `width`/`height`, and `viewBox === "0 0 ${width} ${height}"` (or exact root `viewBox` string).
  - Builds immutable `Map<string, EventHitBox>` and `Map<string, MeasureHitBox>`.
  - Runs `HitMapCoverageSpec.isSatisfiedBy({ score, rendered })`:
    1. Every `eventId` in `score` exists in `rendered.events` (`100%` coverage).
    2. Every `EventHitBox` has finite `bbox.width > 0`, `bbox.height > 0`, finite `anchorX`, and `staffTop < staffBottom`.
    3. Every `measureId` in `score` exists in `rendered.measures` with finite `contentEndX` and `bbox.width > 0`.
    4. Within each measure, consecutive events satisfy `anchorX[i] < anchorX[i + 1]` (strictly monotonic X).
  - On violation, throws `EngraverError("ErrHitMapIncomplete", details)` so broken engraving never silently reaches `editor-ui`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All framework, WASM, and DOM complexity is isolated strictly under **`web/src/engraver/adapters/`** and **`web/public/vendor/verovio/`**:

### 3.1 Local Non-Humdrum Verovio WASM Packaging (`web/public/vendor/verovio/`)
- **Offline-First Budget (`AC-15`, Gate #1):** Bundle the official Verovio **non-Humdrum** WASM build (`verovio-wasm.js` + `verovio-wasm.wasm` or `verovio/wasm` ESM asset copied deterministically into `web/public/vendor/verovio/` via a checked-in sync script from pinned `node_modules/verovio`).
- **Hard Size Ceiling:** `gzip -9` of the `.wasm` asset MUST be **`<= 2.0 MB`** (target `<= 1.8 MB`). Never bundle the full Humdrum build (`~3.4 MB` gz).
- **Zero External Requests:** `VerovioWasmLoader` resolves the WASM binary strictly from the local origin (`/vendor/verovio/...` via `import.meta.env.BASE_URL` or injected `assetBaseUrl`), verified by Playwright offline route-abort tests.

### 3.2 Verovio Layout Configuration & Multi-Page Pagination (`RenderConfig`)
`RenderConfig.fromOptions(options: EngraverOptions)` maps caller options (`pageWidthPx`, default `scale = 40`) to deterministic Verovio options:
- `scale`: `options.scale ?? 40` (validated `15..100`).
- `pageWidth`: `Math.round((options.pageWidthPx * 100) / scale)` (e.g., `920px` at `scale = 40` → `2300` Verovio units).
- `pageHeight`: `Math.round((1200 * 100) / scale)` (`3000` Verovio units — tall desktop sheet page height).
- `adjustPageHeight: true`: shrinks single/final page height tightly to engraved content while paginating long `300+`-measure scores cleanly across multiple pages (`pages.length >= 2`).
- `svgViewBox: true`, `mmOutput: false`, `breaks: "auto"`, `header: "none"`, `footer: "none"`, `pageMarginTop: 40`, `pageMarginBottom: 40`, `pageMarginLeft: 40`, `pageMarginRight: 40`, `svgHtml5: false`, `svgBoundingBoxes: false` (keeps SVG DOM lean and fast).
- **Option Caching:** `EngravingSession` compares `nextConfig.equals(cachedConfig)` and calls `toolkit.setOptions(...)` **only** when `pageWidthPx` or `scale` changed, avoiding redundant Verovio layout reinitialization on every keystroke.

### 3.3 Unified-`viewBox` SVG Coordinate Extraction (`adapters/svgDomGeometryExtractor.ts`)
> **Critical Verovio DOM Detail:** With `svgViewBox: true`, Verovio emits an outer root `<svg viewBox="0 0 W H">` wrapping an inner `<svg class="definition-scale" viewBox="0 0 21000 29700">` and `<g class="page-margin" transform="translate(...)">`. Calling raw `el.getBBox()` returns inner `definition-scale` units, **not** outer root `viewBox` units!

`SvgDomGeometryExtractor` eliminates coordinate mismatch permanently via exact SVG CTM projection:
1. **Persistent Hidden Measurement Host:** Lazily attaches a single reusable `<div data-jiwa-engraver-host>` to `document.body` styled with `position: fixed; left: -100000px; top: 0; visibility: hidden; pointer-events: none; contain: layout style;` (NEVER `display: none`, which zeroes `getBBox()` and `getScreenCTM()`). Removed cleanly on `dispose()`.
2. **Exact CTM Projection (`projectElementToRootViewBox(rootSvg, el)`):**
   - Computes `const toRoot = rootSvg.getScreenCTM()!.inverse().multiply(el.getScreenCTM()!)`.
   - Reads `const local = el.getBBox()` and projects all 4 corners `(x, y)`, `(x + w, y)`, `(x, y + h)`, `(x + w, y + h)` via `DOMPoint.matrixTransform(toRoot)` into axis-aligned `{ x, y, width, height }` in the **root `<svg>`'s `viewBox` coordinate space**.
   - **Zero-Drift Guarantee:** Because both the displayed Verovio `<svg>` and `editor-ui`'s sibling `<svg class="jiwa-overlay">` share the exact `PageRender.viewBox`, hit-boxes and playheads align to sub-pixel precision across all browser zoom levels and window widths with `0` runtime DOM reflows.
3. **Single-Pass DOM Queries Per Page (`O(N)`):**
   - Locate all `<g class="system">` elements in document order, assigning globally monotonic `systemIndex = startingSystemIndex + idx`.
   - Inside each system, query `<g class="measure">` (`id === measureId`):
     - Locate `<g class="staff">`: extract the 5 horizontal staff-line `<path>` children (projected `width > 0.5 * staffRect.width && height <= 0.15 * staffRect.height`), setting `staffTop = min(centerY)` and `staffBottom = max(centerY)` (fallback: `staffRect.y` and `staffRect.y + staffRect.height`).
     - Locate right-most `.barLine` inside the measure (if present) for `contentEndX = barLineCenterX` (fallback: `measureRect.x + measureRect.width`).
     - Query `[id]` event groups matching `.note, .rest, .mRest`:
       - `bbox`: projected rect of `<g id="{eventId}">`.
       - `anchorX`: for `.note`, projected `.notehead` child center `x + width / 2` (excluding leading `.accid`); for `.rest` / `.mRest`, projected `bbox.x + bbox.width / 2`.
4. **Non-Dyadic Meter Verification Note (Gate #1 Watchpoint):**
   - Gate #1 explicitly verifies Verovio's rendering of `meter.count="5" meter.unit="10"` and `meter.count="8" meter.unit="10"` plus `<tuplet num="5" numbase="4" bracket.visible="false" num.visible="false">` with `100%` `eventId -> EventHitBox` coverage and strictly monotonic `anchorX`. If a specific Verovio release rejects `meter.unit="10"` on `<scoreDef>`, the adapter/serializer fallback (e.g., MEI `<meterSig count="5" unit="10"/>` inside `<staffDef>`) is tested and locked down inside Gate #1 before downstream fan-out.

---

## 4. SOLID Interface Contracts & API Schemas

All interfaces strictly obey **ISP (`<= 4` methods per interface)** and **DIP (`engraver/core` owns all port definitions; adapters depend inward)**.

### 4.1 Frozen Public Port (`web/src/contracts/engraver.ts` — Read-Only, 3 Methods)

Implemented by `VerovioEngraver` verbatim from `04a-trd-i-c4.md` §5.4:

```ts
export interface EngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}
```

### 4.2 Domain-Owned Internal Ports (`web/src/engraver/core/ports.ts` — All `<= 4` Methods)

```ts
// 1 method — Pure ScoreDTO -> MEI 5.0 XML serializer port
export interface MeiSerializerPort {
  serialize(score: ScoreDTO): MeiDocument;
}

// 4 methods — Minimal Verovio toolkit execution port (DIP)
export interface VerovioToolkitPort {
  setOptions(options: VerovioRenderOptions): void;
  loadData(meiXml: string): boolean;
  getPageCount(): number;
  renderToSVG(pageNumber: number): string;
}

// 2 methods — Segregated WASM lifecycle loader port (ISP)
export interface VerovioRuntimeLoaderPort {
  loadToolkit(): Promise<VerovioToolkitPort>;
  destroyToolkit(toolkit: VerovioToolkitPort): void;
}

// 2 methods — Browser SVG DOM CTM geometry reader port (DIP)
export interface SvgGeometryExtractorPort {
  extractPageGeometry(
    pageIndex: number,
    svgMarkup: string,
    startingSystemIndex: number
  ): RawPageGeometry;
  dispose(): void;
}

// 2 methods — Metric beaming strategy interface
export interface BeamBucketPolicy {
  bucketSize(ts: TimeSignature): Rational;
  partitionVoiceEvents(
    events: readonly EventDTO[],
    metricCtx: MetricContext
  ): readonly VoiceBeamItem[];
}

// 2 methods — Composable domain Specification<T>
export interface Specification<T> {
  isSatisfiedBy(candidate: T): boolean;
  failureReasons(candidate: T): readonly string[];
}
```

### 4.3 Typed Domain Error & Internal Value Schemas (`web/src/engraver/core/errors.ts`)

```ts
export type EngraverErrorCode =
  | "ErrEngraverNotReady"
  | "ErrEngraverDisposed"
  | "ErrVerovioInit"
  | "ErrInvalidScoreInput"
  | "ErrVerovioRender"
  | "ErrHitMapIncomplete";

export class EngraverError extends Error {
  readonly code: EngraverErrorCode;
  readonly details?: Readonly<Record<string, unknown>>;
  constructor(code: EngraverErrorCode, message: string, details?: Readonly<Record<string, unknown>>) {
    super(message);
    this.name = "EngraverError";
    this.code = code;
    this.details = details;
  }
}

export interface MeiDocument {
  readonly xml: string;
  readonly measureCount: number;
  readonly eventCount: number;
}

export interface RawEventGeometry {
  readonly eventId: string;
  readonly measureId: string;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly anchorX: number;
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface RawMeasureGeometry {
  readonly measureId: string;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentEndX: number;
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface RawPageGeometry {
  readonly pageIndex: number;
  readonly viewBox: string;
  readonly width: number;
  readonly height: number;
  readonly svgMarkup: string;
  readonly systemCount: number;
  readonly events: readonly RawEventGeometry[];
  readonly measures: readonly RawMeasureGeometry[];
}
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `engraver` |
| :--- | :--- |
| **II. Dependencies** | Pinned `verovio` version in `web/package.json` + `package-lock.json`; non-Humdrum `.wasm` + JS glue copied locally to `web/public/vendor/verovio/` (`<= 2.0 MB` gz, `0` CDN URLs). |
| **III. Config** | `assetBaseUrl`, `pageWidthPx`, and `scale` are injected via `createVerovioEngraver(config)` and `EngraverOptions` — zero hardcoded hostnames or magic DOM dimensions. |
| **IV. Backing Services** | Zero network services or remote fonts; Bravura/Leipzig glyphs are embedded natively inside Verovio's SVG path output. |
| **VI. Stateless Processes** | `web/src/engraver/core/` (`MeiSerializer`, `BarAccidentalState`, `MetricBeamPolicy`, `HitMapNormalizer`) is 100% pure and stateless; only the warm Verovio toolkit instance and last `RenderConfig` live inside `EngravingSession`. |
| **IX. Disposability** | `init()` coalesces concurrent calls and fails cleanly into retriable `InitFailed`; `dispose()` synchronously frees the Verovio WASM toolkit and detaches the hidden measurement host with zero DOM or WASM memory leaks across repeated init/dispose cycles. |
| **XI. Logs & Diagnostics** | Zero stray `console.log` calls in production paths; every `RenderedScore` reports exact `renderDurationMs` (`performance.now()` delta) and every failure throws structured `EngraverError{code, message, details}`. |
| **12-Factor Agent Guardrails** | Strict ownership boundary (`web/src/engraver/**`, `web/public/vendor/verovio/**`); deterministic MEI output enables byte-level golden snapshot regression testing; zero custom Western glyph-layout code (`AGENTS.md` §1.3). |

### Stage 5 Code Review Rejection Gates (Enforced by `tech-lead-domain`)
Any `swe-agent` submission (`06-software.md`) will be **rejected** (`review_status: changes_requested`) if:
1. Any file in `web/src/engraver/core/**` imports `verovio`, touches `document`/`window`, or calls `getBBox()`/`getScreenCTM()`.
2. Any core type (`Rational`, `MetricContext`, `DurationSpec`, `KeySignatureSpec`, `BarAccidentalState`, `RenderConfig`, `EngravingSession`) is reduced to an anemic `0`-method plain data struct.
3. Any adapter or caller mutates `EngravingSession` lifecycle fields directly instead of calling its aggregate transition methods.
4. Any interface exceeds `4` methods (ISP violation) or `web/src/contracts/**` is modified by `engraver`.
5. `HitMapCoverageSpec` is skipped or any fixture (`Happy Birthday`, `5/10`, `8/10`, `300`-measure, `<mRest>`) fails `100%` `eventId -> EventHitBox` coverage or Gate #1 latency/size ceilings.

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain concept carries its own invariants and behavior — **zero anemic `0`-method data structs** in `web/src/engraver/core/`:

- **Aggregate Root (`EngravingSession` — `core/session.ts`):** Owns the `EngraverLifecycleState` (`Uninitialized | Initializing | InitFailed | Ready | Rendering | Disposed`), active `VerovioToolkitPort` reference, in-flight `Promise<void>`, and last applied `RenderConfig`. Exposes transactional transition methods (`beginInit`, `markReady`, `markInitFailed`, `beginRender`, `completeRender`, `abortRender`, `shouldUpdateOptions`, `dispose`) enforcing `ErrEngraverNotReady`, `ErrEngraverDisposed`, and unpoisoned rollback on render failure.
- **Value Objects (Immutable with Domain Methods):**
  - `Rational` (`core/rational.ts`): GCD-normalized exact integer fraction with `add`, `sub`, `mul`, `div`, `compareTo`, `equals`, `isDyadic`, `bucketIndex`.
  - `MetricContext` (`core/metricContext.ts`): Encapsulates measure meter + optional pickup override with `barDuration()`, `effectiveCapacity()`, `metricOrigin()`, `isPickup()`, `displayBarNumber(index)`, and `isWholeBarMRest(events)`.
  - `DurationSpec` (`core/duration.ts`): Computes dyadic `@dur` or exact rational non-dyadic `<tuplet num="N" numbase="B">` wrapping with `fromRational(r)`, `isTuplet()`, and `wrapXml(innerXml)`.
  - `KeySignatureSpec` (`core/keySignature.ts`): Encapsulates `fifths ∈ [-7..+7]` with `defaultAlter(step)` and `toMeiKeySig()`.
  - `RenderConfig` (`core/renderConfig.ts`): Validates `pageWidthPx > 0` and `scale ∈ [15..100]`, converts to `VerovioRenderOptions` (`toVerovioOptions()`), and provides value equality (`equals(other)`) for option caching.
- **Pure State Machine / Reducer (`BarAccidentalState` — `core/accidentals.ts`):** Immutable state object with `BarAccidentalState.initial(keySig)`, `resolveNote(pitch) -> { nextState, accid, accidGes, isCautionary }`, and `advanceBar() -> BarAccidentalState`, guaranteeing exact `AC-6` bar-state suppression and next-bar cautionary accidentals.
- **Strategy (`BeamBucketPolicy` / `MetricBeamPolicy` — `core/beaming.ts`):** Encapsulates meter-family beaming rules (`4/4` half-bar, `2/4|3/4|5/4` quarter-beat, `6/8|9/8|12/8` compound `3/8`, and `7/8|5/10|8/10` beat-unit `1/beatType`) behind a 2-method `BeamBucketPolicy` strategy injected into `MeiSerializer`.
- **Specification (`Specification<T>` — `core/specs.ts`):**
  - `EngraverInputSpec`: validates `ScoreDTO` structural integrity, measure alignment, and unique `eventId`s prior to serialization.
  - `HitMapCoverageSpec`: verifies `100%` `eventId` coverage, finite positive `bbox` dimensions, `staffTop < staffBottom`, measure `contentEndX`, and strictly monotonic `anchorX` per measure.
- **Factory & Ports/Adapters (`createVerovioEngraver` — `verovioEngraver.ts`):** Composes `EngravingSession`, `MeiSerializer`, `MetricBeamPolicy`, `HitMapNormalizer`, `VerovioWasmLoader`, and `SvgDomGeometryExtractor` via constructor-injected DIP ports, enabling `100%` deterministic unit testing with fake ports in Node AND real Verovio WASM execution in Chromium.

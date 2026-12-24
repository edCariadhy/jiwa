# 05a. TRD II — Domain & Essential Complexity Design (`engraver`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Domain:** `engraver` (`web/src/engraver/**`, `web/public/vendor/verovio/**`)  
> **Upstream Gates Verified:** `04a-trd-i-c4.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `03b-design.md`, `03c-test-fixtures.md`, `docs/ontology.cue` (read-only law), `AGENTS.md` (`04b` not active)  
> **Owner:** `tech-lead-domain` (`engraver`)  
> **Downstream Consumers:** `swe-agent` (`engraver`), `seit-agent`  
> **Linked Acceptance Criteria:** `AC-1`, `AC-4`, `AC-5`, `AC-12`, `AC-15`, `AC-16`, `AC-20`, Pre-Implementation **Gate #1**

---

## 1. First-Principles Domain Invariants

The `engraver` bounded domain solves a single irreducible problem: **project a notation-agnostic multistaff, multi-voice semantic `ScoreDTO` (v2.0) into deterministic Western staff SVG (in Continuous Vertical-System Flow or Print/PDF Paginated mode) plus an exact, zoom-invariant, unified-`viewBox` spatial hit-map (`EventHitBox`, `MeasureHitBox`, `StaffHitBox`, `SystemHitBox`, `staffNByStaffId`)**, without ever mutating musical semantics, implementing custom Western staff engraving (`AGENTS.md` §1.3), or coupling to editor/audio state.

### 1.1 Irreducible Domain Truths (Invariants `EI-1` – `EI-11`)

1. **`EI-1` — Strict 1:1 Multistaff & Multi-Voice AST-to-HitBox Bijection (`AC-5`):**  
   Let $E(\text{Score})$ be the ordered set of all `eventId`s across every `parts[p].staves[s].measures[m].voices[v].events` ($p \ge 0$, $s \in \{0, 1\}$, $v \in \{0, 1\}$), and let $M(\text{Score})$ be all `measureId`s in `measureMap`. Every successful `render(score, options)` MUST return `RenderedScore` satisfying:
   - $\text{keys}(\text{events}) = E(\text{Score})$ (`100%` coverage, zero missing IDs, zero orphan IDs); every `EventHitBox` carries exact `partId`, `staffId`, `voiceId`, `measureId`, 1-based `staffN`, `layerN ∈ {1, 2}`, `pageIndex`, `systemIndex`, finite positive `bbox.width > 0 && bbox.height > 0`, finite `anchorX`, finite `noteheadCenterY`, and `staffTop < staffBottom`.
   - Within every `(measureId, staffId, voiceId)` stream, consecutive events satisfy strictly monotonic `anchorX[i] < anchorX[i + 1]`.
   - $\text{keys}(\text{measures}) = M(\text{Score})$; every `MeasureHitBox` carries `measureNumber`, finite positive `bbox`, `contentStartX <= contentEndX`, `staffTop < staffBottom` (spanning topmost to bottommost staff of the system), and `mNumBBox` (finite positive `Rect` on every numbered bar, `null` only when unnumbered such as Bar `0` pickup).
   - `systems` covers every `systemIndex` (`0..K-1`, globally monotonic across pages) with non-empty `firstMeasureId` / `lastMeasureId`; `staves.length === systems.length * totalStaffCount` (no condensed/dropped empty staves on system 2+); `staffNByStaffId` maps every `staffId` 1:1 to `1..totalStaffCount`.
2. **`EI-2` — Strict Multi-Voice `<mRest>` Rule:**  
   An MEI `<mRest xml:id="{eventId}"/>` MAY be emitted **if and only if** all five conditions hold:
   - `measure.voices.length === 1` (**never** on a 2-voice staff — multi-`<layer>` staves MUST always emit explicit `<rest>` elements),
   - `!isPickup(measureMeta)` (Bar `0` with `capacityOverride` never uses `<mRest>`),
   - `voice.events.length === 1`,
   - `voice.events[0].kind === "rest"`, and
   - `Rational.fromFraction(voice.events[0].duration).equals(effectiveCapacity(measureMeta))`.
3. **`EI-3` — Dotted-First Exact Rational Duration Equivalence (`AC-4`):**  
   `DurationSpec.fromRational(r)` maps every positive reduced rational $r = p / q$ ($p > 0, q > 0, \gcd(p, q) = 1$) in strict priority order:
   1. **Plain dyadic:** $r = 1 / 2^k$ ($k \in \{0..5\}$) → `dur = "${2^k}"`, `dots = 0`, `tuplet = null`.
   2. **Single-dotted dyadic:** $r = 3 / 2^{k+1}$ ($k \in \{0..5\}$: `3/2, 3/4, 3/8, 3/16, 3/32, 3/64`) → `dur = "${2^k}"`, `dots = 1`, `tuplet = null` (so `3/4` emits `dur="2" dots="1"` and `3/8` emits `dur="4" dots="1"`, **never** `<tuplet>`).
   3. **Double-dotted dyadic:** $r = 7 / 2^{k+2}$ ($k \in \{0..5\}$: `7/4, 7/8, 7/16, 7/32, 7/64, 7/128`) → `dur = "${2^k}"`, `dots = 2`, `tuplet = null` (lossless import/engrave preservation).
   4. **Non-dyadic fallback:** smallest dyadic base $b = 1 / 2^k \ge r$ ($k \in [0..5]$, or $k = 0$ if $r > 1$) with exact reduced ratio $N / B = q / (p \cdot 2^k)$ wrapped in `<tuplet num="${N}" numbase="${B}" bracket.visible="false" num.visible="false">`. Preserves 100% Epic 1 `5/10` and `8/10` exactness (`(B/N) · (1/2^k) == r`).
4. **`EI-4` — Dotted-Aware Metric Beaming Partition Invariant (`AC-4`):**  
   Contiguous runs of `>= 2` **flagged, non-tuplet** `Note` events (`durSpec.isFlagged()`, i.e. `tuplet === null && dur ∈ {"8", "16", "32"}`, covering plain `1/8, 1/16, 1/32` and dotted `3/16, 3/32, 7/32, 7/64`, all strictly `< 1/4`) that lie completely inside the **same** metric bucket relative to `metricPos = metricOrigin + offset` are wrapped in `<beam>...</beam>`. Dotted-8th (`3/16`) + 16th (`1/16`) beam cleanly within a `1/4` or `1/2` bucket; dotted-quarter (`3/8`, base `dur="4"`), quarters/longer, rests, tuplets, bucket crossings, and barlines unconditionally break beams.
5. **`EI-5` — Per-Staff Chronological Cross-Layer Accidental & Mid-Score KeySig Law (`AC-1`, `AC-6`):**  
   `ScoreDTO` stores canonical sounding `Pitch{step, alter, octave}` across `A0` (`MIDI 21`) – `C8` (`MIDI 108`). Each staff `staffN` maintains an **independent** `BarAccidentalState` (Soprano `A♮4` never alters Alto or Piano). Within a measure on a 2-voice staff, `BarAccidentalState` resolves all pitched notes across both layers in **chronological exact rational onset order** `(onset ascending, layerN ascending)` into a pre-computed `Map<eventId, ResolvedAccidental>` before emitting `<layer n="1">` and `<layer n="2">` sequentially — guaranteeing Layer 2 observes accidentals introduced earlier in the bar by Layer 1. If a mid-score measure specifies a new `meta.keySignature`, `MeiSerializer` emits `<scoreDef keysig="..."/>` before that `<measure>` and resets every staff's `BarAccidentalState` via `resetKeySignature(nextKey)` (clearing stale cautionary slots).
6. **`EI-6` — Multistaff `<staffGrp>`, 5 Clefs, Labels & 2-Layer Stem Law (`AC-1`, `AC-5`):**  
   - Global 1-based `staffN` (`1..S`) is assigned strictly in `score.parts` → `part.staves` traversal order.
   - Contiguous vocal parts (`role ∈ {"soprano","alto","tenor","bass"}`) wrap in `<staffGrp symbol="bracket" bar.thru="false">`, each `<staffDef n="{staffN}" lines="5" ...>` carrying `<label>{name}</label><labelAbbr>{shortName}</labelAbbr>`.
   - Piano grand staff (`role === "piano"`, 2 staves) wraps in `<staffGrp symbol="brace" bar.thru="true"><label>{name}</label><labelAbbr>{shortName}</labelAbbr>...</staffGrp>`.
   - Single melody (`role === "melody"`) emits a plain `<staffDef>` directly in `<staffGrp>`.
   - Exact 5-clef MEI mapping via `ClefSpec`:
     - `treble` → `clef.shape="G" clef.line="2"`
     - `treble-8vb` → `clef.shape="G" clef.line="2" clef.dis="8" clef.dis.place="below"`
     - `alto` → `clef.shape="C" clef.line="3"`
     - `tenor` → `clef.shape="C" clef.line="4"`
     - `bass` → `clef.shape="F" clef.line="4"`
   - When `measure.voices.length === 2`, notes in Layer 1 emit `stem.dir="up"` and notes in Layer 2 emit `stem.dir="down"`.
7. **`EI-7` — Origin-Measure Span Attachment, Explicit `<mNum>` & Tied-Continuation Lyric Guard (`AC-1`, `AC-4`, `AC-5`):**  
   - Every `<tie>`, `<slur>`, `<dynam>`, and `<hairpin>` MUST emit as a direct child of the `<measure>` owning `span.startEventId` (origin-measure invariant — zero Verovio warnings), carrying `xml:id="{spanId}"`, `staff="{staffN}"`, `startid="#{startEventId}"`, and (for range spans) `endid="#{endEventId}"`. Hairpins emit MEI 5.0 `form="cres"` (for `direction === "cresc"`) or `form="dim"` (for `direction === "dim"`).
   - Every non-pickup `<measure>` emits an explicit `<mNum>{barNum}</mNum>` child (verified empirically against vendored `verovio@4.5.1`: `mnumInterval: 1` alone suppresses `<g class="mNum">` on MEI input unless `<mNum>` is present), guaranteeing non-null `mNumBBox` on every numbered bar for Loop Bracket drag (`AC-5`, `AC-16`) with `0` Verovio warnings.
   - `<verse n="{verse}"><syl ...>` emits on pitched notes sorted by `verse` ascending (`single` → `<syl>`, `begin` → `<syl con="d" wordpos="i">`, `middle` → `<syl con="d" wordpos="m">`, `end` → `<syl wordpos="t">`) and **defensively skips** every `eventId` in `SpanIndex.tiedContinuationIds`.
8. **`EI-8` — Continuous Vertical-System Flow vs. Paginated Print/PDF & Zero-WASM CSS Spotlight (`AC-5`, `AC-15`):**  
   - `layoutMode: "continuous"` (default) sets `breaks: "auto"`, `pageHeight: 60000`, `adjustPageHeight: true` (vertical system stacking; **never** `breaks: "none"`, which collapses into a horizontal ribbon).
   - `layoutMode: "paginated"` (Print/PDF) sets `breaks: "auto"`, `pageHeight: Math.round((1200 * 100) / scale)`, `adjustPageHeight: false`.
   - Both modes set `condense: "none"` (prevents Verovio from dropping empty staves on system 2+), `mnumInterval: 1`, and `svgAdditionalAttribute: ["staff@n", "layer@n", "measure@n", "tie@staff", "slur@staff", "dynam@staff", "hairpin@staff"]`, enabling **`< 1ms` pure-CSS `28%` Spotlight dimming** in `editor-ui` with **`0` Verovio WASM re-renders**.
9. **`EI-9` — Unified-`viewBox` Page-CTM-Cached Coordinate & Notehead Anchor Invariant (`AC-5`, `AC-12`):**  
   Every `Rect` and anchor coordinate in `RenderedScore` is projected into its enclosing `PageRender`'s root `<svg viewBox="0 0 W H">` space — never Verovio's inner `definition-scale` coordinates and never CSS viewport pixels. `SvgDomGeometryExtractor` caches `rootCtmInv` and `pageMarginToRoot` **once per page** and caches `{ staffTop, staffBottom }` **once per `(systemIndex, staffN)`**, extracting `anchorX` and `noteheadCenterY` from `.notehead` (excluding `.accid`), `mNumBBox` from `g.mNum`, `contentStartX`/`contentEndX`, `StaffHitBox[]`, and `SystemHitBox[]` in a single DOM pass (`p95 < 80ms` on 8-bar SATB+Piano).
10. **`EI-10` — Pure Semantics Boundary, v2.0 Validation & Unpoisoned Toolkit Safety:**  
    `engraver` treats `ScoreDTO` as deeply immutable and accepts canonical `schemaVersion: "2.0"` (`score-core` handles v1.0 → v2.0 upgrade before calling `EngraverPort`). Any failed `render()` rolls `EngravingSession` cleanly back to `Ready` without poisoning the warm Verovio WASM toolkit.
11. **`EI-11` — Shared Kernel & Ontology Law (`docs/ontology.cue`):**  
    `web_engraver` (`web/src/engraver/**`) imports `Rational` exclusively from Shared Kernel `web/src/contracts/rational.ts` (never duplicating `Rational`), imports frozen DTO/port types strictly from `web/src/contracts/{score,engraver}.ts`, never modifies `web/src/contracts/**`, never imports sibling domains (`editor/`, `playback/`, `core-client/`, `pkg/core/`), and keeps `web/src/engraver/core/**` `100%` pure (`0` DOM/WASM/Verovio imports) and `<= 500 LOC/file`.

### 1.2 Pure Reducer State Machines ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{EngraverError}$)

Two coupled pure state machines govern `engraver`:
- **Machine A (`EngravingSession` Lifecycle & Layout-Mode Config Cache Reducer — `core/session.ts`):** Governs `Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed` (plus retriable `InitFailed`), coalescing concurrent `init()` calls, tracking `cachedConfig` across `(pageWidthPx, scale, layoutMode)`, and guaranteeing unpoisoned `abortRender()` rollback.
- **Machine B (Per-Staff Cross-Layer `BarAccidentalState` Reducer — `core/accidentals.ts`):** Governs `KeyDefault <-> BarAltered(alter) -> CautionaryPending -> KeyDefault` per `(staffN, step, octave)` slot across 2-voice chronological onset order, barlines, and mid-score key-signature changes.

![05a engraver State Machine](../../diagrams/05a-engraver-state.excalidraw.svg)

> **Editable Source:** [`../../diagrams/05a-engraver-state.excalidraw`](../../diagrams/05a-engraver-state.excalidraw)

#### Machine A Transition Table (`EngravingSession`)

| Current State | Action | Guard | Next State | Output / Side-Effect Contract |
| :--- | :--- | :--- | :--- | :--- |
| `Uninitialized` | `beginInit(loader, onLateDispose)` | — | `Initializing` | Starts single `VerovioRuntimeLoaderPort.loadToolkit()` promise |
| `Uninitialized` | `beginRender()` | — | `Uninitialized` | Throws `EngraverError("ErrEngraverNotReady")` |
| `Uninitialized` | `dispose()` | — | `Disposed` | Idempotent terminal transition |
| `Initializing` | `beginInit(...)` | `inFlightInit !== null` | `Initializing` | Returns existing `inFlightInit` promise (idempotent coalesce) |
| `Initializing` | `markReady(tk)` | — | `Ready` | Stores warm `tk`, clears `inFlightInit`, `cachedConfig = null` |
| `Initializing` | `markInitFailed()` | — | `InitFailed` | Clears `inFlightInit`, surfaces `EngraverError("ErrVerovioInit")` |
| `Initializing` | `dispose()` | — | `Disposed` | Marks disposed; late-resolving `tk` invokes `onLateDispose(tk)` |
| `InitFailed` | `beginInit(...)` | — | `Initializing` | Retries local WASM load cleanly |
| `InitFailed` | `dispose()` | — | `Disposed` | Terminal transition |
| `Ready` | `beginInit(...)` | — | `Ready` | Immediate `Promise.resolve()` no-op |
| `Ready` | `beginRender()` | `toolkit !== null` | `Rendering` | Returns warm `tk`; caller calls `setOptions` iff `shouldUpdateOptions(cfg)` |
| `Rendering` | `completeRender(cfg)` | `HitMapCoverageSpec` holds | `Ready` | Updates `cachedConfig = cfg` `(w, s, layoutMode)` |
| `Rendering` | `abortRender()` | Any stage throws | `Ready` | Keeps warm `tk` & prior `cachedConfig` unpoisoned; rethrows `EngraverError` |
| `Ready` | `dispose(destroyToolkit)` | — | `Disposed` | Destroys warm `tk` + detaches hidden DOM host |
| `Disposed` | `beginInit()` / `beginRender()` | — | `Disposed` | Rejects / throws `EngraverError("ErrEngraverDisposed")` |
| `Disposed` | `dispose()` | — | `Disposed` | Safe idempotent no-op |

#### Machine B Transition Table (`BarAccidentalState` per `(staffN, step, octave)`)

| Current State | Action | Guard | Next State | Emitted MEI Attributes |
| :--- | :--- | :--- | :--- | :--- |
| `KeyDefault` | `resolveNote(pitch)` | `pitch.alter === keyDefault` | `KeyDefault` | `accid: null`, `accidGes: keyAccid \| null` |
| `KeyDefault` | `resolveNote(pitch)` | `pitch.alter !== keyDefault` | `BarAltered(pitch.alter)` | `accid: mei(pitch.alter)`, `accidGes: null` |
| `BarAltered(a)` | `resolveNote(pitch)` | `pitch.alter === a` (Layer 1 or Layer 2) | `BarAltered(a)` | `accid: null`, `accidGes: a !== 0 ? mei(a) : null` |
| `BarAltered(a)` | `resolveNote(pitch)` | `pitch.alter !== a` | `BarAltered(pitch.alter)` | `accid: mei(pitch.alter)`, `accidGes: null` |
| `BarAltered(a)` | `advanceBar()` | `a !== keyDefault` | `CautionaryPending` | Promotes slot to 1-bar cautionary reminder |
| `BarAltered(a)` | `advanceBar()` | `a === keyDefault` | `KeyDefault` | Clears bar override cleanly |
| `CautionaryPending` | `resolveNote(pitch)` | `pitch.alter === keyDefault` | `KeyDefault` | `accid: mei(keyDefault)`, `isCautionary: true` |
| `CautionaryPending` | `resolveNote(pitch)` | `pitch.alter !== keyDefault` | `BarAltered(pitch.alter)` | `accid: mei(pitch.alter)`, clears cautionary slot |
| `CautionaryPending` | `advanceBar()` | Unused in bar | `KeyDefault` | 1-bar cautionary expires cleanly |
| *Any* | `resetKeySignature(newKey)` | Mid-score `meta.keySignature` | `KeyDefault` | Clears `barAlters` & `cautionarySlots`, adopts `newKey` |

---

## 2. Essential Complexity (Pure Domain Core)

All pure domain logic lives under **`web/src/engraver/core/`** with **zero DOM APIs, zero `window`/`document` globals, zero Verovio imports, and zero I/O**, importing `Rational` strictly from the Shared Kernel **`web/src/contracts/rational.ts`**. Every module executes natively in Node Vitest in milliseconds and stays `<= 500 LOC`.

```text
web/src/engraver/
  core/                             # PURE DOMAIN CORE (0 DOM, 0 WASM, 0 Verovio, <= 500 LOC/file)
    errors.ts                       # EngraverError, MeiDocument, RawEvent/Measure/Staff/System/PageGeometry
    clef.ts                         # NEW: ClefSpec value object (5 ClefKinds -> MEI clef.* attributes)
    duration.ts                     # UPGRADED: DurationSpec (plain + @dots="1"|"2" before <tuplet>, isFlagged)
    keySignature.ts                 # KeySignatureSpec value object (fifths -7..+7 -> defaultAlter & MEI keysig)
    metricContext.ts                # UPGRADED: MetricContext (multi-voice <mRest> guard: voiceCount === 1)
    accidentals.ts                  # UPGRADED: BarAccidentalState (cross-layer chronological + resetKeySignature)
    beaming.ts                      # UPGRADED: MetricBeamPolicy (dotted-8th + 16th flagged beaming, 0 tuplet beams)
    spanIndex.ts                    # NEW: SpanIndex value object (origin-measure spans + tiedContinuationIds + XML)
    meiSerializer.ts                # UPGRADED: Multistaff MEI 5.0 serializer (bracket/brace, 5 clefs, 2 layers, lyrics, spans, <mNum>)
    renderConfig.ts                 # UPGRADED: RenderConfig (continuous vs paginated, condense:none, mnumInterval:1, svgAdditionalAttribute)
    hitMapNormalizer.ts             # UPGRADED: Multistaff RawPageGeometry -> RenderedScore builder (staves, systems, staffNByStaffId)
    validate.ts                     # UPGRADED: Specification<T> classes (EngraverInputSpec, HitMapCoverageSpec) + helper exports
    session.ts                      # EngravingSession Aggregate Root (lifecycle reducer + layout-mode config cache)
    ports.ts                        # Domain-owned DIP ports (all <= 4 methods, ISP)
  adapters/                         # ACCIDENTAL COMPLEXITY (Verovio 4.5.1 WASM + Browser SVG DOM)
    verovioLoader.ts                # Local non-Humdrum Verovio 4.5.1 WASM loader (0 CDN requests)
    verovioToolkitAdapter.ts        # Thin 4-method VerovioToolkitPort adapter
    svgDomGeometryExtractor.ts      # UPGRADED: Page-CTM-cached & per-(system,staffN)-cached single-pass SVG extractor
  verovioEngraver.ts                # Public EngraverPort facade + createVerovioEngraver() factory
  index.ts                          # Public barrel exporting facade & pure core types
  __tests__/                        # Vitest unit/contract tests + Gate #1 Playwright Chromium suite
web/public/vendor/verovio/          # Pinned local verovio@4.5.1 non-Humdrum WASM (<= 2.0 MB gz, 0 CDN)
```

### 2.1 Core Algorithm Specifications

#### A. `ClefSpec` (`core/clef.ts`)
- Immutable value object constructed via `ClefSpec.fromKind(clef: ClefKind)`:
  - `"treble"` → `{ shape: "G", line: 2, dis: null, disPlace: null }`
  - `"treble-8vb"` → `{ shape: "G", line: 2, dis: 8, disPlace: "below" }`
  - `"alto"` → `{ shape: "C", line: 3, dis: null, disPlace: null }`
  - `"tenor"` → `{ shape: "C", line: 4, dis: null, disPlace: null }`
  - `"bass"` → `{ shape: "F", line: 4, dis: null, disPlace: null }`
- Rejects any unknown clef string with `EngraverError("ErrInvalidScoreInput")`.
- Method `toMeiAttrs(): string` emits exact MEI 5.0 attributes (`clef.shape="..." clef.line="..."` + optional ` clef.dis="8" clef.dis.place="below"`).

#### B. `DurationSpec` (`core/duration.ts`)
- Immutable value object `{ dur: MeiDur; dots: 0 | 1 | 2; tuplet: TupletRatio | null }` constructed via `DurationSpec.fromRational(duration: Rational)`:
  1. **Plain dyadic** (`duration.num === 1 && duration.den ∈ {1, 2, 4, 8, 16, 32}`): `dur = String(den)`, `dots = 0`, `tuplet = null`.
  2. **Single-dotted dyadic** (`duration.num === 3 && duration.den ∈ {2, 4, 8, 16, 32, 64}`): base denominator `baseDen = duration.den / 2` (`1..32`), `dur = String(baseDen)`, `dots = 1`, `tuplet = null`.
  3. **Double-dotted dyadic** (`duration.num === 7 && duration.den ∈ {4, 8, 16, 32, 64, 128}`): base denominator `baseDen = duration.den / 4` (`1..32`), `dur = String(baseDen)`, `dots = 2`, `tuplet = null`.
  4. **Non-dyadic fallback:** smallest dyadic base $b = 1 / 2^k \ge \text{duration}$ ($k \in [0..5]$), exact reduced `Rational.of(duration.den, duration.num * chosenDen)` → `tuplet = { num, numbase }`.
- Behavioral methods:
  - `isTuplet(): boolean` (`this.tuplet !== null`).
  - `isFlagged(): boolean` (`this.tuplet === null && (this.dur === "8" || this.dur === "16" || this.dur === "32")`).
  - `toMeiAttrs(): string` (`dur="${this.dur}"${this.dots > 0 ? ` dots="${this.dots}"` : ""}`).
  - `wrapXml(innerXml: string): string` (wraps in `<tuplet ...>` iff `isTuplet()`).

#### C. `MetricBeamPolicy` (`core/beaming.ts`)
- Retains exact meter bucket strategy (`4/4 -> 1/2`, `6/8|9/8|12/8 -> 3/8`, `N/4 -> 1/4`, else `1/beatType`).
- Upgrades beamability predicate to support dotted flagged notes (`3/16 + 1/16`, `3/32 + 1/32`) while rejecting dotted quarters (`3/8`), quarters/longer, rests, and tuplets:
  ```ts
  const durSpec = DurationSpec.fromRational(dur);
  const isBeamable =
    ev.kind === "note" &&
    durSpec.isFlagged() &&
    dur.lt(Rational.QUARTER) &&
    metricEnd.compare(bucketEnd) <= 0;
  ```
- Guarantees `<beam>` never wraps `<tuplet>`, never crosses a metric bucket boundary, and never includes a rest or `dur >= 1/4`.

#### D. Cross-Layer `BarAccidentalState` (`core/accidentals.ts`)
- Preserves immutable single-note `resolveNote(pitch)` and `advanceBar()`, adding:
  - `resetKeySignature(nextKeySig: KeySignatureSpec): BarAccidentalState` for mid-score key-signature changes.
  - `resolveMeasureVoices(voices: readonly VoiceDTO[]): { resolvedByEventId: ReadonlyMap<string, ResolvedAccidental>; nextState: BarAccidentalState }`:
    1. For each voice (`layerIdx = 0..voices.length - 1`), walk `voice.events` computing exact rational `onset` (`Rational.ZERO` + cumulative `Rational.fromFraction(ev.duration)`), collecting `{ onset, layerIdx, seqIdx, event }` for every `ev.kind === "note"`.
    2. Sort entries deterministically by `(onset.compare(b.onset) || a.layerIdx - b.layerIdx || a.seqIdx - b.seqIdx)`.
    3. Fold `state = resolved.nextState` across sorted entries, recording `resolvedByEventId.set(entry.event.eventId, resolved)`.
    4. Return `{ resolvedByEventId, nextState }`.

#### E. `SpanIndex` (`core/spanIndex.ts`)
- Immutable value object built via `SpanIndex.fromScore(score, eventLocationById, staffNByStaffId)`:
  - Validates every `span.staffId` exists in `staffNByStaffId`, every `span.startEventId` exists in `eventLocationById`, and every range span (`tie`, `slur`, `hairpin`) has a valid `span.endEventId`.
  - Groups `SpanDTO`s into `spansByOriginMeasureId: ReadonlyMap<string, readonly SpanDTO[]>` keyed by `eventLocationById.get(span.startEventId)!.measureId` (enforcing `EI-7` origin-measure invariant).
  - Builds `tiedContinuationIds: ReadonlySet<string>` from all `tie` spans' `endEventId`s.
- Behavioral methods:
  - `isTiedContinuation(eventId: string): boolean`
  - `spansStartingInMeasure(measureId: string): readonly SpanDTO[]`
  - `serializeMeasureSpansXml(measureId: string, staffNByStaffId: ReadonlyMap<string, number>, indent: string): readonly string[]`:
    - `tie` → `<tie xml:id="{id}" staff="{staffN}" startid="#{start}" endid="#{end}"/>`
    - `slur` → `<slur xml:id="{id}" staff="{staffN}" startid="#{start}" endid="#{end}"/>`
    - `dynamic` → `<dynam xml:id="{id}" staff="{staffN}" startid="#{start}">{level}</dynam>`
    - `hairpin` → `<hairpin xml:id="{id}" staff="{staffN}" form="{dir === 'cresc' ? 'cres' : 'dim'}" startid="#{start}" endid="#{end}"/>`

#### F. Multistaff `MeiSerializer` (`core/meiSerializer.ts`)
- Validates input via `new EngraverInputSpec().failureReasons(score)`.
- Builds deterministic staff catalog: `staffEntries[]` (`{ part, staff, staffN }`) and `staffNByStaffId` (`1..S`), plus `eventLocationById` and `SpanIndex`.
- Emits `<scoreDef keysig="..." meter.count="..." meter.unit="...">` with structured `<staffGrp>`:
  - Contiguous vocal parts (`soprano|alto|tenor|bass`) inside `<staffGrp symbol="bracket" bar.thru="false">`, each `<staffDef n="{staffN}" lines="5" {clefSpec.toMeiAttrs()}><label>{name}</label><labelAbbr>{shortName}</labelAbbr></staffDef>`.
  - Piano part (`piano`, 2 staves) inside `<staffGrp symbol="brace" bar.thru="true"><label>{name}</label><labelAbbr>{shortName}</labelAbbr>` followed by its 2 `<staffDef>` children.
  - Melody / standalone part as direct `<staffDef>`.
- Maintains per-staff `accStates: BarAccidentalState[]` (`length === S`), `activeTs`, and `activeKeySpec`.
- For each measure index `i`:
  - If `i > 0` and `meta.timeSignature` or `meta.keySignature` is present, emits an inline `<scoreDef .../>` inside `<section>` before `<measure>`, and if `meta.keySignature` changed, calls `accStates[s] = accStates[s].resetKeySignature(nextKey)` for every staff `s`.
  - Opens `<measure xml:id="{measureId}" n="{barNum}"{metconAttr}>`.
  - If `!metricCtx.isPickup()`, emits `<mNum>{barNum}</mNum>`.
  - For each staff `s` (`staffN = s + 1`):
    - Calls `accStates[s].resolveMeasureVoices(measure.voices)` to get cross-layer `resolvedByEventId` and advances `accStates[s] = nextState.advanceBar()`.
    - Emits `<staff n="{staffN}">`, then for each voice `v` (`layerN = v + 1`):
      - `stemDir = measure.voices.length === 2 ? (layerN === 1 ? "up" : "down") : null`.
      - If `metricCtx.isWholeBarMRest(voice.events, measure.voices.length)` → `<mRest xml:id="{eventId}"/>`.
      - Else partitions via `beamPolicy.partitionVoiceEvents(voice.events, metricCtx)` and emits `<beam>` / `<note>` / `<rest>`, including `<verse n="{verse}"><syl ...>` on non-`tiedContinuation` notes sorted by `verse` ascending.
  - After all `<staff>` blocks inside `<measure>`, appends `spanIndex.serializeMeasureSpansXml(meta.measureId, staffNByStaffId, "              ")`.

#### G. Multistaff `HitMapNormalizer` & `HitMapCoverageSpec` (`core/hitMapNormalizer.ts`, `core/validate.ts`)
- Builds `staffMetaByStaffN` (`partId`, `staffId`, `staffN`), `voiceIdByEventId`, `measureNumberByMeasureId`, and `staffNByStaffId` directly from `ScoreDTO` (so the DOM adapter never needs to understand `ScoreDTO` internals!).
- Merges `RawPageGeometry[]` into immutable `RenderedScore` (`pages`, `events`, `measures`, `staves`, `systems`, `staffNByStaffId`, `renderDurationMs`), rejecting duplicate `eventId`s, duplicate `measureId`s, or unknown `staffN`.
- Runs `new HitMapCoverageSpec().failureReasons({ score, rendered })` enforcing `EI-1`:
  1. `100%` `eventId` coverage with exact `partId`, `staffId`, `voiceId`, `measureId`, `staffN`, `layerN`, finite positive `bbox`, finite `anchorX`, finite `noteheadCenterY`, `staffTop < staffBottom`.
  2. Strictly monotonic `anchorX` within every `(measureId, staffId, voiceId)`.
  3. `100%` `measureId` coverage with `contentStartX <= contentEndX`, `staffTop < staffBottom`, finite positive `mNumBBox` whenever `mNumBBox !== null` (and non-null `mNumBBox` on every non-pickup bar).
  4. `systems.length >= 1` with contiguous `0..K-1` `systemIndex`es; `staves.length === systems.length * totalStaffCount`; `staffNByStaffId.size === totalStaffCount`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All WASM and browser SVG DOM concerns remain isolated strictly inside **`web/src/engraver/adapters/`** and **`web/public/vendor/verovio/`**:

### 3.1 Local Non-Humdrum `verovio@4.5.1` WASM Asset (`web/public/vendor/verovio/`)
- Already vendored and version-locked at `verovio@4.5.1` (non-Humdrum WASM build, LGPL-3.0-only, gzipped size `<= 2.0 MB`, `0` CDN URLs).
- `VerovioWasmLoader` (`adapters/verovioLoader.ts`) and `VerovioWasmToolkitAdapter` (`adapters/verovioToolkitAdapter.ts`) require zero structural changes; `VerovioWasmToolkitAdapter.setOptions` passes the upgraded `VerovioRenderOptions` object cleanly to Verovio 4.5.1.

### 3.2 Verovio 4.5.1 Layout & CSS Spotlight Configuration (`RenderConfig`)
`RenderConfig.fromOptions(options: EngraverOptions)` validates `pageWidthPx > 0`, `scale ∈ [15..100]` (default `40`), and `layoutMode ∈ {"continuous", "paginated"}` (default `"continuous"`):
- `scale`: `this.scale`
- `pageWidth`: `Math.round((this.pageWidthPx * 100) / this.scale)`
- `pageHeight`: `this.layoutMode === "continuous" ? 60000 : Math.round((1200 * 100) / this.scale)`
- `adjustPageHeight`: `this.layoutMode === "continuous"` (`true` in continuous vertical-system flow; `false` in paginated Print/PDF)
- `breaks`: `"auto"` (NEVER `"none"`)
- `condense`: `"none"` (mandatory: guarantees every staff renders on every system)
- `mnumInterval`: `1` (paired with explicit `<mNum>` in MEI 5.0)
- `svgAdditionalAttribute`: `["staff@n", "layer@n", "measure@n", "tie@staff", "slur@staff", "dynam@staff", "hairpin@staff"]` (verified empirically in `verovio@4.5.1` to emit `data-n="..."` on `g.staff`/`g.layer`/`g.measure` and `data-staff="..."` on `g.tie`/`g.slur`/`g.dynam`/`g.hairpin`, enabling `0ms` CSS Spotlight dimming in `editor-ui`)
- `svgViewBox: true`, `mmOutput: false`, `header: "none"`, `footer: "none"`, margins `40`, `svgHtml5: false`, `svgBoundingBoxes: false`.

### 3.3 Page-CTM-Cached & Per-Staff-Cached `SvgDomGeometryExtractor` (`adapters/svgDomGeometryExtractor.ts`)
Epic 1 called `rootSvg.getScreenCTM()` and `el.getScreenCTM()` on every element and re-scanned 5 staff-line `<path>` elements on every measure (`O(M * S * 6)` CTM calls), which would threaten the `< 80ms` p95 budget on 6-staff SATB+Piano. Epic 2 optimizes `SvgDomGeometryExtractor` while preserving exact mathematical unity with root `<svg viewBox>`:

1. **Page-Level CTM Cache (1 inverse per page):**
   - Compute `const rootCtmInv = rootSvg.getScreenCTM()!.inverse()` **once per page**.
   - Locate `const pageMarginEl = rootSvg.querySelector("g.page-margin")`. If present, compute `const pageMarginToRoot = rootCtmInv.multiply(pageMarginEl.getScreenCTM()!)` **once per page**.
   - Helper `projectElement(el, rootCtmInv, pageMarginEl, pageMarginToRoot)`:
     - When `pageMarginToRoot` exists and neither `el` nor any ancestor up to `pageMarginEl` carries a `transform` attribute, project `el.getBBox()` directly through `pageMarginToRoot` (**zero** per-element `getScreenCTM()` calls!).
     - Otherwise fall back seamlessly to `rootCtmInv.multiply(el.getScreenCTM()!)` so nested transformed elements or test mocks always project with exact precision.
2. **Per-`(systemIndex, staffN)` Staff-Line Cache (1 scan per staff per system):**
   - Maintain `systemStaffBounds = new Map<number, { staffTop: number; staffBottom: number; leftX: number; rightX: number }>()` per `g.system`.
   - For each `g.measure` inside `g.system`, iterate its direct `g.staff` elements (reading `staffN = Number(staffEl.getAttribute("data-n"))`, falling back to 1-based DOM order if absent in synthetic unit-test SVGs):
     - On first sighting of `staffN` in this system, extract exact `{ staffTop, staffBottom }` from the 5 horizontal staff-line `<path>` children (projected `width > 0.5 * staffRect.width && height <= 0.15 * staffRect.height`, fallback `staffRect.y..y+h`), and initialize `leftX = measureRect.x`, `rightX = measureRect.x + measureRect.width`.
     - On subsequent measures in the same system, reuse cached `{ staffTop, staffBottom }` and expand `leftX = min(leftX, measureRect.x)`, `rightX = max(rightX, measureRect.x + measureRect.width)`.
   - After finishing all measures in the system, emit one `RawStaffGeometry` per `staffN` (sorted ascending) and one `RawSystemGeometry` (`bbox` of `g.system`, `firstMeasureId`, `lastMeasureId`).
3. **Single-Pass Event & Measure Geometry Extraction:**
   - Measure-level `staffTop` = `min(staffBounds.staffTop)` across staves in that system; `staffBottom` = `max(staffBounds.staffBottom)`.
   - `mNumBBox`: query `measureEl.querySelector("g.mNum")`; if found, project to root `viewBox`, else `null`.
   - `contentEndX`: max center-X of `measureEl.querySelectorAll("g.barLine")` (fallback `measureRect.x + measureRect.width`).
   - Inside each `g.staff` → each `g.layer` (`layerN = Number(layerEl.getAttribute("data-n")) === 2 ? 2 : 1`), query `[id].note, [id].rest, [id].mRest`:
     - Project `bbox` of `evEl`.
     - For `.note`, locate `.notehead` child and project `nhRect`: `anchorX = nhRect.x + nhRect.width / 2` and `noteheadCenterY = nhRect.y + nhRect.height / 2` (exact anchor for `AC-12` amber tessitura halos & voice-leading hairlines, unaffected by stems, flags, or accidentals).
     - For `.rest` / `.mRest`, `anchorX = bbox.x + bbox.width / 2` and `noteheadCenterY = bbox.y + bbox.height / 2`.
     - Track `minEventX` across all events in the measure to set `contentStartX = Number.isFinite(minEventX) ? minEventX : measureRect.x`.
4. **Zero-Leak Host Management:**
   - Persistent offscreen `<div data-jiwa-engraver-host="true">` with `visibility: hidden` (never `display: none`), cleared via `host.replaceChildren()` in `finally`, and detached completely on `dispose()`.

---

## 4. SOLID Interface Contracts & API Schemas

All interfaces strictly obey **ISP (`<= 4` methods per interface)** and **DIP (`web/src/engraver/core/ports.ts` owns internal ports; adapters depend inward)**.

### 4.1 Frozen Public Port (`web/src/contracts/engraver.ts` — Read-Only, 3 Methods)

Implemented verbatim by `VerovioEngraver` from `04a-trd-i-c4.md` §6.4:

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

// 4 methods — Minimal Verovio toolkit execution port (strict ISP <= 4)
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

### 4.3 Raw Geometry & Error Schemas (`web/src/engraver/core/errors.ts`)

```ts
export type EngraverErrorCode =
  | "ErrEngraverNotReady"
  | "ErrEngraverDisposed"
  | "ErrVerovioInit"
  | "ErrInvalidScoreInput"
  | "ErrVerovioRender"
  | "ErrHitMapIncomplete";

export interface MeiDocument {
  readonly xml: string;
  readonly measureCount: number;
  readonly staffCount: number;
  readonly eventCount: number;
  readonly spanCount: number;
}

export interface RawEventGeometry {
  readonly eventId: string;
  readonly measureId: string;
  readonly staffN: number;
  readonly layerN: 1 | 2;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly anchorX: number;
  readonly noteheadCenterY: number;
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface RawMeasureGeometry {
  readonly measureId: string;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentStartX: number;
  readonly contentEndX: number;
  readonly mNumBBox: Rect | null;
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface RawStaffGeometry {
  readonly staffN: number;
  readonly systemIndex: number;
  readonly staffTop: number;
  readonly staffBottom: number;
  readonly leftX: number;
  readonly rightX: number;
}

export interface RawSystemGeometry {
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly firstMeasureId: string;
  readonly lastMeasureId: string;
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
  readonly staves: readonly RawStaffGeometry[];
  readonly systems: readonly RawSystemGeometry[];
}
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `engraver` |
| :--- | :--- |
| **II. Dependencies** | Version-locked local `verovio@4.5.1` non-Humdrum WASM under `web/public/vendor/verovio/` (`<= 2.0 MB` gz, `0` CDN URLs); Shared Kernel `Rational` imported exclusively from `web/src/contracts/rational.ts` (`docs/ontology.cue`). |
| **III. Config** | `assetBaseUrl`, `pageWidthPx`, `scale`, and `layoutMode` (`"continuous" \| "paginated"`) inject cleanly through `createVerovioEngraver(deps)` and `EngraverOptions` — zero hardcoded viewport assumptions or hostnames. |
| **IV. Backing Services** | Zero external network or font services; music glyphs embed directly in Verovio's SVG `<defs>`. |
| **VI. Stateless Processes** | Every serializer, beaming, accidental, span-indexing, normalization, and specification module under `web/src/engraver/core/` is 100% pure and stateless; only the warm Verovio toolkit and last `RenderConfig` live inside `EngravingSession`. |
| **IX. Disposability** | `init()` coalesces concurrent calls and recovers cleanly from `InitFailed`; `dispose()` synchronously frees the Verovio WASM toolkit and removes the hidden DOM measurement host with `0` leaks across repeated init/render/dispose cycles. |
| **XI. Logs & Diagnostics** | Zero stray `console.log` in production code; every `RenderedScore` reports `renderDurationMs` (`performance.now()` delta) and every error surfaces structured `EngraverError{code, message, details}`. |
| **12-Factor Agent Guardrails** | Exclusive write scope (`web/src/engraver/**`, `web/public/vendor/verovio/**`); byte-deterministic MEI 5.0 output for golden snapshot regression; zero custom Western glyph layout (`AGENTS.md` §1.3); zero Epic 3/4 stubs (`AC-20`). |

### Stage 5 Code Review Rejection Gates (Enforced by `tech-lead-domain`)
Any `swe-agent` submission (`06-software.md`) will be **rejected** (`review_status: changes_requested`) if:
1. Any file in `web/src/engraver/core/**` imports `adapters/`, `verovio`, sibling domains, or references DOM APIs (`window`, `document`, `DOMPoint`, `getBBox`, `getScreenCTM`), or exceeds `500 LOC`.
2. `Rational` is duplicated inside `web/src/engraver/**` instead of importing from Shared Kernel `web/src/contracts/rational.ts`, or `bizwf ontology check` fails.
3. Any core domain class (`ClefSpec`, `DurationSpec`, `KeySignatureSpec`, `MetricContext`, `SpanIndex`, `BarAccidentalState`, `RenderConfig`, `EngravingSession`, `EngraverInputSpec`, `HitMapCoverageSpec`) is reduced to an anemic `0`-method data struct, or adapters mutate `EngravingSession` fields directly bypassing Aggregate Root methods.
4. Any interface in `core/ports.ts` exceeds `4` methods (ISP violation) or `web/src/contracts/**` is modified by `engraver`.
5. `RenderConfig` uses `breaks: "none"` (horizontal ribbon bug) or omits `condense: "none"` / `svgAdditionalAttribute`, or `MeiSerializer` emits `<mRest>` on a 2-voice staff, `<tuplet>` on a dotted note (`3/8`), `<hairpin form="cresc">` instead of `form="cres"`, lyrics on a `tiedContinuation` note, or omits `<mNum>` on numbered bars.
6. Gate #1 (`gate1-multistaff-verovio.spec.ts`) fails `< 80ms` p95 (8-bar SATB+Piano), `< 180ms` p95 (32-bar SATB), `100%` hit-map coverage, `staves.length === systems.length * staffCount`, `0` Verovio console warnings, or `0` leaked DOM hosts.

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain concept carries its own invariants and methods — **zero anemic `0`-method data structs** in `web/src/engraver/core/`:

- **Aggregate Root (`EngravingSession` — `core/session.ts`):** Owns `EngraverLifecycleState` (`Uninitialized | Initializing | InitFailed | Ready | Rendering | Disposed`), warm `VerovioToolkitPort`, in-flight `Promise<void>`, and `cachedConfig` `(pageWidthPx, scale, layoutMode)`. Exposes transactional transition methods (`beginInit`, `markReady`, `markInitFailed`, `beginRender`, `shouldUpdateOptions`, `completeRender`, `abortRender`, `dispose`) guaranteeing idempotent init coalescing, option-change caching across layout modes, unpoisoned rollback, and terminal disposal.
- **Value Objects (Immutable with Domain Behavior):**
  - `ClefSpec` (`core/clef.ts`): Validates the 5 Epic 2 clefs (`treble`, `treble-8vb`, `alto`, `tenor`, `bass`) and renders canonical MEI 5.0 clef attributes (`toMeiAttrs()`).
  - `DurationSpec` (`core/duration.ts`): Resolves plain, single-dotted (`@dots="1"`), double-dotted (`@dots="2"`), and exact non-dyadic `<tuplet>` durations with `fromRational`, `isTuplet`, `isFlagged`, `toMeiAttrs`, and `wrapXml`.
  - `SpanIndex` (`core/spanIndex.ts`): Indexes score-level ties, slurs, dynamics, and hairpins by origin measure, tracks `tiedContinuationIds`, and renders MEI 5.0 span XML (`isTiedContinuation`, `spansStartingInMeasure`, `serializeMeasureSpansXml`).
  - `MetricContext` (`core/metricContext.ts`): Computes `barDuration()`, `effectiveCapacity()`, `metricOrigin()`, `isPickup()`, `displayBarNumber(index)`, and multi-voice-safe `isWholeBarMRest(events, voiceCount)`.
  - `KeySignatureSpec` (`core/keySignature.ts`): Encapsulates `fifths ∈ [-7..+7]` with `defaultAlter(step)` and `toMeiKeySig()`.
  - `RenderConfig` (`core/renderConfig.ts`): Validates `(pageWidthPx, scale, layoutMode)`, builds deterministic `VerovioRenderOptions` (`toVerovioOptions()`), and provides value equality (`equals(other)`) for option caching.
  - Shared Kernel `Rational` (imported read-only from `web/src/contracts/rational.ts`): GCD-normalized exact integer rational arithmetic.
- **Pure State Machine / Reducer (`BarAccidentalState` — `core/accidentals.ts`):** Immutable per-staff accidental reducer with `initial(keySig)`, `resolveNote(pitch)`, `resolveMeasureVoices(voices)` (chronological 2-layer resolution), `advanceBar()`, and `resetKeySignature(nextKey)`.
- **Strategy (`BeamBucketPolicy` / `MetricBeamPolicy` — `core/beaming.ts`):** Encapsulates meter-family beaming buckets and dotted-aware flagged-note grouping behind a 2-method strategy injected into `MeiSerializer`.
- **Specification (`Specification<T>` — `core/validate.ts`):**
  - `EngraverInputSpec`: validates v2.0 multistaff/multi-voice `ScoreDTO` structure, capacities, `A0..C8` pitch bounds, clefs, unique IDs, and span endpoints before serialization.
  - `HitMapCoverageSpec`: verifies `100%` `eventId` / `measureId` / `(systemIndex, staffId)` / `systemIndex` coverage, finite positive `bbox` & `noteheadCenterY`, non-null numbered `mNumBBox`, and strictly monotonic `anchorX` per `(measure, staff, voice)`.
- **Factory & Ports/Adapters (`createVerovioEngraver` / `VerovioEngraver` — `verovioEngraver.ts`):** Composes `EngravingSession`, `MeiSerializer`, `MetricBeamPolicy`, `HitMapNormalizer`, `VerovioWasmLoader`, and `SvgDomGeometryExtractor` via constructor-injected DIP ports for 100% deterministic Node unit testing and real Chromium Verovio WASM execution.

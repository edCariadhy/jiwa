# 05b. Implementation Task DAG — `engraver` (`satb-choir`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Domain:** `engraver`  
> **Exclusive Write Scope:** `web/src/engraver/**`, `web/public/vendor/verovio/**`  
> **Read-Only Contract Dependency:** `web/src/contracts/score.ts`, `web/src/contracts/engraver.ts`, `web/src/contracts/rational.ts` (bootstrapped verbatim from `04a-trd-i-c4.md` §6.4 — **never modify** from `engraver` and **never duplicate** Shared Kernel `Rational`)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md)

---

## Task Execution Order & Dependency DAG

Execution order: `E1 -> E2 -> E3 -> E4 -> E5 -> E6 (Gate #1) -> E7`.  
Tasks `E1`–`E3` evolve the pure domain core (`web/src/engraver/core/**`, zero DOM/WASM) and verify immediately in Node Vitest. Task `E4` upgrades the browser SVG DOM extractor with page-level CTM caching and per-`(systemIndex, staffN)` staff-line caching. Task `E5` wires the public `EngraverPort` facade and multistaff contract tests. Task `E6` executes mandatory **Pre-Implementation Falsification Gate #1** in offline Headless Chromium. Task `E7` runs the ontology, architecture boundary, `<= 500 LOC`, ISP `<= 4`, strict `tsc --noEmit`, and full `engraver` regression suite.

---

### `E1` — Pure Core Value Objects Upgrade (`ClefSpec`, Dotted-First `DurationSpec`, Multi-Voice `MetricContext`, `SpanIndex`, `RenderConfig`, `Raw*Geometry`)

- **deps:** `[]` *(requires read-only v2.0 contracts in `web/src/contracts/{score,engraver,rational}.ts`)*
- **blast_radius:**
  - `web/src/engraver/core/errors.ts`
  - `web/src/engraver/core/clef.ts`
  - `web/src/engraver/core/duration.ts`
  - `web/src/engraver/core/metricContext.ts`
  - `web/src/engraver/core/spanIndex.ts`
  - `web/src/engraver/core/renderConfig.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `ClefSpec.fromKind()` maps all 5 clefs (`treble`, `treble-8vb` with `clef.dis="8" clef.dis.place="below"`, `alto`, `tenor`, `bass`) cleanly and rejects unknown clefs with `EngraverError("ErrInvalidScoreInput")`.
  - `DurationSpec.fromRational()` resolves plain dyadic (`1/1..1/32`), single-dotted (`3/2, 3/4, 3/8, 3/16, 3/32, 3/64` → `@dots="1"`), and double-dotted (`7/4, 7/8, 7/16, 7/32, 7/64` → `@dots="2"`) **before** falling back to `<tuplet>` for non-dyadic rationals (`1/10`, `3/10`, `4/5` preserved identically); `3/8` emits `dur="4" dots="1"` and never `<tuplet>` (`AC-4`); `isFlagged()` returns `true` for `dur ∈ {"8","16","32"}` when non-tuplet.
  - `MetricContext.isWholeBarMRest(events, voiceCount)` returns `false` whenever `voiceCount > 1` (multi-layer `<mRest>` guard `EI-2`), while preserving all Epic 1 pickup and single-voice `<mRest>` cases.
  - `SpanIndex` groups `tie`/`slur`/`dynamic`/`hairpin` strictly by origin `measureId` of `startEventId`, tracks `tiedContinuationIds`, emits MEI 5.0 `form="cres"` / `form="dim"` on hairpins, and throws `ErrInvalidScoreInput` on dangling span references.
  - `RenderConfig` supports `layoutMode: "continuous" | "paginated"` (`continuous`: `breaks: "auto"`, `pageHeight: 60000`, `adjustPageHeight: true`; `paginated`: `adjustPageHeight: false`), always includes `condense: "none"`, `mnumInterval: 1`, and `svgAdditionalAttribute: ["staff@n", "layer@n", "measure@n", "tie@staff", "slur@staff", "dynam@staff", "hairpin@staff"]`, and `equals()` compares `(pageWidthPx, scale, layoutMode)`.
  - `core/errors.ts` defines `RawEventGeometry` (with `staffN`, `layerN`, `noteheadCenterY`), `RawMeasureGeometry` (with `contentStartX`, `mNumBBox`), `RawStaffGeometry`, `RawSystemGeometry`, and updated `RawPageGeometry` / `MeiDocument`.

---

### `E2` — Cross-Layer `BarAccidentalState` Reducer & Dotted-Aware `MetricBeamPolicy` Strategy

- **deps:** `["E1"]`
- **blast_radius:**
  - `web/src/engraver/core/accidentals.ts`
  - `web/src/engraver/core/beaming.ts`
  - `web/src/engraver/__tests__/accidentals.test.ts`
  - `web/src/engraver/__tests__/beaming.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/accidentals.test.ts src/engraver/__tests__/beaming.test.ts
  ```
- **done_when:**
  - `BarAccidentalState.resolveMeasureVoices(voices)` resolves pitched notes across 2 layers in exact rational chronological order `(onset asc, layerN asc)` so Layer 2 observes accidentals introduced earlier in the bar by Layer 1 (and suppresses redundant same-bar accidentals cleanly while keeping `accid.ges`).
  - `BarAccidentalState.resetKeySignature(nextKey)` resets `barAlters` and clears stale `cautionarySlots` on mid-score key-signature changes; all Epic 1 `AC-6` accidental and cautionary vectors remain green.
  - `MetricBeamPolicy` beams dotted-8th (`3/16`) + 16th (`1/16`) cleanly inside `1/4` and `1/2` buckets, never beams dotted-quarter (`3/8`, base `dur="4"`), never wraps `<tuplet>` in `<beam>`, and preserves all Epic 1 meter-family beaming vectors (`4/4`, `3/4` pickup, `6/8`, `7/8`, `5/10`, `8/10`).

---

### `E3` — Multistaff MEI 5.0 `MeiSerializer`, `Specification<T>` Validation (`EngraverInputSpec` / `HitMapCoverageSpec`), Multistaff `HitMapNormalizer` & DIP Ports

- **deps:** `["E2"]`
- **blast_radius:**
  - `web/src/engraver/core/ports.ts`
  - `web/src/engraver/core/validate.ts`
  - `web/src/engraver/core/meiSerializer.ts`
  - `web/src/engraver/core/hitMapNormalizer.ts`
  - `web/src/engraver/core/session.ts`
  - `web/src/engraver/__tests__/meiSerializer.test.ts`
  - `web/src/engraver/__tests__/sessionAndSpecs.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/meiSerializer.test.ts src/engraver/__tests__/sessionAndSpecs.test.ts
  ```
- **done_when:**
  - `core/ports.ts` adds 2-method `Specification<T>` (`isSatisfiedBy`, `failureReasons`) and every interface in `core/ports.ts` has `<= 4` methods (ISP).
  - `MeiSerializer` serializes canonical v2.0 multistaff scores (`Abide With Me` 8-bar SATB, SATB + Piano 6-staff with 2-layer RH, `Single Melody`, and `5/10` non-dyadic):
    - Choir wrapped in `<staffGrp symbol="bracket" bar.thru="false">` with `<label>`/`<labelAbbr>`; Piano wrapped in `<staffGrp symbol="brace" bar.thru="true">`.
    - All 5 clefs emitted accurately; 2-voice staves emit `stem.dir="up"` on Layer 1, `stem.dir="down"` on Layer 2, and explicit `<rest>` (never `<mRest>`).
    - Non-pickup measures emit `<mNum>{barNum}</mNum>`; mid-score meter/key changes emit `<scoreDef .../>` and reset per-staff `BarAccidentalState`.
    - `<tie>`, `<slur>`, `<dynam>`, `<hairpin form="cres|dim">` emit strictly inside the origin `<measure>` of `startEventId` with `staff="{staffN}"` (`AC-4`).
    - `<verse n="{v}"><syl ...>` emits with `single|begin|middle|end` attributes and skips every `tiedContinuationId` (verified on *Abide With Me* Tenor Bar 4 Beat 3, `AC-1`).
  - `EngraverInputSpec` validates v2.0 multistaff alignment, `A0..C8` pitch bounds (`MIDI 21..108`), valid clefs, 1–2 voices/measure matching `effectiveCapacity`, unique IDs, and span endpoints.
  - `buildRenderedScore` + `HitMapCoverageSpec` populate and enforce `100%` `EventHitBox` (`partId`, `staffId`, `voiceId`, `staffN`, `layerN`, `noteheadCenterY`), `MeasureHitBox` (`measureNumber`, `contentStartX`, `mNumBBox`), `StaffHitBox[]` (`staves.length === systems.length * totalStaffCount`), `SystemHitBox[]`, `staffNByStaffId`, and per-voice monotonic `anchorX`.
  - `EngravingSession` tests verify layout-mode toggle (`continuous` ↔ `paginated`) invalidates `cachedConfig`, while identical options keep `shouldUpdateOptions === false`.

---

### `E4` — Page-CTM-Cached & Per-Staff-Cached `SvgDomGeometryExtractor` Adapter

- **deps:** `["E3"]`
- **blast_radius:**
  - `web/src/engraver/adapters/svgDomGeometryExtractor.ts`
  - `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/svgGeometryExtractor.test.ts
  ```
- **done_when:**
  - Computes `rootSvg.getScreenCTM()!.inverse()` and `pageMarginToRoot` **once per page** (falling back cleanly to per-element `getScreenCTM()` only when an element or ancestor inside `g.page-margin` carries a `transform` attribute).
  - Caches `{ staffTop, staffBottom }` **once per `(systemIndex, staffN)`** and accumulates `leftX..rightX` across all measures in each system to emit `RawStaffGeometry[]` and `RawSystemGeometry[]`.
  - Extracts `staffN` from `g.staff[data-n]`, `layerN` from `g.layer[data-n]`, `.notehead` center `(anchorX, noteheadCenterY)` excluding `.accid`, `mNumBBox` from `g.mNum` (`null` if absent), `contentStartX` (leftmost event X), `contentEndX` (rightmost `.barLine` center X), and system-wide measure `staffTop`/`staffBottom`.
  - Unit tests assert CTM call count stays `O(1)` per page on untransformed Verovio SVG DOMs, verify exact coordinate projection under non-identity `definition-scale` + `page-margin` transforms, verify multi-staff & 2-layer extraction, and verify `dispose()` detaches `[data-jiwa-engraver-host]`.

---

### `E5` — `VerovioEngraver` Facade, Public Exports & Multistaff Contract Tests

- **deps:** `["E4"]`
- **blast_radius:**
  - `web/src/engraver/verovioEngraver.ts`
  - `web/src/engraver/index.ts`
  - `web/src/engraver/__tests__/verovioEngraver.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/verovioEngraver.test.ts
  ```
- **done_when:**
  - `VerovioEngraver` implements frozen `EngraverPort` (`init`, `render`, `dispose`) verbatim and `index.ts` exports all Epic 2 core value objects (`ClefSpec`, `SpanIndex`, `EngraverInputSpec`, `HitMapCoverageSpec`, etc.) while keeping `Rational` re-exported from `web/src/contracts/rational.ts`.
  - Deterministic fake-port contract tests verify: concurrent `init()` coalescing, `setOptions` caching across identical `continuous` renders, `setOptions` re-application on `continuous -> paginated` switch, clean rollback to `Ready` on `ErrInvalidScoreInput` / `ErrHitMapIncomplete` without poisoning subsequent renders, and `ErrEngraverDisposed` after `dispose()`.

---

### `E6` — Pre-Implementation Falsification Gate #1 (Offline Headless Chromium Multistaff Continuous-Flow, Latency, Hit-Map & Regression Suite)

- **deps:** `["E5"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`
- **oracle:**
  ```bash
  gzip -9 -c web/public/vendor/verovio/verovio-wasm.wasm | wc -c | awk '{exit ($1 <= 2097152 ? 0 : 1)}' && cd web && npx playwright test src/engraver/__tests__/gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - Runs in offline Headless Chromium with **all non-localhost URLs aborted** (`0` external requests, `0` uncaught page errors, **`0` Verovio console warnings**).
  - **Fixture 1 (`Abide With Me` 8-bar SATB from `docs/epics/satb-choir/fixtures/abide-with-me-satb.fixture.json`, `AC-1`, `AC-4`):** All 4 parts (`treble`, `treble`, `treble-8vb`, `bass`), dotted half/quarter notes, Tenor Bar 4 tie (lyric skipped on Beat 3), slurs, `mf`/`f`/`mp` + `cresc.` hairpins, and Bar 7 `A♮4` render with `100%` hit-map coverage, non-null `mNumBBox` on all 8 bars, finite `noteheadCenterY`, and `data-n`/`data-staff` attributes present for CSS Spotlight (`AC-15`).
  - **Fixture 2 (8-bar SATB + Piano — 6 staves, 2-layer Piano RH, ties/slurs/dynamics/lyrics, `AC-5`):** Continuous Vertical-System Flow produces `systems.length >= 2` (NOT a horizontal ribbon), `staves.length === systems.length * 6` (no condensed staves), `100%` `eventId` / `measureId` / `staffId` / `systemIndex` coverage, non-null `mNumBBox`, finite `noteheadCenterY`, and **50 warm render iterations achieve `p95 < 80ms`**. Toggling `layoutMode: "paginated"` produces paginated output cleanly and toggles back to `"continuous"`.
  - **Fixture 3 (32-bar SATB stress score, `AC-5`):** `100%` hit-map coverage and **30 warm render iterations achieve `p95 < 180ms`**.
  - **Fixture 4 (All-5-Clefs + Non-Dyadic `5/10` + Pickup Bar 0 Regression):** `treble`, `treble-8vb`, `alto`, `tenor`, `bass` and non-dyadic `5/10` render with `100%` `eventId` coverage and strictly monotonic per-voice `anchorX`.
  - **Lifecycle check:** 10 sequential `init() -> render() -> dispose()` cycles leak `0` `[data-jiwa-engraver-host]` DOM nodes.

---

### `E7` — Ontology Check, Architecture Boundary Audit, Strict Typecheck & Full `engraver` Regression Verification

- **deps:** `["E6"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/architectureBoundary.test.ts`
- **oracle:**
  ```bash
  bizwf ontology check && cd web && npx tsc --noEmit && npx vitest run src/engraver/ && npx playwright test src/engraver/__tests__/gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - `bizwf ontology check` passes (`0` violations; no duplicate `Rational` class in `web/src/engraver/**`).
  - `architectureBoundary.test.ts` verifies: (a) every file under `web/src/engraver/core/**` has `0` DOM/WASM/Verovio/adapter/sibling imports and `<= 500 LOC`; (b) `web/src/engraver/**` has `0` cross-domain imports (`pkg/core`, `editor/`, `playback/`, `core-client/`) and `0` external URLs; (c) every interface in `core/ports.ts` has `<= 4` methods (ISP); (d) `web/src/contracts/**` has `0` unauthorized edits from `engraver`; (e) `0` Epic 3/4 deferred stubs (`AC-20`).
  - `npx tsc --noEmit` exits `0` under `strict: true` and `noUncheckedIndexedAccess: true`.
  - All `engraver` Vitest unit/contract tests and Gate #1 Playwright tests pass with `0` failures and `0` skipped tests.

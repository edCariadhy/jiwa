# 06. Software Implementation Report (`engraver`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `engraver`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md), [05b-tasks.md](./05b-tasks.md), [04a-trd-i-c4.md](../../04a-trd-i-c4.md)  
> **Status:** Implemented & verified against `E1` through `E7` (including Pre-Implementation Falsification Gate #1); ready for Stage 5 Tech Lead review.

---

## 1. Implemented Files (Strictly Within `engraver` Blast Radius)

### Pure Domain Core (`web/src/engraver/core/`, zero DOM/WASM/Verovio/sibling imports, all `<= 500` LOC)
- `web/src/engraver/core/errors.ts` (`67` LOC) — `EngraverErrorCode` (`ErrEngraverNotReady`, `ErrEngraverDisposed`, `ErrVerovioInit`, `ErrInvalidScoreInput`, `ErrVerovioRender`, `ErrHitMapIncomplete`), `EngraverError`, `MeiDocument`, `RawEventGeometry`, `RawMeasureGeometry`, `RawPageGeometry`.
- `web/src/engraver/core/rational.ts` (`110` LOC) — Immutable `Rational` value object with exact GCD normalization, canonical zero, arithmetic (`add`, `sub`, `mul`, `div`), `isDyadic()`, and Euclidean integer `bucketIndex()`.
- `web/src/engraver/core/metricContext.ts` (`95` LOC) — `MetricContext` value object (`barDuration`, `effectiveCapacity`, `metricOrigin`, `displayBarNumber`, strict `EI-2` `isWholeBarMRest`).
- `web/src/engraver/core/duration.ts` (`71` LOC) — `DurationSpec` mapping dyadic `1/1..1/32` to plain `@dur` and non-dyadic rationals (`1/10`, `3/10`, `2/5`, `4/5`, `7/10`) to exact reduced `<tuplet num="N" numbase="B" bracket.visible="false" num.visible="false">` (`EI-3`).
- `web/src/engraver/core/keySignature.ts` (`46` LOC) — `KeySignatureSpec` (`fifths ∈ [-7..+7]`, `defaultAlter`, `toMeiKeySig`).
- `web/src/engraver/core/renderConfig.ts` (`76` LOC) — `RenderConfig` value object normalizing `EngraverOptions` (`pageWidthPx`, `scale ∈ [15..100]`) to `VerovioRenderOptions` with `equals()` option-cache comparison.
- `web/src/engraver/core/accidentals.ts` (`96` LOC) — `BarAccidentalState` pure immutable per-`(step, octave)` bar reducer (`EI-5`, `AC-6` suppression + 1-bar cautionary reset).
- `web/src/engraver/core/beaming.ts` (`78` LOC) — `MetricBeamPolicy` (`BeamBucketPolicy` strategy) partitioning dyadic `< 1/4` notes by metric bucket (`4/4` `1/2`, `2/4|3/4|5/4` `1/4`, `6/8|9/8|12/8` `3/8`, odd/non-dyadic `1/beatType`) without wrapping tuplets or crossing barlines/rests (`EI-4`).
- `web/src/engraver/core/ports.ts` (`50` LOC) — Segregated DIP port interfaces (`MeiSerializerPort` 1 method, `VerovioToolkitPort` 4 methods, `VerovioRuntimeLoaderPort` 2 methods, `SvgGeometryExtractorPort` 2 methods, `BeamBucketPolicy` 2 methods, `Specification<T>` 2 methods — all `<= 4` methods).
- `web/src/engraver/core/specs.ts` (`233` LOC) — `EngraverInputSpec` and `HitMapCoverageSpec` enforcing `100%` AST `eventId` coverage, finite positive bboxes, `staffTop < staffBottom`, and strictly monotonic `anchorX` per measure.
- `web/src/engraver/core/meiSerializer.ts` (`170` LOC) — Pure deterministic `MeiSerializer` (`ScoreDTO -> MeiDocument`, MEI 5.0 XML with XML escaping, pickup `n="0" metcon="false"`, `<mRest>` bijection, beaming, accidentals, and tuplets).
- `web/src/engraver/core/hitMapNormalizer.ts` (`77` LOC) — `buildRenderedScore` assembling immutable `RenderedScore` and enforcing `HitMapCoverageSpec`.
- `web/src/engraver/core/session.ts` (`129` LOC) — `EngravingSession` Aggregate Root enforcing Machine A (`Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed`, retriable `InitFailed`, `init()` coalescing, option-change caching, and unpoisoned rollback on render error).

### Local Non-Humdrum Verovio WASM & Browser Adapters (`web/public/vendor/verovio/`, `web/src/engraver/adapters/`)
- `web/public/vendor/verovio/verovio-wasm.wasm` (`5,643,292` bytes raw, **`1,727,801` bytes gzip-9**, `<= 2,097,152` byte budget) + `verovio-wasm.js` (`78,531` bytes) + `verovio-toolkit.mjs` (`verovio@4.5.1` non-Humdrum LGPL-3.0 build, `0` external CDN URLs).
- `web/src/engraver/adapters/verovioToolkitAdapter.ts` (`44` LOC) — `VerovioWasmToolkitAdapter` implementing 4-method `VerovioToolkitPort` with idempotent `destroy()`.
- `web/src/engraver/adapters/verovioLoader.ts` (`61` LOC) — `VerovioWasmLoader` implementing 2-method `VerovioRuntimeLoaderPort`, loading strictly from local `assetBaseUrl`.
- `web/src/engraver/adapters/svgDomGeometryExtractor.ts` (`273` LOC) — `SvgDomGeometryExtractor` implementing 2-method `SvgGeometryExtractorPort` using a persistent `visibility: hidden` offscreen host, `rootSvg.getScreenCTM().inverse().multiply(el.getScreenCTM())` root-`viewBox` projection, `.notehead` `anchorX`, staff-line `staffTop`/`staffBottom`, `.barLine` `contentEndX`, globally monotonic `systemIndex`, and clean host removal on `dispose()`.

### Public Composition Facade & Barrel (`web/src/engraver/`)
- `web/src/engraver/verovioEngraver.ts` (`108` LOC) — `VerovioEngraver` & `createVerovioEngraver` implementing frozen `EngraverPort` (`init`, `render`, `dispose`).
- `web/src/engraver/index.ts` (`28` LOC) — Public barrel export.

### Test Suites (`web/src/engraver/__tests__/`)
- `valueObjects.test.ts` (`9` tests)
- `accidentals.test.ts` (`3` tests, `AC-6` fixture vectors)
- `beaming.test.ts` (`5` tests)
- `meiSerializer.test.ts` (`5` tests)
- `sessionAndSpecs.test.ts` (`4` tests)
- `svgGeometryExtractor.test.ts` (`1` test, `jsdom` CTM projection & disposal)
- `verovioEngraver.test.ts` (`2` contract tests)
- `architectureBoundary.test.ts` (`3` static purity, LOC, and ISP audits)
- `gate1-verovio.spec.ts` (`1` offline Headless Chromium Playwright Gate #1 suite)

---

## 2. Verification Oracle Results (Post-Final-Edit)

| Check | Command | Result |
| :--- | :--- | :--- |
| TypeScript Strict Check | `cd web && npx tsc --noEmit` | **PASS** (`0` errors, `strict: true`, `noUncheckedIndexedAccess: true`) |
| Engraver Unit & Boundary Suite | `cd web && npx vitest run src/engraver/` | **PASS** (`8` test files, `32` tests passed, `0` failed, `0` skipped) |
| Verovio WASM Size Ceiling | `gzip -9 -c web/public/vendor/verovio/*.wasm \| wc -c` | **PASS** (`1,727,801` bytes `<= 2,097,152` byte budget) |
| Gate #1 Offline Headless Chromium | `cd web && npx playwright test --config=src/engraver/__tests__ gate1-verovio.spec.ts` | **PASS** (`1` passed in `2.6s`; `0` external URLs; `0` console/page errors; *Happy Birthday* 26 events, warm `p95=6.90ms < 50ms`, pickup content width ratio `0.435 < 0.75` and total bar ratio `0.918 < 1.0`; 32-bar warm `p95=14.40ms < 120ms`; `5/10` & `8/10` `meterSig` + `100%` hit-map; `300`-measure `4` pages `1,020` events `100%` hit-map; `10` init/render/dispose cycles `0` leaked hosts) |

> **Gate #1 Observation on Pickup Bar Width:** In Verovio's SVG DOM, `<g id="m_1" class="measure">` encloses the Bar `0` preamble (`clef` + `meterSig`) alongside the musical layer, giving a total measure box ratio of `0.918` (`< 1.0`) while the musical content span (`contentEndX - firstEvent.bbox.x`) ratio is `0.435` (`< 0.75`).

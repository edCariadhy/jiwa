# 05b. Implementation Task DAG — `engraver` (`single-score-mvp`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Domain:** `engraver`  
> **Exclusive Write Scope:** `web/src/engraver/**`, `web/public/vendor/verovio/**`  
> **Read-Only Contract Dependency:** `web/src/contracts/score.ts`, `web/src/contracts/engraver.ts` (bootstrapped by `editor-ui` verbatim from `04a-trd-i-c4.md` §5.4 — **never modify** from `engraver`)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md)

---

## Task Execution Order & Dependency DAG

Execution order: `E1 -> E2 -> E3 -> E4 -> E5 -> E6 (Gate #1) -> E7`.  
Tasks `E1`–`E3` are 100% pure TypeScript (`web/src/engraver/core/**`, zero DOM/WASM) and can be verified immediately in Vitest Node. Task `E4` packages local Verovio WASM and implements browser adapters. Task `E5` wires the public `EngraverPort` facade. Task `E6` executes mandatory **Pre-Implementation Falsification Gate #1** in offline Headless Chromium. Task `E7` runs the final domain boundary, typecheck, and full regression audit.

---

### `E1` — Pure Core Errors, Exact `Rational`, `MetricContext`, `DurationSpec`, `KeySignatureSpec` & `RenderConfig`

- **deps:** `[]` *(requires read-only `web/src/contracts/score.ts` & `engraver.ts` present in workspace)*
- **blast_radius:**
  - `web/src/engraver/core/errors.ts`
  - `web/src/engraver/core/rational.ts`
  - `web/src/engraver/core/metricContext.ts`
  - `web/src/engraver/core/duration.ts`
  - `web/src/engraver/core/keySignature.ts`
  - `web/src/engraver/core/renderConfig.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `Rational` enforces GCD reduction (`den > 0`, canonical `0/1`), rejects non-integer or `den <= 0` inputs with `EngraverError("ErrInvalidScoreInput")`, and passes exact arithmetic & `bucketIndex` tests with zero float drift.
  - `MetricContext` computes exact `barDuration()`, `effectiveCapacity()`, `metricOrigin()` (`3/4` with `1/4` pickup → `1/2`), `displayBarNumber(index)`, and strict `<mRest>` predicate (`EI-2`: `true` for empty `4/4`, `2/4`, `5/10`, `8/10`; `false` for empty `3/4` multi-rest and pickup bars).
  - `DurationSpec.fromRational()` emits plain `@dur` for `1/1..1/32` and exact reduced `<tuplet num="N" numbase="B" bracket.visible="false" num.visible="false">` for non-dyadic rationals (`1/10 -> num=5, numbase=4, dur=8`; `3/10 -> num=5, numbase=3, dur=2`; `4/5 -> num=5, numbase=4, dur=1`).
  - `KeySignatureSpec` resolves exact diatonic `defaultAlter(step)` and MEI `@keysig` (`"0"`, `"1s".."7s"`, `"1f".."7f"`) across all 7 Epic 1 keys (`C, G, D, A, F, Bb, Eb`) and `-7..+7`.
  - `RenderConfig` validates `pageWidthPx`/`scale`, computes Verovio scaled `pageWidth`/`pageHeight`, and implements value equality (`equals`).

---

### `E2` — Pure `BarAccidentalState` Reducer & `MetricBeamPolicy` Strategy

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
  - `BarAccidentalState` passes all vectors from `fixtures/key-sig-accidentals.fixture.json` (`AC-6`): G major `F#4` (`@accid=null, @accid.ges="s"`), `F4` (`@accid="n"`), `Fb4` (`@accid="f"`), next-bar `F#4` cautionary (`@accid="s"`), F major `Bb4 -> B4 -> B#4`, same-bar suppression, octave independence (`F4` alteration does not alter `F5`), and 1-bar cautionary expiry.
  - `MetricBeamPolicy` implements 2-method `BeamBucketPolicy` and passes unit tests across `4/4` (half-bar `1/2` buckets), `3/4`/`2/4`/`5/4` (`1/4` buckets, including *Happy Birthday* Bar 0 pickup `G4(1/8), G4(1/8)` beamed cleanly), `6/8`/`9/8`/`12/8` (`3/8` buckets), and `7/8`/`5/10`/`8/10` (`1/beatType` buckets with zero `<beam>` wrapping `<tuplet>`).
  - Rests, singletons, bucket-crossing durations, and barlines unconditionally break beams.

---

### `E3` — Pure `MeiSerializer`, `EngravingSession` Aggregate Root, `HitMapNormalizer`, Specs & DIP Ports

- **deps:** `["E2"]`
- **blast_radius:**
  - `web/src/engraver/core/ports.ts`
  - `web/src/engraver/core/specs.ts`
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
  - Every interface in `core/ports.ts` has `<= 4` methods (ISP) and `web/src/engraver/core/**` has `0` imports of `verovio`, DOM globals, or adapters (DIP).
  - `MeiSerializer.serialize(score)` produces deterministic, XML-escaped MEI 5.0 XML covering *Happy Birthday* (`metcon="false" n="0"`, 26 `xml:id`s), `C-Major Scale`, `bar-auto-rest-fill` (`<mRest>` strictly on 1-rest full non-pickup bars; individual `<rest>` on `3/4`), `key-sig-accidentals` (`AC-6`), and `5/10` + `8/10` (`meter.count="5" meter.unit="10"`, `meter.count="8" meter.unit="10"`, `<tuplet num="5" numbase="4">`).
  - `EngravingSession` enforces every transition in `05a-engraver-state.excalidraw`: concurrent `init()` coalescing, `InitFailed` retry, `ErrEngraverNotReady` before init, `ErrEngraverDisposed` after dispose, `RenderConfig` option-change detection, and clean rollback to `Ready` on render error.
  - `EngraverInputSpec` rejects malformed/duplicate-ID scores; `HitMapCoverageSpec` enforces `100%` `eventId` coverage, finite positive `bbox`, `staffTop < staffBottom`, and strictly monotonic `anchorX` per measure.

---

### `E4` — Local Non-Humdrum Verovio WASM Packaging & Browser Adapters (`VerovioWasmLoader`, `VerovioWasmToolkitAdapter`, `SvgDomGeometryExtractor`)

- **deps:** `["E3"]`
- **blast_radius:**
  - `web/public/vendor/verovio/**`
  - `web/src/engraver/adapters/verovioLoader.ts`
  - `web/src/engraver/adapters/verovioToolkitAdapter.ts`
  - `web/src/engraver/adapters/svgDomGeometryExtractor.ts`
  - `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`
- **oracle:**
  ```bash
  gzip -9 -c web/public/vendor/verovio/*.wasm | wc -c | awk '{exit ($1 <= 2097152 ? 0 : 1)}' && cd web && npx vitest run src/engraver/__tests__/svgGeometryExtractor.test.ts
  ```
- **done_when:**
  - Non-Humdrum Verovio WASM asset is packaged locally under `web/public/vendor/verovio/` with gzipped `.wasm` size **`<= 2,097,152` bytes (`<= 2.0 MB`)** and zero external CDN references.
  - `VerovioWasmLoader` implements 2-method `VerovioRuntimeLoaderPort` and loads strictly from local `assetBaseUrl`.
  - `VerovioWasmToolkitAdapter` implements 4-method `VerovioToolkitPort`.
  - `SvgDomGeometryExtractor` implements 2-method `SvgGeometryExtractorPort` using a persistent offscreen `visibility: hidden` host (never `display: none`), projects all coordinates into the root `<svg viewBox="0 0 W H">` via `rootSvg.getScreenCTM().inverse().multiply(el.getScreenCTM())`, extracts `.notehead` center `anchorX` (excluding leading `.accid`), staff-line `staffTop`/`staffBottom`, globally monotonic `systemIndex`, and measure right-barline `contentEndX`, and removes its host on `dispose()`.

---

### `E5` — `VerovioEngraver` Composition Facade & Public `EngraverPort` Wiring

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
  - `VerovioEngraver` implements frozen `EngraverPort` (`init`, `render`, `dispose`) verbatim via `createVerovioEngraver(deps?)`.
  - Orchestrates `EngravingSession` -> `EngraverInputSpec` -> `MeiSerializer` -> `VerovioToolkitPort` (`setOptions` only when `RenderConfig` changed) -> multi-page `renderToSVG(1..pageCount)` -> `SvgGeometryExtractorPort` -> `HitMapNormalizer` -> `HitMapCoverageSpec`, reporting exact `renderDurationMs`.
  - Contract tests with deterministic fake ports verify: concurrent `init()` coalescing, option-change caching (`setOptions` called once across repeated identical-option renders), rollback to `Ready` on `ErrInvalidScoreInput`/`ErrHitMapIncomplete` without poisoning subsequent renders, and `ErrEngraverDisposed` after `dispose()`.

---

### `E6` — Pre-Implementation Falsification Gate #1 (Offline Headless Chromium Latency, Hit-Map, Non-Dyadic & `300`-Measure Multi-Page Suite)

- **deps:** `["E5"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/gate1-verovio.spec.ts` *(Playwright Chromium harness strictly scoped to `engraver`)*
- **oracle:**
  ```bash
  cd web && npx playwright test src/engraver/__tests__/gate1-verovio.spec.ts
  ```
- **done_when:**
  - Runs in Headless Chromium with **all non-localhost URLs aborted** (`0` external network requests, `0` uncaught console/page errors).
  - **Fixture 1 (*Happy Birthday*, 9 bars, `3/4` + `1/4` pickup, `<mRest>` / rests, accidental + cautionary natural):** `100%` of AST `eventId`s resolve to finite `bbox.width > 0 && bbox.height > 0`, valid `.notehead` `anchorX`, `staffTop < staffBottom`, strictly monotonic `anchorX` per measure, pickup bar width `< 0.75 * fullBarWidth`, and **50 warm render iterations achieve `p95 < 50ms`**.
  - **Fixture 2 (32-bar stress score):** `100%` hit-map coverage and **30 warm render iterations achieve `p95 < 120ms`**.
  - **Fixture 3 (Non-dyadic `5/10` and `8/10` from `fixtures/flexible-meter-and-unbounded-bars.fixture.json`, `AC-16`):** Verovio engraves `5/10` and `8/10` meter numerals and `1/10` beat-unit notes/rests with `100%` `eventId -> EventHitBox` coverage and strictly monotonic `anchorX`.
  - **Fixture 4 (`300`-measure unbounded score, `AC-16`):** Paginates cleanly into `pages.length >= 2`, `100%` `eventId` coverage across all 300 measures, globally monotonic `systemIndex`, and zero OOM/crash.
  - **Lifecycle check:** 10 sequential `init() -> render() -> dispose()` cycles leak `0` offscreen measurement host DOM nodes.

---

### `E7` — Domain Boundary Static Audit, Strict Typecheck & Full `engraver` Suite Verification

- **deps:** `["E6"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/architectureBoundary.test.ts`
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/engraver/ && npx playwright test src/engraver/__tests__/gate1-verovio.spec.ts
  ```
- **done_when:**
  - Static boundary test asserts: (a) `web/src/engraver/core/**` has `0` imports from `adapters/`, `verovio`, `editor/`, `playback/`, `core-client/`, or DOM APIs; (b) `web/src/engraver/**` never imports from `pkg/core`, `editor/`, `playback/`, or `core-client/`; (c) `web/src/contracts/**` has `0` modifications from `engraver`.
  - `npx tsc --noEmit` exits `0` under `strict: true` and `noUncheckedIndexedAccess: true`.
  - All `engraver` Vitest unit/contract tests (`AC-6`, `AC-9`, `AC-16`) and Gate #1 Playwright tests pass with `0` failures and `0` skipped tests.

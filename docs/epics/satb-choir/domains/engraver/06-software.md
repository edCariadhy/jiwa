# 06. Software Delivery Record — `engraver` (`satb-choir`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `engraver` (`web/src/engraver/**`, `web/public/vendor/verovio/**`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md)  
> **Status:** Complete — All `E1`–`E7` tasks implemented, Gate #1 Chromium verification & ontology/boundary audits passed.

---

## 1. Implemented Architecture & Rich Domain Model (`E1`–`E5`)

- **Pure Domain Core (`web/src/engraver/core/**`, 0 DOM / 0 WASM / 0 Verovio, all files `<= 500 LOC`):**
  - **`ClefSpec` (`core/clef.ts`, 54 LOC):** Immutable value object mapping all 5 clefs (`treble`, `treble-8vb` with `clef.dis="8" clef.dis.place="below"`, `alto`, `tenor`, `bass`) to MEI 5.0 attributes and rejecting unknown clefs with `EngraverError("ErrInvalidScoreInput")`.
  - **`DurationSpec` (`core/duration.ts`, 100 LOC):** Dotted-first exact rational resolver prioritizing plain dyadic (`1/1..1/32`), single-dotted (`@dots="1"`), and double-dotted (`@dots="2"`) before falling back to exact non-dyadic `<tuplet>`; provides `isFlagged()` and `toMeiAttrs()`.
  - **`MetricContext` (`core/metricContext.ts`, 95 LOC):** Enforces `EI-2` multi-voice `<mRest>` guard (`voiceCount === 1`) alongside pickup `capacityOverride` and `displayBarNumber`.
  - **`SpanIndex` (`core/spanIndex.ts`, 151 LOC):** Indexes score spans (`tie`, `slur`, `dynamic`, `hairpin` with MEI 5.0 `form="cres"|"dim"`) strictly by origin measure of `startEventId`, tracks `tiedContinuationIds`, and rejects dangling span endpoints.
  - **`RenderConfig` (`core/renderConfig.ts`, 107 LOC):** Supports `layoutMode: "continuous" | "paginated"` (`continuous`: `breaks: "auto"`, `pageHeight: 60000`, `adjustPageHeight: true`; `paginated`: `adjustPageHeight: false`), `condense: "none"`, `mnumInterval: 1`, and `svgAdditionalAttribute` (`staff@n`, `layer@n`, `measure@n`, `tie@staff`, `slur@staff`, `dynam@staff`, `hairpin@staff`) for `< 1ms` CSS Spotlight dimming.
  - **`BarAccidentalState` (`core/accidentals.ts`, 146 LOC):** Added `resolveMeasureVoices(voices)` for chronological `(onset asc, layerN asc)` 2-layer accidental resolution and `resetKeySignature(nextKey)` for mid-score key changes.
  - **`MetricBeamPolicy` (`core/beaming.ts`, 80 LOC):** Dotted-aware flagged beaming (`3/16 + 1/16` beamed within metric buckets; `3/8` dotted quarter, rests, and tuplets never beamed).
  - **`MeiSerializer` (`core/meiSerializer.ts`, 318 LOC):** Multistaff MEI 5.0 serialization (`<staffGrp symbol="bracket">` for vocal SATB, `<staffGrp symbol="brace">` for Piano, `<label>`/`<labelAbbr>`, 2-layer `stem.dir="up"|"down"`, `<mNum>` on numbered bars, mid-score `<scoreDef>`, `<verse>/<syl>` with tied-continuation guard, origin-measure spans).
  - **`EngraverInputSpec` & `HitMapCoverageSpec` (`core/validate.ts`, 465 LOC) + `buildRenderedScore` (`core/hitMapNormalizer.ts`, 176 LOC):** `Specification<T>` classes enforcing v2.0 multistaff alignment, `A0..C8` (`MIDI 21..108`) bounds, `100%` `EventHitBox` / `MeasureHitBox` / `StaffHitBox` / `SystemHitBox` / `staffNByStaffId` coverage, non-null numbered `mNumBBox` (and `null` on Bar `0` pickup), and per-voice monotonic `anchorX`.
  - **`ports.ts` (50 LOC):** All 6 domain-owned DIP interfaces strictly `<= 4` methods (`MeiSerializerPort`, `VerovioToolkitPort`, `VerovioRuntimeLoaderPort`, `SvgGeometryExtractorPort`, `BeamBucketPolicy`, `Specification<T>`).
  - **Shared Kernel Compliance:** `Rational` imported exclusively from `web/src/contracts/rational.ts` (`0` duplicates).
- **Adapters & Facade (`web/src/engraver/adapters/`, `verovioEngraver.ts`, `index.ts`):**
  - **`SvgDomGeometryExtractor` (`adapters/svgDomGeometryExtractor.ts`):** Caches `rootCtmInv` and `pageMarginToRoot` once per page (`O(1)` `getScreenCTM()` calls when untransformed), caches `{ staffTop, staffBottom }` once per `(systemIndex, staffN)`, and extracts `staffN`, `layerN`, `noteheadCenterY`, `mNumBBox`, `contentStartX`, `contentEndX`, `staves`, and `systems`.
  - **`VerovioEngraver` (`verovioEngraver.ts`, `index.ts`):** Implements frozen `EngraverPort` (`init`, `render`, `dispose`) verbatim and re-exports Epic 2 core value objects.

---

## 2. Verification & Gate #1 Results

- **Vendored WASM Budget:** `gzip -9 -c web/public/vendor/verovio/verovio-wasm.wasm | wc -c` = `1,727,801` bytes (`<= 2,097,152` B).
- **Ontology Check:** `bizwf ontology check` → `OK ontology check passed (112 files checked)`.
- **TypeScript Strict Check:** `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) → `0` errors across `web/src/engraver/**`.
- **Unit & Contract Suite (`npx vitest run src/engraver/`):** `8` test files, `42` tests passed (`0` failures, `0` skipped):
  - `valueObjects.test.ts` (14), `beaming.test.ts` (6), `meiSerializer.test.ts` (7), `accidentals.test.ts` (4), `sessionAndSpecs.test.ts` (4), `verovioEngraver.test.ts` (3), `architectureBoundary.test.ts` (3), `svgGeometryExtractor.test.ts` (1).
- **Gate #1 Offline Headless Chromium (`npx playwright test -c src/engraver/__tests__ gate1-verovio.spec.ts gate1-multistaff-verovio.spec.ts`):**
  - `gate1-multistaff-verovio.spec.ts`: `1 passed` — `satbPianoP95=37.30ms` (`< 80ms`), `stress32P95=81.20ms` (`< 180ms`), `satbPianoSystems=2`, `satbPianoStaves=12`, `paginatedPages=1`, `0` external URLs, `0` page errors, `0` Verovio console warnings, `0` leaked `[data-jiwa-engraver-host]` nodes.
  - `gate1-verovio.spec.ts` (Epic 1 regression upgraded to v2.0): `1 passed` — `hbP95=9.60ms`, `stress32P95=16.70ms`, `pages300=4`.

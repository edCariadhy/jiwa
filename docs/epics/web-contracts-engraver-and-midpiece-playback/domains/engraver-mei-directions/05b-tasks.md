# 05b. Implementation Task DAG — `engraver-mei-directions` (`web-contracts-engraver-and-midpiece-playback`)

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `engraver-mei-directions` (Wave 2A — starts after Wave 1 `wasm-contracts-and-delta-cache` merges `web/src/contracts/score.ts` onto `main`)  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/engraver/core/directions.ts`, `web/src/engraver/core/spanIndex.ts`, `web/src/engraver/core/meiSerializer.ts`, `web/src/engraver/__tests__/meiSerializer.test.ts`, `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/engraver/core/validate.ts`, `web/src/engraver/core/renderConfig.ts`, `web/src/engraver/core/ports.ts`, `web/src/engraver/adapters/**`, `web/src/engraver/index.ts`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`EMD-01`** | Pure Direction & Dynamic Value Objects | `[]` | `web/src/engraver/core/directions.ts` (`SpanHygieneSpec`, `DynamicSpanSpec`, `DirectionSpanSpec`, `formatMeiTstamp`, `escapeMeiXml`) |
| **`EMD-02`** | `SpanIndex` Validation, `tstamp` Capture & MEI Emission | `["EMD-01"]` | `EventLocation.tstamp?`, 13-dynamic & duplicate-dynamic guards, direction indexing & MEI output in `spanIndex.ts` |
| **`EMD-03`** | Exact Rational Beat-Onset `tstamp` Wiring | `["EMD-02"]` | Active `beatType` tracking and cumulative `Rational` onset timestamping in `meiSerializer.ts` |
| **`EMD-04`** | Unit Validation & MEI 5.0 Serialization Tests | `["EMD-03"]` | `AC-5` & `AC-6` positive, boundary, and mutant-killer tests in `meiSerializer.test.ts` |
| **`EMD-05`** | Verovio 4.5.1 WASM Hit-Map Gate & Full Domain Verification | `["EMD-04"]` | `AC-7` golden Verovio fixture in `gate1-multistaff-verovio.spec.ts` plus ontology, purity, and full domain gates |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Wave 1 Prerequisite:** Confirm Wave 1 (`wasm-contracts-and-delta-cache`) is present on `main` (`DynamicLevel` has 13 tokens and `DirectionSpanDTO` is in `SpanDTO` inside `web/src/contracts/score.ts`). If missing, block with `bizwf block --epic web-contracts-engraver-and-midpiece-playback --artifact software --domain engraver-mei-directions --reason "Waiting on Wave 1 wasm-contracts-and-delta-cache merge to main"`.
2. **Purity & LOC Ratchets:** Every file under `web/src/engraver/core/` MUST stay `<= 500` lines (`src.split("\n").length`), with zero DOM tokens, zero adapter/Verovio/sibling imports, zero `TODO`/`FIXME`/`NotImplemented` markers, and zero edits to `validate.ts` (`385` lines, `< 420`) or `renderConfig.ts`.
3. **Verovio 4.5.1 Empirical Rules:** Emit `<reh>` strictly with 1-based `tstamp` and `<rend rend="box">` (never `startid`, never `tstamp="0"`). Wrap `expression` `<dir>` text inside `<rend fontstyle="italic">...</rend>` (never `fontstyle="italic"` on `<dir>`).
4. **UTF-8 Code-Point Counting:** Measure direction text length via `Array.from(trimmed).length` (`1..120`), never UTF-16 `.length`.
5. **Complexity Ceilings (`coding-ontology/v1`):** Keep every new function/method `<= 50` LOC, `nesting <= 3`, `cognitive <= 15`, and `params <= 4` using flat early-return guard clauses.

---

## 3. Detailed Task Specifications

### `EMD-01` — Pure Direction & Dynamic Value Objects (`AC-5`, `AC-6`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/engraver/core/directions.ts` *(create — pure domain module, target ~125–145 LOC, `<= 500`)*
- **Implementation Requirements:**
  - Import only `Rational` from `../../contracts/rational`, score types (`DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DynamicLevel`, `HairpinDirection`, `SpanDTO`) from `../../contracts/score`, `EngraverError` from `./errors`, and `Specification` from `./ports`.
  - Export canonical constants:
    - `MAX_DIRECTION_TEXT_RUNES = 120`
    - `CANONICAL_DYNAMIC_LEVELS` (all 13: `ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`)
    - `VALID_HAIRPIN_DIRECTIONS` (`cresc`, `dim`)
    - `VALID_DIRECTION_CATEGORIES` (`technique`, `expression`, `tempo`, `rehearsal`)
    - `VALID_DIRECTION_PLACEMENTS` (`above`, `below`)
  - Export `escapeMeiXml(value: string): string` escaping `&`, `<`, `>`, `"`, `'`.
  - Export `formatMeiTstamp(onset: Rational, beatType: number, isGrace: boolean): string`:
    - Return `"1"` when `isGrace || onset.num <= 0 || !Number.isInteger(beatType) || beatType <= 0`.
    - Compute `const beat = 1 + (onset.num * beatType) / onset.den`; return `String(beat)` when integer, otherwise `beat.toFixed(6).replace(/\.?0+$/, "")`.
  - Export `SpanHygieneSpec implements Specification<SpanDTO>`:
    - Reject unknown `span.kind` (not in `tie`, `slur`, `dynamic`, `hairpin`, `direction`).
    - Enforce per-kind forbidden fields (`tie`: `level`/`direction`/`category`/`text`/`placement`; `slur`: `tiePitch`/`level`/`direction`/`category`/`text`/`placement`; `dynamic`: `endEventId`/`tiePitch`/`direction`/`category`/`text`/`placement`; `hairpin`: `tiePitch`/`level`/`category`/`text`/`placement`; `direction`: `endEventId`/`tiePitch`/`level`/`direction`).
    - For `hairpin`, reject invalid `direction` not in `VALID_HAIRPIN_DIRECTIONS`.
  - Export immutable Value Object `DynamicSpanSpec`:
    - Private constructor + `static fromSpan(span)` validating `level` in `CANONICAL_DYNAMIC_LEVELS` (throwing `EngraverError("ErrInvalidScoreInput")`).
    - Methods `isAccent(): boolean`, `anchorKey(): string` (`${staffId}\0${startEventId}`), and `toMeiXml(staffN, indent)` emitting `${indent}<dynam xml:id="${id}" staff="${staffN}" startid="#${start}">${level}</dynam>`.
  - Export immutable Value Object `DirectionSpanSpec`:
    - Private constructor + `static fromSpan(span)` validating `category`, optional `placement`, `typeof text === "string"`, and trimmed UTF-8 rune count `1 <= Array.from(trimmed).length <= 120` (throwing `EngraverError("ErrInvalidScoreInput")`).
    - Methods `effectivePlacement(): DirectionPlacement` (`"below"` for `expression`, `"above"` for others when `placement` is omitted), `trimmedText(): string`, and `toMeiXml(staffN, tstamp, indent)`:
      - `technique`: `${indent}<dir xml:id="${id}" staff="${staffN}" startid="#${start}" place="${place}">${text}</dir>`
      - `expression`: `${indent}<dir xml:id="${id}" staff="${staffN}" startid="#${start}" place="${place}"><rend fontstyle="italic">${text}</rend></dir>`
      - `tempo`: `${indent}<tempo xml:id="${id}" staff="${staffN}" startid="#${start}" place="${place}">${text}</tempo>`
      - `rehearsal`: `${indent}<reh xml:id="${id}" staff="${staffN}" tstamp="${ts}" place="${place}"><rend rend="box">${text}</rend></reh>`
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/architectureBoundary.test.ts
  ```
- **`done_when`:** `directions.ts` compiles cleanly under strict TypeScript, contains exact literals `"<dir "`, `"<tempo "`, and `"<reh "`, stays `<= 500` LOC with zero forbidden tokens or imports, and `architectureBoundary.test.ts` passes.

---

### `EMD-02` — `SpanIndex` Validation, `tstamp` Capture & MEI Emission (`AC-5`, `AC-6`)
- **`deps`:** `["EMD-01"]`
- **`blast_radius`:**
  - `web/src/engraver/core/spanIndex.ts` *(modify — keep `<= 500` LOC, target ~410–430 LOC)*
- **Implementation Requirements:**
  - Add optional `readonly tstamp?: string;` to `EventLocation` (backward-compatible with `validate.ts` and `valueObjects.test.ts`).
  - Import `DirectionSpanSpec`, `DynamicSpanSpec`, `SpanHygieneSpec`, and `escapeMeiXml` from `./directions`; replace local `escapeXmlAttr` with `escapeMeiXml`.
  - In `SpanIndex.fromScore`:
    - Validate every span through `SPAN_HYGIENE_SPEC.failureReasons(span)` and throw `EngraverError("ErrInvalidScoreInput")` if any failure exists.
    - Track `seenDynamicAnchors = new Set<string>()` and store `DynamicSpanSpec` by `spanId`; reject duplicate dynamics on `(staffId, startEventId)` with `EngraverError("ErrInvalidScoreInput")`.
    - For `span.kind === "direction"`, validate via `DirectionSpanSpec.fromSpan(span)`, store spec by `spanId`, and store `startLoc.tstamp ?? "1"` in `startTstampBySpanId`. Allow co-located directions on the same `(staffId, startEventId)` and allow anchoring to note, chord, rest, `mRest`, or grace events.
  - In `serializeMeasureSpansXml(measureId, staffNByStaffId, indent)` (preserve exact 3-arg signature):
    - Delegate `case "dynamic"` to `dynamicSpecsBySpanId.get(span.spanId)!.toMeiXml(staffN, indent)`.
    - Add `case "direction"` delegating to `directionSpecsBySpanId.get(span.spanId)!.toMeiXml(staffN, this.startTstampBySpanId.get(span.spanId) ?? "1", indent)`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/valueObjects.test.ts src/engraver/__tests__/sessionAndSpecs.test.ts src/engraver/__tests__/architectureBoundary.test.ts
  ```
- **`done_when`:** Typecheck and all existing `valueObjects.test.ts`, `sessionAndSpecs.test.ts`, and `architectureBoundary.test.ts` suites pass with zero regressions, `spanIndex.ts` stays `<= 500` LOC, and `validate.ts` remains untouched.

---

### `EMD-03` — Exact Rational Beat-Onset `tstamp` Wiring in `MeiSerializer` (`AC-6`)
- **`deps`:** `["EMD-02"]`
- **`blast_radius`:**
  - `web/src/engraver/core/meiSerializer.ts` *(modify — keep `<= 500` LOC, target ~455–465 LOC; zero edits to `validate.ts` or `renderConfig.ts`)*
- **Implementation Requirements:**
  - Import `Rational` from `../../contracts/rational` and `formatMeiTstamp` from `./directions`.
  - Precompute `beatTypeByMeasureIdx: number[]` from `score.measureMap` by tracking `activeBeatType = meta.timeSignature?.beatType ?? activeBeatType` (handles initial meter and mid-score meter changes).
  - In `MeiSerializer.serialize`, iterate `for (let mIdx = 0; mIdx < staff.measures.length; mIdx++)`, initialize `let onset = Rational.ZERO` for each voice, record `tstamp: formatMeiTstamp(onset, beatTypeByMeasureIdx[mIdx]!, ev.kind !== "rest" && ev.grace !== undefined)` on each `EventLocation`, and advance `onset = onset.add(Rational.fromFraction(ev.duration))`.
  - Keep `serializeMeasure` and `renderConfig.ts` completely unchanged.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/meiSerializer.test.ts src/engraver/__tests__/architectureBoundary.test.ts
  ```
- **`done_when`:** Typecheck passes, all existing `meiSerializer.test.ts` tests remain green, `meiSerializer.ts` stays `<= 500` LOC, and `validate.ts`/`renderConfig.ts` remain untouched.

---

### `EMD-04` — Unit Validation & MEI 5.0 Serialization Tests (`AC-5`, `AC-6`)
- **`deps`:** `["EMD-03"]`
- **`blast_radius`:**
  - `web/src/engraver/__tests__/meiSerializer.test.ts` *(modify — append `AC-5` & `AC-6` unit and mutant-killer suites)*
- **Implementation Requirements:**
  - Add a dedicated `describe("Expressive dynamics and score directions (AC-5, AC-6)")` suite covering:
    - **All 13 `DynamicLevel` tokens:** `ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp` serialize to `<dynam xml:id="..." staff="..." startid="#...">{level}</dynam>`.
    - **All 4 `DirectionCategory` values & placement defaults:** `technique` (`above` default and explicit `below`), `expression` (`below` default wrapped in `<rend fontstyle="italic">` and explicit `above`), `tempo` (`above` default), and `rehearsal` (`above` default wrapped in `<rend rend="box">` with `tstamp` and **never** `startid`).
    - **Exact `tstamp` calculations:** beat `0/1` -> `tstamp="1"`, 4/4 beat `2/1` (`onset = 2/4`) -> `tstamp="3"`, fractional onset (`onset = 3/8`, `4/4`) -> `tstamp="2.5"`, mid-score meter change to `6/8` (`onset = 3/8`) -> `tstamp="4"`, and grace note clamping -> `tstamp="1"`.
    - **Co-location & all 5 event anchor kinds:** `pizz.`, `dolce`, and `A` co-located on `ev-1`; directions and dynamics anchored on note, chord, rest, whole-measure rest (`mRest`), and grace note; multi-staff targeting (`staff="2"`).
    - **XML trimming & escaping:** leading/trailing spaces stripped and `&`, `<`, `>`, `"`, `'` escaped in text and attributes.
    - **UTF-8 rune boundary (mutant killer):** `"𝄞".repeat(120)` (UTF-16 length `240`) passes; `"a".repeat(121)` and `"𝄞".repeat(121)` throw `EngraverError("ErrInvalidScoreInput")`.
    - **Validation rejection matrix (every case throws `EngraverError("ErrInvalidScoreInput")` and fails `validateEngraverInput`):** unknown `span.kind`, invalid dynamic level (`"rfz"`, `""`, `"MF"`), duplicate dynamic on same `(staffId, startEventId)`, invalid `hairpin.direction`, invalid `direction.category`, invalid `direction.placement`, blank/whitespace text (`""`, `"   \t\n"`), and cross-kind stray fields (`dynamic` with `endEventId`/`direction`/`category`/`text`/`placement`/`tiePitch`; `direction` with `level`/`direction`/`endEventId`/`tiePitch`; `tie`/`slur`/`hairpin` with `category`/`text`/`placement`).
    - **Regex mutant killers:** assert `/<reh\b[^>]*\bstartid=/` does not match, every `<reh>` has 1-based `tstamp`, and `expression` uses `<rend fontstyle="italic">` (never `fontstyle="italic"` on `<dir>`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/meiSerializer.test.ts src/engraver/__tests__/valueObjects.test.ts src/engraver/__tests__/architectureBoundary.test.ts
  ```
- **`done_when`:** All `AC-5` and `AC-6` positive, boundary, and mutant-killer tests pass with zero skipped assertions.

---

### `EMD-05` — Verovio 4.5.1 WASM Hit-Map Gate & Full Domain Verification (`AC-7`, `AC-11`)
- **`deps`:** `["EMD-04"]`
- **`blast_radius`:**
  - `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts` *(modify — add multi-staff expressive dynamics & directions golden fixture)*
- **Implementation Requirements:**
  - Add a golden multi-staff fixture (modeled on Sari's string quartet plus full dynamic coverage) containing:
    - All 13 `DynamicLevel` tokens distributed across staves/measures.
    - All 4 `DirectionCategory` spans: `technique` (`"pizz."`, `"arco"`), `expression` (`"dolce"`), `tempo` (`"rit."`), and `rehearsal` (`"A"` on measure 1 beat 1, `"B"` on a non-beat-1 onset or subsequent measure), plus a whole-measure rest bar.
  - Inside `page.evaluate`, render the fixture via `verifyRendered(expressiveDirScore, "continuous")` (which enforces `HitMapCoverageSpec` including every numbered bar's `MeasureHitBox.mNumBBox` and 1:1 `rendered.events` bijection), then inspect the rendered SVG DOM:
    - Count positive-area (`width > 0 && height > 0`) `g.dynam` (`>= 13`), `g.dir` (`>= 3`), `g.tempo` (`>= 1`), and `g.reh` (`>= 1`).
    - Verify italic `expression` rendering via `<g class="dir"> ... <tspan font-style="italic">` (or computed `fontStyle === "italic"`).
    - Verify zero `sp-*` span IDs leaked into `rendered.events`.
    - Verify `runtimeWarnings === []`, `runtimeErrors === []`, `externalUrls === []`, and `leakedHosts === 0`.
  - Run full domain verification including ontology, typecheck, Vitest, offline Chromium Verovio spec, locked `ports.ts` check, and Charter path diff check.
- **`oracle`:**
  ```bash
  bizwf ontology check && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  (cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts)
  ```
- **`done_when`:** `bizwf ontology check` exits `0` (`0` diagnostics), `web/src/editor/domain/ports.ts` stays at `15` interfaces, `npm --prefix web run typecheck` and `npm --prefix web run test` (including `architectureBoundary.test.ts` and `meiSerializer.test.ts`) pass with `0` failures, `gate1-multistaff-verovio.spec.ts` passes with `0` Verovio warnings and 100% 1:1 hit-map bijection, and `git diff --name-only` touches strictly the 5 exclusive write-scope files of `engraver-mei-directions`.

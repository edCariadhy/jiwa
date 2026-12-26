# 05b. Implementation Task DAG — `engraver-mei` (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Domain:** `engraver-mei` (Wave 1 — parallel with `score-core`)  
> **Exclusive Write Scope:** `web/src/contracts/score.ts`, `web/src/contracts/index.ts`, `web/src/engraver/**`  
> **Must Never Touch:** `web/src/contracts/{commands,engraver,playback,rational,ports,interop,lint,errors}.ts`, `web/src/{editor,playback,core-client}/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `EM1 -> EM2 -> EM3 -> EM4 -> EM5 -> EM6`.

- `EM1` adds backward-compatible optional barline, repeat, and volta types (`BarlineStyle`, `VoltaMetaDTO`) and optional `MeasureMetaDTO` fields (`barlineLeft`, `barlineRight`, `repeatTimes`, `volta`) to `web/src/contracts/{score,index}.ts` and verifies full-repo TypeScript compilation immediately.
- `EM2` implements the pure `web/src/engraver/core/repeats.ts` module (`RepeatVoltaSpec`, `VoltaEndingSpec`, `SectionRun`, `groupSectionRuns`), wires `RepeatVoltaSpec.validateMeasureMap` into `EngraverInputSpec` (`validate.ts < 420` LOC), re-exports the new symbols from `web/src/engraver/index.ts`, and locks in all Go-parity validation and grouping tests (`F-09N1`, `F-09N3`, `M-19`, `M-20`).
- `EM3` upgrades `MeiSerializer` (`<= 500` LOC) to emit literal `left="rptstart"`/`"dbl"`, `right="rptend"`/`"rptboth"`/`"dbl"`/`"end"`, and grouped `<ending n="..." lendsym="angledown" rendsym="angledown|none">` containers with warning-free mid-score `<scoreDef>` placement before or inside `<ending>` (`F-09A`, `F-09B`, `F-09C`, `F-09N2`, `F-09N3`, `M-19`, `M-20`).
- `EM4` locks in zero hit-map pollution for `g.ending`/`g.voltaBracket`/`g.barLine`, rightmost `g.barLine` `contentEndX` preservation when left and right repeat barlines coexist, and fake-port `HitMapCoverageSpec` + unpoisoned error-rollback (`abortRender`) tests in `svgGeometryExtractor.test.ts` and `verovioEngraver.test.ts` (`F-10N1`, `F-10N2`, `M-21`).
- `EM5` runs the offline Headless Chromium vendored Verovio 4.5.1 WASM golden repeat-and-volta gate in `gate1-multistaff-verovio.spec.ts` covering `rptstart`, `rptend`, `rptboth`, `dbl`, `end`, adjacent `rptend`+`rptstart` merging, 2-bar closed 1st ending, open `discontinue` 2nd ending, and mid-score key changes (before and inside `<ending>`), asserting visible `g.voltaBracket` and `g.barLine` groups, `0` Verovio console warnings, and 100% 1:1 `HitMapCoverageSpec` bijection (`F-09C`, `F-10A`, `F-10N1`, `F-10N2`, `M-19`–`M-21`).
- `EM6` updates `architectureBoundary.test.ts` ratchets (literal `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, `<ending` in `meiSerializer.ts`; `>= 18` core files; LOC caps `< 420` / `<= 500`; ISP `<= 4`) and executes the full ontology, typecheck, Vitest, and Verovio Playwright regression gate (`F-09D`, `F-10A`).

---

### `EM1` — Widen Wave 1 Score Barline & Volta Contracts (`BarlineStyle`, `VoltaMetaDTO`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/contracts/score.ts`
  - `web/src/contracts/index.ts`
- **oracle:**
  ```bash
  cd web && npm run typecheck
  ```
- **done_when:**
  - `web/src/contracts/score.ts` exports `BarlineStyle = "double" | "final" | "repeat-start" | "repeat-end" | "repeat-both"` and `VoltaMetaDTO` (`groupId`, `numbers`, optional `text`, optional `openRight`).
  - Adds optional `readonly barlineLeft?: BarlineStyle`, `readonly barlineRight?: BarlineStyle`, `readonly repeatTimes?: number`, and `readonly volta?: VoltaMetaDTO` on `MeasureMetaDTO`.
  - `web/src/contracts/index.ts` re-exports `BarlineStyle` and `VoltaMetaDTO` from `./score`.
  - `web/src/contracts/commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, and all sibling domains remain untouched, and `cd web && npm run typecheck` exits `0` with zero errors.

---

### `EM2` — Implement `repeats.ts` (`RepeatVoltaSpec`, `VoltaEndingSpec`, `groupSectionRuns`) & Wire `EngraverInputSpec` (`< 420` LOC)

- **deps:** `["EM1"]`
- **blast_radius:**
  - `web/src/engraver/core/repeats.ts`
  - `web/src/engraver/core/validate.ts`
  - `web/src/engraver/index.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
  - `web/src/engraver/__tests__/sessionAndSpecs.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/valueObjects.test.ts src/engraver/__tests__/sessionAndSpecs.test.ts
  ```
- **done_when:**
  - `web/src/engraver/core/repeats.ts` (`<= 240` LOC, zero DOM/adapter/sibling imports) exports `LeftBarlineStyle`, `RightBarlineStyle`, `SectionRun`, `RepeatVoltaSpec`, `VoltaEndingSpec`, and `groupSectionRuns`.
  - `RepeatVoltaSpec.validateMeasure` and `RepeatVoltaSpec.validateMeasureMap` enforce exact Go-core parity (`F-09N1`, kills `M-19`, `M-20`):
    - Accepts omitted/`""` barlines, `barlineLeft` in `{"repeat-start", "double"}`, `barlineRight` in `{"double", "final", "repeat-end", "repeat-both"}`; rejects invalid placement (`barlineLeft: "final" | "repeat-end" | "repeat-both"`, `barlineRight: "repeat-start"`, unknown strings).
    - Accepts `repeatTimes` omitted/`0` or integer in `[2..16]` strictly when `barlineRight` is `"repeat-end"` or `"repeat-both"`; rejects `1`, `17`, `-1`, non-integers, or `repeatTimes >= 2` on non-repeat right barlines.
    - Rejects empty/whitespace `volta.groupId`, empty/out-of-range (`0`, `17`)/unsorted (`[2, 1]`)/duplicate (`[1, 1]`) `volta.numbers`, non-string `text`, non-boolean `openRight`, non-contiguous reuse of `volta.groupId`, and mismatched `numbers`/`text`/`openRight` within one `groupId`.
  - `VoltaEndingSpec` formats `displayLabel()` (trimmed `text` override else `"1."` / `"1., 2."`), returns `leftHookSym() === "angledown"`, `rightHookSym() === "none"` when `openRight` else `"angledown"`, and formats escaped `toMeiAttrs(escapeXml)`.
  - `groupSectionRuns` merges a 4-bar contiguous volta into **exactly 1** `"ending"` run (`F-09N3`, kills `M-20`).
  - `web/src/engraver/core/validate.ts` stays strictly `< 420` LOC (`F-09D`), `web/src/engraver/index.ts` re-exports the new symbols, and Vitest covers all positive and negative validation/grouping fixtures.

---

### `EM3` — Upgrade `MeiSerializer` with Literal Barline Attrs & Grouped `<ending>` Containers (`<= 500` LOC)

- **deps:** `["EM2"]`
- **blast_radius:**
  - `web/src/engraver/core/meiSerializer.ts`
  - `web/src/engraver/__tests__/meiSerializer.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/meiSerializer.test.ts
  ```
- **done_when:**
  - `MeiSerializer` directly emits `left="rptstart"`, `left="dbl"`, `right="rptend"`, `right="rptboth"`, `right="dbl"`, and `right="end"` on `<measure>` elements inside `meiSerializer.ts` (`F-09A`, kills `M-19`), without emitting any non-MEI `repeatTimes` attribute.
  - Adjacent back-to-back repeats (`bar k` with `right="rptend"` followed by `bar k+1` with `left="rptstart"`) emit both measure attributes cleanly (`F-09N2`).
  - `MeiSerializer` iterates `groupSectionRuns(score.measureMap)` and directly emits **exactly one** `<ending n="..." lendsym="angledown" rendsym="angledown|none">` container per contiguous `volta.groupId` (`F-09B`, `F-09N3`, kills `M-20`), emitting `rendsym="none"` when `openRight` is `true`, `rendsym="angledown"` otherwise, and XML-escaping `volta.text`.
  - Mid-score `<scoreDef>` on a volta's opening bar (`i > 0`) emits immediately **before** `<ending>`; mid-score `<scoreDef>` on a subsequent bar inside a multi-bar volta emits **inside** `<ending>` right before its `<measure>` (`F-09C`), keeping `BarAccidentalState` and `activeTs` accurate.
  - Legacy scores without barline/volta metadata produce byte-identical MEI XML, `meiSerializer.ts` stays strictly `<= 500` LOC (`F-09D`), and `meiSerializer.test.ts` verifies `F-09A`, `F-09B`, `F-09C`, `F-09N2`, `F-09N3`, and XML escaping with `0` failures.

---

### `EM4` — Lock In Zero Hit-Map Pollution, Dual-Barline `contentEndX` & Fake-Port Rollback Tests (`F-10N1`, `F-10N2`, `M-21`)

- **deps:** `["EM3"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`
  - `web/src/engraver/__tests__/verovioEngraver.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/svgGeometryExtractor.test.ts src/engraver/__tests__/verovioEngraver.test.ts
  ```
- **done_when:**
  - `svgGeometryExtractor.test.ts` adds mock SVG tests with `<g class="ending systemMilestone"><g class="voltaBracket">...</g></g>` plus measures carrying both left and right `<g class="barLine">` elements (simulating `left="rptstart" right="rptend"`) — asserting `0` extra wrapper entries in `rawPage.events` and `rawPage.measures`, exact 1:1 `eventId`/`measureId` cardinality, and `contentStartX <= contentEndX` resolved against the rightmost `g.barLine`.
  - `verovioEngraver.test.ts` verifies rendering a repeat+volta score via fake ports passes `HitMapCoverageSpec` (`hitMap.size === totalAstEvents`, `measures.size === measureMap.length`), verifies `HitMapCoverageSpec` rejects a missing event inside `<ending>` (`F-10N1`, kills `M-21`), and verifies invalid barline/volta DTOs reject with `ErrInvalidScoreInput` while leaving the warm `EngravingSession` unpoisoned (`abortRender`).

---

### `EM5` — Offline Headless Chromium Verovio 4.5.1 WASM Golden Repeat & Volta Gate (`F-09C`, `F-10A`, `F-10N1`, `F-10N2`, `M-19`–`M-21`)

- **deps:** `["EM4"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`
- **oracle:**
  ```bash
  cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - Extends `gate1-multistaff-verovio.spec.ts` with a golden repeats-and-voltas score covering:
    1. `left="rptstart"`, `right="rptend"`, adjacent `right="rptend"` + `left="rptstart"` back-to-back merging, `right="rptboth"`, `left="dbl"`, `right="dbl"`, and `right="end"`.
    2. A 2-bar closed 1st ending (`numbers: [1], openRight: false` with `right="rptend"` on bar 2) and an open `discontinue` 2nd ending (`numbers: [2], openRight: true`), plus a custom `text` label (`"1., 2."`).
    3. Mid-score key signature change on the opening bar of an `<ending>` AND a mid-score key/meter change inside a multi-bar `<ending>` (`F-09C`).
  - Renders offline in vendored `verovio@4.5.1` WASM with **`0` Verovio console warnings**, `0` page/console errors, and `0` external network requests.
  - Asserts rendered SVG DOM contains visible `g.voltaBracket` and `g.barLine` groups with positive bounding boxes (`F-10A`, `F-10N2`).
  - Asserts 100% 1:1 `HitMapCoverageSpec` bijection (`rendered.events.size === totalAstEvents`, `rendered.measures.size === score.measureMap.length`) with positive finite bboxes for every event inside `<ending>` (`F-10A`, `F-10N1`, kills `M-21`), with zero regressions across existing Fixtures 1–7.

---

### `EM6` — Architecture Boundary Ratchets, Ontology Check & Full Engraver Regression Suite (`F-09D`, `F-10A`)

- **deps:** `["EM5"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/architectureBoundary.test.ts`
- **oracle:**
  ```bash
  bizwf ontology check && cd web && npm run typecheck && npm test -- --run src/engraver/ && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - `architectureBoundary.test.ts` enforces: (a) `meiSerializer.ts` contains literal `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, and `<ending` (alongside existing `<chord`, `<artic`, `<fermata`, `<trill`, `<turn`, `<mordent`, `grace=`, `grace="acc"`, `grace="unacc"`, `<tuplet`); (b) all `>= 18` files under `web/src/engraver/core/**` stay `<= 500` LOC with `0` DOM/WASM/Verovio/adapter/sibling imports; (c) `validate.ts` and `hitMapCoverageSpec.ts` stay strictly `< 420` LOC (`F-09D`); (d) every interface in `core/ports.ts` stays `<= 4` methods (ISP); (e) zero `Rational` duplicates and zero external URLs.
  - `bizwf ontology check` exits `0` with zero diagnostics and zero edits to protected or out-of-scope files (`docs/ontology.cue`, `commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, `web/src/playback/**`, `web/src/editor/**`, `pkg/**`, `testdata/corpus/**`, `scripts/**`).
  - `npm run typecheck`, `npm test -- --run src/engraver/`, and `npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` all pass with `0` failures, `0` warnings, and `0` skipped tests.

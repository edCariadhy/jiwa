# 06. Software Implementation — `engraver-mei` (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Domain:** `engraver-mei` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Task DAG:** [05b-tasks.md](./05b-tasks.md) | **Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Linked Acceptance Criteria & Mutants:** `AC-9`, `AC-10` (`F-09A`–`F-09D`, `F-09N1`–`F-09N3`, `F-10A`, `F-10N1`–`F-10N2`, `M-19`, `M-20`, `M-21`)

---

## Summary

Implemented MEI 5.0 structural barline, repeat-sign, and grouped `<ending>` volta support across the shared TypeScript score contracts and pure `web/src/engraver/core/` domain layer, verified offline against vendored Verovio 4.5.1 WASM in Headless Chromium with **0 warnings**, **0 errors**, and **100% 1:1 hit-map bijection**.

> **Branch note:** Wave 1 sibling `score-core` ran `bizwf handoff` in the shared working directory at 13:29:44, committing the initial `EM1`–`EM4` `engraver-mei` edits alongside `pkg/core/**` in `47c9008` on `epic/repeats-and-voltas/05-score-core-impl`. Final `EM5` (`gate1-multistaff-verovio.spec.ts`), `EM6` (`architectureBoundary.test.ts`), and this artifact are handed off cleanly via `bizwf handoff --domain engraver-mei`.

---

## Completed Tasks (`EM1`–`EM6`)

| Task | Status | Files Modified / Added | Key Behavior & Ratchet |
| :--- | :---: | :--- | :--- |
| **`EM1`** | Done | `web/src/contracts/score.ts`, `web/src/contracts/index.ts` | Exported `BarlineStyle`, `VoltaMetaDTO`, and optional `barlineLeft`, `barlineRight`, `repeatTimes`, and `volta` fields on `MeasureMetaDTO`; full-repo `tsc --noEmit` green. |
| **`EM2`** | Done | `web/src/engraver/core/repeats.ts` (new), `web/src/engraver/core/validate.ts`, `web/src/engraver/index.ts`, `valueObjects.test.ts`, `sessionAndSpecs.test.ts` | Implemented pure `RepeatVoltaSpec`, `VoltaEndingSpec`, `SectionRun`, and `groupSectionRuns` (`223 <= 240` LOC); wired `RepeatVoltaSpec.validateMeasureMap` into `EngraverInputSpec` (`376 < 420` LOC); enforced Go-core parity for barline placement, `repeatTimes` `[2..16]` coupling, volta payload rules, and `groupId` contiguity/equality (`F-09N1`, `F-09N3`, `M-19`, `M-20`). |
| **`EM3`** | Done | `web/src/engraver/core/meiSerializer.ts`, `meiSerializer.test.ts` | Emits literal `left="rptstart"`/`"dbl"`, `right="rptend"`/`"rptboth"`/`"dbl"`/`"end"` (no non-MEI `repeatTimes` attr), grouped `<ending n="..." lendsym="angledown" rendsym="angledown|none">` containers with XML-escaped labels, and mid-score `<scoreDef>` before `<ending>` on opening bars and inside `<ending>` on inner bars (`497 <= 500` LOC; `F-09A`, `F-09B`, `F-09C`, `F-09N2`, `F-09N3`). |
| **`EM4`** | Done | `svgGeometryExtractor.test.ts`, `verovioEngraver.test.ts` | Verified zero hit-map pollution from `g.ending`/`g.voltaBracket`/`g.barLine`, rightmost `g.barLine` `contentEndX` preservation on dual-repeat bars, fake-port `HitMapCoverageSpec` rejection for missing events inside `<ending>` (`F-10N1`, `M-21`), and unpoisoned `EngravingSession` rollback on invalid barline/repeat DTOs. |
| **`EM5`** | Done | `gate1-multistaff-verovio.spec.ts` | Added Fixture 8 golden repeats-and-voltas score (`rptstart`, `rptend`, adjacent `rptend`+`rptstart` merge, `rptboth`, `dbl`, `end`, 2-bar closed 1st ending with opening-bar and inner-bar mid-score `<scoreDef>` changes, open `discontinue` 2nd ending, custom `"1., 2."` label); verified offline in Verovio 4.5.1 WASM with 0 warnings and 100% 1:1 hit-map bijection (`F-09C`, `F-10A`, `F-10N1`, `F-10N2`). |
| **`EM6`** | Done | `architectureBoundary.test.ts` | Raised core file ratchet to `>= 18`; enforced literal `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, and `<ending` in `meiSerializer.ts`; verified LOC caps, ISP `<= 4`, zero DOM/WASM/Verovio/adapter/sibling imports, and zero `Rational` duplicates. |

---

## Core Domain LOC & Purity Audit (`web/src/engraver/core/`)

| File | LOC | Limit | Notes |
| :--- | ---: | ---: | :--- |
| `repeats.ts` *(new)* | `223` | `<= 240` | `RepeatVoltaSpec`, `VoltaEndingSpec`, `SectionRun`, `groupSectionRuns` |
| `validate.ts` | `376` | `< 420` | Delegates MeasureMap repeat/volta check to `RepeatVoltaSpec` |
| `hitMapCoverageSpec.ts` | `221` | `< 420` | Unchanged |
| `meiSerializer.ts` | `497` | `<= 500` | Literal `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, `<ending` |
| `ports.ts` | `50` | `<= 500` | Unchanged (all interfaces `<= 4` methods) |
| **Total (`18` files)** | **`3326`** | `<= 500`/file | 0 DOM, 0 WASM, 0 Verovio, 0 adapter/sibling imports |

---

## Verification Oracle Results

| Gate / Command | Result | Key Metrics |
| :--- | :---: | :--- |
| `bizwf ontology check` | **PASS** | `157 files checked`, `0` diagnostics |
| `cd web && npm run typecheck` | **PASS** | `0` TypeScript errors |
| `cd web && npm test -- --run src/engraver/` | **PASS** | `8/8` test files, `74/74` tests passed (`644ms`) |
| `cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` | **PASS** | `1 passed (6.5s)`, `0` external URLs, `0` console/page errors, `0` Verovio 4.5.1 warnings, `rvEventsCount=9`, `rvMeasuresCount=8`, `rvVolta=3`, `rvBarLineTotal=10`, `rvBarLine=7` (adjacent merge verified: `m_rv_3` has `barLines: 1`), `rvEndingEventBoxesOk=true`, `rvMeasureContentBoundsOk=true`, `satbPianoP95=33.40ms`, `stress32P95=91.00ms`, `leakedHosts=0` |

---

## Behavioral Observations

- On Fixture 8 in Verovio 4.5.1 WASM, all 3 `<ending>` containers render visible `g.voltaBracket` elements with positive bounding boxes (`rvVolta=3`).
- Across 8 measures, Verovio produces `10` total `g.barLine` groups (confirming `m_rv_2` `right="rptend"` and `m_rv_3` `left="rptstart"` merge into `1` barline on `m_rv_3`) and `7` non-zero-width `g.barLine` groups corresponding to the 7 styled repeat/double/final barlines (the 3 plain single-line barlines on `m_rv_1`, `m_rv_5`, and `m_rv_7` are vertical paths with zero bounding-box width).
- Opening-bar `<scoreDef keysig="1s"/>` before `<ending>` and inner-bar `<scoreDef keysig="2s" meter.count="3" meter.unit="4"/>` inside `<ending>` both render cleanly with `0` Verovio warnings.

---

## Out-of-Scope Notes

- No changes were made to `web/src/contracts/{commands,engraver,playback,rational,ports,interop,lint,errors}.ts`, `web/src/{editor,playback}/**`, `web/src/engraver/adapters/**`, `web/src/engraver/verovioEngraver.ts`, or `docs/ontology.cue`.

---

## CI Self-Heal Note (Attempt 1/3 — PR #53)

- **Root cause:** GitHub Actions job `build` failed on both PR #53 (`51909533099`, `6266ms`) and `main` (`51909627070`) exclusively in `web/src/core-client/__tests__/gate2Parity.test.ts` test #6 (`8`-score corpus CLI ↔ WASM parity loop hitting Vitest's default `5000ms` per-test timeout; all `8/8` `engraver-mei` test files passed in CI).
- **Minimal fix:** Added explicit `30_000ms` timeout on test #6 in `web/src/core-client/__tests__/gate2Parity.test.ts` (matching repo precedent `168e146` on `beforeAll`). Zero production code or assertions were modified.

---

## Rework Note — Sibling Bounce 1/2 (`web-editor-repeats` WR5 `F-13C`)

- **Reported defect:** Uploading `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl` failed `HitMapCoverageSpec` with `Invalid MeasureHitBox geometry for m_1; Invalid MeasureHitBox geometry for m_18` (`contentStartX > contentEndX`).
- **Root cause (proven in Verovio 4.5.1 WASM):** When measure `m_k` has no right barline and `m_{k+1}` carries `left="rptstart"` (`m_1 -> m_2`, `m_18 -> m_19`), Verovio emits an empty `<g class="barLine"></g>` child. Calling `getBBox()` on an empty `<g>` returns `{ x: 0, y: 0, width: 0, height: 0 }`, which projected to the page margin (`x = 20 < contentStartX`).
- **Minimal fix:** Updated `extractContentEndX` in `web/src/engraver/adapters/svgDomGeometryExtractor.ts` to skip empty (`children.length === 0`) and zero-area (`width <= 0 && height <= 0`) `g.barLine` elements, retain valid zero-width vertical right barlines (`height > 0`), and fall back to `Math.max(contentStartX, measureRect.x + measureRect.width)` when no rendered barline lies at or right of `contentStartX`.
- **Regression tests & verification:**
  - Added unit regression in `web/src/engraver/__tests__/svgGeometryExtractor.test.ts` covering empty `<g class="barLine"></g>`, left-only barlines, and zero-width vertical right barlines (confirmed Red before fix: `expected 20 to be close to 245`).
  - Added plain lead-in bar `m_rv_0` before `m_rv_1` (`left="rptstart"`) in Fixture 8 of `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`.
  - Verified real `joplin-maple-leaf-rag.mxl` import -> Verovio 4.5.1 render (`errMsg: null`, all `85` measures valid), `bizwf ontology check` (`159` files, `0` diagnostics), `npm run typecheck` (`0` errors), `npm test -- --run src/engraver/` (`8/8` files, `75/75` tests), and `gate1-multistaff-verovio.spec.ts` (`1/1` passed in `6.3s`, `rvMeasuresCount=9`, `rvEventsCount=10`, `rvBarLineTotal=11`, `rvBarLine=7`, `rvVolta=3`).

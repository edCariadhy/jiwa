# 06. Software Implementation — `engraver-mei` (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Domain:** `engraver-mei` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Task DAG:** [05b-tasks.md](./05b-tasks.md) | **Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Linked Acceptance Criteria & Mutants:** `AC-9`, `AC-10` (`F-09A`–`F-09D`, `F-09N1`–`F-09N4`, `F-10A`, `F-10N1`–`F-10N2`, `M-19`, `M-20`, `M-21`)

---

## Summary

Implemented exact MEI 5.0 grace-note and grouped-tuplet engraving support across the shared TypeScript contracts and pure `web/src/engraver/core/` domain layer, verified offline against vendored Verovio 4.5.1 WASM in Headless Chromium with **0 warnings**, **0 errors**, and **100% 1:1 hit-map bijection**.

> **Branch note:** Wave 1 sibling `score-core` ran `bizwf handoff` in the shared working directory during execution, committing the initial `engraver-mei` edits alongside `pkg/core/**` in commit `ddf7872` on `epic/grace-notes-and-tuplets/05-score-core-impl`. Final `gate1-multistaff-verovio.spec.ts` adjustments and this artifact are handed off cleanly via `bizwf handoff --domain engraver-mei`.

---

## Completed Tasks (`EM1`–`EM7`)

| Task | Status | Files Modified / Added | Key Behavior & Ratchet |
| :--- | :---: | :--- | :--- |
| **`EM1`** | Done | `web/src/contracts/score.ts`, `web/src/contracts/index.ts` | Added `GraceKind`, `TupletShowNumber`, `GraceMetaDTO`, `TupletMetaDTO`, and optional `grace`/`tuplet` fields on `NoteEventDTO`/`ChordEventDTO` and `tuplet` on `RestEventDTO` (backward compatible). |
| **`EM2`** | Done | `web/src/engraver/core/duration.ts`, `web/src/engraver/core/tupletGrace.ts` (new), `web/src/engraver/core/validate.ts`, `web/src/engraver/core/spanIndex.ts`, `web/src/engraver/index.ts`, `valueObjects.test.ts`, `sessionAndSpecs.test.ts` | Extended `MeiDur` with `"64"` (`1/64`, `3/128`, `7/256`, flagged); added pure `GraceTupletSpec`, `TupletGroupSpec`, `VoiceLayerItem`, and `groupLayerItems` (`275` LOC); wired Go-core parity validation and voice `groupId` contiguity into `EngraverInputSpec` (`374 < 420` LOC); rejected `SpanTie` targeting grace events while keeping all 3 grace-slur topologies. |
| **`EM3`** | Done | `web/src/engraver/core/beaming.ts`, `web/src/engraver/core/metricContext.ts`, `web/src/engraver/core/accidentals.ts`, `beaming.test.ts`, `accidentals.test.ts`, `valueObjects.test.ts` | Grace-safe zero-duration `MetricBeamPolicy` with separate grace `<beam>` runs, main-beam splitting around graces and tuplets, and exact rational offset progression across tuplets (`M-19`); `isWholeBarMRest` rejects tuplet rests and grace bars (`M-20`); `BarAccidentalState` sorts `(onset, graceRank, layerIdx, seqIdx)` (`M-21`). |
| **`EM4`** | Done | `web/src/engraver/core/meiSerializer.ts`, `meiSerializer.test.ts` | Emits literal `grace="acc"` / `grace="unacc"` on `<note>`/`<chord>` (never chord children) and grouped `<tuplet num="..." numbase="..." bracket.visible="..." num.visible="...">` containers using written notehead durations and rest-aware inner beaming, preserving legacy `DurationSpec.wrapXml` fallback when `ev.tuplet` is absent (`450 <= 500` LOC). |
| **`EM5`** | Done | `svgGeometryExtractor.test.ts`, `verovioEngraver.test.ts` | Locked in 1:1 indexing for grace note/chord, tuplet note/rest, and trailing *Nachschlag* with zero `tupletBracket`/`tupletNum`/`__p*` pollution; verified fake-port `HitMapCoverageSpec` rejects missing (`F-10N1`) and zero-area (`F-10N2`) grace boxes without poisoning warm `EngravingSession`. |
| **`EM6`** | Done | `gate1-multistaff-verovio.spec.ts` | Added Fixture 7 golden grace+tuplet score (leading acciaccatura 64th, appoggiatura, 2-note 16th grace beam, grace chord, trailing *Nachschlag*, all 3 grace-slur shapes, cross-voice grace F#4 accidental, beamed/quarter/rest `3:2` triplets, `9:6`, `11:12`, `13:12`) using dyadic fill rests (`1/2` + `1/8`). |
| **`EM7`** | Done | `architectureBoundary.test.ts` | Raised core file ratchet to `>= 17`; enforced literal `grace=`, `grace="acc"`, `grace="unacc"`, and `<tuplet` in `meiSerializer.ts`; verified LOC caps, ISP `<= 4`, zero DOM/adapter/sibling imports, zero `Rational` duplicates, and zero protected-path diffs. |

---

## Core Domain LOC & Purity Audit (`web/src/engraver/core/`)

| File | LOC | Limit | Notes |
| :--- | ---: | ---: | :--- |
| `tupletGrace.ts` *(new)* | `275` | `<= 280` | `GraceTupletSpec`, `TupletGroupSpec`, `groupLayerItems` |
| `validate.ts` | `374` | `< 420` | Unchanged line count; delegates grace/tuplet checks |
| `hitMapCoverageSpec.ts` | `221` | `< 420` | Unchanged |
| `meiSerializer.ts` | `450` | `<= 500` | Literal `grace="acc"`, `grace="unacc"`, `<tuplet` |
| `spanIndex.ts` | `391` | `<= 500` | Rejects `SpanTie` on grace events |
| `accidentals.ts` | `204` | `<= 500` | `(onset, graceRank, layerIdx, seqIdx)` ordering |
| `beaming.ts` | `107` | `<= 500` | Separate grace beams & tuplet boundaries |
| `duration.ts` | `104` | `<= 500` | Added `"64"` plain/dotted/double-dotted |
| `metricContext.ts` | `95` | `<= 500` | Tuplet rest `<mRest>` guard |
| `ports.ts` | `50` | `<= 500` | Unchanged (all interfaces `<= 4` methods) |
| **Total (`17` files)** | **`3054`** | `<= 500`/file | 0 DOM, 0 WASM, 0 Verovio, 0 adapter/sibling imports |

---

## Verification Oracle Results

| Gate / Command | Result | Key Metrics |
| :--- | :---: | :--- |
| `bizwf ontology check` | **PASS** | `149 files checked`, `0` diagnostics |
| `cd web && npm run typecheck` | **PASS** | `0` TypeScript errors |
| `cd web && npm test -- --run src/engraver/` | **PASS** | `8/8` test files, `66/66` tests passed (`844ms`) |
| `cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` | **PASS** | `1 passed (7.5s)`, `0` external URLs, `0` console/page errors, `0` Verovio 4.5.1 warnings, `gtEventsCount=60` (100% 1:1 bijection), `gtTupletVisible=6`, `gtTupletNumVisible=6`, `gtGraceSlurCount=3`, `gtCrossVoiceAccidOnGrace=true`, `gtMainFSharpHasAccid=false` (empty gestural `<g class="accid"></g>` verified), `gtAnchorLeadingOk=true`, `gtAnchorTrailingOk=true`, `leakedHosts=0`, `satbPianoP95=50.10ms`, `stress32P95=97.90ms` |
| Protected paths diff (`origin/main...HEAD`) | **PASS** | `PROTECTED_PATHS_CLEAN` (zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, `go.sum`) |

---

## Behavioral Observations

- Verovio 4.5.1 emits an empty gestural `<g class="accid"></g>` element (no `<use>`/`<path>` child) on `#gt_m1` when `accid.ges="s"` follows an explicit `accid="s"` on `#gt_v2_gf` in voice 2; the Playwright assertion checks `g.accid use, g.accid path` to verify the sharp glyph renders strictly on the grace note and never on the equal-onset main note.
- Verovio 4.5.1 renders the 6 grouped `<tuplet>` containers in Fixture 7 with exact expected child structures: beamed `3:2`/`9:6`/`11:12`/`13:12` as `["tupletNum", "beam"]` (`bracket.visible="false"`), unbeamed quarter `3:2` as `["tupletNum", "tupletBracket", "note", "note", "note"]`, and rest-containing `3:2` as `["tupletNum", "tupletBracket", "note", "rest", "note"]`.
- Existing `5/10` pickup non-dyadic fallback (Fixture 4) and golden expression fixture (Fixture 6) remain 100% green with zero regressions.

---

## Out-of-Scope Notes

- No changes were made to `web/src/contracts/{commands,engraver,playback,rational,ports,interop,lint,errors}.ts`, `web/src/{editor,playback,core-client}/**`, `web/src/engraver/adapters/**`, `web/src/engraver/verovioEngraver.ts`, or `docs/ontology.cue`.

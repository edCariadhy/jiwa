# 06. Software Implementation — `engraver-mei` (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Domain:** `engraver-mei` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md), [05b-tasks.md](./05b-tasks.md), [03c-test-fixtures.md](../../03c-test-fixtures.md), `docs/ontology.cue`  
> **Status:** Complete — Ready for Tier 2 Tech Lead Review (`AC-9`, `AC-10`, Mutants `M-18`–`M-20`)

---

## 1. Summary of Changes

Implemented full articulation, fermata, and ornament contract widening, Go-parity expression validation, deterministic MEI 5.0 serialization, zero hit-map pollution guarantees, offline Verovio 4.5.1 WASM verification, and architecture boundary ratchets strictly within `engraver-mei` blast radius.

| Task | Status | Files Changed | Highlights |
| :--- | :--- | :--- | :--- |
| **EM1** | Done | `web/src/contracts/score.ts`, `web/src/contracts/index.ts` | Added `ArticulationKind`, `FermataKind`, `OrnamentKind` and optional fields on `NoteEventDTO`, `ChordEventDTO`, and `RestEventDTO` (`fermata` only); re-exported from `contracts/index.ts`. |
| **EM2** | Done | `web/src/engraver/core/expression.ts` (new, `177` LOC), `web/src/engraver/core/validate.ts` (`374` LOC), `web/src/engraver/index.ts`, `valueObjects.test.ts`, `sessionAndSpecs.test.ts` | Added immutable `EventExpressionSpec` value object enforcing enum membership (prototype-safe), canonical rank ordering, duplicate rejection (adjacent and non-adjacent), rest prohibition for `articulations`/`ornaments`, and deterministic `fm_`/`tr_`/`tu_`/`mo_` control-ID collision checks against `measureId`, `eventId`, and `spanId`. |
| **EM3** | Done | `web/src/engraver/core/meiSerializer.ts` (`399` LOC), `meiSerializer.test.ts` | Emits literal `<artic artic="..."/>` inside `<note>`/`<chord>` strictly after child `<note>`s and before `<verse>` (never suppressed on tied continuations), and collects `<fermata>`, `<trill>`, `<turn>`, `<mordent>` unconditionally (including whole-bar `<mRest>`) strictly after all `</staff>` blocks. Backward-compatible byte-identical output when fields are omitted. |
| **EM4** | Done | `svgGeometryExtractor.test.ts`, `verovioEngraver.test.ts` | Verified `SvgDomGeometryExtractor` ignores `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent` (in both `g.measure` and defensively in `g.layer`), preserves notehead-centered anchors, and confirmed fake-port expressive renders pass `HitMapCoverageSpec` while invalid expression DTOs abort cleanly without poisoning the warm session. |
| **EM5** | Done | `gate1-multistaff-verovio.spec.ts` | Added Fixture 6 golden expression score covering all 4 articulations individually and stacked with `<verse>`, `normal`/`angled`/`square` fermatas on note/chord/quarter-rest/two-staff `<mRest>`, and `trill`/`turn`/`mordent` in offline vendored Verovio 4.5.1 WASM with `0` warnings and 1:1 hit-map bijection. |
| **EM6** | Done | `architectureBoundary.test.ts` | Raised core file count ratchet (`>= 16`) and locked in literal `<artic`, `<fermata`, `<trill`, `<turn`, and `<mordent` checks inside `meiSerializer.ts`, `< 420` LOC on `validate.ts`/`hitMapCoverageSpec.ts`, `<= 500` LOC on all core files, and ISP `<= 4` methods on `core/ports.ts`. |

---

## 2. Invariant & File-Size Ratchet Check

| File | LOC | Hard Cap | Status |
| :--- | ---: | ---: | :--- |
| `web/src/engraver/core/expression.ts` | 177 | `<= 180` | PASS |
| `web/src/engraver/core/validate.ts` | 374 | `< 420` | PASS |
| `web/src/engraver/core/meiSerializer.ts` | 399 | `<= 500` | PASS |
| `web/src/engraver/core/hitMapCoverageSpec.ts` | 221 | `< 420` | PASS |

- `web/src/engraver/core/ports.ts`: untouched (`<= 4` methods per interface).
- `docs/ontology.cue`, `web/src/contracts/{commands,engraver,playback,rational,ports,interop,lint,errors}.ts`, `web/src/{editor,playback,core-client}/**`, `testdata/corpus/**`, `scripts/**`: untouched by `engraver-mei`.

---

## 3. Verification Evidence

All oracle checks passed with exit code `0`, `0` errors, and `0` warnings:

- **Ontology check:** `bizwf ontology check` → `OK    ontology check passed (139 files checked)`
- **Typecheck (EM1 & EM6):** `cd web && npm run typecheck` → `tsc --noEmit` (`0` errors)
- **Engraver Vitest suite (EM2–EM4 & EM6):** `cd web && npm test -- --run src/engraver/` → `8 passed (8)`, `56 passed (56)` (`537ms`)
  - `architectureBoundary.test.ts`: `3/3`
  - `accidentals.test.ts`: `5/5`
  - `beaming.test.ts`: `7/7`
  - `valueObjects.test.ts`: `17/17`
  - `verovioEngraver.test.ts`: `5/5`
  - `meiSerializer.test.ts`: `10/10`
  - `sessionAndSpecs.test.ts`: `6/6`
  - `svgGeometryExtractor.test.ts`: `3/3`
- **Offline Chromium Verovio 4.5.1 WASM gate (EM5 & EM6):** `cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` → `1 passed (6.0s)`
  - `satbPianoP95=31.90ms` (`< 80ms`), `stress32P95=92.10ms` (`< 180ms`), `satbPianoSystems=2`, `satbPianoStaves=12`, `paginatedPages=1`
  - `externalUrls=[]`, `runtimeErrors=[]`, `runtimeWarnings=[]`
  - Fixture 6 golden expression: `exprEventsCount=13` (1:1 bijection), `exprArticVisible >= 6`, `exprFermataVisible=6`, `exprTrillVisible=1`, `exprTurnVisible=1`, `exprMordentVisible=1`, `exprPollutedKeys=[]`, `leakedHosts=0`

---

## 4. Non-Blocking Notes for Tech Lead Review

- `expression.ts` is kept pure and zero-dependency; `EventExpressionSpec.validateEvent` handles prototype-key strings safely via `Object.prototype.hasOwnProperty.call`.
- Concurrent sibling work (`score-core`) was active in the shared working directory under `pkg/core/**`; this slice's diff is strictly confined to `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`, and this artifact.

# 05b. Implementation Task DAG — `engraver-mei` (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Domain:** `engraver-mei` (Wave 1 — parallel with `score-core`)  
> **Exclusive Write Scope:** `web/src/contracts/score.ts`, `web/src/contracts/index.ts`, `web/src/engraver/**`  
> **Must Never Touch:** `web/src/contracts/{commands,engraver,playback,rational,ports,interop,lint,errors}.ts`, `web/src/{editor,playback,core-client}/**`, `pkg/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `EM1 -> EM2 -> EM3 -> EM4 -> EM5 -> EM6`.

- `EM1` adds backward-compatible optional expression types and fields (`ArticulationKind`, `FermataKind`, `OrnamentKind`) to `web/src/contracts/{score,index}.ts` and verifies full-repo TypeScript compilation immediately.
- `EM2` implements the pure `EventExpressionSpec` value object (`web/src/engraver/core/expression.ts`) and wires Go-parity expression validation and control-ID collision checks into `EngraverInputSpec` (`validate.ts < 420` LOC).
- `EM3` upgrades `MeiSerializer` (`<= 500` LOC) to emit literal `<artic>` inside `<note>`/`<chord>` (before `<verse>`, including tied continuations) and measure-level `<fermata>`, `<trill>`, `<turn>`, and `<mordent>` after `</staff>` (including whole-bar `<mRest>`).
- `EM4` locks in zero hit-map pollution (`M-20`) and fake-port `HitMapCoverageSpec` / unpoisoned rollback guarantees in `svgGeometryExtractor.test.ts` and `verovioEngraver.test.ts`.
- `EM5` runs the offline Headless Chromium vendored Verovio 4.5.1 WASM gate on a golden expression fixture covering all 4 articulations, stacked articulations + lyrics, note/chord/rest/`<mRest>` fermatas (`normal`/`angled`/`square`), and `trill`/`turn`/`mordent` with `0` Verovio warnings and 100% 1:1 hit-map bijection.
- `EM6` updates `architectureBoundary.test.ts` ratchets (literal `<artic`/`<fermata`/ornament tags in `meiSerializer.ts`, LOC caps, ISP `<= 4`) and executes the full ontology, typecheck, Vitest, and Verovio Playwright regression gate.

---

### `EM1` — Widen Wave 1 Score Expression Contracts (`ArticulationKind`, `FermataKind`, `OrnamentKind`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/contracts/score.ts`
  - `web/src/contracts/index.ts`
- **oracle:**
  ```bash
  cd web && npm run typecheck
  ```
- **done_when:**
  - `web/src/contracts/score.ts` exports `ArticulationKind = "staccato" | "accent" | "marcato" | "tenuto"`, `FermataKind = "normal" | "angled" | "square"`, and `OrnamentKind = "trill" | "turn" | "mordent"`.
  - Adds optional `readonly articulations?: readonly ArticulationKind[]`, `readonly fermata?: FermataKind`, and `readonly ornaments?: readonly OrnamentKind[]` on `NoteEventDTO` and `ChordEventDTO`, and adds optional `readonly fermata?: FermataKind` (only) on `RestEventDTO`.
  - `web/src/contracts/index.ts` re-exports `ArticulationKind`, `FermataKind`, and `OrnamentKind` from `./score`.
  - `web/src/contracts/commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, and all sibling domains remain untouched, and `cd web && npm run typecheck` exits `0` with zero errors.

---

### `EM2` — Implement `EventExpressionSpec` Value Object & Wire `EngraverInputSpec` Validation Parity (`< 420` LOC)

- **deps:** `["EM1"]`
- **blast_radius:**
  - `web/src/engraver/core/expression.ts`
  - `web/src/engraver/core/validate.ts`
  - `web/src/engraver/index.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
  - `web/src/engraver/__tests__/sessionAndSpecs.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/valueObjects.test.ts src/engraver/__tests__/sessionAndSpecs.test.ts
  ```
- **done_when:**
  - `web/src/engraver/core/expression.ts` (`<= 180` LOC, zero DOM/adapter/sibling imports) exports immutable value object `EventExpressionSpec` plus `MeiArticToken`, `MeiFermataShape`, `FermataControlDescriptor`, and `OrnamentControlDescriptor`.
  - `EventExpressionSpec.validateEvent` enforces Go-core parity (`F-09N1`): validates enum membership, enforces strict canonical order (`staccato < accent < marcato < tenuto`; `trill < turn < mordent`) rejecting duplicates and unsorted slices, rejects non-empty or non-array `articulations`/`ornaments` on `KindRest`, and accepts `fermata` (`normal`, `angled`, `square`) on `note`, `chord`, and `rest`.
  - `EventExpressionSpec.collectControlIds` produces deterministic `fm_`, `tr_`, `tu_`, and `mo_` IDs, and `EngraverInputSpec` rejects any score where a generated control ID collides with an existing `measureId`, `eventId`, or `spanId` (`F-09N3`).
  - `web/src/engraver/core/validate.ts` stays strictly `< 420` LOC (`F-09N2`), `web/src/engraver/index.ts` re-exports `EventExpressionSpec` and its descriptor types, and `valueObjects.test.ts` + `sessionAndSpecs.test.ts` cover all positive and negative validation and collision cases.

---

### `EM3` — Upgrade `MeiSerializer` with Child `<artic>` & Measure-Level `<fermata>`, `<trill>`, `<turn>`, `<mordent>` (`<= 500` LOC)

- **deps:** `["EM2"]`
- **blast_radius:**
  - `web/src/engraver/core/meiSerializer.ts`
  - `web/src/engraver/__tests__/meiSerializer.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/meiSerializer.test.ts
  ```
- **done_when:**
  - `MeiSerializer` emits `<artic artic="..."/>` (`staccato -> stacc`, `accent -> acc`, `marcato -> marc`, `tenuto -> ten`, space-separated in canonical order) inside `<note>` and `<chord>` strictly after child `<note>`s and strictly before `<verse>` (`F-09A`, kills `M-18`), and does NOT suppress `<artic>`, `<fermata>`, or ornaments on tied-continuation notes.
  - `MeiSerializer` unconditionally walks all events in `voice.events` (including whole-bar `<mRest>` before the `isWholeBarMRest` branch) and emits measure-level control events strictly after all `</staff>` elements inside `<measure>` (`F-09B`, `F-09C`, kills `M-19`):
    - `<fermata xml:id="fm_${evId}" staff="${staffN}" startid="#${evId}" form="norm"[ shape="angular|square"] place="above"/>`
    - `<trill xml:id="tr_${evId}" staff="${staffN}" startid="#${evId}" place="above"/>`
    - `<turn xml:id="tu_${evId}" staff="${staffN}" startid="#${evId}" form="upper" place="above"/>`
    - `<mordent xml:id="mo_${evId}" staff="${staffN}" startid="#${evId}" form="lower" place="above"/>`
  - Literal `<artic`, `<fermata`, `<trill`, `<turn`, and `<mordent` tags live directly inside `meiSerializer.ts` (satisfying `scripts/goal-corpus-oracle.sh` Pillar 4) and `meiSerializer.ts` stays strictly `<= 500` LOC (`F-09N2`).
  - `meiSerializer.test.ts` verifies `F-09A` (stacked `<artic>` on note and chord before `<verse>`, plus tied-continuation `<artic>`), `F-09B` (all 3 fermata shapes and all 3 ornaments after `</staff>`), `F-09C` (Weber m37 `<mRest>` + quarter `<rest>` fermatas across two staves), and `F-09N3` (deterministic non-colliding IDs).

---

### `EM4` — Lock In Zero Hit-Map Pollution & Fake-Port Rollback Tests (`F-10N1`, `F-10N2`, `M-20`)

- **deps:** `["EM3"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`
  - `web/src/engraver/__tests__/verovioEngraver.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/svgGeometryExtractor.test.ts src/engraver/__tests__/verovioEngraver.test.ts
  ```
- **done_when:**
  - `svgGeometryExtractor.test.ts` adds mock SVG tests containing `<g class="artic">` inside `g.note`/`g.chord` plus `<g id="fm_*" class="fermata">`, `<g id="tr_*" class="trill">`, `<g id="tu_*" class="turn">`, and `<g id="mo_*" class="mordent">` (both inside `g.measure` and defensively inside `g.layer`), asserting zero extra entries in `rawPage.events` (`F-10N1`, kills `M-20`), exact `eventId` cardinality (`F-10N2`), and unchanged notehead-centered `anchorX`/`noteheadCenterY`.
  - `verovioEngraver.test.ts` verifies rendering an expressive score (including `<mRest>` fermata) via fake ports passes `HitMapCoverageSpec` (`hitMap.size === totalAstEvents`) and verifies invalid expression DTOs reject with `ErrInvalidScoreInput` while leaving the warm session unpoisoned (`abortRender`).

---

### `EM5` — Offline Headless Chromium Verovio 4.5.1 WASM Golden Expression Gate (`F-09C`, `F-10A`, `F-10N1`, `F-10N2`, `M-18`–`M-20`)

- **deps:** `["EM4"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`
- **oracle:**
  ```bash
  cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - Extends `gate1-multistaff-verovio.spec.ts` with a golden expression score containing: (a) all 4 articulations individually and stacked (`["staccato", "accent", "marcato", "tenuto"]`) on both `<note>` and `<chord>` with `<verse>` lyrics; (b) `normal`, `angled`, and `square` fermatas across `<note>`, `<chord>`, quarter `<rest>`, and two-staff Weber-m37 whole-bar `<mRest>` + quarter `<rest>`; and (c) `trill`, `turn`, and `mordent` ornaments.
  - Renders offline in vendored `verovio@4.5.1` WASM with **`0` Verovio console warnings**, `0` page/console errors, and `0` external network requests (`F-09C`, `F-10A`).
  - Asserts rendered SVG DOM contains visible `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent` elements with non-empty glyph children (`use`/`path`) and positive bounding boxes (`F-10A`).
  - Asserts 100% 1:1 `HitMapCoverageSpec` bijection (`rendered.events.size === totalAstEvents`, `F-10N2`), zero `fm_`/`tr_`/`tu_`/`mo_` keys in `rendered.events` (`F-10N1`, kills `M-20`), and zero regressions across Fixtures 1–5.

---

### `EM6` — Architecture Boundary Ratchets, Ontology Check & Full Engraver Regression Suite (`F-09N2`, `F-10A`)

- **deps:** `["EM5"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/architectureBoundary.test.ts`
- **oracle:**
  ```bash
  bizwf ontology check && cd web && npm run typecheck && npm test -- --run src/engraver/ && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - `architectureBoundary.test.ts` enforces: (a) `meiSerializer.ts` contains literal `<artic`, `<fermata`, and `/<(trill|turn|mordent)\b/`; (b) all `>= 16` files under `web/src/engraver/core/**` stay `<= 500` LOC with `0` DOM/WASM/Verovio/adapter/sibling imports; (c) `validate.ts` and `hitMapCoverageSpec.ts` stay strictly `< 420` LOC (`F-09N2`); (d) every interface in `core/ports.ts` stays `<= 4` methods (ISP); (e) zero `Rational` duplicates and zero external URLs.
  - `bizwf ontology check` exits `0` with zero diagnostics and zero edits to protected or out-of-scope files (`docs/ontology.cue`, `commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, sibling domains, `pkg/**`, `testdata/corpus/**`, `scripts/**`).
  - `npm run typecheck`, `npm test -- --run src/engraver/`, and `npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` all pass with `0` failures, `0` warnings, and `0` skipped tests.

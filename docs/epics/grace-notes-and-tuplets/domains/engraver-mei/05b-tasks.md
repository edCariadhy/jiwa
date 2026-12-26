# 05b. Implementation Task DAG — `engraver-mei` (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Domain:** `engraver-mei` (Wave 1 — parallel with `score-core`)  
> **Exclusive Write Scope:** `web/src/contracts/score.ts`, `web/src/contracts/index.ts`, `web/src/engraver/**`  
> **Must Never Touch:** `web/src/contracts/{commands,engraver,playback,rational,ports,interop,lint,errors}.ts`, `web/src/{editor,playback,core-client}/**`, `pkg/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `EM1 -> EM2 -> EM3 -> EM4 -> EM5 -> EM6 -> EM7`.

- `EM1` adds backward-compatible optional grace and tuplet DTO types and fields (`GraceKind`, `TupletShowNumber`, `GraceMetaDTO`, `TupletMetaDTO`) to `web/src/contracts/{score,index}.ts` and verifies full-repo TypeScript compilation immediately.
- `EM2` extends `DurationSpec` with `"64"`, implements the pure `web/src/engraver/core/tupletGrace.ts` module (`GraceTupletSpec`, `TupletGroupSpec`, `groupLayerItems`), wires Go-parity validation and voice `groupId` contiguity into `EngraverInputSpec` (`validate.ts < 420` LOC), and bans `SpanTie` on grace events in `SpanIndex`.
- `EM3` upgrades `MetricBeamPolicy` (zero-duration grace-safe partitioning, separate grace `<beam>` runs, main-beam splitting around graces and tuplets), `MetricContext.isWholeBarMRest` (tuplet-rest and grace-bar guards), and `BarAccidentalState.resolveMeasureVoices` (`(onset, graceRank, layerIdx, seqIdx)` ordering).
- `EM4` upgrades `MeiSerializer` (`<= 500` LOC) to emit literal `grace="acc"` / `grace="unacc"` on grace `<note>`/`<chord>` and grouped `<tuplet num="..." numbase="..." bracket.visible="..." num.visible="...">` containers using written durations and written-duration inner beaming while preserving legacy `DurationSpec.wrapXml` fallback when `tuplet` metadata is absent.
- `EM5` locks in zero hit-map pollution (`M-20`), grace/tuplet geometry anchoring (`F-10N1`, `F-10N2`), and fake-port `HitMapCoverageSpec` / unpoisoned error-rollback guarantees in `svgGeometryExtractor.test.ts` and `verovioEngraver.test.ts`.
- `EM6` runs the offline Headless Chromium vendored Verovio 4.5.1 WASM gate (`gate1-multistaff-verovio.spec.ts`) on a golden grace-and-tuplet fixture covering leading acciaccatura/appoggiatura, 2-note grace beam, 64th grace, grace chord, trailing *Nachschlag*, all 3 grace-slur shapes, `3:2` beamed/unbeamed/rest tuplets, `9:6`, `11:12`, `13:12`, and cross-voice grace accidentals with `0` Verovio warnings and 100% 1:1 hit-map bijection.
- `EM7` updates `architectureBoundary.test.ts` ratchets (literal `grace=`, `grace="acc"`, `grace="unacc"`, `<tuplet` in `meiSerializer.ts`; `>= 17` core files; LOC caps `< 420` / `<= 500`; ISP `<= 4`) and executes the full ontology, typecheck, Vitest, and Verovio Playwright regression gate.

---

### `EM1` — Widen Wave 1 Score Grace & Tuplet Contracts (`GraceMetaDTO`, `TupletMetaDTO`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/contracts/score.ts`
  - `web/src/contracts/index.ts`
- **oracle:**
  ```bash
  cd web && npm run typecheck
  ```
- **done_when:**
  - `web/src/contracts/score.ts` exports `GraceKind = "acciaccatura" | "appoggiatura"`, `TupletShowNumber = "actual" | "both" | "none"`, `GraceMetaDTO` (`kind`, `displayDuration`), and `TupletMetaDTO` (`groupId`, `actualNotes`, `normalNotes`, `writtenDuration`, optional `bracket`, optional `showNumber`).
  - Adds optional `readonly grace?: GraceMetaDTO` and `readonly tuplet?: TupletMetaDTO` on `NoteEventDTO` and `ChordEventDTO`, and optional `readonly tuplet?: TupletMetaDTO` (only — no `grace`) on `RestEventDTO`.
  - `web/src/contracts/index.ts` re-exports `GraceKind`, `GraceMetaDTO`, `TupletMetaDTO`, and `TupletShowNumber` from `./score`.
  - `web/src/contracts/commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, and all sibling domains remain untouched, and `cd web && npm run typecheck` exits `0` with zero errors.

---

### `EM2` — Extend `DurationSpec` (`"64"`), Implement `tupletGrace.ts`, Wire `EngraverInputSpec` (`< 420` LOC) & `SpanIndex` Grace-Tie Ban

- **deps:** `["EM1"]`
- **blast_radius:**
  - `web/src/engraver/core/duration.ts`
  - `web/src/engraver/core/tupletGrace.ts`
  - `web/src/engraver/core/validate.ts`
  - `web/src/engraver/core/spanIndex.ts`
  - `web/src/engraver/index.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
  - `web/src/engraver/__tests__/sessionAndSpecs.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/valueObjects.test.ts src/engraver/__tests__/sessionAndSpecs.test.ts
  ```
- **done_when:**
  - `DurationSpec` supports `MeiDur` `"64"` (`1/64`, `3/128`, `7/256`) and returns `true` from `isFlagged()` for `"8" | "16" | "32" | "64"` when non-tuplet, while keeping `wrapXml` intact for legacy non-dyadic fallback.
  - `web/src/engraver/core/tupletGrace.ts` (`<= 280` LOC, zero DOM/adapter/sibling imports) exports `GraceTupletSpec`, `TupletGroupSpec`, `VoiceLayerItem`, and `groupLayerItems`.
  - `GraceTupletSpec.validateEvent` and `validateVoiceTupletGroups` enforce Go-core parity (`F-09N1`):
    - Rejects grace on `rest`, non-zero grace duration, invalid `grace.kind`, non-dyadic/out-of-range `displayDuration` (allows `1/4..1/64` + single-dotted), and grace carrying `lyrics`, `fermata`, or `tuplet`.
    - Rejects empty `groupId`, `actualNotes < 2`, `normalNotes < 1`, non-dyadic `writtenDuration`, mismatched `duration !== writtenDuration * normalNotes / actualNotes` (e.g., `341/4096`), invalid `bracket`/`showNumber`, non-contiguous reuse of `groupId`, and ratio mismatch within a `groupId`.
    - Accepts `3:2` (`1/12`), `9:6` (`1/24`), `11:12` (`3/88`), `13:12` (`3/104`) on notes, chords, and rests.
  - `SpanIndex.fromScore` rejects `SpanTie` targeting any grace event while accepting grace-to-main, grace-to-grace, and main-to-trailing-grace `SpanSlur` spans.
  - `web/src/engraver/core/validate.ts` stays strictly `< 420` LOC (`F-09D`), `web/src/engraver/index.ts` re-exports `GraceTupletSpec`, `TupletGroupSpec`, `groupLayerItems`, and `VoiceLayerItem`, and Vitest covers all positive/negative cases.

---

### `EM3` — Upgrade `MetricBeamPolicy`, `MetricContext.isWholeBarMRest`, and `BarAccidentalState` Grace Precedence (`M-19`–`M-21`)

- **deps:** `["EM2"]`
- **blast_radius:**
  - `web/src/engraver/core/beaming.ts`
  - `web/src/engraver/core/metricContext.ts`
  - `web/src/engraver/core/accidentals.ts`
  - `web/src/engraver/__tests__/beaming.test.ts`
  - `web/src/engraver/__tests__/accidentals.test.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/beaming.test.ts src/engraver/__tests__/accidentals.test.ts src/engraver/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `MetricBeamPolicy.partitionVoiceEvents` handles `0/1` grace events without throwing, wraps 2+ consecutive flagged grace events (`1/8..1/64`, plain/single-dotted) into their own `<beam>` separate from main-note beams, emits unflagged quarter grace notes as `single`, splits main-note beams around any intervening grace event (`F-09A`, kills `M-19`), and breaks main-note beams around `ev.tuplet !== undefined` events while still advancing exact rational `offset` across tuplets.
  - `MetricContext.isWholeBarMRest` returns `false` when the rest carries `tuplet` metadata or when the voice contains any grace event (`F-09C`, `F-09N2`, kills `M-20`).
  - `BarAccidentalState.resolveMeasureVoices` sorts cross-voice events by `(onset, graceRank, layerIdx, seqIdx)` (`graceRank = ev.grace ? -1 : 1`), resolving cross-voice leading grace accidentals strictly before equal-onset main notes and resolving trailing *Nachschlag* notes after all metric notes (`F-09C`, kills `M-21`).
  - `beaming.test.ts`, `accidentals.test.ts`, and `valueObjects.test.ts` assert every edge case with `0` failures.

---

### `EM4` — Upgrade `MeiSerializer` with Literal `grace="acc|unacc"` & Grouped `<tuplet>` Containers (`<= 500` LOC)

- **deps:** `["EM3"]`
- **blast_radius:**
  - `web/src/engraver/core/meiSerializer.ts`
  - `web/src/engraver/__tests__/meiSerializer.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/meiSerializer.test.ts
  ```
- **done_when:**
  - `MeiSerializer` emits literal `grace="acc"` (acciaccatura) and `grace="unacc"` (appoggiatura) directly inside `meiSerializer.ts` on `<note>` and `<chord>` (never on chord child `<note>`s) with written `dur` (`"4".."64"`) and optional `dots`, separate grace `<beam>` runs, split main-note beams around grace notes, trailing *Nachschlag* notes, and original `xml:id="${ev.eventId}"` (`F-09A`, `F-09N3`, kills `M-19`).
  - `MeiSerializer` pipes `beamPolicy.partitionVoiceEvents(...)` through `groupLayerItems(...)` and emits one grouped `<tuplet num="..." numbase="..." bracket.visible="..." num.visible="...">` container per contiguous `tuplet.groupId` (`F-09B`, kills `M-20`):
    - Serializes every member using written `dur`/`dots` from `tuplet.writtenDuration` (never scaled `ev.duration`).
    - Defaults `bracket.visible="false"` for continuously beamed pitched groups and `"true"` when unbeamed (e.g., quarter-note triplets) or containing a tuplet rest, honoring explicit `tuplet.bracket` and `tuplet.showNumber` (`"actual" | "both" | "none"`).
    - Breaks inner `<beam>` at tuplet rests without closing `<tuplet>`.
    - Preserves legacy `DurationSpec.wrapXml` fallback strictly for non-dyadic events without `ev.tuplet`.
  - `meiSerializer.ts` stays strictly `<= 500` LOC (`F-09D`).
  - `meiSerializer.test.ts` verifies `F-09A`, `F-09B`, `F-09C`, `F-09N2`, `F-09N3`, all 4 corpus ratios (`3:2`, `9:6`, `11:12`, `13:12`), quarter-note triplet unbeamed rendering, grace chords, all 3 grace-slur shapes, and unchanged legacy `5/10` non-dyadic fallback.

---

### `EM5` — Lock In Zero Hit-Map Pollution, Monotonic Grace Anchors & Fake-Port Rollback Tests (`F-10N1`, `F-10N2`, `M-20`)

- **deps:** `["EM4"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`
  - `web/src/engraver/__tests__/verovioEngraver.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/svgGeometryExtractor.test.ts src/engraver/__tests__/verovioEngraver.test.ts
  ```
- **done_when:**
  - `svgGeometryExtractor.test.ts` adds mock SVG tests containing grace `<g id="ev_g" class="note">`, grace `<g id="ev_gc" class="chord">` (with child `ev_gc__p0`/`ev_gc__p1`), and `<g class="tuplet">` containing `<g class="tupletBracket">`, `<g class="tupletNum">`, `<g class="beam">`, tuplet notes, and tuplet rests — asserting `0` extra wrapper entries in `rawPage.events`, exact `eventId` 1:1 cardinality, and strictly increasing `anchorX` across leading grace -> host note -> trailing *Nachschlag*.
  - `verovioEngraver.test.ts` verifies rendering a grace+tuplet score via fake ports passes `HitMapCoverageSpec` (`hitMap.size === totalAstEvents`), verifies `HitMapCoverageSpec` rejects missing grace `eventId` (`F-10N1`) and zero-area bbox (`F-10N2`), and verifies invalid grace/tuplet DTOs reject with `ErrInvalidScoreInput` while leaving the warm `EngravingSession` unpoisoned (`abortRender`).

---

### `EM6` — Offline Headless Chromium Verovio 4.5.1 WASM Golden Grace & Tuplet Gate (`F-09N4`, `F-10A`, `M-19`–`M-21`)

- **deps:** `["EM5"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`
- **oracle:**
  ```bash
  cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - Extends `gate1-multistaff-verovio.spec.ts` with a golden grace-notes-and-tuplets score covering:
    1. Leading acciaccatura (`grace="acc"`), leading appoggiatura (`grace="unacc"`), 2-note 16th grace `<beam>`, 64th grace note, grace chord, and trailing bar-end *Nachschlag* (including rest + trailing grace).
    2. All 3 grace-slur topologies (grace-to-main at equal beat, grace-to-grace at equal beat, main-to-trailing-grace).
    3. Grouped `3:2` beamed eighth triplet, `3:2` unbeamed quarter-note triplet, `3:2` triplet containing an eighth rest (Weber m81/m83 pattern), `9:6`, `11:12`, and `13:12` tuplets.
    4. Cross-voice grace accidental on equal beat onset (`F-09C`, kills `M-21`).
  - Renders offline in vendored `verovio@4.5.1` WASM with **`0` Verovio console warnings** (`F-09N4`), `0` page/console errors, and `0` external network requests.
  - Asserts rendered SVG DOM contains visible grace note elements, `g.tuplet`, and `g.tupletNum` groups with positive bounding boxes (`F-10A`).
  - Asserts 100% 1:1 `HitMapCoverageSpec` bijection (`rendered.events.size === totalAstEvents`) and strictly monotonically increasing `anchorX` across leading grace -> main note and main note -> trailing *Nachschlag* (`F-10A`), with zero regressions across Fixtures 1–6 (including `5/10` non-dyadic pickup and expression golden fixture).

---

### `EM7` — Architecture Boundary Ratchets, Ontology Check & Full Engraver Regression Suite (`F-09D`, `F-10A`)

- **deps:** `["EM6"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/architectureBoundary.test.ts`
- **oracle:**
  ```bash
  bizwf ontology check && cd web && npm run typecheck && npm test -- --run src/engraver/ && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - `architectureBoundary.test.ts` enforces: (a) `meiSerializer.ts` contains literal `grace=`, `grace="acc"`, `grace="unacc"`, and `<tuplet` (alongside existing `<chord`, `<artic`, `<fermata`, `<trill`, `<turn`, `<mordent`); (b) all `>= 17` files under `web/src/engraver/core/**` stay `<= 500` LOC with `0` DOM/WASM/Verovio/adapter/sibling imports; (c) `validate.ts` and `hitMapCoverageSpec.ts` stay strictly `< 420` LOC (`F-09D`); (d) every interface in `core/ports.ts` stays `<= 4` methods (ISP); (e) zero `Rational` duplicates and zero external URLs.
  - `bizwf ontology check` exits `0` with zero diagnostics and zero edits to protected or out-of-scope files (`docs/ontology.cue`, `commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, sibling domains, `pkg/**`, `testdata/corpus/**`, `scripts/**`).
  - `npm run typecheck`, `npm test -- --run src/engraver/`, and `npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` all pass with `0` failures, `0` warnings, and `0` skipped tests.

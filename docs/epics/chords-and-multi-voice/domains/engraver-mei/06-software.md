# 06. Software Implementation — `engraver-mei` (`chords-and-multi-voice`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Domain:** `engraver-mei` (Wave 1 — `web/src/contracts/{score,engraver,index}.ts`, `web/src/engraver/**`)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Task DAG:** [05b-tasks.md](./05b-tasks.md) | **Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete & Oracle-Verified (`ready_for_review`)

---

## 1. Summary of Changes (`EM1`–`EM7`)

| Task | Status | Summary |
| :--- | :---: | :--- |
| **`EM1`** | Done | Widened `web/src/contracts/score.ts` (`VoiceSlot = 0 \| 1 \| 2 \| 3`, `ChordEventDTO`, `TieSpanDTO` with optional `tiePitch`), `web/src/contracts/engraver.ts` (`LayerN = 1 \| 2 \| 3 \| 4`, `EventHitBox.layerN`), `web/src/contracts/index.ts` re-exports, and `web/src/engraver/core/errors.ts` (`RawEventGeometry.layerN`). |
| **`EM2`** | Done | Extracted `HitMapCoverageSpec`, `HitMapCoverageCandidate`, and `validateHitMapCoverage` into `web/src/engraver/core/hitMapCoverageSpec.ts` (re-exported from `validate.ts`, updated import in `hitMapNormalizer.ts`). Upgraded `EngraverInputSpec` (`MAX_VOICES_PER_STAFF = 4`, disjoint `rest`/`note`/`chord`, strict ascending chord MIDI, `A0..C8` bounds). Upgraded `SpanIndex` with `computeMidiPitch`, `chordNoteXmlId`, `voiceSlot ∈ 0..3`, non-tie `tiePitch` rejection, rest-endpoint rejection, per-MIDI non-branching, partial chord `<tie>` child-note anchors (`#${eventId}__p${idx}`), and two-pass fully-tied lyrics guard. |
| **`EM3`** | Done | Upgraded `BarAccidentalState` (`core/accidentals.ts`) with pure `resolveChord(pitches)` and 4-layer chronological `resolveMeasureVoices(voices)` returning `resolvedChordByEventId` with octave isolation and same-octave split-alter explicit `@accid` emission. Upgraded `MetricBeamPolicy` (`core/beaming.ts`) with `PitchedEventDTO = NoteEventDTO \| ChordEventDTO` to beam mixed `<chord>`/`<note>` flagged non-tuplet runs. |
| **`EM4`** | Done | Upgraded `MeiSerializer` (`core/meiSerializer.ts`) to serialize `<chord xml:id>` with ordered child `<note xml:id="${eventId}__p${idx}"/>` elements, direct child `<verse>/<syl>` lyrics guarded by `isTiedContinuation`, alternating 4-layer stems (`1`/`3`: `up`, `2`/`4`: `down`), and zero `<mRest>` on `2..4`-voice bars. Re-exported `chordNoteXmlId`, `computeMidiPitch`, and `PitchedEventDTO` from `web/src/engraver/index.ts`. |
| **`EM5`** | Done | Upgraded `SvgDomGeometryExtractor` (`adapters/svgDomGeometryExtractor.ts`) to validate `layerN ∈ 1..4`, query `[id].chord, [id].note, [id].rest, [id].mRest` excluding nested `g.chord g.note` (keeping `svgMarkup` DOM intact), and compute chord `anchorX`/`noteheadCenterY` from `.notehead` bounds via the `O(1)` page CTM cache. |
| **`EM6`** | Done | Extended `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts` with a golden 4-voice + 4-tone-chord + partial-tie + `[F#4, F♮5]` + chord-lyric + beamed-chord score rendered offline in vendored `verovio@4.5.1` WASM. Verified `0` external URLs, `0` console/page errors, `0` Verovio warnings, non-empty `<g class="tie"><path/></g>`, 1:1 hit-map bijection, intact DOM `g.note`, and zero leaked `__p*` IDs. |
| **`EM7`** | Done | Updated `web/src/engraver/__tests__/architectureBoundary.test.ts` to assert `>= 15` pure core files, `<= 500 LOC` ceiling (`validate.ts` and `hitMapCoverageSpec.ts` `< 420 LOC`), zero `/\.voices\.length\s*>\s*2\b/` in `validate.ts`, `<chord` in `meiSerializer.ts`, ISP `<= 4` methods per port interface, zero `Rational` duplicates, and zero external URLs. |

---

## 2. Blast Radius & Modified Files

### Production Code
- `web/src/contracts/score.ts`
- `web/src/contracts/engraver.ts`
- `web/src/contracts/index.ts`
- `web/src/engraver/core/errors.ts`
- `web/src/engraver/core/spanIndex.ts`
- `web/src/engraver/core/hitMapCoverageSpec.ts` *(new)*
- `web/src/engraver/core/validate.ts`
- `web/src/engraver/core/hitMapNormalizer.ts`
- `web/src/engraver/core/accidentals.ts`
- `web/src/engraver/core/beaming.ts`
- `web/src/engraver/core/meiSerializer.ts`
- `web/src/engraver/adapters/svgDomGeometryExtractor.ts`
- `web/src/engraver/index.ts`

### Tests
- `web/src/engraver/__tests__/valueObjects.test.ts`
- `web/src/engraver/__tests__/sessionAndSpecs.test.ts`
- `web/src/engraver/__tests__/accidentals.test.ts`
- `web/src/engraver/__tests__/beaming.test.ts`
- `web/src/engraver/__tests__/meiSerializer.test.ts`
- `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`
- `web/src/engraver/__tests__/verovioEngraver.test.ts`
- `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`
- `web/src/engraver/__tests__/architectureBoundary.test.ts`

### Out-of-Scope Confirmation
Zero edits made by `engraver-mei` to `web/src/contracts/{commands,playback,rational,ports,interop,lint,errors}.ts`, `web/src/{editor,playback,core-client}/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, or `go.sum`. (Concurrent `pkg/core/**` edits visible in the shared working tree belong to sibling Wave 1 domain `score-core`.)

---

## 3. Core File LOC Ratchet (`<= 500` LOC)

| File | LOC | Limit |
| :--- | :---: | :---: |
| `web/src/engraver/core/spanIndex.ts` | `386` | `<= 500` |
| `web/src/engraver/core/meiSerializer.ts` | `359` | `<= 500` |
| `web/src/engraver/core/validate.ts` | `344` | `< 420` |
| `web/src/engraver/core/hitMapCoverageSpec.ts` | `221` | `< 420` |
| `web/src/engraver/core/accidentals.ts` | `193` | `<= 500` |
| `web/src/engraver/core/hitMapNormalizer.ts` | `176` | `<= 500` |
| `web/src/engraver/core/beaming.ts` | `82` | `<= 500` |
| `web/src/engraver/core/errors.ts` | `94` | `<= 500` |
| All other `core/*.ts` files (7 files) | `<= 129` | `<= 500` |

---

## 4. Oracle Verification Evidence

Executed full `EM7` verification gate:

```bash
bizwf ontology check && cd web && npm run typecheck && npm test -- --run src/engraver/ && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
```

- **`bizwf ontology check`:** `OK ontology check passed (130 files checked)`
- **`npm run typecheck`:** Exit `0` (0 TypeScript errors)
- **`npm test -- --run src/engraver/`:** `8 passed (8)` test files, `49 passed (49)` tests (`0` failures, `0` skipped)
- **`npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts`:** `1 passed (6.3s)`
  - Metrics: `satbPianoP95=37.10ms` (`< 80ms`), `stress32P95=88.10ms` (`< 180ms`), `satbPianoSystems=2`, `satbPianoStaves=12`, `paginatedPages=1`
  - 4-voice chord partial-tie fixture: `13` AST events, `4` `g.chord`, `12` intact nested `g.chord g.note`, `2` `g.tie` with `2` non-empty `<path>` elements (`M-18` killed), layers `[1, 2, 3, 4]`, `0` leaked `__p*` IDs (`M-19` killed), `>= 1` `g.beam`, `0` external URLs, `0` console/page errors, `0` Verovio warnings, `0` leaked DOM hosts.

---

## 5. Linked Fixtures & Mutants Covered

- **Acceptance Criteria:** `AC-9`, `AC-10`
- **Fixtures:** `F-09A`, `F-09B`, `F-09C`, `F-09N1`, `F-09N2`, `F-09N3`, `F-10A`, `F-10N1`, `F-10N2`
- **Mutants Killed:** `M-11` (LOC/ontology/boundary audit), `M-18` (child-note `<tie>` anchors with rendered SVG `<path>`), `M-19` (zero nested `g.chord g.note` leakage into `rendered.events`)

---

## 6. Non-Blocking Notes for Tech Lead Review

- `web/src/contracts/score.ts` and `web/src/contracts/engraver.ts` are now widened for `VoiceSlot` (`0..3`), `ChordEventDTO`, `TieSpanDTO`, and `LayerN` (`1..4`); Wave 3 (`web-editor-chords`) can consume these contracts directly once Wave 1 merges.
- No changes were required in `verovioLoader.ts`, `verovioToolkitAdapter.ts`, `clef.ts`, `duration.ts`, `keySignature.ts`, `metricContext.ts`, `ports.ts`, `renderConfig.ts`, `session.ts`, or `verovioEngraver.ts`.

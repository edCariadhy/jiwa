# 05b. Implementation Task DAG — `engraver-mei` (`chords-and-multi-voice`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Domain:** `engraver-mei` (Wave 1 — parallel with `score-core`)  
> **Exclusive Write Scope:** `web/src/contracts/score.ts`, `web/src/contracts/engraver.ts`, `web/src/contracts/index.ts`, `web/src/engraver/**`  
> **Must Never Touch:** `web/src/contracts/{commands,playback,rational,ports,interop,lint,errors}.ts`, `web/src/{editor,playback,core-client}/**`, `pkg/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `EM1 -> {EM2, EM3, EM5} -> EM4 (after EM2 & EM3) -> EM6 (after EM4 & EM5) -> EM7`.

- `EM1` widens the frozen Wave 1 score/engraver TypeScript contracts (`VoiceSlot`, `ChordEventDTO`, `TieSpanDTO`, `LayerN`) and `RawEventGeometry`, verified immediately with full-repo `npm run typecheck`.
- `EM2`, `EM3`, and `EM5` execute independently (zero overlapping write paths): `EM2` extracts `HitMapCoverageSpec` (`< 500` LOC split) and upgrades `EngraverInputSpec` + `SpanIndex` (4 voices, chords, partial child-note `<tie>` anchors, 2-pass lyrics); `EM3` upgrades `BarAccidentalState` (per-tone chord resolution across 4 layers) and `MetricBeamPolicy` (mixed chord/note beaming); `EM5` upgrades `SvgDomGeometryExtractor` (`[id].chord`, child `g.note` exclusion, notehead-centered chord anchors, `layerN: 1..4`).
- `EM4` wires `MeiSerializer` (`<chord>`, child `<note xml:id="...__pN"/>`, 4-layer stems, chord lyrics) and `web/src/engraver/index.ts`.
- `EM6` executes the offline Headless Chromium Verovio 4.5.1 WASM gate on a golden 4-voice + 4-tone-chord + partial-tie score (`F-09*`, `F-10*`, `0` Verovio warnings, non-empty `<g class="tie"><path/></g>`, 1:1 hit-map, intact DOM `g.note`).
- `EM7` updates and runs the ontology, architecture boundary, LOC/voice-cap/`<chord` ratchets, strict typecheck, and full `engraver` regression suite.

---

### `EM1` — Widen Wave 1 Score & Engraver Contracts (`VoiceSlot`, `ChordEventDTO`, `TieSpanDTO`, `LayerN`) and `RawEventGeometry`

- **deps:** `[]`
- **blast_radius:**
  - `web/src/contracts/score.ts`
  - `web/src/contracts/engraver.ts`
  - `web/src/contracts/index.ts`
  - `web/src/engraver/core/errors.ts`
- **oracle:**
  ```bash
  cd web && npm run typecheck
  ```
- **done_when:**
  - `web/src/contracts/score.ts` exports `VoiceSlot = 0 | 1 | 2 | 3`, `ChordEventDTO` (`eventId`, `kind: "chord"`, `duration`, `pitches: readonly Pitch[]`, optional `lyrics`), and `TieSpanDTO` (`spanId`, `kind: "tie"`, `staffId`, `voiceSlot: VoiceSlot`, `startEventId`, `endEventId`, optional `tiePitch?: Pitch`); widens `EventDTO = NoteEventDTO | ChordEventDTO | RestEventDTO` and `SpanDTO` tie/slur `voiceSlot` to `VoiceSlot`.
  - `web/src/contracts/engraver.ts` exports `LayerN = 1 | 2 | 3 | 4` and widens `EventHitBox.layerN` to `LayerN`.
  - `web/src/contracts/index.ts` re-exports `VoiceSlot`, `ChordEventDTO`, `TieSpanDTO`, and `LayerN`.
  - `web/src/engraver/core/errors.ts` imports `LayerN` and widens `RawEventGeometry.layerN` to `LayerN`.
  - `web/src/contracts/commands.ts`, `playback.ts`, `rational.ts`, and all sibling domains remain untouched, and `cd web && npm run typecheck` exits `0` with zero errors.

---

### `EM2` — Extract `HitMapCoverageSpec` (`< 500` LOC Split) and Upgrade `EngraverInputSpec`, `SpanIndex` & `HitMapNormalizer`

- **deps:** `["EM1"]`
- **blast_radius:**
  - `web/src/engraver/core/hitMapCoverageSpec.ts`
  - `web/src/engraver/core/validate.ts`
  - `web/src/engraver/core/spanIndex.ts`
  - `web/src/engraver/core/hitMapNormalizer.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
  - `web/src/engraver/__tests__/sessionAndSpecs.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/valueObjects.test.ts src/engraver/__tests__/sessionAndSpecs.test.ts
  ```
- **done_when:**
  - `HitMapCoverageSpec`, `HitMapCoverageCandidate`, and `validateHitMapCoverage` live in `web/src/engraver/core/hitMapCoverageSpec.ts` (re-exported from `validate.ts`), widen `expectedLayerN` to `LayerN` (`1 | 2 | 3 | 4`), and reject any extra/child `__p*` event ID (`F-10N1`, kills `M-19`); both `validate.ts` and `hitMapCoverageSpec.ts` stay strictly `< 420` LOC (`<= 500` ceiling, `F-09N1`).
  - `EngraverInputSpec` lifts the staff voice cap to `4` (zero `/\.voices\.length\s*>\s*2\b/` pattern in `validate.ts`), accepts `voices.length === 4`, rejects `voices.length === 5`, validates `ChordEventDTO` (`pitches.length >= 2`, `A0..C8` MIDI `21..108`, strictly ascending MIDI rejecting `[E4, C4]`, `[C4, C4]`, and `[C#4, Db4]`), enforces disjoint `KindRest`/`KindNote`/`KindChord`, and populates `EventLocation.event`.
  - `SpanIndex` exports `computeMidiPitch(pitch)` and `chordNoteXmlId(eventId, idx)` (`${eventId}__p${idx}`), accepts `voiceSlot ∈ 0..3` (rejecting `-1`/`4`), rejects `tiePitch` on non-tie spans, rejects rest endpoints on ties/slurs, resolves partial chord ties (`tiePitch` match on both endpoints; legacy `note <-> chord` without `tiePitch`; rejects `chord -> chord` without `tiePitch`), rejects duplicate outgoing/incoming ties on the same `(eventId, midi)`, emits child-note `<tie>` anchors `#${eventId}__p${idx}` for chord endpoints (`F-09A`, kills `M-18`), and implements the two-pass lyrics rule (`isTiedContinuation` is `false` on partially-tied chords and `true` only when all pitches have incoming ties).
  - `buildRenderedScore` (`hitMapNormalizer.ts`) imports `HitMapCoverageSpec` from `./hitMapCoverageSpec` and normalizes 4-layer chord/note/rest geometry cleanly.
  - `valueObjects.test.ts` and `sessionAndSpecs.test.ts` cover `F-09N1`, partial chord ties (`note->chord`, `chord->note`, 2-of-4 `chord->chord`, ambiguous `chord->chord` rejection, same-MIDI branching rejection, non-tie `tiePitch` rejection, partially-tied vs. fully-tied `isTiedContinuation`), 4-voice acceptance, 5-voice rejection, and 4-layer `HitMapCoverageSpec` verification.

---

### `EM3` — Per-Tone Chord `BarAccidentalState` Reducer & Mixed Chord/Note `MetricBeamPolicy`

- **deps:** `["EM1"]`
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
  - `BarAccidentalState` adds pure `resolveChord(pitches)` and upgrades `resolveMeasureVoices(voices)` to walk `1..4` voices and both `NoteEventDTO` and `ChordEventDTO` in exact rational chronological order `(onset asc, layerIdx asc, seqIdx asc)`, populating `resolvedByEventId` (for notes) and `resolvedChordByEventId` (ordered `readonly ResolvedAccidental[]` per chord).
  - Preserves `step:octave` isolation on chords (`[F#4, F♮5]` in C major emits `accid="s"` on `F4` and `accid=null` on `F5`, `F-09B`), handles same-`(step, octave)` split-alter chords cleanly, carries chord-introduced accidentals to subsequent notes/chords in any layer (`1..4`) of the same bar, and promotes non-key-default final alters to 1-bar cautionary across barlines.
  - `MetricBeamPolicy` exports `PitchedEventDTO = NoteEventDTO | ChordEventDTO`, widens `VoiceBeamItem` (`kind: "beam"`) to `readonly PitchedEventDTO[]`, beams contiguous flagged non-tuplet runs mixing `<chord>` and `<note>` within metric buckets (`F-09C`), and preserves all existing rest, dotted-quarter, tuplet, and bucket-boundary beam breaks.

---

### `EM4` — Multistaff MEI 5.0 `MeiSerializer` Upgrade (`<chord>`, Child-Note `<tie>`, 4-Layer Stems & Chord Lyrics)

- **deps:** `["EM2", "EM3"]`
- **blast_radius:**
  - `web/src/engraver/core/meiSerializer.ts`
  - `web/src/engraver/index.ts`
  - `web/src/engraver/__tests__/meiSerializer.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/meiSerializer.test.ts
  ```
- **done_when:**
  - `MeiSerializer` serializes `ChordEventDTO` as `<chord xml:id="{eventId}" dur="..." [dots="..."] [stem.dir="..."]>` containing child `<note xml:id="{eventId}__p{idx}" pname="..." oct="..." [accid="..."] [accid.ges="..."]/>` elements and direct child `<verse n="..."><syl .../></verse>` when `!spanIndex.isTiedContinuation(ev.eventId)`, wrapped with `durSpec.wrapXml(...)` for non-dyadic tuplet chords (`F-09A`).
  - Multi-voice stem direction generalizes to `voiceCount >= 2 ? (layerN % 2 === 1 ? "up" : "down") : null` (`1: up`, `2: down`, `3: up`, `4: down`, `F-09C`); `<mRest>` never emits on `2..4`-voice measures.
  - Partial chord `<tie>` spans reference child note IDs (`startid="#e_12__p0" endid="#e_13__p0"`, `F-09A`, kills `M-18`); `<slur>`, `<dynam>`, and `<hairpin>` reference `#e_12` directly; partially-tied chords emit lyrics while fully-tied chords suppress lyrics.
  - Mixed `<chord>` + `<note>` eighth-note runs wrap cleanly inside `<beam>` (`F-09C`); `[F#4, F♮5]` emits explicit `accid="s"` on `F4` only (`F-09B`).
  - `web/src/engraver/index.ts` exports `HitMapCoverageSpec`, `computeMidiPitch`, `chordNoteXmlId`, and `PitchedEventDTO` while keeping `Rational` re-exported strictly from `web/src/contracts/rational.ts`.

---

### `EM5` — `SvgDomGeometryExtractor` Adapter Upgrade (`[id].chord`, Child `g.note` Filter, Notehead-Centered Chord Anchor & 4 Layers)

- **deps:** `["EM1"]`
- **blast_radius:**
  - `web/src/engraver/adapters/svgDomGeometryExtractor.ts`
  - `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`
  - `web/src/engraver/__tests__/verovioEngraver.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/svgGeometryExtractor.test.ts src/engraver/__tests__/verovioEngraver.test.ts
  ```
- **done_when:**
  - `SvgDomGeometryExtractor` queries `[id].chord, [id].note, [id].rest, [id].mRest` and filters out nested chord notes via `!(el.classList.contains("note") && el.closest("g.chord") !== null)` (`F-10A`, `F-10N1`, kills `M-19`), leaving `svgMarkup` and every nested `<g class="note">` completely untouched in the DOM (`AC-10`).
  - `extractEventAnchor` computes chord `anchorX = (minNoteheadLeft + maxNoteheadRight) / 2` and `noteheadCenterY = (minNoteheadCenterY + maxNoteheadCenterY) / 2` across all `.notehead` descendants inside `g.chord` via the `O(1)` page CTM cache (ignoring stems, flags, lyrics, and accidentals).
  - `layerN` generalizes cleanly to `LayerN` (`1 | 2 | 3 | 4`) from `data-n` (or 1-based layer order fallback `1..4`) without collapsing layers `3`/`4` into `1`/`2`.
  - `svgGeometryExtractor.test.ts` verifies 4-layer extraction, 1:1 `g.chord` indexing with zero `__p*` leakage, exact chord notehead-centered anchor math, and `O(1)` page CTM calls; `verovioEngraver.test.ts` verifies chord + 4-voice fake-port rendering and unpoisoned error rollback.

---

### `EM6` — Offline Headless Chromium Verovio 4.5.1 WASM Verification Gate (`F-09*`, `F-10*`, `M-18`, `M-19`)

- **deps:** `["EM4", "EM5"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`
- **oracle:**
  ```bash
  cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - Extends `gate1-multistaff-verovio.spec.ts` with a golden **4-voice + 4-tone-chord + partial-tie + `[F#4, F♮5]` accidental + chord-lyric + beamed-chord** score rendered offline in vendored `verovio@4.5.1` WASM (`0` external requests, `0` page errors, `0` console errors, **`0` Verovio log warnings**, `F-09N2`).
  - Asserts every rendered `<g class="tie">` on the partial chord ties contains a non-empty `<path>` element (`F-09N3`, kills `M-18`).
  - Asserts **100% 1:1 `HitMapCoverageSpec` bijection** (`F-10A`): every `g.chord` produces strictly 1 `EventHitBox` with positive `bbox`, finite notehead-centered `anchorX`/`noteheadCenterY`, and `layerN` covering `{1, 2, 3, 4}`; zero `__p*` child note IDs appear in `rendered.events` (`F-10N1`, kills `M-19`); every child `<g class="note">` inside `<g class="chord">` remains intact in the rendered SVG DOM (`AC-10`).
  - All existing Epic 2 SATB, SATB+Piano (`p95 < 80ms`), 32-bar (`p95 < 180ms`), 5-clef, and 0-DOM-leak checks remain green.

---

### `EM7` — Ontology Check, Architecture Boundary & Ratchet Audit, Full Typecheck & Engraver Regression Suite

- **deps:** `["EM6"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/architectureBoundary.test.ts`
- **oracle:**
  ```bash
  bizwf ontology check && cd web && npm run typecheck && npm test -- --run src/engraver/ && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - `architectureBoundary.test.ts` enforces: (a) all `>= 15` files under `web/src/engraver/core/**` have `0` DOM/WASM/Verovio/adapter/sibling imports and `<= 500` LOC (with `validate.ts` and `hitMapCoverageSpec.ts` `< 420` LOC); (b) `validate.ts` has zero `/\.voices\.length\s*>\s*2\b/` matches; (c) `meiSerializer.ts` contains `<chord`; (d) every interface in `core/ports.ts` has `<= 4` methods (ISP); (e) zero `Rational` duplicates and zero external URLs (`F-10N2`).
  - `bizwf ontology check` exits `0` with zero violations and zero edits to protected or out-of-scope files (`docs/ontology.cue`, `commands.ts`, `playback.ts`, `rational.ts`, sibling domains, `testdata/corpus/**`, `scripts/**`, `F-05N1`, kills `M-11`).
  - `npm run typecheck`, `npm test -- --run src/engraver/`, and `npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` all pass with `0` failures, `0` warnings, and `0` skipped tests.

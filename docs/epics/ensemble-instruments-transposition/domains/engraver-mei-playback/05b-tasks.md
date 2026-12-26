# 05b. Implementation Task DAG — `engraver-mei-playback` (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Domain:** `engraver-mei-playback` (Wave 1 — parallel with `score-core`)  
> **Exclusive Write Scope:** `web/src/contracts/{score,playback,interop,index}.ts`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/rehearsalState.ts`  
> **Must Never Touch:** `web/src/contracts/{commands,engraver,rational,ports,lint,errors}.ts`, `web/src/editor/**` (except `rehearsalState.ts`), `web/src/core-client/**`, `web/src/main.ts`, `web/e2e/**`, `web/public/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `EMP1 -> (EMP2 -> EMP3 -> EMP4) || (EMP5 -> EMP6) -> EMP7`.

- `EMP1` widens shared contracts (`12 PartRole`s, `5 EnsemblePreset`s, `PartTranspositionDTO`, `PartDTO.transpose`, `6 InstrumentKind`s, widened `RehearsalLinkParams["focus"]`) and updates `web/src/editor/domain/rehearsalState.ts` for all 12 roles so Wave 1 compiles cleanly without touching any Wave 3 editor files (`FIX-AC8-01`).
- `EMP2` creates the pure `web/src/engraver/core/scoreDef.ts` module (`TranspositionSpec`, `isValidPartRole`, two-mode `<scoreDef>` builders, chamber `<staffGrp>` grouping), wires role, `organ` 1..2 staff, and `TranspositionSpec.validate` into `EngraverInputSpec` (`validate.ts < 420` LOC), re-exports from `engraver/index.ts`, and locks in unit/spec tests (`FIX-AC8-01`, `FIX-AC8-02`, `FIX-AC8-03`).
- `EMP3` refactors `MeiSerializer` to delegate `<scoreDef>`/`<staffGrp>` to `scoreDef.ts` (dropping `meiSerializer.ts` from 497 to ~425 LOC, `<= 500`), initializes/resets per-staff `BarAccidentalState` using each staff's written key signature, emits `trans.diat`/`trans.semi` without duplicating `clef.dis="8"`, and locks in two-mode `<scoreDef>` and chamber `<staffGrp>` tests (`FIX-AC8-02`, `FIX-AC8-03`).
- `EMP4` extends offline Headless Chromium vendored Verovio 4.5.1 WASM tests in `gate1-multistaff-verovio.spec.ts` covering Weber mixed Bb Clarinet + braced Piano, mixed mid-score `1f -> 0` key change (verifying strictly 1 natural cancellation), Mozart K.155 bracketed String Quartet, and Corelli 1-staff Organ + bracketed Violins with 0 warnings and 100% 1:1 `HitMapCoverageSpec` bijection (`FIX-AC9-01..04`).
- `EMP5` upgrades pure playback core (`ports.ts`, `planValidation.ts`, `audioCatalog.ts`, `mixAndStage.ts`, `hotSwap.ts`, `sessionHelpers.ts` — leaving `session.ts` untouched at 492 LOC) for all 6 `InstrumentKind`s and 12 `PartRole`s with zero sample zones for `strings`/`woodwind`/`brass`/`organ`, direct non-vocal bus routing, and instrument-aware hot-swap reconciliation (`FIX-AC10-01`, `FIX-AC10-03`, `FIX-AC10-04`).
- `EMP6` upgrades Web Audio adapters (`partMixBus.ts`, `synthFallbackVoice.ts`, `hybridVoiceRenderer.ts`, `auditionVoice.ts`) to bypass vocal formant bandpass nodes for non-vocal roles, synthesize 6 distinct timbres with zero new binary audio assets, delegate non-sampled instruments cleanly from `HybridSampleVoiceAdapter` (including cancel/fade/stop/activeVoiceCount forwarding), and map role audition waveforms (`FIX-AC10-01`, `FIX-AC10-02`, `FIX-AC10-03`).
- `EMP7` updates `architectureBoundary.test.ts` ratchets (including `scoreDef.ts` checks, preserved literals in `meiSerializer.ts`, LOC caps `< 420` / `<= 500`, ISP `<= 4`), confirms zero new audio assets under `web/public/` and untouched `session.ts`, and runs the full ontology, typecheck, Vitest, and Verovio Playwright regression gate (`FIX-AC8-03`, `FIX-AC9-04`, `FIX-AC10-01`, `FIX-AC10-04`).

---

### `EMP1` — Widen Shared Ensemble Contracts & Wave 1 `rehearsalState.ts` Role Maps (`FIX-AC8-01`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/contracts/score.ts`
  - `web/src/contracts/playback.ts`
  - `web/src/contracts/interop.ts`
  - `web/src/contracts/index.ts`
  - `web/src/editor/domain/rehearsalState.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `web/src/contracts/score.ts` exports 12 `PartRole` values (`soprano`, `alto`, `tenor`, `bass`, `piano`, `melody`, `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`), 5 `EnsemblePreset` values (`satb-choir`, `satb-piano`, `single-melody`, `string-quartet`, `clarinet-piano`), `PartTranspositionDTO`, and optional `readonly transpose?: PartTranspositionDTO` on `PartDTO`.
  - `web/src/contracts/playback.ts` exports 6 `InstrumentKind` values (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`).
  - `web/src/contracts/interop.ts` widens `RehearsalLinkParams["focus"]` to `"s" | "a" | "t" | "b" | "pno" | "all" | PartRole`.
  - `web/src/contracts/index.ts` re-exports `PartTranspositionDTO`.
  - `web/src/editor/domain/rehearsalState.ts` populates `CHORAL_ARC_DEFAULTS`, `ROLE_TO_FOCUS`, and `FOCUS_ALIAS_TO_ROLE` for all 12 `PartRole` values while preserving exact legacy defaults/aliases for the original 6 roles.
  - `web/src/contracts/commands.ts` and all other `web/src/editor/**` files remain untouched, and `src/editor/domain/__tests__/valueObjects.test.ts` passes with `0` failures.

---

### `EMP2` — Implement `scoreDef.ts` (`TranspositionSpec`, Two-Mode `<scoreDef>`, Chamber `<staffGrp>`) & Wire `EngraverInputSpec` (`FIX-AC8-01..03`)

- **deps:** `["EMP1"]`
- **blast_radius:**
  - `web/src/engraver/core/scoreDef.ts`
  - `web/src/engraver/core/validate.ts`
  - `web/src/engraver/index.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
  - `web/src/engraver/__tests__/sessionAndSpecs.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/valueObjects.test.ts src/engraver/__tests__/sessionAndSpecs.test.ts
  ```
- **done_when:**
  - `web/src/engraver/core/scoreDef.ts` (`<= 260` LOC, zero DOM/WASM/Verovio/adapter/sibling imports) exports `TranspositionSpec`, `StaffRenderEntry`, `isValidPartRole`, `hasMixedKeySignatures`, `buildRootScoreDefLines`, and `buildMidScoreDefLines`.
  - `TranspositionSpec` verifies exact integer math matching Go core across all 6 canonical presets (`Concert C`, `Bb (-1,-2,0)`, `F (-4,-7,0)`, `Eb (-5,-9,0)`, `A (-2,-3,0)`, `Octave Down (0,0,-1)`), including Concert Eb (`-3`) -> written F (`-1`) for Bb, Bb (`-2`) for F, C (`0`) for Eb, Gb (`-6`) for A, and Eb (`-3`) for Octave Down, plus chromatic-only fallback and wrap-around into `[-7..+7]`.
  - `TranspositionSpec.validate` rejects non-nil zero `(0,0,0)`, non-integer fields, out-of-range `diatonic`/`chromatic`/`octaveChange`, total `|semitones| > 36`, and `abs(7*c - 12*d) > 7` when `d !== 0`.
  - `web/src/engraver/core/validate.ts` validates all 12 `PartRole`s, enforces `piano === 2` staves and `organ in 1..2` staves (rejecting 1-staff piano and 3-staff organ), invokes `TranspositionSpec.validate`, and stays strictly `< 420` LOC.
  - `web/src/engraver/index.ts` re-exports `TranspositionSpec`, `isValidPartRole`, and `StaffRenderEntry`, and Vitest covers all positive and negative transposition, role, and staff-count fixtures.

---

### `EMP3` — Refactor `MeiSerializer` for Two-Mode `<scoreDef>`, Per-Staff Written `BarAccidentalState` & Chamber `<staffGrp>` (`FIX-AC8-02`, `FIX-AC8-03`)

- **deps:** `["EMP2"]`
- **blast_radius:**
  - `web/src/engraver/core/meiSerializer.ts`
  - `web/src/engraver/__tests__/meiSerializer.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/engraver/__tests__/meiSerializer.test.ts
  ```
- **done_when:**
  - `MeiSerializer` delegates root and mid-score `<scoreDef>` + `<staffGrp>` emission to `scoreDef.ts`, dropping `web/src/engraver/core/meiSerializer.ts` to `<= 460` LOC (strictly `<= 500` cap) while preserving all required literal MEI tags (`<chord`, `<artic`, `<fermata`, `<trill`, `<turn`, `<mordent`, `grace=`, `grace="acc"`, `grace="unacc"`, `<tuplet`, `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, `<ending`) directly inside `meiSerializer.ts`.
  - All-concert and octave-only scores (`writtenDeltaFifths === 0` for all parts) emit exact legacy `<scoreDef keysig="..."/>` (byte-identical to pre-Slice 6 MEI).
  - Mixed/transposing scores omit `@keysig` on both root and mid-score `<scoreDef>`, emit explicit `keysig="<written>"` on every `<staffDef>` (using a flat child `<staffGrp>` on mid-score key changes, including before/inside `<ending>`), and emit `trans.diat`/`trans.semi` only when `part.transpose` is non-concert (never duplicating `clef.dis="8"` for concert `treble-8vb`).
  - `BarAccidentalState` initializes and resets per staff using each staff's written key signature (Bb Clarinet in concert Eb major resolves written F major with zero bogus naturals on written E or A).
  - Chamber `<staffGrp>` emits `symbol="bracket" bar.thru="false"` for contiguous vocal parts, `symbol="brace" bar.thru="true"` for multi-staff `piano` or 2-staff `organ`, `symbol="bracket" bar.thru="true"` for 2+ contiguous strings/woodwinds/brass, and bare `<staffDef>` for solitary instrumental staves and 1-staff `organ`.
  - `meiSerializer.test.ts` locks in all of the above with `0` regressions on existing tests.

---

### `EMP4` — Offline Headless Chromium Verovio 4.5.1 Golden Transposing & Chamber Gate (`FIX-AC9-01..04`)

- **deps:** `["EMP3"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`
- **oracle:**
  ```bash
  cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - Extends `gate1-multistaff-verovio.spec.ts` with 4 offline vendored `verovio@4.5.1` WASM golden fixtures:
    1. `FIX-AC9-01` (Weber-style mixed Bb Clarinet `keysig="1f"` + braced Piano `keysig="3f"`, written pitches with `trans.diat="-1" trans.semi="-2"`).
    2. `FIX-AC9-02` (Mixed mid-score key change `concert Eb -> concert Bb`, i.e. Bb Clarinet `1f -> 0` alongside Piano `3f -> 2f`, asserting strictly **1** natural cancellation glyph in the clarinet mid-score `g.keySig`, NOT 2).
    3. `FIX-AC9-03` (Mozart K.155-style String Quartet `[violin, violin, viola, cello]` with bracketed `g.grpSym`).
    4. `FIX-AC9-04` (Corelli-style `[violin, violin, 1-staff organ]` with bracketed Violins `g.grpSym` and unbraced 1-staff Organ).
  - All 4 fixtures render offline with **`0` Verovio console warnings**, `0` console/page errors, `0` external network requests, visible `g.keySig` and `g.grpSym` elements, and 100% 1:1 `HitMapCoverageSpec` bijection (`rendered.events.size === totalAstEvents`, `rendered.measures.size === score.measureMap.length`, all positive finite bboxes), with zero regressions on existing fixtures.

---

### `EMP5` — Upgrade Playback Pure Core for 6 `InstrumentKind`s & 12 `PartRole`s (`FIX-AC10-01`, `FIX-AC10-03`, `FIX-AC10-04`)

- **deps:** `["EMP1"]`
- **blast_radius:**
  - `web/src/playback/ports.ts`
  - `web/src/playback/core/planValidation.ts`
  - `web/src/playback/core/audioCatalog.ts`
  - `web/src/playback/core/mixAndStage.ts`
  - `web/src/playback/core/hotSwap.ts`
  - `web/src/playback/core/sessionHelpers.ts`
  - `web/src/playback/index.ts`
  - `web/src/playback/core/__tests__/valueObjects.test.ts`
  - `web/src/playback/core/__tests__/planAndHotSwap.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/playback/core/__tests__/
  ```
- **done_when:**
  - `web/src/playback/ports.ts` aliases `PlaybackPartRole = PartRole`, widens `ScheduledNoteCommand.instrument` to `InstrumentKind`, keeps `DecodedAudioAsset.kind` as `"piano" | "vocal"`, and keeps all interfaces `<= 4` methods.
  - `planValidation.ts` accepts all 6 `InstrumentKind`s (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`) and still rejects invalid instruments with `ErrInvalidPlaybackPlan`.
  - `audioCatalog.ts` gates `requiredZonesFor` so `strings`, `woodwind`, `brass`, and `organ` add `0` piano zones and `0` vocal zones while mixed Clarinet+Piano still requests Piano zones only (`FIX-AC10-01`).
  - `mixAndStage.ts` exports `isVocalRole`, adds 12-role `DEFAULT_STAGE_COORDS`, uses sparse vocal `FORMANT_SPECS` + neutral fallback, preserves all 6 instruments in `PartProfileResolver` (with `organ` before strings and `cello` before `violin`), and routes all non-vocal instruments to the clean direct bus (`vocalSendGain: 0.0, pianoSendGain: 1.0`).
  - `hotSwap.ts` widens `ScheduledVoiceRecord.instrument` to `InstrumentKind` and checks `ev.instrument === voice.instrument` during reconciliation so instrument swaps crossfade cleanly (`FIX-AC10-03`).
  - `sessionHelpers.ts` accepts `PlaybackPartRole`; **`web/src/playback/core/session.ts` is 100% untouched** (492 LOC `<= 500`); `purity.test.ts`, `valueObjects.test.ts`, `planAndHotSwap.test.ts`, and `session.test.ts` all pass with `0` failures.

---

### `EMP6` — Upgrade Web Audio Adapters for Zero-Bloat 6-Instrument Synth, Formant Bypass & Audition (`FIX-AC10-01..03`)

- **deps:** `["EMP5"]`
- **blast_radius:**
  - `web/src/playback/adapters/partMixBus.ts`
  - `web/src/playback/adapters/synthFallbackVoice.ts`
  - `web/src/playback/adapters/hybridVoiceRenderer.ts`
  - `web/src/playback/adapters/auditionVoice.ts`
  - `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`
  - `web/src/playback/adapters/__tests__/voices.test.ts`
  - `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/playback/
  ```
- **done_when:**
  - `partMixBus.ts` skips constructing 3-band vocal formant bandpass nodes whenever `!isVocalRole(role)` (verified `0` bandpass filters created for `clarinet`, `violin`, `horn`, `organ`, `piano`), routes non-vocal roles through `pianoInput`, and rebuilds the bus if an existing `partId` switches `role`.
  - `synthFallbackVoice.ts` defines a 6-entry `SYNTH_TIMBRES` table providing distinct oscillator, detune, filter, attack, and sustain settings for `vocal`, `piano`, `strings`, `woodwind`, `brass`, and `organ`.
  - `hybridVoiceRenderer.ts` delegates `strings`, `woodwind`, `brass`, and `organ` notes to an owned `SynthFallbackVoiceAdapter` delegate and forwards `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, and `activeVoiceCount` cleanly across both sample and synth voices.
  - `auditionVoice.ts` maps all 12 roles to distinct audition waveforms (`piano -> triangle`, vocal roles -> `sine`, strings/horn -> `sawtooth`, clarinet/organ -> `square`) while preserving decoded Piano sample audition for piano/vocal roles when warm.
  - Adapter and contract tests verify zero sample fetches for a pure String Quartet, Piano-only sample fetches for Clarinet+Piano, formant bypass, delegate cancel/fade/stop/activeVoiceCount, and `0` failures across all `src/playback/` tests.

---

### `EMP7` — Architecture Boundary Ratchets, Zero-Sample-Bloat Check, Ontology & Full Wave 1 Gate (`FIX-AC8-03`, `FIX-AC9-04`, `FIX-AC10-01`, `FIX-AC10-04`)

- **deps:** `["EMP4", "EMP6"]`
- **blast_radius:**
  - `web/src/engraver/__tests__/architectureBoundary.test.ts`
- **oracle:**
  ```bash
  bizwf ontology check && test -z "$(git status --porcelain web/public)" && cd web && npm run typecheck && npm test -- --run src/engraver src/playback src/editor/domain/__tests__/valueObjects.test.ts && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts
  ```
- **done_when:**
  - `architectureBoundary.test.ts` enforces: (a) `>= 19` pure files under `web/src/engraver/core/**` (including `scoreDef.ts`), all `<= 500` LOC with `0` DOM/WASM/Verovio/adapter/sibling imports; (b) `validate.ts` and `hitMapCoverageSpec.ts` strictly `< 420` LOC; (c) `scoreDef.ts` contains `trans.diat` and `trans.semi`; (d) `meiSerializer.ts` retains every literal tag (`<chord`, `<artic`, `<fermata`, `<trill`, `<turn`, `<mordent`, `grace=`, `grace="acc"`, `grace="unacc"`, `<tuplet`, `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, `<ending`); (e) ISP `<= 4` methods/interface in `core/ports.ts`; (f) zero `Rational` duplicates and zero external URLs.
  - `web/src/playback/core/session.ts` remains untouched (`<= 500` LOC) and `git status --porcelain web/public` is empty (`0` new `.mp3`/`.wav` assets added).
  - `bizwf ontology check` exits `0` with `0` diagnostics, and `git diff --name-only` touches strictly the domain's exclusive write paths (zero edits to `commands.ts`, other `editor/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, `go.sum`).
  - `npm run typecheck`, `npm test -- --run src/engraver src/playback src/editor/domain/__tests__/valueObjects.test.ts`, and `npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` all pass with `0` failures and `0` warnings.

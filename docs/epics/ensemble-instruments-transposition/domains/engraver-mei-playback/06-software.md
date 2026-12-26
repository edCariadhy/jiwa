# 06. Software Implementation — `engraver-mei-playback` (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Domain:** `engraver-mei-playback` (Wave 1 — `web/src/contracts/{score,playback,interop,index}.ts`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/rehearsalState.ts`)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Task DAG:** [05b-tasks.md](./05b-tasks.md) | **Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Linked Acceptance Criteria & Fixtures:** `AC-8`, `AC-9`, `AC-10` (`FIX-AC8-01..03`, `FIX-AC9-01..04`, `FIX-AC10-01..04`)

---

## Summary

Widened shared TypeScript contracts and Wave 1 `rehearsalState.ts` maps to all twelve canonical `PartRole`s, five `EnsemblePreset`s, `PartTranspositionDTO`, and six `InstrumentKind`s; extracted pure `web/src/engraver/core/scoreDef.ts` implementing exact integer `TranspositionSpec` math, two-mode transposing `<scoreDef>` emission (eliminating Verovio 4.5.1's double-natural cancellation bug), per-staff written `BarAccidentalState`, and chamber `<staffGrp>` brackets/braces; and upgraded Web Audio playback core and adapters for all six instrument families with **zero new binary audio assets**, **zero formant bandpass allocation on non-vocal parts**, and **`web/src/playback/core/session.ts` untouched at 492 LOC**.

> **Branch isolation note:** Rebuilt cleanly in an isolated worktree onto `origin/main` (`9395943`, after sibling PR #59 `score-core` merged) so PR #60 diffs strictly `web/src/contracts/{score,playback,interop,index}.ts`, `web/src/editor/domain/rehearsalState.ts`, `web/src/engraver/**`, `web/src/playback/**`, and this domain's `06-software.md` with zero `pkg/` or sibling `06-software.md` files.

---

## Completed Tasks (`EMP1`–`EMP7`)

| Task | Status | Files Modified / Added | Key Behavior & Ratchet |
| :--- | :---: | :--- | :--- |
| **`EMP1`** | Done | `web/src/contracts/{score,playback,interop,index}.ts`, `web/src/editor/domain/rehearsalState.ts` | 12 `PartRole`s, 5 `EnsemblePreset`s, `PartTranspositionDTO` (`PartDTO.transpose`), 6 `InstrumentKind`s, widened `RehearsalLinkParams["focus"]`, and 12-role `CHORAL_ARC_DEFAULTS`/`ROLE_TO_FOCUS`/`FOCUS_ALIAS_TO_ROLE` maps preserving all legacy defaults; `commands.ts` untouched. |
| **`EMP2`** | Done | `web/src/engraver/core/scoreDef.ts` (new), `web/src/engraver/core/validate.ts`, `web/src/engraver/index.ts`, `valueObjects.test.ts`, `sessionAndSpecs.test.ts` | Implemented pure `TranspositionSpec`, `isValidPartRole`, `hasMixedKeySignatures`, `buildRootScoreDefLines`, and `buildMidScoreDefLines` (`250 <= 260` LOC). Exact integer lattice parity across all 6 canonical presets, chromatic-only fallback, and `[-7..+7]` wrap-around; rejects non-nil zero `(0,0,0)`, non-integers, out-of-range fields, `|semitones| > 36`, and `abs(7*c - 12*d) > 7`. `EngraverInputSpec` (`384 < 420` LOC) validates all 12 roles, `piano === 2` staves, `organ in 1..2` staves, and `part.transpose`. |
| **`EMP3`** | Done | `web/src/engraver/core/meiSerializer.ts`, `meiSerializer.test.ts` | Refactored `MeiSerializer` (`446 <= 500` LOC) to delegate `<scoreDef>`/`<staffGrp>` to `scoreDef.ts`, keeping every required literal MEI tag (`<chord`, `<artic`, `<fermata`, `<trill`, `<turn`, `<mordent`, `grace=`, `grace="acc"`, `grace="unacc"`, `<tuplet`, `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, `<ending`) directly inside `meiSerializer.ts`. Two-mode `<scoreDef>` omits `@keysig` whenever any part has `writtenDeltaFifths !== 0` (flat `<staffGrp>` on mid-score key changes, incl. before/inside `<ending>`); octave-only and concert scores stay legacy byte-identical; `treble-8vb` alone never emits `trans.*`; per-staff `BarAccidentalState` initializes/resets in written key; chamber `<staffGrp>` groups vocal (`bracket`, `bar.thru="false"`), multi-staff piano/organ (`brace`, `bar.thru="true"`), 2+ contiguous orchestral families (`bracket`, `bar.thru="true"`), and solitary staves/1-staff organ bare. |
| **`EMP4`** | Done | `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts` | Added 4 offline vendored `verovio@4.5.1` WASM golden fixtures (`FIX-AC9-01..04`): Weber mixed Bb Clarinet + braced Piano, mixed mid-score `1f -> 0` key change (strictly `1` cancellation natural glyph on clarinet staff), Mozart K.155 bracketed String Quartet, and Corelli bracketed Violins + bare 1-staff Organ. Verified `0` Verovio warnings, `0` console/page errors, `0` external URLs, visible `g.keySig`/`g.grpSym`, and 100% 1:1 `HitMapCoverageSpec` bijection. |
| **`EMP5`** | Done | `web/src/playback/{ports,index}.ts`, `web/src/playback/core/{planValidation,audioCatalog,mixAndStage,hotSwap,sessionHelpers}.ts`, `core/__tests__/{valueObjects,planAndHotSwap}.test.ts` | Widened `PlaybackPartRole = PartRole` and `ScheduledNoteCommand.instrument: InstrumentKind` (keeping `DecodedAudioAsset.kind` as `"piano" | "vocal"`). `planValidation.ts` validates all 6 `InstrumentKind`s; `audioCatalog.ts` requests `0` sample zones for `strings`/`woodwind`/`brass`/`organ` (Piano-only for Clarinet+Piano); `mixAndStage.ts` exports `isVocalRole`, 12-role stage defaults, sparse vocal `FORMANT_SPECS` + neutral fallback, 6-instrument `PartProfileResolver` (`organ` before strings, `cello` before violin), and direct non-vocal bus (`vocalSendGain: 0.0, pianoSendGain: 1.0`); `hotSwap.ts` checks `ev.instrument === voice.instrument`; `sessionHelpers.ts` accepts `PlaybackPartRole`; **`session.ts` 100% untouched (492 LOC)**. |
| **`EMP6`** | Done | `web/src/playback/adapters/{partMixBus,synthFallbackVoice,hybridVoiceRenderer,auditionVoice}.ts`, `adapters/__tests__/{loaderAndMixBus,voices}.test.ts`, `__tests__/{harness,webAudioPlayer.contract.test}.ts` | `partMixBus.ts` skips 3-band formant bandpass allocation whenever `!isVocalRole(role)` and rebuilds the bus on role change preserving `partMixGain`/stage; `synthFallbackVoice.ts` defines 6-entry `SYNTH_TIMBRES`; `hybridVoiceRenderer.ts` delegates `strings`/`woodwind`/`brass`/`organ` to `SynthFallbackVoiceAdapter` and forwards `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, and `activeVoiceCount`; `auditionVoice.ts` maps all 12 roles to distinct waveforms (`piano -> triangle`, vocal -> `sine`, strings/horn -> `sawtooth`, clarinet/organ -> `square`). Contract test #5 proves 0 sample fetches for String Quartet and Piano-only fetches for Clarinet+Piano. |
| **`EMP7`** | Done | `web/src/engraver/__tests__/architectureBoundary.test.ts` | Raised pure core file ratchet to `>= 19` (incl. `scoreDef.ts`), verified `trans.diat` and `trans.semi` in `scoreDef.ts`, preserved all literal tags in `meiSerializer.ts`, enforced LOC caps (`< 420` / `<= 500`), ISP `<= 4`, zero DOM/WASM/Verovio/adapter/sibling imports, zero `Rational` duplicates, and zero external URLs. |

---

## Core Domain & Adapter LOC Audit

| File | LOC | Limit | Notes |
| :--- | ---: | ---: | :--- |
| `web/src/engraver/core/scoreDef.ts` *(new)* | `250` | `<= 260` | Pure `TranspositionSpec`, two-mode `<scoreDef>`, chamber `<staffGrp>` |
| `web/src/engraver/core/validate.ts` | `384` | `< 420` | 12 roles, `piano === 2`, `organ in 1..2`, `TranspositionSpec.validate` |
| `web/src/engraver/core/meiSerializer.ts` | `446` | `<= 500` | Down from 497; retains all required literal MEI tags |
| `web/src/engraver/core/*.ts` (`19` files total) | `3533` | `<= 500`/file | 0 DOM, 0 WASM, 0 Verovio, 0 adapter/sibling imports |
| `web/src/playback/core/planValidation.ts` | `236` | `<= 500` | 6-value `VALID_INSTRUMENTS` set |
| `web/src/playback/core/audioCatalog.ts` | `219` | `<= 500` | 0 sample zones for `strings`/`woodwind`/`brass`/`organ` |
| `web/src/playback/core/mixAndStage.ts` | `310` | `<= 500` | `isVocalRole`, 12-role stage coords, 6-instrument resolver & direct bus |
| `web/src/playback/core/hotSwap.ts` | `225` | `<= 500` | `ev.instrument === voice.instrument` crossfade check |
| `web/src/playback/core/sessionHelpers.ts` | `354` | `<= 500` | `PlaybackPartRole` on `buildAuditionCommands` |
| `web/src/playback/core/session.ts` | `492` | `<= 500` | **100% untouched** (`git diff` empty) |
| `web/src/playback/adapters/partMixBus.ts` | `276` | `<= 500` | Zero bandpass nodes for non-vocal roles; rebuilds on role change |
| `web/src/playback/adapters/synthFallbackVoice.ts` | `230` | `<= 500` | 6-entry `SYNTH_TIMBRES` |
| `web/src/playback/adapters/hybridVoiceRenderer.ts` | `242` | `<= 500` | Synth delegate + cancel/fade/stop/activeVoiceCount forwarding |
| `web/src/playback/adapters/auditionVoice.ts` | `147` | `<= 500` | 12-role `AUDITION_WAVEFORM` map; Piano sample preserved for piano/vocal |

---

## Verification Oracle Results

| Gate / Command | Result | Key Metrics |
| :--- | :---: | :--- |
| `bizwf ontology check` | **PASS** | `OK ontology check passed (165 files checked)`, `0` diagnostics |
| `test -z "$(git status --porcelain web/public)"` | **PASS** | `0` new `.mp3`/`.wav` assets under `web/public/` |
| `cd web && npm run typecheck` | **PASS** | `0` TypeScript errors |
| `cd web && npm test -- --run src/engraver src/playback src/editor/domain/__tests__/valueObjects.test.ts` | **PASS** | `18/18` test files, `140/140` tests passed (`1.21s`), incl. `architectureBoundary.test.ts` and `purity.test.ts` |
| `cd web && npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts` | **PASS** | `1 passed (6.6s)`, `0` external URLs, `0` console/page errors, `0` Verovio 4.5.1 warnings, `satbPianoP95=35.40ms`, `stress32P95=76.60ms`, `rvVolta=3`, `rvBarLine=7`, `mxBar2ClKeySigGlyphs=1`, `weber`/`mixed`/`mozart`/`corelli` 100% 1:1 hit-map bijection, `leakedHosts=0` |

---

## Out-of-Scope & Protected-Path Audit

- Zero edits to `web/src/contracts/{commands,engraver,rational,ports,lint,errors}.ts`, `web/src/editor/**` (except `rehearsalState.ts`), `web/src/core-client/**`, `web/src/main.ts`, `web/e2e/**`, `web/public/**`, `web/src/playback/core/session.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, or `go.sum` by this domain.

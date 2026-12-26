# 05a. TRD II — Domain & Essential Complexity Design (`engraver-mei-playback`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Domain:** `engraver-mei-playback` (Wave 1 — `web/src/contracts/{score,playback,interop,index}.ts`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/rehearsalState.ts`)  
> **Upstream Gates Verified:** `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved`), `03c-test-fixtures.md` (`approved` by `qa-agent`), `docs/ontology.cue` (frozen read-only law), `AGENTS.md` (`04b` not active)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a`/`02b`/`01`: transposition lattice projection, two-mode MEI `<scoreDef>`/`<staffGrp>` serialization, 6-instrument plan validation, zero-zone gating, and mix/stage routing are stateless projections over immutable DTOs; neither `EngravingSession` nor `PlaybackSession` introduces new lifecycle states)*  
> **Owner:** `tech-lead-domain` (`engraver-mei-playback`)  
> **Downstream Consumers:** `swe-agent` (`engraver-mei-playback`), `web-editor-ensemble` (Wave 3), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-8`, `AC-9`, `AC-10` (`FIX-AC8-01..03`, `FIX-AC9-01..04`, `FIX-AC10-01..04`)

---

## In Three Sentences

Today `web/src/contracts/`, `web/src/engraver/`, and `web/src/playback/` only understand six choir/piano roles and two audio instruments (`vocal`, `piano`), so transposing parts render in concert key without `trans.diat`/`trans.semi` and any chamber playback plan throws `ErrInvalidPlaybackPlan`. This design mirrors twelve canonical `PartRole`s, five `EnsemblePreset`s, `PartTranspositionDTO`, and six `InstrumentKind`s across shared contracts (including Wave 1 compile-safety updates to `rehearsalState.ts`), extracts a pure `web/src/engraver/core/scoreDef.ts` module implementing two-mode Verovio 4.5.1 transposing `<scoreDef>` emission, per-staff written `BarAccidentalState`, and chamber `<staffGrp>` brackets, and upgrades the Web Audio playback core and adapters to render all six instrument families with zero new binary sample files. Every Western key-signature and cancellation-natural layout decision stays delegated to vendored `verovio@4.5.1` WASM with zero warnings and 100% 1:1 hit-map bijection, while `meiSerializer.ts` drops to ~425 LOC, `validate.ts` stays under 420 LOC, `playback/core/session.ts` remains untouched at 492 LOC, and `docs/ontology.cue` stays frozen.

### At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `contracts/{score,playback,interop,index}.ts`, `engraver/**`, `playback/**`, `editor/domain/rehearsalState.ts` |
| **New Pure Core Module** | `web/src/engraver/core/scoreDef.ts` (`TranspositionSpec`, `PartRolePolicy`, two-mode `<scoreDef>`, chamber `<staffGrp>`) |
| **Verovio Cancellation Fix** | Omit `<scoreDef @keysig>` (root + mid-score) whenever any part has `writtenDeltaFifths !== 0`; emit explicit `<staffDef @keysig>` |
| **Playback Zero-Bloat** | 6 `InstrumentKind`s; `strings`/`woodwind`/`brass`/`organ` request 0 sample zones, bypass vocal formants, and synth-delegate |
| **Hard LOC & ISP Caps** | `validate.ts < 420` LOC, `meiSerializer.ts <= 500` LOC, `session.ts <= 500` LOC (untouched), ports `<= 4` methods |
| **State Diagram** | `state_diagram_needed: false` — zero new lifecycle states in `EngravingSession` or `PlaybackSession` |

---

## 1. First-Principles Domain Invariants

The `engraver-mei-playback` domain owns two pure projections and their thin browser adapters over immutable shared DTOs, with **zero AST mutation**, **zero custom Western staff-engraving geometry** (`AGENTS.md` §1.3), and **zero new binary audio assets**:

1. **Delegated Transposing Engraving Projection:** `(ScoreDTO) -> MeiDocument -> RenderedScore` preserving exact written pitches, per-staff written key signatures, chamber bracketing, and 100% 1:1 `eventId -> Rect` bijection.
2. **Six-Family Sounding Playback Projection:** `(PlaybackPlan) -> ValidatedPlaybackPlan -> ScheduledNoteCommand[]` routing `vocal` and `piano` through existing local samples and `strings`, `woodwind`, `brass`, and `organ` through deterministic Web Audio synthesis on a clean non-formant direct bus.

### 1.1 Irreducible Domain Invariants (`EMP-1` – `EMP-10`)

1. **`EMP-1` — Shared Contract Mirror & Wave 1 Compile Safety (`AC-8`, `FIX-AC8-01`):**
   - `web/src/contracts/score.ts` widens `PartRole` to 12 canonical values (`soprano`, `alto`, `tenor`, `bass`, `piano`, `melody`, `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`), widens `EnsemblePreset` to 5 values (`satb-choir`, `satb-piano`, `single-melody`, `string-quartet`, `clarinet-piano`), exports `PartTranspositionDTO`, and adds optional `readonly transpose?: PartTranspositionDTO` on `PartDTO`.
   - `web/src/contracts/playback.ts` widens `InstrumentKind` to 6 canonical values (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`).
   - `web/src/contracts/interop.ts` widens `RehearsalLinkParams["focus"]` to accept all 12 `PartRole` values alongside legacy aliases (`"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, `"all"`).
   - `web/src/contracts/index.ts` re-exports `PartTranspositionDTO`.
   - `web/src/editor/domain/rehearsalState.ts` populates `CHORAL_ARC_DEFAULTS`, `ROLE_TO_FOCUS`, and `FOCUS_ALIAS_TO_ROLE` for all 12 `PartRole` values (preserving exact legacy mappings for the original 6 roles) so Wave 1 `npm run typecheck` passes with zero errors and zero file overlap with Wave 3 `web-editor-ensemble`.

2. **`EMP-2` — Exact Integer Transposition Lattice & Role Validation Parity (`AC-8`, `FIX-AC8-01`, `FIX-AC8-02`):**
   - `TranspositionSpec` (`web/src/engraver/core/scoreDef.ts`) enforces exact Go-core (`pkg/core/score/transposition.go`) parity using integer arithmetic only (zero floating-point beat or fifths math):
     - `part.transpose === undefined` represents Concert C (`0, 0, 0`).
     - Rejects `null`, non-objects, non-integer fields, and **non-nil zero structs** `(0, 0, 0)`.
     - Bounds: `diatonic` in `[-14..14]`, `chromatic` in `[-24..24]`, `octaveChange` in `[-2..2]`, `transSemi() = chromatic + 12 * octaveChange` in `[-36..36]`, and `Math.abs(7 * chromatic - 12 * diatonic) <= 7` whenever `diatonic !== 0`.
     - Exact fifths math:
       - `fifthsDelta()`: `0` when `diatonic === 0 && chromatic === 0` (concert or octave-only); `7 * chromatic - 12 * diatonic` when `diatonic !== 0`; canonical least-accidentals table on `((chromatic % 12) + 12) % 12` when `diatonic === 0 && chromatic !== 0`.
       - `writtenDeltaFifths() = -fifthsDelta()`.
       - `resolveWrittenKey(concert)` wraps `concert.fifths - fifthsDelta()` by `±12` into `[-7..+7]` preserving `concert.mode`.
     - `transDiat() = diatonic + 7 * octaveChange`; `transSemi() = chromatic + 12 * octaveChange`.
   - `EngraverInputSpec` (`validate.ts < 420` LOC) validates every `part.role` against the 12 canonical `PartRole` values, keeps `piano` strictly at `2` staves, permits `organ` strictly at `1` or `2` staves (rejecting `>= 3`), and delegates `part.transpose` validation to `TranspositionSpec.validate`.

3. **`EMP-3` — Two-Mode `<scoreDef>` Emission Preventing Verovio 4.5.1 Cancellation Bug (`AC-8`, `AC-9`, `FIX-AC8-02`, `FIX-AC9-01`, `FIX-AC9-02`):**
   - Let `hasTransposingKeysig = parts.some((p) => TranspositionSpec.fromDTO(p.transpose).writtenDeltaFifths() !== 0)`.
   - **Concert / Octave-Only Mode (`hasTransposingKeysig === false`):** Emit legacy `<scoreDef keysig="..." meter.count="..." meter.unit="...">` at root and legacy `<scoreDef keysig="..." .../>` on mid-score changes, preserving 100% byte-identical MEI for all existing scores.
   - **Mixed / Transposing Mode (`hasTransposingKeysig === true`):**
     - **Omit `@keysig`** on both root and mid-score `<scoreDef>`.
     - Emit explicit `keysig="<written>"` on **every** `<staffDef>` in root `<scoreDef>`.
     - On mid-score key changes (`meta.keySignature !== undefined`), emit a `<scoreDef>` (carrying `meter.count`/`meter.unit` only if `meta.timeSignature` also changed) containing a flat child `<staffGrp>` with one `<staffDef n="..." keysig="<written>"/>` per staff (prevents Verovio 4.5.1's double-natural cancellation bug on `1f -> 0`).
   - Emit `trans.diat` and `trans.semi` on root `<staffDef>` whenever `!spec.isConcert()`. Never emit `trans.diat`/`trans.semi` for `clef: "treble-8vb"` alone when `part.transpose === undefined` (`clef.dis="8"` stays solely on `ClefSpec`).

4. **`EMP-4` — Per-Staff Written `BarAccidentalState` (`AC-8`, `FIX-AC8-02`):**
   - Each staff `s` initializes `BarAccidentalState.initial(staffEntries[s].transposition.resolveWrittenKey(rootKeySpec))` and resets via `accStates[s].resetKeySignature(staffEntries[s].transposition.resolveWrittenKey(nextConcertKey))` on every mid-score key change.
   - Result: Bb Clarinet in concert Eb (`-3`) resolves written accidentals against written F major (`-1`), emitting zero bogus naturals on written `E` or `A` and using `accid.ges="f"` on written `Bb`.

5. **`EMP-5` — Chamber `<staffGrp>` Bracketing & MEI Literal Locality (`AC-8`, `AC-9`, `FIX-AC8-03`, `FIX-AC9-03`, `FIX-AC9-04`):**
   - Contiguous vocal parts (`soprano | alto | tenor | bass`): `<staffGrp symbol="bracket" bar.thru="false">` with `<label>`/`<labelAbbr>` on each `<staffDef>`.
   - Multi-staff keyboards (`(role === "piano" || role === "organ") && staves.length >= 2`): `<staffGrp symbol="brace" bar.thru="true">` with `<label>`/`<labelAbbr>` on the `<staffGrp>` and self-closing `<staffDef .../>` children.
   - 2+ contiguous parts in the same orchestral family (`strings`: `violin | viola | cello`; `woodwind`: `clarinet`; `brass`: `horn`): `<staffGrp symbol="bracket" bar.thru="true">` with `<label>`/`<labelAbbr>` on each `<staffDef>`.
   - Solitary instrumental staves (`clarinet` in Clarinet+Piano, solitary `horn`, `1`-staff `organ`, `melody`): bare `<staffDef>` with `<label>`/`<labelAbbr>`.
   - All existing MEI tag literals (`<chord`, `<artic`, `<fermata`, `<trill`, `<turn`, `<mordent`, `grace=`, `grace="acc"`, `grace="unacc"`, `<tuplet`, `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, `<ending`) MUST remain inside `web/src/engraver/core/meiSerializer.ts` (preserving `scripts/goal-corpus-oracle.sh` and `architectureBoundary.test.ts`).

6. **`EMP-6` — Zero-Warning Verovio 4.5.1 Render & 100% 1:1 Hit-Map Bijection (`AC-9`, `FIX-AC9-01..04`):**
   - Vendored `verovio@4.5.1` renders `weber-concertino-clarinet`, a mixed mid-score `1f -> 0` key-change score (strictly 1 cancellation natural on the clarinet staff), `mozart-k155-mvt1` (bracketed string quartet), and `corelli-op3no1-grave` (bracketed violins + 1-staff organ) with **0 Verovio warnings**, accurate `g.keySig` and `g.grpSym` glyphs, and 100% 1:1 `HitMapCoverageSpec` bijection (`rendered.events.size === totalAstEvents`, `rendered.measures.size === score.measureMap.length`, all positive finite bboxes).

7. **`EMP-7` — 6-Instrument Playback Plan Validation & Zero-Sample-Bloat Gating (`AC-10`, `FIX-AC10-01`):**
   - `validatePlaybackPlanDTO` (`planValidation.ts`) validates `ev.instrument` against `VALID_INSTRUMENTS = new Set<InstrumentKind>(["vocal", "piano", "strings", "woodwind", "brass", "organ"])` — zero `ErrInvalidPlaybackPlan` for chamber plans; unknown instruments still throw `ErrInvalidPlaybackPlan`.
   - `AudioZoneCatalog.requiredZonesFor(events)` registers piano zones ONLY for `ev.instrument === "piano"` or `ev.instrument === "vocal"`, and vocal zones ONLY for `ev.instrument === "vocal"`. Events with `strings`, `woodwind`, `brass`, or `organ` add **0** sample zones (0 HTTP fetches; mixed Clarinet+Piano still decodes Piano MP3s only; zero new `.mp3`/`.wav` assets under `web/public/`).

8. **`EMP-8` — 12-Role Chamber Seating, Direct Non-Vocal Bus & Formant Bypass (`AC-10`, `FIX-AC10-02`):**
   - `mixAndStage.ts` exports `isVocalRole(role: PlaybackPartRole): boolean` (`true` for `soprano`, `alto`, `tenor`, `bass`, `melody` — the 5 roles compiled to `InstrumentKind = "vocal"`; `false` for `piano`, `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`).
   - `PartProfileResolver` preserves all 6 `InstrumentKind`s (`strings`, `woodwind`, `brass`, `organ`, `piano`, `vocal`) without collapsing non-vocal instruments into `"vocal"`, and infers canonical roles from `partId` + instrument family (`cello` checked before `violin`, `organ` before strings).
   - `PartMixPolicy` routes all non-vocal instruments to the clean direct bus (`vocalSendGain: 0.0, pianoSendGain: 1.0`), preserving Spotlight Lead Blend solely for focused `"vocal"` parts.
   - `WebAudioPartMixBusAdapter.ensurePartBus` skips creating the 3-band bandpass formant bank whenever `!isVocalRole(role)` (0 bandpass `BiquadFilterNode`s allocated for instrumental parts), and rebuilds the bus cleanly if an existing `partId` changes `role` (e.g., live `SetPartInstrument` from `melody` to `clarinet`).

9. **`EMP-9` — 6-Timbre Synth Delegation, Instrument-Aware Hot-Swap & Audition (`AC-10`, `FIX-AC10-02`, `FIX-AC10-03`):**
   - `SynthFallbackVoiceAdapter` replaces binary vocal/piano branches with a 6-entry `SYNTH_TIMBRES` table (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`).
   - `HybridSampleVoiceAdapter` delegates `strings`, `woodwind`, `brass`, and `organ` notes to an owned `SynthFallbackVoiceAdapter` delegate and forwards `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, and `activeVoiceCount` across both sample voices and delegated synth voices.
   - `HotSwapReconciler` compares `ev.instrument === voice.instrument` alongside `partId`, `staffId`, `voiceSlot`, `midiPitch`, and remaining duration so live instrument swaps trigger a clean 15ms crossfade.
   - `HybridAuditionVoiceAdapter` uses decoded piano samples for `"piano"` / vocal roles when warm, and maps all 12 roles to distinct audition waveforms for chamber/cold previews.

10. **`EMP-10` — Strict Domain Boundaries, Purity & LOC Ratchets (`AC-8`, `AC-10`, `FIX-AC8-03`, `FIX-AC10-04`):**
    - `web/src/engraver/core/**` stays 100% pure (`0` DOM/WASM/Verovio/adapter/sibling imports), every file `<= 500` LOC (`meiSerializer.ts` drops to ~425 LOC), `validate.ts` and `hitMapCoverageSpec.ts` strictly `< 420` LOC, `engraver/core/ports.ts` untouched (`<= 4` methods/interface).
    - `web/src/playback/core/**` stays 100% pure (`purity.test.ts` green), every file `<= 500` LOC, **`web/src/playback/core/session.ts` 100% untouched (492 LOC)**, `DecodedAudioAsset.kind` stays `"piano" | "vocal"`, `playback/ports.ts` stays `<= 4` methods/interface.
    - Zero duplicate `Rational`, zero external URLs, `bizwf ontology check` exits `0`, and zero edits to `contracts/commands.ts`, other `editor/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, or `go.sum`.

### 1.2 Pure State Transitions ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$)

No new lifecycle state machine is introduced (`state_diagram_needed: false`):
- **`EngravingSession` (`engraver/core/session.ts`):** Unchanged (`Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed`, plus `InitFailed` retry and unpoisoned `abortRender()` rollback when `TranspositionSpec` or role validation rejects malformed input).
- **`PlaybackSession` (`playback/core/session.ts`):** Unchanged (`Stopped | Loading | Playing | Paused | Disposed`, untouched at 492 LOC).
- **Stateless Pure Projections:** `TranspositionSpec`, `resolveScoreDefPlan`, `buildRootScoreDefXml`, `buildMidScoreDefXml`, `validatePlaybackPlanDTO`, `AudioZoneCatalog.requiredZonesFor`, `PartProfileResolver`, `PartMixPolicy`, and `HotSwapReconciler` are pure deterministic functions over immutable DTOs.

---

## 2. Essential Complexity (Pure Domain Core)

```text
web/src/contracts/
  score.ts                      # UPGRADED: 12 PartRoles, 5 EnsemblePresets, PartTranspositionDTO, PartDTO.transpose
  playback.ts                   # UPGRADED: 6 InstrumentKinds
  interop.ts                    # UPGRADED: RehearsalLinkParams["focus"] widened with 12 PartRoles
  index.ts                      # UPGRADED: re-exports PartTranspositionDTO

web/src/editor/domain/
  rehearsalState.ts             # UPGRADED (Wave 1 compile safety): 12-role CHORAL_ARC_DEFAULTS, ROLE_TO_FOCUS, FOCUS_ALIAS_TO_ROLE

web/src/engraver/
  core/                         # PURE DOMAIN CORE (0 DOM, 0 WASM, 0 Verovio, <= 500 LOC/file)
    scoreDef.ts                 # NEW (~215 LOC): TranspositionSpec, isValidPartRole, two-mode <scoreDef>, chamber <staffGrp>
    validate.ts                 # UPGRADED (~384 LOC, < 420 cap): 12 roles, organ 1..2 staves, TranspositionSpec.validate
    meiSerializer.ts            # UPGRADED (~425 LOC, <= 500 cap): delegates <scoreDef>/<staffGrp> to scoreDef.ts; per-staff written BarAccidentalState
    (all 16 other core files)   # UNCHANGED (ports.ts, accidentals.ts, keySignature.ts, clef.ts, repeats.ts, session.ts, etc.)
  index.ts                      # UPGRADED: re-exports TranspositionSpec, isValidPartRole, StaffRenderEntry

web/src/playback/
  ports.ts                      # UPGRADED: PlaybackPartRole = PartRole; ScheduledNoteCommand.instrument: InstrumentKind
  core/                         # PURE DOMAIN CORE (purity.test.ts green, <= 500 LOC/file)
    planValidation.ts           # UPGRADED (~223 LOC): 6-value VALID_INSTRUMENTS set
    audioCatalog.ts             # UPGRADED (~220 LOC): 0 zones for strings/woodwind/brass/organ
    mixAndStage.ts              # UPGRADED (~340 LOC): 12-role seating, isVocalRole, sparse FORMANT_SPECS, 6-instrument PartProfileResolver & clean bus
    hotSwap.ts                  # UPGRADED (~225 LOC): ScheduledVoiceRecord.instrument: InstrumentKind; instrument equality in reconciler
    sessionHelpers.ts           # UPGRADED (353 LOC, +0): buildAuditionCommands accepts PlaybackPartRole
    session.ts                  # UNTOUCHED (492 LOC <= 500 cap)
    (all other core files)      # UNCHANGED
  index.ts                      # UPGRADED: re-exports isVocalRole
```

### 2.1 Engraving Pure Core (`web/src/engraver/core/scoreDef.ts`, ~215 LOC)

1. **Canonical Role Taxonomy & Family Grouping:**
   - `VALID_PART_ROLES`: 12-entry `ReadonlySet<PartRole>`. Export `isValidPartRole(role: unknown): role is PartRole`.
   - `VOCAL_ROLES`: `Set(["soprano", "alto", "tenor", "bass"])` (choral `bracket`, `bar.thru="false"`).
   - `ORCHESTRAL_FAMILY`: maps `violin | viola | cello -> "strings"`, `clarinet -> "woodwind"`, `horn -> "brass"`.
   - `isBracedKeyboard(part)`: `(part.role === "piano" || part.role === "organ") && part.staves.length >= 2`.

2. **`TranspositionSpec` (Immutable Value Object):**
   - Static `CONCERT = new TranspositionSpec(0, 0, 0)`.
   - `static validate(raw: unknown, partId: string, reasons: string[]): void` — flat guard clauses checking object/null, integer fields, non-zero requirement, `diatonic in [-14..14]`, `chromatic in [-24..24]`, `octaveChange in [-2..2]`, `semitones in [-36..36]`, and `Math.abs(7 * c - 12 * d) <= 7` when `d !== 0`.
   - `static fromDTO(dto: PartTranspositionDTO | undefined): TranspositionSpec` — validates and returns `CONCERT` or immutable instance.
   - Domain methods:
     - `isConcert(): boolean`
     - `transDiat(): number` (`diatonic + 7 * octaveChange`)
     - `transSemi(): number` (`chromatic + 12 * octaveChange`)
     - `fifthsDelta(): number` (exact integer formula; canonical mod-12 table `[0, -5, 2, -3, 4, -1, -6, 1, -4, 3, -2, 5]` if `diatonic === 0 && chromatic !== 0`)
     - `writtenDeltaFifths(): number` (`-this.fifthsDelta()`)
     - `resolveWrittenKey(concert: KeySignatureSpec): KeySignatureSpec` (`wrapFifths(concert.fifths - this.fifthsDelta())` into `[-7..+7]`)
     - `toMeiTransAttrs(): string` (`""` if concert, else `` ` trans.diat="${this.transDiat()}" trans.semi="${this.transSemi()}"` ``)

3. **Two-Mode `<scoreDef>` & Chamber `<staffGrp>` Builders:**
   - `hasMixedKeySignatures(parts: readonly PartDTO[]): boolean` — true iff any part has `TranspositionSpec.fromDTO(p.transpose).writtenDeltaFifths() !== 0`.
   - `buildRootScoreDefLines(params)` — produces `<scoreDef ...>` opening tag, outer `<staffGrp>`, grouped vocal/keyboard/chamber-family/solitary `<staffDef>` lines, and `</scoreDef>`.
     - When `hasMixedKeySignatures === false`: `<scoreDef keysig="${rootKey.toMeiKeySig()}" meter.count="..." meter.unit="...">`, no `@keysig` on `<staffDef>`, optional `trans.diat`/`trans.semi` when octave-transposed.
     - When `hasMixedKeySignatures === true`: `<scoreDef meter.count="..." meter.unit="...">` (omitting `@keysig`), explicit `keysig="${writtenKey.toMeiKeySig()}"` on **every** `<staffDef>`, plus `trans.diat`/`trans.semi` on transposed staves.
   - `buildMidScoreDefLines(params)` — returns `{ xml: string | null; nextTs: TimeSignature }` and resets each `accStates[s]` with `staffEntries[s].transposition.resolveWrittenKey(nextConcertKey)`:
     - When `hasMixedKeySignatures === false` OR `meta.keySignature === undefined`: single self-closing `<scoreDef .../>` (preserving legacy output).
     - When `hasMixedKeySignatures === true && meta.keySignature !== undefined`: multi-line `<scoreDef${meterAttrs}>` containing a flat `<staffGrp>` of `<staffDef n="${entry.staffN}" keysig="${writtenKey.toMeiKeySig()}"/>` lines, indented cleanly for both top-level `<section>` and nested `<ending>`.

4. **`MeiSerializer` & `EngraverInputSpec` Updates:**
   - `validate.ts`: import `isValidPartRole`, `TranspositionSpec` from `./scoreDef`; add role check, `organ` `1..2` staff check, and `TranspositionSpec.validate(part.transpose, part.partId, reasons)` inside `validateParts` (~384 LOC total, strictly `< 420`).
   - `meiSerializer.ts`: attach `transposition: TranspositionSpec.fromDTO(part.transpose)` on each `StaffEntry`; initialize `accStates` per staff with `entry.transposition.resolveWrittenKey(rootKeySpec)`; delegate root and mid-score `<scoreDef>` generation to `scoreDef.ts`. Drops `meiSerializer.ts` from 497 to **~425 LOC** (`<= 500`), retaining every required literal MEI tag directly in `meiSerializer.ts`.

### 2.2 Playback Pure Core (`web/src/playback/core/`)

1. **`planValidation.ts` (~223 LOC):** Replace binary check with `const VALID_INSTRUMENTS: ReadonlySet<InstrumentKind> = new Set(["vocal", "piano", "strings", "woodwind", "brass", "organ"]);`.
2. **`audioCatalog.ts` (~220 LOC):** In `requiredZonesFor(events)`:
   ```ts
   for (const ev of events) {
     if (ev.instrument === "piano") {
       seenPiano.add(this.mapPianoMidi(ev.midiPitch).zoneId);
     } else if (ev.instrument === "vocal") {
       seenPiano.add(this.mapPianoMidi(ev.midiPitch).zoneId);
       seenVocal.add(this.mapVocalMidi(ev.midiPitch).zoneId);
     }
     // strings, woodwind, brass, organ -> 0 sample zones (pure Web Audio synth)
   }
   ```
3. **`mixAndStage.ts` (~340 LOC):**
   - `PartProfile.instrument: InstrumentKind`.
   - `export function isVocalRole(role: PlaybackPartRole): boolean` (`soprano | alto | tenor | bass | melody`).
   - `DEFAULT_STAGE_COORDS: Record<PlaybackPartRole, StagePosition>` with 6 balanced chamber defaults matching `rehearsalState.ts`:
     - `violin: { x: 0.20, y: 0.25 }`, `viola: { x: 0.65, y: 0.35 }`, `cello: { x: 0.80, y: 0.45 }`, `clarinet: { x: 0.38, y: 0.45 }`, `horn: { x: 0.72, y: 0.65 }`, `organ: { x: 0.50, y: 0.85 }`.
   - `FORMANT_SPECS`: `Partial<Record<PlaybackPartRole, FormantBankSpec>>` for the 5 vocal roles + `NEUTRAL_FORMANT_SPEC` fallback returned by `getFormantBankSpec(role)`.
   - `PartProfileResolver`: tracks `instrument: InstrumentKind` per `partId` (non-vocal event overrides rest-seeded `"vocal"` placeholder), maps non-vocal instruments to their family role (`piano -> piano`, `organ -> organ`, `woodwind -> inferRoleFromId ?? "clarinet"`, `brass -> inferRoleFromId ?? "horn"`, `strings -> inferRoleFromId ?? "violin"`), and extends `inferRoleFromId` with `organ`, `cello`/`violoncello`/`vc`, `viola`/`vla`, `violin`/`vln`, `clarinet`/`cl`, `horn`/`hn` (checking `organ` before strings and `cello` before `violin`).
   - `PartMixPolicy`: routes every non-vocal instrument (`profile.instrument !== "vocal"`) with `vocalSendGain: 0.0, pianoSendGain: 1.0` across `full`, `muted`, `spotlight`, `hard-solo`, and `missing-one`.
4. **`hotSwap.ts` (~225 LOC):** Widen `ScheduledVoiceRecord.instrument: InstrumentKind` and add `ev.instrument === voice.instrument &&` inside `HotSwapReconciler.reconcile`.
5. **`sessionHelpers.ts` (353 LOC):** Type `buildAuditionCommands`'s `partRole` parameter as `PlaybackPartRole`. Leave `session.ts` **100% untouched** (492 LOC).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All Web Audio node construction, oscillator envelopes, and Verovio WASM SVG extraction stay isolated inside adapters:

### 3.1 Engraver Adapters (`web/src/engraver/adapters/` — Zero Edits Required)
- Vendored `verovio@4.5.1` (`web/public/vendor/verovio/`, zero external network calls) natively renders two-mode per-staff `keysig`, `trans.diat`/`trans.semi`, single-natural mid-score cancellations, and chamber `<staffGrp symbol="bracket" bar.thru="true">` with 0 warnings.
- `SvgDomGeometryExtractor` requires zero changes because `condense: "none"` keeps 1:1 `g.measure`, `g.staff`, and event `xml:id` fidelity across chamber ensembles. Verified by offline Chromium Verovio tests in `gate1-multistaff-verovio.spec.ts`.

### 3.2 Playback Adapters (`web/src/playback/adapters/`)
1. **`WebAudioPartMixBusAdapter` (`partMixBus.ts`, ~275 LOC):**
   - Uses `isVocalRole(role)` to set initial `vocalSendGain: isVocalRole(role) ? 1.0 : 0.0` and `pianoSendGain: isVocalRole(role) ? 0.0 : 1.0`.
   - Only constructs the 3-band parallel bandpass formant bank (`bp` + `bandGain`) when `isVocalRole(role)` is `true`; for non-vocal roles (`piano`, `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`), `formantNodes` is empty (`[]`) and `pianoInput` connects directly to `partMixGain -> depthLpf -> depthGain -> panner -> master` (0 bandpass nodes allocated).
   - If `ensurePartBus(partId, role)` is invoked for an existing `partId` whose `role` changed (e.g. `SetPartInstrument`), disconnects the previous bus nodes and rebuilds with the new role's routing while preserving current `partMixGain` / stage telemetry.
2. **`SynthFallbackVoiceAdapter` (`synthFallbackVoice.ts`, ~235 LOC):**
   - Defines `SYNTH_TIMBRES: Readonly<Record<InstrumentKind, SynthTimbreSpec>>` with 6 distinct lightweight oscillator + LPF + envelope profiles:
     - `vocal`: `sine` + `triangle` (`+4c`, gain `0.35`, LPF `5.0x`, Q `1.2`, attack `25ms`, sustain `0.65`)
     - `piano`: `triangle` + `sine` (`+3c`, gain `0.35`, LPF `5.0x`, Q `1.2`, attack `5ms`, sustain `0.28`)
     - `strings`: `sawtooth` + `sawtooth` (`+8c`, gain `0.45`, LPF `4.0x`, Q `1.0`, attack `45ms`, sustain `0.78`)
     - `woodwind`: `square` + `triangle` (`+2c`, gain `0.30`, LPF `3.5x`, Q `1.5`, attack `18ms`, sustain `0.72`)
     - `brass`: `sawtooth` + `triangle` (`+5c`, gain `0.40`, LPF `3.2x`, Q `1.8`, attack `22ms`, sustain `0.75`)
     - `organ`: `square` + `sine` (`+1c`, gain `0.50`, LPF `6.0x`, Q `0.8`, attack `8ms`, sustain `0.92`)
   - Routes `"vocal"` to `inputs.vocalInput` and all 5 non-vocal instruments to `inputs.pianoInput` (clean direct bus).
3. **`HybridSampleVoiceAdapter` (`hybridVoiceRenderer.ts`, ~255 LOC):**
   - Owns `private readonly synthDelegate: SynthFallbackVoiceAdapter` (optional 5th constructor argument defaulting to `new SynthFallbackVoiceAdapter(session, mixBus, releaseFadeSec)` so all existing callers remain backward-compatible).
   - In `scheduleNote(cmd)`: if `cmd.instrument !== "vocal" && cmd.instrument !== "piano"`, delegates directly to `this.synthDelegate.scheduleNote(cmd)` and returns.
   - Forwards `cancelVoicesFrom`, `fadeOutVoice`, `stopAll` to `this.synthDelegate`, and returns `this.activeVoices.size + this.synthDelegate.activeVoiceCount()` from `activeVoiceCount()`.
4. **`HybridAuditionVoiceAdapter` (`auditionVoice.ts`, ~145 LOC):**
   - Uses decoded Piano sample when warm for `"piano"` and vocal roles (`isVocalRole(cmd.role)`); otherwise synthesizes an instant oscillator using a 12-role waveform map (`AUDITION_WAVEFORM`: `piano -> triangle`, `soprano/alto/tenor/bass/melody -> sine`, `violin/viola/cello/horn -> sawtooth`, `clarinet/organ -> square`).

---

## 4. SOLID Interface Contracts & API Schemas

All interfaces strictly obey **ISP (`<= 4` methods per interface)** and **DIP (domain owns ports; adapters depend inward)**. Zero methods are added to `EngraverPort`, `engraver/core/ports.ts`, or `playback/ports.ts`.

### 4.1 Widened Shared Contracts (`web/src/contracts/{score,playback,interop,index}.ts`)

```ts
// web/src/contracts/score.ts
export type PartRole =
  | "soprano" | "alto" | "tenor" | "bass" | "piano" | "melody"
  | "violin" | "viola" | "cello" | "clarinet" | "horn" | "organ";

export type EnsemblePreset =
  | "satb-choir" | "satb-piano" | "single-melody"
  | "string-quartet" | "clarinet-piano";

export interface PartTranspositionDTO {
  readonly diatonic?: number;
  readonly chromatic?: number;
  readonly octaveChange?: number;
}

export interface PartDTO {
  readonly partId: string;
  readonly name: string;
  readonly shortName: string;
  readonly role: PartRole;
  readonly transpose?: PartTranspositionDTO;
  readonly staves: readonly StaffDTO[];
}

// web/src/contracts/playback.ts
export type InstrumentKind =
  | "vocal" | "piano" | "strings" | "woodwind" | "brass" | "organ";

// web/src/contracts/interop.ts
export interface RehearsalLinkParams {
  readonly mode: "rehearse";
  readonly focus: "s" | "a" | "t" | "b" | "pno" | "all" | PartRole;
  readonly loop?: { readonly startBar: number; readonly endBar: number };
  readonly rate?: number;
}
```

### 4.2 Playback Internal Port Refinements (`web/src/playback/ports.ts` — All Interfaces `<= 4` Methods)

```ts
import type { InstrumentKind } from "../contracts/playback";
import type { PartRole, VoiceSlot } from "../contracts/score";

export type PlaybackPartRole = PartRole;
// ScheduledNoteCommand.instrument: InstrumentKind
// DecodedAudioAsset.kind stays narrowly "piano" | "vocal"
// SampleLoaderPort.getDecodedAsset(kind: "piano" | "vocal", ...) unchanged
```

| Interface | File | Methods | Count |
| :--- | :--- | :--- | :---: |
| `EngraverPort` | `contracts/engraver.ts` | `init`, `render`, `dispose` | `3` |
| `MeiSerializerPort` | `engraver/core/ports.ts` | `serialize` | `1` |
| `VerovioToolkitPort` | `engraver/core/ports.ts` | `setOptions`, `loadData`, `getPageCount`, `renderToSVG` | `4` |
| `VerovioRuntimeLoaderPort` | `engraver/core/ports.ts` | `loadToolkit`, `destroyToolkit` | `2` |
| `SvgGeometryExtractorPort` | `engraver/core/ports.ts` | `extractPageGeometry`, `dispose` | `2` |
| `BeamBucketPolicy` | `engraver/core/ports.ts` | `bucketSize`, `partitionVoiceEvents` | `2` |
| `Specification<T>` | `engraver/core/ports.ts` | `isSatisfiedBy`, `failureReasons` | `2` |
| `AudioSessionPort` | `playback/ports.ts` | `unlockSync`, `probeClockAdvance`, `getCurrentTimeSec`, `close` | `4` |
| `SampleLoaderPort` | `playback/ports.ts` | `ensurePianoZonesDecoded`, `ensureVocalZonesDecoded`, `getDecodedAsset`, `dispose` | `4` |
| `VoiceRendererPort` | `playback/ports.ts` | `scheduleNote`, `cancelVoicesFrom`, `fadeOutVoice`, `stopAll` | `4` |
| `PartMixBusPort` | `playback/ports.ts` | `ensurePartBus`, `applyMixTargets`, `applyStageParams`, `dispose` | `4` |
| `AuditionVoicePort` | `playback/ports.ts` | `playChord`, `stopAll` | `2` |

### 4.3 New Engraving Pure Module Schema (`web/src/engraver/core/scoreDef.ts`)

```ts
export interface StaffRenderEntry {
  readonly part: PartDTO;
  readonly staff: StaffDTO;
  readonly staffN: number;
  readonly transposition: TranspositionSpec;
}

export function isValidPartRole(role: unknown): role is PartRole;
export function hasMixedKeySignatures(parts: readonly PartDTO[]): boolean;

export class TranspositionSpec {
  static readonly CONCERT: TranspositionSpec;
  readonly diatonic: number;
  readonly chromatic: number;
  readonly octaveChange: number;
  static validate(raw: unknown, partId: string, reasons: string[]): void;
  static fromDTO(dto: PartTranspositionDTO | undefined): TranspositionSpec;
  isConcert(): boolean;
  transDiat(): number;
  transSemi(): number;
  fifthsDelta(): number;
  writtenDeltaFifths(): number;
  resolveWrittenKey(concert: KeySignatureSpec): KeySignatureSpec;
  toMeiTransAttrs(): string;
}

export function buildRootScoreDefLines(params: {
  readonly parts: readonly PartDTO[];
  readonly staffNByStaffId: ReadonlyMap<string, number>;
  readonly rootKeySpec: KeySignatureSpec;
  readonly rootTs: TimeSignature;
  readonly escapeXml: (value: string) => string;
}): readonly string[];

export function buildMidScoreDefLines(params: {
  readonly index: number;
  readonly meta: MeasureMetaDTO;
  readonly activeTs: TimeSignature;
  readonly staffEntries: readonly StaffRenderEntry[];
  readonly accStates: BarAccidentalState[];
  readonly mixedKeysig: boolean;
  readonly baseIndent?: string;
}): { readonly xml: string | null; readonly nextTs: TimeSignature };
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `engraver-mei-playback` |
| :--- | :--- |
| **II. Dependencies** | Zero new npm packages; zero new binary MP3/WAV samples under `web/public/`; vendored `verovio@4.5.1` (`0` CDN URLs); Shared Kernel `Rational` imported solely from `web/src/contracts/rational.ts`. |
| **III. Config** | Layout and audio options stay injected via `EngraverOptions`, `PlaybackConfig`, and constructor DIP ports. |
| **VI. Stateless Processes** | `TranspositionSpec`, `scoreDef.ts`, `MeiSerializer`, `validatePlaybackPlanDTO`, `AudioZoneCatalog`, `PartProfileResolver`, `PartMixPolicy`, and `HotSwapReconciler` are 100% pure, stateless, and deterministic. |
| **IX. Disposability** | `EngravingSession.abortRender()` keeps Verovio warm on invalid transposition/role DTOs; `HybridSampleVoiceAdapter.stopAll()` and `WebAudioPartMixBusAdapter.dispose()` tear down both sampled and delegated synth nodes with zero leaks. |
| **XI. Logs & Diagnostics** | Zero stray `console.log` in production code; invalid roles/transpositions/instruments throw typed `EngraverError("ErrInvalidScoreInput")` or `PlaybackDomainError("ErrInvalidPlaybackPlan")`; Verovio emits `0` warnings on valid transposing MEI. |
| **12-Factor Agent Guardrails** | Strict disjoint write paths; zero edits to `contracts/commands.ts`, other `editor/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `Makefile`, `go.mod`, `go.sum`. |

### Stage 5 Code Review Rejection Gates (Enforced by `tech-lead-domain`)
Reject (`request-changes`) any `swe-agent` diff if ANY of the following holds:
1. Any file under `web/src/engraver/core/**` or `web/src/playback/core/**` imports browser/WASM/adapter/sibling modules or exceeds `500` LOC (`validate.ts` and `hitMapCoverageSpec.ts` MUST stay `< 420` LOC; `playback/core/session.ts` MUST remain untouched `<= 500` LOC).
2. Any existing MEI tag literal (`<chord`, `<artic`, `<fermata`, `<trill`, `<turn`, `<mordent`, `grace=`, `grace="acc"`, `grace="unacc"`, `<tuplet`, `rptstart`, `rptend`, `rptboth`, `"dbl"`, `"end"`, `<ending`) is removed from `meiSerializer.ts`.
3. Mixed-transposition scores still emit `@keysig` on root or mid-score `<scoreDef>` (triggering Verovio 4.5.1's double-natural bug), emit `trans.diat`/`trans.semi` for concert `treble-8vb` without `part.transpose`, or resolve `BarAccidentalState` in concert key instead of each staff's written key.
4. `TranspositionSpec` fails to reject non-nil zero `(0,0,0)`, out-of-range fields, total semitones outside `[-36..36]`, or `abs(7*c - 12*d) > 7`; or `validate.ts` allows 1-staff `piano` or 3-staff `organ`.
5. Verovio 4.5.1 emits any console warning on `FIX-AC9-01..04`, draws 2 cancellation naturals instead of 1 on `FIX-AC9-02`, misses `g.keySig` or `g.grpSym`, or fails 100% 1:1 `HitMapCoverageSpec` bijection.
6. `web/src/playback/**` rejects any of the 6 `InstrumentKind`s, requests `> 0` sample zones for `strings`/`woodwind`/`brass`/`organ`, allocates vocal formant bandpass nodes for non-vocal roles, mutes non-vocal instruments (`pianoSendGain: 0`), forgets to forward `cancelVoicesFrom`/`fadeOutVoice`/`stopAll`/`activeVoiceCount` to `synthDelegate` in `HybridSampleVoiceAdapter`, omits `ev.instrument === voice.instrument` in `HotSwapReconciler`, or adds any `.mp3`/`.wav` file under `web/public/`.
7. Any core class is an anemic `0`-method struct, any interface in `ports.ts` exceeds `4` methods, `Rational` is duplicated, `bizwf ontology check` fails, `npm run typecheck` fails, or any out-of-scope/protected file is touched.

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain abstraction encapsulates real invariants and behavior — **zero anemic `0`-method structs**:

- **Aggregate Roots (`EngravingSession` — `engraver/core/session.ts`; `PlaybackSession` — `playback/core/session.ts`):** Govern Verovio WASM and Web Audio transport lifecycles, unpoisoned validation rollback, and clean disposal with zero new lifecycle states.
- **Value Objects (Immutable with Domain Methods):**
  - `TranspositionSpec` (`engraver/core/scoreDef.ts`, **new**): Encapsulates exact integer transposition bounds validation, `transDiat()`, `transSemi()`, `fifthsDelta()`, `writtenDeltaFifths()`, `resolveWrittenKey(concert)`, and `toMeiTransAttrs()`.
  - `KeySignatureSpec`, `ClefSpec`, `BarAccidentalState`, `RepeatVoltaSpec`, `VoltaEndingSpec`, `GraceTupletSpec`, `EventExpressionSpec`, `SpanIndex`, `MetricContext`, `DurationSpec`, and Shared Kernel `Rational`: Preserved with rich methods and written-key accidental accuracy.
  - `AudioZoneCatalog` & `StagePositionVO` (`playback/core/audioCatalog.ts`, `mixAndStage.ts`): Encapsulate zero-zone gating for synthesized instruments and 12-role 2D acoustic stage projection (`defaultForRole`, `toAcousticParams`).
  - `RehearsalState` (`editor/domain/rehearsalState.ts`): Immutable rehearsal value object widened for all 12 `PartRole` stage defaults and focus link round-trips.
- **Specifications (`Specification<T>`):**
  - `EngraverInputSpec` (`engraver/core/validate.ts`): Composes `isValidPartRole`, `organ` 1..2 staff validation, and `TranspositionSpec.validate` with existing structural/rational invariants.
  - `HitMapCoverageSpec` (`engraver/core/hitMapCoverageSpec.ts`): Verifies 100% 1:1 `eventId`/`measureId` bijection across transposing and chamber scores.
- **Policies / Strategies:**
  - `PartProfileResolver`, `PartMixPolicy`, `HotSwapReconciler`, and `BackendSelectionPolicy` (`playback/core/`): Pure domain policies resolving 6-instrument part profiles, clean direct non-vocal mix routing, and instrument-aware hot-swap crossfades.
- **Adapters & Delegation (`HybridSampleVoiceAdapter` -> `SynthFallbackVoiceAdapter`, `WebAudioPartMixBusAdapter`, `HybridAuditionVoiceAdapter`):** Isolate Web Audio graph nodes behind narrow `<= 4`-method DIP ports, enabling deterministic Node Vitest contract tests and zero-bloat multi-instrument rendering.

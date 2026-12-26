# 05b. Implementation Task DAG — `musicxml-playback` (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — requires Wave 1 `score-core` contracts)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan delivers 4-tier MusicXML role inference, lossless transposition and concert-key round-tripping, and six-family sounding playback across six dependency-ordered tasks. MusicXML codec tasks (`MP-01`–`MP-03`) and playback compilation (`MP-04`) execute cleanly against merged Wave 1 `score-core` contracts, converging on the 16-score corpus CLI gate (`MP-05`) and purity/ontology verification (`MP-06`). Every task binds an explicit file blast radius to a deterministic Go test oracle covering `AC-4` through `AC-7`.

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs & Fixtures |
| :--- | :--- | :--- | :--- |
| **MP-01** | XML Instrument Wire Structs, Bar-1 Pre-Scan & 4-Tier Role Classifier | `[]` | `AC-5` (`FIX-AC5-01..04`) |
| **MP-02** | Lossless `<transpose>` Decoding, Two-Priority Concert Keys & Written Pitches | `["MP-01"]` | `AC-6` (`FIX-AC6-01`, `FIX-AC6-02`) |
| **MP-03** | Lossless MusicXML Export (`<score-instrument>`, Written `<key>`, `<transpose>`) | `["MP-02"]` | `AC-6` (`FIX-AC6-03`) |
| **MP-04** | Six `InstrumentKind`s, Sounding MIDI Clamping & Written-Key Ornaments | `[]` | `AC-7` (`FIX-AC7-01..03`) |
| **MP-05** | 16/16 Corpus Roles, Transposition Round-Trip & 6-Family Playback CLI Gate | `["MP-03", "MP-04"]` | `AC-5`, `AC-6`, `AC-7` |
| **MP-06** | Domain Purity, Rational Invariant, LOC Budgets, Ontology & Frozen-Boundary Gate | `["MP-05"]` | `AC-4`, `AC-5`–`AC-7` |

---

## 2. Detailed Task Specifications

### `MP-01` — XML Instrument Wire Structs, Bar-1 Pre-Scan & 4-Tier Role Classifier
- **`deps`:** `[]` *(Wave 2 start; depends on Wave 1 `score-core` merged on branch)*
- **`blast_radius`:**
  - `pkg/core/musicxml/import_types.go`
  - `pkg/core/musicxml/ensemble.go` *(new)*
  - `pkg/core/musicxml/import.go`
  - `pkg/core/musicxml/export.go` *(remove obsolete `inferPartRole` moved to `ensemble.go`)*
  - `pkg/core/musicxml/ensemble_test.go` *(new)*
- **Implementation Requirements:**
  - Update `pkg/core/musicxml/import_types.go`:
    - Add `xmlScoreInstrument` (`ID`, `InstrumentName`, `InstrumentSound`) and `xmlMidiInstrument` (`ID`, `MidiChannel`, `MidiProgram`) to `xmlScorePart`.
    - Change `xmlTranspose.Diatonic` to `*int` so omitted `<diatonic>` is distinguishable from explicit `<diatonic>0</diatonic>`.
    - Extend `defaultShortName` (`Vln`, `Vla`, `Vc`, `Cl`, `Hn`, `Org`) and `defaultClefForRole` (`RoleViola -> ClefAlto`, `RoleCello -> ClefBass`).
  - Author `pkg/core/musicxml/ensemble.go` (stdlib + `note`/`score`, zero `float32`/`float64`):
    - Implement `partPreScan` and `preScanPart(xp xmlPart)` inspecting bar-1 `<attributes>` for `xmlStaffCount` (1 or 2), clefs, `primaryClef`, and decoded `*score.PartTransposition`.
    - Implement `partRoleClassifier` with strict 4-tier precedence:
      - **Tier 1 (`part-name` / `part-abbreviation`):** Skip generic labels (`MusicXML Part`, `Part N`, `Instrument N`); match `organ` before strings (`"Violone e Organo"` -> `RoleOrgan`); match `piano`/`pno` (forcing 2 staves for synthetic 1-staff tests; `FIX-AC5-04`); match `clarinet`, `horn`/`hn`, `violoncello`/`cello`/`vc` before `viola`/`violin`; match `soprano`/`alto`/`tenor`/`bass` while never matching bare `"alt"` (`FIX-AC5-03`).
      - **Tier 2 (`instrument-sound`, then `instrument-name`):** Match MusicXML 4.0 sound IDs and instrument names; infer `RolePiano` strictly when `xmlStaffCount == 2` (`FIX-AC5-02`).
      - **Tier 3 (`midi-program`):** `1..8` piano strictly when `xmlStaffCount == 2`; `17..21` organ; `41..43` violin/viola/cello; `49..52` clef-disambiguated strings; `53..55` clef-disambiguated vocal; `61` horn; `72` clarinet.
      - **Tier 4 (fallback):** `xmlStaffCount == 2` -> `RolePiano`; else `RoleMelody`.
  - Wire `preScanPart` and `partRoleClassifier` into `pkg/core/musicxml/import.go` (`parseXMLPart`).
  - Author unit tests in `pkg/core/musicxml/ensemble_test.go` covering `FIX-AC5-01` through `FIX-AC5-04` (including DAW `"Grand Piano"` + `midi-program=1` single-staff mutant killer, `"Alt"`, `"Violone e Organo"`, `"Violoncello"`, Tier 1 synthetic 1-staff `"Piano"`, and clef-disambiguated GM 49/53).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(PartRole|Ensemble|MXL)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All 4-tier role classification and MXL tests pass with `-race`, zero DAW-default false positives occur, and `mxl_test.go` (`FX-1.4` `"Alt"`) stays green.

---

### `MP-02` — Lossless `<transpose>` Decoding, Two-Priority Concert Keys & Written Pitches
- **`deps`:** `["MP-01"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/ensemble.go`
  - `pkg/core/musicxml/import.go`
  - `pkg/core/musicxml/import_measure.go`
  - `pkg/core/musicxml/codec_test.go`
  - `pkg/core/musicxml/ensemble_test.go`
- **Implementation Requirements:**
  - Extend `pkg/core/musicxml/ensemble.go`:
    - Implement `transposeDecoder.decode(xt *xmlTranspose) (*score.PartTransposition, bool)`:
      - When `xt.Diatonic == nil`, fold `|chromatic| >= 12` overflow into `OctaveChange` (`octOverflow := chr / 12`) and derive canonical least-accidentals `Diatonic` for `remChr` in `[-11..11]` (`-2 -> -1`, `-3 -> -2`, `-7 -> -4`, `-9 -> -5`, `+3 -> +2`, etc.; `FIX-AC6-02`).
      - When `xt.Diatonic != nil`, fold `|chr| >= 12` preserving `7*chr - 12*dia` and normalize via `PartTransposition.Normalize()`.
    - Implement `concertKeyResolver.resolveAll(s *score.Score, parts []xmlPart, scans []partPreScan)`:
      - For each measure index `mIdx`, Priority 1 selects the first part with `FifthsDelta == 0` declaring a valid `<key>` (Weber Piano `-3` beats Clarinet `-1`; `FIX-AC6-01`).
      - Priority 2 converts the first transposing part's written key via `ConcertKeySignature` (solo Bb Clarinet written `0` yields concert `-2`; `FIX-AC6-02`).
  - Update `pkg/core/musicxml/import.go` and `pkg/core/musicxml/import_measure.go`:
    - Run `preScanPart` across all parts and invoke `concertKeyResolver.resolveAll` before parsing parts.
    - Attach `Transpose: scan.transpose` on each constructed `score.Part`.
    - Stop emitting `WarnTranspositionApplied` when `<transpose>` is preserved losslessly (keep `WarnTranspositionApplied` defined in `codec.go`).
    - Remove `transposeChromatic` pitch shifting from `import.go` and `resolveImportedPitch` in `import_measure.go` (preserving written pitches on notes, chords, and grace notes); validate fallback pitches against the part's written key.
  - Update `pkg/core/musicxml/codec_test.go` (`"unsupported tag warning matrix"`, `FIX-AC6-02`):
    - Verify omitted `<diatonic>` (`<chromatic>-2</chromatic>`) imports with `RoleClarinet`, `Part.Transpose{-1, -2, 0}`, concert key `-2`, written AST pitch `C5` (MIDI `72`), zero `WarnTranspositionApplied`, and (after `MP-04` or directly via `playback.Compile` once `MP-04` merges) sounding playback MIDI `70` (`Bb4`).
  - Expand `pkg/core/musicxml/ensemble_test.go` covering `FIX-AC6-01` and `FIX-AC6-02` (Weber mixed concert key `-3`, `<chromatic>-14</chromatic>` octave overflow folding to `OctaveChange: -1`, mid-score key changes, and written grace pitch preservation).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(PartRole|Ensemble|Transpose|ConcertKey|MusicXMLRoundTripAndWarningMatrix)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All transposition import, concert-key resolution, and updated `codec_test.go` assertions pass with `-race`, zero `WarnTranspositionApplied` fires on lossless `<transpose>`, and written pitches remain intact.

---

### `MP-03` — Lossless MusicXML Export (`<score-instrument>`, Written `<key>`, `<transpose>`)
- **`deps`:** `["MP-02"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/ensemble.go`
  - `pkg/core/musicxml/export.go`
  - `pkg/core/musicxml/ensemble_test.go`
- **Implementation Requirements:**
  - Extend `pkg/core/musicxml/ensemble.go` with `partInstrumentExporter`:
    - `writePartInstruments(buf *bytes.Buffer, pid string, role score.PartRole)`: emit `<score-instrument id="<pid>-I1">` (`<instrument-name>`, `<instrument-sound>`) and `<midi-instrument id="<pid>-I1">` (`<midi-channel>`, `<midi-program>`) for all 11 non-melody roles; emit nothing for `score.RoleMelody` (`FIX-AC6-03`).
    - `writeTranspose(buf *bytes.Buffer, tr *score.PartTransposition)`: emit `<transpose><diatonic>...</diatonic><chromatic>...</chromatic>` plus `<octave-change>...</octave-change>` when `OctaveChange != 0`.
  - Update `pkg/core/musicxml/export.go` (keep `<= 500` LOC):
    - In `<part-list>`, call `partExp.writePartInstruments(&buf, pid, p.Role)` for every part.
    - Pass `pIdx` into `writeAttributes`. Whenever `s.MeasureMap[mIdx].KeySignature != nil`, emit `<key>` from `s.ActivePartKeySignature(pIdx, mIdx)` (bar 1 and every mid-score key change).
    - When `mIdx == 0 && p.Transpose != nil`, call `partExp.writeTranspose(&buf, p.Transpose)` strictly after `<clef>` elements inside `<attributes>`.
  - Expand `pkg/core/musicxml/ensemble_test.go` covering `FIX-AC6-03`:
    - Verify `<score-instrument>` and `<midi-instrument>` appear for all 11 non-melody roles (and are omitted for `RoleMelody`), and re-import recovers exact roles even when part names are generic (`"Part 1"`).
    - Verify mixed Clarinet + Piano export emits written `<key>` on Part 1, concert `<key>` on Part 2, mid-score written/concert key changes, and bar-1 `<transpose>` after `<clef>`, round-tripping losslessly with zero warnings.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/musicxml/...
  ```
- **`done_when`:** All `pkg/core/musicxml` tests pass with `-race`, zero floats exist in non-test files, and `export.go`, `import.go`, `import_measure.go`, and `ensemble.go` each stay `<= 500` LOC.

---

### `MP-04` — Six `InstrumentKind`s, Sounding MIDI Clamping & Written-Key Ornaments
- **`deps`:** `[]` *(parallelizable with `MP-01`–`MP-03`; depends only on Wave 1 `score-core`)*
- **`blast_radius`:**
  - `pkg/core/playback/playback.go`
  - `pkg/core/playback/instrument.go` *(new)*
  - `pkg/core/playback/instrument_playback_test.go` *(new)*
- **Implementation Requirements:**
  - Update `pkg/core/playback/playback.go` (keep `<= 500` LOC):
    - Define all 6 canonical `InstrumentKind` constants directly in `playback.go`: `InstrumentVocal`, `InstrumentPiano`, `InstrumentStrings`, `InstrumentWoodwind`, `InstrumentBrass`, `InstrumentOrgan` (matches corpus oracle regex `>= 4`), plus `InstrumentKind.IsValid() bool`.
    - Inside `compilePlan`:
      - Construct `sound := newPartSoundProfile(p)` per part and emit `Instrument: sound.instrument`.
      - Initialize `ornRealizer := newOrnamentRealizer(s.ActivePartKeySignature(pIdx, mIdx))` (`FIX-AC7-03`).
      - Keep `tieGraph` (`isContinuation`, `resolveChain`, `playheadTiedFrom`) and `graceRunScheduler` matching strictly on **written** MIDI (`FIX-AC7-02`).
      - Shift `TimedEvent.MIDIPitch` via `sound.soundingMIDI(...)` on grace notes, ornament slices, notes, and chord tones.
  - Author `pkg/core/playback/instrument.go` (stdlib + `score`, zero float fields):
    - Implement `instrumentForRole(role score.PartRole) InstrumentKind` mapping all 12 roles deterministically (`FIX-AC7-01`).
    - Implement `partSoundProfile` (`newPartSoundProfile`, `soundingMIDI`, `isTransposed`) clamping `writtenMIDI + semitones` strictly to `[21..108]` (`FIX-AC7-02`).
  - Author unit tests in `pkg/core/playback/instrument_playback_test.go` covering `FIX-AC7-01` through `FIX-AC7-03`:
    - Exhaustive 12-role -> 6-`InstrumentKind` mapping table (`FIX-AC7-01`).
    - Bb Clarinet written `C5` (72) -> sounding `Bb4` (70); extreme low clamp (`22 + (-7) -> 21`); extreme high clamp (`107 + 3 -> 108`); tied and grace continuations on clamped extreme notes proving matching occurs on written MIDI (`FIX-AC7-02`).
    - Trill on Bb Clarinet written `A4` in concert Eb (written F major) verifying written `Bb4` upper neighbor shifts to sounding `Ab4` (MIDI `68`) alternating with `G4` (`67`) (`FIX-AC7-03`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/playback/...
  ```
- **`done_when`:** All `pkg/core/playback` tests pass with `-race`, `playback.go` declares 6 `InstrumentKind` constants and stays `<= 500` LOC, and `instrument.go` contains zero float fields.

---

### `MP-05` — 16/16 Corpus Roles, Transposition Round-Trip & 6-Family Playback CLI Gate
- **`deps`:** `["MP-03", "MP-04"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/codec_test.go` *(verify sounding MIDI 70 via `playback.Compile` if deferred from `MP-02`)*
  - `cmd/jiwa-cli/mxl_corpus_test.go`
- **Implementation Requirements:**
  - Update `pkg/core/musicxml/codec_test.go` (if not already asserting sounding playback MIDI in `MP-02`): assert `playback.Compile(res.Score, 1)` produces `InstrumentWoodwind` and sounding `MIDIPitch == 70` (`Bb4`) for written `C5` (`FIX-AC6-02`).
  - Update `cmd/jiwa-cli/mxl_corpus_test.go` (preserving all Slice 2–5 assertions):
    - Extend `assertNoChordOrVoiceWarnings` to reject `musicxml.WarnTranspositionApplied` across all 16 corpus scores on both initial import and round-trip re-import (`FIX-AC6-01`).
    - Assert exact expected `PartRole` slices across all 16 corpus scores on both initial import and round-trip re-import (`FIX-AC5-01`, `FIX-AC5-02`):
      - `mozart-k155-mvt1`, `mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `schumann-op41no1-mvt2` -> `[violin, violin, viola, cello]`.
      - `corelli-op3no1-grave` -> `[violin, violin, organ]`.
      - `weber-concertino-clarinet` -> `[clarinet, piano]`.
      - `bach-bwv1.6` -> `[horn, soprano, alto, tenor, bass]`.
      - Unnamed 2-staff (`verdi-la-donna-e-mobile`, `mozart-k545-mvt1-expo`, `schumann-dichterliebe-no2` P2) -> `piano`; zero single-staff DAW-default `"Grand Piano"` parts misclassified as `piano`.
    - Assert lossless preservation of `Part.Transpose` and `MeasureMap` concert `KeySignature` across export -> re-import for all 16 scores (`FIX-AC6-03`).
    - On `weber-concertino-clarinet`, assert P1 `Transpose{-1, -2, 0}`, concert `MeasureMap[0].KeySignature.Fifths == -3`, written `ActivePartKeySignature(0, 0).Fifths == -1`, `InstrumentWoodwind` on P1 and `InstrumentPiano` on P2 in compiled `playback.Plan`, and sounding `MIDIPitch` shifted by `-2` (`FIX-AC6-01`, `FIX-AC7-02`).
    - Assert compiled `playback.Plan` emits `InstrumentStrings` on string quartets, `InstrumentOrgan` on Corelli P3, and `InstrumentBrass` on Bach BWV 1.6 P1 (`FIX-AC7-01`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./cmd/jiwa-cli/... ./pkg/core/musicxml/... ./pkg/core/playback/...
  ```
- **`done_when`:** All 16/16 corpus scores pass the 5-stage CLI round-trip with exact expected roles, preserved transpositions and concert keys, zero `WarnTranspositionApplied`, `>= 98%` tone retention, and accurate 6-family sounding playback plans.

---

### `MP-06` — Domain Purity, Rational Invariant, LOC Budgets, Ontology & Frozen-Boundary Gate
- **`deps`:** `["MP-05"]`
- **`blast_radius`:**
  - `docs/epics/ensemble-instruments-transposition/domains/musicxml-playback/06-software.md` *(Stage 5 SWE report; repo-wide verification gate)*
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./...` confirming `TestStaticCorePurity` passes (zero forbidden imports, zero external deps, zero float fields outside `playback`'s 4 allowlisted DTOs, ISP `<= 4` methods, anti-anemic receiver counts).
  - Run `bizwf ontology check` and confirm `status: "ok"`.
  - Verify zero `float32`/`float64` identifiers exist in non-test files under `pkg/core/musicxml/`.
  - Verify `coding-ontology/v1` budgets: every non-DTO domain type (`partPreScan`, `partRoleClassifier`, `transposeDecoder`, `concertKeyResolver`, `partInstrumentExporter`, `partSoundProfile`, `InstrumentKind`, `MusicXMLCodec`, `DefaultPlaybackCompiler`) has `>= 1` receiver method, functions `<= 50 LOC`, `nesting <= 3`, and every non-test file under `pkg/core/musicxml/` and `pkg/core/playback/` stays `<= 500 LOC`.
  - Verify `git diff --name-only` stays strictly inside `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`, and `docs/epics/ensemble-instruments-transposition/domains/musicxml-playback/**`, with zero edits to frozen/protected paths.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && \
    test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
    ! grep -rnE '\bfloat(32|64)\b' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/ && \
    find pkg/core/musicxml pkg/core/playback -maxdepth 1 -name '*.go' ! -name '*_test.go' -exec awk 'END{if(NR>500){print FILENAME ": " NR " LOC > 500"; exit 1}}' {} \;
  ```
- **`done_when`:** Full Go race suite passes, `bizwf ontology check` returns `status: "ok"`, zero floats exist in `pkg/core/musicxml/`, non-test files stay `<= 500` LOC, zero frozen paths are touched, and all `AC-4`–`AC-7` (`FIX-AC5*`–`FIX-AC7*`) oracles are green.

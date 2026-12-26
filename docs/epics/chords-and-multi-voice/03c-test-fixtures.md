# 03c. Test Plan & Independent Fixtures — `chords-and-multi-voice`

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Owner:** QA Agent (Stage 3B — Independent Black-Box Oracle)  
> **Upstream Gate Verified:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:corpus-mxl-ensemble-support`)  
> **Information Asymmetry:** Authored strictly from `02b-epic-prd.md`, `AGENTS.md`, and `testdata/corpus/manifest.json`. Zero implementation files (`internal/adapters/*`, `src/*`, `pkg/core/**/*.go`, `web/src/**`) were read or modified.  
> **Coverage:** 14/14 Acceptance Criteria (`AC-1`–`AC-14`), 16/16 Corpus Scores, 20 Behavioral Mutants (`M-01`–`M-20`).

---

## 1. Traceability Matrix (`AC-1` – `AC-14`)

| AC | Story | Domain | Positive Fixture IDs | Negative / Boundary / Mutant Fixture IDs | Mutants Killed | Primary SEiT Oracle Command |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `score-core` | `F-01A`, `F-01B`, `F-01C` | `F-01N1`–`F-01N5` | `M-01`, `M-02` | `go test -race -count=1 ./pkg/core/note/... ./pkg/core/score/...` |
| **AC-2** | US-2 | `score-core` | `F-02A`, `F-02B`, `F-02C`, `F-02D` | `F-02N1`–`F-02N4` | `M-03`, `M-04`, `M-05` | `go test -race -count=1 ./pkg/core/score/...` |
| **AC-3** | US-3 | `score-core` | `F-03A`, `F-03B`, `F-03C` | `F-03N1`–`F-03N4` | `M-06`, `M-07` | `go test -race -count=1 ./pkg/core/score/...` |
| **AC-4** | US-3 | `score-core` | `F-04A`, `F-04B`, `F-04C` | `F-04N1`–`F-04N5` | `M-08`, `M-09`, `M-10` | `go test -race -count=1 ./pkg/core/score/... ./pkg/core/lint/... ./pkg/core/dsl/...` |
| **AC-5** | US-1..3 | `score-core` | `F-05A` | `F-05N1` | `M-11` | `go test -race -count=1 ./... && bizwf ontology check` |
| **AC-6** | US-4 | `musicxml-playback` | `F-06A` (16/16 corpus matrix) | `F-06N1` | `M-12`, `M-13`, `M-14` | `go test -race -count=1 ./pkg/core/musicxml/... ./cmd/jiwa-cli/...` |
| **AC-7** | US-4 | `musicxml-playback` | `F-07A`, `F-07B`, `F-07C` | `F-07N1`–`F-07N3` | `M-12`, `M-13`, `M-15` | `go test -race -count=1 ./pkg/core/musicxml/...` |
| **AC-8** | US-5 | `musicxml-playback` | `F-08A`, `F-08B`, `F-08C` | `F-08N1`–`F-08N3` | `M-16`, `M-17` | `go test -race -count=1 ./pkg/core/playback/...` |
| **AC-9** | US-6 | `engraver-mei` | `F-09A`, `F-09B`, `F-09C` | `F-09N1`–`F-09N3` | `M-18` | `cd web && npm test -- --run src/engraver/` |
| **AC-10** | US-6 | `engraver-mei` | `F-10A` | `F-10N1`, `F-10N2` | `M-19` | `cd web && npm test -- --run src/engraver/` |
| **AC-11** | US-5, US-7 | `web-editor-chords` | `F-11A`, `F-11B`, `F-11C` | `F-11N1`, `F-11N2` | `M-20` | `cd web && npm test -- --run src/playback/ src/core-client/` + gzip check |
| **AC-12** | US-7 | `web-editor-chords` | `F-12A`, `F-12B`, `F-12C` | `F-12N1`–`F-12N4` | `M-11`, `M-20` | `cd web && npm run typecheck && npm test -- --run src/editor/` |
| **AC-13** | US-7 | `web-editor-chords` | `F-13A`, `F-13B`, `F-13C` | `F-13N1` | `M-19`, `M-20` | `cd web && npx playwright test e2e/ac22-chords-and-multivoice.spec.ts` |
| **AC-14** | All | All | `F-14A` | `F-14N1` | All | `./scripts/goal-verify.sh && ./scripts/goal-corpus-oracle.sh` |

---

## 2. Detailed Fixtures & Mutant-Killing Cases by AC

### AC-1 — Canonical `KindChord` AST & Backward Compatibility (`score-core`)

#### Positive Fixtures
- **`F-01A` — Valid 3-tone C-major chord JSON:**
  ```json
  {
    "eventId": "ev_c_maj",
    "kind": "chord",
    "offset": { "num": 0, "den": 1 },
    "duration": { "num": 1, "den": 4 },
    "pitches": [
      { "step": "C", "alter": 0, "octave": 4 },
      { "step": "E", "alter": 0, "octave": 4 },
      { "step": "G", "alter": 0, "octave": 4 }
    ],
    "lyrics": [{ "verse": 1, "text": "Hal" }]
  }
  ```
  - **Expected Output:** `Event.Validate() == nil`; `IsChord() == true`; `IsPitched() == true`; `Pitch == nil`; `len(AllPitches()) == 3`; `BottomPitch() == C4 (MIDI 60)`; `TopPitch() == G4 (MIDI 67)`; `ContainsMIDI(64) == true`; `ContainsMIDI(65) == false`. Marshal → unmarshal round-trip preserves exact fields (`pitch` omitted).
- **`F-01B` — Legacy single-note `.jiwa.json` v1/v2 backward compat:**
  - Input: Existing *Abide With Me* / Epic 1 single-note fixtures containing only `kind: "note"` and `pitch: {...}` (no `pitches` key).
  - **Expected Output:** Decodes with `Validate() == nil`, `Pitches == nil`, and re-encodes **byte-identically** without emitting `"pitches"` or `"tiePitch"`.
- **`F-01C` — `jw1` compact `#s=1.` chord & partial-tie round-trip:**
  - Input token: `c:C4,E4,G4:1/4:Hal` and optional 7th tab on tie line `S\ttie\t...\tE4`.
  - **Expected Output:** Decodes to identical `KindChord` (`C4, E4, G4`, `1/4`, lyric `"Hal"`) and `SpanTie{TiePitch: &E4}`; legacy `#s=1.` single-note links decode byte-compatibly with `TiePitch == nil`.

#### Boundary & Invariant Violation Cases
- **`F-01N1` (Disjointness — `KindChord` with non-nil `Pitch`):** `{ kind: "chord", pitch: C4, pitches: [C4, E4] }` → MUST fail `Validate()`.
- **`F-01N2` (Cardinality — `KindChord` with `< 2` pitches):** `{ kind: "chord", pitches: [] }` and `{ kind: "chord", pitches: [C4] }` → MUST fail `Validate()`.
- **`F-01N3` (Strict MIDI ascending order):** `{ kind: "chord", pitches: [E4, C4] }` and `{ kind: "chord", pitches: [C4, C4] }` and enharmonic duplicate `{ kind: "chord", pitches: [C#4, Db4] }` (MIDI 61 == 61) → MUST fail `Validate()` (kills `M-01`).
- **`F-01N4` (Disjointness — `KindNote` / `KindRest`):** `KindNote` with non-empty `pitches` → fail; `KindRest` with non-nil `pitch`, non-empty `pitches`, or non-empty `lyrics` → fail.
- **`F-01N5` (Deep `Clone` isolation):** Clone a `KindChord` event, mutate `cloned.Pitches[0]` → original `ev.Pitches[0]` MUST remain unchanged (kills `M-02`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/note/... ./pkg/core/score/...
```

---

### AC-2 — Typed `*Chord*Command` Family & Atomic Undo/Redo (`score-core`)

#### Positive Fixtures
- **`F-02A` — `AddChordToneCommand` (`KindNote` → `KindChord` upgrade + legacy tie materialization):**
  - Input score: 4/4 measure `m1` containing `e1 = Note(C4, 1/4, lyric="A")` tied to `e2 = Note(C4, 1/4)` via legacy `SpanTie{StartEventID: "e1", EndEventID: "e2", TiePitch: nil}`.
  - Command: `AddChordToneCommand{EventID: "e1", Pitch: G4}`.
  - **Expected Output:**
    - `e1` becomes `KindChord{Pitches: [C4, G4]}` with **same `EventID: "e1"`, `Duration: 1/4`, `Lyrics: ["A"]`**.
    - Legacy `SpanTie` on `e1` automatically materializes `TiePitch: &C4` so validation remains green.
    - Re-applying `AddChordToneCommand{EventID: "e1", Pitch: G4}` (exact duplicate) is a no-op returning unchanged state.
    - 1-step Undo restores `e1` as `KindNote(C4)` and `SpanTie.TiePitch == nil` **byte-identically**.
- **`F-02B` — `RemoveChordToneCommand` (`KindChord` 3→2 and 2→1 downgrade):**
  - Input: `e1 = Chord([C4, E4, G4], 1/4, lyric="A")` with `SpanTie{TiePitch: &E4}` to `e2`.
  - Command 1: `RemoveChordToneCommand{EventID: "e1", Pitch: E4}` → `Chord([C4, G4])`, `EventID`/`Duration`/`Lyrics` preserved, `SpanTie{TiePitch: &E4}` pruned by `reconcileSpans()`.
  - Command 2: `RemoveChordToneCommand{EventID: "e1", Pitch: G4}` → downgrades to `KindNote{Pitch: &C4, Pitches: nil}`, `EventID`/`Duration`/`Lyrics` preserved.
  - **Expected Output:** Undo x2 restores exact 3-note chord and `SpanTie{TiePitch: &E4}` byte-identically.
- **`F-02C` — `SetChordPitchesCommand`:**
  - Input: `e1 = Note(C4, 1/4)` (or `Chord([C4, E4])`).
  - Command: `SetChordPitchesCommand{EventID: "e1", Pitches: [G4, C4, E4]}` (unsorted input normalized).
  - **Expected Output:** `e1` becomes `Chord([C4, E4, G4])` preserving `EventID`/`Duration`/`Lyrics`, materializing legacy `TiePitch` on upgrade; `len == 1` downgrades to `KindNote`.
- **`F-02D` — `PutChordCommand` with `AutoTie: true` across barline:**
  - Input: 4/4 measure `m1`, voice slot `2` (does not exist yet on `m1` or `m2`), offset `3/4`.
  - Command: `PutChordCommand{MeasureID: "m1", StaffID: "st1", VoiceIndex: 2, Offset: 3/4, Duration: 1/2, Pitches: [C4, E4, G4], AutoTie: true}`.
  - **Expected Output:**
    - Provisions missing voices `0..2` on `m1` and spilled/appended `m2` without panicking.
    - Splits into `Chord([C4, E4, G4], 1/4)` at `m1[3/4]` and `Chord([C4, E4, G4], 1/4)` at `m2[0]`.
    - Creates **3 distinct `SpanTie`s** with `TiePitch` = `C4`, `E4`, `G4` respectively.
    - 1-step Undo removes the split chord, ties, and restores pre-command voice/measure structure byte-identically.

#### Boundary & Invariant Violation Cases
- **`F-02N1` (Enharmonic MIDI collision on `AddChordToneCommand`):** Adding `C#4` to a chord containing `Db4` (MIDI 61 == 61) → MUST return `ErrInvalidTarget` and leave state unchanged (kills `M-03`).
- **`F-02N2` (Empty `SetChordPitchesCommand`):** `Pitches: []` or duplicate-MIDI `[C4, C4]` → MUST return validation error.
- **`F-02N3` (Removing last pitch or absent pitch):** `RemoveChordToneCommand` on `KindNote` or absent pitch `F#5` → MUST reject without mutating AST (kills `M-04`).
- **`F-02N4` (Transpose clamping collision on chord):** Transposing a chord containing `[B8, C9]` up so both clamp to the same top MIDI pitch → MUST reject with error rather than emitting duplicate-MIDI chord (kills `M-05`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-3 — 4-Voice Cap Lift & `RemoveVoiceCommand` Slot Remapping (`score-core`)

#### Positive Fixtures
- **`F-03A` — `AddVoiceCommand` up to 4 voices:**
  - Start with 1-voice staff (`len(Voices) == 1`). Execute `AddVoiceCommand` 3 times.
  - **Expected Output:** `MaxVoicesPerStaff == 4`; `len(Voices) == 4` (slots `0, 1, 2, 3`), each initialized with canonical full-measure rest.
- **`F-03B` — `RemoveVoiceCommand` middle voice (`vIdx = 1`) with span-slot remapping:**
  - Input: 4-voice measure `m1` on `st1` with:
    - Same-measure `SpanSlur` on `VoiceSlot: 1` (deleted voice)
    - Same-measure `SpanTie` on `VoiceSlot: 2` (shifted voice)
    - Same-measure `SpanSlur` on `VoiceSlot: 3` (shifted voice)
    - Cross-bar `SpanTie` from `m1` `VoiceSlot: 2` to `m2` `VoiceSlot: 2` (broken when only `m1` drops voice 1)
  - Command: `RemoveVoiceCommand{MeasureID: "m1", StaffID: "st1", VoiceIndex: 1}`.
  - **Expected Output:**
    - `len(m1.Voices) == 3` (original slots `0, 2, 3` become `0, 1, 2`).
    - Deleted-voice slur (`slot 1`) and broken cross-bar tie are pruned cleanly.
    - Shifted same-measure tie decrements `VoiceSlot: 2 -> 1`.
    - Shifted same-measure slur decrements `VoiceSlot: 3 -> 2`.
    - `Patch.SpansChanged == true` with accurate `BeforeSpans` and `AfterSpans`.
    - 1-step Undo restores `len(m1.Voices) == 4`, original voice order, and exact `VoiceSlot`s byte-identically.
- **`F-03C` — `RemoveVoiceCommand` on outer voice (`vIdx = 3`):**
  - Removes slot `3`; slots `0, 1, 2` untouched; Undo restores slot `3`.

#### Boundary & Invariant Violation Cases
- **`F-03N1` (5th voice rejected):** Calling `AddVoiceCommand` when `len(Voices) == 4` → MUST return error and keep `len(Voices) == 4` (kills `M-06`).
- **`F-03N2` (Primary voice 0 protected):** `RemoveVoiceCommand{VoiceIndex: 0}` → MUST return `ErrInvalidTarget`.
- **`F-03N3` (Out-of-range voice index):** `RemoveVoiceCommand{VoiceIndex: -1}` and `RemoveVoiceCommand{VoiceIndex: 4}` → MUST return error.
- **`F-03N4` (No silent `VoiceSlot` collapse on `score.Validate`):** Measure with 4 voices and spans on slots `2` and `3` MUST pass `Validate()`; span with `VoiceSlot: 4` MUST fail `Validate()` (kills `M-07`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-4 — Partial Chord Ties & Partially-Tied Lyrics Rule (`score-core`)

#### Positive Fixtures
- **`F-04A` — Partial chord ties (2 of 4 tones tied):**
  - Input: `e1 = Chord([C4, E4, G4, B4])`, `e2 = Chord([C4, E4, A4, C5])`, with `SpanTie{Start: e1, End: e2, TiePitch: &C4}` and `SpanTie{Start: e1, End: e2, TiePitch: &E4}`.
  - **Expected Output:** `Validate() == nil`. Both distinct-MIDI ties coexist on `(e1, e2)`. `TiedIncomingMIDIs()[e2]` contains `{60, 64}`. `TiedContinuationIDs()` does **NOT** contain `e2` (since `A4`/`C5` are newly attacked).
- **`F-04B` — Partially-tied chord WITH lyric (allowed):**
  - Same `F-04A` with `e2.Lyrics = [{Verse: 1, Text: "sing"}]`.
  - **Expected Output:** `Validate() == nil`; `reconcileSpans()` does **NOT** strip `"sing"`.
- **`F-04C` — Legacy `TiePitch == nil` on `Note <-> Chord`:**
  - `Note(E4) -> Chord([C4, E4, G4])` with `TiePitch: nil` → VALID (resolves to MIDI `64`).
  - `Chord([C4, E4, G4]) -> Note(G4)` with `TiePitch: nil` → VALID (resolves to MIDI `67`).
  - `SpanSlur` connecting `KindChord -> KindChord` → VALID (`IsPitched()`).

#### Boundary & Invariant Violation Cases
- **`F-04N1` (`TiePitch` on non-tie span):** `SpanSlur`, `SpanDynamic`, or `SpanHairpin` with `TiePitch != nil` → MUST fail with `ErrInvalidSpan` (kills `M-08`).
- **`F-04N2` (Ambiguous `Chord -> Chord` tie with `TiePitch == nil`):** `e1 = Chord([C4, E4]) -> e2 = Chord([C4, E4])` with `TiePitch: nil` → MUST fail with `ErrInvalidSpan`.
- **`F-04N3` (Same-MIDI branching tie):** Two `SpanTie`s starting at `e1` with `TiePitch: &C4` (or ending at `e2` with `TiePitch: &C4`) → MUST fail validation (kills `M-09`).
- **`F-04N4` (Fully-tied chord WITH lyric):** All pitches of `e2 = Chord([C4, E4])` have incoming ties AND `e2.Lyrics` is non-empty → MUST fail `Validate()` (and `reconcileSpans()` MUST strip the lyric regardless of span slice order and record the measure in `Patch.Touched`, killing `M-10`).
- **`F-04N5` (Lint safety & tessitura across chord tones):** `pkg/core/lint` on a chord `[C4, E4, C7]` where only `C7` exceeds tessitura MUST NOT panic and MUST report the tessitura violation on `C7`.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/... ./pkg/core/lint/... ./pkg/core/dsl/...
```

---

### AC-5 — Core Purity & Protected-Path Guardrails (`score-core`)

#### Positive & Negative Cases
- **`F-05A` — Full Go test + purity + ontology check:** All packages pass with `-race -count=1`; `TestStaticCorePurity` reports 0 external deps, 0 `float64` outside `pkg/core/playback`, and `<= 4` methods per interface.
- **`F-05N1` — Zero protected-path diffs:** `git diff --name-only` contains ZERO files under `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum` (kills `M-11`).

#### Oracle Command
```bash
go test -race -count=1 ./... && bizwf ontology check && git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum
```

---

### AC-6 — 16/16 Corpus MusicXML Round-Trip Zero Chord/Voice Warnings (`musicxml-playback`)

#### Positive Fixture (`F-06A` — Complete 16-Score Corpus Matrix)
Run `jiwa-cli import-xml` → `validate` → `compile-playback` → `export-xml` → re-import on every score in `testdata/corpus/manifest.json`:

| # | Corpus ID | Path | Format | SHA-256 Prefix | Slice 2 Stress Focus |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `bach-bwv1.6` | `testdata/corpus/choral/bach-bwv1.6.mxl` | mxl | `54915cba` | Choral multi-part baseline |
| 2 | `bach-bwv10.7` | `testdata/corpus/choral/bach-bwv10.7.mxl` | mxl | `6dc6f5dc` | Empty/missing `<voice>` defaults to `"1"` |
| 3 | `bach-bwv101.7` | `testdata/corpus/choral/bach-bwv101.7.mxl` | mxl | `2bbdabf8` | Empty/missing `<voice>` defaults to `"1"` |
| 4 | `monteverdi-madrigal-3-1` | `testdata/corpus/choral/monteverdi-madrigal-3-1.mxl` | mxl | `d4f7bb23` | Dense vocal polyphony |
| 5 | `chorale-with-parallels` | `testdata/corpus/choral/chorale-with-parallels.mxl` | mxl | `e09dd15f` | Multi-voice lint safety |
| 6 | `mozart-k155-mvt1` | `testdata/corpus/chamber/mozart-k155-mvt1.mxl` | mxl | `5cf25b53` | **Assert `max_simul_staff >= 3`** |
| 7 | `mozart-k458-mvt2` | `testdata/corpus/chamber/mozart-k458-mvt2.mxl` | mxl | `e9fe6f54` | Chamber chords |
| 8 | `haydn-op74no1-mvt3` | `testdata/corpus/chamber/haydn-op74no1-mvt3.mxl` | mxl | `36463daa` | Chamber chords + multi-voice |
| 9 | `schumann-op41no1-mvt2` | `testdata/corpus/chamber/schumann-op41no1-mvt2.mxl` | mxl | `24729d83` | Multi-voice string chords |
| 10 | `corelli-op3no1-grave` | `testdata/corpus/chamber/corelli-op3no1-grave.xml` | xml | `aec1ffc1` | Multi-voice baroque XML |
| 11 | `weber-concertino-clarinet` | `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` | mxl | `344a87bd` | **Former crasher**; 4-tone chords, 16 partial chord ties, staff-2 dynamics |
| 12 | `handel-lascia-chio-pianga` | `testdata/corpus/ensemble/handel-lascia-chio-pianga.mxl` | mxl | `e4129909` | **Former crasher**; staff-2 voices `"5","6"`, staff-2 dynamics |
| 13 | `verdi-la-donna-e-mobile` | `testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl` | mxl | `5e7ebb83` | Staff-2 voices `"5","6"`, **5 chords with lyrics**, staff-2 dynamics |
| 14 | `schumann-dichterliebe-no2` | `testdata/corpus/keyboard-vocal/schumann-dichterliebe-no2.xml` | xml | `dc61c2c8` | **Former crasher**; **`max_simul_staff >= 3`**, chords + multi-voice |
| 15 | `mozart-k545-mvt1-expo` | `testdata/corpus/keyboard-vocal/mozart-k545-mvt1-expo.mxl` | mxl | `5b72d6c0` | Staff-2 voice `"2"` → slot `0` |
| 16 | `joplin-maple-leaf-rag` | `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl` | mxl | `5fe979be` | Staff-2 voices `"5","6"`, **`max_simul_staff >= 3`**, staff-2 dynamics |

- **Pass Criteria (ALL 16 scores):**
  - `0` `NormalizeGaps` errors (kills `M-12`)
  - `0` `WarnChordTruncated` warnings (kills `M-13`)
  - `0` `WarnExtraVoiceDropped` warnings (kills `M-14`)
  - Exact `parts` and `measureMap` counts preserved across export → re-import
  - `>= 98%` pitched tone retention across all 16 scores
  - Chord lyrics preserved on `verdi-la-donna-e-mobile`
  - Staff-2 `<direction>` (`<staff>2</staff>`) dynamics/hairpins preserved on `weber`, `handel`, `joplin`, and `verdi`

#### Boundary Case
- **`F-06N1` — Zero silent fallback on `weber`, `handel`, `schumann-dichterliebe-no2`:** Any regression routing `<chord/>` into voice slot `1` immediately triggers `NormalizeGaps` overlap error on these 3 scores.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/musicxml/... ./cmd/jiwa-cli/...
```

---

### AC-7 — Partial Chord-Tie & Sparse-Voice Synthetic MusicXML Fixtures (`musicxml-playback`)

#### Positive Fixtures
- **`F-07A` — Full 4+4 grand-staff voices:** Staff 1 voices `1,2,3,4` and staff 2 voices `5,6,7,8` round-trip through `import-xml -> export-xml -> re-import` with `voiceNum := sIdx*4 + vIdx + 1` (`1..4` on staff 0, `5..8` on staff 1) and zero collisions (kills `M-14`).
- **`F-07B` — Partial chord-tie matrix:** Synthetic MusicXML covering `note -> chord` tie, `chord -> note` tie, and 2-of-4 `chord -> chord` tie preserves exact tied MIDI pitches and ascending-MIDI deterministic `SpanID` ordering across export → re-import.
- **`F-07C` — Part-level cross-barline voice stability:** A part whose measure 1 uses only voice `"3"` on staff 2 and measure 2 uses voices `"3"` and `"4"` maps `"3" -> slot 0` and `"4" -> slot 1` consistently across both measures so cross-barline ties never shift slots.

#### Boundary & Invariant Violation Cases
- **`F-07N1` (5th voice on one staff):** Voices `1,2,3,4,5` on staff 1 emits `WarnExtraVoiceDropped` for voice `5` and advances `cursor` ONLY when `xn.Chord == nil`.
- **`F-07N2` (Orphan `<chord/>` after rest / bar start):** `<chord/>` with no preceding pitched `pendingNote` in the same `(sIdx, vSlot)` is safely ignored without panicking or advancing `cursor`.
- **`F-07N3` (`<grace/>` + `<chord/>` ordering):** Grace note carrying `<chord/>` returns immediately before chord merging so `st.cursor`, `st.lastNoteOffset`, and `lastPrimaryIdx` are never corrupted (kills `M-15`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/musicxml/...
```

---

### AC-8 — Polyphonic Playback & Per-Pitch Tie Coalescing (`musicxml-playback`)

#### Positive Fixtures
- **`F-08A` — 4-tone chord with 2 partial ties across barline:**
  - Input: `m1` `e1 = Chord([C4, E4, G4, B4], 1/4)`, `m2` `e2 = Chord([C4, E4, A4, C5], 1/4)`, `SpanTie{e1->e2, TiePitch: C4}` and `SpanTie{e1->e2, TiePitch: E4}`.
  - **Expected Output:**
    - At `e1` onset: 4 `TimedEvent`s sorted ascending by MIDI (`60, 64, 67, 71`).
    - Tied pitches `C4 (60)` and `E4 (64)` coalesce to `duration = 1/2` with `TiedEventIDs` containing `e2`.
    - Untied pitches `G4 (67)` and `B4 (71)` end cleanly at `duration = 1/4`.
    - At `e2` onset: ONLY `A4 (69)` and `C5 (72)` emit new `TimedEvent`s (`duration = 1/4`).
    - `PlayheadSpans`: **strictly 1** span for `e1` and **strictly 1** span for `e2`, with `e2.TiedFromID == ""` (kills `M-16`).
- **`F-08B` — Hairpin `EndVelocity` per pitch on partially-tied chord:** A crescendo spanning `m1 -> m2` extends `EndVelocity` strictly on tied tones (`C4`, `E4`) without corrupting untied siblings (`G4`, `B4`).
- **`F-08C` — Shared chord humanization (`Humanize: true` vs `false`):**
  - When `Humanize: false`: all 4 chord tones have identical `0` timing/velocity jitter.
  - When `Humanize: true`: sibling tones of the same chord share the exact same FNV-64a onset offset (block chords attack tightly together; kills `M-17`).

#### Boundary & Invariant Violation Cases
- **`F-08N1` — Fully-tied chord continuation:** When ALL pitches of `e2` are incoming-tied, `0` new `TimedEvent`s emit at `e2` onset and `e2`'s `PlayheadSpan` sets `TiedFromID = e1`.
- **`F-08N2` — Corpus polyphony threshold:** `max_simul_staff >= 3` on `joplin-maple-leaf-rag`, `mozart-k155-mvt1`, and `schumann-dichterliebe-no2`.
- **`F-08N3` — Deterministic sorting tie-break:** Output order is strictly `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)`.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/playback/...
```

---

### AC-9 — MEI `<chord>`, Partial Ties, Accidentals & 4-Layer Serialization (`engraver-mei`)

#### Positive Fixtures
- **`F-09A` — 4-tone chord with partial tie + lyric:**
  - Input: `e_12 = Chord([C4, E4, G4, B4])` partially tied on `C4` and `E4` to `e_13 = Chord([C4, E4, A4, C5])`, lyric `"Hal"` on `e_12`.
  - **Expected MEI Output:**
    - `<chord xml:id="e_12" dur="..." [stem.dir="..."]>` containing child `<note xml:id="e_12__p0" .../>` through `<note xml:id="e_12__p3" .../>` and direct child `<verse n="1"><syl>Hal</syl></verse>`.
    - Partial `<tie>` elements reference **child note IDs**: `startid="#e_12__p0" endid="#e_13__p0"` and `startid="#e_12__p1" endid="#e_13__p1"` (NOT `#e_12` → `#e_13`; kills `M-18`).
- **`F-09B` — Per-tone accidentals & octave isolation:** Chord `[F#4, F♮5]` in C major emits explicit `accid="s"` on `F4` and keeps `F5` natural without cross-octave bleed.
- **`F-09C` — Beamed mixed `<chord>` + `<note>` run & 4 `<layer>` stems:** 4 voices on one staff emit `<layer n="1">` (`stem.dir="up"`), `<layer n="2">` (`"down"`), `<layer n="3">` (`"up"`), `<layer n="4">` (`"down"`); eighth-note `<chord>` + `<note>` pair shares `<beam>`.

#### Boundary & Invariant Violation Cases
- **`F-09N1` (4-voice validator & `< 500` LOC ratchet):** `validate.ts` accepts `voices.length === 4`, rejects `voices.length === 5`, rejects `KindChord` with `< 2` or unsorted/duplicate MIDI pitches, and stays `< 500` LOC (`hitMapCoverageSpec.ts` extracted).
- **`F-09N2` (Zero Verovio log warnings):** Vendored Verovio 4.5.1 emits **0 log warnings** when rendering `F-09A` + `F-09B` + `F-09C`.
- **`F-09N3` (Partial `<tie>` renders non-empty SVG path):** Each rendered `<g class="tie">` contains a `<path>` element (proving Verovio accepted child-note `startid`/`endid`).

#### Oracle Command
```bash
cd web && npm test -- --run src/engraver/
```

---

### AC-10 — 1:1 `EventHitBox` Bijection & `layerN: 1..4` Extraction (`engraver-mei`)

#### Positive Fixture (`F-10A`)
- Render golden 4-voice + 4-tone-chord + partial-tie MEI fixture in vendored Verovio 4.5.1 WASM.
- **Expected Output:**
  - `HitMapCoverageSpec` green: **100% 1:1 AST `eventId` bijection**.
  - Every `g.chord` yields **exactly 1** `EventHitBox` with positive `bbox`, `anchorX == (minNoteheadLeft + maxNoteheadRight) / 2`, `noteheadCenterY == (minNoteheadCenterY + maxNoteheadCenterY) / 2`, and `layerN` in `{1, 2, 3, 4}`.
  - Nested `g.chord g.note` DOM elements **remain intact in SVG** (for `goal-corpus-oracle.sh`).

#### Boundary & Invariant Violation Cases
- **`F-10N1` (No double-indexed child notes):** Nested `g.chord g.note` IDs (`e_12__p0`, etc.) MUST NOT appear in the extracted hit-map `events` list (kills `M-19`).
- **`F-10N2` (`architectureBoundary.test.ts`):** Zero architecture/LOC boundary regressions.

#### Oracle Command
```bash
cd web && npm test -- --run src/engraver/
```

---

### AC-11 — Web Playback 4-Voice Validation & WASM Parity/Budget (`web-editor-chords`)

#### Positive Fixtures
- **`F-11A` — `planValidation.ts` 4-voice + chord plan:** Valid playback plan containing `voiceSlot` values `0, 1, 2, 3` and 4 simultaneous `TimedEvent`s sharing `eventId` and `startSec` passes validation.
- **`F-11B` — `HotSwapReconciler` live chord edit:** Adding `G4` to a sustaining `[C4, E4]` chord preserves `C4` and `E4` without re-triggering them while starting only `G4`.
- **`F-11C` — WASM budget + cache-busting + CLI-WASM parity:**
  - `gzip -9 -c web/public/jiwa-core.wasm | wc -c` is **`< 2,621,440` bytes (`2.5 MB`)**.
  - `?v=<sha256>` cache-buster matches built `jiwa-core.wasm`.
  - `gate2Parity.test.ts` yields byte-identical output between native `jiwa-cli` and WASM on `*Chord*Command`/4-voice replays plus `joplin-maple-leaf-rag.mxl` and `weber-concertino-clarinet.mxl`.

#### Boundary & Invariant Violation Cases
- **`F-11N1` (`voiceSlot` out of bounds):** `voiceSlot: -1` and `voiceSlot: 4` throw `ErrInvalidPlaybackPlan` (kills `M-20`).
- **`F-11N2` (Missing cache-buster skew):** Assert `jiwa-core.wasm` URL always carries a non-empty `?v=<sha256>` query parameter.

#### Oracle Command
```bash
cd web && npm test -- --run src/playback/ src/core-client/ && test "$(gzip -9 -c public/jiwa-core.wasm | wc -c)" -lt 2621440
```

---

### AC-12 — Collision-Free Chord & 4-Voice Editor Domain (`web-editor-chords`)

#### Positive Fixtures
- **`F-12A` — Same-staff chord mode (`Q`):**
  - `Q` toggles `chordInputMode = true` (`CursorMicroHudView` shows `Chord Entry (Q)`).
  - Pressing `C` on a rest inserts `Note(C4)` keeping caret anchored.
  - Pressing `E` then `G` dispatches `AddChordToneCommand` producing `Chord([C4, E4, G4])` and calls `auditionChord`.
  - `Q`, `Esc`, or `ArrowRight` exits `chordInputMode`.
- **`F-12B` — Sibelius-style interval stack & pop:**
  - `Shift+Digit3` / `Shift+Digit5` (matched via `ev.code` `/^Digit([2-8])$/`, independent of US `#` / UK `£` `ev.key`) dispatches `AddChordToneCommand` with diatonic 3rd / 5th above top pitch.
  - `Shift+Backspace` / `Shift+Delete` (without `Cmd/Ctrl`) dispatches `RemoveChordToneCommand` popping top pitch (2-note chord → `KindNote`).
- **`F-12C` — 4-voice navigation & `Cmd+K` palette:**
  - `Shift+V` x3 dispatches `AddVoiceCommand` up to 4 voices; `V` cycles `V1 -> V2 -> V3 -> V4 -> V1`; `CursorMicroHudView` shows `V2/4` when `voices.length > 1`.
  - `Cmd+K` exposes `Remove Active Voice (V2–V4)`, `Switch to Voice 1..4`, `Toggle Chord Mode (Same-Staff)`, `Add Chord Tone: +3rd/+5th/+Octave`, and `Remove Top Chord Tone`.

#### Boundary & Invariant Violation Cases
- **`F-12N1` (Epic 2 keymap bans intact):** `Alt+*` remains globally rejected; `Shift+A..G` remains banned in Arrange; `A–G` and `X` SATB `ChordStackSession` work unchanged.
- **`F-12N2` (ISP & LOC ratchets):** `ports.ts` remains untouched (`15` interfaces, `<= 4` methods/interface); `editorSession.ts` stays `< 500` LOC (via `chordVoicePolicy.ts`).
- **`F-12N3` (Header budget):** `36px` header stays `<= 6` controls.
- **`F-12N4` (No fake wiring):** `AddChordTone`/`RemoveChordTone`/`PutChord`/`SetChordPitches`/`AddVoice`/`RemoveVoice` are referenced in non-test `web/src/editor/` code.

#### Oracle Command
```bash
cd web && npm run typecheck && npm test -- --run src/editor/
```

---

### AC-13 — Playwright Offline E2E `ac22-chords-and-multivoice.spec.ts` (`web-editor-chords`)

#### Positive Fixtures
- **`F-13A` — Interactive chord entry & Undo:** Press `Q`, enter root + `Shift+Digit3` + `Shift+Digit5` → assert rendered `g.chord` with `>= 3` child `g.note` elements and positive bboxes; click chord → assert `.jiwa-selection-rect`; `Shift+Backspace` x2 reduces `3 -> 2 -> 1` note; Undo restores chord; exported JSON contains `"kind": "chord"`.
- **`F-13B` — Interactive 4-voice creation & removal:** Press `Shift+V` x3 → assert 4 rendered `g.layer` elements; press `V` to cycle `V1..V4`; open `Cmd+K` and run `Remove Active Voice (V2–V4)` on V2 → assert 3 layers; Undo restores 4 voices.
- **`F-13C` — Real `.mxl` upload:** Upload `joplin-maple-leaf-rag.mxl` and `weber-concertino-clarinet.mxl` via the real file-import entry point → assert `import-error-banner` hidden, `>= 10` `g.chord` and `>= 50` `g.note` elements with positive bboxes, and `0` `WarnChordTruncated` / `WarnExtraVoiceDropped` warnings.

#### Boundary Case
- **`F-13N1` — Zero runtime errors:** Assert `console.error` count == `0` and `pageerror` count == `0` throughout `F-13A`–`F-13C`.

#### Oracle Command
```bash
cd web && npx playwright test e2e/ac22-chords-and-multivoice.spec.ts
```

---

### AC-14 — Full Build, Oracle Sub-Criteria & Live GitHub Pages Gate (All)

#### Positive Fixture (`F-14A`) & Negative Case (`F-14N1`)
- **`F-14A`:** Full Go test suite (`-race`), TS typecheck + unit tests + production build, local Playwright E2E, and post-deploy `./scripts/goal-verify.sh` + `./scripts/goal-corpus-oracle.sh` against `https://edcariadhy.github.io/jiwa/` pass with `pillar:mxl-web` green and zero chord/voice failures across all 16 corpus scores.
- **`F-14N1`:** Zero `console.error`, zero `pageerror`, zero HTTP `>= 400`, and zero edits to any forbidden/protected path.

#### Oracle Command
```bash
go test -race -count=1 ./... && (cd web && npm run typecheck && npm test && npm run build) && ./scripts/goal-verify.sh && ./scripts/goal-corpus-oracle.sh
```

---

## 3. Mutation Testing Checklist (`M-01` – `M-20`)

| Mutant ID | Injected Fault | Killed By |
| :--- | :--- | :--- |
| `M-01` | Allow duplicate or descending MIDI in `KindChord.Validate()` | `F-01N3` |
| `M-02` | Shallow-copy `Pitches` slice in `Event.Clone()` | `F-01N5` |
| `M-03` | Allow enharmonic duplicate MIDI (`C#4` + `Db4`) in `AddChordToneCommand` | `F-02N1` |
| `M-04` | Lose `EventID`/`Duration`/`Lyrics` when downgrading 2-note chord → `KindNote` | `F-02B`, `F-02N3` |
| `M-05` | Allow transpose clamping MIDI collision inside a chord | `F-02N4` |
| `M-06` | Leave `MaxVoicesPerStaff` at `2` or allow `5`th voice | `F-03A`, `F-03N1` |
| `M-07` | Skip `VoiceSlot` decrement on shifted same-measure spans in `RemoveVoiceCommand` | `F-03B`, `F-03N4` |
| `M-08` | Accept non-nil `TiePitch` on `SpanSlur`/`SpanDynamic`/`SpanHairpin` | `F-04N1` |
| `M-09` | Key tie branching only by `EventID` instead of `(EventID, MIDI)` | `F-04A`, `F-04N3` |
| `M-10` | Strip lyrics on partially-tied chords (instead of only fully-tied) | `F-04B`, `F-04N4` |
| `M-11` | Edit `docs/ontology.cue`, `ports.ts`, or exceed 500 LOC in `validate.ts`/`editorSession.ts` | `F-05N1`, `F-09N1`, `F-12N2` |
| `M-12` | Route `<chord/>` tones into voice slot `1` in MusicXML importer | `F-06A`, `F-06N1` |
| `M-13` | Drop 3rd+ chord tone with `WarnChordTruncated` | `F-06A` |
| `M-14` | Hardcode `sIdx*2 + vIdx + 1` or reject voices `> 4` in MusicXML codec | `F-06A`, `F-07A` |
| `M-15` | Merge `<grace/>` + `<chord/>` before grace early-return | `F-07N3` |
| `M-16` | Set `PlayheadSpan.TiedFromID != ""` on partially-tied chord | `F-08A` |
| `M-17` | Compute independent FNV-64a jitter per tone inside one chord | `F-08C` |
| `M-18` | Emit `<tie startid="#chordId" endid="#chordId"/>` instead of child note IDs | `F-09A`, `F-09N3` |
| `M-19` | Include nested `g.chord g.note` IDs in `EventHitBox` map | `F-10A`, `F-10N1` |
| `M-20` | Leave `voiceSlot <= 1` check in `planValidation.ts` or `cursor.ts` | `F-11A`, `F-11N1`, `F-12C` |

---

## 4. Black-Box Provenance & Handoff Verification

- **Upstream Gate Checked:** `bizwf board --json` confirmed `epic-prd` (`02b-epic-prd.md`) is `status: "approved"` (`approved_by: "goal-charter:corpus-mxl-ensemble-support"`).
- **Strict Information Asymmetry Honored:** Zero files matching `internal/adapters/*`, `(^|/)src/*`, `pkg/core/**/*.go`, or `web/src/**` were read or written during Stage 3B.
- **Next Stage:** Run `bizwf handoff --epic chords-and-multi-voice --artifact test-fixtures` to deliver this independent oracle to Stage 4/5 (`TRD-II` / `SWE` / `SEiT`).

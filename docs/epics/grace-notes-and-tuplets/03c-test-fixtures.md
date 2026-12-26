# 03c. Test Plan & Independent Fixtures — `grace-notes-and-tuplets`

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Owner:** QA Agent (Stage 3B — Independent Black-Box Oracle)  
> **Upstream Gate Verified:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:corpus-mxl-ensemble-support`, `hitl_required: true`)  
> **Information Asymmetry:** Authored strictly from `02b-epic-prd.md`, `AGENTS.md`, and `testdata/corpus/manifest.json`. Zero implementation files (`internal/adapters/*`, `(^|/)src/*`, `pkg/core/**/*.go`, `web/src/**`) were read or modified.  
> **Coverage:** 14/14 Acceptance Criteria (`AC-1`–`AC-14`), 16/16 Corpus Scores, 24 Behavioral Mutants (`M-01`–`M-24`).

---

## 1. Traceability Matrix (`AC-1` – `AC-14`)

| AC | Story | Domain | Positive Fixture IDs | Negative / Boundary / Mutant Fixture IDs | Mutants Killed | Primary SEiT Oracle Command |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `score-core` | `F-01A`, `F-01B`, `F-01C`, `F-01D` | `F-01N1`–`F-01N6` | `M-01`, `M-02`, `M-03`, `M-04` | `go test -race -count=1 ./pkg/core/note/... ./pkg/core/score/...` |
| **AC-2** | US-1 | `score-core` | `F-02A`, `F-02B`, `F-02C`, `F-02D` | `F-02N1`–`F-02N4` | `M-05`, `M-06`, `M-07` | `go test -race -count=1 ./pkg/core/score/... ./pkg/core/lint/... ./pkg/core/dsl/...` |
| **AC-3** | US-2 | `score-core` | `F-03A`, `F-03B`, `F-03C`, `F-03D` | `F-03N1`–`F-03N3` | `M-08`, `M-09` | `go test -race -count=1 ./pkg/core/score/...` |
| **AC-4** | US-1..2 | `score-core` | `F-04A` | `F-04N1` | `M-10` | `go test -race -count=1 ./... && bizwf ontology check` |
| **AC-5** | US-3 | `musicxml-playback` | `F-05A` (16/16 corpus matrix) | `F-05N1` | `M-11`, `M-12` | `go test -race -count=1 ./pkg/core/musicxml/... ./cmd/jiwa-cli/...` |
| **AC-6** | US-3 | `musicxml-playback` | `F-06A`, `F-06B`, `F-06C`, `F-06D` | `F-06N1`–`F-06N4` | `M-11`, `M-12`, `M-13`, `M-14` | `go test -race -count=1 ./pkg/core/musicxml/...` |
| **AC-7** | US-4 | `musicxml-playback` | `F-07A`, `F-07B`, `F-07C`, `F-07D` | `F-07N1`–`F-07N3` | `M-15`, `M-16`, `M-17` | `go test -race -count=1 ./pkg/core/playback/...` |
| **AC-8** | US-4 | `musicxml-playback` | `F-08A`, `F-08B`, `F-08C` | `F-08N1`–`F-08N2` | `M-18` | `go test -race -count=1 ./pkg/core/playback/...` |
| **AC-9** | US-5 | `engraver-mei` | `F-09A`, `F-09B`, `F-09C`, `F-09D` | `F-09N1`–`F-09N4` | `M-19`, `M-20`, `M-21` | `cd web && npm test -- --run src/engraver/` |
| **AC-10** | US-5 | `engraver-mei` | `F-10A` | `F-10N1`, `F-10N2` | `M-20`, `M-21` | `cd web && npm test -- --run src/engraver/` |
| **AC-11** | US-7 | `web-editor-rhythm` | `F-11A`, `F-11B`, `F-11C` | `F-11N1`, `F-11N2` | `M-22` | `cd web && npm test -- --run src/playback/ src/core-client/` + gzip check |
| **AC-12** | US-6 | `web-editor-rhythm` | `F-12A`, `F-12B`, `F-12C` | `F-12N1`–`F-12N4` | `M-10`, `M-23` | `cd web && npm run typecheck && npm test -- --run src/editor/` |
| **AC-13** | US-6, US-7 | `web-editor-rhythm` | `F-13A`, `F-13B`, `F-13C`, `F-13D` | `F-13N1` | `M-23`, `M-24` | `cd web && npx playwright test e2e/ac24-grace-notes-and-tuplets.spec.ts` |
| **AC-14** | All | All | `F-14A` | `F-14N1` | All | `./scripts/goal-corpus-oracle.sh && ./scripts/goal-verify.sh` |

---

## 2. Detailed Fixtures & Mutant-Killing Cases by AC

### AC-1 — Canonical Grace & Tuplet AST + Backward Compatibility (`score-core`)

#### Positive Fixtures
- **`F-01A` — Valid zero-metric grace note & grace chord JSON round-trip:**
  ```json
  {
    "eventId": "ev_grace_acc",
    "kind": "note",
    "offset": { "num": 0, "den": 1 },
    "duration": { "num": 0, "den": 1 },
    "pitch": { "step": "D", "alter": 0, "octave": 5 },
    "grace": {
      "kind": "acciaccatura",
      "displayDuration": { "num": 1, "den": 8 }
    }
  }
  ```
  - **Expected Output:** `Event.Validate() == nil` for both `"acciaccatura"` and `"appoggiatura"`, dyadic `displayDuration` values `1/4`, `1/8`, `1/16`, `1/32`, `1/64`, and single-dotted variants (e.g., `3/16` = dotted eighth). Identical validation succeeds for `kind: "chord"` with `pitches: [C5, E5]`. Marshal → unmarshal preserves all fields losslessly.
- **`F-01B` — Valid grouped exact-rational tuplet on note, chord, and rest:**
  ```json
  {
    "eventId": "ev_tup_1",
    "kind": "note",
    "offset": { "num": 0, "den": 1 },
    "duration": { "num": 1, "den": 12 },
    "pitch": { "step": "C", "alter": 0, "octave": 5 },
    "tuplet": {
      "groupId": "tup_m1_v1_1",
      "actualNotes": 3,
      "normalNotes": 2,
      "writtenDuration": { "num": 1, "den": 8 },
      "showNumber": "actual"
    }
  }
  ```
  - **Expected Output:** `Event.Validate() == nil` across all four corpus ratios:
    - `3:2` with `writtenDuration = 1/8` → `duration = 1/12`
    - `9:6` (non-coprime) with `writtenDuration = 1/16` → `duration = 1/24` (preserves literal `actualNotes: 9, normalNotes: 6` without reducing to `3:2`)
    - `11:12` (stretched) with `writtenDuration = 1/32` → `duration = 3/88`
    - `13:12` with `writtenDuration = 1/32` → `duration = 3/104`
  - Same validation succeeds for `kind: "chord"` and `kind: "rest"` (`tuplet` with `showNumber` in `{"actual", "both", "none"}` and optional `bracket`).
- **`F-01C` — Legacy `.jiwa.json` & `#s=1.` link backward compatibility:**
  - Input: Existing v1/v2/v3 `.jiwa.json` fixtures containing zero `grace` or `tuplet` keys, plus existing `#s=1.` `jw1` rehearsal links.
  - **Expected Output:** Decodes with `Validate() == nil` and re-encodes **byte-identically** without emitting `"grace"`, `"tuplet"`, or trailing `jw1` suffixes (kills `M-04`).
- **`F-01D` — Grace/tuplet `jw1` round-trip:**
  - Input: Score containing an acciaccatura, an appoggiatura, a `3:2` triplet (2 notes + 1 rest), and a `9:6` non-coprime tuplet.
  - **Expected Output:** `EncodeJW1` → `DecodeJW1` preserves `Grace.Kind`, `Grace.DisplayDuration`, `Tuplet.GroupID`, `Tuplet.ActualNotes`, `Tuplet.NormalNotes`, `Tuplet.WrittenDuration`, and exact event durations.

#### Boundary & Invariant Violation Cases
- **`F-01N1` (Non-zero duration on grace event):** `grace != nil` with `duration: {num: 1, den: 16}` → MUST fail `Event.Validate()` (kills `M-01`).
- **`F-01N2` (Disallowed kind/fields on grace event):** `grace != nil` on `kind: "rest"`, or carrying `lyrics`, `fermata`, or `tuplet != nil` → MUST fail `Event.Validate()` (kills `M-01`).
- **`F-01N3` (Invalid grace metadata):** `grace.kind: "mordent"`, `displayDuration: {num: 0, den: 1}`, or non-dyadic `displayDuration: {num: 1, den: 12}` → MUST fail `Event.Validate()`.
- **`F-01N4` (Inconsistent tuplet math):** `tuplet` with `actualNotes: 3, normalNotes: 2, writtenDuration: 1/8` but `duration: 1/8` (or quantized `341/4096`) → MUST fail `Event.Validate()` (kills `M-02`).
- **`F-01N5` (Invalid tuplet ratios):** `actualNotes: 1` (`< 2`) or `normalNotes: 0` (`< 1`) → MUST fail `Event.Validate()`.
- **`F-01N6` (Non-contiguous or mismatched `GroupID` in measure):** Voice containing `[tup_1(3:2), non_tuplet_note, tup_1(3:2)]`, OR two adjacent events sharing `groupId: "tup_1"` with mismatched ratios (`3:2` vs `5:4`) → MUST fail `Measure.Validate()` (kills `M-03`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/note/... ./pkg/core/score/...
```

---

### AC-2 — Stable Normalization, Trailing Grace Notes, Grace Slurs & Tuplet-Rest Pinning (`score-core`)

#### Positive Fixtures
- **`F-02A` — Stable multi-note grace ordering in `NormalizeGaps`:**
  - Input: 4/4 measure `m1` with `[grace(G5, off=0), grace(A5, off=0), grace(B5, off=0), note(C6, off=0, dur=1/4), rest(off=1/4, dur=3/4)]`.
  - **Expected Output:** `NormalizeGaps` preserves exact input sequence `[G5, A5, B5, C6, rest]` with all grace notes strictly preceding `C6` (kills `M-05`).
- **`F-02B` — Trailing end-of-measure *Nachschlag* preserved at `offset == capacity`:**
  - Input: 4/4 measure `m1` ending with `note(E5, off=3/4, dur=1/4)` followed by `grace(D5, off=1/1, dur=0/1)`.
  - **Expected Output:** `NormalizeGaps` retains `D5` at `offset=1/1`, `HasNotesPast(m1, 1/1)` returns `false`, and `Score.Validate() == nil` (kills `M-06`).
- **`F-02C` — All 3 grace-anchored slur shapes accepted:**
  - Input: Score with:
    1. Grace-to-main at equal beat offset (`offset=0, eventIdx=0` → `offset=0, eventIdx=1`)
    2. Grace-to-grace at equal beat offset (`offset=1/4, eventIdx=2` → `offset=1/4, eventIdx=3`)
    3. Main-to-trailing-grace (`offset=3/4, eventIdx=4` → `offset=1/1, eventIdx=5`)
  - **Expected Output:** `SpanIntegritySpec` and `reconcileSpans` validate all 3 slurs with 0 unclosed or inverted span errors via strict total order `(onsetBeat, measureIdx, eventIdx)` (kills `M-07`).
- **`F-02D` — Grace notes skipped in voicing, voice-leading lint, and lyric assignment:**
  - Input: SATB/vocal measure containing a leading grace note in Soprano before a beat-0 main note.
  - **Expected Output:** `applyVoicingTransform` leaves grace notes untouched; `lint.go` voice-leading checks (`leadByRole`) ignore grace notes (no spurious parallel 5ths/octaves); `dsl/lyric.go` attaches the first syllable to the main pitched note, never the grace note.

#### Boundary & Invariant Violation Cases
- **`F-02N1` (Grace note strictly past bar capacity):** Grace note at `offset=5/4` in a 4/4 measure → `HasNotesPast(m1, 1/1)` MUST return `true`.
- **`F-02N2` (Bar shrinkage clips trailing grace):** 4/4 measure with trailing grace at `offset=1/1`; apply `SetTimeSignature` to `3/4` → grace at `1/1 > 3/4` is dropped cleanly so `Score.Validate() == nil`.
- **`F-02N3` (Grace-note endpoint on `SpanTie`):** `SpanTie` with `startEventId` or `endEventId` pointing to a grace note → MUST be rejected by `Score.Validate()` and MusicXML reconciliation (kills `M-07`).
- **`F-02N4` (Tuplet rest pinned through `NormalizeGaps`):** Measure containing `[note(C5, off=0, dur=1/12, tup_1), rest(off=1/12, dur=1/12, tup_1), note(D5, off=1/6, dur=1/12, tup_1), rest(off=1/4, dur=3/4)]` → tuplet rest retains its `EventID` and `Tuplet` metadata without being erased by rest decomposition.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/... ./pkg/core/lint/... ./pkg/core/dsl/...
```

---

### AC-3 — Typed Grace & Tuplet Commands + Atomic Undo/Redo (`score-core`)

#### Positive Fixtures
- **`F-03A` — `InsertGraceNoteCommand` (`"InsertGraceNote"`):**
  - Input: Measure with `e1 = Note(C5, off=0, dur=1/4)`.
  - Action: Execute `InsertGraceNoteCommand` (kind `"acciaccatura"`, pitch `D5`, displayDuration `1/8`) targeting `e1`, plus a second insertion targeting trailing measure end.
  - **Expected Output:** `UnmarshalCommand` round-trips `"InsertGraceNote"`. Both grace notes appear at exact offsets with `0/1` duration. 1 Undo step restores prior AST byte-identically; 1 Redo re-applies identically.
- **`F-03B` — `ToggleGraceSlashCommand` (`"ToggleGraceSlash"`):**
  - Input: Grace note with `kind: "acciaccatura"`.
  - Sequence: `ToggleGraceSlash` → `"appoggiatura"`; second `ToggleGraceSlash` → `"acciaccatura"`.
  - **Expected Output:** `UnmarshalCommand` round-trips `"ToggleGraceSlash"`. 1 Undo step flips back byte-identically (kills `M-08`).
- **`F-03C` — `ApplyTupletCommand` (`"ApplyTuplet"`) & `RemoveTupletCommand` (`"RemoveTuplet"`):**
  - Input: 4/4 measure with `e1 = Note(C5, off=0, dur=1/4)` and `r_rest = Rest(off=1/4, dur=3/4)`.
  - Sequence: `ApplyTuplet(target=e1, actualNotes=3, normalNotes=2)` → replaces `e1` with 3 contiguous `1/12` events sharing one `GroupID` (`Note(C5)`, `Rest`, `Rest`); then `RemoveTuplet(groupId)` → dissolves group back to standard metric notation spanning `[0, 1/4)`.
  - **Expected Output:** `UnmarshalCommand` round-trips both command names. `measureEqual` detects grace and tuplet diffs in `BatchCommand` patches. Each command unwinds byte-identically in 1 Undo/Redo step (kills `M-09`).
- **`F-03D` — `DeleteEventCommand` inside a tuplet substitutes a tuplet rest:**
  - Input: 3-note `3:2` triplet (`[C5, D5, E5]`, each `1/12`, shared `groupId`).
  - Action: `DeleteEventCommand` on `D5`.
  - **Expected Output:** `D5` is replaced by `KindRest` keeping `duration = 1/12` and identical `tuplet` metadata (`groupId`, `3:2`, `writtenDuration = 1/8`). `Measure.Validate() == nil`.

#### Boundary & Invariant Violation Cases
- **`F-03N1` (`ToggleGraceSlash` on non-grace event):** Targeting a normal note or rest → MUST return `ErrInvalidTarget` (kills `M-08`).
- **`F-03N2` (`ApplyTuplet` on grace note):** Targeting an event with `Grace != nil` → MUST return an error without mutating score.
- **`F-03N3` (`RemoveTuplet` on unknown `GroupID`):** Returns clean error with zero partial mutation.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-4 — Core Purity & Protected-Path Guardrails (`score-core`)

#### Positive Fixtures
- **`F-04A` — Purity, race safety, and ontology conformance:**
  - `go test -race -count=1 ./...` passes with 0 races and 0 external dependencies in `pkg/core/**`.
  - `TestStaticCorePurity` passes: 0 `float64` outside allowlisted `playback` output fields; every interface has `<= 4` methods.
  - `bizwf ontology check` passes with 0 drift.

#### Boundary & Invariant Violation Cases
- **`F-04N1` (Protected-path immutability):**
  ```bash
  git diff --name-only main...HEAD | grep -E '^(docs/ontology\.cue|testdata/corpus/|scripts/goal-(corpus-oracle|verify)\.sh|\.bizwf/goals/|\.github/workflows/|Makefile$|go\.(mod|sum)$)'
  ```
  - **Expected Output:** Empty output (exit code `1` from `grep`, meaning zero protected paths touched) (kills `M-10`).

#### Oracle Command
```bash
go test -race -count=1 ./... && bizwf ontology check
```

---

### AC-5 — Zero Grace/Tuplet Warnings & 4 Newly Unblocked Corpus Scores (`musicxml-playback`)

#### Positive Fixtures
- **`F-05A` — Full 16/16 corpus round-trip oracle:**
  - Run `jiwa-cli import-xml -> validate -> compile-playback -> export-xml -> re-import` on every score in `testdata/corpus/manifest.json` (see Section 4 matrix).
  - **Expected Output:**
    - **0 `WarnUnsupportedElement`** warnings mentioning `grace`, `tuplet`, or `time-modification` across all 16/16 scores (down from 245 warnings: 89 grace + 156 tuplet) (kills `M-11`, `M-12`).
    - All 4 newly unblocked scores pass Part A: `mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, `weber-concertino-clarinet`.
    - Total passing corpus scores: **`>= 11/16`**.

#### Boundary & Invariant Violation Cases
- **`F-05N1` (Voice opening with a grace note):** Minimal MusicXML measure whose first `<note>` in voice `1` is `<grace/>` → `buildStaffVoiceMap` MUST NOT drop the voice or misassign it to a fallback slot.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/musicxml/... ./cmd/jiwa-cli/...
```

---

### AC-6 — Exact Tuplet Math, Trailing Graces, Grace Slurs & Lossless Export (`musicxml-playback`)

#### Positive Fixtures
- **`F-06A` — Weber Clarinet Concertino (`weber-concertino-clarinet`) exact recovery:**
  - **Expected Output on import:**
    - `34` grace notes recovered, including all `8` trailing *Nachschlag* notes in measures `m48`, `m84`, `m107`, and `m237` (at `offset == capacity`).
    - `18` grace-anchored slurs recovered with `0` unclosed spans, including grace-to-grace slurs (`m69`, `m82`) and main-to-trailing-grace slurs (`m26`, `m27`).
    - `3` tuplet eighth rests (`3:2`) preserved in `m81` and `m83`.
    - Exact rational durations for all `180` tuplet notes across `3:2` (`1/12`), `9:6` (`1/24`), `11:12` (`3/88`), and `13:12` (`3/104`) — zero rounded fractions from quantized divisions `341`, `342`, `118`, `119` (kills `M-12`).
- **`F-06B` — Haydn Op. 74 No. 1 mvt. 3 (`haydn-op74no1-mvt3`) grace slurs:**
  - **Expected Output on import:** All grace notes and grace-anchored slurs (including equal-offset grace-to-main slurs in P1 m1) validate with `0` unclosed-span warnings.
- **`F-06C` — Exported MusicXML schema & divisions fidelity:**
  - On exported `<grace/>` notes:
    ```xml
    <note>
      <grace slash="yes"/>
      <pitch><step>D</step><octave>5</octave></pitch>
      <voice>1</voice>
      <type>eighth</type>
    </note>
    ```
    **MUST omit `<duration>`** (kills `M-13`).
  - On exported tuplet notes: emits exact `<duration>`, `<type>`/`<dot/>` from `WrittenDuration`, `<time-modification>`, and `<notations><tuplet type="start|stop"/></notations>` (preserving `bracket` override when set).
  - `computeExportDivisions` skips `0/1` grace notes and yields exact integer `3432` for Weber's `{12, 24, 88, 104}` denominators without integer overflow (kills `M-14`).
- **`F-06D` — Lossless re-import retention:**
  - Export → re-import both `weber-concertino-clarinet` and `haydn-op74no1-mvt3` → **`>= 98%` tone retention** and **`0` unclosed grace slurs**.

#### Boundary & Invariant Violation Cases
- **`F-06N1` (Grace note missing `<type>`):** `<note><grace/><pitch>...</pitch></note>` without `<type>` → defaults `DisplayDuration` to `1/8` cleanly with zero error.
- **`F-06N2` (Nested `<tuplet number="2">`):** Ignored cleanly without panicking or corrupting the outer `number="1"` tuplet group.
- **`F-06N3` (Tuplet note missing `<type>`):** Falls back cleanly to raw `<duration>` rather than producing `0/1` or panicking.
- **`F-06N4` (Pathological high-denominator LCM export):** Synthetic score with coprime tuplet denominators whose raw LCM would overflow `int64` → `computeExportDivisions` clamps safely without negative/zero division overflow (kills `M-14`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/musicxml/...
```

---

### AC-7 — Deterministic Grace-Note Playback Without Beat-Grid Drift (`musicxml-playback`)

#### Positive Fixtures
- **`F-07A` — Leading acciaccatura (slashed) time-stealing:**
  - Input: Quarter note `C5` (`D = 1/4`) at `pos = 0/1`, preceded by `k = 1` slashed grace note `D5`. Tempo `120 BPM` (`1/4 = 0.5 s`).
  - **Expected Output:**
    - `S = min(1 * 1/32, (1/4)/4) = 1/32`
    - Grace `D5`: `StartBeat = 0/1`, `EndBeat = 1/32` (`DurationBeat = 1/32`, `0.0625 s`)
    - Host `C5`: `StartBeat = 1/32`, `EndBeat = 1/4` (`DurationBeat = 7/32`, `0.4375 s`)
    - Measure & score `TotalDurationBeat` unchanged (kills `M-15`).
  - Multi-note run (`k = 3`, host `D = 1/4`): `S = min(3/32, 1/16) = 1/16` (clamped by `D/4`), split equally across 3 grace notes (`1/48` each) (kills `M-16`).
- **`F-07B` — Leading appoggiatura (unslashed) time-stealing:**
  - Undotted host `C5` (`D = 1/4`), `k = 1` appoggiatura `D5`:
    - `S = D / 2 = 1/8`. Grace `D5` plays `[0, 1/8)`, host `C5` plays `[1/8, 1/4)`.
  - Dotted host `C5` (`D = 3/8`), `k = 1` appoggiatura `D5`:
    - `S = D / 3 = 1/8`. Grace `D5` plays `[0, 1/8)`, host `C5` plays `[1/8, 3/8)` (kills `M-15`).
- **`F-07C` — Trailing end-of-measure *Nachschlag*:**
  - Input: Measure ending with `prev = E5` (`[3/4, 1/1)`, `D_prev = 1/4`) followed by `k = 2` trailing grace notes at `offset = 1/1`.
  - **Expected Output:**
    - `S = min(2 * 1/32, (1/4)/4) = 1/16`
    - `prev` trimmed to `[3/4, 15/16)`; trailing grace notes occupy `[15/16, 31/32)` and `[31/32, 1/1)`.
    - `TotalDurationBeat`, `MeasureSpans`, and `TotalDurationSec` remain invariant (kills `M-16`).
- **`F-07D` — Gapless metric-only `PlayheadSpans` & global ordering:**
  - On every compiled plan with grace notes:
    - All `Plan.Events` satisfy `StartSec >= 0`, `DurationSec > 0`, `EndSec <= TotalDurationSec`, and globally non-decreasing `StartSec`.
    - `PlayheadSpans` form a strict gapless per-staff cover over `[0, TotalDurationSec]` with **zero** overlapping grace-note `PlayheadSpan` entries (kills `M-17`).

#### Boundary & Invariant Violation Cases
- **`F-07N1` (Grace note at bar 0, beat 0):** `StartBeat >= 0/1` and `StartSec >= 0.0` (never negative time).
- **`F-07N2` (Trailing grace with no preceding pitched note):** Only a preceding rest exists before the trailing grace → steals `min(k * 1/32, nextRest / 4)` forward from `pos` without negative index panic.
- **`F-07N3` (Grace note composed with tied host & articulation):** Stealing trims only the leading tied segment's start (not total tied duration) and leaves fermata/beat-grid timestamps exact.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/playback/...
```

---

### AC-8 — Exact-Rational Tuplet Playback (`musicxml-playback`)

#### Positive Fixtures
- **`F-08A` — Complete `3:2`, `9:6`, `11:12`, `13:12` tuplet bar compilation:**
  - Input: Four 4/4 measures containing full sets of `3:2` (12 notes), `9:6` (24 notes), `11:12` (11 notes + rest fill), and `13:12` (13 notes + rest fill).
  - **Expected Output:** Each event's `StartBeat` and `EndBeat` advance via exact `measure.Fraction` and `big.Rat` `beatToSecRat`. Final beat sum equals exact bar capacity; `|sum(eventEnd) - TotalDurationSec| <= 1e-6` (zero cumulative float drift) (kills `M-18`).
- **`F-08B` — Tuplet with embedded rest:**
  - Input: `3:2` triplet `[C5 (1/12), Rest (1/12), E5 (1/12)]` at `120 BPM`.
  - **Expected Output:** Only `C5` and `E5` emit `TimedEvent` notes; `E5.StartBeat == 1/6` (`0.333333 s`), separated by exact `1/12` silent gap from `C5`.
- **`F-08C` — Tied and articulated tuplet notes:**
  - Input: Two tied `1/12` tuplet notes with `staccato` on the second.
  - **Expected Output:** Compiles into one tied `TimedEvent` of `1/6` nominal beat duration with articulation gate applied cleanly at the tail.

#### Boundary & Invariant Violation Cases
- **`F-08N1` (Zero-drift stress across 100 consecutive `13:12` groups):** Final `StartSec` matches exact rational `beatToSecRat` within `<= 1e-6` seconds (kills `M-18`).
- **`F-08N2` (Empty/all-rest tuplet group):** Produces 0 `TimedEvent`s while keeping `PlayheadSpans` strictly gapless across `[0, TotalDurationSec]`.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/playback/...
```

---

### AC-9 — Verovio 4.5.1 MEI `grace=` & Grouped `<tuplet>` Serialization (`engraver-mei`)

#### Positive Fixtures
- **`F-09A` — Grace-note MEI serialization & separate beaming:**
  - Input: Measure containing a single slashed grace note (`acciaccatura`), a single unslashed grace note (`appoggiatura`), a 2-note flagged grace run (`1/16`, `1/16`), a `1/64` grace note, and a trailing *Nachschlag*.
  - **Expected Output:**
    - Emits `grace="acc"` for acciaccatura and `grace="unacc"` for appoggiatura, with written `dur` (including `"64"`) and optional `dots` on `<note>` or `<chord>`.
    - Wraps the 2-note grace run in its own `<beam>` separate from main-note beams (kills `M-19`).
    - Splits main-note beams around any intervening grace note.
    - Preserves `xml:id` equal to `ev.eventId` on every emitted element.
- **`F-09B` — Grouped `<tuplet>` container serialization:**
  - Input: Contiguous `3:2` beamed eighth triplet, `3:2` quarter-note triplet, `3:2` triplet containing an eighth rest, plus `9:6`, `11:12`, and `13:12` groups.
  - **Expected Output:**
    - Wraps each contiguous `groupId` in one `<tuplet num="..." numbase="..." bracket.visible="..." num.visible="...">` container (kills `M-20`).
    - Defaults `bracket.visible="false"` on a continuously beamed note/chord-only group, and `"true"` when unbeamed or containing a rest (unless overridden by `tuplet.bracket`).
    - Beams inner flagged members by **written** duration (so quarter-note triplets are NOT beamed) and breaks inner beams at tuplet rests without closing `<tuplet>`.
    - Retains `DurationSpec.wrapXml` only for legacy non-dyadic events lacking `tuplet` metadata.
- **`F-09C` — Whole-bar rest guard & cross-voice accidental sorting:**
  - Rest carrying `tuplet` metadata causes `isWholeBarMRest` to return `false` (never collapsed into `<mRest>`).
  - Multi-voice measure with a grace note in voice 2 and main note in voice 1 on the same beat sorts `(onset, isGrace ? -1 : 1, layerIdx, seqIdx)` so the grace accidental precedes the main note (kills `M-21`).
- **`F-09D` — Module LOC budgets:**
  - `web/src/engraver/core/tupletGrace.ts` holds grace/tuplet validation and grouping helpers.
  - `validate.ts` is strictly **`< 420` LOC** and `meiSerializer.ts` is **`<= 500` LOC**.

#### Boundary & Invariant Violation Cases
- **`F-09N1` (Invalid grace/tuplet DTO in TS contract):** Grace note with `duration != 0/1` or tuplet with mismatched `writtenDuration * normalNotes / actualNotes` → rejected by `web/src/engraver/core/tupletGrace.ts` / `validate.ts`.
- **`F-09N2` (Grace note in otherwise empty bar):** Bar is NOT collapsed to `<mRest>`.
- **`F-09N3` (Grace chord):** Emits `grace="acc|unacc"` on `<chord>` with inner `<note>` elements and unique `xml:id`.
- **`F-09N4` (Zero Verovio warnings):** All emitted MEI parses in vendored Verovio 4.5.1 WASM with **0 log warnings**.

#### Oracle Command
```bash
cd web && npm test -- --run src/engraver/
```

---

### AC-10 — Golden Verovio Render & 100% 1:1 Hit-Map Bijection (`engraver-mei`)

#### Positive Fixtures
- **`F-10A` — Golden grace & tuplet MEI render in vendored Verovio 4.5.1 WASM:**
  - Input: Golden score containing: leading acciaccatura, leading appoggiatura, 2-note grace beam, trailing *Nachschlag*, all 3 grace-slur shapes, `3:2` triplet with rest, `9:6`, `11:12`, and `13:12` tuplets.
  - **Expected Output:**
    - Rendered SVG contains visible grace note elements, `g.tuplet`, and `g.tupletNum` groups with **0 Verovio log warnings**.
    - `HitMapCoverageSpec` passes with **100% 1:1 bijection** between AST `eventId`s and non-zero SVG bounding boxes (`bbox.width > 0 && bbox.height > 0`).
    - `anchorX` is strictly monotonically increasing across leading grace → main note and main note → trailing *Nachschlag* (kills `M-20`, `M-21`).
    - `architectureBoundary.test.ts` passes.

#### Boundary & Invariant Violation Cases
- **`F-10N1` (Missing `xml:id` simulation):** Synthetic SVG missing one grace `eventId` → `HitMapCoverageSpec` MUST fail.
- **`F-10N2` (Zero-area bbox simulation):** Synthetic hit-map entry with `width: 0` or `height: 0` → `HitMapCoverageSpec` MUST fail.

#### Oracle Command
```bash
cd web && npm test -- --run src/engraver/
```

---

### AC-11 — WASM Parity, Plan Validation & Payload Budget (`web-editor-rhythm`)

#### Positive Fixtures
- **`F-11A` — WASM payload budget & cache-busting:**
  - `gzip -9 -c web/public/jiwa-core.wasm | wc -c` is strictly **`< 2,621,440` bytes (2.5 MB)**.
  - Built bundle references `jiwa-core.wasm?v=<sha256>` matching the content hash of `web/public/jiwa-core.wasm`.
- **`F-11B` — `planValidation.ts` on 5 real classical corpus scores:**
  - Compiled playback plans for `weber-concertino-clarinet`, `mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, and `haydn-op74no1-mvt3` all pass `validatePlan()` with **0 errors** (no `PlayheadSpan gap`, no negative `startSec`, no unsorted `startSec`, no `durationSec <= 0`) (kills `M-22`).
- **`F-11C` — `gate2Parity.test.ts` CLI-WASM byte-identical parity:**
  - Replay grace/tuplet command scripts (`InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, `RemoveTuplet`) and import `.mxl` corpus files through both `jiwa-cli` and `jiwa-core.wasm`.
  - **Expected Output:** JSON AST, exported MusicXML, and compiled playback plan are byte-identical between native CLI and WASM.

#### Boundary & Invariant Violation Cases
- **`F-11N1` (Simulated `PlayheadSpan` gap):** Injecting a grace-note `PlayheadSpan` overlap or gap → `validatePlayheadSpans` MUST throw (kills `M-22`).
- **`F-11N2` (Unsorted grace `StartSec`):** Swapping two adjacent event timestamps → `validateEvents` MUST throw.

#### Oracle Command
```bash
test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && cd web && npm test -- --run src/playback/ src/core-client/
```

---

### AC-12 — Collision-Free Shortcuts, Zero-Duration Editor Hygiene & Domain Ratchets (`web-editor-rhythm`)

#### Positive Fixtures
- **`F-12A` — Collision-free Arrange keymap (`keyIntentPolicy.ts`):**
  | Key Input | Expected Dispatched Command | Target Scope |
  | :--- | :--- | :--- |
  | `/` | `InsertGraceNote("acciaccatura")` | Active note, chord, or rest |
  | `P` | `InsertGraceNote("appoggiatura")` | Active note, chord, or rest |
  | `Shift+N` | `ToggleGraceSlash` | Focused or selected grace note |
  | `Y` | `ApplyTuplet(3, 2)` | Active metric event or rest |
  | `Shift+Y` | `RemoveTuplet` | Focused or selected tuplet group |
  - All 5 actions appear in `CommandPaletteView` (`Cmd+K`) and are documented in `ShortcutModalView` (`?`).
  - `CursorMicroHudView` displays active badges (`grace:acc`, `grace:unacc`, `tuplet 3:2`).
  - Zero collisions with sacred `A–G`, `Shift+A..G` ban, `Alt+*` ban, or UK `Shift+2` (`"`).
- **`F-12B` — Zero-duration editor hygiene:**
  - `CursorPosition` tracks optional `eventId` when focused on a grace note (preferring the metric event when `eventId` is unset) and keeps `advanceAfterInsert` anchored cleanly after grace insertion.
  - `Selection2D` includes zero-duration grace notes in single-event selection and range resolution without rejecting `evEnd <= startOffset`.
  - `ShadowRhythmPolicy` and `OverlayProjector.projectShadowRhythm` filter out grace events so inner choir parts never inherit `0/1` duration (kills `M-23`).
- **`F-12C` — Ratchets & `pillar:editor-commands` green:**
  - `web/src/editor/` wires `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, and `RemoveTuplet` outside `__tests__` (advancing Web editor families to 4/5).
  - `editorSession.ts <= 500` LOC (delegating via pure `graceTupletPolicy.ts`).
  - `ports.ts` untouched (exact 15 interfaces, `<= 4` methods each) and `ChromeHeaderView` untouched (`<= 6` controls).
  - `domainPurity.test.ts` passes.

#### Boundary & Invariant Violation Cases
- **`F-12N1` (Grace note in Soprano with Shadow Rhythm active):** Inner alto/tenor/bass preview durations stay positive metric values, never `0/1` (kills `M-23`).
- **`F-12N2` (Range selection spanning leading grace + main note):** Both the grace `eventId` and main `eventId` are present in the resolved selection.
- **`F-12N3` (`Shift+N` on non-grace note):** Handled gracefully with no crash or corrupted score state.
- **`F-12N4` (Keymap conflict regression):** No key in `{/, P, Shift+N, Y, Shift+Y}` shadows an existing binding in `keyIntentPolicy` tests.

#### Oracle Command
```bash
cd web && npm run typecheck && npm test -- --run src/editor/
```

---

### AC-13 — Playwright Offline E2E `ac24-grace-notes-and-tuplets.spec.ts` (`web-editor-rhythm`)

#### Positive Fixtures
- **`F-13A` — Grace-note keyboard workflow:**
  - User enters a note, presses `/` → slashed grace note inserted with positive SVG bbox and `grace:acc` badge in Micro-HUD.
  - User presses `Shift+N` → flips to unslashed (`grace:unacc`).
  - User presses `P` → inserts appoggiatura.
  - User triggers Undo → removes grace edits cleanly.
- **`F-13B` — Tuplet keyboard workflow:**
  - User selects a metric note and presses `Y` → SVG renders `g.tuplet` with visible `g.tupletNum` (`3`), Micro-HUD shows `tuplet 3:2`.
  - User presses `Shift+Y` → dissolves triplet back to standard metric notation.
  - User triggers Undo → restores `g.tuplet` cleanly.
- **`F-13C` — `Cmd+K` Command Palette execution:**
  - Open `Cmd+K`, search and execute grace-note and tuplet actions → verify SVG updates match keyboard shortcut behavior.
- **`F-13D` — Real `.mxl` corpus upload (entry point check):**
  - Upload `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` and `testdata/corpus/chamber/mozart-k155-mvt1.mxl` via the real file input / upload entry point.
  - **Expected Output:** Engraved SVG contains rendered `g.note` and `g.tuplet` groups; `import-error-banner` remains hidden; **0 grace/tuplet warnings**; **0 console or page errors** (kills `M-24`).

#### Boundary & Invariant Violation Cases
- **`F-13N1` (Zero runtime errors):** Assert `consoleErrors.length === 0` and `pageErrors.length === 0` across every test in the spec.

#### Oracle Command
```bash
cd web && npx playwright test e2e/ac24-grace-notes-and-tuplets.spec.ts
```

---

### AC-14 — Full Build, Corpus Oracle & Live GitHub Pages Gate (All Domains)

#### Positive Fixtures
- **`F-14A` — End-to-end release gates:**
  1. `go test -race -count=1 ./...` → exit `0`.
  2. `cd web && npm run typecheck && npm test && npm run build` → exit `0`.
  3. `cd web && npx playwright test e2e/ac24-grace-notes-and-tuplets.spec.ts` → exit `0`.
  4. `./scripts/goal-corpus-oracle.sh` → `scores >= 11/16`, `pillars >= 3/8` (`mxl-web`, `articulations-fermata-ornaments`, `editor-commands` green), `BIZWF_ORACLE_METRIC >= 58.33`.
  5. Post-deploy `./scripts/goal-verify.sh` on live `https://edcariadhy.github.io/jiwa/` → exit `0`, zero console/page errors, zero HTTP `>= 400` responses.

#### Boundary & Invariant Violation Cases
- **`F-14N1` (No forbidden-path edits & clean working tree):** Zero diffs on protected paths listed in `F-04N1`.

#### Oracle Command
```bash
go test -race -count=1 ./... && (cd web && npm run typecheck && npm test && npm run build) && ./scripts/goal-corpus-oracle.sh && ./scripts/goal-verify.sh
```

---

## 3. Behavioral Mutant Catalog (`M-01` – `M-24`)

| Mutant ID | Domain | Injected Behavioral Defect | Killed By |
| :--- | :--- | :--- | :--- |
| **`M-01`** | `score-core` | Allow non-zero duration, rest kind, lyrics, fermata, or tuplet on `Grace` event | `F-01N1`, `F-01N2` |
| **`M-02`** | `score-core` | Skip `Duration == WrittenDuration * NormalNotes / ActualNotes` check | `F-01N4` |
| **`M-03`** | `score-core` | Allow non-contiguous or mismatched-ratio events sharing a `GroupID` | `F-01N6` |
| **`M-04`** | `score-core` | Emit `"grace": null`, `"tuplet": null`, or extra `jw1` suffix on legacy scores | `F-01C` |
| **`M-05`** | `score-core` | Use unstable `sort.Slice` in `NormalizeGaps`, scrambling multi-note grace runs | `F-02A` |
| **`M-06`** | `score-core` | Reject or drop trailing *Nachschlag* grace notes at `offset == capacity` | `F-02B` |
| **`M-07`** | `score-core` | Ignore `eventIdx` tie-breaker on slurs OR allow `SpanTie` on grace notes | `F-02C`, `F-02N3` |
| **`M-08`** | `score-core` | `ToggleGraceSlashCommand` silently mutates normal notes instead of returning `ErrInvalidTarget` | `F-03B`, `F-03N1` |
| **`M-09`** | `score-core` | `measureEqual` ignores grace/tuplet fields, breaking `BatchCommand` undo/redo | `F-03C` |
| **`M-10`** | `score-core` | Edit protected path or introduce `float64` / external dep into `pkg/core/**` | `F-04N1`, `F-04A` |
| **`M-11`** | `musicxml-playback` | Emit `WarnUnsupportedElement` for `<grace>`, `<tuplet>`, or `<time-modification>` | `F-05A` |
| **`M-12`** | `musicxml-playback` | Use raw quantized `<duration>` (`341/342/118/119`) instead of exact `written * normal / actual` | `F-05A`, `F-06A` |
| **`M-13`** | `musicxml-playback` | Emit `<duration>` child inside exported `<grace/>` `<note>` element | `F-06C` |
| **`M-14`** | `musicxml-playback` | Overflow `computeExportDivisions` or include `0/1` grace notes in LCM | `F-06C`, `F-06N4` |
| **`M-15`** | `musicxml-playback` | Use wrong appoggiatura fraction (`1/2` on dotted host) or skip acciaccatura cap | `F-07A`, `F-07B` |
| **`M-16`** | `musicxml-playback` | Omit `D/4` clamp on multi-note grace run or drop trailing *Nachschlag* stealing | `F-07A`, `F-07C` |
| **`M-17`** | `musicxml-playback` | Emit overlapping grace `PlayheadSpan` entries or unsorted `Plan.Events` | `F-07D` |
| **`M-18`** | `musicxml-playback` | Accumulate `float64` beat offset across tuplets instead of exact `measure.Fraction` | `F-08A`, `F-08N1` |
| **`M-19`** | `engraver-mei` | Merge grace notes into main-note `<beam>` instead of separate grace beam | `F-09A` |
| **`M-20`** | `engraver-mei` | Wrap each tuplet note in its own isolated `<tuplet>` or collapse to `<mRest>` | `F-09B`, `F-09C`, `F-10A` |
| **`M-21`** | `engraver-mei` | Sort cross-voice grace notes after main notes in `BarAccidentalState` | `F-09C`, `F-10A` |
| **`M-22`** | `web-editor-rhythm` | Introduce `PlayheadSpan` gap or unsorted `StartSec` passing `planValidation.ts` | `F-11B`, `F-11N1` |
| **`M-23`** | `web-editor-rhythm` | Propagate `0/1` grace duration into `ShadowRhythmPolicy` or drop grace in `Selection2D` | `F-12B`, `F-12N1` |
| **`M-24`** | `web-editor-rhythm` | Fail silently or show `import-error-banner` / console errors on Weber or Mozart `.mxl` | `F-13D`, `F-13N1` |

---

## 4. 16/16 Corpus Verification Matrix (`testdata/corpus/manifest.json`)

| # | Corpus ID | Path | Expected Grace/Tuplet Warnings | Part A Gate Target |
| :-: | :--- | :--- | :-: | :--- |
| 1 | `bach-bwv1.6` | `testdata/corpus/choral/bach-bwv1.6.mxl` | `0` | No regression |
| 2 | `bach-bwv10.7` | `testdata/corpus/choral/bach-bwv10.7.mxl` | `0` | No regression |
| 3 | `bach-bwv101.7` | `testdata/corpus/choral/bach-bwv101.7.mxl` | `0` | No regression |
| 4 | `monteverdi-madrigal-3-1` | `testdata/corpus/choral/monteverdi-madrigal-3-1.mxl` | `0` | No regression |
| 5 | `chorale-with-parallels` | `testdata/corpus/choral/chorale-with-parallels.mxl` | `0` | No regression |
| 6 | `mozart-k155-mvt1` | `testdata/corpus/chamber/mozart-k155-mvt1.mxl` | `0` | **Newly PASS (Slice 4)** |
| 7 | `mozart-k458-mvt2` | `testdata/corpus/chamber/mozart-k458-mvt2.mxl` | `0` | No regression |
| 8 | `haydn-op74no1-mvt3` | `testdata/corpus/chamber/haydn-op74no1-mvt3.mxl` | `0` | Grace slurs clean (0 unclosed) |
| 9 | `schumann-op41no1-mvt2` | `testdata/corpus/chamber/schumann-op41no1-mvt2.mxl` | `0` | Deferred (repeats/voltas) |
| 10 | `corelli-op3no1-grave` | `testdata/corpus/chamber/corelli-op3no1-grave.xml` | `0` | No regression |
| 11 | `weber-concertino-clarinet` | `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` | `0` | **Newly PASS (Slice 4)** |
| 12 | `handel-lascia-chio-pianga` | `testdata/corpus/ensemble/handel-lascia-chio-pianga.mxl` | `0` | **Newly PASS (Slice 4)** |
| 13 | `verdi-la-donna-e-mobile` | `testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl` | `0` | Deferred (repeats/voltas) |
| 14 | `schumann-dichterliebe-no2` | `testdata/corpus/keyboard-vocal/schumann-dichterliebe-no2.xml` | `0` | **Newly PASS (Slice 4)** |
| 15 | `mozart-k545-mvt1-expo` | `testdata/corpus/keyboard-vocal/mozart-k545-mvt1-expo.mxl` | `0` | No regression |
| 16 | `joplin-maple-leaf-rag` | `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl` | `0` | Deferred (repeats/voltas) |

**Aggregate Target:** `>= 11/16` passing scores, `0` grace/tuplet/time-modification warnings across all `16/16`, `>= 3/8` green pillars (`mxl-web`, `articulations-fermata-ornaments`, `editor-commands`), `BIZWF_ORACLE_METRIC >= 58.33`.

---

## 5. Recommended SEiT Execution Order

1. **Protected-path & ontology check:** Run `F-04N1` and `bizwf ontology check`.
2. **Pure-Go unit & race suites:** Run `go test -race -count=1 ./...` covering `AC-1` through `AC-8`.
3. **Web unit, typecheck & build:** Run `cd web && npm run typecheck && npm test && npm run build` covering `AC-9`, `AC-10`, `AC-11`, `AC-12`.
4. **WASM size budget check:** Verify `gzip -9 -c web/public/jiwa-core.wasm | wc -c` `< 2,621,440` B.
5. **Playwright E2E:** Run `cd web && npx playwright test e2e/ac24-grace-notes-and-tuplets.spec.ts` (`AC-13`).
6. **Corpus oracle & live GitHub Pages:** Run `./scripts/goal-corpus-oracle.sh` and (post-deploy) `./scripts/goal-verify.sh` (`AC-14`).

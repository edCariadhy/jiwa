# 03c. Test Plan & Independent Fixtures — `articulations-fermata-ornaments`

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Owner:** QA Agent (Stage 3B — Independent Black-Box Oracle)  
> **Upstream Gate Verified:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:corpus-mxl-ensemble-support`, `hitl_required: true`)  
> **Information Asymmetry:** Authored strictly from `02b-epic-prd.md`, `AGENTS.md`, and `testdata/corpus/manifest.json`. Zero implementation files (`internal/adapters/*`, `src/*`, `pkg/core/**/*.go`, `web/src/**`) were read or modified.  
> **Coverage:** 14/14 Acceptance Criteria (`AC-1`–`AC-14`), 16/16 Corpus Scores, 22 Behavioral Mutants (`M-01`–`M-22`).

---

## 1. Traceability Matrix (`AC-1` – `AC-14`)

| AC | Story | Domain | Positive Fixture IDs | Negative / Boundary / Mutant Fixture IDs | Mutants Killed | Primary SEiT Oracle Command |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `score-core` | `F-01A`, `F-01B`, `F-01C`, `F-01D` | `F-01N1`–`F-01N5` | `M-01`, `M-02`, `M-03` | `go test -race -count=1 ./pkg/core/note/... ./pkg/core/score/...` |
| **AC-2** | US-1 | `score-core` | `F-02A`, `F-02B`, `F-02C` | `F-02N1`–`F-02N2` | `M-04`, `M-05` | `go test -race -count=1 ./pkg/core/score/...` |
| **AC-3** | US-2 | `score-core` | `F-03A`, `F-03B`, `F-03C`, `F-03D` | `F-03N1`–`F-03N4` | `M-06`, `M-07` | `go test -race -count=1 ./pkg/core/score/...` |
| **AC-4** | US-1..2 | `score-core` | `F-04A` | `F-04N1` | `M-08` | `go test -race -count=1 ./... && bizwf ontology check` |
| **AC-5** | US-3 | `musicxml-playback` | `F-05A` (16/16 corpus matrix) | `F-05N1` | `M-09`, `M-10` | `go test -race -count=1 ./pkg/core/musicxml/... ./cmd/jiwa-cli/...` |
| **AC-6** | US-3 | `musicxml-playback` | `F-06A`, `F-06B`, `F-06C`, `F-06D` | `F-06N1`–`F-06N3` | `M-09`, `M-10`, `M-11` | `go test -race -count=1 ./pkg/core/musicxml/...` |
| **AC-7** | US-4 | `musicxml-playback` | `F-07A`, `F-07B`, `F-07C` | `F-07N1`–`F-07N3` | `M-12`, `M-13`, `M-14` | `go test -race -count=1 ./pkg/core/playback/...` |
| **AC-8** | US-4 | `musicxml-playback` | `F-08A`, `F-08B`, `F-08C`, `F-08D` | `F-08N1`–`F-08N4` | `M-15`, `M-16`, `M-17` | `go test -race -count=1 ./pkg/core/playback/...` |
| **AC-9** | US-5 | `engraver-mei` | `F-09A`, `F-09B`, `F-09C` | `F-09N1`–`F-09N3` | `M-18`, `M-19` | `cd web && npm test -- --run src/engraver/` |
| **AC-10** | US-5 | `engraver-mei` | `F-10A` | `F-10N1`, `F-10N2` | `M-19`, `M-20` | `cd web && npm test -- --run src/engraver/` |
| **AC-11** | US-7 | `web-editor-expression` | `F-11A`, `F-11B`, `F-11C` | `F-11N1`, `F-11N2` | `M-21` | `cd web && npm test -- --run src/playback/ src/core-client/` + gzip check |
| **AC-12** | US-6 | `web-editor-expression` | `F-12A`, `F-12B`, `F-12C` | `F-12N1`–`F-12N4` | `M-08`, `M-22` | `cd web && npm run typecheck && npm test -- --run src/editor/` |
| **AC-13** | US-6, US-7 | `web-editor-expression` | `F-13A`, `F-13B`, `F-13C`, `F-13D` | `F-13N1` | `M-20`, `M-22` | `cd web && npx playwright test e2e/ac23-articulations-fermata-ornaments.spec.ts` |
| **AC-14** | All | All | `F-14A` | `F-14N1` | All | `./scripts/goal-corpus-oracle.sh && ./scripts/goal-verify.sh` |

---

## 2. Detailed Fixtures & Mutant-Killing Cases by AC

### AC-1 — Canonical Expression AST & Backward Compatibility (`score-core`)

#### Positive Fixtures
- **`F-01A` — Valid expressive `KindNote` and `KindChord` JSON round-trip:**
  ```json
  {
    "eventId": "ev_expr_note",
    "kind": "note",
    "offset": { "num": 0, "den": 1 },
    "duration": { "num": 1, "den": 4 },
    "pitch": { "step": "C", "alter": 0, "octave": 4 },
    "articulations": ["staccato", "accent", "marcato", "tenuto"],
    "fermata": "normal",
    "ornaments": ["trill", "turn", "mordent"]
  }
  ```
  - **Expected Output:** `Event.Validate() == nil`. Marshal → unmarshal preserves all three fields identically in canonical order (`articulations`: `[staccato, accent, marcato, tenuto]`; `ornaments`: `[trill, turn, mordent]`; `fermata`: `"normal"`). Same validation succeeds for `KindChord` with `pitches: [C4, E4, G4]`.
- **`F-01B` — Valid `KindRest` with `Fermata` (all 3 shapes):**
  ```json
  {
    "eventId": "ev_rest_fermata",
    "kind": "rest",
    "offset": { "num": 0, "den": 1 },
    "duration": { "num": 1, "den": 1 },
    "fermata": "square"
  }
  ```
  - **Expected Output:** `Event.Validate() == nil` for `"normal"`, `"angled"`, and `"square"` when `articulations` and `ornaments` are omitted/empty.
- **`F-01C` — Legacy v1/v2 `.jiwa.json` & `#s=1.` link backward compatibility:**
  - Input: Existing v1/v2 `.jiwa.json` fixtures containing no `articulations`, `fermata`, or `ornaments` keys, plus legacy `#s=1.` `jw1` links.
  - **Expected Output:** Decodes with `Validate() == nil` and re-encodes **byte-identically** without emitting `"articulations"`, `"fermata"`, `"ornaments"`, or trailing expression suffixes in `jw1` (kills `M-03`).
- **`F-01D` — Normalization helpers & expressive `jw1` round-trip:**
  - Input: Unsorted duplicate slices `["tenuto", "staccato", "tenuto", "accent"]` passed to `NormalizeArticulations`, and `["mordent", "trill", "mordent"]` passed to `NormalizeOrnaments`.
  - **Expected Output:** Returns `["staccato", "accent", "tenuto"]` and `["trill", "mordent"]`. Expressive score encodes to `jw1` with optional expression suffix and decodes back to an `EqualExpressions`-equivalent AST.

#### Boundary & Invariant Violation Cases
- **`F-01N1` (Invalid enum values):** `articulations: ["staccatissimo"]`, `fermata: "inverted"`, `ornaments: ["schleifer"]` → `IsValid() == false` and `Event.Validate()` MUST return an error.
- **`F-01N2` (Disallowed expressions on `KindRest`):** `KindRest` with `articulations: ["staccato"]` or `ornaments: ["trill"]` → MUST fail `Event.Validate()` (kills `M-01`).
- **`F-01N3` (Unsorted or duplicate `Articulations` / `Ornaments`):** `["accent", "staccato"]`, `["staccato", "staccato"]`, `["turn", "trill"]`, `["mordent", "mordent"]` → MUST fail `Event.Validate()` (kills `M-02`).
- **`F-01N4` (Deep `Clone` isolation):** Clone an expressive event, mutate `cloned.Articulations[0]`, `*cloned.Fermata`, and `cloned.Ornaments[0]` → original event fields MUST remain completely unchanged.
- **`F-01N5` (`EqualExpressions` sensitivity):** Compare two events identical except for one articulation, fermata shape (`normal` vs `angled`), or ornament → `EqualExpressions` MUST return `false`; identical sets return `true`.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/note/... ./pkg/core/score/...
```

---

### AC-2 — Rest-Fermata Pinning Across Normalization & Edits (`score-core`)

#### Positive Fixtures
- **`F-02A` — `NormalizeGaps` & neighboring edits preserve rest fermata:**
  - Input: 4/4 measure `m1` containing `r1 = Rest(offset=0, dur=1/4, fermata="normal")`, `e1 = Note(C4, offset=1/4, dur=1/4)`, `r2 = Rest(offset=1/2, dur=1/2)`.
  - Action: Run `PutEvent` (insert `D4` at `offset=1/2, dur=1/4`), `DeleteEvent` (delete `e1`), and `SetEventDuration` (change `D4` at `1/2` to `1/2`).
  - **Expected Output:** `r1` retains its `EventID` and `Fermata == "normal"` after every edit; no overlapping gap rest displaces or drops `r1` (kills `M-04`).
- **`F-02B` — `SetTimeSignature` preserves fitting rest fermatas:**
  - Input: 4/4 measure `m1` with `r1 = Rest(offset=0, dur=1/2, fermata="angled")`.
  - Command: `SetTimeSignature` to `3/4` (`r1` ends at `1/2 <= 3/4`).
  - **Expected Output:** `r1` remains pinned with `Fermata == "angled"` and `Score.Validate() == nil`.
- **`F-02C` — Pitch, chord, duration, and lyric edits preserve expressions:**
  - Input: `e1 = Note(C4, 1/4, articulations=["staccato"], fermata="normal", ornaments=["trill"])`.
  - Actions: Change pitch to `D4`, add chord tone `F#4`, change duration to `1/2`, attach lyric `"La"`.
  - **Expected Output:** `Articulations`, `Fermata`, and `Ornaments` remain intact on `e1` across all 4 mutations.

#### Boundary & Invariant Violation Cases
- **`F-02N1` (Shrinking bar past a rest fermata):** 4/4 measure `m1` with `r1 = Rest(offset=3/4, dur=1/4, fermata="normal")`; apply `SetTimeSignature` to `2/4` (or `SetPickupDuration` to `1/2`).
  - **Expected Output:** MUST NOT trigger an overflow validation error; `r1` is not pinned past the new bar capacity (`Score.Validate() == nil`) (kills `M-05`).
- **`F-02N2` (Overlapping non-rest event replaces space safely):** Inserting a note overlapping an existing rest fermata position resolves deterministically with `Score.Validate() == nil` and zero dangling/overlapping events.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-3 — Typed Expression Commands & Atomic Undo/Redo (`score-core`)

#### Positive Fixtures
- **`F-03A` — `ToggleArticulationCommand` toggle on/off + canonical ordering:**
  - Input: `e1 = Note(C4, 1/4)`.
  - Sequence: `ToggleArticulation("tenuto")` → `["tenuto"]`; `ToggleArticulation("staccato")` → `["staccato", "tenuto"]` (canonical order); `ToggleArticulation("staccato")` → `["tenuto"]`.
  - **Expected Output:** `UnmarshalCommand` round-trips `"ToggleArticulation"`. Each command unwinds **byte-identically** in 1 Undo/Redo step.
- **`F-03B` — `SetFermataCommand` on note, chord, and rest + idempotent no-op:**
  - Sequence: Set `normal` on `KindNote` → `KindChord` → `KindRest`; set `angled` (replaces `normal`); re-set `angled` (idempotent no-op); set `nil` (clears fermata).
  - **Expected Output:** `UnmarshalCommand` round-trips `"SetFermata"`. Setting `nil` clears cleanly; re-setting identical value is a no-op; 1 Undo restores prior fermata shape byte-identically.
- **`F-03C` — `ToggleOrnamentCommand` toggle on/off + canonical ordering:**
  - Sequence: `ToggleOrnament("mordent")` → `["mordent"]`; `ToggleOrnament("trill")` → `["trill", "mordent"]`; `ToggleOrnament("mordent")` → `["trill"]`.
  - **Expected Output:** `UnmarshalCommand` round-trips `"ToggleOrnament"`; 1 Undo/Redo unwinds byte-identically.
- **`F-03D` — `BatchCommand` diff detection via `measureEqual`:**
  - Input: `BatchCommand` containing `ToggleArticulationCommand("staccato")` on `e1` and `SetFermataCommand("normal")` on `e2`.
  - **Expected Output:** Diff patch captures the modified measure(s) (NOT empty diff) (kills `M-07`), and 1-step Undo reverts both events byte-identically.

#### Boundary & Invariant Violation Cases
- **`F-03N1` (`ToggleArticulationCommand` on `KindRest`):** MUST return `ErrInvalidTarget` and leave state unchanged (kills `M-06`).
- **`F-03N2` (`ToggleOrnamentCommand` on `KindRest`):** MUST return `ErrInvalidTarget` and leave state unchanged (kills `M-06`).
- **`F-03N3` (Invalid enum or missing `EventID`):** Unknown articulation/fermata/ornament or nonexistent `EventID` → MUST fail validation without mutating AST.
- **`F-03N4` (Command name matching `pillar:editor-commands`):** `ToggleArticulationCommand`, `SetFermataCommand`, and `ToggleOrnamentCommand` exist in `pkg/core/score/command_expression.go` and match `Articulation|Fermata|Ornament`.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-4 — Core Purity & Protected-Path Guardrails (`score-core`)

#### Positive Fixture
- **`F-04A` — Purity, ontology, and full Go race suite:**
  - Pure stdlib-only `pkg/core/**`, zero `float64` outside allowlisted `playback` output fields, `<= 4` methods per interface, zero edits to protected files (`docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).

#### Boundary / Violation Check
- **`F-04N1` (Dirty protected path check):** `git diff --name-only main` MUST match zero protected paths (kills `M-08`).

#### Oracle Command
```bash
go test -race -count=1 ./... && bizwf ontology check && git diff --name-only main | grep -E '^(docs/ontology\.cue|testdata/corpus/|scripts/goal-|\.bizwf/goals/|\.github/workflows/|Makefile$|go\.(mod|sum)$)' && exit 1 || true
```

---

### AC-5 — Zero Corpus Expression Warnings & 3 Newly Unblocked Scores (`musicxml-playback`)

#### Positive Fixture (`F-05A` — 16/16 Corpus Matrix)
All 16 scores from `testdata/corpus/manifest.json` run through `jiwa-cli import-xml -> validate -> compile-playback -> export-xml -> re-import`:

| # | Corpus Score ID | Path | Expected Expression Warnings | Special Slice 3 Assertion |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `bach-bwv1.6` | `testdata/corpus/choral/bach-bwv1.6.mxl` | `0` | Existing fermatas preserved |
| 2 | `bach-bwv10.7` | `testdata/corpus/choral/bach-bwv10.7.mxl` | `0` | **Flips to PASS** (16 fermatas incl. P1 m22 tie-cont.) |
| 3 | `bach-bwv101.7` | `testdata/corpus/choral/bach-bwv101.7.mxl` | `0` | **Flips to PASS** (24 fermatas) |
| 4 | `monteverdi-madrigal-3-1` | `testdata/corpus/choral/monteverdi-madrigal-3-1.mxl` | `0` | `0` `artic`/`fermata`/`ornament` warnings |
| 5 | `chorale-with-parallels` | `testdata/corpus/choral/chorale-with-parallels.mxl` | `0` | `0` `artic`/`fermata`/`ornament` warnings |
| 6 | `mozart-k155-mvt1` | `testdata/corpus/chamber/mozart-k155-mvt1.mxl` | `0` | All expressions preserved |
| 7 | `mozart-k458-mvt2` | `testdata/corpus/chamber/mozart-k458-mvt2.mxl` | `0` | All expressions preserved |
| 8 | `haydn-op74no1-mvt3` | `testdata/corpus/chamber/haydn-op74no1-mvt3.mxl` | `0` | 7 duplicate `<staccato/>` deduplicated |
| 9 | `schumann-op41no1-mvt2` | `testdata/corpus/chamber/schumann-op41no1-mvt2.mxl` | `0` | P1 m56 tie-stop `staccato` preserved |
| 10 | `corelli-op3no1-grave` | `testdata/corpus/chamber/corelli-op3no1-grave.xml` | `0` | `0` `artic`/`fermata`/`ornament` warnings |
| 11 | `weber-concertino-clarinet` | `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` | `0` | m37 rest fermatas (Clarinet + Piano), m26 trill/turn, m233/m236 tie-start trills |
| 12 | `handel-lascia-chio-pianga` | `testdata/corpus/ensemble/handel-lascia-chio-pianga.mxl` | `0` | Tie-start `accent` preserved |
| 13 | `verdi-la-donna-e-mobile` | `testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl` | `0` | All expressions preserved |
| 14 | `schumann-dichterliebe-no2` | `testdata/corpus/keyboard-vocal/schumann-dichterliebe-no2.xml` | `0` | Tie-start `accent` preserved |
| 15 | `mozart-k545-mvt1-expo` | `testdata/corpus/keyboard-vocal/mozart-k545-mvt1-expo.mxl` | `0` | **Flips to PASS** (1 trill) |
| 16 | `joplin-maple-leaf-rag` | `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl` | `0` | All expressions preserved |

- **Expected Aggregate Output:** `0` `WarnUnsupportedElement` for `articulations`, `fermata`, or `ornaments` across all 16 scores; `>= 7/16` scores passing Part A oracle checks.

#### Boundary / Violation Case
- **`F-05N1` (Re-import regression check):** Exported XML from `bach-bwv10.7`, `bach-bwv101.7`, and `mozart-k545-mvt1-expo` MUST re-import with identical fermata/ornament counts and `0` `WarnUnsupportedElement` (kills `M-09`, `M-10`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/musicxml/... ./cmd/jiwa-cli/... && ./scripts/goal-corpus-oracle.sh
```

---

### AC-6 — Duplicate Tag Normalization, Rest Fermatas & Lossless Export (`musicxml-playback`)

#### Positive Fixtures
- **`F-06A` — `haydn-op74no1-mvt3` duplicate `<staccato/>` deduplication:**
  - Input: `testdata/corpus/chamber/haydn-op74no1-mvt3.mxl`.
  - **Expected Output:** All 7 duplicate `<staccato/>` notes normalize to a single `"staccato"` entry; `Validate() == nil` (kills `M-09`).
- **`F-06B` — `weber-concertino-clarinet` m37 rest fermatas round-trip:**
  - Input: `testdata/corpus/ensemble/weber-concertino-clarinet.mxl`.
  - **Expected Output:** Measure 37 contains fermata on Clarinet whole-bar rest AND Piano quarter rest after import, after `export-xml`, and after re-import (kills `M-11`).
- **`F-06C` — Synthetic MusicXML tag-mapping fixture:**
  - Input MusicXML containing:
    - `<staccato/>` → `staccato`, `<staccatissimo/>` → `staccato`
    - `<accent/>` → `accent`
    - `<strong-accent/>` → `marcato`
    - `<tenuto/>` → `tenuto`
    - `<detached-legato/>` → `["staccato", "tenuto"]`
    - `<fermata/>`, `<fermata>normal</fermata>` → `normal`; `<fermata>angled</fermata>` → `angled`; `<fermata>square</fermata>` → `square` (on note, chord, and rest)
    - `<trill-mark/>` → `trill`; `<turn/>`, `<inverted-turn/>`, `<delayed-turn/>` → `turn`; `<mordent/>`, `<inverted-mordent/>` → `mordent`
  - **Expected Output:** Every element maps accurately, validates, exports (`<strong-accent type="up"/>`, `<trill-mark/>`, `<turn/>`, `<mordent/>`, `<fermata type="upright"/>` with text body for `angled`/`square`), and re-imports losslessly.
- **`F-06D` — Secondary `<chord/>` defensive expression merge:**
  - Input: MusicXML chord where primary note has `<staccato/>` and secondary `<chord/>` note carries `<accent/>` and `<fermata/>`.
  - **Expected Output:** Primary chord event carries `articulations: ["staccato", "accent"]` and `fermata: "normal"` without duplicates (kills `M-10`).

#### Boundary & Invariant Violation Cases
- **`F-06N1` (Non-corpus sub-tags inside `<notations>`):** `<breath-mark/>`, `<caesura/>`, `<wavy-line/>`, `<accidental-mark/>` → safely ignored with `0` forbidden expression warnings.
- **`F-06N2` (Export only on primary chord tone):** Exporting a 3-tone chord with `articulations: ["accent"]` emits `<notations>` only on chord tone `i == 0`, not duplicated on `i == 1` or `i == 2`.
- **`F-06N3` (Rest with fermata exports `<notations><fermata.../></notations>`):** Rest fermata export is NOT skipped when `ev.Kind == KindRest` (kills `M-11`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/musicxml/...
```

---

### AC-7 — Synchronized Multi-Part Fermata Timing Without Beat Drift (`musicxml-playback`)

#### Positive Fixtures
- **`F-07A` — Exact rational hold factors (`normal = 3/2`, `angled = 5/4`, `square = 2/1`):**
  - Input: 1 measure 4/4 at `120 BPM` (`0.5 s` per beat, `2.0 s` total without fermata). Place a `1/4` note (1 beat) with fermata at beat 2 (offset `1/2`, end `3/4`).
  - **Expected Output:**
    - `TotalDurationBeat` MUST remain strictly written (`4/4` = 4 beats).
    - `MeasureSpan.DurationBeat` and `PlayheadSpan.DurationBeat` MUST remain strictly written.
    - `normal` (`3/2`): beat interval `[1/2, 3/4)` stretches from `0.5 s` to `0.75 s` → `TotalDurationSec == 2.25 s`.
    - `angled` (`5/4`): stretches from `0.5 s` to `0.625 s` → `TotalDurationSec == 2.125 s`.
    - `square` (`2/1`): stretches from `0.5 s` to `1.0 s` → `TotalDurationSec == 2.5 s`.
- **`F-07B` — Simultaneous multi-part SATB fermata (`max`, never compounded):**
  - Input: 4 parts (SATB) with simultaneous `normal` (`3/2`) fermatas on beat 4 (like `bach-bwv10.7`), plus mixed `normal` (`3/2`) + `square` (`2/1`) test.
  - **Expected Output:** Segment scales by `max(3/2, 3/2, 3/2, 3/2) = 3/2` (**NOT** `(3/2)^4 = 81/16`) (kills `M-12`). For mixed `normal` + `square`, scales by `max(3/2, 2/1) = 2/1`. All 4 parts share identical `StartSec` immediately after the fermata.
- **`F-07C` — `bach-bwv10.7`, `bach-bwv101.7`, and `weber-concertino-clarinet` m37:**
  - **Expected Output:** `MeasureSpans` and `PlayheadSpans` are gapless and end exactly at `TotalDurationSec` (kills `M-13`). `bach-bwv10.7` P1 m22 tied-continuation fermata extends its tied chain cleanly. `weber` m37 aligns Clarinet whole-bar rest fermata and Piano quarter rest fermata simultaneously.

#### Boundary & Invariant Violation Cases
- **`F-07N1` (Zero written-beat drift):** `TotalDurationBeat` before and after adding a fermata MUST be identical (`0` beat delta) (kills `M-14`).
- **`F-07N2` (Zero float drift inside `playback` internals):** Exact `big.Rat` prefix-summed `beatToSecRat` prevents accumulated floating-point gap/overlap between adjacent `MeasureSpans` and `PlayheadSpans`.
- **`F-07N3` (Partial overlap of fermatas across voices):** Voice 0 fermata covers `[1/2, 1/1)` (`3/2`), Voice 1 covers `[3/4, 1/1)` (`2/1`). Segment `[1/2, 3/4)` scales by `3/2`, segment `[3/4, 1/1)` scales by `2/1`.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/playback/...
```

---

### AC-8 — Articulation Shaping & Key-Aware Diatonic Ornaments (`musicxml-playback`)

#### Positive Fixtures
- **`F-08A` — Articulation velocity & exact rational gate shaping:**
  - Input: Baseline quarter note (`dur = 1/4`, baseline velocity `V`) in 4/4 at 120 BPM (`0.5 s`).
  - **Expected Output:**
    - `staccato`: sounding gate `1/2` (`0.25 s`), velocity unchanged.
    - `staccato` + `tenuto`: sounding gate `3/4` (`0.375 s`), velocity `min(127, V+6)`.
    - `accent`: velocity `min(127, V+18)`, gate `1/1`.
    - `marcato`: velocity `min(127, V+26)`, sounding gate `3/4`.
    - `tenuto`: velocity `min(127, V+6)`, gate `1/1`.
    - `PlayheadSpan.DurationSec` stays full written `0.5 s` for every articulation (gapless playhead).
- **`F-08B` — Tied-chain head attack / tail release:**
  - Input: Two tied notes `e1` (`accent`, `tie-start`) → `e2` (`staccato`, `tie-stop`), matching `schumann-op41no1-mvt2` P1 m56 and `handel-lascia-chio-pianga`.
  - **Expected Output:** Coalesced event applies attack `accent` (`+18`) from `headEv` (`e1`) and release `staccato` (`1/2` gate on total tied duration) from `tailEv` (`e2`) (kills `M-15`).
- **`F-08C` — Key-aware diatonic ornament subdivision:**
  - Input:
    - **Trill** on `B4` in **G major** (1 sharp): alternating `[B4, C5]` (diatonic `+1` semitone, **NOT** chromatic `C#5`!) (kills `M-16`). Step `min(1/32, dur/2)`, capped at 32 slices with exact remainder on final slice.
    - **Turn** on `E4` in **D major** (2 sharps): 4 equal slices of `dur/4` = `[F#4, E4, D4, E4]`.
    - **Mordent** on `F4` in **F major** (1 flat): 3 slices `[F4, E4, F4]` with `slice = min(1/32, dur/8)` (or equal `dur/3` on short notes) and exact remainder on 3rd slice.
  - **Expected Output:** Slices share `ev.EventID`, sum strictly to written duration, and emit **strictly 1 `PlayheadSpan` per AST `EventID`** (kills `M-17`).
- **`F-08D` — Chord ornament & tied-start ornament:**
  - Input: `Chord([C4, E4, G4])` with `trill` in C major.
  - **Expected Output:** Only top pitch `G4` trills (`[G4, A4]`); lower chord tones `C4` and `E4` sustain cleanly. Tied-start trill (`weber` m233, m236) realizes across the full coalesced tied duration.

#### Boundary & Invariant Violation Cases
- **`F-08N1` (Velocity clamping):** Baseline velocity `120` + `marcato` (`+26`) MUST clamp to `127` (never wrap or exceed MIDI range).
- **`F-08N2` (Multiple ornaments priority):** Event with `["trill", "turn", "mordent"]` realizes strictly `trill` (`trill > turn > mordent`), never stacking competing subdivisions.
- **`F-08N3` (Short note mordent fallback):** Very short note where `dur/8 < 1/32` splits into exact `dur/3` thirds with zero negative/zero duration slices.
- **`F-08N4` (PlayheadSpan cardinality):** Trilled note emitting 8–32 `TimedEvent` slices MUST still produce **strictly 1** `PlayheadSpan` for that `EventID` (kills `M-17`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/playback/...
```

---

### AC-9 — MEI 5.0 `<artic>`, `<fermata>`, `<trill>`, `<turn>`, `<mordent>` Serialization (`engraver-mei`)

#### Positive Fixtures
- **`F-09A` — Child `<artic>` placement and token mapping:**
  - Input: `note` and `chord` carrying `["staccato", "accent", "marcato", "tenuto"]` (plus a lyric `<verse>`).
  - **Expected Output:** Emits `<artic artic="stacc acc marc ten"/>` inside `<note>` or `<chord>` (after child `<note>`s and before `<verse>`) (kills `M-18`).
- **`F-09B` — Measure-level control events (`<fermata>`, `<trill>`, `<turn>`, `<mordent>`):**
  - Input: Measure containing `e1` (`fermata: "normal"`), `e2` (`fermata: "angled"`), `e3` (`fermata: "square"`), `e4` (`trill`), `e5` (`turn`), `e6` (`mordent`).
  - **Expected Output:** All control events emitted **after `</staff>`** inside `<measure>`:
    - `<fermata xml:id="fm_e1" staff="1" startid="#e1" form="norm" place="above"/>`
    - `<fermata xml:id="fm_e2" staff="1" startid="#e2" form="norm" shape="angular" place="above"/>`
    - `<fermata xml:id="fm_e3" staff="1" startid="#e3" form="norm" shape="square" place="above"/>`
    - `<trill xml:id="tr_e4" staff="1" startid="#e4" place="above"/>`
    - `<turn xml:id="tu_e5" staff="1" startid="#e5" form="upper" place="above"/>`
    - `<mordent xml:id="mo_e6" staff="1" startid="#e6" form="lower" place="above"/>`
- **`F-09C` — Rest and whole-bar `<mRest>` fermata serialization:**
  - Input: `weber` m37 shape: Clarinet whole-bar rest (`<mRest xml:id="r_m37"/>`) with `fermata: "normal"`, Piano quarter rest (`<rest xml:id="r_p37"/>`) with `fermata: "normal"`.
  - **Expected Output:** `<fermata xml:id="fm_r_m37" staff="1" startid="#r_m37" .../>` and `<fermata xml:id="fm_r_p37" staff="2" startid="#r_p37" .../>` emitted after `</staff>` with **0 Verovio 4.5.1 log warnings** (kills `M-19`).

#### Boundary & Invariant Violation Cases
- **`F-09N1` (TS validation parity):** `web/src/engraver/core/validate.ts` rejects `articulations`/`ornaments` on rests, unsorted/duplicate arrays, and invalid enum strings.
- **`F-09N2` (LOC ratchets):** `web/src/engraver/core/validate.ts < 420` LOC and `meiSerializer.ts <= 500` LOC.
- **`F-09N3` (Deterministic non-colliding IDs):** Control event IDs (`fm_`, `tr_`, `tu_`, `mo_` prefixes) never collide with AST `eventId`s.

#### Oracle Command
```bash
cd web && npm test -- --run src/engraver/
```

---

### AC-10 — Golden Verovio Render & 100% 1:1 Hit-Map Bijection (`engraver-mei`)

#### Positive Fixture
- **`F-10A` — Golden expression score rendered in vendored Verovio 4.5.1 WASM:**
  - Input: Score containing all 4 articulations, stacked articulations, note/chord/rest/`mRest` fermatas (including `angled` and `square`), and `trill`/`turn`/`mordent`.
  - **Expected Output:**
    - `0` Verovio log warnings.
    - Rendered SVG contains visible `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent` groups.
    - `HitMapCoverageSpec` passes with **100% 1:1 AST `eventId` bijection** and non-zero bounding boxes (kills `M-20`).
    - `architectureBoundary.test.ts` passes.

#### Boundary & Invariant Violation Cases
- **`F-10N1` (No hit-map pollution):** `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent` do NOT add extra entries to the event hit-map (kills `M-20`).
- **`F-10N2` (Unchanged `eventId` count):** `hitMap.size === totalAstEvents` (strictly equal).

#### Oracle Command
```bash
cd web && npm test -- --run src/engraver/
```

---

### AC-11 — WASM Parity, Plan Validation & Payload Budget (`web-editor-expression`)

#### Positive Fixtures
- **`F-11A` — WASM binary size & `?v=<sha256>` cache-busting:**
  - Check `gzip -9 -c web/public/jiwa-core.wasm | wc -c` is strictly **`< 2,621,440`** bytes (`2.5 MB`).
  - Check built `web/dist/index.html` / JS bundle references `jiwa-core.wasm?v=<sha256>`.
- **`F-11B` — `planValidation.ts` accepts fermata, staccato, and ornament plans:**
  - Compiled playback plans for `bach-bwv10.7`, `weber-concertino-clarinet`, and synthetic staccato+trill fixtures pass `web/src/playback/core/planValidation.ts` with `0` errors.
- **`F-11C` — `gate2Parity.test.ts` CLI ↔ WASM byte parity:**
  - Replaying `ToggleArticulation`, `SetFermata`, and `ToggleOrnament` command sequences plus importing `bach-bwv10.7.mxl` and `weber-concertino-clarinet.mxl` yields byte-identical JSON/XML/playback between `jiwa-cli` and `jiwa-wasm` (kills `M-21`).

#### Boundary & Invariant Violation Cases
- **`F-11N1` (Payload regression):** `gzip -9` size `>= 2,621,440 B` MUST fail CI check.
- **`F-11N2` (Missing cache-bust query param):** Unhashed `jiwa-core.wasm` URL MUST fail build check.

#### Oracle Command
```bash
cd web && npm test -- --run src/playback/ src/core-client/ && test "$(gzip -9 -c public/jiwa-core.wasm | wc -c)" -lt 2621440
```

---

### AC-12 — Collision-Free Shortcuts, Command Palette & Domain Ratchets (`web-editor-expression`)

#### Positive Fixtures
- **`F-12A` — Collision-free keymap dispatch:**
  - On a selected pitched event, assert each shortcut dispatches the exact command:
    - `Shift+S` → `ToggleArticulation("staccato")`
    - `U` → `ToggleArticulation("accent")`
    - `Shift+U` → `ToggleArticulation("marcato")`
    - `Shift+T` → `ToggleArticulation("tenuto")`
    - `H` → `SetFermata("normal" / null)` (works on note, chord, **and** rest)
    - `Shift+R` → `ToggleOrnament("trill")`
    - `O` → `ToggleOrnament("turn")`
    - `Shift+O` → `ToggleOrnament("mordent")`
  - Multi-event `Selection2D` dispatches as a single `BatchCommand` (1-step Undo).
- **`F-12B` — `CommandPaletteView` (`Cmd+K`) & `ShortcutModalView` (`?`):**
  - All 8 actions appear in `Cmd+K` and dispatch cleanly; all 8 shortcuts are documented in `ShortcutModalView`.
- **`F-12C` — `CursorMicroHudView` (`role="status"`):**
  - Displays active expression badges (e.g., `stacc, fermata, trill`) when cursor lands on an expressive event; updates immediately after toggle/undo.

#### Boundary & Invariant Violation Cases
- **`F-12N1` (Sacred keys & bans):** `A–G` unchanged, `Shift+A..G` banned, `Alt+*` banned, zero `"` shortcut dependency (kills `M-22`).
- **`F-12N2` (Command wiring outside `__tests__`):** `web/src/editor/` references `ToggleArticulation`, `SetFermata`, and `ToggleOrnament` in non-test source (advances `pillar:editor-commands` to `2/5`).
- **`F-12N3` (`ports.ts` ISP & `editorSession.ts` LOC ratchet):** `ports.ts` untouched (15 interfaces, `<= 4` methods each); `editorSession.ts <= 500` LOC (via `web/src/editor/domain/expressionPolicy.ts`).
- **`F-12N4` (Header control cap):** 36px `ChromeHeaderView` remains strictly `<= 6` controls.

#### Oracle Command
```bash
cd web && npm run typecheck && npm test -- --run src/editor/ && wc -l src/editor/application/editorSession.ts
```

---

### AC-13 — Playwright Offline E2E `ac23-articulations-fermata-ornaments.spec.ts` (`web-editor-expression`)

#### Positive Fixtures
- **`F-13A` (Keyboard entry + Undo):** Enter a note, press `Shift+S`, `U`, `H`, and `Shift+R` → SVG displays visible `g.artic`, `g.fermata`, and `g.trill` elements with positive bounding boxes; `CursorMicroHudView` shows updated badges; Undo removes them cleanly.
- **`F-13B` (Rest fermata via keyboard):** Select a rest, press `H` → visible rest `g.fermata` renders with positive bbox; Undo removes it.
- **`F-13C` (`Cmd+K` Turn & Mordent):** Open Command Palette (`Cmd+K`), run `Turn` and `Mordent` actions → visible `g.turn` and `g.mordent` render with positive bboxes.
- **`F-13D` (Real `.mxl` upload):** Upload `testdata/corpus/choral/bach-bwv10.7.mxl` and `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` via the real file-import UI entry point → SVG displays `g.fermata`, `g.artic`, and `g.trill` elements with zero error banner, zero expression warnings, and zero console/page errors.

#### Boundary / Violation Case
- **`F-13N1` (Console/Page error strictness):** Any `console.error`, uncaught `pageerror`, or HTTP `>= 400` response fails the spec.

#### Oracle Command
```bash
cd web && npx playwright test e2e/ac23-articulations-fermata-ornaments.spec.ts
```

---

### AC-14 — Full Build, Corpus Oracle & Live GitHub Pages Gate (All Domains)

#### Positive Fixture (`F-14A`)
1. `go test -race -count=1 ./...` passes.
2. `cd web && npm run typecheck && npm test && npm run build` passes.
3. Local Playwright E2E passes.
4. `./scripts/goal-corpus-oracle.sh` reports:
   - `scores >= 7/16`
   - `pillar:articulations-fermata-ornaments` **green**
   - `pillar:mxl-web` **green**
   - `BIZWF_ORACLE_METRIC >= 37.5`
5. Post-deploy `./scripts/goal-verify.sh` passes on live `https://edcariadhy.github.io/jiwa/` with zero console, page, or HTTP `>= 400` errors.

#### Boundary / Violation Case
- **`F-14N1`:** Zero edits to any forbidden/protected path (`docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).

---

## 3. Behavioral Mutant Catalog (`M-01` – `M-22`)

| Mutant ID | Fault Injected | Killed By |
| :--- | :--- | :--- |
| **`M-01`** | Allow `Articulations` or `Ornaments` on `KindRest` in `Event.Validate()` | `F-01N2` |
| **`M-02`** | Skip canonical ordering or duplicate check in `Event.Validate()` | `F-01N3` |
| **`M-03`** | Emit empty expression fields (`omitempty` missing) or trailing `jw1` suffix on plain notes | `F-01C` |
| **`M-04`** | Drop `ev.Fermata != nil` from `NormalizeGaps` / `collectSurvivingNotes` pin predicate | `F-02A` |
| **`M-05`** | Pin fermata rest even when its end offset exceeds shrunk bar capacity | `F-02N1` |
| **`M-06`** | Allow `ToggleArticulation` / `ToggleOrnament` on `KindRest` without `ErrInvalidTarget` | `F-03N1`, `F-03N2` |
| **`M-07`** | Omit `EqualExpressions` check in `measureEqual` (silent empty `BatchCommand` diff) | `F-03D` |
| **`M-08`** | Modify protected file or exceed `ports.ts` / `editorSession.ts` / `validate.ts` ratchets | `F-04N1`, `F-09N2`, `F-12N3` |
| **`M-09`** | Forget to deduplicate repeated `<staccato/>` tags on MusicXML import (`haydn-op74no1-mvt3`) | `F-05A`, `F-06A` |
| **`M-10`** | Fail to merge secondary `<chord/>` expressions onto primary chord tone or leave `Other` consuming expression tags | `F-05N1`, `F-06D` |
| **`M-11`** | Skip `<notations><fermata/></notations>` export when `ev.Kind == KindRest` (`weber` m37) | `F-06B`, `F-06N3` |
| **`M-12`** | Multiply simultaneous SATB fermata hold factors instead of taking `max` | `F-07B` |
| **`M-13`** | Derive `MeasureSpan.StartSec` from unscaled beats while `TimedEvent.StartSec` uses fermata scaling | `F-07C` |
| **`M-14`** | Mutate `TotalDurationBeat` / `MeasureSpan.DurationBeat` with fermata hold factor | `F-07N1` |
| **`M-15`** | Read release `staccato` from tie-chain head instead of tail event (`schumann-op41no1-mvt2` m56) | `F-08B` |
| **`M-16`** | Use chromatic `+2` semitones instead of `Pitch.TransposeDiatonic(+1/-1, key)` for ornaments | `F-08C` |
| **`M-17`** | Emit 1 `PlayheadSpan` per ornament slice instead of 1 `PlayheadSpan` per AST `EventID` | `F-08C`, `F-08N4` |
| **`M-18`** | Emit `<artic>` after `<verse>` or outside `<note>`/`<chord>` | `F-09A` |
| **`M-19`** | Omit measure-level `<fermata>` targeting `<mRest>` or emit control events inside `<staff>` | `F-09C` |
| **`M-20`** | Count `g.artic`/`g.fermata`/`g.trill`/`g.turn`/`g.mordent` inside `SvgDomGeometryExtractor` hit-map | `F-10A`, `F-10N1` |
| **`M-21`** | Drift between `jiwa-cli` and `jiwa-wasm` expression JSON/XML/playback or omit `?v=<sha256>` | `F-11A`, `F-11C` |
| **`M-22`** | Bind `Shift+A..G`, `Alt+*`, or `"` shortcuts or add a 7th control to 36px `ChromeHeaderView` | `F-12N1`, `F-12N4` |

---

## 4. SEiT Verification Checklist

1. Run `go test -race -count=1 ./...` and verify `AC-1`–`AC-8` fixtures and mutants `M-01`–`M-17`.
2. Run `bizwf ontology check` and protected-path diff check (`AC-4`).
3. Run `cd web && npm run typecheck && npm test && npm run build` and verify `AC-9`–`AC-12` + `gzip -9` WASM size check (`< 2,621,440 B`).
4. Run `cd web && npx playwright test e2e/ac23-articulations-fermata-ornaments.spec.ts` (`AC-13`).
5. Run `./scripts/goal-corpus-oracle.sh` (`scores >= 7/16`, `pillar:articulations-fermata-ornaments` green, `pillar:mxl-web` green, `BIZWF_ORACLE_METRIC >= 37.5`).
6. Post-deploy, run `./scripts/goal-verify.sh` on live `https://edcariadhy.github.io/jiwa/` (`AC-14`).

# 05a. TRD II — Domain & Essential Complexity Design (`musicxml-playback`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — depends on Wave 1 `score-core`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`musicxml-playback`)  
> **State Diagram:** `state_diagram_needed: false` *(pure stateless codecs and playback compiler; zero persistent mutable lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `musicxml` and `playback` allow `["measure", "note", "score"]`, `pure: true`, `INV-MUSICXML-PURE`, `INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `jiwa` emits 23 unsupported repeat warnings across five corpus scores while discarding all 27 volta ending tags and 52 barline styles, and playback plays every bar once. This design decodes and exports barlines, repeats, and single- or multi-bar voltas across all 16 corpus scores, repairing orphan closing endings without inventing brackets on implicit second endings. In parallel, the playback compiler unrolls repeats using exact rational fractions, a cycle guard, sequential measure spans, and jump-safe ties, fermatas, dynamics, hairpins, and grace notes.

## At-a-Glance Snapshot

| Dimension | Design Decision |
| :--- | :--- |
| **Pure Go Scope** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, and `cmd/jiwa-cli/mxl_corpus_test.go` |
| **MusicXML Import** | Typed barline, repeat, and ending structs; part-0 authority; orphan-stop normalization |
| **MusicXML Export** | Multi-part barline emission on every part; clean `repeat-both` split across adjacent bars |
| **Playback Unroller** | Exact-rational anchor scoping, volta skipping, implicit 2nd-ending reset, cycle guard |
| **Step-Indexed Audio** | Sequential `MeasureSpans`, jump-safe ties, per-pass fermatas, dynamics, hairpins, graces |
| **Port Surfaces** | Unchanged ISP ports: `XMLCodec` (2 methods) and `Compiler` (1 method) |

---

## Worked Example: Schumann Op. 41 No. 1 mvt. 2 & Joplin *Maple Leaf Rag*

Trace how real corpus repeat structures flow end-to-end through `musicxml-playback`:

1. **Multi-bar volta & open bracket import (Schumann m48–52):** The importer reads part 0 barlines and pairs the starting first-ending tag on bar 48 with the closing tag and backward repeat on bar 51 under one group ID. Bar 52 decodes as a second ending with an open right hook, while bars 3, 11, 56, 59, 67, 75, and 83 preserve double and final barlines with zero warnings.
2. **Orphan stop repair & implicit ending preservation (Mozart m38/m62, Haydn m74, Joplin m18):** After scanning all measures, the normalizer repairs unmatched closing ending tags on backward-repeat bars right before explicit second endings into single-bar first endings. Joplin's bar 18 carries no ending tag and stays unmarked rather than inventing a bracket.
3. **Deterministic repeat unrolling:** The playback unroller expands Joplin's 85 written bars into 145 steps and Schumann's 83 bars into 103 steps (plus Verdi 70, Mozart 122, and Haydn 208). Each step receives a strictly sequential measure index while pointing back to its written bar ID and number.
4. **Jump-safe ties & per-pass expressions (Schumann m35–36 & m51–52):** On pass 1, bar 35 jumps back to bar 28, so the written tie to bar 36 breaks cleanly. On pass 2, bar 35 continues straight into bar 36, so the tie sustains unbroken; meanwhile, bar 51's jump breaks the tie to bar 52 without disturbing bar 52's internal tie.
5. **Multi-part lossless export:** Exporting writes left barlines before attributes and right barlines after notes on every part in the score, splitting editor-authored back-to-back repeats across adjacent measures cleanly. Re-importing recovers every repeat sign, barline style, and volta group with zero repeat or ending warnings.

---

## 1. First-Principles Domain Invariants

Before naming XML tags or CLI entry points, `musicxml-playback` obeys **eight irreducible domain truths** across four pure projections:

```text
Import  : RawBytes                                -> (Score_valid x SortedWarnings) | DomainError
Export  : Score_valid                             -> PartwiseXMLBytes               | DomainError
Unroll  : MeasureMap                              -> []unrolledStep
Compile : Score_valid x Revision x CompileOptions -> Plan_valid                     | DomainError
```

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time (`INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`):**
   - Every unrolled beat offset, step duration, fermata hold interval, tie duration, and grace trim uses exact reduced fractions (`measure.Fraction`) or exact rationals (`*big.Rat`).
   - Zero `float32` or `float64` identifiers may appear in non-test files under `pkg/core/musicxml/`.
   - In `pkg/core/playback/`, floating-point fields remain strictly limited to the four allowlisted DTO structs in `purity_test.go` (`Plan`, `TimedEvent`, `PlayheadSpan`, `MeasureSpan`); every new internal struct (`unrolledStep`, `stepEventKey`, `repeatUnroller`) holds zero float fields.
2. **Stdlib-Only Determinism & Ontology Isolation (`INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`):**
   - Both packages import Go 1.27 standard library plus ontology-permitted `measure`, `note`, and `score` only.
   - Repeated runs on identical inputs yield byte-identical JSON, XML, sorted warnings, and unrolled playback plans across CLI and WASM.
3. **Zero-Warning Typed Barline Decoding & Part-0 Authority:**
   - Typed structs decode barline location, barline style, repeat direction and count, and ending number, type, and display text, eliminating all 23 corpus repeat warnings while keeping out-of-scope notation warnings intact (`F-05A`, `F-05N1`, kills `M-10`).
   - Part 0 acts as the canonical barline authority across `MeasureMap`, falling back to later parts only when a measure has no barline metadata yet. Mid-measure barlines (`location="middle"`) are ignored gracefully with zero crash (`F-06N1`).
   - Left barlines map forward repeats to `BarlineRepeatStart` and `light-light` to `BarlineDouble`; right barlines map backward repeats to `BarlineRepeatEnd` (recording `RepeatTimes` when `times` is in `2..16`), `light-heavy` to `BarlineFinal`, and `light-light` to `BarlineDouble`.
4. **Corpus-Proven Volta Pairing & Orphan-Stop Normalization:**
   - Starting ending tags open a pending volta span that closes on `stop` (`OpenRight: false`) or `discontinue` (`OpenRight: true`), stamping one deterministic `PrefixVolta` group ID across every bar in the span (preserving Schumann m48–51 and m52; kills `M-11`).
   - Any unclosed ending start closes automatically at the next backward repeat or final bar with `OpenRight: true` (`F-06N2`).
   - In a deterministic post-pass, any orphan closing ending sitting on a backward-repeat bar with no volta immediately before a bar whose volta includes ending `2` (Mozart m38/m62, Haydn m74) normalizes to a single-bar first ending (`Numbers: [1]`, `OpenRight: false`) with zero warnings (`F-06D`, kills `M-12`).
   - Implicit second endings (Joplin m18) carry no ending tag and keep `Volta == nil` with zero fabricated brackets (`F-06C`, kills `M-11`).
5. **Multi-Part MusicXML Export & `repeat-both` Splitting:**
   - Every part's measure emits a left barline before attributes when a left style or volta start is present, and a right barline after notes when a right style or volta end is present (`F-06E`, kills `M-13`).
   - Within each barline element, child tags follow standard MusicXML order: bar style, then ending, then repeat.
   - An editor-authored `BarlineRepeatBoth` on bar `k` exports as a right backward repeat on bar `k` and (only when `k + 1 < len(MeasureMap)`) merges a left forward repeat onto bar `k + 1` without duplicating an existing forward repeat or panicking on the final bar (`F-06E`, `F-06N3`, kills `M-13`).
6. **Deterministic Repeat-Anchor Unrolling & Hard Cycle Guard:**
   - Unrolling executes the pure state transition `(m, repeatStart, pass, jumpCounts) -> (m', repeatStart', pass', jumpCounts')` over `MeasureMap`:
     - Entering an explicit `BarlineRepeatStart` at `m != repeatStart` updates `repeatStart = m` and resets `pass = 1`.
     - Entering a bar whose `Volta.Numbers` exclude `pass` skips all contiguous bars sharing `Volta.GroupID`; if skipping lands on a non-volta bar (Joplin m18), reset `pass = 1` and update `repeatStart = m` (`F-07C`, kills `M-15`).
     - At `BarlineRepeatEnd` or `BarlineRepeatBoth`, compute `totalPasses` (`RepeatTimes` if set, else the maximum ending number across contiguous voltas touching `m`, else `2`). While `pass < totalPasses` and `jumpCounts[m] < min(totalPasses - 1, 16)`, increment both and jump to `repeatStart`; otherwise advance to `m + 1`, reset `pass = 1`, and set `repeatStart = m + 1` (`F-07A`, `F-07B`, kills `M-14`, `M-15`).
     - After finishing the final bar of a non-repeating volta (such as a second ending), advance to `m + 1`, reset `pass = 1`, and set `repeatStart = m + 1`.
   - Enforce a hard cycle guard: at most **16 jumps per repeat barline** and at most **`max(len(MeasureMap)*8, 512)` total unrolled steps** so pathological nested repeats terminate deterministically (`F-07N1`, kills `M-16`).
7. **Sequential `MeasureSpans` & Gapless Per-Staff `PlayheadSpans`:**
   - `MeasureSpans[k]` carries strictly sequential `MeasureIndex = k` (`0..len-1`), exact `StartBeat`/`DurationBeat`, gapless `StartSec`/`DurationSec` (`<= 1e-6s`), and written `MeasureID`/`MeasureNumber` (`F-08A`, kills `M-17`).
   - `PlayheadSpans` emit metric events only (zero grace spans) and form a gapless per-staff cover over `[0, TotalDurationSec]`, passing `web/src/playback/core/planValidation.ts` on all 16 scores.
8. **Step-Indexed Timing, Jump-Safe Ties & Per-Occurrence Musical State:**
   - Timing lookup keys every event by `(stepIdx, eventID)` so pass 2 never overwrites pass 1 (`F-08C`, kills `M-18`).
   - Written `SpanTie` edges instantiate between steps `(k, k')` only when `k' == k` (intra-bar) or when `k' == k + 1` and `steps[k+1].writtenMeasureIdx == endMeasureIdx` (linear continuation). Repeat jumps break ties cleanly while linear continuations sustain unbroken (Schumann m35–36 and m51–52; `F-08B`, kills `M-18`).
   - Fermatas collect intervals per unrolled step using `*big.Rat` seconds and `ActiveTempo(step.writtenMeasureIdx)`.
   - Dynamics project per unrolled step; hairpins instantiate only across strictly monotonic non-jumping step spans (`steps[j].writtenMeasureIdx > steps[j-1].writtenMeasureIdx`, zero backward jumps; `F-08N2`).
   - Grace tail-trimming carries `stepIdx` and matches `TimedEvent.tailStepIdx == stepIdx` so pass-2 trailing grace notes never trim pass-1 notes (`F-08C`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Both `pkg/core/musicxml` and `pkg/core/playback` are pure stateless transformations with zero persistent mutable lifecycle or cross-stage approval workflow. This matches `state_diagram_needed: false` in `01`, `02b`, and `04a`, so no Excalidraw state diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

Because `export.go` (`430` LOC) and `playback.go` (`450` LOC) already approach the `500`-LOC `coding-ontology/v1` ceiling, barline/volta MusicXML logic lives in dedicated **`pkg/core/musicxml/barlines.go`** and playback unrolling lives in dedicated **`pkg/core/playback/repeats.go`**, keeping every non-test Go file strictly `<= 500` LOC.

### 2.1 File Layout & Responsibilities

| File | Responsibility | Allowed Imports |
| :--- | :--- | :--- |
| `pkg/core/musicxml/barlines.go` *(new)* | `barlineImporter` (part-0 authority, pairing, orphan-stop repair), `barlineExporter` (multi-part XML, `repeat-both` split) | stdlib, `score` |
| `pkg/core/musicxml/import_types.go` *(updated)* | Typed `xmlBarline`, `xmlRepeat`, `xmlEnding` structs ahead of raw byte fallback | stdlib, `score` |
| `pkg/core/musicxml/import.go` *(updated)* | Invoke `barlineImporter` on `doc.Parts`; remove legacy `repeat` unsupported warning branch | stdlib, `measure`, `note`, `score` |
| `pkg/core/musicxml/export.go` *(updated)* | Emit left barline before attributes and right barline after notes on every part (`<= 500` LOC) | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/repeats.go` *(new)* | `unrolledStep`, `stepEventKey`, `repeatUnroller`, step-index timing builder (zero float fields) | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/fermata.go` *(updated)* | Build piecewise `*big.Rat` timeline across `[]unrolledStep` with per-step tempo lookup | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/tie_graph.go` *(updated)* | Step-indexed `tieNodeKey` instantiating jump-safe same-step and linear next-step ties | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/expression.go` *(updated)* | Per-step dynamic projection and monotonic non-jumping hairpin span instantiation | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/grace.go` *(updated)* | Step-scoped `planVoice` and `trimEmittedTail` matching `tailStepIdx == stepIdx` | stdlib, `measure`, `note` |
| `pkg/core/playback/playback.go` *(updated)* | Wire `repeatUnroller`, sequential `MeasureSpans`, step-indexed compilation (`<= 500` LOC) | stdlib, `measure`, `note`, `score` |

### 2.2 Pure Domain Logic Details

#### A. Typed Barline Decoding & Orphan-Stop Normalization (`pkg/core/musicxml/barlines.go`, `import_types.go`)

1. **Typed XML wire structs (`import_types.go`):**
   ```go
   type xmlBarline struct {
   	Location string      `xml:"location,attr"`
   	BarStyle string      `xml:"bar-style"`
   	Repeat   *xmlRepeat  `xml:"repeat"`
   	Endings  []xmlEnding `xml:"ending"`
   }

   type xmlRepeat struct {
   	Direction string `xml:"direction,attr"`
   	Times     string `xml:"times,attr"`
   }

   type xmlEnding struct {
   	Number string `xml:"number,attr"`
   	Type   string `xml:"type,attr"`
   	Text   string `xml:",chardata"`
   }
   ```
2. **Part-0 canonical pass & fallback (`barlineImporter.importAll(s *score.Score, parts []xmlPart)`):**
   - For each measure index `mIdx` in `0..len(s.MeasureMap)-1`, collect decoded `[]xmlBarline` from `parts[0]`; if `parts[0]` has none on `mIdx`, fall back to the first later part containing a non-middle `<barline>` on `mIdx`.
   - Ignore any `<barline location="middle">` cleanly (`F-06N1`). Default an empty `Location` attribute to `"right"` per MusicXML 4.0.
   - **Barline style & repeat mapping:**
     - `location == "left"`: `<repeat direction="forward">` sets `BarlineRepeatStart`; else `<bar-style>light-light</bar-style>` sets `BarlineDouble`.
     - `location == "right"`: `<repeat direction="backward">` sets `BarlineRepeatEnd` (parsing optional `Times` in `[2..16]` into `RepeatTimes`); else `<bar-style>light-heavy</bar-style>` sets `BarlineFinal`, and `<bar-style>light-light</bar-style>` sets `BarlineDouble`.
   - **Ending span tracking (`activeVoltaSpan`):**
     - Process all `type="start"` endings on `mIdx` before `type="stop"` or `type="discontinue"` so single-bar voltas open and close on the same bar.
     - Parse comma- or space-separated `Number` values into sorted unique integers in `[1..16]`. When non-empty, open a pending span with deterministic `GroupID: string(s.MintID(score.PrefixVolta))` and trimmed display `Text`.
     - Append `mIdx` to the active span if open.
     - On `stop` or `discontinue`: if an active span exists, set `OpenRight = (type == "discontinue")`, stamp identical cloned `VoltaMeta` onto every bar in the span, and clear the active span. If no active span exists, record `orphanStops[mIdx] = ending.Number`.
     - If an active span remains open at a `BarlineRepeatEnd`, `BarlineRepeatBoth`, or the final bar `mIdx == barCount-1`, close it cleanly with `OpenRight: true` (`F-06N2`).
   - **Orphan-stop normalization post-pass:**
     - For every `mIdx` where `orphanStops` fired, `s.MeasureMap[mIdx].Volta == nil`, and `BarlineRight` is `BarlineRepeatEnd` or `BarlineRepeatBoth`: if `mIdx+1 < barCount`, `s.MeasureMap[mIdx+1].Volta != nil`, and `nextVolta.Numbers` contains `2`, stamp a single-bar first ending (`GroupID: string(s.MintID(score.PrefixVolta))`, `Numbers: []int{1}`, `OpenRight: false`) on `mIdx` with zero warnings (resolves Mozart m38/m62 and Haydn m74; `F-06D`, kills `M-12`).
3. **Legacy test alignment (`codec_test.go`, `reconcile_test.go`):**
   - `codec_test.go`'s `"unsupported tag warning matrix"` currently relies on `<barline location="left"><repeat direction="forward"/></barline>` for `WarnUnsupportedElement`. Add an actually unsupported notation element (such as `<notations><arpeggiate/></notations>`, handled by `import_measure.go:197`) while asserting `BarlineRepeatStart` decoded with zero `repeat` warnings.
   - `reconcile_test.go`'s `FX-3.B3` test currently asserts a `repeat` warning; update it to assert zero `grace` and zero `repeat` warnings and `MeasureMap[0].BarlineLeft == score.BarlineRepeatStart`.

#### B. Multi-Part MusicXML Barline & Volta Export (`pkg/core/musicxml/barlines.go`, `export.go`)

1. **Precomputed export boundaries (`barlineExporter`):**
   - `newBarlineExporter(measureMap []score.MeasureMeta)` scans `measureMap` once to determine per measure:
     - `leftStyle`: `meta.BarlineLeft`, promoted to `BarlineRepeatStart` when `mIdx > 0` and `measureMap[mIdx-1].BarlineRight == score.BarlineRepeatBoth` (splitting editor-authored `repeat-both` cleanly without panic on the last bar; `F-06E`, `F-06N3`).
     - `rightStyle`: `meta.BarlineRight` (rendering `BarlineRepeatBoth` as right backward repeat on bar `k`).
     - `voltaStarts`: true when `meta.Volta != nil` and `(mIdx == 0 || prev.Volta == nil || prev.Volta.GroupID != meta.Volta.GroupID)`.
     - `voltaEnds`: true when `meta.Volta != nil` and `(mIdx == last || next.Volta == nil || next.Volta.GroupID != meta.Volta.GroupID)`.
2. **XML emission inside every `<part>`'s `<measure>` (`export.go`):**
   - Emit `barExp.writeLeftBarline(&buf, mIdx)` immediately after `<measure ...>` and before `<attributes>` when `leftStyle != ""` or `voltaStarts`.
     - Order inside `<barline location="left">`: `<bar-style>` (`heavy-light` for `repeat-start`, `light-light` for `double`), then `<ending number="..." type="start">` (with XML-escaped `Text` if non-empty), then `<repeat direction="forward"/>`.
   - Emit `barExp.writeRightBarline(&buf, mIdx)` immediately before `</measure>` after all notes when `rightStyle != ""` or `voltaEnds`.
     - Order inside `<barline location="right">`: `<bar-style>` (`light-heavy` for `repeat-end`/`repeat-both`/`final`, `light-light` for `double`), then `<ending number="..." type="stop|discontinue"/>`, then `<repeat direction="backward"` (+ `times="%d"` when `RepeatTimes >= 2`) `/>`.

#### C. Pure Deterministic Repeat Unroller (`pkg/core/playback/repeats.go`)

```go
const (
	maxRepeatJumpsPerBarline = 16
	minUnrolledStepsCap      = 512
	unrolledStepsMultiplier  = 8
)

type unrolledStep struct {
	stepIdx           int
	writtenMeasureIdx int
	pass              int
	startBeat         measure.Fraction
	durationBeat      measure.Fraction
}

type stepEventKey struct {
	stepIdx int
	eventID string
}

type repeatUnroller struct{}
```

- `unroll(s *score.Score) ([]unrolledStep, measure.Fraction, error)`:
  - `barCount := len(s.MeasureMap)` and `maxSteps := max(barCount*unrolledStepsMultiplier, minUnrolledStepsCap)`.
  - State variables: `m := 0`, `repeatStart := 0`, `pass := 1`, `jumpCounts := make(map[int]int)`, `curBeat := measure.Fraction{Num: 0, Den: 1}`.
  - Loop while `m >= 0 && m < barCount && len(steps) < maxSteps`:
    1. If `meta.BarlineLeft == score.BarlineRepeatStart && m != repeatStart`: set `repeatStart = m` and `pass = 1`.
    2. If `meta.Volta != nil && !voltaContainsPass(meta.Volta, pass)`:
       - Skip all contiguous bars matching `meta.Volta.GroupID`.
       - If `m < barCount && s.MeasureMap[m].Volta == nil` (implicit second ending, e.g. Joplin m18): reset `pass = 1` and set `repeatStart = m`.
       - `continue`.
    3. Append `unrolledStep{stepIdx: len(steps), writtenMeasureIdx: m, pass: pass, startBeat: curBeat, durationBeat: dur}` and advance `curBeat = curBeat + dur`.
    4. If `meta.BarlineRight == score.BarlineRepeatEnd || meta.BarlineRight == score.BarlineRepeatBoth`:
       - Compute `totalPasses := resolveRepeatTotalPasses(s.MeasureMap, m)`.
       - `maxJumps := min(totalPasses-1, maxRepeatJumpsPerBarline)`.
       - If `pass < totalPasses && jumpCounts[m] < maxJumps`: increment `jumpCounts[m]`, increment `pass`, set `m = repeatStart`, `continue`.
       - Else: advance `m++`, reset `pass = 1`, set `repeatStart = m`, `continue`.
    5. If `meta.Volta != nil` and `isLastBarOfVoltaGroup(s.MeasureMap, m)`:
       - Advance `m++`, reset `pass = 1`, set `repeatStart = m`, `continue`.
    6. Otherwise `m++`.
- `resolveRepeatTotalPasses(mm []score.MeasureMeta, m int) int`:
  - If `mm[m].RepeatTimes >= 2`, return `mm[m].RepeatTimes`.
  - Otherwise scan contiguous volta bars touching `m` (both backward from `m` and forward from `m+1` while `Volta != nil`) and return `max(2, maxVoltaNumber)`.

#### D. Step-Indexed Compilation, Jump-Safe Ties & Per-Occurrence State (`fermata.go`, `tie_graph.go`, `expression.go`, `grace.go`, `playback.go`)

1. **Sequential `MeasureSpans` (`playback.go`):**
   - For each `st` in `steps`: emit `MeasureSpans[st.stepIdx]` with `MeasureIndex: st.stepIdx`, `MeasureID: string(s.MeasureMap[st.writtenMeasureIdx].MeasureID)`, `MeasureNumber` (accounting for pickup bar `0`), `StartBeat: st.startBeat`, `DurationBeat: st.durationBeat`, `StartSec: ft.beatToSec(st.startBeat)`, `DurationSec: ft.beatToSec(st.endBeat) - startSec`, and `BeatDurationSec` from `ActiveTempo(st.writtenMeasureIdx)` and `ActiveTimeSignature(st.writtenMeasureIdx)`.
2. **Step-indexed timing & lookup (`repeats.go`):**
   - Build `evTiming map[stepEventKey]eventTiming`, `stepsByEventID map[string][]int`, and `measureByEventID map[string]int` in one pass over `steps`, parts, staves, and voices (zero float fields).
3. **Unrolled `fermataTimeline` (`fermata.go`):**
   - Accept `steps []unrolledStep` instead of `barStartBeats`. Collect `fermataInterval` per `(step, event)` using `step.startBeat` and `st.Measures[step.writtenMeasureIdx]`. Look up tempo for each breakpoint segment via `s.ActiveTempo(steps[enclosingStepIndex(steps, segStart)].writtenMeasureIdx)`.
4. **Jump-safe `tieGraph` (`tie_graph.go`):**
   - Key nodes by `tieNodeKey{stepIdx int, eventID string, midi int}`.
   - For each `SpanTie` with start bar `mStart` and end bar `mEnd`, iterate `k` in `stepsByEventID[startID]`:
     - If `mStart == mEnd`: connect `(k, startID, midi) -> (k, endID, midi)` when `endID` exists at step `k`.
     - If `mStart != mEnd`: connect `(k, startID, midi) -> (k+1, endID, midi)` **only when** `k+1 < len(steps) && steps[k+1].writtenMeasureIdx == mEnd` and `endID` exists at step `k+1`.
   - `resolveChain` returns `(chainIDs []string, tailStepIdx int, totalDur measure.Fraction)` so `TimedEvent` knows both its full tied duration and the exact step index `tailStepIdx` where its tail ends.
5. **Per-step dynamics & monotonic hairpins (`expression.go`):**
   - `SpanDynamic`: emit one `dynPoint` for every `k` in `stepsByEventID[startID]` at `evTiming[{k, startID}].onsetBeat`.
   - `SpanHairpin`: for each `k` in `stepsByEventID[startID]`, scan forward `kEnd := k` while `kEnd < len(steps)`:
     - Stop scanning immediately if `kEnd > k && steps[kEnd].writtenMeasureIdx <= steps[kEnd-1].writtenMeasureIdx` (backward repeat jump detected; prevents inverted or cross-jump hairpins, `F-08N2`).
     - When `steps[kEnd].writtenMeasureIdx == mEnd` and `te, ok := evTiming[{kEnd, endID}]` with `ts.onsetBeat.Cmp(te.endBeat) < 0`, emit `hairpinRange{ts.onsetBeat, te.endBeat, ...}` and break for this start occurrence.
6. **Step-scoped grace tail-trimming (`grace.go`, `playback.go`):**
   - Pass `stepIdx` into `planVoice`, `tieContinuationStatus`, and `trimEmittedTail`.
   - Add unexported `tailStepIdx int` on `TimedEvent` (allowed non-float field). `trimEmittedTail` inspects only `TimedEvent`s where `te.tailStepIdx == stepIdx`, guaranteeing pass-2 trailing grace notes never trim pass-1 notes (`F-08C`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

| Adapter / Layer | Owned By | Boundary Behavior |
| :--- | :--- | :--- |
| **`cmd/jiwa-cli`** | `musicxml-playback` | Thin CLI runner (`main.go` unchanged); `mxl_corpus_test.go` verifies 16/16 corpus round-trips and unrolled plans |
| **Go `encoding/xml` & `archive/zip`** | Stdlib in `pkg/core/musicxml` | Isolated inside `import*.go`, `barlines.go`, `export.go`, and `mxl.go`; callers depend only on `XMLCodec` |
| **WASM & Web Audio Consumers** | `web-editor-repeats` (Wave 3) | Outside Wave 2 write scope; consume `MusicXMLCodec` and `DefaultPlaybackCompiler` verbatim via `cmd/jiwa-wasm` |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: Max 4 Methods)

Both consumer-owned ports stay **100% unchanged and backward-compatible** (`<= 4` methods each):

```go
// pkg/core/musicxml/codec.go (2 methods <= 4)
type XMLCodec interface {
	Import(raw []byte) (ImportResult, error)
	Export(s *score.Score) ([]byte, error)
}

// pkg/core/playback/playback.go (1 method <= 4)
type Compiler interface {
	Compile(s *score.Score, revision int, opts CompileOptions) (Plan, error)
}
```

### 4.2 Upstream Wave 1 (`score-core`) Contract Dependencies

`musicxml-playback` consumes strictly these frozen Wave 1 symbols from `04a-trd-i-c4.md` Section 5.1:

| Package | Consumed Symbols | Usage in `musicxml-playback` |
| :--- | :--- | :--- |
| **`pkg/core/score`** | `PrefixVolta`, `BarlineStyle`, `BarlineRegular`, `BarlineDouble`, `BarlineFinal`, `BarlineRepeatStart`, `BarlineRepeatEnd`, `BarlineRepeatBoth` | Barline import mapping, export serialization, and repeat-anchor unrolling |
| **`pkg/core/score`** | `VoltaMeta` (`GroupID`, `Numbers`, `Text`, `OpenRight`), `MeasureMeta` (`BarlineLeft`, `BarlineRight`, `RepeatTimes`, `Volta`) | Single-source measure-global repeat and volta metadata |
| **`pkg/core/score`** | `Score.MintID`, `Score.Validate`, `Score.EffectiveCapacity`, `Score.ActiveTempo`, `Score.ActiveTimeSignature`, `Score.ActiveKeySignature` | Deterministic volta IDs, post-import validation, and unrolled timing |

### 4.3 Output Wire Schemas (Backward Compatible)

- **`ImportResult` JSON:** Unchanged envelope (`ok`, `score`, `warnings`); barline, repeat, and volta fields serialize via Wave 1 `omitempty` tags so non-repeated measures stay byte-identical.
- **`playback.Plan` JSON:** Unchanged schema; `MeasureSpans[k]` carries strictly sequential `MeasureIndex = k` (`0..len-1`) with written `MeasureID`/`MeasureNumber`; `PlayheadSpans` form a strict gapless per-staff cover over `[0, TotalDurationSec]`; `TimedEvent`s guarantee monotonic `StartSec`, positive `DurationSec`, and velocities in `[1..127]`.

---

## 5. 12-Factor App / Agent Compliance

| Factor | `musicxml-playback` Enforcement |
| :--- | :--- |
| **I & II. Codebase & Dependencies** | Single monorepo; zero third-party Go dependencies (`go.mod` unchanged); stdlib-only packages |
| **III. Config** | Pure parameters (`CompileOptions`) and frozen constants (`maxRepeatJumpsPerBarline = 16`, `minUnrolledStepsCap = 512`) |
| **VI. Stateless Processes** | `MusicXMLCodec` and `DefaultPlaybackCompiler` hold zero cross-call state; deterministic under `-race` |
| **IX. Disposability** | Bounded pure transforms with hard cycle guard (`<= max(8*bars, 512)` steps); zero goroutines or handles |
| **X. Dev/Prod Parity** | Identical Go packages compile into native `cmd/jiwa-cli` and Wave 3 browser `cmd/jiwa-wasm` |
| **XI. Structured Logs & Diagnostics** | Zero stdout or stderr inside `pkg/core/**`; deterministic sorted warnings and typed domain errors |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new or extended domain type owns explicit cohesive behavior (zero anemic `0`-method domain structs; unexported XML wire structs remain private to decoding):

- **Behavioral Importer & Normalizer (`barlineImporter` in `pkg/core/musicxml/barlines.go`):**
  - *Pull Precondition:* MusicXML barlines arrive across multiple parts with multi-bar `<ending>` spans, unclosed starts, mid-bar barlines, and MuseScore orphan closing tags (Mozart m38/m62, Haydn m74) that must resolve into valid contiguous `VoltaMeta` runs. `barlineImporter` encapsulates `importAll`, `collectCanonicalBarlines`, `applyMeasureBarlines`, and `normalizeOrphanStops`.
- **Value Object / Serializer (`barlineExporter` in `pkg/core/musicxml/barlines.go`):**
  - *Pull Precondition:* Exporting multi-part barlines requires precomputing volta group boundaries and splitting editor-authored `BarlineRepeatBoth` across adjacent bars without panicking on the final bar. `barlineExporter` encapsulates `writeLeftBarline` and `writeRightBarline`, keeping `export.go` shallow and readable.
- **Behavioral State Machine (`repeatUnroller` & `unrolledStep` in `pkg/core/playback/repeats.go`):**
  - *Pull Precondition:* Standard Western repeat unrolling couples repeat-start anchor scoping, volta skipping, implicit second-ending resets, multi-pass counts, and cycle guards into one deterministic rational timeline. `repeatUnroller.unroll` produces immutable `unrolledStep` values with `endBeat()` and zero float fields.
- **Step-Indexed Graph Value Object (`tieGraph` in `pkg/core/playback/tie_graph.go`):**
  - *Pull Precondition:* Ties crossing repeat barlines must break on jump passes (Schumann m35–36 pass 1, m51–52) while sustaining on linear continuations (Schumann m35–36 pass 2). Extending `tieGraph`'s methods (`isContinuation`, `resolveChain`, `playheadTiedFrom`) to accept `stepIdx` keeps jump-safety encapsulated inside one graph type.
- **Piecewise Rational Timeline & Step-Scoped Strategy (`fermataTimeline` in `fermata.go`, `graceRunScheduler` & `voiceGracePlan` in `grace.go`):**
  - *Pull Precondition:* Repeated occurrences of fermatas and trailing grace notes must stretch and trim strictly within their own unrolled step without mutating earlier passes, preserving exact `*big.Rat` / `measure.Fraction` arithmetic and zero float fields.

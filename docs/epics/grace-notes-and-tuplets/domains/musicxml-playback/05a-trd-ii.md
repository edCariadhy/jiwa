# 05a. TRD II — Domain & Essential Complexity Design (`musicxml-playback`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — depends on Wave 1 `score-core`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`musicxml-playback`)  
> **State Diagram:** `state_diagram_needed: false` *(pure stateless codecs and playback compiler; zero persistent mutable lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `musicxml` and `playback` allow `["measure", "note", "score"]`, `pure: true`, `INV-MUSICXML-PURE`, `INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `pkg/core/musicxml` skips all 89 corpus `<grace/>` notes, drops all 156 `<tuplet>` notations as unsupported warnings, and imports 258 `<time-modification>` notes as quantized division fractions (`341/4096`, `118/4096`), blocking four classical scores from passing. This design decodes and exports grace notes (slashed, unslashed, multi-note runs, and trailing bar-end *Nachschlag*), exact-rational tuplets (including tuplet rests and non-standard ratios), and grace-anchored slurs losslessly with overflow-safe `divisions`. In parallel, `pkg/core/playback` realizes leading acciaccaturas, appoggiaturas, trailing *Nachschlag* notes, and arbitrary exact-rational tuplets with zero written beat-grid drift and strictly gapless metric `PlayheadSpans`.

## At-a-Glance Snapshot

| Dimension | Design Decision |
| :--- | :--- |
| **Pure Go Scope** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, and `cmd/jiwa-cli/mxl_corpus_test.go` |
| **MusicXML Import** | Typed `<grace>`, `<type>`, `<dot>`, `<time-modification>`, `<tuplet>`; exact `written * normal / actual` math; trailing-grace & tuplet-rest pinning |
| **Grace Slurs & Ties** | Chronological `slotBefore(onsetBeat, measureIdx, eventIdx)` total order for slurs; strict ban on grace-note ties and grace-anchored hairpins/dynamics |
| **MusicXML Export** | Omit `<duration>` on `<grace/>`; emit `WrittenDuration` `<type>`/`<dot/>` + `<time-modification>` + `<tuplet>` boundaries; overflow-safe `divisions` (`3432` for Weber) |
| **Playback Timing** | Exact `measure.Fraction` grace stealing (`voiceGracePlan` + `trimEmittedTail`), metric-only gapless `PlayheadSpans`, exact `*big.Rat` tuplet scheduling |
| **Port Surfaces** | Unchanged ISP ports: `XMLCodec` (2 methods) and `Compiler` (1 method) |

---

## Worked Example: Weber Clarinet Concertino (`m26`, `m48`, `m81`, `m86`, `m177`, `m237`) & Haydn Op. 74 No. 1 (`m1`, `m3`)

Trace how empirical corpus edge cases flow cleanly through `musicxml-playback`:

1. **Exact rational tuplet recovery & tuplet-rest pinning (`weber` m81, m83, m177):** Importing Weber m81 reads `<rest/><type>eighth</type><time-modification>3:2</time-modification><tuplet type="start" bracket="no"/>` and derives exact `1/12` (ignoring quantized `341/4096`), pinning the tuplet rest through `NormalizeGaps`. Importing m177 derives exact `3/104` (`1/32 * 12/13`) across all 13 notes so bar capacity sums cleanly with zero warnings.
2. **Grace-inside-tuplet contiguity safety (`weber` P1 m86):** Weber m86 places a slashed eighth grace note between the first and second notes of a `3:2` triplet. `tupletGroupTracker.onGrace` closes the active `GroupID` before the grace note and opens a fresh contiguous `GroupID` on the following triplet notes, guaranteeing `Measure.Validate` contiguity unconditionally while preserving exact `1/12` durations and the equal-offset grace-to-main slur.
3. **Grace-anchored slurs & direction deferral (`haydn` P1 m1, m3; `weber` P1 m26, m69):** In Haydn m3, a `<direction><dynamics>` immediately precedes a leading grace note; skipping `attachToPitchedNote` on grace notes anchors the dynamic on the main note at the same metric beat (still governing the grace note's velocity via beat lookup) without creating zero-length hairpins. Chronological `slotBefore` validates all 30 grace slurs across Haydn and Weber (`grace->main`, `grace->grace`, `main->grace`).
4. **Trailing *Nachschlag* with trills & ties (`weber` P1 m48, m84, m107, m237):** Weber's 8 bar-end grace notes sit at `offset == capacity` after a trilled half/whole note (m48/m84/m107) or a tied-continuation dotted half (m237). `finalizeImportedMeasure` pins grace notes at `offset <= cap`, and `voiceGracePlan` pre-trims `prev` by `S = min(2/32, D_prev/4)` *before* `ornRealizer.subdivide` runs (and calls `trimEmittedTail` for tied continuations like m237), so trills and tied chains flow smoothly into the 2-note *Nachschlag* without beat-grid drift or overlap.
5. **Lossless export & overflow-safe `divisions`:** Exporting writes `<grace slash="yes"/>` / `<grace/>` with no `<duration>`, writes `<type>`/`<dot/>` from `DisplayDuration` (grace) or `WrittenDuration` (tuplet), emits `<time-modification>` and `<tuplet type="start|stop"/>`, skips `0/1` grace notes in `computeExportDivisions` (yielding exact `3432` for Weber while clamping pathological synthetic LCMs safely), and re-imports with `>= 98%` tone retention and zero grace/tuplet warnings.

---

## 1. First-Principles Domain Invariants

Before referencing `encoding/xml` or `cmd/jiwa-cli`, `musicxml-playback` is governed by **eight irreducible domain truths** across three pure mathematical projections:

```text
Import  : RawBytes                                -> (Score_valid x SortedWarnings) | DomainError
Export  : Score_valid                             -> PartwiseXMLBytes               | DomainError
Compile : Score_valid x Revision x CompileOptions -> Plan_valid                     | DomainError
```

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time (`INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`):**
   - Every note duration, tuplet scaling, grace steal slice, and beat offset uses exact reduced `measure.Fraction` or exact `*big.Rat`.
   - Zero `float32` or `float64` identifiers may appear in non-test files under `pkg/core/musicxml/`.
   - In `pkg/core/playback/`, floating-point fields remain strictly confined to the four allowlisted DTO structs in `purity_test.go` (`Plan`, `TimedEvent`, `PlayheadSpan`, `MeasureSpan`); every new internal struct (`voiceGracePlan`, `graceSlice`, `graceRunScheduler`) carries zero float fields.
2. **Stdlib-Only Determinism & Ontology Isolation (`INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`):**
   - Both packages import Go 1.27 standard library plus ontology-permitted `measure`, `note`, and `score` only.
   - Repeated calls with identical inputs yield byte-identical JSON, XML, sorted warnings, and playback plans across native CLI and WASM builds.
3. **Zero-Warning Typed Grace & Tuplet Decoding + Direction Deferral:**
   - `<grace>`, `<type>`, `<dot>`, `<time-modification>`, and `<notations><tuplet>` are decoded by typed XML structs placed ahead of `Other []xmlAnyItem`, eliminating all 245 remaining event-level corpus warnings (`89` grace + `156` tuplet) without silencing unrelated Slice 5–7 tags (such as `<repeat>` or `<ending>`).
   - `buildStaffVoiceMap` includes `<grace/>` notes (skipping only non-grace notes with `Duration <= 0`) so voices opening with a grace note are never dropped (`F-05N1`).
   - Grace notes never advance `st.cursor`, never call `st.spans.attachToPitchedNote` (preventing zero-length hairpins and keeping preceding dynamics anchored on the following metric note at the same beat, as in `haydn-op74no1-mvt3` m3/m32/m49), and omit lyrics, fermata, and tuplet metadata (`M-01`).
   - Grace notes missing `<type>` default `DisplayDuration` to `1/8` (`F-06N1`). Secondary `<chord/>` notes on a grace note defensively merge onto the preceding grace event.
4. **Exact Rational Tuplet Derivation, Contiguity & Pinning:**
   - Whenever a non-grace `<note>` carries a valid `<time-modification>` (`ActualNotes >= 2`, `NormalNotes >= 1`) and a valid `<type>`, its duration is derived strictly as `writtenTypeDur * dotMult * NormalNotes / ActualNotes` (recovering exact `1/12`, `1/24`, `3/88`, `3/104` across all 180 quantized Weber notes; kills `M-12`). If `<type>` is missing (`F-06N3`), it falls back cleanly to raw `xn.Duration / (4 * divisions)` with `Tuplet == nil`.
   - Nested `<tuplet number="2">` tags (`number > 1`) are ignored cleanly without warnings or corrupting the outer `number <= 1` group (`F-06N2`).
   - `tupletGroupTracker` assigns deterministic contiguous `GroupID`s per `(staffIdx, voiceSlot)` on explicit `<tuplet type="start"/>` or implicit contiguous ratio runs, closing on `<tuplet type="stop"/>`, any non-tuplet metric event, or any intervening grace note (such as Weber P1 m86) so `Measure.Validate` group contiguity holds unconditionally.
   - `finalizeImportedMeasure` pins:
     - Grace notes (`pn.ev.Grace != nil`) whenever `pn.offset.Cmp(cap) <= 0` (retaining trailing *Nachschlag* at `offset == cap`, such as Weber m48/m84/m107/m237).
     - Metric events whenever `(pn.ev.IsPitched() || pn.ev.Fermata != nil || pn.ev.Tuplet != nil) && pn.offset.Cmp(cap) < 0` (retaining tuplet rests such as Weber m81/m83).
     - If bar-end truncation shortens a pinned event's `Duration`, clear `evCopy.Tuplet = nil` on the truncated copy so `Event.Validate()` never rejects a trimmed bar.
5. **Chronological Grace-Anchored Slurs & Strict Grace-Tie Ban:**
   - `spanReconciler` orders timeline slots by strict total order `slotBefore(a, b)` comparing `(onsetBeat, measureIdx, eventIdx)`.
   - `acceptSlur` validates `slotBefore(start, end)`, preserving all 30 grace-anchored slurs across Haydn and Weber (`grace->main`, `grace->grace`, `main->grace`) with zero unclosed-span warnings.
   - `recordVoicePendingSpans` ignores ties on grace events, and `acceptTie` explicitly rejects any `SpanTie` where `start.event.Grace != nil || end.event.Grace != nil`.
6. **Lossless MusicXML Export & Overflow-Safe `divisions`:**
   - Exported grace notes emit `<grace slash="yes"/>` (acciaccatura) or `<grace/>` (appoggiatura), **omit `<duration>`** (forbidden by MusicXML schema; kills `M-13`), and write `<type>`/`<dot/>` from `DisplayDuration` (supporting `"whole"` through `"64th"`).
   - Exported tuplet events (notes, chords, and rests) emit exact `<duration>`, write `<type>`/`<dot/>` from `WrittenDuration`, emit `<time-modification>`, and emit `<tuplet type="start" number="1" .../>` / `<tuplet type="stop" number="1"/>` at group boundaries (on `i == 0` for chords and directly on rests), preserving explicit `bracket` and `show-number` overrides.
   - `computeExportDivisions` skips `ev.Grace != nil || ev.Duration.IsZero()` and guards `lcm64` against `int64` overflow by capping pathological coprime LCMs at `maxExportDivisions = 1_000_000` (keeping Weber's exact `3432` intact while preventing negative/zero overflow on synthetic scores; `F-06N4`, kills `M-14`).
7. **Written Beat-Grid Invariance & Gapless Metric-Only `PlayheadSpans`:**
   - `TotalDurationBeat`, `MeasureSpans`, `TotalDurationSec`, and per-staff `PlayheadSpans` remain strictly metric and gapless across `[0, TotalDurationSec]`.
   - Zero-metric grace events (`ev.Grace != nil`) NEVER emit `PlayheadSpan` rows, guaranteeing `planValidation.ts`'s strict gapless per-staff cover passes on all scores (`F-07D`, `F-11B`, kills `M-17`).
8. **Deterministic Exact-Rational Grace Time-Stealing & Zero-Drift Tuplets:**
   - Every grace run of `k` consecutive grace events at metric beat `pos` steals an exact positive rational slice `S` without shifting the written beat grid or producing negative timestamps:
     - **Leading acciaccatura before pitched host `H` (written `D = H.Duration`):** `S = min(k * 1/32, D / 4)` across `[pos, pos + S)`; host shifts start to `pos + S`.
     - **Leading appoggiatura before pitched host `H` (written `D = H.Duration`):** `S = D / 3` when `H`'s base duration is dotted, else `S = D / 2`, divided equally across `k` grace notes in `[pos, pos + S)`; host shifts start to `pos + S`.
     - **Trailing *Nachschlag* (no following pitched metric event in voice/measure):** steals `S = min(k * 1/32, D_prev / 4)` from the tail of the immediately preceding pitched event `prev` (`[prevEnd - S, prevEnd)`), pre-trimming `prev` before ornament subdivision (Weber m48/m84/m107) or trimming an already-emitted tie chain via `trimEmittedTail` (Weber m237). When no preceding pitched note exists (`F-07N2`), steals `min(k * 1/32, R_next / 4)` forward into a following rest (or `min(k * 1/32, R_prev / 4)` backward into a preceding rest), clamped to `[0, TotalDurationBeat]`.
   - When host `H` is the head of a tie chain (`totalDur = H.Duration + ...`), `S` is derived solely from `H.Duration` (not `totalDur`), trimming only the leading segment's start (`F-07N3`).
   - Tuplet events flow directly through exact `measure.Fraction` beat accumulation and `fermataTimeline.beatToSecRat` (`*big.Rat`), guaranteeing `|eventEnd - TotalDurationSec| <= 1e-6` even across 100 consecutive `13:12` groups (`F-08N1`, kills `M-18`).
   - Final `Plan.Events` sort globally by `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)` so `StartSec` is monotonically non-decreasing (`F-07D`, kills `M-17`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Both `pkg/core/musicxml` and `pkg/core/playback` are pure stateless transformations (`RawBytes -> Score`, `Score -> XMLBytes`, `Score -> Plan`) with zero persistent session state or multi-stage approval lifecycles. This matches `state_diagram_needed: false` in `01`, `02b`, and `04a`, so no Excalidraw state diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

Because `import_measure.go` already sits at `495` LOC and `export.go` sits at `408` LOC, grace/tuplet MusicXML decoding, group tracking, and XML writers live in a dedicated cohesive file **`pkg/core/musicxml/grace_tuplet.go`**, and playback grace scheduling lives in **`pkg/core/playback/grace.go`**, keeping every non-test Go file well under the `500`-LOC `coding-ontology/v1` ceiling.

### 2.1 File Layout & Responsibilities

| File | Responsibility | Allowed Imports |
| :--- | :--- | :--- |
| `pkg/core/musicxml/grace_tuplet.go` *(new)* | Written-type duration parser/formatter (`whole`..`64th`), `graceDecoder`, `tupletGroupTracker`, `tupletExportBounds`, grace/tuplet XML writers, overflow-safe `safeLCM64`/`safeDurationUnits` | stdlib (`bytes`, `fmt`, `math/big`, `strings`), `measure`, `note` |
| `pkg/core/musicxml/import_types.go` *(updated)* | `xmlGrace`, `xmlTimeModification`, `xmlTuplet`; fields `Grace`, `Type`, `Dots`, `TimeMod` on `xmlNote` and `Tuplets` ahead of `Other` on `xmlNotations` | stdlib, `score` |
| `pkg/core/musicxml/voice_map.go` *(updated)* | Include `<grace/>` notes in `buildStaffVoiceMap`; add `mergeGraceChordTone` guard on `pendingNote` | stdlib, `measure`, `note`, `score` |
| `pkg/core/musicxml/import_measure.go` *(updated)* | Route `<grace/>` via `handleImportedGraceNote`; derive exact tuplet durations & track groups via `tupletGroupTracker`; pin trailing graces (`offset <= cap`) and tuplet rests; skip ties on grace notes (`<= 500` LOC) | stdlib, `measure`, `note`, `score` |
| `pkg/core/musicxml/reconcile.go` *(updated)* | Add `slotBefore(a, b)` for `acceptSlur`; reject grace endpoints in `acceptTie` | stdlib, `measure`, `note`, `score` |
| `pkg/core/musicxml/export.go` *(updated)* | Delegate grace note export, tuplet written-type/`<time-modification>`/`<tuplet>` export, and overflow-safe `computeExportDivisions` to `grace_tuplet.go` (`<= 500` LOC) | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/grace.go` *(new)* | `graceRunScheduler`, `voiceGracePlan`, `graceSlice`, `isDottedBaseDuration`, `trimEmittedTail` (100% exact `measure.Fraction`, zero float fields) | stdlib, `measure`, `note` |
| `pkg/core/playback/playback.go` *(updated)* | Pre-compute `voiceGracePlan` per measure voice, skip `PlayheadSpan` on grace events, emit grace slices and shifted/trimmed host notes, apply `trimEmittedTail` for tied continuations (`<= 500` LOC) | stdlib, `measure`, `note`, `score` |

*(Unchanged pure files: `codec.go`, `import.go`, `expressions.go`, `mxl.go`, `encoding.go`, `fermata.go`, `expression.go`, `ornament.go`, and `tie_graph.go` require zero or minimal structural change; `import.go` only initializes `tupletTracker: newTupletGroupTracker(staffCount)` on `measureParseState`.)*

### 2.2 Pure Domain Logic Details

#### A. MusicXML Written-Type Duration & Grace Decoding (`pkg/core/musicxml/grace_tuplet.go`, `import_types.go`)

1. **Typed XML wire structs (`import_types.go`):**
   ```go
   type xmlGrace struct {
       Slash string `xml:"slash,attr"`
   }

   type xmlTimeModification struct {
       ActualNotes int    `xml:"actual-notes"`
       NormalNotes int    `xml:"normal-notes"`
       NormalType  string `xml:"normal-type"`
   }

   type xmlTuplet struct {
       Type       string `xml:"type,attr"`
       Number     int    `xml:"number,attr"`
       Bracket    string `xml:"bracket,attr"`
       ShowNumber string `xml:"show-number,attr"`
   }
   ```
   - `xmlNote` adds `Grace *xmlGrace`, `Type string`, `Dots []struct{}`, `TimeMod *xmlTimeModification`.
   - `xmlNotations` adds `Tuplets []xmlTuplet` **before** `Other []xmlAnyItem`.
2. **Written duration table (`parseXMLNoteTypeDuration(typeStr string, dotCount int)`):**
   - Base map: `"whole" -> 1/1`, `"half" -> 1/2`, `"quarter" -> 1/4`, `"eighth" -> 1/8`, `"16th" -> 1/16`, `"32nd" -> 1/32`, `"64th" -> 1/64`.
   - Dot multipliers: `0 -> 1/1`, `1 -> 3/2`, `2 -> 7/4` (cap dots at `<= 2`, or `<= 1` for grace `DisplayDuration` matching Wave 1 `Event.Validate()`).
   - Export helper `xmlDurationTypeWith64(f measure.Fraction)` extends `DecomposeWestern()` with `1/64` (`"64th"`, `0` dots) and `3/128` (`"64th"`, `1` dot) so 64th grace notes round-trip losslessly.
3. **Grace-note import (`handleImportedGraceNote`):**
   - Ignore `<grace/>` on rests (`xn.Rest != nil || xn.Pitch == nil`); emit zero `WarnUnsupportedElement:grace`.
   - Resolve `sIdx`, `vSlot` via `st.voiceMap` (which now includes grace voices).
   - Decode `GraceKind`: `strings.EqualFold(strings.TrimSpace(xn.Grace.Slash), "yes") -> note.GraceAcciaccatura`, else `note.GraceAppoggiatura`.
   - Decode `DisplayDuration` via `parseXMLNoteTypeDuration(xn.Type, min(len(xn.Dots), 1))`; if missing/invalid or `> 1/4`, default to `measure.MustFraction(1, 8)` (`F-06N1`).
   - If `xn.Chord != nil`: merge onto `st.voicesByStaff[sIdx][vSlot][idx]` ONLY when `idx >= 0` and that event has `Grace != nil` (stripping lyrics and fermata).
   - Otherwise construct pitched `note.Event{EventID: evID, Kind: note.KindNote, Duration: {0, 1}, Pitch: &p, Grace: &note.GraceMeta{Kind: kind, DisplayDuration: dispDur}}`, attach articulations/ornaments only (never lyrics/fermata/tuplet), extract slur starts/stops (`tStart=false, tStop=false`), call `st.tupletTracker.onGrace(sIdx, vSlot)`, and append at `st.cursor` **without advancing `st.cursor` and without calling `st.spans.attachToPitchedNote`**.

#### B. Exact Rational Tuplet Duration & `tupletGroupTracker` (`pkg/core/musicxml/grace_tuplet.go`)

1. **Exact duration resolution (`resolveImportedDuration(xn xmlNote, divisions int64)`):**
   - When `xn.TimeMod != nil && xn.TimeMod.ActualNotes >= 2 && xn.TimeMod.NormalNotes >= 1`:
     - If `writtenDur, ok := parseXMLNoteTypeDuration(xn.Type, len(xn.Dots)); ok`:
       - Compute `scale, _ := measure.NewFraction(int64(xn.TimeMod.NormalNotes), int64(xn.TimeMod.ActualNotes))`
       - Compute `dur, _ := writtenDur.Mul(scale)` -> returns `(dur, writtenDur, true, true)`.
     - Else (`<type>` absent, `F-06N3`): fall back to raw `measure.NewFraction(xn.Duration, 4*divisions)` with `hasTimeMod = false`.
   - Otherwise compute raw `measure.NewFraction(xn.Duration, 4*divisions)` with `hasTimeMod = false`.
2. **Contiguous group tracking (`tupletGroupTracker`):**
   - Per `(staffIdx, voiceSlot)` stores `open *activeTupletGroup` and monotonic `seq int`.
   - Inspect `xn.Notations[*].Tuplets`, skipping any entry with `Number > 1` (`F-06N2`). Extract `hasStart`, `hasStop`, optional `bracket *bool` (`"yes" -> true`, `"no" -> false`), and optional `showNumber note.TupletShowNumber` (`"actual"`, `"both"`, `"none"`).
   - `assign(sIdx, vSlot, mIdx int, tm *xmlTimeModification, writtenDur measure.Fraction, nots []xmlNotations) *note.TupletMeta`:
     - If `hasStart` OR `open == nil` OR `open.actual != tm.ActualNotes` OR `open.normal != tm.NormalNotes`: open a fresh group `tup_m{mIdx+1}_s{sIdx+1}_v{vSlot+1}_{seq}`.
     - Build `&note.TupletMeta{GroupID, ActualNotes, NormalNotes, WrittenDuration, Bracket, ShowNumber}`.
     - If `hasStop`: clear `open = nil` after assigning.
   - `onNonTuplet(sIdx, vSlot int)` and `onGrace(sIdx, vSlot int)` both clear `open = nil` so no non-tuplet event or intervening grace note (e.g. Weber P1 m86) can ever split a `GroupID` across non-contiguous indices.
3. **Pinning & bar-trim guard (`finalizeImportedMeasure`):**
   - Grace event: pin when `pn.ev.Grace != nil && pn.offset.Cmp(cap) <= 0`.
   - Metric event: pin when `(pn.ev.IsPitched() || pn.ev.Fermata != nil || pn.ev.Tuplet != nil) && pn.offset.Cmp(cap) < 0`.
   - If `end.Cmp(cap) > 0`: shorten `evCopy.Duration = rem` and set `evCopy.Tuplet = nil` so `Event.Validate()` stays satisfied.

#### C. Chronological Grace-Slur Reconciliation (`pkg/core/musicxml/reconcile.go`)

```go
func slotBefore(a, b importTimelineSlot) bool {
	if cmp := a.onsetBeat.Cmp(b.onsetBeat); cmp != 0 {
		return cmp < 0
	}
	if a.measureIdx != b.measureIdx {
		return a.measureIdx < b.measureIdx
	}
	return a.eventIdx < b.eventIdx
}
```

- `acceptSlur`: replace `start.onsetBeat.Cmp(end.onsetBeat) >= 0` with `!slotBefore(start, end)`.
- `acceptTie`: add guard `if start.event.Grace != nil || end.event.Grace != nil` -> warn and reject.
- `recordVoicePendingSpans`: guard tie loop with `if pn.ev.Grace == nil` while still running slur stop/start matching for grace notes.

#### D. Lossless MusicXML Export & Overflow-Safe `divisions` (`pkg/core/musicxml/export.go`, `grace_tuplet.go`)

1. **Per-voice boundary map (`computeTupletExportBounds(events []note.Event) []tupletBoundary`):**
   - Single linear pass over `v.Events` marks `isStart = true` when `ev.Tuplet != nil` and previous event does not share `ev.Tuplet.GroupID`, and `isStop = true` when next event does not share `ev.Tuplet.GroupID`.
2. **Grace-note export (`writeGraceNoteXML`):**
   - Emits `<grace slash="yes"/>` or `<grace/>`, `<chord/>` (for `i > 0`), `<pitch>`, `<voice>`, `<type>`/`<dot/>` from `DisplayDuration`, optional `<staff>`, and `<notations>` (slurs + expressions on `i == 0` only). **Never emits `<duration>`, `<tie>`, or `<lyric>`.**
3. **Tuplet export (rests, notes, and chords):**
   - When `ev.Tuplet != nil`, `<type>`/`<dot/>` comes from `ev.Tuplet.WrittenDuration`, followed by `<time-modification><actual-notes>%d</actual-notes><normal-notes>%d</normal-notes></time-modification>` before `<staff>` and `<notations>`.
   - Inside `<notations>` (on rests or on `i == 0` of pitched events): emit `<tuplet type="start" number="1"` (+ optional `bracket="yes|no"` + optional `show-number="..."`) `/>` when `bounds.isStart`, and `<tuplet type="stop" number="1"/>` when `bounds.isStop`.
4. **Overflow-safe `computeExportDivisions` & `safeDurationUnits`:**
   - Skip `ev.Grace != nil || ev.Duration.IsZero() || ev.Duration.Den <= 0`.
   - Define `const maxExportDivisions int64 = 1_000_000`.
   - `safeLCM64(a, b, limit int64) (int64, bool)`: computes `q := a / gcd64(a, b)`; if `q > limit / b`, returns `(a, false)` without overflow; otherwise returns `(q * b, true)`.
   - `safeDurationUnits(d measure.Fraction, divisions int64) int64`: uses `*big.Int` when `d.Num * 4 * divisions` could overflow `int64`, rounding to nearest positive integer (`>= 1`) only when `divisions` was clamped on a pathological score; stays 100% exact whenever `divisions` divides `d.Den / gcd(d.Den, 4)` (e.g., Weber's exact `3432`).

#### E. Deterministic Grace-Note & Tuplet Playback (`pkg/core/playback/grace.go`, `playback.go`)

Define pure rational value types with **zero float fields**:

```go
type graceSlice struct {
	eventIdx int
	start    measure.Fraction
	duration measure.Fraction
}

type trailingTrim struct {
	prevEventID string
	cutoffBeat  measure.Fraction
}

// voiceGracePlan pre-computes exact rational steal intervals for every grace run
// inside a single measure's voice before TimedEvents or ornaments are emitted.
type voiceGracePlan struct {
	hostStartShift map[int]measure.Fraction // leading grace shift applied to host v.Events[idx]
	hostEndTrim    map[int]measure.Fraction // trailing grace trim applied to local prev v.Events[idx]
	slicesByRun    map[int][]graceSlice     // keyed by runStart index in v.Events
	tiedTailTrims  map[int]trailingTrim     // keyed by runStart when prev is a tied continuation
}
```

1. **Pre-scanning a voice (`graceRunScheduler.planVoice(events []note.Event, barStart, totalBeat measure.Fraction, tg tieGraph) voiceGracePlan`):**
   - Walk `v.Events` tracking metric offset `pos := barStart` and the latest preceding metric event (`lastPitchedIdx`, `lastPitchedEnd`, `lastRestDur`, `lastRestEnd`).
   - Whenever `events[i].Grace != nil`, gather the contiguous grace run `[runStart, runEnd)` of length `k = runEnd - runStart`:
     - **Case 1 — Leading grace run (`runEnd < len(events) && events[runEnd].IsPitched()`):**
       - Host `H := events[runEnd]`, base written duration `D := H.Duration`.
       - Compute total steal `S`:
         - If `events[runStart].Grace.Kind == note.GraceAppoggiatura`:
           - If `isDottedBaseDuration(H)` (`DecomposeWestern` on `H.Tuplet.WrittenDuration` when present else `H.Duration` yields `dots > 0`): `S = D / 3`.
           - Else: `S = D / 2`.
         - Else (`GraceAcciaccatura`): `S = min(k * 1/32, D / 4)`.
       - Divide `S` equally across the `k` grace events (`step = S / k`, final slice absorbs any remainder so exact sum `== S`) over `[pos, pos + S)`.
       - Record `hostStartShift[runEnd] = S`.
     - **Case 2 — Trailing *Nachschlag* (no following pitched metric event in voice/measure):**
       - Subcase 2a (`lastPitchedIdx >= 0`):
         - `prevEv := events[lastPitchedIdx]`, `S = min(k * 1/32, prevEv.Duration / 4)`.
         - `graceStart := lastPitchedEnd - S` (clamped `>= 0/1`).
         - Schedule the `k` grace slices across `[graceStart, lastPitchedEnd)`.
         - If all pitches of `prevEv` are non-continuations (emitted locally in this measure), record `hostEndTrim[lastPitchedIdx] = S` so `prevEv`'s sounding end is capped at `lastPitchedEnd - S` *before* `ornRealizer.subdivide` runs (Weber m48/m84/m107).
         - Always also record `tiedTailTrims[runStart] = trailingTrim{prevEventID: prevEv.EventID, cutoffBeat: graceStart}` when any pitch of `prevEv` is a tie continuation (Weber m237), triggering `trimEmittedTail` after the loop.
       - Subcase 2b (`lastPitchedIdx < 0`, e.g. `F-07N2` — leading/trailing grace with only rests):
         - If `runEnd < len(events)` and `events[runEnd].IsRest()` (`R = events[runEnd].Duration`): steal `S = min(k * 1/32, R / 4)` forward across `[pos, pos + S)`.
         - Else if `lastRestDur.IsPositive()`: steal `S = min(k * 1/32, lastRestDur / 4)` backward across `[lastRestEnd - S, lastRestEnd)`.
2. **Event emission in `compilePlan`:**
   - When `ev.Grace != nil`: **do NOT emit a `PlayheadSpan`**; if `idx` starts a grace run, emit `TimedEvent`s for each `graceSlice` (for every pitch in `gEv.AllPitches()`, applying `resolveVelocityAt` + `resolveArticulationProfile(gEv, gEv).velocityDelta()` + optional humanization) mapped through `ft.beatToSec`, and invoke `trimEmittedTail` if `tiedTailTrims[idx]` exists.
   - When `ev.Grace == nil`: emit the 1:1 written metric `PlayheadSpan` as today. For pitched events:
     - Let `startShift := gp.hostStartShift[idx]` and `endTrim := gp.hostEndTrim[idx]`.
     - `noteStart := pos + startShift`; `remTotalDur := totalDur - startShift`.
     - Compute `soundingDur := remTotalDur * prof.gateFactor()`.
     - If `endTrim.IsPositive()` (trailing *Nachschlag* after this local note), cap `noteStart + soundingDur` at `endBeat - endTrim` (reducing `soundingDur` cleanly while keeping `soundingDur > 0`).
     - Pass `noteStart` and `soundingDur` into `ornRealizer.subdivide` or direct `TimedEvent` emission, mapping exact rational beats through `ft.beatToSec`.
3. **Tied-continuation tail trimmer (`trimEmittedTail`):**
   - Scans `timedEvents` for entries belonging to `prevEventID` (either `te.EventID == prevEventID` or `len(te.TiedEventIDs) > 0 && te.TiedEventIDs[len(te.TiedEventIDs)-1] == prevEventID`).
   - If `te.StartBeat >= cutoffBeat`: drop that trailing slice (e.g., final trill slices of a tied-start ornament).
   - Else if `te.StartBeat + te.DurationBeat > cutoffBeat`: shrink `te.DurationBeat = cutoffBeat - te.StartBeat` and recompute `te.DurationSec = beatToSec(cutoffBeat) - te.StartSec`.
4. **Tuplets & global ordering:**
   - Tuplet events advance `pos` by their exact reduced `ev.Duration` (`1/12`, `1/24`, `3/88`, `3/104`) and map through `fermataTimeline.beatToSecRat` (`*big.Rat`) with zero cumulative drift.
   - Existing global `sort.Slice` on `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)` guarantees monotonically non-decreasing `StartSec`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

| Adapter / Layer | Owned By | Boundary Behavior |
| :--- | :--- | :--- |
| **`cmd/jiwa-cli`** | `musicxml-playback` | Thin CLI runner (`main.go` unchanged); `mxl_corpus_test.go` exercises all 16 corpus scores across `import-xml -> validate -> compile-playback -> export-xml -> re-import` |
| **Go `encoding/xml` & `archive/zip`** | Stdlib in `pkg/core/musicxml` | Encapsulated in `import*.go`, `grace_tuplet.go`, `expressions.go`, `export.go`, and `mxl.go`; callers depend strictly on `XMLCodec` |
| **WASM & Web Audio Consumers** | `web-editor-rhythm` (Wave 3) | Outside `musicxml-playback` write scope; consume `MusicXMLCodec` and `DefaultPlaybackCompiler` verbatim via `cmd/jiwa-wasm` and `planValidation.ts` |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: Max 4 Methods)

Both consumer-owned ports stay **100% backward-compatible** with zero method additions:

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

`musicxml-playback` depends strictly on these frozen symbols from `04a-trd-i-c4.md` Section 5.1 (never assuming uncontracted helpers):

| Package | Consumed Symbols | Usage in `musicxml-playback` |
| :--- | :--- | :--- |
| **`pkg/core/note`** | `GraceKind`, `GraceAcciaccatura`, `GraceAppoggiatura`, `GraceMeta` (`Kind`, `DisplayDuration`) | Grace import decoding, export serialization, and playback stealing |
| **`pkg/core/note`** | `TupletShowNumber`, `TupletShowActual`, `TupletShowBoth`, `TupletShowNone`, `TupletMeta` (`GroupID`, `ActualNotes`, `NormalNotes`, `WrittenDuration`, `Bracket`, `ShowNumber`) | Tuplet import grouping, export `<time-modification>`/`<tuplet>`, dotted-base check |
| **`pkg/core/note`** | `Event.Grace`, `Event.Tuplet`, `Event.Clone()`, `Voice.NormalizeGaps` (stable, `offset <= cap` trailing grace support, tuplet-rest pinning) | Measure import normalization and event construction |
| **`pkg/core/score`** | `Score.Validate` (grace-slur chronological ordering, grace-tie ban, tuplet group contiguity), `Score.EffectiveCapacity`, `Score.ActiveTempo`, `Score.ActiveKeySignature` | Post-import validation and playback compilation |

*(Note: check grace status via `ev.Grace != nil` directly rather than assuming optional convenience methods.)*

### 4.3 Output Wire Schemas (Backward Compatible)

- **`ImportResult` JSON:** Unchanged envelope (`ok`, `score`, `warnings`); `grace` and `tuplet` fields serialize via Wave 1 `omitempty` tags so non-grace/non-tuplet events remain byte-identical.
- **`playback.Plan` JSON:** Unchanged schema; `TimedEvent`s guarantee `StartSec >= 0`, `DurationSec > 0`, `EndSec <= TotalDurationSec`, monotonically non-decreasing `StartSec`, and velocities in `[1..127]`; `MeasureSpans` and metric-only `PlayheadSpans` guarantee a strict gapless cover over `[0, TotalDurationSec]` compatible with `web/src/playback/core/planValidation.ts`.

---

## 5. 12-Factor App / Agent Compliance

| Factor | `musicxml-playback` Enforcement |
| :--- | :--- |
| **I & II. Codebase & Dependencies** | Single monorepo; zero third-party Go dependencies (`go.mod` unchanged); stdlib-only `musicxml` and `playback` |
| **III. Config** | Pure parameters (`CompileOptions{Humanize}`) and frozen rational constants (`1/32`, `1/4`, `1/3`, `1/2`, `maxExportDivisions`); zero env vars or mutable globals |
| **VI. Stateless Processes** | `MusicXMLCodec` and `DefaultPlaybackCompiler` hold zero cross-call state; deterministic under `go test -race -count=1 ./...` |
| **IX. Disposability** | Bounded pure in-memory transforms (`maxExportDivisions` LCM clamp, trill cap 32, `mxlBounds` intact); zero goroutines or open handles |
| **X. Dev/Prod Parity** | Identical Go packages compile into native `cmd/jiwa-cli` and Wave 3 browser `cmd/jiwa-wasm` |
| **XI. Structured Logs & Diagnostics** | Zero stdout/stderr inside `pkg/core/**`; deterministic sorted `Warning` records and typed `score.DomainError` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new domain type owns explicit cohesive behavior (zero anemic `0`-method domain structs; unexported `encoding/xml` wire tags remain internal to XML decoding):

- **Behavioral State Machine / Tracker (`tupletGroupTracker` in `pkg/core/musicxml/grace_tuplet.go`):**
  - *Pull Precondition:* MusicXML `<time-modification>` and `<notations><tuplet type="start|stop" number="1"/>` arrive sequentially across interleaved staves, voices, tuplet rests, nested `number > 1` tags, and mid-tuplet grace notes (Weber m86), yet must produce contiguous `GroupID` runs per `(staffIdx, voiceSlot)`. `tupletGroupTracker` encapsulates `assign`, `onGrace`, and `onNonTuplet` behind one cohesive state tracker.
- **Value Object (`tupletBoundaryMap` / `graceDecoder` in `pkg/core/musicxml/grace_tuplet.go`):**
  - *Pull Precondition:* Export boundary detection (`isStart`/`isStop` per `GroupID` run) and grace/tuplet XML formatting obey strict MusicXML 4.0 element ordering (no `<duration>` on grace notes, `WrittenDuration` `<type>` before `<time-modification>` before `<notations>`). Encapsulating `boundsFor(idx)` and `writeNoteTupletXML` / `writeGraceNoteXML` eliminates branching soup inside `export.go`.
- **Strategy & Plan Value Object (`graceRunScheduler` & `voiceGracePlan` in `pkg/core/playback/grace.go`):**
  - *Pull Precondition:* Three distinct grace-stealing policies (leading acciaccatura, leading appoggiatura with dotted vs undotted host, and trailing *Nachschlag* interacting with trills, tie continuations, and rest-only fallback) must compute exact rational schedules *before* ornament subdivision while holding zero float fields. `graceRunScheduler.planVoice` produces an immutable `voiceGracePlan` queried via `hostShift`, `hostTrim`, `slicesFor`, and `tiedTrimFor`.
- **Specification / Validator (`spanReconciler` in `pkg/core/musicxml/reconcile.go`):**
  - *Pull Precondition:* Grace-anchored slurs occur at identical `onsetBeat` (`haydn` m1, `weber` m69/m82), while grace ties remain invalid. Extending `spanReconciler` with `slotBefore` chronological ordering and grace-tie rejection keeps MusicXML reconciliation 1:1 aligned with `score.SpanIntegritySpec`.
- **Behavioral Entity (`pendingNote` in `pkg/core/musicxml/voice_map.go`) & Facade Ports (`MusicXMLCodec`, `DefaultPlaybackCompiler`):**
  - *Pull Precondition:* `pendingNote` continues to own pitch/chord/tie/slur/expression merging, and `MusicXMLCodec` / `DefaultPlaybackCompiler` remain the narrow facades registered in `docs/ontology.cue`.

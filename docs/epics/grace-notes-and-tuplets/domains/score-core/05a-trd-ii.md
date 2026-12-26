# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: false` *(pure single-step reducer `(Score, Command) -> (Score, Patch) | DomainError` adding zero-metric grace events, grouped exact-rational tuplet metadata, and atomic grace/tuplet commands; zero new multi-stage lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `note` allows `["measure"]`, `score` allows `["measure", "note"]`, `lint` and `dsl` allow `["measure", "note", "score"]`; all four `pure: true` with `INV-RATIONAL-BEATS-*` and `INV-*-PURE`)  
> **Exclusive Write Scope:** `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. First-Principles Domain Invariants

Before referencing JSON codecs, compact rehearsal links, MusicXML parsers, playback compilers, Verovio MEI engraving, or Web UI shortcuts, `score-core` is governed by **eight irreducible domain truths** across a pure, copy-on-write state reducer:

$$\text{Apply}: \text{Score}_t \times \text{Command} \longrightarrow (\text{Score}_{t+1} \times \text{Patch} \times \text{AffectedMeasureIDs} \times \text{CreatedID}) \;\cup\; \text{DomainError}$$

$$\text{Undo/Redo}: \text{Patch.ApplyReverse}(\text{Score}_{t+1}) \equiv \text{Score}_t \quad\land\quad \text{Patch.ApplyForward}(\text{Score}_t) \equiv \text{Score}_{t+1}$$

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time ($\mathbb{Q}$, Zero Floats — `INV-RATIONAL-BEATS-{NOTE,SCORE,LINT,DSL}`):**
   - Every event duration, tuplet written duration, scaled tuplet duration, measure capacity, overlap predicate (`cur < exclEnd && exclStart < evEnd`), and bar-shrinking capacity filter uses canonical reduced `measure.Fraction`. Zero `float32` or `float64` identifiers may appear in any non-test file under `pkg/core/{note,score,lint,dsl}/`.
2. **First-Class Zero-Metric Grace Events (Uniform Single, Multi-Note & Trailing *Nachschlag* Representation):**
   - A grace event is a first-class `note.Event` carrying `Grace != nil` (`GraceAcciaccatura` = `"acciaccatura"` slashed, `GraceAppoggiatura` = `"appoggiatura"` unslashed) and a valid positive dyadic/single-dotted written `DisplayDuration` (`1/4`..`1/64` or single-dotted `3/8`..`3/128`).
   - Every valid grace event MUST satisfy:
     - `Duration == 0/1` (zero metric bar-capacity contribution; `F-01N1`, kills `M-01`),
     - `IsPitched() == true` (`KindNote` or `KindChord`; never `KindRest`; `F-01N2`, kills `M-01`),
     - `len(Lyrics) == 0`, `Fermata == nil`, and `Tuplet == nil` (`F-01N2`, kills `M-01`).
   - Non-grace events (`Grace == nil`) retain strict positive duration (`Duration.IsPositive() == true`).
3. **Exact Grouped Rational Tuplet Identity (No Lossy Ratio Reduction, Allowed on Rests):**
   - `Tuplet *TupletMeta` is permitted on `KindNote`, `KindChord`, and `KindRest` (strictly forbidden when `Grace != nil`), carrying non-empty `GroupID`, `ActualNotes >= 2`, `NormalNotes >= 1`, valid Western dyadic/dotted `WrittenDuration` (`1/1`..`1/64`, single-dotted `3/2`..`3/128`, double-dotted `7/4`..`7/128`), optional `Bracket *bool`, and optional `ShowNumber` in `{"", "actual", "both", "none"}` (`F-01B`, `F-01N5`).
   - Exact rational duration identity MUST hold on every tuplet event:
     $$\text{Duration} \equiv \text{WrittenDuration} \times \frac{\text{NormalNotes}}{\text{ActualNotes}}$$
     rejecting unscaled or quantized fractions such as `341/4096` (`F-01N4`, kills `M-02`) while preserving non-coprime (`9:6`) and stretched (`11:12`, `13:12`) ratios literally without reduction (`F-01B`).
   - **Measure-Level Group Contiguity (Grace-Transparent):** Within any `note.Voice`, all events sharing a `GroupID` MUST have identical `(ActualNotes, NormalNotes)` and form one contiguous run across metric events (`F-01N6`, kills `M-03`). Zero-metric grace events (`ev.IsGrace()`) occurring inside a tuplet (e.g., `weber-concertino-clarinet` P1 m86 beat 4, or inserting a grace note before an inner triplet note) are transparent to `GroupID` contiguity, whereas any non-grace event outside that `GroupID` closes the run. Nested tuplets are out of scope and structurally unrepresentable.
4. **Stable Normalization, Trailing *Nachschlag* Retention & Tuplet-Rest Pinning:**
   - `Voice.NormalizeGaps` uses `sort.SliceStable` ordering pinned spans by `Offset` ascending and placing zero-metric grace spans ahead of non-grace spans at identical `Offset` while preserving relative order across consecutive grace runs (`F-02A`, kills `M-05`).
   - Trailing end-of-measure *Nachschlag* grace notes sitting at `Offset == capacity` (`end == capacity + 0/1 == capacity`) are valid in `NormalizeGaps`, `HasNotesPast(capacity) == false`, and `Score.Validate() == nil` (`F-02B`, kills `M-06`). Grace notes strictly past `limit` (`Offset > limit`) still return `true` from `Voice.HasNotesPast(limit)` (`F-02N1`).
   - During bar shrinkage (`SetTimeSignatureCommand`, `SetPickupDurationCommand`), metric overflow checks ignore zero-metric grace notes (`HasMetricNotesPast`), and `collectSurvivingWithinCapacity` clips trailing grace notes with `Offset > newCap` cleanly so `Score.Validate() == nil` (`F-02N2`).
   - Tuplet-bearing rests (`ev.Tuplet != nil`) are pinned alongside pitched events and fermata rests in `collectSurvivingNotes` so `NormalizeGaps` never erases tuplet rests (`F-02N4`).
5. **Chronological Total Order for Grace-Anchored Slurs & Tie Ban:**
   - Every timeline slot carries `(onsetBeat, measureIdx, eventIdx)` with strict total order `slotBefore(a, b)`: compare `onsetBeat` first, then `measureIdx`, then `eventIdx`.
   - `SpanSlur` validates and reconciles via `slotBefore(startSlot, endSlot)`, admitting all three corpus grace-slur shapes (grace-to-main at equal beat, grace-to-grace at equal beat, main-to-trailing-grace, and cross-bar trailing-grace-to-next-main) while rejecting reversed or self slurs (`F-02C`, kills `M-07`).
   - `SpanTie` strictly rejects any grace-note start or end event inside `Span.ResolveTieMIDI` across `SpanIntegritySpec`, `reconcileSpans`, `TiedIncomingMIDIs`, and `lint` (`F-02N3`, kills `M-07`).
6. **Non-Interference Across Choral Voicing, Linting & Lyric Strip DSL:**
   - Zero-metric grace events are ornamental and carry no metric duration or lyrics; `applyVoicingTransform`, `lint.ChoralLinter.Analyze`, and `dsl` `parseLyricStrip` MUST skip `ev.IsGrace()` so grace notes never distort SATB vertical slices, emit spurious parallel-5th/crossing diagnostics, or steal lyric syllables (`F-02D`).
7. **100% Backward-Compatible Serialization & Diff-Patch Completeness (`.jiwa.json` & `#s=1.` `jw1`):**
   - `Grace` and `Tuplet` carry `omitempty` JSON tags and stay `nil` when absent; `jw1` emits optional `G\t...` and `T\t...` lines **only** when present, guaranteeing legacy `.jiwa.json` fixtures and `#s=1.` rehearsal links decode and re-encode **byte-identically** (`F-01C`, `F-01D`, kills `M-04`).
   - `Event.Clone()` deep-copies `Grace` and `Tuplet` (including `Tuplet.Bracket *bool`), and `measureEqual` compares `ea.EqualGraceTuplet(eb)` so `BatchCommand` diff patches never drop grace or tuplet edits (`F-03C`, kills `M-09`).
8. **Stdlib-Only Purity & Protected-Path Law (`INV-CORE-PURE`, `docs/ontology.cue`):**
   - `pkg/core/{note,score,lint,dsl}` import Go 1.27 stdlib + ontology-permitted internal packages only; `TestStaticCorePurity` and `bizwf ontology check` stay green with zero edits to `docs/ontology.cue` or any frozen/forbidden path (`F-04A`, `F-04N1`, kills `M-10`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Grace notes and tuplets are stateless event-level attributes mutated via the existing single-step atomic copy-on-write reducer (`Validate -> Guard -> CoW -> reconcileSpans + Validate -> Patch`) with zero new multi-stage lifecycles or approval gates.

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core/{note,score,lint,dsl}`)

### 2.1 File Layout & LOC Discipline (`coding-ontology/v1` `<= 500` LOC)

| File | Action | Responsibility | Est. LOC |
| :--- | :---: | :--- | :---: |
| `pkg/core/note/grace_tuplet.go` | **New** | `GraceKind`, `GraceMeta`, `TupletShowNumber`, `TupletMeta`, `IsValidGraceDisplayDuration`, `IsValidWrittenDuration`, `NewGraceNote`, `Event` methods (`IsGrace`, `IsTuplet`, `ToggleGraceSlash`, `EqualGraceTuplet`, `validateGraceAndTuplet`) | ~235 |
| `pkg/core/note/event.go` | Modify | Add `Grace`, `Tuplet` (`omitempty`) on `Event`; invoke `e.validateGraceAndTuplet()` in `Validate()`; guard grace in `WithDuration`/`WithLyrics`; deep-copy `Grace`/`Tuplet` in `Clone()` | ~455 |
| `pkg/core/note/expression.go` | Modify | Reject `e.IsGrace() && f != nil` in `WithFermata` (flat guard clause) | ~302 |
| `pkg/core/note/voice.go` | Modify | Switch `NormalizeGaps` to `sort.SliceStable` (grace before non-grace at equal offset); add `HasMetricNotesPast`; skip grace in `LastNoteBefore` | ~208 |
| `pkg/core/score/id.go` | Modify | Add `PrefixTuplet = "tup"` constant for deterministic tuplet `GroupID` minting | ~100 |
| `pkg/core/score/part.go` | Modify | Add `validateVoiceTupletGroups(v)` inside `Measure.Validate` enforcing grace-transparent contiguous same-ratio `GroupID` runs | ~268 |
| `pkg/core/score/validate.go` | Modify | Add `slotBefore(a, b eventTimelineSlot) bool`; update `SpanSlur` check in `SpanIntegritySpec` to `!slotBefore(startSlot, endSlot)` | ~332 |
| `pkg/core/score/span.go` | Modify | Reject `startEv.IsGrace() || endEv.IsGrace()` in `ResolveTieMIDI`; update `SpanSlur` check in `reconcileSpans` to `!slotBefore(startSlot, endSlot)` (**0 net LOC added**) | `496` |
| `pkg/core/score/apply_event.go` | Modify | Pin `ev.Tuplet != nil` in `collectSurvivingNotes`; clip grace `Offset > cap` in `collectSurvivingWithinCapacity`; delegate grace/tuplet delete paths in `applyDeleteEvent` | ~478 |
| `pkg/core/score/apply_score.go` | Modify | Use `v.HasMetricNotesPast(newCap)` in `applySetTimeSignature` and `applySetPickupDuration` so trailing graces clip cleanly | ~340 |
| `pkg/core/score/apply_helpers.go` | Modify | Compare `ea.EqualGraceTuplet(eb)` in `measureEqual` | ~218 |
| `pkg/core/score/command_grace_tuplet.go` | **New** | `CmdInsertGraceNote`, `CmdToggleGraceSlash`, `CmdApplyTuplet`, `CmdRemoveTuplet` + 4 validated Command structs | ~145 |
| `pkg/core/score/apply_grace_tuplet.go` | **New** | `applyInsertGraceNote`, `applyToggleGraceSlash`, `applyApplyTuplet`, `applyRemoveTuplet`, `applyDeleteGraceEvent`, `applyDeleteTupletNote` | ~260 |
| `pkg/core/score/command.go` | Modify | Register 4 grace/tuplet command decoders in `commandDecoders` | ~444 |
| `pkg/core/score/command_v2.go` | Modify | Dispatch 4 grace/tuplet commands in `applyWithoutReconcile` | ~476 |
| `pkg/core/score/apply_voicing.go` | Modify | Skip `!ev.IsGrace()` in `applyVoicingTransform` vertical slice scan | ~331 |
| `pkg/core/score/jw1.go` | Modify | Call `encodeJW1GraceTuplet`, dispatch `case "G":` and `case "T":`, allow `0/1` chord decode before final `s.Validate()` | ~478 |
| `pkg/core/score/jw1_grace_tuplet.go` | **New** | Pure `encodeJW1GraceTuplet`, `parseJW1Grace`, `parseJW1Tuplet` helpers (keeps `jw1.go < 500` LOC) | ~125 |
| `pkg/core/lint/lint.go` | Modify | Skip `!ev.IsGrace()` in `ChoralLinter.Analyze` event scan | ~400 |
| `pkg/core/dsl/lyric.go` | Modify | Skip `!ev.IsGrace()` in `parseLyricStrip` target scan | ~219 |

Every modified and new file stays strictly `<= 500` LOC (`coding-ontology/v1` ceiling), and every function stays `<= 50` LOC with flat early-return guard clauses (`nesting <= 3`).

### 2.2 Detailed Core Algorithms & Edge Cases

#### A. Pure `note` Value Objects & Event Validation (`pkg/core/note/grace_tuplet.go`, `event.go`, `expression.go`)
- **Grace Duration & Written Duration Validators:**
  - `IsValidGraceDisplayDuration(f measure.Fraction) bool`: returns `true` iff `f.Validate() == nil && f.IsPositive()` and either `(f.Num == 1 && f.Den in {4, 8, 16, 32, 64})` or `(f.Num == 3 && f.Den in {8, 16, 32, 64, 128})`. Rejects `0/1`, `1/12`, `1/1`, `1/2`, `7/32` (`F-01A`, `F-01N3`).
  - `IsValidWrittenDuration(f measure.Fraction) bool`: returns `true` iff `f.Validate() == nil && f.IsPositive()` and either `(f.Num == 1 && f.Den in {1, 2, 4, 8, 16, 32, 64})`, `(f.Num == 3 && f.Den in {2, 4, 8, 16, 32, 64, 128})`, or `(f.Num == 7 && f.Den in {4, 8, 16, 32, 64, 128})`. Keeps `pkg/core/measure` completely untouched.
- **`(g GraceMeta) Validate() error`, `Clone() *GraceMeta`, `Equal(other *GraceMeta) bool`, `Toggled() GraceMeta`:**
  - `Validate()` enforces `g.Kind.IsValid()` and `IsValidGraceDisplayDuration(g.DisplayDuration)` (else `ErrInvalidEvent`).
  - `Toggled()` returns a copy with `GraceAcciaccatura <-> GraceAppoggiatura`.
- **`(t TupletMeta) Validate(eventDur measure.Fraction) error`, `Clone() *TupletMeta`, `Equal(other *TupletMeta) bool`, `SameRatio(other *TupletMeta) bool`:**
  - Enforces `t.GroupID != ""`, `t.ActualNotes >= 2`, `t.NormalNotes >= 1`, `t.ShowNumber.IsValid()`, and `IsValidWrittenDuration(t.WrittenDuration)` (`F-01N5`).
  - Computes `ratio, err := measure.NewFraction(int64(t.NormalNotes), int64(t.ActualNotes))` and `expected, err := t.WrittenDuration.Mul(ratio)` and requires `eventDur.Equal(expected)` (`F-01N4`, kills `M-02`).
  - `Clone()` deep-copies the `Bracket *bool` pointer so clones never alias mutable bool pointers.
- **`(e Event) Validate()` (`event.go`) & `validateGraceAndTuplet()` (`grace_tuplet.go`):**
  - Replace the unconditional `!e.Duration.IsPositive()` guard in `Event.Validate()` with `e.validateGraceAndTuplet()`:
    - When `e.Grace != nil`:
      - Require `e.Duration.IsZero()` (else `measure.ErrInvalidDuration`, `F-01N1`, kills `M-01`).
      - Require `e.IsPitched()` (else `ErrInvalidEvent`, `F-01N2`, kills `M-01`).
      - Require `len(e.Lyrics) == 0`, `e.Fermata == nil`, and `e.Tuplet == nil` (else `ErrInvalidEvent`, `F-01N2`, kills `M-01`).
      - Return `e.Grace.Validate()` (`F-01N3`).
    - When `e.Grace == nil`:
      - Require `e.Duration.IsPositive()` (else `measure.ErrInvalidDuration`).
      - If `e.Tuplet != nil`, return `e.Tuplet.Validate(e.Duration)`.
  - Guard grace immutability in mutator methods:
    - `Event.WithDuration`: reject `e.IsGrace()` with `ErrInvalidTarget`.
    - `Event.WithLyrics`: reject `e.IsGrace()` with `ErrInvalidTarget`.
    - `Event.WithFermata`: reject `e.IsGrace() && f != nil` with `ErrInvalidTarget`.
  - `Event.ToggleGraceSlash() (Event, error)`: reject `!e.IsGrace()` with `ErrInvalidTarget` (`F-03N1`, kills `M-08`); clone via `e.Clone()`, flip `cp.Grace` via `Toggled()`, return `cp, nil`.
  - `NewGraceNote(id string, kind GraceKind, displayDur measure.Fraction, pitch Pitch) (Event, error)`: factory constructing a validated zero-metric `KindNote` with `Duration: 0/1`, `Pitch: &p`, and `Grace: &GraceMeta{Kind: kind, DisplayDuration: displayDur}`.

#### B. Stable Normalization, Bar-Shrinkage & Measure Contiguity (`voice.go`, `part.go`, `apply_event.go`, `apply_score.go`, `apply_helpers.go`)
- **`Voice.NormalizeGaps` (`voice.go`):**
  - Replace `sort.Slice` with `sort.SliceStable` using:
    ```go
    sort.SliceStable(sorted, func(i, j int) bool {
        if cmp := sorted[i].Offset.Cmp(sorted[j].Offset); cmp != 0 {
            return cmp < 0
        }
        return sorted[i].Event.IsGrace() && !sorted[j].Event.IsGrace()
    })
    ```
    This preserves exact relative order across consecutive grace runs (`[G5, A5, B5]` before `C6`, `F-02A`, kills `M-05`), places grace notes ahead of non-grace events at identical offset, and allows trailing *Nachschlag* grace notes at `Offset == capacity` (`end == capacity <= capacity`, `F-02B`, kills `M-06`).
- **`Voice.HasNotesPast` vs. `Voice.HasMetricNotesPast` (`voice.go`, `apply_score.go`):**
  - `HasNotesPast(limit)` checks `ev.IsPitched() && end.Cmp(limit) > 0`: returns `false` for a trailing grace at `offset == limit` (`F-02B`) and `true` for a grace strictly past `limit` (`offset == 5/4 > 1/1`, `F-02N1`).
  - `HasMetricNotesPast(limit)` checks `ev.IsPitched() && !ev.IsGrace() && end.Cmp(limit) > 0`: used by `applySetTimeSignature` and `applySetPickupDuration` so shrinking a bar from `4/4` to `3/4` rejects metric notes past `3/4` with `ErrBarOverflow` while letting trailing grace notes at `1/1 > 3/4` drop cleanly in `collectSurvivingWithinCapacity` (`F-02N2`).
- **`collectSurvivingNotes` & `collectSurvivingWithinCapacity` (`apply_event.go`):**
  - Update retention predicate in `collectSurvivingNotes` to `(ev.IsPitched() || ev.Fermata != nil || ev.Tuplet != nil) && ev.EventID != skipID` so tuplet rests survive gap normalization (`F-02N4`). Because `overlaps` uses strict half-open interval intersection `cur < exclEnd && exclStart < evEnd`, a leading grace note at `cur == exclStart` survives replacing its host note while any grace note strictly inside `(exclStart, exclEnd)` is cleanly pruned.
  - Update `collectSurvivingWithinCapacity(v, cap)` to also skip any `p.Event.IsGrace()` with `p.Offset.Cmp(cap) > 0` (`F-02N2`).
- **`Measure.Validate` Tuplet Group Contiguity (`part.go`):**
  - Add `validateVoiceTupletGroups(mID NodeID, v note.Voice) error` called per voice in `Measure.Validate`:
    - Track `closed := map[string]bool{}`, `activeID := ""`, and `var activeMeta *note.TupletMeta`.
    - For each `ev` in `v.Events`:
      - If `ev.IsGrace()`: `continue` (zero-metric grace notes inside a tuplet, such as Weber P1 m86, do not break group contiguity).
      - If `ev.Tuplet == nil`: if `activeID != ""`, mark `closed[activeID] = true`, reset `activeID = ""`, `activeMeta = nil`; `continue`.
      - If `ev.Tuplet.GroupID == activeID`: verify `activeMeta.SameRatio(ev.Tuplet)` (else return `ErrInvalidScore`, `F-01N6`, kills `M-03`); `continue`.
      - Otherwise (entering a new group ID): if `activeID != ""`, mark `closed[activeID] = true`; if `closed[ev.Tuplet.GroupID]`, return `ErrInvalidScore` (non-contiguous duplicate `GroupID`, `F-01N6`, kills `M-03`); set `activeID = ev.Tuplet.GroupID`, `activeMeta = ev.Tuplet`.
- **`measureEqual` (`apply_helpers.go`):**
  - Add `if !ea.EqualGraceTuplet(eb) { return false }` right after `if !ea.EqualExpressions(eb)` so `BatchCommand` diff patches capture grace and tuplet mutations (`F-03C`, kills `M-09`).

#### C. Chronological Grace-Slur Ordering & Tie Ban (`validate.go`, `span.go`)
- **`slotBefore(a, b eventTimelineSlot) bool` (`validate.go`):**
  ```go
  func slotBefore(a, b eventTimelineSlot) bool {
      if cmp := a.onsetBeat.Cmp(b.onsetBeat); cmp != 0 {
          return cmp < 0
      }
      if a.measureIdx != b.measureIdx {
          return a.measureIdx < b.measureIdx
      }
      return a.eventIdx < b.eventIdx
  }
  ```
- Replace `startSlot.onsetBeat.Cmp(endSlot.onsetBeat) >= 0` with `!slotBefore(startSlot, endSlot)` in both `SpanIntegritySpec` (`validate.go`) and `reconcileSpans` (`span.go`) so grace-to-main, grace-to-grace, main-to-trailing-grace, and cross-bar trailing-grace-to-next-main slurs all validate cleanly (`F-02C`, kills `M-07`).
- In `Span.ResolveTieMIDI` (`span.go`, 0 net lines added), add `|| startEv.IsGrace() || endEv.IsGrace()` to the guard so grace-note tie endpoints are rejected everywhere (`F-02N3`, kills `M-07`).

#### D. Typed Grace & Tuplet Commands & Delete Semantics (`command_grace_tuplet.go`, `apply_grace_tuplet.go`, `apply_event.go`, `command.go`, `command_v2.go`)
- **`InsertGraceNoteCommand` (`"InsertGraceNote"`):**
  - Validates IDs, `Kind.IsValid()`, optional `DisplayDuration` (`1/8` default when nil), and `Pitch`/`PitchInput`.
  - If `TargetEventID != ""`, inserts directly before `TargetEventID` in `nextV.Events` (preserving all existing metric IDs and tuplet groupings, including inside a tuplet!); if `TargetEventID == ""`, appends as a trailing end-of-measure *Nachschlag* at `offset == capacity` (`F-03A`). Commits atomically via `finalizeSingleStaffMeasureEdit` with `createdID = string(newID)`.
- **`ToggleGraceSlashCommand` (`"ToggleGraceSlash"`):**
  - Locates event via `locateAnyEvent`, delegates to `origEv.ToggleGraceSlash()` (returning `ErrInvalidTarget` on non-grace events; `F-03N1`, kills `M-08`), and commits atomically via `replaceSingleEvent` (`F-03B`).
- **`ApplyTupletCommand` (`"ApplyTuplet"`):**
  - Supports single-event subdivision (`EventID != ""` or `len(EventIDs) == 1`) and contiguous multi-event grouping (`len(EventIDs) == ActualNotes`):
    - Rejects grace notes (`F-03N2`), existing tuplet members (no nested tuplets), invalid ratios (`ActualNotes < 2 || NormalNotes < 1`), or non-Western `WrittenDuration`.
    - Single-event mode: `writtenDur = origEv.Duration / NormalNotes`; `slotDur = writtenDur * NormalNotes / ActualNotes`; mints `groupID := string(next.MintID(PrefixTuplet))`; replaces `origEv` in-place with `ActualNotes` contiguous events (slot 0 preserves `origEv` with `Duration = slotDur` + `Tuplet`, slots `1..ActualNotes-1` are minted `KindRest` events with `Duration = slotDur` + cloned `Tuplet`) (`F-03C`).
    - Multi-event mode: verifies `ActualNotes` contiguous non-grace, non-tuplet events with identical valid `writtenDur`, verifies `firstOffset + writtenDur * NormalNotes <= capacity`, scales each event's duration to `writtenDur * NormalNotes / ActualNotes` with shared `GroupID`, and normalizes the voice via `normalizeMeasureVoice` to fill any freed gap with canonical rests.
- **`RemoveTupletCommand` (`"RemoveTuplet"`):**
  - Locates all events in the target voice matching `ev.Tuplet != nil && ev.Tuplet.GroupID == c.GroupID` (returns `ErrInvalidTarget` with zero mutation if not found; `F-03N3`).
  - Computes exact group span `[groupStart, groupEnd)` (`span = groupEnd - groupStart`) and preserves any grace note sitting at `groupStart` (dropping/avoiding stranded grace notes strictly inside `(groupStart, groupEnd)`).
  - Dissolves metric members back to standard notation across `[groupStart, groupEnd)`:
    - If `0` pitched members: refill `[groupStart, groupEnd)` with canonical rests via `normalizeMeasureVoice`.
    - If `1` pitched member and `IsValidWrittenDuration(span)`: promote that sole pitched event to `Duration = span`, `Tuplet = nil` at `groupStart` (so `ApplyTuplet` -> `RemoveTuplet` on a quarter note restores the quarter note cleanly; `F-03C`).
    - Otherwise: place up to `capCount = floor(span / writtenDur)` pitched members sequentially at `groupStart + i*writtenDur` with `Duration = writtenDur`, `Tuplet = nil` (or single pitched member at `span` if `span < writtenDur`), and refill any remaining gap in `[groupStart, groupEnd)` via `normalizeMeasureVoice`.
- **`DeleteEventCommand` on Tuplet Notes & Grace Notes (`apply_event.go`, `apply_grace_tuplet.go`):**
  - If target event `origEv.IsGrace()`: remove `origEv` directly from `nextV.Events` via slice splice and commit via `finalizeSingleStaffMeasureEdit` (leaving all metric notes, rests, and tuplets untouched).
  - If target event `origEv.IsPitched() && origEv.IsTuplet()`: replace `origEv` at `evIdx` with a freshly minted `KindRest` keeping exact `Duration = origEv.Duration` and `Tuplet = origEv.Tuplet.Clone()`, committing via `finalizeSingleStaffMeasureEdit` so the tuplet group remains valid and any spans anchored to the deleted note reconcile cleanly (`F-03D`).

#### E. Non-Interference & Backward-Compatible `jw1` Records (`apply_voicing.go`, `lint.go`, `dsl/lyric.go`, `jw1.go`, `jw1_grace_tuplet.go`)
- **Grace-note skip guards (`F-02D`):** Add `!ev.IsGrace()` in `applyVoicingTransform` (`apply_voicing.go`), `ChoralLinter.Analyze` (`lint.go`), `parseLyricStrip` (`dsl/lyric.go`), and `Voice.LastNoteBefore` (`voice.go`).
- **`jw1` Grace & Tuplet Records (`jw1.go`, `jw1_grace_tuplet.go`):**
  - `encodeJW1GraceTuplet` emits optional lines **only** when `ev.Grace != nil` or `ev.Tuplet != nil` (zero lines emitted for plain scores, preserving byte-identical legacy `#s=1.` links; `F-01C`, kills `M-04`):
    - `G\t<evSeq>\t<kind>\t<dispNum>/<dispDen>\n`
    - `T\t<evSeq>\t<escapedGroupId>\t<actual>\t<normal>\t<wNum>/<wDen>\t<bracket>\t<showNumber>\n` (`bracket`: `""` if nil, `"1"` if true, `"0"` if false)
  - In `decodeJW1Event` (`jw1.go`), when decoding a chord token (`"c"`) with `d.IsZero()`, normalize pitches via `note.NormalizeChordPitches` and construct the `KindChord` event directly so `parseJW1Grace` can attach `Grace` before `parseJW1`'s final `s.Validate()` runs (any `0/1` chord missing a `G` line is still rejected by `s.Validate()`).
  - `parseJW1Grace` and `parseJW1Tuplet` validate column counts, bounds-check `evSeq`, parse fractions/ratios/flags, attach metadata onto the located event, and delegate full invariant checking to `s.Validate()` (`F-01D`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`score-core` contains **zero** infrastructure, I/O, CLI, WASM, DOM, network, or persistence code. All accidental complexity lives strictly outside `score-core`'s write boundary:

- **Downstream Core Consumers (Wave 2 — `musicxml-playback`):** `pkg/core/musicxml` consumes `GraceKind`, `GraceMeta`, `TupletShowNumber`, `TupletMeta`, `NewGraceNote`, stable `NormalizeGaps`, and `slotBefore` span ordering for lossless `<grace/>`, `<time-modification>`, and `<tuplet>` round-trip; `pkg/core/playback` reads `Event.Grace` and `Event.Tuplet` for exact-rational grace time-stealing and tuplet timing.
- **Native CLI & Browser WASM Bridges (Wave 2 / Wave 3):** `cmd/jiwa-cli` and `cmd/jiwa-wasm` dispatch JSON commands generically through `score.UnmarshalCommand` and `Score.Apply` / `Session.Apply`; registering the four grace/tuplet commands in `commandDecoders` exposes them across CLI and WASM without `score-core` touching `cmd/**`.
- **Web Engraver & Web Editor (Wave 1 / Wave 3):** Mirror the frozen JSON wire contracts in `web/src/contracts/{score,commands}.ts`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: All `<= 2` Methods `<= 4`)

No existing interface gains new methods; all interfaces remain strictly within ISP (`<= 4` methods) and owned by pure domain packages (`DIP`):

| Package | Interface | Methods | ISP Budget |
| :--- | :--- | :--- | :---: |
| `pkg/core/note` | `RestDecompositionStrategy` | `Supports`, `Decompose` | `2 / 4` |
| `pkg/core/score` | `Command` | `CommandType`, `Validate` | `2 / 4` |
| `pkg/core/score` | `Specification[T]` | `IsSatisfiedBy` | `1 / 4` |
| `pkg/core/score` | `ScoreCodec` | `EncodeScore`, `DecodeScore` | `2 / 4` |
| `pkg/core/score` | `LinkCodec` | `Encode`, `Decode` | `2 / 4` |
| `pkg/core/score` | `VoicingTransformStrategy` | `Kind`, `Transform` | `2 / 4` |
| `pkg/core/lint` | `Linter` | `Analyze` | `1 / 4` |
| `pkg/core/dsl` | `Parser` | `Parse` | `1 / 4` |

### 4.2 Frozen Go & JSON Wire Schemas

```go
// pkg/core/note/grace_tuplet.go
type GraceKind string

const (
	GraceAcciaccatura GraceKind = "acciaccatura"
	GraceAppoggiatura GraceKind = "appoggiatura"
)

type GraceMeta struct {
	Kind            GraceKind        `json:"kind"`
	DisplayDuration measure.Fraction `json:"displayDuration"`
}

type TupletShowNumber string

const (
	TupletShowActual TupletShowNumber = "actual"
	TupletShowBoth   TupletShowNumber = "both"
	TupletShowNone   TupletShowNumber = "none"
)

type TupletMeta struct {
	GroupID         string           `json:"groupId"`
	ActualNotes     int              `json:"actualNotes"`
	NormalNotes     int              `json:"normalNotes"`
	WrittenDuration measure.Fraction `json:"writtenDuration"`
	Bracket         *bool            `json:"bracket,omitempty"`
	ShowNumber      TupletShowNumber `json:"showNumber,omitempty"`
}

// pkg/core/note/event.go
type Event struct {
	EventID       string             `json:"eventId"`
	Kind          EventKind          `json:"kind"`
	Duration      measure.Fraction   `json:"duration"`
	Pitch         *Pitch             `json:"pitch,omitempty"`
	Pitches       []Pitch            `json:"pitches,omitempty"`
	Lyrics        []Lyric            `json:"lyrics,omitempty"`
	Articulations []ArticulationKind `json:"articulations,omitempty"`
	Fermata       *FermataKind       `json:"fermata,omitempty"`
	Ornaments     []OrnamentKind     `json:"ornaments,omitempty"`
	Grace         *GraceMeta         `json:"grace,omitempty"`
	Tuplet        *TupletMeta        `json:"tuplet,omitempty"`
}

// pkg/core/score/command_grace_tuplet.go
const (
	CmdInsertGraceNote  CommandKind = "InsertGraceNote"
	CmdToggleGraceSlash CommandKind = "ToggleGraceSlash"
	CmdApplyTuplet      CommandKind = "ApplyTuplet"
	CmdRemoveTuplet     CommandKind = "RemoveTuplet"
)

type InsertGraceNoteCommand struct {
	PartID          NodeID            `json:"partId,omitempty"`
	StaffID         NodeID            `json:"staffId,omitempty"`
	MeasureID       NodeID            `json:"measureId"`
	VoiceID         NodeID            `json:"voiceId"`
	TargetEventID   NodeID            `json:"targetEventId,omitempty"`
	Kind            note.GraceKind    `json:"kind"`
	DisplayDuration *measure.Fraction `json:"displayDuration,omitempty"`
	Pitch           *note.Pitch       `json:"pitch,omitempty"`
	PitchInput      *note.PitchInput  `json:"pitchInput,omitempty"`
}

type ToggleGraceSlashCommand struct {
	MeasureID NodeID `json:"measureId"`
	VoiceID   NodeID `json:"voiceId"`
	EventID   NodeID `json:"eventId"`
}

type ApplyTupletCommand struct {
	MeasureID   NodeID                `json:"measureId"`
	VoiceID     NodeID                `json:"voiceId"`
	EventID     NodeID                `json:"eventId,omitempty"`
	EventIDs    []NodeID              `json:"eventIds,omitempty"`
	ActualNotes int                   `json:"actualNotes"`
	NormalNotes int                   `json:"normalNotes"`
	Bracket     *bool                 `json:"bracket,omitempty"`
	ShowNumber  note.TupletShowNumber `json:"showNumber,omitempty"`
}

type RemoveTupletCommand struct {
	MeasureID NodeID `json:"measureId"`
	VoiceID   NodeID `json:"voiceId"`
	GroupID   string `json:"groupId"`
}
```

### 4.3 Frozen Error Mapping Table

| Failure Condition | Returned Error / `DomainErrorCode` |
| :--- | :--- |
| Non-zero duration on grace event (`F-01N1`) or inconsistent `Duration != WrittenDuration * Normal / Actual` (`F-01N4`) | `measure.ErrInvalidDuration` (maps to `ErrInvalidDuration`) |
| Grace on `KindRest`, grace with `Lyrics`/`Fermata`/`Tuplet` (`F-01N2`), invalid `GraceKind` or `DisplayDuration` (`F-01N3`), or invalid tuplet ratio/written duration (`F-01N5`) | `note.ErrInvalidEvent` (maps to `ErrInvalidScore`) |
| Non-contiguous or ratio-mismatched `GroupID` in `Measure.Validate()` (`F-01N6`) | `ErrInvalidScore` |
| `SpanTie` with grace-note endpoint (`F-02N3`) or reversed/self `SpanSlur` | `ErrInvalidSpan` |
| `ToggleGraceSlashCommand` targeting a non-grace event (`F-03N1`), `ApplyTupletCommand` targeting a grace note or nested tuplet (`F-03N2`), or `RemoveTupletCommand` targeting an unknown `GroupID` (`F-03N3`) | `ErrInvalidTarget` |
| Invalid `MeasureID`/`VoiceID`/`EventID`, unknown target event, or invalid `GraceKind` in command `Validate()` | `ErrInvalidTarget` |
| Malformed or out-of-bounds `G\t...` or `T\t...` line in `parseJW1` | `ErrInvalidScore` / `ErrInvalidDuration` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `score-core` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; 100% Go 1.27 stdlib only (`INV-*-PURE`); frozen `go.mod` |
| **III. Config & IV. Backing Services** | Zero env vars, flags, filesystems, databases, or sockets; all inputs passed explicitly as Go values |
| **VI. Stateless Processes** | Every reducer transition (`Score.Apply`), validator (`Score.Validate`), normalization helper, linter (`ChoralLinter.Analyze`), DSL parser (`DslParser.Parse`), and codec (`EncodeJSON`/`DecodeJSON`/`RehearsalLinkCodec`) is pure and referentially transparent |
| **X. Dev/Prod Parity** | Identical Go source compiles to native CLI (`linux/darwin`) and browser WASM (`GOOS=js GOARCH=wasm`) with byte-identical JSON, `jw1` hashes, and deterministic `NodeID`s / `tup_*` `GroupID`s |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes; structured typed `*DomainError` values anchored to deterministic `measureId`/`voiceId`/`eventId` cross explicit command/query ports |

---

## 6. Domain Design Patterns & Behavioral Richness

All core domain types are behaviorally rich (verified automatically by `TestStaticCorePurity` requiring `>= 1` receiver method per core type; zero anemic `0`-method structs):

- **Aggregate Root (`score.Score`):** Owns all cross-entity transactional invariants (grace/tuplet validation, grace-transparent tuplet contiguity, tuplet-rest survival, trailing grace clipping, chronological span reconciliation, and invertible `Patch` generation) through the single `Score.Apply(cmd Command)` mutation boundary; callers never mutate `Event.Grace` or `Event.Tuplet` in place.
- **Rich Value Objects (`note.GraceKind`, `note.GraceMeta`, `note.TupletShowNumber`, `note.TupletMeta`, `note.Event`):** Self-validating value objects (`IsValid()`, `Validate()`, `Clone()`, `Equal()`, `Toggled()`, `SameRatio()`) and immutable-by-convention `note.Event` transitions (`IsGrace()`, `IsTuplet()`, `ToggleGraceSlash()`, `EqualGraceTuplet()`, `Clone()`, `Validate()`) enforce "parse, don't validate" so non-zero grace durations, rest grace notes, or broken tuplet ratios cannot exist in valid state.
- **Command Pattern (`score.Command` + Grace/Tuplet Command Family):** `InsertGraceNoteCommand`, `ToggleGraceSlashCommand`, `ApplyTupletCommand`, and `RemoveTupletCommand` encapsulate validated intent (`CommandType()`, `Validate()`) and yield invertible `Patch` values via `finalizeSingleStaffMeasureEdit` / `replaceSingleEvent`, guaranteeing byte-identical 1-step Undo/Redo standalone and inside `BatchCommand`.
- **Specification Pattern (`score.Specification[*Score]`):** `CompositeSpec` (`MultistaffCapacitySpec` delegating to `Measure.Validate` + `Event.Validate`, and `SpanIntegritySpec` enforcing `slotBefore` and grace tie bans) enforces every grace and tuplet invariant uniformly across JSON decode, `jw1` decode, MusicXML import, and command commits.
- **Factory Functions (`note.NewGraceNote`, `note.IsValidGraceDisplayDuration`, `note.IsValidWrittenDuration`):** Centralize grace construction and Western written-duration classification in one pure domain package shared across `score`, Wave 2 `musicxml`, and Wave 2 `playback`.
- **`coding-ontology/v1` Craft Budgets:** New grace/tuplet logic is isolated into cohesive pure files (`note/grace_tuplet.go`, `score/command_grace_tuplet.go`, `score/apply_grace_tuplet.go`, `score/jw1_grace_tuplet.go`) so every file stays `<= 500` LOC (keeping `span.go` at `496` LOC), every function stays `<= 50` LOC with flat guard clauses (`nesting <= 3`), and every Go interface obeys `ISP <= 4` methods.

# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: false` *(pure single-step reducer `(Score, Command) -> (Score, Patch) | DomainError` adding event-level expression attributes and atomic toggle/set commands; zero new multi-stage lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `note` allows `["measure"]`, `score` allows `["measure", "note"]`; both `pure: true`, `INV-RATIONAL-BEATS-NOTE`, `INV-RATIONAL-BEATS-SCORE`, `INV-CORE-PURE`)  
> **Exclusive Write Scope:** `pkg/core/note/**`, `pkg/core/score/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. First-Principles Domain Invariants

Before referencing JSON codecs, compact rehearsal links, MusicXML parsers, playback compilers, or Web UI shortcuts, `score-core` is governed by **seven irreducible domain truths** across a pure, copy-on-write state reducer:

$$\text{Apply}: \text{Score}_t \times \text{Command} \longrightarrow (\text{Score}_{t+1} \times \text{Patch} \times \text{AffectedMeasureIDs} \times \text{CreatedID}) \;\cup\; \text{DomainError}$$

$$\text{Undo/Redo}: \text{Patch.ApplyReverse}(\text{Score}_{t+1}) \equiv \text{Score}_t \quad\land\quad \text{Patch.ApplyForward}(\text{Score}_t) \equiv \text{Score}_{t+1}$$

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time ($\mathbb{Q}$, Zero Floats — `INV-RATIONAL-BEATS-NOTE`, `INV-RATIONAL-BEATS-SCORE`):**
   - Every event duration, measure capacity, overlap predicate (`cur < exclEnd && exclStart < evEnd`), and bar-shrinking capacity filter (`end <= cap`) uses canonical reduced `measure.Fraction`. Zero `float32` or `float64` identifiers may appear in any non-test file under `pkg/core/{note,score}/`.
2. **Closed Canonical Expression Value Sets & Strictly Ordered Deduplication:**
   - Expression kinds are closed, self-validating value enums with fixed canonical ranks:
     - `ArticulationKind`: `staccato` (rank `0`) < `accent` (`1`) < `marcato` (`2`) < `tenuto` (`3`).
     - `FermataKind`: `normal`, `angled`, `square`.
     - `OrnamentKind`: `trill` (rank `0`) < `turn` (`1`) < `mordent` (`2`).
   - Every valid `note.Event` holds `Articulations` and `Ornaments` in strictly increasing canonical rank order ($\forall i \in [1, n): \text{rank}(x_{i-1}) < \text{rank}(x_i)$), guaranteeing both deterministic ordering and zero duplicates in one invariant (`F-01N3`, kills `M-02`).
   - Unknown enum strings are rejected at every validation boundary (`F-01N1`).
3. **Event-Kind Expression Partitioning (Pitched vs. Rest):**
   - `KindNote` and `KindChord` (`IsPitched() == true`) may carry any valid combination of `Articulations`, `Fermata`, and `Ornaments`.
   - `KindRest` (`IsRest() == true`) may carry **`Fermata` only** (supporting real corpus rest fermatas such as `weber-concertino-clarinet` m37); non-empty `Articulations` or `Ornaments` on `KindRest` are structurally forbidden in `Event.Validate()` (`F-01N2`, kills `M-01`) and rejected with `ErrInvalidTarget` by `ToggleArticulationCommand` and `ToggleOrnamentCommand` (`F-03N1`, `F-03N2`, kills `M-06`).
4. **100% Backward-Compatible Wire Serialization (`.jiwa.json` & `#s=1.` `jw1`):**
   - `Articulations`, `Fermata`, and `Ornaments` carry `omitempty` JSON tags and remain `nil` when empty/cleared, guaranteeing existing v1/v2 `.jiwa.json` fixtures decode and re-encode **byte-identically** (`F-01C`, kills `M-03`).
   - `jw1` rehearsal links emit optional `E\t<evSeq>\t<articCSV>\t<fermata>\t<ornCSV>` lines **only** for events where `ev.HasExpressions() == true`, keeping legacy `#s=1.` hashes byte-identical and preventing any delimiter collision with lyric text (`F-01C`, `F-01D`).
5. **Rest-Fermata Pinning & Capacity-Safe Bar Shrinking:**
   - A `KindRest` with `Fermata != nil` is semantically significant and MUST be pinned alongside pitched events during gap normalization (`collectSurvivingNotes`: `(ev.IsPitched() || ev.Fermata != nil) && ev.EventID != skipID`) so neighboring `PutEvent`, `PutChord`, `DeleteEvent`, and `SetEventDuration` edits never erase or replace its `EventID` or `Fermata` (`F-02A`, kills `M-04`).
   - Overlapping edits (`PutEvent`, `PutChord`, `SetEventDuration`) exclude `[exclStart, exclEnd)` deterministically so placing a note/chord over a rest fermata replaces it cleanly with `Score.Validate() == nil` (`F-02N2`).
   - When shrinking measure capacity (`SetTimeSignatureCommand`, `SetPickupDurationCommand`), `Voice.HasNotesPast(newCap)` remains pitched-only while pinned rest fermatas are filtered to `end <= newCap`, preserving fitting rest fermatas (`F-02B`) without triggering `ErrBarOverflow` on out-of-range rest fermatas (`F-02N1`, kills `M-05`).
6. **Value-Based Deep Isolation & Diff-Patch Completeness:**
   - `Event.Clone()` deep-copies `Articulations`, `Fermata` pointer, and `Ornaments` (`F-01N4`). Because `WithPitch`, `WithPitches`, `AddPitch`, `RemovePitch`, `WithDuration`, and `WithLyrics` all clone via `Event.Clone()`, every non-expression edit preserves existing expressions automatically (`F-02C`).
   - `measureEqual` compares `ea.EqualExpressions(eb)` alongside pitches and lyrics so `buildDiffPatch` (`BatchCommand`) never drops expression-only measure deltas (`F-03D`, kills `M-07`).
   - `SetFermataCommand` setting the already-present fermata value (including `nil -> nil`) is an idempotent no-op (`changed == false`) emitting no spurious undo entry (`F-03B`).
7. **Stdlib-Only Purity & Protected-Path Law (`INV-CORE-PURE`, `docs/ontology.cue`):**
   - `pkg/core/note` and `pkg/core/score` import Go 1.27 stdlib + ontology-permitted internal packages only; `TestStaticCorePurity` and `bizwf ontology check` stay green with zero edits to `docs/ontology.cue` or any frozen/forbidden path (`F-04A`, `F-04N1`, kills `M-08`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Articulations, fermatas, and ornaments are stateless event-level value attributes mutated via the existing single-step atomic reducer (`Validate -> Guard -> CoW -> reconcileSpans + Validate -> Patch`) with zero new multi-stage lifecycles or approval gates.

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core/{note,score}`)

### 2.1 File Layout & LOC Discipline (`coding-ontology/v1` `<= 500` LOC)

| File | Action | Responsibility | Est. LOC |
| :--- | :---: | :--- | :---: |
| `pkg/core/note/expression.go` | **New** | `ArticulationKind`, `FermataKind`, `OrnamentKind` (`IsValid`, `Rank`), `NormalizeArticulations`, `NormalizeOrnaments`, `Event` expression methods (`HasExpressions`, `ToggleArticulation`, `WithFermata`, `ToggleOrnament`, `EqualExpressions`, `validateExpressions`) | ~195 |
| `pkg/core/note/event.go` | Modify | Add `Articulations`, `Fermata`, `Ornaments` (`omitempty`) on `Event`; invoke `e.validateExpressions()` in `Validate()`; deep-copy all 3 fields in `Clone()` | ~435 |
| `pkg/core/score/command_expression.go` | **New** | `CmdToggleArticulation`, `CmdSetFermata`, `CmdToggleOrnament`, `ToggleArticulationCommand`, `SetFermataCommand`, `ToggleOrnamentCommand` + `Validate()` | ~105 |
| `pkg/core/score/apply_expression.go` | **New** | `locateAnyEvent`, `applyToggleArticulation`, `applySetFermata`, `applyToggleOrnament` via `replaceSingleEvent` | ~95 |
| `pkg/core/score/command.go` | Modify | Register 3 expression command decoders in `commandDecoders` | ~440 |
| `pkg/core/score/command_v2.go` | Modify | Wire 3 expression command cases in `applyWithoutReconcile` | ~468 |
| `pkg/core/score/apply_event.go` | Modify | Pin `(ev.IsPitched() || ev.Fermata != nil)` in `collectSurvivingNotes`; add `collectSurvivingWithinCapacity` | ~470 |
| `pkg/core/score/apply_score.go` | Modify | Use `collectSurvivingWithinCapacity` in `applySetTimeSignature` and `applySetPickupDuration` | ~342 |
| `pkg/core/score/apply_helpers.go` | Modify | Compare `ea.EqualExpressions(eb)` in `measureEqual` | ~216 |
| `pkg/core/score/jw1.go` | Modify | Call `encodeJW1Expressions` in `serializeJW1`, track `evLocBySeq`, dispatch `case "E":` in `parseJW1` | ~478 |
| `pkg/core/score/jw1_expression.go` | **New** | Pure `encodeJW1Expressions` and `parseJW1Expression` helpers (keeps `jw1.go <= 500` LOC) | ~85 |

Every modified and new file remains strictly `< 500` LOC (`coding-ontology/v1` ceiling), and every function remains `<= 50` LOC with flat early-return guard clauses (`nesting <= 3`).

### 2.2 Detailed Core Algorithms & Edge Cases

#### A. Closed Expression Enums, Normalization & Event Helpers (`pkg/core/note/expression.go`, `event.go`)
- **Canonical Rank Ordering:**
  - `(a ArticulationKind) Rank() int`: `staccato -> 0`, `accent -> 1`, `marcato -> 2`, `tenuto -> 3`, unknown `-> -1`; `(a ArticulationKind) IsValid() bool { return a.Rank() >= 0 }`.
  - `(f FermataKind) IsValid() bool`: `normal | angled | square -> true`, else `false`.
  - `(o OrnamentKind) Rank() int`: `trill -> 0`, `turn -> 1`, `mordent -> 2`, unknown `-> -1`; `(o OrnamentKind) IsValid() bool { return o.Rank() >= 0 }`.
- **`NormalizeArticulations(items []ArticulationKind) ([]ArticulationKind, error)`:**
  - Early return `nil, nil` on empty input.
  - Use a fixed `[4]bool` presence bitmap indexed by `a.Rank()`: validate every element (`ErrInvalidEvent` if invalid), mark `present[rank] = true`, then emit canonical kinds in ascending rank `[0..3]`. Runs in $O(n)$ with zero allocations on empty input, never mutates caller's slice, deduplicates repeated tags (`haydn-op74no1-mvt3`), and guarantees canonical order (`F-01D`).
- **`NormalizeOrnaments(items []OrnamentKind) ([]OrnamentKind, error)`:**
  - Identical $O(n)$ `[3]bool` bitmap approach emitting canonical order `[trill, turn, mordent]` (`F-01D`).
- **`(e Event) validateExpressions() error`:**
  - Guard invalid `e.Fermata != nil && !e.Fermata.IsValid()` -> `ErrInvalidEvent` (`F-01N1`).
  - If `e.IsRest()`: reject `len(e.Articulations) > 0` or `len(e.Ornaments) > 0` with `ErrInvalidEvent` (`F-01N2`, kills `M-01`); return `nil`.
  - For pitched events: check every `a` in `e.Articulations` has `a.IsValid()` and strictly increasing `prevRank < a.Rank()`; check every `o` in `e.Ornaments` has `o.IsValid()` and strictly increasing `prevRank < o.Rank()` (`F-01N1`, `F-01N3`, kills `M-02`).
- **`(e Event) ToggleArticulation(a ArticulationKind) (Event, error)`:**
  - Guard `!e.IsPitched()` -> `ErrInvalidTarget`; guard `!a.IsValid()` -> `ErrInvalidEvent`.
  - Clone via `cp := e.Clone()`. If `a` exists in `cp.Articulations`, filter it out (`nil` if resulting length is `0` so JSON omits `"articulations"`). Otherwise append `a` and run `NormalizeArticulations`.
- **`(e Event) WithFermata(f *FermataKind) (Event, bool, error)`:**
  - Allowed on `KindNote`, `KindChord`, and `KindRest`.
  - Guard `f != nil && !f.IsValid()` -> `ErrInvalidEvent`.
  - If `(e.Fermata == nil && f == nil) || (e.Fermata != nil && f != nil && *e.Fermata == *f)` -> return `(e, false, nil)` (idempotent no-op, `F-03B`).
  - Clone via `cp := e.Clone()`. If `f == nil`, set `cp.Fermata = nil`; else copy `v := *f; cp.Fermata = &v` (no pointer aliasing). Return `(cp, true, nil)`.
- **`(e Event) ToggleOrnament(o OrnamentKind) (Event, error)`:**
  - Guard `!e.IsPitched()` -> `ErrInvalidTarget`; guard `!o.IsValid()` -> `ErrInvalidEvent`.
  - Mirror `ToggleArticulation` using `NormalizeOrnaments` (`nil` when emptied).
- **`(e Event) HasExpressions() bool` & `(e Event) EqualExpressions(other Event) bool`:**
  - `HasExpressions` reports `len(e.Articulations) > 0 || e.Fermata != nil || len(e.Ornaments) > 0`.
  - `EqualExpressions` compares `Articulations`, dereferenced `Fermata`, and `Ornaments` by value (`F-01N5`).
- **`(e Event) Clone() Event`:**
  - Deep-copy `Articulations` (`append([]ArticulationKind(nil), e.Articulations...)` or `nil`), `Fermata` (`v := *e.Fermata; cp.Fermata = &v`), and `Ornaments` (`append([]OrnamentKind(nil), e.Ornaments...)` or `nil`) (`F-01N4`).

#### B. Rest-Fermata Pinning & Bar-Capacity Shrinking (`apply_event.go`, `apply_score.go`, `apply_helpers.go`)
- **`collectSurvivingNotes(v note.Voice, exclStart, exclEnd measure.Fraction, skipID string) []note.PinnedSpan`:**
  - Change retention predicate from `ev.IsPitched() && ev.EventID != skipID` to `(ev.IsPitched() || ev.Fermata != nil) && ev.EventID != skipID`.
  - Because `note.Voice.NormalizeGaps` already tracks `if p.Event.IsRest() { usedRestIDs[p.Event.EventID] = true }` and appends `p.Event.Clone()`, pinned fermata rests keep their exact `EventID` and `Fermata` across neighboring `PutEvent`, `PutChord`, `DeleteEvent`, and `SetEventDuration` edits (`F-02A`, kills `M-04`).
  - When a new event or resized event overlaps `[exclStart, exclEnd)`, `overlaps` evaluates true and drops the overlapped fermata rest cleanly without triggering overlapping-span errors (`F-02N2`).
- **`collectSurvivingWithinCapacity(v note.Voice, cap measure.Fraction) []note.PinnedSpan`:**
  - Calls `collectSurvivingNotes(v, zero, zero, "")` and drops any `p.Event.IsRest()` whose `p.Offset + p.Event.Duration > cap`.
  - Used in `applySetTimeSignature` (`apply_score.go`) and `applySetPickupDuration` (`apply_score.go`) so shrinking a bar preserves fitting rest fermatas (`F-02B`) and cleanly unpins rest fermatas that would exceed the shrunk capacity (`F-02N1`, kills `M-05`).
- **`measureEqual(a, b Measure) bool` (`apply_helpers.go`):**
  - Add `if !ea.EqualExpressions(eb) { return false }` right after `if !ea.EqualPitches(eb)` so `buildDiffPatch` inside `applyBatch` captures expression-only measure mutations (`F-03D`, kills `M-07`).

#### C. Typed Expression Commands (`command_expression.go`, `apply_expression.go`, `command.go`, `command_v2.go`)
- **`locateAnyEvent(mID, vID, eID NodeID)` (`apply_expression.go`):**
  - Resolves voice via `resolveVoiceTarget("", "", mID, vID)` and finds `eID` via `v.OffsetOf(string(eID))`, accepting `KindNote`, `KindChord`, and `KindRest` (returning `ErrInvalidTarget` if not found).
- **`applyToggleArticulation(c ToggleArticulationCommand)`:**
  - Uses existing `locatePitchedEvent(c.MeasureID, c.VoiceID, c.EventID)` (rejecting `KindRest` with `ErrInvalidTarget`, `F-03N1`, kills `M-06`), calls `origEv.ToggleArticulation(c.Articulation)`, and commits via `replaceSingleEvent` (atomic 1-step Undo/Redo, `F-03A`).
- **`applySetFermata(c SetFermataCommand)`:**
  - Uses `locateAnyEvent(c.MeasureID, c.VoiceID, c.EventID)`, calls `updatedEv, changed, err := origEv.WithFermata(c.Fermata)`. If `!changed`, returns `(s, Patch{}, nil, "", false, nil)` (idempotent no-op); else commits via `replaceSingleEvent` (`F-03B`).
- **`applyToggleOrnament(c ToggleOrnamentCommand)`:**
  - Uses existing `locatePitchedEvent(c.MeasureID, c.VoiceID, c.EventID)` (rejecting `KindRest` with `ErrInvalidTarget`, `F-03N2`, kills `M-06`), calls `origEv.ToggleOrnament(c.Ornament)`, and commits via `replaceSingleEvent` (`F-03C`).
- **`UnmarshalCommand` & `applyWithoutReconcile` Registration:**
  - Register `CmdToggleArticulation`, `CmdSetFermata`, and `CmdToggleOrnament` in `commandDecoders` (`command.go`) and dispatch all three in `applyWithoutReconcile` (`command_v2.go`). All three struct names live in `pkg/core/score/command_expression.go`, matching `pillar:editor-commands`'s `type (\w*Command) struct` regex for `Articulation|Fermata|Ornament` (`F-03N4`).

#### D. Backward-Compatible `jw1` Expression Records (`jw1.go`, `jw1_expression.go`)
- **Serialization (`encodeJW1Expressions`):**
  - After emitting `P`/`V` lines (and before or after `S` lines), iterate events in deterministic `evSeq` order and emit:
    `E\t<evSeq>\t<articCSV>\t<fermata>\t<ornCSV>\n`
    **only** when `ev.HasExpressions()` is true (empty fields stay empty between tabs, e.g., `E\t4\tstaccato,accent\tnormal\ttrill`).
  - Plain scores without expressions emit **zero** `E` lines, preserving byte-identical legacy `#s=1.` links (`F-01C`, kills `M-03`).
- **Deserialization (`parseJW1Expression`):**
  - During `case "V":` decoding in `parseJW1`, record each event's coordinate `jw1EventLoc{pIdx, sIdx, mIdx, vIdx, evIdx}` in `evLocBySeq` parallel to `evIDBySeq`.
  - On `case "E":`: enforce `len(cols) == 5`, valid `0 <= evSeq < len(evLocBySeq)`, parse non-empty comma-separated `Articulations`, optional `Fermata`, and comma-separated `Ornaments`, assign them onto the located `note.Event`, and let `s.Validate()` at the end of `parseJW1` enforce all canonical ordering, deduplication, and rest-expression invariants (`F-01D`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`score-core` contains **zero** infrastructure, I/O, CLI, WASM, DOM, network, or persistence code. All accidental complexity lives strictly outside `score-core`'s write boundary:

- **Downstream Core Consumers (Wave 2 — `musicxml-playback`):** `pkg/core/musicxml` consumes `ArticulationKind`, `FermataKind`, `OrnamentKind`, `NormalizeArticulations`, and `NormalizeOrnaments` for lossless `<notations>` import/export and rest-fermata pinning; `pkg/core/playback` reads `Event.Articulations`, `Event.Fermata`, and `Event.Ornaments` to build global `big.Rat` fermata holds, tied-chain articulation shaping, and diatonic ornament subdivisions.
- **Native CLI & Browser WASM Bridges (Wave 2 / Wave 3):** `cmd/jiwa-cli` and `cmd/jiwa-wasm` dispatch JSON commands generically through `score.UnmarshalCommand` and `Score.Apply` / `Session.Apply`; registering the three expression commands in `commandDecoders` exposes them across CLI and WASM without `score-core` touching `cmd/**`.
- **Web Engraver & Web Editor (Wave 1 / Wave 3):** Mirror the frozen JSON wire contracts in `web/src/contracts/{score,commands}.ts`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: All `<= 2` Methods `<= 4`)

No existing interface gains new methods; all interfaces remain strictly within ISP (`<= 4` methods) and owned by the pure domain packages (`DIP`):

| Package | Interface | Methods | ISP Budget |
| :--- | :--- | :--- | :---: |
| `pkg/core/note` | `RestDecompositionStrategy` | `Supports`, `Decompose` | `2 / 4` |
| `pkg/core/score` | `Command` | `CommandType`, `Validate` | `2 / 4` |
| `pkg/core/score` | `Specification[T]` | `IsSatisfiedBy` | `1 / 4` |
| `pkg/core/score` | `ScoreCodec` | `EncodeScore`, `DecodeScore` | `2 / 4` |
| `pkg/core/score` | `LinkCodec` | `Encode`, `Decode` | `2 / 4` |
| `pkg/core/score` | `VoicingTransformStrategy` | `Kind`, `Transform` | `2 / 4` |

### 4.2 Frozen Go & JSON Wire Schemas

```go
// pkg/core/note/expression.go
type ArticulationKind string

const (
	ArticStaccato ArticulationKind = "staccato"
	ArticAccent   ArticulationKind = "accent"
	ArticMarcato  ArticulationKind = "marcato"
	ArticTenuto   ArticulationKind = "tenuto"
)

type FermataKind string

const (
	FermataNormal FermataKind = "normal"
	FermataAngled FermataKind = "angled"
	FermataSquare FermataKind = "square"
)

type OrnamentKind string

const (
	OrnamentTrill   OrnamentKind = "trill"
	OrnamentTurn    OrnamentKind = "turn"
	OrnamentMordent OrnamentKind = "mordent"
)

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
}

// pkg/core/score/command_expression.go
const (
	CmdToggleArticulation CommandKind = "ToggleArticulation"
	CmdSetFermata         CommandKind = "SetFermata"
	CmdToggleOrnament     CommandKind = "ToggleOrnament"
)

type ToggleArticulationCommand struct {
	MeasureID    NodeID                `json:"measureId"`
	VoiceID      NodeID                `json:"voiceId"`
	EventID      NodeID                `json:"eventId"`
	Articulation note.ArticulationKind `json:"articulation"`
}

type SetFermataCommand struct {
	MeasureID NodeID            `json:"measureId"`
	VoiceID   NodeID            `json:"voiceId"`
	EventID   NodeID            `json:"eventId"`
	Fermata   *note.FermataKind `json:"fermata"`
}

type ToggleOrnamentCommand struct {
	MeasureID NodeID            `json:"measureId"`
	VoiceID   NodeID            `json:"voiceId"`
	EventID   NodeID            `json:"eventId"`
	Ornament  note.OrnamentKind `json:"ornament"`
}
```

### 4.3 Frozen Error Mapping Table

| Failure Condition | Returned Error / `DomainErrorCode` |
| :--- | :--- |
| Unknown `ArticulationKind`, `FermataKind`, or `OrnamentKind` in `Event.Validate()` or `Normalize*` | `note.ErrInvalidEvent` (maps to `ErrInvalidScore`) |
| `Articulations` or `Ornaments` present on `KindRest` in `Event.Validate()` | `note.ErrInvalidEvent` (maps to `ErrInvalidScore`) |
| Unsorted or duplicate `Articulations` / `Ornaments` in `Event.Validate()` | `note.ErrInvalidEvent` (maps to `ErrInvalidScore`) |
| `ToggleArticulationCommand` or `ToggleOrnamentCommand` targeting a `KindRest` | `ErrInvalidTarget` |
| Invalid `MeasureID`/`VoiceID`/`EventID`, unknown event ID, or invalid expression enum in command `Validate()` | `ErrInvalidTarget` |
| Malformed or out-of-bounds `E\t...` expression line in `parseJW1` | `ErrInvalidScore` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `score-core` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; 100% Go 1.27 stdlib only (`INV-CORE-PURE`); frozen `go.mod` |
| **III. Config & IV. Backing Services** | Zero env vars, flags, filesystems, databases, or sockets; all inputs passed explicitly as Go values |
| **VI. Stateless Processes** | Every reducer transition (`Score.Apply`), validator (`Score.Validate`), normalization helper, and codec (`EncodeJSON`/`DecodeJSON`/`RehearsalLinkCodec`) is pure and referentially transparent |
| **X. Dev/Prod Parity** | Identical Go source compiles to native CLI (`linux/darwin`) and browser WASM (`GOOS=js GOARCH=wasm`) with byte-identical JSON, `jw1` hashes, and deterministic `NodeID`s |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes; structured typed `*DomainError` values anchored to deterministic `measureId`/`voiceId`/`eventId` cross explicit command/query ports |

---

## 6. Domain Design Patterns & Behavioral Richness

All core domain types are behaviorally rich (verified automatically by `TestStaticCorePurity` requiring `>= 1` receiver method per core type; zero anemic `0`-method structs):

- **Aggregate Root (`score.Score`):** Owns all cross-entity transactional invariants (rest-fermata survival across normalization, capacity-safe bar shrinking, `Patch` generation, and `Score.Validate()`) through the single `Score.Apply(cmd Command)` mutation boundary; callers never mutate `Event.Articulations`, `Event.Fermata`, or `Event.Ornaments` in place.
- **Rich Value Objects (`note.ArticulationKind`, `note.FermataKind`, `note.OrnamentKind`, `note.Event`):** Self-validating enum value objects (`IsValid()`, `Rank()`) and immutable-by-convention `note.Event` transitions (`HasExpressions()`, `ToggleArticulation()`, `WithFermata()`, `ToggleOrnament()`, `EqualExpressions()`, `Clone()`, `Validate()`) enforce "parse, don't validate" so unsorted, duplicated, aliased, or rest-attached articulations/ornaments cannot exist in valid state.
- **Command Pattern (`score.Command` + Expression Command Family):** `ToggleArticulationCommand`, `SetFermataCommand`, and `ToggleOrnamentCommand` encapsulate validated intent (`CommandType()`, `Validate()`) and yield invertible `Patch` values via `replaceSingleEvent`, guaranteeing byte-identical 1-step Undo/Redo both standalone and inside `BatchCommand`.
- **Specification Pattern (`score.Specification[*Score]`):** Existing `CompositeSpec` (`MultistaffCapacitySpec` delegating to `Event.Validate()`) enforces canonical expression ordering, deduplication, and rest-expression rules uniformly across JSON decode, `jw1` decode, MusicXML import, and command commits.
- **Factory / Normalizer Functions (`note.NormalizeArticulations`, `note.NormalizeOrnaments`):** Centralize $O(n)$ canonical ordering and deduplication in one pure domain boundary shared by `score` commands and Wave 2 `musicxml` import (preventing duplicate sort/dedup logic).
- **`coding-ontology/v1` Craft Budgets:** Expression logic is isolated in `pkg/core/note/expression.go`, `pkg/core/score/command_expression.go`, `pkg/core/score/apply_expression.go`, and `pkg/core/score/jw1_expression.go` so every file stays strictly `< 500` LOC, every function stays `<= 50` LOC with flat guard clauses (`nesting <= 3`), and every Go interface obeys `ISP <= 4` methods.

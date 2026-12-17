# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `score-core`  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: true` (inherited from `02b-epic-prd.md`)  
> **Exclusive Write Scope:** `go.mod`, `pkg/core/**`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/**`, `web/src/core-client/**` (imports `web/src/contracts/**` read-only)

---

## 1. First-Principles Domain Invariants

Before selecting any serialization wire format, WASM bridge, or CLI flag, `score-core` is governed by **seven irreducible musical-semantics invariants** that hold unconditionally across all valid scores and transitions.

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time ($\mathbb{Q}$, Zero Floating-Point Beats):**
   - Every musical duration, measure capacity, pickup override, and beat offset is an exact normalized rational $f = \frac{p}{q} \in \mathbb{Q}$ represented by `Fraction{Num, Den int64}` where:
     $$q > 0 \;\land\; \gcd(|p|, q) = 1 \;\land\; (p = 0 \implies q = 1)$$
   - All event durations and pickup overrides satisfy $p > 0$. Floating-point types (`float32`, `float64`) are **strictly forbidden** on all AST and Command types. Seconds exist solely as a pure one-way projection inside `PlaybackPlan`.
2. **Universal Measure Capacity Conservation:**
   - Every measure $m$ at index $i$ inherits its effective `TimeSignature` $(B, D)$ (with $B \ge 1, D \ge 1$ arbitrary positive integers, including non-dyadic meters such as $5/10$ and $8/10$) with full bar duration $\text{BarDuration}(m) = \text{reduce}(B / D)$.
   - Measure $0$ may carry an optional pickup `capacityOverride` $c_0$ satisfying $0 < c_0 < \text{BarDuration}(m_0)$. For all $i > 0$, `capacityOverride` MUST be `nil`.
   - Defining $\text{EffectiveCapacity}(m) = c_0$ when $i = 0 \land c_0 \neq \text{nil}$, else $\text{BarDuration}(m)$, and $\text{MetricOrigin}(m) = \text{BarDuration}(m) - \text{EffectiveCapacity}(m)$:
     $$\forall m \in \text{Measures},\; \forall v \in m.\text{Voices}:\quad \sum_{e \in v.\text{Events}} e.\text{Duration} = \text{EffectiveCapacity}(m)$$
   - No voice may ever be partially filled, empty (`len(Events) == 0`), or overfilled. Every mutation preserves this invariant atomically or aborts with `ErrBarOverflow`.
3. **Canonical Sounding Pitch & Treble-Staff Bounds:**
   - Every `Note` stores its exact **sounding spelled pitch** `Pitch{Step ∈ {C..B}, Alter ∈ [-2..+2], Octave}`. (Epic 1 UI exposes `Alter ∈ {-1, 0, +1}`; schema accepts `[-2..+2]` for Epic 2+.)
   - Sounding MIDI number is uniquely determined by:
     $$\text{MIDI}(\text{step}, \text{alter}, \text{octave}) = (\text{octave} + 1) \times 12 + \text{semitone}(\text{step}) + \text{alter} \in [48, 96] \quad (\text{C3}..\text{C7})$$
   - Key signatures never double-apply onto `Pitch.Alter` during playback; `KeySignature.DiatonicAlter(step)` is consulted only on note creation (`pitchInput`) and diatonic transposition (`TransposeEvent`).
   - Nearest-octave placement uses linear diatonic staff position $\text{pos}(s, o) = 7o + \text{stepIdx}(s)$ ($\text{C}=0..\text{B}=6$). Scanning backward across rests and barlines to the nearest prior `Note`, choosing $o \in \{o_{\text{prev}}-1, o_{\text{prev}}, o_{\text{prev}}+1\}$ minimizing $|\text{pos}(s, o) - \text{pos}(s_{\text{prev}}, o_{\text{prev}})|$ yields a **mathematically unique** minimum in $\{0, 1, 2, 3\}$ (because $7$ is odd), clamped to $[48, 96]$. If no prior note exists, default octave is $4$.
4. **Deterministic Monotonic Identity & ID Preservation:**
   - Every structural node (`Measure`, `Part`, `Staff`, `Voice`, `Event`) owns a globally unique, stable ID matching `^[a-z]+_[1-9][0-9]*$` (`m_`, `p_`, `s_`, `v_`, `e_`) minted strictly monotonically from `Score.NextID`.
   - Invariant: every node ID's numeric suffix is strictly `< Score.NextID`.
   - Any mutation that leaves an existing `Note` untouched—or leaves a `Rest` at an identical `(offset, duration)` slot—**preserves its existing `EventID`**.
5. **Pure Atomic Reducer Transition Law & Byte-Exact Reversible History:**
   - Pure domain state transitions obey:
     $$\text{Apply}: \text{Score}_t \times \text{Command} \longrightarrow (\text{Score}_{t+1} \times \text{ScorePatch} \times \text{AffectedIDs}) \;\cup\; \text{DomainError}$$
     $$\text{Reduce}: \text{Session}_t \times \text{Op} \longrightarrow \text{Session}_{t+1} \;\cup\; \text{DomainError}$$
   - **Zero-Mutation Error Guarantee:** On any `DomainError` (`ErrBarOverflow`, `ErrMinMeasures`, `ErrInvalid*`, `ErrSchemaVersion`), $\text{Score}_t$, `NextID`, `revision`, `undoStack`, and `redoStack` remain **byte-for-byte unchanged**.
   - **No-Op Hygiene:** Idempotent no-ops (`DeleteEvent` targeting a `Rest`, `TransposeEvent` already clamped at `C3`/`C7`, `SetMetadata` with identical values) succeed without mutating state or pushing a duplicate undo entry.
   - **Byte-Exact Undo/Redo & Branch Truncation:** Executing $N$ commands, $N$ `Undo()`s, and $N$ `Redo()`s restores byte-for-byte identical canonical `.jiwa.json` (including every `measureId`, `voiceId`, `eventId`, and `nextId`). Dispatching a valid mutating command while `len(redoStack) > 0` truncates `redoStack = nil` and mints a strictly new monotonic `revision` from `revisionSeq` (so a diverged branch can **never** falsely collide with `cleanRevision`).
   - **Dirty Invariant:** `isDirty == (revision != cleanRevision)` at every step; undoing back to the saved revision restores `isDirty == false`.
6. **Unbounded Measure Sequence (`>= 1`, Zero Upper Cap):**
   - `len(MeasureMap) >= 1` is required at all times; `DeleteMeasure` on the sole remaining measure rejects with `ErrMinMeasures`.
   - Zero artificial upper measure cap exists (`300+` measures execute and round-trip without error; `AC-16`).
7. **Gapless Rational Playback Projection:**
   - `PlaybackCompiler.Compile(score, revision)` emits every event (notes **and** rests) in monotonic score order with exact reduced `startBeat` / `durationBeat`, exact gapless seconds (`ev[i].StartSec + ev[i].DurationSec == ev[i+1].StartSec`), `midiPitch ∈ [48..96]` (`-1` for rests), and `velocity = 90` (`0` for rests).

### 1.2 Layer 3 Pure Reducer & Session State Machine

![Layer 3: score-core Pure Reducer & Session State Machine](../../diagrams/05a-score-core-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-score-core-state.excalidraw](../../diagrams/05a-score-core-state.excalidraw)*

| Current State | Operation / Command | Guard Condition | Pure Transition Action | Next State |
| :--- | :--- | :--- | :--- | :--- |
| `Uninitialized` | `NewSession()` | Always valid | `ScoreFactory.NewDefaultScore()` (4 bars `4/4`, C Major, `120 BPM`), `rev = 0`, `cleanRev = 0`, `revSeq = 0` | `CleanSynced` |
| `Uninitialized` | `LoadJSON(raw)` | `DecodeScore(raw)` passes `ScoreInvariantSpec` | Replace active `Score`, clear `undo`/`redo`, `rev = 0`, `cleanRev = 0` | `CleanSynced` |
| `CleanSynced` | `Dispatch(cmd)` | `Apply(score, cmd)` succeeds & `changed == true` | `rev = ++revSeq`; push `HistoryEntry{prevRev, rev, patch}` to `undoStack`; `redoStack = nil` | `DirtyActive` |
| `DirtyActive` | `Dispatch(cmd)` | `Apply(score, cmd)` succeeds & `changed == true` | `rev = ++revSeq`; push `HistoryEntry` to `undoStack` | `DirtyActive` |
| `DirtyActive` | `MarkClean()` | Always valid (after `ExportJSON`) | `cleanRev = rev` (`isDirty = false`) | `CleanSaved` |
| `DirtyActive` | `Undo()` | `len(undoStack) > 0` | Pop `entry`, `entry.Patch.ApplyReverse(score)`, push `entry` to `redoStack`, `rev = entry.BeforeRev` | `CleanSaved` if `rev == cleanRev`, else `UndoRedoWindow` |
| `UndoRedoWindow` | `Undo()` | `len(undoStack) > 0` | Pop `entry`, `ApplyReverse`, push to `redoStack`, `rev = entry.BeforeRev` | `CleanSaved` if `rev == cleanRev`, else `UndoRedoWindow` |
| `UndoRedoWindow` | `Redo()` | `len(redoStack) > 0` | Pop `entry`, `ApplyForward`, push to `undoStack`, `rev = entry.AfterRev` | `CleanSaved` if `rev == cleanRev`, `DirtyActive` if `len(redoStack) == 0`, else `UndoRedoWindow` |
| `UndoRedoWindow` | `Dispatch(cmd)` | `Apply(score, cmd)` succeeds & `changed == true` | **Truncate `redoStack = nil`**; `rev = ++revSeq`; push `HistoryEntry` to `undoStack` | `DirtyActive` |
| `UndoRedoWindow` | `MarkClean()` | Always valid | `cleanRev = rev` (`isDirty = false`) | `CleanSaved` |
| `CleanSaved` | `Dispatch(cmd)` | `Apply(score, cmd)` succeeds & `changed == true` | Truncate `redoStack = nil`; `rev = ++revSeq` (`!= cleanRev`); push to `undoStack` | `DirtyActive` |
| `CleanSaved` | `Undo()` / `Redo()` | Matching stack non-empty | Apply reverse/forward patch; `rev` moves away from `cleanRev` (`isDirty = true`) | `UndoRedoWindow` |
| Any Active State | `LoadJSON(raw)` | `DecodeScore(raw)` passes `ScoreInvariantSpec` | Replace active `Score`, clear `undo`/`redo`, `rev = 0`, `cleanRev = 0` | `CleanSynced` |
| Any Active State | `Dispatch` / `LoadJSON` | Returns `DomainError` OR `changed == false` (no-op) | **Zero-Mutation Self-Loop:** discard clone; `Score`, `rev`, `undo`, `redo` 100% untouched | *(Self — unchanged)* |
| Any Active State | `CompilePlayback()` / `ExportJSON()` / `Snapshot()` | Always valid | Pure side-effect-free read/projection | *(Self — unchanged)* |
| Any Active State | `Dispose()` | WASM bridge boundary | Release all `js.Func` handles, null `session` handle | `Disposed` |

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core`)

`pkg/core` compiles with **Go 1.27 standard library only** (`go.mod` contains **zero** external `require` entries) and enforces zero I/O, zero `syscall/js`, zero randomness (`math/rand`, `crypto/rand`), zero wall-clock calls (`time.Now`), and zero floats on AST/Command types.

### 2.1 Pure Package Structure

| File | Responsibility & Core Domain Types |
| :--- | :--- |
| `pkg/core/fraction.go` | Immutable `Fraction{Num, Den int64}` with overflow-safe GCD pre-reduction (`math/bits.Mul64` + `math/big` overflow fallback), arithmetic, comparison, `IsMultipleOf`, `Validate`. |
| `pkg/core/id.go` | Typed `NodeID` value object (`PrefixMeasure = "m"`, `PrefixPart = "p"`, `PrefixStaff = "s"`, `PrefixVoice = "v"`, `PrefixEvent = "e"`), zero-alloc `ValidateNodeID`, numeric suffix parser. |
| `pkg/core/errors.go` | Typed `DomainError` + `DomainErrorCode` (11 frozen codes) + `BarOverflowDetails` JSON payload, Go `errors.Is` / `errors.As` compatibility. |
| `pkg/core/ast.go` | `Score` (Aggregate Root), `Metadata`, `MeasureMeta`, `TimeSignature`, `KeySignature`, `Tempo`, `Part`, `Staff`, `Measure`, `Voice`, `Event`, `EventKind`, `Pitch`, `PitchStep`, `PitchInput`, `ScoreFactory`. |
| `pkg/core/invariants.go` | `Specification[T]` + `CompositeSpec[T]` (`ScoreInvariantSpec`, `BarCapacitySpec`, `UniqueIDSpec`, `PitchBoundsSpec`), `RestDecompositionStrategy` (`DyadicRestStrategy`, `NonDyadicRestStrategy`, `RestDecomposer`), `Voice.NormalizeGaps`. |
| `pkg/core/commands.go` | `Command` interface + 14 concrete command types, pure `Score.Apply(cmd) -> (*Score, ScorePatch, []string, string, bool, error)`, `ResolveNearestOctave`, `ScorePatch` (reversible delta memento + `ScoreDelta` builder). |
| `pkg/core/history.go` | `Session` stateful reducer coordinating `Score`, `undoStack`/`redoStack` (`HistoryEntry`), monotonic `revisionSeq`, `cleanRevision`, `Dispatch`, `Undo`, `Redo`, `LoadJSON`, `ExportJSON`, `CompilePlayback`, `MarkClean`. |
| `pkg/core/playback.go` | Pure `DefaultPlaybackCompiler` implementing `PlaybackCompiler`: exact rational beat accumulation, GCD-reduced `BeatToSeconds`, gapless `TimedEvent[]` emission. |
| `pkg/core/codec.go` | `CanonicalJSONCodec` implementing `ScoreCodec`: deterministic 2-space indented `.jiwa.json` v1.0 encoder (`SetEscapeHTML(false)`), strict JSON decoder + full `ScoreInvariantSpec` validation. |
| `pkg/core/purity_test.go` | Static `go/parser` + `go/ast` architecture gate enforcing `0` floats in AST/Command structs and `0` forbidden imports across `pkg/core`. |

### 2.2 Overflow-Safe Exact Rational Arithmetic (`Fraction`)

To prevent silent `int64` multiplication overflow when composing arbitrary non-dyadic denominators (e.g., `1/997 + 1/991` or long sums over 300 measures):

1. **`NewFraction(num, den int64) (Fraction, error)`:**
   - Reject `den == 0` with `ErrInvalidDuration`.
   - If `den < 0`: negate both (guarding `math.MinInt64` via `big.Int`).
   - If `num == 0`: return `Fraction{0, 1}, nil`.
   - Compute `g = gcd(abs(num), den)` via Euclidean algorithm; return `Fraction{num / g, den / g}, nil`.
2. **Overflow-Safe `Add(a, b)` & `Sub(a, b)`:**
   - Pre-reduce by $g = \gcd(a.\text{Den}, b.\text{Den})$:
     $$\frac{a.\text{Num}}{a.\text{Den}} + \frac{b.\text{Num}}{b.\text{Den}} = \frac{a.\text{Num}\cdot(b.\text{Den}/g) + b.\text{Num}\cdot(a.\text{Den}/g)}{(a.\text{Den}/g)\cdot b.\text{Den}}$$
   - Perform every multiplication through `safeMul64(x, y)` (using `math/bits.Mul64` high-word check). If any intermediate overflows `int64`, fall back transparently to `math/big.Rat`, reduce, and convert back to `int64` (returning `ErrInvalidDuration` only if the final reduced numerator/denominator exceeds `int64`).
3. **Overflow-Safe `Cmp(a, b)`:**
   - Compare $a.\text{Num} \cdot b.\text{Den}$ vs $b.\text{Num} \cdot a.\text{Den}$ using 128-bit `bits.Mul64` (handling signs cleanly) so comparison **never** overflows for any `int64` fractions.
4. **`IsMultipleOf(unit Fraction) bool`:**
   - Requires `unit.IsPositive()`. Computes `q, err := f.Div(unit)`; returns `err == nil && q.Den == 1`.

### 2.3 Generalized Auto-Rest Decomposition Algorithm (`invariants.go`)

`RestDecomposer` selects between two segregated `RestDecompositionStrategy` implementations to guarantee beat-aligned Western engraving for dyadic meters **and** exact finite termination for arbitrary non-dyadic meters (`5/10`, `8/10`, `7/12`, etc.):

1. **Empty Non-Pickup Non-Dyadic Whole-Bar Rule:**
   - If `!isPickup && start.IsZero() && end.Equal(capacity) && !timeSig.IsDyadic()`:
     emit a single `[Rest(capacity)]` (e.g., `5/10 -> [Rest(1/2)]`, `8/10 -> [Rest(4/5)]`). This matches `bar-auto-rest-fill.fixture.json` and guarantees 1:1 `<mRest xml:id="..."/>` bijection in `engraver`.
2. **`DyadicRestStrategy`** (selected when `timeSig.IsDyadic()` AND `start.IsMultipleOf(1/16)` AND `end.IsMultipleOf(1/16)`):
   - Candidate table $D = \left[\frac{1}{1}, \frac{1}{2}, \frac{1}{4}, \frac{1}{8}, \frac{1}{16}\right]$ (extended downward to `1/beatType` if `beatType` is a power of 2 $> 16$).
   - Loop while `pos < end`:
     - Let `rem = end - pos` and `metricPos = metricOrigin + pos`.
     - Choose the largest $d \in D$ such that $d \le \text{rem}$ AND `metricPos.IsMultipleOf(d)`.
     - Emit `d`; advance `pos = pos + d`.
   - **Verified Fixture Outputs:**
     - `4/4` empty: `[1/1]`; after `Note(1/4)` at `0/1`: `[1/4, 1/2]` (never bridges beats 2–3).
     - `3/4` empty: `[1/2, 1/4]`; after `Note(1/4)` at `0/1`: `[1/4, 1/4]`.
     - `2/4` empty: `[1/2]`; after `Note(1/4)` at `0/1`: `[1/4]`.
     - `6/8` empty: `[1/2, 1/4]`; after `Note(1/8)` at `0/1`: `[1/8, 1/4, 1/4]`.
     - `7/8` empty: `[1/2, 1/4, 1/8]`; after `Note(1/8)` at `0/1`: `[1/8, 1/4, 1/4, 1/8]`.
     - Pickup `1/4` in `3/4` (`metricOrigin = 1/2`): empty `[1/4]`; after `Note(1/8)`: `[1/8]`.
3. **`NonDyadicRestStrategy`** (selected for all non-dyadic meters such as `5/10`, `8/10`, or spans with non-`1/16` endpoints):
   - Let `beatUnit = timeSig.BeatUnit()` (`Fraction{1, beatType}`, e.g., `1/10`).
   - Loop while `pos < end`:
     - Let `rem = end - pos`.
     - **Step A (Grid Alignment):** If `!pos.IsMultipleOf(beatUnit)`, compute `nextGrid = ceil(pos / beatUnit) * beatUnit` and emit `d = min(nextGrid - pos, rem)`.
     - **Step B (Beat-Unit Fill):** Else if `beatUnit <= rem`, emit `d = beatUnit`.
     - **Step C (Exact Residual Tail):** Else (`0 < rem < beatUnit`), emit `d = rem`.
     - Advance `pos = pos + d`.
   - **Termination Proof:** Step A executes at most once (moving `pos` onto $k \cdot \text{beatUnit}$ or directly to `end`). Step B advances `pos` by $\text{beatUnit} > 0$ at each iteration; Step C consumes any final remainder in 1 step. Total iterations $\le \lceil (\text{end} - \text{start}) / \text{beatUnit} \rceil + 2$, every emitted duration is strictly positive and reduced, and $\sum d_j = \text{end} - \text{start}$ holds identically.

#### Explicit Rest Entry (`PutEvent{kind: "rest"}`) vs. Note Deletion (`DeleteEvent`) & ID Preservation
- **Overlap & Pinned-Span Model:**
  - Before normalizing a voice, collect an ordered map of existing rests keyed by `(offset, duration) -> EventID`.
  - **`PutEvent` (`kind: "note"` or `kind: "rest"`):** Displaces any existing `Note` overlapping `[offset, offset+duration)`. Pins the newly inserted event (with a newly minted `EventID`, returned as `createdEventId`) at `[offset, offset+duration)`. Every non-pinned gap `[gStart, gEnd)` between pinned events and `[0, EffectiveCapacity)` is decomposed via `RestDecomposer`:
    - Crucially, pinning an explicit `PutEvent{kind: "rest"}` at `[0/1, 1/4)` in an empty `4/4` bar produces `[Rest(1/4), Rest(1/4), Rest(1/2)]` rather than collapsing back into `[Rest(1/1)]`, allowing the keyboard cursor (`R`) to advance beat-by-beat!
  - **`DeleteEvent`:** If target is already a `Rest`, return `(score, emptyPatch, nil, "", false, nil)` (no-op, zero undo push). If target is a `Note`, remove it from the pinned `Note` set and decompose all contiguous gaps between surviving `Note`s (coalescing an all-rest bar cleanly back to canonical empty-bar rests such as `[Rest(1/1)]` in `4/4`).
  - **ID Preservation Rule:** All surviving `Note`s retain their original `EventID`s verbatim. Every decomposed rest slot whose `(offset, duration)` matches a prior rest at the exact same `(offset, duration)` reuses that prior rest's `EventID`; only newly created rest intervals mint fresh `e_*` IDs from `Score.NextID`.

### 2.4 Complete 14-Command Semantics & Exact `ScorePatch` Memento

Every mutation passes through `Score.Apply(cmd Command)`:

| # | Command | Preconditions / Error Guards | Mutation & Exact `ScorePatch` Scope |
| :--- | :--- | :--- | :--- |
| 1 | `PutEvent` | Valid `measureId`/`voiceId` (`ErrInvalidTarget`); `offset >= 0`, `duration > 0` (`ErrInvalidDuration`); `offset + duration <= EffectiveCapacity(m)` (`ErrBarOverflow`); if `kind == "note"`: explicit `pitch` valid in `C3..C7` (`ErrOutOfRange`) OR `pitchInput.step` resolved via `ResolveNearestOctave` + `KeySignature.DiatonicAlter`. | CoW-clones touched `Measure`; displaces overlapping notes; pins new event (`createdEventId`); fills gaps via `RestDecomposer`. `ScorePatch` stores 1 before/after `Measure` + `NextID`. |
| 2 | `DeleteEvent` | Valid `measureId`/`voiceId`/`eventId` (`ErrInvalidTarget`). | If `Rest`: no-op (`changed = false`). If `Note`: removes note, re-normalizes surrounding rest gaps, preserves sibling `Note` & unchanged `Rest` IDs. `ScorePatch` stores 1 measure. |
| 3 | `SetEventPitch` | Valid target `Note` (`ErrInvalidTarget` if missing or `Rest`); `pitch.Validate()` in `C3..C7` (`ErrOutOfRange`). | Replaces `event.Pitch` keeping `eventId`. No-op if equal. `ScorePatch` stores 1 measure. |
| 4 | `TransposeEvent` | Valid target `Note` (`ErrInvalidTarget`); at least one of `diatonicSteps` / `octaves` non-zero. | Applies `octaves` (preserving step/alter if resulting MIDI $\in [48..96]$, else clamping unchanged) then `diatonicSteps` in active `KeySignature` (clamping to `[48..96]` without panic). No-op if clamped unchanged. |
| 5 | `SetEventAccidental` | Valid target `Note` (`ErrInvalidTarget`); `alter ∈ {-1, 0, 1}` (`ErrOutOfRange`); resulting MIDI $\in [48..96]$ (`ErrOutOfRange`). | Updates `event.Pitch.Alter` keeping `eventId`. No-op if equal. |
| 6 | `SetEventDuration` | Valid target event (`ErrInvalidTarget`); `duration > 0` (`ErrInvalidDuration`); `eventOffset + duration <= EffectiveCapacity(m)` (`ErrBarOverflow`). | Resizes target event keeping its `eventId`, displaces any following overlapping notes, refills gaps via `RestDecomposer`. |
| 7 | `AppendMeasure` | If `afterMeasureId != ""`, must exist (`ErrInvalidTarget`). | Inserts new canonical empty `Measure` (minting `m_`, `v_`, empty-bar `e_` rest(s)) after `afterMeasureId` (or at end); re-indexes `MeasureMap[i].Index`. `ScorePatch` records `MeasureOrderChanged = true` + before/after index slice. |
| 8 | `AppendMeasureAndPutEvent` | Same duration/pitch guards as `PutEvent` against new bar's `BarDuration` (`ErrBarOverflow` if `duration > BarDuration`). | **Atomic 1-undo-step ghost-caret command:** appends new measure at score end AND inserts event at offset `0/1` with auto-rest fill. Returns `createdEventId`. |
| 9 | `DeleteMeasure` | `len(MeasureMap) > 1` (`ErrMinMeasures`); valid `measureId` (`ErrInvalidTarget`). | Removes measure from `MeasureMap` and `Staff.Measures`; if index `0` was deleted, migrates score-wide `TimeSignature`, `KeySignature`, `Tempo` onto new index `0` (clearing `capacityOverride` since pickup belongs only to removed Bar 0); re-indexes `Index`. |
| 10 | `SetTimeSignature` | `beats >= 1 && beatType >= 1` (`ErrInvalidTimeSignature`); if Bar 0 has `capacityOverride >= newBarDuration` -> `ErrBarOverflow`; if ANY measure has any `Note` with `offset + duration > newEffectiveCap` -> `ErrBarOverflow` (with first offending measure details). | Updates `MeasureMap[0].TimeSignature`; re-normalizes every measure whose capacity/meter changed while keeping all surviving `Note`s and IDs. |
| 11 | `SetPickupDuration` | If non-nil: `0 < cap < BarDuration` (`ErrInvalidPickup`); if Bar 0 has any `Note` with `offset + duration > newCap` -> `ErrBarOverflow`. | Updates `MeasureMap[0].CapacityOverride` (`*Fraction` or `nil`); re-normalizes Bar 0 against new capacity & `metricOrigin`. |
| 12 | `SetKeySignature` | `fifths ∈ [-7..+7]` (UI exposes `[-3..+3]`), `mode ∈ {"major", "minor"}` (`ErrInvalidKeySignature`). | Updates `MeasureMap[0].KeySignature`. Existing notes keep their exact sounding `Pitch` unchanged. |
| 13 | `SetTempo` | `bpm ∈ [40..240]` (`ErrInvalidTempo`). | Updates `MeasureMap[0].Tempo.BPM` (`BeatUnit` stays `{1, 4}`). |
| 14 | `SetMetadata` | Always valid (optional `title`, `composer`). | Updates `Score.Metadata`; no-op if unchanged. |

#### Reversible `ScorePatch` Memento (O(k) Undo/Redo & Byte-Equivalence)
Instead of deep-cloning a 300-measure score on every keystroke (`O(N)`) or relying on lossy inverse commands that could re-mint different IDs on redo, every mutating `Apply` produces a compact `ScorePatch`:
- Stores `BeforeNextID` / `AfterNextID`, optional `BeforeMetadata` / `AfterMetadata`, `MeasureOrderChanged bool`, and ONLY the touched `MeasureMeta` + `Measure` snapshots (`BeforeMeasures`, `AfterMeasures`, plus insertion/deletion indices when `MeasureOrderChanged == true`).
- **`Undo()`** executes `patch.ApplyReverse(score)`: restores the exact `BeforeMeasures`, `BeforeMeasureMap`, and `BeforeNextID` (`O(k)` where typically $k = 1$).
- **`Redo()`** executes `patch.ApplyForward(score)`: restores the exact `AfterMeasures`, `AfterMeasureMap`, and `AfterNextID` — guaranteeing **100% byte-for-byte identical** `.jiwa.json` (every ID and `NextID` preserved) across arbitrary undo/redo cycles (`AC-8`) while holding `< 10 MB` heap delta across `1,000` cycles (Gate #2).

### 2.5 Pure `PlaybackCompiler` Formula (`pkg/core/playback.go`)

1. Initialize `cursorBeat = Fraction{0, 1}` and read active `tempo = score.ActiveTempo(0)`.
2. Iterate `mIdx` from `0` to `len(MeasureMap)-1`, voice `0`, event `ev` in `voice.Events`:
   - `startBeat := cursorBeat`
   - `endBeat, _ := cursorBeat.Add(ev.Duration)`
   - `startSec := tempo.BeatToSeconds(startBeat)` where:
     $$\text{secFrac} = \text{beat} \times \frac{60 \cdot \text{BeatUnit.Den}}{\text{BPM} \cdot \text{BeatUnit.Num}} \quad (\text{reduced via GCD before } \text{float64(Num)}/\text{float64(Den)})$$
   - `endSec := tempo.BeatToSeconds(endBeat)`
   - `durationSec := endSec - startSec` (strictly gapless: `startSec + durationSec == nextStartSec` by IEEE-754 Sterbenz/exact subtraction, with `0` cumulative drift across arbitrary score lengths!).
   - For `Note`: `IsRest = false`, `MIDIPitch = ev.Pitch.MIDI()`, `Velocity = 90`.
   - For `Rest`: `IsRest = true`, `MIDIPitch = -1`, `Velocity = 0`.
   - Advance `cursorBeat = endBeat`.
3. Set `TotalDurationBeat = cursorBeat` and `TotalDurationSec = tempo.BeatToSeconds(cursorBeat)` (at `120 BPM`: `4/4` bar = `2.0s`, `3/4` bar = `1.5s`, `5/10` bar = `1.0s`, `8/10` bar = `1.6s`, *Happy Birthday* `25/4` = `12.5s`, `40 BPM` quarter = `1.5s`, `240 BPM` quarter = `0.25s`).

### 2.6 Strict `.jiwa.json` v1.0 Codec & Validation Matrix (`pkg/core/codec.go`)

`CanonicalJSONCodec.DecodeScore(raw)` decodes UTF-8 JSON and executes `ScoreInvariantSpec.IsSatisfiedBy(score)` covering every negative vector in `invalid-jiwa-json.fixture.json` and `04a` Section 5.2:

| Failure Condition | Typed Error Code Returned |
| :--- | :--- |
| Malformed JSON syntax / empty input | `ErrInvalidScore` |
| Missing `schemaVersion` or `schemaVersion != "1.0"` (e.g., `"2.0"`) | `ErrSchemaVersion` |
| Any `Fraction` with `den <= 0`, `num < 0`, `num == 0` (on duration/pickup), or unreduced `gcd(num, den) != 1` | `ErrInvalidDuration` |
| Missing `measureMap[0].timeSignature`, or `beats <= 0`, or `beatType <= 0` | `ErrInvalidTimeSignature` |
| `capacityOverride` on `index > 0`, or `<= 0`, or `>= BarDuration` | `ErrInvalidPickup` |
| Missing `measureMap[0].keySignature`, `fifths < -7 || fifths > 7`, or `mode ∉ {"major","minor"}` | `ErrInvalidKeySignature` |
| Missing `measureMap[0].tempo`, `bpm < 40 || bpm > 240`, or `beatUnit != {1, 4}` | `ErrInvalidTempo` |
| `pitch.step ∉ {C..B}`, `alter ∉ [-2..+2]`, or `MIDI ∉ [48..96]` | `ErrOutOfRange` |
| `len(measureMap) < 1`, mismatched `measureId` order, duplicate node IDs, malformed ID format, numeric suffix `>= nextId`, `note` missing `pitch`, `rest` with non-nil `pitch`, unknown `kind`, or `sum(duration) != EffectiveCapacity(m)` | `ErrInvalidScore` |

`CanonicalJSONCodec.EncodeScore(score)` marshals via `json.NewEncoder` with `SetEscapeHTML(false)` and `SetIndent("", "  ")` — strictly deterministic field order across native Go (`cmd/jiwa-cli`) and Go WASM (`cmd/jiwa-wasm`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All I/O, JS interop, filesystem access, and browser caching live **strictly outside** `pkg/core`:

### 3.1 Native CLI Adapter (`cmd/jiwa-cli/main.go`)
Pure thin wrapper over `pkg/core.Session`, `CanonicalJSONCodec`, and `DefaultPlaybackCompiler`:
- `jiwa-cli validate <file.jiwa.json>` — decodes and validates a score; exits `0` on valid, `1` with JSON `DomainError` on stderr on invalid.
- `jiwa-cli replay <script.json>` — boots a fresh `Session` (or loads optional `initialScore`), applies an ordered array of typed JSON `Command`s (plus optional `"Undo"` / `"Redo"` ops), and writes canonical `.jiwa.json` to stdout (exits `1` with `DomainError` JSON on stderr if an unexpected command fails).
- `jiwa-cli compile-playback <file.jiwa.json>` — reads a `.jiwa.json` file (or `-` for stdin) and writes canonical compact `PlaybackPlan` JSON to stdout.
- **Byte-Parity Guarantee (`AC-13`):** Calls the exact same `core.MarshalCanonicalJSON` and `core.MarshalPlaybackPlan` functions used by `cmd/jiwa-wasm`.

### 3.2 Browser WASM Bridge (`cmd/jiwa-wasm/main.go`)
Built with `//go:build js && wasm` via `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`:
- **Isolated `syscall/js`:** Sole file in the entire repository permitted to import `syscall/js`.
- **Single-Threaded Session Lifecycle:** Holds `*core.Session` and a `funcs []js.Func` registry. Exposes `globalThis.__jiwaCore` with exact methods from `04a` Section 5.5 (`newSession`, `dispatch`, `undo`, `redo`, `compilePlayback`, `exportJson`, `loadJson`, `markClean`, `dispose`).
- **Leak-Free Disposal (Gate #2):** `dispose()` invokes `fn.Release()` on every registered `js.Func`, clears `globalThis.__jiwaCore`, sets `session = nil`, and closes the `done` channel so the Go WASM runtime exits cleanly (`0` leaked `js.Func` handles across 1,000 cycles).
- **Delta Payload Scaling (`< 5ms` p95 on `300+` measures):** On `dispatch`, `undo`, and `redo`, returns `ScoreDelta` (containing ONLY `updatedMeasures`, ~`0.5–2 KB`) instead of `fullScore` whenever `!measureOrderChanged || len(measureMap) > 16`; returns `fullScore` only on `newSession`, `loadJson`, or small structural resets.
- **Runtime Sync:** Build script copies `wasm_exec.js` directly from `$(go env GOROOT)/lib/wasm/wasm_exec.js` (Go `1.27.4`) into `web/public/wasm_exec.js`.

### 3.3 TypeScript Core Client Adapter (`web/src/core-client/`)
Imports **only** read-only types from `web/src/contracts/` (`ScoreDTO`, `Command`, `DispatchResult`, `ScoreDelta`, `HistoryMeta`, `PlaybackPlan`, `ScoreCorePort`):
- `wasmLoader.ts` (`WasmRuntimeLoader`): streams `/jiwa-core.wasm` via `WebAssembly.instantiateStreaming` (with `ArrayBuffer` fallback), loads `/wasm_exec.js`, runs the Go runtime, awaits `globalThis.__jiwaCore` readiness (`< 300ms` cold boot), and handles clean `dispose()`.
- `deltaCache.ts` (`DeltaScoreCache`): holds the read-only client `ScoreDTO` snapshot and immutably applies `ScoreDelta` patches in `O(k)` (`k = len(updatedMeasures)`, splicing `measureIds` when `measureOrderChanged == true`). Never mutates musical fields directly.
- `wasmClient.ts` (`WasmScoreCoreClient`): composes `WasmRuntimeLoader`, `WasmCommandBridge`, and `DeltaScoreCache` to implement the frozen cross-domain `ScoreCorePort` facade (`04a` Section 5.4). Guarantees **zero** WASM calls from `getScore()` / `getHistoryMeta()` (served synchronously from local cache).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Segregated Domain-Owned Interfaces (Strict ISP: Max 4 Methods; Strict DIP)

Every domain-owned interface in `pkg/core` and every internal collaborator interface in `web/src/core-client/` obeys **ISP ($\le 4$ methods)** and **DIP** (owned by the consumer/domain, never by infrastructure):

| Interface | Package / Layer | Methods ($\le 4$) | Role & Consumers |
| :--- | :--- | :---: | :--- |
| `Specification[T any]` | `pkg/core` | **1**: `IsSatisfiedBy(candidate T) error` | Composable pure domain invariant predicates (`BarCapacitySpec`, `UniqueIDSpec`, `PitchBoundsSpec`, `ScoreInvariantSpec`). |
| `RestDecompositionStrategy` | `pkg/core` | **2**: `Supports(ts TimeSignature, start, end Fraction) bool`, `Decompose(origin, start, end, beatUnit Fraction) []Fraction` | Strategy port decoupling dyadic Western beat-alignment from generalized non-dyadic (`5/10`, `8/10`) gap filling. |
| `Command` | `pkg/core` | **2**: `CommandType() CommandKind`, `Validate() error` | Polymorphic value-object contract for all 14 pure AST commands. |
| `CommandDispatcher` | `pkg/core` | **3**: `Dispatch(cmd Command) (DispatchOutcome, error)`, `Undo() (DispatchOutcome, error)`, `Redo() (DispatchOutcome, error)` | Consumed by `cmd/jiwa-cli` replay and `cmd/jiwa-wasm` command handlers. |
| `SessionLifecycle` | `pkg/core` | **3**: `Snapshot() *Score`, `HistoryMeta() HistoryMeta`, `MarkClean() HistoryMeta` | Consumed by `cmd/jiwa-wasm` session inspection & clean-marking. |
| `ScoreCodec` | `pkg/core` | **2**: `EncodeScore(s *Score) ([]byte, error)`, `DecodeScore(raw []byte) (*Score, error)` | Consumed by `Session.ExportJSON`/`LoadJSON` and `cmd/jiwa-cli`. |
| `PlaybackCompiler` | `pkg/core` | **1**: `Compile(s *Score, revision int) (PlaybackPlan, error)` | Consumed by `Session.CompilePlayback` and `cmd/jiwa-cli compile-playback`. |
| `WasmRuntimeLoader` | `web/src/core-client` | **2**: `load(): Promise<WasmCommandBridge>`, `dispose(): void` | Isolates `Go` / `WebAssembly.instantiateStreaming` boot mechanics for Vitest mocking. |
| `WasmCommandBridge` | `web/src/core-client` | **3**: `call(method: WasmMethod, arg?: string): string`, `isReady(): boolean`, `release(): void` | Isolates raw `globalThis.__jiwaCore` string IPC. |
| `DeltaScoreCache` | `web/src/core-client` | **3**: `current(): ScoreDTO`, `applyDelta(delta: ScoreDelta): ScoreDTO`, `replace(score: ScoreDTO): ScoreDTO` | Pure unit-testable `O(k)` immutable snapshot cache. |

> **Cross-Domain Facade Alignment:** `WasmScoreCoreClient` in `web/src/core-client/wasmClient.ts` composes `WasmRuntimeLoader`, `WasmCommandBridge`, and `DeltaScoreCache` to implement the frozen cross-domain `ScoreCorePort` contract declared in `04a-trd-i-c4.md` Section 5.4 (`web/src/contracts/ports.ts`).

### 4.2 Exact Go & JSON Command Envelope Schema

All 14 commands serialize identically over `cmd/jiwa-cli` replay scripts and `cmd/jiwa-wasm` `dispatch(cmdJson)`:

```go
// pkg/core/commands.go — Wire envelope decoded into concrete Command implementations
type CommandEnvelope struct {
    Type             CommandKind `json:"type"`
    MeasureID        string      `json:"measureId,omitempty"`
    VoiceID          string      `json:"voiceId,omitempty"`
    EventID          string      `json:"eventId,omitempty"`
    AfterMeasureID   string      `json:"afterMeasureId,omitempty"`
    Offset           *Fraction   `json:"offset,omitempty"`
    Kind             EventKind   `json:"kind,omitempty"`
    Duration         *Fraction   `json:"duration,omitempty"`
    Pitch            *Pitch      `json:"pitch,omitempty"`
    PitchInput       *PitchInput `json:"pitchInput,omitempty"` // Optional auto-octave step { "step": "G" }
    DiatonicSteps    int         `json:"diatonicSteps,omitempty"`
    Octaves          int         `json:"octaves,omitempty"`
    Alter            *int        `json:"alter,omitempty"`
    Beats            int         `json:"beats,omitempty"`
    BeatType         int         `json:"beatType,omitempty"`
    CapacityOverride *Fraction   `json:"capacityOverride"` // Explicit null clears pickup on SetPickupDuration
    Fifths           *int        `json:"fifths,omitempty"`
    Mode             string      `json:"mode,omitempty"`
    BPM              int         `json:"bpm,omitempty"`
    Title            *string     `json:"title,omitempty"`
    Composer         *string     `json:"composer,omitempty"`
}
```

- **Note on `SetPickupDuration`:** Uses explicit JSON presence / `null` semantics (`CapacityOverride == nil` clears pickup override on Bar 0; non-nil validates `0 < cap < BarDuration`).
- **Note on `PutEvent` / `AppendMeasureAndPutEvent`:** When `kind == "note"`, accepts either explicit `pitch` (exact spelled pitch) OR `pitchInput: { "step": "A".."G" }` (causing `pkg/core` to resolve tie-free nearest octave and key-signature diatonic `alter` identically in both CLI and browser WASM).

### 4.3 `cmd/jiwa-cli` Replay Script Schema (Parity Oracle Input)

```json
{
  "initialScore": null,
  "ops": [
    { "op": "dispatch", "command": { "type": "SetTimeSignature", "beats": 3, "beatType": 4 } },
    { "op": "dispatch", "command": { "type": "SetPickupDuration", "capacityOverride": { "num": 1, "den": 4 } } },
    { "op": "dispatch", "command": { "type": "PutEvent", "measureId": "m_1", "voiceId": "v_1", "offset": { "num": 0, "den": 1 }, "kind": "note", "duration": { "num": 1, "den": 8 }, "pitchInput": { "step": "G" } } },
    { "op": "undo" },
    { "op": "redo" }
  ]
}
```

---

## 5. 12-Factor App / Agent Compliance

| Factor / Agent Principle | Concrete Enforcement in `score-core` |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single Go module `github.com/jiwa/jiwa` (`go 1.27`), **zero** external Go module dependencies (`go.mod` stdlib-only); `wasm_exec.js` synced from active `GOROOT`. |
| **III. Config** | `WasmRuntimeLoader` accepts configurable asset URLs (`wasmUrl`, `wasmExecUrl`, defaulting to `/jiwa-core.wasm` and `/wasm_exec.js`); zero hardcoded hosts, zero env secrets. |
| **IV & V. Backing Services / Build-Release-Run** | Zero external network or storage services; reproducible static artifact `web/public/jiwa-core.wasm` (`< 2.0 MB` gz) + native `jiwa-cli` compiled from identical `pkg/core` sources. |
| **VI. Stateless Processes** | `pkg/core` functions (`Score.Apply`, `PlaybackCompiler.Compile`, `CanonicalJSONCodec.DecodeScore`, `ScoreInvariantSpec.IsSatisfiedBy`) are 100% pure/stateless with zero package-level mutable state. Mutable session history is confined strictly to explicit `Session` instances. |
| **IX. Disposability** | `cmd/jiwa-wasm` releases every `js.Func` and terminates its runtime cleanly via `dispose()`; `cmd/jiwa-cli` exits deterministically with `0` (success) or `1` (typed JSON error). |
| **X. Dev/Prod Parity** | Identical `pkg/core` code compiled natively (`go test -race`, `cmd/jiwa-cli`) and to browser WASM (`cmd/jiwa-wasm`), verified byte-for-byte across all 4 golden fixtures (`AC-13`). |
| **XI. Structured Logs** | `pkg/core` performs zero logging (`0` `fmt.Print` / `log` calls); `cmd/jiwa-cli` emits machine-readable JSON on stdout and structured `DomainError` JSON on stderr. |
| **12-Factor Agent Readiness** | Every mutation is a self-validating, invertible JSON `Command` over deterministic `m_`/`v_`/`e_` IDs with structured `DomainError` feedback (`ErrBarOverflow` includes exact `remainingCapacity`)—enabling Epic 3 LLM/MCP score editing with zero AST changes. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core type in `pkg/core` owns its own invariant-enforcing behavior (**zero anemic 0-method data structs**):

- **Aggregate Root (`Score` & `Session`):**
  - `Score` owns all canonical musical state and exposes `Apply(cmd Command)`, `EffectiveCapacity(measureIdx int) Fraction`, `MetricOrigin(measureIdx int) Fraction`, `ActiveTimeSignature(measureIdx int) TimeSignature`, `ActiveKeySignature(measureIdx int) KeySignature`, `ActiveTempo(measureIdx int) Tempo`, `ResolveNearestOctave(measureIdx int, offset Fraction, step PitchStep) Pitch`, `FindMeasureIndex(id NodeID) (int, bool)`, `MintID(prefix string) NodeID`, `Validate() error`, and `Clone() *Score`. External packages (`cmd/jiwa-cli`, `cmd/jiwa-wasm`) **never** mutate `Score` struct fields directly; all edits enter via `Session.Dispatch(cmd)`.
  - `Session` encapsulates history state (`score`, `undoStack`, `redoStack`, `revision`, `cleanRevision`, `revisionSeq`) and exposes `Dispatch(cmd)`, `Undo()`, `Redo()`, `LoadJSON(raw)`, `ExportJSON()`, `CompilePlayback()`, `MarkClean()`, `HistoryMeta()`, and `Snapshot()`.
- **Entities (`Measure`, `Voice`, `Event`):**
  - `Measure`: `PrimaryVoice() (*Voice, error)`, `FindVoice(id NodeID) (*Voice, error)`, `Clone() Measure`, `Validate(capacity Fraction) error`.
  - `Voice`: `TotalDuration() (Fraction, error)`, `OffsetOf(id NodeID) (Fraction, int, bool)`, `HasNotesPast(limit Fraction) (bool, Fraction, Event)`, `LastNoteBefore(offset Fraction) (Pitch, bool)`, `NormalizeGaps(ts TimeSignature, origin, cap Fraction, pinned []PinnedSpan, decomposer *RestDecomposer, mint func() NodeID) (Voice, error)`, `Clone() Voice`.
  - `Event`: `IsNote() bool`, `IsRest() bool`, `Validate() error`, `WithPitch(p Pitch) (Event, error)`, `WithDuration(d Fraction) (Event, error)`, `Clone() Event`.
- **Immutable Value Objects (`Fraction`, `Pitch`, `TimeSignature`, `KeySignature`, `Tempo`, `MeasureMeta`, `NodeID`, `ScorePatch`):**
  - `Fraction`: `Add`, `Sub`, `Mul`, `Div`, `Cmp`, `Equal`, `IsZero`, `IsPositive`, `IsMultipleOf`, `Validate`, `String`.
  - `Pitch`: `MIDI() int`, `DiatonicPosition() int`, `WithAlter(alter int) (Pitch, error)`, `TransposeOctaves(delta int) Pitch`, `TransposeDiatonic(steps int, key KeySignature) Pitch`, `Validate() error`.
  - `TimeSignature`: `BarDuration() Fraction`, `BeatUnit() Fraction`, `IsDyadic() bool`, `Validate() error`.
  - `KeySignature`: `DiatonicAlter(step PitchStep) int`, `Validate() error`.
  - `Tempo`: `BeatToSeconds(beat Fraction) float64`, `Validate() error`.
  - `MeasureMeta`: `EffectiveCapacity(ts TimeSignature) Fraction`, `MetricOrigin(ts TimeSignature) Fraction`, `IsPickup() bool`.
  - `NodeID`: `Prefix() string`, `NumericSuffix() (uint64, error)`, `Validate() error`.
  - `ScorePatch`: `ApplyForward(s *Score) *Score`, `ApplyReverse(s *Score) *Score`, `ToScoreDelta(s *Score) ScoreDelta`.
- **Specification Pattern (`Specification[T]`):**
  - `CompositeSpec[T]` composes `BarCapacitySpec`, `UniqueIDSpec`, `PitchBoundsSpec`, and `ScoreHeaderSpec` into `ScoreInvariantSpec`, executed both on `.jiwa.json` decode (`AC-12`) and post-mutation inside `Score.Apply` (Stage 4 of the atomic pipeline).
- **Strategy Pattern (`RestDecompositionStrategy`):**
  - `RestDecomposer` dispatches between `DyadicRestStrategy` (beat-boundary-safe Western rests across `4/4, 3/4, 2/4, 6/8, 7/8`, pickups) and `NonDyadicRestStrategy` (guaranteed-terminating beat-unit + exact rational residual decomposition for `5/10`, `8/10`, and arbitrary `Beats/BeatType` meters).
- **Command Pattern + Factory (`Command` & `ScoreFactory`):**
  - Each of the 14 command structs implements `CommandType()` and self-validating `Validate() error`, decoded uniformly from `CommandEnvelope` JSON.
  - `ScoreFactory` (`NewDefaultScore()`, `NewScoreWithConfig(cfg)`) guarantees every freshly minted score starts valid under `ScoreInvariantSpec` with deterministic initial IDs (`m_1..m_4`, `p_1`, `s_1`, `v_1..v_4`, `e_1..e_4`, `NextID = 15`).

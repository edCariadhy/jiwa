# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `score-core`  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: true` (inherited from `04a-trd-i-c4.md` / `02b-epic-prd.md`)  
> **Exclusive Write Scope:** `go.mod`, `docs/ontology.cue` (Go domain registrations per `04a` Section 5), `pkg/core/**`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/**`, `web/src/core-client/**`, `web/public/jiwa-core.wasm`, `web/public/wasm_exec.js`  
> **Read-Only Contract Dependency:** `web/src/contracts/**` (frozen verbatim in `04a-trd-i-c4.md` Section 6.4)

---

## 1. First-Principles Domain Invariants

Before any wire format, WASM bridge, XML parser, or CLI subcommand is considered, `score-core` is governed by **ten irreducible musical-semantics invariants** spanning 8 acyclic pure-Go domains (`measure`, `note`, `score`, `session`, `playback`, `lint`, `dsl`, `musicxml`).

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time ($\mathbb{Q}$, Zero Floating-Point Semantics):**
   - Every duration (including dotted durations $\frac{3}{2}, \frac{3}{4}, \frac{3}{8}, \frac{3}{16}, \frac{3}{32}$ and double-dotted $\frac{7}{8}, \frac{7}{16}$), measure capacity, pickup override, span onset, voice-leading overlap interval, MusicXML `<divisions>` conversion, and playback beat offset is an immutable reduced rational $f = \frac{p}{q} \in \mathbb{Q}$ (`measure.Fraction{Num, Den int64}`):
     $$q > 0 \;\land\; \gcd(|p|, q) = 1 \;\land\; (p = 0 \implies q = 1)$$
   - `float32` and `float64` are **strictly forbidden** across `measure`, `note`, `score`, `lint`, `dsl`, and `musicxml` (including moving Epic 1's `Tempo.BeatToSeconds` out of `pkg/core/score` into `pkg/core/playback`). IEEE-754 `float64` is permitted **solely** on one-way second-converted output fields of `playback.Plan`, `playback.TimedEvent`, `playback.PlayheadSpan`, and `playback.MeasureSpan`.
2. **Multistaff Measure Capacity Conservation & Vertical Alignment:**
   - A `Score` has $\ge 1$ `Part`s; each `Part` has `Role ∈ {"soprano","alto","tenor","bass","piano","melody"}` and $1..2$ `Staff`s (`piano` has 2 staves: `treble` + `bass`); each `Staff` has `Clef ∈ {"treble","treble-8vb","alto","tenor","bass"}`.
   - Every `Staff` maintains strict 1:1 measure alignment with `Score.MeasureMap` (`len(Staff.Measures) == len(MeasureMap)` and `Staff.Measures[i].MeasureID == MeasureMap[i].MeasureID` for all $i$).
   - Every `Measure` owns $1..2$ `Voice`s (`voices[0]` mandatory, optional `voices[1]`). Every voice in every staff satisfies exact capacity conservation:
     $$\forall p \in \text{Parts},\; \forall s \in p.\text{Staves},\; \forall i \in [0..M-1],\; \forall v \in s.\text{Measures}[i].\text{Voices}:\quad \sum_{e \in v.\text{Events}} e.\text{Duration} = \text{EffectiveCapacity}(i)$$
   - Bar $0$ may carry an anacrusis `CapacityOverride` $0 < c_0 < \text{BarDuration}(0)$; for all $i > 0$, `CapacityOverride == nil`. `len(MeasureMap) >= 1` always (no artificial upper bar cap).
3. **Full 88-Key Sounding Pitch, Clef-Aware Nearest Octave & Lyric Invariants:**
   - Every pitched `Note` stores canonical **sounding spelled pitch** `note.Pitch{Step ∈ {C..B}, Alter ∈ [-2..+2], Octave}` with:
     $$\text{MIDI}(s, a, o) = (o + 1)\cdot 12 + \text{semitone}(s) + a \in [21, 108] \quad (\text{A0}..\text{C8})$$
   - Clefs never mutate canonical sounding pitches (e.g., Tenor `treble-8vb` stores sounding `Bb3` = MIDI `58`, never shifted down an extra octave).
   - Clef-aware `NearestOctave(prev, step, key, defaultOctave)` uses clef default octave (`treble -> 4`, `treble-8vb -> 3`, `alto -> 4`, `tenor -> 3`, `bass -> 3`) when no prior note exists on that `(staff, voiceSlot)`, and otherwise minimizes diatonic staff distance $|\text{pos}(s, o) - \text{pos}(s_{\text{prev}}, o_{\text{prev}})| \in \{0, 1, 2, 3\}$ clamped to $[21, 108]$.
   - `Event.Lyrics []Lyric` enforces `Verse ∈ [1..4]`, `Syllabic ∈ {"single","begin","middle","end"}`, unique `Verse` per event, and is **strictly forbidden** on `kind == "rest"` and on any `eventId` referenced as `Tie.EndEventID`.
4. **Deterministic Monotonic Identity & v1.0 Lossless Upgrade:**
   - Every structural node owns a globally unique `NodeID` matching `^[a-z]+_[1-9][0-9]*$` with strictly positive numeric suffix `< Score.NextID`: `m_` (measure), `p_` (part), `s_` (staff), `v_` (voice), `e_` (event), `t_` (tie), `sl_` (slur), `dyn_` (dynamic), `hp_` (hairpin).
   - Decoding Epic 1 `.jiwa.json` `"1.0"` upgrades in memory to `"2.0"` (`Part.Role = "melody"`, `Part.ShortName = "Mel"`, `Spans = nil`) while preserving **100%** of original `NodeID`s, `NextID`, pitches, and rational durations (`AC-2`). Saving always writes `"2.0"`.
5. **Score-Level Span Integrity & Automatic Stage-4 `reconcileSpans`:**
   - Every `Span` in `Score.Spans` references live `EventID`s on `Span.StaffID` with globally unique `SpanID`:
     - **`tie` (`t_`):** `StartEventID` and `EndEventID` are pitched notes on the same `(StaffID, VoiceSlot)` with identical sounding `Pitch.MIDI()`, exact rational contiguity ($\text{EndBeat}(\text{start}) = \text{OnsetBeat}(\text{end})$ across score timeline), and non-branching degree ($\le 1$ incoming and $\le 1$ outgoing tie per event).
     - **`slur` (`sl_`):** `StartEventID` and `EndEventID` are pitched notes on `(StaffID, VoiceSlot)` with $\text{OnsetBeat}(\text{start}) < \text{OnsetBeat}(\text{end})$.
     - **`dynamic` (`dyn_`):** `StartEventID` exists on `StaffID` with `Level ∈ {"pp","p","mp","mf","f","ff"}`; at most 1 dynamic per `(StaffID, StartEventID)`.
     - **`hairpin` (`hp_`):** `StartEventID` and `EndEventID` exist on `StaffID` with $\text{OnsetBeat}(\text{start}) < \text{OnsetBeat}(\text{end})$, `Direction ∈ {"cresc","dim"}`, and non-overlapping intervals per `StaffID`.
   - Before `Score.Validate()`, Stage 4 of `Score.Apply` runs deterministic `reconcileSpans`: any span whose endpoint was deleted, converted to rest, lost contiguity or pitch equality (for `tie`), or inverted temporal order is pruned automatically, and any lyric on a `Tie.EndEventID` is stripped (`AC-3`).
6. **Atomic Flow Auto-Tie, `BatchCommand` & Voicing Transform Laws:**
   - `PutEventCommand{AutoTie: true}` splits any note overflowing `EffectiveCapacity(m)` across barlines (auto-appending measures synchronized across all parts/staves if needed), mints contiguous `Tie` spans, and suppresses lyrics on continuations — all within **1 atomic `Patch`** and **1 undo step** (`AC-3`).
   - `BatchCommand` executes a sequence of commands on a single CoW working `Score`, runs `reconcileSpans` **once** at the end (preserving batch-transposed ties!), validates once, and collapses into **1 atomic `Patch`**.
   - `ApplyVoicingTransform` operates strictly on aligned SATB vocal `VerticalSlice`(s) with $\ge 3$ pitched notes (excluding Piano, rests, and tied continuations), locks Soprano sounding pitch $p_S$ strictly invariant, maintains strict non-crossing choral order $p_B \le p_T \le p_A \le p_S$, locks Bass $p_B$ when `pedalLock == true`, guarantees idempotent `Close -> Open -> Close == Close` (`AC-9`), and commits as **1 atomic `Patch`**.
7. **"Silence = Good" Choral Linter Invariant (`pkg/core/lint`):**
   - Operates strictly on sounding SATB vocal parts (`Role ∈ {"soprano","alto","tenor","bass"}`; ignores `piano`/`melody` and rests).
   - **Tessitura bounds (silent inside range):** Soprano `[60..79]` (`C4..G5`, sustained `G5 >= 3/4` -> `TESSITURA_STRAIN`), Alto `[55..74]` (`G3..D5`), Tenor `[48..67]` (`C3..G4`, sustained `G4 >= 3/4` -> `TESSITURA_STRAIN`), Bass `[41..62]` (`F2..D4`). Tied chains coalesce and emit at most **1** diagnostic anchored on head `eventId`.
   - **Voice-Leading (exact rational coalesced note spans):**
     - `PARALLEL_FIFTH` ($d_1 \bmod 12 = 7 \land d_2 \bmod 12 = 7, d_1, d_2 > 0$, excluding diminished 5ths) and `PARALLEL_OCTAVE` ($d_1 \bmod 12 = 0 \land d_2 \bmod 12 = 0$) across all 6 vocal pairs require **zero intervening rests**, **both voices moving** ($\Delta u \neq 0 \land \Delta l \neq 0$), and **same motion direction** ($\text{sign}(\Delta u) = \text{sign}(\Delta l)$). Repeated chords, unison repetitions, oblique motion, contrary motion, and `P5 -> d5` emit **`0`** diagnostics.
     - `VOICE_CROSSING` checks adjacent pairs `(S,A)`, `(A,T)`, `(T,B)` strictly for $p_U < p_L$ over non-empty rational overlap (unisons $p_U = p_L$ are silent).
8. **Deterministic Multi-Part Playback Projection (`pkg/core/playback`):**
   - Coalesces every tie chain into **1** sustained `TimedEvent` (`DurationBeat = sum(chain)`, `TiedEventIDs`) while emitting 1:1 `PlayheadSpan`s for every note, rest, and tied continuation (`TiedFromID`), plus gapless `MeasureSpan`s with `BeatDurationSec`.
   - Resolves per-staff dynamics (`pp=38, p=54, mp=70, mf=86, f=102, ff=116`, default `mf=86`) and exact rational linear hairpin interpolation (`Velocity -> EndVelocity`).
   - Deterministic FNV-64a humanization (`hash/fnv.New64a`, zero `math/rand`) yields byte-identical JSON across CLI and WASM (`AC-13`, `AC-19`).
9. **Pure Atomic Reducer Transition Law & Zero-Mutation Error Guarantee:**
   $$\text{Apply}: \text{Score}_t \times \text{Command} \longrightarrow (\text{Score}_{t+1} \times \text{Patch} \times \text{AffectedIDs} \times \text{CreatedID}) \;\cup\; \text{DomainError}$$
   $$\text{Reduce}: \text{Session}_t \times \text{Op} \longrightarrow (\text{Session}_{t+1} \times \text{Outcome}) \;\cup\; \text{DomainError}$$
   - On any `DomainError`, `DslSyntaxError`, invalid `.jiwa.json`, corrupt `.musicxml`, or invalid/oversized `#s=...` link, $\text{Score}_t$, `NextID`, `revision`, `undoStack`, and `redoStack` remain **byte-for-byte unchanged**.
   - Executing $N$ commands, $N$ `Undo()`s, and $N$ `Redo()`s reproduces **byte-identical** canonical `.jiwa.json` v2.0. Dispatching a mutating command when `len(redoStack) > 0` truncates `redoStack = nil` and increments strictly monotonic `revisionSeq`.
10. **Bounded Deterministic Interop (`pkg/core/dsl`, `pkg/core/musicxml`, `JW1`):**
    - `dsl.Parse` produces a single atomic `BatchCommand` or returns `{Column, Token, Message}` (`ErrDslSyntax`) with `0` AST mutation (`AC-10`).
    - `musicxml.Import` enforces exact `<divisions>` rational conversion (`Fraction(d, 4*divisions)`), rejects `<score-timewise>` and `.mxl` ZIP (`ErrUnsupportedMusicXML`), and converts unsupported tags into deterministically sorted non-fatal `MusicXMLWarning[]` without ever breaking bar capacities (`AC-18`).
    - `RehearsalLinkCodec` (`JW1`, `compress/flate` level 9 + `base64.RawURLEncoding`) enforces `MAX_REHEARSAL_HASH_CHARS = 4096` on encode (`ErrPayloadTooLarge`) and `MAX_DECOMPRESS_BYTES = 262144` (`256 KB` `io.LimitReader`) + `Score.Validate()` on decode (`AC-17`).

### 1.2 Layer 3 Pure Reducer & Multistaff Session State Machine

![05a score-core State Machine](../../diagrams/05a-score-core-state.excalidraw.svg)

> **Editable Source:** [`../../diagrams/05a-score-core-state.excalidraw`](../../diagrams/05a-score-core-state.excalidraw)

| Current State | Operation / Trigger | Guard Condition | Pure Transition Action | Next State |
| :--- | :--- | :--- | :--- | :--- |
| `Uninitialized` | `NewSession()` / `NewPreset(p)` | Valid preset (`satb-choir`, `satb-piano`, `single-melody`) | Mint canonical v2.0 `Score` via `ScoreFactory`; `rev=0`, `cleanRev=0`, `revSeq=0`, empty stacks | `CleanSynced` |
| `Uninitialized` | `LoadJSON` / `ImportMusicXML` / `DecodeRehearsalLink` | Codec decodes & `Score.Validate() == nil` | Install validated v2.0 `Score` (v1 auto-upgraded preserving IDs), clear stacks, `rev=0`, `cleanRev=0` | `CleanSynced` |
| `CleanSynced` | `Dispatch(cmd \| Batch)` / `ParseDslAndApply(req)` | 5-stage `Score.Apply` returns `ok && changed == true` | `rev = ++revSeq`; push `historyEntry{prevRev, rev, patch}` to `undoStack`; `redoStack = nil`; run `lint.Analyze` | `DirtyActive` |
| `DirtyActive` | `Dispatch(cmd \| Batch)` / `ParseDslAndApply(req)` | 5-stage `Score.Apply` returns `ok && changed == true` | `rev = ++revSeq`; push `historyEntry` to `undoStack`; run `lint.Analyze` | `DirtyActive` |
| `DirtyActive` | `MarkClean()` | Always valid | `cleanRev = rev` (`isDirty = false`) | `CleanSaved` |
| `DirtyActive` | `Undo()` | `len(undoStack) > 0` | Pop `entry`; `patch.ApplyReverse(score)`; push to `redoStack`; `rev = entry.beforeRev`; run `lint.Analyze` | `CleanSaved` if `rev == cleanRev`, else `UndoRedoWindow` |
| `UndoRedoWindow` | `Undo()` | `len(undoStack) > 0` | Pop `entry`; `patch.ApplyReverse(score)`; push to `redoStack`; `rev = entry.beforeRev`; run `lint.Analyze` | `CleanSaved` if `rev == cleanRev`, else `UndoRedoWindow` |
| `UndoRedoWindow` | `Redo()` | `len(redoStack) > 0` | Pop `entry`; `patch.ApplyForward(score)`; push to `undoStack`; `rev = entry.afterRev`; run `lint.Analyze` | `CleanSaved` if `rev == cleanRev`, `DirtyActive` if `len(redoStack) == 0`, else `UndoRedoWindow` |
| `UndoRedoWindow` | `Dispatch` / `ParseDslAndApply` | `ok && changed == true` | **Truncate `redoStack = nil`**; `rev = ++revSeq`; push `historyEntry` to `undoStack`; run `lint.Analyze` | `DirtyActive` |
| `UndoRedoWindow` | `MarkClean()` | Always valid | `cleanRev = rev` (`isDirty = false`) | `CleanSaved` |
| `CleanSaved` | `Dispatch` / `ParseDslAndApply` | `ok && changed == true` | Truncate `redoStack = nil`; `rev = ++revSeq` (`!= cleanRev`); push `historyEntry` to `undoStack` | `DirtyActive` |
| `CleanSaved` | `Undo()` / `Redo()` | Matching stack non-empty | Apply reverse/forward `Patch`; `rev` diverges from `cleanRev` (`isDirty = true`) | `UndoRedoWindow` |
| Any Active State | `NewPreset` / `LoadJSON` / `ImportMusicXML` / `DecodeRehearsalLink` | Codec decodes & `Score.Validate() == nil` | Replace active `Score`, clear `undo`/`redo`, `rev=0`, `cleanRev=0`, `revSeq=0`, return `FullScoreReset = true` | `CleanSynced` |
| Any Active State | Any mutating op or codec load | Returns `DomainError` / `DslSyntaxError` OR `changed == false` | **Zero-Mutation Self-Loop:** discard CoW clone; `Score`, `NextID`, `rev`, `undoStack`, `redoStack` untouched | *(Self — unchanged)* |
| Any Active State | `CompilePlayback` / `Lint` / `ExportJSON` / `ExportMusicXML` / `EncodeRehearsalLink` | Always valid | Side-effect-free pure projection | *(Self — unchanged)* |
| Any Active State | `Dispose()` | WASM lifecycle teardown | Release all `js.Func`, delete `globalThis.__jiwaCore`, null `handler`, close `done` channel | `Disposed` |

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core`)

All 8 packages under `pkg/core/` import **Go 1.27 standard library only** (`0` external dependencies in `go.mod`, `0` `syscall/js`, `0` `os`/`net`/`time`/`math/rand`/`crypto/rand`).

### 2.1 8-Domain Acyclic Package DAG & Ontology Compliance

| Package | Allowed Internal Imports | Forbidden Types | Core Responsibilities & Files |
| :--- | :--- | :--- | :--- |
| `pkg/core/measure` | *(none)* | `float32`, `float64` | `fraction.go` (overflow-safe `Fraction`, `DecomposeWestern()` for dotted `3/2..3/32`, `7/8`, `7/16`), `meter.go` (`TimeSignature`, `IsCompound()` for `6/8, 9/8, 12/8`, `CompoundBeatUnit()`). |
| `pkg/core/note` | `measure` | `float32`, `float64` | `pitch.go` (`A0..C8` `[21..108]`, clef-aware `NearestOctave(prev, step, key, defaultOctave)`, `PitchFromMIDI`, `KeySignature`), `event.go` (`Event`, `Lyric`, `SyllabicKind`, `WithLyrics`), `voice.go` (`Voice`, `NormalizeGaps`, `LastNoteBefore`), `rests.go` (`RestDecompositionStrategy`, compound-aware `DyadicRestStrategy`, `NonDyadicRestStrategy`). |
| `pkg/core/score` | `measure`, `note` | `float32`, `float64` | `score.go` (v2.0 `Score` Aggregate Root, `Part.ShortName`/`Role`, 5 clefs, `Tempo` without `float64`, `ScoreFactory` presets), `id.go` (`m_, p_, s_, v_, e_, t_, sl_, dyn_, hp_`), `errors.go` (16 `DomainErrorCode`s), `span.go` (`Span`, `SpanKind`, `DynamicLevel`, `HairpinDirection`, `reconcileSpans`), `validate.go` (`Specification[T]` multistaff + span invariants), `command.go` (25 `Command` types + `BatchCommand`), `apply_event.go`, `apply_score.go`, `apply_voicing.go` (`ApplyVoicingTransform`), `delta.go` (invertible multistaff `Patch` + `O(k)` `Delta`), `codec.go` (`.jiwa.json` v1->v2 lossless codec), `rehearsal_link.go` (`RehearsalLinkCodec` `JW1` + `4096`-char/`256 KB` caps). |
| `pkg/core/session` | `score` | `float32`, `float64` | `session.go` (`Session` Aggregate Root: `NewPreset`, `Dispatch`, `Undo`, `Redo`, `LoadScore`, `LoadJSON`, `ExportJSON`, `MarkClean`, `HistoryMeta`). |
| `pkg/core/playback` | `measure`, `note`, `score` | *(seconds output fields allowlisted only)* | `playback.go` (`DefaultPlaybackCompiler`, `BeatToSeconds`, tie coalescing per `(part, staff, voiceSlot, midiPitch)`, 1:1 `PlayheadSpan`s, gapless `MeasureSpan`s, `pp..ff` & exact rational hairpin interpolation, FNV-64a deterministic humanization). |
| `pkg/core/lint` | `measure`, `note`, `score` | `float32`, `float64` | `lint.go` (`ChoralLinter`, `Diagnostic`, `LintCode`, `LintSeverity`, exact rational coalesced note spans, tessitura + strain + `∥5` + `∥8` + `VOICE_CROSSING` rules, `< 1ms` SLA). |
| `pkg/core/dsl` | `measure`, `note`, `score` | `float32`, `float64` | `dsl.go` (`DslParser`, `ParseRequest`, `SyntaxError`, Note-DSL tokenizer/resolver with scale degrees + sticky duration + Flow Auto-Tie + dynamics + barlines, `L:` Lyric Strip skipping rests & `tieStop` notes, compiling to 1 `score.BatchCommand`). |
| `pkg/core/musicxml` | `measure`, `note`, `score` | `float32`, `float64` | `codec.go`, `import.go`, `export.go` (`MusicXMLCodec`, `Warning`, `WarningCode`, `ImportResult`, bounded `<score-partwise>` importer/exporter with `encoding/xml`, exact `<divisions>` fractions, `<backup>`/`<forward>`, `<transpose>`, sorted warnings). |

> **Ontology & Static Purity Lockstep (`docs/ontology.cue` & `pkg/core/purity_test.go`):**
> During Stage 5 (`SC-01`), `score-core` applies the exact `docs/ontology.cue` delta frozen in `04a-trd-i-c4.md` Section 5, moves `BeatToSeconds` from `pkg/core/score/score.go` to `pkg/core/playback/playback.go` (so `pkg/core/score` contains zero `float64` references), and updates `pkg/core/purity_test.go` to audit all 8 domains, `floatFieldAllowlist` (`Plan.TotalDurationSec`, `TimedEvent.StartSec/DurationSec`, `PlayheadSpan.StartSec/DurationSec`, `MeasureSpan.StartSec/DurationSec/BeatDurationSec`), ISP (`<= 4` methods), and anti-anemic receiver counts (`>= 1` method on all domain entities/value objects/services).

### 2.2 Dotted Durations, Compound Rests & Full 88-Key Pitch Evolution (`measure` + `note`)

1. **`measure.Fraction.DecomposeWestern()`:**
   - Identifies whether a canonical positive fraction represents a single Western notation value (`1/1, 1/2, 1/4, 1/8, 1/16, 1/32` with `dots=0`; `3/2, 3/4, 3/8, 3/16, 3/32` with `dots=1`; `7/8, 7/16, 7/32` with `dots=2`), returning `(baseDen int64, dots int, ok bool)`.
   - Keeps AST durations strictly as reduced `Fraction`s with zero redundant `dots` field.
2. **Compound Meter Awareness (`measure.TimeSignature` + `note.RestDecomposer`):**
   - `TimeSignature.IsCompound()` returns true when `BeatType == 8 && Beats >= 6 && Beats%3 == 0` (`6/8, 9/8, 12/8`).
   - In compound meters (`6/8, 9/8, 12/8`), `DyadicRestStrategy` includes `3/8` aligned on multiples of `3/8` (e.g., `6/8` empty bar decomposes cleanly as `[3/8, 3/8]` or after `Note(1/8)` at `0/1` -> `[1/8, 1/8, 3/8]` without crossing the compound midpoint `3/8`; existing Epic 1 `4/4, 3/4, 2/4, 7/8, 5/10, 8/10` outputs remain 100% preserved!).
   - *Backward Compatibility Check for Epic 1 `bar-auto-rest-fill.fixture.json`*: Verify Epic 1's `6/8` fixture expectations (`[1/2, 1/4]` vs `[3/8, 3/8]`) before altering `DecomposeRests`! If Epic 1's `bar-auto-rest-fill.fixture.json` asserts `[1/2, 1/4]` for `6/8`, keep `DecomposeRests` 100% backward-compatible with Epic 1 golden tests while allowing dotted notes (`3/8, 3/4, 3/2, 3/16`) freely in `PutEvent`/`SetEventDuration` and decomposing rests on compound beats only when explicitly consistent with Epic 1 tests (SWE checks `pkg/core/note/rests_test.go` in `SC-02`).
3. **88-Key Pitch Bounds & Clef-Aware `NearestOctave` (`note.Pitch`):**
   - Expand `MinMIDIPitch = 21` (`A0`) and `MaxMIDIPitch = 108` (`C8`).
   - Add `DefaultOctaveForClef(clef string) int`: `treble -> 4`, `treble-8vb -> 3`, `alto -> 4`, `tenor -> 3`, `bass -> 3`.
   - Evolve `NearestOctave(prev *Pitch, step PitchStep, key KeySignature, defaultOctave int) Pitch` (with `defaultOctave <= 0` defaulting to `4` for Epic 1 call compatibility).
   - Add `PitchFromMIDI(midi int, key KeySignature) Pitch` for deterministic voicing/transposition spelling in the active key (`fifths < 0` prefers flats; `fifths >= 0` prefers sharps).
4. **Structured Lyrics (`note.Lyric`):**
   - `SyllabicKind ∈ {"single", "begin", "middle", "end"}`.
   - `Lyric{Verse int, Text string, Syllabic SyllabicKind}` with `Validate() error` (`Verse ∈ [1..4]`, `Text != ""`, valid `Syllabic`).
   - `Event.Lyrics []Lyric` (`json:"lyrics,omitempty"`). `Event.Validate()` rejects non-empty `Lyrics` on `KindRest` and duplicate `Verse` numbers on the same `Event`.

### 2.3 Multistaff v2.0 AST, Spans, `reconcileSpans` & Complete 25-Command Engine (`pkg/core/score`)

#### Part Roles, Clefs & Ensemble Presets (`ScoreFactory`)
- `PartRole`: `"soprano"`, `"alto"`, `"tenor"`, `"bass"`, `"piano"`, `"melody"`.
- `ClefKind`: `"treble"`, `"treble-8vb"`, `"alto"`, `"tenor"`, `"bass"`. Reject unknown clefs with `ErrInvalidClef`.
- `EnsemblePreset`:
  - `"satb-choir"`: 4 parts (`Soprano`/`S`/`soprano`/`treble`, `Alto`/`A`/`alto`/`treble`, `Tenor`/`T`/`tenor`/`treble-8vb`, `Bass`/`B`/`bass`/`bass`), 4 bars `4/4` C Major `96 BPM` (or configured meter/key/tempo/bars).
  - `"satb-piano"`: SATB Choir + `Piano`/`Pno`/`piano` with 2 staves (`treble`, `bass`).
  - `"single-melody"`: 1 part (`Melody`/`Mel`/`melody`/`treble`), matching Epic 1 layout under `schemaVersion: "2.0"`.

#### Score-Level Spans (`pkg/core/score/span.go`) & Deterministic Stage-4 `reconcileSpans`
```go
type SpanKind string
const (
    SpanTie     SpanKind = "tie"
    SpanSlur    SpanKind = "slur"
    SpanDynamic SpanKind = "dynamic"
    SpanHairpin SpanKind = "hairpin"
)

type Span struct {
    SpanID       NodeID           `json:"spanId"`
    Kind         SpanKind         `json:"kind"`
    StaffID      NodeID           `json:"staffId"`
    VoiceSlot    int              `json:"voiceSlot"`                // 0 or 1 (used by tie, slur)
    StartEventID NodeID           `json:"startEventId"`
    EndEventID   NodeID           `json:"endEventId,omitempty"`     // tie, slur, hairpin
    Level        DynamicLevel     `json:"level,omitempty"`          // dynamic only: pp|p|mp|mf|f|ff
    Direction    HairpinDirection `json:"direction,omitempty"`      // hairpin only: cresc|dim
}
```
- **Timeline Index (`buildEventTimelineIndex`):** Computes exact rational `(measureIdx, onsetBeat, endBeat, staffID, voiceSlot, eventPtr)` for every event in `O(E)` without floats.
- **`reconcileSpans()` (Stage 4, before `Score.Validate()`):**
  1. Walk `s.Spans` in stable original order, retaining a span **iff**:
     - `StartEventID` exists on `StaffID` (and on `VoiceSlot` for `tie`/`slur`).
     - For `tie`: both endpoints are pitched notes on `(StaffID, VoiceSlot)`, `start.Pitch.MIDI() == end.Pitch.MIDI()`, `start.endBeat.Equal(end.onsetBeat)`, and neither endpoint already has an outgoing (`start`) or incoming (`end`) tie in the kept set.
     - For `slur`: both endpoints are pitched notes on `(StaffID, VoiceSlot)` and `start.onsetBeat.Cmp(end.onsetBeat) < 0`.
     - For `dynamic`: `StartEventID` exists on `StaffID` and no earlier kept dynamic shares `(StaffID, StartEventID)`.
     - For `hairpin`: both endpoints exist on `StaffID`, `start.onsetBeat.Cmp(end.onsetBeat) < 0`, and `[start.onsetBeat, end.endBeat)` does not overlap an earlier kept hairpin on `StaffID`.
  2. Collect all surviving `tieStopIDs = {sp.EndEventID | sp.Kind == SpanTie}`. Strip `ev.Lyrics = nil` on any event in `tieStopIDs` (guaranteeing the tied-continuation lyric invariant across edits and Flow Auto-Tie).
  3. Notice why running `reconcileSpans` **once** after a `BatchCommand` loop is critical: if a user selects a tied pair `(e_1 ~ e_2)` and transposes both up a 3rd in 1 `BatchCommand`, both notes have matching new pitches when `reconcileSpans` runs, so the tie survives cleanly!

#### Complete 25-Command Engine (`pkg/core/score/command.go`, `apply_event.go`, `apply_score.go`, `apply_voicing.go`)
1. **Evolved Epic 1 Commands (14):**
   - `PutEvent` (adds optional `PartID`, `StaffID`, `AutoTie bool`): resolves target `(part, staff, measure, voice)` by `VoiceID` across all parts/staves (defaulting to `parts[0].staves[0]` if only `MeasureID`/`VoiceID` given).
     - **Flow Auto-Tie (`AutoTie == true`):** When `Kind == note` and `offset + duration > EffectiveCapacity(m)`:
       1. Loop remaining `rem = duration`, starting at `(curMIdx, curOffset)`:
          - If `curMIdx >= len(MeasureMap)`, auto-append a new synchronized rest-filled measure across **all parts & staves**.
          - Let `avail = EffectiveCapacity(curMIdx) - curOffset`, `seg = min(rem, avail)`.
          - Put note segment of duration `seg` at `(curMIdx, curOffset)` (displacing overlapping notes & normalizing gaps).
          - If this is a continuation segment (`segIdx > 0`), strip lyrics and mint `Tie{SpanID: MintID("t"), StaffID, VoiceSlot, StartEventID: prevSegID, EndEventID: segID}`.
          - Advance `rem = rem - seg`, `curMIdx++`, `curOffset = 0`.
       2. Return **1** atomic multistaff `Patch` covering all touched/appended bars + new `Tie` spans, with `createdEventId = headSegID`.
     - When `AutoTie == false` and `offset + duration > EffectiveCapacity(m)`, reject with `ErrBarOverflow` (`0` mutation).
   - `DeleteEvent`, `SetEventPitch`, `TransposeEvent` (clamped `[21..108]`), `SetEventAccidental`, `SetEventDuration`: resolve target across all parts/staves by `(MeasureID, VoiceID, EventID)` and trigger Stage-4 `reconcileSpans`.
   - `AppendMeasure`, `AppendMeasureAndPutEvent` (optional `PartID`, `StaffID`, `VoiceSlot`), `DeleteMeasure`: synchronize measure insertion/deletion across **every `(Part, Staff)`** (minting matching `v_` + empty-bar rests on every staff) and run `reconcileSpans`.
   - `SetTimeSignature`, `SetPickupDuration`, `SetKeySignature`, `SetTempo`, `SetMetadata`: validate capacity and re-normalize rests across **every part, staff, and voice** atomically.
2. **New Epic 2 Commands (11):**
   - `BatchCommand{Commands []Command, Label string}`: decodes nested `[]json.RawMessage` via `UnmarshalCommand` (rejecting nested `BatchCommand` depth > 2 or empty slices cleanly), runs each sub-command sequentially against a single CoW working `Score` (deferring `reconcileSpans` + `Validate` until after the final sub-command), and computes a single invertible multistaff `Patch` (`beforeScore` vs `afterScore` touched measures + spans) for **1-step Undo/Redo**.
   - `InitEnsemblePresetCommand{Preset, Measures?, TimeSignature?, KeySignature?, Tempo?, Metadata?}`: builds fresh preset score via `ScoreFactory`, marking `FullScoreReset = true`.
   - `AddPartCommand{Role, Name, ShortName, Clefs []string}` & `RemovePartCommand{PartID}`: adds a rest-filled part synchronized to `MeasureMap`, or removes a part (rejects removing sole part with `ErrInvalidScore`), marking structural patch (`FullScoreReset` for wire Delta).
   - `SetStaffClefCommand{StaffID, Clef}`: validates clef in the 5 supported clefs (`ErrInvalidClef` otherwise) and updates `Staff.Clef` without modifying any sounding pitches.
   - `AddVoiceCommand{StaffID, MeasureID}` & `RemoveVoiceCommand{StaffID, MeasureID, VoiceID}`: adds Voice 2 (rest-filled to `EffectiveCapacity`; rejects if `len(Voices) >= 2` with `ErrInvalidTarget`) or removes Voice 2 (rejects removing Voice 1 with `ErrInvalidTarget`), running `reconcileSpans`.
   - `SetEventLyricsCommand{EventID, Lyrics []note.Lyric}`: locates `EventID`; rejects `KindRest` or any `Tie.EndEventID` with `ErrInvalidSpan`; validates unique verses `1..4`; replaces `Event.Lyrics`.
   - `AddSpanCommand{Span}` & `RemoveSpanCommand{SpanID}`: mints deterministic `t_`/`sl_`/`dyn_`/`hp_` ID and validates all span invariants (`ErrInvalidSpan` on failure), or deletes by `SpanID` (`ErrInvalidTarget` if missing).
   - `ApplyVoicingTransformCommand{Kind, MeasureID, Offset, EndMeasureID?, EndOffset?, PedalLock bool}` (implements fixture concepts `CycleVoicingInversion` via `"invert-up"`/`"invert-down"` and `SetVoicingSpread` via `"spread-close"`/`"spread-open"`):
     - Collects all distinct rational slice onsets in `[startBeat, endBeat]` where at least 3 SATB vocal parts (`Role ∈ {soprano, alto, tenor, bass}`, Voice 0) have pitched note onsets that are **not** `tieStop` continuations (Piano and Melody parts are strictly ignored).
     - Let active voices sorted top-to-bottom be `[S, A, T, B]` (with `S` mandatory and `p_S` strictly locked; if `PedalLock == true`, `B` is also strictly locked).
     - **`spread-close`:** Keeps `p_S` locked; places the pitch classes of inner voices `(A, T)` in the highest octave strictly `<= p_S` (tightest packing below Soprano while keeping `p_S >= p_A >= p_T >= p_B`), preserving Bass pitch class below `p_T` (or unchanged if `PedalLock`).
     - **`spread-open` (Drop-2):** First computes canonical close-position upper-3 pitches `(S, A_close, T_close)` below `p_S`; drops the 2nd-highest tone (`A_close`) down 1 octave (`-12` semitones) so `A_open = T_close` and `T_open = A_close - 12`, clamping cleanly within `[21..108]` and adjusting Bass down an octave if needed to maintain `p_B <= p_T` (unless `PedalLock`, in which case if `T_open < p_B` the slice skips safely without violating `p_B <= p_T`). Because `spread-close` re-packs `{pc(A_open), pc(T_open)}` tightly below `p_S`, `Close -> Open -> Close` is **mathematically idempotent** (`AC-9`)!
     - **`invert-up` / `invert-down`:** Collects the sorted distinct pitch classes of rotatable voices (`(A, T, B)` when `!PedalLock`; `(A, T)` when `PedalLock`), rotates cyclic order up/down by 1 step, and assigns octaves strictly satisfying `p_S >= p_A >= p_T >= p_B` within SATB bounds `[41..79]` (falling back to `[21..108]`).
     - Spells output pitches via `note.PitchFromMIDI(midi, activeKey)` (preserving exact spelling if MIDI unchanged) and emits **1** atomic `Patch`.

#### Multistaff Invertible `Patch` & `O(k)` `Delta` (`pkg/core/score/delta.go`)
- Upgrade `MeasurePatch` to match `04a` Section 6.4 verbatim:
  ```go
  type StaffMeasurePatch struct {
      PartID  NodeID  `json:"partId"`
      StaffID NodeID  `json:"staffId"`
      Measure Measure `json:"measure"`
  }
  type MeasurePatch struct {
      MeasureID     string              `json:"measureId"`
      Meta          MeasureMeta         `json:"meta"`
      StaffMeasures []StaffMeasurePatch `json:"staffMeasures"`
  }
  type Delta struct {
      NextID              uint64         `json:"nextId"`
      Metadata            *Metadata      `json:"metadata,omitempty"`
      MeasureOrderChanged bool           `json:"measureOrderChanged"`
      MeasureIDs          []string       `json:"measureIds,omitempty"`
      UpdatedMeasures     []MeasurePatch `json:"updatedMeasures"`
      SpansChanged        bool           `json:"spansChanged"`
      Spans               []Span         `json:"spans,omitempty"`
  }
  ```
- Upgrade `Patch` to record before/after snapshots for:
  - `BeforeNextID` / `AfterNextID`, `MetadataChanged`, `SpansChanged` (`BeforeSpans` / `AfterSpans`),
  - `StructureChanged bool` (`BeforeParts` / `AfterParts` for `AddPart`/`RemovePart`/`SetStaffClef`/`InitEnsemblePreset`),
  - `MeasureOrderChanged bool` (`BeforeMeasureMap` / `AfterMeasureMap`, plus per-`(partIdx, staffIdx)` inserted/removed measures across **all** staves),
  - `Touched []StaffMeasureDeltaEntry` (only touched `(partIdx, staffIdx, measureIdx)` before/after snapshots).
- Both `Patch.ApplyForward(s)` and `Patch.ApplyReverse(s)` remain pure, `O(k)` for localized edits, and 100% byte-exact on Undo/Redo.

#### `.jiwa.json` v1.0 -> v2.0 Codec (`pkg/core/score/codec.go`) & `JW1` Rehearsal Link Codec (`pkg/core/score/rehearsal_link.go`)
- **`DecodeJSON(raw []byte)`:**
  - Accepts `schemaVersion == "1.0"` OR `"2.0"` (all other versions reject with `ErrSchemaVersion`).
  - When `"1.0"`: upgrades `s.SchemaVersion = "2.0"`, sets `Part.Role = "melody"` & `Part.ShortName = "Mel"` where empty, initializes `s.Spans = []Span{}` (or nil), and runs full `s.Validate()` — preserving **100%** of original `NodeID`s, `NextID`, pitches, and durations (`AC-2`).
- **`EncodeJSON(s *Score)`:** Always validates and serializes canonical 2-space indented `"2.0"` JSON (`SetEscapeHTML(false)`).
- **`RehearsalLinkCodec` (`pkg/core/score/rehearsal_link.go`):**
  - `Encode(s *Score, params RehearsalLinkParams) (RehearsalLinkEncodeResult, error)`:
    - Validates `s` and `params` (`mode == "rehearse"`, `focus ∈ {"s","a","t","b","pno","all"}`, optional `loop.startBar <= loop.endBar` in `1..len(MeasureMap)`, optional `rate ∈ [0.5..1.25]`).
    - Serializes compact `jw1Text` stripping redundant `NodeID`s (header `T|C|TS|KS|BPM|PARTS`, per-part/staff/voice compact bar token stream `G4/2|b:A G4/4|e:bide`, integer-indexed spans `t|sl|dyn|hp`).
    - Compresses via `compress/flate.NewWriter(buf, flate.BestCompression)` and encodes with `base64.RawURLEncoding`.
    - Builds `#s=1.<b64>&mode=rehearse&focus=<focus>[&loop=<M>-<N>][&rate=<R>]`.
    - If `len(hash) > 4096` (`MaxRehearsalHashChars`), returns `RehearsalLinkEncodeResult{Ok: false, CharLength: len(hash), Error: NewDomainError(ErrPayloadTooLarge, ...)}`.
  - `Decode(hash string) (RehearsalLinkDecodeResult, error)`:
    - Parses `#s=1.<payload>&...` query segments; validates version prefix `"1."` and base64url payload.
    - Decompresses via `flate.NewReader` wrapped in **`io.LimitReader(r, 262144 + 1)`** (`MaxDecompressBytes = 256 KB`); if read exceeds `262144` bytes, aborts cleanly with `ErrPayloadTooLarge` (zip-bomb guard, `AC-17`).
    - Parses `jw1Text`, deterministically re-mints all `NodeID`s starting from `NextID = 1`, runs `s.Validate()`, and returns `{Ok: true, Score, Params}`.

### 2.4 Multi-Part `PlaybackCompiler` (`pkg/core/playback`)

1. **Exact Rational `BeatToSeconds(tempo score.Tempo, beat measure.Fraction) float64`:**
   - Moved into `pkg/core/playback` (removing the sole `float64` from `pkg/core/score`), computing exact reduced `math/big.Rat`: `beat * (60 * BeatUnit.Den) / (BPM * BeatUnit.Num)` before single IEEE-754 `Float64()` projection.
   - Multi-tempo piecewise support: walks `MeasureMap` accumulating exact rational `measureStartBeat[i]` and piecewise `measureStartSec[i]` from each bar's active `Tempo` (with `BeatDurationSec = BeatToSeconds(tempo, ts.BeatUnit())`).
2. **Tie Coalescing & 1:1 `PlayheadSpan`s:**
   - Builds incoming/outgoing `tie` maps from `s.Spans` (`Kind == SpanTie`).
   - Walks every `(part, staff, measure, voiceSlot, event)`:
     - Always emits a `PlayheadSpan{EventID, TiedFromID, PartID, StaffID, MeasureID, StartBeat, DurationBeat, StartSec, DurationSec}` for **every** event (notes, rests, and tied continuations).
     - For pitched notes that are **not** `tieStop` continuations: follows outgoing ties (`ev -> next -> ...`) to accumulate `totalDurBeat` and `tiedEventIDs[]`, emitting **1** coalesced `TimedEvent` (`Instrument = "piano"` if `part.Role == "piano"` else `"vocal"`).
3. **Dynamics & Exact Rational Hairpin Interpolation:**
   - Resolves per-staff active dynamic map (`pp=38, p=54, mp=70, mf=86, f=102, ff=116`; default `mf=86`) and active hairpin intervals `[hpStartBeat, hpEndBeat)` with target velocity (next dynamic at/after `hpEndBeat`, or `+16` for `cresc` / `-16` for `dim` clamped to `[38..116]`).
   - Computes exact rational interpolation fraction `t = (beat - hpStart) / (hpEnd - hpStart)` using `measure.Fraction` (zero float math!) to determine integer `Velocity` (at note start) and `EndVelocity` (at note end, equal to `Velocity` outside hairpins).
4. **Deterministic FNV-64a Humanization (`CompileOptions{Humanize bool}`):**
   - When `Humanize == true`: hashes `(partID, voiceID, eventID, startBeat.Num, startBeat.Den)` with `hash/fnv.New64a()`:
     - `TimingOffsetUs = int(h%12001) - 6000` (`[-6000..+6000]` µs = `±6ms`)
     - `velDelta = int((h>>16)%9) - 4` (`[-4..+4]`, clamped to `[1..127]`).
   - When `Humanize == false`: `TimingOffsetUs = 0`, exact unjittered velocities.
   - Sort `Events` deterministically by `(StartBeat, PartIndex, StaffIndex, VoiceSlot, MIDIPitch, EventID)` so CLI and WASM produce byte-identical JSON.

### 2.5 "Silence = Good" Pure-Go Choral Linter (`pkg/core/lint`)

`ChoralLinter.Analyze(s *score.Score) []Diagnostic` executes in **`< 1ms`** on 8–32 bar SATB+Piano with zero floats:
1. **Extract Coalesced Vocal Spans:** For each `Part` with `Role ∈ {"soprano","alto","tenor","bass"}`, extract Voice 0 pitched note spans coalesced across `Tie` chains: `vocalSpan{PartID, Role, HeadEventID, MeasureID, MIDI, StartBeat, EndBeat, DurationBeat}`. Ignore `piano`, `melody`, and rests completely.
2. **Tessitura & Sustained Strain Checks:**
   - Bounds table: `soprano: [60, 79]`, `alto: [55, 74]`, `tenor: [48, 67]`, `bass: [41, 62]`.
   - `MIDI > max` -> `TESSITURA_HIGH` (`warning`); `MIDI < min` -> `TESSITURA_LOW` (`warning`).
   - Sustained strain: `(role == "soprano" && MIDI == 79)` OR `(role == "tenor" && MIDI == 67)` with `DurationBeat >= 3/4` -> `TESSITURA_STRAIN` (`info`).
   - Emits at most **1** diagnostic per coalesced chain anchored on `[HeadEventID]`.
3. **Exact Rational Voice-Leading Checks (6 Vocal Pairs + 3 Adjacent Pairs):**
   - Construct exact rational event-change grid (union of all vocal span `StartBeat` and `EndBeat` rational endpoints).
   - For each adjacent pair `(S,A)`, `(A,T)`, `(T,B)`: if active spans `(u, l)` overlap on a non-empty interval `[a, b)` (`a < b`) and `u.MIDI < l.MIDI`, emit `VOICE_CROSSING` (`warning`, `eventIds: [u.HeadEventID, l.HeadEventID]`) deduplicated per `(u.HeadEventID, l.HeadEventID)`.
   - For all 6 vocal pairs `(S,A), (S,T), (S,B), (A,T), (A,B), (T,B)`: walk consecutive contiguous sounding intervals `I_k = [t_k, t_{k+1})` and `I_{k+1} = [t_{k+1}, t_{k+2})` where **both** voices sound continuously across boundary `t_{k+1}` (zero resting voice):
     - Let `(u1, l1)` be the pitches on `I_k` and `(u2, l2)` on `I_{k+1}` (`du = u2 - u1`, `dl = l2 - l1`).
     - Require both voices move in the **same direction**: `(du > 0 && dl > 0) || (du < 0 && dl < 0)`.
     - Let `d1 = abs(u1 - l1)` and `d2 = abs(u2 - l2)`.
     - If `d1 > 0 && d2 > 0 && d1%12 == 7 && d2%12 == 7` -> emit `PARALLEL_FIFTH` (`warning`, `eventIds: [u1.HeadEventID, l1.HeadEventID, u2.HeadEventID, l2.HeadEventID]`). (Note: diminished 5th = `6 mod 12`, automatically excluded!)
     - If `d1%12 == 0 && d2%12 == 0` -> emit `PARALLEL_OCTAVE` (`warning`, `eventIds: [u1.HeadEventID, l1.HeadEventID, u2.HeadEventID, l2.HeadEventID]`).
   - Sort diagnostics deterministically by `(MeasureIndex, StartBeat, Code, ID)` with stable FNV-64a `ID` (`"lint_" + hex`).

### 2.6 Pure-Go Mini-DSL & Lyric Strip (`pkg/core/dsl`)

`DslParser.Parse(s *score.Score, req ParseRequest) (score.BatchCommand, error)` compiles strip text into **1 atomic `score.BatchCommand`** (or returns `*SyntaxError{Column, Token, Message}` wrapped in `score.ErrDslSyntax` with `0` AST mutation):
1. **Mode Auto-Detection:** `req.Mode == "lyric"` OR (`req.Mode == "auto"` AND trimmed input starts with `"L:"` or `"l:"`) -> Lyric Mode; else Note-DSL Mode.
2. **Note-DSL Grammar & Compiler:**
   - Track exact 1-based `Column` for every whitespace-delimited token.
   - Maintain cursor `(curMIdx, curOffset)` starting at `(req.MeasureID, req.Offset)` on `(req.StaffID, req.VoiceID)`, sticky duration (initialized to `1/4`), and pending dynamic (`""`).
   - Token kinds:
     - `|` (Barline advance): jumps `curMIdx++`, `curOffset = 0/1` (leaves remainder of current bar auto-rest-filled).
     - `@<lvl>`: validates `lvl ∈ {pp, p, mp, mf, f, ff}` (else `SyntaxError` at token column, e.g., `@fff` at col 1 -> `ErrDslSyntax`); queues pending dynamic for next note.
     - `r[:<dur>]`: rest with optional explicit duration (else sticky duration); emits `PutEventCommand{Kind: rest}`.
     - `<pitch>[:<dur>][~]`:
       - `<dur> := (1|2|4|8|16|32)\.?` -> exact `Fraction` (`1/1..1/32`, or `×3/2` when dotted). Any other denominator (e.g., `:3` in `g4:3`) fails immediately with `SyntaxError{Column: tokenStart + colonOffset, Token: rawToken}`.
       - `<abs_pitch> := [a-gA-G][#|b|n]?[0-8]?`: resolves explicit accidental (`#`=`+1`, `b`=`-1`, `n`=`0`) or active key-signature diatonic alter if omitted; resolves explicit octave or clef-aware `NearestOctave` against previous note in the DSL stream/voice.
       - `<deg_pitch> := [1-7][#|b]?['|,]*`: resolves scale degree `1..7` relative to active `KeySignature` (e.g., in Eb Major `fifths=-3`, degree `3` -> `G4`, MIDI `67`!) with `'` (`+1` octave) and `,` (`-1` octave).
       - Trailing `~`: marks tie-start to the immediately following note in the stream (if same pitch, emits `AddSpanCommand{Kind: tie}`); overflow across barline uses `PutEventCommand{AutoTie: true}`.
       - Pending `@<lvl>` emits `AddSpanCommand{Kind: dynamic}` anchored on the emitted note.
3. **Lyric Mode (`L:` prefix stripped):**
   - Walk pitched non-`tieStop` notes forward from `(req.MeasureID, req.Offset)` on `(req.StaffID, req.VoiceID)` across bars, **skipping rests and any event referenced as `Tie.EndEventID`**.
   - Parse whitespace-separated words:
     - `.` skips 1 target note.
     - `_` extends melisma (skips 1 target note cleanly).
     - Hyphenated word `A-bide` splits into `("A", begin)`, `("bide", end)`; 3+ parts `e-ven-tide;` -> `("e", begin)`, `("ven", middle)`, `("tide;", end)`; single word `with` -> `("with", single)`.
   - Emits `SetEventLyricsCommand` entries inside 1 `BatchCommand`.

### 2.7 Bounded MusicXML v1 Codec (`pkg/core/musicxml`)

Stdlib `encoding/xml` only — zero third-party XML packages:
- **`Import(raw []byte) (ImportResult, error)`:**
  1. Fast rejection guards: check ZIP magic bytes `PK\x03\x04` (`.mxl`) and `<score-timewise>` root element -> return `score.NewDomainError(score.ErrUnsupportedMusicXML, ...)`. Malformed XML -> `ErrUnsupportedMusicXML`.
  2. Parse `<work-title>` / `<creator type="composer">` and `<part-list>/<score-part>` mapping part names/abbreviations to `PartRole` (`soprano`, `alto`, `tenor`, `bass`, `piano`, fallback `melody`).
  3. Stream `<part>/<measure>`:
     - Track `<divisions>` (default 1); convert every `<duration>d</duration>` strictly as exact rational `measure.NewFraction(d, 4*divisions)` (zero floats!).
     - Handle `<attributes>`: `<time>`, `<key>`, `<clef>` + `<clef-octave-change>` (`G/2` + `-1` -> `treble-8vb`, `C/3` -> `alto`, `C/4` -> `tenor`, `F/4` -> `bass`), `<transpose>` (apply chromatic/octave shift to sounding pitch + emit `WarnTranspositionApplied`).
     - Handle `<sound tempo="...">`, `<direction>/<dynamics>` (map `pp..ff`; coerce `sfz`/`fp`/etc. to nearest `pp..ff` + emit `WarnDynamicCoerced`), and `<wedge type="crescendo|diminuendo|stop">`.
     - Handle `<note>`: skip `<grace/>` (+ `WarnUnsupportedElement`), `<backup>`/`<forward>` cursor moves, `<chord/>` (assign 2nd tone to Voice 2; drop 3rd+ + `WarnChordTruncated`), `<voice>` > 2 (+ `WarnExtraVoiceDropped`), `<tie type="start|stop"/>`, `<slur type="start|stop"/>`, and `<lyric>` (strip if note has `<tie type="stop"/>` + emit `WarnLyricOnTiedNote`).
     - Unsupported elements (`<tuplet>`, `<articulations>`, `<ornaments>`, `<fermata>`, `<pedal>`, `<barline repeat>`) emit `WarnUnsupportedElement` without disturbing rational offsets.
     - Normalize every voice to `EffectiveCapacity(i)` (emitting `WarnBarPaddedOrTrimmed` if source bar was under/over-filled); warn on unclosed slurs/hairpins (`WarnUnclosedSpan`).
     - Sort `Warnings` lexicographically by `(MeasureNumber, PartName, Code, Element, Message)` and run `s.Validate()`.
- **`Export(s *score.Score) ([]byte, error)`:**
  - Validates `s`, computes LCM `divisions` across all rational durations in `s` (minimum `4`, clamped safely) so every event duration is an exact integer multiple of `1/(4*divisions)`.
  - Emits canonical `<score-partwise version="4.0">` with `<part-list>`, `<attributes>` (`<divisions>`, `<key>`, `<time>`, `<staves>`, `<clef>` + `<clef-octave-change>` for `treble-8vb`), `<sound tempo>`, `<direction>` (`<dynamics>`, `<wedge>`), `<note>`/`<rest>` (`<pitch>`, `<duration>`, `<type>`, `<dot/>`, `<tie>`/`<tied>`, `<slur>`, `<lyric>`), and `<backup>` for multi-voice/grand-staff bars.
  - Round-tripping 8-bar *Abide With Me* produces **`0` warnings** and restores all 4 parts, clefs, pitches (`A♮4`), rational durations, ties, slurs, dynamics, and lyrics losslessly (`AC-18`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All filesystem I/O, CLI argument parsing, `syscall/js` marshaling, and browser delta caching live **strictly outside** `pkg/core/`:

### 3.1 Native CLI Adapter (`cmd/jiwa-cli/main.go`)
Thin wrapper over `pkg/core/{score,session,playback,lint,dsl,musicxml}` supporting 8 subcommands:
1. `jiwa-cli validate <file.jiwa.json|->`
2. `jiwa-cli replay <script.json|->` (supports `initialScore`, `preset`, `dispatch`, `dsl`, `undo`, `redo`)
3. `jiwa-cli compile-playback [--no-humanize] <file.jiwa.json|->`
4. `jiwa-cli lint <file.jiwa.json|->`
5. `jiwa-cli import-xml <file.musicxml|->` (writes `{ "ok": true, "score": ..., "warnings": [...] }`)
6. `jiwa-cli export-xml <file.jiwa.json|->`
7. `jiwa-cli encode-link [--focus=all] [--loop=1-4] [--rate=1.0] <file.jiwa.json|->`
8. `jiwa-cli decode-link <hash-string|->`

Emits canonical JSON/XML on stdout (exit `0`) and structured `score.DomainError` JSON on stderr (exit `1`). Calls the **exact same** pure serialization functions used by `cmd/jiwa-wasm` (`AC-19` byte-parity).

### 3.2 Browser WASM Bridge (`cmd/jiwa-wasm/protocol.go` & `cmd/jiwa-wasm/main.go`)
- **`protocol.go` (pure Go, testable natively with `go test -race ./cmd/jiwa-wasm/...`):**
  - `BridgeHandler` wraps `*session.Session`, `playback.DefaultPlaybackCompiler`, `lint.ChoralLinter`, `dsl.DslParser`, `musicxml.Codec`, and `score.RehearsalLinkCodec`.
  - Every mutating method (`NewSession`, `NewPreset`, `Dispatch`, `ParseDslAndApply`, `Undo`, `Redo`, `LoadJSON`, `ImportMusicXML`, `DecodeRehearsalLink`) computes `diagnostics := lint.Analyze(snap)` (`< 1ms`) and attaches `Diagnostics` in `DispatchResponse`.
  - Returns `O(k)` multistaff `Delta` whenever `!outcome.FullScoreReset && !outcome.Patch.StructureChanged && (!outcome.Patch.MeasureOrderChanged || len(snap.MeasureMap) > 16)`; returns `FullScore` on preset init, part/clef structural changes, or document load/import/decode.
- **`main.go` (`//go:build js && wasm` — sole `syscall/js` file in repo):**
  - Registers all **16** frozen methods on `globalThis.__jiwaCore` (`newSession`, `newPreset`, `dispatch`, `parseDslAndApply`, `undo`, `redo`, `lint`, `compilePlayback`, `exportJson`, `loadJson`, `importMusicXml`, `exportMusicXml`, `encodeRehearsalLink`, `decodeRehearsalLink`, `markClean`, `dispose`).
  - Tracks every allocated `js.Func` and releases all handles on `dispose()`, deleting `globalThis.__jiwaCore` and closing `done` (`0` leaked handles across 1,000 cycles).
  - Compiled via `GOOS=js GOARCH=wasm go build -trimpath -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` (`< 2.5 MB` gz) with `wasm_exec.js` synced from `$(go env GOROOT)/lib/wasm/wasm_exec.js`.

### 3.3 TypeScript Core Client Adapter (`web/src/core-client/`)
Imports **only** read-only frozen types from `web/src/contracts/` (`04a` Section 6.4):
- **`deltaCache.ts` (`ImmutableDeltaScoreCache`):** Upgraded to patch **all `(partId, staffId, measureId)`** slots in `O(k)` via `MeasurePatch.staffMeasures`, splice `MeasureOrderChanged` across every staff of every part, and apply `delta.spans` when `delta.spansChanged == true`.
- **`types.ts`:** Extends `WasmMethod` union to all 16 bridge methods while preserving `WasmRuntimeLoader` (2 methods), `WasmCommandBridge` (3 methods), and `DeltaScoreCache` (3 methods) strictly `<= 4` methods each.
- **`wasmClient.ts` (`WasmScoreCoreClient`):** Implements the frozen Epic 2 `ScoreCorePort` facade (`init`, `newPreset`, `getScore`, `getHistoryMeta`, `dispatch`, `parseDslAndApply`, `undo`, `redo`, `lint`, `compilePlayback`, `exportJson`, `loadJson`, `importMusicXml`, `exportMusicXml`, `encodeRehearsalLink`, `decodeRehearsalLink`, `markClean`, `dispose`). `getScore()` and `getHistoryMeta()` remain **0-WASM** synchronous reads from local cache.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Segregated Domain-Owned Interfaces (Strict ISP `<= 4` Methods; Strict DIP)

| Interface | Package | Methods ($\le 4$) | Role & Consumers |
| :--- | :--- | :---: | :--- |
| `Specification[T any]` | `pkg/core/score` | **1**: `IsSatisfiedBy(candidate T) error` | Composable pure domain invariants (`HeaderSpec`, `UniqueIDSpec`, `MultistaffCapacitySpec`, `SpanIntegritySpec`). |
| `RestDecompositionStrategy` | `pkg/core/note` | **2**: `Supports(ts TimeSignature, start, end Fraction) bool`, `Decompose(origin, start, end, beatUnit Fraction) []Fraction` | Strategy port decoupling dyadic/compound Western rests from non-dyadic (`5/10`, `8/10`) gap fills. |
| `Command` | `pkg/core/score` | **2**: `CommandType() CommandKind`, `Validate() error` | Polymorphic contract for all 25 pure AST commands. |
| `VoicingTransformStrategy` | `pkg/core/score` | **2**: `Kind() VoicingTransformKind`, `Transform(slice []VoicingTone, pedalLock bool) ([]int, error)` | Strategy port decoupling `invert-up`, `invert-down`, `spread-close`, and `spread-open` transformations. |
| `CommandDispatcher` | `pkg/core/session` | **3**: `Dispatch(cmd Command) (DispatchOutcome, error)`, `Undo() (DispatchOutcome, error)`, `Redo() (DispatchOutcome, error)` | Consumed by `cmd/jiwa-cli` and `cmd/jiwa-wasm`. |
| `SessionLifecycle` | `pkg/core/session` | **3**: `Snapshot() *Score`, `HistoryMeta() HistoryMeta`, `MarkClean() HistoryMeta` | Consumed by `cmd/jiwa-wasm` and `cmd/jiwa-cli`. |
| `ScoreCodec` | `pkg/core/score` | **2**: `EncodeScore(s *Score) ([]byte, error)`, `DecodeScore(raw []byte) (*Score, error)` | Consumed by `session` and `cmd/jiwa-cli` (`.jiwa.json` v1->v2). |
| `LinkCodec` | `pkg/core/score` | **2**: `Encode(s *Score, params RehearsalLinkParams) (RehearsalLinkEncodeResult, error)`, `Decode(hash string) (RehearsalLinkDecodeResult, error)` | Consumed by `cmd/jiwa-cli` and `cmd/jiwa-wasm` (`JW1`). |
| `Compiler` | `pkg/core/playback` | **1**: `Compile(s *Score, revision int, opts CompileOptions) (Plan, error)` | Consumed by `cmd/jiwa-cli` and `cmd/jiwa-wasm`. |
| `Linter` | `pkg/core/lint` | **1**: `Analyze(s *Score) []Diagnostic` | Consumed by `cmd/jiwa-cli` and `cmd/jiwa-wasm`. |
| `Parser` | `pkg/core/dsl` | **1**: `Parse(s *Score, req ParseRequest) (score.BatchCommand, error)` | Consumed by `cmd/jiwa-cli` and `cmd/jiwa-wasm`. |
| `XMLCodec` | `pkg/core/musicxml` | **2**: `Import(raw []byte) (ImportResult, error)`, `Export(s *Score) ([]byte, error)` | Consumed by `cmd/jiwa-cli` and `cmd/jiwa-wasm`. |
| `WasmRuntimeLoader` | `web/src/core-client` | **2**: `load(): Promise<WasmCommandBridge>`, `dispose(): void` | Isolates `Go` WASM boot for Vitest mocking. |
| `WasmCommandBridge` | `web/src/core-client` | **3**: `call(method: WasmMethod, arg?: string): string`, `isReady(): boolean`, `release(): void` | Isolates `globalThis.__jiwaCore` JSON IPC. |
| `DeltaScoreCache` | `web/src/core-client` | **3**: `current(): ScoreDTO`, `applyDelta(delta: ScoreDelta): ScoreDTO`, `replace(score: ScoreDTO): ScoreDTO` | Pure `O(k)` multistaff immutable client snapshot cache. |

### 4.2 Exact Go Wire Envelopes (`cmd/jiwa-wasm/protocol.go` & `cmd/jiwa-cli`)

```go
type DispatchResponse struct {
    Ok                 bool                 `json:"ok"`
    History            session.HistoryMeta  `json:"history"`
    AffectedMeasureIDs []string             `json:"affectedMeasureIds,omitempty"`
    CreatedEventID     string               `json:"createdEventId,omitempty"`
    Delta              *score.Delta         `json:"delta,omitempty"`
    FullScore          *score.Score         `json:"fullScore,omitempty"`
    Diagnostics        []lint.Diagnostic    `json:"diagnostics,omitempty"`
    Warnings           []musicxml.Warning   `json:"warnings,omitempty"`
    Error              *score.DomainError   `json:"error,omitempty"`
    DslError           *dsl.SyntaxError     `json:"dslError,omitempty"`
}

type CompileOptions struct {
    Humanize bool `json:"humanize"`
}
```
- **JSON Field Parity:** Every JSON tag in Go structs (`num`, `den`, `schemaVersion`, `shortName`, `role`, `lyrics`, `syllabic`, `spans`, `staffMeasures`, `spansChanged`, `diagnostics`, `dslError`, `warnings`, `playheadSpans`, `measureSpans`, `timingOffsetUs`, `endVelocity`, `tiedEventIds`, `tiedFromId`, `beatDurationSec`) matches the frozen TypeScript interfaces in `04a-trd-i-c4.md` Section 6.4 character-for-character.
- **Note on `CompilePlayback(optsJson?)`:** When `optsJson` is omitted or empty, defaults to `CompileOptions{Humanize: true}` in browser rehearsal/arrange playback; callers passing `{"humanize":false}` receive unjittered deterministic timing for exact beat-time golden checks.

---

## 5. 12-Factor App / Agent Compliance

| Principle | Enforcement in `score-core` |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single Go 1.27 module `github.com/jiwa/jiwa`; **zero** external Go dependencies (`go.mod` stdlib-only); verified by `bizwf ontology check` and `TestStaticCorePurity`. |
| **III. Config & IV. Backing Services** | Zero databases, network calls, or secrets; `WasmRuntimeLoader` accepts configurable asset URLs (`/jiwa-core.wasm`, `/wasm_exec.js`). |
| **V. Build/Release/Run** | Reproducible `-trimpath -ldflags="-s -w"` WASM artifact (`< 2.5 MB` gz) + native `jiwa-cli` built from identical `pkg/core/*` sources. |
| **VI. Stateless Processes** | All 8 `pkg/core` domain operations (`Score.Apply`, `playback.Compile`, `lint.Analyze`, `dsl.Parse`, `musicxml.Import/Export`, `RehearsalLinkCodec.Encode/Decode`, `score.EncodeJSON/DecodeJSON`) are 100% pure stateless functions with zero package-level mutable state. Mutable undo/redo history is strictly scoped inside explicit `session.Session` instances. |
| **IX. Disposability** | `cmd/jiwa-wasm` releases every `js.Func` and shuts down cleanly on `dispose()`; `cmd/jiwa-cli` exits deterministically (`0` ok, `1` typed JSON error). |
| **X. Dev/Prod Parity** | Native `jiwa-cli` and browser `jiwa-core.wasm` execute the exact same pure-Go codepaths and are verified byte-identical across all 4 golden fixtures (`AC-19`). |
| **XI. Structured Logs** | Zero `fmt.Print` / `log` calls inside `pkg/core`; every failure surfaces structured `DomainError`, `DslSyntaxError`, `MusicXMLWarning[]`, or `LintDiagnostic[]` JSON. |
| **12-Factor Agent Readiness** | Deterministic `NodeID`s, atomic `BatchCommand`, pure-Go `lint`, `dsl`, `musicxml`, and `JW1` codecs form clean, self-validating deterministic tools ready for Epic 3 MCP/agentic orchestration without altering the AST (`AC-20`). |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type across all 8 Go packages encapsulates invariant-enforcing behavior (**zero** anemic `0`-method structs; enforced mechanically by `pkg/core/purity_test.go`):

- **Aggregate Roots (`score.Score`, `session.Session`):**
  - `Score`: `Apply`, `Validate`, `Clone`, `MintID`, `FindMeasureIndex`, `FindStaff`, `FindVoiceLocation`, `FindEventLocation`, `ActiveTimeSignature`, `ActiveKeySignature`, `ActiveTempo`, `EffectiveCapacity`, `MetricOrigin`, `ResolveNearestOctave`, `TiedContinuationIDs`. External callers (`cmd/jiwa-cli`, `cmd/jiwa-wasm`) **never** mutate `Score` fields directly.
  - `Session`: `NewPreset`, `Dispatch`, `Undo`, `Redo`, `LoadScore`, `LoadJSON`, `ExportJSON`, `MarkClean`, `HistoryMeta`, `Snapshot`.
- **Entities (`score.Part`, `score.Staff`, `score.Measure`, `score.Span`, `note.Voice`, `note.Event`):**
  - `Part`: `PrimaryStaff`, `FindStaff`, `IsVocal`, `Clone`, `Validate`.
  - `Staff`: `FindMeasure`, `DefaultOctave`, `Clone`, `Validate`.
  - `Measure`: `PrimaryVoice`, `FindVoice`, `Clone`, `Validate`.
  - `Span`: `Prefix`, `IsTie`, `IsSlur`, `IsDynamic`, `IsHairpin`, `Validate`, `Clone`.
  - `Voice`: `TotalDuration`, `OffsetOf`, `HasNotesPast`, `LastNoteBefore`, `NormalizeGaps`, `Clone`.
  - `Event`: `IsNote`, `IsRest`, `WithPitch`, `WithDuration`, `WithLyrics`, `Clone`, `Validate`.
- **Immutable Value Objects (`measure.Fraction`, `measure.TimeSignature`, `note.Pitch`, `note.KeySignature`, `note.Lyric`, `score.Tempo`, `score.MeasureMeta`, `score.NodeID`, `score.Patch`, `playback.Plan`, `lint.Diagnostic`, `dsl.SyntaxError`, `musicxml.Warning`):**
  - Every value object owns its own `Validate()`, arithmetic/query, or projection methods (e.g., `Fraction.DecomposeWestern`, `TimeSignature.IsCompound`, `Pitch.MIDI`/`TransposeDiatonic`/`TransposeOctaves`, `Lyric.Validate`, `Tempo.Validate`, `Patch.ApplyForward`/`ApplyReverse`/`ToDelta`, `Plan.MarshalCanonical`, `Diagnostic.Key`, `SyntaxError.Error`, `Warning.SortKey`).
- **Specification Pattern (`score.Specification[T]`):**
  - `CompositeSpec[*Score]` composes `HeaderSpec`, `UniqueIDSpec`, `MultistaffCapacitySpec`, and `SpanIntegritySpec` executed on every `DecodeJSON`, `ImportMusicXML`, `DecodeRehearsalLink`, and Stage 4 of `Score.Apply`.
- **Strategy Pattern (`note.RestDecompositionStrategy`, `score.VoicingTransformStrategy`):**
  - `RestDecomposer` selects between `DyadicRestStrategy` and `NonDyadicRestStrategy`.
  - `VoicingEngine` selects between `InvertUpStrategy`, `InvertDownStrategy`, `SpreadCloseStrategy`, and `SpreadOpenStrategy` behind a 2-method interface.
- **Command + Composite Pattern (`score.Command`, `score.BatchCommand`) & Factory (`score.ScoreFactory`):**
  - All 25 commands implement `CommandType()` and `Validate()`; `BatchCommand` composes commands into 1 atomic `Patch`.
  - `ScoreFactory` (`NewDefault`, `NewPreset`, `New`) guarantees every newly constructed score satisfies all multistaff invariants on birth.
- **Pure Domain Services & Codecs (`playback.DefaultPlaybackCompiler`, `lint.ChoralLinter`, `dsl.DslParser`, `musicxml.Codec`, `score.RehearsalLinkCodec`):**
  - Stateless, zero-I/O services implementing segregated 1–2 method interfaces consumed uniformly by `cmd/jiwa-cli` and `cmd/jiwa-wasm`.

# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: false` *(pure single-step reducer `(Score, Command) -> (Score, Patch) | DomainError` adding declarative barline/repeat/volta metadata on `MeasureMeta` and four atomic undoable commands; zero new multi-stage lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `score` domain owns `pkg/core/score`, `allowed_imports: ["measure", "note"]`, `pure: true`, enforcing `INV-CORE-PURE` and `INV-RATIONAL-BEATS-SCORE`)  
> **Exclusive Write Scope:** `pkg/core/score/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. First-Principles Domain Invariants

Before naming any codec, MusicXML parser, playback unroller, Verovio MEI serializer, or keyboard shortcut, `score-core` is governed by **seven irreducible domain truths** enforced by a pure, copy-on-write state reducer:

$$\text{Apply}: \text{Score}_t \times \text{Command} \longrightarrow (\text{Score}_{t+1} \times \text{Patch} \times \text{AffectedMeasureIDs} \times \text{CreatedID}) \;\cup\; \text{DomainError}$$

$$\text{Undo/Redo}: \text{Patch.ApplyReverse}(\text{Score}_{t+1}) \equiv \text{Score}_t \quad\land\quad \text{Patch.ApplyForward}(\text{Score}_t) \equiv \text{Score}_{t+1}$$

### 1.1 Irreducible Domain Truths

1. **Single-Source Measure-Global Authority (`MeasureMeta` on `Score.MeasureMap`):**
   - Structural barlines (`BarlineLeft`, `BarlineRight`), repeat pass counts (`RepeatTimes`), and volta ending brackets (`Volta`) are timeline properties shared identically across every part and staff in a measure. Storing them exclusively on `MeasureMeta` eliminates cross-part desynchronization by construction.
2. **Orthogonal Barline Placement & Bounded Repeat Count (`HeaderSpec`):**
   - `BarlineLeft` admits only `{"" (regular), "repeat-start", "double"}`; `"final"`, `"repeat-end"`, `"repeat-both"`, or unknown values on the left side are illegal states (`F-01N1`, kills `M-01`).
   - `BarlineRight` admits only `{"" (regular), "double", "final", "repeat-end", "repeat-both"}`; `"repeat-start"` or unknown values on the right side are illegal states (`F-01N2`, kills `M-01`).
   - `RepeatTimes` must be `0` (meaning default two passes) or an integer in `[2..16]` **strictly** when `BarlineRight` is `"repeat-end"` or `"repeat-both"`. Any non-zero `RepeatTimes` on a non-repeat right barline (`""`, `"double"`, `"final"`) or any value outside `{0} ∪ [2..16]` (`1`, `-1`, `17`) is rejected (`F-01N3`, `F-01N4`, kills `M-02`).
3. **Grouped Volta Contiguity & Exact Group Equality (`HeaderSpec`):**
   - A non-nil `VoltaMeta` must carry a non-empty, non-whitespace `GroupID` and a non-empty slice `Numbers` of **strictly ascending, unique** integers in `[1..16]` (`1 <= Numbers[0] < Numbers[1] < ... <= 16`; `F-01N5`, kills `M-03`).
   - Across `Score.MeasureMap`, every measure sharing a `Volta.GroupID` MUST form **one single contiguous run** of indices `[start..end]` with **identical** `(Numbers, Text, OpenRight)` (`F-01B`, `F-01N6`, kills `M-03`). Disjoint runs reusing a `GroupID` or adjacent bars sharing a `GroupID` with mismatched `Numbers`, `Text`, or `OpenRight` fail `HeaderSpec`.
   - `VoltaMeta.GroupID` accepts arbitrary non-empty strings from external `.jiwa.json` or MusicXML imports (e.g., `"vol_m48_m51"`, `"v1"`), while commands mint deterministic monotonic IDs via `Score.MintID(PrefixVolta)` (`"vol_<NextID>"`).
4. **Value-Copy Isolation & Complete Diff Sensitivity (`MeasureMeta.Clone()`, `measureMetaEqual`):**
   - `MeasureMeta.Clone()` MUST deep-copy `Volta` including allocating a fresh `Numbers` slice so mutating a clone never aliases the original (`F-02A`, kills `M-05`).
   - `measureMetaEqual` MUST compare `BarlineLeft`, `BarlineRight`, `RepeatTimes`, and `Volta.Equal(other)` (handling `nil` vs. non-`nil` safely without panic; `F-02N3`) so `BatchCommand` diff patches capture every barline, repeat, and volta change (`F-02B`, kills `M-05`).
5. **Contiguity Preservation Under Structural & Split Edits:**
   - Inserting a measure at `idx` between two measures sharing a `Volta.GroupID` (`0 < idx < len(MeasureMap)` and `MeasureMap[idx-1].Volta.GroupID == MeasureMap[idx].Volta.GroupID`) inherits a deep copy of that `Volta` onto the inserted bar (`F-02C`, kills `M-06`). Inserting outside a volta or at its outer boundary leaves `Volta == nil` (`F-02N1`).
   - Deleting any measure inside a multi-bar volta leaves the remaining measures adjacent and contiguous under the same `GroupID`, and deleting the sole bar of a volta removes the group cleanly (`F-02C`, `F-02N2`).
   - Splitting an existing multi-bar volta in the middle — either via `ClearVoltaCommand{WholeGroup: false}` or by overwriting middle bars via `SetVoltaCommand` — MUST mint a fresh deterministic `PrefixVolta` `GroupID` for the contiguous right-hand tail so `HeaderSpec` contiguity holds post-commit and 1-step Undo restores the original single `GroupID` byte-identically.
6. **Byte-Identical Backward Compatibility (`.jiwa.json` & `#s=1.` `JW1`):**
   - All four new fields on `MeasureMeta` carry `omitempty` JSON tags (`barlineLeft`, `barlineRight`, `repeatTimes`, `volta`) and stay zero-valued when absent.
   - `JW1` appends optional `bl=`, `br=`, `rt=`, and `vo=` key-value segments to `M\t...` measure tokens **only** when non-empty/non-zero. Existing `.jiwa.json` fixtures and `#s=1.` links without repeats or voltas decode and re-encode **byte-identically** (`F-01C`, kills `M-04`).
7. **Stdlib-Only Purity, Zero Floats & Protected-Path Law (`INV-CORE-PURE`, `INV-RATIONAL-BEATS-SCORE`):**
   - `pkg/core/score` imports Go 1.27 stdlib + `measure` and `note` only, contains zero `float32`/`float64` identifiers, enforces `ISP <= 4` methods per interface, and keeps every core type behaviorally rich (`>= 1` receiver method) with zero edits to `docs/ontology.cue` or any frozen/forbidden path (`F-04A`, `F-04N1`, kills `M-09`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Barlines, repeats, and voltas are declarative measure-map metadata edited through the existing single-step atomic copy-on-write reducer (`Validate -> Guard -> CoW -> Validate -> Patch`) with zero new multi-stage lifecycles or approval gates.

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core/score`)

### 2.1 File Layout & LOC Discipline (`coding-ontology/v1` `<= 500` LOC)

| File | Action | Responsibility | Est. LOC |
| :--- | :---: | :--- | :---: |
| `pkg/core/score/id.go` | Modify | Add `PrefixVolta = "vol"` monotonic prefix constant | ~100 |
| `pkg/core/score/repeat_volta.go` | **New** | `BarlineStyle`, `RepeatSide`, `VoltaMeta` (`Validate`, `Clone`, `Equal`, `SameDefinition`, `ContainsPass`, `MaxNumber`), `Min/MaxRepeatTimes`, `Min/MaxVoltaNumber`, `validateVoltaNumbers`, `validateMeasureMapRepeatsAndVoltas` | ~185 |
| `pkg/core/score/part.go` | Modify | Add `BarlineLeft`, `BarlineRight`, `RepeatTimes`, `Volta` (`omitempty`) on `MeasureMeta`; deep-copy `Volta` in `MeasureMeta.Clone()`; add `ValidateBarlines()` and `HasRepeatOrVolta()` | ~285 |
| `pkg/core/score/validate.go` | Modify | Invoke `validateMeasureMapRepeatsAndVoltas(s.MeasureMap)` in `HeaderSpec.IsSatisfiedBy` | ~333 |
| `pkg/core/score/apply_helpers.go` | Modify | Inherit shared `Volta` in `insertSynchronizedMeasure`; compare all four barline/repeat/volta fields in `measureMetaEqual`; add `buildMeasureMetaPatch(before, after *Score, indices []int) Patch` | ~255 |
| `pkg/core/score/command_repeat_volta.go` | **New** | `CmdSetBarline`, `CmdToggleRepeat`, `CmdSetVolta`, `CmdClearVolta` + 4 validated Command structs | ~150 |
| `pkg/core/score/apply_repeat_volta.go` | **New** | `applySetBarline`, `applyToggleRepeat`, `applySetVolta`, `applyClearVolta`, `healSplitVoltaAfterRange` | ~195 |
| `pkg/core/score/command.go` | Modify | Register 4 repeat/volta/barline command decoders in `commandDecoders` | ~446 |
| `pkg/core/score/command_v2.go` | Modify | Dispatch 4 repeat/volta/barline commands in `Score.applyWithoutReconcile` | ~482 |
| `pkg/core/score/jw1.go` | Modify | Invoke `appendJW1MeasureRepeats` in `serializeJW1` and `parseJW1MeasureRepeatKV` in `parseJW1Measures` | ~486 |
| `pkg/core/score/jw1_repeat_volta.go` | **New** | Pure `appendJW1MeasureRepeats`, `parseJW1MeasureRepeatKV`, `encodeJW1Volta`, `parseJW1Volta` helpers (keeps `jw1.go <= 500` LOC) | ~95 |

Every new and modified file remains strictly `<= 500` LOC (`coding-ontology/v1` ceiling), and every function stays `<= 50` LOC using flat early-return guard clauses (`nesting <= 3`, `params <= 4`).

### 2.2 Detailed Core Algorithms & Edge Cases

#### A. Barline, Repeat & Volta Value Model (`pkg/core/score/repeat_volta.go`, `part.go`, `validate.go`)
- **Constants & Value Methods:**
  - `MinRepeatTimes = 2`, `MaxRepeatTimes = 16`, `MinVoltaNumber = 1`, `MaxVoltaNumber = 16`.
  - `(b BarlineStyle) IsValidLeft() bool`: returns `true` for `BarlineRegular` (`""`), `BarlineRepeatStart` (`"repeat-start"`), or `BarlineDouble` (`"double"`).
  - `(b BarlineStyle) IsValidRight() bool`: returns `true` for `BarlineRegular` (`""`), `BarlineDouble` (`"double"`), `BarlineFinal` (`"final"`), `BarlineRepeatEnd` (`"repeat-end"`), or `BarlineRepeatBoth` (`"repeat-both"`).
  - `(b BarlineStyle) IsRepeatEnd() bool`: returns `true` for `BarlineRepeatEnd` or `BarlineRepeatBoth`.
  - `(s RepeatSide) IsValid() bool`: returns `true` for `RepeatSideStart` (`"start"`) or `RepeatSideEnd` (`"end"`).
- **`VoltaMeta` Rich Methods:**
  - `Validate() error`: rejects `strings.TrimSpace(v.GroupID) == ""` (`ErrInvalidScore`) and delegates `v.Numbers` to `validateVoltaNumbers(v.Numbers, ErrInvalidScore)` requiring `len >= 1`, every `n` in `[1..16]`, and `nums[i] > nums[i-1]` (`F-01N5`, kills `M-03`).
  - `Clone() *VoltaMeta`: returns `nil` when receiver is `nil`; otherwise allocates a fresh `[]int` copy of `v.Numbers` (`F-02A`, kills `M-05`).
  - `Equal(other *VoltaMeta) bool`: nil-safe full comparison (`GroupID`, `Text`, `OpenRight`, and element-wise `Numbers`; `F-02N3`).
  - `SameDefinition(other *VoltaMeta) bool`: compares `Text`, `OpenRight`, and element-wise `Numbers` (used by contiguity validation).
  - `ContainsPass(pass int) bool` and `MaxNumber() int`: pure read-only helpers consumed directly by Wave 2 `pkg/core/playback/repeats.go`.
- **`(mm MeasureMeta) ValidateBarlines() error`:**
  - Rejects `!mm.BarlineLeft.IsValidLeft()` with `ErrInvalidScore` (`F-01N1`, kills `M-01`).
  - Rejects `!mm.BarlineRight.IsValidRight()` with `ErrInvalidScore` (`F-01N2`, kills `M-01`).
  - When `mm.RepeatTimes != 0`: rejects `!mm.BarlineRight.IsRepeatEnd()` (`F-01N3`) or `mm.RepeatTimes < MinRepeatTimes || mm.RepeatTimes > MaxRepeatTimes` (`F-01N4`) with `ErrInvalidScore` (kills `M-02`).
  - When `mm.Volta != nil`: returns `mm.Volta.Validate()` (`F-01N5`).
- **`validateMeasureMapRepeatsAndVoltas(mm []MeasureMeta) error` (invoked by `HeaderSpec.IsSatisfiedBy`):**
  - Track `closed := make(map[string]bool)`, `activeID := ""`, and `var activeVolta *VoltaMeta`.
  - For each `i, meta := range mm`:
    - Call `meta.ValidateBarlines()`; return immediately on error.
    - If `meta.Volta == nil`: close `activeID` if non-empty (`closed[activeID] = true`, reset `activeID`, `activeVolta`); continue.
    - If `meta.Volta.GroupID == activeID`: verify `activeVolta.SameDefinition(meta.Volta)` (else return `ErrInvalidScore` for mismatched `Numbers`/`Text`/`OpenRight`, `F-01N6`, kills `M-03`); continue.
    - Otherwise (entering a new `GroupID`): close previous `activeID` if non-empty; if `closed[meta.Volta.GroupID]`, return `ErrInvalidScore` (non-contiguous `GroupID`, `F-01N6`, kills `M-03`); set `activeID = meta.Volta.GroupID`, `activeVolta = meta.Volta`.
- **Canonical JSON Tag Note (`F-01A` alignment):** Existing `MeasureMeta` uses JSON tags `"measureId"` (`NodeID`, `^[a-z]+_[1-9][0-9]*$`) and `"index"` (`int`). Keep both existing tags unchanged so every legacy `.jiwa.json` fixture stays 100% backward compatible.

#### B. Deep Clone, Diff Equality & Structural Edit Contiguity (`part.go`, `apply_helpers.go`)
- **`MeasureMeta.Clone()` (`part.go`):** Copy `cp.Volta = mm.Volta.Clone()` alongside `TimeSignature`, `CapacityOverride`, `KeySignature`, and `Tempo` (`F-02A`, kills `M-05`).
- **`measureMetaEqual(a, b MeasureMeta) bool` (`apply_helpers.go`):** Add flat guard checks:
  ```go
  if a.BarlineLeft != b.BarlineLeft || a.BarlineRight != b.BarlineRight || a.RepeatTimes != b.RepeatTimes {
      return false
  }
  if !a.Volta.Equal(b.Volta) {
      return false
  }
  ```
  This detects every barline/repeat/volta delta in `buildDiffPatch` for `BatchCommand` undo/redo (`F-02B`, `F-02N3`, kills `M-05`).
- **`insertSynchronizedMeasure(next *Score, ts measure.TimeSignature, idx int)` (`apply_helpers.go`):**
  - Before splicing `meta` into `next.MeasureMap`, check:
    ```go
    if idx > 0 && idx < len(next.MeasureMap) {
        left := next.MeasureMap[idx-1].Volta
        right := next.MeasureMap[idx].Volta
        if left != nil && right != nil && left.GroupID == right.GroupID {
            meta.Volta = left.Clone()
        }
    }
    ```
    Inserting between two measures of the same volta inherits a deep copy of that volta (`F-02C`, kills `M-06`), whereas inserting outside a volta or at its edge leaves `meta.Volta == nil` (`F-02N1`).
- **`applyDeleteMeasure` (`apply_score.go`):** Existing slice removal already collapses remaining bars of a multi-bar volta adjacently and drops a single-bar volta cleanly without dangling references (`F-02C`, `F-02N2`) — zero changes needed in `apply_score.go`.
- **`buildMeasureMetaPatch(before, after *Score, indices []int) Patch` (`apply_helpers.go`):**
  - Produces one `StaffMeasureDeltaEntry` per touched `mIdx` (`PartIdx: 0, StaffIdx: 0, MeasureIdx: mIdx`, cloning `BeforeMeta`/`AfterMeta` and unchanged `Measure` from staff 0, matching `buildBar0MetaPatch`). Gives O(k) `Patch` size, exact `ApplyForward`/`ApplyReverse` 1-step Undo/Redo, and exact `Delta.UpdatedMeasures` emission.

#### C. Typed Repeat, Volta & Barline Commands (`command_repeat_volta.go`, `apply_repeat_volta.go`, `command.go`, `command_v2.go`)
All four commands implement `Command` (`CommandType()`, `Validate()`), are registered in `commandDecoders` (`command.go`) and `Score.applyWithoutReconcile` (`command_v2.go`), and lift Go to **5 of 5** families in `pillar:editor-commands` (matching `Repeat|Volta|Barline` in `pkg/core/score/command*.go`).

1. **`SetBarlineCommand` (`"SetBarline"`):**
   - Payload: `MeasureID NodeID`, optional pointer fields `BarlineLeft *BarlineStyle`, `BarlineRight *BarlineStyle`, `RepeatTimes *int` (pointer fields distinguish omitted "leave untouched" from explicit `""` "clear to regular" or `0` "default passes").
   - `Validate()`: requires valid `MeasureID`, at least one non-nil field, valid left/right placement (`ErrInvalidTarget`), `RepeatTimes` in `{0} ∪ [2..16]` (`ErrOutOfRange`), and rejects specifying both a non-repeat `BarlineRight` and non-zero `RepeatTimes` (`ErrInvalidTarget`).
   - `applySetBarline`: resolves `mIdx` (else `ErrInvalidTarget`, `F-03N1`). Applies `BarlineLeft` if non-nil, `BarlineRight` if non-nil. Resolves effective `RepeatTimes`:
     - If effective `BarlineRight` is NOT repeat-end:
       - If `c.RepeatTimes != nil && *c.RepeatTimes != 0`: return `ErrInvalidTarget` (cannot set `repeatTimes` on non-repeat right barline).
       - Otherwise reset `nextMeta.RepeatTimes = 0` automatically when changing a repeat-end barline to regular/double/final!
     - If effective `BarlineRight` IS repeat-end and `c.RepeatTimes != nil`: set `nextMeta.RepeatTimes = *c.RepeatTimes`.
     - If `measureMetaEqual(beforeMeta, nextMeta)`: return idempotent no-op `(s, Patch{}, nil, "", false, nil)`.
     - Otherwise commit via `buildMeasureMetaPatch(s, next, []int{mIdx})` (`F-03A`).
2. **`ToggleRepeatCommand` (`"ToggleRepeat"`):**
   - Payload: `MeasureID NodeID`, `Side RepeatSide` (`"start"` or `"end"`), optional `Times *int`.
   - `Validate()`: requires valid `MeasureID`, `c.Side.IsValid()` (else `ErrInvalidTarget`), rejects `c.Times != nil && c.Side == RepeatSideStart` (`ErrInvalidTarget`), and rejects `c.Times != nil && *c.Times != 0 && (*c.Times < 2 || *c.Times > 16)` (`ErrOutOfRange`, `F-03N3`).
   - `applyToggleRepeat`: resolves `mIdx` (else `ErrInvalidTarget`, `F-03N1`).
     - `Side == "start"`: toggles `BarlineLeft` between `BarlineRepeatStart` and `BarlineRegular` without clobbering `BarlineRight` or `RepeatTimes`.
     - `Side == "end"`: if `BarlineRight.IsRepeatEnd()`, clears `BarlineRight = BarlineRegular` and resets `RepeatTimes = 0` (kills `M-07`); else sets `BarlineRight = BarlineRepeatEnd` and `RepeatTimes = derefOrZero(c.Times)`.
     - Commits via `buildMeasureMetaPatch(s, next, []int{mIdx})` (`F-03B`).
3. **`SetVoltaCommand` (`"SetVolta"`):**
   - Payload: `MeasureIDs []NodeID`, `Numbers []int`, optional `Text string`, optional `OpenRight bool`.
   - `Validate()`: requires `len(c.MeasureIDs) > 0`, every `id.Validate() == nil`, no duplicate `MeasureIDs` (`ErrInvalidTarget`), and `validateVoltaNumbers(c.Numbers, ErrInvalidTarget)` (`F-03N2`).
   - `applySetVolta`: resolves all `MeasureIDs` to sorted indices `idxs` (missing ID -> `ErrInvalidTarget`, `F-03N1`); verifies strict contiguity `idxs[i] == idxs[i-1]+1` for all `i >= 1` (gap -> `ErrInvalidTarget`, `F-03N2`, kills `M-08`).
   - Mints deterministic `groupID := string(next.MintID(PrefixVolta))`, assigns a cloned `VoltaMeta{GroupID: groupID, Numbers: clonedNums, Text: c.Text, OpenRight: c.OpenRight}` to every bar in `[firstIdx..lastIdx]`, and calls `healSplitVoltaAfterRange(s, next, firstIdx, lastIdx)` in case overwriting `[firstIdx..lastIdx]` split a previously enclosing multi-bar volta into left and right halves (minting a fresh `PrefixVolta` ID for the right half and appending those indices to `touched`). Commits via `buildMeasureMetaPatch(s, next, touched)` returning `createdID = groupID` (`F-03C`).
4. **`ClearVoltaCommand` (`"ClearVolta"`):**
   - Payload: `MeasureID NodeID`, optional `WholeGroup bool`.
   - `Validate()`: requires `c.MeasureID.Validate() == nil` (`ErrInvalidTarget`).
   - `applyClearVolta`: resolves `mIdx` (else `ErrInvalidTarget`, `F-03N1`). If `s.MeasureMap[mIdx].Volta == nil`, returns idempotent no-op `(s, Patch{}, nil, "", false, nil)`.
   - When `c.WholeGroup == true`: clears `Volta = nil` across all measures carrying `targetGroupID`.
   - When `c.WholeGroup == false`: clears `next.MeasureMap[mIdx].Volta = nil` and calls `healSplitVoltaAfterRange(s, next, mIdx, mIdx)` so removing a middle bar from a 3+-bar volta mints a fresh `PrefixVolta` ID on the right tail while removing a boundary bar leaves the remaining contiguous bars under their original `GroupID` (`F-03D`).
   - Commits via `buildMeasureMetaPatch(s, next, touched)`.

#### D. Backward-Compatible `JW1` Rehearsal Link Serialization (`jw1.go`, `jw1_repeat_volta.go`)
- **Measure-Map Grammar (`M\t...` line):**
  - Append optional comma-separated segments per measure **only** when non-empty/non-zero (`appendJW1MeasureRepeats`), guaranteeing legacy links remain 100% byte-identical (`F-01C`, kills `M-04`):
    - `bl=<barlineLeft>` (when `mm.BarlineLeft != BarlineRegular`)
    - `br=<barlineRight>` (when `mm.BarlineRight != BarlineRegular`)
    - `rt=<repeatTimes>` (when `mm.RepeatTimes > 0`)
    - `vo=<percentEscape(GroupID)>:<n1+n2>:<0|1>:<percentEscape(Text)>` (when `mm.Volta != nil`)
  - Because `percentEscape` encodes `,`, `;`, `:`, `=`, `+`, `%`, and whitespace into `%XX` while keeping `[A-Za-z0-9\-_.~]` literal, normal IDs like `vol_1` remain compact (`vo=vol_1:1:0:`) and arbitrary text such as `"1., 2."` or `"1+2"` round-trips losslessly without colliding with `M\t` delimiters (`F-01D`).
  - `parseJW1MeasureRepeatKV` handles `bl`, `br`, `rt`, and `vo` (rejecting malformed integers, invalid `0|1` open flags, or malformed `vo` field counts with `ErrInvalidScore`), and `parseJW1`'s final `s.Validate()` enforces full barline, repeat count, and volta contiguity invariants.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`score-core` contains **zero** infrastructure, I/O, CLI, WASM, DOM, network, or persistence code. All accidental complexity lives strictly outside `score-core`'s write boundary:

- **Downstream Core Consumers (Wave 2 — `musicxml-playback`):** `pkg/core/musicxml` consumes `BarlineStyle`, `VoltaMeta`, `PrefixVolta`, and `MeasureMeta` barline/repeat/volta fields for lossless `<barline>`/`<bar-style>`/`<repeat>`/`<ending>` import and multi-part export; `pkg/core/playback` reads `BarlineLeft`, `BarlineRight`, `RepeatTimes`, `Volta.ContainsPass`, and `Volta.MaxNumber` for deterministic repeat/volta unrolling.
- **Native CLI & Browser WASM Bridges (Wave 2 / Wave 3):** `cmd/jiwa-cli` and `cmd/jiwa-wasm` dispatch JSON commands generically via `score.UnmarshalCommand` and `Score.Apply` / `Session.Apply`; registering the four new commands in `commandDecoders` exposes them across CLI and WASM without `score-core` modifying `cmd/**`.
- **Web Engraver & Web Editor (Wave 1 / Wave 3):** Mirror the frozen JSON wire schemas in `web/src/contracts/{score,commands}.ts`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: All `<= 2` Methods `<= 4`)

No existing interface gains new methods; every interface remains strictly within ISP (`<= 4` methods) and owned by pure domain packages (`DIP`):

| Package | Interface | Methods | ISP Budget |
| :--- | :--- | :--- | :---: |
| `pkg/core/score` | `Command` | `CommandType`, `Validate` | `2 / 4` |
| `pkg/core/score` | `Specification[T]` | `IsSatisfiedBy` | `1 / 4` |
| `pkg/core/score` | `ScoreCodec` | `EncodeScore`, `DecodeScore` | `2 / 4` |
| `pkg/core/score` | `LinkCodec` | `Encode`, `Decode` | `2 / 4` |
| `pkg/core/score` | `VoicingTransformStrategy` | `Kind`, `Transform` | `2 / 4` |

### 4.2 Frozen Go & JSON Wire Schemas

```go
// pkg/core/score/id.go
const PrefixVolta = "vol"

// pkg/core/score/repeat_volta.go
const (
	MinRepeatTimes = 2
	MaxRepeatTimes = 16
	MinVoltaNumber = 1
	MaxVoltaNumber = 16
)

type BarlineStyle string

const (
	BarlineRegular     BarlineStyle = ""
	BarlineDouble      BarlineStyle = "double"
	BarlineFinal       BarlineStyle = "final"
	BarlineRepeatStart BarlineStyle = "repeat-start"
	BarlineRepeatEnd   BarlineStyle = "repeat-end"
	BarlineRepeatBoth  BarlineStyle = "repeat-both"
)

type RepeatSide string

const (
	RepeatSideStart RepeatSide = "start"
	RepeatSideEnd   RepeatSide = "end"
)

type VoltaMeta struct {
	GroupID   string `json:"groupId"`
	Numbers   []int  `json:"numbers"`
	Text      string `json:"text,omitempty"`
	OpenRight bool   `json:"openRight,omitempty"`
}

// pkg/core/score/part.go
type MeasureMeta struct {
	MeasureID        NodeID                 `json:"measureId"`
	Index            int                    `json:"index"`
	TimeSignature    *measure.TimeSignature `json:"timeSignature,omitempty"`
	CapacityOverride *measure.Fraction      `json:"capacityOverride,omitempty"`
	KeySignature     *note.KeySignature     `json:"keySignature,omitempty"`
	Tempo            *Tempo                 `json:"tempo,omitempty"`
	BarlineLeft      BarlineStyle           `json:"barlineLeft,omitempty"`
	BarlineRight     BarlineStyle           `json:"barlineRight,omitempty"`
	RepeatTimes      int                    `json:"repeatTimes,omitempty"`
	Volta            *VoltaMeta             `json:"volta,omitempty"`
}

// pkg/core/score/command_repeat_volta.go
const (
	CmdSetBarline   CommandKind = "SetBarline"
	CmdToggleRepeat CommandKind = "ToggleRepeat"
	CmdSetVolta     CommandKind = "SetVolta"
	CmdClearVolta   CommandKind = "ClearVolta"
)

type SetBarlineCommand struct {
	MeasureID    NodeID        `json:"measureId"`
	BarlineLeft  *BarlineStyle `json:"barlineLeft,omitempty"`
	BarlineRight *BarlineStyle `json:"barlineRight,omitempty"`
	RepeatTimes  *int          `json:"repeatTimes,omitempty"`
}

type ToggleRepeatCommand struct {
	MeasureID NodeID     `json:"measureId"`
	Side      RepeatSide `json:"side"`
	Times     *int       `json:"times,omitempty"`
}

type SetVoltaCommand struct {
	MeasureIDs []NodeID `json:"measureIds"`
	Numbers    []int    `json:"numbers"`
	Text       string   `json:"text,omitempty"`
	OpenRight  bool     `json:"openRight,omitempty"`
}

type ClearVoltaCommand struct {
	MeasureID  NodeID `json:"measureId"`
	WholeGroup bool   `json:"wholeGroup,omitempty"`
}
```

### 4.3 Frozen Error Mapping Table

| Failure Condition | Returned `DomainErrorCode` |
| :--- | :--- |
| Invalid `BarlineLeft`/`BarlineRight` placement (`F-01N1`, `F-01N2`), `RepeatTimes` on non-repeat barline or outside `[2..16]` (`F-01N3`, `F-01N4`), empty `Volta.GroupID` or invalid/unsorted/duplicate `Volta.Numbers` (`F-01N5`), non-contiguous or mismatched `Volta.GroupID` run (`F-01N6`) in `HeaderSpec` / `Score.Validate()` | `ErrInvalidScore` |
| Malformed `rt=` or `vo=` segment in `parseJW1` | `ErrInvalidScore` |
| Missing/unknown `measureId` (`F-03N1`), empty or non-contiguous `measureIds` in `SetVoltaCommand` (`F-03N2`), duplicate `measureIds`, empty `SetBarlineCommand`, invalid barline style on command, `repeatTimes` set on non-repeat barline, invalid `ToggleRepeat.Side` or `Times` on `"start"` (`F-03N3`) | `ErrInvalidTarget` |
| `RepeatTimes` or `ToggleRepeat.Times` outside `{0} ∪ [2..16]` (`F-03N3`) | `ErrOutOfRange` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `score-core` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; 100% Go 1.27 stdlib + `measure`/`note` only (`INV-CORE-PURE`); frozen `go.mod` |
| **III. Config & IV. Backing Services** | Zero env vars, flags, filesystems, databases, or sockets; all inputs passed explicitly as Go values |
| **VI. Stateless Processes** | Every reducer transition (`Score.Apply`), specification (`HeaderSpec`), structural edit helper, and codec (`EncodeJSON`/`DecodeJSON`/`RehearsalLinkCodec`) is pure and referentially transparent |
| **X. Dev/Prod Parity** | Identical Go source compiles to native CLI (`linux/darwin`) and browser WASM (`GOOS=js GOARCH=wasm`) with byte-identical JSON, `JW1` hashes, and deterministic `vol_*` `GroupID`s |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes; structured typed `*DomainError` values anchored to deterministic `measureId`s cross explicit command/query ports |

---

## 6. Domain Design Patterns & Behavioral Richness

All core domain types are behaviorally rich (verified automatically by `TestStaticCorePurity` requiring `>= 1` receiver method per core type; zero anemic `0`-method structs):

- **Aggregate Root (`score.Score`):** Owns all cross-measure transactional invariants (barline placement, repeat-count bounds, contiguous volta grouping, split-volta healing, structural insert/delete contiguity, and invertible O(k) `Patch` generation) through the single `Score.Apply(cmd Command)` mutation boundary; external callers never mutate `MeasureMap` fields directly.
- **Rich Value Objects (`score.BarlineStyle`, `score.RepeatSide`, `score.VoltaMeta`, `score.MeasureMeta`):** Self-validating value objects with domain methods (`IsValidLeft()`, `IsValidRight()`, `IsRepeatEnd()`, `IsValid()`, `Validate()`, `Clone()`, `Equal()`, `SameDefinition()`, `ContainsPass()`, `MaxNumber()`, `ValidateBarlines()`, `HasRepeatOrVolta()`) enforce "parse, don't validate" so illegal barlines, out-of-range repeat counts, or aliased volta slices cannot exist in valid state.
- **Command Pattern (`score.Command` + Repeat/Volta/Barline Command Family):** `SetBarlineCommand`, `ToggleRepeatCommand`, `SetVoltaCommand`, and `ClearVoltaCommand` encapsulate validated mutation intent (`CommandType()`, `Validate()`) and yield invertible O(k) `Patch` values via `buildMeasureMetaPatch`, guaranteeing byte-identical 1-step Undo/Redo standalone and inside `BatchCommand`.
- **Specification Pattern (`score.Specification[*Score]`):** `HeaderSpec` inside `CompositeSpec` delegates barline placement, repeat-count bounds, and contiguous identical `Volta.GroupID` validation to `validateMeasureMapRepeatsAndVoltas`, enforcing identical invariants across JSON decode, `JW1` decode, MusicXML import, and command commits.
- **`coding-ontology/v1` Craft Budgets:** New repeat/volta logic is partitioned into cohesive pure modules (`repeat_volta.go`, `command_repeat_volta.go`, `apply_repeat_volta.go`, `jw1_repeat_volta.go`) so every file stays `<= 500` LOC (keeping `jw1.go` around 486 LOC and `command_v2.go` around 482 LOC), every function stays `<= 50` LOC with flat early-return guard clauses (`nesting <= 3`), and every Go interface obeys `ISP <= 4` methods.

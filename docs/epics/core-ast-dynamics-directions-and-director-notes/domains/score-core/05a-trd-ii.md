# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `core-ast-dynamics-directions-and-director-notes` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 1)  
> **Bounded Domain:** `score-core` (Wave 1 of 1 — sole domain slice)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: false` *(declarative AST values mutated by atomic copy-on-write commands with zero multi-stage domain lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `score` [`pkg/core/score`, `allowed_imports: ["measure", "note"]`, `pure: true`], `dsl` [`pkg/core/dsl`, `allowed_imports: ["measure", "note", "score"]`, `pure: true`], and `musicxml` [`pkg/core/musicxml`, `allowed_imports: ["measure", "note", "score"]`, `pure: true`])  
> **Exclusive Write Scope:** `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/codec_test.go`, `cmd/jiwa-cli/main_test.go`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/purity_test.go`, `pkg/core/playback/**`, `pkg/core/musicxml/codec.go`, `pkg/core/musicxml/import*.go`, `pkg/core/musicxml/export*.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today the pure Go score engine rejects extreme dynamics, sudden accents, performance text cues, and rehearsal notes, and it cannot atomically replace or clear an existing dynamic marking. This design expands the score model with thirteen integer dynamics, co-located text directions, persistent director notes, four undoable commands, and central pruning while keeping existing score files byte-identical. Dedicated sibling files under five hundred lines each preserve core purity, honor the frozen ontology, and unblock downstream playback, MusicXML, engraving, and editor epics.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Expanded Dynamics** | 13 tokens with pure-integer velocities, accent helpers, and atomic `SetDynamic` replace or clear |
| **Score Directions** | `SpanDirection` (`dir_*`), 4 categories, default placements, co-location, and `UpsertDirection` |
| **Director Notes** | `Score.DirectorNotes` (`dn_*`), bar or part scope, auto-prune on delete, and `Delta` sync |
| **Undo & Batch Safety** | Apply `DirectorNotesChanged` before `StructureChanged` early returns; reset stale batch patches |
| **Craft & File Ceiling** | Decompose into `direction.go`, `director_note.go`, `command_direction.go`, `apply_direction.go` (`<= 500` LOC) |
| **State Diagram** | `state_diagram_needed: false` (atomic copy-on-write score reducer, zero multi-stage lifecycles) |

---

## 1. First-Principles Domain Invariants

Before naming any transport, CLI flag, or downstream renderer, `score-core` is governed by **eight irreducible domain truths** over its pure copy-on-write state reducer:

```text
ScoreReducer:  Apply:    Score_t x Command -> (Score_{t+1}, Patch, affected, createdID, changed) | DomainError
PatchAlgebra:  Forward:  ApplyForward(Score_t, Patch) == Score_{t+1}
               Reverse:  ApplyReverse(Score_{t+1}, Patch) == Score_t   (byte-exact JSON round-trip)
Reconcile:     Every successful Apply ends with reconcileSpans + reconcileDirectorNotes + Score.Validate() == nil
DslCompiler:   Parse:    Score_t x ParseRequest -> BatchCommand | SyntaxError   (zero mutation on error)
```

### Concrete Worked Example (Atomic Edit, Co-Location & Auto-Prune)

1. Conductor Rina opens a two-bar score and dispatches `SetDynamic` on bar 1 beat 1 with `"ppp"`, minting `dyn_20`.
2. She replaces that dynamic with `"sfz"` via `SetDynamic`; the engine mutates `dyn_20` in-place without burning `NextID`, then Undo restores `"ppp"` and Redo restores `"sfz"`.
3. On bar 1 beat 2, she calls `UpsertDirection` twice without specifying placement: `"rit."` (`tempo`) and `"A"` (`rehearsal`) both anchor to the same event and materialize `"above"`.
4. She saves a bar-wide note on bar 1 (`dn_23`) and a part-scoped note on bar 2 (`dn_24`) via `UpsertDirectorNote`.
5. Deleting bar 2 via `DeleteMeasure` triggers central reconciliation in `Score.Apply()`, pruning `dn_24` before validation; one Undo restores both bar 2 and `dn_24` byte-identically.

### 1.1 Irreducible Domain Truths

1. **Pure Rational & Integer Arithmetic (`INV-RATIONAL-BEATS-SCORE`, `INV-CORE-PURE`, `AC-11`):**
   - Every calculation in `pkg/core/score` and `pkg/core/dsl` uses Go standard library integers and `measure.Fraction` only.
   - Zero `float32` or `float64` identifiers may appear anywhere in non-test `pkg/core/{measure,note,score,lint,dsl,musicxml}/*.go`, including string literals and `/* */` block comments (the frozen oracle strips only `//` line comments).
2. **13 Canonical `DynamicLevel` Tokens & Single-Source Accent Math (`AC-1`):**
   - Sustaining levels (8): `ppp`=`26`, `pp`=`38`, `p`=`54`, `mp`=`70`, `mf`=`86`, `f`=`102`, `ff`=`116`, `fff`=`124`.
   - Non-latching accents (3): `sfz`, `sf`, `fz` (default velocity `114`; attack `clamp(max(activeVel + 28, 114), 1, 127)`; `SettleLevel()` returns `("", false)`).
   - Attack-then-piano accents (2): `fp`, `sfp` (default velocity `108`; attack `clamp(max(activeVel + 22, 108), 1, 127)`; `SettleLevel()` returns `(DynP, true)`).
   - Invalid tokens return `IsValid() == false`, `Velocity() == 86`, `IsAccent() == false`, `IsSustaining() == false`, `SettleLevel() == ("", false)`.
3. **Explicit-Null Clear & In-Place Replace on `SetDynamic` (`AC-2`):**
   - `SetDynamicCommand.Level` is typed as `*DynamicLevel` (`json:"level"`, no `omitempty`), cleanly separating JSON `null` (clear existing dynamic) from `""` or `"ultra-loud"` (rejected with `ErrInvalidSpan`).
   - Replacing an existing `SpanDynamic` on `(staffId, startEventId)` updates `Level` in-place preserving `SpanID` and `NextID` (`createdID == ""`); matching the current level or clearing an absent dynamic returns `changed == false`.
4. **`SpanDirection` Co-Location, Normalization & Cross-Kind Hygiene (`AC-3`, `AC-4`):**
   - `SpanDirection` (`kind: "direction"`, prefix `PrefixDirection = "dir"`) validates `Category` (`technique`, `expression`, `tempo`, `rehearsal`), trimmed `Text` in `1..120` UTF-8 runes (`MaxDirectionTextRunes = 120`), and `Placement` (`""`, `above`, or `below`).
   - Default placement maps `technique`, `tempo`, and `rehearsal` to `"above"`, and `expression` to `"below"`. `Span.Normalize()` trims whitespace and materializes default placement on write in both `UpsertDirection` and `AddSpan`.
   - Direction fields (`Category`, `Text`, `Placement`) are forbidden on non-direction spans; `EndEventID`, `TiePitch`, `Level`, and `Direction` are forbidden on `SpanDirection`.
   - Multiple `SpanDirection`s may share one `(staffId, startEventId)` (including rests and grace notes) without colliding; `reconcileSpans()` retains valid co-located directions and prunes only orphans.
   - `Span.MarshalJSON()` emits `category`, `text`, and `placement` (`omitempty`) in `spanWithoutVoice` (never `voiceSlot`), keeping `SpanTie`, `SpanSlur`, `SpanDynamic`, and `SpanHairpin` JSON byte-identical.
5. **Persistent `DirectorNote` Identity, Bounds & Live References (`AC-5`, `AC-6`, `AC-7`):**
   - `Score.DirectorNotes` (`json:"directorNotes,omitempty"`) stores `DirectorNote` entities with prefix `PrefixDirectorNote = "dn"`, live `MeasureID`, optional live `PartID` (`omitempty`), and trimmed `Text` in `1..280` UTF-8 runes (`MaxDirectorNoteTextRunes = 280`).
   - Empty slices normalize to `nil` so v2.0 `.jiwa.json` fixtures omit `"directorNotes"` byte-identically.
   - `UniqueIDSpec` enforces non-empty `"dn"`-prefixed `NoteID`, valid syntax, `< Score.NextID`, and global uniqueness across all score node IDs; `DirectorNotesSpec` verifies `dn.Validate()`, live `MeasureID`, and optional live `PartID`.
6. **Transactional Pruning, `Patch` Early-Return Ordering & Stale-Batch Guard (`AC-8`, `AC-9`):**
   - `Score.Apply()` runs `next.reconcileDirectorNotes()` directly beside `next.reconcileSpans()` so `DeleteMeasure`, `RemovePart`, `InitEnsemblePreset`, and `BatchCommand` never leave dangling notes.
   - In both `Patch.ApplyForward()` and `Patch.ApplyReverse()`, `if p.DirectorNotesChanged` MUST execute **before** `if p.StructureChanged { return next }` so undoing `RemovePart` or `InitEnsemblePreset` restores pruned notes byte-identically.
   - When a `BatchCommand` creates and prunes a span or director note within the same batch so post-reconcile state equals `before`, `Score.Apply()` clears `SpansChanged` or `DirectorNotesChanged` and their before/after snapshots (`else if` guard), preventing Redo from re-injecting dangling entries.
   - `cloneDirectorNotes(src)` deep-copies slices (returning `nil` when empty) across `Score.Clone()`, `cloneScoreShallow()`, `buildStructuralPatch()`, and `buildDiffPatch()`.
7. **Mini-DSL Pointer-Isolation & Legacy Test Parity (`AC-10`):**
   - `parseNoteDSL` emits `SetDynamicCommand` by copying `lvl := pendingDyn` before taking `&lvl`, preventing loop-variable pointer aliasing across multi-note strips like `@ppp c4:4 @fff d4:4`.
   - Legacy test expectations that previously treated `sfz` or `fff` as invalid (`pkg/core/musicxml/codec_test.go:86` and `pkg/core/dsl/dsl_test.go:151`) update to genuinely invalid or coerced tokens (`<rfz/>`, `@ultra`, `@rfz`) while leaving `pkg/core/musicxml/*.go` production files untouched.
8. **Strict Ontology & Path Boundaries (`AC-11`, `AC-12`):**
   - `pkg/core/score` imports only Go stdlib plus `measure` and `note`; `pkg/core/dsl` imports only Go stdlib plus `measure`, `note`, and `score`.
   - Zero edits touch `docs/ontology.cue`, `pkg/core/purity_test.go`, `pkg/core/playback/**`, `pkg/core/musicxml` production files, `cmd/jiwa-cli/main.go`, `web/**`, or any protected path.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Dynamics, text directions, and director notes are declarative AST values modified by single-step atomic copy-on-write commands with zero multi-stage workflows or approval states.

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity lives strictly inside two pure Go packages (`pkg/core/score` and `pkg/core/dsl`) with zero filesystem, clock, network, or UI dependencies.

### 2.1 File Decomposition & `<= 500` LOC Budget (`coding-ontology/v1`)

Both `span.go` (`496` LOC) and `command_v2.go` (`479` LOC) already approach the `500`-line craft ceiling. Moving `DynamicLevel` methods and direction logic into `direction.go`, isolating `DirectorNote` in `director_note.go`, isolating command structs/handlers in `command_direction.go` and `apply_direction.go`, and extracting post-apply patch reconciliation into `apply_helpers.go` keeps every non-test file well within `<= 500` LOC:

#### New Domain Files (`pkg/core/score`)

| File | Responsibility | Est. LOC |
| :--- | :--- | :---: |
| `pkg/core/score/direction.go` | 13-token `DynamicLevel` table + accent helpers, `DirectionCategory`, `DirectionPlacement`, `Span.Normalize`/`EffectivePlacement`/`validateDirectionSpan` | `~175` |
| `pkg/core/score/director_note.go` | `DirectorNote` entity (`Clone`, `Equal`, `Normalize`, `Validate`), `cloneDirectorNotes`, `directorNotesEqual`, `reconcileDirectorNotes`, `DirectorNotesSpec` | `~140` |
| `pkg/core/score/command_direction.go` | `SetDynamicCommand`, `UpsertDirectionCommand`, `UpsertDirectorNoteCommand`, `RemoveDirectorNoteCommand` structs + `CommandType`/`Validate` | `~145` |
| `pkg/core/score/apply_direction.go` | Flat guard-clause handlers (`<= 50` LOC each) for all four commands | `~215` |

#### Modified Pure-Core Files (`pkg/core/score`, `pkg/core/dsl`)

| File | Responsibility | Current / Est. LOC |
| :--- | :--- | :---: |
| `pkg/core/score/id.go` | Add `PrefixDirection = "dir"` and `PrefixDirectorNote = "dn"` | `100` -> `102` |
| `pkg/core/score/span.go` | Add `SpanDirection`, `Category`/`Text`/`Placement`, `MarshalJSON`, `Prefix`, `Equal`, `Validate`, `reconcileSpans`; move `DynamicLevel` out | `496` -> `~490` |
| `pkg/core/score/score.go` | Add `DirectorNotes []DirectorNote` (`omitempty`) on `Score` and deep-copy in `Score.Clone()` | `321` -> `~324` |
| `pkg/core/score/delta.go` | Add `DirectorNotesChanged` + snapshots on `Patch` (before `StructureChanged`), optional fields on `Delta`, clone in `cloneScoreShallow` | `364` -> `~388` |
| `pkg/core/score/command.go` | Register `CmdSetDynamic`, `CmdUpsertDirection`, `CmdUpsertDirectorNote`, `CmdRemoveDirectorNote` in `commandDecoders` | `451` -> `~455` |
| `pkg/core/score/apply_helpers.go` | Wire `DirectorNotesChanged` into `buildStructuralPatch`/`buildDiffPatch`; add `syncReconciledPatch` helper | `259` -> `~295` |
| `pkg/core/score/apply_structure.go` | Normalize incoming span via `c.Span.Clone().Normalize()` in `applyAddSpan` | `290` -> `~290` |
| `pkg/core/score/command_v2.go` | Route 4 new commands in `applyWithoutReconcile`; delegate post-apply reconcile/reset to `syncReconciledPatch` | `479` -> `~488` |
| `pkg/core/score/validate.go` | Extend `UniqueIDSpec` for `DirectorNotes`; add `case SpanDirection:` in `SpanIntegritySpec`; append `DirectorNotesSpec` | `363` -> `~378` |
| `pkg/core/dsl/dsl.go` | Emit `SetDynamicCommand` with loop-safe `&lvl` copy for `@<token>` markings | `345` -> `~348` |

Test files (`direction_test.go`, `dsl_test.go`, `codec_test.go`, `cmd/jiwa-cli/main_test.go`) verify all acceptance criteria without touching production code outside `pkg/core/score` and `pkg/core/dsl`.

### 2.2 Detailed Pure-Core Algorithms & Edge Cases

- **`syncReconciledPatch(before, next *Score, patch *Patch, affected []string) []string` (`apply_helpers.go`):**
  1. Snapshot `beforeSpans := cloneSpans(before.Spans)` and run `strippedRefs := next.reconcileSpans()`.
  2. If `!spansEqual(beforeSpans, next.Spans)`, set `patch.SpansChanged = true`, `BeforeSpans = beforeSpans`, `AfterSpans = cloneSpans(next.Spans)`. Else if `patch.SpansChanged`, reset `patch.SpansChanged = false`, `BeforeSpans = nil`, `AfterSpans = nil`.
  3. Merge `strippedRefs` via `mergeStrippedMeasuresIntoPatch` if non-empty.
  4. Snapshot `beforeNotes := cloneDirectorNotes(before.DirectorNotes)` and run `next.reconcileDirectorNotes()`.
  5. If `!directorNotesEqual(beforeNotes, next.DirectorNotes)`, set `patch.DirectorNotesChanged = true`, `BeforeDirectorNotes = beforeNotes`, `AfterDirectorNotes = cloneDirectorNotes(next.DirectorNotes)`. Else if `patch.DirectorNotesChanged`, reset `patch.DirectorNotesChanged = false`, `BeforeDirectorNotes = nil`, `AfterDirectorNotes = nil`.
  6. Return `affected`.
- **`(*Score).reconcileDirectorNotes()` (`director_note.go`):**
  - If `len(s.DirectorNotes) == 0`, normalize `s.DirectorNotes = nil` and return.
  - Build `liveMeasures` from `s.MeasureMap` and `liveParts` from `s.Parts`.
  - Keep notes whose `MeasureID` is live and whose `PartID == ""` or is live. Normalize empty results to `nil`.
- **`applyUpsertDirection` move tracking (`apply_direction.go`):**
  - When updating an existing `SpanDirection` whose `StartEventID` changes to a different measure, resolve both the previous measure ID and target measure ID and return both (deduplicated) in `affected`.
- **`applyRemoveDirectorNote` empty-slice normalization (`apply_direction.go`):**
  - After removing the matching element, assign `next.DirectorNotes = cloneDirectorNotes(remaining)` so removing the last note yields `nil` and omits `"directorNotes"` in JSON.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All I/O, CLI argument parsing, WASM bindings, and browser adapters stay isolated outside `pkg/core` and require **zero production edits** in Vertical Epic 1:

- **CLI Adapter (`cmd/jiwa-cli/main.go`):** Unmodified. Already decodes commands via `score.UnmarshalCommand`, executes through `session.Session.{Dispatch,Undo,Redo}`, validates via `Score.Validate()`, and runs `dsl.DslParser.Parse`. Epic 1 adds integration tests only in `cmd/jiwa-cli/main_test.go`.
- **WASM Bridge (`cmd/jiwa-wasm/protocol.go`):** Unmodified. Automatically decodes the four new commands through `score.UnmarshalCommand` and serializes optional `Delta.DirectorNotesChanged`/`DirectorNotes` (`omitempty`). WASM rebuild and TS contracts wait for Epic 3.
- **MusicXML Adapter (`pkg/core/musicxml/*.go` production files):** Unmodified. Because `import_types.go` checks `lvl.IsValid()` before coercing, `<sfz/>` now parses natively; only `pkg/core/musicxml/codec_test.go:86` switches `<sfz/>` to `<rfz/>` so `WarnDynamicCoerced` stays tested.
- **Rehearsal Link (`pkg/core/score/jw1.go`):** Unmodified. Safely round-trips all 13 `DynamicLevel` tokens and ignores `SpanDirection` and `DirectorNotes` without breaking URL budgets.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Narrow Interfaces (`ISP <= 4`, `DIP`)

`score-core` introduces **zero new interfaces** and widens **zero existing interfaces**, preserving full ISP (`<= 4` methods) and DIP compliance:

| Interface (Package) | Methods | ISP | Epic 1 Delta |
| :--- | :--- | :---: | :--- |
| `Command` (`score`) | `CommandType()`, `Validate()` | `2 / 4` | Implemented by 4 new command structs |
| `Specification[T]` (`score`) | `IsSatisfiedBy(candidate T) error` | `1 / 4` | Implemented by `DirectorNotesSpec` |
| `Parser` (`dsl`) | `Parse(s, req) (BatchCommand, error)` | `1 / 4` | Emits `SetDynamicCommand` for `@<token>` |

### 4.2 Exact Go Types, Methods & JSON Wire Schemas

#### `pkg/core/score/id.go`

```go
const (
    PrefixDirection    = "dir"
    PrefixDirectorNote = "dn"
)
```

#### `pkg/core/score/direction.go`

```go
const MaxDirectionTextRunes = 120

// DynamicLevel canonical 13 tokens.
const (
    DynPPP DynamicLevel = "ppp"
    DynPP  DynamicLevel = "pp"
    DynP   DynamicLevel = "p"
    DynMP  DynamicLevel = "mp"
    DynMF  DynamicLevel = "mf"
    DynF   DynamicLevel = "f"
    DynFF  DynamicLevel = "ff"
    DynFFF DynamicLevel = "fff"
    DynSFZ DynamicLevel = "sfz"
    DynSF  DynamicLevel = "sf"
    DynFZ  DynamicLevel = "fz"
    DynFP  DynamicLevel = "fp"
    DynSFP DynamicLevel = "sfp"
)

// Receiver methods on DynamicLevel (pure integer, zero floats):
// IsValid() bool
// Velocity() int                           // default 86 for invalid
// IsAccent() bool                          // sfz, sf, fz, fp, sfp
// IsSustaining() bool                      // ppp..fff
// SettleLevel() (DynamicLevel, bool)       // sustaining -> (d, true); fp/sfp -> (DynP, true); else ("", false)
// ResolveAttackVelocity(activeVel int) int // sfz/sf/fz: clamp(max(active+28,114),1,127); fp/sfp: clamp(max(active+22,108),1,127)

type DirectionCategory string

const (
    DirectionTechnique  DirectionCategory = "technique"
    DirectionExpression DirectionCategory = "expression"
    DirectionTempo      DirectionCategory = "tempo"
    DirectionRehearsal  DirectionCategory = "rehearsal"
)
// Methods: IsValid() bool, DefaultPlacement() DirectionPlacement

type DirectionPlacement string

const (
    DirectionAbove DirectionPlacement = "above"
    DirectionBelow DirectionPlacement = "below"
)
// Methods: IsValid() bool
```

#### `pkg/core/score/span.go` (Additive Fields & Methods)

```go
const SpanDirection SpanKind = "direction"

type Span struct {
    SpanID       NodeID             `json:"spanId"`
    Kind         SpanKind           `json:"kind"`
    StaffID      NodeID             `json:"staffId"`
    VoiceSlot    int                `json:"voiceSlot"`
    StartEventID NodeID             `json:"startEventId"`
    EndEventID   NodeID             `json:"endEventId,omitempty"`
    TiePitch     *note.Pitch        `json:"tiePitch,omitempty"`
    Level        DynamicLevel       `json:"level,omitempty"`
    Direction    HairpinDirection   `json:"direction,omitempty"`
    Category     DirectionCategory  `json:"category,omitempty"`
    Text         string             `json:"text,omitempty"`
    Placement    DirectionPlacement `json:"placement,omitempty"`
}
// Added to spanWithoutVoice in Span.MarshalJSON() with identical omitempty tags.
// Added methods: IsDirection() bool, EffectivePlacement() DirectionPlacement, Normalize() Span.
```

#### `pkg/core/score/director_note.go` & `pkg/core/score/score.go`

```go
const MaxDirectorNoteTextRunes = 280

type DirectorNote struct {
    NoteID    NodeID `json:"noteId"`
    MeasureID NodeID `json:"measureId"`
    PartID    NodeID `json:"partId,omitempty"`
    Text      string `json:"text"`
}
// Receiver methods: Clone() DirectorNote, Equal(other DirectorNote) bool,
// Normalize() DirectorNote, Validate() error.

// Additive field on Score (pkg/core/score/score.go):
// DirectorNotes []DirectorNote `json:"directorNotes,omitempty"`
```

#### `pkg/core/score/command_direction.go` (Wire Contracts & Error Mapping)

```go
const (
    CmdSetDynamic         CommandKind = "SetDynamic"
    CmdUpsertDirection    CommandKind = "UpsertDirection"
    CmdUpsertDirectorNote CommandKind = "UpsertDirectorNote"
    CmdRemoveDirectorNote CommandKind = "RemoveDirectorNote"
)

type SetDynamicCommand struct {
    StaffID      NodeID        `json:"staffId"`
    StartEventID NodeID        `json:"startEventId"`
    Level        *DynamicLevel `json:"level"` // explicit null clears; no omitempty
}

type UpsertDirectionCommand struct {
    SpanID       NodeID             `json:"spanId,omitempty"`
    StaffID      NodeID             `json:"staffId"`
    StartEventID NodeID             `json:"startEventId"`
    Category     DirectionCategory  `json:"category"`
    Text         string             `json:"text"`
    Placement    DirectionPlacement `json:"placement,omitempty"`
}

type UpsertDirectorNoteCommand struct {
    NoteID    NodeID `json:"noteId,omitempty"`
    MeasureID NodeID `json:"measureId"`
    PartID    NodeID `json:"partId,omitempty"`
    Text      string `json:"text"`
}

type RemoveDirectorNoteCommand struct {
    NoteID NodeID `json:"noteId"`
}
```

#### Command Validation & Error Code Contract

| Command | Invalid Target / Missing Ref | Invalid Payload / Bounds |
| :--- | :--- | :--- |
| **`SetDynamic`** | Bad or missing `staffId`, `startEventId` -> `ErrInvalidTarget` | Non-nil invalid `level` (`""`, `"ultra-loud"`) -> `ErrInvalidSpan` |
| **`UpsertDirection`** | Bad or missing `spanId`, `staffId`, `startEventId`, or non-direction `spanId` -> `ErrInvalidTarget` | Bad `category`, blank or `> 120`-rune `text`, bad `placement` -> `ErrInvalidSpan` |
| **`UpsertDirectorNote`** | Bad or missing `noteId` (must have `"dn"` prefix), `measureId`, or non-empty `partId` -> `ErrInvalidTarget` | Blank or `> 280`-rune trimmed `text` -> `ErrInvalidScore` |
| **`RemoveDirectorNote`** | Bad, non-`"dn"` prefix, or missing `noteId` -> `ErrInvalidTarget` | N/A |

#### `pkg/core/score/delta.go` (Additive `Patch` & `Delta` Fields)

```go
// Additive fields on Delta (omitempty preserves 100% backward compatibility):
// DirectorNotesChanged bool           `json:"directorNotesChanged,omitempty"`
// DirectorNotes        []DirectorNote `json:"directorNotes,omitempty"`

// Additive fields on Patch (applied BEFORE if p.StructureChanged { return next }):
// DirectorNotesChanged bool
// BeforeDirectorNotes  []DirectorNote
// AfterDirectorNotes   []DirectorNote
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `score-core` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single repo; 100% Go stdlib in `pkg/core`; zero edits to `go.mod` or `go.sum` |
| **III. Config & IV. Backing Services** | Zero env vars, filesystem I/O, clocks, randomness, or network calls in `pkg/core` |
| **VI. Stateless Processes** | Pure copy-on-write `Score.Apply()` and `Patch` algebra with zero shared mutable globals |
| **IX. Disposability & X. Dev/Prod Parity** | Identical `pkg/core` compiles natively for `jiwa-cli` and to WASM for the browser |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes in core; stable `dir_*` and `dn_*` IDs; typed `DomainError` codes |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new core type encapsulates its invariants through behavioral receiver methods (zero anemic `0`-method structs):

- **Aggregate Root (`Score` in `pkg/core/score`):** Owns canonical `MeasureMap`, `Parts`, `Spans`, `CustomTimbres`, `DirectorNotes`, and monotonic `NextID`. All state mutations pass exclusively through `Score.Apply(cmd)` with copy-on-write cloning, central `reconcileSpans()` + `reconcileDirectorNotes()`, and full post-invariant validation (`Score.Validate()`).
- **Entity (`Span`, `DirectorNote`):** Identified by stable monotonic `NodeID`s (`dyn_*`, `dir_*`, `dn_*`). Both own rich domain methods (`Clone`, `Equal`, `Normalize`, `Validate`, plus `Span.Prefix`, `Span.IsDirection`, `Span.EffectivePlacement`) so command handlers and specs delegate invariant checks directly to the entities.
- **Value Object (`DynamicLevel`, `DirectionCategory`, `DirectionPlacement`):** Immutable typed string value objects owning validation and domain rules (`DynamicLevel.IsValid`, `Velocity`, `IsAccent`, `IsSustaining`, `SettleLevel`, `ResolveAttackVelocity`; `DirectionCategory.IsValid`, `DefaultPlacement`; `DirectionPlacement.IsValid`), eliminating duplicated token switches across `score`, `dsl`, and future `playback`.
- **Specification (`Specification[*Score]` — `UniqueIDSpec`, `SpanIntegritySpec`, `DirectorNotesSpec`):** Composed inside `scoreValidationSpec` (`CompositeSpec[*Score]`) under a 1-method interface so every structural, ID, span, and director-note invariant is independently testable and enforced uniformly on every mutation and JSON load.
- **Command & Invertible Memento/Patch (`Command` + `Patch` / `Delta`):** Encapsulates every user edit (`SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`) as a self-validating JSON-serializable command producing a minimal invertible `Patch` for byte-exact Undo/Redo and `O(k)` `Delta` projection.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/score-core/06-software.md`, reject immediately if **any** of the following occur:

- Any occurrence of `float32` or `float64` in non-test `pkg/core/{measure,note,score,lint,dsl,musicxml}/*.go` (including string literals or `/* */` block comments), any non-stdlib import, or any violation of `docs/ontology.cue`.
- Any touched non-test Go file exceeds `500` LOC (especially `span.go` or `command_v2.go`), any handler exceeds `50` LOC or `nesting > 3`, any interface exceeds `4` methods, or any new domain type is an anemic `0`-method struct.
- `SetDynamicCommand.Level` has `omitempty` (breaking explicit `"level": null` clear), or replacing an existing dynamic burns `NextID` / triggers duplicate-dynamic errors.
- `Span.MarshalJSON()` emits `voiceSlot` on `SpanDirection`, strips `category`/`text`/`placement`, or alters existing `SpanTie`/`SpanSlur`/`SpanDynamic`/`SpanHairpin` JSON; or `reconcileSpans()` drops or collapses co-located `SpanDirection`s.
- `Patch.ApplyForward()` or `Patch.ApplyReverse()` applies `DirectorNotesChanged` **after** `if p.StructureChanged { return next }`, or `Score.Apply()` lacks the stale-patch reset guard for `BatchCommand` add-then-prune sequences, or removing the last `DirectorNote` leaves a non-nil empty slice instead of `nil`.
- `dsl.go` aliases `&pendingDyn` across loop iterations instead of copying `lvl := pendingDyn`, or `musicxml/codec_test.go` / `dsl_test.go` are left broken.
- Any protected or out-of-scope file is modified (`docs/ontology.cue`, `pkg/core/purity_test.go`, `pkg/core/playback/**`, production `pkg/core/musicxml/*.go`, `cmd/jiwa-cli/main.go`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `go.mod`, `Makefile`).
- `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...`, `bizwf ontology check`, or `./scripts/goal-expressive-directions-oracle.sh` (`>= 3/11`, `BIZWF_ORACLE_METRIC >= 27.27`) fails.

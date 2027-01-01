# 02b. Epic PRD — `core-ast-dynamics-directions-and-director-notes`

> **Epic:** `core-ast-dynamics-directions-and-director-notes` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 1)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(pure-Go core AST, validation, commands, Mini-DSL, and CLI tests; playback, MusicXML, WASM, engraving, and Web UI wait for Epics 2–5)* | `state_diagram_needed: false`  
> **Planned Bounded Domain:** `score-core` (`pkg/core/score`, `pkg/core/dsl`, `pkg/core/musicxml/codec_test.go`, `cmd/jiwa-cli/main_test.go`)  
> **Research Council Roster:** Product Manager, Software Architect, Symbolic Music AST Architect, Go Core Purity Reviewer, Music Notation Semantics Specialist

---

## In Three Sentences

Today musicians cannot write extreme dynamics, sudden accents, performance cues like plucked strings, or rehearsal notes because the core score model rejects them and lacks atomic replacement commands. This first vertical epic adds thirteen canonical dynamics, score text directions, persistent director notes, and undoable editing commands inside the pure Go core. Existing score files, rehearsal links, and corpus scores stay completely unchanged, while audio synthesis, MusicXML export, engraving, and browser editors wait for later epics.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Epic** | Vertical Epic 1 of `expressive-directions-and-director-notes` (1/11 to 3/11+ checks, 27.27%+) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false` |
| **Expanded Dynamics** | 13 tokens (`ppp..fff`, `sfz..sfp`), integer velocities, atomic `SetDynamic` replace/clear |
| **Score Directions** | `SpanDirection` (`dir_*`), 4 categories, placement defaults, co-location, `UpsertDirection` |
| **Director Notes** | `Score.DirectorNotes` (`dn_*`), bar/part scope, `Upsert`/`Remove`, auto-prune on delete |
| **Out of Scope** | Playback compilation, MusicXML production code, WASM, Web UI, protected paths |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

In goal `expressive-directions-and-director-notes`, `jiwa` currently passes only **1 of 11** oracle checks (`9.09%`, corpus and ontology regression only). Every downstream playback, MusicXML, engraving, and editor epic is blocked by five concrete gaps in the pure Go core:

1. **Restricted dynamic vocabulary:** `DynamicLevel` only allows six sustaining levels (`pp` through `ff`), rejecting `ppp`, `fff`, and all five single-attack accents (`sfz`, `sf`, `fz`, `fp`, `sfp`).
2. **No atomic replace or clear dynamic command:** `AddSpan` errors with a duplicate-dynamic failure when replacing an existing marking on a note and cannot remove a dynamic in one operation.
3. **No score text directions:** There is no `SpanDirection` span kind, so technique switches (`pizz.`, `arco`), expression text (`dolce`), tempo cues (`rit.`), and rehearsal marks (`A`) cannot be stored, validated, or edited.
4. **No persistent director notes:** `Score` has no `DirectorNotes` slice, no upsert or remove commands, no validation rules, and no automatic pruning when a bar or part is deleted.
5. **Mini-DSL dynamic gap:** Note-strip shorthand rejects `@sfz`, `@fp`, `@ppp`, and `@fff` because it delegates dynamic checks directly to `DynamicLevel.IsValid()`.

### Concrete Worked Example (String & Choral Rehearsal Markup)

1. **Apply, replace, and clear dynamics:** Conductor "Rina" opens a 16-bar *Ode to Joy* score and sets bar 1 beat 1 to `ppp`, then replaces it atomically with `sfz` via `SetDynamic` without triggering a duplicate error. She presses Undo to return to `ppp`, Redo to restore `sfz`, and clears beat 2 by passing a null level.
2. **Stack orthogonal score directions:** Rina attaches a technique cue `"pizz."` (above) on beat 1, an expression cue `"dolce"` (below) on beat 3, and stacks both tempo `"rit."` and rehearsal mark `"A"` onto beat 5 with omitted placement resolving automatically to `"above"`.
3. **Edit a direction in-place:** Rina updates the `"pizz."` span ID in-place via `UpsertDirection` to `"arco"`, preserving its `dir_*` identifier and cleanly reverting on Undo.
4. **Attach persistent director notes:** Rina saves a bar-wide note on bar 1 (`"Breathe together before bar 2"`) and a Soprano-scoped note on bar 2 (`"Soprano watch F# tuning"`), then edits the bar 1 note in-place.
5. **Delete a bar with automatic pruning:** Rina deletes bar 2 via `DeleteMeasure`. The core automatically prunes the bar 2 Soprano note so `Score.Validate()` passes immediately, and a single Undo restores both bar 2 and its director note byte-identically.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 1 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir / Ensemble Director ("Rina")** | Web Editor (Epics 3–5) | Mark dynamics, cues, and rehearsal notes cleanly | Atomic commands, co-located cues, lossless undo/redo |
| **Core & CLI Maintainer ("Nadia")** | Native Go CLI and CI | Validate, replay, and author scores deterministically | Pure integer AST, strict specs, zero-float CLI parity |

### North-Star Measurable Exit Criteria

1. **Pure-Go AST, Specs & Commands (`score-core`):** `pkg/core/score` and `pkg/core/dsl` deliver all 13 dynamics, `SpanDirection`, `DirectorNote`, four undoable commands, central reconciliation, and updated tests with zero floats and zero external imports.
2. **CLI, Purity & Ontology Verification:** `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...` and `bizwf ontology check` pass with `docs/ontology.cue` unmodified.
3. **Frozen Oracle Progress:** `./scripts/goal-expressive-directions-oracle.sh` turns `check:ast-expanded-dynamics-and-replace` and `check:ast-directions-and-director-notes` green while keeping `check:corpus-and-ontology-zero-regression` green (`>= 3/11`, `BIZWF_ORACLE_METRIC >= 27.27`).

---

## 2. Research Council Decisions (Resolving All 7 Challenges + 3 Discovered Traps)

Every decision below was audited against `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/protocol.go`, `docs/ontology.cue`, and `scripts/goal-expressive-directions-oracle.sh`.

### Decision 1 (Challenge #7): 13 Canonical Dynamics & Pure-Integer Accent Helpers

Extend `DynamicLevel` in `pkg/core/score/span.go` to 13 canonical tokens with pure integer MIDI velocities and single-source-of-truth helper methods so Epic 2 playback never duplicates token switches.

- **Pure helper methods on `DynamicLevel`:**
  - `IsValid() bool` returns true for all 13 canonical tokens below.
  - `Velocity() int` returns the canonical integer velocity (defaulting to `86` for invalid values).
  - `IsAccent() bool` returns true for `sfz`, `sf`, `fz`, `fp`, and `sfp`.
  - `IsSustaining() bool` returns true for valid non-accent levels (`ppp` through `fff`).
  - `SettleLevel() (DynamicLevel, bool)` returns `(d, true)` for sustaining levels, `(DynP, true)` for `fp` and `sfp`, and `("", false)` for non-latching `sfz`, `sf`, `fz`, or invalid levels.
  - `ResolveAttackVelocity(activeVel int) int` computes `clamp(max(activeVel + 28, 114), 1, 127)` for `sfz`, `sf`, and `fz`, `clamp(max(activeVel + 22, 108), 1, 127)` for `fp` and `sfp`, and `d.Velocity()` for sustaining levels.

#### Sustaining Dynamics (8 Tokens)

| Token | Constant | Velocity | Settle Behavior |
| :--- | :--- | :---: | :--- |
| `ppp` | `DynPPP` | 26 | Sustains at `ppp` (26) |
| `pp` | `DynPP` | 38 | Sustains at `pp` (38) |
| `p` | `DynP` | 54 | Sustains at `p` (54) |
| `mp` | `DynMP` | 70 | Sustains at `mp` (70) |
| `mf` | `DynMF` | 86 | Sustains at `mf` (86) |
| `f` | `DynF` | 102 | Sustains at `f` (102) |
| `ff` | `DynFF` | 116 | Sustains at `ff` (116) |
| `fff` | `DynFFF` | 124 | Sustains at `fff` (124) |

#### Single-Attack Accent Dynamics (5 Tokens)

| Token | Constant | Default Velocity | Attack & Settle Rule |
| :--- | :--- | :---: | :--- |
| `sfz` | `DynSFZ` | 114 | `max(active+28, 114)`, non-latching |
| `sf` | `DynSF` | 114 | `max(active+28, 114)`, non-latching |
| `fz` | `DynFZ` | 114 | `max(active+28, 114)`, non-latching |
| `fp` | `DynFP` | 108 | `max(active+22, 108)`, settles to `p` (54) |
| `sfp` | `DynSFP` | 108 | `max(active+22, 108)`, settles to `p` (54) |

### Decision 2 (Challenge #6): `SetDynamic` Command & Nullable Level Semantics

Register `CmdSetDynamic = "SetDynamic"` (`SetDynamicCommand`) in `pkg/core/score/command_direction.go` and `command.go`.

- **Wire payload:** `StaffID NodeID`, `StartEventID NodeID`, and `Level *DynamicLevel` (`json:"level"`, no `omitempty`). Using a pointer cleanly distinguishes JSON `null` (clear dynamic) from `""` or `"ultra-loud"` (invalid level, rejected with `ErrInvalidSpan`).
- **Target validation:** `Validate()` checks `StaffID` and `StartEventID` (`ErrInvalidTarget`) and rejects `Level != nil && !Level.IsValid()` (`ErrInvalidSpan`). `applySetDynamic` verifies `StartEventID` exists on `StaffID` (`ErrInvalidTarget`).
- **Atomic mutation rules:**
  - When `Level == nil`: remove any existing `SpanDynamic` on `(StaffID, StartEventID)` (no-op with `changed = false` if none exists).
  - When `Level != nil` and a `SpanDynamic` exists: no-op if the level is unchanged, or update `Level` **in-place preserving `SpanID`** (no `NextID` burn, `createdID = ""`, avoids duplicate-dynamic errors).
  - When `Level != nil` and no `SpanDynamic` exists: mint `PrefixDynamic` (`dyn_*`), append the new span, and return `createdID = string(spanID)`.
  - Emit a lightweight non-structural `Patch` with `SpansChanged: true`, cloned before/after spans, and `affected = [measureID]`.

### Decision 3 (Challenges #1 & #3): `SpanDirection` Model, JSON Codec, Co-Location & Defaults

Add `PrefixDirection = "dir"` in `pkg/core/score/id.go` and `SpanDirection SpanKind = "direction"` with anti-anemic enums in `pkg/core/score/span.go`.

- **Enums & defaults:**
  - `DirectionCategory`: `"technique"`, `"expression"`, `"tempo"`, `"rehearsal"` with `IsValid() bool` and `DefaultPlacement() DirectionPlacement`.
  - `DirectionPlacement`: `"above"`, `"below"` with `IsValid() bool`.
  - Default placement maps `technique`, `tempo`, and `rehearsal` to `"above"`, and `expression` to `"below"`.
- **`Span` extensions & JSON fidelity:** Add `Category`, `Text`, and `Placement` (all `omitempty`) to `Span` and to the `spanWithoutVoice` struct inside `Span.MarshalJSON()`. Leave `spanWithVoice` (`SpanTie`, `SpanSlur`) untouched so existing v2.0 JSON stays byte-identical.
- **Methods & validation rules:**
  - Update `Span.Prefix()` (`case SpanDirection: return PrefixDirection`), `Span.Equal()`, `Span.IsDirection()`, and add `Span.EffectivePlacement()` and `Span.Normalize()`.
  - Reject direction-only fields (`Category`, `Text`, `Placement`) on non-direction spans (`ErrInvalidSpan`).
  - On `SpanDirection`, reject `EndEventID`, `TiePitch`, `Level`, and `Direction` (`ErrInvalidSpan`), require valid `Category`, require trimmed `Text` in `1..120` UTF-8 runes (`MaxDirectionTextRunes = 120`), and allow `Placement == "" || Placement.IsValid()` in `Span.Validate()` while commands materialize canonical `"above"` or `"below"` on write.
- **Co-location, rest anchoring & pruning:**
  - Both `SpanIntegritySpec` and `reconcileSpans()` allow multiple `SpanDirection`s on the same `(staffId, startEventId)` (identity is `SpanID`) and allow anchoring to notes, chords, rests, or grace notes (matching `SpanDynamic`).
  - Add `case SpanDirection: kept = append(kept, sp)` in `reconcileSpans()` so orphaned directions are pruned when their anchor event disappears without collapsing valid co-located directions.
  - Normalize `Span` in `applyAddSpan` via `sp.Normalize()` so both `AddSpan` and `UpsertDirection` trim text and fill default placement identically.

### Decision 4 (Challenge #3): `UpsertDirection` Command Contract

Register `CmdUpsertDirection = "UpsertDirection"` (`UpsertDirectionCommand`) in `pkg/core/score/command_direction.go`.

- **Wire payload:** Optional `SpanID`, required `StaffID`, `StartEventID`, `Category`, `Text`, and optional `Placement`.
- **Validation:** Check optional `SpanID` (`ErrInvalidTarget`), required `StaffID` and `StartEventID` (`ErrInvalidTarget`), valid `Category`, trimmed `Text` in `1..120` UTF-8 runes, and empty or valid `Placement` (`ErrInvalidSpan`). Verify `StartEventID` belongs to `StaffID` (`ErrInvalidTarget`).
- **Insert vs. in-place update:**
  - Omit `SpanID` to mint `PrefixDirection` (`dir_*`), append the normalized `SpanDirection`, and return `createdID = string(spanID)`.
  - Supply an existing `SpanID` to replace its fields in-place (preserving `SpanID`, returning `createdID = ""`). Reject unknown `SpanID` or any `SpanID` whose `Kind != SpanDirection` with `ErrInvalidTarget`.
  - Return a no-op (`changed = false`) when the normalized target equals the existing span; otherwise emit a non-structural `Patch` with `SpansChanged: true` and `affected` containing the target (and prior, if moved) measure ID.
- **Deletion:** Existing `RemoveSpan` deletes any `SpanDirection` cleanly by `SpanID` with byte-exact Undo/Redo.

### Decision 5 (Challenges #4 & #5): `DirectorNote` Model, Commands & Validation Specs

Add `PrefixDirectorNote = "dn"` in `pkg/core/score/id.go`, `DirectorNote` in `pkg/core/score/director_note.go`, and `DirectorNotes []DirectorNote` (`json:"directorNotes,omitempty"`) on `Score`.

- **Entity contract (`DirectorNote`):** Fields `NoteID`, `MeasureID`, optional `PartID` (`omitempty`), and `Text` (trimmed non-empty, `1..280` UTF-8 runes, `MaxDirectorNoteTextRunes = 280`). Owns `Clone()`, `Equal()`, `Normalize()`, and `Validate()`.
- **Commands (`command_direction.go`, `apply_direction.go`):**
  - `UpsertDirectorNote`: validates optional `NoteID` (prefix `"dn"`, `ErrInvalidTarget`), live `MeasureID` (`ErrInvalidTarget`), optional live `PartID` (`ErrInvalidTarget`), and trimmed `Text` in `1..280` UTF-8 runes (`ErrInvalidScore`). Inserts with a newly minted `dn_*` ID when `NoteID` is empty, or performs full-replacement in-place update when `NoteID` is supplied (allowing `PartID: ""` to promote a note to bar-wide and no-oping when unchanged).
  - `RemoveDirectorNote`: validates `NoteID` (`ErrInvalidTarget`), removes the matching note (normalizing an empty slice to `nil`), and emits a lightweight non-structural `Patch`.
- **Validation specs (`validate.go`):**
  - Extend `UniqueIDSpec` to validate every `DirectorNote.NoteID` (non-empty, prefix `"dn"`, valid syntax, `< NextID`, globally unique across all score nodes).
  - Register `DirectorNotesSpec` at the end of `scoreValidationSpec` to enforce `dn.Validate()`, live `MeasureID` in `MeasureMap`, and optional live `PartID` in `Parts` (`ErrInvalidScore`).

### Decision 6 (Challenge #4 + Discovered Trap #1): `Patch`, `Delta`, Deep-Copy & Reconcile Ordering

Ensure byte-exact Undo/Redo across non-structural edits, `DeleteMeasure`, `RemovePart`, `InitEnsemblePreset`, and `BatchCommand`.

- **Deep-copy & nil-empty invariant:** `cloneDirectorNotes(src)` returns `nil` when empty and allocates a fresh slice otherwise. Wire it into `Score.Clone()`, `cloneScoreShallow()`, `buildStructuralPatch()`, and `buildDiffPatch()`.
- **Non-structural `Patch` + `Delta` (`delta.go`):**
  - Add `DirectorNotesChanged`, `BeforeDirectorNotes`, and `AfterDirectorNotes` to `Patch`.
  - Add `DirectorNotesChanged` (`json:"directorNotesChanged,omitempty"`) and `DirectorNotes` (`json:"directorNotes,omitempty"`) to `Delta`, populated inside `Patch.ToDelta()`. Using `omitempty` preserves 100% backward compatibility with existing `Delta` tests while propagating `DeleteMeasure` pruning on long (`> 16` bar) scores through `cmd/jiwa-wasm/protocol.go` with zero WASM protocol edits.
  - **Early-return ordering guard:** Apply `if p.DirectorNotesChanged` **before** `if p.StructureChanged { return next }` in both `Patch.ApplyForward()` and `Patch.ApplyReverse()` so undoing `RemovePart` or `InitEnsemblePreset` restores pruned notes cleanly.
- **Central reconciliation & stale-patch reset (`command_v2.go` — Discovered Trap #1):**
  - Run `next.reconcileDirectorNotes()` inside `Score.Apply()` right beside `next.reconcileSpans()`, pruning any note whose `MeasureID` or non-empty `PartID` no longer exists (normalizing empty results to `nil`).
  - **Stale-patch reset guard:** If a `BatchCommand` adds a note or span on bar 2 and deletes bar 2 in the same batch, `buildDiffPatch` marks `DirectorNotesChanged` or `SpansChanged` before reconciliation prunes the item back to equal `before`. In `Score.Apply()`, clear the changed flag and before/after slices in an `else if` branch whenever post-reconcile state equals `before`, preventing Redo from re-injecting dangling entries.

### Decision 7 (Challenge #2 + Discovered Traps #2 & #3): Mini-DSL, Test Parity & Purity Traps

- **Mini-DSL emission (`pkg/core/dsl/dsl.go`):** Update `parseNoteDSL` to emit `SetDynamicCommand` (copying `lvl := pendingDyn` before taking `&lvl` to avoid pointer aliasing) for `@<token>` markings. Case-insensitive `@sfz`, `@SFZ`, `@fp`, `@ppp`, and `@fff` compile automatically via `DynamicLevel.IsValid()`.
- **Mandatory existing test update #1 (`pkg/core/musicxml/codec_test.go:86`):** Replace `<sfz/>` with `<rfz/>` in the warning-matrix fixture so `WarnDynamicCoerced` stays tested now that `sfz` is natively valid, leaving production `pkg/core/musicxml/*.go` untouched until Epic 2.
- **Mandatory existing test update #2 (`pkg/core/dsl/dsl_test.go:151` — Discovered Trap #2):** `TestDslParserAndLyricStrip` currently asserts `{"@fff c4:4", 1, "@fff"}` returns a `SyntaxError`. Replace that case with a genuinely invalid token (`"@ultra c4:4"` and `"@rfz c4:4"`) and add positive tests for `@sfz`, `@SFZ`, `@fp`, `@ppp`, and `@fff`.
- **Oracle float-scanner trap (`scripts/goal-expressive-directions-oracle.sh:122` — Discovered Trap #3):** The oracle strips `//` line comments only, not string literals or `/* */` block comments. Never mention the forbidden float-type identifier in code, error strings, or block comments inside `pkg/core/{score,musicxml,dsl}`.
- **Rehearsal link & v1.0/v2.0 compatibility:** `jw1.go` automatically round-trips all 13 dynamic levels and safely ignores `SpanDirection` and `DirectorNotes` without breaking URL budgets; `codec.go` needs zero edits because all new JSON fields use `omitempty`.
- **CLI test parity (`cmd/jiwa-cli/main_test.go`):** `cmd/jiwa-cli/main.go` needs zero production edits; add integration tests exercising `replay`, `validate`, `undo`, and `redo` for all 13 dynamics, `SetDynamic`, `UpsertDirection`, `RemoveSpan`, `UpsertDirectorNote`, `RemoveDirectorNote`, `DeleteMeasure` pruning, and negative `DomainError` cases.

---

## 3. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core` | Support 13 canonical dynamics with pure-integer accent helpers and atomic `SetDynamic` replace/clear |
| **US-2** | **P0** | `score-core` | Represent, validate, serialize, co-locate, and edit score text directions via `SpanDirection` and `UpsertDirection` |
| **US-3** | **P0** | `score-core` | Persist bar-wide and part-scoped `DirectorNotes` with `Upsert`/`Remove` commands and strict ID/ref validation |
| **US-4** | **P0** | `score-core` | Guarantee byte-exact Undo/Redo, O(k) `Delta` sync, and automatic note pruning across `DeleteMeasure`, `RemovePart`, and `BatchCommand` |
| **US-5** | **P0** | `score-core` | Support Mini-DSL expanded dynamics, update legacy test expectations, and pass purity, ontology, CLI, and oracle gates |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass/fail and defines the black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — 13 Canonical Dynamics & Pure-Integer Helpers):** `DynamicLevel.IsValid()` accepts all 13 tokens (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`) and rejects empty or unknown tokens (`""`, `"ultra-loud"`, `"rfz"`, `"pppp"`). `Velocity()`, `IsAccent()`, `IsSustaining()`, `SettleLevel()`, and `ResolveAttackVelocity(activeVel)` return the exact integer/boolean results defined in Decision 1 with zero floats.
- **AC-2 (US-1 — `SetDynamic` Insert, Replace, Clear, No-Op & Undo/Redo):** `UnmarshalCommand` decodes `SetDynamic` with non-null levels and explicit `level: null`. Applying inserts a `dyn_*` span when absent, replaces `Level` in-place preserving `SpanID` when present, clears the span when `level: null`, no-ops (`changed = false`) when unchanged or clearing an absent dynamic, rejects invalid targets or levels (`""`, `"ultra-loud"`), and unwinds/reapplies byte-identically on Undo/Redo.
- **AC-3 (US-2 — `SpanDirection` Serialization, Validation & Co-Location):** `SpanDirection` (`kind: "direction"`, prefix `"dir"`) serializes `category`, `text`, and `placement` without `voiceSlot` in `Span.MarshalJSON()`, leaving existing `SpanTie`, `SpanSlur`, `SpanDynamic`, and `SpanHairpin` JSON byte-identical. `Span.Validate()` rejects invalid categories, blank/whitespace-only or `> 120`-rune trimmed text, invalid placement, and forbidden fields (`endEventId`, `tiePitch`, `level`, `direction`), and rejects direction fields on non-direction spans. Multiple `SpanDirection`s anchored to the same `(staffId, startEventId)` (including rests) pass validation and survive `reconcileSpans()`, while orphaned directions are pruned automatically.
- **AC-4 (US-2 — `UpsertDirection` & `RemoveSpan` Lifecycle):** `UpsertDirection` inserts a new `dir_*` span when `spanId` is omitted (trimming text and materializing `"above"` for `technique`/`tempo`/`rehearsal` and `"below"` for `expression` when `placement` is omitted), updates an existing `SpanDirection` in-place when `spanId` is provided, rejects unknown or non-direction `spanId` with `ErrInvalidTarget`, and no-ops when unchanged. `RemoveSpan` deletes any `SpanDirection` cleanly, and both commands support byte-exact Undo/Redo.
- **AC-5 (US-3 — `DirectorNote` Schema & Backward-Compatible JSON):** `Score.DirectorNotes` (`json:"directorNotes,omitempty"`, prefix `"dn"`) omits cleanly when empty so existing `.jiwa.json` fixtures remain byte-identical, and round-trips bar-wide (`partId` omitted) and part-scoped (`partId` set) notes losslessly. `DirectorNote.Validate()` accepts 1..280 trimmed UTF-8 runes (tested with multi-byte Unicode at 280 and 281 runes) and rejects blank or oversized text.
- **AC-6 (US-3 — `UpsertDirectorNote` & `RemoveDirectorNote` Commands):** `UpsertDirectorNote` mints a `dn_*` ID on insert, updates in-place (including changing `measureId`, setting or clearing `partId`, and trimming `text`) when `noteId` is given, rejects unknown `noteId`, `measureId`, or `partId` with `ErrInvalidTarget`, and no-ops when unchanged. `RemoveDirectorNote` removes by `noteId` (normalizing an empty slice to `nil`) and rejects missing IDs with `ErrInvalidTarget`.
- **AC-7 (US-3 — `UniqueIDSpec` & `DirectorNotesSpec` Enforcement):** `Score.Validate()` rejects missing, malformed, non-`dn` prefix, duplicate, or `>= NextID` `DirectorNote.NoteID` values, as well as any `DirectorNote` referencing a missing `measureId`, missing non-empty `partId`, blank text, or `> 280`-rune text.
- **AC-8 (US-4 — Auto-Pruning & Byte-Exact Undo/Redo Across Structural Edits):** `DeleteMeasure` and `RemovePart` automatically prune referencing `DirectorNotes` via `Score.Apply()` so `Score.Validate()` passes immediately, and a single Undo restores the deleted measure/part and all pruned notes byte-identically (verifying `Patch.ApplyForward`/`ApplyReverse` apply `DirectorNotesChanged` before `StructureChanged` early returns).
- **AC-9 (US-4 — Deep-Copy Isolation, `Delta` Projection & `BatchCommand` Reset Guard):** `cloneScoreShallow()` and `Score.Clone()` deep-copy `DirectorNotes` so unrelated edits (`PutEvent`, `SetTempo`) never wipe or alias notes. `Patch.ToDelta()` sets `DirectorNotesChanged` and `DirectorNotes` cleanly when changed and omits them when unchanged. A `BatchCommand` that adds and prunes a `DirectorNote` or `Span` in the same batch clears stale patch snapshots so Undo/Redo never re-injects dangling entries.
- **AC-10 (US-5 — Mini-DSL Expanded Dynamics & Updated Legacy Tests):** Mini-DSL compiles `@sfz`, `@SFZ`, `@fp`, `@ppp`, and `@fff` into valid `SetDynamicCommand`s with unit coverage in `pkg/core/dsl/dsl_test.go`, rejects invalid tokens (`@ultra`, `@rfz`), updates `dsl_test.go:151` from `@fff` to an invalid token, and updates `pkg/core/musicxml/codec_test.go:86` from `<sfz/>` to `<rfz/>` while keeping production `pkg/core/musicxml/*.go` untouched.
- **AC-11 (US-5 — Core Purity, Zero Floats, Ontology & Protected Paths):** `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...` and `TestStaticCorePurity` pass with zero `float32`/`float64` anywhere in non-test `pkg/core/{measure,note,score,lint,dsl,musicxml}/*.go` (including string literals and block comments), zero external imports, `<= 4` interface methods, anti-anemic receivers on all new types, `bizwf ontology check` passing, and zero edits to forbidden or protected paths.
- **AC-12 (US-5 — CLI Parity & Frozen Goal Oracle Gate):** `cmd/jiwa-cli/main_test.go` verifies `replay`, `validate`, `undo`, and `redo` for all new commands and error cases. Running `./scripts/goal-expressive-directions-oracle.sh` passes `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, and `check:corpus-and-ontology-zero-regression` (`>= 3/11` checks, `BIZWF_ORACLE_METRIC >= 27.27`).

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`score-core`** | `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/codec_test.go`, `cmd/jiwa-cli/main_test.go` | 13-token `DynamicLevel`, `SpanDirection`, `DirectorNote`, 4 commands, `Patch`/`Delta`/reconcile, specs, DSL/CLI tests |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | `goal-expressive-directions-oracle.sh` | `>= 3/11` (`>= 27.27%`) | Zero regression on corpus and ontology |
| **Core Purity** | `purity_test.go` + `bizwf ontology check` | Zero floats, stdlib only | Zero float tokens in code, strings, comments |
| **WASM Impact** | Gzipped binary delta | `< 10 KB` gzipped | `< 2.5 MB` (`2,621,440 B`) total WASM |
| **Determinism** | JSON, IDs, Undo/Redo | Byte-identical across runs | Zero slice or pointer aliasing |
| **Concurrency** | `go test -race -count=1` | `100%` pass | `0` races or flaky tests |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Keep `pkg/core/score` and `pkg/core/dsl` 100% Go stdlib-only (using `strings.TrimSpace` and `unicode/utf8.RuneCountInString`, zero `regexp`, zero external dependencies) so native CLI and browser WASM share one compact, deterministic core.
- **Stateless & Reproducible (12-Factor):** All mutations are pure copy-on-write state transitions over canonical JSON with zero filesystem, clock, network, or global mutable state; dependencies stay strictly pinned to `go.mod`.

### Explicit Out-of-Scope & Protected Path Guardrails

- **Deferred to Vertical Epics 2–5:** Playback accent velocity spikes and mid-piece `pizz.`/`arco` timbre switching (`pkg/core/playback`), MusicXML export/import production code (`pkg/core/musicxml`), WASM rebuild and TypeScript contracts (`cmd/jiwa-wasm`, `web/src/contracts`), MEI/Verovio engraving (`web/src/engraver`), Web Audio mid-piece timbre overrides (`web/src/playback`), and Arrange/Rehearse/Multi-part Timbre UI and Playwright E2E (`web/src/editor`, `web/e2e`).
- **Forbidden / Protected Paths (Never Modify):** `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

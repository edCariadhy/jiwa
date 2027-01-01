# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`core-ast-dynamics-directions-and-director-notes`)

> **Epic:** `core-ast-dynamics-directions-and-director-notes` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 1)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [score-core]`  
> **Execution Waves:** `domain_waves: [score-core:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Musicians today cannot write extreme volume markings, sharp accents, performance cues like plucked strings, or rehearsal notes because the core score engine rejects them and lacks atomic replacement commands. This architecture expands the pure Go score model with thirteen canonical dynamics, co-located text directions, persistent director notes, and invertible editing commands while keeping every existing score file unchanged. Audio rendering, MusicXML production codecs, WebAssembly rebuilds, and browser editors wait cleanly for later epics behind frozen wire and helper contracts.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain & Wave** | Single Wave 1 domain: `score-core` |
| **Ontology & Purity Lock** | Zero edits to `docs/ontology.cue`; pure stdlib Go with zero floats |
| **Expanded Dynamics** | 13 tokens with integer velocities, accent helpers, and atomic `SetDynamic` |
| **Score Directions** | `SpanDirection` (`dir_*`), 4 categories, placement defaults, co-location, `UpsertDirection` |
| **Director Notes** | `Score.DirectorNotes` (`dn_*`), bar or part scope, auto-prune on delete |
| **Goal Oracle Exit** | Advance frozen oracle from `1/11` (`9.09%`) to `>= 3/11` (`>= 27.27%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Rina and core maintainer Nadia through the updated pure Go engine:

1. **Apply, replace, and clear dynamics:** Nadia replays a `SetDynamic` command on bar 1 beat 1 setting `ppp`, then replaces it atomically with `sfz` in-place without burning a new span identifier or triggering a duplicate error. Clearing beat 2 passes a null level, removes the span, and restores cleanly on Undo.
2. **Stack co-located text directions:** Nadia attaches a technique cue `"pizz."` on beat 1, an expression cue `"dolce"` on beat 3, and both a tempo cue `"rit."` and rehearsal mark `"A"` on beat 5. Omitted placements resolve to `"above"` for technique, tempo, and rehearsal, and `"below"` for expression.
3. **Edit directions in-place:** Nadia updates the `"pizz."` direction through `UpsertDirection` using its existing `dir_*` identifier to switch to `"arco"`. The identifier stays stable for future engraving hit-maps and reverts byte-identically on Undo.
4. **Save and prune director notes:** Nadia adds a bar-wide rehearsal note on bar 1 and a Soprano-scoped note on bar 2 via `UpsertDirectorNote`. Deleting bar 2 via `DeleteMeasure` triggers central reconciliation inside `Score.Apply()`, pruning the dangling bar 2 note before validation runs.
5. **Compile Mini-DSL and certify gates:** Nadia parses `@sfz c4:4 @ppp d4:4` through `DslParser`, emitting valid `SetDynamicCommand` batches. Running the Go race suite, purity check, ontology check, and goal oracle verifies `>= 3/11` checks with zero regressions.

### Non-Negotiable Architectural Invariants

- **Pure stdlib Go and zero floats:** Keep every file in `pkg/core/score` and `pkg/core/dsl` strictly Go standard library with zero floating-point types anywhere in code, strings, or comments.
- **Frozen 8-domain acyclic DAG:** Package `score` may import only `measure` and `note`, while `dsl` imports only `measure`, `note`, and `score`. Zero edits may touch `docs/ontology.cue`.
- **File size and interface discipline:** Existing `span.go` (`496` lines) and `command_v2.go` (`479` lines) sit near the `500`-line craft ceiling. New types, specs, and handlers must live in focused sibling files so every file stays at or below `500` lines and every interface stays at or below `4` methods.
- **Backward-compatible v2.0 JSON:** Every new `Span` field and `Score.DirectorNotes` must use `omitempty` so existing score fixtures and corpus files serialize identically.
- **Charter path guardrails:** Restrict all tracked changes to `pkg/core/**`, `cmd/**`, and `docs/epics/**`. Never modify `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1 of `expressive-directions-and-director-notes`, `jiwa` establishes the canonical symbolic AST, validation specifications, invertible undo patches, and Mini-DSL compilation for expanded dynamics, text directions, and persistent director notes.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choir Director ("Rina")** | Future User | Consumes atomic dynamics, directions, and notes via Web UI in Epics 3–5 |
| **Core Maintainer ("Nadia")** | Direct User | Runs `jiwa-cli` replay, validate, undo, and redo over JSON commands |
| **Verification & Oracle Harness** | Quality Gate | Runs Go `-race`, purity tests, ontology check, and frozen oracle (`>= 3/11`) |
| **Canonical `.jiwa.json` & Corpus** | File Contract | Schema v2.0 JSON with `omitempty`; `testdata/corpus/**` stays read-only |
| **Playback & MusicXML (Epic 2)** | Deferred Core | Consumes accent helpers and `SpanDirection` without touching Epic 1 schema |
| **WASM, Engraver & UI (Epics 3–5)** | Deferred Web | Consumes JSON commands and optional `Delta.DirectorNotes` verbatim |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic runs as **one cohesive Wave 1 bounded domain** (`domains: [score-core]`, `domain_waves: [score-core:1]`). Keeping the score AST, commands, validation specs, Mini-DSL update, and MusicXML/CLI test parity in one atomic wave prevents intermediate test failures where `sfz` validity breaks legacy coercion and DSL tests.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission:** Both `state_diagram_needed: false` and single-domain ownership (`score-core`) apply here. Per the Dual-File Excalidraw contract, `04a-state-handoff.excalidraw` is intentionally omitted because dynamics, directions, and director notes are declarative AST values mutated by atomic commands with no multi-domain lifecycle.

### Bounded Domain Ownership Matrix (Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`score-core` (Wave 1)** | `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/codec_test.go`, `cmd/jiwa-cli/main_test.go` | `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/session/**`, `pkg/core/musicxml/*.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/protocol.go` | `docs/ontology.cue`, `pkg/core/playback/**`, `pkg/core/musicxml/import*.go`, `pkg/core/musicxml/export*.go`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `go.mod`, `Makefile` |

### Rationale for Single-Wave Execution

1. **Atomic validity shift across packages:** Expanding `DynamicLevel.IsValid()` immediately causes legacy negative assertions in `pkg/core/musicxml/codec_test.go` (`<sfz/>`) and `pkg/core/dsl/dsl_test.go` (`@fff`) to fail unless updated in the same commit.
2. **Tightly coupled reconciliation and patch contracts:** `Score.Apply()`, `Patch`, `Delta`, `reconcileSpans()`, and `reconcileDirectorNotes()` share one transactional undo/redo invariant and belong together inside `pkg/core/score`.
3. **Zero wasted cross-wave handoffs:** Delivering all three target oracle checks in one Wave 1 merge keeps five epic slots open for Epics 2–5.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits & Full Boundary Conformance

`docs/ontology.cue` is a **Protected Path** under the goal charter and passes `bizwf ontology check` today across `215` checked files with `0` diagnostics. All new files (`direction.go`, `director_note.go`, `command_direction.go`, `apply_direction.go`, `direction_test.go`) sit inside the declared `score` domain (`pkg/core/score`), requiring **zero edits** to `docs/ontology.cue`.

| Ontology Domain | Declared `allowed_imports` | Epic Structural Delta |
| :--- | :--- | :--- |
| **`score`** | `["measure", "note"]` | Adds `direction.go`, `director_note.go`, `command_direction.go`, `apply_direction.go`, `direction_test.go` |
| **`dsl`** | `["measure", "note", "score"]` | Updates `dsl.go` to emit `SetDynamicCommand`; updates `dsl_test.go` |
| **`musicxml`** | `["measure", "note", "score"]` | Updates `codec_test.go` fixture only; production files untouched |
| **`measure`, `note`, `session`, `playback`, `lint`** | Frozen DAG | Untouched in Epic 1; verified by full `go test -race` run |
| **`web_*` (5 web domains)** | Frozen TS DAG | Untouched in Epic 1; deferred to Epics 3–5 |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Proactive `<= 500 LOC` file decomposition:** Currently `span.go` is `496` lines and `command_v2.go` is `479` lines. Place `DirectionCategory`, `DirectionPlacement`, `DynamicLevel` accent helpers, and direction span validation in `direction.go`, and place `DirectorNote`, cloning, reconciliation, and `DirectorNotesSpec` in `director_note.go` so every file stays `<= 500` lines.
- **Anti-anemic value and entity types:** Give `DynamicLevel`, `DirectionCategory`, `DirectionPlacement`, `Span`, and `DirectorNote` rich behavior methods (`IsValid`, `Validate`, `Normalize`, `Clone`, `Equal`, `ResolveAttackVelocity`, `SettleLevel`, `DefaultPlacement`).
- **Narrow interfaces (`ISP <= 4`) and flat guard clauses:** Reuse existing `Command` (`2` methods) and `Specification[T]` (`1` method) without widening any interface. Keep all command handlers `<= 50` lines with flat early returns (`nesting <= 3`, `<= 4` parameters).
- **Zero speculative abstractions:** Use `strings.TrimSpace` and `unicode/utf8.RuneCountInString` for UTF-8 rune bounds instead of `regexp` or custom text-rule frameworks.

---

## 5. Frozen Module, AST & Command Contracts

### 5.1 Expanded 13-Token `DynamicLevel` & Accent Helpers (`span.go`, `direction.go`)

Extend `DynamicLevel` to 13 canonical tokens with pure-integer velocities so Epic 2 playback reuses a single source of truth with zero duplicated token switches.

| Group | Tokens | Canonical Integer Velocities & Behavior |
| :--- | :--- | :--- |
| **Sustaining (8)** | `ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff` | `26`, `38`, `54`, `70`, `86`, `102`, `116`, `124`; settle to self |
| **Non-Latching Accents (3)** | `sfz`, `sf`, `fz` | Default `114`; attack `clamp(max(active+28, 114), 1, 127)`; `SettleLevel()` returns `("", false)` |
| **Attack-Then-Piano (2)** | `fp`, `sfp` | Default `108`; attack `clamp(max(active+22, 108), 1, 127)`; `SettleLevel()` returns `(DynP, true)` |

- **Required receiver methods on `DynamicLevel`:** `IsValid() bool`, `Velocity() int` (default `86`), `IsAccent() bool`, `IsSustaining() bool`, `SettleLevel() (DynamicLevel, bool)`, and `ResolveAttackVelocity(activeVel int) int`.

### 5.2 `SpanDirection` Model, JSON Codec & Co-Location (`id.go`, `span.go`, `direction.go`)

Add `PrefixDirection = "dir"` in `id.go` and `SpanDirection SpanKind = "direction"` in `span.go`.

| Field or Rule | Frozen Contract |
| :--- | :--- |
| **`DirectionCategory`** | `"technique"`, `"expression"`, `"tempo"`, `"rehearsal"` with `IsValid()` and `DefaultPlacement()` |
| **`DirectionPlacement`** | `"above"` (`technique`, `tempo`, `rehearsal` default) or `"below"` (`expression` default) |
| **`Span` JSON fields** | Add `Category`, `Text`, `Placement` (`omitempty`) to `Span` and `spanWithoutVoice` in `Span.MarshalJSON()` |
| **Cross-kind rejection** | Reject direction fields on non-direction spans; reject `EndEventID`, `TiePitch`, `Level`, `Direction` on `SpanDirection` |
| **Text & placement validation** | Trimmed `Text` in `1..120` UTF-8 runes (`MaxDirectionTextRunes = 120`); `Span.Normalize()` trims text and fills default placement |
| **Co-location & pruning** | Allow multiple `SpanDirection`s on one `(staffId, startEventId)` including rests; keep valid ones and prune orphans in `reconcileSpans()` |

- Update `Span.Prefix()` (`PrefixDirection`), `Span.Equal()`, `Span.IsDirection()`, `Span.EffectivePlacement()`, and normalize spans in `applyAddSpan` via `sp.Normalize()`.

### 5.3 Persistent `DirectorNote` & Validation Specs (`id.go`, `director_note.go`, `score.go`, `validate.go`)

Add `PrefixDirectorNote = "dn"` in `id.go` and `DirectorNotes []DirectorNote` (`json:"directorNotes,omitempty"`) on `Score`.

| Component | Frozen Contract |
| :--- | :--- |
| **`DirectorNote` entity** | `NoteID` (`dn_*`), `MeasureID`, optional `PartID` (`omitempty`), `Text` (`1..280` trimmed UTF-8 runes, `MaxDirectorNoteTextRunes = 280`) |
| **Receiver methods** | `Clone() DirectorNote`, `Equal(other DirectorNote) bool`, `Normalize() DirectorNote`, `Validate() error` |
| **`UniqueIDSpec` (`validate.go`)** | Require non-empty `NoteID` with prefix `"dn"`, valid syntax, `< NextID`, and global uniqueness |
| **`DirectorNotesSpec` (`director_note.go`)** | Append to `scoreValidationSpec`; enforce `dn.Validate()`, live `MeasureID` in `MeasureMap`, and optional live `PartID` in `Parts` |

### 5.4 Commands, `Patch`/`Delta` Ordering & Stale-Patch Reset (`command_direction.go`, `apply_direction.go`, `delta.go`, `command_v2.go`)

Register four new commands in `command.go` (`commandDecoders`), `command_direction.go`, and `command_v2.go` (`applyWithoutReconcile`):

| Command (`type`) | Wire Payload | Mutation & Idempotency Rules |
| :--- | :--- | :--- |
| **`SetDynamic`** | `staffId`, `startEventId`, `level: *DynamicLevel` (no `omitempty`) | `level == nil` removes existing dynamic; non-null replaces `Level` in-place preserving `SpanID` or mints `dyn_*`; no-op if unchanged |
| **`UpsertDirection`** | Optional `spanId`, `staffId`, `startEventId`, `category`, `text`, optional `placement` | Empty `spanId` mints `dir_*`; existing `spanId` updates in-place; rejects unknown or non-direction `spanId` with `ErrInvalidTarget` |
| **`UpsertDirectorNote`** | Optional `noteId`, `measureId`, optional `partId`, `text` | Empty `noteId` mints `dn_*`; existing `noteId` performs full replacement (allowing `partId: ""` to promote bar-wide); no-op if unchanged |
| **`RemoveDirectorNote`** | `noteId` | Removes note by `noteId`, normalizes empty slice to `nil`, and rejects missing IDs with `ErrInvalidTarget` |

- **Deep-copy & nil-empty invariant:** `cloneDirectorNotes(src)` returns `nil` when empty and a fresh slice otherwise. Wire it into `Score.Clone()`, `cloneScoreShallow()`, `buildStructuralPatch()`, and `buildDiffPatch()`.
- **Critical `Patch` early-return ordering (`delta.go`):** Add `DirectorNotesChanged`, `BeforeDirectorNotes`, and `AfterDirectorNotes` to `Patch`, and optional `DirectorNotesChanged`/`DirectorNotes` (`omitempty`) to `Delta`. Apply `if p.DirectorNotesChanged` **before** `if p.StructureChanged { return next }` in both `Patch.ApplyForward()` and `Patch.ApplyReverse()` so undoing `RemovePart` or `InitEnsemblePreset` restores pruned notes cleanly.
- **Central reconciliation & stale-patch reset (`command_v2.go`):** In `Score.Apply()`, run `next.reconcileDirectorNotes()` right beside `next.reconcileSpans()`. When a `BatchCommand` adds and prunes a span or director note in the same batch so post-reconcile state equals `before`, clear `SpansChanged` or `DirectorNotesChanged` and their before/after slices in an `else if` guard so Redo never re-injects dangling entries.

### 5.5 Mini-DSL, Test Parity & Purity Traps (`dsl.go`, `dsl_test.go`, `musicxml/codec_test.go`, `cmd/jiwa-cli/main_test.go`)

- **Mini-DSL emission (`pkg/core/dsl/dsl.go`):** Emit `SetDynamicCommand` for `@<token>` by copying `lvl := pendingDyn` before taking `&lvl` so command values never alias the loop variable. All 13 tokens compile case-insensitively via `DynamicLevel.IsValid()`.
- **Legacy test update #1 (`pkg/core/dsl/dsl_test.go:151`):** Replace `{"@fff c4:4", 1, "@fff"}` with truly invalid tokens (`"@ultra c4:4"` and `"@rfz c4:4"`) and add positive tests for `@sfz`, `@SFZ`, `@fp`, `@ppp`, and `@fff`.
- **Legacy test update #2 (`pkg/core/musicxml/codec_test.go:86`):** Replace `<sfz/>` with `<rfz/>` so `WarnDynamicCoerced` stays covered without modifying production `pkg/core/musicxml/*.go`.
- **Oracle float-scanner trap:** `./scripts/goal-expressive-directions-oracle.sh` strips `//` line comments only, not string literals or `/* */` block comments. Never write forbidden float-type identifiers in code, error strings, or block comments inside `pkg/core/{score,musicxml,dsl}`.
- **CLI integration parity (`cmd/jiwa-cli/main_test.go`):** Leave `cmd/jiwa-cli/main.go` untouched; add tests exercising `replay`, `validate`, `undo`, and `redo` for all four new commands, `DeleteMeasure` pruning, and negative `DomainError` cases.

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Baseline | Target / Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :---: |
| **Frozen Goal Oracle** | `1/11` (`9.09%`) | `>= 3/11` (`>= 27.27%`), zero regression | `AC-12` |
| **Core Purity & Ontology** | `215` files, `0` diag | `0` floats, stdlib only, `0` ontology diagnostics | `AC-11` |
| **Core File LOC & ISP** | `span.go` `496` LOC | Every touched Go file `<= 500` LOC; interfaces `<= 4` methods | `AC-11` |
| **WASM Binary Delta** | `< 2.5 MB` gz | `< 10 KB` gzipped impact; `< 2.5 MB` total | `NFR` |
| **Concurrency & Determinism** | `100%` pass | `0` data races; byte-identical Undo/Redo and v2.0 JSON | `AC-8`, `AC-9` |

### Verification Sequence (Wave 1 -> Stage 7 Certification)

1. **Pure-Go Unit, Invariant & Purity Gate (`AC-1`–`AC-11`):**
   - Run `go test -race -count=1 ./pkg/core/...` verifying all 13 dynamics, `SetDynamic`, `SpanDirection`, `UpsertDirection`, `DirectorNote`, `UpsertDirectorNote`, `RemoveDirectorNote`, `DeleteMeasure`/`RemovePart`/`BatchCommand` pruning and undo/redo, Mini-DSL `@sfz`/`@fp`/`@ppp`/`@fff`, updated `musicxml/codec_test.go`, and `TestStaticCorePurity`.
2. **CLI Parity & Ontology Gate (`AC-11`, `AC-12`):**
   - Run `go test -race -count=1 ./cmd/jiwa-cli/...` verifying JSON command replay, validation, undo/redo, and negative error handling.
   - Run `bizwf ontology check --json` and verify `status: "ok"` with `0` diagnostics and `docs/ontology.cue` unmodified.
3. **Frozen Goal Oracle Gate (`AC-12`):**
   - Run `./scripts/goal-expressive-directions-oracle.sh` and confirm `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, and `check:corpus-and-ontology-zero-regression` all pass (`>= 3/11`, `BIZWF_ORACLE_METRIC >= 27.27`).

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `core-ast-dynamics-directions-and-director-notes` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single repository; zero new Go dependencies; `go.mod` and `go.sum` untouched |
| **Config & Backing Services (III, IV)** | Pure deterministic core with zero filesystem, network, clock, or environment reads |
| **Stateless Processes (VI)** | Copy-on-write `Score.Apply()` and `Patch` transitions with zero shared mutable globals |
| **Dev/Prod Parity (X)** | Native Go CLI and browser WASM compile the exact same `pkg/core` packages |
| **Deterministic Agent Contracts (XI)** | Stable `dir_*` and `dn_*` node IDs, canonical JSON commands, and deterministic `DomainError` codes |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Pure stdlib Go, exact rational beats, zero floats, dual CLI/WASM compatible |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Untouched in Epic 1; future UI dispatches typed JSON commands cleanly |
| **1.3 Delegated Engraving & Notation-Agnostic AST** | **PASS** | `SpanDirection` and `DirectorNote` stay notation-agnostic; zero custom engraving or *notasi angka* footprint |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/core-ast-dynamics-directions-and-director-notes/` with Excalidraw v2 pairs and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Enforces `go test -race -count=1 ./...`, `TestStaticCorePurity`, `bizwf ontology check`, and frozen oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **one Wave 1 bounded domain**:

1. **Wave 1 — `domains/score-core/`:**
   - **AST & Value Models (`id.go`, `span.go`, `direction.go`, `director_note.go`, `score.go`):** Add `PrefixDirection = "dir"` and `PrefixDirectorNote = "dn"`. Expand `DynamicLevel` to 13 tokens with pure-integer velocities and accent helpers (`IsAccent`, `IsSustaining`, `SettleLevel`, `ResolveAttackVelocity`). Add `SpanDirection`, `DirectionCategory`, `DirectionPlacement`, `Span.MarshalJSON` `spanWithoutVoice` fields, `Span.Equal`/`Prefix`/`Normalize`/`Validate`, and `DirectorNote` (`1..280` trimmed UTF-8 runes) + `Score.DirectorNotes` (`omitempty`). Keep `span.go` and `command_v2.go` at `<= 500` lines by placing helpers in `direction.go` and `director_note.go`.
   - **Commands, `Patch`/`Delta` & Reconciliation (`command.go`, `command_direction.go`, `apply_direction.go`, `apply_helpers.go`, `delta.go`, `command_v2.go`, `apply_structure.go`):** Implement and register `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, and `RemoveDirectorNote`; normalize `SpanDirection` in `applyAddSpan`; deep-copy `DirectorNotes` in `Score.Clone()` and `cloneScoreShallow()`; apply `DirectorNotesChanged` before `if p.StructureChanged { return next }` in `Patch.ApplyForward`/`ApplyReverse`; expose `omitempty` `DirectorNotesChanged`/`DirectorNotes` on `Delta`; run `reconcileSpans()` (retaining co-located `SpanDirection`s) and `reconcileDirectorNotes()` inside `Score.Apply()` with the stale-patch reset guard for `BatchCommand`.
   - **Validation Specs (`validate.go`, `director_note.go`):** Extend `UniqueIDSpec` to validate `DirectorNote.NoteID` (`dn_*`, unique, `< NextID`), allow co-located `SpanDirection`s (including rests) in `SpanIntegritySpec`, and register `DirectorNotesSpec` at the end of `scoreValidationSpec`.
   - **Mini-DSL, Legacy Test Sync & Verification (`dsl.go`, `dsl_test.go`, `musicxml/codec_test.go`, `direction_test.go`, `cmd/jiwa-cli/main_test.go`):** Emit `SetDynamicCommand` in `dsl.go` (copying `pendingDyn` before taking its address); update `dsl_test.go:151` from `@fff` to `@ultra`/`@rfz` plus positive expanded-dynamic tests; update `musicxml/codec_test.go:86` from `<sfz/>` to `<rfz/>`; add comprehensive unit, invariant, undo/redo, and CLI replay tests; verify `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...`, `bizwf ontology check`, and `./scripts/goal-expressive-directions-oracle.sh` (`>= 3/11`, `>= 27.27%`) with zero edits to protected paths.

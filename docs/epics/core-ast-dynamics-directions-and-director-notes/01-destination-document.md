# 01. Destination Document — `core-ast-dynamics-directions-and-director-notes`

> **Epic:** `core-ast-dynamics-directions-and-director-notes` (`jiwa` — Goal `expressive-directions-and-director-notes`, `.bizwf/goals/expressive-directions-and-director-notes/charter.md`, Vertical Epic 1)  
> **Workflow Track:** `--type swe` (single bounded core domain: `score-core` in `pkg/core/score`, `pkg/core/dsl`, `pkg/core/musicxml/codec_test.go`, and `cmd/jiwa-cli/main_test.go`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `expressive-directions-and-director-notes` (`.bizwf/goals/expressive-directions-and-director-notes/charter.md`)
- **Rationale:** Foundational vertical slice that establishes the canonical Go AST models, validation specs, invertible undo/redo patches, and CLI-replayable commands for expanded dynamics (13 tokens + `SetDynamic`), score text directions (`SpanDirection` + `UpsertDirection`), persistent Director Notes (`DirectorNote` + `UpsertDirectorNote`/`RemoveDirectorNote` + pruning on `DeleteMeasure`/`RemovePart`), and Mini-DSL `@sfz`/`@fp`/`@ppp`/`@fff` parsing. Immediately lifts the oracle from 1/11 (`9.09%`) to >= 3/11 (`>= 27.27%`) and unblocks downstream playback, MusicXML, WASM/engraver, and Web UI/E2E epics within the 6-epic budget.

## Target Paths

- `pkg/core/score/id.go`
- `pkg/core/score/span.go`
- `pkg/core/score/score.go`
- `pkg/core/score/director_note.go`
- `pkg/core/score/command.go`
- `pkg/core/score/command_direction.go`
- `pkg/core/score/command_v2.go`
- `pkg/core/score/apply_direction.go`
- `pkg/core/score/apply_helpers.go`
- `pkg/core/score/delta.go`
- `pkg/core/score/validate.go`
- `pkg/core/score/direction_test.go`
- `pkg/core/dsl/dsl.go`
- `pkg/core/dsl/dsl_test.go`
- `pkg/core/musicxml/codec_test.go`
- `cmd/jiwa-cli/main_test.go`
- `docs/epics/core-ast-dynamics-directions-and-director-notes/**`

## Verification Criteria

- `DynamicLevel` in `pkg/core/score/span.go` supports all 13 canonical tokens (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`) with integer velocities, rejects invalid levels, and introduces zero `float32`/`float64` in non-test `pkg/core/{measure,note,score,lint,dsl,musicxml}/*.go`.
- `SetDynamic` command atomically inserts or replaces a `SpanDynamic` on `(staffId, startEventId)` when `level` is non-null, clears it when `level` is `null`, supports byte-exact Undo/Redo, and passes `jiwa-cli validate`.
- `SpanDirection` (`kind="direction"`, prefix `"dir"`) validates `category` (`technique|expression|tempo|rehearsal`), trimmed non-empty `text` (`1..120` UTF-8 runes), and `placement` (`above|below` with deterministic defaults); `UpsertDirection` inserts or updates in-place by `spanId`, `RemoveSpan` deletes it, and `reconcileSpans` prunes orphaned directions without collapsing multiple directions anchored to the same event.
- `Score.DirectorNotes` (`json:"directorNotes,omitempty"`, prefix `"dn"`) validates unique `noteId` (`< NextID`), live `measureId`, optional live `partId`, and trimmed non-empty `text` (`1..280` UTF-8 runes); `UpsertDirectorNote` and `RemoveDirectorNote` support byte-exact Undo/Redo and `Delta` projection, and `DeleteMeasure`/`RemovePart` automatically prune referencing director notes (restored on Undo).
- Mini-DSL (`pkg/core/dsl`) compiles `@sfz`, `@fp`, `@ppp`, and `@fff` into valid dynamic commands with unit tests in `pkg/core/dsl/dsl_test.go`.
- `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...` passes (including updating `pkg/core/musicxml/codec_test.go` where `<sfz/>` is no longer coerced), `bizwf ontology check` passes with `docs/ontology.cue` unmodified, and `./scripts/goal-expressive-directions-oracle.sh` passes `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, and `check:corpus-and-ontology-zero-regression` (`>= 3/11` checks, `BIZWF_ORACLE_METRIC >= 27.27`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently passes only **1/11** checks in goal `expressive-directions-and-director-notes` (`BIZWF_ORACLE_METRIC = 9.09%`, `check:corpus-and-ontology-zero-regression` only). In `pkg/core/score` and `pkg/core/dsl`:
- **`DynamicLevel` (`pkg/core/score/span.go`)** only supports 6 sustaining tokens (`pp`, `p`, `mp`, `mf`, `f`, `ff`), rejecting `ppp`, `fff`, and all single-attack accent/sforzando markings (`sfz`, `sf`, `fz`, `fp`, `sfp`).
- **No atomic replace/clear dynamic command** exists: `AddSpan` errors with `duplicate dynamic` when replacing an existing dynamic on `(staffId, startEventId)` and cannot clear a dynamic in one operation.
- **No `SpanDirection` AST kind** exists (`kind: "direction"`, `PrefixDirection = "dir"`), so technique (`pizz.`, `arco`), expression (`dolce`), tempo (`rit.`), and rehearsal marks (`A`) cannot be represented, validated, serialized, or edited via `UpsertDirection`.
- **No persistent `DirectorNotes` slice on `Score`** exists (`PrefixDirectorNote = "dn"`), nor do `UpsertDirectorNote`/`RemoveDirectorNote` commands, `Patch`/`Delta` fields, `UniqueIDSpec`/`DirectorNotesSpec` validation, or automatic pruning on `DeleteMeasure`/`RemovePart`.
- **Mini-DSL (`pkg/core/dsl/dsl.go`)** rejects `@sfz`, `@fp`, `@ppp`, and `@fff` because `DynamicLevel.IsValid()` rejects them.

### Target Outcome & Measurable Exit Criteria
Deliver the **pure-Go canonical AST models, strict integer/UTF-8 validation specs, invertible `Patch`/`Delta` undo/redo engine, and CLI-replayable commands** for expanded dynamics, score text directions, persistent Director Notes, and Mini-DSL expanded dynamics — advancing `expressive-directions-and-director-notes` from **1/11 (`9.09%`)** to **>= 3/11 (`>= 27.27%`)** while keeping all existing tests, corpus scores, and `docs/ontology.cue` green.

- **Measurable Exit Criteria:**
  1. **Expanded `DynamicLevel` & `SetDynamic` (`pkg/core/score/span.go`, `command_direction.go`, `apply_direction.go`):**
     - Support all 13 canonical `DynamicLevel` tokens (`ppp`=26, `pp`=38, `p`=54, `mp`=70, `mf`=86, `f`=102, `ff`=116, `fff`=124, plus `sfz`, `sf`, `fz`, `fp`, `sfp` with canonical integer velocities and accent classification helpers for Epic 2 playback).
     - Implement `SetDynamicCommand` (`type: "SetDynamic"`, `staffId`, `startEventId`, `level: *DynamicLevel`): inserts or atomically replaces any existing `SpanDynamic` on `(staffId, startEventId)` when `level != nil`, clears it when `level == nil`, no-ops when unchanged, rejects invalid levels, and supports byte-exact Undo/Redo.
  2. **`SpanDirection` & `UpsertDirection` (`pkg/core/score/id.go`, `span.go`, `command_direction.go`, `apply_direction.go`, `validate.go`):**
     - Add `PrefixDirection = "dir"`, `SpanDirection SpanKind = "direction"`, `DirectionCategory` (`technique`, `expression`, `tempo`, `rehearsal`), and `DirectionPlacement` (`above`, `below`, with deterministic defaults: `above` for `technique`/`tempo`/`rehearsal`, `below` for `expression`).
     - Validate trimmed non-empty `Text` (`1..120` UTF-8 runes), forbid `EndEventID`/`TiePitch`/`Level`/`Direction` on `SpanDirection`, emit `category`/`text`/`placement` in `Span.MarshalJSON()`, allow multiple `SpanDirection`s on the same `(staffId, startEventId)`, and prune orphaned directions in `reconcileSpans()`.
     - Implement `UpsertDirectionCommand` (insert when `spanId == ""`, update in-place when `spanId != ""`) and verify `RemoveSpan` deletes directions cleanly with byte-exact Undo/Redo.
  3. **Persistent `DirectorNote` & Auto-Pruning (`pkg/core/score/id.go`, `director_note.go`, `score.go`, `delta.go`, `apply_helpers.go`, `command_v2.go`, `validate.go`):**
     - Add `PrefixDirectorNote = "dn"`, `DirectorNote` (`noteId`, `measureId`, optional `partId`, trimmed `text` `1..280` UTF-8 runes), and `Score.DirectorNotes []DirectorNote` (`json:"directorNotes,omitempty"`).
     - Register `UpsertDirectorNote` and `RemoveDirectorNote`, add `DirectorNotesChanged` + before/after snapshots to `Patch` (applied before `StructureChanged` early returns) and optional `Delta` projection, enforce `NoteID` uniqueness/`< NextID` in `UniqueIDSpec` and live-reference checks in `DirectorNotesSpec`, and reconcile/prune dangling notes on `DeleteMeasure`, `RemovePart`, and `BatchCommand` (restored byte-identically on Undo).
  4. **Mini-DSL & Test Suite Parity (`pkg/core/dsl/dsl.go`, `dsl_test.go`, `pkg/core/musicxml/codec_test.go`, `cmd/jiwa-cli/main_test.go`):**
     - Verify Mini-DSL compiles `@sfz`, `@fp`, `@ppp`, `@fff` into valid dynamic commands with unit tests in `pkg/core/dsl/dsl_test.go`.
     - Update `pkg/core/musicxml/codec_test.go` warning test to use a still-coerced dynamic tag (e.g., `<rfz/>` or `<pppp/>`) now that `<sfz/>` is natively valid.
     - Add CLI replay/validate/undo-redo tests in `cmd/jiwa-cli/main_test.go`.
  5. **Verification Gates:**
     - `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...` passes (including `pkg/core/purity_test.go` with zero `float32`/`float64` in `pkg/core/{measure,note,score,lint,dsl,musicxml}`).
     - `bizwf ontology check` passes with `docs/ontology.cue` unmodified.
     - `./scripts/goal-expressive-directions-oracle.sh` passes `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, and `check:corpus-and-ontology-zero-regression` (`>= 3/11`, `BIZWF_ORACLE_METRIC >= 27.27`).

### Core Architectural Invariants (Non-Negotiable)
1. **Pure Stdlib Go & Zero Floats (`AGENTS.md`, `pkg/core/purity_test.go`, `docs/ontology.cue`):** Zero `float32`/`float64` anywhere in non-test `pkg/core/{measure,note,score,lint,dsl,musicxml}/*.go`. Zero external dependencies or forbidden imports (`os`, `time`, `math/rand`, `net`, `syscall/js`). Respect the 8-domain acyclic DAG (`score` imports only `measure` and `note`).
2. **Anti-Anemic Domain Model & ISP (`<= 4` methods):** Value/entity types (`DynamicLevel`, `DirectionCategory`, `DirectionPlacement`, `Span`, `DirectorNote`) own their `Validate()`, `Clone()`, `Equal()`, and helper methods; all interfaces stay `<= 4` methods.
3. **Notation-Agnostic AST & v2.0 Backward Compatibility:** `Score.DirectorNotes` and new `Span` fields use `omitempty` so all existing `.jiwa.json` fixtures serialize and validate identically with zero breaking changes.
4. **Protected Paths Untouched:** Never modify `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires production Go implementation in `pkg/core/score`, `pkg/core/dsl`, and verification updates in `pkg/core/musicxml/codec_test.go` and `cmd/jiwa-cli/main_test.go`.
- **`fe_needed: false`**: Vertical Epic 1 is strictly pure-Go core + CLI verification; TypeScript contracts, WASM bridge, Verovio MEI engraving, Web Audio playback, and Web Editor UI/E2E are scoped to Vertical Epics 3–5.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Dynamics, text directions, and Director Notes are declarative AST values mutated by atomic undoable commands with no multi-stage lifecycles, UI postures, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `pkg/core/score/**`, `pkg/core/dsl/dsl.go`, `pkg/core/musicxml/import_types.go`, `pkg/core/musicxml/codec_test.go`, `pkg/core/purity_test.go`, and `scripts/goal-expressive-directions-oracle.sh` surfaced **seven concrete technical traps** that Stage 2 must freeze before implementation:

1. **`Span.MarshalJSON` & `reconcileSpans()` Silently Drop `SpanDirection` (`pkg/core/score/span.go:68-153, 336-419`)**
   - *Empirical finding:* `Span.MarshalJSON()` uses hardcoded anonymous structs (`spanWithVoice` and `spanWithoutVoice`) that only serialize `Level` and `Direction` (hairpin). Meanwhile, `Span.Equal()`, `Span.Prefix()`, `Span.Validate()`, `SpanIntegritySpec`, and `reconcileSpans()` all switch explicitly on `SpanKind` without a `SpanDirection` case.
   - *Challenge:* Adding `Category`, `Text`, and `Placement` to `Span` without updating `spanWithoutVoice` in `MarshalJSON()` will silently strip those fields from JSON output; omitting `case SpanDirection:` in `reconcileSpans()` will silently delete every `SpanDirection` on the first `Score.Apply()` call.
   - *Required Stage 2 Decision:* Freeze `SpanDirection` JSON field serialization in `Span.MarshalJSON()`, equality in `Span.Equal()`, prefix `PrefixDirection = "dir"` in `Span.Prefix()`, validation in `Span.Validate()`, and retention/orphan-pruning in `reconcileSpans()`.

2. **Existing `pkg/core/musicxml/codec_test.go:86,108` Breaks When `sfz` Becomes a Valid `DynamicLevel`**
   - *Empirical finding:* `pkg/core/musicxml/import_types.go:300-316` (`mapXMLDynamic`) checks `if lvl.IsValid() { return lvl, false }` before falling through to coercion warnings. `pkg/core/musicxml/codec_test.go:86` imports `<dynamics><sfz/></dynamics>` and asserts `musicxml.WarnDynamicCoerced` was emitted (`codec_test.go:108-123`).
   - *Challenge:* As soon as `DynamicLevel.IsValid()` accepts `sfz`, `go test ./pkg/core/musicxml/...` (part of `check:corpus-and-ontology-zero-regression`) will fail on `missing expected warning code DYNAMIC_COERCED` unless `codec_test.go` is updated.
   - *Required Stage 2 Decision:* Update `pkg/core/musicxml/codec_test.go` fixture to exercise `WarnDynamicCoerced` with an actually coerced MusicXML dynamic (e.g., `<rfz/>` or `<pppp/>`) while leaving `pkg/core/musicxml` production code untouched until Epic 2.

3. **Multiple `SpanDirection`s on the Same `(staffId, startEventId)` & Omitted `Placement` Defaults**
   - *Empirical finding:* `check:ast-directions-and-director-notes` anchors BOTH `{category: "tempo", text: "rit."}` (with `placement` omitted) and `{category: "rehearsal", text: "A"}` (with `placement` omitted) onto the exact same `(staffId, startEventId)`.
   - *Challenge:* Treating `SpanDirection` like `SpanDynamic` (one per `(staffId, startEventId)`) would wrongly reject co-located tempo + rehearsal or technique + expression markings; requiring explicit `placement` would reject valid commands where `placement` is omitted.
   - *Required Stage 2 Decision:* Freeze that `SpanIntegritySpec` and `reconcileSpans` allow multiple `SpanDirection`s on the same `(staffId, startEventId)`, freeze default `Placement` normalization (`"above"` for `technique`/`tempo`/`rehearsal`, `"below"` for `expression`) during `UpsertDirection` and `Span.Validate()`, and freeze `strings.TrimSpace` + `utf8.RuneCountInString` (`1..120` runes) validation.

4. **`Patch.ApplyForward`/`ApplyReverse` Early-Return Trap & `DirectorNotes` Pruning on Both `DeleteMeasure` and `RemovePart` (`delta.go:76-145`, `apply_score.go:125`, `apply_structure.go:139`)**
   - *Empirical finding:* `applyDeleteMeasure` builds a non-structural `Patch` (`MeasureOrderChanged: true`), whereas `applyRemovePart` calls `buildStructuralPatch` (`StructureChanged: true`). In `Patch.ApplyForward` and `Patch.ApplyReverse` (`delta.go:76-145`), `if p.StructureChanged { ... return next }` returns early.
   - *Challenge:* If `DirectorNotesChanged` is applied after `if p.StructureChanged { return next }`, undoing `RemovePart` will fail to restore pruned `DirectorNotes`. And if pruning only happens inside `applyDeleteMeasure` instead of centrally in `Score.Apply()` (alongside `reconcileSpans()`), `RemovePart` and `BatchCommand` can leave dangling `DirectorNotes` that fail `Score.Validate()`.
   - *Required Stage 2 Decision:* Add `DirectorNotesChanged`, `BeforeDirectorNotes`, `AfterDirectorNotes` to `Patch` (applied **before** `if p.StructureChanged { return next }` in both `ApplyForward` and `ApplyReverse`), add `DirectorNotesChanged`/`DirectorNotes` (`omitempty`) to `Delta`, deep-copy `Score.DirectorNotes` in `Score.Clone()` and `cloneScoreShallow()`, include `directorNotesEqual` in `buildStructuralPatch`/`buildDiffPatch`, and run `next.reconcileDirectorNotes()` in `Score.Apply()` right alongside `next.reconcileSpans()`.

5. **`UniqueIDSpec` Coverage for `DirectorNote.NoteID` & `DirectorNotesSpec` Ordering (`validate.go:126-184, 349-357`)**
   - *Empirical finding:* `UniqueIDSpec` validates `MeasureMap`, `Parts`, `Staves`, `Measures`, `Voices`, `Events`, and `Spans` against `NodeID` syntax, uniqueness, and `< NextID`, and does not check `DirectorNotes`.
   - *Challenge:* Without adding `DirectorNotes` to `UniqueIDSpec` and registering `DirectorNotesSpec` in `scoreValidationSpec`, malformed `.jiwa.json` payloads with duplicate `dn_*` IDs, `dn_* >= NextID`, dangling `measureId`/`partId`, or blank/oversized (`> 280` rune) text could bypass `Score.Validate()`.
   - *Required Stage 2 Decision:* Freeze `UniqueIDSpec` inclusion of `DirectorNote.NoteID` (enforcing `PrefixDirectorNote = "dn"`), and freeze `DirectorNotesSpec` checks (live `MeasureID` in `MeasureMap`, optional live `PartID` in `Parts`, trimmed non-empty `Text` in `1..280` UTF-8 runes).

6. **`SetDynamic` Nullable `Level` JSON Unmarshaling vs. Invalid Empty String (`command_direction.go`)**
   - *Empirical finding:* `check:ast-expanded-dynamics-and-replace` dispatches `{"type": "SetDynamic", ..., "level": null}` to clear an existing dynamic and `{"type": "SetDynamic", ..., "level": "ultra-loud"}` to assert rejection.
   - *Challenge:* Using a plain `DynamicLevel` string would conflate `"level": null` with `"level": ""`. Using `*DynamicLevel` cleanly distinguishes `nil` (clear) from `&DynamicLevel("")` (invalid — rejected by `Validate()`). Also, replacing an existing `SpanDynamic` on `(staffId, startEventId)` must avoid triggering `SpanIntegritySpec`'s duplicate-dynamic error and must no-op cleanly (`changed=false`) when clearing a non-existent dynamic or re-applying the same level.
   - *Required Stage 2 Decision:* Freeze `SetDynamicCommand.Level *DynamicLevel`, replacement semantics (update existing `SpanDynamic.Level` in-place preserving `SpanID` vs minting new `SpanID`), and idempotent no-op behavior.

7. **Mini-DSL `@sfz`/`@ppp` Command Emission & Single-Source-of-Truth Accent Metadata (`pkg/core/dsl/dsl.go:150-160, 232-243`, `span.go:20-48`)**
   - *Empirical finding:* `dsl.go:154` delegates `@<token>` validation directly to `score.DynamicLevel.IsValid()`, and emits `AddSpanCommand` for `pendingDyn` onto freshly minted `createdID` (or can emit `SetDynamicCommand`). Meanwhile, Epic 2 (`pkg/core/playback`) needs to distinguish sustaining dynamics (`ppp..fff`) from non-latching accents (`sfz`, `sf`, `fz`) and attack-then-piano (`fp`, `sfp`).
   - *Challenge:* Leaving `DynamicLevel` with only `Velocity()` forces Epic 2 to duplicate token sets in `pkg/core/playback`. Adding pure integer/boolean query methods on `DynamicLevel` (e.g., `IsAccent()`, `SustainsAt()`) keeps `pkg/core/score` as the single source of truth with zero floats.
   - *Required Stage 2 Decision:* Freeze canonical integer velocities and helper methods on `DynamicLevel` for all 13 tokens, and decide whether `dsl.go` emits `SetDynamicCommand` or keeps `AddSpanCommand` (plus explicit unit tests for `@sfz`, `@fp`, `@ppp`, `@fff`, and invalid `@ultra`).

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Pure-Go Unit, Invariant & Purity Gate (`pkg/core`):** `go test -race -count=1 ./pkg/core/...` passes, covering: all 13 `DynamicLevel` tokens, `SetDynamic` insert/replace/clear/no-op/invalid + Undo/Redo, `SpanDirection` all 4 categories + omitted placement defaults + co-located directions + `UpsertDirection` insert/update/invalid-spanId + `RemoveSpan` + orphan pruning in `reconcileSpans()`, `DirectorNote` bar-wide & part-scoped + `UpsertDirectorNote`/`RemoveDirectorNote` + pruning on `DeleteMeasure`/`RemovePart` + Undo/Redo restoration + 280-rune UTF-8 boundary, Mini-DSL `@sfz`/`@fp`/`@ppp`/`@fff`, updated `musicxml/codec_test.go`, and `pkg/core/purity_test.go` green with zero `float32`/`float64`.
2. **Gate 2 — CLI Replay, Validate & Ontology Gate (`cmd/jiwa-cli` + `bizwf`):** `go test -race -count=1 ./cmd/jiwa-cli/...` passes with CLI replay/validate/undo-redo tests for `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, and `DeleteMeasure` pruning; `bizwf ontology check --repo .` passes with `docs/ontology.cue` unmodified.
3. **Gate 3 — Frozen Goal Oracle Gate (`./scripts/goal-expressive-directions-oracle.sh`):** Running `./scripts/goal-expressive-directions-oracle.sh` turns `check:ast-expanded-dynamics-and-replace` and `check:ast-directions-and-director-notes` green while preserving `check:corpus-and-ontology-zero-regression` (`>= 3/11` checks passing, `BIZWF_ORACLE_METRIC >= 27.27`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`core-ast-dynamics-directions-and-director-notes` — Vertical Epic 1):**
- 13-token `DynamicLevel` (`ppp..fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`), integer velocities, accent helpers, and `SetDynamicCommand`.
- `PrefixDirection = "dir"`, `SpanDirection`, `DirectionCategory`, `DirectionPlacement`, `Span.MarshalJSON`/`Equal`/`Validate`/`reconcileSpans` updates, and `UpsertDirectionCommand`.
- `PrefixDirectorNote = "dn"`, `DirectorNote`, `Score.DirectorNotes` (`omitempty`), `UpsertDirectorNoteCommand`, `RemoveDirectorNoteCommand`, `Patch`/`Delta` support, `UniqueIDSpec`/`DirectorNotesSpec` validation, and automatic pruning on `DeleteMeasure`/`RemovePart`.
- Mini-DSL `@sfz`/`@fp`/`@ppp`/`@fff` support and unit tests in `pkg/core/dsl/dsl_test.go`.
- Updating `pkg/core/musicxml/codec_test.go` for non-coerced `<sfz/>` and adding CLI integration tests in `cmd/jiwa-cli/main_test.go`.

**Explicitly Out of Scope (Deferred to Vertical Epics 2–5):**
- Playback velocity spikes (`sfz`/`fp` non-latching/settle) and mid-piece `pizz.`/`arco` `TimedEvent.TimbrePresetID` compilation (`pkg/core/playback` — Vertical Epic 2).
- Lossless MusicXML export/import of expanded dynamics (`ppp`/`fff`/`sfz`/`fp`) and `<words>`/`<rehearsal>` directions (`pkg/core/musicxml` production code — Vertical Epic 2).
- `cmd/jiwa-wasm` rebuild, TypeScript contracts (`web/src/contracts`), MEI/Verovio `<dynam>`/`<dir>`/`<tempo>`/`<reh>` engraving (`web/src/engraver`), and Web Audio mid-piece `timbrePresetId` override (`web/src/playback` — Vertical Epic 3).
- Arrange/Rehearse inline editing UI (dynamics palette, direction popover, Director Note overlay/toggle) and Playwright E2E (`web/src/editor`, `web/e2e` — Vertical Epic 4).
- Multi-staff / multi-part voice character (timbre) editing UI and Playwright E2E (`web/src/editor`, `web/e2e` — Vertical Epic 5).
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `score-core` (`pkg/core/score`, `pkg/core/dsl`, `pkg/core/musicxml/codec_test.go`, `cmd/jiwa-cli/main_test.go`): Expanded 13-token `DynamicLevel` + `SetDynamic`, `SpanDirection` + `UpsertDirection`, `Score.DirectorNotes` + `UpsertDirectorNote`/`RemoveDirectorNote` + `DeleteMeasure`/`RemovePart` pruning & `Patch`/`Delta` undo/redo, `UniqueIDSpec`/`DirectorNotesSpec` validation, Mini-DSL `@sfz`/`@fp`/`@ppp`/`@fff` tests, `musicxml/codec_test.go` fixture update, and CLI replay/validate tests.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, go-core-purity-reviewer, music-notation-semantics-specialist]`

1. **`symbolic-music-ast-architect`**: Freezes the canonical `SpanDirection` and `DirectorNote` AST contracts, `Span.MarshalJSON`/`reconcileSpans` extensions, `SetDynamic`/`UpsertDirection`/`UpsertDirectorNote`/`RemoveDirectorNote` command semantics, `UniqueIDSpec`/`DirectorNotesSpec` validation, and `Patch`/`Delta` undo/redo + `DeleteMeasure`/`RemovePart` pruning invariants in `pkg/core/score`.
2. **`go-core-purity-reviewer`**: Audits zero-`float32`/`float64` integer velocities and UTF-8 rune bounds, deep-copy/aliasing safety across `Score.Clone`/`cloneScoreShallow`/`Patch` (including the `StructureChanged` early-return ordering), 8-domain DAG compliance (`purity_test.go`), anti-anemic receiver coverage, ISP `<= 4` methods, and zero regression on existing `.jiwa.json`, corpus `.mxl`, and `musicxml/codec_test.go`.
3. **`music-notation-semantics-specialist`**: Validates the musical semantics of all 13 canonical dynamics (`ppp..fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`), sustaining vs. single-attack accent classification helpers for downstream playback, direction categories (`technique`, `expression`, `tempo`, `rehearsal`) and engraving placement defaults (`above` vs. `below`), and multi-direction co-location rules so Epics 2–4 consume `pkg/core/score` without schema churn.

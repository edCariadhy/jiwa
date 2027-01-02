# 01. Destination Document — `playback-and-musicxml-expressive-directions`

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, `.bizwf/goals/expressive-directions-and-director-notes/charter.md`, Vertical Epic 2)  
> **Workflow Track:** `--type swe` (two bounded pure-Go core domains with zero cross-imports: `playback-core` in `pkg/core/playback` and `musicxml-core` in `pkg/core/musicxml`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `expressive-directions-and-director-notes` (`.bizwf/goals/expressive-directions-and-director-notes/charter.md`)
- **Rationale:** Completes the remaining pure-Go core layer (playback compilation of `sfz`/`sf`/`fz`/`fp`/`sfp` dynamics and mid-piece `pizz.`/`arco` `TimedEvent.timbrePresetId` overrides, plus lossless MusicXML export/import/reconciliation of all 13 canonical dynamics and all 4 `SpanDirection` categories) before crossing the WASM/TypeScript boundary into web contracts, engraver MEI, web playback, and editor UI epics. Lifts the oracle from 3/11 (`27.27%`) to 5/11 (`45.45%`) and unblocks downstream WASM and Web Audio epics that consume `TimedEvent.timbrePresetId`.

## Target Paths

- `pkg/core/playback/expression.go`
- `pkg/core/playback/playback.go`
- `pkg/core/playback/expression_playback_test.go`
- `pkg/core/musicxml/export.go`
- `pkg/core/musicxml/import.go`
- `pkg/core/musicxml/import_measure.go`
- `pkg/core/musicxml/import_types.go`
- `pkg/core/musicxml/reconcile.go`
- `pkg/core/musicxml/expression_test.go`
- `docs/epics/playback-and-musicxml-expressive-directions/**`

## Verification Criteria

- `go test -race -count=1 ./pkg/core/...` passes including tests for `sfz`/`sf`/`fz` single-event non-latching velocity spikes, `fp`/`sfp` spike-then-settle to `p` (~54), `ppp`/`fff` velocities (26/124), and mid-piece `pizz.`/`arco` toggling `TimedEvent.timbrePresetId` between `"pizzicato-strings"` and part default.
- MusicXML export/import roundtrips all 13 canonical dynamics (`ppp..fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`) with zero downgrade warnings and roundtrips all 4 `SpanDirection` categories (`technique`: `pizz.`/`arco`, `expression`: `dolce`, `tempo`: `rit.`, `rehearsal`: `A`) with `placement` preserved and reconciled by `spanReconciler`.
- `bizwf ontology check` passes with stdlib-only imports in `pkg/core/playback` and `pkg/core/musicxml` and zero `float32`/`float64` in `pkg/core/musicxml`.
- Corpus fixtures (`bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `weber-concertino-clarinet.mxl`) import, validate, and compile playback with zero regressions.
- `./scripts/goal-expressive-directions-oracle.sh` passes `check:playback-sfz-fp-and-pizz-arco` and `check:musicxml-and-dsl-roundtrip` while keeping `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, and `check:corpus-and-ontology-zero-regression` green (`>= 5/11` checks passing, `BIZWF_ORACLE_METRIC >= 45.45`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
Epic 1 (`core-ast-dynamics-directions-and-director-notes`) landed the canonical 13-token `DynamicLevel`, `SpanDirection`, and `DirectorNote` AST models in `pkg/core/score`, lifting the goal oracle to **3/11 (`27.27%`)**. However, the two downstream pure-Go engines — `pkg/core/playback` and `pkg/core/musicxml` — do not yet realize or preserve these markings:
- **Playback accent dynamics latch permanently (`pkg/core/playback/expression.go`):** `buildExpressionTables` records every `SpanDynamic` into `dynPoint{beat, velocity: sp.Level.Velocity()}` and `activeDynamicVel` latches the last `dynPoint` at or before `beat`. Consequently, `sfz`/`sf`/`fz` stay latched at `114` for all subsequent notes instead of spiking only the anchored event, and `fp`/`sfp` stay latched at `108` instead of spiking the anchored event and settling to `p` (`54`).
- **Hairpin clamping uses stale `pp..ff` bounds (`pkg/core/playback/expression.go:258`):** `clampDynVelocity` clamps fallback hairpin targets to `[38, 116]` instead of `[26, 124]` (`ppp..fff`).
- **No mid-piece `pizz.`/`arco` timbre switching (`pkg/core/playback/playback.go`):** `TimedEvent` has no `TimbrePresetID` field, and `compilePlan` never reads `SpanDirection` technique markings (`pizz.`/`arco`) to switch `TimedEvent.TimbrePresetID` to `"pizzicato-strings"` and revert to the part's default preset on `arco`.
- **MusicXML drops `SpanDirection` on export, import, and reconciliation (`pkg/core/musicxml/`):** `export.go` only emits `SpanTie`, `SpanSlur`, `SpanDynamic`, and `SpanHairpin`; `import_measure.go` ignores `<words>` and `<rehearsal>` inside `<direction-type>`; and `reconcile.go` (`spanReconciler`) has no `SpanDirection` branch.

### Target Outcome & Measurable Exit Criteria
Deliver deterministic, pure-Go expressive playback compilation (`sfz`/`sf`/`fz` non-latching spikes, `fp`/`sfp` spike-then-settle, `ppp`/`fff` dynamic range, and mid-piece `pizz.`/`arco` `TimedEvent.timbrePresetId` switching) and lossless MusicXML roundtrip for all 13 dynamics and all 4 `SpanDirection` categories — advancing `expressive-directions-and-director-notes` from **3/11 (`27.27%`)** to **5/11 (`45.45%`)** with zero corpus or ontology regressions.

- **Measurable Exit Criteria:**
  1. **Expressive Dynamic Playback (`pkg/core/playback/expression.go`, `playback.go`):**
     - Sustaining dynamics (`ppp..fff`) latch at their canonical `DynamicLevel.Velocity()` (`26..124`).
     - Single-attack accents (`sfz`, `sf`, `fz`) spike only the anchored event via `DynamicLevel.ResolveAttackVelocity(activeVel)` without altering the sustaining dynamic for subsequent notes.
     - Attack-then-piano markings (`fp`, `sfp`) spike the anchored event via `ResolveAttackVelocity(activeVel)` and settle subsequent events to `p` (`54`) via `DynamicLevel.SettleLevel()` until overridden by another dynamic.
     - Hairpin fallback velocity clamping respects `[26, 124]` (`ppp..fff`).
  2. **Mid-Piece `pizz.`/`arco` Timbre Switching (`pkg/core/playback/playback.go`, `expression.go`):**
     - Add `TimbrePresetID string `json:"timbrePresetId,omitempty"`` to `TimedEvent`.
     - Track per-staff `SpanDirection` (`category == "technique"`) along the unrolled repeat timeline: `pizz.`/`pizz`/`pizzicato` (case-insensitive) sets `TimbrePresetID = "pizzicato-strings"` on anchored and subsequent events; `arco` reverts to the part's default timbre preset (or clears the override so `TimbrePresetID != "pizzicato-strings"`).
  3. **Lossless MusicXML Export, Import & Reconciliation (`pkg/core/musicxml/`):**
     - Export all 13 canonical `DynamicLevel` tokens as `<dynamics><token/></dynamics>` and import them with zero `WarnDynamicCoerced` warnings (cleaning up dead coercion cases in `mapXMLDynamic` while retaining coercion for `pppp`, `ffff`, `sffz`, `rf`, `rfz`).
     - Export `SpanDirection` as `<direction placement="above|below"><direction-type>...</direction-type></direction>` using `<rehearsal>` for `rehearsal` and `<words>` for `technique`, `expression`, and `tempo` (with deterministic classification on import so `pizz.`/`arco` -> `technique`, `rit.`/`accel.`/`a tempo`/tempo words -> `tempo`, `<rehearsal>` -> `rehearsal`, other `<words>` -> `expression`).
     - Preserve multiple co-located `SpanDirection`s anchored to the same event (e.g., `rit.` + `A`) and reconcile them in `spanReconciler` without dropping valid directions.
  4. **Verification Gates:**
     - `go test -race -count=1 ./pkg/core/...` passes with new unit/roundtrip tests in `pkg/core/playback/expression_playback_test.go` and `pkg/core/musicxml/expression_test.go`.
     - `bizwf ontology check --repo .` passes with stdlib-only imports and zero `float32`/`float64` in `pkg/core/musicxml`.
     - `./scripts/goal-expressive-directions-oracle.sh` passes `check:playback-sfz-fp-and-pizz-arco` and `check:musicxml-and-dsl-roundtrip` alongside all 3 existing checks (`5/11`, `BIZWF_ORACLE_METRIC = 45.45`).

### Core Architectural Invariants (Non-Negotiable)
1. **Pure Stdlib Go & Zero Floats in `musicxml` (`AGENTS.md`, `pkg/core/purity_test.go`, `docs/ontology.cue`):** Zero `float32`/`float64` in non-test `pkg/core/musicxml/*.go`. Zero cross-imports between `pkg/core/playback` and `pkg/core/musicxml`. Stdlib-only imports in both packages.
2. **Single Source of Truth in `pkg/core/score`:** Playback dynamic semantics reuse `DynamicLevel.IsAccent()`, `DynamicLevel.IsSustaining()`, `DynamicLevel.SettleLevel()`, and `DynamicLevel.ResolveAttackVelocity(activeVel)` from `pkg/core/score/direction.go` rather than duplicating token tables.
3. **Deterministic Repeat-Unrolled Timelines:** Both accent dynamics and `pizz.`/`arco` technique overrides operate on the unrolled repeat timeline (`steps` + `evTiming`) so repeated sections re-evaluate cleanly without leaking state across jumps.
4. **Protected Paths Untouched:** Never modify `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires production Go implementation in `pkg/core/playback` and `pkg/core/musicxml` plus unit and roundtrip tests.
- **`fe_needed: false`**: Vertical Epic 2 is strictly pure-Go core (`playback` and `musicxml`); WASM bridge, TypeScript contracts, Verovio MEI engraving, Web Audio playback, and Web Editor UI/E2E are scoped to Vertical Epics 3–5.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Playback compilation and MusicXML export/import are pure, deterministic snapshot-to-output transformations with no multi-stage lifecycles or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `pkg/core/playback/{expression.go,playback.go}`, `pkg/core/musicxml/{export.go,import_measure.go,import_types.go,reconcile.go}`, and `scripts/goal-expressive-directions-oracle.sh` surfaced **six concrete technical traps** that Stage 2 must freeze before implementation:

1. **Separating Sustaining Dynamics from Single-Event Accents (`pkg/core/playback/expression.go:93-190`)**
   - *Empirical finding:* `buildExpressionTables` currently puts all `SpanDynamic` into one `[]dynPoint` slice sorted by beat. If `sfz` is in that slice, `activeDynamicVel` latches `sfz` (114) for all later beats; if `fp` is in that slice, `activeDynamicVel` latches `108` instead of settling to `p` (`54`).
   - *Challenge:* Simply subtracting an offset after `sfz` breaks when `sfz` occurs on a beat inside a hairpin or on a tied note chain. Furthermore, `fp` must spike the anchored event AND settle subsequent events to `p` (`54`), whereas `sfz`/`sf`/`fz` must spike only the anchored event and leave the sustaining level untouched.
   - *Required Stage 2 Decision:* Freeze a two-table representation: (a) sustaining `dynPoint` timeline (fed by sustaining dynamics AND the `SettleLevel()` of `fp`/`sfp` strictly *after* the anchored event's onset), and (b) per-`(stepIdx, eventID)` or per-`(staffID, beat)` accent map for `sfz`/`sf`/`fz`/`fp`/`sfp` resolved via `ResolveAttackVelocity(baseVel)`. Also decide how `EndVelocity` behaves on `fp` (e.g., `EndVelocity` drops to `p` or stays at attack velocity) and whether grace notes/ornaments on the same beat inherit sustaining velocity without double-spiking.

2. **`TimedEvent.TimbrePresetID` Semantics for `pizz.` / `arco` (`pkg/core/playback/playback.go:70-95`)**
   - *Empirical finding:* `TimedEvent` currently has `Instrument InstrumentKind` but no `TimbrePresetID` field; `PartTimbrePlan` holds the part's default preset. The oracle checks `ev4["timbrePresetId"] == "pizzicato-strings"`, `ev5["timbrePresetId"] == "pizzicato-strings"`, and `ev6["timbrePresetId"] != "pizzicato-strings"` after `arco`.
   - *Challenge:* Should `TimedEvent.TimbrePresetID` be populated only when overridden (`omitempty` -> empty on `arco`) or always populated with the active preset (defaulting to the part's preset on `arco`)? Also, what happens if `pizz.` is placed on a non-string part or on a grace-note/ornament event?
   - *Required Stage 2 Decision:* Freeze `TimedEvent.TimbrePresetID` (`json:"timbrePresetId,omitempty"`), the exact case-insensitive token matching for `pizz.`/`pizz`/`pizzicato` vs `arco`, whether `arco` clears `TimbrePresetID` to `""` or sets the part's default preset ID, and whether grace/ornament `TimedEvent`s inherit the active technique preset.

3. **Multiple Co-Located `SpanDirection`s on One Event in MusicXML Import (`pkg/core/musicxml/import_measure.go:19-76`)**
   - *Empirical finding:* `staffPendingSpans` currently stores a single `pendingDyn []*score.DynamicLevel` per staff. In `check:musicxml-and-dsl-roundtrip`, `events[2]` carries BOTH `{category: "tempo", text: "rit."}` AND `{category: "rehearsal", text: "A"}` on the same event.
   - *Challenge:* Storing only one pending direction per staff will overwrite `rit.` with `A` during import, failing the roundtrip check.
   - *Required Stage 2 Decision:* Freeze a per-staff slice `pendingDirs [][]pendingDirection` in `staffPendingSpans` that accumulates all `<words>` and `<rehearsal>` directions before the next pitched note and attaches all of them in document order when `attachToPitchedNote` fires (and flushes/warns cleanly on measure end if unanchored).

4. **Deterministic MusicXML `<words>` -> `DirectionCategory` Classification (`pkg/core/musicxml/export.go`, `import_measure.go`)**
   - *Empirical finding:* MusicXML `<rehearsal>` maps 1:1 to `DirectionRehearsal`, but `technique`, `expression`, and `tempo` all export as `<words>` (standard MusicXML 4.0). On import, `check:musicxml-and-dsl-roundtrip` asserts exact `(category, text)` pairs: `("technique", "pizz.")`, `("technique", "arco")`, `("expression", "dolce")`, `("tempo", "rit.")`, `("rehearsal", "A")`.
   - *Challenge:* Without a deterministic classifier (or standard MusicXML attribute/vocabulary mapping) for `<words>`, `pizz.`/`arco` and `rit.` could be misclassified as `expression` on import, breaking both roundtrip and corpus imports.
   - *Required Stage 2 Decision:* Freeze the deterministic `<words>` -> `DirectionCategory` classification rules (e.g., canonical technique tokens like `pizz.`/`pizz`/`arco`/`con sord.`/`senza sord.`/`trem.`/`sul pont.` -> `technique`; canonical tempo modifiers like `rit.`/`ritard.`/`rall.`/`accel.`/`a tempo`/`tempo i`/`allegro`/`adagio`/`andante`/`lento`/`presto`/`moderato` -> `tempo`; `<rehearsal>` -> `rehearsal`; fallback -> `expression`) and `<direction placement="above|below">` preservation.

5. **`spanReconciler` Handling of `SpanDirection` & Corpus Zero-Regression (`pkg/core/musicxml/reconcile.go`)**
   - *Empirical finding:* `spanReconciler.reconcile()` switches on `sp.Kind` and drops any unhandled or invalid span. Meanwhile, existing corpus `.mxl` files (`bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `weber-concertino-clarinet.mxl`) may contain `<words>` or `<rehearsal>` elements that were previously ignored.
   - *Challenge:* Importing `<words>` from corpus files must never produce invalid `SpanDirection`s (e.g., blank text or >120 runes) that fail `Score.Validate()`, and `spanReconciler` must validate `SpanDirection` (live `StartEventID` on `StaffID`, valid `Category`/`Placement`/trimmed text `1..120` runes) while allowing multiple `SpanDirection`s on the same `(staffId, startEventId)`.
   - *Required Stage 2 Decision:* Freeze `spanReconciler` rules for `SpanDirection` and truncation/trimming/skip-with-warning behavior for empty or oversized `<words>` in real-world corpus `.mxl` files.

6. **MusicXML `export.go` Placement & Multi-Staff `<staff>` Tagging (`pkg/core/musicxml/export.go:130-150`)**
   - *Empirical finding:* `writeDirectionXML` currently writes `<direction><direction-type>...</direction-type></direction>` without a `placement` attribute.
   - *Challenge:* Exporting `SpanDirection` without `placement="above|below"` loses explicit placement overrides on roundtrip.
   - *Required Stage 2 Decision:* Freeze `placement` attribute emission on `<direction placement="...">` for `SpanDirection` (using `sp.EffectivePlacement()`) while keeping `<staff>` emission intact for multi-staff parts.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Pure-Go Core Unit & Purity Gate (`pkg/core`):** `go test -race -count=1 ./pkg/core/...` passes, covering: `sfz`/`sf`/`fz` non-latching spikes, `fp`/`sfp` spike-then-settle to `p`, `ppp`/`fff` velocities & hairpin bounds, `pizz.`/`arco` `TimedEvent.TimbrePresetID` switching, MusicXML export/import roundtrip of all 13 dynamics (zero warnings) and all 4 `SpanDirection` categories (including co-located `rit.` + `A`), corpus `.mxl` import/validate/compile zero-regression, and `pkg/core/purity_test.go` green.
2. **Gate 2 — Ontology Gate (`bizwf`):** `bizwf ontology check --repo .` passes with stdlib-only imports and zero `float32`/`float64` in `pkg/core/musicxml`.
3. **Gate 3 — Frozen Goal Oracle Gate (`./scripts/goal-expressive-directions-oracle.sh`):** Running `./scripts/goal-expressive-directions-oracle.sh` turns `check:playback-sfz-fp-and-pizz-arco` and `check:musicxml-and-dsl-roundtrip` green while preserving all 3 existing checks (`5/11` checks passing, `BIZWF_ORACLE_METRIC = 45.45`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`playback-and-musicxml-expressive-directions` — Vertical Epic 2):**
- `pkg/core/playback`: `sfz`/`sf`/`fz` single-event non-latching velocity spikes, `fp`/`sfp` spike-then-settle to `p`, `ppp`/`fff` velocity range & hairpin clamp bounds, `TimedEvent.TimbrePresetID` (`omitempty`), and mid-piece `pizz.`/`arco` technique switching along the unrolled timeline.
- `pkg/core/musicxml`: lossless export/import of all 13 canonical dynamics with zero downgrade warnings, export/import/reconciliation of all 4 `SpanDirection` categories (`technique`, `expression`, `tempo`, `rehearsal`) with `placement` and multi-direction co-location preserved, and corpus `.mxl` zero-regression.
- Unit and roundtrip tests in `pkg/core/playback/expression_playback_test.go` and `pkg/core/musicxml/expression_test.go`.

**Explicitly Out of Scope (Deferred to Vertical Epics 3–5):**
- Changes to `pkg/core/score` or `pkg/core/dsl` (completed in Epic 1).
- `cmd/jiwa-wasm` rebuild, TypeScript contracts (`web/src/contracts`), MEI/Verovio `<dynam>`/`<dir>`/`<tempo>`/`<reh>` engraving (`web/src/engraver`), and Web Audio mid-piece `timbrePresetId` override (`web/src/playback` — Vertical Epic 3).
- Arrange/Rehearse inline editing UI and Playwright E2E (`web/src/editor`, `web/e2e` — Vertical Epics 4–5).
- Any edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `playback-core` (`pkg/core/playback/expression.go`, `pkg/core/playback/playback.go`, `pkg/core/playback/expression_playback_test.go`): Non-latching `sfz`/`sf`/`fz` spikes, `fp`/`sfp` spike-then-settle, `ppp`/`fff` hairpin clamp bounds, `TimedEvent.TimbrePresetID`, and repeat-unrolled `pizz.`/`arco` technique timeline.
2. `musicxml-core` (`pkg/core/musicxml/export.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/import_measure.go`, `pkg/core/musicxml/import_types.go`, `pkg/core/musicxml/reconcile.go`, `pkg/core/musicxml/expression_test.go`): 13-token dynamic roundtrip with zero warnings, `<words>`/`<rehearsal>` export/import/classification with `placement` and co-located direction support, `spanReconciler` `SpanDirection` validation, and corpus `.mxl` zero-regression.

---

## Nominated Research Council Experts

`nominated_personas: [playback-compiler-architect, musicxml-interop-specialist, go-core-purity-reviewer]`

1. **`playback-compiler-architect`**: Freezes the two-table sustaining-vs-accent dynamic model (`sfz`/`sf`/`fz` non-latching, `fp`/`sfp` spike-then-settle), hairpin clamp bounds (`26..124`), `TimedEvent.TimbrePresetID` contract, and repeat-unrolled `pizz.`/`arco` technique timeline in `pkg/core/playback`.
2. **`musicxml-interop-specialist`**: Freezes MusicXML 4.0 `<direction placement="...">` export/import for `<dynamics>`, `<words>`, and `<rehearsal>`, deterministic `<words>` -> `DirectionCategory` classification, multi-direction co-location buffering in `staffPendingSpans`, `spanReconciler` `SpanDirection` rules, and corpus `.mxl` compatibility in `pkg/core/musicxml`.
3. **`go-core-purity-reviewer`**: Audits zero-`float32`/`float64` in `pkg/core/musicxml`, stdlib-only imports and zero cross-imports between `pkg/core/playback` and `pkg/core/musicxml` (`purity_test.go`, `bizwf ontology check`), single-source-of-truth reuse of `score.DynamicLevel` helpers, and full corpus zero-regression.

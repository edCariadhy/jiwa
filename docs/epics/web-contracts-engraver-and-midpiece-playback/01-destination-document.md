# 01. Destination Document — `web-contracts-engraver-and-midpiece-playback`

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, `.bizwf/goals/expressive-directions-and-director-notes/charter.md`, Vertical Epic 3)  
> **Workflow Track:** `--type swe` (three bounded, non-overlapping headless engine domains: `wasm-contracts-and-delta-cache` across `cmd/jiwa-wasm`, `web/src/contracts`, `web/src/core-client`; `engraver-mei-directions` in `web/src/engraver`; and `web-playback-midpiece-timbre` in `web/src/playback`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `expressive-directions-and-director-notes` (`.bizwf/goals/expressive-directions-and-director-notes/charter.md`)
- **Rationale:** Go core AST, playback compilation, and MusicXML support for expanded dynamics, expressive directions, and director notes are already merged (5/11 oracle checks passing, `45.45%`). The next dependency-ordered milestone bridges Go core to the web runtime by closing all three headless web engine oracle checks (`check:wasm-build-contracts-and-budget`, `check:engraver-mei-directions-and-hitmap`, and `check:web-playback-midpiece-pizzicato` — lifting the oracle to `8/11`, `72.73%`), establishing the TypeScript contracts, delta cache, MEI `<dynam>`/`<dir>`/`<tempo>`/`<reh>` engraving and hit-map coverage, and per-event mid-piece timbre override playback required before building the Arrange/Rehearse editor UI, multi-part voice character drawer, and Playwright E2E epics.

## Target Paths

- `cmd/jiwa-wasm/protocol_test.go`
- `web/src/contracts/score.ts`
- `web/src/contracts/commands.ts`
- `web/src/contracts/ports.ts`
- `web/src/contracts/playback.ts`
- `web/src/contracts/index.ts`
- `web/src/core-client/deltaCache.ts`
- `web/src/core-client/__tests__/deltaCache.test.ts`
- `web/src/engraver/core/spanIndex.ts`
- `web/src/engraver/core/validate.ts`
- `web/src/engraver/__tests__/meiSerializer.test.ts`
- `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`
- `web/src/playback/core/planValidation.ts`
- `web/src/playback/core/validatedPlan.ts`
- `web/src/playback/core/policies.ts`
- `web/src/playback/core/hotSwap.ts`
- `web/src/playback/core/stemExporter.ts`
- `web/src/playback/timbre.test.ts`
- `docs/epics/web-contracts-engraver-and-midpiece-playback/**`

## Verification Criteria

- TypeScript contracts in `web/src/contracts/` export all 13 `DynamicLevel` tokens (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`), `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DirectorNoteDTO`, `ScoreDTO.directorNotes`, `ScoreDelta` `directorNotesChanged`/`directorNotes` fields, `SetDynamic`/`UpsertDirection`/`UpsertDirectorNote`/`RemoveDirectorNote` commands, and `TimedEvent.timbrePresetId`; `ImmutableDeltaScoreCache` applies, clears, and preserves `directorNotes` in `web/src/core-client/__tests__/deltaCache.test.ts`.
- WASM build succeeds within budget (`GOOS=js GOARCH=wasm`, `gzip -9 < 2.5 MB`), `go test -race -count=1 ./cmd/jiwa-wasm/...` verifies dispatch, undo/redo, delta round-trip, and playback compilation for `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, and `RemoveDirectorNote`, `web/src/editor/domain/ports.ts` stays at `15` `export interface` blocks, and `npm --prefix web run build` keeps `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks).
- `SpanIndex` and `MeiSerializer` validate all 13 expanded dynamics and all 4 `DirectionSpanDTO` categories, emit MEI 5.0 `<dynam>` for expanded dynamics, `<dir>` for `technique`/`expression`, `<tempo>` for `tempo`, and `<reh>` for `rehearsal` (preserving `xml:id`, `staff`, `startid`, and `place="above|below"`), pass `architectureBoundary.test.ts` (`<= 500 LOC`, `validate.ts < 420 LOC`), and pass engraver unit and Verovio SVG/hit-map tests under `npm --prefix web run test`.
- Web playback validates `TimedEvent.timbrePresetId` and resolves per-event timbre overrides (e.g., mid-piece `pizzicato-strings` reverting to part default `bowed-strings` on `arco`) without mutating part base timbre across `ValidatedPlaybackPlan`, `LookaheadWindowPolicy`, `HotSwapReconciler`, and `StemExporter`, passing `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`) and `web/src/playback/timbre.test.ts`.
- `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, and `./scripts/goal-expressive-directions-oracle.sh` pass `check:wasm-build-contracts-and-budget`, `check:engraver-mei-directions-and-hitmap`, and `check:web-playback-midpiece-pizzicato` alongside all 5 existing checks (`8/11`, `BIZWF_ORACLE_METRIC = 72.73`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
Epics 1–2 (`core-ast-dynamics-directions-and-director-notes` and `playback-and-musicxml-expressive-directions`) completed the pure-Go core AST, playback compiler, and MusicXML codec, lifting `./scripts/goal-expressive-directions-oracle.sh` to **5/11 (`45.45%`)**. However, the TypeScript web runtime cannot yet represent, synchronize, engrave, or play back these markings:
1. **Stale TypeScript Contracts & Lossy Delta Cache (`web/src/contracts/`, `web/src/core-client/deltaCache.ts`):** `DynamicLevel` in `web/src/contracts/score.ts` only allows 6 tokens (`pp..ff`), `SpanDTO` and `AddSpanPayload` lack `DirectionSpanDTO` (`kind: "direction"`), `ScoreDTO` and `ScoreDelta` lack `directorNotes` / `directorNotesChanged`, `Command` lacks `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, and `RemoveDirectorNote`, and `TimedEvent` lacks `timbrePresetId`. Meanwhile, `ImmutableDeltaScoreCache.applyDelta()` drops `directorNotes` on every delta instead of applying `directorNotesChanged` or preserving unchanged notes.
2. **Missing MEI 5.0 Direction Serialization & Validation (`web/src/engraver/core/spanIndex.ts`, `validate.ts`):** `SpanIndex.serializeMeasureSpansXml()` only switches on `tie`, `slur`, `dynamic`, and `hairpin`, with no `<dir>`, `<tempo>`, or `<reh>` serialization and no validation of the 13 canonical `DynamicLevel` tokens or `DirectionSpanDTO` fields (`category`, trimmed `text` `1..120` runes, `placement`).
3. **Part-Only Timbre Resolution in Web Playback (`web/src/playback/core/`):** `ValidatedPlaybackPlan`, `LookaheadWindowPolicy` (`policies.ts:244`), `HotSwapReconciler` (`hotSwap.ts:200`), and `StemExporter` (`stemExporter.ts:368`) all resolve timbre solely by `partId` (`timbreForPart` / `timbreProfileForPart`). Per-event `TimedEvent.timbrePresetId` overrides emitted by Go `compile-playback` for mid-piece `pizz.`/`arco` are ignored during live scheduling, beat-boundary hot-swap diffing, and offline WAV stem export.
4. **Unverified WASM Bridge Round-Trip (`cmd/jiwa-wasm/protocol_test.go`):** Although `BridgeHandler.Dispatch` delegates to `score.UnmarshalCommand`, `protocol_test.go` has no round-trip coverage verifying `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, `directorNotesChanged` delta emission, or `CompilePlayback` `timbrePresetId` serialization across the WASM JSON boundary.

### Target Outcome & Measurable Exit Criteria
Bridge all expressive dynamics, score directions, director notes, and mid-piece timbre overrides from pure Go core into the headless web runtime — advancing `./scripts/goal-expressive-directions-oracle.sh` from **5/11 (`45.45%`)** to **8/11 (`72.73%`)** with zero regressions across budgets, purity gates, or locked editor ports.

- **Measurable Exit Criteria:**
  1. **WASM Bridge, Contracts & Delta Cache (`cmd/jiwa-wasm`, `web/src/contracts`, `web/src/core-client`):**
     - `web/src/contracts/score.ts` exports all 13 `DynamicLevel` tokens, `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DirectorNoteDTO`, `SpanDTO` union including `DirectionSpanDTO`, and optional `ScoreDTO.directorNotes`.
     - `web/src/contracts/commands.ts` exports `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, and `RemoveDirectorNote` commands (plus `AddSpanPayload` support if applicable), matching Go JSON wire tags 1:1.
     - `web/src/contracts/ports.ts` adds `directorNotesChanged?: boolean` and `directorNotes?: readonly DirectorNoteDTO[]` to `ScoreDelta`; `web/src/contracts/playback.ts` adds `readonly timbrePresetId?: TimbrePresetID` to `TimedEvent`; `web/src/contracts/index.ts` re-exports all new types.
     - `ImmutableDeltaScoreCache.applyDelta` preserves `prev.directorNotes` when `!delta.directorNotesChanged`, replaces them when `delta.directorNotesChanged === true`, and clears them cleanly when `delta.directorNotesChanged === true` with omitted/empty `delta.directorNotes`.
     - `cmd/jiwa-wasm/protocol_test.go` verifies dispatch, undo/redo, delta round-trip, and `CompilePlayback` `timbrePresetId` serialization; `GOOS=js GOARCH=wasm` builds `< 2.5 MB` gzipped.
  2. **MEI 5.0 Engraving & Hit-Map (`web/src/engraver/core/`):**
     - `SpanIndex` validates all 13 `DynamicLevel` tokens and `DirectionSpanDTO` invariants (valid `category`, trimmed `text` `1..120` UTF-8 code points, valid optional `placement`, no forbidden tie/hairpin/dynamic fields).
     - `SpanIndex.serializeMeasureSpansXml` emits MEI 5.0 `<dynam>` for all 13 dynamics, `<dir ...>` for `technique`/`expression`, `<tempo ...>` for `tempo`, and `<reh ...>` for `rehearsal`, with `xml:id`, `staff`, `startid="#..."`, and `place="above|below"` (defaulting `"above"` for `technique`/`tempo`/`rehearsal` and `"below"` for `expression`) and XML-escaped text.
     - `web/src/engraver/__tests__/meiSerializer.test.ts` and `gate1-multistaff-verovio.spec.ts` verify MEI emission and real Verovio SVG rendering/hit-map coverage with zero broken bounding boxes.
  3. **Per-Event Mid-Piece Timbre Playback (`web/src/playback/core/`):**
     - `planValidation.ts` validates optional `TimedEvent.timbrePresetId` (non-empty string when present).
     - `ValidatedPlaybackPlan` exposes `timbreForEvent(ev)` and `timbreProfileForEvent(ev)` resolving per-event `timbrePresetId` overrides (e.g., `"pizzicato-strings"`) into a `TimbreProfileVO` / `PartTimbrePlan` without mutating `timbresByPart`, reverting cleanly to the part's base timbre when `ev.timbrePresetId` is omitted or equals the part default.
     - `LookaheadWindowPolicy`, `HotSwapReconciler`, and `StemExporter` all resolve event-level timbre via `timbreForEvent` / `timbreProfileForEvent`, with unit tests in `web/src/playback/timbre.test.ts` proving mid-piece `pizz.` ↔ `arco` live scheduling, hot-swap crossfade detection, and offline stem rendering.
  4. **Verification & Budget Gates:**
     - `web/src/editor/domain/ports.ts` stays at `15` `export interface` blocks; `architectureBoundary.test.ts` and `playback/core/__tests__/purity.test.ts` (`<= 500 LOC`) pass.
     - `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks), and `./scripts/goal-expressive-directions-oracle.sh` pass (`8/11`, `BIZWF_ORACLE_METRIC = 72.73`).

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Wire Parity With Go Core (`pkg/core/score`, `pkg/core/playback`):** Every TypeScript DTO, command variant, `omitempty` delta field, and `DynamicLevel` / `DirectionCategory` / `DirectionPlacement` token must match the Go JSON schema 1:1 with zero drift.
2. **Purity & File-Size Ratchets:** `web/src/engraver/core/**` must pass `architectureBoundary.test.ts` (`<= 500 LOC` per file, `validate.ts < 420 LOC`, zero DOM/Verovio/sibling imports). `web/src/playback/core/**` must pass `purity.test.ts` (`<= 500 LOC` per file, zero DOM/WebAudio/ScoreDTO/network tokens).
3. **Locked Editor Ports & Bundle Budgets:** Zero edits to `web/src/editor/domain/ports.ts` (locked at `15` interfaces), zero edits to `web/src/editor/**` (deferred to Epics 4–5), `jiwa-core.wasm` `< 2.5 MB` gzipped, and `web/dist/assets/index-*.js <= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` chunks).
4. **Protected Paths Untouched:** Never modify `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires TypeScript contract extensions, delta-cache updates, WASM bridge round-trip tests, MEI 5.0 direction validation/serialization, and per-event timbre resolution across live and offline playback.
- **`fe_needed: false`**: Strictly headless contracts, WASM bridge, MEI engraving core, and Web Audio playback engine; Arrange/Rehearse UI controls, inline popovers, Director Note overlays, multi-part voice character chips, and Playwright E2E specs are scoped to Epics 4–5.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Delta splicing, MEI serialization, and per-event timbre lookup are pure, deterministic data transformations with no multi-stage async state machine or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `cmd/jiwa-wasm/protocol.go`, `pkg/core/score/{delta.go,direction.go}`, `web/src/contracts/*.ts`, `web/src/core-client/deltaCache.ts`, `web/src/engraver/core/{spanIndex.ts,validate.ts,meiSerializer.ts}`, `web/src/engraver/__tests__/architectureBoundary.test.ts`, `web/src/playback/core/{planValidation.ts,validatedPlan.ts,policies.ts,hotSwap.ts,stemExporter.ts}`, `web/src/playback/core/__tests__/purity.test.ts`, and `scripts/goal-expressive-directions-oracle.sh` surfaced **six concrete technical traps** for Stage 2 to freeze before implementation:

1. **Oracle Requires `<dir `, `<tempo `, AND `<reh ` — Not Just `<dir>` (`scripts/goal-expressive-directions-oracle.sh:506`, `spanIndex.ts:359`):**
   - *Empirical finding:* `check:engraver-mei-directions-and-hitmap` explicitly scans non-test `web/src/engraver/**/*.ts` for all three literals `"<dir "`, `"<tempo "`, and `"<reh "` (alongside `<dynam>` for all 13 `DynamicLevel` tokens). Meanwhile, Verovio WASM renders `<dir>`, `<tempo>`, and `<reh>` differently, and `<reh>` in MEI 5.0 has strict attribute rules (`staff`, `startid`, `place` vs. `<measure>` child ordering).
   - *Challenge:* Emitting `<dir>` for all 4 categories fails `check:engraver-mei-directions-and-hitmap`; emitting invalid MEI attributes on `<reh>` or `<tempo>` can cause Verovio to drop the element or emit empty bounding boxes in `gate1-multistaff-verovio.spec.ts` and future Epic 4 E2E checks (`<g class="dynam">`, `<g class="dir">`).
   - *Required Stage 2 Decision:* Freeze the exact MEI 5.0 markup for all 4 `DirectionCategory` values (`technique` → `<dir>`, `expression` → `<dir>` with italic styling, `tempo` → `<tempo>`, `rehearsal` → `<reh>`) including XML text escaping, `place` default rules (`below` for `expression`, `above` for `technique`/`tempo`/`rehearsal`), and Verovio WASM rendering verification.

2. **`ScoreDelta` `omitempty` Clearing Semantics for `directorNotes` (`pkg/core/score/delta.go:26-27`, `web/src/core-client/deltaCache.ts:98-106`):**
   - *Empirical finding:* Go `score.Delta` encodes `DirectorNotesChanged bool` (`json:"directorNotesChanged,omitempty"`) and `DirectorNotes []DirectorNote` (`json:"directorNotes,omitempty"`). When `RemoveDirectorNote` or `DeleteMeasure` removes the final note, Go sends `{"directorNotesChanged": true}` with `directorNotes` omitted (`undefined`). When a note/dynamic edit does not touch director notes, both fields are omitted.
   - *Challenge:* Using `delta.directorNotes ?? prev.directorNotes` fails to clear the last deleted director note; blindly setting `directorNotes: delta.directorNotes` wipes existing notes on every unrelated edit.
   - *Required Stage 2 Decision:* Freeze `ImmutableDeltaScoreCache.applyDelta` semantics: when `delta.directorNotesChanged` is `true`, set `directorNotes` to `delta.directorNotes` when non-empty (or omit/empty-array consistently with `ScoreDTO` JSON equality); when `!delta.directorNotesChanged`, preserve `prev.directorNotes` identically.

3. **File-Size Ratchets in `engraver/core` (`validate.ts < 420 LOC`) & `playback/core` (`stemExporter.ts <= 500 LOC`):**
   - *Empirical finding:* `architectureBoundary.test.ts:51-53` enforces `<= 500 LOC` on all `engraver/core/*.ts` and `< 420 LOC` specifically on `validate.ts` (currently **384 LOC**). `spanIndex.ts` is already **391 LOC**. In `playback/core/`, `purity.test.ts:47` enforces `<= 500 LOC` on all files, and `stemExporter.ts` is already **455 LOC**.
   - *Challenge:* Adding direction validation, MEI serialization, or inline timbre-override logic directly into `spanIndex.ts`, `validate.ts`, or `stemExporter.ts` risks tripping the LOC ratchets.
   - *Required Stage 2 Decision:* Keep `stemExporter.ts` minimal (a 1–3 line call to `this.plan.timbreProfileForEvent(ev)`) and decide whether `spanIndex.ts` can accommodate direction validation/serialization cleanly under 500 LOC or should delegate direction rules to a small pure helper in `web/src/engraver/core/`.

4. **Per-Event `timbrePresetId` Override Must NOT Mutate Part Base Timbre & Must Propagate to `HotSwapReconciler` (`validatedPlan.ts`, `policies.ts:244`, `hotSwap.ts:200`, `stemExporter.ts:368`):**
   - *Empirical finding:* `HotSwapReconciler.reconcile` (`hotSwap.ts:200`) currently computes `const nextSig = computeTimbreSignature(nextPlan.timbreForPart(voice.partId))` *outside* the `activeInNext.some(ev => ...)` loop. `LookaheadWindowPolicy` (`policies.ts:244`) and `StemExporter` (`stemExporter.ts:368`) likewise call `timbreForPart` / `timbreProfileForPart`.
   - *Challenge:* If a user inserts `pizz.` mid-piece while playback is running, `HotSwapReconciler` would treat the sustaining voice as having the same part timbre signature and fail to fade it out. Additionally, if `ValidatedPlaybackPlan` mutates `timbresByPart` for `pizz.`, subsequent `arco` notes or `partTimbreEntries()` would stay stuck on `pizzicato-strings`.
   - *Required Stage 2 Decision:* Freeze `ValidatedPlaybackPlan.timbreForEvent(ev)` / `timbreProfileForEvent(ev)` (deriving an immutable `TimbreProfileVO` from `BUILTIN_TIMBRE_PRESETS[ev.timbrePresetId]` when `ev.timbrePresetId` overrides the part's base `presetId`, cached per `(partId, timbrePresetId)` without mutating `timbresByPart`), update `LookaheadWindowPolicy` and `StemExporter` to call it, and move `computeTimbreSignature(nextPlan.timbreForEvent(ev))` inside `HotSwapReconciler`'s per-event match predicate.

5. **Validation Policy for `TimedEvent.timbrePresetId` & Unknown/Custom Preset IDs (`planValidation.ts`, `timbrePresets.ts`):**
   - *Empirical finding:* `TimbrePresetID = BuiltinTimbrePresetID | (string & {})`. Go `pkg/core/playback` emits `"pizzicato-strings"` on `pizz.` and omits `timbrePresetId` (or emits the part's base preset) on `arco`.
   - *Challenge:* Rejecting non-builtin strings in `planValidation.ts` could break future custom presets, whereas accepting empty/whitespace strings hides serialization bugs. And if an unknown `timbrePresetId` ever arrives, `timbreForEvent` needs a deterministic fallback.
   - *Required Stage 2 Decision:* Freeze `planValidation.ts` validation for `ev.timbrePresetId` (when `!== undefined`, require non-empty trimmed string) and `ValidatedPlaybackPlan.timbreProfileForEvent(ev)` resolution order: (a) if `!ev.timbrePresetId` or `ev.timbrePresetId === partBase?.presetId` → return `partBase`; (b) if `ev.timbrePresetId` is in `BUILTIN_TIMBRE_PRESETS` → build `TimbreProfileVO` from that builtin spec for `ev.partId`; (c) otherwise fall back safely to `partBase`.

6. **WASM Bridge Rebuild, `web/src/editor/` Typecheck Safety & Entry JS Budget (`check:wasm-build-contracts-and-budget`):**
   - *Empirical finding:* Widening `DynamicLevel` to 13 tokens and adding `DirectionSpanDTO` to `SpanDTO` touches types imported by `web/src/editor/domain/{selection2d.ts,actions.ts,staffArrangePolicy.ts,cursor.ts}`. Meanwhile `web/src/editor/domain/ports.ts` is locked at `15` interfaces and `web/dist/assets/index-*.js` must stay `<= 160 KB` raw / `<= 60 KB` gzipped.
   - *Challenge:* Any exhaustive switch on `DynamicLevel` or `SpanDTO` in `web/src/editor/` would fail `tsc`, and accidental eager imports into `main.ts` could blow the entry JS budget.
   - *Required Stage 2 Decision:* Verify zero breaking switches in `web/src/editor/` under `npm --prefix web run typecheck`, keep `web/src/editor/` untouched unless a compile-only exhaustiveness guard is strictly needed (never touching `ports.ts`), and add comprehensive Go unit tests in `cmd/jiwa-wasm/protocol_test.go` covering `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, and `CompilePlayback` `timbrePresetId`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Go WASM Bridge & Core Tests:** `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/...` and `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` (`gzip -9 < 2.5 MB`) pass.
2. **Gate 2 — Web Typecheck, Purity, Unit & Build Budgets:** `npm --prefix web run typecheck`, `npm --prefix web run test` (including `deltaCache.test.ts`, `meiSerializer.test.ts`, `gate1-multistaff-verovio.spec.ts`, `architectureBoundary.test.ts`, `playback/core/__tests__/purity.test.ts`, and `timbre.test.ts`), and `npm --prefix web run build` (`index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks) pass.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-expressive-directions-oracle.sh`):** Passes `check:wasm-build-contracts-and-budget`, `check:engraver-mei-directions-and-hitmap`, and `check:web-playback-midpiece-pizzicato` alongside all 5 existing checks (`8/11`, `BIZWF_ORACLE_METRIC = 72.73`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`web-contracts-engraver-and-midpiece-playback` — Vertical Epic 3):**
- `cmd/jiwa-wasm/protocol_test.go`: Go bridge tests for `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, `directorNotesChanged` delta round-trip, and `CompilePlayback` `timbrePresetId`.
- `web/src/contracts/{score.ts,commands.ts,ports.ts,playback.ts,index.ts}`: 13 `DynamicLevel` tokens, `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DirectorNoteDTO`, `ScoreDTO.directorNotes`, `ScoreDelta` director-note fields, 4 new `Command` variants, and `TimedEvent.timbrePresetId`.
- `web/src/core-client/deltaCache.ts` + `__tests__/deltaCache.test.ts`: Immutable delta application, clearing, and preservation of `directorNotes`.
- `web/src/engraver/core/{spanIndex.ts,validate.ts}` + `__tests__/{meiSerializer.test.ts,gate1-multistaff-verovio.spec.ts}`: Validation of all 13 dynamics and 4 direction categories, MEI 5.0 `<dynam>`/`<dir>`/`<tempo>`/`<reh>` serialization, and Verovio SVG/hit-map verification.
- `web/src/playback/core/{planValidation.ts,validatedPlan.ts,policies.ts,hotSwap.ts,stemExporter.ts}` + `web/src/playback/timbre.test.ts`: Per-event `TimedEvent.timbrePresetId` validation and resolution across live lookahead scheduling, hot-swap reconciliation, and offline WAV stem export without mutating part base timbre.

**Explicitly Out of Scope (Deferred to Vertical Epics 4–5):**
- Changes to `pkg/core/**` (already complete and verified in Epics 1–2).
- Arrange/Rehearse UI controls (`dyn-sfz`, `dyn-clear`, `tech-pizz`, `direction-editor-popover`, `director-note-editor`, `director-note-badge`, `director-notes-toggle-btn`) and `web/e2e/expressive-directions-and-director-notes.spec.ts` (Epic 4).
- Multi-staff / multi-part voice character editing (`timbre-part-chip`, `timbre-group-all`, `timbre-mixed-badge`, `BatchCommand` in `timbrePolicy.ts`) and `web/e2e/multi-part-timbre-edit.spec.ts` (Epic 5).
- Any edits to `web/src/editor/domain/ports.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `wasm-contracts-and-delta-cache` (`cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/{score.ts,commands.ts,ports.ts,playback.ts,index.ts}`, `web/src/core-client/deltaCache.ts`, `web/src/core-client/__tests__/deltaCache.test.ts`): Wire-exact TypeScript contracts, `ImmutableDeltaScoreCache` `directorNotes` handling, and WASM bridge dispatch/delta/playback tests.
2. `engraver-mei-directions` (`web/src/engraver/core/{spanIndex.ts,validate.ts}`, `web/src/engraver/__tests__/{meiSerializer.test.ts,gate1-multistaff-verovio.spec.ts}`): Expanded 13-dynamic and 4-category direction validation, MEI 5.0 `<dynam>`/`<dir>`/`<tempo>`/`<reh>` serialization, and Verovio SVG/hit-map verification within LOC and architecture-boundary ratchets.
3. `web-playback-midpiece-timbre` (`web/src/playback/core/{planValidation.ts,validatedPlan.ts,policies.ts,hotSwap.ts,stemExporter.ts}`, `web/src/playback/timbre.test.ts`): Per-event `TimedEvent.timbrePresetId` validation and non-mutating override resolution across `ValidatedPlaybackPlan`, `LookaheadWindowPolicy`, `HotSwapReconciler`, and `StemExporter` within `playback/core` purity and `<= 500 LOC` ratchets.

---

## Nominated Research Council Experts

`nominated_personas: [wasm-contracts-and-delta-architect, mei-verovio-engraving-specialist, web-audio-timbre-playback-architect]`

1. **`wasm-contracts-and-delta-architect`**: Freezes 1:1 Go-to-TypeScript wire parity for all 13 `DynamicLevel` tokens, `DirectionSpanDTO`, `DirectorNoteDTO`, `SetDynamic`/`UpsertDirection`/`UpsertDirectorNote`/`RemoveDirectorNote` commands, `ScoreDelta` `omitempty` clearing semantics in `ImmutableDeltaScoreCache`, `cmd/jiwa-wasm/protocol_test.go` coverage, WASM `< 2.5 MB` gzipped and entry JS `<= 160 KB` / `<= 60 KB` budgets, and the locked `15`-interface `web/src/editor/domain/ports.ts` gate.
2. **`mei-verovio-engraving-specialist`**: Freezes `SpanIndex` validation for 13 dynamics and 4 `DirectionCategory` values (`1..120` UTF-8 runes, `above|below` defaults), exact MEI 5.0 markup for `<dynam>`, `<dir>`, `<tempo>`, and `<reh>` compatible with Verovio WASM SVG rendering and hit-map coverage, and compliance with `architectureBoundary.test.ts` (`<= 500 LOC`, `validate.ts < 420 LOC`).
3. **`web-audio-timbre-playback-architect`**: Freezes `TimedEvent.timbrePresetId` validation in `planValidation.ts`, non-mutating per-event `timbreForEvent` / `timbreProfileForEvent` override resolution and caching in `ValidatedPlaybackPlan`, propagation across `LookaheadWindowPolicy`, `HotSwapReconciler` (per-event signature diffing), and `StemExporter`, and compliance with `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`).

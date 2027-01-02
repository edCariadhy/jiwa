# 02b. Epic PRD — `web-contracts-engraver-and-midpiece-playback`

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(headless WASM bridge, TypeScript contracts, delta cache, MEI/Verovio engraving core, and Web Audio playback core; Arrange/Rehearse UI and Playwright UI E2E wait for Epics 4–5)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `wasm-contracts-and-delta-cache`, `engraver-mei-directions`, and `web-playback-midpiece-timbre`  
> **Research Council Roster:** Product Manager, Software Architect, WASM Contracts & Delta Architect, MEI/Verovio Engraving Specialist, Web Audio Timbre Playback Architect

---

## In Three Sentences

Today the Go engine handles expanded dynamics, text directions, director notes, and plucked string switches, but the browser runtime still drops notes on deltas, skips directions during engraving, and ignores mid-piece timbre switches. This third vertical epic bridges Go to the headless web runtime by updating TypeScript contracts and delta caching, emitting Verovio-safe MEI markings, and resolving per-event timbres across live and offline playback. Locked editor ports and bundle budgets stay untouched while interactive UI controls wait for later epics.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Epic** | Vertical Epic 3 of `expressive-directions-and-director-notes` (5/11 to 8/11 checks, 72.73%) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false` |
| **Contracts & Delta** | 13 dynamics, 4 commands, `DirectorNoteDTO`, exact `omitempty` delta clearing |
| **MEI & Verovio** | `<dynam>`, `<dir>` italic `<rend>`, `<tempo>`, boxed `<reh>` via `tstamp` |
| **Web Playback** | Non-mutating `timbreProfileForEvent` across lookahead, hot-swap, and stem export |
| **Out of Scope** | `pkg/core/**`, `web/src/editor/**`, `web/e2e/**`, protected files |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epics 1 and 2 landed expanded dynamics, score text directions, director notes, expressive playback compilation, and lossless MusicXML round-tripping in pure Go, lifting the goal oracle to **5 of 11** checks (`45.45%`). Four headless web-runtime gaps now block the Arrange/Rehearse UI and multi-part voice character epics:

1. **Stale TypeScript contracts and lossy delta cache:** The web contracts only declare six dynamics, omit direction spans, director notes, and four new commands, and lack `timbrePresetId` on timed playback events. Meanwhile, `ImmutableDeltaScoreCache` drops `directorNotes` on every incremental delta.
2. **Unverified WASM bridge round-trip:** Although `cmd/jiwa-wasm/protocol.go` delegates to the updated Go core, `protocol_test.go` has no automated tests for the four new commands, delta clearing semantics, or compiled per-event timbre IDs.
3. **Missing MEI 5.0 direction validation and engraving:** `SpanIndex` neither validates the thirteen dynamics or direction spans nor serializes `<dir>`, `<tempo>`, or `<reh>` elements. Empirical testing against vendored Verovio 4.5.1 also exposed two rendering traps on `<reh>` and italic `<dir>` elements.
4. **Part-only timbre lookups in web playback:** Live lookahead scheduling, hot-swap voice reconciliation, and offline stem export all look up timbre strictly by `partId`. As a result, mid-piece plucked string overrides emitted by Go are silently ignored in the browser.

### Concrete Worked Example (String Quartet Bridge End-to-End)

1. **Dispatch expressive edits over WASM:** Arranger "Sari" opens a two-bar string quartet score and dispatches `SetDynamic` (`sfz`), `UpsertDirection` (`pizz.`, `dolce`, `rit.`, rehearsal mark `A`, and `arco`), and a bar-1 `UpsertDirectorNote`.
2. **Synchronize the browser score cache:** Go returns a compact delta with `spansChanged` and `directorNotesChanged`. `ImmutableDeltaScoreCache` updates `spans` and `directorNotes` cleanly, preserves notes on unrelated tempo edits, and omits `directorNotes` when the last note is removed.
3. **Serialize MEI 5.0 and render via Verovio:** The engraver validates all thirteen dynamics and four direction categories, then emits `<dynam>`, `<dir>`, `<tempo>`, and a timestamp-anchored `<reh>`. Verovio 4.5.1 renders every SVG group with zero warnings and keeps every event and measure-number bounding box intact.
4. **Schedule live and hot-swapped playback:** Go compiles bar 2 beats 1 and 2 with `timbrePresetId: "pizzicato-strings"` and omits the override on beat 3 (`arco`). `LookaheadWindowPolicy` dispatches plucked synthesis for beats 1 and 2, `HotSwapReconciler` fades out any sustaining bowed voice if `pizz.` is inserted mid-playback, and beat 3 returns to bowed strings.
5. **Export offline WAV stems:** `StemExporter` resolves each event through the same per-event helper, rendering plucked envelopes for beats 1 and 2 and bowed envelopes for beat 3 without mutating the part's base timbre.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 3 Value Delivered |
| :--- | :--- | :--- | :--- |
| **UI & Editor Engineer ("Nadia")** | Epics 4–5 Arrange/Rehearse | Wire popovers and badges safely to WASM | Type-exact contracts, lossless delta cache, clean MEI rendering |
| **Ensemble Arranger ("Sari")** | Browser rehearsal & export | See markings clearly and hear `pizz.`/`arco` switches | Validated Verovio engraving and live/offline mid-piece timbre playback |

### North-Star Measurable Exit Criteria

1. **WASM Bridge, Contracts & Delta Cache (`wasm-contracts-and-delta-cache`):** 1:1 Go-to-TypeScript wire parity, canonical `ImmutableDeltaScoreCache` `directorNotes` handling, comprehensive `cmd/jiwa-wasm/protocol_test.go` round-trip tests, WASM under 2.5 MB gzipped, locked `15` interfaces in `ports.ts`, and entry JS within budget.
2. **MEI 5.0 Engraving & Hit-Map (`engraver-mei-directions`):** Full validation of thirteen dynamics and four direction categories, Verovio 4.5.1 zero-warning `<dynam>`/`<dir>`/`<tempo>`/`<reh>` emission preserving `mNumBBox` and event hit-maps, and passing architecture-boundary ratchets.
3. **Web Playback Mid-Piece Timbre (`web-playback-midpiece-timbre`):** Validated `TimedEvent.timbrePresetId`, non-mutating per-event resolution across `ValidatedPlaybackPlan`, `LookaheadWindowPolicy`, `HotSwapReconciler`, and `StemExporter`, and passing purity ratchets.
4. **Frozen Oracle Gate:** `./scripts/goal-expressive-directions-oracle.sh` advances from **5/11** (`45.45%`) to **8/11** (`72.73%`), passing all three Epic 3 checks alongside all five Epic 1–2 checks.

---

## 2. Research Council Decisions (Resolving All 6 Challenges + Empirical Traps)

Every decision below was empirically verified against `pkg/core/score/**`, `pkg/core/playback/playback.go`, `cmd/jiwa-wasm/{protocol.go,protocol_test.go}`, `web/src/contracts/*.ts`, `web/src/core-client/deltaCache.ts`, `web/src/engraver/**`, vendored `verovio@4.5.1` WASM, `web/src/playback/**`, and `scripts/goal-expressive-directions-oracle.sh`.

### Decision 1 (Challenge #1 + Verovio 4.5.1 Empirical Traps): MEI 5.0 Engraving & Direction Validation

Empirically probing vendored `verovio@4.5.1` WASM surfaced **two critical rendering traps** that invalidate naive MEI emission:

- **Verovio Trap A (`<reh>` `startid` vs. `tstamp`):** Emitting `<reh>` with `startid="#..."` triggers a Verovio runtime warning (`time pointing element(s) could not be matched`) and **suppresses `<g class="mNum">`**, breaking both `runtimeWarnings === []` and `HitMapCoverageSpec.mNumBBox`. Emitting `<reh>` with no `tstamp` or `tstamp="0"` also suppresses `<g class="mNum">`, while supplying both `startid` and `tstamp` emits a duplicate-anchor warning.
  - **Frozen Solution:** Compute each event's 1-based MEI `tstamp` (`1 + (onset.num * beatType) / onset.den`, formatted cleanly and clamped to `"1"` for beat 0 or grace notes) in `MeiSerializer.serialize()` and pass it via an optional `tstamp?: string` field on `EventLocation` (defaulting to `"1"` for synthetic unit-test stubs). Emit `<reh>` strictly with `tstamp` and `<rend rend="box">` (never `startid`), which produces zero Verovio warnings, renders a boxed rehearsal mark, and preserves `<g class="mNum">` on all measures including pickups, endings, and whole-measure rests.
- **Verovio Trap B (`<dir fontstyle="italic">` ignored):** Verovio 4.5.1 ignores `fontstyle="italic"` on `<dir>` itself and renders upright text.
  - **Frozen Solution:** Wrap `expression` direction text in `<rend fontstyle="italic">...</rend>` inside `<dir>`, which renders true italic `<tspan font-style="italic">` with zero warnings.

#### Frozen MEI 5.0 Span Serialization Matrix

| Span Kind / Category | Default `place` | Frozen MEI 5.0 Element Markup |
| :--- | :--- | :--- |
| **`dynamic` (all 13 tokens)** | Verovio default | `<dynam xml:id="{id}" staff="{staffN}" startid="#{start}">{level}</dynam>` |
| **`direction` (`technique`)** | `above` | `<dir xml:id="{id}" staff="{staffN}" startid="#{start}" place="{place}">{text}</dir>` |
| **`direction` (`expression`)** | `below` | `<dir xml:id="{id}" staff="{staffN}" startid="#{start}" place="{place}"><rend fontstyle="italic">{text}</rend></dir>` |
| **`direction` (`tempo`)** | `above` | `<tempo xml:id="{id}" staff="{staffN}" startid="#{start}" place="{place}">{text}</tempo>` |
| **`direction` (`rehearsal`)** | `above` | `<reh xml:id="{id}" staff="{staffN}" tstamp="{tstamp}" place="{place}"><rend rend="box">{text}</rend></reh>` |

- **XML escaping & trimming:** Always trim `span.text` and escape `&`, `<`, `>`, `"`, and `'` in both attributes and text content.
- **Validation parity (`web/src/engraver/core/directions.ts`):** Create a small pure helper (~80–100 LOC) imported by `spanIndex.ts` (explicitly permitted by `architectureBoundary.test.ts`, which checks `coreFiles.length >= 19`). Enforce:
  - Exhaustive `span.kind` membership (`tie`, `slur`, `dynamic`, `hairpin`, `direction`).
  - All 13 canonical `DynamicLevel` tokens and duplicate-dynamic guard on `(staffId, startEventId)`.
  - Valid `HairpinDirection` (`cresc`, `dim`).
  - Valid `DirectionCategory` (`technique`, `expression`, `tempo`, `rehearsal`), optional `placement` (`above`, `below`), and trimmed rune length `1..120` measured via `Array.from(trimmed).length` (UTF-8 code points matching Go, never UTF-16 `.length`).
  - Cross-kind field hygiene rejecting stray `tiePitch`, `endEventId`, `level`, `direction`, `category`, `text`, or `placement` on incompatible span kinds.
  - Allow co-located directions on the same event and allow anchoring to notes, chords, rests, whole-measure rests, or grace notes.
- **Hit-map & `renderConfig.ts` preservation:** `<dynam>`, `<dir>`, `<tempo>`, and `<reh>` sit directly under `g.measure` (outside `g.layer`), so `SvgDomGeometryExtractor` never leaks them into `rendered.events`. Leave `renderConfig.ts` untouched to avoid churning the exact `toEqual` snapshot in `valueObjects.test.ts`.

### Decision 2 (Challenge #2 + Wire Parity Traps): TypeScript Contracts & `ImmutableDeltaScoreCache`

Maintain exact 1:1 JSON wire parity with Go `pkg/core/score` and `pkg/core/playback`:

- **Score DTOs (`web/src/contracts/score.ts`):** Widen `DynamicLevel` to all 13 tokens (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`). Export `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO` (with optional `placement?: DirectionPlacement`, added to `SpanDTO`), `DirectorNoteDTO` (`noteId`, `measureId`, optional `partId`, `text`), and optional `ScoreDTO.directorNotes?: readonly DirectorNoteDTO[]`. Re-export all new types from `web/src/contracts/index.ts`.
- **Commands (`web/src/contracts/commands.ts`):**
  - Add `SetDynamic` with **required nullable** `readonly level: DynamicLevel | null` — never optional `level?:`, because omitting `level` unmarshals as `nil` in Go and would accidentally clear an existing dynamic.
  - Add `UpsertDirection`, `UpsertDirectorNote`, and `RemoveDirectorNote` matching Go JSON tags verbatim.
  - Add the `kind: "direction"` variant to `AddSpanPayload`, matching Go `AddSpanCommand`.
- **Delta & Playback (`web/src/contracts/{ports.ts,playback.ts}`):**
  - Add optional `directorNotesChanged?: boolean` and `directorNotes?: readonly DirectorNoteDTO[]` to `ScoreDelta` (Go marks both `omitempty`, unlike `spansChanged`).
  - Add optional `readonly timbrePresetId?: TimbrePresetID` to `TimedEvent`.
- **Canonical `ImmutableDeltaScoreCache.applyDelta` rules (`web/src/core-client/deltaCache.ts`):**
  - When `delta.directorNotesChanged === true` and `delta.directorNotes` has at least one element: set `directorNotes: delta.directorNotes`.
  - When `delta.directorNotesChanged === true` and `delta.directorNotes` is undefined or empty: **omit** the `directorNotes` property on `nextScore` (`"directorNotes" in nextScore === false`) to match Go's `omitempty` `Score` JSON verbatim.
  - When `!delta.directorNotesChanged`: preserve `prev.directorNotes` verbatim (absent stays absent; present retains exact referential equality without mutating `prev`).

### Decision 3 (Challenge #3): Pure Module Budgets & Architecture Ratchets

Both purity suites measure file length via `src.split("\n").length` (trailing newline adds 1 over `wc -l`):

- **`web/src/engraver/core/**`:** Extracting `directions.ts` (~90 LOC) leaves `validate.ts` with **zero edits** (385 lines, 34 below the `< 420` ceiling), keeps `spanIndex.ts` around ~415 lines (`<= 500`), and keeps `meiSerializer.ts` around ~457 lines (`<= 500`). Zero DOM tokens, adapter imports, sibling imports, or `TODO`/`FIXME` markers.
- **`web/src/playback/core/**`:** `planValidation.ts` grows to ~251 lines, `validatedPlan.ts` to ~308 lines, `policies.ts` to ~296 lines, `hotSwap.ts` stays ~231 lines, and `stemExporter.ts` stays at **456 lines** (net 0 LOC growth, 44 below the `<= 500` ceiling). Avoid all 17 forbidden purity tokens (including local variable names like `window` or `performance`).

### Decision 4 (Challenge #4 + Live Adapter Verification): Non-Mutating Per-Event Timbre Resolution

Audit of every file in `web/src/playback/**` confirmed that **all live voice adapters** (`synthFallbackVoice`, `hybridVoiceRenderer`, `studioSampleVoice`, `auditionVoice`, and `webAudioPlayer`) already consume per-event `cmd.timbre` from `ScheduledNoteCommand`. Only **three non-test call sites** still look up timbre by `partId`:

1. **`ValidatedPlaybackPlan` (`web/src/playback/core/validatedPlan.ts`):** Add a private lazy `eventTimbreCache` (`Map<string, TimbreProfileVO>`) keyed by `${ev.partId}\0${overrideId}` and expose `timbreProfileForEvent(ev)` and `timbreForEvent(ev)` accepting `Pick<TimedEvent, "partId" | "timbrePresetId">`. Never mutate `timbresByPart`, `timbreForPart()`, or `partTimbreEntries()`.
2. **`LookaheadWindowPolicy` (`web/src/playback/core/policies.ts:244`):** Resolve `const timbreProfile = plan.timbreProfileForEvent(ev)`, passing `timbreProfile?.toDTO()` to `ScheduledNoteCommand.timbre` and `timbreProfile?.signature()` to `ScheduledVoiceRecord.timbreSignature`.
3. **`HotSwapReconciler` (`web/src/playback/core/hotSwap.ts:200`):** Remove the hoisted `nextPlan.timbreForPart(voice.partId)` check outside `activeInNext.some(...)` and evaluate `nextPlan.timbreProfileForEvent(ev)?.signature() === voice.timbreSignature` **inside** the per-event match predicate. This handles mid-piece `pizz.` hot-swap fades and independent multi-staff `pizz.`/`arco` states cleanly.
4. **`StemExporter` (`web/src/playback/core/stemExporter.ts:368`):** Update `resolveVoiceParams` to accept `ev: TimedEvent` and call `this.plan.timbreProfileForEvent(ev)` with net-zero line growth.

### Decision 5 (Challenge #5 + Prototype-Key & Reverse-Switch Safety): `timbrePresetId` Validation & Fallback

- **Validation (`web/src/playback/core/planValidation.ts`):** Inside `validateEvents`, when `ev.timbrePresetId !== undefined`, require `typeof ev.timbrePresetId === "string" && ev.timbrePresetId.trim().length > 0`; otherwise throw `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`. This accepts omitted fields, all 14 built-in IDs, and forward-compatible custom IDs while rejecting empty/whitespace strings and non-strings.
- **Resolution precedence (`ValidatedPlaybackPlan.timbreProfileForEvent`):**
  1. If `!ev.timbrePresetId` or `ev.timbrePresetId === partBase?.dto.presetId` -> return `partBase` (preserving custom part shaping and reverting cleanly on `arco`).
  2. Check `Object.prototype.hasOwnProperty.call(BUILTIN_TIMBRE_PRESETS, overrideId)` (rejecting prototype keys like `"constructor"` or `"toString"`). When matched, synthesize and cache an immutable `TimbreProfileVO` from `BUILTIN_TIMBRE_PRESETS[overrideId]` for `ev.partId` — handling both `bowed-strings` to `pizzicato-strings`, the reverse `pizzicato-strings` base to `bowed-strings` on `arco`, and legacy plans without `partTimbres`.
  3. Otherwise fall back deterministically to `partBase`.

### Decision 6 (Challenge #6 + WASM Bridge & Editor Safety): Zero Go Production Churn & Locked Gates

- **WASM bridge (`cmd/jiwa-wasm/`):** Confirmed `protocol.go` already supports all four commands, `directorNotesChanged` deltas, and `TimedEvent.timbrePresetId` with **zero production changes needed**. Add thorough Go unit tests in `cmd/jiwa-wasm/protocol_test.go` covering `SetDynamic` (insert, in-place replace, explicit `null` clear, invalid rejection), `UpsertDirection` & `AddSpan` (`direction`), `UpsertDirectorNote` & `RemoveDirectorNote` (bar-wide, part-scoped promotion, last-note `omitempty` raw JSON omission, unrelated-edit omission, `>16`-bar `DeleteMeasure` pruning), undo/redo (noting span/director-note undo returns empty `affectedMeasureIds` while setting `spansChanged`/`directorNotesChanged`), and `CompilePlayback` `timbrePresetId` serialization (both `bowed -> pizz -> arco` and `pizz base -> arco`).
- **Editor zero-breakage & locked ISP gate:** Verified widening `DynamicLevel`, `SpanDTO`, `AddSpanPayload`, `Command`, and `TimedEvent` causes **zero TypeScript errors** across `web/src/editor/**`. Keep `web/src/editor/**` completely untouched so `web/src/editor/domain/ports.ts` remains locked at `15` `export interface` blocks.
- **Asset budgets & gitignore:** `web/public/jiwa-core.wasm` is gitignored (`.gitignore:7`), so rebuilding it during verification never violates Charter Allowed Paths. Keep gzipped WASM under 2.5 MB and `web/dist/assets/index-*.js` at `<= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` chunks).

---

## 3. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `wasm-contracts-and-delta-cache` | Mirror all 13 dynamics, direction spans, director notes, 4 commands, and `timbrePresetId` in TS contracts |
| **US-2** | **P0** | `wasm-contracts-and-delta-cache` | Apply, preserve, and clear `directorNotes` immutably in `ImmutableDeltaScoreCache` and test WASM bridge |
| **US-3** | **P0** | `engraver-mei-directions` | Validate 13 dynamics and 4 direction categories and serialize Verovio-safe MEI `<dynam>`, `<dir>`, `<tempo>`, `<reh>` |
| **US-4** | **P0** | `web-playback-midpiece-timbre` | Validate and resolve per-event `timbrePresetId` overrides across live scheduling, hot-swap, and stem export |
| **US-5** | **P0** | All 3 domains | Pass purity, architecture-boundary, build-budget, locked-port, and frozen goal oracle gates (`8/11`) |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass/fail and defines the black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Wire-Exact TypeScript Score & Playback Contracts):** `web/src/contracts/score.ts` exports all 13 `DynamicLevel` tokens, `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO` (in `SpanDTO`), `DirectorNoteDTO`, and optional `ScoreDTO.directorNotes`. `web/src/contracts/playback.ts` adds `readonly timbrePresetId?: TimbrePresetID` to `TimedEvent`. `web/src/contracts/ports.ts` adds optional `directorNotesChanged` and `directorNotes` to `ScoreDelta`. `web/src/contracts/index.ts` re-exports all new types.
- **AC-2 (US-1 — Wire-Exact TypeScript Commands):** `web/src/contracts/commands.ts` exports `SetDynamic` (with required nullable `level: DynamicLevel | null`), `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, and the `direction` variant on `AddSpanPayload`, matching Go JSON tags 1:1 with zero `tsc` errors across `web/src/**`.
- **AC-3 (US-2 — `ImmutableDeltaScoreCache` `directorNotes` Semantics):** `web/src/core-client/__tests__/deltaCache.test.ts` proves: (a) `directorNotesChanged: true` with notes updates `directorNotes` immutably; (b) `directorNotesChanged: true` with undefined or empty `directorNotes` omits the `directorNotes` key from the resulting `ScoreDTO`; (c) `!directorNotesChanged` preserves `prev.directorNotes` by reference (and keeps absent notes absent) without mutating `prev`.
- **AC-4 (US-2 — WASM Bridge Protocol Coverage):** `go test -race -count=1 ./cmd/jiwa-wasm/...` verifies `SetDynamic` (insert, replace, `null` clear, invalid reject), `UpsertDirection`, `AddSpan` (`direction`), `UpsertDirectorNote`, `RemoveDirectorNote` (raw JSON `omitempty` clearing and unrelated-edit omission), `>16`-bar `DeleteMeasure` note pruning, undo/redo round-trips, and `CompilePlayback` `timbrePresetId` emission (`bowed -> pizz -> arco` and `pizz base -> arco`).
- **AC-5 (US-3 — Engraver Validation for 13 Dynamics & Directions):** `SpanIndex.fromScore` and `web/src/engraver/core/directions.ts` accept all 13 `DynamicLevel` tokens and valid `DirectionSpanDTO` spans (co-located, anchored to note/chord/rest/mRest/grace), and reject unknown span kinds, invalid dynamic levels, duplicate dynamics on `(staffId, startEventId)`, invalid categories/placements, blank or `> 120` UTF-8 rune texts (tested with multi-byte/astral code points), and stray cross-kind fields with `EngraverError("ErrInvalidScoreInput")`.
- **AC-6 (US-3 — MEI 5.0 Serialization & XML Escaping):** `MeiSerializer` emits `<dynam>` for all 13 dynamics, `<dir>` for `technique` (default `above`), `<dir>` wrapping `<rend fontstyle="italic">` for `expression` (default `below`), `<tempo>` for `tempo` (default `above`), and `<reh>` with 1-based `tstamp` (no `startid`) wrapping `<rend rend="box">` for `rehearsal` (default `above`), trimming and XML-escaping `&`, `<`, `>`, `"`, `'` cleanly across single- and multi-staff scores.
- **AC-7 (US-3 — Verovio 4.5.1 SVG Rendering & Hit-Map Preservation):** `web/src/engraver/__tests__/meiSerializer.test.ts` and `gate1-multistaff-verovio.spec.ts` verify all 13 dynamics and 4 direction categories render in real Verovio WASM with zero runtime warnings/errors, positive SVG bounding boxes for `g.dynam`, `g.dir`, `g.tempo`, and `g.reh`, intact `MeasureHitBox.mNumBBox`, and zero hit-map regressions on `rendered.events`.
- **AC-8 (US-4 — `TimedEvent.timbrePresetId` Validation):** `planValidation.ts` accepts omitted `timbrePresetId`, built-in preset IDs, and custom non-empty strings, while rejecting `""`, whitespace-only strings, `null`, and non-strings with `PlaybackDomainError("ErrInvalidPlaybackPlan")`.
- **AC-9 (US-4 — Non-Mutating `ValidatedPlaybackPlan` Event Timbre Resolution):** `timbreProfileForEvent(ev)` and `timbreForEvent(ev)` resolve built-in overrides (`pizzicato-strings` on `bowed-strings` and `bowed-strings` on `pizzicato-strings`) into cached immutable `TimbreProfileVO` instances, return `partBase` when omitted or matching `partBase.presetId` (preserving custom part shaping), fall back to `partBase` for unknown or prototype keys (`"constructor"`, `"toString"`), and never mutate `timbresByPart`, `timbreForPart()`, or `partTimbreEntries()`.
- **AC-10 (US-4 — Propagation Across Lookahead, Hot-Swap & Stem Export):** `web/src/playback/timbre.test.ts` proves: (a) `LookaheadWindowPolicy` emits `pizzicato-strings` on `ScheduledNoteCommand.timbre` and `timbreSignature` for `pizz.` events and reverts to `bowed-strings` on `arco`; (b) `HotSwapReconciler` fades out a sustaining bowed voice when `nextPlan` adds `pizzicato-strings` while keeping unchanged `pizz.` voices active; (c) `StemExporter` renders distinct plucked vs. bowed ADSR/recipe parameters and distinct WAV output bytes without mutating part base timbre.
- **AC-11 (US-5 — Purity, Architecture Boundary, Locked Ports & Budgets):** `architectureBoundary.test.ts` (`<= 500 LOC`, `validate.ts < 420 LOC`, zero edits to `validate.ts` and `renderConfig.ts`), `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`, zero forbidden tokens), `web/src/editor/domain/ports.ts` (`15` `export interface` blocks, zero edits to `web/src/editor/**`), WASM build (`< 2.5 MB` gzipped), and Vite build (`index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks) all pass.
- **AC-12 (US-5 — Full Verification & Frozen Goal Oracle Gate):** `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, and `./scripts/goal-expressive-directions-oracle.sh` pass `check:wasm-build-contracts-and-budget`, `check:engraver-mei-directions-and-hitmap`, and `check:web-playback-midpiece-pizzicato` alongside all 5 existing checks (**8/11**, `BIZWF_ORACLE_METRIC = 72.73`), with zero edits to forbidden or protected paths.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`wasm-contracts-and-delta-cache`** | `cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/{score.ts,commands.ts,ports.ts,playback.ts,index.ts}`, `web/src/core-client/{deltaCache.ts,__tests__/deltaCache.test.ts}` | Wire-exact TS contracts, `ImmutableDeltaScoreCache` `directorNotes` semantics, WASM bridge round-trip tests |
| **`engraver-mei-directions`** | `web/src/engraver/core/{directions.ts,spanIndex.ts,meiSerializer.ts}`, `web/src/engraver/__tests__/{meiSerializer.test.ts,gate1-multistaff-verovio.spec.ts}` | 13-dynamic & 4-category validation, Verovio-safe MEI `<dynam>`/`<dir>`/`<tempo>`/`<reh>` (`tstamp`), Verovio SVG/hit-map tests |
| **`web-playback-midpiece-timbre`** | `web/src/playback/core/{planValidation.ts,validatedPlan.ts,policies.ts,hotSwap.ts,stemExporter.ts}`, `web/src/playback/timbre.test.ts` | Per-event `timbrePresetId` validation and non-mutating resolution across lookahead, hot-swap, and stem export |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | `goal-expressive-directions-oracle.sh` | `8/11` (`72.73%`) | Zero regression on Checks 1–5 |
| **WASM Size** | `jiwa-core.wasm` gzip-9 | `< 2.5 MB` | `<= 2,621,440` bytes |
| **Entry JS Bundle** | `web/dist/assets/index-*.js` | `<= 160 KB` raw, `<= 60 KB` gz | `>= 4` split chunks |
| **Engraver Purity** | `architectureBoundary.test.ts` | `<= 500` LOC (`validate.ts < 420`) | Zero DOM/adapter/sibling imports |
| **Playback Purity** | `playback/core/__tests__/purity.test.ts` | `<= 500` LOC per file | Zero forbidden browser/DOM tokens |
| **ISP Gate** | `web/src/editor/domain/ports.ts` | Exactly `15` interfaces | Zero edits to `web/src/editor/**` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Continue delegating staff engraving to vendored `verovio@4.5.1` WASM behind the `Engraver` port and keep all core modules zero-dependency (`pkg/core` stdlib-only, `web/src/engraver/core` and `web/src/playback/core` pure TypeScript). Add zero new npm or Go dependencies (`go.mod`, `go.sum`, and `package.json` stay untouched).
- **Stateless & Reproducible (12-Factor):** Delta application, MEI serialization, and per-event timbre resolution remain pure, deterministic functions of their inputs with zero network calls, ambient clock reads, or cross-score mutable globals.

### Explicit Out-of-Scope & Protected Path Guardrails

- **Deferred to Vertical Epics 4–5:** Changes to `pkg/core/**` (completed in Epics 1–2), Arrange/Rehearse inline popovers and Director Note UI (`web/src/editor/**`, `web/e2e/expressive-directions-and-director-notes.spec.ts`), and multi-part voice character editing (`timbrePanelView.ts`, `timbrePolicy.ts`, `web/e2e/multi-part-timbre-edit.spec.ts`).
- **Forbidden / Protected Paths (Never Modify):** `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`web-contracts-engraver-and-midpiece-playback`)

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3 of 5)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [wasm-contracts-and-delta-cache, engraver-mei-directions, web-playback-midpiece-timbre]`  
> **Execution Waves:** `domain_waves: [wasm-contracts-and-delta-cache:1, engraver-mei-directions:2, web-playback-midpiece-timbre:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

Today the Go core already understands expanded dynamics, text directions, director notes, and plucked string switches, yet the browser runtime drops notes on deltas, skips directions during engraving, and ignores mid-piece timbre switches. This architecture ships three bounded domains across two execution waves: wire-exact TypeScript contracts and delta caching merge first, unlocking parallel engraving and playback domains. Locked editor ports, pure core file ceilings, and bundle budgets stay intact while interactive Arrange and Rehearse controls wait for later epics.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains** | Three disjoint domains across two ordered execution waves |
| **Wave 1 Foundation** | Contracts, lossless delta cache, and WASM bridge tests merge first |
| **Wave 2 Parallelism** | MEI direction engraving and mid-piece timbre playback run concurrently |
| **Ontology Delta** | Zero edits to `docs/ontology.cue` (`225` checked files, `0` diagnostics) |
| **Verovio 4.5.1 Fixes** | Timestamp-anchored boxed rehearsal marks and italic `<rend>` text |
| **Goal Oracle Exit** | Lift oracle from `5/11` (`45.45%`) to `8/11` (`72.73%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow ensemble arranger Sari as she prepares a two-bar string quartet excerpt and exports rehearsal stems:

1. **Dispatch expressive edits over WASM:** Sari dispatches `SetDynamic` (`sfz`), `UpsertDirection` (`pizz.`, `dolce`, `rit.`, rehearsal mark `A`, and `arco`), and a bar-1 `UpsertDirectorNote`. The existing Go bridge handles all four commands with zero production changes.
2. **Synchronize the browser score cache:** Go emits a compact delta carrying `spansChanged` and `directorNotesChanged`. `ImmutableDeltaScoreCache` replaces notes on change, omits the key when the final note is deleted, and preserves existing references on unrelated edits.
3. **Serialize Verovio-safe MEI 5.0:** The engraver validates all thirteen dynamics and four direction categories using UTF-8 code-point counts. It emits `<dynam>`, upright or italic `<dir>`, `<tempo>`, and timestamp-anchored boxed `<reh>` with zero Verovio warnings and intact measure numbers.
4. **Play mid-piece switches live:** Go marks bar-2 beats `1` and `2` with `pizzicato-strings` and leaves beat `3` unset for `arco`. `LookaheadWindowPolicy` schedules plucked voices while `HotSwapReconciler` fades sustaining bowed voices cleanly when `pizz.` is inserted mid-playback.
5. **Export offline WAV stems:** `StemExporter` resolves each event through the same per-event helper, rendering plucked and bowed synthesis in one pass without mutating the part's base timbre.

### Non-Negotiable Architectural Invariants

- **Strict 1:1 wire parity:** Every TypeScript DTO, command variant, `omitempty` delta flag, and token union must match Go `pkg/core` JSON tags verbatim.
- **Frozen upstream and editor layers:** Never modify `pkg/core/**`, `web/src/editor/**` (`ports.ts` stays at `15` interfaces), `web/e2e/**`, `docs/ontology.cue`, or goal oracle scripts.
- **Strict ontology import firewall:** `web_core_client`, `web_engraver`, and `web_playback` may import only from `web_contracts` and sibling files within their own domain.
- **Pure core LOC and token ratchets:** Every file in `web/src/engraver/core/**` and `web/src/playback/core/**` stays at `<= 500` LOC with zero forbidden browser or sibling tokens; `validate.ts` (`< 420` LOC) and `renderConfig.ts` stay untouched.
- **Non-mutating per-event timbre overrides:** Resolving `TimedEvent.timbrePresetId` must never mutate `timbresByPart`, `timbreForPart()`, or `partTimbreEntries()`.
- **Bundle and WASM budgets:** Compiled `jiwa-core.wasm` stays under `2.5 MB` gzipped, and `web/dist/assets/index-*.js` stays `<= 160 KB` raw and `<= 60 KB` gzipped across `>= 4` split chunks.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 3, `jiwa` bridges the already-merged pure Go expressive core to the headless browser runtime across contracts, delta caching, delegated Verovio engraving, and live/offline Web Audio playback.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Sari (Ensemble Arranger)** | End User | Authors expanded dynamics, directions, and notes; hears `pizz.`/`arco` switches |
| **Nadia (UI Engineer)** | Epics 4–5 Consumer | Builds Arrange and Rehearse views against frozen TS contracts and ports |
| **Go Core (`pkg/core`)** | Frozen Upstream | Produces canonical JSON commands, deltas, and per-event playback plans |
| **Verovio 4.5.1 WASM** | External Engraver | Renders MEI 5.0 spans to SVG with zero warnings and valid hit-maps |
| **Browser Runtime** | Web Platform | Executes `jiwa-core.wasm`, Vite bundles, live Web Audio, and WAV export |
| **CI & Goal Oracle** | Verification Gate | Certifies Go tests, Vitest purity, budgets, ontology, and `8/11` oracle |

---

## 3. C4 Level 2 — Containers, Bounded Domains & Execution Waves

This epic executes across **three bounded domains in two ordered waves** (`domains: [wasm-contracts-and-delta-cache, engraver-mei-directions, web-playback-midpiece-timbre]`, `domain_waves: [wasm-contracts-and-delta-cache:1, engraver-mei-directions:2, web-playback-midpiece-timbre:2]`). Wave 1 merges shared TypeScript contracts, delta caching, and WASM protocol tests onto `main`, unlocking parallel Wave 2 execution for engraving and playback with zero file overlap.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission (`state_diagram_needed: false`):** Delta splicing, MEI serialization, and per-event timbre lookup are pure, deterministic data transformations with no shared multi-domain async lifecycle or approval state machine, so `04a-state-handoff.excalidraw` is intentionally omitted.

### Why Two Ordered Execution Waves

- **Compile-time contract dependency:** Both `engraver-mei-directions` (reading 13 `DynamicLevel` tokens and `DirectionSpanDTO`) and `web-playback-midpiece-timbre` (reading `TimedEvent.timbrePresetId`) depend on Wave 1 merging `web/src/contracts/*.ts` onto `main`.
- **Zero Wave 2 coupling:** Per `docs/ontology.cue`, `web_engraver` and `web_playback` share zero imports and zero write paths, enabling parallel Stage 5/6 worktrees without merge conflicts.
- **Independent verification at every wave:** Wave 1 passes `go test`, `typecheck`, `deltaCache.test.ts`, and WASM/Vite build checks independently before Wave 2 fans out.

### Bounded Domain Ownership Matrix

| Wave & Domain | Exclusive Write Paths | Primary Deliverable |
| :--- | :--- | :--- |
| **W1: `wasm-contracts-and-delta-cache`** | `cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/{score,commands,ports,playback,index}.ts`, `web/src/core-client/{deltaCache.ts,__tests__/deltaCache.test.ts}` | Wire-exact contracts, `omitempty` delta cache, WASM protocol tests |
| **W2: `engraver-mei-directions`** | `web/src/engraver/core/{directions.ts,spanIndex.ts,meiSerializer.ts}`, `web/src/engraver/__tests__/{meiSerializer.test.ts,gate1-multistaff-verovio.spec.ts}` | 13-dynamic & direction validation, Verovio-safe MEI `<dynam>`/`<dir>`/`<tempo>`/`<reh>` |
| **W2: `web-playback-midpiece-timbre`** | `web/src/playback/core/{planValidation.ts,validatedPlan.ts,policies.ts,hotSwap.ts,stemExporter.ts}`, `web/src/playback/timbre.test.ts` | Per-event `timbrePresetId` validation and non-mutating playback resolution |

**Read-Only References:** `pkg/core/score/{direction,director_note,command_direction,delta}.go`, `pkg/core/playback/playback.go`, `cmd/jiwa-wasm/protocol.go`, `web/src/engraver/core/{validate,renderConfig,hitMapCoverageSpec}.ts`, `web/src/playback/core/timbrePresets.ts`, and `web/src/playback/adapters/**`.

**Must Never Touch:** `pkg/core/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes `bizwf ontology check --json` cleanly (`225` checked files, `0` diagnostics). Every new or modified TypeScript module stays strictly inside its declared domain boundary.

| Ontology Domain | Declared `allowed_imports` | Epic 3 Compliance |
| :--- | :--- | :--- |
| **`web_contracts`** | `[]` | Widens pure DTO, command, delta, and playback types only |
| **`web_core_client`** | `["web_contracts"]` | Updates `ImmutableDeltaScoreCache` with zero sibling imports |
| **`web_engraver`** | `["web_contracts"]` | Adds `core/directions.ts`, updates `spanIndex.ts` and `meiSerializer.ts` |
| **`web_playback`** | `["web_contracts"]` | Updates pure `playback/core` modules with zero adapter edits |
| **`web_editor` & `pkg/core/*`** | Existing boundaries | Completely untouched in Epic 3 |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`):** Direction validation, MEI serialization, delta splicing, and per-event timbre resolution remain pure deterministic functions with zero DOM, Verovio, Web Audio, or network calls.
- **Cognitive complexity & file ceilings (`COMPLEXITY_OVERLOAD`):** Extracting `web/src/engraver/core/directions.ts` (~90 LOC) keeps `validate.ts` untouched (384 lines, `< 420`), `spanIndex.ts` near ~415 lines (`<= 500`), and `meiSerializer.ts` near ~457 lines (`<= 500`). Keeping `stemExporter.ts` at net-zero line growth preserves 455 lines (`<= 500`).
- **Narrow ports & zero bloat (`FAT_INTERFACE`):** Zero new methods are added to `EngraverPort`, `MeiSerializerPort`, `ScoreCorePort`, `PlaybackPort`, or `web/src/editor/domain/ports.ts` (locked at `15` interfaces).
- **Parse-don't-validate (`LEAKY_BOUNDARY`):** `SpanIndex.fromScore` validates all dynamics and directions once before serialization, and `ValidatedPlaybackPlan.fromDTO` validates `timbrePresetId` once before scheduling or stem export.

---

## 5. Frozen Cross-Domain Contracts

### 5.1 Wave 1 — `wasm-contracts-and-delta-cache`

#### A. Score, Command, Delta & Playback Contracts (`web/src/contracts/`)

Mirror Go JSON wire tags from `pkg/core/score` and `pkg/core/playback` with zero drift:

```ts
// web/src/contracts/score.ts
export type DynamicLevel =
  | "ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff"
  | "sfz" | "sf" | "fz" | "fp" | "sfp";

export type DirectionCategory = "technique" | "expression" | "tempo" | "rehearsal";
export type DirectionPlacement = "above" | "below";

export interface DirectionSpanDTO {
  readonly spanId: string;
  readonly kind: "direction";
  readonly staffId: string;
  readonly startEventId: string;
  readonly category: DirectionCategory;
  readonly text: string;
  readonly placement?: DirectionPlacement;
}

export interface DirectorNoteDTO {
  readonly noteId: string;
  readonly measureId: string;
  readonly partId?: string;
  readonly text: string;
}
```

- **Score union and root field (`score.ts`):** Add `DirectionSpanDTO` to `SpanDTO` and add `readonly directorNotes?: readonly DirectorNoteDTO[]` to `ScoreDTO`.
- **Commands (`commands.ts`):** Add the `kind: "direction"` variant to `AddSpanPayload` and add four `Command` variants matching Go `command_direction.go`:
  - `SetDynamic`: `{ readonly type: "SetDynamic"; readonly staffId: string; readonly startEventId: string; readonly level: DynamicLevel | null }` — `level` MUST be required nullable (never optional), because omitting `level` unmarshals as `nil` in Go and clears existing dynamics.
  - `UpsertDirection`: `{ readonly type: "UpsertDirection"; readonly spanId?: string; readonly staffId: string; readonly startEventId: string; readonly category: DirectionCategory; readonly text: string; readonly placement?: DirectionPlacement }`.
  - `UpsertDirectorNote`: `{ readonly type: "UpsertDirectorNote"; readonly noteId?: string; readonly measureId: string; readonly partId?: string; readonly text: string }`.
  - `RemoveDirectorNote`: `{ readonly type: "RemoveDirectorNote"; readonly noteId: string }`.
- **Delta & Playback (`ports.ts`, `playback.ts`, `index.ts`):** Add `readonly directorNotesChanged?: boolean` and `readonly directorNotes?: readonly DirectorNoteDTO[]` to `ScoreDelta`, add `readonly timbrePresetId?: TimbrePresetID` to `TimedEvent`, and re-export all new types from `web/src/contracts/index.ts`.

#### B. Canonical `omitempty` Delta Splicing (`web/src/core-client/deltaCache.ts`)

| Incoming Delta Condition | Resulting `nextScore.directorNotes` Contract |
| :--- | :--- |
| **`delta.directorNotesChanged === true`, non-empty array** | Set `directorNotes: delta.directorNotes` immutably |
| **`delta.directorNotesChanged === true`, undefined or `[]`** | Omit property (`"directorNotes" in nextScore === false`) |
| **`!delta.directorNotesChanged`, `prev.directorNotes` set** | Preserve exact `prev.directorNotes` reference |
| **`!delta.directorNotesChanged`, `prev.directorNotes` absent** | Keep property omitted (`"directorNotes" in nextScore === false`) |

- **Zero Go production churn (`cmd/jiwa-wasm/protocol.go`):** `BridgeHandler` already delegates all four commands, emits `directorNotesChanged` deltas, and serializes `TimedEvent.timbrePresetId`. Add round-trip coverage in `cmd/jiwa-wasm/protocol_test.go` for all four commands, raw JSON `omitempty` clearing, unrelated-edit omission, `>16`-bar `DeleteMeasure` note pruning, undo/redo, and `CompilePlayback` timbre switches (`bowed -> pizz -> arco` and `pizz base -> arco`).

---

### 5.2 Wave 2A — `engraver-mei-directions`

#### A. Pure Direction Validation & MEI Helpers (`web/src/engraver/core/directions.ts`)

Create a focused pure helper (~80–100 LOC) imported by `spanIndex.ts` (explicitly allowed by `architectureBoundary.test.ts` which asserts `coreFiles.length >= 19`):

- **Canonical membership:** Validate all 13 `DynamicLevel` tokens, all 4 `DirectionCategory` values, `HairpinDirection` (`cresc`, `dim`), and optional `DirectionPlacement` (`above`, `below`).
- **UTF-8 rune bounds:** Trim `span.text` and enforce `1 <= Array.from(trimmed).length <= 120` (matching Go `utf8.RuneCountInString`, never UTF-16 `.length`).
- **Cross-kind hygiene & duplicates:** Reject stray `tiePitch`, `endEventId`, `level`, `direction`, `category`, `text`, or `placement` fields on incompatible span kinds, and reject duplicate dynamics on `(staffId, startEventId)` with `EngraverError("ErrInvalidScoreInput")`. Allow co-located directions on any event kind (note, chord, rest, whole-measure rest, or grace note).

#### B. Verovio 4.5.1-Safe MEI 5.0 Markup (`spanIndex.ts` & `meiSerializer.ts`)

Empirically verified against vendored `verovio@4.5.1` WASM to avoid both `<reh startid>` measure-number suppression and ignored `<dir fontstyle="italic">` attributes:

| Span Kind / Category | Default `place` | Canonical MEI 5.0 Element |
| :--- | :--- | :--- |
| **`dynamic` (13 tokens)** | Verovio default | `<dynam xml:id="{id}" staff="{n}" startid="#{start}">{level}</dynam>` |
| **`direction` (`technique`)** | `above` | `<dir xml:id="{id}" staff="{n}" startid="#{start}" place="{place}">{text}</dir>` |
| **`direction` (`expression`)** | `below` | `<dir xml:id="{id}" staff="{n}" startid="#{start}" place="{place}"><rend fontstyle="italic">{text}</rend></dir>` |
| **`direction` (`tempo`)** | `above` | `<tempo xml:id="{id}" staff="{n}" startid="#{start}" place="{place}">{text}</tempo>` |
| **`direction` (`rehearsal`)** | `above` | `<reh xml:id="{id}" staff="{n}" tstamp="{tstamp}" place="{place}"><rend rend="box">{text}</rend></reh>` |

- **1-based MEI `tstamp` computation (`meiSerializer.ts`):** Extend `EventLocation` with optional `readonly tstamp?: string` (defaulting to `"1"` for synthetic unit-test stubs). Compute exact 1-based measure timestamps from cumulative event onset and active `beatType` (`1 + (onset.num * beatType) / onset.den`, clamped to `"1"` for beat 0 and grace notes) without modifying `validate.ts` or `renderConfig.ts`.
- **XML escaping & hit-map integrity:** Trim and escape `&`, `<`, `>`, `"`, `'` on all attributes and text nodes. Because `<dynam>`, `<dir>`, `<tempo>`, and `<reh>` sit directly under `g.measure` (outside `g.layer`), `SvgDomGeometryExtractor` keeps `rendered.events` and `MeasureHitBox.mNumBBox` intact.

---

### 5.3 Wave 2B — `web-playback-midpiece-timbre`

#### A. Boundary Validation (`web/src/playback/core/planValidation.ts`)

Inside `validateEvents`, when `ev.timbrePresetId !== undefined`, require `typeof ev.timbrePresetId === "string" && ev.timbrePresetId.trim().length > 0`; otherwise throw `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`. This allows omitted fields, all 14 built-in presets, and future custom preset IDs while rejecting empty strings, whitespace, `null`, and non-strings.

#### B. Non-Mutating Event Timbre Resolution (`web/src/playback/core/validatedPlan.ts`)

```ts
// Added on ValidatedPlaybackPlan (web/src/playback/core/validatedPlan.ts)
export type EventTimbreLookup = Pick<TimedEvent, "partId" | "timbrePresetId">;

timbreProfileForEvent(ev: EventTimbreLookup): TimbreProfileVO | undefined;
timbreForEvent(ev: EventTimbreLookup): PartTimbrePlan | undefined;
```

- **Resolution precedence & prototype safety:**
  1. Look up `partBase = this.timbresByPart.get(ev.partId)`. If `!ev.timbrePresetId` or `ev.timbrePresetId === partBase?.dto.presetId`, return `partBase` (preserving custom part shaping and reverting cleanly on `arco`).
  2. Guard built-in lookup via `Object.prototype.hasOwnProperty.call(BUILTIN_TIMBRE_PRESETS, overrideId)` so prototype keys (`"constructor"`, `"toString"`) fall back safely to `partBase`.
  3. On built-in hit, synthesize and memoize an immutable `TimbreProfileVO` inside a private `eventTimbreCache` keyed by `${ev.partId}\0${overrideId}`, never mutating `timbresByPart`, `timbreForPart()`, or `partTimbreEntries()`.
  4. On unknown custom preset ID, return `partBase` deterministically.

#### C. Propagation Across Live Scheduling, Hot-Swap & Stem Export

| Call Site | Required Change | Purity / LOC Impact |
| :--- | :--- | :--- |
| **`policies.ts:244` (`LookaheadWindowPolicy`)** | Resolve `plan.timbreProfileForEvent(ev)` for `cmd.timbre` and `timbreSignature` | ~296 LOC (`<= 500`) |
| **`hotSwap.ts:200` (`HotSwapReconciler`)** | Move timbre signature check inside `activeInNext.some(ev => ...)` using `timbreProfileForEvent(ev)` | ~231 LOC (`<= 500`) |
| **`stemExporter.ts:368` (`StemExporter`)** | Pass `ev` into `resolveVoiceParams` and call `this.plan.timbreProfileForEvent(ev)` | 455 LOC (`0` net LOC) |

Live voice adapters (`synthFallbackVoice`, `hybridVoiceRenderer`, `studioSampleVoice`, `webAudioPlayer`) already read `cmd.timbre` directly and require zero changes.

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 3 |
| :--- | :--- |
| **Pure Core vs. Impure Shell** | Zero DOM, Verovio, Web Audio, or network calls inside `engraver/core` or `playback/core` |
| **Zero Dependency Bloat (12-Factor II)** | Zero new Go or npm dependencies; `go.mod`, `go.sum`, and `package.json` stay untouched |
| **Stateless Determinism (12-Factor VI)** | Delta splicing, MEI XML, and per-event timbre lookup depend strictly on explicit inputs |
| **Explicit Cross-Domain Contracts** | All three domains communicate solely through `web/src/contracts/*` value types |
| **Disjoint Wave Ownership (12-Factor Agent)** | Wave 1 merges contracts before Wave 2 fans out into two non-overlapping domains |
| **Machine-Checkable Oracles** | Every requirement maps directly to Go tests, Vitest, purity gates, and the frozen oracle |

---

## 7. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Goal Oracle** | `8/11` (`72.73%`) | Zero regression on Checks 1–5 |
| **WASM Bundle** | `< 2.5 MB` gzip-9 | `<= 2,621,440` bytes |
| **Entry JS Bundle** | `<= 160 KB` raw, `<= 60 KB` gz | `>= 4` Vite split chunks |
| **Engraver Purity** | `validate.ts` untouched (`384` LOC) | `<= 500` LOC (`validate.ts < 420`) |
| **Playback Purity** | `stemExporter.ts` `0` net LOC (`455`) | `<= 500` LOC, `0` forbidden tokens |
| **Editor ISP Gate** | Zero edits to `web/src/editor/**` | Exactly `15` interfaces in `ports.ts` |

### Mandatory Stage 6 Verification Gates

1. **Go Core & WASM Bridge:** `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/...` and `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` (`gzip -9 < 2.5 MB`) exit `0`.
2. **Typecheck, Unit, Purity & Verovio Suites:** `npm --prefix web run typecheck` and `npm --prefix web run test` pass `deltaCache.test.ts`, `meiSerializer.test.ts`, `gate1-multistaff-verovio.spec.ts`, `architectureBoundary.test.ts`, `playback/core/__tests__/purity.test.ts`, and `timbre.test.ts`.
3. **Production Bundle & Ontology:** `npm --prefix web run build` stays within entry JS and chunk budgets, and `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics).
4. **Frozen Goal Oracle:** `./scripts/goal-expressive-directions-oracle.sh` passes Checks 1–8 (`8/11`, `BIZWF_ORACLE_METRIC = 72.73`) with zero edits outside Charter Allowed Paths.

---

## 8. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B layer separation (`AGENTS.md` Section 1):** Pure Go symbolic core (`pkg/core`), delegated Verovio staff engraving behind `EngraverPort`, and client-side Web Audio playback remain cleanly decoupled with zero custom staff-engraving engine code.
- **Asset cache-busting (`AGENTS.md` Section 1):** Vite hashes split JS chunks automatically and `jiwa-core.wasm` continues using its existing build-time content hash query parameter.
- **Ontology boundaries (`docs/ontology.cue`):** All edits respect `web_contracts`, `web_core_client`, `web_engraver`, and `web_playback` import rules with zero schema changes.
- **Clean repository conventions (`AGENTS.md` Section 2):** All specs live under `docs/epics/web-contracts-engraver-and-midpiece-playback/` as plain Markdown and paired Excalidraw v2 scenes with zero proprietary YAML frontmatter.

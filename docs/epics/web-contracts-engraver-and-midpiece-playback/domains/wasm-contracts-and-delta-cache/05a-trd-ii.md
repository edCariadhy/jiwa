# 05a. TRD II — Domain & Essential Complexity Design (`wasm-contracts-and-delta-cache`)

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `wasm-contracts-and-delta-cache` (Wave 1 foundation slice across `web_contracts`, `web_core_client`, and `cmd/jiwa-wasm` tests)  
> **Upstream Gates Verified:** [01-destination-document.md](../../01-destination-document.md) (`approved_by: goal-charter:expressive-directions-and-director-notes`), [02b-epic-prd.md](../../02b-epic-prd.md) (`approved_by: goal-charter:expressive-directions-and-director-notes`), [03c-test-fixtures.md](../../03c-test-fixtures.md) (`approved_by: qa-agent`), [04a-trd-i-c4.md](../../04a-trd-i-c4.md) (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`wasm-contracts-and-delta-cache`)  
> **State Diagram:** `state_diagram_needed: false` *(Pure wire-schema value contracts, deterministic immutable delta-splice reduction, and stateless bridge protocol tests; zero new async state machines or multi-stage lifecycles)*  
> **Ontology Law:** [docs/ontology.cue](../../../../ontology.cue) (frozen, read-only — `web_contracts` imports `[]`; `web_core_client` imports `["web_contracts"]`; zero edits to `docs/ontology.cue`, zero duplicate Shared Kernel types)  
> **Exclusive Write Scope:** `cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/score.ts`, `web/src/contracts/commands.ts`, `web/src/contracts/ports.ts`, `web/src/contracts/playback.ts`, `web/src/contracts/index.ts`, `web/src/core-client/deltaCache.ts`, `web/src/core-client/__tests__/deltaCache.test.ts`  
> **Frozen / Forbidden & Out-of-Scope Paths:** `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, `pkg/core/**`, `web/src/editor/**` (`ports.ts` locked at `15` interfaces), `web/src/engraver/**`, `web/src/playback/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`, `web/package-lock.json`

---

## In Three Sentences

Go `pkg/core` and `cmd/jiwa-wasm/protocol.go` already support all thirteen dynamics, four text-direction categories, bar/part director notes, `omitempty` delta flags, and per-event `timbrePresetId` overrides, yet the browser contracts and `ImmutableDeltaScoreCache` still omit them and drop director notes on incremental deltas. This Wave 1 domain establishes exact 1:1 TypeScript wire parity across `web/src/contracts/`, implements canonical `omitempty`-exact `directorNotes` splicing inside `ImmutableDeltaScoreCache`, and adds comprehensive round-trip protocol coverage in `cmd/jiwa-wasm/protocol_test.go`. Zero Go production code or editor ports are modified, unlocking parallel Wave 2 work in `engraver-mei-directions` and `web-playback-midpiece-timbre` with zero merge conflicts.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Execution Wave** | Wave 1 foundation (merges onto `main` before Wave 2 engraving & playback domains) |
| **Wire-Parity Scope** | `13` `DynamicLevel` tokens, `DirectionSpanDTO`, `DirectorNoteDTO`, `4` new commands + `AddSpanPayload` direction variant, `ScoreDelta` flags, `TimedEvent.timbrePresetId` |
| **Critical Wire Traps** | `SetDynamic.level` is required nullable (`DynamicLevel \| null`, never optional); `SetDynamic` anchor field is `startEventId` (reconciling `03c` black-box sketch) |
| **Delta Cache Invariant** | `directorNotesChanged === true` sets non-empty notes or omits key on `undefined`/`[]`; falsy preserves `prev.directorNotes` by reference |
| **Go Production Churn** | Zero production changes (`cmd/jiwa-wasm/protocol.go` untouched); full test suite added in `protocol_test.go` |
| **Locked Budgets & Gates** | `ports.ts` = `15` interfaces, WASM `< 2.5 MB` gz, `index-*.js <= 160 KB` raw / `<= 60 KB` gz (`>= 4` chunks), `0` ontology diagnostics |

---

## Worked Example (Quartet Expressive Dispatch, `omitempty` Delta Clearing & Playback Compilation)

Follow ensemble arranger Sari editing a two-bar string quartet over the WASM bridge:

1. **Dispatch expanded dynamic & directions:** Sari dispatches `{ type: "SetDynamic", staffId: "s_1", startEventId: "e_1", level: "sfz" }` and `UpsertDirection` commands (`pizz.`, `dolce`, `rit.`, `A`, `arco`). `BridgeHandler.Dispatch` executes them through `session.Session` with zero Go production changes and returns a compact `ScoreDelta` carrying `spansChanged: true` and the updated `spans` array.
2. **Add, preserve, and clear director notes:** Sari adds bar-1 note `dn_1` via `UpsertDirectorNote`. Go emits `delta = { directorNotesChanged: true, directorNotes: [dn_1] }`, and `ImmutableDeltaScoreCache.applyDelta` produces a new immutable `ScoreDTO` containing `directorNotes: [dn_1]` without mutating the prior snapshot. On a subsequent unrelated `SetTempo` edit, Go omits both `directorNotesChanged` and `directorNotes`; the cache retains exact referential equality (`next.directorNotes === prev.directorNotes`). When Sari removes `dn_1` via `RemoveDirectorNote`, Go emits `delta = { directorNotesChanged: true }` with `directorNotes` omitted (`omitempty`); the cache omits the `directorNotes` own property (`"directorNotes" in next === false`) so browser state matches Go JSON byte-for-byte.
3. **Prune notes on `>16`-bar delete & undo/redo:** On an 18-measure score, deleting measure 17 removes its attached director note and returns a compact `ScoreDelta` (because `len(measureMap) = 17 > 16`) with `measureOrderChanged: true` and `directorNotesChanged: true`. Undoing a pure span or director-note edit emits empty `updatedMeasures` (`affectedMeasureIds` omitted) while setting `spansChanged: true` or `directorNotesChanged: true`, restoring prior state identically.
4. **Compile mid-piece timbre plan:** Calling `CompilePlayback` on the quartet returns `TimedEvent` entries carrying `"timbrePresetId": "pizzicato-strings"` for bar-2 beats 1–2 and omitting `timbrePresetId` on beat 3 (`arco`), matching the widened `TimedEvent` contract consumed by Wave 2 playback.

---

## 1. First-Principles Domain Invariants

Before naming TypeScript files or test runners, `wasm-contracts-and-delta-cache` is governed by pure algebraic schema and state-reduction laws:

```text
Wire Projection Law:    GoJSON(Score | Delta | Command | Plan)  <== 1:1 ==>  TSDTO(ScoreDTO | ScoreDelta | Command | PlaybackPlan)
Delta Reduction Law:    CacheState_t x ScoreDelta -> CacheState_{t+1} U Error
DirectorNotes Reducer:  (prev.directorNotes, delta.directorNotesChanged, delta.directorNotes) -> next.directorNotes | OMITTED
Bridge Protocol Law:    SessionState_t x CommandJSON -> (SessionState_{t+1} x (ScoreDelta | FullScore)) U DomainError
```

### 1.1 Irreducible Domain Truths

1. **Exact 1:1 Go-to-TypeScript Wire Parity (`AC-1`, `AC-2`):**
   - `DynamicLevel` MUST contain the exact 13 canonical tokens defined in `pkg/core/score/direction.go`: `"ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff" | "sfz" | "sf" | "fz" | "fp" | "sfp"`.
   - `DirectionCategory` MUST equal `"technique" | "expression" | "tempo" | "rehearsal"` and `DirectionPlacement` MUST equal `"above" | "below"`.
   - `DirectionSpanDTO` MUST mirror `pkg/core/score/span.go` (`Span.MarshalJSON` without `voiceSlot`): `{ spanId, kind: "direction", staffId, startEventId, category, text, placement? }` and join the `SpanDTO` union.
   - `DirectorNoteDTO` MUST mirror `pkg/core/score/director_note.go`: `{ noteId, measureId, partId?, text }`; `ScoreDTO` adds optional `readonly directorNotes?: readonly DirectorNoteDTO[]`.
   - `ScoreDelta` MUST mirror `pkg/core/score/delta.go` (`omitempty` booleans/slices): optional `readonly directorNotesChanged?: boolean` and `readonly directorNotes?: readonly DirectorNoteDTO[]`.
   - `TimedEvent` MUST mirror `pkg/core/playback/playback.go`: optional `readonly timbrePresetId?: TimbrePresetID`.
2. **Required-Nullable `SetDynamic.level` & Wire Field Reconciliation (`AC-2`):**
   - In `pkg/core/score/command_direction.go`, `SetDynamicCommand` defines `StaffID` (`json:"staffId"`), `StartEventID` (`json:"startEventId"`), and `Level *DynamicLevel` (`json:"level"`).
   - `SetDynamic.level` MUST be typed as **required nullable** `readonly level: DynamicLevel | null` (never optional `level?:`), because omitting `level` in JSON unmarshals as `nil` in Go and silently clears an existing dynamic.
   - **Explicit Reconciliation With Black-Box `03c-test-fixtures.md`:** `03c-test-fixtures.md` was authored strictly without reading `pkg/core/` and sketched `eventId` on `SetDynamic` and `spanId` on `AddSpanPayload`. Authoritative Go JSON tags (`pkg/core/score/command_direction.go:18-22`, `pkg/core/score/command_v2.go:223-232`) and the frozen oracle (`scripts/goal-expressive-directions-oracle.sh:154`) mandate **`startEventId`** on `SetDynamic` and **omitting `spanId`** on `AddSpanPayload` (matching all four existing `AddSpanPayload` variants; Go `AddSpanCommand.Validate` strips `SpanID` and mints a fresh ID). Exporting named command interfaces `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, and `RemoveDirectorNote` from `web/src/contracts/commands.ts` and re-exporting them from `web/src/contracts/index.ts` satisfies both `Command` union ergonomics and `03c` barrel imports.
3. **Canonical `omitempty` Delta Splicing & Zero-Mutation Immutability (`AC-3`):**
   - `ImmutableDeltaScoreCache.applyDelta(delta)` MUST satisfy all four state transitions for `directorNotes`:
     - `delta.directorNotesChanged === true` and `delta.directorNotes` has `length > 0` -> set `nextScore.directorNotes = delta.directorNotes`.
     - `delta.directorNotesChanged === true` and `delta.directorNotes` is `undefined` or `[]` -> **omit** the `directorNotes` own property on `nextScore` (`Object.prototype.hasOwnProperty.call(nextScore, "directorNotes") === false`), matching Go `json:"directorNotes,omitempty"` verbatim.
     - `delta.directorNotesChanged !== true` and `prev.directorNotes !== undefined` -> preserve exact reference equality (`nextScore.directorNotes === prev.directorNotes`), even if a stale/malformed delta carries `directorNotes` alongside `directorNotesChanged: false`.
     - `delta.directorNotesChanged !== true` and `prev.directorNotes === undefined` -> keep the `directorNotes` own property omitted.
   - `applyDelta` MUST never mutate `prev`, `prev.directorNotes`, `prev.spans`, `prev.parts`, or `delta` (verified under `Object.freeze`).
4. **WASM Bridge Protocol Fidelity Without Go Production Churn (`AC-4`):**
   - `cmd/jiwa-wasm/protocol.go` and `cmd/jiwa-wasm/main.go` require **zero production edits**; `BridgeHandler` already delegates to `score.UnmarshalCommand`, `Patch.ToDelta`, and `playback.DefaultPlaybackCompiler`.
   - Raw JSON verification in `cmd/jiwa-wasm/protocol_test.go` MUST inspect untyped `map[string]any` key presence to prove: (a) removing the last director note omits `"directorNotes"` from raw score JSON and from raw delta JSON while setting `"directorNotesChanged": true`; (b) unrelated edits omit both `"directorNotesChanged"` and `"directorNotes"` from raw delta JSON; (c) `>16`-bar `DeleteMeasure` emits a `Delta` (not `FullScore`) with pruned `directorNotes` and `directorNotesChanged: true`; (d) undo/redo of span and director-note edits emits `spansChanged`/`directorNotesChanged` (with empty `updatedMeasures`) and restores byte-exact JSON; and (e) `CompilePlayback` emits `"timbrePresetId": "pizzicato-strings"` for `pizz.`, omits it on `arco` from a bowed base, and emits `"timbrePresetId": "bowed-strings"` on `arco` from a `pizzicato-strings` base.
5. **Cross-Wave Type Safety & Frozen Boundary Guardrails (`AC-11`, `AC-12`):**
   - Widening `DynamicLevel`, `SpanDTO`, `AddSpanPayload`, `Command`, `ScoreDelta`, and `TimedEvent` MUST compile with zero errors across the entire `web/src/**` tree (`web/src/editor/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/core-client/**`) before Wave 2 begins.
   - `web/src/editor/domain/ports.ts` remains untouched at exactly `15` `export interface` declarations; `jiwa-core.wasm` gzip-9 stays `< 2.5 MB` (`<= 2,621,440` B); `web/dist/assets/index-*.js` stays `<= 160 KB` raw and `<= 60 KB` gzipped across `>= 4` chunks; `bizwf ontology check --json` reports `0` diagnostics.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Type declarations in `web/src/contracts/` are pure compile-time schemas, and `ImmutableDeltaScoreCache.applyDelta` is a synchronous, deterministic pure state projection with no asynchronous transitions, queues, or multi-stage lifecycle states.

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity in this domain has zero I/O, zero DOM, and zero WebAssembly runtime imports:

### 2.1 Notation-Agnostic Wire Value Schema (`web/src/contracts/`)

`web_contracts` (`allowed_imports: []` in `docs/ontology.cue`) defines pure readonly value schemas shared across all four browser domains:

- **`web/src/contracts/score.ts`**: Widens `DynamicLevel` (6 -> 13 tokens), adds `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DirectorNoteDTO`, adds `DirectionSpanDTO` to `SpanDTO`, and adds optional `directorNotes?: readonly DirectorNoteDTO[]` to `ScoreDTO`.
- **`web/src/contracts/commands.ts`**: Adds the `kind: "direction"` member to `AddSpanPayload`, defines exported interfaces `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, and `RemoveDirectorNote`, and appends all four to the `Command` discriminated union.
- **`web/src/contracts/ports.ts`**: Adds optional `directorNotesChanged?: boolean` and `directorNotes?: readonly DirectorNoteDTO[]` to `ScoreDelta`. Leave `ScoreCorePort` untouched.
- **`web/src/contracts/playback.ts`**: Adds optional `readonly timbrePresetId?: TimbrePresetID` to `TimedEvent`. Leave `PlaybackPort` and `StemExportPort` untouched.
- **`web/src/contracts/index.ts`**: Re-exports all new types (`DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DirectorNoteDTO`, `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`) from the canonical barrel.

### 2.2 Pure Delta-Splice Reduction (`web/src/core-client/deltaCache.ts`)

`web_core_client` (`allowed_imports: ["web_contracts"]`) encapsulates the browser's canonical immutable score cache (`ImmutableDeltaScoreCache`, currently `109` LOC, well below the `500`-LOC ceiling):

- Extract a cohesive, pure helper `resolveNextDirectorNotes(prev: ScoreDTO, delta: ScoreDelta): readonly DirectorNoteDTO[] | undefined`:
  ```ts
  function resolveNextDirectorNotes(
    prev: ScoreDTO,
    delta: ScoreDelta,
  ): readonly DirectorNoteDTO[] | undefined {
    if (delta.directorNotesChanged === true) {
      return delta.directorNotes && delta.directorNotes.length > 0
        ? delta.directorNotes
        : undefined;
    }
    return prev.directorNotes;
  }
  ```
- Inside `ImmutableDeltaScoreCache.applyDelta(delta)`, compute `const nextDirectorNotes = resolveNextDirectorNotes(prev, delta);` and assemble `nextScore` using conditional own-property spreading:
  ```ts
  const nextDirectorNotes = resolveNextDirectorNotes(prev, delta);
  const nextScore: ScoreDTO = {
    schemaVersion: prev.schemaVersion,
    nextId: delta.nextId,
    metadata: delta.metadata ?? prev.metadata,
    measureMap: nextMeasureMap,
    parts: nextParts,
    spans: delta.spansChanged ? (delta.spans ?? []) : prev.spans,
    ...(prev.customTimbres !== undefined ? { customTimbres: prev.customTimbres } : {}),
    ...(nextDirectorNotes !== undefined ? { directorNotes: nextDirectorNotes } : {}),
  };
  ```
- **Complexity check (`coding-ontology/v1`):** `resolveNextDirectorNotes` is `8` LOC, `nesting <= 1`, `cognitive <= 3`, `params = 2`. `deltaCache.ts` grows from `109` to `~121` LOC (`<= 500` LOC).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All JSON serialization, WASM compilation, and browser bundling concerns remain isolated outside the pure contracts and delta reducer:

| Component / Adapter | Status in Wave 1 | Accidental Complexity Isolated |
| :--- | :--- | :--- |
| **`web/src/core-client/wasmClient.ts`** | Untouched (read-only) | Already forwards `JSON.stringify(cmd)` to `WasmCommandBridge` and passes `res.delta` into `this.cache.applyDelta(res.delta)` |
| **`cmd/jiwa-wasm/protocol.go` & `main.go`** | Untouched (read-only) | Already parses all 4 commands via `score.UnmarshalCommand`, emits `score.Delta` with `omitempty` JSON tags, and marshals `playback.Plan` with `timbrePresetId` |
| **`cmd/jiwa-wasm/protocol_test.go`** | Modified (new tests) | Exercises `BridgeHandler` end-to-end across raw JSON serialization, `omitempty` key presence, `>16`-bar `DeleteMeasure` delta mode, undo/redo, and `CompilePlayback` timbre overrides |
| **WASM & Vite Build Toolchain** | Verification-only | Compiles `jiwa-core.wasm` (`GOOS=js GOARCH=wasm -ldflags="-s -w"`, `< 2.5 MB` gz) and Vite production chunks (`index-*.js <= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks) |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 SOLID Compliance Summary

- **SRP:** `web/src/contracts/*.ts` owns pure wire DTOs and command schemas only; `ImmutableDeltaScoreCache` owns atomic snapshot replacement and O(k) immutable delta splicing; `WasmScoreCoreClient` owns JS<->WASM JSON marshaling; `BridgeHandler` owns single-threaded Go session JSON routing.
- **OCP & LSP:** Extending `SpanDTO`, `AddSpanPayload`, `Command`, `ScoreDTO`, `ScoreDelta`, and `TimedEvent` with backward-compatible optional fields and new union members preserves every existing `DeltaScoreCache` and `ScoreCorePort` consumer without modifying any consumer code.
- **ISP (`<= 4` methods per consumer port):** `DeltaScoreCache` (`3` methods: `current`, `applyDelta`, `replace`), `WasmCommandBridge` (`3` methods: `call`, `isReady`, `release`), `WasmRuntimeLoader` (`2` methods: `load`, `dispose`). No methods are added to `ScoreCorePort`, `PlaybackPort`, `EngraverPort`, or locked `web/src/editor/domain/ports.ts` (`15` interfaces).
- **DIP & Ontology Firewall:** `web_contracts` depends on nothing (`[]`); `web_core_client` depends solely on `web_contracts` and injects `DeltaScoreCache` and `WasmRuntimeLoader` into `WasmScoreCoreClient`.

### 4.2 Frozen TypeScript Contract Schemas

```ts
// 1. web/src/contracts/score.ts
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

export type SpanDTO =
  | TieSpanDTO
  | { readonly spanId: string; readonly kind: "slur"; readonly staffId: string; readonly voiceSlot: VoiceSlot; readonly startEventId: string; readonly endEventId: string }
  | { readonly spanId: string; readonly kind: "dynamic"; readonly staffId: string; readonly startEventId: string; readonly level: DynamicLevel }
  | { readonly spanId: string; readonly kind: "hairpin"; readonly staffId: string; readonly startEventId: string; readonly endEventId: string; readonly direction: HairpinDirection }
  | DirectionSpanDTO;

export interface ScoreDTO {
  readonly schemaVersion: "2.0";
  readonly nextId: number;
  readonly metadata: { readonly title: string; readonly composer: string };
  readonly measureMap: readonly MeasureMetaDTO[];
  readonly parts: readonly PartDTO[];
  readonly spans: readonly SpanDTO[];
  readonly customTimbres?: readonly CustomTimbrePreset[];
  readonly directorNotes?: readonly DirectorNoteDTO[];
}

// 2. web/src/contracts/commands.ts
export type AddSpanPayload =
  | /* existing tie, slur, dynamic, hairpin variants unchanged */
  | {
      readonly kind: "direction";
      readonly staffId: string;
      readonly startEventId: string;
      readonly category: DirectionCategory;
      readonly text: string;
      readonly placement?: DirectionPlacement;
    };

export interface SetDynamic {
  readonly type: "SetDynamic";
  readonly staffId: string;
  readonly startEventId: string;
  readonly level: DynamicLevel | null;
}

export interface UpsertDirection {
  readonly type: "UpsertDirection";
  readonly spanId?: string;
  readonly staffId: string;
  readonly startEventId: string;
  readonly category: DirectionCategory;
  readonly text: string;
  readonly placement?: DirectionPlacement;
}

export interface UpsertDirectorNote {
  readonly type: "UpsertDirectorNote";
  readonly noteId?: string;
  readonly measureId: string;
  readonly partId?: string;
  readonly text: string;
}

export interface RemoveDirectorNote {
  readonly type: "RemoveDirectorNote";
  readonly noteId: string;
}

export type Command =
  | /* existing Command union members unchanged */
  | SetDynamic
  | UpsertDirection
  | UpsertDirectorNote
  | RemoveDirectorNote;

// 3. web/src/contracts/ports.ts
export interface ScoreDelta {
  readonly nextId: number;
  readonly metadata?: { readonly title: string; readonly composer: string };
  readonly measureOrderChanged: boolean;
  readonly measureIds?: readonly string[];
  readonly updatedMeasures: readonly MeasurePatch[];
  readonly spansChanged: boolean;
  readonly spans?: readonly SpanDTO[];
  readonly directorNotesChanged?: boolean;
  readonly directorNotes?: readonly DirectorNoteDTO[];
}

// 4. web/src/contracts/playback.ts
export interface TimedEvent {
  readonly eventId: string;
  readonly tiedEventIds?: readonly string[];
  readonly partId: string;
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly measureId: string;
  readonly instrument: InstrumentKind;
  readonly timbrePresetId?: TimbrePresetID;
  readonly startBeat: Fraction;
  readonly durationBeat: Fraction;
  readonly startSec: number;
  readonly durationSec: number;
  readonly timingOffsetUs: number;
  readonly midiPitch: number;
  readonly velocity: number;
  readonly endVelocity: number;
}
```

### 4.3 Barrel Re-Exports (`web/src/contracts/index.ts`)

Add type-only re-exports (zero runtime JS emitted into the entry bundle):
- From `./score`: `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DirectorNoteDTO`
- From `./commands`: `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `wasm-contracts-and-delta-cache` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single repository; zero new Go or npm dependencies (`go.mod`, `go.sum`, `package.json`, `package-lock.json` untouched) |
| **Config & Cache-Busting (III)** | Zero runtime config flags added; WASM binary continues using build-time content-hash query parameters (`AGENTS.md` Section 1) |
| **Stateless Processes (VI)** | TypeScript contracts erase completely at compile time (`0` runtime bytes); `ImmutableDeltaScoreCache` holds per-instance immutable snapshots with zero module-level mutable globals |
| **Disposability & Isolation (IX)** | Each `BridgeHandler` test owns an isolated `session.Session`; failed commands leave score JSON byte-identical |
| **Dev/Prod Parity (X)** | `go test ./cmd/jiwa-wasm/...` tests the exact `BridgeHandler` logic compiled into `GOOS=js GOARCH=wasm`, and Vitest exercises the exact `ImmutableDeltaScoreCache` shipped in production |
| **Deterministic Agent Contracts (XI)** | Disjoint Wave 1 write paths, machine-checkable type/unit/protocol/ontology/budget oracles, and `check:wasm-build-contracts-and-budget` verification |

---

## 6. Domain Design Patterns & Behavioral Richness

This domain deliberately avoids anemic `0`-method runtime classes while keeping wire DTOs strictly type-erased:

- **Aggregate / Immutable State Holder (`ImmutableDeltaScoreCache`):** Encapsulates the client's canonical `ScoreDTO` snapshot behind a narrow 3-method `DeltaScoreCache` port (`current`, `replace`, `applyDelta`). Every mutation flows through `applyDelta`, which enforces structural integrity (missing-measure guards, O(k) referential sharing on untouched parts/staves/measures, and `omitempty`-exact `directorNotes` lifecycle) and never permits external field mutation of cached state.
- **Value Object & Discriminated Union Contracts (`DynamicLevel`, `DirectionSpanDTO`, `DirectorNoteDTO`, `ScoreDelta`, `TimedEvent`):** Pure readonly structural value types in `web/src/contracts/` mirror Go's behaviorally rich Value Objects (`DynamicLevel.IsValid`/`Velocity`/`SettleLevel`, `Span.Normalize`/`Validate`, `DirectorNote.Normalize`/`Validate`, `TimedEvent.HasTimbreOverride`) 1:1 with zero runtime overhead and strict compile-time narrowing (such as required-nullable `SetDynamic.level`).
- **Command Pattern (`SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, `AddSpan`):** Every browser-to-Go mutation is modeled as an immutable, self-describing typed `Command` dispatched through `ScoreCorePort.dispatch` / `BridgeHandler.Dispatch` onto the Go `score.Score` Aggregate Root, preserving atomic validation, undo/redo `Patch` inversion, and `O(k)` delta projection.
- **Consumer-Owned Port (`DeltaScoreCache`):** Declared in `web/src/core-client/types.ts` (3 methods, ISP `<= 4`), decoupling `WasmScoreCoreClient` from the concrete `ImmutableDeltaScoreCache` implementation.

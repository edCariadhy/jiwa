# 05a. TRD II — Domain & Essential Complexity Design (`wasm-contracts`)

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Bounded Domain:** `wasm-contracts` (Wave 1 of 2; prerequisite for `web-playback-dsp` Wave 2)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:customizable-playback-timbre`), `02b-epic-prd.md` (`approved_by: goal-charter:customizable-playback-timbre`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:customizable-playback-timbre`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`wasm-contracts`)  
> **State Diagram:** `state_diagram_needed: false` *(wire-contract parity schemas, stateless WASM protocol verification tests, and single-step immutable delta-cache projection `ScoreDTO_t x ScoreDelta -> ScoreDTO_{t+1} | Error`; zero multi-stage domain lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `web_contracts` [`web/src/contracts`, `allowed_imports: []`] and `web_core_client` [`web/src/core-client`, `allowed_imports: ["web_contracts"]`]; Shared Kernel `Rational`; Entity `WasmScoreCoreClient`)  
> **Exclusive Write Scope:** `web/src/contracts/score.ts`, `web/src/contracts/commands.ts`, `web/src/contracts/playback.ts`, `web/src/contracts/index.ts`, `web/src/core-client/deltaCache.ts`, `web/src/core-client/__tests__/deltaCache.test.ts`, `cmd/jiwa-wasm/protocol_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, `web/src/playback/**` *(Wave 2)*, `web/src/editor/**` *(Epic 4)*, `web/e2e/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Although the pure-Go core already stores, validates, and compiles per-part timbres and custom presets, the browser layer lacks typed TypeScript contracts for them, `ImmutableDeltaScoreCache` drops `customTimbres` during measure delta splices, and `cmd/jiwa-wasm/protocol_test.go` has no timbre bridge tests. This design locks 1:1 Go-to-TypeScript wire contracts (including all 14 built-in preset IDs, 3 timbre commands, 12-key `PartTimbrePlan`, and backward-compatible `PlaybackPort.auditionChord`), fixes tri-state `customTimbres` preservation inside `ImmutableDeltaScoreCache.applyDelta`, and adds deterministic Go WASM bridge tests with zero changes to Go production code. Completing Wave 1 keeps `jiwa-core.wasm` well below the `2.5 MB` gzipped ceiling, passes Oracle Check 7 (`check:wasm-build-and-contracts`), and unblocks Wave 2 (`web-playback-dsp`) on `main`.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Wire Schema Parity** | Exact 1:1 mirror of `pkg/core/score/timbre.go`, `command_timbre.go`, `command_v2.go`, `playback/instrument.go` |
| **Delta Cache Invariant** | Tri-state `customTimbres` preservation (`undefined` stays omitted, `[]` stays `[]`, `[...]` preserved verbatim) |
| **Go WASM Bridge** | Zero production edits to `cmd/jiwa-wasm/protocol.go` (`0 B` WASM delta; ~`2.05 MB` vs `2,621,440` B cap) |
| **Port Compatibility** | Trailing optional `timbre?: PartTimbrePlan` on `PlaybackPort.auditionChord` keeps Wave 2 & Epic 4 compiling untouched |
| **Ontology & Craft** | `web_contracts` imports none; `web_core_client` imports only `web_contracts`; `ISP <= 4` on owned ports |
| **State Diagram** | `state_diagram_needed: false` (pure schema + immutable single-step delta projection) |

---

## 1. First-Principles Domain Invariants

Before referencing any bundler, browser runtime, or Web Audio adapter, `wasm-contracts` is governed by **seven irreducible domain truths** across two pure state-projection boundaries:

```text
DeltaCache:   applyDelta: ScoreDTO_t x ScoreDelta -> ScoreDTO_{t+1} | Error
WasmBridge:   Dispatch:   Session_t  x CommandJSON -> (Session_{t+1}, DispatchResponseJSON)
              Undo/Redo:  Undo(Dispatch(S_t, C)) == S_t  AND  Redo(Undo(S_{t+1})) == S_{t+1}
WireParity:   Marshal(GoAST / GoPlan) <-> JSON <-> TypeScriptDTO (bijective keys & integer bounds)
```

### 1.1 Irreducible Domain Truths

1. **Bijective Go-to-TypeScript Wire Parity (`AC-1`):**
   - Every timbre type and JSON key in `web/src/contracts/` MUST match the frozen Go structs in `pkg/core/score/timbre.go`, `pkg/core/score/command_timbre.go`, `pkg/core/score/command_v2.go`, `pkg/core/score/score.go`, `pkg/core/playback/instrument.go`, and `pkg/core/playback/playback.go` verbatim (case-sensitive JSON tags, optionality, and nullability).
   - `BuiltinTimbrePresetID` enumerates the exact 14 built-in preset IDs from `pkg/core/score/timbre_catalog.go`:
     `choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`.
   - `TimbrePresetID` is defined as `BuiltinTimbrePresetID | (string & {})` so arbitrary `"custom:<slug>"` references typecheck without widening away IDE literal autocomplete for the 14 built-in IDs.
   - `PartTimbrePlan` declares all **12 required `readonly` JSON keys** matching Go's `playback.PartTimbrePlan`: `partId`, `presetId`, `basePresetId`, `instrument`, `midiProgram`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`. Zero keys may be omitted or marked optional.
   - `PlaybackPlan.partTimbres` is optional (`readonly partTimbres?: readonly PartTimbrePlan[]`) matching Go's `json:"partTimbres,omitempty"` so legacy fixture plans without `partTimbres` remain valid.

2. **Exact Custom Slug vs. Reference Prefix Contract (Go Law Reconciliation):**
   - In frozen `pkg/core/score/timbre.go`, custom preset definitions and deletions use the **bare ASCII slug** (`^[a-z0-9][a-z0-9-]{0,39}$`, e.g., `"velvet-choir"`, `"warm-horn"`), whereas part assignments reference custom presets with the `"custom:"` prefix (`"custom:velvet-choir"`, `"custom:warm-horn"`):
     - `CustomTimbrePreset.id` = bare slug (e.g., `"velvet-choir"` — never prefixed with `"custom:"`)
     - `DeleteCustomTimbre.id` = bare slug (e.g., `"velvet-choir"`)
     - `PartTimbre.presetId` = built-in ID OR `"custom:<slug>"` (e.g., `"custom:velvet-choir"`)
     - `CustomTimbrePreset.basePresetId` = built-in preset ID only (non-transitive; Go rejects `"custom:..."` chains)
   - *Reconciliation with black-box `03c-test-fixtures.md`:* `FIX-AC1-02` and `FIX-AC3-01` in `03c-test-fixtures.md` were authored blind to Go source and illustrate `"id": "custom:velvet-choir"` in prose examples. All Go bridge tests in `cmd/jiwa-wasm/protocol_test.go` MUST use bare slugs (`"warm-horn"`, `"velvet-choir"`) on `SaveCustomTimbre.preset.id` and `DeleteCustomTimbre.id` and `"custom:<slug>"` on `SetPartTimbre.timbre.presetId`, matching frozen Go Core validation and `scripts/goal-timbre-oracle.sh` Check 2.

3. **Explicit-Null Clear Semantics on `SetPartTimbre` (`AC-1`, `AC-3`):**
   - Go's `SetPartTimbreCommand.Timbre` uses `json:"timbre"` **without** `omitempty` so `"timbre": null` explicitly clears a part's timbre override (re-inheriting role defaults) and survives `BatchCommand` re-marshaling.
   - Consequently, `SetPartTimbre` in `web/src/contracts/commands.ts` MUST type `readonly timbre: PartTimbre | null` (required property accepting `null`, not `timbre?: PartTimbre`).

4. **Tri-State `customTimbres` & `PartDTO.timbre` Preservation in `ImmutableDeltaScoreCache` (`AC-2`):**
   - Measure-level edits (`PutEvent`, `DeleteEvent`, `AppendMeasure` on `> 16` bars, etc.) return a `ScoreDelta` rather than `FullScore`. `ImmutableDeltaScoreCache.applyDelta(delta)` MUST preserve all non-measure score state immutably:
     - **Case A (`prev.customTimbres !== undefined`, non-empty):** `nextScore.customTimbres` preserves `prev.customTimbres` verbatim.
     - **Case B (`prev.customTimbres` is explicit `[]`):** `nextScore.customTimbres` remains `[]` (NOT dropped to `undefined`).
     - **Case C (`prev.customTimbres === undefined`):** `"customTimbres" in nextScore === false` and `nextScore.customTimbres === undefined` (NEVER coalesced to `[]` via `?? []`, which would corrupt JSON equality with Go's `omitempty`).
   - Every `PartDTO.timbre` MUST survive unchanged across single-measure patches, staff patches, and `measureOrderChanged` splices: unchanged parts retain exact referential equality (`next.parts[i] === prev.parts[i]`), and changed parts retain `part.timbre` via `{ ...part, staves: nextStaves }`.
   - `applyDelta` MUST never mutate `prev` or any nested array/object of `prev`.

5. **Zero-Drift WASM Bridge & `< 2.5 MB` Gzipped Payload Ceiling (`AC-3`):**
   - `cmd/jiwa-wasm/protocol.go` already delegates command decoding to `score.UnmarshalCommand`, execution/undo/redo to `session.Session`, and playback compilation to `playback.DefaultPlaybackCompiler` + `playback.MarshalPlan`.
   - Structural timbre mutations (`SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, `AddPart` with `timbre`) emit `StructureChanged: true` patches in `pkg/core/score`, so `BridgeHandler.outcomeResponse` automatically emits `FullScore`; subsequent single-measure `PutEvent` edits emit compact `Delta` payloads (`Delta != nil && FullScore == nil`) while keeping `CustomTimbres` intact inside `session.Session` for `CompilePlayback`.
   - Zero production Go files are modified in Wave 1 (`0 B` binary delta), keeping `gzip -9 jiwa-core.wasm` at ~`2.05 MB` (~`568 KB` below the hard `2,621,440`-byte ceiling).
   - Rejected timbre commands (unknown built-in preset, dangling `"custom:..."`, invalid slug, out-of-range integer) MUST return `{ ok: false, error: DomainError }` without mutating active session state (byte-identical `ExportJSON()`).

6. **Cross-Wave Backward Compatibility & Strict Barrel Exports (`AC-1`, `AC-8`):**
   - Extending `PlaybackPort.auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void` in `web/src/contracts/playback.ts` MUST NOT break `WebAudioPlayer` (`web/src/playback/webAudioPlayer.ts`) or `web/src/editor/**` under `tsc --noEmit` (`strict: true`). Because TypeScript permits implementing functions to omit trailing optional parameters, existing 2-parameter implementations remain assignable without touching `web/src/playback/**` or `web/src/editor/**` in Wave 1.
   - Every new exported type (`BuiltinTimbrePresetID`, `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `PartTimbrePlan`) MUST be re-exported from `web/src/contracts/index.ts` so downstream domains import exclusively from the `web_contracts` barrel.

7. **Strict Ontology & Protected-Path Enforcement (`AC-10`):**
   - `web/src/contracts/**` obeys `allowed_imports: []` (imports only relative sibling files inside `web/src/contracts/`).
   - `web/src/core-client/**` obeys `allowed_imports: ["web_contracts"]` (zero imports from `web/src/playback`, `web/src/editor`, or `web/src/engraver`).
   - Zero edits to `pkg/core/**`, `cmd/jiwa-wasm/protocol.go`, `web/src/playback/**`, `web/src/editor/**`, `docs/ontology.cue`, or any protected path.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. The `wasm-contracts` domain contains declarative wire schemas (`web/src/contracts/**`), a single-step pure snapshot projection (`ImmutableDeltaScoreCache.applyDelta`), and stateless protocol verification tests (`cmd/jiwa-wasm/protocol_test.go`) with zero multi-state domain lifecycle transitions.

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity in `wasm-contracts` consists of two zero-I/O layers:

1. **Canonical Wire Contracts (`web/src/contracts/`):**
   - Pure TypeScript type definitions with zero runtime dependencies, zero browser/DOM globals, and zero imports outside `web/src/contracts/`.
   - Encodes the exact musical timbre vocabulary, sparse override semantics, discriminated command payloads, and resolved playback timbre contracts shared by `web_core_client`, `web_playback` (Wave 2), and `web_editor` (Epic 4).
2. **Immutable Delta Projection (`web/src/core-client/deltaCache.ts`):**
   - Pure copy-on-write snapshot projector implementing `DeltaScoreCache` (`current`, `replace`, `applyDelta`) with `O(k)` structural sharing over modified measures/staves/parts and exact tri-state preservation of `ScoreDTO.customTimbres` and `PartDTO.timbre`.
   - Zero DOM, WASM, network, or timer imports.

### 2.1 File Layout & LOC Budget (`coding-ontology/v1` `<= 500` LOC)

| File | Role | Current LOC | Est. Post-Edit LOC | Ceiling |
| :--- | :--- | :---: | :---: | :---: |
| `web/src/contracts/score.ts` | Add `BuiltinTimbrePresetID`, `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `PartDTO.timbre?`, `ScoreDTO.customTimbres?` | 217 | ~260 | `<= 500` |
| `web/src/contracts/commands.ts` | Add `AddPart.timbre?`, `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre` | 287 | ~312 | `<= 500` |
| `web/src/contracts/playback.ts` | Add `PartTimbrePlan`, `PlaybackPlan.partTimbres?`, optional `timbre?` on `PlaybackPort.auditionChord` | 116 | ~138 | `<= 500` |
| `web/src/contracts/index.ts` | Re-export all 6 new timbre symbols from `./score` and `./playback` | 111 | ~120 | `<= 500` |
| `web/src/core-client/deltaCache.ts` | Conditional spread preserving `prev.customTimbres` when `!== undefined` in `applyDelta` | 108 | ~110 | `<= 500` |
| `web/src/core-client/__tests__/deltaCache.test.ts` | Unit tests for `FIX-AC2-01..04` + barrel type-level parity checks for `FIX-AC1-01..03` | 243 | ~390 | test |
| `cmd/jiwa-wasm/protocol_test.go` | Bridge tests for `FIX-AC3-01..04` (timbre lifecycle, `Undo`/`Redo`, `CompilePlayback`, delta preservation, error rejection) | 892 | ~1060 | test |

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All runtime transport, WASM bootstrapping, and serialization plumbing remain isolated outside the pure contracts and delta projector and require **zero production edits** in Wave 1:

- **Go WASM Bridge (`cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`):** Unmodified. `BridgeHandler` already routes JSON strings through `score.UnmarshalCommand`, `session.Session.{Dispatch,Undo,Redo}`, and `playback.DefaultPlaybackCompiler.Compile` + `playback.MarshalPlan` (`SetEscapeHTML(false)`).
- **Browser WASM Client & Loader (`web/src/core-client/wasmClient.ts`, `wasmLoader.ts`):** Unmodified. `WasmScoreCoreClient` already passes `Command` JSON through `WasmCommandBridge.call("dispatch", ...)` and applies `fullScore` via `this.cache.replace` or `delta` via `this.cache.applyDelta`. Build-time `?v=<sha256>` cache-busting on `jiwa-core.wasm` and `wasm_exec.js` (`AGENTS.md` §1.3) remains intact.
- **Wave 2 & Epic 4 Consumers (Out of Scope):** `web/src/playback/**` consumes `PartTimbrePlan`, `BuiltinTimbrePresetID`, `PlaybackPlan.partTimbres`, and `PlaybackPort.auditionChord(..., timbre?)` in Wave 2; `web/src/editor/**` consumes `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, `ScoreDTO.customTimbres`, and `PartDTO.timbre` in Epic 4.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (`ISP <= 4`, `DIP`)

All narrow core-client ports obey `ISP <= 4` and are owned by their consumers (`web/src/core-client/types.ts`):

| Package | Interface | Methods | ISP Budget | Wave 1 Change |
| :--- | :--- | :--- | :---: | :--- |
| `web_core_client` | `DeltaScoreCache` | `current`, `applyDelta`, `replace` | `3 / 4` | Behavior fix in `ImmutableDeltaScoreCache.applyDelta` |
| `web_core_client` | `WasmCommandBridge` | `call`, `isReady`, `release` | `3 / 4` | Unchanged |
| `web_core_client` | `WasmRuntimeLoader` | `load`, `dispose` | `2 / 4` | Unchanged |

> **Pre-existing Cross-Domain Facade Note (`coding-ontology/v1` — Bubble, Don't Hijack):** `PlaybackPort` (`web/src/contracts/playback.ts`) and `ScoreCorePort` (`web/src/contracts/ports.ts`) are pre-existing wide facades shared with untouched `web/src/editor/**` and `web/src/playback/**`. Wave 1 makes only the additive trailing optional parameter change on `PlaybackPort.auditionChord` required by `04a-trd-i-c4.md` without refactoring unrelated port shapes outside the blast radius.

### 4.2 Exact TypeScript Wire Schemas & Go Parity Mapping

#### `web/src/contracts/score.ts`

```ts
export type BuiltinTimbrePresetID =
  | "choir-aah"
  | "choir-ooh"
  | "choir-eeh"
  | "choir-hum"
  | "grand-piano"
  | "felt-piano"
  | "electric-piano"
  | "bowed-strings"
  | "pizzicato-strings"
  | "clarinet"
  | "flute"
  | "oboe"
  | "french-horn"
  | "pipe-organ";

export type TimbrePresetID = BuiltinTimbrePresetID | (string & {});

export interface TimbreShape {
  readonly brightnessPct?: number;       // integer 0..100
  readonly attackMs?: number;            // integer 1..500
  readonly releaseMs?: number;           // integer 10..2000
  readonly vibratoDepthCents?: number;   // integer 0..50
  readonly vibratoRateTenthsHz?: number; // integer 0..100 (0.0..10.0 Hz)
  readonly warmthPct?: number;           // integer 0..100
  readonly vowelMorphPct?: number;       // integer 0..100
}

export interface PartTimbre {
  readonly presetId: TimbrePresetID;
  readonly shape?: TimbreShape;
}

export interface CustomTimbrePreset {
  readonly id: string; // bare slug ^[a-z0-9][a-z0-9-]{0,39}$
  readonly name: string;
  readonly basePresetId: TimbrePresetID;
  readonly shape?: TimbreShape;
}

// Additive optional properties on existing interfaces:
// PartDTO:  readonly timbre?: PartTimbre;
// ScoreDTO: readonly customTimbres?: readonly CustomTimbrePreset[];
```

#### `web/src/contracts/commands.ts`

```ts
// Extend existing AddPart variant in Command union:
  | {
      readonly type: "AddPart";
      readonly role: PartRole;
      readonly name: string;
      readonly shortName: string;
      readonly clefs: readonly ClefKind[];
      readonly transpose?: PartTranspositionDTO;
      readonly timbre?: PartTimbre;
    }

// Append three timbre variants to Command union:
  | {
      readonly type: "SetPartTimbre";
      readonly partId: string;
      readonly timbre: PartTimbre | null; // explicit null clears override
    }
  | {
      readonly type: "SaveCustomTimbre";
      readonly preset: CustomTimbrePreset;
    }
  | {
      readonly type: "DeleteCustomTimbre";
      readonly id: string; // bare slug matching CustomTimbrePreset.id
    };
```

#### `web/src/contracts/playback.ts`

```ts
export interface PartTimbrePlan {
  readonly partId: string;
  readonly presetId: TimbrePresetID;
  readonly basePresetId: TimbrePresetID;
  readonly instrument: InstrumentKind;
  readonly midiProgram: number;         // integer 1..128
  readonly brightnessPct: number;       // integer 0..100
  readonly attackMs: number;            // integer 1..500
  readonly releaseMs: number;           // integer 10..2000
  readonly vibratoDepthCents: number;   // integer 0..50
  readonly vibratoRateTenthsHz: number; // integer 0..100
  readonly warmthPct: number;           // integer 0..100
  readonly vowelMorphPct: number;       // integer 0..100
}

// Additive optional property on PlaybackPlan:
// readonly partTimbres?: readonly PartTimbrePlan[];

// Additive trailing optional parameter on PlaybackPort:
// auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void;
```

#### `web/src/contracts/index.ts`

Re-export `BuiltinTimbrePresetID`, `CustomTimbrePreset`, `PartTimbre`, `TimbrePresetID`, `TimbreShape` from `./score` and `PartTimbrePlan` from `./playback`.

#### Go-to-TypeScript Field Parity Matrix

| Go Source Struct & Field | Go JSON Tag | TypeScript Interface & Property | Inclusive Integer Bounds / Grammar |
| :--- | :--- | :--- | :--- |
| `score.TimbreShape.BrightnessPct` | `brightnessPct,omitempty` | `TimbreShape.brightnessPct?` | `0..100` |
| `score.TimbreShape.AttackMs` | `attackMs,omitempty` | `TimbreShape.attackMs?` | `1..500` |
| `score.TimbreShape.ReleaseMs` | `releaseMs,omitempty` | `TimbreShape.releaseMs?` | `10..2000` |
| `score.TimbreShape.VibratoDepthCents` | `vibratoDepthCents,omitempty` | `TimbreShape.vibratoDepthCents?` | `0..50` |
| `score.TimbreShape.VibratoRateTenthsHz` | `vibratoRateTenthsHz,omitempty` | `TimbreShape.vibratoRateTenthsHz?` | `0..100` |
| `score.TimbreShape.WarmthPct` | `warmthPct,omitempty` | `TimbreShape.warmthPct?` | `0..100` |
| `score.TimbreShape.VowelMorphPct` | `vowelMorphPct,omitempty` | `TimbreShape.vowelMorphPct?` | `0..100` |
| `score.PartTimbre.{PresetID,Shape}` | `presetId`, `shape,omitempty` | `PartTimbre.{presetId,shape?}` | Built-in 14 or `custom:<slug>` |
| `score.CustomTimbrePreset.{ID,Name,BasePresetID,Shape}` | `id`, `name`, `basePresetId`, `shape,omitempty` | `CustomTimbrePreset.{id,name,basePresetId,shape?}` | `id`: `^[a-z0-9][a-z0-9-]{0,39}$`; `name`: `1..80` runes |
| `score.Part.Timbre` | `timbre,omitempty` | `PartDTO.timbre?` | Optional `PartTimbre` |
| `score.Score.CustomTimbres` | `customTimbres,omitempty` | `ScoreDTO.customTimbres?` | Optional `readonly CustomTimbrePreset[]` |
| `score.SetPartTimbreCommand.{PartID,Timbre}` | `partId`, `timbre` | `SetPartTimbre.{partId,timbre}` | `timbre: PartTimbre \| null` |
| `score.SaveCustomTimbreCommand.Preset` | `preset` | `SaveCustomTimbre.preset` | `CustomTimbrePreset` |
| `score.DeleteCustomTimbreCommand.ID` | `id` | `DeleteCustomTimbre.id` | Bare custom slug |
| `score.AddPartCommand.Timbre` | `timbre,omitempty` | `AddPart.timbre?` | Optional `PartTimbre` |
| `playback.PartTimbrePlan` (12 fields) | Exact 12 camelCase keys | `PartTimbrePlan` (12 required keys) | `midiProgram`: `1..128` + 7 shape bounds |
| `playback.Plan.PartTimbres` | `partTimbres,omitempty` | `PlaybackPlan.partTimbres?` | Optional `readonly PartTimbrePlan[]` |

### 4.3 `ImmutableDeltaScoreCache.applyDelta` Exact Fix Contract

In `web/src/core-client/deltaCache.ts`, construct `nextScore` with a conditional spread so tri-state `customTimbres` fidelity holds without ever synthesizing an empty array when absent:

```ts
const nextScore: ScoreDTO = {
  schemaVersion: prev.schemaVersion,
  nextId: delta.nextId,
  metadata: delta.metadata ?? prev.metadata,
  measureMap: nextMeasureMap,
  parts: nextParts,
  spans: delta.spansChanged ? (delta.spans ?? []) : prev.spans,
  ...(prev.customTimbres !== undefined ? { customTimbres: prev.customTimbres } : {}),
};
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `wasm-contracts` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new Go or npm dependencies (`go.mod`, `go.sum`, `web/package.json` untouched) |
| **III. Config & IV. Backing Services** | Zero secrets, env vars, or external endpoints; pure compile-time types and local in-memory cache |
| **V. Build/Release/Run Parity** | `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` produces deterministic `jiwa-core.wasm` `< 2,621,440` B gzipped; `?v=<sha256>` cache-busting prevents JS-to-WASM skew |
| **VI. Stateless Processes** | TypeScript wire contracts are stateless compile-time types; `ImmutableDeltaScoreCache.applyDelta` is a pure deterministic projection of `(prev, delta)` |
| **IX. Disposability & X. Dev/Prod Parity** | `cmd/jiwa-wasm/protocol_test.go` tests the exact `BridgeHandler` JSON envelope compiled into WASM; Vitest tests run headlessly in milliseconds |
| **XI. Logs & 12-Factor Agent** | Zero console/stdout writes; deterministic `partId`s, structured `DomainError` codes, and reproducible CLI/Vitest/Go oracles |

---

## 6. Domain Design Patterns & Behavioral Richness

Every runtime component in `wasm-contracts` encapsulates explicit domain invariants behind cohesive behavioral methods (zero anemic `0`-method core service/entity classes; wire DTOs are explicitly `readonly` data-transfer boundaries):

1. **Copy-on-Write Cache Entity / Immutable Reducer (`ImmutableDeltaScoreCache` implementing `DeltaScoreCache`):**
   - Encapsulates private `snapshot: ScoreDTO | null` behind three invariant-enforcing methods (`current()`, `replace(score)`, `applyDelta(delta)`).
   - Enforces non-null initialization guards, `O(k)` structural sharing across 300-bar scores, measure-index renumbering on `measureOrderChanged`, `PartDTO.timbre` retention, and tri-state `ScoreDTO.customTimbres` preservation without ever mutating `prev`.
2. **Consumer-Owned Segregated Ports (`DeltaScoreCache` [3 methods], `WasmCommandBridge` [3 methods], `WasmRuntimeLoader` [2 methods]):**
   - Isolates `WasmScoreCoreClient` from storage and WASM host mechanics under `ISP <= 4` and `DIP`, enabling deterministic unit testing with in-memory fakes (`wasmClient.test.ts`, `deltaCache.test.ts`).
3. **Discriminated Command Union & Value-Object Wire Mirror (`Command`, `PartTimbre`, `TimbreShape`, `CustomTimbrePreset`, `PartTimbrePlan` + `Rational` Shared Kernel):**
   - Maps Go Core's rich behavioral Value Objects (`pkg/core/score/timbre.go`, `pkg/core/playback/instrument.go`) and Command objects (`pkg/core/score/command_timbre.go`) 1:1 into strictly `readonly` TypeScript contracts so neither Wave 2 (`web-playback-dsp`) nor Epic 4 (`web-editor`) can pass malformed payloads or mutate AST state directly (`AGENTS.md` Option B).
4. **Protocol Bridge Facade (`BridgeHandler` in `cmd/jiwa-wasm/protocol.go`):**
   - Routes all WASM mutations exclusively through `score.UnmarshalCommand` -> `session.Session` (never mutating `Score` fields directly), guaranteeing atomic undo/redo symmetry, automatic `FullScore` vs. compact `Delta` framing, and deterministic `CompilePlayback` JSON output.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/wasm-contracts/06-software.md`, reject immediately if **any** of the following occur:

- Missing or misspelled preset ID in `BuiltinTimbrePresetID` (must match all 14 exact IDs), missing key among the 12 required keys of `PartTimbrePlan`, optional instead of nullable `SetPartTimbre.timbre: PartTimbre | null`, or missing barrel re-export in `web/src/contracts/index.ts`.
- `deltaCache.ts` coalesces absent `customTimbres` to `[]` (`prev.customTimbres ?? []`) OR drops explicit `[]` (e.g., `prev.customTimbres?.length ? ...`), OR mutates `prev`.
- Any edit to frozen/out-of-scope paths (`pkg/core/**`, `cmd/jiwa-wasm/protocol.go`, `web/src/playback/**`, `web/src/editor/**`, `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, etc.).
- `bizwf ontology check --json` reports any diagnostic or import-boundary violation.
- `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` fails or gzipped `jiwa-core.wasm` is `>= 2,621,440` bytes.
- `go test -race -count=1 ./cmd/jiwa-wasm/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, or `./scripts/goal-timbre-oracle.sh` Check 7 (`check:wasm-build-and-contracts`) fails.

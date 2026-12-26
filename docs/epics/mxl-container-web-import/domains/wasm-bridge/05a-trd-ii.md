# 05a. TRD II — Domain & Essential Complexity Design (`wasm-bridge`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)
> **Bounded Domain:** `wasm-bridge` (Wave 2 — depends on Wave 1 `musicxml-core`; unlocks Wave 3 `web-editor-import`)
> **Upstream Gates Verified:** `01-destination-document.md` (`approved`), `02b-epic-prd.md` (`approved`), `03c-test-fixtures.md` (`approved`), `04a-trd-i-c4.md` (`approved_by: human`; `04b` not required), `docs/ontology.cue` (read-only)
> **Owner:** `tech-lead-domain` (`wasm-bridge`) | **State Diagram:** `state_diagram_needed: false`
> **Exclusive Write Scope:** `cmd/jiwa-wasm/**`, `web/src/contracts/ports.ts`, `web/src/core-client/**`, `web/public/jiwa-core.wasm`

---

## In Three Sentences

Compressed MusicXML archives are binary ZIP files, yet our browser bridge sends every import as a UTF-8 string that corrupts bytes above `0x7F` and lacks pre-allocation size guards. This design widens the import bridge to accept raw binary arrays alongside text strings, enforces `1 B` to `32 MiB` bounds before copying bytes into Go, and keeps `jiwa-core.wasm` under `2.5 MB` gzipped. Because the browser binary embeds the Go parser and unlocks the editor's port signature, this domain ships in Wave 2.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Core Purpose** | Lossless binary `.mxl` transfer across JS and Go WASM with CLI parity |
| **Wire Widening** | Accept `string` or `Uint8Array` on `importMusicXml`; zero new bridge methods |
| **OOM Guard** | Enforce `1 B` to `32 MiB` ceiling before Go slice allocation or string copy |
| **Session Safety** | Failed imports preserve active score, history metadata, and diagnostics |
| **Payload & Cache** | `gzip -9 jiwa-core.wasm` under `2.5 MB` with SHA-256 `?v=` query hash |
| **State Diagram** | `state_diagram_needed: false` (stateless transport boundary over `Session`) |

---

## Worked Example: Crossing the Bridge with `mozart-k155-mvt1.mxl`

Follow arranger "Budi" importing `mozart-k155-mvt1.mxl` (`18,428 B`, 4 parts, 119 bars) after the editor picker reads raw file bytes:

1. **Client call:** `WasmScoreCoreClient.importMusicXml` receives the `18,428`-byte `Uint8Array` and forwards the exact reference through `GlobalWasmCommandBridge` with zero text decoding.
2. **Pre-allocation check:** The Go WASM wrapper detects `Uint8Array`, reads `byteLength` (`18,428`), and checks `1 <= 18,428 <= 33,554,432` before allocating Go memory.
3. **Lossless byte copy:** Go allocates one `18,428`-byte slice, copies raw bytes with `js.CopyBytesToGo`, and verifies all `18,428` bytes copied intact.
4. **Core import & commit:** `BridgeHandler.ImportMusicXMLBytes` invokes Wave 1 `MusicXMLCodec.Import`, loads the validated score into `Session`, and returns a compact JSON `DispatchResponse` with `fullScore` and sorted warnings.
5. **Cache update:** `WasmScoreCoreClient` updates `historyMeta` and replaces the `ImmutableDeltaScoreCache` snapshot, matching native `jiwa-cli` output byte-for-byte.

---

## 1. First-Principles Domain Invariants

Before referencing `syscall/js`, Vitest, or Vite, `wasm-bridge` enforces **six irreducible transport and session-safety invariants**.

> **State Diagram Omission (`state_diagram_needed: false`):** Binary import across `wasm-bridge` is a stateless request/response boundary (`validate -> copy -> import -> replace or leave unchanged`). It introduces zero new lifecycle states beyond the existing `Session` aggregate, so no `05a-wasm-bridge-state.excalidraw` is authored.

### 1.1 Irreducible Truths & Formal Transition Law

The bridge models each import invocation as an atomic state transition over the live `BridgeState = (Session, HistoryMeta, ScoreCache)`:

```text
Import : BridgeState_t x RawInput ->
    (BridgeState_{t+1} x DispatchResponse{ok: true, fullScore, warnings, history, diagnostics})
  U (BridgeState_t     x DispatchResponse{ok: false, error: ErrUnsupportedMusicXML, history, diagnostics})
```

1. **Bit-Exact Binary Fidelity (`FX-6.1`):** Every byte in `[0x00..0xFF]` inside a JS `Uint8Array` (including sub-array views with non-zero `byteOffset` and Node `Buffer` subclasses) MUST arrive in Go bit-identical to `os.ReadFile` in `jiwa-cli`. UTF-8 string conversion is strictly forbidden on the binary path.
2. **Pre-Allocation OOM Ceiling (`FX-6.3`, `FX-6.4`, `FX-6.7`):** Both `Uint8Array` (`byteLength`) and `string` (`Length()`) inputs MUST satisfy `1 <= length <= 33,554,432` (`32 MiB`) *before* Go allocates `make([]byte, n)` or materializes `arg.String()`. Multi-byte UTF-8 expansion is re-checked against `32 MiB` before invoking `MusicXMLCodec.Import`.
3. **Zero-Mutation & Non-Poisoning Error Guarantee (`FX-6.5`, `FX-6.6`):** Any invalid argument (`null`, `undefined`, number, plain object, empty array, oversized payload, short copy, or corrupt ZIP) returns `{ ok: false, error: { code: "ErrUnsupportedMusicXML", ... }, history, diagnostics }`. Crucially, JS-boundary rejections MUST include live `history` and `diagnostics` from `BridgeHandler`, ensuring `WasmScoreCoreClient` never overwrites `historyMeta` with `undefined` and subsequent valid imports succeed cleanly.
4. **Backward Compatibility & Cross-Wave Type Safety (`FX-6.2`):** Existing `string` callers remain 100% supported via `ImportMusicXML(rawXML string)` delegating to `ImportMusicXMLBytes([]byte(rawXML))`. Widening `ScoreCorePort.importMusicXml` in `web/src/contracts/ports.ts` preserves compile-time assignability with Wave 3's `ScoreInteropPort` and `FakeScoreCore` without touching `web/src/editor/**`.
5. **CLI↔WASM Byte-Identical Parity (`FX-7.2`, `FX-7.3`):** Given identical `.mxl` corpus bytes (`bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`), `WasmScoreCoreClient` and `jiwa-cli` MUST produce byte-identical canonical `.jiwa.json`, sorted warnings (`warnings ?? []`), `PlaybackPlan` (humanized and clean), `LintDiagnostic[]`, `exportMusicXml`, and `encodeRehearsalLink` results (including identical `ErrPayloadTooLarge` errors when a score exceeds `4096` chars).
6. **Payload Budget & Cache-Busted Assets (`FX-7.1`, `FX-11`, `AGENTS.md`):** Rebuilt `web/public/jiwa-core.wasm` (`-ldflags="-s -w"`) MUST stay strictly below `2,621,440 B` (`2.5 MB`) under `gzip -9`. Vite builds MUST embed the updated SHA-256 `?v=<sha256>` query parameter for `jiwa-core.wasm` and `wasm_exec.js`.

### 1.2 Input Classification & Rejection Matrix

| JS Input Shape | Pre-Copy Check | Outcome |
| :--- | :--- | :--- |
| `Uint8Array` (`1..32 MiB`) | `byteLength` in bounds | Copy via `js.CopyBytesToGo`, call `ImportMusicXMLBytes` |
| `Uint8Array` (`0 B` or `> 32 MiB`) | Fails before `make([]byte)` | `RejectImport` (`ErrUnsupportedMusicXML`), zero Go alloc |
| `string` (`1..32 MiB` chars) | `Length()` and UTF-8 bytes in bounds | Delegate to `ImportMusicXMLBytes([]byte)` |
| `string` (`0` or `> 32 MiB` chars) | Fails before `.String()` | `RejectImport` (`ErrUnsupportedMusicXML`), zero copy |
| `null`, `undefined`, `number`, `{}` | Fails type guard | `RejectImport` (`ErrUnsupportedMusicXML`), no panic |
| Missing `args[0]` | `len(args) < 1` | `RejectImport` (`ErrUnsupportedMusicXML`), live `history` |
| Disposed bridge (`handler == nil`) | Nil handler guard | Static `ErrUnsupportedMusicXML` error JSON, no panic |

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity lives in two host-agnostic modules that compile and test natively with zero browser DOM, `fetch`, or `syscall/js` dependencies.

### 2.1 Go Protocol Core (`cmd/jiwa-wasm/protocol.go`)

`protocol.go` has no `js && wasm` build tag, so every policy and routing rule runs under `go test -race -count=1 ./cmd/jiwa-wasm/...`.

- **`ImportPayloadPolicy` Value Object:**
  - Immutable configuration holding `MinBytes int` (`1`) and `MaxBytes int` (`32 << 20`, `33,554,432`).
  - `DefaultImportPayloadPolicy() ImportPayloadPolicy` returns the canonical policy.
  - `ValidateLength(n int) error` returns a typed `ErrUnsupportedMusicXML` domain error when `n < p.MinBytes` or `n > p.MaxBytes`.
  - `ValidateBytes(raw []byte) error` delegates to `ValidateLength(len(raw))` for slice validation inside pure Go paths.
- **`BridgeHandler` Protocol Evolution:**
  - Embeds `importPolicy ImportPayloadPolicy` initialized by `NewBridgeHandler()`.
  - **`ImportMusicXMLBytes(raw []byte) string`:** Validates `h.importPolicy.ValidateBytes(raw)` with a flat guard clause, calls `h.xml.Import(raw)`, commits atomically via `h.session.LoadScore(res.Score)`, and returns `DispatchResponse{Ok: true, History, AffectedMeasureIDs, FullScore, Diagnostics, Warnings}`. Any validation or codec error returns `h.errorResponse(err)` with zero session mutation.
  - **`ImportMusicXML(rawXML string) string`:** Single-line delegation to `h.ImportMusicXMLBytes([]byte(rawXML))` so string and binary inputs obey identical rules.
  - **`RejectImport(reason string) string`:** Returns `h.errorResponse(score.NewDomainError(score.ErrUnsupportedMusicXML, reason))` so JS-boundary rejections always serialize current `History` and `Diagnostics`.

### 2.2 TypeScript Core Client (`web/src/core-client/`)

`web_core_client` owns `WasmScoreCoreClient` (canonical entity in `docs/ontology.cue`) and imports only `web_contracts` (`web/src/contracts`).

- **`WasmCallArg` Type Alias (`web/src/core-client/types.ts`):**
  - Defines `export type WasmCallArg = string | Uint8Array;` and re-exports it from `web/src/core-client/index.ts`.
  - Widens `WasmCommandBridge.call(method: WasmMethod, arg?: WasmCallArg): string` while keeping `3` methods (`<= 4` ISP ceiling).
- **`WasmScoreCoreClient` (`web/src/core-client/wasmClient.ts`):**
  - Widens `importMusicXml(rawXml: string | Uint8Array)` to forward `rawXml` directly to `this.requireBridge().call("importMusicXml", rawXml)`.
  - Removes the redundant `rawXMLString` helper (`SHALLOW_WRAPPER` cleanup per `coding-ontology/v1`).
  - Hardens `applyDispatchResponse(raw: string)` to update `this.historyMeta` only when `res.history` is defined, preventing a disposed-bridge error envelope from corrupting cached metadata.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All runtime-specific FFI, browser loading, and WASM packaging details stay strictly isolated behind ports.

### 3.1 Go `syscall/js` FFI Adapter (`cmd/jiwa-wasm/main.go`)

`main.go` (`//go:build js && wasm`) owns JS global marshaling and stays thin via flat guard clauses (`nesting <= 2`, `fn <= 35 LOC`):

1. **Cached Constructor:** Read `uint8ArrayCtor := js.Global().Get("Uint8Array")` once at boot in `main()`.
2. **Boundary Extractor (`extractImportBytes`):**
   - Check `arg.Type() == js.TypeObject && !arg.IsNull() && arg.InstanceOf(uint8ArrayCtor)`:
     - Read `byteLen := arg.Get("byteLength").Int()`.
     - Guard `if err := policy.ValidateLength(byteLen); err != nil { return nil, err }` *before* `make([]byte, byteLen)`.
     - Allocate `buf := make([]byte, byteLen)`, run `copied := js.CopyBytesToGo(buf, arg)`, and guard `if copied != byteLen` returning `ErrUnsupportedMusicXML`.
     - Return `buf, nil`.
   - Else check `arg.Type() == js.TypeString`:
     - Guard `if err := policy.ValidateLength(arg.Length()); err != nil { return nil, err }` *before* `arg.String()`.
     - Convert `raw := []byte(arg.String())`, re-check `policy.ValidateBytes(raw)` (guards multi-byte UTF-8 expansion above `32 MiB`), and return `raw, nil`.
   - Else return `nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "importMusicXml expects string or Uint8Array")`.
3. **Bridge Registration (`__jiwaCore.importMusicXml`):**
   - Guard `if handler == nil` -> return static disposed `ErrUnsupportedMusicXML` JSON.
   - Guard `if len(args) < 1` -> return `handler.RejectImport("missing musicxml payload")`.
   - Extract bytes with `extractImportBytes`; on error return `handler.RejectImport(err.Error())`; otherwise return `handler.ImportMusicXMLBytes(raw)`.

### 3.2 Browser WASM Loader & Asset Pipeline

- **`web/src/core-client/wasmLoader.ts`:**
  - Widens `RawGlobalBridge` to `Record<WasmMethod, (arg?: WasmCallArg) => string>` and `GlobalWasmCommandBridge.call` to `(method: WasmMethod, arg?: WasmCallArg): string`.
  - Keeps `appendVersionQuery`, `WebAssembly.instantiateStreaming` fallback, and `dispose()` cleanup untouched.
- **WASM Build & Cache-Busting (`web/public/jiwa-core.wasm` + `web/vite.config.ts`):**
  - Rebuild binary via `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`.
  - `vite.config.ts` computes the 12-hex SHA-256 prefix at build time (`__JIWA_WASM_HASH__`), embedding `./jiwa-core.wasm?v=<sha256>` in `web/dist/` automatically.

### 3.3 Real WASM Parity Harness (`web/src/core-client/__tests__/gate2Parity.test.ts`)

- Preserves the `60_000ms` `beforeAll` hook timeout for cold `go build ./cmd/jiwa-cli` runners (`FX-7.4`).
- Widens the test `WasmRuntimeLoader` mock wrapper's `call(method, arg?: WasmCallArg)` to pass `Uint8Array` directly into `globalThis.__jiwaCore`.
- Adds **binary negative/OOM test cases (`FX-6.1`–`FX-6.7`)** against the real instantiated `jiwa-core.wasm` (including corrupt bytes followed immediately by `bach-bwv1.6.mxl` verifying zero poisoned state).
- Adds **`.mxl` CLI↔WASM parity test cases (`FX-7.2`, `FX-7.3`)** for `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl` comparing `exportJson`, `warnings ?? []`, `compilePlayback` (`humanize: true` and `false`), `lint`, `exportMusicXml`, and `encodeRehearsalLink` (supporting both `{ ok: true, hash }` and `{ ok: false, error: ErrPayloadTooLarge }` parity against `jiwa-cli encode-link` stderr).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 TypeScript Port Contracts

```ts
// web/src/contracts/ports.ts (widened signature on ScoreCorePort; zero new methods)
export interface ScoreCorePort {
  // ... unchanged methods ...
  importMusicXml(
    rawXml: string | Uint8Array,
  ): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] };
  // ... unchanged methods ...
}

// web/src/core-client/types.ts (ISP <= 3 methods per interface)
export type WasmCallArg = string | Uint8Array;

export interface WasmCommandBridge {
  call(method: WasmMethod, arg?: WasmCallArg): string;
  isReady(): boolean;
  release(): void;
}
```

### 4.2 Go Bridge Core Signatures (`cmd/jiwa-wasm/protocol.go`)

```go
const (
	MinWasmImportBytes = 1
	MaxWasmImportBytes = 32 << 20 // 32 MiB
)

type ImportPayloadPolicy struct {
	MinBytes int
	MaxBytes int
}

func DefaultImportPayloadPolicy() ImportPayloadPolicy
func (p ImportPayloadPolicy) ValidateLength(n int) error
func (p ImportPayloadPolicy) ValidateBytes(raw []byte) error

func (h *BridgeHandler) ImportMusicXMLBytes(raw []byte) string
func (h *BridgeHandler) ImportMusicXML(rawXML string) string
func (h *BridgeHandler) RejectImport(reason string) string
```

### 4.3 SOLID & ISP Compliance Audit

| Interface or Type | Owner Package | Methods | SOLID Check |
| :--- | :--- | :---: | :--- |
| `WasmCommandBridge` | `web/src/core-client` | `3` | ISP `<= 4`; isolates `globalThis.__jiwaCore` behind consumer port |
| `WasmRuntimeLoader` | `web/src/core-client` | `2` | ISP `<= 4`; DIP allows Vitest fake loaders without WASM runtime |
| `DeltaScoreCache` | `web/src/core-client` | `3` | ISP `<= 4`; isolates immutable snapshot replacement & delta splicing |
| `ScoreCorePort` | `web/src/contracts` | facade | Sliced into four `<= 4`-method consumer ports in `web/src/editor` |
| `ImportPayloadPolicy` | `cmd/jiwa-wasm` | `2` | SRP single boundary-limit authority shared by `main.go` and `protocol.go` |

### 4.4 Wire JSON Envelope Schema (`importMusicXml`)

**Success (`ok: true`):**
```json
{
  "ok": true,
  "history": { "revision": 0, "cleanRevision": 0, "isDirty": false, "canUndo": false, "canRedo": false },
  "affectedMeasureIds": ["m_1", "..."],
  "fullScore": { "schemaVersion": "2.0", "...": "..." },
  "diagnostics": [],
  "warnings": [{ "code": "WarnUnsupportedElement", "measureNumber": 1, "partName": "Violin I", "element": "grace", "message": "..." }]
}
```
*(Note: Go's `omitempty` omits `"warnings"` when empty; consumers normalize `res.warnings ?? []`.)*

**Failure (`ok: false`):**
```json
{
  "ok": false,
  "history": { "revision": 1, "cleanRevision": 0, "isDirty": true, "canUndo": true, "canRedo": false },
  "diagnostics": [],
  "error": { "code": "ErrUnsupportedMusicXML", "message": "import payload size 33554433 exceeds 1..33554432 byte limit" }
}
```

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `wasm-bridge` |
| :--- | :--- |
| **I & II. Codebase & Deps** | Zero external Go or JS dependencies added; uses Go stdlib `syscall/js` and native browser `Uint8Array` |
| **III. Config** | Runtime asset URLs inject build-time SHA-256 hashes via Vite `define` (`WasmRuntimeConfig` overrides for tests) |
| **V. Build, Release, Run** | Deterministic WASM build (`-ldflags="-s -w"`) verified `< 2.5 MB` gz and content-hashed into `web/dist/` |
| **VI. Stateless Processes** | `extractImportBytes` and `ImportPayloadPolicy` are pure and stateless; active score state lives solely in `Session` |
| **IX. Disposability** | `dispose()` releases every `js.Func` via `sync.Once`, deletes `globalThis.__jiwaCore`, and exits the WASM goroutine cleanly |
| **X. Dev / Prod Parity** | `gate2Parity.test.ts` proves byte-identical `.mxl` results between native `jiwa-cli` and browser `jiwa-core.wasm` |
| **XI. Logs & Diagnostics** | Zero `fmt.Print` stdout noise in Go; structured `DomainError` and sorted `MusicXMLWarning[]` cross the typed JSON boundary |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core type in `wasm-bridge` owns cohesive behavior (`>= 2` concrete patterns; zero anemic `0`-method domain structs):

- **Aggregate Root Delegation (`session.Session` via `BridgeHandler`):** `BridgeHandler` never mutates `Score` fields directly. Every successful binary import commits transactionally through `Session.LoadScore(res.Score)`, resetting undo/redo stacks atomically and preserving prior state on any validation error.
- **Value Object (`ImportPayloadPolicy`):** Encapsulates the `1 B` to `32 MiB` boundary invariant with behavioral methods `ValidateLength(int)` and `ValidateBytes([]byte)` reused across both JS FFI pre-allocation checks and native Go unit tests.
- **Port & Adapter (`WasmCommandBridge` / `GlobalWasmCommandBridge` & `WasmRuntimeLoader` / `BrowserWasmLoader`):** Decouples `WasmScoreCoreClient` from `globalThis.__jiwaCore` and `WebAssembly.instantiateStreaming`, enabling fast, deterministic fake-bridge unit tests (`wasmClient.test.ts`) alongside real WASM parity tests (`gate2Parity.test.ts`).
- **Immutable Read-Side Cache (`ImmutableDeltaScoreCache`):** Encapsulates structural sharing (`applyDelta`) and atomic replacement (`replace`) so `getScore()` completes in zero WASM crossings and never exposes partially mutated scores after a failed `.mxl` import.

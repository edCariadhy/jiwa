# 05b. Implementation Task DAG — `wasm-bridge` (`mxl-container-web-import`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)
> **Bounded Domain:** `wasm-bridge` (Wave 2)
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)
> **Exclusive Write Scope:** `cmd/jiwa-wasm/**`, `web/src/contracts/ports.ts`, `web/src/core-client/**`, `web/public/jiwa-core.wasm`
> **Must Never Touch:** `pkg/core/**`, `web/src/editor/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **WB-01** | Go Protocol Core: `ImportPayloadPolicy`, `ImportMusicXMLBytes`, `RejectImport` & Native Tests | `[]` | `AC-6`, `FX-6.2`, `FX-6.3`, `FX-6.4`, `FX-6.6` |
| **WB-02** | Go `syscall/js` Binary FFI Adapter: Cached `Uint8Array`, Pre-Alloc Guard & `js.CopyBytesToGo` | `["WB-01"]` | `AC-6`, `FX-6.1`–`FX-6.7` |
| **WB-03** | TypeScript Contracts & Core Client Binary Widening + Unit Tests | `[]` | `AC-6`, `AC-11`, `FX-6.1`, `FX-6.2` |
| **WB-04** | Rebuild `web/public/jiwa-core.wasm` + Verify `< 2.5 MB` Gzip Budget & `?v=<sha256>` Bundle | `["WB-02", "WB-03"]` | `AC-7`, `AC-11`, `FX-7.1`, `FX-11` |
| **WB-05** | Real WASM Binary Negative/OOM Suite & CLI↔WASM `.mxl` Byte Parity (`gate2Parity.test.ts`) | `["WB-04"]` | `AC-6`, `AC-7`, `FX-6.1`–`FX-6.7`, `FX-7.1`–`FX-7.4` |

> **Cross-Wave Precondition (Wave 1 -> Wave 2):** `WB-01`, `WB-02`, and `WB-03` have zero runtime dependency on Wave 1's `.mxl` unzip implementation and can execute in parallel (`WB-01` alongside `WB-03`). **`WB-04` and `WB-05` require Wave 1 (`musicxml-core`) to be merged on `main`** so the rebuilt `web/public/jiwa-core.wasm` embeds `.mxl` container extraction and passes `FX-7.2` / `FX-7.3` on `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`. If Wave 1 has not yet merged when SWE reaches `WB-04`, escalate via `bizwf block --epic mxl-container-web-import --artifact software --domain wasm-bridge --reason "Waiting on Wave 1 musicxml-core merge"`.

---

## 2. Detailed Task Specifications

### `WB-01` — Go Protocol Core: `ImportPayloadPolicy`, `ImportMusicXMLBytes`, `RejectImport` & Native Tests
- **`deps`:** `[]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/protocol.go`
  - `cmd/jiwa-wasm/protocol_test.go`
- **Implementation Requirements:**
  - Add `MinWasmImportBytes = 1` and `MaxWasmImportBytes = 32 << 20` (`33,554,432 B`) constants and the `ImportPayloadPolicy` value object (`MinBytes`, `MaxBytes`) with `DefaultImportPayloadPolicy()`, `ValidateLength(n int) error`, and `ValidateBytes(raw []byte) error` returning `score.NewDomainError(score.ErrUnsupportedMusicXML, ...)` on out-of-range lengths.
  - Store `importPolicy ImportPayloadPolicy` on `BridgeHandler` initialized in `NewBridgeHandler()`.
  - Add `BridgeHandler.ImportMusicXMLBytes(raw []byte) string`: validate `h.importPolicy.ValidateBytes(raw)` with a flat guard clause, call `h.xml.Import(raw)`, load via `h.session.LoadScore(res.Score)`, and return `DispatchResponse{Ok: true, History, AffectedMeasureIDs, FullScore, Diagnostics, Warnings}` (or `h.errorResponse(err)` with zero session mutation).
  - Refactor `BridgeHandler.ImportMusicXML(rawXML string) string` to delegate directly to `h.ImportMusicXMLBytes([]byte(rawXML))`.
  - Add `BridgeHandler.RejectImport(reason string) string` returning `h.errorResponse(score.NewDomainError(score.ErrUnsupportedMusicXML, reason))` so JS-boundary errors always include live `history` and `diagnostics`.
  - Add unit tests in `cmd/jiwa-wasm/protocol_test.go` verifying:
    - `ImportPayloadPolicy.ValidateLength` boundary cases (`0`, `1`, `32 MiB`, `32 MiB + 1`).
    - `ImportMusicXMLBytes` success on valid MusicXML bytes and backward compatibility via `ImportMusicXML(string)`.
    - `ImportMusicXMLBytes(nil)` / `ImportMusicXMLBytes([]byte{})` / corrupt bytes (`PK\x03\x04\xff\x00\xfe`) return `ok: false`, `error.code == "ErrUnsupportedMusicXML"`, non-empty live `history`, and leave active session score & history untouched on subsequent calls.
    - `RejectImport` preserves active session state and includes live `history` and `diagnostics`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./cmd/jiwa-wasm/...
  ```
- **`done_when`:** All existing and new native `cmd/jiwa-wasm` protocol tests pass with `-race`; `ImportPayloadPolicy` enforces `1..32 MiB` bounds; failed imports leave session state byte-for-byte unchanged.

---

### `WB-02` — Go `syscall/js` Binary FFI Adapter: Cached `Uint8Array`, Pre-Alloc Guard & `js.CopyBytesToGo`
- **`deps`:** `["WB-01"]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/main.go`
- **Implementation Requirements:**
  - Cache `uint8ArrayCtor := js.Global().Get("Uint8Array")` once at boot in `main()`.
  - Extract a flat guard-clause helper `extractImportBytes(arg js.Value, uint8ArrayCtor js.Value, policy ImportPayloadPolicy) ([]byte, error)` (`<= 35 LOC`, nesting `<= 2`):
    - If `arg.Type() == js.TypeObject && !arg.IsNull() && arg.InstanceOf(uint8ArrayCtor)`:
      - Read `byteLen := arg.Get("byteLength").Int()`.
      - Check `policy.ValidateLength(byteLen)` **before** allocating `make([]byte, byteLen)`.
      - Allocate `buf := make([]byte, byteLen)` and copy with `copied := js.CopyBytesToGo(buf, arg)`.
      - Reject if `copied != byteLen` with `ErrUnsupportedMusicXML`.
      - Return `buf, nil`.
    - If `arg.Type() == js.TypeString`:
      - Check `policy.ValidateLength(arg.Length())` **before** calling `arg.String()`.
      - Convert `raw := []byte(arg.String())` and verify `policy.ValidateBytes(raw)` (guards multi-byte UTF-8 expansion `> 32 MiB`).
      - Return `raw, nil`.
    - Otherwise return `ErrUnsupportedMusicXML` (`"importMusicXml expects string or Uint8Array"`).
  - Update the registered `importMusicXml` callback in `main.go`:
    - If `handler == nil`, return disposed `ErrUnsupportedMusicXML` JSON.
    - If `len(args) < 1`, return `handler.RejectImport("missing musicxml payload")`.
    - Call `extractImportBytes`; on error return `handler.RejectImport(err.Error())`; on success return `handler.ImportMusicXMLBytes(raw)`.
- **`oracle`:**
  ```bash
  GOOS=js GOARCH=wasm go vet ./cmd/jiwa-wasm/... && GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-wb02.wasm ./cmd/jiwa-wasm && rm -f /tmp/jiwa-core-wb02.wasm
  ```
- **`done_when`:** `cmd/jiwa-wasm` passes `GOOS=js GOARCH=wasm go vet` and compiles cleanly to WASM with zero nested error pyramids and pre-allocation bounds enforced before any `make([]byte)` or `.String()` call.

---

### `WB-03` — TypeScript Contracts & Core Client Binary Widening + Unit Tests
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/ports.ts`
  - `web/src/core-client/types.ts`
  - `web/src/core-client/index.ts`
  - `web/src/core-client/wasmClient.ts`
  - `web/src/core-client/wasmLoader.ts`
  - `web/src/core-client/__tests__/wasmClient.test.ts`
- **Implementation Requirements:**
  - In `web/src/contracts/ports.ts`, widen `ScoreCorePort.importMusicXml` to `(rawXml: string | Uint8Array): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] }` (zero new methods).
  - In `web/src/core-client/types.ts`, export `export type WasmCallArg = string | Uint8Array;` and widen `WasmCommandBridge.call(method: WasmMethod, arg?: WasmCallArg): string` (stays at `3` methods). Re-export `WasmCallArg` in `web/src/core-client/index.ts`.
  - In `web/src/core-client/wasmLoader.ts`, widen `RawGlobalBridge` and `GlobalWasmCommandBridge.call` to accept `arg?: WasmCallArg`.
  - In `web/src/core-client/wasmClient.ts`:
    - Widen `importMusicXml(rawXml: string | Uint8Array)` and pass `rawXml` directly to `this.requireBridge().call("importMusicXml", rawXml)`.
    - Remove the dead `rawXMLString` wrapper function.
    - Guard `if (res.history) { this.historyMeta = res.history; }` in `applyDispatchResponse` so error responses missing `history` never overwrite `historyMeta` with `undefined`.
  - In `web/src/core-client/__tests__/wasmClient.test.ts`:
    - Widen mock `calls` and `bridge.call` to `WasmCallArg`.
    - Add unit tests asserting `client.importMusicXml(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]))` passes the exact `Uint8Array` instance untouched (`calls.at(-1)?.arg instanceof Uint8Array` with identical bytes), preserves string compatibility, and leaves `getScore()` and `getHistoryMeta()` intact on `ok: false` (`ErrUnsupportedMusicXML`) responses.
- **`oracle`:**
  ```bash
  (cd web && npm run typecheck && npx vitest run src/core-client/__tests__/wasmClient.test.ts src/core-client/__tests__/deltaCache.test.ts src/editor/domain/__tests__/valueObjects.test.ts)
  ```
- **`done_when`:** `npm run typecheck` passes across the entire `web/` project (zero edits under `web/src/editor/**`); `wasmClient.test.ts`, `deltaCache.test.ts`, and `valueObjects.test.ts` all pass.

---

### `WB-04` — Rebuild `web/public/jiwa-core.wasm` + Verify `< 2.5 MB` Gzip Budget & `?v=<sha256>` Bundle
- **`deps`:** `["WB-02", "WB-03"]` *(plus Wave 1 `musicxml-core` merged on `main`)*
- **`blast_radius`:**
  - `web/public/jiwa-core.wasm`
- **Implementation Requirements:**
  - Confirm Wave 1 `pkg/core/musicxml` `.mxl` extraction is present (`go test -race -count=1 ./pkg/core/musicxml/...`).
  - Rebuild `web/public/jiwa-core.wasm` using `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`.
  - Verify compressed payload size `gzip -9 -c web/public/jiwa-core.wasm | wc -c` is strictly `< 2,621,440` bytes (`2.5 MB`, `FX-7.1`).
  - Run `npm run build` inside `web/` and confirm `web/dist/` embeds `jiwa-core.wasm?v=<12-char-sha256>` matching the newly built `web/public/jiwa-core.wasm` SHA-256 prefix (`FX-11`, `AGENTS.md`).
- **`oracle`:**
  ```bash
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm && \
    test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && \
    (cd web && npm run typecheck && npm run build) && \
    EXPECTED_HASH="$(sha256sum web/public/jiwa-core.wasm | cut -c1-12)" && \
    grep -rnF "jiwa-core.wasm?v=${EXPECTED_HASH}" web/dist/
  ```
- **`done_when`:** `web/public/jiwa-core.wasm` is rebuilt from Wave 1 + Wave 2 sources, compresses below `2,621,440 B` under `gzip -9`, and `web/dist/` references the exact updated `?v=<sha256>` hash.

---

### `WB-05` — Real WASM Binary Negative/OOM Suite & CLI↔WASM `.mxl` Byte Parity (`gate2Parity.test.ts`)
- **`deps`:** `["WB-04"]`
- **`blast_radius`:**
  - `web/src/core-client/__tests__/gate2Parity.test.ts`
- **Implementation Requirements:**
  - Preserve the existing `60_000ms` `beforeAll` hook timeout in `web/src/core-client/__tests__/gate2Parity.test.ts` (`FX-7.4`).
  - Widen the inline `bootRealWasmClient()` `loader` bridge `call(method: WasmMethod, arg?: WasmCallArg)` so binary `Uint8Array` payloads cross into `globalThis.__jiwaCore` untouched.
  - Add Test 5 (`AC-6` / `FX-6.1`–`FX-6.7`) against the live WASM runtime:
    - Valid `Uint8Array` of `testdata/corpus/choral/bach-bwv1.6.mxl` (`7,187 B`) -> `ok: true`, valid score.
    - Valid `string` minimal `<score-partwise>` (`FX-6.2`) -> `ok: true`, 1 part, 1 bar, 1 C4 tone.
    - Empty `new Uint8Array(0)` (`FX-6.3`) -> `ok: false`, `ErrUnsupportedMusicXML`, `history` defined.
    - Oversized `new Uint8Array(32 * 1024 * 1024 + 1)` (`FX-6.4`) -> `ok: false`, `ErrUnsupportedMusicXML`, zero WASM trap.
    - Invalid raw bridge arguments (`null`, `undefined`, `42`, `{}`) (`FX-6.5`) -> `ok: false`, `ErrUnsupportedMusicXML`, `history` defined, zero panic.
    - Oversized JS string `length > 32 MiB` (`FX-6.7`) -> `ok: false`, `ErrUnsupportedMusicXML`, zero trap.
    - Corrupt bytes `new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0xfe])` immediately followed by `bach-bwv1.6.mxl` (`FX-6.6`) -> first returns `ok: false` preserving active score and history, second returns `ok: true` with exact Bach score.
  - Add Test 6 (`AC-7` / `FX-7.2`, `FX-7.3`) proving CLI↔WASM `.mxl` byte parity on both `testdata/corpus/choral/bach-bwv1.6.mxl` and `testdata/corpus/chamber/mozart-k155-mvt1.mxl`:
    - Run `jiwa-cli import-xml <path.mxl>` -> normalize canonical `.jiwa.json` via `jiwa-cli replay` (or `exportJson`), plus `compile-playback`, `compile-playback --no-humanize`, `lint`, `export-xml`, and `encode-link --focus=all` (catching non-zero exit when `ErrPayloadTooLarge` is written to `stderr`).
    - Run `client.importMusicXml(new Uint8Array(readFileSync(mxlPath)))` -> assert `ok === true`, exact `warnings ?? []` equality, byte-identical `exportJson`, `compilePlayback` (humanized & clean), `lint`, `exportMusicXml`, and `encodeRehearsalLink` (matching either `{ ok: true, hash }` or `{ ok: false, error.code, error.message }`).
  - Run full domain verification gate (Go tests, ontology check, frozen-file immutability check, TS typecheck, Vitest suite, and `gzip -9` budget).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/... && \
    bizwf ontology check && \
    test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh pkg/core/score/span.go web/src/editor)" && \
    test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && \
    (cd web && npm run typecheck && npx vitest run src/core-client/)
  ```
- **`done_when`:** All 6 test blocks in `gate2Parity.test.ts` (including `FX-6.1`–`FX-6.7` and `FX-7.1`–`FX-7.4`), `wasmClient.test.ts`, `cmd/jiwa-wasm` Go tests, `bizwf ontology check`, and frozen-file guards pass with zero errors.

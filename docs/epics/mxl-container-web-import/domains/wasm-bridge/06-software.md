# 06. Software Implementation Report — `wasm-bridge` (`mxl-container-web-import`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)
> **Bounded Domain:** `wasm-bridge` (Wave 2)
> **Upstream Specs:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)
> **Status:** Complete & Ready for Tier 2 Tech Lead Review (`status: in_review`, `review_status: ready_for_review`)
> **Branch / Working Tree:** `epic/mxl-container-web-import/04-web-editor-import-plan` (shared with parallel Wave 1 `musicxml-core` & Wave 3 `web-editor-import` executions)

---

## 1. Summary of Changes (Strictly Within Blast Radius)

All edits are confined to `wasm-bridge`'s exclusive write scope (`cmd/jiwa-wasm/**`, `web/src/contracts/ports.ts`, `web/src/core-client/**`, and `.gitignore`d `web/public/jiwa-core.wasm`):

| File | LOC | Task | Summary |
| :--- | :---: | :--- | :--- |
| [protocol.go](../../../../cmd/jiwa-wasm/protocol.go) | 393 | `WB-01` | Added `MinWasmImportBytes = 1`, `MaxWasmImportBytes = 32 << 20`, `ImportPayloadPolicy` value object (`DefaultImportPayloadPolicy`, `ValidateLength`, `ValidateBytes`), `BridgeHandler.ImportMusicXMLBytes`, `BridgeHandler.RejectImport`, and delegated `ImportMusicXML(string)` to `ImportMusicXMLBytes([]byte)`. |
| [protocol_test.go](../../../../cmd/jiwa-wasm/protocol_test.go) | 300 | `WB-01` | Added `TestImportPayloadPolicyValidateLength` (`0`, `-1`, `1`, `32 MiB`, `32 MiB + 1`) and `TestBridgeImportMusicXMLBytesAndRejectImportPreserveSession` (`nil`, empty, corrupt ZIP prefix, `RejectImport`, live `history`/`diagnostics`, valid byte & string imports). |
| [main.go](../../../../cmd/jiwa-wasm/main.go) | 181 | `WB-02` | Cached `Uint8Array` and `Object` constructors at boot; extracted flat guard-clause `extractImportBytes` enforcing `1..32 MiB` bounds *before* `make([]byte)` or `arg.String()`; copies raw bytes via `js.CopyBytesToGo` and verifies full copy length; rejects disposed, missing, or invalid JS arguments with `ErrUnsupportedMusicXML`. |
| [ports.ts](../../../../web/src/contracts/ports.ts) | 86 | `WB-03` | Widened `ScoreCorePort.importMusicXml` parameter to `string \| Uint8Array` (zero new methods). |
| [types.ts](../../../../web/src/core-client/types.ts) | 51 | `WB-03` | Exported `WasmCallArg = string \| Uint8Array` and widened `WasmCommandBridge.call` (stays at `3` methods). |
| [index.ts](../../../../web/src/core-client/index.ts) | 12 | `WB-03` | Re-exported `WasmCallArg`. |
| [wasmLoader.ts](../../../../web/src/core-client/wasmLoader.ts) | 158 | `WB-03` | Widened `RawGlobalBridge` and `GlobalWasmCommandBridge.call` to `arg?: WasmCallArg`. |
| [wasmClient.ts](../../../../web/src/core-client/wasmClient.ts) | 177 | `WB-03` | Widened `importMusicXml(rawXml: string \| Uint8Array)` forwarding directly to `call`, removed dead `rawXMLString` helper, and guarded `if (res.history)` in `applyDispatchResponse`. |
| [wasmClient.test.ts](../../../../web/src/core-client/__tests__/wasmClient.test.ts) | 364 | `WB-03` | Widened mock loader to `WasmCallArg`; added test verifying exact `Uint8Array` reference passthrough and unchanged `getScore()` / `getHistoryMeta()` on `ok: false` responses with and without `history`. |
| [gate2Parity.test.ts](../../../../web/src/core-client/__tests__/gate2Parity.test.ts) | 619 | `WB-05` | Preserved `60_000ms` `beforeAll` timeout; widened inline loader bridge to `WasmCallArg`; added Test 5 (`AC-6` / `FX-6.1`–`FX-6.7`) and Test 6 (`AC-7` / `FX-7.2`, `FX-7.3` CLI↔WASM byte parity on `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl` with `64 MiB` `execFileSync` `maxBuffer` and `ErrPayloadTooLarge` parity). |
| `web/public/jiwa-core.wasm` | *(gitignored)* | `WB-04` | Rebuilt from Wave 1 `pkg/core/musicxml` + Wave 2 `cmd/jiwa-wasm` with `-ldflags="-s -w"` (SHA-256 prefix `8c1f89edf9b7`). |

---

## 2. Real-World Bugs Caught & Design Notes

1. **`syscall/js` panic on `Value.Length()` and `Value.Get("length")` for primitive JS strings (`cmd/jiwa-wasm/main.go`):**
   - `05a-trd-ii.md` and `05b-tasks.md` originally specified calling `arg.Length()` before `arg.String()`.
   - When executing Test 5 (`FX-6.2` / `FX-6.7`) against real Go 1.27 WASM, Go's `syscall/js` panicked with `syscall/js: call of Value.Length on string` and subsequently `syscall/js: call of Value.Get on string`.
   - **Fix:** Cached `objectCtor := js.Global().Get("Object")` at boot and read `objectCtor.Invoke(arg).Get("length").Int()`. This boxes the primitive string handle in O(1) under strict CSP (zero `eval`/`new Function`, zero UTF-8 byte copy into Go linear memory) so `policy.ValidateLength` still executes strictly before `arg.String()`, and `policy.ValidateBytes(raw)` still guards multi-byte UTF-8 expansion above `32 MiB`.
2. **Vite bundle hash check (`web/dist/assets/index-C_h-BuFa.js`):**
   - Vite keeps the call form `rt("./jiwa-core.wasm","8c1f89edf9b7")` and `rt("./wasm_exec.js","0c949f4996f9")` rather than folding it into a literal `"jiwa-core.wasm?v=8c1f89edf9b7"` substring, so a literal `grep -F "jiwa-core.wasm?v=${EXPECTED_HASH}"` does not match even though the runtime URL resolves to `./jiwa-core.wasm?v=8c1f89edf9b7`. Both SHA-256 prefixes match `sha256sum web/public/jiwa-core.wasm` (`8c1f89edf9b7`) and `sha256sum web/public/wasm_exec.js` (`0c949f4996f9`) identically.
3. **Node `execFileSync` default `1 MiB` buffer (`ENOBUFS`) on Mozart K.155 (`gate2Parity.test.ts`):**
   - Raised `maxBuffer` to `64 MiB` (`CLI_MAX_BUFFER`) in `runEncodeLinkViaCli` and `runMxlImportViaCli` so full `.jiwa.json` / `PlaybackPlan` outputs from `mozart-k155-mvt1.mxl` transfer cleanly.
4. **Cross-Wave Integration Status:**
   - Wave 1 (`musicxml-core`) and Wave 3 (`web-editor-import`) were implemented concurrently in the shared working tree; `WB-04` and `WB-05` built and passed directly against the live Wave 1 `pkg/core/musicxml` implementation (including `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl` parity). Note for final PR/merge ordering: Wave 1 (`musicxml-core`) must still land on `main` before merging `wasm-bridge` so CI and `main` carry both packages together.

---

## 3. Oracle Verification Evidence

| Check / Task | Command | Result |
| :--- | :--- | :--- |
| **`WB-01` & Wave 1 Go `-race`** | `go test -race -count=1 ./cmd/jiwa-wasm/... ./pkg/core/musicxml/...` | **PASS** (`cmd/jiwa-wasm` `1.214s`, `pkg/core/musicxml` `5.494s`; all 5 `cmd/jiwa-wasm` tests including `TestImportPayloadPolicyValidateLength` & `TestBridgeImportMusicXMLBytesAndRejectImportPreserveSession` pass) |
| **`WB-02` WASM vet & compile** | `GOOS=js GOARCH=wasm go vet ./cmd/jiwa-wasm/... && GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` | **PASS** (0 warnings, 0 errors) |
| **`WB-03` Core-client tests** | `(cd web && npx vitest run src/core-client/)` | **PASS** (`3/3` test files, `11/11` tests in `2.36s`) |
| **`WB-04` Gzip payload budget** | `gzip -9 -c web/public/jiwa-core.wasm \| wc -c` | **PASS** (`1,815,264 B` / `1.73 MiB`, `< 2,621,440 B` / `2.5 MB`; `gate2Parity` Node `zlib.gzipSync` level 9 = `1,828,436 B`, raw = `6,803,721 B`) |
| **`WB-04` Vite build & hash** | `(cd web && npm run build)` + `sha256sum web/public/jiwa-core.wasm web/public/wasm_exec.js` | **PASS** (`built in 470ms`; `dist/assets/index-C_h-BuFa.js` injects `rt("./jiwa-core.wasm","8c1f89edf9b7")` and `rt("./wasm_exec.js","0c949f4996f9")`) |
| **`WB-05` `gate2Parity.test.ts`** | Test 1–6 metrics | **PASS** (`cold boot = 21.78ms < 300ms`; `p95 = 1.952ms < 5ms`; `heapDelta = 2.49 MB < 15 MB`; `FX-6.1`–`FX-6.7` pass; `FX-7.2`/`FX-7.3` `bach-bwv1.6.mxl` & `mozart-k155-mvt1.mxl` byte-identical parity pass) |
| **TypeScript typecheck** | `(cd web && npm run typecheck)` | **PASS** (exit `0`, 0 errors across entire `web/` repo) |
| **Ontology gate** | `bizwf ontology check` | **PASS** (`128 files checked`) |
| **Frozen files guard** | `git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh pkg/core/score/span.go` | **PASS** (empty diff) |

---

## 4. CI Self-Heal Log (PR #16, Attempt 1/3)

- **Failure (`run 51880156057`, job `160397373339` on `b56fba9`):** All `131/131` Vitest tests passed, but Vitest exited `1` with `3` unhandled exceptions: `Error: Go program has already exited` thrown from `public/wasm_exec.js:557` via `Timeout._onTimeout` (`public/wasm_exec.js:285`) after `gate2Parity.test.ts` disposed Go WASM instances.
- **Root Cause:** Upstream Go `wasm_exec.js` sets `this.exited = true` in `runtime.wasmExit` without clearing pending `runtime.scheduleTimeoutEvent` handles in `this._scheduledTimeouts`. Reproduced deterministically in Node (`after exit scheduledTimeouts: 1 exited: true` -> uncaught throw after `200ms`).
- **Fix:**
  - Exported `GoRuntimeTimers` and `clearGoRuntimeTimeouts(go)` in [wasmLoader.ts](../../../../web/src/core-client/wasmLoader.ts) (re-exported from [index.ts](../../../../web/src/core-client/index.ts)) and wired it into `BrowserWasmLoader` on `go.run()` completion and post-exit `dispose()`.
  - Updated `bootRealWasmClient()` in [gate2Parity.test.ts](../../../../web/src/core-client/__tests__/gate2Parity.test.ts) to call `clearGoRuntimeTimeouts(go)` on `exitPromise.finally(...)` and post-exit `release()`/`dispose()`, and asserted `pendingTimeouts() === 0` in Tests 5 and 6.
  - Added unit test verifying `clearGoRuntimeTimeouts` cancels armed `setTimeout` callbacks in [wasmClient.test.ts](../../../../web/src/core-client/__tests__/wasmClient.test.ts).
- **Verification:** `npm run typecheck`, `npm test` (`30/30` files, `132/132` tests, `0` unhandled errors), `npm run build`, standalone Node `250ms` post-exit leak check (`CLEAN_EXIT_ZERO_ERRORS`), and `bizwf check --epic mxl-container-web-import` all pass.

---

## 5. Non-Blocking Critique & Downstream Notes (`coding-ontology/v1`)

- All modified production files stay well under `500` LOC (`main.go`: `181`, `protocol.go`: `393`, `wasmClient.ts`: `177`, `wasmLoader.ts`: `158`, `types.ts`: `51`, `ports.ts`: `86`), with `WasmCommandBridge` at `3` methods (`<= 4` ISP) and `ImportPayloadPolicy` owning its `1..32 MiB` validation behavior.
- **Bubble (outside blast radius):** `05a-trd-ii.md` §3.1 and `05b-tasks.md` `WB-02` mention `arg.Length()` for JS strings in `syscall/js`; consider updating those docs if reused as a template so future WASM bridges don't hit the Go `syscall/js` primitive-string panic.

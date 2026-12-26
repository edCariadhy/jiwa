# 06. Software Delivery — `wasm-contracts` (`wasm-contracts-playback-timbre`)

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Bounded Domain:** `wasm-contracts` (Wave 1 of 2 — prerequisite for `web-playback-dsp` Wave 2)  
> **Status:** Complete, verified against all Wave 1 oracles, ready for Tech Lead review.  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)

---

## 1. Summary of Changes (Blast Radius Strictly Enforced)

Only the 7 files declared in `05b-tasks.md` were modified; zero forbidden, frozen, Wave 2, or Epic 4 paths were touched (`FORBIDDEN_DIFF=empty`).

| Task | File | LOC | Summary |
| :--- | :--- | :---: | :--- |
| `WC-01` | [score.ts](file:///home/edcariadhy/projects/jiwa/web/src/contracts/score.ts) | 259 | Added `BuiltinTimbrePresetID` (all 14 exact IDs), `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `PartDTO.timbre?`, and `ScoreDTO.customTimbres?` |
| `WC-01` | [commands.ts](file:///home/edcariadhy/projects/jiwa/web/src/contracts/commands.ts) | 303 | Added `AddPart.timbre?`, `SetPartTimbre` (required nullable `timbre: PartTimbre \| null`), `SaveCustomTimbre`, and `DeleteCustomTimbre` |
| `WC-01` | [playback.ts](file:///home/edcariadhy/projects/jiwa/web/src/contracts/playback.ts) | 132 | Added 12-key `PartTimbrePlan`, `PlaybackPlan.partTimbres?`, and trailing optional `timbre?: PartTimbrePlan` on `PlaybackPort.auditionChord` |
| `WC-01` | [index.ts](file:///home/edcariadhy/projects/jiwa/web/src/contracts/index.ts) | 117 | Re-exported `BuiltinTimbrePresetID`, `CustomTimbrePreset`, `PartTimbre`, `TimbrePresetID`, `TimbreShape`, and `PartTimbrePlan` from barrel |
| `WC-02` | [deltaCache.ts](file:///home/edcariadhy/projects/jiwa/web/src/core-client/deltaCache.ts) | 109 | Added conditional spread `...(prev.customTimbres !== undefined ? { customTimbres: prev.customTimbres } : {})` preserving tri-state `customTimbres` (`undefined` / `[]` / `[...]`) |
| `WC-02` | [deltaCache.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/core-client/__tests__/deltaCache.test.ts) | 493 | Added TDD regression tests for `FIX-AC2-01..04` and barrel contract parity checks `FIX-AC1-01..03` |
| `WC-03` | [protocol_test.go](file:///home/edcariadhy/projects/jiwa/cmd/jiwa-wasm/protocol_test.go) | 1134 | Added `TestWasmProtocolTimbreCommandsAndPlayback` covering `FIX-AC3-01..04` (lifecycle/undo/redo/atomic delete, 12-key `CompilePlayback` & explicit zeros, delta preservation, rejection isolation) |

### Production Go / WASM Delta

- `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, and `pkg/core/**`: **0 lines changed** (`0 B` Go source delta).
- `GOOS=js GOARCH=wasm go build -ldflags="-s -w"`: `raw=7,771,134 B`, `gzip -9=2,053,078 B` (**568,362 B** below the `2,621,440 B` ceiling).

---

## 2. TDD Red-Green-Refactor Evidence

- **Red (`WC-02`):** After implementing `WC-01` and adding `FIX-AC2-01..04` tests before touching `deltaCache.ts`, `vitest run core-client/__tests__/deltaCache.test.ts` exited `1` with **2 failed / 5 passed**:
  - `FIX-AC2-01`: `expected undefined to deeply equal [ { id: 'velvet-choir', ... } ]`
  - `FIX-AC2-03 & FIX-AC2-04`: `expected false to be true` (`Array.isArray(next.customTimbres)`)
- **Green (`WC-02`):** Adding the single conditional spread in `ImmutableDeltaScoreCache.applyDelta` made `deltaCache.test.ts` pass **7/7** with zero mutations to `prev` and `customTimbres` absent when omitted (`FIX-AC2-02`).

---

## 3. Verification Oracle Results

| Gate / Command | Result |
| :--- | :--- |
| `go test -race -count=1 ./cmd/jiwa-wasm/... ./pkg/core/...` | **PASS** (all 10 Go packages, `-race`, incl. 4 `TestWasmProtocolTimbreCommandsAndPlayback` subtests) |
| `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` + `gzip -9 < 2,621,440` | **PASS** (`2,053,078 B` gzipped vs `2,621,440 B` limit) |
| `npm --prefix web run typecheck` | **PASS** (`tsc --noEmit` exit `0`, zero errors across untouched `playback`/`editor`) |
| `npm --prefix web run test` | **PASS** (`35/35` files, `233/233` tests; Gate #2 cold boot `36.52ms`, p95 `3.099ms`, heapDelta `5.44 MB`) |
| `bizwf ontology check --json` | **PASS** (`{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":173,"diagnostics":null}`) |
| File-size ratchet (`<= 500` LOC pure domain files) | **PASS** (`score.ts` 259, `commands.ts` 303, `playback.ts` 132, `index.ts` 117, `deltaCache.ts` 109) |
| Forbidden-path `git diff --name-only` check | **PASS** (`FORBIDDEN_DIFF=empty`; only the 7 scoped files modified) |
| `./scripts/goal-timbre-oracle.sh` | **7/12 PASS** (`BIZWF_ORACLE_METRIC=58.33`; Check 7 `check:wasm-build-and-contracts` PASS alongside Checks 1–6) |

Remaining oracle checks (`8..12`) are intentionally out of scope for Wave 1 and owned by downstream waves/epics:
- Check 8 (`check:web-typecheck-and-unit-tests`): waiting for `web/src/playback/*timbre*.test.ts` (Wave 2) and `web/src/editor/*timbre*.test.ts` (Epic 4).
- Check 9 (`check:web-playback-timbre-dsp`): Wave 2 (`web-playback-dsp`).
- Checks 10–12 (`check:web-editor-timbre-controls`, E2E): Epic 4 (`web-editor`).

---

## 4. Non-Blocking Craft & Follow-Up Notes (`coding-ontology/v1`)

- Pre-existing wide facades `PlaybackPort` (`web/src/contracts/playback.ts`) and `ScoreCorePort` (`web/src/contracts/ports.ts`) remain unchanged except for the additive optional `timbre?: PartTimbrePlan` parameter on `PlaybackPort.auditionChord` to preserve Wave 2/Epic 4 compilation without expanding blast radius.
- Unblocks Wave 2 (`web-playback-dsp`) once merged to `main`.

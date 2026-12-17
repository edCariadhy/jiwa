# 06. Software Implementation Report (`score-core`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `score-core`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md), [05b-tasks.md](./05b-tasks.md), [04a-trd-i-c4.md](../../04a-trd-i-c4.md), [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Implemented & verified against `SC-01` through `SC-10` and Gate #2; ready for Stage 5 Tech Lead review.

---

## 1. Implemented Files (Strictly Within `score-core` Blast Radius)

### Pure Go Domain Core (`go.mod` + `pkg/core/`, stdlib-only, 0 external deps, all `<= 476` LOC)
- `go.mod` (`3` LOC) — `module github.com/jiwa/jiwa`, `go 1.27`, zero external `require` entries.
- `pkg/core/errors.go` (`74` LOC) — All 11 frozen `DomainErrorCode` values, `BarOverflowDetails`, and `DomainError` (`Error()`, `Is()`).
- `pkg/core/fraction.go` (`289` LOC) — Immutable `Fraction{Num, Den int64}` with overflow-safe GCD pre-reduction (`math/bits.Mul64` + `math/big.Rat` fallback), 128-bit `Cmp`, `Add`, `Sub`, `Mul`, `Div`, `IsMultipleOf`, `Validate`.
- `pkg/core/id.go` (`94` LOC) — `NodeID` value object (`m_`, `p_`, `s_`, `v_`, `e_`), `FormatNodeID`, `Prefix`, `NumericSuffix`, zero-alloc `Validate`.
- `pkg/core/pitch.go` (`278` LOC) — `PitchStep`, `PitchInput`, `Pitch` (`MIDI`, `DiatonicPosition`, `WithAlter`, `TransposeOctaves`, `TransposeDiatonic`, `C3..C7` bounds), `Metadata`, `TimeSignature`, `KeySignature` (`DiatonicAlter` across `-7..+7`), `Tempo` (`BeatToSeconds` via `math/big.Rat`).
- `pkg/core/score_elements.go` (`379` LOC) — Rich behavioral entities `MeasureMeta`, `Event`, `Voice`, `Measure`, `Staff`, `Part`.
- `pkg/core/ast.go` (`245` LOC) — `Score` Aggregate Root (`MintID`, `FindMeasureIndex`, `ActiveTimeSignature`, `ActiveKeySignature`, `ActiveTempo`, `EffectiveCapacity`, `MetricOrigin`, `Validate`, `Clone`) and `ScoreFactory` (`NewDefaultScore`, `NewScoreWithConfig`).
- `pkg/core/invariants.go` (`464` LOC) — `Specification[T]`, `CompositeSpec[T]` (`ScoreHeaderSpec`, `UniqueIDSpec`, `BarCapacitySpec`, `PitchBoundsSpec`, `NewScoreInvariantSpec`), `RestDecompositionStrategy` (`DyadicRestStrategy`, `NonDyadicRestStrategy`), `RestDecomposer`, and `Voice.NormalizeGaps` (explicit rest pinning, delete coalescing, `(offset, duration)` rest ID preservation).
- `pkg/core/patch.go` (`224` LOC) — Invertible `ScorePatch` memento (`ApplyForward`, `ApplyReverse`, `ToScoreDelta` including restored measure + demoted Bar 1 sync on `DeleteMeasure` undo) and `ScoreDelta` / `MeasurePatch`.
- `pkg/core/commands_types.go` (`238` LOC) — All 14 self-validating `Command` structs.
- `pkg/core/commands.go` (`291` LOC) — `Command` interface (`<= 2` methods), `CommandEnvelope`, `UnmarshalCommand`, `Score.ResolveNearestOctave`, `Score.Apply`.
- `pkg/core/commands_apply.go` (`280` LOC) & `pkg/core/commands_score.go` (`375` LOC) — CoW handlers for all 14 commands with zero-mutation error guarantees.
- `pkg/core/history.go` (`237` LOC) — `Session` history reducer implementing `CommandDispatcher` (`3` methods) and `SessionLifecycle` (`3` methods) with monotonic `revisionSeq` and branch truncation.
- `pkg/core/playback.go` (`100` LOC) — Pure `DefaultPlaybackCompiler` implementing `PlaybackCompiler` (`1` method) with gapless `durationSec = endSec - startSec` and `MarshalPlaybackPlan`.
- `pkg/core/codec.go` (`46` LOC) — `CanonicalJSONCodec` implementing `ScoreCodec` (`2` methods) with `SetEscapeHTML(false)` 2-space `.jiwa.json` v1.0 serialization and strict `ScoreInvariantSpec` decode validation.

### Native CLI & Browser WASM Adapters (`cmd/jiwa-cli/`, `cmd/jiwa-wasm/`, `web/public/`)
- `cmd/jiwa-cli/main.go` (`137` LOC) — Thin native CLI (`validate`, `replay`, `compile-playback`) delegating strictly to `pkg/core`.
- `cmd/jiwa-wasm/protocol.go` (`174` LOC) — Pure JSON bridge handler (`NewSession`, `Dispatch`, `Undo`, `Redo`, `CompilePlayback`, `ExportJSON`, `LoadJSON`, `MarkClean`) emitting `ScoreDelta` whenever `!measureOrderChanged || len(measureMap) > 16`.
- `cmd/jiwa-wasm/main.go` (`87` LOC) — `//go:build js && wasm` entrypoint isolating `syscall/js`, exposing `globalThis.__jiwaCore`, and releasing all `js.Func` handles on `dispose()`.
- `web/public/jiwa-core.wasm` (`5,232,990` bytes raw; **`1,419,578` bytes** `gzip -9`, `< 2,097,152` budget) & `web/public/wasm_exec.js` (synced from `Go 1.27.4` `GOROOT/lib/wasm/wasm_exec.js`).

### TypeScript Core Client (`web/src/core-client/`)
- `web/src/core-client/types.ts` (`41` LOC) — Segregated interfaces `WasmCommandBridge` (`3` methods), `WasmRuntimeLoader` (`2` methods), `DeltaScoreCache` (`3` methods), `WasmRuntimeConfig`.
- `web/src/core-client/deltaCache.ts` (`92` LOC) — `ImmutableDeltaScoreCache` applying `ScoreDelta` in `O(k)` without mutating prior snapshots.
- `web/src/core-client/wasmLoader.ts` (`137` LOC) — `BrowserWasmLoader` streaming `/jiwa-core.wasm` with `ArrayBuffer` fallback.
- `web/src/core-client/wasmClient.ts` (`118` LOC) — `WasmScoreCoreClient` implementing frozen `ScoreCorePort` (`0` WASM calls on `getScore()` / `getHistoryMeta()`).
- `web/src/core-client/index.ts` (`11` LOC) — Public exports.

### Test Suites
- Go (`pkg/core/*_test.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/protocol_test.go`) — Unit, golden fixture (`#1`–`#7`), 1,000-sequence property fuzzing, static AST core purity (`TestStaticCorePurity`), CLI, and WASM protocol tests.
- TypeScript (`web/src/core-client/__tests__/deltaCache.test.ts`, `wasmClient.test.ts`, `gate2Parity.test.ts`) — Unit tests + real Gate #2 WASM/CLI parity, latency, and leak verification.

---

## 2. Verification Oracle Results (Post-Final-Edit)

| Check | Command | Result |
| :--- | :--- | :--- |
| Go Vet | `go vet ./...` | **PASS** (`0` warnings/errors) |
| Full Go Race Suite | `go test -race -count=1 ./...` | **PASS** (`pkg/core`, `cmd/jiwa-cli`, `cmd/jiwa-wasm` all green; `0` races) |
| Pure Core Imports | `go list -f '{{.Imports}}' ./pkg/core/...` | **PASS** (`[bytes encoding/json fmt math math/big math/bits sort strconv strings]` — stdlib-only) |
| WASM Build & Budget | `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` | **PASS** (`gzip -9` = `1,419,578` bytes `< 2,097,152`) |
| TypeScript Strict Check | `cd web && npx tsc --noEmit` | **PASS** (`0` errors, `strict: true`, `noUncheckedIndexedAccess: true`) |
| Core Client + Gate #2 | `cd web && npx vitest run src/core-client/` | **PASS** (`3` files, `7` tests passed: cold boot `20.39ms < 300ms`, 100x round-trip `p95 = 0.413ms < 5ms`, 1,000x undo/redo heap delta `4.35 MB < 10 MB`, `0` leaked `__jiwaCore`, byte-for-byte CLI↔WASM parity across Fixtures #1–#4, and `>16`-measure `DeleteMeasure` index `> 0` & `0` -> `Undo` -> `Redo` deep equality) |

# 05b. Implementation Task DAG — `score-core` (`single-score-mvp`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `score-core`  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `go.mod`, `pkg/core/**`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/**`, `web/src/core-client/**`, `web/public/jiwa-core.wasm`, `web/public/wasm_exec.js`  
> **Read-Only Contract Dependency:** `web/src/contracts/**` (frozen in `04a-trd-i-c4.md` Section 5.4; bootstrapped by `editor-ui`)

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Gates |
| :--- | :--- | :--- | :--- |
| **SC-01** | Go 1.27 Module, Overflow-Safe `Fraction`, `NodeID`, and `DomainError` | `[]` | `AC-5`, `AC-14` |
| **SC-02** | Behavioral AST Entities, Value Objects, `ScoreFactory`, `Specification[T]`, and `RestDecomposer` | `["SC-01"]` | `AC-3`, `AC-6`, `AC-7`, `AC-16` |
| **SC-03** | Pure 14-Command Engine, `ResolveNearestOctave`, and Reversible `ScorePatch` | `["SC-02"]` | `AC-1`, `AC-2`, `AC-3`, `AC-4`, `AC-7` |
| **SC-04** | `Session` History Reducer, Branch Truncation, and Property Fuzzing (`>= 1,000` Sequences) | `["SC-03"]` | `AC-3`, `AC-8` |
| **SC-05** | Pure Gapless `PlaybackCompiler` and Strict `.jiwa.json` v1.0 Codec (`300+` Measures) | `["SC-04"]` | `AC-1`, `AC-10`, `AC-12`, `AC-16` |
| **SC-06** | Static Core Purity AST Audit & SOLID Interface Enforcement | `["SC-05"]` | `AC-5`, `AC-14` |
| **SC-07** | Native CLI Adapter (`cmd/jiwa-cli`: `validate`, `replay`, `compile-playback`) | `["SC-05"]` | `AC-13`, `AC-15` |
| **SC-08** | Browser WASM Bridge (`cmd/jiwa-wasm`) & `GOROOT` `wasm_exec.js` Build Sync | `["SC-05"]` | `Gate #2`, `AC-13`, `AC-15` |
| **SC-09** | TypeScript Core Client Adapter (`web/src/core-client/`) with `O(k)` `DeltaScoreCache` | `["SC-08"]` | `Gate #2`, `AC-11`, `AC-15` |
| **SC-10** | Gate #2 Verification: WASM Bundle, Latency, Heap/Handle Safety & CLI↔WASM Byte Parity | `["SC-06", "SC-07", "SC-08", "SC-09"]` | `Gate #2`, `AC-13`, `AC-15` |

> **Parallelism Note:** After `SC-05` completes, `SC-06`, `SC-07`, and `SC-08` have disjoint file scopes and may execute in parallel before converging at `SC-10`.

---

## 2. Detailed Task Specifications

### `SC-01` — Go 1.27 Module, Overflow-Safe `Fraction`, `NodeID`, and `DomainError`
- **`deps`:** `[]`
- **`blast_radius`:**
  - `go.mod`
  - `pkg/core/fraction.go`
  - `pkg/core/id.go`
  - `pkg/core/errors.go`
  - `pkg/core/fraction_test.go`
  - `pkg/core/id_test.go`
- **Implementation Requirements:**
  - Initialize `go.mod` with `module github.com/jiwa/jiwa` and `go 1.27` (**zero** external `require` lines).
  - Implement immutable `Fraction{Num, Den int64}` with `NewFraction`, `MustFraction`, `Add`, `Sub`, `Mul`, `Div`, `Cmp`, `Equal`, `IsZero`, `IsPositive`, `IsMultipleOf`, `Validate`, `String`, using GCD pre-reduction + `math/bits.Mul64` / `math/big.Rat` overflow guard.
  - Implement `NodeID` value object with prefix constants (`m_`, `p_`, `s_`, `v_`, `e_`), `Prefix()`, `NumericSuffix()`, and zero-alloc `Validate()` matching `^[a-z]+_[1-9][0-9]*$`.
  - Implement all 11 frozen `DomainErrorCode` values (`ErrBarOverflow`, `ErrMinMeasures`, `ErrInvalidDuration`, `ErrInvalidTimeSignature`, `ErrInvalidPickup`, `ErrInvalidKeySignature`, `ErrInvalidTempo`, `ErrOutOfRange`, `ErrInvalidTarget`, `ErrSchemaVersion`, `ErrInvalidScore`) and `BarOverflowDetails`.
  - Author `TestFractionInvariants` (16×`1/16 == {1,1}`, reduction `2/4 + 2/4 == {1,1}`, zero `{0,1}`, negative/zero denominator rejection, overflow-safe arithmetic on large coprime denominators) and `TestDeterministicIDs`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestFractionInvariants|TestDeterministicIDs"
  ```
- **`done_when`:** `go test -race` passes with 0 failures; `go.mod` contains 0 external dependencies; `Fraction` never loses precision or panics on `int64` edge cases.

---

### `SC-02` — Behavioral AST Entities, Value Objects, `ScoreFactory`, `Specification[T]`, and `RestDecomposer`
- **`deps`:** `["SC-01"]`
- **`blast_radius`:**
  - `pkg/core/ast.go`
  - `pkg/core/invariants.go`
  - `pkg/core/invariants_test.go`
- **Implementation Requirements:**
  - Implement `Score` (Aggregate Root), `Metadata`, `MeasureMeta`, `TimeSignature`, `KeySignature`, `Tempo`, `Part`, `Staff`, `Measure`, `Voice`, `Event`, `EventKind`, `Pitch`, `PitchStep`, `PitchInput`, and `ScoreFactory` (`NewDefaultScore()`, `NewScoreWithConfig(cfg)`). Every struct MUST expose its domain methods per `05a-trd-ii.md` Section 6 (**zero** 0-method anemic structs).
  - Implement segregated `Specification[T]` (1 method) + `CompositeSpec[T]` (`ScoreHeaderSpec`, `BarCapacitySpec`, `UniqueIDSpec`, `PitchBoundsSpec`, `ScoreInvariantSpec`).
  - Implement `RestDecompositionStrategy` (2 methods), `DyadicRestStrategy`, `NonDyadicRestStrategy`, `RestDecomposer`, and `Voice.NormalizeGaps` (supporting explicit rest pinning vs. deletion coalescing and exact `(offset, duration)` `EventID` preservation).
  - Author `TestGoldenBarAutoRestFill` (loading `docs/epics/single-score-mvp/fixtures/bar-auto-rest-fill.fixture.json` covering `4/4, 3/4, 2/4, 6/8, 7/8, 5/10, 8/10`, pickup `1/4`, and delete sibling ID preservation), `TestKeySigAccidentals` (loading `key-sig-accidentals.fixture.json` covering all 7 major keys `C, G, D, A, F, Bb, Eb`), and `TestPitchClamping` (`C3..C7` bounds + repeated clamping with 0 panics).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestGoldenBarAutoRestFill|TestKeySigAccidentals|TestPitchClamping"
  ```
- **`done_when`:** All 3 golden/invariant test suites pass against the black-box JSON fixtures in `docs/epics/single-score-mvp/fixtures/` with `-race`.

---

### `SC-03` — Pure 14-Command Engine, `ResolveNearestOctave`, and Reversible `ScorePatch`
- **`deps`:** `["SC-02"]`
- **`blast_radius`:**
  - `pkg/core/commands.go`
  - `pkg/core/commands_test.go`
- **Implementation Requirements:**
  - Implement `Command` interface (`CommandType() CommandKind`, `Validate() error`), `CommandEnvelope` JSON decoder, and all 14 concrete command types frozen in `04a-trd-i-c4.md` Section 5.3 & `05a-trd-ii.md` Section 2.4 (`PutEvent` supporting both explicit `pitch` and `pitchInput: {step}`, `DeleteEvent`, `SetEventPitch`, `TransposeEvent`, `SetEventAccidental`, `SetEventDuration`, `AppendMeasure`, `AppendMeasureAndPutEvent`, `DeleteMeasure`, `SetTimeSignature`, `SetPickupDuration`, `SetKeySignature`, `SetTempo`, `SetMetadata`).
  - Implement `Score.ResolveNearestOctave(measureIdx, offset, step)` scanning backward across rests and barlines to pick the tie-free minimum diatonic distance (`<= 3` steps, default octave `4`).
  - Implement pure copy-on-write `Score.Apply(cmd) -> (*Score, ScorePatch, []string, string, bool, error)` enforcing the 5-stage atomic pipeline (Validate -> Target & Guard -> CoW Mutate & Auto-Rest -> `ScoreInvariantSpec` -> Commit `ScorePatch`).
  - Implement `ScorePatch.ApplyForward`, `ScorePatch.ApplyReverse`, and `ScorePatch.ToScoreDelta` (`O(k)` touched measures only).
  - Author `TestNearestOctavePlacement` (including rest-lookback mutant `C5, Rest, Rest, B -> B4` and `B4 -> C5`), `TestGoldenBeatOverflowBoundary` (loading `beat-overflow-boundary.fixture.json`: `PutEvent`, `SetEventDuration`, `SetTimeSignature`, `SetPickupDuration` rejections + exact-fit acceptance + byte-unchanged AST), `TestGoldenCMajorScale` (loading `c-major-scale.fixture.json`), and `TestGoldenHappyBirthdayCore` (replaying `happy-birthday.fixture.json`'s 39-step sequence via `pitchInput` + `AppendMeasureAndPutEvent` + `TransposeEvent` and asserting 9 measures, 25 notes + 1 rest = 26 events, `25/4` beats).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestNearestOctavePlacement|TestGoldenBeatOverflowBoundary|TestGoldenCMajorScale|TestGoldenHappyBirthdayCore"
  ```
- **`done_when`:** All 14 commands execute cleanly via `Score.Apply`, zero-mutation holds on every error path, and all 4 test suites pass with `-race`.

---

### `SC-04` — `Session` History Reducer, Branch Truncation, and Property Fuzzing (`>= 1,000` Sequences)
- **`deps`:** `["SC-03"]`
- **`blast_radius`:**
  - `pkg/core/history.go`
  - `pkg/core/history_test.go`
- **Implementation Requirements:**
  - Implement `CommandDispatcher` (3 methods) and `SessionLifecycle` (3 methods) on `Session`.
  - Implement `HistoryEntry{BeforeRev, AfterRev int, Patch ScorePatch}` with strictly monotonic `revisionSeq` (preventing diverged-branch `cleanRevision` collisions), `Dispatch(cmd)`, `Undo()`, `Redo()`, `MarkClean()`, `HistoryMeta()`, `Snapshot()`, and `LoadScore(s *Score)`.
  - Ensure failed commands and no-op commands (`DeleteEvent` on rest, clamped `TransposeEvent`) leave `revision`, `undoDepth`, and `redoDepth` unchanged.
  - Author `TestUndoRedoByteEquivalence` (`AC-8`: 50 mixed commands across all 14 command types -> 50 undos -> 50 redos -> byte-for-byte identical canonical `.jiwa.json` including every ID and `nextId`; edit after partial undo sets `canRedo == false` and `isDirty == true`; undo back to `cleanRevision` restores `isDirty == false`; `DeleteMeasure` on sole measure returns `ErrMinMeasures` with `undoDepthDelta == 0`).
  - Author `TestPropertyBarCapacityInvariant` (`AC-3`: deterministic seeded PRNG inside `_test.go` ONLY, executing `>= 1,000` randomized valid command sequences across `4/4, 3/4, 2/4, 6/8, 7/8, 5/10, 8/10`, and pickup bars, asserting `ScoreInvariantSpec.IsSatisfiedBy(score) == nil` after every single command, undo, and redo).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestUndoRedoByteEquivalence|TestPropertyBarCapacityInvariant"
  ```
- **`done_when`:** `TestUndoRedoByteEquivalence` and `TestPropertyBarCapacityInvariant` (`>= 1,000` sequences) pass 100% with `-race` and zero invariant violations.

---

### `SC-05` — Pure Gapless `PlaybackCompiler` and Strict `.jiwa.json` v1.0 Codec (`300+` Measures)
- **`deps`:** `["SC-04"]`
- **`blast_radius`:**
  - `pkg/core/playback.go`
  - `pkg/core/codec.go`
  - `pkg/core/playback_test.go`
  - `pkg/core/codec_test.go`
- **Implementation Requirements:**
  - Implement `PlaybackCompiler` (1 method: `Compile(s *Score, revision int) (PlaybackPlan, error)`) on `DefaultPlaybackCompiler` and wire `Session.CompilePlayback()`. Emit all notes (`isRest: false, midiPitch: 48..96, velocity: 90`) and rests (`isRest: true, midiPitch: -1, velocity: 0`) with exact rational `startBeat`/`durationBeat`, GCD-reduced `BeatToSeconds`, and gapless `durationSec = endSec - startSec`.
  - Implement `ScoreCodec` (2 methods: `EncodeScore`, `DecodeScore`) on `CanonicalJSONCodec` (`SetEscapeHTML(false)`, 2-space indented canonical UTF-8 JSON, strict `ScoreInvariantSpec` validation on decode) and wire `Session.ExportJSON()` / `Session.LoadJSON(raw)` (leaving active score untouched on decode/validation failure).
  - Expose canonical marshaling helpers `MarshalCanonicalJSON(*Score)` and `MarshalPlaybackPlan(PlaybackPlan)` shared by CLI and WASM.
  - Author:
    - `TestPlaybackCompiler` (`AC-10`: `c-major-scale`, `happy-birthday` `12.50s` with Bar 0 `0.00s` & Bar 1 `0.50s`, gapless `startSec + durationSec == nextStartSec`, rest inclusion, `40 BPM` = `1.50s` & `240 BPM` = `0.25s`, non-dyadic `5/10` = `1.00s` & `8/10` = `1.60s`).
    - `TestJiwaJsonRoundTripAndValidation` (`AC-12`: lossless round-trip on Fixtures #1/#2/#5/#6 + ALL 11 negative vectors from `invalid-jiwa-json.fixture.json` verifying rejection and zero mutation of active `Session`).
    - `TestFlexibleMeters` (`AC-16`: `5/10`, `8/10`, `7/8`, `6/8` with `1/10` beat-unit notes + invalid meters `0/4, 4/0, -1/4, 4/-2` rejected).
    - `TestUnbounded300Measures` (`AC-16`: create 300 measures, edit measure index `299` with `C5(1/4)`, export/re-import byte-identically, compile playback cleanly).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestPlaybackCompiler|TestJiwaJsonRoundTripAndValidation|TestFlexibleMeters|TestUnbounded300Measures"
  ```
- **`done_when`:** All 4 test suites pass against the black-box fixtures with `-race`; all 11 negative JSON vectors reject cleanly without mutating active state.

---

### `SC-06` — Static Core Purity AST Audit & SOLID Interface Enforcement
- **`deps`:** `["SC-05"]`
- **`blast_radius`:**
  - `pkg/core/purity_test.go`
- **Implementation Requirements:**
  - Author `TestStaticCorePurity` using Go stdlib `go/parser` + `go/ast` scanning every non-test `.go` file in `pkg/core/`:
    1. Assert `0` imports of `syscall/js`, `net` / `net/*`, `os` / `os/exec`, `math/rand`, `math/rand/v2`, `crypto/rand`, `time`, or any non-stdlib third-party package.
    2. Assert `0` `float32` or `float64` fields on every AST and Command struct (explicit allowlist: `PlaybackPlan` and `TimedEvent` seconds fields only).
    3. Assert every `interface` declared in `pkg/core` has `<= 4` methods (ISP gate).
    4. Assert every core domain struct (`Score`, `Session`, `Measure`, `Voice`, `Event`, `Fraction`, `Pitch`, `TimeSignature`, `KeySignature`, `Tempo`, `MeasureMeta`, `NodeID`, `ScorePatch`) has `>= 1` receiver method (anti-anemic-model gate).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestStaticCorePurity && go list -f '{{.Imports}}' ./pkg/core/...
  ```
- **`done_when`:** `TestStaticCorePurity` passes with 0 violations and `go list` confirms strictly stdlib-only pure imports.

---

### `SC-07` — Native CLI Adapter (`cmd/jiwa-cli`)
- **`deps`:** `["SC-05"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main.go`
  - `cmd/jiwa-cli/main_test.go`
- **Implementation Requirements:**
  - Implement thin native CLI binary supporting:
    - `jiwa-cli validate <file.jiwa.json|->`
    - `jiwa-cli replay <script.json|->`
    - `jiwa-cli compile-playback <file.jiwa.json|->`
  - Delegate all parsing, mutation, validation, and playback compilation strictly through `pkg/core.Session`, `CanonicalJSONCodec`, and `DefaultPlaybackCompiler` (zero direct AST field mutations).
  - Emit canonical JSON on stdout (exit `0`) and structured `DomainError` JSON on stderr (exit `1`).
  - Author unit/integration tests in `cmd/jiwa-cli/main_test.go` covering all 3 subcommands including invalid score exit codes and Fixture #1/#2 replay.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-cli/... && go build -o /tmp/jiwa-cli ./cmd/jiwa-cli && rm -f /tmp/jiwa-cli
  ```
- **`done_when`:** `cmd/jiwa-cli` builds natively and passes all CLI unit/integration tests with `-race`.

---

### `SC-08` — Browser WASM Bridge (`cmd/jiwa-wasm`) & `GOROOT` `wasm_exec.js` Build Sync
- **`deps`:** `["SC-05"]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/main.go`
  - `cmd/jiwa-wasm/protocol.go`
  - `cmd/jiwa-wasm/protocol_test.go`
  - `web/public/jiwa-core.wasm`
  - `web/public/wasm_exec.js`
- **Implementation Requirements:**
  - Split pure JSON request/response envelope routing (`protocol.go`, testable natively via `go test -race ./cmd/jiwa-wasm/...`) from the `//go:build js && wasm` `syscall/js` entrypoint (`main.go`).
  - Register `globalThis.__jiwaCore` with exact methods from `04a-trd-i-c4.md` Section 5.5 (`newSession`, `dispatch`, `undo`, `redo`, `compilePlayback`, `exportJson`, `loadJson`, `markClean`, `dispose`).
  - Track every allocated `js.Func` in a slice and release every handle on `dispose()`, deleting `globalThis.__jiwaCore`, nulling the session, and closing the exit channel (`0` leaked handles).
  - Emit `ScoreDelta` (instead of `fullScore`) on `dispatch`/`undo`/`redo` whenever `!measureOrderChanged || len(measureMap) > 16` to keep payload sizes `~0.5–2 KB` even on `300+`-measure scores.
  - Build `web/public/jiwa-core.wasm` with `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` and copy `$(go env GOROOT)/lib/wasm/wasm_exec.js` into `web/public/wasm_exec.js`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/... && GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm && cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" web/public/wasm_exec.js && test $(gzip -9 -c web/public/jiwa-core.wasm | wc -c) -lt 2097152
  ```
- **`done_when`:** Native protocol tests pass with `-race`; WASM binary compiles cleanly with Go `1.27.4`; `wasm_exec.js` is synced from `GOROOT`; gzipped `web/public/jiwa-core.wasm` is `< 2.0 MB` (`2097152` bytes).

---

### `SC-09` — TypeScript Core Client Adapter (`web/src/core-client/`) with `O(k)` `DeltaScoreCache`
- **`deps`:** `["SC-08"]` *(consumes read-only frozen types in `web/src/contracts/` bootstrapped by `editor-ui`)*
- **`blast_radius`:**
  - `web/src/core-client/types.ts`
  - `web/src/core-client/wasmLoader.ts`
  - `web/src/core-client/deltaCache.ts`
  - `web/src/core-client/wasmClient.ts`
  - `web/src/core-client/index.ts`
  - `web/src/core-client/__tests__/deltaCache.test.ts`
  - `web/src/core-client/__tests__/wasmClient.test.ts`
- **Implementation Requirements:**
  - Define segregated internal interfaces (`<= 4` methods each): `WasmRuntimeLoader` (2 methods), `WasmCommandBridge` (3 methods), and `DeltaScoreCache` (3 methods) in `types.ts`.
  - Implement `ImmutableDeltaScoreCache` (`deltaCache.ts`): applies `ScoreDelta` patches immutably in `O(k)` (updating `nextId`, `metadata`, touched `MeasureMetaDTO`/`MeasureDTO`, and splicing `measureIds` order when `measureOrderChanged == true`).
  - Implement `BrowserWasmLoader` (`wasmLoader.ts`): loads local `/wasm_exec.js` + streams `/jiwa-core.wasm` (`WebAssembly.instantiateStreaming` with `ArrayBuffer` fallback), zero external URLs.
  - Implement `WasmScoreCoreClient` (`wasmClient.ts`) implementing frozen `ScoreCorePort` (`web/src/contracts/ports.ts`). `getScore()` and `getHistoryMeta()` read strictly from local cache (**0** WASM crossings). `dispatch`/`undo`/`redo` parse JSON, update `DeltaScoreCache`, and return `DispatchResult`.
  - Author Vitest unit tests verifying `DeltaScoreCache` (`O(k)` single-measure patch, append/delete measure splice, metadata update, `300`-measure structural integrity) and `WasmScoreCoreClient` (mocked `WasmRuntimeLoader` verifying error zero-mutation, `markClean`, `dispose`, and 0-WASM `getScore()` reads).
- **`oracle`:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/core-client/__tests__/deltaCache.test.ts src/core-client/__tests__/wasmClient.test.ts
  ```
- **`done_when`:** `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) exits `0`; all unit tests in `deltaCache.test.ts` and `wasmClient.test.ts` pass with `0` errors.

---

### `SC-10` — Gate #2 Verification: WASM Bundle, Latency, Heap/Handle Safety & CLI↔WASM Byte Parity
- **`deps`:** `["SC-06", "SC-07", "SC-08", "SC-09"]`
- **`blast_radius`:**
  - `web/src/core-client/__tests__/gate2Parity.test.ts`
- **Implementation Requirements:**
  - Author `gate2Parity.test.ts` booting the real compiled `web/public/jiwa-core.wasm` (via local `web/public/wasm_exec.js` under Node.js `WebAssembly.instantiate`) alongside the compiled native `cmd/jiwa-cli` binary and asserting **all 4 Gate #2 pass criteria** (`04a-trd-i-c4.md` Section 6, `AC-13`, `AC-15`):
    1. **Payload Budget:** `gzip -9 web/public/jiwa-core.wasm` `< 2.0 MB` (report exact byte size).
    2. **Cold Boot & Dispatch Latency:** WASM cold boot `< 300ms`; 100 `dispatch + compilePlayback` round-trips **`p95 < 5ms`**.
    3. **CLI ↔ WASM Byte Parity (`AC-13`):** Replay command scripts for Golden Fixtures #1 (`c-major-scale`), #2 (`happy-birthday`), #3 (`bar-auto-rest-fill`), and #4 (`beat-overflow-boundary`) through BOTH native `jiwa-cli` and `jiwa-core.wasm` and assert **byte-for-byte identical** canonical `.jiwa.json` AND `PlaybackPlan` JSON.
    4. **Memory & Handle Leak Safety:** Execute 1,000 `dispatch` + `undo` cycles and verify heap delta `< 10 MB`, followed by `dispose()` confirming `globalThis.__jiwaCore === undefined` and `0` leaked `js.Func` handles.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && cd web && npx tsc --noEmit && npx vitest run src/core-client/__tests__/gate2Parity.test.ts
  ```
- **`done_when`:** Full Go `-race` test suite, TypeScript typecheck, and all 4 Gate #2 assertions pass with `0` failures, `0` races, and byte-for-byte CLI↔WASM parity across all 4 golden fixtures.

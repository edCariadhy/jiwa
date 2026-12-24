# 06. Stage 5 Software Delivery — `score-core` (`satb-choir`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `score-core`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete — All 13 tasks (`SC2-01`..`SC2-13`) implemented & verified

---

## 1. Delivered Modules & Blast Radius Compliance

All changes remain strictly within `score-core`'s declared write scope (`docs/ontology.cue`, `pkg/core/**`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/**`, `web/src/core-client/**`, `web/public/jiwa-core.wasm`, `web/public/wasm_exec.js`), with zero modifications to read-only `web/src/contracts/**`:

| Task | Delivered Files | Key Implemented Capabilities |
| :--- | :--- | :--- |
| **SC2-01** | `pkg/core/measure/{fraction,meter}.go`, `pkg/core/note/{pitch,event,rests}.go` (+ tests) | Exact rational `Fraction.DecomposeWestern()` (`1/1..1/32`, dotted `3/2..3/32`, double-dotted `7/8..7/32`); `TimeSignature.IsCompound()` & `CompoundBeatUnit()`; `RestDecompositionStrategy` (`DyadicRestStrategy`, `NonDyadicRestStrategy`) preserving Epic 1 rest expectations; expanded 88-key `A0..C8` (`21..108`) pitch bounds, `DefaultOctaveForClef`, `PitchFromMIDI`, clef-aware `NearestOctave`, and `Lyric` (`Verse 1..4`, `SyllabicKind`, rest rejection). |
| **SC2-02** | `pkg/core/score/{id,errors,span,score,part,factory,validate,codec}.go` (+ tests) | v2.0 multistaff `Score` AST (`PartRole`, 5 clefs `treble|treble-8vb|alto|tenor|bass`, 1–2 voices/staff, `Spans []Span`), monotonic `t_`/`sl_`/`dyn_`/`hp_` IDs, 5 Epic 2 `DomainErrorCode`s (`ErrInvalidSpan`, `ErrInvalidClef`, `ErrDslSyntax`, `ErrPayloadTooLarge`, `ErrUnsupportedMusicXML`), `Specification[T]` validation, `ScoreFactory` presets (`satb-choir`, `satb-piano`, `single-melody`), lossless v1.0→v2.0 `DecodeJSON`, and `BeatToSeconds` relocation to `pkg/core/playback` (`0` `float64` in `pkg/core/score`). |
| **SC2-03** | `pkg/core/score/{command,command_v2,apply_event,apply_score,apply_structure,apply_voicing,apply_helpers,delta}.go` (+ `epic2_test.go`) | Complete 25-command pure AST engine (`PutEvent{AutoTie}`, `BatchCommand`, `InitEnsemblePreset`, `AddPart`/`RemovePart`, `SetStaffClef`, `AddVoice`/`RemoveVoice`, `SetEventLyrics`, `AddSpan`/`RemoveSpan`, `ApplyVoicingTransform`), Stage-4 `reconcileSpans`, `VoicingTransformStrategy` (`invert-up`, `invert-down`, `spread-close`, `spread-open` with Soprano lock, `pedalLock`, and `Close->Open->Close` idempotency), and invertible multistaff `O(k)` `Patch`/`Delta`. |
| **SC2-04** | `pkg/core/score/{rehearsal_link,jw1}.go`, `pkg/core/session/{session,reconcile_prop_test}.go` | Stdlib `compress/flate` + `base64.RawURLEncoding` `JW1` `RehearsalLinkCodec` (`4096`-char encode cap, `256 KB` `io.LimitReader` inflate guard, zero `float64` via integer `RateBps`); `Session.NewPreset`/`ResetPreset`; 600-iteration deterministic PRNG `TestPropertyReconcileSpans` (`0` dangling spans). |
| **SC2-05** | `pkg/core/playback/{playback,expression}.go`, `playback_test.go` | Multi-part `DefaultPlaybackCompiler`: tie coalescing (`TimedEvent.TiedEventIDs`), 1:1 `PlayheadSpan`s, gapless `MeasureSpan`s (`BeatDurationSec`), `pp..ff` dynamics + exact rational hairpin linear interpolation, and deterministic FNV-64a humanization (`TimingOffsetUs ∈ [-6000..+6000]`, `±4` velocity). |
| **SC2-06** | `pkg/core/lint/{lint,lint_test}.go` | Zero-float pure-Go `ChoralLinter`: sounding SATB tessitura & sustained `G5`/`G4 >= 3/4` strain (tie-coalesced), exact rational `PARALLEL_FIFTH` (excluding diminished 5ths), `PARALLEL_OCTAVE`, and adjacent `VOICE_CROSSING`, ignoring `piano`/`melody` and rests (`821 µs/op` with `-race` on 16-bar SATB+Piano). |
| **SC2-07** | `pkg/core/dsl/{dsl,lyric,dsl_test}.go` | Pure-Go `DslParser`: Note-DSL (`|`, `@pp..@ff`, `r[:dur]`, `<abs\|deg>[:dur][~]`, sticky duration, key-relative scale degrees, Flow Auto-Tie) and `L:` Lyric Strip (skipping rests and `Tie.EndEventID` continuations), compiling into 1 atomic `BatchCommand` with `{Column, Token, Message}` zero-mutation errors. |
| **SC2-08** | `pkg/core/musicxml/{codec,export,import,import_measure,import_types,codec_test}.go` | Bounded stdlib `encoding/xml` `<score-partwise>` codec: exact `<divisions>` rationals, 5 clefs, `<transpose>`, `<backup>`/`<forward>`, `<tie>`/`<slur>`/`<dynamics>`/`<wedge>`/`<lyric>`, 8 sorted `WarningCode`s, `<score-timewise>`/`.mxl` ZIP rejection, and 0-warning *Abide With Me* round-trip. |
| **SC2-09** | `docs/ontology.cue`, `pkg/core/{purity_test,abide_golden_test}.go` | Registered `lint`, `dsl`, `musicxml`, updated `playback`, added 7 exclusive Go entities, 8 invariants, and 11 actions; `TestStaticCorePurity` enforces 8-domain DAG, zero external/forbidden imports, zero non-allowlisted floats, ISP `<= 4`, anti-anemic `>= 1`; `TestGoldenAbideWithMeSATB` verifies 4-bar `10.000s`, 8-bar `20.000s`, Tenor Bar 4 tie coalesce (`1.875s`), Bar 7 `A♮4`, `0` lint diagnostics, `0`-warning MusicXML round-trip, and `< 4096`-char `JW1` link. *(Note: `PlayheadSpan` and `MeasureSpan` also appear as TypeScript DTO interfaces in frozen `web/src/contracts/playback.ts`, so like `TimedEvent`, they are omitted from `docs/ontology.cue`'s exclusive-ownership `entities:` map to keep `bizwf ontology check` clean.)* |
| **SC2-10** | `cmd/jiwa-cli/{main,main_test}.go` | Extended CLI with all 8 subcommands: `validate`, `replay` (`preset` & `dsl` ops), `compile-playback` (`--no-humanize`), `lint`, `import-xml`, `export-xml`, `encode-link`, `decode-link`. |
| **SC2-11** | `cmd/jiwa-wasm/{protocol,main,protocol_test}.go`, `web/public/{jiwa-core.wasm,wasm_exec.js}` | 16-method `globalThis.__jiwaCore` WASM bridge with `Diagnostics`, `Warnings`, `DslError`, multistaff `O(k)` `Delta`, `js.Func` lifecycle cleanup, and synced Go 1.27.4 `wasm_exec.js`. |
| **SC2-12** | `web/src/core-client/{types,deltaCache,wasmClient}.ts`, `__tests__/{deltaCache,wasmClient}.test.ts` | Upgraded `WasmScoreCoreClient` implementing all 18 `ScoreCorePort` methods and multistaff `O(k)` `ImmutableDeltaScoreCache` across all `(partId, staffId, measureId)` slots and `spans`. |
| **SC2-13** | `web/src/core-client/__tests__/gate2Parity.test.ts` | Verified WASM payload budget, cold boot, latency SLA, 1,000-cycle leak/dispose safety, >16-bar multistaff undo/redo delta parity, and byte-for-byte CLI↔WASM parity across Epic 1 & Epic 2 fixtures. |

---

## 2. Final Verification Results (Post-Final-Edit)

All pure domain Go files under `pkg/core/*/*.go` are strictly `<= 431` LOC (`<= 500` LOC ratchet).

| Verification Gate | Command | Observed Result |
| :--- | :--- | :--- |
| **LOC Ratchet (`<= 500`)** | `wc -l pkg/core/*/*.go \| awk '$2 !~ /_test\.go$/'` | Max pure domain file: `431` LOC (`pkg/core/score/command.go`). |
| **Ontology Gate** | `bizwf ontology check` | `OK ontology check passed (124 files checked)`. |
| **Go Core + Adapters (`-race`)** | `GOMAXPROCS=2 go test -race -count=1 ./...` | All 10 packages (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`) passed with `0` failures. |
| **TypeScript Strict Check** | `cd web && npx tsc --noEmit` | Exited `0` with `0` errors. |
| **Vitest Core-Client & Gate #2** | `cd web && npx vitest run src/core-client/__tests__/deltaCache.test.ts src/core-client/__tests__/wasmClient.test.ts src/core-client/__tests__/gate2Parity.test.ts` | `3` test files, `7` tests passed: `jiwa-core.wasm` raw `6,576,653` B, gzip-9 **`1,767,581` B** (`< 2,621,440` B); cold boot **`22.02ms`** (`< 300ms`); 100× 8-bar SATB+Piano `dispatch + compilePlayback + lint` **`p95 = 1.443ms`** (`< 5ms`); 1,000× `dispatch + undo` heap delta **`5.28 MB`** (`< 15 MB`); `globalThis.__jiwaCore === undefined` after `dispose()`; byte-identical CLI↔WASM outputs across all tested fixtures. |

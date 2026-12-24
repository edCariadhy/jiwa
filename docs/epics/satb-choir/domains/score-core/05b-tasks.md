# 05b. Implementation Task DAG — `score-core` (`satb-choir`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `score-core`  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `go.mod`, `docs/ontology.cue` (Go domain registrations per `04a` Section 5), `pkg/core/**`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/**`, `web/src/core-client/**`, `web/public/jiwa-core.wasm`, `web/public/wasm_exec.js`  
> **Read-Only Contract Dependency:** `web/src/contracts/**` (frozen in `04a-trd-i-c4.md` Section 6.4; updated verbatim by `editor-ui`)

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Gates |
| :--- | :--- | :--- | :--- |
| **SC2-01** | `measure` & `note` Evolution: Dotted Western Decomposition, 88-Key `A0..C8` Clef-Aware Pitch & `Lyric` | `[]` | `AC-1`, `AC-2`, `AC-4` |
| **SC2-02** | Multistaff v2.0 `Score` AST, 5 Clefs, `Span`s, `reconcileSpans`, Presets, v1->v2 Codec & `BeatToSeconds` Migration | `["SC2-01"]` | `AC-1`, `AC-2`, `AC-4` |
| **SC2-03** | Complete 25-Command Engine, Flow Auto-Tie, `BatchCommand`, `ApplyVoicingTransform` & Multistaff `Patch`/`Delta` | `["SC2-02"]` | `AC-3`, `AC-7`, `AC-9` |
| **SC2-04** | `session.Session` v2.0 Presets, `JW1` Rehearsal Link Codec (`4096` chars / `256 KB`) & `>= 500`-Iter Span Fuzzing | `["SC2-03"]` | `AC-3`, `AC-17` |
| **SC2-05** | Multi-Part Expressive `PlaybackCompiler`: Tie Coalescing, `PlayheadSpan`/`MeasureSpan`, Hairpins & FNV-64a Humanization | `["SC2-04"]` | `AC-1`, `AC-13`, `AC-19` |
| **SC2-06** | "Silence = Good" Pure-Go Choral Linter (`pkg/core/lint`, `< 1ms` SLA) | `["SC2-04"]` | `AC-1`, `AC-11`, `AC-19` |
| **SC2-07** | Pure-Go Mini-DSL & Lyric Strip Parser (`pkg/core/dsl`) | `["SC2-04"]` | `AC-10`, `AC-19` |
| **SC2-08** | Bounded MusicXML v1 `<score-partwise>` Codec (`pkg/core/musicxml`, stdlib `encoding/xml`) | `["SC2-04"]` | `AC-18`, `AC-19` |
| **SC2-09** | 8-Domain `docs/ontology.cue` Delta, Static Purity Gate (`purity_test.go`) & Golden Fixture #1 (*Abide With Me*) Suite | `["SC2-05", "SC2-06", "SC2-07", "SC2-08"]` | `AC-1`, `AC-19`, `Gate #2` |
| **SC2-10** | Native CLI Adapter Evolution (`cmd/jiwa-cli`: 8 Subcommands) | `["SC2-09"]` | `AC-17`, `AC-18`, `AC-19` |
| **SC2-11** | Browser WASM Bridge Evolution (`cmd/jiwa-wasm`: 16 Methods + Multistaff Delta + `wasm_exec.js` Sync) | `["SC2-09"]` | `Gate #2`, `AC-19` |
| **SC2-12** | TypeScript Core Client Evolution (`web/src/core-client/`: Multistaff `ImmutableDeltaScoreCache` & Epic 2 `ScoreCorePort`) | `["SC2-11"]` | `Gate #2`, `AC-19` |
| **SC2-13** | Gate #2 Verification: WASM `< 2.5 MB` gz, `< 5ms` p95 Latency, Heap/Handle Safety & CLI↔WASM Byte Parity | `["SC2-10", "SC2-11", "SC2-12"]` | `Gate #2`, `AC-19`, `AC-20` |

> **Parallelism Note:** After `SC2-04`, tasks `SC2-05`, `SC2-06`, `SC2-07`, and `SC2-08` have strictly disjoint package scopes (`playback`, `lint`, `dsl`, `musicxml`) and may run in parallel. After `SC2-09`, `SC2-10` (`cmd/jiwa-cli`) and `SC2-11` (`cmd/jiwa-wasm`) may also run in parallel.

---

## 2. Detailed Task Specifications

### `SC2-01` — `measure` & `note` Evolution: Dotted Western Decomposition, 88-Key `A0..C8` Clef-Aware Pitch & `Lyric`
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/measure/fraction.go`
  - `pkg/core/measure/meter.go`
  - `pkg/core/measure/fraction_test.go`
  - `pkg/core/measure/meter_test.go`
  - `pkg/core/note/pitch.go`
  - `pkg/core/note/event.go`
  - `pkg/core/note/rests.go`
  - `pkg/core/note/pitch_test.go`
  - `pkg/core/note/rests_test.go`
- **Implementation Requirements:**
  - Add `Fraction.DecomposeWestern() (baseDen int64, dots int, ok bool)` covering undotted (`1/1..1/32`), single-dotted (`3/2, 3/4, 3/8, 3/16, 3/32`), and double-dotted (`7/8, 7/16, 7/32`) exact rationals with zero floats.
  - Add `TimeSignature.IsCompound() bool` (`6/8, 9/8, 12/8`) and `TimeSignature.CompoundBeatUnit() Fraction`. Preserve 100% of existing Epic 1 `bar-auto-rest-fill` expectations in `pkg/core/note/rests.go` (`RestDecompositionStrategy` interface `<= 4` methods with `DyadicRestStrategy` & `NonDyadicRestStrategy`).
  - Expand `note.MinMIDIPitch = 21` (`A0`) and `note.MaxMIDIPitch = 108` (`C8`).
  - Add `DefaultOctaveForClef(clef string) int` (`treble: 4, treble-8vb: 3, alto: 4, tenor: 3, bass: 3`), `PitchFromMIDI(midi int, key KeySignature) Pitch`, and clef-aware `NearestOctave(prev *Pitch, step PitchStep, key KeySignature, defaultOctave int) Pitch` (defaulting `<= 0` to `4`).
  - Add `SyllabicKind` (`single|begin|middle|end`), `Lyric{Verse, Text, Syllabic}` with `Validate() error`, `Event.Lyrics []Lyric`, and `Event.WithLyrics([]Lyric)` enforcing `Verse ∈ [1..4]`, unique verses, and forbidding lyrics on `KindRest`.
  - Add unit tests for `DecomposeWestern`, `A0..C8` boundary clamping, clef-aware nearest octave, `PitchFromMIDI`, and `Lyric` validation while keeping all Epic 1 tests green.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/measure/... ./pkg/core/note/...
  ```
- **`done_when`:** All existing Epic 1 and new Epic 2 `measure` and `note` unit tests pass with `-race` and `0` float references.

---

### `SC2-02` — Multistaff v2.0 `Score` AST, 5 Clefs, `Span`s, `reconcileSpans`, Presets, v1->v2 Codec & `BeatToSeconds` Migration
- **`deps`:** `["SC2-01"]`
- **`blast_radius`:**
  - `pkg/core/score/id.go`
  - `pkg/core/score/errors.go`
  - `pkg/core/score/span.go`
  - `pkg/core/score/score.go`
  - `pkg/core/score/validate.go`
  - `pkg/core/score/codec.go`
  - `pkg/core/score/id_test.go`
  - `pkg/core/score/validate_test.go`
  - `pkg/core/score/codec_test.go`
  - `pkg/core/playback/playback.go` *(move `BeatToSeconds` helper out of `pkg/core/score` so `pkg/core/score` has `0` `float64`)*
- **Implementation Requirements:**
  - Extend `id.go` with span prefixes `PrefixTie = "t"`, `PrefixSlur = "sl"`, `PrefixDynamic = "dyn"`, `PrefixHairpin = "hp"`.
  - Extend `errors.go` with all 5 Epic 2 error codes: `ErrInvalidSpan`, `ErrInvalidClef`, `ErrDslSyntax`, `ErrPayloadTooLarge`, `ErrUnsupportedMusicXML` (16 total).
  - Create `span.go` defining `Span`, `SpanKind`, `DynamicLevel`, `HairpinDirection` with receiver methods (`Validate`, `Clone`, `Prefix`, `IsTie`, `IsSlur`, `IsDynamic`, `IsHairpin`) and deterministic `Score.reconcileSpans()` + `Score.TiedContinuationIDs()`.
  - Evolve `score.go`: add `Part.ShortName`, `Part.Role` (`soprano|alto|tenor|bass|piano|melody`), 5 clefs (`treble|treble-8vb|alto|tenor|bass` rejecting invalid clefs with `ErrInvalidClef`), `Score.Spans []Span`, multistaff helpers (`FindStaff`, `FindVoiceLocation`, `FindEventLocation`, clef-aware `ResolveNearestOctave`), and `ScoreFactory` presets (`NewPreset("satb-choir" | "satb-piano" | "single-melody", cfg)`).
  - Remove `Tempo.BeatToSeconds` from `pkg/core/score/score.go` and relocate exact-rational `BeatToSeconds(tempo score.Tempo, beat measure.Fraction) float64` into `pkg/core/playback/playback.go` so `pkg/core/score` has **zero** `float64` references.
  - Evolve `validate.go` with `Specification[T]` (`1` method) composing `HeaderSpec`, `UniqueIDSpec`, `MultistaffCapacitySpec` (`1..2` voices/staff, `len(Measures) == len(MeasureMap)` on every staff), and `SpanIntegritySpec` (exact rational tie contiguity, pitch equality, non-branching degree, no lyrics on `Tie.EndEventID`, slur ordering, unique dynamic per `(staffId, startEventId)`, non-overlapping hairpins).
  - Evolve `codec.go`: `DecodeJSON` accepts `"1.0"` and `"2.0"`, transparently upgrading `"1.0"` to `"2.0"` (`Role = "melody"`, `ShortName = "Mel"`, `Spans = nil`) while preserving 100% of `NodeID`s, `NextID`, pitches, and durations (`AC-2`); `EncodeJSON` always writes `"2.0"`.
  - Author `TestV1LegacyCompat` & `TestEnsemblePresets` loading `docs/epics/satb-choir/fixtures/v1-legacy-compat.fixture.json` and Epic 1 v1.0 golden fixtures, plus `TestV2JsonExpressionRoundTrip` (`AC-4`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/score/... -run "TestV1LegacyCompat|TestEnsemblePresets|TestV2JsonExpressionRoundTrip|TestValidate|TestDeterministicIDs" && go test -race -count=1 ./pkg/core/playback/...
  ```
- **`done_when`:** Epic 1 v1.0 fixtures decode losslessly into v2.0 preserving 100% of IDs; all 3 ensemble presets initialize valid multistaff scores; `pkg/core/score` contains zero `float64` references; all tests pass with `-race`.

---

### `SC2-03` — Complete 25-Command Engine, Flow Auto-Tie, `BatchCommand`, `ApplyVoicingTransform` & Multistaff `Patch`/`Delta`
- **`deps`:** `["SC2-02"]`
- **`blast_radius`:**
  - `pkg/core/score/command.go`
  - `pkg/core/score/apply_event.go`
  - `pkg/core/score/apply_score.go`
  - `pkg/core/score/apply_voicing.go`
  - `pkg/core/score/delta.go`
  - `pkg/core/score/commands_test.go`
  - `pkg/core/score/voicing_test.go`
- **Implementation Requirements:**
  - Upgrade `delta.go` to multistaff `StaffMeasurePatch`, `MeasurePatch{MeasureID, Meta, StaffMeasures}`, `Delta{..., SpansChanged, Spans}`, and invertible multistaff `Patch` (`ApplyForward`, `ApplyReverse`, `ToDelta`) handling localized bar edits in `O(k)`, multi-staff measure insert/delete, span diffs, and structural resets (`StructureChanged`).
  - Evolve all 14 existing commands to resolve `(part, staff, measure, voice, event)` across all parts/staves, synchronize `AppendMeasure`/`DeleteMeasure`/`SetTimeSignature`/`SetPickupDuration` across every staff, and run Stage-4 `reconcileSpans` before `Score.Validate()`.
  - Implement `PutEventCommand.AutoTie`: splits overflowing notes across barlines, auto-appends synchronized measures when needed, mints contiguous `Tie` spans, suppresses lyrics on continuations, and returns **1** atomic `Patch` (`AC-3`).
  - Implement all 11 new commands in `command.go`, `apply_event.go`, `apply_score.go`, and `apply_voicing.go`: `BatchCommand`, `InitEnsemblePresetCommand`, `AddPartCommand`, `RemovePartCommand`, `SetStaffClefCommand`, `AddVoiceCommand`, `RemoveVoiceCommand`, `SetEventLyricsCommand`, `AddSpanCommand`, `RemoveSpanCommand`, and `ApplyVoicingTransformCommand` (backed by 2-method `VoicingTransformStrategy` for `invert-up`, `invert-down`, `spread-close`, `spread-open`, locking Soprano `p_S`, enforcing `p_B <= p_T <= p_A <= p_S`, honoring `pedalLock`, and ensuring idempotent `Close -> Open -> Close`).
  - Author `TestFlowAutoTie` (from `shadow-rhythm-and-auto-tie.fixture.json`), `TestBatchCommandAtomicity` (`AC-7`, including batch-transposed tied pair preservation), and `TestGoldenVoicingTransforms` (from `voicing-and-choral-lint.fixture.json`, `AC-9`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/score/... -run "TestFlowAutoTie|TestBatchCommandAtomicity|TestGoldenVoicingTransforms|TestApply"
  ```
- **`done_when`:** All 25 commands execute atomically via `Score.Apply`; Flow Auto-Tie, `BatchCommand`, and Voicing Transforms satisfy all fixture invariants and 1-step undo reversibility with `-race`.

---

### `SC2-04` — `session.Session` v2.0 Presets, `JW1` Rehearsal Link Codec (`4096` chars / `256 KB`) & `>= 500`-Iter Span Fuzzing
- **`deps`:** `["SC2-03"]`
- **`blast_radius`:**
  - `pkg/core/score/rehearsal_link.go`
  - `pkg/core/score/rehearsal_link_test.go`
  - `pkg/core/session/session.go`
  - `pkg/core/session/session_test.go`
- **Implementation Requirements:**
  - Implement `RehearsalLinkCodec` (`LinkCodec` 2-method interface) in `pkg/core/score/rehearsal_link.go` using pure stdlib `compress/flate` (level 9) + `encoding/base64.RawURLEncoding`:
    - Compact `JW1` text format stripping redundant `NodeID`s and re-minting deterministically on decode.
    - Enforce `MaxRehearsalHashChars = 4096` on `Encode` (`ErrPayloadTooLarge` with `CharLength`).
    - Enforce `MaxDecompressBytes = 262144` (`256 KB` via `io.LimitReader`) + full `Score.Validate()` on `Decode` (`AC-17`).
    - Parse/format query parameters `mode=rehearse&focus=<s|a|t|b|pno|all>[&loop=<M>-<N>][&rate=<R>]`.
  - Evolve `pkg/core/session/session.go`: add `NewPreset(preset score.EnsemblePreset) *Session`, `Session.ResetPreset(preset)`, and propagate `FullScoreReset = outcome.Patch.StructureChanged || ...` cleanly; keep `CommandDispatcher` (`3` methods) and `SessionLifecycle` (`3` methods) `<= 4` methods each.
  - Author `TestRehearsalHashJW1` (loading `musicxml-and-rehearsal-link.fixture.json`, verifying round-trip, URL param parsing, `> 4096` `ErrPayloadTooLarge`, and `> 256 KB` zip-bomb rejection).
  - Author `TestPropertyReconcileSpans` (`AC-3`, `shadow-rhythm-and-auto-tie.fixture.json`): deterministic seeded PRNG (`>= 500` iterations) exercising deletes, rest overwrites, duration resizes, pitch edits, measure inserts/deletes, Flow Auto-Tie, and `Undo`/`Redo` across SATB scores, asserting **`0` dangling span endpoints** and `Score.Validate() == nil` after every step.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/score/... -run TestRehearsalHashJW1 && go test -race -count=1 ./pkg/core/session/... -run "TestPropertyReconcileSpans|TestUndoRedo|TestSession"
  ```
- **`done_when`:** `TestRehearsalHashJW1` (including zip-bomb and `4096`-char cap) and `TestPropertyReconcileSpans` (`>= 500` iterations, `0` dangling spans) pass 100% with `-race`.

---

### `SC2-05` — Multi-Part Expressive `PlaybackCompiler`: Tie Coalescing, `PlayheadSpan`/`MeasureSpan`, Hairpins & FNV-64a Humanization
- **`deps`:** `["SC2-04"]`
- **`blast_radius`:**
  - `pkg/core/playback/playback.go`
  - `pkg/core/playback/playback_test.go`
- **Implementation Requirements:**
  - Evolve `pkg/core/playback/playback.go` to implement the 1-method `Compiler` interface (`DefaultPlaybackCompiler.Compile(s *score.Score, revision int, opts CompileOptions) (Plan, error)` plus package helper `Compile`):
    - Emit `MeasureSpans []MeasureSpan` (gapless bar timing + `BeatDurationSec` for beat-boundary hot-swap).
    - Emit `PlayheadSpans []PlayheadSpan` (1:1 for every note, rest, and tied continuation with `TiedFromID`).
    - Emit coalesced `Events []TimedEvent` (pitched audio notes only: merged tie chains with `TiedEventIDs`, `PartID`, `StaffID`, `VoiceSlot`, `Instrument ∈ {"vocal","piano"}`).
    - Apply per-staff dynamics (`pp=38, p=54, mp=70, mf=86, f=102, ff=116`, default `mf=86`) and exact rational linear hairpin interpolation (`Velocity -> EndVelocity`, zero float math in interpolation).
    - Apply deterministic `hash/fnv.New64a()` humanization (`TimingOffsetUs ∈ [-6000..+6000]`, velocity `±4`) when `opts.Humanize == true`; deterministic canonical sort order.
    - Keep `float64` strictly confined to allowlisted `*Sec` fields on `Plan`, `TimedEvent`, `PlayheadSpan`, and `MeasureSpan`.
  - Author unit tests covering multi-part tie coalescing (including Tenor Bar 4 `Bb3(1/2)~Bb3(1/4)` -> `1` `TimedEvent` `1.875s` + `2` `PlayheadSpan`s), `treble-8vb` sounding pitch parity (no extra octave drop), hairpin ramps, deterministic FNV-64a repeatability across repeated runs, and Epic 1 regression fixtures (`5/10`, `8/10`, `40/240 BPM`, *Happy Birthday*).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/playback/...
  ```
- **`done_when`:** All multi-part playback, tie coalescing, hairpin, humanization determinism, and Epic 1 regression tests pass with `-race`.

---

### `SC2-06` — "Silence = Good" Pure-Go Choral Linter (`pkg/core/lint`, `< 1ms` SLA)
- **`deps`:** `["SC2-04"]`
- **`blast_radius`:**
  - `pkg/core/lint/lint.go`
  - `pkg/core/lint/lint_test.go`
- **Implementation Requirements:**
  - Create stdlib-only `pkg/core/lint` importing only `measure`, `note`, `score` (zero `float32`/`float64`).
  - Define `LintCode`, `LintSeverity`, `Diagnostic` (with receiver methods `Key()`, `Validate()`), 1-method `Linter` interface, and `ChoralLinter` implementing `Analyze(s *score.Score) []Diagnostic`.
  - Implement sounding SATB tessitura checks (`S: 60..79` + sustained `G5 >= 3/4`, `A: 55..74`, `T: 48..67` + sustained `G4 >= 3/4`, `B: 41..62`) with tie-chain deduplication on head `eventId`, ignoring `piano`/`melody` and rests.
  - Implement exact rational voice-leading checks across coalesced vocal spans: `PARALLEL_FIFTH` (excluding diminished 5ths), `PARALLEL_OCTAVE` (6 vocal pairs, requiring contiguous non-resting motion in the same direction with both voices moving), and `VOICE_CROSSING` (`U < L` on adjacent pairs `(S,A)`, `(A,T)`, `(T,B)`).
  - Author `lint_test.go` verifying **every** positive and zero-false-positive vector in `docs/epics/satb-choir/fixtures/voicing-and-choral-lint.fixture.json`, tied-chain deduplication, and `BenchmarkLint` asserting **`< 1ms`** on 8–32 bar SATB+Piano (`AC-11`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -bench=BenchmarkLint ./pkg/core/lint/...
  ```
- **`done_when`:** All positive/negative choral lint vectors pass with `0` false positives; `BenchmarkLint` runs `< 1ms` per op with `-race` and `0` floats.

---

### `SC2-07` — Pure-Go Mini-DSL & Lyric Strip Parser (`pkg/core/dsl`)
- **`deps`:** `["SC2-04"]`
- **`blast_radius`:**
  - `pkg/core/dsl/dsl.go`
  - `pkg/core/dsl/dsl_test.go`
- **Implementation Requirements:**
  - Create stdlib-only `pkg/core/dsl` importing only `measure`, `note`, `score` (zero `float32`/`float64`).
  - Define `ParseRequest`, `SyntaxError{Column, Token, Message}` (implementing `Error()`), 1-method `Parser` interface, and `DslParser.Parse(s *score.Score, req ParseRequest) (score.BatchCommand, error)`.
  - Implement Note-DSL (`|`, `@pp..@ff`, `r[:dur]`, `<abs_pitch|deg_pitch>[:dur][~]`, sticky duration, key-relative scale degrees `1..7` with `'`/`,`, tie chaining, Flow Auto-Tie across barlines) and `L:` Lyric Strip (hyphenated syllables `begin`/`middle`/`end`/`single`, `_` melisma, `.` skip, strictly skipping rests and `Tie.EndEventID` continuations).
  - Guarantee **atomic zero-mutation** on any syntax error (returning exact 1-based `{Column, Token, Message}` wrapped in `score.ErrDslSyntax`).
  - Author `dsl_test.go` covering every vector in `docs/epics/satb-choir/fixtures/dsl-and-lyric-strip.fixture.json` (`AC-10`), verifying 1-step undo atomicity when dispatched into `session.Session`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/dsl/...
  ```
- **`done_when`:** All Note-DSL, scale-degree, Lyric Strip, and syntax-error zero-mutation fixture vectors pass with `-race`.

---

### `SC2-08` — Bounded MusicXML v1 `<score-partwise>` Codec (`pkg/core/musicxml`, stdlib `encoding/xml`)
- **`deps`:** `["SC2-04"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/codec.go`
  - `pkg/core/musicxml/import.go`
  - `pkg/core/musicxml/export.go`
  - `pkg/core/musicxml/codec_test.go`
- **Implementation Requirements:**
  - Create stdlib-only `pkg/core/musicxml` using Go `encoding/xml` only, importing only `measure`, `note`, `score` (zero `float32`/`float64`).
  - Define `WarningCode` (all 8 frozen codes from `04a` Section 6.4), `Warning` (with `SortKey()`), `ImportResult`, 2-method `XMLCodec` interface, and `MusicXMLCodec` (`Import`, `Export`).
  - Reject `<score-timewise>`, binary `.mxl` ZIP magic bytes (`PK\x03\x04`), and malformed XML with `score.ErrUnsupportedMusicXML`.
  - Implement exact rational `<divisions>` conversion (`Fraction(d, 4*divisions)`), `<part-list>`, 5 clefs + `<clef-octave-change>`, `<transpose>` (`WarnTranspositionApplied`), `<backup>`/`<forward>`, 2-voice/chord handling (`WarnChordTruncated`, `WarnExtraVoiceDropped`), `<tie>`/`<slur>`/`<dynamics>`/`<wedge>` (`WarnDynamicCoerced`, `WarnUnclosedSpan`), `<lyric>` stripping on `tieStop` (`WarnLyricOnTiedNote`), `<grace/>` & unsupported tags (`WarnUnsupportedElement`), and capacity normalization (`WarnBarPaddedOrTrimmed`) with deterministic lexicographically sorted `Warnings`.
  - Author `codec_test.go` verifying lossless round-trip of 8-bar *Abide With Me* with **`0` warnings** plus all 4 unsupported-tag matrix cases and 2 rejected-format cases from `docs/epics/satb-choir/fixtures/musicxml-and-rehearsal-link.fixture.json` (`AC-18`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/musicxml/...
  ```
- **`done_when`:** 8-bar *Abide With Me* round-trips with `0` warnings and exact pitches/ties/slurs/dynamics/lyrics; all unsupported-tag and rejected-format matrix tests pass with `-race`.

---

### `SC2-09` — 8-Domain `docs/ontology.cue` Delta, Static Purity Gate (`purity_test.go`) & Golden Fixture #1 (*Abide With Me*) Suite
- **`deps`:** `["SC2-05", "SC2-06", "SC2-07", "SC2-08"]`
- **`blast_radius`:**
  - `docs/ontology.cue`
  - `pkg/core/purity_test.go`
  - `pkg/core/abide_golden_test.go`
- **Implementation Requirements:**
  - Apply the exact `docs/ontology.cue` delta frozen in `04a-trd-i-c4.md` Section 5 (registering `lint`, `dsl`, `musicxml`, updating `playback.allowed_imports` to `["measure", "note", "score"]`, adding 9 entities, 8 purity/no-float invariants, and 11 Epic 2 actions).
  - Update `pkg/core/purity_test.go` to enforce all 8 pure-Go domains, `floatFieldAllowlist` (`Plan.TotalDurationSec`, `TimedEvent.StartSec/DurationSec`, `PlayheadSpan.StartSec/DurationSec`, `MeasureSpan.StartSec/DurationSec/BeatDurationSec`), zero forbidden/external imports, ISP `<= 4` methods on all interfaces, and anti-anemic `>= 1` receiver method on every domain entity/value object/service across all 8 packages.
  - Author `TestGoldenAbideWithMeSATB` in `pkg/core/abide_golden_test.go` loading `docs/epics/satb-choir/fixtures/abide-with-me-satb.fixture.json` and asserting:
    1. Exact rational bar capacities `{1, 1}` across all 4 parts × 8 bars; `A♮4` (`MIDI 69, alter: 0`) in Bar 7 Soprano.
    2. Exact `PlaybackPlan` duration **`10.000s`** (4-bar) and **`20.000s`** (8-bar); Tenor Bar 4 coalesced tie (`1` `TimedEvent`, `midiPitch: 58`, `startBeat: {3, 1}`, `durationBeat: {3, 4}`, `startSec: 7.5`, `durationSec: 1.875`, `2` `PlayheadSpan`s, `0` lyrics on continuation).
    3. **`0`** `pkg/core/lint` diagnostics across all 8 bars.
    4. MusicXML export/import round-trip with **`0`** warnings.
    5. `JW1` Rehearsal Link encodes strictly **`< 4096` chars** and decodes losslessly.
  - Author `BenchmarkHotEditSATBPiano` verifying `Apply + Compile + Lint` runs well under `< 5ms` on 8-bar SATB + Piano.
- **`oracle`:**
  ```bash
  bizwf ontology check && go test -race -count=1 ./pkg/core/... -run "TestStaticCorePurity|TestGoldenAbideWithMeSATB" && go list -f '{{.ImportPath}}: {{.Imports}}' ./pkg/core/...
  ```
- **`done_when`:** `bizwf ontology check` exits `0` with `0` diagnostics; `TestStaticCorePurity` and `TestGoldenAbideWithMeSATB` pass 100% with `-race`; all 8 packages import Go stdlib + declared acyclic internal DAG only.

---

### `SC2-10` — Native CLI Adapter Evolution (`cmd/jiwa-cli`: 8 Subcommands)
- **`deps`:** `["SC2-09"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main.go`
  - `cmd/jiwa-cli/main_test.go`
- **Implementation Requirements:**
  - Extend `cmd/jiwa-cli` to support all 8 subcommands from `04a` Section 6.1: `validate`, `replay` (adding `preset` & `dsl` ops), `compile-playback` (with `--no-humanize`), `lint`, `import-xml`, `export-xml`, `encode-link` (`--focus`, `--loop`, `--rate`), and `decode-link`.
  - Keep CLI strictly a thin adapter over `pkg/core/*` (zero direct AST mutation); emit canonical JSON/XML on stdout (exit `0`) and structured `DomainError` JSON on stderr (exit `1`).
  - Author integration tests in `cmd/jiwa-cli/main_test.go` covering all 8 subcommands, error exit codes, and *Abide With Me* golden pipeline.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-cli/... && go build -o /tmp/jiwa-cli ./cmd/jiwa-cli && rm -f /tmp/jiwa-cli
  ```
- **`done_when`:** `cmd/jiwa-cli` builds natively and passes all 8 subcommand tests with `-race`.

---

### `SC2-11` — Browser WASM Bridge Evolution (`cmd/jiwa-wasm`: 16 Methods + Multistaff Delta + `wasm_exec.js` Sync)
- **`deps`:** `["SC2-09"]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/protocol.go`
  - `cmd/jiwa-wasm/main.go`
  - `cmd/jiwa-wasm/protocol_test.go`
  - `web/public/jiwa-core.wasm`
  - `web/public/wasm_exec.js`
- **Implementation Requirements:**
  - Evolve `BridgeHandler` (`protocol.go`, natively testable) to expose all 16 methods: `NewSession`, `NewPreset`, `Dispatch`, `ParseDslAndApply`, `Undo`, `Redo`, `Lint`, `CompilePlayback(optsJSON)`, `ExportJSON`, `LoadJSON`, `ImportMusicXML`, `ExportMusicXML`, `EncodeRehearsalLink`, `DecodeRehearsalLink`, `MarkClean`, and `Dispose`.
  - Attach `Diagnostics` from `lint.Analyze` on every mutating `DispatchResponse`; attach `DslError` on `ErrDslSyntax`; attach `Warnings` on `ImportMusicXML`; emit multistaff `O(k)` `Delta` on localized edits and `FullScore` on structural/preset/load/import/decode resets.
  - Wire all 16 methods in `cmd/jiwa-wasm/main.go` (`//go:build js && wasm`, sole `syscall/js` file), releasing every `js.Func` on `dispose()`.
  - Build `web/public/jiwa-core.wasm` via `GOOS=js GOARCH=wasm go build -trimpath -ldflags="-s -w"` and sync `web/public/wasm_exec.js` from `$(go env GOROOT)/lib/wasm/wasm_exec.js`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/... && GOOS=js GOARCH=wasm go build -trimpath -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm && cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" web/public/wasm_exec.js && test $(gzip -9 -c web/public/jiwa-core.wasm | wc -c) -lt 2621440
  ```
- **`done_when`:** Native protocol tests pass with `-race`; WASM binary compiles cleanly; `wasm_exec.js` matches active `GOROOT`; gzipped `web/public/jiwa-core.wasm` is strictly `< 2.5 MB` (`2,621,440` bytes).

---

### `SC2-12` — TypeScript Core Client Evolution (`web/src/core-client/`: Multistaff `ImmutableDeltaScoreCache` & Epic 2 `ScoreCorePort`)
- **`deps`:** `["SC2-11"]` *(consumes read-only frozen contracts in `web/src/contracts/**` updated by `editor-ui`)*
- **`blast_radius`:**
  - `web/src/core-client/types.ts`
  - `web/src/core-client/deltaCache.ts`
  - `web/src/core-client/wasmClient.ts`
  - `web/src/core-client/index.ts`
  - `web/src/core-client/__tests__/deltaCache.test.ts`
  - `web/src/core-client/__tests__/wasmClient.test.ts`
- **Implementation Requirements:**
  - Update `types.ts` `WasmMethod` union to all 16 bridge methods while keeping `WasmRuntimeLoader` (2), `WasmCommandBridge` (3), and `DeltaScoreCache` (3) strictly `<= 4` methods each.
  - Upgrade `ImmutableDeltaScoreCache` (`deltaCache.ts`) to apply multistaff `MeasurePatch.staffMeasures` across **all `(partId, staffId, measureId)`** slots in `O(k)`, splice `measureOrderChanged` across every staff of every part, and replace `spans` when `delta.spansChanged == true`.
  - Upgrade `WasmScoreCoreClient` (`wasmClient.ts`) to implement all 18 methods of the frozen Epic 2 `ScoreCorePort` (`04a` Section 6.4), keeping `getScore()` and `getHistoryMeta()` strictly `0`-WASM local reads.
  - Expand `deltaCache.test.ts` and `wasmClient.test.ts` to cover SATB + Piano 6-staff delta patches, multi-staff bar insert/delete splices, span updates, `parseDslAndApply`, `lint`, `importMusicXml`/`exportMusicXml`, `encodeRehearsalLink`/`decodeRehearsalLink`, and zero-mutation error handling.
- **`oracle`:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/core-client/__tests__/deltaCache.test.ts src/core-client/__tests__/wasmClient.test.ts
  ```
- **`done_when`:** `tsc --noEmit` (`strict: true`, `noUncheckedIndexedAccess: true`) exits `0`; all `deltaCache` and `wasmClient` unit tests pass with `0` errors.

---

### `SC2-13` — Gate #2 Verification: WASM `< 2.5 MB` gz, `< 5ms` p95 Latency, Heap/Handle Safety & CLI↔WASM Byte Parity
- **`deps`:** `["SC2-10", "SC2-11", "SC2-12"]`
- **`blast_radius`:**
  - `web/src/core-client/__tests__/gate2Parity.test.ts`
- **Implementation Requirements:**
  - Upgrade `gate2Parity.test.ts` to boot the compiled `web/public/jiwa-core.wasm` alongside native `cmd/jiwa-cli` and assert **all Gate #2 & `AC-19` pass criteria**:
    1. **Payload Budget:** `gzip -9 web/public/jiwa-core.wasm` strictly **`< 2.5 MB`** (`2,621,440` B).
    2. **Latency SLA:** Cold boot `< 300ms`; 100 iterations of `dispatch + compilePlayback + lint` on 8-bar SATB + Piano achieve **`p95 < 5ms`** in WASM.
    3. **CLI ↔ WASM Byte-for-Byte Parity (`AC-19`):** Verify byte-identical canonical `.jiwa.json`, `PlaybackPlan` JSON (with `humanize: true` and `false`), `LintDiagnostic[]` JSON, MusicXML export/import, and `JW1` Rehearsal Link across all 4 Epic 2 golden fixtures (*Abide With Me*, Flow Auto-Tie, Voicing Transforms + Choral Lint, MusicXML + Rehearsal Link) AND Epic 1 v1.0 legacy fixtures.
    4. **Memory & Handle Leak Safety:** Run 1,000 `dispatch` + `undo` cycles verifying heap delta `< 15 MB`, then invoke `dispose()` asserting `globalThis.__jiwaCore === undefined` and `0` leaked `js.Func` handles.
- **`oracle`:**
  ```bash
  bizwf ontology check && go test -race -count=1 ./... && cd web && npx tsc --noEmit && npx vitest run src/core-client/__tests__/gate2Parity.test.ts
  ```
- **`done_when`:** `bizwf ontology check`, full Go `-race` test suite, TypeScript typecheck, and all Gate #2 assertions pass with `0` failures and byte-for-byte CLI↔WASM parity.

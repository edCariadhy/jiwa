# 05a. TRD II — Domain & Essential Complexity Design (`musicxml-playback`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — depends on Wave 1 `score-core`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`musicxml-playback`)  
> **State Diagram:** `state_diagram_needed: false` *(pure stateless codecs and playback compiler; zero persistent mutable lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `musicxml` and `playback` allow `["measure", "note", "score"]`, `pure: true`, `INV-MUSICXML-PURE`, `INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `pkg/core/musicxml` discards every articulation, fermata, and ornament as an unsupported warning, losing 1,388 corpus markings and blocking three classical scores from passing. This design decodes and exports all expression tags losslessly with rest-fermata pinning and duplicate deduplication, while extending `pkg/core/playback` with globally synchronized exact-rational fermatas, tied-chain articulation shaping, and key-aware diatonic ornaments. Everything stays pure, standard-library Go with zero floating-point drift and zero changes to frozen governance or corpus files.

## At-a-Glance Snapshot

| Dimension | Design Decision |
| :--- | :--- |
| **Pure Go Scope** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, and CLI corpus suite |
| **MusicXML Import** | Typed `<notations>` decoding, deduplication, chord merge, and rest-fermata pinning |
| **MusicXML Export** | Lossless rest fermatas and primary-tone articulations, fermatas, and ornaments |
| **Fermata Timing** | Global exact `*big.Rat` beat-to-seconds map taking maximum concurrent hold |
| **Expression Audio** | Tied head-attack and tail-release shaping plus key-aware diatonic ornament slices |
| **Port Surfaces** | Unchanged ISP ports: `XMLCodec` (2 methods) and `Compiler` (1 method) |

---

## Worked Example: Weber Concertino m37 & m26 + Bach Chorale Cadence

Trace how real corpus scores (`weber-concertino-clarinet.mxl`, `bach-bwv10.7.mxl`, `haydn-op74no1-mvt3.mxl`, and `schumann-op41no1-mvt2.mxl`) flow through `musicxml-playback`:

1. **Lossless `<notations>` decoding and deduplication:** Importing `haydn-op74no1-mvt3` reads `<articulations>` ahead of `Other` with zero unsupported warnings and normalizes all seven duplicate `<staccato/>` notes into single canonical entries.
2. **Rest-fermata pinning through gap normalization:** Importing `weber-concertino-clarinet` m37 attaches `normal` fermatas to the Clarinet and Piano right-hand dotted-half rests and pins both events through `NormalizeGaps` so neither rest fermata disappears.
3. **Global exact-rational fermata stretching:** Compiling `bach-bwv10.7` merges all four simultaneous SATB fermatas on m22 (including Soprano's tie-continuation whole note) into one global beat interval scaled once by `3/2`, keeping all four parts aligned and all written beats unchanged.
4. **Tied-chain shaping and diatonic ornaments:** Compiling `schumann-op41no1-mvt2` m56 applies release staccato (`1/2` gate) from the tie-chain tail event, while compiling `weber` m26 subdivides the trill using the measure's active key signature into diatonic `[main, upper]` slices while keeping strictly one `PlayheadSpan` per AST event.
5. **Lossless round-trip export:** Exporting writes `<notations><fermata type="upright"/></notations>` on fermata rests and writes articulations, fermatas, and ornaments on primary chord tones (`i == 0`) only, re-importing with zero expression warnings.

---

## 1. First-Principles Domain Invariants

Before referencing `encoding/xml` or `cmd/jiwa-cli`, `musicxml-playback` is governed by **eight irreducible domain truths** across three pure mathematical projections:

```text
Import  : RawBytes                                -> (Score_valid x SortedWarnings) | DomainError
Export  : Score_valid                             -> PartwiseXMLBytes               | DomainError
Compile : Score_valid x Revision x CompileOptions -> Plan_valid                     | DomainError
```

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time (`INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`):**
   - Every note duration, fermata beat interval, sounding gate, and ornament slice duration uses exact reduced `measure.Fraction` or exact `*big.Rat`.
   - Zero `float32` or `float64` identifiers may appear in non-test files under `pkg/core/musicxml/`.
   - In `pkg/core/playback/`, floating-point fields remain confined strictly to the four allowlisted DTO structs in `purity_test.go` (`Plan`, `TimedEvent`, `PlayheadSpan`, `MeasureSpan`); every new internal struct (`fermataTimeline`, `articulationProfile`, `ornamentRealizer`) carries zero float fields.
2. **Stdlib-Only Determinism & Ontology Isolation (`INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`):**
   - Both packages import Go 1.27 standard library plus ontology-permitted `measure`, `note`, and `score` only.
   - Repeated calls with identical inputs yield byte-identical JSON, XML, sorted warnings, and playback plans across CLI and WASM builds.
3. **Canonical Expression Decoding & Zero-Warning Completeness:**
   - Every `<articulations>`, `<fermata>`, and `<ornaments>` element inside `<notations>` is decoded by typed XML fields ahead of `Other`, eliminating all 1,388 corpus expression warnings without silencing unrelated Slice 4–7 tags.
   - Multiple `<notations>` blocks on one `<note>` are accumulated rather than overwritten.
   - Imported articulation and ornament slices are always deduplicated and canonically sorted via `note.NormalizeArticulations` and `note.NormalizeOrnaments`, handling duplicate tags like `haydn-op74no1-mvt3`.
   - Secondary `<chord/>` notes defensively merge any expressions onto the primary chord event.
4. **Rest-Fermata Preservation & Pitch-Only Articulations/Ornaments:**
   - Rests accept `Fermata` only; stray articulations or ornaments on a rest are discarded at import so `Event.Validate()` never fails.
   - `finalizeImportedMeasure` pins any event with `(pn.ev.IsPitched() || pn.ev.Fermata != nil) && pn.offset.Cmp(cap) < 0` into `NormalizeGaps`, preserving rest fermatas such as `weber-concertino-clarinet` m37.
5. **Lossless Primary-Tone & Rest Export:**
   - Rests with `ev.Fermata != nil` emit `<notations><fermata type="upright"/>...</notations>` (including text body for `angled` and `square`).
   - Pitched notes and chords emit `<articulations>`, `<fermata>`, and `<ornaments>` on chord tone index `0` only, preventing duplicated notation tags across stacked chord tones.
6. **Globally Synchronized Fermata Holds Without Written-Beat Drift:**
   - Every event carrying a fermata (note, chord, rest, tie head, or tie continuation) registers beat interval `[onsetBeat, endBeat)` with exact rational factor: `normal = 3/2`, `angled = 5/4`, `square = 2/1`.
   - Simultaneous fermatas across parts or voices take the **maximum** active factor on each elementary beat segment, never multiplying factors together.
   - `MeasureSpan`, `PlayheadSpan`, `TimedEvent`, and `TotalDurationSec` derive wall-clock seconds exclusively from this shared `fermataTimeline`, while `TotalDurationBeat`, `MeasureSpan.DurationBeat`, and `PlayheadSpan.DurationBeat` remain strictly equal to written rational beats.
7. **Tied-Chain Articulation Shaping:**
   - Attack articulations read from the tie-chain head event: `accent` adds `+18` velocity, `marcato` adds `+26` velocity (`3/4` gate), and `tenuto` adds `+6` velocity (`1/1` gate), clamped to `[1..127]`.
   - Release staccato reads from the tie-chain tail event (identical to head when untied): sounding gate is `3/4` when paired with `tenuto`, otherwise `1/2`.
   - Shortening sounding gate shrinks `TimedEvent.DurationBeat` and `TimedEvent.DurationSec` without altering `PlayheadSpan`, preserving gapless playhead tracking.
8. **Key-Aware Diatonic Ornament Realization & 1:1 Playhead Cardinality:**
   - Neighbor pitches compute strictly through the active measure's `KeySignature` via `Pitch.TransposeDiatonic(+1 / -1, key)`, never hardcoded chromatic semitones.
   - Multi-ornament events realize the single highest-priority ornament (`trill > turn > mordent`); chords ornament only their top pitch while sustaining lower tones; tied-start ornaments realize across the full coalesced duration.
   - Ornament slices sum exactly to the sounding duration, maintain strictly increasing start times, share `EventID`, and keep strictly one `PlayheadSpan` per AST `EventID`.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Both `pkg/core/musicxml` and `pkg/core/playback` are pure stateless transformations with zero persistent session lifecycles or multi-stage approval transitions. This matches `state_diagram_needed: false` in `01`, `02b`, and `04a`, so no Excalidraw state diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

Because `import_measure.go` already sits at 490 lines, expression XML parsing and serialization are isolated into a new cohesive `expressions.go` file, and playback fermata/ornament policies live in dedicated `fermata.go` and `ornament.go` files so every non-test file stays well under the 500-line `coding-ontology/v1` ceiling.

### 2.1 File Layout & Responsibilities

| File | Responsibility | Allowed Imports |
| :--- | :--- | :--- |
| `pkg/core/musicxml/expressions.go` *(new)* | `parsedExpressions` decoding, tag mapping, deduplication, chord merge, and XML writers | stdlib, `note` |
| `pkg/core/musicxml/import_types.go` *(updated)* | `Notations []xmlNotations` plus `xmlArticulations`, `xmlFermata`, `xmlOrnaments` | stdlib, `score` |
| `pkg/core/musicxml/voice_map.go` *(updated)* | Extend `pendingNote.mergeChordTone` to merge secondary chord expressions | stdlib, `measure`, `note`, `score` |
| `pkg/core/musicxml/import_measure.go` *(updated)* | Iterate `xn.Notations`, attach expressions on notes/rests, pin rest fermatas | stdlib, `measure`, `note`, `score` |
| `pkg/core/musicxml/export.go` *(updated)* | Export rest fermatas and primary-tone expression notations via `expressions.go` | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/fermata.go` *(new)* | `fermataTimeline` exact `*big.Rat` breakpoint map and max-factor scaling | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/ornament.go` *(new)* | `ornamentRealizer` priority selection and exact rational diatonic subdivision | stdlib, `measure`, `note` |
| `pkg/core/playback/expression.go` *(updated)* | `articulationProfile` head-attack velocity and tail-release gate policy | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/playback.go` *(updated)* | Integrate `fermataTimeline`, `articulationProfile`, and `ornamentRealizer` | stdlib, `measure`, `note`, `score` |

*(Unchanged pure files: `codec.go`, `import.go`, `reconcile.go`, `mxl.go`, `encoding.go`, and `tie_graph.go` require zero changes.)*

### 2.2 Pure Domain Logic Details

#### A. MusicXML Expression Decoding & Normalization (`pkg/core/musicxml/expressions.go`, `import_types.go`)

Define typed XML fields on `xmlNotations` ahead of `Other []xmlAnyItem` and change `xmlNote.Notations` to `[]xmlNotations` so multiple `<notations>` blocks on one note accumulate cleanly.

| MusicXML Source Element | Target AST Value | Exported MusicXML |
| :--- | :--- | :--- |
| `<staccato/>`, `<staccatissimo/>` | `note.ArticStaccato` | `<staccato/>` |
| `<accent/>` | `note.ArticAccent` | `<accent/>` |
| `<strong-accent/>` | `note.ArticMarcato` | `<strong-accent type="up"/>` |
| `<tenuto/>` | `note.ArticTenuto` | `<tenuto/>` |
| `<detached-legato/>` | `ArticStaccato`, `ArticTenuto` | `<staccato/><tenuto/>` |
| `<fermata>` (`""`, `"normal"`, other) | `note.FermataNormal` | `<fermata type="upright"/>` |
| `<fermata>angled</fermata>` | `note.FermataAngled` | `<fermata type="upright">angled</fermata>` |
| `<fermata>square</fermata>` | `note.FermataSquare` | `<fermata type="upright">square</fermata>` |
| `<trill-mark/>` | `note.OrnamentTrill` | `<trill-mark/>` |
| `<turn/>`, `<inverted-turn/>`, `<delayed-turn/>` | `note.OrnamentTurn` | `<turn/>` |
| `<mordent/>`, `<inverted-mordent/>` | `note.OrnamentMordent` | `<mordent/>` |

- **Non-corpus sub-tags:** Unmapped children inside `<articulations>` (such as `breath-mark`, `caesura`, `spiccato`) and `<ornaments>` (such as `wavy-line`, `accidental-mark`, `tremolo`, `schleifer`) are ignored without emitting `WarnUnsupportedElement`.
- **Canonical normalization:** `decodeNotations(nots []xmlNotations) parsedExpressions` collects mapped tags and calls `note.NormalizeArticulations` and `note.NormalizeOrnaments`, deduplicating repeated tags such as `haydn-op74no1-mvt3`.
- **Event attachment & chord merging:** On `KindRest`, `applyToEvent` copies only `Fermata`. On pitched events, it copies all three fields. On secondary `<chord/>` notes, `mergeIntoEvent` merges articulations, ornaments, and missing fermatas onto the primary chord event and re-normalizes.
- **Rest-fermata pinning:** `finalizeImportedMeasure` updates its pinning check to `(pn.ev.IsPitched() || pn.ev.Fermata != nil) && pn.offset.Cmp(cap) < 0` so fermata-bearing rests survive `NormalizeGaps`.

#### B. Lossless MusicXML Export (`pkg/core/musicxml/export.go`, `expressions.go`)

- **Rest branch (`ev.IsRest()`):** When `ev.Fermata != nil`, emit `<notations>` wrapping `writeFermataXML(buf, *ev.Fermata)` right before `</note>`.
- **Pitched branch (`i, p := range ev.AllPitches()`):** Emit `<articulations>`, `<fermata>`, and `<ornaments>` inside `<notations>` only when `i == 0` so multi-tone chords never duplicate notations across tones `i > 0`.

#### C. Global Exact-Rational Fermata Timeline (`pkg/core/playback/fermata.go`)

1. Scan every event (`KindNote`, `KindChord`, `KindRest`, including tie continuations) across all parts, staves, measures, and voices. Whenever `ev.Fermata != nil`, record a `fermataInterval{start: onsetBeat, end: endBeat, factor: fermataHoldFactor(*ev.Fermata)}`:
   - `FermataNormal` maps to `3/2`, `FermataAngled` maps to `5/4`, and `FermataSquare` maps to `2/1`.
2. Collect breakpoints from all measure boundaries `barStartBeats[0..barCount]` (including `totalBeat`) plus every fermata interval's `start` and `end` clamped to `[0, totalBeat]`. Sort and deduplicate into strictly ascending `b[0] < b[1] < ... < b[K]`.
3. For each elementary segment `[b[k], b[k+1])`:
   - Identify its enclosing measure `mIdx` and active tempo `tempo := s.ActiveTempo(mIdx)`.
   - Compute `maxFactor := 1/1`; for every interval covering `[b[k], b[k+1])`, set `maxFactor = max(maxFactor, interval.factor)`.
   - Compute exact `*big.Rat` rate `secPerWholeNote = (60 * tempo.BeatUnit.Den) / (tempo.BPM * tempo.BeatUnit.Num) * maxFactor`.
   - Accumulate `cumSec[k+1] = cumSec[k] + (b[k+1] - b[k]) * secPerWholeNote` in exact `*big.Rat`.
4. `beatToSecRat(b measure.Fraction) *big.Rat` binary-searches the segment containing `b` and interpolates linearly in exact `*big.Rat`.
5. `compilePlan` drives `MeasureSpan.StartSec`, `MeasureSpan.DurationSec`, `PlayheadSpan.StartSec`, `PlayheadSpan.DurationSec`, `TimedEvent.StartSec`, `TimedEvent.DurationSec`, and `TotalDurationSec` exclusively from `fermataTimeline`, while leaving `MeasureSpan.BeatDurationSec`, `TotalDurationBeat`, `MeasureSpan.DurationBeat`, and `PlayheadSpan.DurationBeat` strictly at written values.

#### D. Tied-Chain Articulation Shaping (`pkg/core/playback/expression.go`)

Resolve `headEv := ev` and `tailEv := evTiming[chainIDs[len(chainIDs)-1]].event` (identical when untied) into an immutable `articulationProfile`:

| Articulation Condition | Source Event | Velocity Delta | Sounding Gate |
| :--- | :--- | :---: | :---: |
| `accent` | `headEv` | `+18` | unchanged (`1/1`) |
| `marcato` | `headEv` | `+26` | `3/4` |
| `tenuto` | `headEv` | `+6` | `1/1` |
| `staccato` (without `tenuto`) | `tailEv` | `+0` | `1/2` |
| `staccato` paired with `tenuto` | `tailEv` + `headEv` | `+6` | `3/4` |

- Combine velocity deltas additively from `headEv` and clamp final `startVel` and `endVel` to `[1..127]`.
- Gate precedence: if `staccato` on `tailEv` and `tenuto` on `headEv` or `tailEv` then `3/4`; else if `staccato` on `tailEv` then `1/2`; else if `marcato` on `headEv` then `3/4`; else `1/1`.
- Compute `soundingDurBeat = totalDur * gate` in exact `measure.Fraction` and map `[pos, pos + soundingDurBeat)` through `fermataTimeline`.

#### E. Key-Aware Diatonic Ornament Realizer (`pkg/core/playback/ornament.go`)

- **Priority & target pitch:** Select the single highest-priority ornament (`trill > turn > mordent`). On a `KindChord`, ornament only `topPitch` while sustaining lower chord tones as normal `TimedEvent`s. On a tied-start ornament, realize across the full coalesced `soundingDurBeat`.
- **Diatonic neighbors:** Resolve `key := s.ActiveKeySignature(mIdx)`, `upper := main.TransposeDiatonic(+1, key)`, and `lower := main.TransposeDiatonic(-1, key)` (naturally clamped to `[A0..C8]`).
- **Exact rational schedules** (all positive durations, exact sum equal to `dur`):
  - **Trill:** Alternating `[main, upper]` with `step = min(1/32, dur/2)`, capped at 32 slices; the final slice absorbs any exact remainder so long holds never exceed 32 events.
  - **Turn:** Four equal slices of `dur/4` with pitches `[upper, main, lower, main]`.
  - **Mordent:** Three slices with pitches `[main, lower, main]`; when `dur/8 >= 1/32` (`dur >= 1/4`), use `[1/32, 1/32, dur - 2/32]`, otherwise fall back to equal thirds `[dur/3, dur/3, dur/3]`.
- **Event emission & playhead:** Emit one `TimedEvent` per slice sharing `ev.EventID`, `TiedEventIDs`, and `TimingOffsetUs`. Because `PlayheadSpan` is emitted once per AST event before the pitch loop, cardinality remains strictly 1:1 per AST `EventID`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

| Adapter / Layer | Owned By | Boundary Behavior |
| :--- | :--- | :--- |
| **`cmd/jiwa-cli`** | `musicxml-playback` | Thin CLI runner (`main.go` unchanged); `mxl_corpus_test.go` verifies all 16 scores for zero expression warnings, rest fermatas, deduplication, and playback timing |
| **Go `encoding/xml` & `archive/zip`** | Stdlib in `pkg/core/musicxml` | Encapsulated in `import*.go`, `expressions.go`, `export.go`, and `mxl.go`; callers depend only on `XMLCodec` |
| **WASM & Web Audio Consumers** | `web-editor-expression` (Wave 3) | Out of `musicxml-playback` write scope; consume `MusicXMLCodec` and `DefaultPlaybackCompiler` verbatim via `cmd/jiwa-wasm` |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: Max 4 Methods)

Both consumer-owned ports stay **100% backward-compatible** with zero method additions:

```go
// pkg/core/musicxml/codec.go (2 methods <= 4)
type XMLCodec interface {
	Import(raw []byte) (ImportResult, error)
	Export(s *score.Score) ([]byte, error)
}

// pkg/core/playback/playback.go (1 method <= 4)
type Compiler interface {
	Compile(s *score.Score, revision int, opts CompileOptions) (Plan, error)
}
```

### 4.2 Upstream Wave 1 (`score-core`) Contract Dependencies

`musicxml-playback` depends strictly on these frozen symbols from `04a-trd-i-c4.md` Section 5.1 (never assuming uncontracted helpers):

| Package | Consumed Symbols | Usage in `musicxml-playback` |
| :--- | :--- | :--- |
| **`pkg/core/note`** | `ArticulationKind`, `ArticStaccato`, `ArticAccent`, `ArticMarcato`, `ArticTenuto` | MusicXML articulation mapping and playback shaping |
| **`pkg/core/note`** | `FermataKind`, `FermataNormal`, `FermataAngled`, `FermataSquare` | Rest/note fermata import, export, and hold factors |
| **`pkg/core/note`** | `OrnamentKind`, `OrnamentTrill`, `OrnamentTurn`, `OrnamentMordent` | MusicXML ornament mapping and diatonic subdivision |
| **`pkg/core/note`** | `Event.Articulations`, `Event.Fermata`, `Event.Ornaments`, `NormalizeArticulations`, `NormalizeOrnaments`, `Pitch.TransposeDiatonic` | Canonical import normalization and key-aware neighbor pitch resolution |
| **`pkg/core/score`** | `Score.ActiveKeySignature`, `Score.ActiveTempo`, `Score.Validate` | Key-aware ornaments, fermata tempo scaling, and import validation |

### 4.3 Output Wire Schemas (Backward Compatible)

- **`ImportResult` JSON:** Unchanged envelope (`ok`, `score`, `warnings`); expression fields serialize via Wave 1 `omitempty` tags so unexpressive events remain byte-identical.
- **`playback.Plan` JSON:** Unchanged schema; `TimedEvent`s remain sorted by `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)` (guaranteeing monotonic `StartSec`), velocities stay in `[1..127]`, `TimingOffsetUs` stays in `[-6000..6000]`, and `MeasureSpans`/`PlayheadSpans` stay gapless ending at `TotalDurationSec` for `planValidation.ts`.

---

## 5. 12-Factor App / Agent Compliance

| Factor | `musicxml-playback` Enforcement |
| :--- | :--- |
| **I & II. Codebase & Dependencies** | Single monorepo; zero third-party Go dependencies (`go.mod` unchanged); stdlib-only `musicxml` and `playback` |
| **III. Config** | Pure parameters (`CompileOptions{Humanize}`) and frozen rational constants; zero env vars or mutable globals |
| **VI. Stateless Processes** | `MusicXMLCodec` and `DefaultPlaybackCompiler` hold zero cross-call state; safe under `go test -race -count=1 ./...` |
| **IX. Disposability** | Bounded pure in-memory transforms (trill slices capped at 32, `mxlBounds` intact); zero background goroutines |
| **X. Dev/Prod Parity** | Identical Go packages compile into native `cmd/jiwa-cli` and Wave 3 browser `cmd/jiwa-wasm` |
| **XI. Structured Logs & Diagnostics** | Zero stdout/stderr inside `pkg/core/**`; deterministic sorted `Warning` records and typed `score.DomainError` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new domain type owns explicit cohesive behavior (zero anemic `0`-method domain structs; unexported `encoding/xml` wire tags remain internal to XML decoding):

- **Value Object (`parsedExpressions` in `pkg/core/musicxml/expressions.go`):**
  - *Pull Precondition:* MusicXML expression tags arrive across multiple `<notations>` blocks, contain duplicate corpus tags (`haydn-op74no1-mvt3`), must ignore non-corpus sub-tags, and follow distinct rules on rests versus chords. `parsedExpressions` encapsulates `decodeNotations`, `hasAny`, `applyToEvent`, and `mergeIntoEvent` behind a single normalized value object.
- **Value Object (`fermataTimeline` in `pkg/core/playback/fermata.go`):**
  - *Pull Precondition:* Multi-part fermatas overlap across voices, rests, and tied continuations and must stretch wall-clock time without compounding or mutating written beats. `fermataTimeline` encapsulates breakpoint partitioning, max-factor scaling, and exact `*big.Rat` prefix sums behind `beatToSecRat`, `beatToSec`, and `totalDurationSec` with zero float fields.
- **Value Object / Policy (`articulationProfile` in `pkg/core/playback/expression.go`):**
  - *Pull Precondition:* Tied chains split attack articulations (head event) from release staccato (tail event) and combine `staccato + tenuto` into a distinct `3/4` gate. `articulationProfile` encapsulates `resolveArticulationProfile`, `velocityDelta`, and `gateFactor` cleanly without branching soup inside `compilePlan`.
- **Strategy / Value Object (`ornamentRealizer` in `pkg/core/playback/ornament.go`):**
  - *Pull Precondition:* Three distinct ornament families (`trill`, `turn`, `mordent`) follow separate exact rational subdivision formulas, priority rules, and short-note fallbacks while sharing key-aware diatonic transposition. `ornamentRealizer` isolates `primaryOrnament` and `subdivide` cleanly from the main compiler loop.
- **Behavioral Entity (`pendingNote` in `pkg/core/musicxml/voice_map.go`) & Facade Ports (`MusicXMLCodec`, `DefaultPlaybackCompiler`):**
  - *Pull Precondition:* `pendingNote` already owns chord pitch, tie, slur, and lyric merging and extends naturally with expression merging; `MusicXMLCodec` and `DefaultPlaybackCompiler` (registered in `docs/ontology.cue`) remain the sole narrow facades over both packages.

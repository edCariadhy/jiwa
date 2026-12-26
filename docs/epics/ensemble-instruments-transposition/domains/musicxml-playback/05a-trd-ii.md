# 05a. TRD II — Domain & Essential Complexity Design (`musicxml-playback`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — depends on Wave 1 `score-core`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`musicxml-playback`)  
> **State Diagram:** `state_diagram_needed: false` *(pure stateless codecs and playback compiler; zero persistent mutable lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `musicxml` and `playback` allow `["measure", "note", "score"]`, `pure: true`, `INV-MUSICXML-PURE`, `INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `jiwa` ignores instrument metadata during MusicXML import, collapses every chamber part into a generic vocal melody, and destroys transposing key signatures by baking semitone shifts directly into note pitches. This design introduces a 4-tier multi-signal role classifier, lossless transposition and concert-key round-tripping across all 16 corpus scores, and six canonical playback instrument families. Every sound calculation stays in exact integer and rational arithmetic inside pure stdlib-only Go packages, keeping ties and ornaments anchored to written pitches before clamping sounding MIDI to piano range.

## At-a-Glance Snapshot

| Dimension | Design Decision |
| :--- | :--- |
| **Pure Go Scope** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, and `cmd/jiwa-cli/mxl_corpus_test.go` |
| **Role Inference** | 4-tier classifier guarding single-staff DAW defaults across all 16 corpus scores |
| **Lossless Transpose** | Omitted diatonic derivation, octave overflow folding, two-priority concert key |
| **MusicXML Export** | Instrument metadata for non-melody parts, per-part written key, bar-1 transpose |
| **6-Family Audio** | Six instrument constants, written-key ornaments, clamped sounding MIDI output |
| **Port Surfaces** | Unchanged narrow ports: `XMLCodec` (2 methods) and `Compiler` (1 method) |

---

## Worked Example: Weber *Clarinet Concertino* & Corelli *Op. 3 No. 1*

Follow how real chamber and transposing scores pass through import, playback compilation, and re-export:

1. **Pre-scan and classify roles (Weber & Corelli):** The importer pre-scans bar-1 attributes for staff counts, primary clefs, and transposition blocks before classifying each part. Weber classifies Part 1 as clarinet and Part 2 as piano, while Corelli's single-staff `"Violone e Organo"` checks organ keywords before strings and classifies as organ without tripping on DAW piano defaults.
2. **Decode transposition and resolve concert key (Weber):** Part 1 decodes its Bb transposition (`-1` diatonic, `-2` chromatic, `0` octave) while keeping event pitches strictly written and emitting zero transposition warnings. The two-priority concert key resolver prefers non-transposing Part 2 (`-3`, Eb major) over transposing Part 1 (`-1`, F major) for the global measure map.
3. **Compile 6-family sounding MIDI with written-key ornaments:** The playback compiler maps clarinet to woodwind and piano to piano, resolves tie chains and grace continuations on written MIDI, and feeds written F major into the ornament realizer. Written C5 (MIDI 72) shifts down two semitones to sounding Bb4 (MIDI 70), clamped safely to `[21..108]`.
4. **Export instrument metadata, written keys, and bar-1 transpose:** Exporting writes instrument and MIDI program tags for every non-melody part, emits written F major on Part 1 alongside concert Eb major on Part 2, and places the transpose block after clefs in bar 1.
5. **Verify lossless round-trip across all 16 scores:** Re-importing recovers identical roles, transpositions, concert keys, and tone counts across all 16 corpus scores with zero transposition or unsupported warnings.

---

## 1. First-Principles Domain Invariants

Before naming XML tags or CLI commands, `musicxml-playback` enforces **seven irreducible domain truths** across three pure stateless projections:

```text
Import  : RawBytes                                -> (Score_valid x SortedWarnings) | DomainError
Export  : Score_valid                             -> PartwiseXMLBytes               | DomainError
Compile : Score_valid x Revision x CompileOptions -> Plan_valid                     | DomainError
```

### 1.1 Irreducible Domain Truths

1. **Exact Integer & Rational Arithmetic (`INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`):**
   - Every transposition shift, fifths delta, MIDI clamp, and beat duration uses exact integers or reduced rational fractions (`measure.Fraction`).
   - Zero floating-point identifiers may appear in non-test files under `pkg/core/musicxml/`.
   - In `pkg/core/playback/`, floating-point fields remain confined strictly to the four allowlisted DTO structs in `purity_test.go`; new helper types carry zero float fields.
2. **Stdlib-Only Determinism & Ontology Isolation (`INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`):**
   - Both packages import Go 1.27 standard library plus ontology-permitted `measure`, `note`, and `score` only.
   - Repeated executions on identical inputs produce byte-identical JSON, XML, sorted warnings, and playback plans across CLI and WASM.
3. **4-Tier Multi-Signal Role Classification & DAW-Default Guards (`AC-5`, `FIX-AC5-01..04`):**
   - Every part pre-scans bar-1 staff count and primary clef before running 4-tier classification (part name/abbreviation, instrument sound/name, General MIDI program, then staff-count fallback).
   - Single-staff parts carrying DAW defaults such as `"Grand Piano"` or MIDI program 1 never misclassify as piano; Tier 2 and Tier 3 infer piano strictly when bar 1 declares two staves (`FIX-AC5-02`).
   - Explicit Tier 1 `"piano"` in the part name still forces two staves to preserve synthetic single-staff tests (`FIX-AC5-04`).
   - Keyword ordering checks `"organ"` before strings (`"Violone e Organo"` becomes organ), checks `"cello"` and `"violoncello"` before `"violin"`, and never matches bare `"alt"` (`FIX-AC5-03`).
4. **Lossless Transposition Decoding & Written AST Pitch Preservation (`AC-6`, `FIX-AC6-01..02`):**
   - Imported notes, chords, and grace notes retain their exact written pitches; the importer never bakes chromatic shifts into event pitches and stops emitting `WarnTranspositionApplied` when transposition metadata is preserved (`WarnTranspositionApplied` stays defined for API compatibility).
   - When `<diatonic>` is omitted, canonical least-accidentals derivation computes the implied diatonic step from `<chromatic>` and folds chromatic magnitudes `>= 12` into `OctaveChange` before normalization (`FIX-AC6-02`).
5. **Two-Priority Concert Key Resolution (`AC-6`, `FIX-AC6-01..02`):**
   - For every measure declaring a key signature, Priority 1 takes the first non-transposing part (`FifthsDelta() == 0`) so concert instruments override transposing parts (Weber Piano `-3` beats Clarinet `-1`).
   - Priority 2 handles all-transposing scores by converting the first transposing part's written key into concert key via `ConcertKeySignature` (solo Bb Clarinet written `0` yields concert `-2`).
6. **Lossless Multi-Part Export Round-Trip (`AC-6`, `FIX-AC6-03`):**
   - Exporting writes `<score-instrument>` and `<midi-instrument>` inside `<part-list>` for all 11 non-melody roles (omitted for `RoleMelody`), ensuring renamed parts recover exact roles on re-import.
   - Exporting emits each part's written `<key>` at bar 1 and every mid-score key change via `Score.ActivePartKeySignature`, and emits `<transpose>` in bar 1 after `<clef>` whenever `Part.Transpose != nil`.
7. **6-Family Playback, Written Tie/Ornament Safety & Clamped Sounding MIDI (`AC-7`, `FIX-AC7-01..03`):**
   - `pkg/core/playback/playback.go` declares six canonical `InstrumentKind` constants (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`) and maps all 12 roles deterministically (`FIX-AC7-01`).
   - Tie chains (`tie_graph.go`) and grace continuations (`grace.go`) match strictly on **written** MIDI prior to shifting, preventing false collisions when extreme notes clamp to `[21..108]` (`FIX-AC7-02`).
   - Ornament realization (`ornament.go`) initializes with each part's **written** key signature (`ActivePartKeySignature`) before shifting emitted subdivisions to clamped sounding MIDI (`FIX-AC7-03`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Both `pkg/core/musicxml` and `pkg/core/playback` execute pure stateless transformations with zero persistent mutable lifecycle or cross-stage state machine. This aligns with `state_diagram_needed: false` in `01`, `02b`, and `04a`, so no Excalidraw state diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

Because `import_measure.go` (469 LOC), `export.go` (433 LOC), and `playback.go` (429 LOC) sit near the 500-LOC `coding-ontology/v1` ceiling, new ensemble logic lives in dedicated **`pkg/core/musicxml/ensemble.go`** and **`pkg/core/playback/instrument.go`** so every non-test Go file stays comfortably `<= 500` LOC.

### 2.1 File Layout & Responsibilities

| File | Responsibility | Allowed Imports |
| :--- | :--- | :--- |
| `pkg/core/musicxml/ensemble.go` *(new)* | `partRoleClassifier`, `partPreScan`, `transposeDecoder`, `concertKeyResolver`, `partInstrumentExporter` | stdlib, `note`, `score` |
| `pkg/core/musicxml/import_types.go` *(updated)* | `xmlScoreInstrument`, `xmlMidiInstrument`, `xmlTranspose.Diatonic *int`, 12-role defaults | stdlib, `score` |
| `pkg/core/musicxml/import.go` *(updated)* | Bar-1 pre-scan, two-priority concert keys, attach `Part.Transpose`, stop warning | stdlib, `measure`, `note`, `score` |
| `pkg/core/musicxml/import_measure.go` *(updated)* | Remove pitch baking; validate fallback pitch against part written key | stdlib, `measure`, `note`, `score` |
| `pkg/core/musicxml/export.go` *(updated)* | Delegate instrument tags, per-part written `<key>`, bar-1 `<transpose>` (`<= 500` LOC) | stdlib, `measure`, `note`, `score` |
| `pkg/core/playback/instrument.go` *(new)* | `partSoundProfile`, deterministic 12-role mapping, `[21..108]` MIDI clamp (0 floats) | stdlib, `score` |
| `pkg/core/playback/playback.go` *(updated)* | 6 `InstrumentKind` constants, `partSoundProfile`, written-key ornaments (`<= 500` LOC) | stdlib, `measure`, `note`, `score` |

### 2.2 Pure Domain Logic Details

#### A. XML Wire Structs & Role Defaults (`pkg/core/musicxml/import_types.go`)

Extend `xmlScorePart` and `xmlTranspose` while keeping wire structs unexported:

```go
type xmlScorePart struct {
	ID               string               `xml:"id,attr"`
	PartName         string               `xml:"part-name"`
	PartAbbrev       string               `xml:"part-abbreviation"`
	ScoreInstruments []xmlScoreInstrument `xml:"score-instrument"`
	MidiInstruments  []xmlMidiInstrument  `xml:"midi-instrument"`
}

type xmlScoreInstrument struct {
	ID              string `xml:"id,attr"`
	InstrumentName  string `xml:"instrument-name"`
	InstrumentSound string `xml:"instrument-sound"`
}

type xmlMidiInstrument struct {
	ID          string `xml:"id,attr"`
	MidiChannel int    `xml:"midi-channel"`
	MidiProgram int    `xml:"midi-program"`
}

type xmlTranspose struct {
	Diatonic     *int `xml:"diatonic"`
	Chromatic    int  `xml:"chromatic"`
	OctaveChange int  `xml:"octave-change"`
}
```

Expand `defaultShortName` (`Vln`, `Vla`, `Vc`, `Cl`, `Hn`, `Org`) and `defaultClefForRole` (`RoleViola -> ClefAlto`, `RoleCello -> ClefBass`, others `ClefTreble`).

#### B. 4-Tier Multi-Signal Role Classifier (`pkg/core/musicxml/ensemble.go`)

`preScanPart(xp xmlPart)` scans measure 1 `<attributes>` once to build a `partPreScan` value object holding `xmlStaffCount` (1 or 2), decoded `clefs`, `primaryClef`, and decoded `*score.PartTransposition`. `partRoleClassifier.classify(meta xmlScorePart, scan partPreScan)` then applies strict 4-tier precedence:

| Tier | Signal Inspected | Matching & Disambiguation Rules |
| :--- | :--- | :--- |
| **Tier 1** | Non-generic `part-name` & `part-abbreviation` | Skip generic names (`MusicXML Part`, `Part N`, `Instrument N`); check `organ` before strings; `piano`/`pno` forces 2 staves; `clarinet`; `horn`/`hn`; `violoncello`/`cello`/`vc` before `viola`/`violin`; `soprano`/`alto`/`tenor`/`bass` (never bare `alt`) |
| **Tier 2** | `instrument-sound`, then `instrument-name` | Check standard sound IDs (`keyboard.organ`, `wind.reed.clarinet`, `brass.french-horn`, `strings.*`, `voice.*`), then instrument names; infer `piano` **only when `xmlStaffCount == 2`** |
| **Tier 3** | First positive `midi-program` | `1..8` piano **only if 2 staves**; `17..21` organ; `41..43` violin/viola/cello; `49..52` clef-disambiguated strings; `53..55` clef-disambiguated vocal; `61` horn; `72` clarinet |
| **Tier 4** | Structural fallback | `xmlStaffCount == 2` resolves `RolePiano`; otherwise `RoleMelody` |

Clef disambiguation helpers keep strings and voices accurate even under ensemble GM programs:
- **Strings (`49..52`):** `alto` clef -> `RoleViola`; `bass` or `tenor` clef -> `RoleCello`; treble/other -> `RoleViolin`.
- **Vocals (`53..55` or `"Choir Aahs"`):** `bass` clef -> `RoleBass`; `treble-8vb` or `tenor` clef -> `RoleTenor`; `alto` clef -> `RoleAlto`; treble/other -> `RoleSoprano`.

#### C. Lossless `<transpose>` Decoder & Two-Priority Concert Key Resolver (`ensemble.go`)

1. **`transposeDecoder.decode(xt *xmlTranspose) (*score.PartTransposition, bool)`:**
   - Returns `(nil, true)` when `xt == nil`.
   - When `xt.Diatonic == nil`, folds chromatic overflow via integer division (`octOverflow := xt.Chromatic / 12`, `remChr := xt.Chromatic - octOverflow*12`, `oct := xt.OctaveChange + octOverflow`) and looks up the canonical least-accidentals diatonic step for `remChr` in `[-11..11]` (minimizing `|7*chr - 12*dia|`: e.g., `-2 -> -1`, `-3 -> -2`, `-7 -> -4`, `-9 -> -5`, `+3 -> +2`).
   - When `xt.Diatonic != nil`, folds any `|chr| >= 12` overflow by adjusting `(dia += 7, chr += 12, oct--)` or `(dia -= 7, chr -= 12, oct++)`, preserving `7*chr - 12*dia` exactly.
   - Normalizes via Wave 1 `PartTransposition.Normalize()`. If non-nil and `Validate() != nil`, returns `(nil, false)` so malformed inputs degrade gracefully without breaking `Score.Validate()`.
2. **`concertKeyResolver.resolveAll(s *score.Score, parts []xmlPart, scans []partPreScan)`:**
   - Runs once over `0..barCount-1` before `parseXMLPart` builds notes.
   - For each measure index `mIdx`:
     - **Priority 1:** Picks the first part where `scans[pIdx].fifthsDelta() == 0` that carries a valid `<key>` in bar `mIdx` and stores it directly in `s.MeasureMap[mIdx].KeySignature`.
     - **Priority 2:** If no concert-key part declared a key on bar `mIdx`, picks the first transposing part declaring a valid `<key>` and stores `scans[pIdx].transpose.ConcertKeySignature(writtenKS)`.
   - Inside `resolveImportedPitch` (`import_measure.go`), remove `st.transposeChromatic` shifting completely. Validate fallback pitches against `st.writtenKey()` (`st.p.Transpose.WrittenKeySignature(st.s.ActiveKeySignature(st.mIdx))` when transposed, else `ActiveKeySignature`).

#### D. Lossless MusicXML Export (`partInstrumentExporter` in `ensemble.go` & `export.go`)

- **`partInstrumentExporter.writePartInstruments(buf, pid, role)`:** Emits `<score-instrument id="<pid>-I1">` (`<instrument-name>` + `<instrument-sound>`) and `<midi-instrument id="<pid>-I1">` (`<midi-channel>` + `<midi-program>`) for all 11 non-melody roles, and emits nothing for `RoleMelody` (`FIX-AC6-03`).
- **Written `<key>` and bar-1 `<transpose>` (`writeAttributes` in `export.go`):**
  - Pass `pIdx` into `writeAttributes`. Whenever `s.MeasureMap[mIdx].KeySignature != nil`, compute `writtenKS := s.ActivePartKeySignature(pIdx, mIdx)` and emit `<key><fifths>%d</fifths><mode>%s</mode></key>`.
  - When `mIdx == 0 && p.Transpose != nil`, delegate to `partInstrumentExporter.writeTranspose(buf, p.Transpose)` strictly after `<clef>` elements, emitting `<diatonic>`, `<chromatic>`, and optional `<octave-change>` (when non-zero).

#### E. Six `InstrumentKind`s & Sounding MIDI Compilation (`pkg/core/playback/`)

Declare all six canonical constants directly in `pkg/core/playback/playback.go` (satisfying `pillar:ensemble-instruments-transposition` regex):

```go
const (
	InstrumentVocal    InstrumentKind = "vocal"
	InstrumentPiano    InstrumentKind = "piano"
	InstrumentStrings  InstrumentKind = "strings"
	InstrumentWoodwind InstrumentKind = "woodwind"
	InstrumentBrass    InstrumentKind = "brass"
	InstrumentOrgan    InstrumentKind = "organ"
)
```

In `pkg/core/playback/instrument.go` (zero float fields):
- `instrumentForRole(role score.PartRole) InstrumentKind` maps `soprano`/`alto`/`tenor`/`bass`/`melody` -> `vocal`, `piano` -> `piano`, `violin`/`viola`/`cello` -> `strings`, `clarinet` -> `woodwind`, `horn` -> `brass`, and `organ` -> `organ`.
- `partSoundProfile` caches `(instrument, semitones)` per part (`newPartSoundProfile(p score.Part)`) and exposes `soundingMIDI(writtenMIDI int) int` clamping `writtenMIDI + semitones` into `[21..108]`.
- Inside `compilePlan` (`playback.go`):
  1. Construct `sound := newPartSoundProfile(p)` once per part and assign `Instrument: sound.instrument` on every emitted `TimedEvent`.
  2. Initialize `ornRealizer := newOrnamentRealizer(s.ActivePartKeySignature(pIdx, mIdx))` so trills, turns, and mordents pick diatonic neighbors in the part's written key (`FIX-AC7-03`).
  3. Keep `tieGraph` lookups (`isContinuation`, `resolveChain`, `playheadTiedFrom`) and `graceRunScheduler` continuation checks strictly on **written** `pitch.MIDI()` (`FIX-AC7-02`).
  4. Apply `sound.soundingMIDI(...)` solely when writing `TimedEvent.MIDIPitch` across grace notes, ornament slices, notes, and chord tones.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

| Adapter / Layer | Owned By | Boundary Behavior |
| :--- | :--- | :--- |
| **`cmd/jiwa-cli`** | `musicxml-playback` | Thin CLI runner (`main.go` unchanged); `mxl_corpus_test.go` verifies 16/16 roles, transpose, and playback |
| **Go `encoding/xml` & `archive/zip`** | Stdlib in `pkg/core/musicxml` | Isolated inside `import*.go`, `ensemble.go`, `export.go`, and `mxl.go`; callers use `XMLCodec` |
| **WASM & Web Audio Consumers** | `web-editor-ensemble` (Wave 3) | Outside Wave 2 write scope; consume `MusicXMLCodec` and `DefaultPlaybackCompiler` verbatim |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: Max 4 Methods)

Both consumer-owned ports stay **100% unchanged and backward-compatible** (`<= 4` methods each):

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

`musicxml-playback` consumes strictly these frozen Wave 1 symbols from `04a-trd-i-c4.md` Section 5.1:

| Package | Consumed Symbols | Usage in `musicxml-playback` |
| :--- | :--- | :--- |
| **`pkg/core/score`** | `RoleViolin`, `RoleViola`, `RoleCello`, `RoleClarinet`, `RoleHorn`, `RoleOrgan` (12 total) | 4-tier role classification, MusicXML instrument export, 6-family mapping |
| **`pkg/core/score`** | `PartTransposition` (`Normalize`, `Validate`, `Semitones`, `FifthsDelta`, `WrittenKeySignature`, `ConcertKeySignature`, `Equal`) | Lossless `<transpose>` decoding, concert key resolution, sounding MIDI shift |
| **`pkg/core/score`** | `Part.Transpose`, `Score.ActivePartKeySignature(partIdx, measureIdx)` | Written `<key>` export, written-key ornament realization, pitch validation |

### 4.3 Output Wire Schemas (Backward Compatible)

- **`ImportResult` JSON:** Unchanged envelope (`ok`, `score`, `warnings`); `Part.Role` emits any of the 12 canonical strings, `Part.Transpose` omits when `nil`, and `WarnTranspositionApplied` remains defined on `WarningCode` without firing on lossless `<transpose>` imports.
- **`playback.Plan` JSON:** Unchanged envelope; `TimedEvent.Instrument` emits any of the 6 `InstrumentKind` values, and `TimedEvent.MIDIPitch` carries exact clamped sounding MIDI in `[21..108]`.

---

## 5. 12-Factor App / Agent Compliance

| Factor | `musicxml-playback` Enforcement |
| :--- | :--- |
| **I & II. Codebase & Dependencies** | Single monorepo; zero third-party Go dependencies (`go.mod` unchanged); stdlib-only packages |
| **III. Config** | Pure parameters (`CompileOptions`) and frozen MIDI clamp bounds (`minSoundingMIDI = 21`, `maxSoundingMIDI = 108`) |
| **VI. Stateless Processes** | `MusicXMLCodec` and `DefaultPlaybackCompiler` hold zero mutable cross-call state; `-race` clean |
| **IX. Disposability** | Bounded single-pass pre-scans and deterministic transforms; zero goroutines, sockets, or file handles |
| **X. Dev/Prod Parity** | Identical Go packages compile into native `cmd/jiwa-cli` and Wave 3 browser `cmd/jiwa-wasm` |
| **XI. Structured Logs & Diagnostics** | Zero stdout or stderr inside `pkg/core/**`; deterministic sorted warnings and typed domain errors |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new or extended domain type owns explicit cohesive behavior (zero anemic `0`-method domain structs; unexported XML wire structs stay private to `encoding/xml` decoding):

- **Value Object (`partPreScan` & `partSoundProfile` in `ensemble.go`, `instrument.go`):**
  - *Pull Precondition:* Role inference and concert-key resolution both depend on measure-1 staff counts, clefs, and normalized transposition metadata, while playback compilation repeatedly shifts and clamps MIDI pitches per part. `partPreScan` exposes `fifthsDelta()` and `writtenKey(concert)` and `partSoundProfile` exposes `soundingMIDI(writtenMIDI)` and `isTransposed()`, eliminating duplicate math and keeping zero float fields.
- **Policy / Classifier Service (`partRoleClassifier` in `pkg/core/musicxml/ensemble.go`):**
  - *Pull Precondition:* Real-world MusicXML files mix generic labels, DAW defaults (`"Grand Piano"`, `midi-program=1`), multilingual names (`"Violone e Organo"`, `"Violoncello"`), and ensemble GM programs (`49..55`) requiring clef disambiguation. `partRoleClassifier` encapsulates `classify`, `matchTier1Name`, `matchTier2Instrument`, and `matchTier3MIDI` cleanly outside `import.go`.
- **Behavioral Codec Helpers (`transposeDecoder`, `concertKeyResolver`, `partInstrumentExporter` in `ensemble.go`):**
  - *Pull Precondition:* Lossless transposition round-trips couple omitted-diatonic derivation, octave overflow folding, two-priority concert key selection, and non-melody `<part-list>` instrument emission. Grouping these into cohesive receiver types keeps `import.go` and `export.go` shallow and strictly `<= 500` LOC.
- **Behavioral Enum (`InstrumentKind` in `pkg/core/playback/playback.go`):**
  - *Pull Precondition:* Six canonical instrument families govern playback serialization and validation across Go and TypeScript. Adding `IsValid()` on `InstrumentKind` paired with `DefaultPlaybackCompiler.Compile` prevents anemic string aliases and enforces valid families at compile boundaries.

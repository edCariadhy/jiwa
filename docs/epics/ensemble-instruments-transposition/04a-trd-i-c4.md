# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`qa-agent`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [score-core, musicxml-playback, engraver-mei-playback, web-editor-ensemble]`  
> **Execution Waves:** `domain_waves: [score-core:1, engraver-mei-playback:1, musicxml-playback:2, web-editor-ensemble:3]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today `jiwa` collapses every chamber instrument into a generic melody voice and overwrites written key signatures on transposing parts during import, leaving one quality pillar red. This architecture introduces twelve canonical instrument roles, six playback instrument families, lossless written-to-sounding transposition math, delegated transposing staff engraving, and collision-free on-canvas part controls across the pure Go engine and browser editor. Four disjoint domains ship across three ordered waves with zero new binary audio samples, full backward compatibility, and zero edits to frozen governance files.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Wave 1: `score-core`, `engraver-mei-playback`; Wave 2: `musicxml-playback`; Wave 3: `web-editor-ensemble` |
| **Ontology Delta** | Zero changes — `docs/ontology.cue` stays frozen (160 files, 0 diagnostics) |
| **Canonical AST** | 12 `PartRole` constants, `Part.Transpose` integer lattice, written pitches, concert `MeasureMap` |
| **MusicXML & Audio** | 4-tier role inference (46 parts), lossless `<transpose>`, 6 `InstrumentKind`s, 0 new samples |
| **Engraving & UX** | Extracted `scoreDef.ts` two-mode `<scoreDef>`, chamber `<staffGrp>`, part `<select>` controls |
| **Amendment (`04b`)** | None required — full Option B, rational-beat, ISP, and cache-busting compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how arranger "Budi" opens Weber's *Clarinet Concertino* (a Bb Clarinet in written F major with `-2` semitone transposition alongside a Piano in concert Eb major) or creates a new Clarinet and Piano score from scratch:

1. **Lossless multi-signal import:** The Go importer inspects part names, instrument sounds, MIDI programs, and bar-1 staff counts to classify Part 1 as `clarinet` and Part 2 as `piano`. It keeps clarinet note pitches as written, attaches `Part.Transpose(-1, -2, 0)`, and derives concert Eb major (`-3`) from the non-transposing piano part with zero transposition warnings.
2. **Written-key editing and exact transposition math:** Inside the pure Go core, integer lattice arithmetic maps concert Eb (`-3`) plus Bb transposition (`-2` fifths delta) to written F major (`-1`). Note entry, diatonic transposition, DSL parsing, and ornaments resolve against that written key while vocal linting ignores all instrumental parts.
3. **Six-family sounding playback:** The playback compiler maps clarinet to `woodwind` and piano to `piano`, matches ties and grace continuations on written pitches first, and shifts written C5 (MIDI 72) down two semitones to sounding Bb4 (MIDI 70) clamped to `[21..108]`. In the browser, `woodwind` routes through a lightweight synth timbre with zero sample fetches while piano reuses its existing MP3 zones.
4. **Delegated transposing staff engraving:** The MEI serializer detects a non-zero written key delta, omits the root key signature attribute on `<scoreDef>`, and writes explicit per-staff `keysig="1f"` with `trans.diat="-1"` and `trans.semi="-2"` on the clarinet alongside `keysig="3f"` on the braced piano staves. Vendored Verovio 4.5.1 renders accurate key signatures and single-natural cancellations with zero warnings and 100% hit-map bijection.
5. **On-canvas controls with atomic Undo:** Budi switches an instrument or transposition from the two appended on-canvas dropdowns or `Cmd+K`, sees the Micro-HUD badge show `in Bb (-2)` and the staff key signature update immediately, enters notes that audition at concert pitch, and undoes the change byte-identically in one step.

### Non-Negotiable Architectural Invariants

- **Strict Option B and pure Go core:** Packages under `pkg/core/**` stay 100% Go standard library with zero floating-point fields outside the four allowlisted playback DTOs, enforced by `TestStaticCorePurity`.
- **Delegated engraving and Verovio cancellation safety:** Western transposing key signatures, cancellation naturals, and chamber brackets remain delegated to vendored Verovio 4.5.1 behind `EngraverPort`. Mixed-transposition scores must omit `<scoreDef @keysig>` and emit per-staff `<staffDef @keysig>` to avoid Verovio 4.5.1's double-natural bug.
- **Zero binary audio asset bloat:** Non-sampled instrument families (`strings`, `woodwind`, `brass`, `organ`) synthesize deterministically in Web Audio with zero new MP3 or WAV files under `web/public/`.
- **LOC, ISP, and selector ratchets:** Keep `ports.ts` untouched (15 interfaces, at most 4 methods), `validate.ts` under 420 lines (376 today), `meiSerializer.ts` at or under 500 lines (497 today), `playback/core/session.ts` at or under 500 lines (492 today), `editorSession.ts` at or under 500 lines (479 today), and `button.jiwa-token-chip` indices `0..5` intact.
- **WASM budget and frozen governance paths:** Rebuilt `jiwa-core.wasm` stays under 2.5 MB gzip-9 (1.91 MiB today) with Vite's `?v=<sha256>` hash. Never edit `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

`jiwa` executes entirely inside desktop browsers and as a native Go CLI binary, supporting twelve ensemble roles, six instrument playback families, and lossless written-to-sounding transposition with zero backend servers or external audio CDNs.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Arranger / Chamber Musician ("Budi")** | Primary User | Creates chamber presets, imports `.mxl`, switches instruments and transpositions |
| **CLI / Agentic Maintainer ("Nadia")** | Secondary User | Runs `jiwa-cli` 16/16 corpus round-trips, parity, purity, and `100.0` oracle |
| **Score Files & 16-Score Corpus** | Local Storage | Reads and writes `.mxl`, `.musicxml`, `.jiwa.json`, and 5/6-col `#s=1.` links |
| **Desktop Browser & Web Audio** | Host Platform | Runs Go WASM and Verovio WASM, renders SVG, plays 6 instrument families locally |
| **GitHub Pages Static Host** | Distribution | Serves Vite-hashed bundles and `?v=<sha256>` cache-busted `jiwa-core.wasm` |
| **Remote Backend / External CDN** | Excluded | Strictly blocked; zero file uploads, zero SoundFont CDN calls, zero external APIs |

---

## 3. C4 Level 2 — Containers & Bounded Domains

The epic partitions into four strictly bounded domains (`domains: [score-core, musicxml-playback, engraver-mei-playback, web-editor-ensemble]`) across three ordered waves (`domain_waves: [score-core:1, engraver-mei-playback:1, musicxml-playback:2, web-editor-ensemble:3]`) with zero overlapping write paths.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Instrument roles and part transpositions are declarative score metadata and atomic undoable commands flowing through the existing `EditorSession` pipeline without introducing a cross-domain multi-stage lifecycle; `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix & Wave Sequencing

| Domain (Wave) | Exclusive Write Paths | Upstream Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`score-core` (Wave 1)** | `pkg/core/score/**`, `lint/**`, `dsl/**` | Go 1.27 stdlib; read-only `measure`, `note` | `musicxml/**`, `playback/**`, `web/**`, `ontology.cue` |
| **`engraver-mei-playback` (Wave 1)** | `contracts/{score,playback,interop,index}.ts`, `engraver/**`, `playback/**`, `editor/domain/rehearsalState.ts` | Vendored Verovio 4.5.1 WASM; frozen JSON DTOs | `contracts/commands.ts`, other `editor/**`, `pkg/core/**` |
| **`musicxml-playback` (Wave 2)** | `pkg/core/musicxml/**`, `playback/**`, `cmd/jiwa-cli/**` | Wave 1 `score-core` roles, transpose, written key | `pkg/core/score/**`, `web/**`, `testdata/corpus/**` |
| **`web-editor-ensemble` (Wave 3)** | `contracts/commands.ts`, `jiwa-wasm`, `core-client`, `editor/**` (excl. `rehearsalState.ts`), `main.ts`, `e2e` | Wave 1 `engraver-mei-playback` and Wave 2 `musicxml-playback` | `pkg/core/**`, `engraver/**`, `playback/**`, `ports.ts`, `rehearsalState.ts` |

### Why Wave Ordering & `rehearsalState.ts` Assignment Eliminate Hazards

1. **Zero TypeScript compile break in Wave 1:** Live codebase audit revealed that `web/src/editor/domain/rehearsalState.ts` declares two exhaustive `Record<PartRole, ...>` lookup maps (`CHORAL_ARC_DEFAULTS` and `ROLE_TO_FOCUS`). Assigning `rehearsalState.ts` exclusively to Wave 1 `engraver-mei-playback` alongside `contracts/score.ts` and `contracts/interop.ts` ensures `npm run typecheck` passes cleanly on Wave 1 while keeping zero file overlap with Wave 3 `web-editor-ensemble`.
2. **Parallel Wave 1 with zero merge conflicts:** `score-core` owns Go packages exclusively while `engraver-mei-playback` owns TypeScript contracts, engraving, playback, and `rehearsalState.ts` exclusively. Neither Wave 1 domain touches `contracts/commands.ts` or any shared file.
3. **Clean Wave 2 compilation against Wave 1 Go AST:** `musicxml-playback` compiles directly against merged Wave 1 `PartRole` (12 values), `PartTransposition`, and `Score.ActivePartKeySignature`, proving 46/46 corpus part classifications, lossless `<transpose>` round-trips, and 6-family sounding MIDI via native `jiwa-cli`.
4. **Single WASM rebuild and full-stack verification in Wave 3:** `web-editor-ensemble` adds the two ensemble commands to `commands.ts`, compiles Wave 1 and Wave 2 Go packages into one `jiwa-core.wasm` binary, wires the editor UX, and runs CLI-WASM parity, Playwright E2E, `100.0` corpus oracle, and live GitHub Pages checks.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Empirically Compliant)

`docs/ontology.cue` is frozen by the goal charter (`AC-4`) and already declares every Go and TypeScript domain touched by Slice 6. Verified `bizwf ontology check --json` reports `status: "ok"` across 160 files with 0 diagnostics.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Go Domains** | Unchanged | Existing 8-domain DAG (`score`, `lint`, `dsl`, `musicxml`, `playback`) adds zero edges |
| **TS Domains** | Unchanged | `web_engraver`, `web_playback`, `web_core_client`, `web_editor` import `web_contracts` only |
| **Entities** | Unchanged | `Score`, `Part`, `ChoralLinter`, `DslParser`, `MusicXMLCodec`, `Plan`, `VerovioEngraver`, `WebAudioPlayer`, `EditorSession` |
| **Invariants** | Unchanged | All six `INV-RATIONAL-BEATS-*` and five `INV-*-PURE` rules stay 100% enforced |
| **Actions** | Unchanged | Two new ensemble commands live in `pkg/core/score` under `Command` |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Deep modules hiding real complexity:** Exact transposition lattice math (`pkg/core/score/transposition.go`), two-mode MEI score definitions (`web/src/engraver/core/scoreDef.ts`), and editor part/transposition orchestration (`web/src/editor/domain/ensemblePartPolicy.ts`) encapsulate domain logic cleanly behind narrow interfaces.
- **Strict LOC ratchets without weakening oracles:** Extracting `scoreDef.ts` drops `meiSerializer.ts` from 497 to ~415 lines (`<= 500` ceiling). Extracting `ensemblePartPolicy.ts` keeps `editorSession.ts` at ~486 lines (`<= 500`). Keeping `web/src/playback/core/session.ts` untouched preserves its 492-line count (`<= 500`).
- **Parse-don't-validate at domain boundaries:** `PartTransposition.Normalize` and `Validate`, `EngraverInputSpec`, and `validatePlaybackPlanDTO` reject invalid roles, non-nil zero transpositions, out-of-range shifts, and invalid instrument kinds before domain logic runs.
- **Zero floats in pure Go math:** All transposition intervals, fifths deltas, written/concert key wraps, and vocal lint shifts use exact `int` arithmetic; `playback/core/purity.test.ts` and `TestStaticCorePurity` stay green.

---

## 5. Frozen Cross-Domain Contracts & Schemas

### 5.1 Contract A — Canonical 12-Role AST, Transposition Lattice & Commands (`score-core`)

#### Canonical `PartRole`, `EnsemblePreset` & `PartTransposition` (`pkg/core/score/score.go`, `transposition.go`)

```go
const (
    RoleSoprano  PartRole = "soprano"
    RoleAlto     PartRole = "alto"
    RoleTenor    PartRole = "tenor"
    RoleBass     PartRole = "bass"
    RolePiano    PartRole = "piano"
    RoleMelody   PartRole = "melody"
    RoleViolin   PartRole = "violin"
    RoleViola    PartRole = "viola"
    RoleCello    PartRole = "cello"
    RoleClarinet PartRole = "clarinet"
    RoleHorn     PartRole = "horn"
    RoleOrgan    PartRole = "organ"
)

const (
    PresetSATBChoir     EnsemblePreset = "satb-choir"
    PresetSATBPiano     EnsemblePreset = "satb-piano"
    PresetSingleMelody  EnsemblePreset = "single-melody"
    PresetStringQuartet EnsemblePreset = "string-quartet"
    PresetClarinetPiano EnsemblePreset = "clarinet-piano"
)

type PartTransposition struct {
    Diatonic     int `json:"diatonic,omitempty"`
    Chromatic    int `json:"chromatic,omitempty"`
    OctaveChange int `json:"octaveChange,omitempty"`
}
```

#### Core Semantic, Clone/Diff, Linter, DSL & `JW1` Invariants
- **Vocal isolation & staff-count validation (`score.go`, `validate.go`):** `PartRole.IsVocal()` returns true strictly for `soprano`, `alto`, `tenor`, and `bass`. `RolePiano` requires strictly 2 staves; `RoleOrgan` validates cleanly with 1 or 2 staves.
- **Exact integer transposition lattice (`transposition.go`):** `Part.Transpose *PartTransposition` carries `json:"transpose,omitempty"`. Normalize `(0, 0, 0)` to `nil` on ingress; `Validate()` rejects non-nil zero structs, enforces `Diatonic in [-14..14]`, `Chromatic in [-24..24]`, `OctaveChange in [-2..2]`, `Semitones() in [-36..36]`, and `abs(7*Chromatic - 12*Diatonic) <= 7` when `Diatonic != 0`. Compute `Semitones() = Chromatic + 12*OctaveChange`, `DiatonicSteps() = Diatonic + 7*OctaveChange`, `FifthsDelta() = 7*Chromatic - 12*Diatonic` (0 for octave-only shifts; canonical least-accidentals fifths when `Diatonic == 0`), and `WrittenKeySignature(concert)` via `wrapFifths(concert.Fifths - FifthsDelta())` wrapped into `[-7..+7]`.
- **Clone, diff & written-key propagation (`delta.go`, `apply_helpers.go`, `score.go`, `dsl/lyric.go`, `lint/lint.go`):** Copy `Transpose: p.Transpose.Clone()` inside `cloneScoreShallow` so non-structural edits never wipe transposition, and compare `Transpose.Equal` inside `partsStructureEqual` so `BatchCommand` detects edits. Add `Score.ActivePartKeySignature(partIdx, measureIdx)` and wire it into `ResolveNearestOctaveForVoice`, `applyTransposeEvent`, and `pkg/core/dsl/lyric.go`. In `ChoralLinter`, skip non-vocal parts and add `p.Transpose.Semitones()` to vocal MIDI reads.
- **Backward-compatible `JW1` & rehearsal links (`jw1.go`, `rehearsal_link.go`):** Emit legacy 5-column `P\t` lines when `Transpose == nil`, append a 6th column `tr=<d>:<c>:<o>` only when transposed, and decode both 5- and 6-column formats. Accept all 12 `PartRole` values in `RehearsalLinkParams.Validate`.

#### Presets & Typed Ensemble Commands (`factory.go`, `command_ensemble.go`, `apply_ensemble.go`)

| Command or Preset | Payload / Parts | Validation & Undo Contract |
| :--- | :--- | :--- |
| **`PresetStringQuartet`** (`"string-quartet"`) | Violin I (treble), Violin II (treble), Viola (alto), Cello (bass) | All `Transpose == nil`; passes `Score.Validate()` |
| **`PresetClarinetPiano`** (`"clarinet-piano"`) | Bb Clarinet (`(-1,-2,0)`, treble) + Piano (treble, bass) | 2 parts, 3 staves; passes `Score.Validate()` |
| **`SetPartInstrumentCommand`** (`"SetPartInstrument"`) | `partId`, `role`, optional `*string` `name` and `shortName` | 1-staff -> `RolePiano` adds rest-filled bass staff; 2-staff -> other keeps both; `StructureChanged: true`; 1-step Undo |
| **`SetPartTranspositionCommand`** (`"SetPartTransposition"`) | `partId`, `transpose *PartTransposition` (`nil` = concert) | Normalizes zero to `nil`; keeps written pitches unchanged; `StructureChanged: true`; 1-step Undo |
| **`AddPartCommand`** (extended) | Adds optional `transpose *PartTransposition` (`omitempty`) | Validates normalized transposition on new part; backward-compatible JSON |

Register `SetPartInstrumentCommand` and `SetPartTranspositionCommand` in `commandDecoders` (`UnmarshalCommand`) and `Score.applyWithoutReconcile`. Returning `buildStructuralPatch` (`StructureChanged: true`) guarantees `cmd/jiwa-wasm/protocol.go` sends `FullScore` and `deltaCache.ts` refreshes part metadata cleanly.

---

### 5.2 Contract B — MusicXML Interop & 6-Family Sounding Playback (`musicxml-playback`)

#### 4-Tier Multi-Signal Role Inference & Lossless `<transpose>` (`pkg/core/musicxml/`)
- **Metadata pre-scan (`import_types.go`, `import.go`):** Decode `<score-instrument>` (`<instrument-name>`, `<instrument-sound>`) and `<midi-instrument>` (`<midi-program>`) on `xmlScorePart`, and pre-scan measure 1 `<attributes>` for `xmlStaffCount` and `primaryClef` before calling `inferPartRole`.
- **4-tier precedence and DAW-default guards:**
  1. **Tier 1 (`part-name` / `part-abbreviation`):** Non-generic matches win. Check `"organ"` before strings (`"Violone e Organo"` -> `RoleOrgan`), check `"cello"`/`"violoncello"` before `"violin"`, and never match bare `"alt"`. Explicit Tier 1 `"piano"` still forces 2 staves for existing synthetic tests.
  2. **Tier 2 (`instrument-sound` then `instrument-name`):** Infer `RolePiano` **only when `xmlStaffCount == 2`** so single-staff DAW defaults (`"Grand Piano"`) never misclassify strings or voices.
  3. **Tier 3 (`midi-program`):** `1..8` piano **only when `xmlStaffCount == 2`**, `17..21` organ, `41..43` strings, `49..52` clef-disambiguated strings, `53..55` clef-disambiguated vocal, `61` horn, `72` clarinet.
  4. **Tier 4 (fallback):** `xmlStaffCount == 2` -> `RolePiano`, else `RoleMelody`.
- **Lossless `<transpose>` & two-priority concert `<key>` import:** Decode `Diatonic *int` in `xmlTranspose`. When `<diatonic>` is omitted, derive canonical fifths and diatonic step from `<chromatic>` and fold `|chromatic| >= 12` overflow into `OctaveChange`. Resolve each bar's concert `<key>` via Priority 1 (first part with `FifthsDelta == 0`, so Weber's Piano `-3` beats Clarinet `-1`) or Priority 2 (first transposing part converted via `ConcertKeySignature`). Stop baking `transposeChromatic` into imported pitches in `resolveImportedPitch`, keep `WarnTranspositionApplied` defined, and stop emitting it when `<transpose>` is preserved losslessly.
- **Lossless export (`export.go`):** Emit `<score-instrument>` and `<midi-instrument>` in `<part-list>` for all non-`RoleMelody` parts (omitted for `RoleMelody`), per-part written `<key>` at bar 1 and every mid-score key change, and `<transpose>` in bar 1 `<attributes>` after `<clef>` whenever `Part.Transpose != nil`. Update `codec_test.go` to verify omitted `<diatonic>`, `RoleClarinet`, preserved `Transpose`, concert key `-2`, written AST pitch `C5`, and sounding MIDI `70`.

#### 6 `InstrumentKind`s & Sounding MIDI Compilation (`pkg/core/playback/`)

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

- **Deterministic mapping (`instrumentForRole`):** `soprano`, `alto`, `tenor`, `bass`, `melody` -> `vocal`; `piano` -> `piano`; `violin`, `viola`, `cello` -> `strings`; `clarinet` -> `woodwind`; `horn` -> `brass`; `organ` -> `organ`.
- **Sounding MIDI clamping & written-pitch invariants:** Compute `partShift := p.Transpose.Semitones()` once per part and shift emitted `MIDIPitch` clamped to `[21..108]` across notes, chords, grace notes, and ornament subdivisions. Keep tie resolution (`tie_graph.go`) and grace continuation matching (`grace.go`) strictly on **written** MIDI before shifting so extreme notes never collide on clamping. Initialize `newOrnamentRealizer` with `s.ActivePartKeySignature(pIdx, mIdx)` so trills, turns, and mordents pick diatonic neighbors in the written key before shifting to sounding MIDI.

---

### 5.3 Contract C — TypeScript Contracts, Delegated Verovio Engraving & 6-Family Web Audio (`engraver-mei-playback`)

#### Widened Score, Playback & Interop Contracts (`web/src/contracts/{score,playback,interop,index}.ts`)

```ts
export type PartRole =
  | "soprano" | "alto" | "tenor" | "bass" | "piano" | "melody"
  | "violin" | "viola" | "cello" | "clarinet" | "horn" | "organ";

export type EnsemblePreset =
  | "satb-choir" | "satb-piano" | "single-melody"
  | "string-quartet" | "clarinet-piano";

export interface PartTranspositionDTO {
  readonly diatonic?: number;
  readonly chromatic?: number;
  readonly octaveChange?: number;
}

export type InstrumentKind =
  | "vocal" | "piano" | "strings" | "woodwind" | "brass" | "organ";
```

- Add `readonly transpose?: PartTranspositionDTO` on `PartDTO`, widen `RehearsalLinkParams["focus"]` in `interop.ts` to include all 12 `PartRole` values alongside legacy aliases (`"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, `"all"`), and re-export `PartTranspositionDTO` from `index.ts`.
- **Wave 1 compile-safety update (`web/src/editor/domain/rehearsalState.ts`):** Populate chamber stage defaults in `CHORAL_ARC_DEFAULTS`, role focus mappings in `ROLE_TO_FOCUS`, and reverse lookup aliases in `FOCUS_ALIAS_TO_ROLE` for all 12 `PartRole` values so `tsc --noEmit` stays 100% green in Wave 1 with zero file overlap in Wave 3.

#### Delegated Verovio 4.5.1 Transposing MEI Engraving (`web/src/engraver/`)
- **Pure `scoreDef.ts` extraction (`web/src/engraver/core/scoreDef.ts`):** Extract `TranspositionSpec` (validating bounds matching Contract A and computing `trans.diat`, `trans.semi`, and `writtenDeltaFifths`) plus `<scoreDef>` and `<staffGrp>` builders out of `meiSerializer.ts`. This drops `meiSerializer.ts` from 497 to ~415 lines (`<= 500` ceiling) while keeping `validate.ts` under 420 lines (keeping `piano === 2` staves and permitting 1–2 staves for `organ`). Preserve all existing MEI tag literals (`<chord`, `<artic`, `<fermata`, `<trill`, `<turn`, `<mordent`, `grace=`, `<tuplet`, `rptstart`, `rptend`, `rptboth`, `<ending`) directly inside `meiSerializer.ts` to satisfy `architectureBoundary.test.ts` and the corpus oracle.
- **Two-mode `<scoreDef>` emission (prevents Verovio 4.5.1 double-natural bug):** When every part has `writtenDeltaFifths === 0`, emit exact legacy `<scoreDef keysig="..."/>`. When any part has `writtenDeltaFifths !== 0`, omit `@keysig` on both root and mid-score `<scoreDef>` and emit explicit `keysig="<written>"` on every `<staffDef>` (wrapped in a flat child `<staffGrp>` on mid-score key changes).
- **Per-staff transposition, written accidentals & chamber `<staffGrp>`:** Emit `trans.diat` and `trans.semi` on `<staffDef>` whenever non-zero (never duplicating `clef.dis="8"` for `treble-8vb` alone). Initialize and reset `BarAccidentalState` per staff using each staff's **written** key signature. Group contiguous vocal parts in `symbol="bracket" bar.thru="false"`, multi-staff keyboards (`piano` or 2-staff `organ`) in `symbol="brace" bar.thru="true"`, 2+ contiguous strings, woodwinds, or brass in `symbol="bracket" bar.thru="true"`, and solitary instrumental staves or 1-staff `organ` as bare `<staffDef>`.

#### 6-Instrument Web Audio Playback with Zero New Binary Samples (`web/src/playback/**`)

| Playback Module | Required Change & Invariant |
| :--- | :--- |
| **`ports.ts` & `planValidation.ts`** | Alias `PlaybackPartRole = PartRole`; widen `ScheduledNoteCommand.instrument` to `InstrumentKind`; accept all 6 kinds in `VALID_INSTRUMENTS`; keep `DecodedAudioAsset.kind` as `"piano" or "vocal"` |
| **`audioCatalog.ts`** | Gate `requiredZonesFor` so `strings`, `woodwind`, `brass`, and `organ` add 0 sample zones (0 HTTP fetches; mixed Clarinet+Piano still decodes Piano MP3s) |
| **`mixAndStage.ts` & `partMixBus.ts`** | Add 12-role chamber seating, sparse vocal `FORMANT_SPECS` + neutral fallback, direct clean bus for non-vocal instruments, and bypass 3-band formant nodes when `!isVocalRole(role)` |
| **`synthFallbackVoice.ts` & `hybridVoiceRenderer.ts`** | Replace binary branches with 6-entry `SYNTH_TIMBRES`; delegate non-sampled instruments to `SynthFallbackVoiceAdapter` forwarding cancel, fade, stop, and active count |
| **`hotSwap.ts` & `auditionVoice.ts`** | Check `ev.instrument === voice.instrument` during hot-swap crossfades; map role to distinct audition waveform; **do not grow `session.ts`** (492 of 500 LOC) |

---

### 5.4 Contract D — Command Contracts, WASM Bridge & Collision-Free Editor UX (`web-editor-ensemble`)

#### Command Contract & WASM Rebuild (`contracts/commands.ts`, `cmd/jiwa-wasm/**`, `core-client/**`)
- Add `SetPartInstrument` (`partId`, `role`, optional `name`, `shortName`), `SetPartTransposition` (`partId`, `transpose: PartTranspositionDTO | null`), and optional `transpose?: PartTranspositionDTO` on `AddPart` in `web/src/contracts/commands.ts` (matching Go JSON field names exactly).
- Rebuild `web/public/jiwa-core.wasm` with `-ldflags="-s -w"`, verify `gzip -9` stays strictly under `2,621,440` bytes (`2.5 MB`) with Vite `?v=<sha256>` cache-busting, and extend `gate2Parity.test.ts` for `PresetStringQuartet`, `PresetClarinetPiano`, `SetPartInstrument`, `SetPartTransposition`, `weber-concertino-clarinet.mxl`, and `mozart-k155-mvt1.mxl`.

#### Pure Ensemble Policy & Collision-Free Editor Surfaces (`web/src/editor/**`, `web/src/main.ts`, `web/e2e/**`)
- **Pure domain policy (`web/src/editor/domain/ensemblePartPolicy.ts`):** Extract ~150 lines handling active-part resolution, `SetPartInstrument` and `SetPartTransposition` command construction, written key resolution for `ChordVoicePolicy`, sounding MIDI offset for `AuditionChord`, and `EnsemblePartBadgeSpec` (`in Bb (-2)`, hidden when Concert C). Keep `editorSession.ts` at or under 500 lines (479 today), `ports.ts` untouched (15 interfaces, at most 4 methods), and zero new global single-key shortcuts in `KeyIntentPolicy`.
- **Presets (`chromeHeaderView.ts`, `emptyPresetView.ts`, `commandPaletteView.ts`, `main.ts`):** Append `"New: String Quartet"` and `"New: Clarinet + Piano"` strictly *after* `"New: Single Melody"` and accept `?preset=string-quartet` and `?preset=clarinet-piano`. Never rename `"jiwa ▾"` or `"New: Single Melody"` (protects live oracle `pillar:mxl-web`) and keep `ChromeHeaderView` at or under 6 header groups (`<= 40px`).
- **On-canvas part selectors (`web/src/editor/adapters/onCanvasTokenView.ts`):** Append two `<select class="jiwa-token-chip">` controls strictly *after* `clefSelect` (leaving `button.jiwa-token-chip` indices `0..5` untouched and returning focus to `.jiwa-sheet` on change):
  1. `data-testid="part-instrument-select"` (`aria-label="Active Part Instrument"`): all 12 canonical `PartRole` options.
  2. `data-testid="part-transposition-select"` (`aria-label="Active Part Transposition"`): Concert C, Bb (`-2`), F (`-7`), Eb (`-9`), A (`-3`), Octave Down (`-12`), plus dynamic `Custom (...)` for unlisted `.mxl` transpositions.
- **`Cmd+K`, Micro-HUD & Playwright E2E:** Add searchable `"Set Part Instrument: ..."` and `"Transpose Part: ..."` palette actions, render `EnsemblePartBadgeSpec` in `CursorMicroHudView` only when transposed, and author `web/e2e/ac26-ensemble-instruments-transposition.spec.ts` covering `FIX-AC13-01` through `FIX-AC13-05`.

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Artifact or Metric | Baseline / Target | Hard Ceiling | QA Fixture Link |
| :--- | :---: | :---: | :--- |
| `gzip -9 web/public/jiwa-core.wasm` | ~1.93–2.03 MiB (1.91 MiB base) | Under 2.5 MB (2,621,440 B) | `FIX-AC11-01`, `AC-11` |
| New binary audio samples in `web/public/` | 0 files (0 B) | 0 new `.mp3`/`.wav` assets | `FIX-AC10-01`, `AC-10` |
| Corpus oracle & all 8 feature pillars | 16/16 scores, 8/8 pillars (`100.0`) | `threshold_ok=True`, `100.0` | `FIX-AC14-01`, `AC-14` |
| Verovio 4.5.1 transposing render | 0 warnings, 100% 1:1 hit-map | 0 warnings, under 4,000 ms | `FIX-AC9-01..04`, `AC-9` |
| Core TS LOC ratchets | `validate.ts < 420`, others `<= 500` | Purity & boundary tests green | `FIX-AC8-03`, `FIX-AC10-04`, `FIX-AC12-04` |
| CLI vs. WASM determinism | Byte-identical JSON, XML, playback | 0 diffs across CLI and WASM | `FIX-AC11-02`, `AC-11` |

### Wave Verification Mapping (`03c-test-fixtures.md`)

1. **Wave 1 Gate (`score-core` & `engraver-mei-playback` — `FIX-AC1..4`, `FIX-AC8..10`):** Run `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check`, and `cd web && npm run typecheck && npm test -- --run src/engraver src/playback src/editor/domain/__tests__/valueObjects.test.ts`.
2. **Wave 2 Gate (`musicxml-playback` — `FIX-AC5..7`):** Run `go test -race -count=1 ./pkg/core/musicxml/... ./pkg/core/playback/... ./cmd/jiwa-cli/...`, verifying all 46 corpus part classifications, zero `WarnTranspositionApplied` on Weber, lossless round-trips across all 16 scores, and 6-instrument sounding MIDI compilation.
3. **Wave 3 & Release Gate (`web-editor-ensemble` — `FIX-AC11..14`):** Verify `gzip -9` WASM payload under 2.5 MB, `gate2Parity.test.ts`, full `npm run typecheck && npm test && npm run build`, Playwright `web/e2e/ac26-ensemble-instruments-transposition.spec.ts`, local `./scripts/goal-corpus-oracle.sh` (`16/16`, `8/8`, `100.0`), and live GitHub Pages `./scripts/goal-verify.sh` with zero console, page, or HTTP `>= 400` errors.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `ensemble-instruments-transposition` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero external Go dependencies (`INV-*-PURE`); vendored `verovio@4.5.1`; 0 new audio samples |
| **Config & Backing Services (III, IV)** | Zero server endpoints, secrets, or databases; live verification URL overrides via `JIWA_PAGES_URL` |
| **Build/Release & Statelessness (V, VI)** | Immutable Vite bundle with `?v=<sha256>` WASM cache-busting; pure stateless codecs and transposition math |
| **Dev/Prod Parity (X)** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile identical `pkg/core/**` source (`gate2Parity.test.ts`) |
| **Diagnostics & Agentic Tools (XI, 12-Factor Agent)** | Pure Go emits zero stdout; deterministic `partId`/`eventId`s and typed `DomainError`s cross narrow ports |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Stdlib-only, exact integer transposition lattice (zero floats outside allowlisted DTOs), dual CLI/WASM |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; all instrument and transposition edits dispatch typed commands to `pkg/core` |
| **1.3 Delegated Engraving & Cache-Busting** | **PASS** | Verovio 4.5.1 behind `EngraverPort`; notation-agnostic `Part.Transpose`; zero *notasi angka* UI; `?v=<sha256>` |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/ensemble-instruments-transposition/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race`, 100% `eventId -> BBox` bijection, TS typecheck/Vitest, Playwright E2E asserting rendered SVG, `100.0` oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Briefs for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes across four strictly bounded domains in three ordered waves:

1. **`domains/score-core/` (Wave 1 — `pkg/core/{score,lint,dsl}/**`):**
   - Add 6 ensemble `PartRole` constants (12 total), `IsVocal()` SATB isolation, `RolePiano == 2` and `RoleOrgan in 1..2` staff validation, `pkg/core/score/transposition.go` (`PartTransposition` exact integer lattice), and `Score.ActivePartKeySignature`.
   - Wire `Transpose.Clone()` into `cloneScoreShallow`, `Transpose.Equal` into `partsStructureEqual`, `ActivePartKeySignature` into `ResolveNearestOctaveForVoice`, `applyTransposeEvent`, and `pkg/core/dsl/lyric.go`, sounding MIDI shifts into `ChoralLinter`, 12 roles into `RehearsalLinkParams.Validate`, and 5/6-column `JW1` codecs.
   - Add `PresetStringQuartet`, `PresetClarinetPiano`, `SetPartInstrumentCommand`, `SetPartTranspositionCommand`, and optional `AddPartCommand.Transpose` (`StructureChanged: true`, 1-step Undo), covering `FIX-AC1..4`.
2. **`domains/engraver-mei-playback/` (Wave 1 — `contracts/{score,playback,interop,index}.ts`, `engraver/**`, `playback/**`, `editor/domain/rehearsalState.ts`):**
   - Mirror 12 `PartRole`s, 6 `InstrumentKind`s, 5 `EnsemblePreset`s, `PartTranspositionDTO`, and widened `RehearsalLinkParams["focus"]`; update `rehearsalState.ts` 12-role lookup maps so Wave 1 `npm run typecheck` passes cleanly.
   - Extract `web/src/engraver/core/scoreDef.ts` (`meiSerializer.ts <= 500`, `validate.ts < 420`) with two-mode `<scoreDef>`, `trans.diat`/`trans.semi`, per-staff written `BarAccidentalState`, and chamber `<staffGrp>` brackets/braces (0 Verovio 4.5.1 warnings, 100% 1:1 hit-map bijection).
   - Upgrade all 7 `web/src/playback/**` touchpoints for 6 instruments with zero new binary samples and untouched `session.ts` (`<= 500` LOC), covering `FIX-AC8..10`.
3. **`domains/musicxml-playback/` (Wave 2 — `pkg/core/{musicxml,playback}/**`, `cmd/jiwa-cli/**`):**
   - Implement 4-tier multi-signal role inference (46/46 corpus parts; DAW `"Grand Piano"` guarded by `xmlStaffCount == 2`), lossless `<transpose>` (omitted `<diatonic>` and octave overflow folding), two-priority concert `<key>` resolution, written AST pitch preservation (0 `WarnTranspositionApplied`), and lossless export (`<score-instrument>`, `<midi-instrument>`, per-part written `<key>`, bar-1 `<transpose>`).
   - Define 6 `InstrumentKind` constants and `instrumentForRole`, shift sounding MIDI clamped `[21..108]` while keeping ties and grace matching on written MIDI, and pass `ActivePartKeySignature` into `newOrnamentRealizer`, covering `FIX-AC5..7`.
4. **`domains/web-editor-ensemble/` (Wave 3 — `contracts/commands.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `editor/**` excl. `rehearsalState.ts`, `main.ts`, `e2e/**`):**
   - Add `SetPartInstrument`, `SetPartTransposition`, and optional `AddPart.transpose` to `commands.ts`; rebuild `web/public/jiwa-core.wasm` (`< 2.5 MB` gzip-9, `?v=<sha256>`); extend `gate2Parity.test.ts`.
   - Extract `web/src/editor/domain/ensemblePartPolicy.ts` (`editorSession.ts <= 500`, `ports.ts` untouched), expose String Quartet and Clarinet+Piano presets without renaming `"jiwa ▾"` or `"New: Single Melody"`, append `part-instrument-select` and `part-transposition-select` after `clefSelect`, add `Cmd+K` actions and transposed Micro-HUD badge, deliver `web/e2e/ac26-ensemble-instruments-transposition.spec.ts`, and verify `100.0` local oracle and live GitHub Pages (`FIX-AC11..14`).

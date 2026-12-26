# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`qa-agent`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [score-core, musicxml-playback, engraver-mei, web-editor-rhythm]`  
> **Execution Waves:** `domain_waves: [score-core:1, engraver-mei:1, musicxml-playback:2, web-editor-rhythm:3]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today `jiwa` discards every grace note on MusicXML import and quantizes tuplet durations into noisy rounded fractions, causing all 245 remaining event-level corpus warnings and blocking four classical scores. This architecture introduces first-class zero-metric grace notes and grouped exact-rational tuplets across the pure-Go core, MusicXML codec, deterministic playback engine, delegated Verovio MEI engraver, and keyboard-first Web editor. All four bounded domains deliver cleanly across three ordered waves with zero changes to governance, ontology, or corpus files.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Wave 1: `score-core`, `engraver-mei`; Wave 2: `musicxml-playback`; Wave 3: `web-editor-rhythm` |
| **Ontology Delta** | Zero changes — `docs/ontology.cue` stays frozen (`144` files, `0` diagnostics) |
| **Canonical AST** | Zero-metric `GraceMeta` plus grouped `TupletMeta` with exact `WrittenDuration` |
| **MusicXML & Audio** | Zero grace/tuplet warnings, exact rational math, drift-free grace time-stealing |
| **Engraving & UX** | Literal `grace=` in `meiSerializer.ts`, grouped `<tuplet>`, `/` `P` `Shift+N` `Y` `Shift+Y` |
| **Amendment (`04b`)** | None required — full Option B, rational-beat, ISP, and cache-busting compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how arranger "Budi" opens Weber's Clarinet Concertino (34 grace notes including 8 trailing bar-end *Nachschlag* notes, 180 quantized tuplet notes, and 3 tuplet rests) and Haydn Op. 74 No. 1 (30 grace notes with 12 grace slurs):

1. **Exact rational parsing and pinning:** The pure-Go importer decodes every grace note with zero metric duration (keeping trailing bar-end *Nachschlag* notes), computes exact rational tuplet durations (`1/12`, `3/104`, `3/88`), pins tuplet rests through gap normalization, and preserves all 30 grace-anchored slurs.
2. **Drift-free playback compilation:** The playback engine steals exact rational slices for acciaccaturas, appoggiaturas, and trailing *Nachschlag* notes without moving the written beat grid, while keeping playhead spans strictly metric and gapless.
3. **Delegated Verovio engraving:** The MEI serializer emits `grace="acc"` or `grace="unacc"` on grace elements (beaming multi-note grace runs separately) and wraps contiguous tuplet members in one grouped `<tuplet>` container using written noteheads.
4. **One-to-one hit-map bijection:** Verovio renders every grace note and tuplet member with its original `eventId`, producing strictly increasing horizontal anchors and zero Verovio warnings.
5. **Collision-free keyboard editing:** Budi presses `/` (acciaccatura), `P` (appoggiatura), `Shift+N` (flip slash), `Y` (`3:2` triplet), and `Shift+Y` (dissolve tuplet), sees active Micro-HUD badges update immediately, and unwinds every edit in one atomic Undo step.

### Non-Negotiable Architectural Invariants

- **Strict Option B and pure Go core:** Packages under `pkg/core/**` stay 100% Go standard library with zero floating-point types outside allowlisted playback output fields, enforced by `TestStaticCorePurity`.
- **Delegated engraving and oracle tag locality:** Western grace and tuplet layout stays behind `EngraverPort` using vendored Verovio 4.5.1 WASM, and literal `grace=` attributes stay directly inside `meiSerializer.ts` to satisfy the corpus oracle.
- **Disjoint TypeScript contracts and LOC ratchets:** `ports.ts` stays untouched (`15` interfaces, `<= 4` methods each), `validate.ts` stays under `420` lines via `tupletGrace.ts`, `meiSerializer.ts` stays at or under `500` lines, and `editorSession.ts` stays at or under `500` lines via `graceTupletPolicy.ts`.
- **WASM payload and cache-busting:** Rebuilt `jiwa-core.wasm` stays under `2.5 MB` gzip-9 (`1.83 MiB` baseline) and retains Vite's build-time `?v=<sha256>` cache-busting query parameter.
- **Frozen governance and corpus assets:** Zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

`jiwa` runs wholly locally inside desktop browsers and as a native Go CLI binary, supporting grace notes and exact rational tuplets with zero backend servers or external CDN requests.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Arranger / Clarinetist ("Budi")** | Primary User | Imports `.mxl` scores, edits grace notes and tuplets via keyboard or `Cmd+K` |
| **CLI / Agentic Maintainer ("Nadia")** | Secondary User | Runs `jiwa-cli` 16/16 corpus round-trips, parity checks, purity and oracle gates |
| **Score Files & 16-Score Corpus** | Local Storage | Reads and writes `.mxl`, `.musicxml`, `.jiwa.json`, and `#s=1.` links |
| **Desktop Browser & Web Audio** | Host Platform | Runs Go WASM and Verovio WASM, renders SVG DOM, plays audio locally |
| **GitHub Pages Static Host** | Distribution | Serves Vite-hashed bundles and `?v=<sha256>` cache-busted `jiwa-core.wasm` |
| **Remote Backend / External CDN** | Excluded | Strictly blocked; zero file uploads and zero external network requests |

---

## 3. C4 Level 2 — Containers & Bounded Domains

The epic partitions into **four strictly bounded domains** (`domains: [score-core, musicxml-playback, engraver-mei, web-editor-rhythm]`) across **three ordered waves** (`domain_waves: [score-core:1, engraver-mei:1, musicxml-playback:2, web-editor-rhythm:3]`) with zero overlapping write paths.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Grace notes and tuplets are stateless event metadata and atomic undoable commands dispatched through the existing `EditorSession` pipeline without introducing a cross-domain multi-stage lifecycle; `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix & Wave Sequencing

| Domain (Wave) | Exclusive Write Paths | Upstream Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`score-core` (Wave 1)** | `pkg/core/note/**`, `score/**`, `lint/**`, `dsl/**` | Go 1.27 stdlib; read-only `pkg/core/measure` | `pkg/core/musicxml/**`, `playback/**`, `web/**`, `docs/ontology.cue` |
| **`engraver-mei` (Wave 1)** | `web/src/contracts/score.ts`, `index.ts`, `engraver/**` | Vendored Verovio 4.5.1 WASM; frozen JSON schema | `contracts/commands.ts`, `playback/**`, `editor/**` |
| **`musicxml-playback` (Wave 2)** | `pkg/core/musicxml/**`, `playback/**`, `cmd/jiwa-cli/**` | Wave 1 `score-core` (grace/tuplet AST & span order) | `pkg/core/note/**`, `score/**`, `web/**`, `testdata/corpus/**` |
| **`web-editor-rhythm` (Wave 3)** | `contracts/commands.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `playback/**`, `editor/**`, `e2e/**` | Wave 1 `engraver-mei` and Wave 2 `musicxml-playback` | `pkg/core/**`, `web/src/engraver/**`, `editor/domain/ports.ts` |

### Why Wave Ordering Eliminates Merge & Compile Hazards

1. **Zero compile break in parallel Wave 1:** Adding optional `grace?` and `tuplet?` fields in `score.ts` (and re-exporting their types from `index.ts`) keeps every existing TypeScript consumer 100% type-safe. Both Wave 1 domains merge cleanly without sharing a single file.
2. **Clean Wave 2 dependency boundary:** `musicxml-playback` compiles directly against Wave 1's merged `GraceMeta`, `TupletMeta`, stable gap normalization, and chronological grace-slur ordering, verifying all 16 corpus scores through native `jiwa-cli`.
3. **Single WASM rebuild and disjoint contracts in Wave 3:** Because `Command` is already re-exported from `web/src/contracts/index.ts`, `web-editor-rhythm` edits only `commands.ts` without touching `index.ts`. Rebuilding `jiwa-core.wasm` strictly in Wave 3 compiles both Wave 1 and Wave 2 Go packages into one binary verified by parity tests and Playwright E2E.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Empirically Compliant)

`docs/ontology.cue` is frozen by the goal charter (`AC-4`) and already models every Go and TypeScript domain touched by Slice 4. Verified `bizwf ontology check` passes (`144` files, `0` diagnostics) with zero edits to `docs/ontology.cue`.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Go Domains** | Unchanged | Existing 8-domain DAG (`note`, `score`, `lint`, `dsl`, `musicxml`, `playback`) adds zero new edges |
| **TS Domains** | Unchanged | `web_engraver`, `web_playback`, `web_core_client`, `web_editor` import `web_contracts` only |
| **Entities** | Unchanged | `Event`, `Voice`, `Span`, `MusicXMLCodec`, `Plan`, `VerovioEngraver`, `EditorSession` own all edits |
| **Invariants** | Unchanged | All six `INV-RATIONAL-BEATS-*` and five `INV-*-PURE` rules stay 100% enforced |
| **Actions** | Unchanged | Four new grace/tuplet commands live in `pkg/core/score` under existing `Command` contract |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Deep modules over shallow wrappers:** Grace/tuplet validation, exact rational MusicXML derivation, grace time-stealing, MEI tuplet grouping, and Web target resolution live as cohesive pure modules hiding real complexity behind narrow interfaces.
- **Cognitive complexity and LOC budgets:** Keep `validate.ts < 420` lines (`374` today via new `tupletGrace.ts`), `meiSerializer.ts <= 500` lines (`399` today), and `editorSession.ts <= 500` lines (`499` today via new `graceTupletPolicy.ts`) with flat guard clauses (`nesting <= 3`, `fn <= 50 LOC`).
- **Strict float allowlist in `playback`:** `TestStaticCorePurity` forbids `float64` fields on any Go struct outside the four allowlisted playback DTOs (`Plan`, `TimedEvent`, `PlayheadSpan`, `MeasureSpan`). Internal grace-stealing helpers MUST use exact `measure.Fraction` and `*big.Rat` only.
- **Consumer-owned ISP ports and boundary validation:** `web/src/editor/domain/ports.ts` remains untouched (`15` interfaces, `<= 4` methods each), while `Event.Validate()`, `EngraverInputSpec`, and `planValidation.ts` reject malformed grace or tuplet payloads at domain boundaries.

---

## 5. Frozen Cross-Domain Contracts & Schemas

### 5.1 Contract A — Canonical Grace & Tuplet AST, Invariants & Commands (`score-core`)

#### Canonical Event Schema (`pkg/core/note/event.go`, `pkg/core/note/grace_tuplet.go`)

```go
type GraceKind string

const (
    GraceAcciaccatura GraceKind = "acciaccatura"
    GraceAppoggiatura GraceKind = "appoggiatura"
)

type GraceMeta struct {
    Kind            GraceKind        `json:"kind"`
    DisplayDuration measure.Fraction `json:"displayDuration"`
}

type TupletShowNumber string

const (
    TupletShowActual TupletShowNumber = "actual"
    TupletShowBoth   TupletShowNumber = "both"
    TupletShowNone   TupletShowNumber = "none"
)

type TupletMeta struct {
    GroupID         string           `json:"groupId"`
    ActualNotes     int              `json:"actualNotes"`
    NormalNotes     int              `json:"normalNotes"`
    WrittenDuration measure.Fraction `json:"writtenDuration"`
    Bracket         *bool            `json:"bracket,omitempty"`
    ShowNumber      TupletShowNumber `json:"showNumber,omitempty"`
}

type Event struct {
    EventID       string             `json:"eventId"`
    Kind          EventKind          `json:"kind"`
    Duration      measure.Fraction   `json:"duration"`
    Pitch         *Pitch             `json:"pitch,omitempty"`
    Pitches       []Pitch            `json:"pitches,omitempty"`
    Lyrics        []Lyric            `json:"lyrics,omitempty"`
    Articulations []ArticulationKind `json:"articulations,omitempty"`
    Fermata       *FermataKind       `json:"fermata,omitempty"`
    Ornaments     []OrnamentKind     `json:"ornaments,omitempty"`
    Grace         *GraceMeta         `json:"grace,omitempty"`
    Tuplet        *TupletMeta        `json:"tuplet,omitempty"`
}
```

#### Core Semantic, Normalization & Span Invariants
- **Grace-note validation (`note/event.go`):** When `Grace != nil`, the event must be pitched (note or chord), carry exact zero metric duration (`0/1`), carry a positive dyadic `DisplayDuration` (`1/4`..`1/64`, optional single dot), and omit lyrics, fermata, and tuplet metadata. Normal events (`Grace == nil`) keep strict positive duration validation.
- **Exact grouped tuplet validation (`note/event.go`, `score/part.go`):** `Tuplet` is permitted on notes, chords, and rests (forbidden on grace notes) with non-empty `GroupID`, `ActualNotes >= 2`, `NormalNotes >= 1`, positive dyadic/dotted `WrittenDuration`, and exact `Duration == WrittenDuration * NormalNotes / ActualNotes`. `Measure.Validate` enforces that every `GroupID` in a voice forms one contiguous run with identical `(ActualNotes, NormalNotes)`. Nested tuplets are out of scope and rejected cleanly.
- **Stable normalization & pinning (`note/voice.go`, `score/apply_event.go`, `apply_score.go`):** Switch `Voice.NormalizeGaps` to `sort.SliceStable`, allow pinned grace notes at `offset <= capacity` (retaining trailing bar-end *Nachschlag* notes), and preserve relative grace order ahead of main notes at equal offset. Update `HasNotesPast` so grace notes strictly past `limit` trigger truncation while `offset == capacity` stays valid, and pin `ev.Tuplet != nil` alongside pitched events and fermata rests in `collectSurvivingNotes`.
- **Grace-anchored slurs and tie ban (`score/validate.go`, `score/span.go`):** Define total order `slotBefore(a, b)` comparing `(onsetBeat, measureIdx, eventIdx)` so grace-to-main, grace-to-grace, and main-to-trailing-grace slurs validate and reconcile cleanly. Reject any `SpanTie` whose start or end event is a grace note.
- **Non-interference, diffs, and `jw1` compatibility:** Deep-copy `Grace` and `Tuplet` inside `Event.Clone()`, compare them inside `measureEqual` (`apply_helpers.go`), skip grace events in `applyVoicingTransform`, `lint.go` (`leadByRole`), and `dsl/lyric.go`, and append optional `jw1` grace/tuplet records omitted when absent so legacy `#s=1.` links remain byte-identical.

#### Typed Grace & Tuplet Command Family (`pkg/core/score/command_grace_tuplet.go`, `apply_grace_tuplet.go`)

| Command (`type`) | Payload Fields | Validation & Undo Contract |
| :--- | :--- | :--- |
| **`InsertGraceNoteCommand`** (`"InsertGraceNote"`) | `measureId`, `voiceId`, `targetEventId` (optional trailing), `kind`, `displayDuration`, `pitch` / `pitchInput` | Inserts zero-metric grace note before target or at bar end; atomic 1-step Undo |
| **`ToggleGraceSlashCommand`** (`"ToggleGraceSlash"`) | `measureId`, `voiceId`, `eventId` | Flips `acciaccatura` and `appoggiatura`; rejects non-grace with `ErrInvalidTarget`; 1-step Undo |
| **`ApplyTupletCommand`** (`"ApplyTuplet"`) | `measureId`, `voiceId`, `eventId` / `eventIds`, `actualNotes`, `normalNotes` | Converts metric slot(s) into exact-rational group with stable `GroupID` and tuplet rests; 1-step Undo |
| **`RemoveTupletCommand`** (`"RemoveTuplet"`) | `measureId`, `voiceId`, `groupId` | Dissolves tuplet group back to standard metric notation across same span; 1-step Undo |

Register all four structs in `UnmarshalCommand` and `applyWithoutReconcile` (`*Grace*Command` lifts Go from 3/5 to 4/5 families in `pillar:editor-commands`). Update `DeleteEventCommand` on a tuplet note to substitute a matching tuplet rest retaining the same `Tuplet` metadata and exact duration so the remaining group stays valid.

---

### 5.2 Contract B — MusicXML Interop & Exact-Rational Playback (`musicxml-playback`)

#### Lossless MusicXML Import & Export (`pkg/core/musicxml/`)
- **Typed XML decoding (`import_types.go`, `import_measure.go`, `voice_map.go`):** Add typed structs for `<grace>` (`slash`), `<type>`, `<dot>`, `<time-modification>`, and `<notations><tuplet>` ahead of `Other` so 0 `WarnUnsupportedElement` warnings fire for grace notes or tuplets. Include grace notes in `buildStaffVoiceMap` so voices opening with a grace note are preserved.
- **Grace-note import & slurs:** Decode `<grace>` notes with `Duration = 0/1`, written `DisplayDuration` from `<type>` plus dots (defaulting to `1/8` if omitted), zero cursor advance, slur retention, and defensive grace-chord merging. Pin grace notes with `offset <= capacity` in `finalizeImportedMeasure`, and reconcile slurs using `(onsetBeat, measureIdx, eventIdx)` total order while banning ties on grace notes.
- **Exact rational tuplet derivation & rest pinning:** Compute `writtenTypeDur * dotMult * NormalNotes / ActualNotes` whenever `<type>` and `<time-modification>` are valid (recovering exact `1/12`, `3/104`, `3/88`, and `1/24` across all 180 quantized Weber notes), falling back to raw `<duration>` only if `<type>` is absent. Open a deterministic `GroupID` per `(staffIdx, voiceSlot)` on `<tuplet type="start"/>` (or contiguous matching ratios), close on `<tuplet type="stop"/>`, ignore nested `number > 1` tags cleanly, and pin `ev.Tuplet != nil` rests in `finalizeImportedMeasure` (preserving Weber m81 and m83 tuplet rests).
- **Lossless export & overflow-safe divisions (`export.go`):** For grace notes, emit `<grace/>` or `<grace slash="yes"/>`, omit `<duration>`, and write `<type>` plus `<dot/>` from `DisplayDuration`. For tuplet events, emit exact `<duration>`, write `<type>` plus `<dot/>` from `WrittenDuration`, emit `<time-modification>`, and emit `<tuplet type="start">` / `<tuplet type="stop">` at group boundaries. Guard `computeExportDivisions` by skipping zero-duration grace notes and capping pathological LCM safely while preserving exact integers like `3432`.

#### Deterministic Grace-Note & Tuplet Playback (`pkg/core/playback/`)
- **Written beat-grid invariance:** Keep `TotalDurationBeat`, `MeasureSpans`, `TotalDurationSec`, and per-staff `PlayheadSpans` strictly metric and gapless across `[0, TotalDurationSec]`. Never emit separate overlapping `PlayheadSpan` rows for zero-metric grace notes.
- **Exact rational grace time-stealing (`grace.go` / `playback.go`):** Group consecutive grace notes in a voice as a run of length `k` at metric offset `pos`, applying exact `measure.Fraction` math before mapping through `fermataTimeline.beatToSecRat` (zero intermediate `float64` struct fields):
  - **Leading acciaccatura before host `H` (duration `D`):** Steal `S = min(k * 1/32, D / 4)` from the start of `H`, schedule the `k` grace notes across `[pos, pos + S)`, and shift `H` to `[pos + S, pos + D)` (clamped naturally at `StartBeat >= 0` even at bar 0 beat 0).
  - **Leading appoggiatura before host `H` (duration `D`):** Steal `S = D / 3` when `H`'s base duration is dotted, else `S = D / 2`, divided equally across the `k` grace notes, shifting `H` to `[pos + S, pos + D)`.
  - **Trailing bar-end *Nachschlag* (no following pitched host in voice/measure):** Steal `S = min(k * 1/32, D_prev / 4)` from the tail of the immediately preceding pitched `TimedEvent` in the same voice, trimming `prev` by `S` and placing the grace notes in `[prevEnd - S, prevEnd)`. If no preceding pitched note exists, steal `min(k * 1/32, nextRest / 4)` forward from `pos`.
- **Tuplets, composition, and monotonic ordering:** Compile tuplets directly through exact `measure.Fraction` and `big.Rat` `beatToSecRat` with zero cumulative drift (`<= 1e-6` vs `TotalDurationSec`). Compose cleanly with tie chains, articulation gates, and ornaments, and sort `Plan.Events` globally by `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)` so `StartSec` is guaranteed monotonically non-decreasing.

---

### 5.3 Contract C — TypeScript Score Contracts & Verovio MEI Engraving (`engraver-mei`)

#### Grace & Tuplet Score DTOs (`web/src/contracts/score.ts`, `web/src/contracts/index.ts`)

```ts
export type GraceKind = "acciaccatura" | "appoggiatura";
export type TupletShowNumber = "actual" | "both" | "none";

export interface GraceMetaDTO {
  readonly kind: GraceKind;
  readonly displayDuration: Fraction;
}

export interface TupletMetaDTO {
  readonly groupId: string;
  readonly actualNotes: number;
  readonly normalNotes: number;
  readonly writtenDuration: Fraction;
  readonly bracket?: boolean;
  readonly showNumber?: TupletShowNumber;
}

// Optional fields added to existing event DTOs (100% backward compatible):
// NoteEventDTO & ChordEventDTO:
//   readonly grace?: GraceMetaDTO;
//   readonly tuplet?: TupletMetaDTO;
// RestEventDTO:
//   readonly tuplet?: TupletMetaDTO;
```

#### Verovio 4.5.1 MEI 5.0 Serialization & Hit-Map Contract (`web/src/engraver/`)
- **Validator & helper extraction (`tupletGrace.ts`, `validate.ts < 420` LOC):** Place grace/tuplet validation, voice group-contiguity checks, and MEI grouping helpers in `web/src/engraver/core/tupletGrace.ts` so `validate.ts` (`374` LOC) stays strictly under `420` lines and `meiSerializer.ts` (`399` LOC) stays at or under `500` lines. Update `validate.ts` so zero-duration events are accepted when `ev.grace` is valid and `SpanIndex` rejects ties on grace notes while allowing grace-anchored slurs.
- **MEI 5.0 grace-note engraving (`meiSerializer.ts <= 500` LOC):** Keep literal `grace="acc"` and `grace="unacc"` directly inside `meiSerializer.ts` (required by `pillar:grace-notes`). Extend `MeiDur` in `duration.ts` to include `"64"`, emit written `dur` and optional `dots` from `grace.displayDuration`, beam 2+ consecutive flagged grace notes in their own `<beam>` separate from main-note beams, and split main-note beams around intervening grace notes.
- **Grouped `<tuplet>` serialization:** Group contiguous events sharing `tuplet.groupId` into one `<tuplet num="..." numbase="..." bracket.visible="..." num.visible="...">` container. Default `bracket.visible="false"` when all members form one continuous beam of notes/chords, else `"true"` (unless overridden by `tuplet.bracket`). Serialize each member using written `dur`/`dots` from `tuplet.writtenDuration`, beam inner flagged notes/chords by written duration (preventing quarter-note triplets from beaming), and break inner beams at tuplet rests without closing `<tuplet>`. Keep `DurationSpec.wrapXml` strictly as a legacy fallback when `tuplet` metadata is absent.
- **Whole-bar rest, accidental ordering & 1:1 hit-map:** Return `false` from `isWholeBarMRest` when a rest carries `tuplet` metadata or the voice contains any grace event. Update `BarAccidentalState.resolveMeasureVoices` sorting to `(onset, isGrace ? -1 : 1, layerIdx, seqIdx)` so cross-voice grace notes precede main notes on the same beat. Preserve `xml:id="${ev.eventId}"` so `SvgDomGeometryExtractor` indexes every grace note and tuplet member 1:1 with zero Verovio 4.5.1 log warnings.

---

### 5.4 Contract D — WASM Bridge, Playback Validation & Editor UX (`web-editor-rhythm`)

#### Command Contract, WASM Rebuild & Parity (`commands.ts`, `cmd/jiwa-wasm/`, `core-client/`, `playback/`)
- Add four command variants to `Command` in `web/src/contracts/commands.ts`: `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, and `RemoveTuplet` (matching Go JSON field names exactly).
- Rebuild `web/public/jiwa-core.wasm` (`GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`), verify `gzip -9 < 2,621,440 B` and Vite `?v=<sha256>` cache-busting, validate compiled plans through `planValidation.ts` on all 5 grace/tuplet showcase scores, and extend `gate2Parity.test.ts` with grace/tuplet command replays plus Weber and Mozart `.mxl` files.

#### Collision-Free Grace & Tuplet Keymap & Editor Hygiene (`web/src/editor/`)

| Shortcut | Action | Dispatched Command | Target Scope |
| :--- | :--- | :--- | :--- |
| **`/`** | Insert Acciaccatura (Slashed Grace) | `InsertGraceNote("acciaccatura")` | Active note, chord, or rest |
| **`P`** | Insert Appoggiatura (Unslashed Grace) | `InsertGraceNote("appoggiatura")` | Active note, chord, or rest |
| **`Shift+N`** | Toggle Grace Slash | `ToggleGraceSlash` | Focused or selected grace note |
| **`Y`** | Apply Triplet (`3:2`) | `ApplyTuplet(3, 2)` | Active metric event or rest |
| **`Shift+Y`** | Remove Tuplet | `RemoveTuplet` | Focused or selected tuplet group |

- **Zero-duration editor hygiene:** Extend `CursorPosition` (`cursor.ts`) with optional `eventId` when focused on a grace note (preferring the metric event when unset) and keep `advanceAfterInsert` anchored cleanly after grace insertion. Update `Selection2D` (`selection2d.ts`) to include zero-duration grace events cleanly instead of discarding `evEnd <= startOffset`. Filter grace events out of `ShadowRhythmPolicy` and `OverlayProjector.projectShadowRhythm` so inner parts never inherit `0/1` duration.
- **Domain extraction & ratchets:** Extract pure `web/src/editor/domain/graceTupletPolicy.ts` so `editorSession.ts` stays at or under `495` lines (`499` today) and `domainPurity.test.ts` passes. Keep `ports.ts` untouched (`15` interfaces, `<= 4` methods) and `ChromeHeaderView` untouched (`<= 6` controls).
- **UI surfaces & oracle pillar flip:** Wire all 5 actions into `CommandPaletteView` (`Cmd+K`), document them in `ShortcutModalView` (`?`), show active badges (`grace:acc`, `grace:unacc`, `tuplet 3:2`) in `CursorMicroHudView`, and ensure `InsertGraceNote` and `ToggleGraceSlash` live in `web/src/editor/` outside `__tests__` to turn `pillar:editor-commands` green.

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Artifact or Metric | Baseline / Target | Hard Ceiling | QA Fixture Link |
| :--- | :---: | :---: | :---: |
| `gzip -9 web/public/jiwa-core.wasm` | `~1.88–1.98 MiB` (`1.83 MiB` base) | `< 2.5 MB` (`2,621,440 B`) | `F-11A`, `AC-11` |
| Corpus 16/16 grace/tuplet warnings | `0` warnings; `>= 11/16` passing | `0` `grace`/`tuplet`/`time-mod` warnings | `F-05A`, `AC-5` |
| Verovio 4.5.1 grace/tuplet render | `0` warnings, 100% 1:1 hit-map | `0` warnings, `< 4,000 ms` `.mxl` load | `F-09C`, `F-10A`, `AC-9`–`AC-10` |
| Core TS file LOC ratchets | `validate.ts < 420`, others `<= 500` | `architectureBoundary` & `domainPurity` | `F-09N4`, `F-12N4`, `AC-9`, `AC-12` |
| CLI vs. WASM determinism | Byte-identical JSON, XML, playback | `0` diffs across CLI and WASM | `F-11C`, `AC-11` |

### Wave Verification Mapping (`03c-test-fixtures.md`)

1. **Wave 1 Gate (`score-core` & `engraver-mei` — `F-01*`–`F-04*`, `F-09*`–`F-10*`):** Run `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check`, and `cd web && npm run typecheck && npm test -- --run src/engraver/` to kill mutants `M-01`–`M-10` and `M-19`–`M-21`.
2. **Wave 2 Gate (`musicxml-playback` — `F-05*`–`F-08*`):** Run `go test -race -count=1 ./pkg/core/musicxml/... ./pkg/core/playback/... ./cmd/jiwa-cli/...` to kill mutants `M-11`–`M-18`, proving 0 corpus grace/tuplet warnings and `>= 11/16` passing scores.
3. **Wave 3 & Release Gate (`web-editor-rhythm` — `F-11*`–`F-14*`):** Verify `gzip -9 jiwa-core.wasm < 2,621,440 B`, `planValidation.ts`, `gate2Parity.test.ts`, `npm run typecheck && npm test && npm run build`, Playwright `web/e2e/ac24-grace-notes-and-tuplets.spec.ts`, `./scripts/goal-corpus-oracle.sh` (`scores >= 11/16`, `pillars >= 3/8`, `BIZWF_ORACLE_METRIC >= 58.33`), and live GitHub Pages `./scripts/goal-verify.sh` to kill mutants `M-22`–`M-24`.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `grace-notes-and-tuplets` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero external Go dependencies (`INV-*-PURE`); vendored `verovio@4.5.1`; pinned `go.mod` and lockfile |
| **Config & Backing Services (III, IV)** | Zero server endpoints, secrets, or databases; live verification URL overrides via `JIWA_PAGES_URL` |
| **Build/Release & Statelessness (V, VI)** | Immutable Vite static bundle with SHA-256 `?v=<sha256>` WASM cache-busting; pure stateless codecs and serializers |
| **Dev/Prod Parity (X)** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile identical `pkg/core/**` source, verified by `gate2Parity.test.ts` |
| **Diagnostics & Agentic Tools (XI, 12-Factor Agent)** | Pure Go emits zero stdout; deterministic `eventId`s and typed `DomainError`/`Warning` payloads cross narrow ports |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Stdlib-only, exact `Fraction`/`big.Rat` math (zero floats outside allowlisted fields), zero I/O, dual CLI/WASM build |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; all grace/tuplet edits dispatch typed `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, `RemoveTuplet` |
| **1.3 Delegated Engraving & Cache-Busting** | **PASS** | Verovio 4.5.1 behind `EngraverPort`; notation-agnostic grace/tuplet AST; zero *notasi angka* UI; `?v=<sha256>` WASM hash |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/grace-notes-and-tuplets/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race`, 100% `eventId -> BBox` bijection, TS typecheck/Vitest, and Playwright E2E asserting rendered SVG grace notes and `g.tuplet` |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Briefs for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes across **four strictly bounded domains** in three waves:

1. **`domains/score-core/` (Wave 1 — `pkg/core/{note,score,lint,dsl}/**`):**
   - Add `GraceMeta` (`acciaccatura` / `appoggiatura`, `DisplayDuration`, zero metric duration) and `TupletMeta` (`GroupID`, `ActualNotes`, `NormalNotes`, `WrittenDuration`, optional `Bracket` / `ShowNumber`) on `note.Event` (`omitempty`), deep `Clone()`, and `Measure.Validate` group-contiguity rules.
   - Switch `Voice.NormalizeGaps` to `sort.SliceStable`, allow pinned trailing grace notes (`offset <= capacity`), update `HasNotesPast`, pin `ev.Tuplet != nil` in `collectSurvivingNotes`, update `SpanIntegritySpec` to `(onsetBeat, measureIdx, eventIdx)` total order (banning grace ties), skip grace notes in `applyVoicingTransform`, `lint.go`, and `dsl/lyric.go`, update `measureEqual`, and extend `jw1` backward-compatibly.
   - Implement `command_grace_tuplet.go` / `apply_grace_tuplet.go` (`InsertGraceNoteCommand`, `ToggleGraceSlashCommand`, `ApplyTupletCommand`, `RemoveTupletCommand`), update `DeleteEventCommand` tuplet-rest substitution, and cover `F-01*`–`F-04*` (`M-01`–`M-10`).
2. **`domains/engraver-mei/` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`):**
   - Add optional `GraceMetaDTO` and `TupletMetaDTO` on `NoteEventDTO`, `ChordEventDTO`, and `RestEventDTO` (`tuplet` only) and re-export types from `index.ts`.
   - Extract `web/src/engraver/core/tupletGrace.ts` (`validate.ts < 420` LOC, `meiSerializer.ts <= 500` LOC), emit literal `grace="acc"` / `grace="unacc"` directly in `meiSerializer.ts` (extending `MeiDur` with `"64"` and separating grace beams), emit grouped `<tuplet>` containers with written-duration inner beaming, update `isWholeBarMRest`, `SpanIndex`, and `BarAccidentalState` sorting, and cover `F-09*`–`F-10*` (`M-19`–`M-21`).
3. **`domains/musicxml-playback/` (Wave 2 — `pkg/core/{musicxml,playback}/**`, `cmd/jiwa-cli/**`):**
   - Add typed `<grace>`, `<type>`, `<dot>`, `<time-modification>`, and `<tuplet>` XML structs ahead of `Other`, include grace notes in `buildStaffVoiceMap`, derive exact rational tuplet durations (`written * Normal / Actual`), preserve Weber trailing *Nachschlag* notes, 30 grace slurs, and 3 tuplet rests, and export grace/tuplet MusicXML losslessly with overflow-safe `divisions`.
   - Implement exact-rational grace stealing (`acciaccatura`, `appoggiatura`, trailing *Nachschlag*, zero float struct fields), metric-only gapless `PlayheadSpans`, monotonic global event sort, and exact tuplet timing, covering `F-05*`–`F-08*` (`M-11`–`M-18`).
4. **`domains/web-editor-rhythm/` (Wave 3 — `contracts/commands.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `playback/**`, `editor/**`, `e2e/**`):**
   - Add `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, and `RemoveTuplet` to `commands.ts`, rebuild `jiwa-core.wasm` (`< 2.5 MB` gz, `?v=<sha256>`), verify `planValidation.ts` and `gate2Parity.test.ts`.
   - Extract `web/src/editor/domain/graceTupletPolicy.ts` (`editorSession.ts <= 500` LOC, `ports.ts` untouched), fix zero-duration handling in `CursorPosition`, `Selection2D`, and `ShadowRhythmPolicy`, wire `/` `P` `Shift+N` `Y` `Shift+Y` + `Cmd+K` + `ShortcutModalView` + `CursorMicroHudView`, and cover `F-11*`–`F-14*` (`M-22`–`M-24`).

# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`chords-and-multi-voice`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`qa-agent`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [score-core, musicxml-playback, engraver-mei, web-editor-chords]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today `jiwa` stores only one note per beat in a voice and caps every staff at two voices, which crashes three chamber imports and drops over a thousand chord tones and left-hand voices. This design adds true multi-note chords, up to four voices per staff, partial chord ties, polyphonic playback, delegated chord engraving, and keyboard-first editing while keeping single-note files backward-compatible. Four isolated domains ship across three ordered waves with zero changes to governance or corpus files.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains** | `score-core` and `engraver-mei` (Wave 1), `musicxml-playback` (Wave 2), `web-editor-chords` (Wave 3) |
| **Ontology Delta** | Zero changes — `docs/ontology.cue` stays frozen and compliant |
| **Canonical AST** | Disjoint `KindChord` (`>= 2` ascending MIDI tones), `MaxVoicesPerStaff = 4`, optional `Span.TiePitch` |
| **MusicXML & Audio** | Part-level per-staff voice map (`0..3`), `sIdx*4 + vIdx + 1` export, per-pitch tie coalescing |
| **Engraving & UX** | Verovio `<chord>` with child-note `<tie>` anchors, 1:1 hit-map, `Q` and `Shift+2..8` chord entry |
| **Amendment (`04b`)** | None required — full Option B, rational-beat, ISP, and cache-busting compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how pianist and arranger "Budi" opens and edits a real piano-clarinet chamber score (`weber-concertino-clarinet.mxl`, four-tone chords, two voices per piano staff, sixteen partial chord-tie occurrences):

1. **Part-level voice mapping and chord grouping:** The pure Go importer scans each part to map left-hand voices onto local slots `0..3` consistently across barlines, groups stacked `<chord/>` tones onto one `KindChord` event sorted ascending by MIDI, and records per-pitch `SpanTie` entries with `TiePitch` set.
2. **Polyphonic playback compilation:** The playback compiler emits four simultaneous `TimedEvent` items sorted ascending by MIDI, coalesces only the tied tones across the barline, terminates untied sibling tones cleanly, and outputs strictly one `PlayheadSpan` per chord event.
3. **Delegated Verovio engraving:** The MEI serializer writes `<chord xml:id="e_12">` with deterministic child `<note xml:id="e_12__p0"/>` elements, resolves accidentals per chord tone, anchors every partial `<tie>` to child note IDs, and alternates stem directions across up to four `<layer>` elements.
4. **One-to-one hit-map extraction:** The SVG geometry extractor indexes each chord group as one `EventHitBox` while skipping nested child note IDs, leaving every `<g class="note">` element intact in the DOM for corpus verification.
5. **Keyboard editing with atomic Undo:** Budi presses `Shift+5` to stack a fifth (`AddChordToneCommand`), presses `Shift+Backspace` to remove it (`RemoveChordToneCommand`), and presses `Shift+V` to add a third voice (`AddVoiceCommand`), with every action unwinding byte-identically in one Undo step.

### Non-Negotiable Architectural Invariants

- **Strict Option B and pure Go core:** Every package under `pkg/core/**` remains 100% Go standard library with zero floating-point types outside `pkg/core/playback` seconds fields, verified by `TestStaticCorePurity`.
- **Delegated staff engraving only:** Western staff layout stays strictly behind `EngraverPort` using vendored `verovio@4.5.1` WASM, with zero custom staff layout code.
- **Disjoint TypeScript contracts and ISP budgets:** `web/src/editor/domain/ports.ts` stays untouched (`15` interfaces, `<= 4` methods each), while `validate.ts` and `editorSession.ts` stay under `500` lines via cohesive helper modules.
- **WASM payload and cache-busting:** Rebuilt `web/public/jiwa-core.wasm` stays under `2.5 MB` gzipped and retains Vite's build-time `?v=<sha256>` cache-busting query parameter.
- **Frozen governance and corpus assets:** Zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

`jiwa` runs wholly locally inside desktop browsers and as a native Go CLI binary, supporting multi-note chords and four voices per staff with zero backend servers or external network requests.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Arranger / Pianist ("Budi")** | Primary User | Imports `.mxl` scores, enters same-staff chords, edits four voices, auditions audio |
| **CLI / Agentic Maintainer ("Nadia")** | Secondary User | Runs `jiwa-cli` 16/16 corpus round-trips, parity tests, ontology and oracle gates |
| **Score Files & 16-Score Corpus** | Local Storage | Reads/writes `.mxl`, `.musicxml`, `.jiwa.json` v1/v2, and `#s=1.` rehearsal links |
| **Desktop Browser & Web Audio** | Host Platform | Runs Go WASM and Verovio WASM, renders SVG DOM, plays polyphonic audio |
| **GitHub Pages Static Host** | Distribution | Serves Vite-hashed assets and `?v=<sha256>` cache-busted `jiwa-core.wasm` |
| **Remote Backend / External CDN** | Excluded | Strictly blocked; zero file uploads and zero external CDN requests |

---

## 3. C4 Level 2 — Containers & Bounded Domains

The epic partitions cleanly into **four strictly bounded domains** (`domains: [score-core, musicxml-playback, engraver-mei, web-editor-chords]`) with **zero overlapping write paths** across three ordered waves.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Multi-note chords and four voices per staff extend the canonical AST, stateless codecs, MEI serializer, and existing single-step command dispatch without introducing any new cross-domain multi-stage lifecycle; `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix & Wave Sequencing

| Domain (Wave) | Exclusive Write Paths | Upstream Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`score-core` (Wave 1)** | `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**` | Go 1.27 stdlib; read-only `pkg/core/measure` | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `web/**`, `docs/ontology.cue` |
| **`engraver-mei` (Wave 1)** | `web/src/contracts/score.ts`, `engraver.ts`, `index.ts`, `web/src/engraver/**` | Vendored Verovio 4.5.1 WASM; frozen Go JSON schema | `web/src/contracts/playback.ts`, `commands.ts`, `web/src/playback/**`, `web/src/editor/**` |
| **`musicxml-playback` (Wave 2)** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**` | Wave 1 `score-core` (`KindChord`, 4-voice cap, `Span.TiePitch`) | `pkg/core/score/**`, `pkg/core/note/**`, `web/**`, `testdata/corpus/**` |
| **`web-editor-chords` (Wave 3)** | `contracts/commands.ts`, `playback.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `playback/**`, `editor/**`, `e2e/**` | Wave 1 `engraver-mei` and Wave 2 `musicxml-playback` | `pkg/core/**`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts` |

### Why Split Contract Ownership Unlocks Parallel Wave 1 Without Type Breaks

1. **Zero compile hazard in Wave 1:** An empirical audit of `web/src/` confirmed `web/src/engraver/**` only imports `score.ts`, `engraver.ts`, and `rational.ts`. No existing file in `editor/`, `playback/`, or `core-client/` reads `.pitch` without guarding `kind === "note"`, nor assigns `span.voiceSlot` or `hit.layerN` into narrowed `0 | 1` variables. Therefore `engraver-mei` can land in parallel with `score-core` with `npm run typecheck` staying 100% green.
2. **Atomic playback widening in Wave 3:** `web/src/playback/core/policies.ts` copies `TimedEvent.voiceSlot` into `ActiveVoice.voiceSlot`, which is currently narrowed to `0 | 1` in `web/src/playback/ports.ts` and `hotSwap.ts`. Assigning `web/src/contracts/playback.ts` and `commands.ts` exclusively to `web-editor-chords` ensures the contract widening and all playback/editor consumers update together in one atomic PR.
3. **Single WASM binary build:** Rebuilding `web/public/jiwa-core.wasm` strictly in Wave 3 compiles both Wave 1 (`score-core`) and Wave 2 (`musicxml-playback`) into one verified binary tested end-to-end against `jiwa-cli` parity and Playwright E2E.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Empirically Compliant)

`docs/ontology.cue` is frozen by the goal charter (`AC-5`) and already governs every Go and TypeScript domain touched by this epic. Empirically verified `bizwf ontology check` passes without editing `docs/ontology.cue`.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Go Domains** | Unchanged | Existing 8-domain DAG (`note`, `score`, `lint`, `dsl`, `musicxml`, `playback`) requires zero new edges |
| **TS Domains** | Unchanged | `web_engraver`, `web_playback`, `web_core_client`, `web_editor` import `web_contracts` only |
| **Entities** | Unchanged | `Event`, `Span`, `MusicXMLCodec`, `Plan`, `VerovioEngraver`, `EditorSession` own all changes |
| **Invariants** | Unchanged | All six `INV-RATIONAL-BEATS-*` and five `INV-*-PURE` rules remain 100% enforced |
| **Actions** | Unchanged | Four new `*Chord*Command` structs live in `pkg/core/score` under existing `Command` contract |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Deep modules over shallow wrappers:** Chord normalization, tie pitch resolution (`resolveTieMIDI`), and part-level MusicXML voice mapping live as cohesive pure helpers hiding real complexity behind narrow interfaces.
- **Cognitive complexity and LOC budgets:** Extract `web/src/engraver/core/hitMapCoverageSpec.ts` from `validate.ts` (currently 465 lines) and `web/src/editor/domain/chordVoicePolicy.ts` from `editorSession.ts` (currently 466 lines) so every core/domain file stays well under `500` lines with flat guard clauses (`nesting <= 3`, `fn <= 50 LOC`).
- **Consumer-owned ISP ports:** `web/src/editor/domain/ports.ts` remains unchanged (`15` interfaces, `<= 4` methods each), and `pkg/core/**` interfaces remain `<= 4` methods (`TestStaticCorePurity`).
- **Parse-don't-validate at boundaries:** `Event.Validate()`, `Span.Validate()`, `EngraverInputSpec`, and `validatePlaybackPlanDTO` reject invalid chords, out-of-range voice slots, or ambiguous ties immediately at domain boundaries.

---

## 5. Frozen Cross-Domain Contracts & Schemas

### 5.1 Contract A — Canonical `KindChord`, 4-Voice Cap, Partial Ties & `*Chord*Command` (`score-core`)

#### Canonical Event & Span JSON Schema (`pkg/core/note/event.go`, `pkg/core/score/span.go`)

```go
// pkg/core/note/event.go
const (
    KindNote  EventKind = "note"
    KindChord EventKind = "chord"
    KindRest  EventKind = "rest"
)

type Event struct {
    EventID  string           `json:"eventId"`
    Kind     EventKind        `json:"kind"`
    Duration measure.Fraction `json:"duration"`
    Pitch    *Pitch           `json:"pitch,omitempty"`
    Pitches  []Pitch          `json:"pitches,omitempty"`
    Lyrics   []Lyric          `json:"lyrics,omitempty"`
}

// pkg/core/score/part.go & span.go
const MaxVoicesPerStaff = 4 // valid voiceSlot: 0..3

type Span struct {
    SpanID       NodeID           `json:"spanId"`
    Kind         SpanKind         `json:"kind"`
    StaffID      NodeID           `json:"staffId"`
    VoiceSlot    int              `json:"voiceSlot"`
    StartEventID NodeID           `json:"startEventId"`
    EndEventID   NodeID           `json:"endEventId,omitempty"`
    TiePitch     *note.Pitch      `json:"tiePitch,omitempty"`
    Level        DynamicLevel     `json:"level,omitempty"`
    Direction    HairpinDirection `json:"direction,omitempty"`
}
```

#### Core Semantic Invariants
- **Disjoint event kinds:** `KindRest` requires `Pitch == nil`, `len(Pitches) == 0`, and `len(Lyrics) == 0`; `KindNote` requires `Pitch != nil` and `len(Pitches) == 0`; `KindChord` requires `Pitch == nil`, `len(Pitches) >= 2`, and strictly ascending sounding MIDI (`Pitches[i-1].MIDI() < Pitches[i].MIDI()`).
- **Pure `note.Event` helpers:** Expose `Pitch.Compare`, `NormalizeChordPitches`, `NewChord`, `IsChord`, `IsPitched`, `AllPitches`, `ContainsMIDI`, `TopPitch`, `BottomPitch`, `WithPitches`, `AddPitch`, `RemovePitch`, and deep `Clone` (copying `Pitches`). Removing a pitch from a two-note chord converts back to `KindNote` while preserving `EventID`, `Duration`, and `Lyrics`.
- **Partial chord ties (`resolveTieMIDI`):** Reject non-nil `TiePitch` on `slur`, `dynamic`, and `hairpin` with `ErrInvalidSpan`. When `TiePitch != nil`, both endpoints must satisfy `IsPitched()` and contain `TiePitch.MIDI()`. When `TiePitch == nil`, allow `KindNote -> KindNote` (matching MIDI) and `KindNote <-> KindChord` (chord contains note MIDI), but reject `KindChord -> KindChord` with `ErrInvalidSpan`.
- **Per-MIDI branching and two-pass lyrics rule:** Key tie branching checks (`tieOut`, `tieIn`) by `{eventID, midi}` across `score`, `lint`, `musicxml`, and `playback`. Allow lyrics on partially-tied chords and reject or strip lyrics only when every pitch in `AllPitches()` has an incoming tie (evaluating incoming ties in pass 1 before stripping in pass 2, recording modified measures in `Patch.Touched`). Expose `Score.TiedIncomingMIDIs()` alongside `Score.TiedContinuationIDs()` (returning fully-tied `EventID`s only).
- **Deep span copying:** Update `Span.Clone()`, add value-based `Span.Equal(other Span)`, and update `Score.Clone()`, `cloneSpans()`, `spansEqual()`, and `Span.MarshalJSON()` (omitting `tiePitch` when `nil` for 100% v2.0 single-note byte compatibility).

#### Typed `*Chord*Command` Family & 4-Voice Commands (`pkg/core/score/command_chord.go`, `apply_chord.go`, `apply_structure.go`)

| Command (`type`) | Key Payload Fields | Core Mutation & Undo Contract |
| :--- | :--- | :--- |
| **`AddChordToneCommand`** (`"AddChordTone"`) | `measureId`, `voiceId`, `eventId`, `pitch` | Upgrades `KindNote -> KindChord` or inserts sorted pitch; exact duplicate is no-op; same-MIDI different spelling returns `ErrInvalidTarget`; materializes legacy `TiePitch` on upgrade |
| **`RemoveChordToneCommand`** (`"RemoveChordTone"`) | `measureId`, `voiceId`, `eventId`, `pitch` | Removes exact pitch; downgrades 2-note chord to `KindNote` preserving `EventID`/`Duration`/`Lyrics`; prunes removed-pitch ties via `reconcileSpans()` |
| **`SetChordPitchesCommand`** (`"SetChordPitches"`) | `measureId`, `voiceId`, `eventId`, `pitches[]` | Replaces pitches (`len >= 1`, unique valid MIDI), normalizes ascending, preserves `EventID`/`Duration`/`Lyrics`, materializes legacy `TiePitch` on upgrade |
| **`PutChordCommand`** (`"PutChord"`) | `partId?`, `staffId?`, `measureId`, `voiceId`, `offset`, `duration`, `pitches[]`, `autoTie?` | Inserts `KindChord` (`len >= 2`); with `autoTie: true`, splits across barlines, provisions voices `0..vIdx`, and emits per-pitch `SpanTie{TiePitch}` spans |
| **`RemoveVoiceCommand`** (`"RemoveVoice"`) | `staffId`, `measureId`, `voiceId` | Rejects voice `0` (`ErrInvalidTarget`); removes voice `1..3`; decrements `VoiceSlot` on same-measure shifted spans (`v > vIdx`); prunes broken cross-bar spans; sets `Patch.SpansChanged = true` |

- **Downstream pure-Go alignment:** Update `note/voice.go`, `score/apply_event.go` (provision voices `0..vIdx` in `applyPutEventAutoTie`; reject transpose clamping collisions on chords), `score/apply_helpers.go` (`measureEqual` compares `Pitches`), `score/jw1.go` (`c:<p1>,<p2>:dur[:lyrics]` and optional 7th tab `<tiePitch>` on `S\ttie`), `score/apply_voicing.go` (skip `KindChord`), `dsl/lyric.go` (`IsPitched()`), and `lint/lint.go` (check `AllPitches()` tessitura, `TopPitch()`/`BottomPitch()` voice-leading, and `(eventID, midi)` ties).

---

### 5.2 Contract B — MusicXML Interop & Polyphonic Playback (`musicxml-playback`)

#### MusicXML Import & Export Rules (`pkg/core/musicxml/`)
1. **String `<voice>` and part-level per-staff mapping (`import.go`, `import_types.go`):** Change `xmlNote.Voice` from `int` to trimmed `string` (defaulting empty to `"1"`). Pre-scan all measures in each part to collect distinct non-grace `(sIdx, voiceStr)` pairs per staff, sort naturally (integer ascending, else lexicographic), and assign stable local slots `0..3` per staff (mapping `"5","6" -> 0,1` on staff 2). Emit dense `m.Voices[0..maxActiveSlot]` in `finalizeImportedMeasure` so `vIdx == vSlot` holds across barlines.
2. **Clean `<chord/>` grouping (`import_measure.go`):** Check `xn.Grace != nil` first and return without modifying cursor or primary note pointer. Resolve `vSlot` before merging; if `vSlot < 0`, emit `WarnExtraVoiceDropped` and advance cursor only when `xn.Chord == nil`. Otherwise merge `<chord/>` onto the immediately preceding primary pitched `pendingNote` in the same `(sIdx, vSlot)`, keeping primary duration, merging slurs and unique-verse lyrics, sorting/deduplicating ascending by MIDI, and ignoring orphan `<chord/>` tokens after rests or bar starts.
3. **Partial chord ties and lossless export (`import.go`, `reconcile.go`, `export.go`):** Key `openTies` by `{staffIdx, voiceSlot, midi}` on import and `tieStartSet`/`tieStopSet` by `{eventID, midi}` on export (iterating chord ties in ascending MIDI order for deterministic `SpanID` minting). Change export voice numbering from `sIdx*2 + vIdx + 1` to `voiceNum := sIdx*4 + vIdx + 1`. Emit `<chord/>` before `<pitch>` on chord tones `i > 0`, per-tone `<tie>`/`<tied>`, `<slur>`/`<lyric>` on `i == 0` only, and `<staff>%d</staff>` inside `<direction>` whenever `len(p.Staves) > 1`.

#### Polyphonic Playback Compilation (`pkg/core/playback/playback.go`)
- **Per-pitch emission and deterministic order:** Emit one `TimedEvent` per non-tied pitch in `ev.AllPitches()`, sorted strictly by `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)`.
- **Per-pitch tie coalescing:** Resolve tie chains keyed by `(eventID, midi)` so tied chord pitches extend their duration, `TiedEventIDs`, and hairpin `EndVelocity` independently of untied sibling tones.
- **One-to-one `PlayheadSpan` and shared chord humanization:** Emit strictly one `PlayheadSpan` per AST `EventID` (`TiedFromID == ""` on partially-tied chords; head `EventID` only when all pitches are incoming-tied). Compute FNV-64a humanization once per AST chord event when `Humanize: true` so sibling chord tones share an identical onset offset (`0` when `Humanize: false`).

---

### 5.3 Contract C — TypeScript Score/Engraver Contracts & Verovio MEI `<chord>` (`engraver-mei`)

#### Widened Score & Engraver Contracts (`web/src/contracts/score.ts`, `engraver.ts`, `index.ts`)

```ts
// web/src/contracts/score.ts
export type VoiceSlot = 0 | 1 | 2 | 3;

export interface ChordEventDTO {
  readonly eventId: string;
  readonly kind: "chord";
  readonly duration: Fraction;
  readonly pitches: readonly Pitch[]; // len >= 2, strictly ascending MIDI
  readonly lyrics?: readonly LyricDTO[];
}

export type EventDTO = NoteEventDTO | ChordEventDTO | RestEventDTO;

export interface TieSpanDTO {
  readonly spanId: string;
  readonly kind: "tie";
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly startEventId: string;
  readonly endEventId: string;
  readonly tiePitch?: Pitch;
}
// SpanDTO updates tie/slur voiceSlot to VoiceSlot (0 | 1 | 2 | 3)

// web/src/contracts/engraver.ts
export type LayerN = 1 | 2 | 3 | 4;
// EventHitBox.layerN widens from 1 | 2 to LayerN
```

#### Verovio 4.5.1 MEI Serialization & 1:1 Hit-Map Contract (`web/src/engraver/`)
- **Validator & 500-LOC split:** Extract `HitMapCoverageSpec` from `validate.ts` into `web/src/engraver/core/hitMapCoverageSpec.ts` (re-exported from `validate.ts`), lift voice cap to `4`, and validate `ChordEventDTO` (`pitches.length >= 2`, strictly ascending MIDI).
- **MEI 5.0 `<chord>` and child-note `<tie>` anchors (`meiSerializer.ts`, `spanIndex.ts`):** Serialize `KindChord` as `<chord xml:id="${ev.eventId}" dur="..." [dots="..."] [stem.dir="..."]>` with deterministic child `<note xml:id="${ev.eventId}__p${idx}" pname="..." oct="..." [accid="..."] [accid.ges="..."]/>` elements and direct child `<verse>/<syl>` elements. Resolve `<tie>` endpoints in `SpanIndex` to child note IDs (`#${evId}__p${idx}` for chord endpoints, `#${evId}` for note endpoints) because Verovio 4.5.1 renders empty `<g class="tie"/>` paths when `<tie>` targets `<chord>` directly.
- **Per-tone accidentals, beaming & 4-layer stems (`accidentals.ts`, `beaming.ts`, `meiSerializer.ts`):** Resolve `BarAccidentalState` per chord tone in chronological `(onset, layerIdx, seqIdx)` order with `step:octave` isolation; widen beaming to `NoteEventDTO | ChordEventDTO`; set `stem.dir` on multi-voice staves to `layerN % 2 === 1 ? "up" : "down"`.
- **One-to-one `EventHitBox` bijection (`svgDomGeometryExtractor.ts`, `hitMapNormalizer.ts`):** Query `[id].chord, [id].note, [id].rest, [id].mRest` and exclude nested child chord notes via `!(el.classList.contains("note") && el.closest("g.chord") !== null)`. Compute chord `anchorX` and `noteheadCenterY` from the min/max notehead bounds via the page CTM cache, generalize `layerN` to `1 | 2 | 3 | 4`, and keep all child `<g class="note">` DOM nodes intact.

---

### 5.4 Contract D — WASM Bridge, Web Playback & Collision-Free Editor UX (`web-editor-chords`)

#### Widened Commands & Playback Contracts (`web/src/contracts/commands.ts`, `playback.ts`)
- Add `AddChordTone`, `RemoveChordTone`, `SetChordPitches`, and `PutChord` variants to `Command` (mirroring Section 5.1 exact JSON keys), widen `AppendMeasureAndPutEvent.voiceSlot` and `AddSpanPayload.voiceSlot` to `VoiceSlot`, and add optional `tiePitch?: Pitch` to `AddSpanPayload` (`kind: "tie"`).
- Widen `TimedEvent.voiceSlot` to `VoiceSlot` in `web/src/contracts/playback.ts`, and lift `voiceSlot` checks from `0 | 1` to `0 | 1 | 2 | 3` in `web/src/playback/core/planValidation.ts`, `web/src/playback/ports.ts`, and `web/src/playback/core/hotSwap.ts` (preserving unchanged sustaining chord tones during live hot-swap edits).

#### WASM Rebuild & Parity (`cmd/jiwa-wasm/`, `web/public/jiwa-core.wasm`, `web/src/core-client/`)
- Rebuild `web/public/jiwa-core.wasm` via `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`, verify `gzip -9 < 2,621,440 B` and updated `?v=<sha256>` cache-busting, and extend `gate2Parity.test.ts` with `*Chord*Command`/4-voice replays plus `joplin-maple-leaf-rag.mxl` and `weber-concertino-clarinet.mxl`.

#### Collision-Free Same-Staff Chord & 4-Voice UX (`web/src/editor/`)

| Input / Surface | Mode / Scope | Dispatched Behavior & Guardrails |
| :--- | :--- | :--- |
| **`Q`** | Arrange | Toggles same-staff `chordInputMode`; `A–G` on rest inserts root (caret stays anchored); subsequent `A–G` dispatches `AddChordTone` + `auditionChord`; `Q`/`Esc`/`ArrowRight` exits |
| **`Shift+Digit2..8`** | Arrange | Matched via `ev.code` `/^Digit([2-8])$/` (keyboard-layout safe); stacks diatonic 2nd..octave above top pitch via `AddChordTone` |
| **`Shift+Backspace` or `Shift+Delete`** | Arrange (no Cmd/Ctrl) | Pops top chord pitch via `RemoveChordTone` (downgrading 2-note chord to `KindNote`) |
| **`V` / `Shift+V`** | Arrange / Navigate | `V` cycles `(voiceSlot + 1) % voices.length` across `V1..VN`; `Shift+V` dispatches `AddVoice` (up to 4) and moves caret to new voice |
| **`Cmd+K` Palette & Micro-HUD** | Global / `role="status"` | Adds `Remove Active Voice (V2–V4)`, `Switch to Voice 1..4`, chord toggle/stack/pop actions; HUD displays `V2/4`, `Chord Entry (Q)`, `Select (chord · N)` |

- **Preserved Epic 2 invariants:** `A–G` single-note entry, `X` cross-staff SATB `ChordStackSession`, global `Alt+*` ban, Arrange `Shift+A..G` ban, `36px` header (`<= 6` controls), and `web/src/editor/domain/ports.ts` (`15` interfaces, `<= 4` methods) remain untouched.
- **500-LOC domain split:** Extract pure `web/src/editor/domain/chordVoicePolicy.ts` (~140 LOC) so `editorSession.ts` stays strictly under `500` lines; update `cursor.ts`, `selection2d.ts`, `shadowRhythm.ts`, `editorSession.ts`, and `shortcutModalView.ts` to support `ev.kind === "chord"` and `voiceSlot: 0..3`.

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Artifact or Metric | Baseline / Target | Hard Ceiling | QA Fixture Link |
| :--- | :---: | :---: | :---: |
| `gzip -9 web/public/jiwa-core.wasm` | `~1.82–1.90 MiB` (`1.73 MiB` base) | `< 2.5 MB` (`2,621,440 B`) | `F-11C`, `AC-11` |
| Corpus 16/16 chord & voice warnings | `0` warnings, `100%` retention | `0` `NormalizeGaps`, `>= 98%` tones | `F-06A`, `AC-6` |
| Verovio 4.5.1 `<chord>` + 4-layer render | `0` log warnings, 1:1 hit-map | `0` warnings, `< 4,000 ms` `.mxl` load | `F-09N2`, `F-10A`, `AC-9`–`AC-10` |
| Core file LOC ratchets | `< 420` LOC (`validate.ts`, `editorSession.ts`) | `<= 500` LOC per file | `F-09N1`, `F-12N2`, `AC-9`, `AC-12` |
| CLI vs. WASM determinism | Byte-identical JSON/XML/playback | `0` diffs across CLI and WASM | `F-11C`, `AC-11` |

### Gate Mapping to `03c-test-fixtures.md`

1. **Wave 1 Gate (`score-core` & `engraver-mei` — `F-01*`–`F-05*`, `F-09*`–`F-10*`):** `go test -race -count=1 ./pkg/core/...`, `TestStaticCorePurity`, `bizwf ontology check`, and `cd web && npm run typecheck && npm test -- --run src/engraver/` prove `KindChord`, 4-voice cap, partial chord ties, `RemoveVoice` slot remapping, MEI `<chord>` + child-note `<tie>`, 1:1 `EventHitBox` bijection, and 0 Verovio warnings.
2. **Wave 2 Gate (`musicxml-playback` — `F-06*`–`F-08*`):** `go test -race -count=1 ./pkg/core/musicxml/... ./pkg/core/playback/... ./cmd/jiwa-cli/...` proves 16/16 corpus round-trips (`0` `NormalizeGaps`, `0` `WarnChordTruncated`, `0` `WarnExtraVoiceDropped`, `>= 98%` tone retention) and `max_simul_staff >= 3` on Joplin, Mozart K.155, and Schumann Dichterliebe.
3. **Wave 3 & Release Gate (`web-editor-chords` — `F-11*`–`F-14*`):** `gzip -9 jiwa-core.wasm < 2.5 MB`, `gate2Parity.test.ts`, `npm run typecheck && npm test && npm run build`, Playwright `e2e/ac22-chords-and-multivoice.spec.ts`, and live GitHub Pages `./scripts/goal-verify.sh` + `./scripts/goal-corpus-oracle.sh` pass with zero console, page, or HTTP `>= 400` errors.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `chords-and-multi-voice` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero external Go dependencies (`INV-*-PURE`); vendored `verovio@4.5.1`; pinned `go.mod` and `web/package-lock.json` |
| **Config & Backing Services (III, IV)** | Zero server endpoints, secrets, or databases; verification URL overrides cleanly via `JIWA_PAGES_URL` |
| **Build/Release & Statelessness (V, VI)** | Immutable Vite static bundle with SHA-256 `?v=<sha256>` WASM cache-busting; pure stateless codecs, playback compiler, and MEI serializer |
| **Dev/Prod Parity (X)** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile identical `pkg/core/**` source, verified byte-identical by `gate2Parity.test.ts` |
| **Diagnostics & Agentic Tools (XI, 12-Factor Agent)** | Pure Go emits zero stdout; deterministic `eventId`/`voiceId`/`spanId` and structured `DomainError`/`Warning` JSON cross explicit typed ports |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Stdlib-only, exact `Fraction` beats (zero floats outside `playback`), zero DOM/network/OS I/O, dual CLI/WASM build |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; all chord and 4-voice edits dispatch typed `*Chord*Command` / `*Voice*Command` structs to `pkg/core` |
| **1.3 Delegated Engraving & Cache-Busting** | **PASS** | Verovio 4.5.1 behind `EngraverPort`; notation-agnostic `KindChord` AST; zero *notasi angka* UI footprint; `?v=<sha256>` WASM hash |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/chords-and-multi-voice/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race`, 100% `eventId -> BBox` bijection, TS typecheck/Vitest, and real Playwright E2E asserting rendered SVG `g.chord`/`g.note` |

**Determination:** Zero repository architecture standards require modification; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Briefs for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes across **four strictly bounded domains** in three waves:

1. **`domains/score-core/` (Wave 1 — `pkg/core/{note,score,lint,dsl}/**`):**
   - Implement disjoint `note.KindChord` (`pitches[]` strictly ascending MIDI), pure chord helpers, `MaxVoicesPerStaff = 4`, optional `Span.TiePitch` with `resolveTieMIDI` and two-pass partially-tied lyrics rule, `Span.Clone()`/`Equal()`, and `TiedIncomingMIDIs()`.
   - Implement `command_chord.go`/`apply_chord.go` (`AddChordTone`, `RemoveChordTone`, `SetChordPitches`, `PutChord`), arbitrary `RemoveVoiceCommand` (`1..3`) with shifted-voice `VoiceSlot` remapping and `Patch.SpansChanged`, `applyPutEventAutoTie` voice provisioning, `jw1` chord/tie encoding, and chord-safe `lint`/`dsl`.
   - Deliver Go unit, Undo/Redo, and purity tests (`F-01*`–`F-05*`, mutants `M-01`–`M-11`).
2. **`domains/engraver-mei/` (Wave 1 — `web/src/contracts/{score,engraver,index}.ts`, `web/src/engraver/**`):**
   - Add `ChordEventDTO`, `VoiceSlot` (`0..3`), `TieSpanDTO.tiePitch`, and `LayerN` (`1..4`) in `score.ts`/`engraver.ts`/`index.ts`.
   - Extract `hitMapCoverageSpec.ts` from `validate.ts` (`< 500` LOC), lift voice cap to `4`, serialize MEI `<chord xml:id>` with child `<note xml:id="...__pN"/>`, child-note `<tie>` anchors, per-tone accidentals, beamed chords, and 4 `<layer>` stems.
   - Update `SvgDomGeometryExtractor` to index `[id].chord` (excluding nested `g.chord g.note`) with notehead-centered geometry and `layerN: 1..4`; verify 0 Verovio warnings and 1:1 `HitMapCoverageSpec` (`F-09*`–`F-10*`, mutants `M-18`–`M-19`).
3. **`domains/musicxml-playback/` (Wave 2 — `pkg/core/{musicxml,playback}/**`, `cmd/jiwa-cli/**`):**
   - Switch `xmlNote.Voice` to `string` (empty -> `"1"`), implement part-level per-staff voice mapping (`0..3`), grace-first `<chord/>` grouping, MIDI-keyed partial chord ties, `sIdx*4 + vIdx + 1` export, and multi-staff `<staff>` on `<direction>`.
   - Upgrade `playback.Compile` to emit ascending-MIDI `TimedEvent`s per non-tied chord pitch with per-pitch tie/hairpin coalescing, shared chord humanization, and 1:1 `PlayheadSpan`.
   - Deliver 16/16 corpus round-trip and synthetic chord/4-voice/playback tests (`F-06*`–`F-08*`, mutants `M-12`–`M-17`).
4. **`domains/web-editor-chords/` (Wave 3 — `contracts/{commands,playback}.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `playback/**`, `editor/**`, `e2e/**`):**
   - Widen `commands.ts` (`*Chord*Command`, `VoiceSlot`, `tiePitch`) and `playback.ts` (`TimedEvent.voiceSlot: VoiceSlot`), and lift `0..3` checks in `planValidation.ts`, `ports.ts`, and `hotSwap.ts`.
   - Rebuild `web/public/jiwa-core.wasm` (`< 2.5 MB` gz, `?v=<sha256>`), extend `gate2Parity.test.ts` with chord/4-voice and Joplin/Weber `.mxl` parity, extract `chordVoicePolicy.ts` (`< 500` LOC `editorSession.ts`, `ports.ts` untouched), and wire `Q`, `Shift+2..8`, `Shift+Backspace`, `V`, `Shift+V`, and `Cmd+K` voice/chord actions.
   - Deliver Vitest suites, Playwright `web/e2e/ac22-chords-and-multivoice.spec.ts`, and full local + live GitHub Pages verification (`F-11*`–`F-14*`, mutant `M-20`).

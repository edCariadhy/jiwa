# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`qa-agent`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [score-core, musicxml-playback, engraver-mei, web-editor-expression]`  
> **Execution Waves:** `domain_waves: [score-core:1, engraver-mei:1, musicxml-playback:2, web-editor-expression:3]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today `jiwa` strips every articulation, fermata, and ornament during MusicXML import, which causes over four-fifths of all remaining benchmark warnings and blocks three real classical scores from passing. This architecture adds canonical expression fields, rest-fermata pinning, typed undoable commands, synchronized exact-rational playback, delegated Verovio MEI engraving, and collision-free keyboard editing across four isolated domains. All four domains ship cleanly in three ordered waves with zero changes to governance, ontology, or corpus files.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Wave 1: `score-core` and `engraver-mei`; Wave 2: `musicxml-playback`; Wave 3: `web-editor-expression` |
| **Ontology Delta** | Zero changes — `docs/ontology.cue` remains frozen and empirically compliant |
| **Canonical AST** | Deduplicated `Articulations`, optional `Fermata` (notes, chords, rests), and `Ornaments` |
| **MusicXML & Audio** | Zero warnings on 1,388 corpus tags, global `big.Rat` fermatas, diatonic ornaments |
| **Engraving & UX** | Child `<artic>`, measure-level `<fermata>` and ornaments in `meiSerializer.ts`, collision-free keys |
| **Amendment (`04b`)** | None required — full Option B, rational-beat, ISP, and cache-busting compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how arranger "Budi" imports and edits `weber-concertino-clarinet.mxl` (staccatos, accents, trills, turns, plus measure 37 rest fermatas in Clarinet and Piano) alongside Bach chorale cadences:

1. **Lossless parsing and rest-fermata pinning:** The pure Go importer decodes `<articulations>`, `<fermata>`, and `<ornaments>` with zero unsupported warnings, deduplicates repeated tags, and pins both fermata-bearing rests through gap normalization so neither rest fermata disappears.
2. **Synchronized playback compilation:** The playback engine constructs one global exact-rational fermata hold map so measure 37 stretches by 3/2 in wall-clock seconds across Clarinet and Piano simultaneously, realizes m26's trill with the active key signature's diatonic upper neighbor, and shortens staccato release gates by 1/2 without beat drift.
3. **Delegated Verovio engraving:** The MEI serializer emits child `<artic>` inside `<note>` or `<chord>` before lyrics, and emits measure-level `<fermata>`, `<trill>`, `<turn>`, and `<mordent>` control events after `</staff>` — including `<fermata>` targeting whole-bar `<mRest>` with zero Verovio warnings.
4. **One-to-one hit-map bijection:** Verovio renders `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent` outside the notehead/rest hit-test selector, keeping every AST event mapped 1:1 to a valid non-zero bounding box.
5. **Collision-free keyboard editing with atomic Undo:** Budi selects a note and presses `Shift+S` (staccato), `U` (accent), `H` (fermata), and `Shift+R` (trill), watches the Micro-HUD badges update immediately, and unwinds each edit byte-identically in one Undo step.

### Non-Negotiable Architectural Invariants

- **Strict Option B and pure Go core:** Packages under `pkg/core/**` stay 100% Go standard library with zero floating-point types outside allowlisted playback seconds fields, verified by `TestStaticCorePurity`.
- **Delegated engraving and oracle tag locality:** Western expression glyphs stay behind `EngraverPort` using vendored Verovio 4.5.1 WASM, and literal `<artic`, `<fermata`, and ornament XML tags stay directly inside `meiSerializer.ts` to satisfy the corpus oracle.
- **Disjoint TypeScript contracts and LOC ratchets:** `ports.ts` stays untouched (`15` interfaces, `<= 4` methods each), `validate.ts` stays strictly under `420` lines, and `meiSerializer.ts` and `editorSession.ts` stay at or under `500` lines.
- **WASM payload and cache-busting:** Rebuilt `jiwa-core.wasm` stays under `2.5 MB` gzip-9 and retains Vite's build-time `?v=<sha256>` cache-busting query parameter.
- **Frozen governance and corpus assets:** Zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

`jiwa` runs wholly locally inside desktop browsers and as a native Go CLI binary, supporting expressive articulations, fermatas, and ornaments with zero backend servers or external CDN requests.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Arranger / Conductor ("Budi")** | Primary User | Imports `.mxl` scores, toggles expressions via keyboard or `Cmd+K`, auditions audio |
| **CLI / Agentic Maintainer ("Nadia")** | Secondary User | Runs `jiwa-cli` 16/16 corpus round-trips, parity checks, purity and oracle gates |
| **Score Files & 16-Score Corpus** | Local Storage | Reads and writes `.mxl`, `.musicxml`, `.jiwa.json` v1/v2, and `#s=1.` links |
| **Desktop Browser & Web Audio** | Host Platform | Runs Go WASM and Verovio WASM, renders SVG DOM, plays audio locally |
| **GitHub Pages Static Host** | Distribution | Serves Vite-hashed bundles and `?v=<sha256>` cache-busted `jiwa-core.wasm` |
| **Remote Backend / External CDN** | Excluded | Strictly blocked; zero file uploads and zero external network requests |

---

## 3. C4 Level 2 — Containers & Bounded Domains

The epic partitions into **four strictly bounded domains** (`domains: [score-core, musicxml-playback, engraver-mei, web-editor-expression]`) across **three ordered waves** (`domain_waves: [score-core:1, engraver-mei:1, musicxml-playback:2, web-editor-expression:3]`) with zero overlapping write paths.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Articulations, fermatas, and ornaments are stateless event attributes and atomic toggle/set commands dispatched through the existing `EditorSession` pipeline without introducing a cross-domain multi-stage lifecycle; `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix & Wave Sequencing

| Domain (Wave) | Exclusive Write Paths | Upstream Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`score-core` (Wave 1)** | `pkg/core/note/**`, `pkg/core/score/**` | Go 1.27 stdlib; read-only `pkg/core/measure` | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `web/**`, `docs/ontology.cue` |
| **`engraver-mei` (Wave 1)** | `web/src/contracts/score.ts`, `index.ts`, `web/src/engraver/**` | Vendored Verovio 4.5.1 WASM; frozen Go JSON schema | `web/src/contracts/commands.ts`, `web/src/playback/**`, `web/src/editor/**` |
| **`musicxml-playback` (Wave 2)** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**` | Wave 1 `score-core` (expression fields and helpers) | `pkg/core/note/**`, `pkg/core/score/**`, `web/**`, `testdata/corpus/**` |
| **`web-editor-expression` (Wave 3)** | `contracts/commands.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `playback/**`, `editor/**`, `e2e/**` | Wave 1 `engraver-mei` and Wave 2 `musicxml-playback` | `pkg/core/**`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts` |

### Why Wave Ordering Eliminates Merge & Compile Hazards

1. **Zero compile break in parallel Wave 1:** Adding optional `articulations?`, `fermata?`, and `ornaments?` fields in `score.ts` (and re-exporting their types from `index.ts`) leaves every existing consumer in `editor/`, `playback/`, and `core-client/` 100% type-safe. Both Wave 1 domains merge independently without touching any shared file.
2. **Clean Wave 2 dependency boundary:** `musicxml-playback` compiles directly against Wave 1's merged `note.Event` expression types and helpers (`NormalizeArticulations`, `NormalizeOrnaments`, `EqualExpressions`) and verifies all 16 corpus scores via native `jiwa-cli`.
3. **Single WASM build and zero contract overlap in Wave 3:** Because `Command` is already re-exported from `web/src/contracts/index.ts`, `web-editor-expression` edits only `commands.ts` without touching `index.ts`. Rebuilding `jiwa-core.wasm` strictly in Wave 3 compiles both Wave 1 and Wave 2 Go packages into one binary verified by parity tests and Playwright E2E.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Empirically Compliant)

`docs/ontology.cue` is frozen by the goal charter (`AC-4`) and already models every Go and TypeScript domain touched by Slice 3. Verified `bizwf ontology check` passes (`135` files, `0` diagnostics) with zero edits to `docs/ontology.cue`.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Go Domains** | Unchanged | Existing 8-domain DAG (`note`, `score`, `musicxml`, `playback`) adds zero new edges |
| **TS Domains** | Unchanged | `web_engraver`, `web_playback`, `web_core_client`, `web_editor` import `web_contracts` only |
| **Entities** | Unchanged | `Event`, `MusicXMLCodec`, `Plan`, `VerovioEngraver`, `EditorSession` own all edits |
| **Invariants** | Unchanged | All six `INV-RATIONAL-BEATS-*` and five `INV-*-PURE` rules stay 100% enforced |
| **Actions** | Unchanged | Three new expression commands live in `pkg/core/score` under existing `Command` contract |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Deep modules over shallow wrappers:** Expression normalization, global `big.Rat` fermata timing, diatonic ornament subdivision, and editor target resolution live as cohesive pure helpers hiding real complexity behind narrow interfaces.
- **Cognitive complexity and LOC budgets:** Keep `validate.ts < 420` lines (currently `344` LOC), `meiSerializer.ts <= 500` lines (currently `359` LOC), and extract `web/src/editor/domain/expressionPolicy.ts` from `editorSession.ts` (currently `492` LOC) with flat guard clauses (`nesting <= 3`, `fn <= 50 LOC`).
- **Strict float allowlist in `playback`:** `TestStaticCorePurity` forbids `float64` fields on any Go struct outside the four allowlisted playback DTOs (`Plan`, `TimedEvent`, `PlayheadSpan`, `MeasureSpan`). Internal fermata timeline structs MUST use exact `measure.Fraction` and `*big.Rat` fields only.
- **Consumer-owned ISP ports and boundary validation:** `web/src/editor/domain/ports.ts` remains untouched (`15` interfaces, `<= 4` methods each), while `Event.Validate()`, `EngraverInputSpec`, and `validatePlaybackPlanDTO` reject malformed expressions at domain boundaries.

---

## 5. Frozen Cross-Domain Contracts & Schemas

### 5.1 Contract A — Canonical Expression AST, Rest Pinning & Commands (`score-core`)

#### Canonical Event Expression Schema (`pkg/core/note/event.go`, `pkg/core/note/expression.go`)

```go
type ArticulationKind string
const (
    ArticStaccato ArticulationKind = "staccato"
    ArticAccent   ArticulationKind = "accent"
    ArticMarcato  ArticulationKind = "marcato"
    ArticTenuto   ArticulationKind = "tenuto"
)

type FermataKind string
const (
    FermataNormal FermataKind = "normal"
    FermataAngled FermataKind = "angled"
    FermataSquare FermataKind = "square"
)

type OrnamentKind string
const (
    OrnamentTrill   OrnamentKind = "trill"
    OrnamentTurn    OrnamentKind = "turn"
    OrnamentMordent OrnamentKind = "mordent"
)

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
}
```

#### Core Semantic & Serialization Invariants
- **Canonical ordering and deduplication:** `Event.Validate()` validates every enum via `IsValid()`, rejects `Articulations` and `Ornaments` on `KindRest`, permits `Fermata` on `KindNote`, `KindChord`, and `KindRest`, and rejects unsorted or duplicate slices (`articulations` canonical order: `staccato < accent < marcato < tenuto`; `ornaments` canonical order: `trill < turn < mordent`).
- **Pure helpers and deep cloning:** Expose `NormalizeArticulations`, `NormalizeOrnaments`, `ToggleArticulation`, `WithFermata`, `ToggleOrnament`, and `EqualExpressions` on `note.Event`. Deep-copy `Articulations`, `Fermata`, and `Ornaments` inside `Event.Clone()` so pitch, chord, duration, and lyric edits preserve all expressions automatically.
- **Rest-fermata preservation across edits:** Update `collectSurvivingNotes` in `apply_event.go` to pin any event satisfying `(ev.IsPitched() || ev.Fermata != nil) && ev.EventID != skipID`. In `applySetTimeSignature` and `applySetPickupDuration`, filter pinned fermata rests to those whose end offset fits within the new measure capacity so shrinking a bar never causes an overflow error.
- **Diff patches and lossless `jw1` encoding:** Update `measureEqual` in `apply_helpers.go` to compare `EqualExpressions` so `BatchCommand` diff patches detect expression edits. Extend `jw1.go` with optional `E\t<evSeq>\t<articCSV>\t<fermata>\t<ornCSV>` records (omitted completely when an event has no expressions) so legacy `#s=1.` links remain byte-identical and lyrics never collide with expression delimiters.

#### Typed Expression Command Family (`pkg/core/score/command_expression.go`, `apply_expression.go`)

| Command (`type`) | Payload Fields | Validation & Undo Contract |
| :--- | :--- | :--- |
| **`ToggleArticulationCommand`** (`"ToggleArticulation"`) | `measureId`, `voiceId`, `eventId`, `articulation` | Pitched events only (`ErrInvalidTarget` on rest); toggles in canonical order; 1-step Undo via `replaceSingleEvent` |
| **`SetFermataCommand`** (`"SetFermata"`) | `measureId`, `voiceId`, `eventId`, `fermata` (`*FermataKind`) | Allowed on note, chord, or rest; `nil` clears; identical value is idempotent no-op; 1-step Undo |
| **`ToggleOrnamentCommand`** (`"ToggleOrnament"`) | `measureId`, `voiceId`, `eventId`, `ornament` | Pitched events only (`ErrInvalidTarget` on rest); toggles in canonical order; 1-step Undo via `replaceSingleEvent` |

Register all three commands in `commandDecoders` (`UnmarshalCommand`) and `Score.applyWithoutReconcile`. All three struct names match `pillar:editor-commands`'s `Articulation|Fermata|Ornament` regex.

---

### 5.2 Contract B — MusicXML Interop & Expressive Playback (`musicxml-playback`)

#### Lossless MusicXML Import & Export (`pkg/core/musicxml/`)
- **Typed `<notations>` decoding (`import_types.go`, `import_measure.go`):** Add `Articulations []xmlArticulations`, `Fermatas []xmlFermata`, and `Ornaments []xmlOrnaments` on `xmlNotations` ahead of `Other []xmlAnyItem` so Go's XML decoder consumes all 1,388 corpus expression tags with zero `WarnUnsupportedElement` warnings.
- **Exact tag mapping and deduplication:** Map `<staccato/>` and `<staccatissimo/>` to `staccato`, `<accent/>` to `accent`, `<strong-accent/>` to `marcato`, `<tenuto/>` to `tenuto`, and `<detached-legato/>` to `staccato` plus `tenuto`. Map `<fermata>` text `"angled"` and `"square"` directly, defaulting empty or `"normal"` to `normal`. Map `<trill-mark/>` to `trill`, `<turn/>` variants to `turn`, and `<mordent/>` / `<inverted-mordent/>` to `mordent`. Safely ignore rare non-corpus sub-tags (`breath-mark`, `caesura`, `wavy-line`, `accidental-mark`) without emitting forbidden warnings.
- **Corpus traps resolved deterministically:** Run `NormalizeArticulations` and `NormalizeOrnaments` on import (deduplicating all 7 duplicate `<staccato/>` notes in `haydn-op74no1-mvt3` m1–4), defensively merge any secondary `<chord/>` expressions onto the primary chord event, and pin `(pn.ev.IsPitched() || pn.ev.Fermata != nil) && pn.offset.Cmp(cap) < 0` in `finalizeImportedMeasure` (preserving both rest fermatas in `weber-concertino-clarinet` m37).
- **Lossless export (`export.go`):** Emit `<notations><fermata type="upright"/>...</notations>` on rests with `ev.Fermata != nil` (including text body for `angled` and `square`). On notes and primary chord tones (`i == 0` only), emit `<articulations>`, `<fermata>`, and `<ornaments>` (`<strong-accent type="up"/>` for `marcato`, `<trill-mark/>`, `<turn/>`, `<mordent/>`).

#### Deterministic Expressive Playback (`pkg/core/playback/`)
- **Global exact-rational fermata timeline (`fermata.go` / `playback.go`):** Collect every event with `ev.Fermata != nil` across all parts, staves, and voices as beat interval `[onsetBeat, endBeat)` with exact rational factor: `normal = 3/2`, `angled = 5/4`, `square = 2/1`. Partition `[0, totalDurationBeat)` at all measure boundaries and fermata endpoints, scale each elementary segment's exact `*big.Rat` seconds by the **maximum** active fermata factor (preventing simultaneous SATB compounding), and build a prefix-summed `beatToSecRat` map using zero `float64` struct fields.
- **Gapless span synchronization:** Drive `MeasureSpan`, `PlayheadSpan`, `TimedEvent`, and `TotalDurationSec` exclusively from `beatToSecRat`, while keeping `TotalDurationBeat`, `MeasureSpan.DurationBeat`, and `PlayheadSpan.DurationBeat` strictly equal to written rational beats.
- **Tied-chain articulation shaping (`expression.go`):** Read attack articulations from the tie-chain head event (`accent` adds `+18` velocity; `marcato` adds `+26` velocity with `3/4` gate; `tenuto` adds `+6` velocity with `1/1` gate, clamped to `[1..127]`). Read release `staccato` from the tie-chain tail event (`1/2` gate, or `3/4` when paired with `tenuto`) so tied-release staccatos like `schumann-op41no1-mvt2` m56 shape the release cleanly.
- **Key-aware diatonic ornament subdivision:** Use the measure's active `KeySignature` and `Pitch.TransposeDiatonic(+1 / -1, key)` so neighbor pitches stay strictly diatonic. Prioritize `trill > turn > mordent` when multiple ornaments appear, ornament only the top pitch on chords (sustaining lower tones), realize tied-start ornaments across the coalesced chain duration, and keep strictly one `PlayheadSpan` per AST `EventID`:
  - **Trill:** Alternating `[main, upper]` slices with exact `step = min(1/32, dur/2)` (capped at 32 slices, remainder on final slice).
  - **Turn:** 4 equal exact rational slices of `dur/4` in order `[upper, main, lower, main]`.
  - **Mordent:** 3 exact rational slices `[main, lower, main]` with `slice = min(1/32, dur/8)` (falling back to `dur/3` on short notes) and remainder on the third slice.

---

### 5.3 Contract C — TypeScript Score Contracts & Verovio MEI Engraving (`engraver-mei`)

#### Expression Score DTOs (`web/src/contracts/score.ts`, `web/src/contracts/index.ts`)

```ts
export type ArticulationKind = "staccato" | "accent" | "marcato" | "tenuto";
export type FermataKind = "normal" | "angled" | "square";
export type OrnamentKind = "trill" | "turn" | "mordent";

// Optional fields added to existing event DTOs (100% backward compatible):
// NoteEventDTO & ChordEventDTO:
//   readonly articulations?: readonly ArticulationKind[];
//   readonly fermata?: FermataKind;
//   readonly ornaments?: readonly OrnamentKind[];
// RestEventDTO:
//   readonly fermata?: FermataKind;
```

#### Verovio 4.5.1 MEI 5.0 Serialization & Hit-Map Contract (`web/src/engraver/`)
- **Validator parity (`validate.ts < 420` LOC):** Mirror Go's canonical ordering, deduplication, and rest-expression checks (`articulations` and `ornaments` forbidden on rests; `fermata` allowed on all three event kinds) while keeping `validate.ts` strictly under `420` lines.
- **MEI 5.0 `<artic>` and control events (`meiSerializer.ts <= 500` LOC):**
  - Keep literal `<artic`, `<fermata`, `<trill`, `<turn`, and `<mordent` tags directly inside `meiSerializer.ts` so `pillar:articulations-fermata-ornaments` passes.
  - Map `staccato -> stacc`, `accent -> acc`, `marcato -> marc`, `tenuto -> ten` and emit `<artic artic="..."/>` inside `<note>` or `<chord>` after child `<note>`s and before `<verse>`.
  - Emit measure-level control events after `</staff>` using deterministic non-colliding IDs (`fm_${evId}`, `tr_${evId}`, `tu_${evId}`, `mo_${evId}`):
    - `<fermata xml:id="fm_${evId}" staff="${staffN}" startid="#${evId}" form="norm"[ shape="angular|square"] place="above"/>` (verified on `<note>`, `<chord>`, `<rest>`, and `<mRest>`).
    - `<trill xml:id="tr_${evId}" staff="${staffN}" startid="#${evId}" place="above"/>`, `<turn ... form="upper"/>`, and `<mordent ... form="lower"/>`.
- **100% 1:1 hit-map bijection:** Verovio renders `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent`, none of which match `SvgDomGeometryExtractor`'s `[id].chord, [id].note, [id].rest, [id].mRest` selector. Every AST `eventId` preserves its exact 1:1 `EventHitBox` with zero Verovio log warnings.

---

### 5.4 Contract D — WASM Bridge, Playback Validation & Editor UX (`web-editor-expression`)

#### Command Contract & WASM Rebuild (`web/src/contracts/commands.ts`, `cmd/jiwa-wasm/`, `web/src/core-client/`)
- Add three command variants to `Command` in `commands.ts`: `ToggleArticulation` (`measureId`, `voiceId`, `eventId`, `articulation`), `SetFermata` (`measureId`, `voiceId`, `eventId`, `fermata: FermataKind | null`), and `ToggleOrnament` (`measureId`, `voiceId`, `eventId`, `ornament`).
- Rebuild `web/public/jiwa-core.wasm` (`GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`), verify `gzip -9 < 2,621,440 B` and Vite `?v=<sha256>` cache-busting, verify `planValidation.ts` on fermata/staccato/ornament plans, and extend `gate2Parity.test.ts` with expression command replays plus `bach-bwv10.7.mxl` and `weber-concertino-clarinet.mxl`.

#### Collision-Free Expression Keymap & UI Surfaces (`web/src/editor/`)

| Shortcut | Action | Dispatched Command | Target Scope |
| :--- | :--- | :--- | :--- |
| **`Shift+S`** | Toggle Staccato | `ToggleArticulation("staccato")` | Pitched event(s) |
| **`U`** | Toggle Accent | `ToggleArticulation("accent")` | Pitched event(s) |
| **`Shift+U`** | Toggle Marcato | `ToggleArticulation("marcato")` | Pitched event(s) |
| **`Shift+T`** | Toggle Tenuto | `ToggleArticulation("tenuto")` | Pitched event(s) |
| **`H`** | Toggle Fermata | `SetFermata("normal" / null)` | Note, chord, or rest |
| **`Shift+R`** | Toggle Trill | `ToggleOrnament("trill")` | Pitched event(s) |
| **`O`** | Toggle Turn | `ToggleOrnament("turn")` | Pitched event(s) |
| **`Shift+O`** | Toggle Mordent | `ToggleOrnament("mordent")` | Pitched event(s) |

- **Domain extraction & ratchets:** Extract pure `web/src/editor/domain/expressionPolicy.ts` to resolve targets (supporting multi-event `Selection2D` via single `BatchCommand`, cursor event, and `lastEnteredEventId`) and format Micro-HUD badges, keeping `editorSession.ts <= 500` lines and `ports.ts` untouched.
- **UI surfaces and preserved invariants:** Wire all 8 actions in `CommandPaletteView` (`Cmd+K`), document all 8 shortcuts in `ShortcutModalView` (`?`), render active expression badges in `CursorMicroHudView` (`role="status"`), keep `A–G` sacred (`Shift+A..G` and `Alt+*` banned), and keep the 36px `ChromeHeaderView` strictly at `<= 6` controls.

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Artifact or Metric | Baseline / Target | Hard Ceiling | QA Fixture Link |
| :--- | :---: | :---: | :--- |
| `gzip -9 web/public/jiwa-core.wasm` | `~1.85–1.95 MiB` (`1.80 MiB` base) | `< 2.5 MB` (`2,621,440 B`) | `F-11A`, `AC-11` |
| Corpus 16/16 expression warnings | `0` warnings; `>= 7/16` passing | `0` `artic`/`fermata`/`ornament` warnings | `F-05A`, `AC-5` |
| Verovio 4.5.1 expression render | `0` warnings, 100% 1:1 hit-map | `0` warnings, `< 4,000 ms` `.mxl` load | `F-09C`, `F-10A`, `AC-9`–`AC-10` |
| Core TS file LOC ratchets | `validate.ts < 420`, others `<= 500` | `architectureBoundary` & `domainPurity` | `F-09N2`, `F-12N3`, `AC-9`, `AC-12` |
| CLI vs. WASM determinism | Byte-identical JSON, XML, playback | `0` diffs across CLI and WASM | `F-11C`, `AC-11` |

### Wave Verification Mapping (`03c-test-fixtures.md`)

1. **Wave 1 Gate (`score-core` and `engraver-mei` — `F-01*`–`F-04*`, `F-09*`–`F-10*`):** Run `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check`, and `cd web && npm run typecheck && npm test -- --run src/engraver/` to kill mutants `M-01`–`M-08` and `M-18`–`M-20`.
2. **Wave 2 Gate (`musicxml-playback` — `F-05*`–`F-08*`):** Run `go test -race -count=1 ./pkg/core/musicxml/... ./pkg/core/playback/... ./cmd/jiwa-cli/...` to kill mutants `M-09`–`M-17`, proving 0 corpus expression warnings and `>= 7/16` passing scores.
3. **Wave 3 & Release Gate (`web-editor-expression` — `F-11*`–`F-14*`):** Verify `gzip -9 jiwa-core.wasm < 2,621,440 B`, `gate2Parity.test.ts`, `npm run typecheck && npm test && npm run build`, Playwright `e2e/ac23-articulations-fermata-ornaments.spec.ts`, `./scripts/goal-corpus-oracle.sh` (`scores >= 7/16`, `pillar:articulations-fermata-ornaments` green, `BIZWF_ORACLE_METRIC >= 37.5`), and live GitHub Pages `./scripts/goal-verify.sh` to kill mutants `M-20`–`M-22`.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `articulations-fermata-ornaments` |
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
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; all expression edits dispatch typed `ToggleArticulation`, `SetFermata`, `ToggleOrnament` commands |
| **1.3 Delegated Engraving & Cache-Busting** | **PASS** | Verovio 4.5.1 behind `EngraverPort`; notation-agnostic expression AST; zero *notasi angka* UI; `?v=<sha256>` WASM hash |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/articulations-fermata-ornaments/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race`, 100% `eventId -> BBox` bijection, TS typecheck/Vitest, and Playwright E2E asserting rendered SVG expression groups |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Briefs for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes across **four strictly bounded domains** in three waves:

1. **`domains/score-core/` (Wave 1 — `pkg/core/{note,score}/**`):**
   - Add `ArticulationKind`, `FermataKind`, `OrnamentKind`, canonical deduplicated fields on `note.Event` (`omitempty`), validation rules (rests allow `Fermata` only), deep `Clone()`, and pure expression helpers.
   - Pin fermata-bearing rests in `collectSurvivingNotes` (with capacity filtering in `applySetTimeSignature` and `applySetPickupDuration`), update `measureEqual` with `EqualExpressions`, add optional `E` lines in `jw1.go`, and implement `command_expression.go` / `apply_expression.go` (`ToggleArticulation`, `SetFermata`, `ToggleOrnament`).
   - Deliver Go unit, Undo/Redo, and purity tests covering `F-01*`–`F-04*` and mutants `M-01`–`M-08`.
2. **`domains/engraver-mei/` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`):**
   - Add optional `ArticulationKind`, `FermataKind`, `OrnamentKind` DTO fields on `NoteEventDTO`, `ChordEventDTO`, and `RestEventDTO` (`fermata` only) and mirror Go expression validation in `validate.ts` (`< 420` LOC).
   - Emit `<artic artic="..."/>` before `<verse>` and measure-level `<fermata>`, `<trill>`, `<turn>`, `<mordent>` after `</staff>` (including `<rest>` and `<mRest>` fermatas) directly in `meiSerializer.ts` (`<= 500` LOC).
   - Deliver Verovio 4.5.1 golden render and `HitMapCoverageSpec` tests covering `F-09*`–`F-10*` and mutants `M-18`–`M-20`.
3. **`domains/musicxml-playback/` (Wave 2 — `pkg/core/{musicxml,playback}/**`, `cmd/jiwa-cli/**`):**
   - Add typed `<articulations>`, `<fermata>`, and `<ornaments>` fields ahead of `Other` on `xmlNotations`, normalize duplicates (`haydn-op74no1-mvt3`), merge secondary `<chord/>` expressions, pin rest fermatas in `NormalizeGaps` (`weber` m37), and export expressions losslessly on rests and primary chord tones.
   - Implement global exact-rational `big.Rat` fermata hold scaling (`normal=3/2`, `angled=5/4`, `square=2/1`, `max` on simultaneous holds, zero float struct fields), tied-chain head/tail articulation shaping, and key-aware diatonic `trill`/`turn`/`mordent` subdivision keeping 1 `PlayheadSpan` per `EventID`.
   - Deliver 16/16 corpus and synthetic playback tests covering `F-05*`–`F-08*` and mutants `M-09`–`M-17`.
4. **`domains/web-editor-expression/` (Wave 3 — `contracts/commands.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `playback/**`, `editor/**`, `e2e/**`):**
   - Add `ToggleArticulation`, `SetFermata`, and `ToggleOrnament` to `commands.ts`, rebuild `jiwa-core.wasm` (`< 2.5 MB` gz, `?v=<sha256>`), verify `planValidation.ts`, and extend `gate2Parity.test.ts` with expression replays plus `bach-bwv10.7.mxl` and `weber-concertino-clarinet.mxl`.
   - Extract `web/src/editor/domain/expressionPolicy.ts` (`editorSession.ts <= 500` LOC, `ports.ts` untouched), wire collision-free Arrange shortcuts (`Shift+S`, `U`, `Shift+U`, `Shift+T`, `H`, `Shift+R`, `O`, `Shift+O`), `Cmd+K` (8 actions), `ShortcutModalView`, and `CursorMicroHudView` badges.
   - Deliver Vitest suites, Playwright `web/e2e/ac23-articulations-fermata-ornaments.spec.ts`, corpus oracle verification, and live GitHub Pages checks covering `F-11*`–`F-14*` and mutants `M-20`–`M-22`.

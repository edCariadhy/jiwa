# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`qa-agent`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [score-core, musicxml-playback, engraver-mei, web-editor-repeats]`  
> **Execution Waves:** `domain_waves: [score-core:1, engraver-mei:1, musicxml-playback:2, web-editor-repeats:3]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today `jiwa` discards every repeat sign, volta ending bracket, and structural barline on import, leaving five classical and ragtime scores failing and four quality pillars blocked. This architecture adds barline repeats, grouped single- and multi-bar volta endings, structural barlines, and deterministic unrolled playback across the pure-Go core, MusicXML codec, Verovio engraving layer, and keyboard-first Web editor. All four bounded domains deliver cleanly across three ordered waves while keeping legacy files compatible and frozen governance assets untouched.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Wave 1: `score-core`, `engraver-mei`; Wave 2: `musicxml-playback`; Wave 3: `web-editor-repeats` |
| **Ontology Delta** | Zero changes — `docs/ontology.cue` stays frozen (152 files, 0 diagnostics) |
| **Canonical AST** | Orthogonal left and right barlines, repeat counts, and grouped voltas on `MeasureMeta` |
| **MusicXML & Audio** | 16/16 corpus pass, orphan stop repair, bounded unroller, jump-safe ties |
| **Engraving & UX** | Direct `rptstart`, `rptend`, and `<ending>` in `meiSerializer.ts`; five shortcuts plus `Cmd+K` |
| **Amendment (`04b`)** | None required — full Option B, rational-beat, ISP, and cache-busting compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how arranger "Budi" opens Schumann's String Quartet Op. 41 No. 1 mvt. 2 (a 4-bar closed first ending on bars 48–51, open second ending on bar 52, double barlines, and barline-crossing ties at bars 35–36 and 51–52) alongside Joplin's *Maple Leaf Rag* (pickup bar, four repeated strains, and an implicit second ending on bar 18):

1. **Lossless import and orphan repair:** The pure-Go importer reads every barline style, repeat sign, and volta ending onto `MeasureMeta` with zero warnings. It keeps Joplin's bar 18 clean without inventing a bracket and repairs orphan closing ending tags in Mozart K.458 and Haydn Op. 74 No. 1 into single-bar first endings.
2. **Deterministic unrolled playback:** The playback compiler expands repeated sections using exact rational fractions and a bounded cycle guard, turning Joplin's 85 written bars into 145 steps and Schumann's 83 bars into 103 steps. Ties break cleanly across repeat jumps (bars 35–36 on pass 1 and bars 51–52) while sustaining unbroken when pass 2 continues linearly from bar 35 to bar 36.
3. **Delegated Verovio MEI engraving:** The serializer writes standard MEI barline attributes directly onto measures and wraps contiguous volta bars inside a single grouped `<ending>` container. Verovio renders repeat dots, merged back-to-back repeat barlines, and volta brackets with zero warnings.
4. **One-to-one hit-map bijection:** Every note, chord, and rest inside multi-bar endings retains its original `eventId` in the SVG hit-map with strictly positive bounding boxes.
5. **Fast keyboard editing with atomic Undo:** Budi toggles repeat starts with `{`, repeat ends with `}`, cycles voltas with `;`, cycles barlines with `'`, and clears voltas with `Shift+L`. Active Micro-HUD badges update immediately and every edit unwinds cleanly in one Undo step.

### Non-Negotiable Architectural Invariants

- **Strict Option B and pure Go core:** Packages under `pkg/core/**` remain 100% Go standard library with zero floating-point fields outside the four allowlisted playback DTOs, enforced by `TestStaticCorePurity`.
- **Delegated engraving and oracle tag locality:** Western repeat and volta rendering stays behind `EngraverPort` via vendored Verovio 4.5.1 WASM. Literal `rptstart`, `rptend`, and `<ending` strings must remain directly inside `meiSerializer.ts` to satisfy the corpus oracle.
- **Disjoint TypeScript contracts and LOC ratchets:** `ports.ts` stays untouched (15 interfaces, at most 4 methods each). Helper extraction keeps `validate.ts` under 420 lines (374 today), `meiSerializer.ts` at or under 500 lines (450 today), and `editorSession.ts` at or under 500 lines (472 today).
- **WASM payload and cache-busting:** Rebuilt `jiwa-core.wasm` stays under 2.5 MB gzip-9 (1.88 MiB baseline today) and preserves Vite's build-time `?v=<sha256>` cache-busting query parameter.
- **Frozen governance and corpus assets:** Zero edits to `docs/ontology.cue`, corpus files under `testdata/corpus/**`, oracle scripts (`scripts/goal-*.sh`), goal files, workflows, `Makefile`, or Go module manifests.

---

## 2. C4 Level 1 — System Context

`jiwa` runs wholly locally inside desktop browsers and as a native Go CLI binary, supporting repeat barlines, grouped voltas, and deterministic unrolled playback with zero backend servers or external CDN requests.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Arranger / Pianist ("Budi")** | Primary User | Imports `.mxl` scores, edits repeats and voltas via keyboard or `Cmd+K` |
| **CLI / Agentic Maintainer ("Nadia")** | Secondary User | Runs `jiwa-cli` 16/16 corpus round-trips, parity checks, purity and oracle gates |
| **Score Files & 16-Score Corpus** | Local Storage | Reads and writes `.mxl`, `.musicxml`, `.jiwa.json`, and `#s=1.` links |
| **Desktop Browser & Web Audio** | Host Platform | Runs Go WASM and Verovio WASM, renders SVG DOM, plays unrolled audio locally |
| **GitHub Pages Static Host** | Distribution | Serves Vite-hashed bundles and `?v=<sha256>` cache-busted `jiwa-core.wasm` |
| **Remote Backend / External CDN** | Excluded | Strictly blocked; zero file uploads and zero external network requests |

---

## 3. C4 Level 2 — Containers & Bounded Domains

The epic partitions into four strictly bounded domains (`domains: [score-core, musicxml-playback, engraver-mei, web-editor-repeats]`) across three ordered waves (`domain_waves: [score-core:1, engraver-mei:1, musicxml-playback:2, web-editor-repeats:3]`) with zero overlapping write paths.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Barlines, repeats, and voltas are declarative measure metadata and atomic undoable commands dispatched through the existing `EditorSession` pipeline without introducing a cross-domain multi-stage lifecycle; `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix & Wave Sequencing

| Domain (Wave) | Exclusive Write Paths | Upstream Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`score-core` (Wave 1)** | `pkg/core/score/**` | Go 1.27 stdlib; read-only `measure`, `note` | `musicxml/**`, `playback/**`, `web/**`, `ontology.cue` |
| **`engraver-mei` (Wave 1)** | `contracts/score.ts`, `index.ts`, `engraver/**` | Vendored Verovio 4.5.1 WASM; frozen JSON DTO | `contracts/commands.ts`, `playback/**`, `editor/**` |
| **`musicxml-playback` (Wave 2)** | `pkg/core/musicxml/**`, `playback/**`, `cmd/jiwa-cli/**` | Wave 1 `score-core` barline and volta AST | `pkg/core/score/**`, `web/**`, `testdata/corpus/**` |
| **`web-editor-repeats` (Wave 3)** | `contracts/commands.ts`, `jiwa-wasm`, `core-client`, `playback`, `editor`, `e2e` | Wave 1 `engraver-mei` and Wave 2 `musicxml-playback` | `pkg/core/**`, `web/src/engraver/**`, `editor/domain/ports.ts` |

### Why Wave Ordering Eliminates Merge & Compile Hazards

1. **Zero compile break in parallel Wave 1:** Adding optional barline, repeat, and volta fields to `MeasureMetaDTO` in `score.ts` (re-exported in `index.ts`) keeps every TypeScript consumer type-safe. Both Wave 1 domains merge cleanly without sharing a single file.
2. **Clean Wave 2 dependency boundary:** `musicxml-playback` compiles directly against Wave 1's merged `BarlineStyle`, `VoltaMeta`, and `HeaderSpec` contiguity rules, proving 16/16 corpus round-trips and exact unrolled step counts via native `jiwa-cli`.
3. **Single WASM rebuild and real repeated-plan validation in Wave 3:** `web-editor-repeats` edits only `commands.ts` without touching `index.ts`. Rebuilding `jiwa-core.wasm` strictly in Wave 3 compiles Wave 1 and Wave 2 Go packages into one binary and verifies `web/src/playback/**` directly against all five real unrolled corpus plans.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Empirically Compliant)

`docs/ontology.cue` is frozen by the goal charter (`AC-4`) and already models every Go and TypeScript domain touched by Slice 5. Verified `bizwf ontology check` passes (152 checked files, 0 diagnostics) with zero edits to `docs/ontology.cue`.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Go Domains** | Unchanged | Existing 8-domain DAG (`score`, `musicxml`, `playback`) adds zero new edges |
| **TS Domains** | Unchanged | `web_engraver`, `web_playback`, `web_core_client`, `web_editor` import `web_contracts` only |
| **Entities** | Unchanged | `Score`, `Measure`, `MusicXMLCodec`, `Plan`, `VerovioEngraver`, `EditorSession` own all edits |
| **Invariants** | Unchanged | All six `INV-RATIONAL-BEATS-*` and five `INV-*-PURE` rules stay 100% enforced |
| **Actions** | Unchanged | Four new repeat and volta commands live in `pkg/core/score` under `Command` |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Deep modules over shallow wrappers:** Barline/volta invariants (`repeat_volta.go`), deterministic playback unrolling (`repeats.go`), MEI volta grouping (`web/src/engraver/core/repeats.ts`), and editor repeat/volta resolution (`repeatVoltaPolicy.ts`) live as cohesive pure modules hiding real complexity behind narrow interfaces.
- **Cognitive complexity and LOC budgets:** Keep `validate.ts` under 420 lines (374 today), `meiSerializer.ts` at or under 500 lines (450 today), and `editorSession.ts` at or under 500 lines (472 today) using flat guard clauses (nesting at most 3, functions at most 50 lines).
- **Strict float allowlist in `playback`:** `TestStaticCorePurity` forbids `float64` fields on any Go struct outside the four allowlisted playback DTOs (`Plan`, `TimedEvent`, `PlayheadSpan`, `MeasureSpan`). Internal unrolling structs (`unrolledStep`, step-indexed tie keys, and fermata intervals) must use `int`, `measure.Fraction`, and `*big.Rat` only.
- **Consumer-owned ISP ports and boundary validation:** `web/src/editor/domain/ports.ts` stays untouched (15 interfaces, at most 4 methods each), while `HeaderSpec`, `EngraverInputSpec`, and `validatePlaybackPlanDTO` reject malformed barlines, voltas, or non-sequential step indices at domain boundaries.

---

## 5. Frozen Cross-Domain Contracts & Schemas

### 5.1 Contract A — Canonical Barline, Repeat & Volta AST, Invariants & Commands (`score-core`)

#### Canonical MeasureMeta Schema (`pkg/core/score/part.go`, `pkg/core/score/repeat_volta.go`, `id.go`)

```go
const PrefixVolta = "vol"

type BarlineStyle string

const (
    BarlineRegular     BarlineStyle = ""
    BarlineDouble      BarlineStyle = "double"
    BarlineFinal       BarlineStyle = "final"
    BarlineRepeatStart BarlineStyle = "repeat-start"
    BarlineRepeatEnd   BarlineStyle = "repeat-end"
    BarlineRepeatBoth  BarlineStyle = "repeat-both"
)

type VoltaMeta struct {
    GroupID   string `json:"groupId"`
    Numbers   []int  `json:"numbers"`
    Text      string `json:"text,omitempty"`
    OpenRight bool   `json:"openRight,omitempty"`
}

type MeasureMeta struct {
    MeasureID        NodeID                 `json:"measureId"`
    Index            int                    `json:"index"`
    TimeSignature    *measure.TimeSignature `json:"timeSignature,omitempty"`
    CapacityOverride *measure.Fraction      `json:"capacityOverride,omitempty"`
    KeySignature     *note.KeySignature     `json:"keySignature,omitempty"`
    Tempo            *Tempo                 `json:"tempo,omitempty"`
    BarlineLeft      BarlineStyle           `json:"barlineLeft,omitempty"`
    BarlineRight     BarlineStyle           `json:"barlineRight,omitempty"`
    RepeatTimes      int                    `json:"repeatTimes,omitempty"`
    Volta            *VoltaMeta             `json:"volta,omitempty"`
}
```

#### Core Semantic, Structural Edit & `JW1` Invariants
- **Barline placement & repeat count validation (`validate.go` / `repeat_volta.go`):** `HeaderSpec` restricts `BarlineLeft` to regular, `"repeat-start"`, or `"double"`, and restricts `BarlineRight` to regular, `"double"`, `"final"`, `"repeat-end"`, or `"repeat-both"`. `RepeatTimes` must be `0` (default two passes) or in `[2..16]` strictly when `BarlineRight` is `"repeat-end"` or `"repeat-both"`.
- **Grouped volta contiguity & equality (`validate.go`):** `Volta.GroupID` must be non-empty, `Volta.Numbers` must be non-empty, strictly ascending, unique integers in `[1..16]`. Every measure in `MeasureMap` sharing a `Volta.GroupID` must form one contiguous slice with identical `Numbers`, `Text`, and `OpenRight`.
- **Deep cloning, diff patches & structural edits (`part.go`, `apply_helpers.go`):** `MeasureMeta.Clone()` deep-copies `Volta` including its `Numbers` slice. `measureMetaEqual` compares all four fields cleanly without nil panics so `BatchCommand` undo/redo detects every delta.
- **Contiguity preservation on insert and delete (`apply_helpers.go`, `apply_score.go`):** When `insertSynchronizedMeasure` inserts between two bars sharing a `Volta.GroupID`, the new bar inherits a deep copy of that `Volta`. Deleting a bar inside a multi-bar volta leaves the remaining contiguous bars valid automatically.
- **Backward-compatible `JW1` links (`jw1.go`):** Append optional `bl=`, `br=`, `rt=`, and `vo=` segments on `M\t...` measure tokens only when non-empty (encoding `vo=<groupId>:<n1+n2>:<0|1>:<percentEscapedText>`). Existing `#s=1.` links without repeats or voltas serialize byte-identically.

#### Typed Repeat, Volta & Barline Command Family (`command_repeat_volta.go`, `apply_repeat_volta.go`)

| Command (`type`) | Payload Fields | Validation & Undo Contract |
| :--- | :--- | :--- |
| **`SetBarlineCommand`** (`"SetBarline"`) | `measureId`, optional `barlineLeft`, `barlineRight`, `repeatTimes` | Updates specified side without clobbering the other; resets `RepeatTimes` when right side is non-repeat; 1-step Undo |
| **`ToggleRepeatCommand`** (`"ToggleRepeat"`) | `measureId`, `side` (`"start"` or `"end"`), optional `times` | Flips left `"repeat-start"` or right `"repeat-end"` (rejecting `times` on `"start"` or outside `2..16`); 1-step Undo |
| **`SetVoltaCommand`** (`"SetVolta"`) | `measureIds` (contiguous), `numbers`, optional `text`, `openRight` | Mints deterministic `PrefixVolta` group ID across contiguous bars; rejects gaps or invalid numbers; 1-step Undo |
| **`ClearVoltaCommand`** (`"ClearVolta"`) | `measureId`, optional `wholeGroup` | Idempotent no-op if no volta; clears full group or single bar (minting a fresh right `GroupID` if splitting); 1-step Undo |

Register all four structs in `commandDecoders` (`UnmarshalCommand`) and `Score.applyWithoutReconcile`, lifting Go to 5 of 5 command families in `pillar:editor-commands`. Each command produces an O(k) invertible `Patch` and exact `Delta.UpdatedMeasures` list.

---

### 5.2 Contract B — MusicXML Interop & Deterministic Unrolled Playback (`musicxml-playback`)

#### Lossless MusicXML Import & Multi-Part Export (`pkg/core/musicxml/`)
- **Typed `<barline>` decoding (`import_types.go`, `import.go`):** Add typed structs for `<barline location>`, `<bar-style>`, `<repeat direction times>`, and `<ending number type>` ahead of `Other` so zero `WarnUnsupportedElement` warnings fire for `repeat` or `ending`. Read barlines from part 0 as the canonical timeline authority (falling back to later parts only if a bar has no metadata yet) and ignore mid-measure barlines (`location="middle"`) cleanly.
- **Standard barline & ending mapping:** Map left forward repeats to `BarlineRepeatStart`, right backward repeats to `BarlineRepeatEnd` (recording `RepeatTimes` when `times` is in `[2..16]`), right `light-heavy` to `BarlineFinal`, and `light-light` to `BarlineDouble`. Pair `<ending type="start">` through `stop` (`OpenRight: false`) or `discontinue` (`OpenRight: true`) under one deterministic `GroupID`.
- **Corpus edge-case normalization:** In a deterministic post-pass, normalize any unmatched `<ending type="stop">` on a backward-repeat bar immediately preceding a `"2"` ending (Mozart K.458 m38/m62, Haydn Op. 74 No. 1 m74) into a single-bar first ending (`Numbers: [1]`) with zero warnings. Preserve implicit second endings (Joplin m18) with `Volta == nil`, and close any unclosed `<ending type="start">` at the next backward repeat or final bar (`OpenRight: true`).
- **Multi-part export & `repeat-both` split (`export.go`):** Emit `<barline location="left">` before `<attributes>` when `BarlineLeft` is set or a volta starts on that bar, and `<barline location="right">` after notes when `BarlineRight` is set or a volta ends on that bar, on every `<part>`'s `<measure>`. For editor-authored `BarlineRepeatBoth` on bar `k`, emit a right backward repeat on bar `k` and (when `k + 1` exists) a left forward repeat on bar `k + 1`.
- **Existing test update note (`codec_test.go`):** `codec_test.go`'s `"unsupported tag warning matrix"` currently triggers `WarnUnsupportedElement` via `<barline location="left"><repeat direction="forward"/></barline>`. Update that fixture to use an actually out-of-scope element (such as `<direction><direction-type><rehearsal>A</rehearsal></direction-type></direction>`) while verifying zero repeat warnings.

#### Deterministic Unrolled Playback (`pkg/core/playback/repeats.go`, `playback.go`, `tie_graph.go`, `fermata.go`, `grace.go`)
- **Pure repeat-anchor unroller (`repeats.go`):** Walk `MeasureMap` with integer state `(m, repeatStart, pass, jumpCounts)` to produce `[]unrolledStep` (`stepIdx`, `writtenMeasureIdx`, `pass`, `startBeat`, zero floats):
  - Entering an explicit `BarlineRepeatStart` at `m != repeatStart` updates `repeatStart = m` and resets `pass = 1`.
  - Entering a bar whose `Volta.Numbers` exclude `pass` skips all contiguous bars in that `Volta.GroupID`; if skipping lands on a non-volta bar (Joplin m18), reset `pass = 1` and update `repeatStart = m`.
  - At `BarlineRepeatEnd` or `BarlineRepeatBoth`, compute `totalPasses` (`RepeatTimes` if set, else max ending number across contiguous voltas or `2`). While `pass < totalPasses` and `jumpCounts[m] < totalPasses - 1`, increment both and jump to `repeatStart`; otherwise advance to `m + 1`, reset `pass = 1`, and set `repeatStart = m + 1`.
  - After finishing the last bar of a non-repeating volta (such as a second ending), advance to `m + 1`, reset `pass = 1`, and set `repeatStart = m + 1`.
  - Enforce a hard cycle guard: at most 16 jumps per repeat barline and at most `max(len(MeasureMap)*8, 512)` total unrolled steps so adversarial nested repeats terminate deterministically.
- **Sequential `MeasureSpans` & gapless `PlayheadSpans`:** Emit `MeasureSpans[k]` with strictly sequential `MeasureIndex = k` (`0..len-1`), exact `startBeat` and `DurationBeat`, and written `MeasureID` and `MeasureNumber`. Build `fermataTimeline` across `steps` using exact `measure.Fraction` and `*big.Rat` so fermatas stretch every pass accurately.
- **Step-indexed timing, jump-safe ties & expressions:** Key event timing by `stepEventKey{stepIdx, eventID}` so repeated occurrences never overwrite earlier passes. Instantiate a written `SpanTie` between steps `(k, k')` only when `k' == k` or when `k' == k + 1` and both steps match the tie's written bars (breaking Schumann m35–36 on pass 1 and m51–52 while sustaining m35–36 on pass 2). Project dynamics per unrolled step, emit hairpins only across monotonic non-jumping `(k, k')` step spans, and pass `stepIdx` into `grace.go` tail-trimming so pass-2 trailing grace notes never trim pass-1 notes.

---

### 5.3 Contract C — TypeScript Score Contracts & Verovio MEI Engraving (`engraver-mei`)

#### Barline & Volta Score DTOs (`web/src/contracts/score.ts`, `web/src/contracts/index.ts`)

```ts
export type BarlineStyle =
  | "double"
  | "final"
  | "repeat-start"
  | "repeat-end"
  | "repeat-both";

export interface VoltaMetaDTO {
  readonly groupId: string;
  readonly numbers: readonly number[];
  readonly text?: string;
  readonly openRight?: boolean;
}

// Optional fields added to MeasureMetaDTO (100% backward compatible):
// readonly barlineLeft?: BarlineStyle;
// readonly barlineRight?: BarlineStyle;
// readonly repeatTimes?: number;
// readonly volta?: VoltaMetaDTO;
```

#### Verovio 4.5.1 MEI 5.0 Serialization & Hit-Map Contract (`web/src/engraver/`)
- **Validator & grouping extraction (`web/src/engraver/core/repeats.ts`):** Place barline placement checks, `repeatTimes` bounds, volta contiguity validation, and `<ending>` run grouping inside a new pure module `repeats.ts`. This keeps `validate.ts` strictly under 420 lines (374 today) and `meiSerializer.ts` at or under 500 lines (450 today).
- **Direct MEI barline & `<ending>` emission (`meiSerializer.ts`):** Emit `left="rptstart"` or `left="dbl"` and `right="rptend"`, `right="rptboth"`, `right="dbl"`, or `right="end"` directly inside `meiSerializer.ts` (keeping literal `rptstart`, `rptend`, and `<ending` strings in `meiSerializer.ts` to satisfy `pillar:repeats-voltas`). Wrap each contiguous `volta.groupId` run in exactly one `<ending n="..." lendsym="angledown" rendsym="angledown|none">` container, using `rendsym="none"` when `openRight` is true and `"angledown"` otherwise.
- **Mid-score `<scoreDef>` placement & 1:1 hit-map:** Place any mid-score `<scoreDef>` occurring on a volta's opening bar immediately before `<ending>`, and place any mid-volta `<scoreDef>` inside `<ending>` right before its measure (both verified at 0 Verovio 4.5.1 warnings). `SvgDomGeometryExtractor` already traverses descendant `g.measure` nodes, keeping 100% 1:1 `eventId` hit-map bijection inside `<ending>` with zero custom SVG barline or volta fallback code.

---

### 5.4 Contract D — WASM Bridge, Repeated-Plan Validation & Editor UX (`web-editor-repeats`)

#### Command Contract, WASM Rebuild & Repeated-Plan Verification (`commands.ts`, `cmd/jiwa-wasm/`, `core-client/`, `playback/`)
- Add four command variants to `Command` in `web/src/contracts/commands.ts`: `SetBarline`, `ToggleRepeat`, `SetVolta`, and `ClearVolta` (matching Go JSON field names exactly).
- Rebuild `web/public/jiwa-core.wasm` with `-ldflags="-s -w"`, verify `gzip -9` stays under `2,621,440` bytes with Vite `?v=<sha256>` cache-busting, and extend `gate2Parity.test.ts` with repeat, volta, and barline command replays plus repeated `.mxl` imports.
- Verify `validatePlaybackPlanDTO`, `ValidatedPlaybackPlan.resolveFrameAt`, `LoopWindow`, and `HotSwapReconciler` in `web/src/playback/` against all five real unrolled repeated corpus scores (`verdi`, `mozart-k458`, `haydn-op74no1`, `schumann-op41no1`, `joplin`), confirming repeated `measureId`s animate playhead jumps cleanly while non-sequential `measureIndex` plans are rejected.

#### Collision-Free Repeat, Volta & Barline Keymap & Editor Hygiene (`web/src/editor/`)

| Shortcut | Action | Dispatched Command | Target Scope |
| :--- | :--- | :--- | :--- |
| **`{`** (`Shift+[`) | Toggle Repeat Start | `ToggleRepeat("start")` | Active measure |
| **`}`** (`Shift+]`) | Toggle Repeat End | `ToggleRepeat("end")` | Active measure |
| **`;`** | Cycle Volta (1st, 2nd, clear) | `SetVolta` or `ClearVolta` | Active or selected bars |
| **`'`** | Cycle Barline (regular, double, final) | `SetBarline` | Active measure |
| **`Shift+L`** | Clear Volta Ending | `ClearVolta(wholeGroup: true)` | Active measure's volta |

- **Domain extraction & ratchets:** Extract pure `web/src/editor/domain/repeatVoltaPolicy.ts` (containing `RepeatVoltaPolicy` and `RepeatVoltaBadgeSpec`) so `editorSession.ts` stays at or under 495 lines (472 today) and `domainPurity.test.ts` passes. Keep `ports.ts` untouched (15 interfaces, at most 4 methods) and `ChromeHeaderView` untouched (at most 6 controls).
- **UI surfaces & 5/5 oracle pillar:** Wire `SetBarline`, `ToggleRepeat`, `SetVolta`, and `ClearVolta` inside `web/src/editor/` outside `__tests__` (reaching 5 of 5 Go and 5 of 5 Web command families in `pillar:editor-commands`). Expose explicit repeat, volta, and barline actions in `CommandPaletteView` (`Cmd+K`), document all five shortcuts in `ShortcutModalView` (`?`), and render active bar badges (`|:`, `:|`, `||`, `|]`, `1.`, `2.`) in `CursorMicroHudView`.

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Artifact or Metric | Baseline / Target | Hard Ceiling | QA Fixture Link |
| :--- | :---: | :---: | :--- |
| `gzip -9 web/public/jiwa-core.wasm` | ~1.92–2.02 MiB (1.88 MiB base) | Under 2.5 MB (2,621,440 B) | `F-11A`, `AC-11` |
| Corpus 16/16 repeat/ending warnings | 0 warnings; 16/16 passing | 0 `repeat` or `ending` warnings | `F-05A`, `AC-5` |
| Verovio 4.5.1 repeat/volta render | 0 warnings, 100% 1:1 hit-map | 0 warnings, under 4,000 ms load | `F-09C`, `F-10A`, `AC-9`–`AC-10` |
| Playback cycle guard & precision | Exact `Fraction` + cycle guard | At most `max(8*bars, 512)` steps | `F-07N1`, `F-08A`, `AC-7`–`AC-8` |
| Core TS file LOC ratchets | `validate.ts < 420`, others `<= 500` | `architectureBoundary` & `domainPurity` | `F-09D`, `F-12C`, `AC-9`, `AC-12` |
| CLI vs. WASM determinism | Byte-identical JSON, XML, playback | 0 diffs across CLI and WASM | `F-11C`, `AC-11` |

### Wave Verification Mapping (`03c-test-fixtures.md`)

1. **Wave 1 Gate (`score-core` & `engraver-mei` — `F-01*`–`F-04*`, `F-09*`–`F-10*`):** Run `go test -race -count=1 ./pkg/core/score/...`, `bizwf ontology check`, and `cd web && npm run typecheck && npm test -- --run src/engraver/` to kill mutants `M-01`–`M-09` and `M-19`–`M-21`.
2. **Wave 2 Gate (`musicxml-playback` — `F-05*`–`F-08*`):** Run `go test -race -count=1 ./pkg/core/musicxml/... ./pkg/core/playback/... ./cmd/jiwa-cli/...` to kill mutants `M-10`–`M-18`, proving 0 repeat/ending warnings, exact unrolled step counts (70, 122, 208, 103, 145), and 16/16 passing corpus scores.
3. **Wave 3 & Release Gate (`web-editor-repeats` — `F-11*`–`F-14*`):** Verify `gzip -9` WASM size, `validatePlaybackPlanDTO`, `gate2Parity.test.ts`, full web build/tests, Playwright `web/e2e/ac25-repeats-and-voltas.spec.ts`, `./scripts/goal-corpus-oracle.sh` (16/16 scores, at least 7/8 pillars, metric at least 95.83), and live GitHub Pages `./scripts/goal-verify.sh` to kill mutants `M-22`–`M-24`.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `repeats-and-voltas` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero external Go dependencies (`INV-*-PURE`); vendored `verovio@4.5.1`; pinned lockfile |
| **Config & Backing Services (III, IV)** | Zero server endpoints, secrets, or databases; live verification URL overrides via `JIWA_PAGES_URL` |
| **Build/Release & Statelessness (V, VI)** | Immutable Vite static bundle with `?v=<sha256>` WASM cache-busting; pure stateless codecs and unroller |
| **Dev/Prod Parity (X)** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile identical `pkg/core/**` source (`gate2Parity.test.ts`) |
| **Diagnostics & Agentic Tools (XI, 12-Factor Agent)** | Pure Go emits zero stdout; deterministic `measureId`s and typed errors cross narrow ports |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Stdlib-only, exact `Fraction`/`big.Rat` math (zero floats outside allowlisted DTOs), zero I/O, dual CLI/WASM |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; all edits dispatch typed repeat, volta, and barline commands |
| **1.3 Delegated Engraving & Cache-Busting** | **PASS** | Verovio 4.5.1 behind `EngraverPort`; notation-agnostic `MeasureMeta`; zero *notasi angka* UI; `?v=<sha256>` hash |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/repeats-and-voltas/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race`, 100% `eventId -> BBox` bijection, TS typecheck/Vitest, and Playwright E2E asserting rendered SVG |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Briefs for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes across four strictly bounded domains in three ordered waves:

1. **`domains/score-core/` (Wave 1 — `pkg/core/score/**`):**
   - Add `PrefixVolta = "vol"`, `BarlineStyle`, `VoltaMeta`, and optional `BarlineLeft`, `BarlineRight`, `RepeatTimes`, and `Volta` on `MeasureMeta` (`omitempty`).
   - Enforce placement rules, `RepeatTimes` bounds (`2..16`), and contiguous identical `Volta.GroupID` validation in `HeaderSpec`; deep-copy `Volta` in `MeasureMeta.Clone()`; update `measureMetaEqual`, `insertSynchronizedMeasure` contiguity inheritance, and backward-compatible `JW1` `bl=`/`br=`/`rt=`/`vo=` tokens.
   - Implement `command_repeat_volta.go` and `apply_repeat_volta.go` (`SetBarlineCommand`, `ToggleRepeatCommand`, `SetVoltaCommand`, `ClearVoltaCommand`) registered in `UnmarshalCommand` and `applyWithoutReconcile`, covering `F-01*`–`F-04*` and mutants `M-01`–`M-09`.
2. **`domains/engraver-mei/` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`):**
   - Add `BarlineStyle` and `VoltaMetaDTO` with optional fields on `MeasureMetaDTO` in `score.ts` and re-export them from `index.ts`.
   - Extract `web/src/engraver/core/repeats.ts` (`validate.ts < 420` LOC, `meiSerializer.ts <= 500` LOC), emit literal `rptstart`, `rptend`, and `<ending` directly inside `meiSerializer.ts`, place mid-score `<scoreDef>` cleanly before or inside `<ending>`, and cover `F-09*`–`F-10*` (`M-19`–`M-21`) with 0 Verovio warnings and 100% 1:1 hit-map bijection.
3. **`domains/musicxml-playback/` (Wave 2 — `pkg/core/{musicxml,playback}/**`, `cmd/jiwa-cli/**`):**
   - Add typed `<barline>`, `<bar-style>`, `<repeat>`, and `<ending>` XML decoding (0 repeat/ending warnings), normalize orphan `<ending type="stop">` markers (Mozart m38/m62, Haydn m74), preserve Joplin m18 implicit second ending, emit `<barline>` on every `<part>` with `repeat-both` splitting, and update `codec_test.go`'s unsupported-tag warning matrix away from `<repeat>`.
   - Implement exact-rational `repeats.go` unrolling with implicit forward scoping and bounded cycle guard (`<= 16` jumps/barline, `<= max(8*bars, 512)` steps), step-indexed `MeasureSpans` (`0..len-1`), `(stepIdx, eventID)` timing, jump-safe ties (Schumann m35–36, m51–52), and per-occurrence fermatas, dynamics, monotonic hairpins, and grace tail-trimming, covering `F-05*`–`F-08*` (`M-10`–`M-18`).
4. **`domains/web-editor-repeats/` (Wave 3 — `contracts/commands.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `playback/**`, `editor/**`, `e2e/**`):**
   - Add `SetBarline`, `ToggleRepeat`, `SetVolta`, and `ClearVolta` to `commands.ts`, rebuild `jiwa-core.wasm` (under 2.5 MB gzip-9, `?v=<sha256>`), verify `validatePlaybackPlanDTO` / `ValidatedPlaybackPlan` on all five repeated corpus scores, and extend `gate2Parity.test.ts`.
   - Extract `web/src/editor/domain/repeatVoltaPolicy.ts` (`editorSession.ts <= 500` LOC, `ports.ts` and 36px header untouched), wire `{` `}` `;` `'` `Shift+L` plus `Cmd+K`, `ShortcutModalView`, and `CursorMicroHudView` badges, deliver Playwright `web/e2e/ac25-repeats-and-voltas.spec.ts`, and verify 16/16 corpus oracle and live GitHub Pages (`F-11*`–`F-14*`, `M-22`–`M-24`).

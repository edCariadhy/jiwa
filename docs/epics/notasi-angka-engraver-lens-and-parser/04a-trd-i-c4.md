# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`notasi-angka-engraver-lens-and-parser`)

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 1 of 2)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:optional-notasi-angka-lens`), `02b-epic-prd.md` (`approved_by: goal-charter:optional-notasi-angka-lens`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [notasi-angka-projection-and-parser, notasi-angka-layout-svg-and-tests]`  
> **Execution Waves:** `domain_waves: [notasi-angka-projection-and-parser:1, notasi-angka-layout-svg-and-tests:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

Indonesian choirs rehearse primarily in numbered musical notation, yet today the app can only engrave Western staves. This architecture delivers an optional, pure TypeScript numbered-notation lens and companion text parser in two ordered execution waves without touching the Go core or the default editor toolbar. Singers gain authentic movable-do notation with exact note click-targeting and phone-friendly wrapping, while Western-staff users see zero bundle growth or visual clutter.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains** | Two disjoint domains inside the engraver layer |
| **Execution Waves** | Projection and parser merge first; layout and tests follow |
| **Core Isolation** | Zero edits to Go core, contracts, editor, or entry barrel |
| **Ontology Delta** | Zero edits to ontology schema (`240` files, `0` diagnostics) |
| **Hit-Map & Spotlight** | Full event bijection and sibling staff hooks for dimming |
| **Goal Oracle Exit** | Lift frozen goal oracle from `2/6` to `4/6` (`66.67%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Sari and arranger Budi through one complete engraving and parsing cycle on *Abide With Me* (`8` measures, `91` events, `4` voices in `Eb` major at `96` BPM):

1. **Validate and project the canonical score:** The standalone lens adapter validates the incoming score and delegates to the Wave 1 projection engine. It maps `Eb` major to `do = Eb`, keeps Soprano undotted (`0`), assigns Alto `-1..0`, Tenor `-1`, and Bass `-2..-1`, marks Soprano `A4` natural in bar `7` as `4/`, and beams Bass bar `6` (`3/8 + 1/8`) under one rhythm overbar.
2. **Compute zero-DOM responsive geometry:** The Wave 2 layout engine aligns all four voices onto a unified rational beat grid per bar. At desktop width (`1200px`), it packs `2` systems of `4` bars; at mobile width (`360px` or `390px`), it reflows into `4` systems of `2` bars with zero horizontal overflow.
3. **Emit offline, Spotlight-ready SVG:** The SVG serializer builds clean inline HTML5 markup with zero external links and zero slashed-zero fonts. It puts each voice in a numbered staff group and places labels, slurs, dynamics, hairpins, and directions as sibling groups so CSS Spotlight dims non-solo voices cleanly in Epic 2.
4. **Enforce strict hit-map bijection:** The adapter passes the raw page geometry through the shared normalizer (`buildRenderedScore`). Every one of the `91` events, `8` bar numbers, and `4` staves per system passes coverage verification with strictly increasing horizontal anchors per voice.
5. **Parse plain numbered text back to score and commands:** Budi feeds a four-voice numbered excerpt into the linear-time parser. It checks every bar's exact rational capacity, outputs a valid score document and typed core commands, and round-trips cleanly back through the same engraver.

### Non-Negotiable Architectural Invariants

- **Notation-agnostic Go core:** Never edit any file under `pkg/core/**`. All movable-do rules live exclusively in the browser engraver package.
- **Zero default UI or bundle impact:** Never edit `web/src/editor/**` or `web/src/engraver/index.ts`. Keep the new engraver standalone so Epic 2 loads it lazily via dynamic import.
- **Engraver purity and file ceilings:** Every pure core module must stay at `<= 500` lines with zero browser globals (`window`, `document`, `getBBox`), zero cross-domain imports, and zero duplicate rational types.
- **Zero external URLs:** Omit `xmlns` on emitted inline `<svg>` tags so no production file under the engraver folder contains an external `http(s)://` URL.
- **Strict hit-map bijection:** Every rendered score must pass `buildRenderedScore` and `HitMapCoverageSpec` with `0` coverage violations across desktop and mobile widths.
- **Protected paths untouched:** Never modify `docs/ontology.cue`, goal oracle scripts, verification scripts, corpus fixtures, CI workflows, or build manifests.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1, the optional *notasi angka* lens extension sits strictly inside the engraver boundary, reading frozen notation-agnostic score contracts and producing hit-mapped SVG ready for Epic 2's lazy viewport integration.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Sari (Choir Director)** | End User | Rehearses four-part numbered scores with beat clicks and Spotlight |
| **Budi (Choral Arranger)** | Author | Writes plain numbered text converted to scores and typed commands |
| **Editor Shell (Epic 2)** | Downstream | Lazy-loads the standalone engraver behind the narrow engraver port |
| **Go Core (`pkg/core`)** | Frozen Upstream | Supplies notation-agnostic score AST and accepts typed core commands |
| **Web Contracts** | Shared Kernel | Provides frozen score, command, engraver port, and rational types |
| **SheetViewport & CSS** | Frozen Host | Mounts inline SVG and applies CSS Spotlight dimming rules |
| **Vitest & Goal Oracle** | Verification | Certifies hit-map bijection, purity ratchets, ontology, and `4/6` lift |

---

## 3. C4 Level 2 — Containers, Bounded Domains & Execution Waves

This epic executes across **two bounded domains in two ordered waves** (`domains: [notasi-angka-projection-and-parser, notasi-angka-layout-svg-and-tests]`, `domain_waves: [notasi-angka-projection-and-parser:1, notasi-angka-layout-svg-and-tests:2]`). Wave 1 merges the pure movable-do projection and text parser onto `main` first, unlocking Wave 2 layout, SVG, adapter, and full hit-map verification with zero merge overlap.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission (`state_diagram_needed: false`):** Projection, text parsing, layout calculation, and SVG serialization are pure deterministic functions behind the existing three-method `EngraverPort`, with no shared multi-domain async workflow or approval state machine. Accordingly, `04a-state-handoff.excalidraw` is intentionally omitted.

### Why Two Ordered Execution Waves

- **Explicit compile-time seam:** Wave 2 layout consumes `ProjectedNotasiScore` exported by Wave 1 projection, and Wave 2 integration tests round-trip `parseNotasiAngka` output through the engraver.
- **Disjoint file ownership:** Wave 1 and Wave 2 share zero write paths, keeping each Stage 5/6 pull request focused, independently testable, and easy to review.
- **Independent Wave 1 TDD gate:** Adding a dedicated Wave 1 unit test file proves all fifteen keys, chromatic slashes, rational overbars, parser grammar, and DoS limits before Wave 1 merges.

### Bounded Domain Ownership Matrix

| Wave & Domain | Exclusive Write Paths | Primary Deliverable |
| :--- | :--- | :--- |
| **W1: `notasi-angka-projection-and-parser`** | `web/src/engraver/core/notasiAngkaProjection.ts`, `web/src/engraver/core/notasiAngkaParser.ts`, `web/src/engraver/__tests__/notasiAngkaProjectionParser.test.ts` | Movable-do projection, `O(n)` EBNF text parser, and Wave 1 unit suite |
| **W2: `notasi-angka-layout-svg-and-tests`** | `web/src/engraver/core/notasiAngkaLayout.ts`, `web/src/engraver/core/notasiAngkaSvg.ts`, `web/src/engraver/notasiAngkaEngraver.ts`, `web/src/engraver/__tests__/notasiAngkaLens.test.ts` | Zero-DOM layout, XSS-safe Spotlight SVG, `EngraverPort` adapter, and `4/6` oracle suite |

**Read-Only References:** `web/src/contracts/{engraver,score,commands,rational}.ts`, `web/src/engraver/core/{errors,keySignature,spanIndex,validate,renderConfig,hitMapNormalizer,hitMapCoverageSpec,directions}.ts`, `web/src/editor/adapters/demoAbideWithMe.json`, and `web/src/styles/editor.css`.

**Must Never Touch:** `pkg/core/**`, `web/src/contracts/**`, `web/src/engraver/index.ts`, `web/src/engraver/verovioEngraver.ts`, `web/src/editor/**`, `web/e2e/**`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes `bizwf ontology check --json` cleanly (`240` checked files, `0` diagnostics). Every file added in Epic 1 belongs strictly to the existing `web_engraver` domain (`path: "web/src/engraver"`, `allowed_imports: ["web_contracts"]`).

| Ontology Domain | Declared `allowed_imports` | Epic 1 Compliance |
| :--- | :--- | :--- |
| **`web_engraver`** | `["web_contracts"]` | Hosts all four pure core modules, adapter, and tests |
| **`web_contracts`** | `[]` | Read-only shared kernel (`Rational`, `ScoreDTO`, `Command`, `EngraverPort`) |
| **`web_editor` & siblings** | Existing boundaries | Zero production edits and zero cross-domain TS imports |
| **`pkg/core/*`** | Pure Go boundaries | Completely untouched; zero *notasi* identifiers |

**Test Fixture Boundary Hygiene:** Inside `notasiAngkaLens.test.ts`, load `demoAbideWithMe.json` via `readFileSync` relative to `__dirname` rather than a static TypeScript `import` from `../../editor/...`. This guarantees zero cross-domain import edges in both Vitest boundary checks and static ontology scans.

*(Non-blocking follow-up note outside this goal's forbidden-path guardrail: `NotasiAngkaEngraver` may later be cataloged as an entity in `docs/ontology.cue` alongside `VerovioEngraver`.)*

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`):** Projection, parsing, beat-grid layout, and SVG serialization remain pure deterministic functions with zero DOM, timer, network, or file-system dependencies.
- **Cognitive complexity & LOC budgets (`COMPLEXITY_OVERLOAD`):** Splitting the lens across four cohesive core modules keeps each file near `280`–`430` lines (well below the `500` LOC ceiling), keeps functions concise (`<= 50` LOC) with shallow guard clauses (`nesting <= 3`), and avoids bloated switch soup.
- **Consumer-owned narrow ports (`FAT_INTERFACE`):** `NotasiAngkaEngraver` implements the existing three-method `EngraverPort` (`init`, `render`, `dispose`) with zero new port methods or leaky helper exports.
- **Parse-don't-validate (`LEAKY_BOUNDARY`):** `NotasiAngkaEngraver.render` validates `RenderConfig` and `ScoreDTO` once at entry via `RenderConfig.fromOptions` and `validateEngraverInput`, and `parseNotasiAngka` validates every produced score through `validateEngraverInput` before returning `{ ok: true }`.
- **Reuse existing core specs:** Import `Rational`, `KeySignatureSpec`, `SpanIndex`, `computeMidiPitch`, `isValidPitchInRange`, `validateEngraverInput`, `RenderConfig`, `EngraverError`, and `buildRenderedScore` directly instead of duplicating logic.

---

## 5. Frozen Cross-Domain Contracts

### 5.1 Wave 1 — `notasi-angka-projection-and-parser`

#### A. Movable-Do Projection Contract (`web/src/engraver/core/notasiAngkaProjection.ts`)

Wave 1 freezes the pure projection entry point and immutable data model consumed by Wave 2 layout:

```ts
export type ChromaticSlash = "none" | "raised" | "lowered" | "double-raised" | "double-lowered";

export interface ProjectedDigit {
  readonly degree: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly octaveOffset: number; // 0 undotted, >0 dots above, <0 dots below
  readonly slash: ChromaticSlash;
}

export type ProjectedSlotKind = "note" | "chord" | "rest" | "sustain";

export interface ProjectedSlot {
  readonly slotKey: string;
  readonly ownerEventId: string;
  readonly kind: ProjectedSlotKind;
  readonly onset: Rational;
  readonly duration: Rational;
  readonly digits: readonly ProjectedDigit[]; // empty for rest/sustain; top-to-bottom for chords
  readonly overbarLevel: 0 | 1 | 2 | 3;
  readonly isPrimary: boolean;
}

export interface ProjectedOverbarGroup {
  readonly level: 1 | 2 | 3;
  readonly startSlotKey: string;
  readonly endSlotKey: string;
  readonly startOffset: Rational;
  readonly endOffset: Rational;
}
```

```ts
export interface ProjectedEvent {
  readonly eventId: string;
  readonly kind: "note" | "chord" | "rest";
  readonly onset: Rational;
  readonly duration: Rational;
  readonly isGrace: boolean;
  readonly graceKind?: GraceKind;
  readonly isTiedContinuation: boolean;
  readonly primarySlot: ProjectedSlot;
  readonly sustainSlots: readonly ProjectedSlot[];
  readonly lyrics: readonly LyricDTO[];
  readonly articulations?: readonly ArticulationKind[];
  readonly fermata?: FermataKind;
  readonly ornaments?: readonly OrnamentKind[];
  readonly tuplet?: TupletMetaDTO;
}

export interface ProjectedVoice {
  readonly voiceId: string;
  readonly layerN: LayerN;
  readonly events: readonly ProjectedEvent[];
  readonly overbarGroups: readonly ProjectedOverbarGroup[];
}

export interface ProjectedMeasure {
  readonly measureId: string;
  readonly measureIndex: number;
  readonly measureNumber: number;
  readonly isPickup: boolean;
  readonly capacity: Rational;
  readonly timeSignature: TimeSignature;
  readonly beatUnit: Rational;
  readonly keySignature: KeySignature;
  readonly keyChangeLabel: string | null;
  readonly barlineLeft?: BarlineStyle;
  readonly barlineRight?: BarlineStyle;
  readonly repeatTimes?: number;
  readonly volta?: VoltaMetaDTO;
  readonly unifiedOffsets: readonly Rational[];
  readonly staves: readonly ProjectedMeasureStaff[];
}

export function formatDoKeyLabel(keySig: KeySignature): string;
export function projectPitchToNotasiDigit(pitch: Pitch, keySpec: KeySignatureSpec): ProjectedDigit;
export function projectScoreToNotasiAngka(score: ScoreDTO): ProjectedNotasiScore;
```

- **Relative movable-do & 15 keys:** Map `fifths` (`-7..+7`) deterministically to relative major `do` (`Cb` through `C#`). Format major headers as `do = <Major>` and minor headers as `do = <Major> (la = <Minor>)`. Emit `keyChangeLabel` on any measure after index `0` that declares a `keySignature`.
- **Diatonic octave anchor & slashes:** Compute `diatonicNumber(step, octave) = octave * 7 + stepIndex` (`C=0..B=6`) with `doBaseOctave = 4` for tonics `C..G` and `3` for `A..B`. Derive `octaveOffset = Math.floor(diff / 7)` and `degree = (((diff % 7) + 7) % 7) + 1`. Compare `pitch.alter` against `KeySignatureSpec.defaultAlter(pitch.step)` to classify slashes (`+1 -> "raised"`, `-1 -> "lowered"`, `±2 -> double`).
- **Rational sustain dots, ties & overbars:** Derive `beatUnit = Rational.of(1, activeTimeSignature.beatType)`. Split notes/rests across beat boundaries and split `3/4`-beat or `3/8`-beat sub-beats into half + quarter sustain dots. Query `SpanIndex.isTiedContinuation(eventId)` so tied continuations emit a primary `"sustain"` slot inside their own `ProjectedEvent` and keep their AST `eventId`. Group maximal contiguous runs per `onset.bucketIndex(beatUnit)` for levels `1..3` (`[1/2, 1)` or `1/3` -> `1` bar; `[1/4, 1/2)` -> `2`; `< 1/4` -> `3`).
- **Unified measure offsets & spans:** Emit sorted deduplicated `unifiedOffsets` across all staves and voices in each measure, plus a flat `ProjectedSpans` table (`slurs`, `dynamics`, `hairpins`, `directions` indexed by `staffN` and event IDs).

#### B. Pure *Notasi Angka* Text Parser Contract (`web/src/engraver/core/notasiAngkaParser.ts`)

```ts
export interface NotasiParseError {
  readonly code:
    | "ErrInputLimitExceeded"
    | "ErrSyntax"
    | "ErrInvalidHeader"
    | "ErrUnknownPart"
    | "ErrMeasureCapacity"
    | "ErrPitchRange"
    | "ErrBeamDepth"
    | "ErrScoreValidation";
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

export type ParseNotasiAngkaResult =
  | { readonly ok: true; readonly score: ScoreDTO; readonly commands: readonly Command[] }
  | { readonly ok: false; readonly errors: readonly NotasiParseError[] };

export function parseNotasiAngka(input: string): ParseNotasiAngkaResult;
```

- **Supported grammar:** Parses headers (`title:`, `composer:`, `do = <Key>` with optional `(la = <Minor>)`, `time: N/D`, `tempo: BPM`), part lines (`S:`, `A:`, `T:`, `B:`, `M:`, `V1:`..`V4:`), barlines (`|`, `||`, `|:`, `:|`, `:||:`), degrees `1`–`7`, slashes `/` and `\`, octave suffixes `'`/`''` and `,`/`,,`, rests `0`, intra-bar sustain `.`, cross-bar tied leading `.` (emitting a `TieSpanDTO`), parenthesized subdivisions `(...)` up to depth `3`, curly slurs `{...}`, and verse lyrics `L:` / `L1:`..`L4:` with optional `(PartTag)`.
- **Security & DoS bounds:** Use an `O(n)` single-pass character tokenizer and depth-bounded recursive-descent parser with zero backtracking regexes and `Map`-only lookups (blocking `__proto__`, `constructor`, `prototype`). Enforce hard caps: `65_536` characters, `2_000` lines, `12` parts, `256` measures, `64` events per bar-voice, `8_192` total events, `4` lyric verses, `3` subdivision levels, and MIDI `21..108`.
- **Canonical dual output:** Mint deterministic IDs (`m_`, `p_`, `s_`, `v_`, `e_`, `t_`, `sl_`), run `validateEngraverInput(score)` before returning `ok: true`, and emit replayable typed commands (`InitEnsemblePreset`, optional `AddPart`, `SetBarline`, `PutEvent`, `SetEventLyrics`, `AddSpan`).

---

### 5.2 Wave 2 — `notasi-angka-layout-svg-and-tests`

#### A. Zero-DOM Responsive Layout Contract (`web/src/engraver/core/notasiAngkaLayout.ts`)

```ts
export function layoutNotasiAngkaScore(
  projected: ProjectedNotasiScore,
  config: RenderConfig
): NotasiLayoutDocument;
```

- **1:1 pixel `viewBox` & overflow guarantee:** Compute `pageWidth = Math.max(1, Math.floor(config.pageWidthPx))` and guarantee `page.width <= config.pageWidthPx` across desktop (`1200–1440px`) and mobile (`360–390px`) widths. Support `continuous` (default single tall page) and `paginated` (page-height chunked with globally contiguous `systemIndex`) modes plus `config.scale`.
- **Responsive system packing:** Pack up to `4` measures per system on desktop (`[4, 4]` on *Abide With Me*) and `2` measures per system on mobile (`[2, 2, 2, 2]` at `360px` and `390px`), balancing trailing single-bar orphans and scaling measure widths proportionally so right edges never exceed `pageWidth`.
- **Beat-grid & hit-box precision:** Align all staves in a measure on `measure.unifiedOffsets`. Emit one `RawEventGeometry` per AST `eventId` with strictly monotonic `anchorX` per `(measureId, staffId, voiceId)`: offset consecutive grace notes left of their principal note, place multi-voice layers (`layerN: 1..4`) on stacked sub-rows, keep `mNumBBox === null` on pickup bar `0`, and keep numbered `mNumBBox` at least `6px` above Staff `1` with `>= 24px` inter-system vertical margin.
- **Compact archival header:** Reserve a `30px` header strip on page `0` for `do = <Key>` (left) and meter/tempo (right), avoiding duplication with `EngravedScoreHeaderView`'s title and composer block.

#### B. Offline-Safe Spotlight SVG Contract (`web/src/engraver/core/notasiAngkaSvg.ts`)

```ts
export function renderNotasiAngkaPages(layout: NotasiLayoutDocument): readonly RawPageGeometry[];
```

- **Zero external URLs:** Emit `<svg viewBox="0 0 W H" width="W" height="H" data-lens="notasi-angka">` with **no `xmlns` attribute** and zero `http(s)://` strings anywhere in the file (including comments), keeping `architectureBoundary.test.ts` green.
- **Spotlight & CSS pitfall guards:** Wrap each staff's digits, sustain dots, overbars, and lyrics inside `<g class="staff" data-n="${staffN}">`. Place `g.labelAbbr`, `g.slur`, `g.dynam`, `g.hairpin`, and `g.dir` with `data-staff="${staffN}"` strictly as **siblings outside** `g.staff[data-n]` to avoid double-dimming. Never emit `<g class="ending">` before `<g class="measure">` (render voltas as `<g class="voltaBracket">` inside `g.measure`). Emit `g.note` (with `id="${eventId}"`) for notes/chords, `g.rest` for rests, and `g.mNum` on numbered bars.
- **Offline typography & XSS hardening:** Render digits and dots in `var(--font-sans, "Plus Jakarta Sans", system-ui, -apple-system, sans-serif)` (`font-weight: 600; font-variant-numeric: tabular-nums`, never slashed-zero `JetBrains Mono`) and headers/lyrics/labels in `var(--font-score, "Newsreader", Georgia, serif)`. Strip C0/DEL control characters, escape `&`, `<`, `>`, `"`, `'`, validate every coordinate via `Number.isFinite`, and allow only safe SVG tags (`<svg>`, `<title>`, `<style>`, `<g>`, `<text>`, `<line>`, `<path>`, `<circle>`, `<rect>`).

#### C. Standalone Lazy-Loadable Adapter (`web/src/engraver/notasiAngkaEngraver.ts`)

```ts
export interface NotasiAngkaEngraverDeps {
  readonly now?: () => number;
}

export class NotasiAngkaEngraver implements EngraverPort {
  constructor(deps?: NotasiAngkaEngraverDeps);
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}

export function createNotasiAngkaEngraver(deps?: NotasiAngkaEngraverDeps): EngraverPort;
```

- **Lifecycle parity with `VerovioEngraver`:** Track `"Uninitialized" | "Ready" | "Disposed"`. `init()` resolves immediately and idempotently, rejecting with `ErrEngraverDisposed` after `dispose()`. `render()` throws `ErrEngraverNotReady` before `init()`, `ErrEngraverDisposed` after `dispose()`, and `ErrInvalidScoreInput` on invalid options or `validateEngraverInput(score)` failures. Failed renders leave state `"Ready"`.
- **Pipeline & hit-map enforcement:** Execute `RenderConfig.fromOptions` -> `validateEngraverInput` -> `projectScoreToNotasiAngka` -> `layoutNotasiAngkaScore` -> `renderNotasiAngkaPages` -> `buildRenderedScore(score, rawPages, durationMs)`. Never re-export from `web/src/engraver/index.ts`.

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 1 |
| :--- | :--- |
| **Pure Core vs. Impure Shell** | Zero DOM, browser, Verovio, or network calls inside `engraver/core` |
| **Explicit Dependencies (12-Factor II)** | Zero new npm or Go dependencies; `package.json` and `go.mod` untouched |
| **Stateless Determinism (12-Factor VI)** | Identical outputs in Node Vitest, workers, and browser for fixed inputs |
| **Explicit Cross-Wave Contract** | Wave 2 imports only frozen projection/parser exports from Wave 1 |
| **Disjoint Wave Ownership (12-Factor Agent)** | Wave 1 merges cleanly before Wave 2 executes with zero file overlap |
| **Machine-Checkable Oracles** | Vitest, `architectureBoundary`, ontology check, and `4/6` goal oracle |

---

## 7. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Goal Oracle** | `4/6` checks (`66.67%`) | Checks 1–4 `PASS` |
| **Core File Ceiling** | `280`–`430` LOC per file | `<= 500` LOC (`architectureBoundary`) |
| **Render Latency** | `< 15 ms` on *Abide With Me* | `< 50 ms` deterministic Node render |
| **Mobile Fit** | `page.width <= 360px` / `390px` | Zero horizontal overflow |
| **Hit-Map Coverage** | `91/91` AST events (`100%`) | `0` `HitMapCoverageSpec` errors |
| **Default Entry Delta** | `0 B` (`index.ts` untouched) | `0` static edges from `editor/**` |

### Mandatory Stage 6 Verification Gates

1. **Wave 1 Gate (`notasi-angka-projection-and-parser`):** `npm --prefix web run typecheck`, `npx --prefix web vitest run src/engraver/__tests__/notasiAngkaProjectionParser.test.ts src/engraver/__tests__/architectureBoundary.test.ts`, and `bizwf ontology check --json` exit `0`.
2. **Wave 2 Lens & Hit-Map Gate (`notasi-angka-layout-svg-and-tests`):** `npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts` proves `91/91` *Abide With Me* SATB hit-boxes at desktop (`1200px`) and mobile (`360px`, `390px`) widths, projection/parser edge cases, SVG XSS hardening, and lifecycle errors.
3. **Full Web & Go Regression Gate:** `npm --prefix web run typecheck`, `npm --prefix web run test` (including `architectureBoundary.test.ts`), and `go test -race -count=1 ./pkg/core/...` pass with `0` errors.
4. **Frozen Goal Oracle & Charter Proof Gate:** `./scripts/goal-notasi-angka-oracle.sh` passes Checks 1–4 (`4/6`, `BIZWF_ORACLE_METRIC=66.67`), and `git diff --name-only` stays strictly inside `web/src/**` and `docs/epics/**`.

---

## 8. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B layer separation (`AGENTS.md` Section 1):** Pure Go symbolic core (`pkg/core`) stays untouched and notation-agnostic; Western staff engraving stays delegated to Verovio WASM behind `EngraverPort`.
- **Optional lens isolation (`AGENTS.md` Section 1.3):** *Notasi angka* ships strictly as an optional standalone `EngraverPort` lens with zero default UI footprint and zero entry-barrel re-exports.
- **Ontology boundaries (`docs/ontology.cue`):** All new files live inside `web_engraver` (`allowed_imports: ["web_contracts"]`) with zero schema edits and zero cross-domain imports.
- **Clean repository conventions (`AGENTS.md` Section 2):** All specs live under `docs/epics/notasi-angka-engraver-lens-and-parser/` as plain Markdown and paired Excalidraw v2 scenes with zero proprietary YAML frontmatter.

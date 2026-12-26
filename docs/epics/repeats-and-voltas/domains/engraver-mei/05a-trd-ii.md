# 05a. TRD II — Domain & Essential Complexity Design (`engraver-mei`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Domain:** `engraver-mei` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`)  
> **Upstream Gates Verified:** `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved`), `03c-test-fixtures.md` (`approved` by `qa-agent`), `docs/ontology.cue` (frozen read-only law), `AGENTS.md` (`04b` not active)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a`/`02b`/`01`: barline, repeat, and volta validation, contiguous measure grouping, and MEI 5.0 serialization are stateless projections over immutable `MeasureMetaDTO` values; `EngravingSession` introduces zero new lifecycle states)*  
> **Owner:** `tech-lead-domain` (`engraver-mei`)  
> **Downstream Consumers:** `swe-agent` (`engraver-mei`), `web-editor-repeats` (Wave 3), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-9`, `AC-10` (`F-09A`–`F-09D`, `F-09N1`–`F-09N3`, `F-10A`, `F-10N1`–`F-10N2`, Mutants `M-19`, `M-20`, `M-21`)

---

## In Three Sentences

Today `web/src/contracts/score.ts` and `web/src/engraver/` model no structural barlines, repeat signs, or volta endings, so `MeiSerializer` emits plain measures only and `pillar:repeats-voltas` stays blocked on missing MEI `rptstart`, `rptend`, and `<ending` markup. This design widens `MeasureMetaDTO` with backward-compatible optional `barlineLeft`, `barlineRight`, `repeatTimes`, and grouped `volta` fields, introduces a pure `web/src/engraver/core/repeats.ts` module owning Go-core validation parity and contiguous `<ending>` run grouping, and upgrades `MeiSerializer` to emit MEI 5.0 barlines, grouped `<ending>` containers, and warning-free mid-score `<scoreDef>` placement. All Western repeat-dot, merged back-to-back barline, and volta-bracket layout remains delegated to vendored Verovio 4.5.1 WASM with zero warnings, 100% 1:1 `eventId` hit-map bijection, and zero changes to `docs/ontology.cue`, `core/ports.ts`, or sibling domains.

### At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/contracts/{score,index}.ts`, `web/src/engraver/**` |
| **New Pure Core Module** | `web/src/engraver/core/repeats.ts` (`RepeatVoltaSpec`, `VoltaEndingSpec`, `SectionRun`, `groupSectionRuns`) |
| **MEI Barline Encoding** | Literal `rptstart`, `rptend`, `rptboth`, `dbl`, `end` mapped directly in `meiSerializer.ts` |
| **MEI Volta Encoding** | Grouped `<ending n="..." lendsym="angledown" rendsym="angledown\|none">` directly in `meiSerializer.ts` |
| **Mid-Score `<scoreDef>`** | Emitted before `<ending>` on a volta's opening bar, and inside `<ending>` on subsequent bars |
| **Hard LOC & ISP Caps** | `validate.ts < 420` LOC, `meiSerializer.ts <= 500` LOC, `ports.ts <= 4` methods, `state_diagram_needed: false` |

---

## 1. First-Principles Domain Invariants

The `engraver-mei` domain projects a notation-agnostic semantic `ScoreDTO` (v2.0) — now extended on `MeasureMetaDTO` with optional orthogonal structural barlines, repeat counts, and grouped volta endings — into deterministic MEI 5.0 XML for vendored `verovio@4.5.1` WASM plus a 100% 1:1 root-`viewBox` spatial hit-map, with **zero custom Western barline or volta-bracket SVG geometry** (`AGENTS.md` §1.3) and **zero AST mutation**.

### 1.1 Irreducible Domain Invariants (`EMI-1` – `EMI-7`)

1. **`EMI-1` — Canonical Barline, Repeat & Volta Validation Parity (`AC-9`, `F-09N1`, kills `M-19`):**  
   `EngraverInputSpec` (delegating to `RepeatVoltaSpec.validateMeasureMap`) MUST enforce exact parity with pure-Go `pkg/core/score/validate.go` (`HeaderSpec`):
   - **`barlineLeft` placement:** When defined and non-empty (`""` treated as regular), MUST be `"repeat-start"` or `"double"`. Rejects `"final"`, `"repeat-end"`, `"repeat-both"`, or unknown strings.
   - **`barlineRight` placement:** When defined and non-empty (`""` treated as regular), MUST be `"double"`, `"final"`, `"repeat-end"`, or `"repeat-both"`. Rejects `"repeat-start"` or unknown strings.
   - **`repeatTimes` bounds & coupling:** When `undefined` or `0`, represents default two passes and is valid on any barline. When non-zero, MUST be an integer in `[2..16]` AND `barlineRight` MUST be `"repeat-end"` or `"repeat-both"`. Rejects `1`, `17`, negative/non-integer values, or non-zero `repeatTimes` on regular, `"double"`, or `"final"` barlines.
   - **`volta` payload validity:** When `meta.volta !== undefined`:
     - Must be a non-null object.
     - `groupId` MUST be a non-empty, non-whitespace string (`groupId.trim().length > 0`).
     - `numbers` MUST be a non-empty array of strictly ascending integers in `[1..16]` (enforcing sorted, unique, positive bounds simultaneously).
     - Optional `text` MUST be a string when defined; optional `openRight` MUST be a boolean when defined.
   - **Measure-map volta contiguity & equality:** All measures in `score.measureMap` sharing a `volta.groupId` MUST form a single contiguous run with identical `numbers`, identical normalized `text` (`(a.text ?? "") === (b.text ?? "")`), and identical normalized `openRight` (`Boolean(a.openRight) === Boolean(b.openRight)`). Re-opening a previously closed `groupId` or mismatching metadata within the same `groupId` fails `EngraverInputSpec`.
   - **Backward compatibility:** Omitting `barlineLeft`, `barlineRight`, `repeatTimes`, and `volta` remains 100% valid and produces byte-identical MEI XML to Slice 4.

2. **`EMI-2` — Direct MEI 5.0 Barline Attribute Emission & Corpus Oracle Locality (`AC-9`, `F-09A`, `F-09N2`, kills `M-19`):**
   - `MeiSerializer` MUST map barline styles to MEI 5.0 `<measure>` attributes directly inside `web/src/engraver/core/meiSerializer.ts` so literal strings `"rptstart"`, `"rptend"`, `"rptboth"`, `"dbl"`, and `"end"` remain in `meiSerializer.ts` (satisfying `scripts/goal-corpus-oracle.sh` Pillar 6 `pillar:repeats-voltas` and `architectureBoundary.test.ts`):
     - `barlineLeft`: `"repeat-start"` → `left="rptstart"`, `"double"` → `left="dbl"`, omitted/empty → no `left` attribute.
     - `barlineRight`: `"repeat-end"` → `right="rptend"`, `"repeat-both"` → `right="rptboth"`, `"double"` → `right="dbl"`, `"final"` → `right="end"`, omitted/empty → no `right` attribute.
   - **Adjacent back-to-back repeat barlines (`F-09N2`):** When bar `k` has `right="rptend"` and bar `k+1` has `left="rptstart"`, emit each bar's attribute independently; vendored Verovio 4.5.1 merges them automatically into thin-thick-thin double-dotted repeat barlines with `0` warnings.
   - **No invalid MEI `repeatTimes` attribute:** `repeatTimes` is validated by `RepeatVoltaSpec` for Go-core parity and playback semantics, but MUST NOT emit an invented MEI attribute on `<measure>` (preventing Verovio schema warnings).

3. **`EMI-3` — Grouped `<ending>` Containers & Bracket Hook Semantics (`AC-9`, `F-09B`, `F-09N3`, kills `M-20`):**
   - Contiguous measures sharing a `volta.groupId` MUST wrap in **exactly one** `<ending n="..." lendsym="angledown" rendsym="angledown|none">...</ending>` container emitted directly in `meiSerializer.ts` (never one `<ending>` per bar — e.g., Schumann's 4-bar 1st ending `m48..m51` emits strictly **1** `<ending>`).
   - **Label `n` formatting:** Uses XML-escaped trimmed `volta.text` when provided and non-empty; otherwise formats `numbers.map((n) => `${n}.`).join(", ")` (e.g., `[1]` → `"1."`, `[2]` → `"2."`, `[1, 2]` → `"1., 2."`).
   - **Hook symbols:** `lendsym` is always `"angledown"`; `rendsym` is `"none"` when `volta.openRight === true` (open `discontinue` bracket) and `"angledown"` otherwise (closed `stop` bracket).

4. **`EMI-4` — Warning-Free Mid-Score `<scoreDef>` Placement Around `<ending>` (`AC-9`, `F-09C`):**
   - When `i > 0` and `measureMap[i]` declares a `keySignature` or `timeSignature` change:
     - **Case 1 (Opening bar of an `<ending>` run):** Emit `<scoreDef .../>` immediately **before** `<ending ...>` as a direct child of `<section>`.
     - **Case 2 (Subsequent bar inside a multi-bar `<ending>` run):** Emit `<scoreDef .../>` **inside** `<ending>` immediately before that `<measure>`.
   - Both placements update `BarAccidentalState` and `activeTs` in exact chronological bar order and compile with **`0` Verovio 4.5.1 log warnings**.

5. **`EMI-5` — Strict 1:1 Hit-Map Bijection & Zero Wrapper Pollution (`AC-10`, `F-10A`, `F-10N1`, `F-10N2`, kills `M-21`):**
   - Every AST measure and event inside an `<ending>` retains its exact `xml:id` (`measureId` / `eventId`).
   - Verovio's `<g class="ending systemMilestone">`, `<g class="voltaBracket">`, and `<g class="barLine">` elements NEVER pollute `rendered.events` or `rendered.measures` (`rendered.events.size === totalAstEvents` and `rendered.measures.size === score.measureMap.length`).
   - Every `EventHitBox` and `MeasureHitBox` has positive finite `bbox` (`width > 0 && height > 0`), `contentStartX <= contentEndX` even when both left and right repeat `g.barLine` groups exist on the same measure, and strictly monotonically increasing `anchorX` per voice.
   - Zero hand-drawn SVG repeat dots, barlines, or volta brackets outside Verovio's output (`F-10N2`).

6. **`EMI-6` — Unpoisoned Error Rollback (`EngravingSession`):**
   - Rejecting an invalid barline/repeat/volta `ScoreDTO` with `EngraverError("ErrInvalidScoreInput", ...)` leaves `EngravingSession` in `Ready` state with the warm Verovio toolkit unpoisoned for subsequent valid renders.

7. **`EMI-7` — Ontology, Contract Partition & LOC Ratchets (`AC-9`, `F-09D`):**
   - Exclusive write scope: `web/src/contracts/score.ts`, `web/src/contracts/index.ts`, and `web/src/engraver/**`. Never touch `commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, `web/src/playback/**`, `web/src/editor/**`, `pkg/**`, or `docs/ontology.cue`.
   - `web/src/engraver/core/**` stays 100% pure (`0` DOM, `0` WASM, `0` Verovio, `0` adapter/sibling imports), every core file `<= 500` LOC (`meiSerializer.ts <= 500` LOC), `validate.ts` and `hitMapCoverageSpec.ts` strictly `< 420` LOC, `core/ports.ts` untouched (`<= 4` methods/interface), and `Rational` never duplicated.

### 1.2 Pure State Transitions ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{EngraverError}$)

No new lifecycle state machine is introduced (`state_diagram_needed: false`):
- **`EngravingSession` (`core/session.ts`):** Unchanged lifecycle (`Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed`, plus `InitFailed` retry and unpoisoned `abortRender()` rollback when `EngraverInputSpec` rejects malformed barline/volta inputs).
- **Stateless Projection:** `RepeatVoltaSpec.validateMeasureMap(...)`, `groupSectionRuns(measureMap)`, `VoltaEndingSpec.toMeiAttrs(...)`, and `MeiSerializer.serialize(ScoreDTO) -> MeiDocument | EngraverError` are 100% pure deterministic functions over immutable DTOs.

---

## 2. Essential Complexity (Pure Domain Core)

All barline/volta validation, contiguous `<ending>` grouping, hook/label formatting, and MEI 5.0 XML serialization live inside **`web/src/engraver/core/`** with zero browser/WASM/I/O imports:

```text
web/src/contracts/
  score.ts                    # UPGRADED: BarlineStyle, VoltaMetaDTO + optional MeasureMetaDTO fields
  index.ts                    # UPGRADED: re-export BarlineStyle, VoltaMetaDTO

web/src/engraver/
  core/                       # PURE DOMAIN CORE (0 DOM, 0 WASM, 0 Verovio, <= 500 LOC/file)
    repeats.ts                # NEW (~175 LOC): RepeatVoltaSpec, VoltaEndingSpec, SectionRun, groupSectionRuns
    validate.ts               # UPGRADED (~378 LOC, < 420 cap): delegates MeasureMap barline/volta check to RepeatVoltaSpec
    meiSerializer.ts          # UPGRADED (~478 LOC, <= 500 cap): literal rptstart/rptend/rptboth/dbl/end & grouped <ending>
    accidentals.ts | beaming.ts | clef.ts | duration.ts | errors.ts | expression.ts |
      hitMapCoverageSpec.ts | hitMapNormalizer.ts | keySignature.ts | metricContext.ts |
      ports.ts | renderConfig.ts | session.ts | spanIndex.ts | tupletGrace.ts  # UNCHANGED (preserved)
  adapters/
    svgDomGeometryExtractor.ts | verovioLoader.ts | verovioToolkitAdapter.ts  # UNCHANGED (verified by tests)
  verovioEngraver.ts          # UNCHANGED facade implementing EngraverPort
  index.ts                    # UPGRADED: re-exports RepeatVoltaSpec, VoltaEndingSpec, groupSectionRuns, SectionRun
```

### 2.1 Core Module & Algorithm Designs

#### A. `RepeatVoltaSpec`, `VoltaEndingSpec` & `groupSectionRuns` (`web/src/engraver/core/repeats.ts`, ~175 LOC)

Cohesive pure module keeping `validate.ts < 420` LOC (374 LOC today) and `meiSerializer.ts <= 500` LOC (450 LOC today):

1. **`RepeatVoltaSpec` (Immutable Value Object):**
   - Allowed sets:
     - `LEFT_BARLINE_STYLES = new Set(["repeat-start", "double"])`
     - `RIGHT_BARLINE_STYLES = new Set(["double", "final", "repeat-end", "repeat-both"])`
     - `RIGHT_REPEAT_STYLES = new Set(["repeat-end", "repeat-both"])`
   - `static validateMeasure(meta: MeasureMetaDTO, index: number, reasons: string[]): void` (flat guard clauses, `nesting <= 3`):
     - Reads raw `(meta as { barlineLeft?: unknown; barlineRight?: unknown; repeatTimes?: unknown; volta?: unknown })`.
     - If `barlineLeft !== undefined && barlineLeft !== ""`: requires `typeof barlineLeft === "string" && LEFT_BARLINE_STYLES.has(barlineLeft)`.
     - If `barlineRight !== undefined && barlineRight !== ""`: requires `typeof barlineRight === "string" && RIGHT_BARLINE_STYLES.has(barlineRight)`.
     - If `repeatTimes !== undefined && repeatTimes !== 0`:
       - Requires `typeof repeatTimes === "number" && Number.isInteger(repeatTimes) && repeatTimes >= 2 && repeatTimes <= 16`.
       - Requires `typeof barlineRight === "string" && RIGHT_REPEAT_STYLES.has(barlineRight)`.
     - If `volta !== undefined`: delegates to `validateVoltaMeta(meta.measureId, index, volta, reasons)`:
       - Rejects non-object/null; requires trimmed non-empty string `groupId`.
       - Requires non-empty `numbers` array where every element is an integer in `[1..16]` and strictly greater than `prev` (sorted + unique).
       - Rejects non-string `text` when defined and non-boolean `openRight` when defined.
   - `static validateMeasureMap(measureMap: readonly MeasureMetaDTO[], reasons: string[]): void`:
     - Single linear scan tracking `closedGroups: Set<string>`, `activeGroupId: string | null`, and `activeVolta: VoltaMetaDTO | null`.
     - Validates each bar via `validateMeasure(meta, i, reasons)`.
     - Enforces contiguity (never re-open a `groupId` in `closedGroups`) and metadata equality (`numbersEqual`, `(a.text ?? "") === (b.text ?? "")`, `Boolean(a.openRight) === Boolean(b.openRight)`) across adjacent bars sharing `activeGroupId`.
   - Instance methods via `RepeatVoltaSpec.fromMeasureMeta(meta: MeasureMetaDTO)`:
     - `leftBarlineStyle(): LeftBarlineStyle | null` (`"repeat-start" | "double" | null`)
     - `rightBarlineStyle(): RightBarlineStyle | null` (`"double" | "final" | "repeat-end" | "repeat-both" | null`)
     - `hasRepeat(): boolean` (`left === "repeat-start" || right === "repeat-end" || right === "repeat-both"`)
     - `repeatCount(): number | null` (returns `repeatTimes` when `>= 2`, else `2` when right side is repeat-end/repeat-both, else `null`)
     - `voltaGroupId(): string | null`

2. **`VoltaEndingSpec` (Immutable Value Object):**
   - Constructed via `VoltaEndingSpec.fromVoltaMeta(volta: VoltaMetaDTO)`:
     - Stores `groupId`, frozen copy of `numbers`, normalized `text: string | null` (`trimmed.length > 0 ? trimmed : null`), and `openRight: boolean` (`Boolean(volta.openRight)`).
   - Domain methods:
     - `displayLabel(): string` — returns `this.text` when non-null, else `this.numbers.map((n) => `${n}.`).join(", ")`.
     - `leftHookSym(): "angledown"` — always `"angledown"`.
     - `rightHookSym(): "angledown" | "none"` — `"none"` when `this.openRight` is `true`, else `"angledown"`.
     - `toMeiAttrs(escapeAttr: (v: string) => string): string` — returns `n="${escapeAttr(this.displayLabel())}" lendsym="${this.leftHookSym()}" rendsym="${this.rightHookSym()}"`.

3. **`groupSectionRuns(measureMap: readonly MeasureMetaDTO[]): readonly SectionRun[]`:**
   - Single linear pass folding `measureMap` into an ordered array of:
     - `{ kind: "measure", index }` for measures without `volta`, and
     - `{ kind: "ending", spec: VoltaEndingSpec.fromVoltaMeta(first.volta), indices }` for each maximal contiguous run sharing `volta.groupId`.

#### B. `EngraverInputSpec` Wiring (`web/src/engraver/core/validate.ts`, ~378 LOC, `< 420` cap)
- Import `RepeatVoltaSpec` from `./repeats`.
- Inside `validateMeasureMap(score, reasons)`, invoke `RepeatVoltaSpec.validateMeasureMap(score.measureMap, reasons)` once per score. Net delta: +3 LOC (~377 LOC total, safely `< 420` LOC).

#### C. `MeiSerializer` Barline & Grouped `<ending>` Serialization (`web/src/engraver/core/meiSerializer.ts`, ~478 LOC, `<= 500` cap)
1. **Direct literal MEI barline maps (satisfying `pillar:repeats-voltas` & `architectureBoundary.test.ts`):**
   ```ts
   const MEI_LEFT_BARLINE: Readonly<Record<LeftBarlineStyle, string>> = {
     "repeat-start": "rptstart",
     double: "dbl",
   };

   const MEI_RIGHT_BARLINE: Readonly<Record<RightBarlineStyle, string>> = {
     double: "dbl",
     final: "end",
     "repeat-end": "rptend",
     "repeat-both": "rptboth",
   };
   ```
2. **Extract concise `buildMidScoreDefXml` helper** so both regular measures, opening volta bars (emitted **before** `<ending>`), and inner multi-bar volta bars (emitted **inside** `<ending>`) share identical `keysig` + `meter.count`/`meter.unit` + `BarAccidentalState` update logic without duplicating lines.
3. **Iterate `groupSectionRuns(score.measureMap)` inside `serialize(score)`:**
   - For `run.kind === "measure"`: emit optional mid-score `<scoreDef>` then `serializeMeasure(...)`.
   - For `run.kind === "ending"`:
     - Emit optional mid-score `<scoreDef>` for `run.indices[0]` **before** `<ending ...>`.
     - For `pos = 0..run.indices.length - 1`: emit optional mid-score `<scoreDef>` (when `pos > 0`) then `serializeMeasure(...)` into `endingChildren`.
     - Wrap `endingChildren` in literal `` `          <ending ${run.spec.toMeiAttrs(escapeXml)}>\n${endingChildren.join("\n")}\n          </ending>` ``.
4. **Emit `left` / `right` attributes in `serializeMeasure(...)`:**
   - Construct `const rvSpec = RepeatVoltaSpec.fromMeasureMeta(meta);`, map `leftStyle` via `MEI_LEFT_BARLINE` and `rightStyle` via `MEI_RIGHT_BARLINE`, and append `${leftAttr}${rightAttr}` to `<measure xml:id="${measureIdAttr}" n="${barNum}"${metconAttr}${leftAttr}${rightAttr}>`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser SVG DOM geometry extraction and vendored Verovio 4.5.1 WASM lifecycle concerns remain isolated in `web/src/engraver/adapters/` with **zero production adapter edits required**:

### 3.1 `SvgDomGeometryExtractor` Isolation Guarantee (`adapters/svgDomGeometryExtractor.ts`)
- **Descendant `g.measure` traversal:** Verovio renders `<ending>` as `<g class="ending systemMilestone"><g class="voltaBracket">...</g></g>` alongside/wrapping `<g id="m_..." class="measure">`. Because `extractPageGeometry` queries `systemEl.querySelectorAll("g.measure")`, every measure inside an `<ending>` is discovered with its exact `measureId` and staff/layer/event hierarchy.
- **Zero wrapper pollution (`EMI-5`, kills `M-21`):** Neither `g.ending`, `g.voltaBracket`, nor `g.barLine` matches `[id].chord, [id].note, [id].rest, [id].mRest` inside `g.layer`, so `rendered.events.size === totalAstEvents` and `rendered.measures.size === score.measureMap.length` strictly.
- **Left + right repeat `g.barLine` safety (`extractContentEndX`):** On measures carrying both `left="rptstart"` and `right="rptend"`, `extractContentEndX` computes `maxBarX` across all `g.barLine` descendants, selecting the rightmost barline so `contentStartX <= contentEndX` always holds.
- Verified explicitly by new unit tests in `svgGeometryExtractor.test.ts` and offline Chromium Verovio 4.5.1 WASM tests in `gate1-multistaff-verovio.spec.ts`.

### 3.2 Unchanged Vendored Verovio 4.5.1 Runtime (`verovioLoader.ts`, `verovioToolkitAdapter.ts`, `renderConfig.ts`)
- Vendored `verovio@4.5.1` non-Humdrum WASM (`web/public/vendor/verovio/`, `0` external CDN requests) natively renders `left="rptstart"`, `left="dbl"`, `right="rptend"`, `right="rptboth"`, `right="dbl"`, `right="end"`, adjacent `rptend` + `rptstart` merging, `<ending n="..." lendsym="angledown" rendsym="angledown|none">` (single-bar and multi-bar), and mid-score `<scoreDef>` before or inside `<ending>` with **`0` log warnings** using existing `RenderConfig` options.

---

## 4. SOLID Interface Contracts & API Schemas

All interfaces strictly obey **ISP (`<= 4` methods per interface)** and **DIP (`web/src/engraver/core/ports.ts` owns all internal ports; adapters depend inward)**. Zero methods are added to `EngraverPort` or any port in `core/ports.ts`.

### 4.1 Widened Shared Score Contracts (`web/src/contracts/{score,index}.ts`)

```ts
// web/src/contracts/score.ts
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

export interface MeasureMetaDTO {
  readonly measureId: string;
  readonly index: number;
  readonly timeSignature?: TimeSignature;
  readonly capacityOverride?: Fraction;
  readonly keySignature?: KeySignature;
  readonly tempo?: Tempo;
  readonly barlineLeft?: BarlineStyle;
  readonly barlineRight?: BarlineStyle;
  readonly repeatTimes?: number;
  readonly volta?: VoltaMetaDTO;
}
```

`web/src/contracts/index.ts` re-exports `BarlineStyle` and `VoltaMetaDTO` from `./score`.

### 4.2 Domain-Owned Internal Ports (`web/src/engraver/core/ports.ts` — Unchanged, All `<= 4` Methods)

| Interface | Methods | Count | Responsibility |
| :--- | :--- | :---: | :--- |
| `EngraverPort` (`contracts/engraver.ts`) | `init`, `render`, `dispose` | `3` | Public delegated engraving facade |
| `MeiSerializerPort` | `serialize` | `1` | Pure `ScoreDTO -> MeiDocument` serialization |
| `VerovioToolkitPort` | `setOptions`, `loadData`, `getPageCount`, `renderToSVG` | `4` | Minimal Verovio WASM execution contract |
| `VerovioRuntimeLoaderPort` | `loadToolkit`, `destroyToolkit` | `2` | WASM runtime initialization and teardown |
| `SvgGeometryExtractorPort` | `extractPageGeometry`, `dispose` | `2` | Root-`viewBox` SVG DOM geometry extraction |
| `BeamBucketPolicy` | `bucketSize`, `partitionVoiceEvents` | `2` | Meter-family + grace-safe beaming strategy |
| `Specification<T>` | `isSatisfiedBy`, `failureReasons` | `2` | Composable input and hit-map predicates |

### 4.3 New Pure Module API (`web/src/engraver/core/repeats.ts`)

```ts
export type LeftBarlineStyle = "repeat-start" | "double";
export type RightBarlineStyle = "double" | "final" | "repeat-end" | "repeat-both";

export type SectionRun =
  | { readonly kind: "measure"; readonly index: number }
  | {
      readonly kind: "ending";
      readonly spec: VoltaEndingSpec;
      readonly indices: readonly number[];
    };

export class RepeatVoltaSpec {
  static validateMeasure(meta: MeasureMetaDTO, index: number, reasons: string[]): void;
  static validateMeasureMap(measureMap: readonly MeasureMetaDTO[], reasons: string[]): void;
  static fromMeasureMeta(meta: MeasureMetaDTO): RepeatVoltaSpec;
  leftBarlineStyle(): LeftBarlineStyle | null;
  rightBarlineStyle(): RightBarlineStyle | null;
  hasRepeat(): boolean;
  repeatCount(): number | null;
  voltaGroupId(): string | null;
}

export class VoltaEndingSpec {
  readonly groupId: string;
  readonly numbers: readonly number[];
  readonly text: string | null;
  readonly openRight: boolean;
  static fromVoltaMeta(volta: VoltaMetaDTO): VoltaEndingSpec;
  displayLabel(): string;
  leftHookSym(): "angledown";
  rightHookSym(): "angledown" | "none";
  toMeiAttrs(escapeAttr: (value: string) => string): string;
}

export function groupSectionRuns(
  measureMap: readonly MeasureMetaDTO[]
): readonly SectionRun[];
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `engraver-mei` |
| :--- | :--- |
| **II. Dependencies** | Zero new npm packages; vendored `verovio@4.5.1` non-Humdrum WASM (`0` external CDN URLs); Shared Kernel `Rational` imported solely from `web/src/contracts/rational.ts`. |
| **III. Config** | Layout options (`pageWidthPx`, `scale`, `layoutMode`) and `assetBaseUrl` remain injected via `EngraverOptions` and `VerovioEngraverDeps`. |
| **VI. Stateless Processes** | `RepeatVoltaSpec`, `VoltaEndingSpec`, `groupSectionRuns`, `EngraverInputSpec`, `HitMapCoverageSpec`, and `MeiSerializer` are 100% pure, deterministic, and stateless. |
| **IX. Disposability** | `EngravingSession.abortRender()` preserves the warm Verovio toolkit when invalid barline/volta DTOs fail validation; `dispose()` frees WASM memory with `0` DOM leaks. |
| **XI. Logs & Diagnostics** | Zero stray `console.log` in production code; malformed barline/volta inputs throw structured `EngraverError("ErrInvalidScoreInput", ...)`; Verovio 4.5.1 emits `0` warnings on valid repeat/volta MEI. |
| **12-Factor Agent Guardrails** | Strict write scope (`web/src/contracts/{score,index}.ts`, `web/src/engraver/**`); 1:1 `xml:id` preservation; zero edits to `docs/ontology.cue`, `commands.ts`, `playback.ts`, or sibling domains. |

### Stage 5 Code Review Rejection Gates (Enforced by `tech-lead-domain`)
Reject (`request-changes`) any `swe-agent` diff if ANY of the following holds:
1. Any file under `web/src/engraver/core/**` imports `adapters/`, `verovio`, sibling domains, or DOM globals, or exceeds `500` LOC (`validate.ts` and `hitMapCoverageSpec.ts` MUST stay `< 420` LOC).
2. Literal `"rptstart"`, `"rptend"`, `"rptboth"`, `"dbl"`, `"end"`, or `"<ending"` is moved out of `meiSerializer.ts` (breaking `scripts/goal-corpus-oracle.sh` Pillar 6 or `architectureBoundary.test.ts`).
3. Multi-bar voltas emit one `<ending>` per bar instead of one grouped `<ending>` container (`F-09N3`, `M-20`), `openRight: true` fails to emit `rendsym="none"` (`F-09B`, `M-20`), or `volta.text` is not XML-escaped.
4. Mid-score `<scoreDef>` on a volta's opening bar is placed inside `<ending>` instead of before `<ending>`, or a mid-volta `<scoreDef>` is dropped or misplaced (`F-09C`).
5. `RepeatVoltaSpec` fails to reject invalid `barlineLeft`/`barlineRight` placement, out-of-range `repeatTimes` (`1`, `17`, `-1`) or `repeatTimes` on non-repeat right barlines, invalid/unsorted/duplicate `volta.numbers`, empty `groupId`, or non-contiguous/mismatched `volta.groupId` (`F-09N1`, `M-19`).
6. Verovio 4.5.1 emits any console warning during the golden repeat/volta gate (`F-09C`, `F-10A`), `g.voltaBracket` or `g.barLine` is missing, `HitMapCoverageSpec` fails 1:1 bijection (`F-10A`, `F-10N1`, `M-21`), or any custom SVG volta/barline fallback exists (`F-10N2`).
7. Any core class is an anemic `0`-method struct, any interface in `core/ports.ts` exceeds `4` methods, `Rational` is duplicated, `bizwf ontology check` fails, or any out-of-scope/protected file is modified (`commands.ts`, `web/src/playback/**`, `web/src/editor/**`, `pkg/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`).

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain abstraction encapsulates invariants and rich behavior — **zero anemic `0`-method structs** in `web/src/engraver/core/`:

- **Aggregate Root (`EngravingSession` — `core/session.ts`):** Governs Verovio WASM initialization, `RenderConfig` option-change caching, unpoisoned error rollback (`abortRender`) on invalid barline/volta inputs, and deterministic disposal.
- **Value Objects (Immutable with Domain Methods):**
  - `RepeatVoltaSpec` (`core/repeats.ts`, **new**): Encapsulates Go-core parity validation for left/right barline placement, `repeatTimes` coupling/bounds, volta payload rules, and cross-measure `groupId` contiguity/equality (`validateMeasure`, `validateMeasureMap`, `fromMeasureMeta`, `leftBarlineStyle`, `rightBarlineStyle`, `hasRepeat`, `repeatCount`, `voltaGroupId`).
  - `VoltaEndingSpec` (`core/repeats.ts`, **new**): Encapsulates volta label formatting, open/closed bracket hook selection (`angledown` vs `none`), and escaped MEI attribute emission (`fromVoltaMeta`, `displayLabel`, `leftHookSym`, `rightHookSym`, `toMeiAttrs`).
  - `GraceTupletSpec`, `TupletGroupSpec`, `DurationSpec`, `BarAccidentalState`, `MetricContext`, `SpanIndex`, `EventExpressionSpec`, `ClefSpec`, `KeySignatureSpec`, `RenderConfig`, and Shared Kernel `Rational` (read-only from `web/src/contracts/rational.ts`): Preserved unchanged with exact rational arithmetic and zero behavioral regression.
- **Specifications (`Specification<T>` — `core/validate.ts`, `core/hitMapCoverageSpec.ts`):**
  - `EngraverInputSpec`: Composes `RepeatVoltaSpec.validateMeasureMap` with existing multistaff, 4-voice, chord, expression, grace/tuplet, and `SpanIndex` invariants before serialization.
  - `HitMapCoverageSpec`: Enforces 100% 1:1 AST-to-`MeasureHitBox` and `EventHitBox` bijection (`rendered.measures.size === score.measureMap.length`, `rendered.events.size === totalAstEvents`) with positive bounding boxes and monotonic `anchorX` inside grouped `<ending>` containers.
- **Strategy (`BeamBucketPolicy` / `MetricBeamPolicy` — `core/beaming.ts`):** Preserved behind its 2-method port injected into `MeiSerializer`.
- **Factory & Ports/Adapters (`createVerovioEngraver` / `VerovioEngraver` — `verovioEngraver.ts`):** Composes pure domain core with `VerovioWasmLoader` and `SvgDomGeometryExtractor` via constructor-injected DIP ports for deterministic Node Vitest contract suites and offline Headless Chromium Verovio 4.5.1 verification.

# 05a. TRD II — Domain & Essential Complexity Design (`engraver-mei`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Domain:** `engraver-mei` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`)  
> **Upstream Gates Verified:** `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved`), `03c-test-fixtures.md` (`approved` by `qa-agent`), `docs/ontology.cue` (frozen read-only law), `AGENTS.md` (`04b` not active)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a`/`02b`/`01`: expression validation and MEI 5.0 serialization are purely stateless projections over immutable event DTOs; `EngravingSession` and `BarAccidentalState` introduce zero new lifecycle states)*  
> **Owner:** `tech-lead-domain` (`engraver-mei`)  
> **Downstream Consumers:** `swe-agent` (`engraver-mei`), `web-editor-expression` (Wave 3), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-9`, `AC-10` (`F-09A`–`F-09C`, `F-09N1`–`F-09N3`, `F-10A`, `F-10N1`–`F-10N2`, Mutants `M-18`, `M-19`, `M-20`)

---

## In Three Sentences

Today `web/src/contracts/score.ts` and `web/src/engraver/` ignore all articulations, fermatas, and ornaments, leaving Verovio unable to engrave expressive markings and keeping the corpus expression pillar red. This design adds backward-compatible optional expression fields on score event DTOs, a pure `EventExpressionSpec` value object enforcing Go-core validation parity, and deterministic MEI 5.0 `<artic>`, `<fermata>`, `<trill>`, `<turn>`, and `<mordent>` serialization directly in `meiSerializer.ts`. All Western glyph layout stays delegated to vendored Verovio 4.5.1 WASM with zero warnings, 100% 1:1 hit-map bijection, and zero changes to `docs/ontology.cue` or `core/ports.ts`.

### At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/contracts/{score,index}.ts`, `web/src/engraver/**` |
| **New Core Abstraction** | `EventExpressionSpec` value object (`web/src/engraver/core/expression.ts`) |
| **MEI Articulation Tag** | `<artic artic="..."/>` inside `<note>`/`<chord>`, strictly before `<verse>` |
| **MEI Control Events** | `<fermata>`, `<trill>`, `<turn>`, `<mordent>` after `</staff>` (incl. `<mRest>`) |
| **Hard LOC & ISP Caps** | `validate.ts < 420` LOC, `meiSerializer.ts <= 500` LOC, `ports.ts <= 4` methods |
| **State Machine Delta** | None (`state_diagram_needed: false`; stateless validation and serialization) |

---

## 1. First-Principles Domain Invariants

The `engraver-mei` domain projects a notation-agnostic semantic `ScoreDTO` (v2.0) — now extended with optional canonical `articulations`, `fermata` (on notes, chords, and rests), and `ornaments` — into deterministic MEI 5.0 XML for vendored `verovio@4.5.1` WASM plus a 100% 1:1 root-`viewBox` spatial hit-map, with **zero custom Western glyph rendering** (`AGENTS.md` §1.3) and **zero AST mutation**.

### 1.1 Irreducible Domain Invariants (`EMI-1` – `EMI-7`)

1. **`EMI-1` — Canonical Expression Schema & Rest Restriction Parity (`AC-9`, `F-09N1`):**  
   `EngraverInputSpec` MUST enforce the exact same expression laws as pure-Go `pkg/core/note/event.go`:
   - Valid `ArticulationKind` values: `"staccato"`, `"accent"`, `"marcato"`, `"tenuto"` in strict canonical rank order `staccato (0) < accent (1) < marcato (2) < tenuto (3)` with zero duplicates.
   - Valid `FermataKind` values: `"normal"`, `"angled"`, `"square"`. Permitted on `NoteEventDTO`, `ChordEventDTO`, and `RestEventDTO`.
   - Valid `OrnamentKind` values: `"trill"`, `"turn"`, `"mordent"` in strict canonical rank order `trill (0) < turn (1) < mordent (2)` with zero duplicates.
   - **Rest restriction:** `RestEventDTO` MUST NOT carry non-empty or non-array `articulations` or `ornaments` (omitted or empty `[]` only); any non-empty `articulations` or `ornaments` on `kind === "rest"` fails `EngraverInputSpec`.
   - **Backward compatibility:** Omitting `articulations`, `fermata`, and `ornaments` remains 100% valid and produces byte-identical MEI output to Slice 2.
2. **`EMI-2` — Child `<artic>` Placement & Tied-Continuation Preservation (`AC-9`, `F-09A`, kills `M-18`):**  
   Every pitched event (`note` or `chord`) with `articulations.length > 0` maps each kind to its MEI 5.0 token (`staccato -> stacc`, `accent -> acc`, `marcato -> marc`, `tenuto -> ten`) in canonical order and emits `<artic artic="..."/>` (space-separated tokens):
   - Inside `<note ...>`: strictly **before** any `<verse>` lyric children.
   - Inside `<chord ...>`: strictly **after** all child `<note xml:id="...__pN"/>` elements and strictly **before** any `<verse>` lyric children.
   - **No tied-continuation suppression:** Unlike `<verse>` lyrics, `<artic>`, `<fermata>`, and ornament control events MUST NEVER be gated by `!spanIndex.isTiedContinuation(ev.eventId)`. Tied-stop staccatos (e.g., `schumann-op41no1-mvt2` P1 m56) and tied-continuation fermatas (e.g., `bach-bwv10.7` P1 m22) always serialize.
3. **`EMI-3` — Measure-Level Control Event Placement & `<mRest>` Coverage (`AC-9`, `F-09B`, `F-09C`, kills `M-19`):**  
   Every event carrying `fermata` or `ornaments` emits measure-level MEI 5.0 control events strictly **after all `</staff>` elements** inside `<measure>` (never inside `<staff>` or `<layer>`):
   - Fermata (`normal` omits `shape`; `angled` adds `shape="angular"`; `square` adds `shape="square"`):
     - `<fermata xml:id="fm_${evId}" staff="${staffN}" startid="#${evId}" form="norm" place="above"/>`
     - `<fermata xml:id="fm_${evId}" staff="${staffN}" startid="#${evId}" form="norm" shape="angular" place="above"/>`
     - `<fermata xml:id="fm_${evId}" staff="${staffN}" startid="#${evId}" form="norm" shape="square" place="above"/>`
   - Ornaments (emitted in canonical order `trill`, `turn`, `mordent`):
     - `<trill xml:id="tr_${evId}" staff="${staffN}" startid="#${evId}" place="above"/>`
     - `<turn xml:id="tu_${evId}" staff="${staffN}" startid="#${evId}" form="upper" place="above"/>`
     - `<mordent xml:id="mo_${evId}" staff="${staffN}" startid="#${evId}" form="lower" place="above"/>`
   - **Unconditional `<mRest>` collection:** Control-event collection MUST walk every `ev` in `voice.events` even when `metricCtx.isWholeBarMRest(voice.events, voiceCount)` is `true` so whole-bar `<mRest>` fermatas (such as `weber-concertino-clarinet` m37 Clarinet) emit `<fermata xml:id="fm_${evId}" staff="${staffN}" startid="#${evId}" .../>` cleanly with zero Verovio warnings.
4. **`EMI-4` — Deterministic Non-Colliding Control Event IDs (`AC-9`, `F-09N3`):**  
   Control event IDs use fixed deterministic prefixes (`fm_`, `tr_`, `tu_`, `mo_`) concatenated with the target `eventId`. `EngraverInputSpec` rejects any score where a generated control event ID collides with an existing `measureId`, `eventId`, or `spanId`.
5. **`EMI-5` — Corpus Oracle Tag Locality in `meiSerializer.ts` (`AC-9`, `04a` §1):**  
   Literal `<artic`, `<fermata`, `<trill`, `<turn`, and `<mordent` XML tags MUST remain directly inside `web/src/engraver/core/meiSerializer.ts` so `scripts/goal-corpus-oracle.sh` (`pillar:articulations-fermata-ornaments`) and `architectureBoundary.test.ts` pass deterministically.
6. **`EMI-6` — Strict 1:1 Hit-Map Bijection & Zero Expression Pollution (`AC-10`, `F-10A`, `F-10N1`, `F-10N2`, kills `M-20`):**  
   Verovio renders `<g class="artic">`, `<g class="fermata">`, `<g class="trill">`, `<g class="turn">`, and `<g class="mordent">`. None of these elements match `SvgDomGeometryExtractor`'s `[id].chord, [id].note, [id].rest, [id].mRest` selector:
   - `rendered.events.size === totalAstEvents` strictly (zero `fm_*`, `tr_*`, `tu_*`, or `mo_*` keys in `rendered.events`).
   - Note and chord `anchorX` / `noteheadCenterY` remain computed strictly from `.notehead` descendants, unaffected by child `g.artic` glyphs.
   - `HitMapCoverageSpec` returns `0` failure reasons and Verovio 4.5.1 emits `0` console warnings.
7. **`EMI-7` — Ontology, Contract Partition & LOC Hygiene (`AC-9`, `AC-10`, `F-09N2`):**  
   - Exclusive write scope: `web/src/contracts/score.ts`, `web/src/contracts/index.ts`, and `web/src/engraver/**`. Never touch `commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, sibling domains, or `docs/ontology.cue`.
   - `web/src/engraver/core/**` stays 100% pure (`0` DOM, `0` WASM, `0` Verovio, `0` adapter/sibling imports).
   - Every core file stays `<= 500` LOC (`meiSerializer.ts <= 500` LOC, new `expression.ts <= 180` LOC), and `validate.ts` and `hitMapCoverageSpec.ts` stay strictly `< 420` LOC.
   - `web/src/engraver/core/ports.ts` stays untouched (`<= 4` methods per interface); `Rational` is never duplicated.

### 1.2 Pure State Transitions ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{EngraverError}$)

No new lifecycle state machine is introduced (`state_diagram_needed: false`):
- **`EngravingSession` (`core/session.ts`):** Unchanged lifecycle (`Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed`, plus `InitFailed` retry and unpoisoned `abortRender()` rollback when `EngraverInputSpec` rejects malformed expressions).
- **`BarAccidentalState` (`core/accidentals.ts`):** Unchanged; articulations, fermatas, and ornaments have zero effect on bar-level pitch accidental state.
- **Stateless Projection:** `MeiSerializer.serialize(ScoreDTO) -> MeiDocument | EngraverError` and `EventExpressionSpec.fromEvent(EventDTO)` are 100% pure functions over immutable DTOs.

---

## 2. Essential Complexity (Pure Domain Core)

All expression validation, canonical rank ordering, MEI token mapping, and XML serialization live inside **`web/src/engraver/core/`** with zero browser/WASM/I/O imports:

```text
web/src/contracts/
  score.ts                    # UPGRADED: ArticulationKind, FermataKind, OrnamentKind + optional event fields
  index.ts                    # UPGRADED: re-export ArticulationKind, FermataKind, OrnamentKind

web/src/engraver/
  core/                       # PURE DOMAIN CORE (0 DOM, 0 WASM, 0 Verovio, <= 500 LOC/file)
    expression.ts             # NEW (~140 LOC): EventExpressionSpec immutable value object & validator
    validate.ts               # UPGRADED (~358 LOC, < 420 cap): delegates expression & ID-collision checks
    meiSerializer.ts          # UPGRADED (~415 LOC, <= 500 cap): emits literal <artic>, <fermata>, <trill>, <turn>, <mordent>
    accidentals.ts | beaming.ts | clef.ts | duration.ts | errors.ts | hitMapCoverageSpec.ts |
      hitMapNormalizer.ts | keySignature.ts | metricContext.ts | ports.ts | renderConfig.ts |
      session.ts | spanIndex.ts  # UNCHANGED (preserved)
  adapters/
    svgDomGeometryExtractor.ts | verovioLoader.ts | verovioToolkitAdapter.ts  # UNCHANGED (verified by tests)
  verovioEngraver.ts          # UNCHANGED facade implementing EngraverPort
  index.ts                    # UPGRADED: re-exports EventExpressionSpec and expression descriptor types
```

### 2.1 Core Algorithm Designs

#### A. `EventExpressionSpec` Value Object (`web/src/engraver/core/expression.ts`)
A cohesive, zero-dependency Deep Module owning the single source of truth for expression validation, canonical ordering, MEI token mapping, and deterministic control-event descriptors:

- **Canonical Rank & Token Tables:**
  - `ARTICULATION_RANK`: `{ staccato: 0, accent: 1, marcato: 2, tenuto: 3 }`
  - `ARTICULATION_TO_MEI`: `{ staccato: "stacc", accent: "acc", marcato: "marc", tenuto: "ten" }`
  - `ORNAMENT_RANK`: `{ trill: 0, turn: 1, mordent: 2 }`
  - `FERMATA_SHAPE`: `{ normal: null, angled: "angular", square: "square" }`
  - `ORNAMENT_META`: `{ trill: { prefix: "tr_", form: null }, turn: { prefix: "tu_", form: "upper" }, mordent: { prefix: "mo_", form: "lower" } }`
- **Static Validation (`EventExpressionSpec.validateEvent(ev: EventDTO, reasons: string[]): void`):**
  - Uses flat guard clauses (`nesting <= 3`, `fn <= 40 LOC`):
    1. If `ev.kind === "rest"`:
       - Reject non-array or non-empty `(ev as { articulations?: unknown }).articulations` (`Rest event ${ev.eventId} must not carry articulations`).
       - Reject non-array or non-empty `(ev as { ornaments?: unknown }).ornaments` (`Rest event ${ev.eventId} must not carry ornaments`).
       - If `ev.fermata !== undefined`, validate `ev.fermata` is in `FERMATA_SHAPE`.
       - Return early.
    2. For `note` and `chord`:
       - Validate `ev.articulations` (when defined) via `validateRankedList(ev.eventId, "articulation", ev.articulations, ARTICULATION_RANK, reasons)`: checks `Array.isArray`, checks every entry exists in `ARTICULATION_RANK`, and checks strictly increasing `rank > prevRank` (distinct error messages for invalid enum, duplicate, and unsorted order).
       - Validate `ev.fermata` (when defined) against `FERMATA_SHAPE`.
       - Validate `ev.ornaments` (when defined) via the same `validateRankedList` against `ORNAMENT_RANK`.
- **Static Collision Guard (`EventExpressionSpec.collectControlIds(ev: EventDTO): readonly string[]`):**
  - Returns `[fm_${ev.eventId}]` (when `ev.fermata` is defined) plus `tr_`/`tu_`/`mo_` IDs for each ornament in `ev.ornaments`.
  - Called in `EngraverInputSpec` after collecting `seenMeasureIds`, `seenEventIds`, and `spanId`s to enforce `EMI-4` (`F-09N3`) with zero extra pass over the score.
- **Factory & Behavioral Methods (`EventExpressionSpec.fromEvent(ev: EventDTO)`):**
  - `hasArticulations(): boolean`
  - `articulationMeiTokens(): readonly MeiArticToken[]`
  - `fermataControl(eventId: string, staffN: number): FermataControlDescriptor | null`
  - `ornamentControls(eventId: string, staffN: number): readonly OrnamentControlDescriptor[]`

#### B. `EngraverInputSpec` Parity Wiring (`web/src/engraver/core/validate.ts`, `< 420` LOC)
- Keep `validate.ts` compact (~358 LOC, >60 lines below the `420` LOC hard ratchet):
  - In `validateEventPayload(ev, reasons)`, call `EventExpressionSpec.validateEvent(ev, reasons)` for `note`, `chord`, and `rest`.
  - Collect `usedIds` (`measureId`, `eventId`, `spanId`) and verify every ID returned by `EventExpressionSpec.collectControlIds(ev)` is disjoint from `usedIds` (`F-09N3`).

#### C. `MeiSerializer` Expression Emission (`web/src/engraver/core/meiSerializer.ts`, `<= 500` LOC)
Keep all literal `<artic`, `<fermata`, `<trill`, `<turn`, and `<mordent` tags directly inside `meiSerializer.ts` (~415 LOC, >80 lines below the `500` LOC ceiling):

1. **Inline `<artic>` Helper (`serializeArticXml`):**
   ```ts
   function serializeArticXml(ev: EventDTO): string {
     const expr = EventExpressionSpec.fromEvent(ev);
     if (!expr.hasArticulations()) return "";
     return `<artic artic="${expr.articulationMeiTokens().join(" ")}"/>`;
   }
   ```
   - In `serializeEvent` (`ev.kind === "note"`):
     - Compute `articXml = serializeArticXml(ev)` (independent of `spanIndex.isTiedContinuation(ev.eventId)`).
     - Compute `lyricsXml = hasLyrics ? serializeLyricsXml(ev.lyrics!) : ""`.
     - Emit `<note ${attrs}>${articXml}${lyricsXml}</note>` when `articXml || lyricsXml`, else `<note ${attrs}/>`.
   - In `serializeChordEvent` (`ev.kind === "chord"`):
     - Compute `articXml = serializeArticXml(ev)` and `lyricsXml`.
     - Emit `<chord xml:id="${id}" ${durSpec.toMeiAttrs()}${stemAttr}>${childNotes.join("")}${articXml}${lyricsXml}</chord>`.
2. **Measure-Level Control Event Collector (`collectExpressionControlEvents`):**
   - Called inside `serializeMeasure` for **every** `ev` in `voice.events` (unconditionally, BEFORE the `isWholeBarMRest` branch, guaranteeing `<mRest>` fermatas are never skipped):
   ```ts
   private collectExpressionControlEvents(ev: EventDTO, staffN: number, out: string[]): void {
     const expr = EventExpressionSpec.fromEvent(ev);
     const fm = expr.fermataControl(ev.eventId, staffN);
     if (fm) {
       const shapeAttr = fm.shape ? ` shape="${fm.shape}"` : "";
       out.push(
         `              <fermata xml:id="${escapeXml(fm.xmlId)}" staff="${fm.staffN}" startid="#${escapeXml(fm.targetEventId)}" form="${fm.form}"${shapeAttr} place="${fm.place}"/>`
       );
     }
     for (const orn of expr.ornamentControls(ev.eventId, staffN)) {
       const idAttr = `xml:id="${escapeXml(orn.xmlId)}" staff="${orn.staffN}" startid="#${escapeXml(orn.targetEventId)}"`;
       if (orn.kind === "trill") {
         out.push(`              <trill ${idAttr} place="${orn.place}"/>`);
       } else if (orn.kind === "turn") {
         out.push(`              <turn ${idAttr} form="${orn.form}" place="${orn.place}"/>`);
       } else {
         out.push(`              <mordent ${idAttr} form="${orn.form}" place="${orn.place}"/>`);
       }
     }
   }
   ```
   - Append `...expressionControlXml` into `measureChildren` strictly **after** all `</staff>` blocks and alongside `...spanIndex.serializeMeasureSpansXml(...)`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser SVG DOM and Verovio WASM concerns remain isolated inside `web/src/engraver/adapters/` with **zero production code changes required**:

### 3.1 `SvgDomGeometryExtractor` Isolation Guarantee (`adapters/svgDomGeometryExtractor.ts`)
- **Zero expression pollution (`EMI-6`, kills `M-20`):** `layerEl.querySelectorAll("[id].chord, [id].note, [id].rest, [id].mRest")` ignores `<g class="artic">` (inside `g.note`/`g.chord`) and ignores `<g class="fermata">`, `<g class="trill">`, `<g class="turn">`, and `<g class="mordent">` (siblings of `g.staff` inside `g.measure`, and non-matching classes even if placed inside `g.layer`).
- **Notehead-centered anchor preservation:** `extractEventAnchor` queries `.notehead` descendants on `g.note` and `g.chord`, so child `g.artic` elements never skew `anchorX` or `noteheadCenterY`.
- **Staff bounds isolation:** `extractStaffBounds` reads only direct `<path>` staff lines inside `g.staff`, unaffected by measure-level `g.fermata` / `g.trill` / `g.turn` / `g.mordent` siblings.
- Verified directly by new unit tests in `svgGeometryExtractor.test.ts` and offline Chromium Verovio 4.5.1 WASM tests in `gate1-multistaff-verovio.spec.ts`.

### 3.2 Unchanged Vendored Verovio 4.5.1 Runtime (`verovioLoader.ts`, `verovioToolkitAdapter.ts`, `renderConfig.ts`)
- Vendored `verovio@4.5.1` non-Humdrum WASM (`web/public/vendor/verovio/`, `0` CDN calls) natively renders MEI 5.0 `<artic>`, `<fermata>` (including on `<mRest>`), `<trill>`, `<turn>`, and `<mordent>` with **0 log warnings** using the existing `RenderConfig` options.

---

## 4. SOLID Interface Contracts & API Schemas

All interfaces strictly obey **ISP (`<= 4` methods per interface)** and **DIP (`web/src/engraver/core/ports.ts` owns all internal ports; adapters depend inward)**. Zero methods are added to `EngraverPort` or any port in `core/ports.ts`.

### 4.1 Widened Shared Contracts (`web/src/contracts/{score,index}.ts`)

```ts
// web/src/contracts/score.ts
export type ArticulationKind = "staccato" | "accent" | "marcato" | "tenuto";
export type FermataKind = "normal" | "angled" | "square";
export type OrnamentKind = "trill" | "turn" | "mordent";

export interface NoteEventDTO {
  readonly eventId: string;
  readonly kind: "note";
  readonly duration: Fraction;
  readonly pitch: Pitch;
  readonly lyrics?: readonly LyricDTO[];
  readonly articulations?: readonly ArticulationKind[];
  readonly fermata?: FermataKind;
  readonly ornaments?: readonly OrnamentKind[];
}

export interface ChordEventDTO {
  readonly eventId: string;
  readonly kind: "chord";
  readonly duration: Fraction;
  readonly pitches: readonly Pitch[];
  readonly lyrics?: readonly LyricDTO[];
  readonly articulations?: readonly ArticulationKind[];
  readonly fermata?: FermataKind;
  readonly ornaments?: readonly OrnamentKind[];
}

export interface RestEventDTO {
  readonly eventId: string;
  readonly kind: "rest";
  readonly duration: Fraction;
  readonly fermata?: FermataKind;
}
```

`web/src/contracts/index.ts` re-exports `ArticulationKind`, `FermataKind`, and `OrnamentKind` from `./score`.

### 4.2 Domain-Owned Internal Ports (`web/src/engraver/core/ports.ts` — Unchanged, All `<= 4` Methods)

| Interface | Methods | Count | Responsibility |
| :--- | :--- | :---: | :--- |
| `EngraverPort` (`contracts/engraver.ts`) | `init`, `render`, `dispose` | `3` | Public delegated engraving facade |
| `MeiSerializerPort` | `serialize` | `1` | Pure `ScoreDTO -> MeiDocument` serialization |
| `VerovioToolkitPort` | `setOptions`, `loadData`, `getPageCount`, `renderToSVG` | `4` | Minimal Verovio WASM execution contract |
| `VerovioRuntimeLoaderPort` | `loadToolkit`, `destroyToolkit` | `2` | WASM runtime initialization and teardown |
| `SvgGeometryExtractorPort` | `extractPageGeometry`, `dispose` | `2` | Root-`viewBox` SVG DOM geometry extraction |
| `BeamBucketPolicy` | `bucketSize`, `partitionVoiceEvents` | `2` | Meter-family beaming strategy |
| `Specification<T>` | `isSatisfiedBy`, `failureReasons` | `2` | Composable input and hit-map predicates |

### 4.3 New Pure Value Object Schema (`web/src/engraver/core/expression.ts`)

```ts
export type MeiArticToken = "stacc" | "acc" | "marc" | "ten";
export type MeiFermataShape = "angular" | "square";

export interface FermataControlDescriptor {
  readonly xmlId: string;        // "fm_" + eventId
  readonly staffN: number;
  readonly targetEventId: string;
  readonly form: "norm";
  readonly shape: MeiFermataShape | null;
  readonly place: "above";
}

export interface OrnamentControlDescriptor {
  readonly kind: OrnamentKind;
  readonly xmlId: string;        // "tr_" | "tu_" | "mo_" + eventId
  readonly staffN: number;
  readonly targetEventId: string;
  readonly form: "upper" | "lower" | null;
  readonly place: "above";
}
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `engraver-mei` |
| :--- | :--- |
| **II. Dependencies** | Zero new npm packages; vendored `verovio@4.5.1` non-Humdrum WASM (`0` external CDN URLs); Shared Kernel `Rational` imported solely from `web/src/contracts/rational.ts`. |
| **III. Config** | Layout options (`pageWidthPx`, `scale`, `layoutMode`) and `assetBaseUrl` remain injected via `EngraverOptions` and `VerovioEngraverDeps`. |
| **VI. Stateless Processes** | `EventExpressionSpec`, `EngraverInputSpec`, `HitMapCoverageSpec`, `MeiSerializer`, and `buildRenderedScore` are 100% pure, deterministic, and stateless. |
| **IX. Disposability** | `EngravingSession.abortRender()` preserves the warm Verovio toolkit when invalid expression DTOs fail validation; `dispose()` frees WASM memory with `0` DOM leaks. |
| **XI. Logs & Diagnostics** | Zero stray `console.log` in production code; malformed expressions throw structured `EngraverError("ErrInvalidScoreInput", ...)`; Verovio 4.5.1 emits `0` warnings on valid expression MEI. |
| **12-Factor Agent Guardrails** | Strict write scope (`web/src/contracts/{score,index}.ts`, `web/src/engraver/**`); deterministic `fm_`/`tr_`/`tu_`/`mo_` IDs; zero edits to `docs/ontology.cue`, `commands.ts`, `playback.ts`, or sibling domains. |

### Stage 5 Code Review Rejection Gates (Enforced by `tech-lead-domain`)
Reject (`request-changes`) any `swe-agent` diff if ANY of the following holds:
1. Any file under `web/src/engraver/core/**` imports `adapters/`, `verovio`, sibling domains, or DOM globals, or exceeds `500` LOC (`validate.ts` and `hitMapCoverageSpec.ts` MUST stay `< 420` LOC).
2. Literal `<artic`, `<fermata`, `<trill`, `<turn`, or `<mordent` tags are moved out of `meiSerializer.ts` (breaking `scripts/goal-corpus-oracle.sh` Pillar 4).
3. `<artic>` is emitted after `<verse>`, outside `<note>`/`<chord>`, or suppressed on tied-continuation notes (`M-18`).
4. Control events (`<fermata>`, `<trill>`, `<turn>`, `<mordent>`) are emitted inside `<staff>`, omitted for whole-bar `<mRest>` (`M-19`), or omit `shape="angular"` / `shape="square"` / `form="upper"` / `form="lower"`.
5. `EngraverInputSpec` fails to reject invalid expression enums, unsorted/duplicate `articulations` or `ornaments`, `articulations`/`ornaments` on `KindRest`, or control-event ID collisions (`F-09N1`, `F-09N3`).
6. `SvgDomGeometryExtractor` indexes `g.artic`, `g.fermata`, `g.trill`, `g.turn`, or `g.mordent` into `rendered.events` (`M-20`), or Verovio 4.5.1 emits any log warning during the golden expression Playwright gate.
7. Any core domain class is an anemic `0`-method struct, any interface in `core/ports.ts` exceeds `4` methods, `Rational` is duplicated, `bizwf ontology check` fails, or any out-of-scope file (`commands.ts`, `engraver.ts`, `playback.ts`, `editor/`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`) is modified.

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain abstraction encapsulates invariants and rich behavior — **zero anemic `0`-method structs** in `web/src/engraver/core/`:

- **Aggregate Root (`EngravingSession` — `core/session.ts`):** Governs Verovio WASM initialization, `RenderConfig` option-change caching, unpoisoned error rollback (`abortRender`), and deterministic disposal.
- **Value Objects (Immutable with Domain Methods):**
  - `EventExpressionSpec` (`core/expression.ts`, **new**): Encapsulates canonical articulation/ornament rank validation, rest-expression prohibition, deterministic control-event ID generation and collision checking, MEI `<artic>` token mapping, and structured `<fermata>`/`<trill>`/`<turn>`/`<mordent>` control descriptors (`fromEvent`, `validateEvent`, `collectControlIds`, `hasArticulations`, `articulationMeiTokens`, `fermataControl`, `ornamentControls`).
  - `SpanIndex`, `DurationSpec`, `ClefSpec`, `KeySignatureSpec`, `MetricContext`, `RenderConfig`, and Shared Kernel `Rational` (read-only from `web/src/contracts/rational.ts`): Preserve exact rational arithmetic, dotted/tuplet encoding, 5-clef attributes, `<mRest>` rules, and child-note partial chord tie anchors.
- **Specifications (`Specification<T>` — `core/validate.ts`, `core/hitMapCoverageSpec.ts`):**
  - `EngraverInputSpec`: Composes `EventExpressionSpec.validateEvent` and control-ID collision checks with existing 4-voice, chord MIDI order, and `SpanIndex` invariants before serialization.
  - `HitMapCoverageSpec`: Enforces 100% 1:1 AST-to-`EventHitBox` bijection (`rendered.events.size === totalAstEvents`), guaranteeing expression glyphs never pollute the event hit-map.
- **Strategy (`BeamBucketPolicy` / `MetricBeamPolicy` — `core/beaming.ts`):** Preserves meter-family beaming across expressive notes and chords behind a 2-method strategy injected into `MeiSerializer`.
- **Factory & Ports/Adapters (`createVerovioEngraver` / `VerovioEngraver` — `verovioEngraver.ts`):** Composes pure domain core with `VerovioWasmLoader` and `SvgDomGeometryExtractor` via constructor-injected DIP ports for deterministic Node Vitest contract suites and offline Chromium Verovio 4.5.1 verification.

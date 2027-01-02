# 05a. TRD II — Domain & Essential Complexity Design (`engraver-mei-directions`)

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `engraver-mei-directions` (Wave 2A; unlocks after Wave 1 `wasm-contracts-and-delta-cache` merges `web/src/contracts/score.ts` onto `main`)  
> **Upstream Gates:** [01-destination-document.md](../../01-destination-document.md) (approved), [02b-epic-prd.md](../../02b-epic-prd.md) (approved), [03c-test-fixtures.md](../../03c-test-fixtures.md) (approved), [04a-trd-i-c4.md](../../04a-trd-i-c4.md) (`approved_by: human`), [docs/ontology.cue](../../../../ontology.cue), [AGENTS.md](../../../../../AGENTS.md)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false` *(pure deterministic validation and MEI 5.0 XML serialization; no async or multi-stage reducer state machine)*  
> **Exclusive Write Scope:** `web/src/engraver/core/directions.ts`, `web/src/engraver/core/spanIndex.ts`, `web/src/engraver/core/meiSerializer.ts`, `web/src/engraver/__tests__/meiSerializer.test.ts`, `web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`

---

## In Three Sentences

Today the engraver accepts only six dynamics and skips score direction spans, leaving rehearsal marks, tempo words, and playing techniques absent from rendered sheet music. This design adds a pure direction and dynamic validation module, upgrades span indexing for all thirteen dynamics and four direction categories, and computes exact one-based measure timestamps so Verovio renders boxed rehearsal marks and italic expression text with zero warnings. Existing validator and adapter files stay untouched, keeping every core file under budget and every event hit-box intact.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Additions** | New `directions.ts` (~130 LOC) plus targeted edits in `spanIndex.ts` and `meiSerializer.ts` |
| **Zero-Touch Files** | `validate.ts` (384 LOC), `renderConfig.ts`, `ports.ts`, `adapters/**`, `web/src/editor/**` |
| **Validation Parity** | 13 dynamics, 4 direction categories, UTF-8 rune cap `1..120`, strict cross-kind hygiene |
| **Verovio 4.5.1 Safety** | `<reh>` uses 1-based `tstamp` (never `startid`); `expression` wraps `<rend fontstyle="italic">` |
| **Hit-Map Integrity** | Spans emit under `<measure>` outside `<layer>`, keeping `rendered.events` and `mNumBBox` intact |
| **Verification Gates** | `AC-5`, `AC-6`, `AC-7`, `architectureBoundary.test.ts`, Playwright Verovio gate, `bizwf ontology check` |

---

## Worked Concrete Example (Two-Bar String Quartet "Sari")

Follow arranger Sari's two-bar 4/4 string quartet excerpt through the `engraver-mei-directions` pipeline:

1. **Compute exact event timestamps (`MeiSerializer.serialize`):** Measure 1 uses `beatType = 4`. Event `ev-1` starts at beat `0/1` (`tstamp = "1"`), `ev-2` at `1/4` (`tstamp = "2"`), and `ev-3` at `1/2` (`tstamp = "3"`).
2. **Validate every span once (`SpanIndex.fromScore`):** `SpanHygieneSpec` verifies exhaustive span kinds and zero stray cross-kind fields. `DynamicSpanSpec` validates `sfz` and guards uniqueness on `(s-vln1, ev-1)`. `DirectionSpanSpec` trims `"pizz."`, `"dolce"`, `"A"`, and `"rit."` and checks UTF-8 code-point counts (`1..120`).
3. **Resolve default placements and markup (`DirectionSpanSpec.toMeiXml`):** `technique` `"pizz."` defaults to `place="above"` on `<dir>`, `expression` `"dolce"` defaults to `place="below"` wrapped in `<rend fontstyle="italic">`, `tempo` `"rit."` emits `<tempo>` above, and `rehearsal` `"A"` emits boxed `<reh tstamp="1" place="above">` without `startid`.
4. **Emit measure control events (`SpanIndex.serializeMeasureSpansXml`):** All four spans serialize directly inside `<measure xml:id="m1">` after `<staff>` elements, preserving the existing 3-argument method signature.
5. **Render via Verovio 4.5.1 (`gate1-multistaff-verovio.spec.ts`):** Verovio renders positive bounding boxes for `g.dynam`, `g.dir`, `g.tempo`, and `g.reh`, italic `<tspan>` glyphs for `"dolce"`, zero runtime warnings, intact `mNumBBox`, and unchanged `rendered.events`.

---

## 1. First-Principles Domain Invariants

The `engraver-mei-directions` domain models a **pure, total-or-fail mathematical transformation**:

`ScoreDTO -> MeiDocument | EngraverError("ErrInvalidScoreInput")`

Because this domain transforms an immutable score snapshot into an immutable MEI 5.0 XML document with zero mutable session transitions, `state_diagram_needed: false` holds by first principles.

### Irreducible Domain Truths

1. **Canonical 13-Token Dynamic Algebra:** Valid dynamic markings are strictly the 13 tokens from Go `pkg/core/score/direction.go`: eight sustaining levels (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`) and five sudden accents (`sfz`, `sf`, `fz`, `fp`, `sfp`). At most one `dynamic` span may occupy a `(staffId, startEventId)` anchor.
2. **Canonical 4-Category Direction Algebra:** Every `DirectionSpanDTO` belongs to `technique`, `expression`, `tempo`, or `rehearsal`. Optional `placement` is strictly `"above"` or `"below"`, defaulting to `"below"` for `expression` and `"above"` for all other categories.
3. **UTF-8 Code-Point Text Bounds (Go Parity):** Trimmed direction text length is measured in Unicode scalar code points via `Array.from(trimmed).length` — never UTF-16 `.length` — and must lie within `[1..120]` inclusive. Astral characters such as `"𝄞".repeat(120)` (UTF-16 length `240`, rune count `120`) MUST pass; `121` runes MUST fail.
4. **Strict Cross-Kind Field Hygiene:** Each of the five span kinds (`tie`, `slur`, `dynamic`, `hairpin`, `direction`) owns a disjoint payload schema. Unknown kinds or stray fields from another kind fail fast with `EngraverError("ErrInvalidScoreInput")`.
5. **Co-Location & Universal Event Anchoring:** Multiple `direction` spans may share the same `(staffId, startEventId)` anchor (for example `pizz.`, `dolce`, and `A` on `ev-1`). Both `dynamic` and `direction` spans may anchor to any event kind: note, chord, rest, whole-measure rest (`mRest`), or grace note.
6. **Exact Rational 1-Based MEI `@tstamp` Invariant:** An event's MEI beat timestamp is computed strictly from exact `Rational` cumulative measure onset and the active measure's `beatType`: `tstamp = 1 + (onset.num * beatType) / onset.den`. Beat `0` and grace notes clamp deterministically to `"1"`.
7. **Verovio 4.5.1 Rendering Safety Invariants (Traps A & B):**
   - **Trap A (`<reh>` anchor):** Rehearsal marks MUST anchor via 1-based `tstamp` and wrap `<rend rend="box">`, NEVER `startid`. Emitting `startid` or `tstamp="0"` triggers Verovio warnings and suppresses `<g class="mNum">`.
   - **Trap B (`expression` italics):** Verovio 4.5.1 ignores `fontstyle="italic"` on `<dir>`. `expression` directions MUST wrap trimmed XML-escaped text inside `<rend fontstyle="italic">...</rend>`.
8. **XML Safety & Hit-Map Non-Leakage:** Every attribute and text node escapes `&`, `<`, `>`, `"`, and `'`. Span control elements emit as direct children of `<measure>` (outside `<layer>`), preventing `SvgDomGeometryExtractor` from leaking `sp-*` IDs into `rendered.events`.

### Cross-Kind Field Hygiene Matrix

| Span Kind | Required / Valid Fields | Forbidden Stray Fields |
| :--- | :--- | :--- |
| **`tie`** | `voiceSlot`, `endEventId`, optional `tiePitch` | `level`, `direction`, `category`, `text`, `placement` |
| **`slur`** | `voiceSlot`, `endEventId` | `tiePitch`, `level`, `direction`, `category`, `text`, `placement` |
| **`dynamic`** | `level` (13 tokens) | `endEventId`, `tiePitch`, `direction`, `category`, `text`, `placement` |
| **`hairpin`** | `endEventId`, `direction` (`cresc` or `dim`) | `tiePitch`, `level`, `category`, `text`, `placement` |
| **`direction`** | `category`, `text` (`1..120` runes), optional `placement` | `endEventId`, `tiePitch`, `level`, `direction` |

### Canonical MEI 5.0 Serialization Matrix

| Span Kind / Category | Default `place` | Canonical MEI 5.0 Output Element |
| :--- | :--- | :--- |
| **`dynamic` (13 tokens)** | Verovio default | `<dynam xml:id="{id}" staff="{n}" startid="#{start}">{level}</dynam>` |
| **`direction` (`technique`)** | `above` | `<dir xml:id="{id}" staff="{n}" startid="#{start}" place="{place}">{text}</dir>` |
| **`direction` (`expression`)** | `below` | `<dir xml:id="{id}" staff="{n}" startid="#{start}" place="{place}"><rend fontstyle="italic">{text}</rend></dir>` |
| **`direction` (`tempo`)** | `above` | `<tempo xml:id="{id}" staff="{n}" startid="#{start}" place="{place}">{text}</tempo>` |
| **`direction` (`rehearsal`)** | `above` | `<reh xml:id="{id}" staff="{n}" tstamp="{tstamp}" place="{place}"><rend rend="box">{text}</rend></reh>` |

---

## 2. Essential Complexity (Pure Domain Core)

All domain logic lives in pure TypeScript under `web/src/engraver/core/` with zero DOM, Verovio, adapter, or sibling-domain imports (strictly `web_contracts` plus intra-domain `core/` files per `docs/ontology.cue`).

### 2.1 New Module: `web/src/engraver/core/directions.ts` (~125–145 LOC, ceiling `<= 500`)

Encapsulates direction and dynamic invariants cleanly outside `validate.ts` and keeps `spanIndex.ts` concise:

- **Canonical Constants & Helpers:**
  - `CANONICAL_DYNAMIC_LEVELS`: `ReadonlySet<DynamicLevel>` containing all 13 tokens (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`).
  - `ACCENT_DYNAMIC_LEVELS`: `ReadonlySet<DynamicLevel>` (`sfz`, `sf`, `fz`, `fp`, `sfp`).
  - `VALID_HAIRPIN_DIRECTIONS`: `ReadonlySet<string>` (`cresc`, `dim`).
  - `VALID_DIRECTION_CATEGORIES`: `ReadonlySet<DirectionCategory>` (`technique`, `expression`, `tempo`, `rehearsal`).
  - `VALID_DIRECTION_PLACEMENTS`: `ReadonlySet<DirectionPlacement>` (`above`, `below`).
  - `MAX_DIRECTION_TEXT_RUNES = 120`.
  - `escapeMeiXml(value: string): string`: single source of truth escaping `&`, `<`, `>`, `"`, `'` for attributes and element text.
  - `formatMeiTstamp(onset: Rational, beatType: number, isGrace: boolean): string`:
    - Flat guard clause: if `isGrace || onset.num <= 0 || !Number.isInteger(beatType) || beatType <= 0`, return `"1"`.
    - Computes `const beat = 1 + (onset.num * beatType) / onset.den`.
    - If `Number.isInteger(beat)` return `String(beat)`; else return `beat.toFixed(6).replace(/\.?0+$/, "")`.
- **`SpanHygieneSpec` (`implements Specification<SpanDTO>`):**
  - Verifies `span.kind` is one of the 5 canonical kinds (`tie`, `slur`, `dynamic`, `hairpin`, `direction`).
  - Enforces exact per-kind forbidden stray fields via a compact table lookup (`FORBIDDEN_FIELDS_BY_KIND`), rejecting any non-`undefined` stray property with descriptive failure reasons.
  - For `hairpin`, verifies `direction` is `"cresc"` or `"dim"`.
- **`DynamicSpanSpec` (Immutable Value Object):**
  - Constructed solely via `DynamicSpanSpec.fromSpan(span)`: verifies `level` membership in `CANONICAL_DYNAMIC_LEVELS`; throws `EngraverError("ErrInvalidScoreInput")` otherwise.
  - Domain methods: `isAccent(): boolean`, `anchorKey(): string` (`${staffId}\0${startEventId}`), and `toMeiXml(staffN: number, indent: string): string`.
- **`DirectionSpanSpec` (Immutable Value Object):**
  - Constructed solely via `DirectionSpanSpec.fromSpan(span)`: validates `category`, optional `placement`, and `typeof span.text === "string"`; trims text and checks `1 <= Array.from(trimmed).length <= 120`; throws `EngraverError("ErrInvalidScoreInput")` on any violation.
  - Domain methods: `effectivePlacement(): DirectionPlacement`, `trimmedText(): string`, and `toMeiXml(staffN: number, tstamp: string, indent: string): string` emitting the exact MEI 5.0 markup from Section 1 (including exact literals `"<dir "`, `"<tempo "`, and `"<reh "` checked by the frozen goal oracle).

### 2.2 Updated Module: `web/src/engraver/core/spanIndex.ts` (~410–430 LOC, ceiling `<= 500`)

- **Backward-Compatible `EventLocation` Extension:**
  - Add optional `readonly tstamp?: string;` to `EventLocation`. Existing callers omitting `tstamp` (including untouched `validate.ts` and synthetic stubs in `valueObjects.test.ts`) automatically fall back to `"1"`.
- **Single-Pass Validation & Indexing in `SpanIndex.fromScore`:**
  - Run `SPAN_HYGIENE_SPEC.failureReasons(span)` on every span; if non-empty, throw `EngraverError("ErrInvalidScoreInput", reasons.join("; "), { span })`.
  - When `span.kind === "dynamic"`: build `DynamicSpanSpec.fromSpan(span)`, check `seenDynamicAnchors` (`spec.anchorKey()`), throw `EngraverError("ErrInvalidScoreInput")` on duplicate dynamic for `(staffId, startEventId)`, and store in `dynamicSpecsBySpanId`.
  - When `span.kind === "direction"`: build `DirectionSpanSpec.fromSpan(span)`, store in `directionSpecsBySpanId`, and record `startTstampBySpanId.set(span.spanId, startLoc.tstamp ?? "1")`. Co-located directions on the same anchor are permitted without collision.
  - Preserve existing tie/slur/hairpin indexing and two-pass chord lyric suppression unchanged.
  - Delegate `escapeXmlAttr` to `escapeMeiXml` imported from `./directions` (eliminating duplicate XML escaping).
- **Signature-Preserving `serializeMeasureSpansXml(measureId, staffNByStaffId, indent)`:**
  - Keep exact 3-parameter signature.
  - For `case "dynamic"`, delegate to `dynamicSpecsBySpanId.get(span.spanId)!.toMeiXml(staffN, indent)`.
  - For `case "direction"`, delegate to `directionSpecsBySpanId.get(span.spanId)!.toMeiXml(staffN, this.startTstampBySpanId.get(span.spanId) ?? "1", indent)`.
- **Automatic `EngraverInputSpec` Coverage (`validate.ts` untouched):**
  - Because `validate.ts` calls `SpanIndex.fromScore(score, eventLocationById, staffNByStaffId)` and registers every `span.spanId` in `validateControlIdCollisions`, all 13 dynamics, 4 direction categories, duplicate-dynamic checks, and cross-kind hygiene rules take effect automatically with zero edits to `validate.ts` (stays at `384` lines, well below `< 420`).

### 2.3 Updated Module: `web/src/engraver/core/meiSerializer.ts` (~456–465 LOC, ceiling `<= 500`)

- Import `Rational` from `../../contracts/rational` and `formatMeiTstamp` from `./directions`.
- Before indexing `eventLocationById`, build `beatTypeByMeasureIdx: number[]` in one short pass over `score.measureMap` tracking `activeBeatType = meta.timeSignature?.beatType ?? activeBeatType` (handles mid-score time-signature changes cleanly).
- While building `eventLocationById`, iterate `for (let mIdx = 0; mIdx < staff.measures.length; mIdx++)`, initialize `let onset = Rational.ZERO` per voice, compute `isGrace = ev.kind !== "rest" && ev.grace !== undefined`, record `tstamp: formatMeiTstamp(onset, beatTypeByMeasureIdx[mIdx]!, isGrace)` on `EventLocation`, and advance `onset = onset.add(Rational.fromFraction(ev.duration))`.
- Keep `serializeMeasure` and `renderConfig.ts` unchanged (`spanIndex.serializeMeasureSpansXml` already appends measure spans right after `<staff>` elements).

### Pure Core File-Size Budget Check

| File (`web/src/engraver/core/`) | Current Lines | Projected Lines | Hard Ceiling |
| :--- | :---: | :---: | :---: |
| **`directions.ts` (new)** | 0 | ~135 | `<= 500` |
| **`spanIndex.ts`** | 392 | ~420 | `<= 500` |
| **`meiSerializer.ts`** | 447 | ~460 | `<= 500` |
| **`validate.ts` (untouched)** | 385 | 385 | `< 420` |
| **`renderConfig.ts` (untouched)** | 127 | 127 | `<= 500` |

*(Measured via `src.split("\n").length` to match `architectureBoundary.test.ts`.)*

---

## 3. Accidental Complexity (Adapters / Infrastructure)

Adapters and browser infrastructure require **zero production edits** in this domain:

- **Vendored Verovio 4.5.1 WASM (`adapters/verovioLoader.ts`, `adapters/verovioToolkitAdapter.ts`):** Consumes standard MEI 5.0 XML via `loadData(meiXml)`. Emitting `<dynam>`, `<dir>`, `<dir><rend fontstyle="italic">`, `<tempo>`, and `<reh tstamp=...><rend rend="box">` renders natively into SVG groups `g.dynam`, `g.dir`, `g.tempo`, and `g.reh` with zero runtime warnings.
- **SVG Hit-Map Extraction (`adapters/svgDomGeometryExtractor.ts`):** Queries event glyphs strictly inside `g.staff > g.layer`. Because all dynamic and direction elements sit directly under `g.measure` (outside `g.layer`), `rendered.events` never leaks `sp-*` IDs and `g.mNum` stays intact for `MeasureHitBox.mNumBBox`.
- **Offline Browser Verification (`__tests__/gate1-multistaff-verovio.spec.ts`):** Runs against real vendored Verovio 4.5.1 WASM in offline Headless Chromium (`npx playwright test -c src/engraver/__tests__ gate1-multistaff-verovio.spec.ts`) with network interception verifying `externalUrls === []`, `runtimeErrors === []`, `runtimeWarnings === []`, positive bounding boxes on all four SVG classes, italic `<tspan font-style="italic">`, and 100% 1:1 `HitMapCoverageSpec` bijection.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Ports (ISP `<= 4` Methods, Zero Port Churn)

No interfaces in `web/src/engraver/core/ports.ts` or `web/src/editor/domain/ports.ts` are modified:

| Port (`web/src/engraver/core/ports.ts`) | Methods | Epic 3 Role |
| :--- | :---: | :--- |
| **`MeiSerializerPort`** | 1 (`serialize`) | Implemented by `MeiSerializer`; returns `MeiDocument` with validated directions and dynamics |
| **`Specification<T>`** | 2 (`isSatisfiedBy`, `failureReasons`) | Implemented by new `SpanHygieneSpec` alongside `EngraverInputSpec` and `HitMapCoverageSpec` |
| **`VerovioToolkitPort`** | 4 | Unchanged DIP boundary for Verovio WASM execution |
| **`SvgGeometryExtractorPort`** | 2 | Unchanged DIP boundary for SVG bounding-box extraction |

### 4.2 Upstream Wave 1 Contract Schema (`web/src/contracts/score.ts`, Read-Only Here)

Consumed via `import type` from `../../contracts/score` (merged in Wave 1 `wasm-contracts-and-delta-cache`):

```ts
export type DynamicLevel =
  | "ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff"
  | "sfz" | "sf" | "fz" | "fp" | "sfp";

export type DirectionCategory = "technique" | "expression" | "tempo" | "rehearsal";
export type DirectionPlacement = "above" | "below";

export interface DirectionSpanDTO {
  readonly spanId: string;
  readonly kind: "direction";
  readonly staffId: string;
  readonly startEventId: string;
  readonly category: DirectionCategory;
  readonly text: string;
  readonly placement?: DirectionPlacement;
}
```

### 4.3 Internal Core API Schemas (`web/src/engraver/core/`)

```ts
// web/src/engraver/core/directions.ts
export const MAX_DIRECTION_TEXT_RUNES = 120;
export const CANONICAL_DYNAMIC_LEVELS: ReadonlySet<DynamicLevel>;
export const VALID_HAIRPIN_DIRECTIONS: ReadonlySet<HairpinDirection>;
export const VALID_DIRECTION_CATEGORIES: ReadonlySet<DirectionCategory>;
export const VALID_DIRECTION_PLACEMENTS: ReadonlySet<DirectionPlacement>;

export function escapeMeiXml(value: string): string;
export function formatMeiTstamp(onset: Rational, beatType: number, isGrace: boolean): string;

export class SpanHygieneSpec implements Specification<SpanDTO> {
  isSatisfiedBy(span: SpanDTO): boolean;
  failureReasons(span: SpanDTO): readonly string[];
}

export class DynamicSpanSpec {
  static fromSpan(span: Extract<SpanDTO, { readonly kind: "dynamic" }>): DynamicSpanSpec;
  isAccent(): boolean;
  anchorKey(): string;
  toMeiXml(staffN: number, indent: string): string;
}

export class DirectionSpanSpec {
  static fromSpan(span: DirectionSpanDTO): DirectionSpanSpec;
  effectivePlacement(): DirectionPlacement;
  trimmedText(): string;
  toMeiXml(staffN: number, tstamp: string, indent: string): string;
}

// web/src/engraver/core/spanIndex.ts (backward-compatible extension)
export interface EventLocation {
  readonly measureId: string;
  readonly staffId: string;
  readonly voiceId: string;
  readonly voiceSlot: VoiceSlot;
  readonly event?: EventDTO;
  readonly tstamp?: string;
}
```

**Error Contract:** Every invalid span kind, dynamic level, duplicate dynamic, direction category, direction placement, blank/overlong rune text, or cross-kind stray field throws `EngraverError("ErrInvalidScoreInput", message, { span })` (and surfaces as a failure reason through `EngraverInputSpec.failureReasons(score)`).

---

## 5. 12-Factor App / Agent Compliance

| Factor / Rule | Compliance in `engraver-mei-directions` |
| :--- | :--- |
| **II. Dependencies** | Zero new npm or Go packages; `package.json`, `go.mod`, and `go.sum` stay untouched |
| **III. Config** | Zero ambient env vars or mutable globals; placement defaults and rune limits are immutable constants |
| **VI. Stateless Processes** | `directions.ts`, `SpanIndex`, and `MeiSerializer` are pure deterministic functions of `ScoreDTO` |
| **XI. Structured Errors** | All rejections emit typed `EngraverError("ErrInvalidScoreInput", message, context)` |
| **Ontology Firewall** | `web_engraver` imports solely from `web_contracts` and intra-domain modules (`bizwf ontology check`) |
| **Disjoint Wave 2 Scope** | Zero file overlap with Wave 1 (`contracts`, `core-client`, `cmd/jiwa-wasm`) or Wave 2B (`playback`) |
| **Charter Path Guardrails** | Zero edits to `validate.ts`, `renderConfig.ts`, `web/src/editor/**`, `docs/ontology.cue`, or oracle scripts |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new domain type encapsulates invariants and domain behavior — zero anemic `0`-method structs.

- **Value Object (`DirectionSpanSpec` & `DynamicSpanSpec`):** Immutable value objects constructed strictly via validating static factories (`fromSpan`). `DirectionSpanSpec` owns `effectivePlacement()`, `trimmedText()`, and `toMeiXml(staffN, tstamp, indent)` (hiding Verovio 4.5.1's `<reh tstamp>` and `<dir><rend fontstyle="italic">` rules behind a deep module boundary). `DynamicSpanSpec` owns `isAccent()`, `anchorKey()`, and `toMeiXml(staffN, indent)`.
- **Specification (`SpanHygieneSpec` implementing `Specification<SpanDTO>`):** Encapsulates exhaustive `span.kind` membership, `HairpinDirection` validation, and cross-kind forbidden-field enforcement as a composable, stateless domain specification mirroring `EngraverInputSpec` and `HitMapCoverageSpec`.
- **Aggregate / Immutable Index (`SpanIndex`):** Enforces cross-span score invariants (unique `spanId`, unique dynamic per `(staffId, startEventId)`, permitted co-located directions, non-branching ties, two-pass chord lyric suppression) and owns measure-scoped MEI serialization (`serializeMeasureSpansXml`).
- **Pure Domain Service (`MeiSerializer` implementing `MeiSerializerPort`):** Coordinates `EngraverInputSpec`, exact `Rational` beat-onset timestamping (`formatMeiTstamp`), `SpanIndex.fromScore`, and deterministic MEI 5.0 XML emission without leaking any Verovio or DOM detail into the pure core.

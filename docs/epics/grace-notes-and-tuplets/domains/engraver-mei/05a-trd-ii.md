# 05a. TRD II — Domain & Essential Complexity Design (`engraver-mei`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Domain:** `engraver-mei` (Wave 1 — `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`)  
> **Upstream Gates Verified:** `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved`), `03c-test-fixtures.md` (`approved` by `qa-agent`), `docs/ontology.cue` (frozen read-only law), `AGENTS.md` (`04b` not active)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a`/`02b`/`01`: grace/tuplet validation, voice grouping, and MEI 5.0 serialization are stateless projections over immutable event DTOs; `EngravingSession` and `BarAccidentalState` introduce zero new lifecycle states)*  
> **Owner:** `tech-lead-domain` (`engraver-mei`)  
> **Downstream Consumers:** `swe-agent` (`engraver-mei`), `web-editor-rhythm` (Wave 3), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-9`, `AC-10` (`F-09A`–`F-09D`, `F-09N1`–`F-09N4`, `F-10A`, `F-10N1`–`F-10N2`, Mutants `M-19`, `M-20`, `M-21`)

---

## In Three Sentences

Today `web/src/contracts/score.ts` and `web/src/engraver/` reject zero-duration grace events, emit no `grace=` attributes, and wrap every non-dyadic tuplet note in its own isolated invisible `<tuplet>` tag, breaking real beaming, brackets, and numerals. This design widens event DTOs with backward-compatible optional `grace` and `tuplet` metadata, introduces a pure `tupletGrace.ts` module owning Go-core validation parity and grouped tuplet layout policy, and upgrades `MeiSerializer`, `DurationSpec`, `MetricBeamPolicy`, `MetricContext`, `SpanIndex`, and `BarAccidentalState` for exact MEI 5.0 engraving. All Western grace-note slash, cue-scaling, beam, and tuplet bracket/numeral layout stays delegated to vendored Verovio 4.5.1 WASM with zero warnings, 100% 1:1 hit-map bijection, and zero changes to `docs/ontology.cue` or `core/ports.ts`.

### At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/contracts/{score,index}.ts`, `web/src/engraver/**` |
| **New Pure Core Module** | `web/src/engraver/core/tupletGrace.ts` (`GraceTupletSpec`, `TupletGroupSpec`, `groupLayerItems`) |
| **MEI Grace Encoding** | Literal `grace="acc"` / `grace="unacc"` in `meiSerializer.ts`; `"64"` in `MeiDur`; separate grace `<beam>` |
| **MEI Tuplet Encoding** | Grouped `<tuplet num="..." numbase="..." bracket.visible="..." num.visible="...">` using written noteheads |
| **Accidentals & `<mRest>`** | `BarAccidentalState` sorts `(onset, graceRank, layerIdx, seqIdx)`; `isWholeBarMRest` guards tuplet/grace bars |
| **Hard LOC & ISP Caps** | `validate.ts < 420` LOC, `meiSerializer.ts <= 500` LOC, `ports.ts <= 4` methods, `state_diagram_needed: false` |

---

## 1. First-Principles Domain Invariants

The `engraver-mei` domain projects a notation-agnostic semantic `ScoreDTO` (v2.0) — now extended with optional zero-metric `grace` metadata and grouped exact-rational `tuplet` metadata — into deterministic MEI 5.0 XML for vendored `verovio@4.5.1` WASM plus a 100% 1:1 root-`viewBox` spatial hit-map, with **zero custom Western glyph rendering** (`AGENTS.md` §1.3) and **zero AST mutation**.

### 1.1 Irreducible Domain Invariants (`EMI-1` – `EMI-8`)

1. **`EMI-1` — Canonical Grace & Tuplet Validation Parity (`AC-9`, `F-09N1`):**  
   `EngraverInputSpec` (delegating to `GraceTupletSpec`) MUST enforce exact parity with pure-Go `pkg/core/note/event.go` and `pkg/core/score/part.go`:
   - **Grace events (`ev.grace !== undefined`):**
     - Permitted strictly on pitched events (`kind === "note"` or `"chord"`); forbidden on `kind === "rest"` (even via unsafe runtime casts).
     - Metric `ev.duration` MUST equal exact `0/1` (`Rational.ZERO`); contributes zero to measure capacity sums.
     - `grace.kind` MUST be `"acciaccatura"` or `"appoggiatura"`.
     - `grace.displayDuration` MUST be a strictly positive plain or single-dotted dyadic value in `1/4..1/64` (`dur` in `{"4","8","16","32","64"}`, `dots <= 1`, non-tuplet `DurationSpec`).
     - MUST NOT carry `lyrics` (non-empty), `fermata`, or `tuplet`.
   - **Non-grace events (`ev.grace === undefined`):** Retain strict positive metric duration validation (`dur.isPositive()`).
   - **Tuplet events (`ev.tuplet !== undefined`):**
     - Permitted on `note`, `chord`, and `rest`; forbidden on grace events.
     - `groupId` MUST be a non-empty non-whitespace string; `actualNotes` an integer `>= 2`; `normalNotes` an integer `>= 1`.
     - `writtenDuration` MUST be a strictly positive plain or dotted dyadic notehead (`DurationSpec.fromRational(written).tuplet === null`, `dur` in `{"1","2","4","8","16","32","64"}`).
     - **Exact rational consistency:** `ev.duration` MUST equal `writtenDuration * (normalNotes / actualNotes)` in exact `Rational` arithmetic (rejecting quantized fractions such as `341/4096` and preserving literal non-coprime/stretched ratios such as `9:6`, `11:12`, and `13:12`).
     - Optional `bracket` MUST be boolean when defined; optional `showNumber` MUST be `"actual" | "both" | "none"` when defined.
   - **Voice-level contiguity:** All events sharing a `tuplet.groupId` inside a voice MUST form a single contiguous run with identical `(actualNotes, normalNotes)`; re-opening a closed `groupId` or mixing ratios inside one `groupId` fails `EngraverInputSpec`.
   - **Backward compatibility:** Omitting `grace` and `tuplet` remains 100% valid and produces byte-identical MEI output to Slice 3.
2. **`EMI-2` — Grace-Note MEI Encoding, Corpus Oracle Locality & Separate Beaming (`AC-9`, `F-09A`, `F-09N3`, kills `M-19`):**
   - `MeiSerializer` MUST emit literal `grace="acc"` (`acciaccatura`) or `grace="unacc"` (`appoggiatura`) directly inside `web/src/engraver/core/meiSerializer.ts` (satisfying `scripts/goal-corpus-oracle.sh` `pillar:grace-notes` and `architectureBoundary.test.ts`).
   - Grace attributes serialize on `<note ...>` for `kind === "note"` and on `<chord ...>` (never on child `<note>`s) for `kind === "chord"`, using written `dur` (with `"64"` supported in `MeiDur`) and optional `dots` derived from `grace.displayDuration`.
   - **Separate grace beaming:** Two or more consecutive flagged grace events (`displayDuration` in `1/8..1/64`, plain or single-dotted) wrap in their own `<beam>` container. Unflagged grace events (`1/4` / dotted `3/8`) emit un-beamed.
   - **Main-beam isolation:** Any intervening grace event splits adjacent main-note beams cleanly; a grace event is NEVER placed inside a main-note `<beam>`.
   - **Trailing *Nachschlag*:** Trailing end-of-measure grace events (single or multi-note grace beam after the last metric event) serialize in exact `voice.events` order with their original `xml:id`.
3. **`EMI-3` — Grouped `<tuplet>` Containers & Written-Duration Inner Beaming (`AC-9`, `F-09B`, kills `M-20`):**
   - Every contiguous run of events sharing `ev.tuplet.groupId` serializes inside **one** `<tuplet num="${actualNotes}" numbase="${normalNotes}" bracket.visible="${bracketVisible}" num.visible="${numVisible}"${formatAttr}>...</tuplet>` container (never single-note wrappers).
   - **Written notehead durations:** Every member inside the group (note, chord, or rest) serializes its MEI `dur` and `dots` from `ev.tuplet.writtenDuration` (never from scaled `ev.duration`).
   - **Written-duration inner beaming:** Contiguous pitched members (`note` or `chord`) inside the `<tuplet>` whose `writtenDuration` is flagged (`1/8`, `1/16`, `1/32`, `1/64`, plain or dotted) wrap in an inner `<beam>` when run length `>= 2`. Quarter-note/half-note tuplets NEVER beam; tuplet rests break the inner `<beam>` cleanly WITHOUT closing `<tuplet>`.
   - **Bracket & numeral visibility rules:**
     - `bracket.visible`: equals `String(first.tuplet.bracket)` when explicitly defined; otherwise `"false"` iff all members form one continuous inner `<beam>` of notes/chords (`innerItems.length === 1 && innerItems[0].kind === "beam"`), else `"true"`.
     - `num.visible` / `num.format`: `"none"` -> `num.visible="false"`; `"both"` -> `num.visible="true" num.format="ratio"`; `"actual"` or omitted -> `num.visible="true"`.
   - **Legacy fallback preservation:** `DurationSpec.wrapXml` remains active ONLY for events without `ev.tuplet` whose duration is non-dyadic (preserving existing `5/10` pickup fixture compatibility with zero regression).
4. **`EMI-4` — Whole-Bar `<mRest>` Guard (`AC-9`, `F-09C`, `F-09N2`, kills `M-20`):**  
   `MetricContext.isWholeBarMRest(events, voiceCount)` MUST return `false` whenever the single rest carries `ev.tuplet !== undefined` or the voice contains any grace event (ensuring tuplet rests and bars containing grace notes never collapse into `<mRest>`).
5. **`EMI-5` — Cross-Voice Grace Accidental Ordering (`AC-9`, `F-09C`, kills `M-21`):**  
   `BarAccidentalState.resolveMeasureVoices` MUST sort pitched events across layers by exact `(onset, graceRank, layerIdx, seqIdx)` where `graceRank = ev.grace !== undefined ? -1 : 1`, guaranteeing a grace note in any voice resolves its accidental strictly before a main note at the same metric onset in any voice, while trailing bar-end *Nachschlag* notes (`onset === capacity`) resolve strictly after all metric notes in the bar.
6. **`EMI-6` — Grace Span Semantics (`AC-9`, `AC-10`, `F-10A`):**  
   `SpanIndex` MUST reject any `SpanTie` targeting a grace event (start or end), while permitting all three grace-anchored `SpanSlur` shapes (grace-to-main at equal beat, grace-to-grace at equal beat, main-to-trailing-grace) to emit `<slur xml:id="..." staff="${staffN}" startid="#${start}" endid="#${end}"/>`.
7. **`EMI-7` — Strict 1:1 Hit-Map Bijection & Monotonic `anchorX` (`AC-10`, `F-10A`, `F-10N1`, `F-10N2`, kills `M-20`, `M-21`):**
   - Every AST event — including leading grace notes, grace chords, multi-note grace beams, trailing *Nachschlag* notes, and tuplet notes/chords/rests — keeps `xml:id="${ev.eventId}"`.
   - Verovio's `<g class="tuplet">`, `<g class="tupletBracket">`, and `<g class="tupletNum">` wrappers never pollute `rendered.events` (`rendered.events.size === totalAstEvents`).
   - Every `EventHitBox` has positive finite `bbox` (`width > 0 && height > 0`), and `anchorX` is strictly monotonically increasing along `voice.events` (leading grace `<` host note, and main note `<` trailing *Nachschlag*), with `0` Verovio 4.5.1 log warnings (`F-09N4`).
8. **`EMI-8` — Ontology, Contract Partition & LOC Ratchets (`AC-9`, `F-09D`):**
   - Exclusive write scope: `web/src/contracts/score.ts`, `web/src/contracts/index.ts`, and `web/src/engraver/**`. Never touch `commands.ts`, `engraver.ts`, `playback.ts`, `rational.ts`, sibling domains, or `docs/ontology.cue`.
   - `web/src/engraver/core/**` stays 100% pure (`0` DOM, `0` WASM, `0` Verovio, `0` adapter/sibling imports), every core file `<= 500` LOC (`meiSerializer.ts <= 500` LOC), `validate.ts` and `hitMapCoverageSpec.ts` strictly `< 420` LOC, `core/ports.ts` untouched (`<= 4` methods/interface), and `Rational` never duplicated.

### 1.2 Pure State Transitions ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{EngraverError}$)

No new lifecycle state machine is introduced (`state_diagram_needed: false`):
- **`EngravingSession` (`core/session.ts`):** Unchanged lifecycle (`Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed`, plus `InitFailed` retry and unpoisoned `abortRender()` rollback when `EngraverInputSpec` rejects malformed grace/tuplet payloads).
- **`BarAccidentalState` (`core/accidentals.ts`):** Same immutable per-bar `(step, octave)` transition algebra; only its multi-voice sort key refines equal-onset tie-breaking via `graceRank` (`-1` vs `1`).
- **Stateless Projection:** `MeiSerializer.serialize(ScoreDTO) -> MeiDocument | EngraverError`, `GraceTupletSpec.validateEvent(...)`, and `groupLayerItems(...)` are 100% pure functions over immutable DTOs.

---

## 2. Essential Complexity (Pure Domain Core)

All grace/tuplet validation, written-duration resolution, separate grace beaming, contiguous tuplet grouping, accidental ordering, and MEI 5.0 XML emission live inside **`web/src/engraver/core/`** with zero browser/WASM/I/O imports:

```text
web/src/contracts/
  score.ts                    # UPGRADED: GraceKind, TupletShowNumber, GraceMetaDTO, TupletMetaDTO + optional event fields
  index.ts                    # UPGRADED: re-export GraceKind, GraceMetaDTO, TupletMetaDTO, TupletShowNumber

web/src/engraver/
  core/                       # PURE DOMAIN CORE (0 DOM, 0 WASM, 0 Verovio, <= 500 LOC/file)
    tupletGrace.ts            # NEW (~230 LOC): GraceTupletSpec, TupletGroupSpec, VoiceLayerItem, groupLayerItems
    duration.ts               # UPGRADED (~106 LOC): extend MeiDur with "64" & flagged 64th support
    beaming.ts                # UPGRADED (~115 LOC): grace-safe zero-dur handling, separate grace beams, tuplet boundaries
    accidentals.ts            # UPGRADED (~198 LOC): (onset, graceRank, layerIdx, seqIdx) chronological sort
    metricContext.ts          # UPGRADED (~98 LOC): isWholeBarMRest rejects tuplet rests & grace bars
    spanIndex.ts              # UPGRADED (~394 LOC): reject SpanTie targeting grace events; keep grace slurs
    validate.ts               # UPGRADED (~378 LOC, < 420 cap): delegates grace/tuplet & group contiguity to GraceTupletSpec
    meiSerializer.ts          # UPGRADED (~445 LOC, <= 500 cap): literal grace="acc|unacc" & grouped <tuplet> emission
    clef.ts | errors.ts | expression.ts | hitMapCoverageSpec.ts | hitMapNormalizer.ts |
      keySignature.ts | ports.ts | renderConfig.ts | session.ts  # UNCHANGED (preserved)
  adapters/
    svgDomGeometryExtractor.ts | verovioLoader.ts | verovioToolkitAdapter.ts  # UNCHANGED (verified by tests)
  verovioEngraver.ts          # UNCHANGED facade implementing EngraverPort
  index.ts                    # UPGRADED: re-exports GraceTupletSpec, TupletGroupSpec, groupLayerItems, VoiceLayerItem
```

### 2.1 Core Algorithm Designs

#### A. `DurationSpec` 64th-Note Extension (`web/src/engraver/core/duration.ts`, ~106 LOC)
- Extend `export type MeiDur = "1" | "2" | "4" | "8" | "16" | "32" | "64";`.
- Append `[64, "64"]` to `DYADIC_DENOMINATORS` so plain `1/64`, single-dotted `3/128`, and double-dotted `7/256` resolve cleanly without falling into the non-dyadic fallback.
- Extend `isFlagged()` to include `this.dur === "64"`:
  ```ts
  isFlagged(): boolean {
    return (
      this.tuplet === null &&
      (this.dur === "8" || this.dur === "16" || this.dur === "32" || this.dur === "64")
    );
  }
  ```
- Retain `wrapXml(innerXml)` strictly for legacy non-dyadic events where `ev.tuplet === undefined`.

#### B. `GraceTupletSpec` & `TupletGroupSpec` Deep Module (`web/src/engraver/core/tupletGrace.ts`, ~230 LOC)
Cohesive pure module keeping `validate.ts < 420` LOC and `meiSerializer.ts <= 500` LOC:

1. **`GraceTupletSpec` (Immutable Value Object):**
   - `static isGraceEvent(ev: EventDTO): boolean` — `ev.kind !== "rest" && ev.grace !== undefined`.
   - `static validateEvent(ev: EventDTO, duration: Rational, reasons: string[]): void` (flat guard clauses, `nesting <= 3`):
     - Inspects raw `(ev as { grace?: unknown }).grace`:
       - If defined on `ev.kind === "rest"`, pushes `Rest event ${ev.eventId} must not carry grace metadata` and returns early.
       - If defined on `note`/`chord`:
         1. Requires `duration.isZero()` (else `Grace event ${ev.eventId} must have zero metric duration`).
         2. Requires `grace.kind === "acciaccatura" || grace.kind === "appoggiatura"`.
         3. Parses `grace.displayDuration` via `Rational.fromFraction` + `DurationSpec.fromRational` and requires `spec.tuplet === null && spec.dots <= 1 && GRACE_ALLOWED_DURS.has(spec.dur)` (`{"4","8","16","32","64"}`).
         4. Rejects non-empty `ev.lyrics`, `ev.fermata !== undefined`, and `ev.tuplet !== undefined`.
     - If `grace` is absent:
       - Requires `duration.isPositive()` (exact pre-existing check: `Non-positive duration on event ${ev.eventId}`).
     - If `ev.tuplet !== undefined`:
       1. Requires `typeof tuplet.groupId === "string" && tuplet.groupId.trim().length > 0`.
       2. Requires `Number.isInteger(tuplet.actualNotes) && tuplet.actualNotes >= 2` and `Number.isInteger(tuplet.normalNotes) && tuplet.normalNotes >= 1`.
       3. Parses `tuplet.writtenDuration` via `Rational.fromFraction` + `DurationSpec.fromRational` and requires `written.isPositive() && spec.tuplet === null`.
       4. Enforces exact rational identity: `duration.equals(written.mul(Rational.of(tuplet.normalNotes, tuplet.actualNotes)))`.
       5. Validates optional `bracket` (`boolean`) and `showNumber` (`"actual" | "both" | "none"`).
   - `static validateVoiceTupletGroups(voiceId: string, events: readonly EventDTO[], reasons: string[]): void`:
     - Single linear scan tracking `closedGroups: Set<string>`, `activeGroupId: string | null`, and `activeRatio: { actual: number; normal: number } | null`.
     - When `ev.tuplet` is absent: if `activeGroupId !== null`, add to `closedGroups` and reset `activeGroupId = null`.
     - When `ev.tuplet` is present:
       - If `gid === activeGroupId`: verify `actualNotes === activeRatio.actual && normalNotes === activeRatio.normal` (else push ratio-mismatch reason).
       - Else: if `activeGroupId !== null`, close it; if `closedGroups.has(gid)`, push non-contiguous `groupId` reason; start new `activeGroupId = gid`.
   - Instance behavioral methods (`GraceTupletSpec.fromEvent(ev: EventDTO)`):
     - `isGrace(): boolean`, `isTuplet(): boolean`
     - `graceKind(): GraceKind | null`
     - `resolveDurationSpec(): DurationSpec` — resolves from `grace.displayDuration`, else `tuplet.writtenDuration`, else `ev.duration`.
     - `shouldWrapLegacyTuplet(): boolean` — `true` iff `!isGrace() && !isTuplet()` (preserves `5/10` pickup legacy fallback).

2. **`TupletGroupSpec` (Immutable Value Object) & `groupLayerItems`:**
   - `TupletGroupSpec.fromEvents(events: readonly EventDTO[]): TupletGroupSpec`:
     - Partitions `events` into `innerItems: readonly VoiceBeamItem[]` using **written** duration (`DurationSpec.fromRational(Rational.fromFraction(ev.tuplet!.writtenDuration)).isFlagged()`):
       - Contiguous pitched (`note`/`chord`) events with flagged written duration form an inner `{ kind: "beam", events }` when run length `>= 2`, else `{ kind: "single", event }`.
       - Tuplet rests and unflagged written durations (quarter/half/whole) flush any active inner beam and emit `{ kind: "single", event }`, keeping the `<tuplet>` container intact.
     - Computes `bracketVisible: boolean`:
       - If `first.tuplet.bracket !== undefined`, uses `first.tuplet.bracket`.
       - Else `!(innerItems.length === 1 && innerItems[0]!.kind === "beam")`.
     - Computes `numVisible: boolean` and `numFormat: "ratio" | null` from `first.tuplet.showNumber`:
       - `"none"` -> `{ numVisible: false, numFormat: null }`
       - `"both"` -> `{ numVisible: true, numFormat: "ratio" }`
       - `"actual"` / `undefined` -> `{ numVisible: true, numFormat: null }`
     - Exposes `toMeiOpenAttrs(): string` returning `num="${this.num}" numbase="${this.numbase}" bracket.visible="${this.bracketVisible}" num.visible="${this.numVisible}"${this.numFormat ? ' num.format="ratio"' : ""}`.
   - `export type VoiceLayerItem = VoiceBeamItem | { readonly kind: "tuplet"; readonly group: TupletGroupSpec };`
   - `export function groupLayerItems(beamItems: readonly VoiceBeamItem[]): readonly VoiceLayerItem[]`:
     - Pure single-pass folder over `MetricBeamPolicy.partitionVoiceEvents` output: merges contiguous `{ kind: "single", event }` items sharing a non-empty `event.tuplet.groupId` into `{ kind: "tuplet", group: TupletGroupSpec.fromEvents(run) }`, passing all non-tuplet `single` and `beam` items (including grace beams and main beams) through untouched.

#### C. `MetricBeamPolicy` Grace-Safe & Tuplet-Boundary Partitioning (`web/src/engraver/core/beaming.ts`, ~115 LOC)
Maintain the exact 2-method `BeamBucketPolicy` port while cleanly handling zero-duration grace events and tuplet boundaries:
- Maintain two disjoint accumulators: `activeMainRun: PitchedEventDTO[]` and `activeGraceRun: PitchedEventDTO[]`.
- For each `ev` in `events`:
  1. **Grace event (`ev.kind !== "rest" && ev.grace !== undefined`):**
     - Flush `activeMainRun` (`activeBucket = -1`) so main-note beams NEVER cross a grace note (`M-19`).
     - Do NOT advance `offset` (`ev.duration` is `0/1`) and do NOT call `DurationSpec.fromRational(ev.duration)`.
     - Compute `graceDurSpec = DurationSpec.fromRational(Rational.fromFraction(ev.grace.displayDuration))`.
     - If `graceDurSpec.isFlagged()`, push `ev` to `activeGraceRun`; else flush `activeGraceRun` and emit `{ kind: "single", event: ev }`.
     - `continue`.
  2. **Non-grace event:**
     - Flush `activeGraceRun` so grace beams NEVER merge with main notes (`M-19`).
     - Compute `dur = Rational.fromFraction(ev.duration)`, `metricStart = origin.add(offset)`, `metricEnd = metricStart.add(dur)`, `offset = offset.add(dur)`.
     - If `ev.tuplet !== undefined`: flush `activeMainRun` (`activeBucket = -1`) and emit `{ kind: "single", event: ev }` (deferred to `groupLayerItems` while advancing exact rational `offset` so metric beam buckets *after* the tuplet stay exact!).
     - Otherwise: apply existing metric bucket beaming logic (`durSpec.isFlagged() && dur.lt(Rational.QUARTER) && metricEnd.compare(bucketEnd) <= 0`).
- At loop end: flush both `activeGraceRun` and `activeMainRun`.

#### D. `BarAccidentalState`, `MetricContext`, `SpanIndex` & `EngraverInputSpec` Surgical Updates
- **`accidentals.ts` (~198 LOC):** Add `readonly graceRank: -1 | 1` (`ev.grace !== undefined ? -1 : 1`) to `ChronologicalPitchedEntry`; update sort comparator to:
  ```ts
  entries.sort(
    (a, b) =>
      a.onset.compare(b.onset) ||
      a.graceRank - b.graceRank ||
      a.layerIdx - b.layerIdx ||
      a.seqIdx - b.seqIdx
  );
  ```
- **`metricContext.ts` (~98 LOC):** In `isWholeBarMRest`, add guard `if (only.tuplet !== undefined) return false;` (and `events.length !== 1` already guards any bar containing a grace note plus rest).
- **`spanIndex.ts` (~394 LOC):** In `resolveTieTarget`, reject `startEv.grace !== undefined || endEv.grace !== undefined` with `ErrInvalidScoreInput` (`Tie ${span.spanId} cannot target a grace event`); `SpanSlur` continues accepting pitched grace notes in all 3 slur topologies.
- **`validate.ts` (~378 LOC, `< 420` hard cap):** Replace inline `!dur.isPositive()` with `GraceTupletSpec.validateEvent(ev, dur, reasons)`, and call `GraceTupletSpec.validateVoiceTupletGroups(voice.voiceId, voice.events, reasons)` after each voice event loop.

#### E. `MeiSerializer` Grace & Grouped `<tuplet>` Emission (`web/src/engraver/core/meiSerializer.ts`, ~445 LOC, `<= 500` cap)
Keep literal `grace="acc"`, `grace="unacc"`, and `<tuplet` directly inside `meiSerializer.ts` (`EMI-2`, `EMI-3`):
1. In `serializeMeasure` (inside the non-`<mRest>` branch):
   ```ts
   const layerItems = groupLayerItems(this.beamPolicy.partitionVoiceEvents(voice.events, metricCtx));
   ```
   Render each `VoiceLayerItem` via a concise `serializeLayerItem` helper:
   - `item.kind === "tuplet"`:
     ```ts
     const innerLines = item.group.innerItems.map((inner) =>
       this.serializeBeamOrSingle(inner, resolvedByEventId, resolvedChordByEventId, stemDir, spanIndex, "                    ")
     );
     layerItemsXml.push(
       `                  <tuplet ${item.group.toMeiOpenAttrs()}>\n${innerLines.join("\n")}\n                  </tuplet>`
     );
     ```
   - `item.kind === "beam"` or `"single"`: delegates to `serializeBeamOrSingle(..., "                  ")`.
2. In `serializeEvent` and `serializeChordEvent`:
   - Resolve `gtSpec = GraceTupletSpec.fromEvent(ev)` and `durSpec = gtSpec.resolveDurationSpec()`.
   - Compute `const graceAttr = ev.kind !== "rest" && ev.grace ? (ev.grace.kind === "acciaccatura" ? ' grace="acc"' : ' grace="unacc"') : "";` (literal `grace="acc"` / `grace="unacc"` right in `meiSerializer.ts`).
   - Emit `graceAttr` on `<note ...>` (for `kind === "note"`) and on `<chord ...>` (for `kind === "chord"`, never on child `<note>`s).
   - Wrap with `durSpec.wrapXml(...)` ONLY when `gtSpec.shouldWrapLegacyTuplet()` is `true` (leaving grouped `<tuplet>` and grace events unwrapped by legacy fallback).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser SVG DOM and Verovio WASM concerns remain strictly isolated inside `web/src/engraver/adapters/` with **zero production code changes required**:

### 3.1 `SvgDomGeometryExtractor` Isolation Guarantee (`adapters/svgDomGeometryExtractor.ts`)
- **Grace note & grace chord indexing:** Verovio renders `<note xml:id="ev_g" grace="acc"/>` as `<g id="ev_g" class="note">` (with `.notehead`) and `<chord xml:id="ev_gc" grace="unacc">` as `<g id="ev_gc" class="chord">` (wrapping `<g id="ev_gc__p0" class="note">`). The existing `[id].chord, [id].note, [id].rest, [id].mRest` selector + chord-child filter indexes every grace note and grace chord 1:1 with exact `.notehead` anchors and zero child-note pollution.
- **Zero tuplet wrapper pollution (`EMI-7`, kills `M-20`):** Verovio renders `<g class="tuplet">`, `<g class="tupletBracket">`, and `<g class="tupletNum">` around tuplet members; none match `[id].chord, [id].note, [id].rest, [id].mRest`, so `rendered.events.size === totalAstEvents` strictly.
- Verified directly by new unit tests in `svgGeometryExtractor.test.ts` and offline Headless Chromium Verovio 4.5.1 WASM tests in `gate1-multistaff-verovio.spec.ts`.

### 3.2 Unchanged Vendored Verovio 4.5.1 Runtime (`verovioLoader.ts`, `verovioToolkitAdapter.ts`, `renderConfig.ts`)
- Vendored `verovio@4.5.1` non-Humdrum WASM (`web/public/vendor/verovio/`, `0` external CDN calls) natively renders MEI 5.0 `grace="acc"`, `grace="unacc"`, grace `<beam>` runs, trailing *Nachschlag*, grace `<chord>`, `"64"` grace durations, all 3 grace `<slur>` shapes, and grouped `3:2`, `9:6`, `11:12`, and `13:12` `<tuplet>` containers (including tuplet rests) with **0 log warnings** using existing `RenderConfig` options.

---

## 4. SOLID Interface Contracts & API Schemas

All interfaces strictly obey **ISP (`<= 4` methods per interface)** and **DIP (`web/src/engraver/core/ports.ts` owns all internal ports; adapters depend inward)**. Zero methods are added to `EngraverPort` or any port in `core/ports.ts`.

### 4.1 Widened Shared Contracts (`web/src/contracts/{score,index}.ts`)

```ts
// web/src/contracts/score.ts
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

// Optional fields added to existing DTOs (100% backward compatible):
// NoteEventDTO & ChordEventDTO:
//   readonly grace?: GraceMetaDTO;
//   readonly tuplet?: TupletMetaDTO;
// RestEventDTO:
//   readonly tuplet?: TupletMetaDTO;
```

`web/src/contracts/index.ts` re-exports `GraceKind`, `GraceMetaDTO`, `TupletMetaDTO`, and `TupletShowNumber` from `./score`.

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

### 4.3 New Pure Module API (`web/src/engraver/core/tupletGrace.ts`)

```ts
export type VoiceLayerItem =
  | VoiceBeamItem
  | { readonly kind: "tuplet"; readonly group: TupletGroupSpec };

export class GraceTupletSpec {
  static isGraceEvent(ev: EventDTO): boolean;
  static validateEvent(ev: EventDTO, duration: Rational, reasons: string[]): void;
  static validateVoiceTupletGroups(
    voiceId: string,
    events: readonly EventDTO[],
    reasons: string[]
  ): void;
  static fromEvent(ev: EventDTO): GraceTupletSpec;
  isGrace(): boolean;
  isTuplet(): boolean;
  graceKind(): GraceKind | null;
  resolveDurationSpec(): DurationSpec;
  shouldWrapLegacyTuplet(): boolean;
}

export class TupletGroupSpec {
  readonly groupId: string;
  readonly num: number;
  readonly numbase: number;
  readonly bracketVisible: boolean;
  readonly numVisible: boolean;
  readonly numFormat: "ratio" | null;
  readonly innerItems: readonly VoiceBeamItem[];
  static fromEvents(events: readonly EventDTO[]): TupletGroupSpec;
  toMeiOpenAttrs(): string;
}

export function groupLayerItems(
  beamItems: readonly VoiceBeamItem[]
): readonly VoiceLayerItem[];
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `engraver-mei` |
| :--- | :--- |
| **II. Dependencies** | Zero new npm packages; vendored `verovio@4.5.1` non-Humdrum WASM (`0` external CDN URLs); Shared Kernel `Rational` imported solely from `web/src/contracts/rational.ts`. |
| **III. Config** | Layout options (`pageWidthPx`, `scale`, `layoutMode`) and `assetBaseUrl` remain injected via `EngraverOptions` and `VerovioEngraverDeps`. |
| **VI. Stateless Processes** | `GraceTupletSpec`, `TupletGroupSpec`, `groupLayerItems`, `DurationSpec`, `MetricBeamPolicy`, `EngraverInputSpec`, `HitMapCoverageSpec`, and `MeiSerializer` are 100% pure, deterministic, and stateless. |
| **IX. Disposability** | `EngravingSession.abortRender()` preserves the warm Verovio toolkit when invalid grace/tuplet DTOs fail validation; `dispose()` frees WASM memory with `0` DOM leaks. |
| **XI. Logs & Diagnostics** | Zero stray `console.log` in production code; malformed grace/tuplet inputs throw structured `EngraverError("ErrInvalidScoreInput", ...)`; Verovio 4.5.1 emits `0` warnings on valid grace/tuplet MEI. |
| **12-Factor Agent Guardrails** | Strict write scope (`web/src/contracts/{score,index}.ts`, `web/src/engraver/**`); 1:1 `xml:id` preservation; zero edits to `docs/ontology.cue`, `commands.ts`, `playback.ts`, or sibling domains. |

### Stage 5 Code Review Rejection Gates (Enforced by `tech-lead-domain`)
Reject (`request-changes`) any `swe-agent` diff if ANY of the following holds:
1. Any file under `web/src/engraver/core/**` imports `adapters/`, `verovio`, sibling domains, or DOM globals, or exceeds `500` LOC (`validate.ts` and `hitMapCoverageSpec.ts` MUST stay `< 420` LOC).
2. Literal `grace=` (`grace="acc"` / `grace="unacc"`) or `<tuplet` is moved out of `meiSerializer.ts` (breaking `scripts/goal-corpus-oracle.sh` Pillar 5 or `architectureBoundary.test.ts`).
3. Grace notes are merged into a main-note `<beam>`, or main-note beams cross an intervening grace note (`M-19`).
4. Contiguous `tuplet.groupId` members are wrapped in separate single-note `<tuplet>` tags instead of one grouped `<tuplet>`, quarter-note tuplets are beamed, tuplet rests close `<tuplet>` or collapse to `<mRest>`, or legacy non-dyadic events without `tuplet` metadata (`5/10` pickup) regress (`M-20`).
5. `BarAccidentalState.resolveMeasureVoices` sorts cross-voice grace notes after main notes at equal onset (`M-21`), or `SpanIndex` permits `SpanTie` on a grace note.
6. `EngraverInputSpec` fails to reject non-zero grace duration, grace on rest, grace with lyrics/fermata/tuplet, mismatched `writtenDuration * normalNotes / actualNotes`, or non-contiguous/mismatched `groupId` (`F-09N1`).
7. Verovio 4.5.1 emits any console warning during the golden grace/tuplet gate (`F-09N4`), `HitMapCoverageSpec` fails 1:1 bijection or strict monotonic `anchorX` (`F-10A`, `F-10N1`, `F-10N2`), any core class is an anemic `0`-method struct, any interface in `core/ports.ts` exceeds `4` methods, `Rational` is duplicated, `bizwf ontology check` fails, or any out-of-scope/protected file is modified.

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain abstraction encapsulates invariants and rich behavior — **zero anemic `0`-method structs** in `web/src/engraver/core/`:

- **Aggregate Root (`EngravingSession` — `core/session.ts`):** Governs Verovio WASM initialization, `RenderConfig` option-change caching, unpoisoned error rollback (`abortRender`) on invalid grace/tuplet inputs, and deterministic disposal.
- **Value Objects (Immutable with Domain Methods):**
  - `GraceTupletSpec` (`core/tupletGrace.ts`, **new**): Encapsulates Go-core parity validation for grace and tuplet metadata, voice-level `groupId` contiguity validation, written-vs-metric `DurationSpec` resolution, and legacy `<tuplet>` fallback gating (`isGraceEvent`, `validateEvent`, `validateVoiceTupletGroups`, `fromEvent`, `resolveDurationSpec`, `shouldWrapLegacyTuplet`).
  - `TupletGroupSpec` (`core/tupletGrace.ts`, **new**): Encapsulates contiguous tuplet grouping, written-duration inner beaming (rest-aware), automatic vs. explicit `bracket.visible` resolution, `num.visible`/`num.format` encoding, and MEI opening-attribute formatting (`fromEvents`, `toMeiOpenAttrs`).
  - `DurationSpec` (`core/duration.ts`, **upgraded**): Maps plain/dotted `1/1..1/64` and non-dyadic legacy durations into MEI attributes and flagged predicates (`fromRational`, `isTuplet`, `isFlagged`, `toMeiAttrs`, `wrapXml`).
  - `BarAccidentalState`, `MetricContext`, `SpanIndex`, `EventExpressionSpec`, `ClefSpec`, `KeySignatureSpec`, `RenderConfig`, and Shared Kernel `Rational` (read-only from `web/src/contracts/rational.ts`): Preserve exact rational arithmetic, grace-first accidental precedence, `<mRest>` guards, and grace-tie rejection.
- **Specifications (`Specification<T>` — `core/validate.ts`, `core/hitMapCoverageSpec.ts`):**
  - `EngraverInputSpec`: Composes `GraceTupletSpec` event and voice-group checks with existing 4-voice, chord, expression, and `SpanIndex` invariants before serialization.
  - `HitMapCoverageSpec`: Enforces 100% 1:1 AST-to-`EventHitBox` bijection (`rendered.events.size === totalAstEvents`) and strictly monotonic `anchorX` across leading graces, host notes, trailing *Nachschlag*, and grouped tuplets.
- **Strategy (`BeamBucketPolicy` / `MetricBeamPolicy` — `core/beaming.ts`):** Isolates meter-family beaming, separate grace-run beaming, and tuplet boundaries behind a 2-method strategy injected into `MeiSerializer`.
- **Factory & Ports/Adapters (`createVerovioEngraver` / `VerovioEngraver` — `verovioEngraver.ts`):** Composes pure domain core with `VerovioWasmLoader` and `SvgDomGeometryExtractor` via constructor-injected DIP ports for deterministic Node Vitest contract suites and offline Chromium Verovio 4.5.1 verification.

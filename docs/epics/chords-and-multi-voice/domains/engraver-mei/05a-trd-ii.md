# 05a. TRD II — Domain & Essential Complexity Design (`engraver-mei`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Domain:** `engraver-mei` (Wave 1 — `web/src/contracts/{score,engraver,index}.ts`, `web/src/engraver/**`)  
> **Upstream Gates Verified:** `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved`), `03c-test-fixtures.md` (`approved` by `qa-agent`), `docs/ontology.cue` (frozen read-only law), `AGENTS.md` (`04b` not active)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a`/`02b`/`01`: no new lifecycle state topology is introduced; `EngravingSession` and `BarAccidentalState` preserve their existing state transitions while extending per-bar resolution to chord tones and 4 layers)*  
> **Owner:** `tech-lead-domain` (`engraver-mei`)  
> **Downstream Consumers:** `swe-agent` (`engraver-mei`), `web-editor-chords` (Wave 3), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-9`, `AC-10` (`F-09A`–`F-09C`, `F-09N1`–`F-09N3`, `F-10A`, `F-10N1`–`F-10N2`, Mutants `M-11`, `M-18`, `M-19`)

---

## 1. First-Principles Domain Invariants

The `engraver-mei` domain projects a notation-agnostic semantic `ScoreDTO` (v2.0) — now extended with multi-note same-staff `KindChord` events (`>= 2` strictly ascending MIDI pitches), up to `4` independent voices per staff (`VoiceSlot = 0 | 1 | 2 | 3`, `LayerN = 1 | 2 | 3 | 4`), and per-pitch partial chord ties (`TieSpanDTO.tiePitch`) — into deterministic MEI 5.0 XML for vendored `verovio@4.5.1` WASM plus an exact 1:1 root-`viewBox` spatial hit-map, with **zero custom Western staff layout code** (`AGENTS.md` §1.3) and **zero AST mutation**.

### 1.1 Irreducible Domain Invariants (`EMI-1` – `EMI-8`)

1. **`EMI-1` — Disjoint Event Kinds & Strict Chord Pitch Order (`AC-9`, `F-09N1`):**  
   Every `EventDTO` in `ScoreDTO` satisfies mutually exclusive structural invariants enforced at the domain boundary (`EngraverInputSpec`):
   - `kind === "rest"`: no `pitch`, no `pitches`, no `lyrics`.
   - `kind === "note"`: valid `pitch` in `A0..C8` (`MIDI 21..108`), no `pitches`.
   - `kind === "chord"`: no `pitch`, `pitches.length >= 2`, every pitch valid in `A0..C8`, and **strictly ascending sounding MIDI**: $\forall i \in [1, k-1]: \text{midi}(p_{i-1}) < \text{midi}(p_i)$ (rejects descending, identical, and enharmonic-duplicate chords such as `[C#4, Db4]`).
2. **`EMI-2` — 4-Voice Staff Capacity & Multi-Voice `<mRest>` Exclusion (`AC-9`, `F-09N1`):**  
   Every measure on every staff MUST contain `1 <= measure.voices.length <= 4` (lifting the Epic 2 cap from `2` to `4`; zero `.voices.length > 2` checks remain in `validate.ts`). Every `voiceSlot` on `TieSpanDTO` / `SlurSpanDTO` satisfies `voiceSlot ∈ {0, 1, 2, 3}`. Whenever `measure.voices.length >= 2`, `MetricContext.isWholeBarMRest` returns `false` so all layers `1..4` emit explicit `<rest>` elements (never `<mRest>`).
3. **`EMI-3` — Deterministic MEI 5.0 `<chord>` & Child-Note `<tie>` Anchor Law (`AC-9`, `F-09A`, `F-09N3`, kills `M-18`):**  
   Verovio 4.5.1 emits an empty `<g class="tie"/>` (zero `<path>`) whenever `<tie startid="..." endid="..."/>` targets a `<chord>` ID directly. Therefore:
   - Every `ChordEventDTO` serializes as `<chord xml:id="{eventId}" dur="..." [dots="..."] [stem.dir="..."]>` containing ordered child `<note xml:id="{eventId}__p{idx}" pname="..." oct="..." [accid="..."] [accid.ges="..."]/>` elements (`idx = 0..pitches.length - 1`), followed by direct child `<verse n="..."><syl .../></verse>` elements when lyrics apply.
   - Every `<tie>` endpoint targeting a `KindChord` event resolves strictly to the matching child note ID `#${eventId}__p${idx}` (and `#${eventId}` when targeting `KindNote`).
   - `<slur>`, `<dynam>`, and `<hairpin>` continue targeting `#${eventId}` directly (including `<chord>` IDs).
4. **`EMI-4` — Partial Chord Tie Resolution, Per-MIDI Non-Branching & Two-Pass Lyrics Rule (`AC-9`, `F-09A`):**  
   Mirroring `score-core`'s canonical `resolveTieMIDI` semantics:
   - Non-tie spans (`slur`, `dynamic`, `hairpin`) MUST NOT carry `tiePitch` (`ErrInvalidScoreInput`).
   - Both tie endpoints MUST be pitched (`note` or `chord`). If `tiePitch` is provided, both endpoints MUST contain `midi(tiePitch)`. If `tiePitch` is omitted, `note -> note` (equal MIDI), `note -> chord` (chord contains note MIDI), and `chord -> note` (chord contains note MIDI) resolve unambiguously; `chord -> chord` without `tiePitch` is rejected with `ErrInvalidScoreInput`.
   - Tie branching checks key by `(eventId, midi)` so multiple distinct-MIDI partial ties coexist between two chords while duplicate outgoing/incoming ties on the same `(eventId, midi)` are rejected.
   - **Two-pass lyrics guard:** `SpanIndex.isTiedContinuation(eventId)` returns `true` for a `KindNote` with an incoming tie and for a `KindChord` **if and only if every pitch** in `ev.pitches` has an incoming tie. Partially-tied chords (`>= 1` newly attacked pitch) preserve their `<verse>/<syl>` lyrics in MEI output.
5. **`EMI-5` — Per-Tone Chronological 4-Layer Accidental Resolution & Octave Isolation (`AC-9`, `F-09B`):**  
   Within each staff and measure, `BarAccidentalState.resolveMeasureVoices(voices)` walks all `1..4` voices in deterministic exact rational chronological order `(onset asc, layerIdx asc, seqIdx asc)`, resolving each pitch of `KindChord` in ascending pitch order `0..k-1` into per-tone `ResolvedAccidental[]` entries keyed by `eventId`. Accidental slots remain keyed by `${step}:${octave}` so `[F#4, F♮5]` in C major emits `accid="s"` on `F4` with zero cross-octave bleed onto `F5`. If two pitches inside the same chord share identical `${step}:${octave}` with differing alters (e.g., `[F♮4, F#4]`), both tones emit explicit `@accid`.
6. **`EMI-6` — Mixed `<chord>`/`<note>` Metric Beaming & 4-Layer Alternating Stems (`AC-9`, `F-09C`):**  
   `MetricBeamPolicy` treats `PitchedEventDTO = NoteEventDTO | ChordEventDTO` uniformly: contiguous runs of `>= 2` flagged, non-tuplet `<note>` and/or `<chord>` events inside the same metric bucket wrap in `<beam>...</beam>` (never wrapping rests, quarters/longer, dotted quarters, or tuplets). On multi-voice staves (`voiceCount >= 2`), `<note>` and `<chord>` emit `stem.dir="up"` on odd layers (`1`, `3`) and `stem.dir="down"` on even layers (`2`, `4`); single-voice staves omit `stem.dir`.
7. **`EMI-7` — Strict 1:1 Chord-to-`EventHitBox` Bijection & DOM `<g class="note">` Preservation (`AC-10`, `F-10A`, `F-10N1`, kills `M-19`):**  
   Let $E(\text{Score})$ be the set of all AST `eventId`s (notes, chords, and rests) across `1..4` voices per staff.
   - `SvgDomGeometryExtractor` indexes `[id].chord, [id].note, [id].rest, [id].mRest` and excludes nested child chord notes via `!(el.classList.contains("note") && el.closest("g.chord") !== null)` — guaranteeing `keys(rendered.events) === E(Score)` with **zero** child `__p*` IDs in `rendered.events`.
   - Every `g.chord` yields strictly one `EventHitBox` with `layerN ∈ {1, 2, 3, 4}`, positive finite `bbox`, and notehead-centered `anchorX = (minNoteheadLeft + maxNoteheadRight) / 2` and `noteheadCenterY = (minNoteheadCenterY + maxNoteheadCenterY) / 2` (excluding stems, flags, lyrics, and accidentals) computed via the `O(1)` page-level CTM cache.
   - `svgMarkup` is returned untouched so every child `<g class="note">` inside `<g class="chord">` remains intact in the SVG DOM for corpus and Playwright E2E checks.
8. **`EMI-8` — Ontology, Contract Partition & `500`-LOC Hygiene (`AC-9`, `AC-10`, `F-09N1`, `F-10N2`, kills `M-11`):**  
   - Exclusive write paths: `web/src/contracts/{score,engraver,index}.ts` and `web/src/engraver/**`. Never touch `commands.ts`, `playback.ts`, `rational.ts`, sibling domains, or `docs/ontology.cue`.
   - `web/src/engraver/core/**` remains `100%` pure (`0` DOM, `0` WASM, `0` Verovio, `0` adapter/sibling imports) and every file stays `<= 500 LOC` (extracting `HitMapCoverageSpec` into `core/hitMapCoverageSpec.ts` so both `validate.ts` and `hitMapCoverageSpec.ts` stay `< 420 LOC`).
   - Shared Kernel `Rational` is imported strictly from `web/src/contracts/rational.ts` (`0` duplicates).

### 1.2 Pure State Transitions ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{EngraverError}$)

No new lifecycle states are introduced (`state_diagram_needed: false`):
- **`EngravingSession` (`core/session.ts`):** Unchanged transitions (`Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed`, `InitFailed` retry, `abortRender()` unpoisoned rollback, `RenderConfig` option-change cache).
- **`BarAccidentalState` (`core/accidentals.ts`):** Unchanged per-slot transitions (`KeyDefault <-> BarAltered(alter) -> CautionaryPending -> KeyDefault`, plus `resetKeySignature(nextKey)`). Extending `resolveMeasureVoices(voices: readonly VoiceDTO[])` folds `resolveNote(pitch)` across `1..4` layers and across each pitch `0..k-1` of `ChordEventDTO` in deterministic chronological `(onset, layerIdx, seqIdx, pitchIdx)` order without mutating prior state.

---

## 2. Essential Complexity (Pure Domain Core)

All musical serialization, validation, accidental folding, beaming, span anchoring, and hit-map normalization live under **`web/src/engraver/core/`** with zero browser/WASM/I/O imports and every file strictly `<= 500 LOC`:

```text
web/src/contracts/
  score.ts                          # UPGRADED: VoiceSlot (0..3), ChordEventDTO, TieSpanDTO (+tiePitch), EventDTO/SpanDTO unions
  engraver.ts                       # UPGRADED: LayerN (1..4), EventHitBox.layerN: LayerN
  index.ts                          # UPGRADED: re-export VoiceSlot, ChordEventDTO, TieSpanDTO, LayerN

web/src/engraver/
  core/                             # PURE DOMAIN CORE (0 DOM, 0 WASM, 0 Verovio, <= 500 LOC/file)
    errors.ts                       # UPGRADED: RawEventGeometry.layerN: LayerN
    spanIndex.ts                    # UPGRADED: computeMidiPitch, chordNoteXmlId, partial chord <tie> child anchors, 2-pass lyrics, voiceSlot 0..3
    accidentals.ts                  # UPGRADED: per-tone chord resolution across 1..4 layers (resolvedChordByEventId)
    beaming.ts                      # UPGRADED: PitchedEventDTO = NoteEventDTO | ChordEventDTO mixed beaming
    meiSerializer.ts                # UPGRADED: <chord xml:id> + child <note xml:id="...__pN"/> + 4-layer stems + chord lyrics
    hitMapCoverageSpec.ts           # NEW (extracted from validate.ts): HitMapCoverageSpec (LayerN 1..4, 1:1 chord bijection)
    validate.ts                     # UPGRADED (< 300 LOC): EngraverInputSpec (4 voices, KindChord strict MIDI order) + re-exports HitMapCoverageSpec
    hitMapNormalizer.ts             # UPGRADED: imports HitMapCoverageSpec from ./hitMapCoverageSpec; LayerN 1..4
    clef.ts | duration.ts | keySignature.ts | metricContext.ts | ports.ts | renderConfig.ts | session.ts  # UNCHANGED (preserved)
  adapters/
    svgDomGeometryExtractor.ts      # UPGRADED: [id].chord query, child g.note exclusion, notehead-centered chord anchor, LayerN 1..4
    verovioLoader.ts | verovioToolkitAdapter.ts  # UNCHANGED (vendored verovio@4.5.1 WASM)
  verovioEngraver.ts                # UNCHANGED facade implementing EngraverPort
  index.ts                          # UPGRADED: re-exports new pure helpers/types (HitMapCoverageSpec, computeMidiPitch, chordNoteXmlId, PitchedEventDTO)
```

### 2.1 Core Algorithm Designs

#### A. Pure Pitch MIDI & Child Note ID Helpers (`core/spanIndex.ts`)
Placed in `core/spanIndex.ts` (a pure leaf imported by both `validate.ts` and `meiSerializer.ts`, avoiding circular imports and avoiding any duplicate `Pitch` type):
- `computeMidiPitch(pitch: Pitch): number` — `(pitch.octave + 1) * 12 + STEP_SEMITONE[pitch.step] + pitch.alter`.
- `chordNoteXmlId(eventId: string, pitchIndex: number): string` — returns `${eventId}__p${pitchIndex}`.
- `isValidPitchInRange(pitch: Pitch | null | undefined): pitch is Pitch` — checks `VALID_STEPS.has(p.step)`, integer `octave`, integer `alter ∈ [-2..2]`, and `21 <= computeMidiPitch(p) <= 108`.

#### B. `SpanIndex` Partial Chord Ties & Two-Pass Lyrics (`core/spanIndex.ts`)
- Extend `EventLocation` with `readonly voiceSlot: VoiceSlot` and `readonly event?: EventDTO` (populated by `EngraverInputSpec` and `MeiSerializer`; optional for lightweight synthetic test stubs).
- Track `private readonly tieEndpointsBySpanId: ReadonlyMap<string, ResolvedTieEndpoints>` (`{ startXmlId: string; endXmlId: string }`).
- **Pass 1 (Span validation & tie resolution):**
  1. Reject empty/duplicate `spanId`, unknown `staffId`, out-of-range `voiceSlot` (not `0 | 1 | 2 | 3` on `tie`/`slur`), or invalid `startEventId`/`endEventId` staff ownership.
  2. Reject `(span as { tiePitch?: unknown }).tiePitch !== undefined` on `slur`, `dynamic`, or `hairpin`.
  3. On `slur`: if `startLoc.event` / `endLoc.event` are present, require `kind === "note" || kind === "chord"`.
  4. On `tie`: resolve `{ tieMidi, startXmlId, endXmlId }` via pure helper `resolveTieTarget(span, startEv, endEv)`:
     - Require both `startEv` and `endEv` pitched (`note` or `chord`).
     - If `span.tiePitch !== undefined`: validate `isValidPitchInRange(span.tiePitch)`, compute `tieMidi`, find matching pitch index in `startEv` and `endEv` (throw `ErrInvalidScoreInput` if absent in either).
     - Else (`span.tiePitch === undefined`):
       - `note -> note`: require equal MIDI.
       - `note -> chord`: match `midi(startEv.pitch)` in `endEv.pitches`.
       - `chord -> note`: match `midi(endEv.pitch)` in `startEv.pitches`.
       - `chord -> chord`: throw `ErrInvalidScoreInput` ("Chord-to-chord tie requires tiePitch").
     - Enforce per-MIDI non-branching via `tieOut` (`${startEventId}:${tieMidi}`) and `tieIn` (`${endEventId}:${tieMidi}`).
     - Map `startXmlId = startEv.kind === "chord" ? chordNoteXmlId(startEv.eventId, startPitchIdx) : startEv.eventId` (and symmetrically for `endXmlId`).
     - Record `tieMidi` into `incomingTiedMidisByEventId.get(endEv.eventId)`.
- **Pass 2 (Two-pass fully-tied continuation set):**
  - For each `[eventId, tiedMidis]` in `incomingTiedMidisByEventId`:
    - Look up `ev = eventLocationById.get(eventId)?.event`.
    - If `!ev || ev.kind === "note"`, add `eventId` to `tiedContinuationIds`.
    - If `ev.kind === "chord"`, add `eventId` to `tiedContinuationIds` **iff** `ev.pitches.every((p) => tiedMidis.has(computeMidiPitch(p)))`.
- **`serializeMeasureSpansXml(...)`:**
  - For `tie`: look up `endpoints = this.tieEndpointsBySpanId.get(span.spanId)` and emit `<tie xml:id="${id}" staff="${staffN}" startid="#${escapeXmlAttr(endpoints.startXmlId)}" endid="#${escapeXmlAttr(endpoints.endXmlId)}"/>`.
  - For `slur`, `dynamic`, `hairpin`: emit unchanged with `#${start}` / `#${end}` (targeting `<chord>` or `<note>` directly).

#### C. `EngraverInputSpec` (`core/validate.ts`) & Extracted `HitMapCoverageSpec` (`core/hitMapCoverageSpec.ts`)
- Extract `HitMapCoverageSpec`, `HitMapCoverageCandidate`, and `validateHitMapCoverage` into **`core/hitMapCoverageSpec.ts`** (~195 LOC) and re-export them from **`core/validate.ts`** (~275 LOC) and `index.ts`.
- In `HitMapCoverageSpec`: widen `const expectedLayerN = (vIdx + 1) as LayerN;` so layers `1..4` verify 1:1 against AST voices `0..3`, and `rendered.events.size === expectedEventIds.size` rejects any leaked child `__p*` ID (`M-19`).
- In `EngraverInputSpec`:
  - Lift `measure.voices.length > 2` to `measure.voices.length > 4` (`MAX_VOICES_PER_STAFF = 4`).
  - Record `eventLocationById.set(ev.eventId, { measureId, staffId, voiceId, voiceSlot: vIdx as VoiceSlot, event: ev })`.
  - Validate `ChordEventDTO` cleanly via a flat helper `validateChordEvent(ev, reasons)` (`fn <= 35 LOC`, `nesting <= 3`):
    - Reject runtime `pitch !== undefined`, reject `!Array.isArray(ev.pitches) || ev.pitches.length < 2`.
    - Walk `ev.pitches` validating `isValidPitchInRange(p)` and strictly increasing `midi > prevMidi`.
    - Validate `ev.lyrics` if present.
  - Guard `NoteEventDTO` against runtime `pitches !== undefined`, and `RestEventDTO` against runtime `pitch`/`pitches`/`lyrics`.

#### D. Per-Tone `BarAccidentalState` (`core/accidentals.ts`)
- Extend `MeasureVoiceAccidentalResult`:
  ```ts
  export interface MeasureVoiceAccidentalResult {
    readonly resolvedByEventId: ReadonlyMap<string, ResolvedAccidental>;
    readonly resolvedChordByEventId: ReadonlyMap<string, readonly ResolvedAccidental[]>;
    readonly nextState: BarAccidentalState;
  }
  ```
- Collect chronological entries for both `ev.kind === "note"` and `ev.kind === "chord"` across `voices[0..voices.length - 1]` (`1..4` layers), sorted by `(onset.compare(b.onset) || a.layerIdx - b.layerIdx || a.seqIdx - b.seqIdx)`.
- Add pure method `resolveChord(pitches: readonly Pitch[]): { readonly tones: readonly ResolvedAccidental[]; readonly nextState: BarAccidentalState }`:
  - Count occurrences of each `${p.step}:${p.octave}` slot within `pitches`.
  - Fold `state` across `pitches` in ascending order:
    - Call `res = state.resolveNote(p)`.
    - If `slotCount > 1` and `res.accid === null` (same-octave chromatic split within one chord, e.g., `[F♮4, F#4]` in C major), force explicit `accid: ALTER_TO_MEI[p.alter], accidGes: null` on that tone so the performer sees both accidentals unambiguously.
    - Advance `state = res.nextState`.
  - For distinct `(step, octave)` tones (including `[F#4, F♮5]` across octaves), `slotCount === 1` so `resolveNote` applies unmodified with strict octave isolation (`F-09B`).

#### E. Mixed Chord/Note `MetricBeamPolicy` (`core/beaming.ts`)
- Export `export type PitchedEventDTO = NoteEventDTO | ChordEventDTO;`.
- Widen `VoiceBeamItem`:
  ```ts
  export type VoiceBeamItem =
    | { readonly kind: "single"; readonly event: EventDTO }
    | { readonly kind: "beam"; readonly events: readonly PitchedEventDTO[] };
  ```
- Change `ev.kind === "note"` to `(ev.kind === "note" || ev.kind === "chord")` in `isBeamable`. Every existing bucket, dotted-note, rest, and tuplet rule stays unchanged.

#### F. Multistaff `<chord>` & 4-Layer `MeiSerializer` (`core/meiSerializer.ts`)
- Populate `event: ev` in `eventLocationById` with `voiceSlot: vIdx as VoiceSlot`.
- Generalize multi-voice stem direction:
  ```ts
  const stemDir: "up" | "down" | null =
    voiceCount >= 2 ? (layerN % 2 === 1 ? "up" : "down") : null;
  ```
- Pass `accResult: MeasureVoiceAccidentalResult` into `serializeEvent`:
  - `ev.kind === "rest"`: unchanged `<rest .../>`.
  - `ev.kind === "note"`: unchanged `<note .../>` (reads `accResult.resolvedByEventId.get(ev.eventId)`).
  - `ev.kind === "chord"`: extract helper `serializeChordEvent(ev, resolvedTones, durSpec, stemDir, spanIndex)` (`<= 35 LOC`):
    - Emit `<chord xml:id="${id}" ${durSpec.toMeiAttrs()}${stemAttr}>`
    - For each `(pitch, idx)` in `ev.pitches`: emit `<note xml:id="${escapeXml(chordNoteXmlId(ev.eventId, idx))}" pname="${pitch.step.toLowerCase()}" oct="${pitch.octave}"${accidAttr}${accidGesAttr}/>`
    - If `!spanIndex.isTiedContinuation(ev.eventId) && ev.lyrics?.length`: append `serializeLyricsXml(ev.lyrics)` as direct children of `<chord>`
    - Close `</chord>` and wrap with `durSpec.wrapXml(...)`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser SVG DOM and Verovio WASM concerns remain strictly isolated inside `web/src/engraver/adapters/`:

### 3.1 `SvgDomGeometryExtractor` (`adapters/svgDomGeometryExtractor.ts`)
1. **4-Layer Extraction (`resolveLayerN`):**
   - Replace binary `attrLayerN === 2 ? 2 : 1` with `resolveLayerN(layerEl, lIdx): LayerN`:
     - Parse `rawAttr = layerEl.getAttribute("data-n")`; if present, validate integer `1..4` (throw `EngraverError("ErrVerovioRender", ...)` if out of range).
     - Otherwise derive `lIdx + 1` and validate `1..4`.
2. **1:1 Chord Selection & Nested Child `g.note` Filter (`EMI-7`, kills `M-19`):**
   - Query:
     ```ts
     const eventEls = Array.from(
       layerEl.querySelectorAll("[id].chord, [id].note, [id].rest, [id].mRest")
     ).filter((el) => !(el.classList.contains("note") && el.closest("g.chord") !== null));
     ```
   - Never mutate or remove child `<g class="note">` elements from `svgMarkup`.
3. **Notehead-Centered Chord Anchor (`extractEventAnchor`):**
   - When `evEl.classList.contains("chord")`:
     - Query all `.notehead` descendants inside `evEl` and project each positive-dimension notehead through `projectElement(nh, cache)` (reusing the `O(1)` page CTM cache).
     - Compute `minLeft = min(r.x)`, `maxRight = max(r.x + r.width)`, `minCenterY = min(r.y + r.height / 2)`, `maxCenterY = max(r.y + r.height / 2)`.
     - Return `anchorX = (minLeft + maxRight) / 2` and `noteheadCenterY = (minCenterY + maxCenterY) / 2` (falling back to `fallbackBBox` center only if no positive `.notehead` exists).
   - Keep `.note` and `.rest`/`.mRest` anchor extraction unchanged.

### 3.2 Unchanged Infrastructure Adapters
- **`verovioLoader.ts` & `verovioToolkitAdapter.ts`:** Vendored `verovio@4.5.1` non-Humdrum WASM (`web/public/vendor/verovio/`, `<= 2.0 MB` gz, `0` CDN requests) already supports MEI 5.0 `<chord>`, child-note `<tie>`, 4 `<layer>` elements, and `svgAdditionalAttribute` (`staff@n`, `layer@n`, `measure@n`, `tie@staff`, `slur@staff`, `dynam@staff`, `hairpin@staff`) with `0` warnings — zero loader or toolkit adapter changes required.

---

## 4. SOLID Interface Contracts & API Schemas

All interfaces strictly obey **ISP (`<= 4` methods per interface)** and **DIP (`web/src/engraver/core/ports.ts` owns all internal ports; adapters depend inward)**. Zero methods are added to `EngraverPort` or any port in `core/ports.ts`.

### 4.1 Widened Shared Contracts (`web/src/contracts/{score,engraver,index}.ts`)

```ts
// web/src/contracts/score.ts
export type VoiceSlot = 0 | 1 | 2 | 3;

export interface ChordEventDTO {
  readonly eventId: string;
  readonly kind: "chord";
  readonly duration: Fraction;
  readonly pitches: readonly Pitch[]; // len >= 2, strictly ascending sounding MIDI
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

export type SpanDTO =
  | TieSpanDTO
  | {
      readonly spanId: string;
      readonly kind: "slur";
      readonly staffId: string;
      readonly voiceSlot: VoiceSlot;
      readonly startEventId: string;
      readonly endEventId: string;
    }
  | {
      readonly spanId: string;
      readonly kind: "dynamic";
      readonly staffId: string;
      readonly startEventId: string;
      readonly level: DynamicLevel;
    }
  | {
      readonly spanId: string;
      readonly kind: "hairpin";
      readonly staffId: string;
      readonly startEventId: string;
      readonly endEventId: string;
      readonly direction: HairpinDirection;
    };

// web/src/contracts/engraver.ts
export type LayerN = 1 | 2 | 3 | 4;

export interface EventHitBox {
  readonly eventId: string;
  readonly partId: string;
  readonly staffId: string;
  readonly voiceId: string;
  readonly measureId: string;
  readonly staffN: number;
  readonly layerN: LayerN;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly anchorX: number;
  readonly noteheadCenterY: number;
  readonly staffTop: number;
  readonly staffBottom: number;
}
```

### 4.2 Domain-Owned Internal Ports (`web/src/engraver/core/ports.ts` — Unchanged, All `<= 4` Methods)

| Interface | Methods | Count | Responsibility |
| :--- | :--- | :---: | :--- |
| `EngraverPort` (`contracts/engraver.ts`) | `init`, `render`, `dispose` | `3` | Public delegated engraving facade |
| `MeiSerializerPort` | `serialize` | `1` | Pure `ScoreDTO -> MeiDocument` serialization |
| `VerovioToolkitPort` | `setOptions`, `loadData`, `getPageCount`, `renderToSVG` | `4` | Minimal Verovio WASM execution contract |
| `VerovioRuntimeLoaderPort` | `loadToolkit`, `destroyToolkit` | `2` | WASM runtime initialization and teardown |
| `SvgGeometryExtractorPort` | `extractPageGeometry`, `dispose` | `2` | Root-`viewBox` SVG DOM geometry extraction |
| `BeamBucketPolicy` | `bucketSize`, `partitionVoiceEvents` | `2` | Meter-family beaming strategy (notes & chords) |
| `Specification<T>` | `isSatisfiedBy`, `failureReasons` | `2` | Composable input & hit-map invariant predicates |

### 4.3 Updated Core Data Contracts (`core/errors.ts`, `core/spanIndex.ts`, `core/accidentals.ts`)

- `RawEventGeometry.layerN`: widens from `1 | 2` to `LayerN` (`1 | 2 | 3 | 4`).
- `EventLocation`: `{ measureId: string; staffId: string; voiceId: string; voiceSlot: VoiceSlot; event?: EventDTO }`.
- `MeasureVoiceAccidentalResult`: `{ resolvedByEventId: ReadonlyMap<string, ResolvedAccidental>; resolvedChordByEventId: ReadonlyMap<string, readonly ResolvedAccidental[]>; nextState: BarAccidentalState }`.

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `engraver-mei` |
| :--- | :--- |
| **II. Dependencies** | Zero new npm packages; pinned local `verovio@4.5.1` non-Humdrum WASM (`<= 2.0 MB` gz, `0` CDN URLs); Shared Kernel `Rational` imported exclusively from `web/src/contracts/rational.ts`. |
| **III. Config** | Layout options (`pageWidthPx`, `scale`, `layoutMode`) and `assetBaseUrl` remain injected via `EngraverOptions` and `VerovioEngraverDeps`. |
| **VI. Stateless Processes** | `SpanIndex`, `EngraverInputSpec`, `HitMapCoverageSpec`, `BarAccidentalState`, `MetricBeamPolicy`, `MeiSerializer`, and `buildRenderedScore` are 100% pure, deterministic, and stateless. |
| **IX. Disposability** | `EngravingSession.abortRender()` preserves the warm Verovio toolkit on invalid chord/tie inputs; `dispose()` frees WASM memory and removes `[data-jiwa-engraver-host]` with `0` DOM leaks. |
| **XI. Logs & Diagnostics** | Zero stray `console.log` in production code; every invalid chord, voice-count overflow, or ambiguous tie throws structured `EngraverError{code, message, details}`; Verovio 4.5.1 emits `0` console warnings on valid MEI. |
| **12-Factor Agent Guardrails** | Strict write scope (`web/src/contracts/{score,engraver,index}.ts`, `web/src/engraver/**`); byte-deterministic MEI `<chord>` and `__pN` child IDs; zero edits to `docs/ontology.cue`, `commands.ts`, `playback.ts`, or sibling domains. |

### Stage 5 Code Review Rejection Gates (Enforced by `tech-lead-domain`)
Reject (`request-changes`) any `swe-agent` diff if ANY of the following holds:
1. Any file in `web/src/engraver/core/**` imports `adapters/`, `verovio`, sibling domains, or DOM globals, or exceeds `500 LOC` (specifically verify `validate.ts` and `hitMapCoverageSpec.ts` stay `< 420 LOC`).
2. `validate.ts` retains any `/\.voices\.length\s*>\s*2\b/` check or fails to reject `KindChord` with `< 2` pitches, unsorted/duplicate MIDI, or enharmonic duplicates (`[C#4, Db4]`).
3. `SpanIndex` emits `<tie startid="#chordId" endid="#chordId"/>` instead of child-note `#chordId__pN` anchors (`M-18`), allows `tiePitch` on non-tie spans, allows ambiguous `chord -> chord` ties without `tiePitch`, or strips lyrics from partially-tied chords.
4. `SvgDomGeometryExtractor` leaks nested `g.chord g.note` IDs into `rendered.events` (`M-19`), strips `<g class="note">` from `svgMarkup`, collapses layers `3`/`4` into `1`/`2`, or computes chord `anchorX`/`noteheadCenterY` from outer stem/lyric bbox instead of `.notehead` bounds.
5. Any core domain class becomes an anemic `0`-method struct, any interface in `core/ports.ts` exceeds `4` methods, `Rational` is duplicated, `bizwf ontology check` fails, any out-of-scope file (`commands.ts`, `playback.ts`, `editor/`, `playback/`, `docs/ontology.cue`) is edited, or any unit/Playwright Verovio 4.5.1 gate fails or emits Verovio warnings.

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain abstraction encapsulates invariants and rich behavior — **zero anemic `0`-method structs** in `web/src/engraver/core/`:

- **Aggregate Root (`EngravingSession` — `core/session.ts`):** Owns lifecycle state (`Uninitialized | Initializing | InitFailed | Ready | Rendering | Disposed`), warm `VerovioToolkitPort`, in-flight init promise, and `RenderConfig` cache with transactional methods (`beginInit`, `markReady`, `markInitFailed`, `beginRender`, `shouldUpdateOptions`, `completeRender`, `abortRender`, `dispose`).
- **Value Objects (Immutable with Domain Methods):**
  - `SpanIndex` (`core/spanIndex.ts`): Validates tie/slur/dynamic/hairpin endpoints and `voiceSlot ∈ 0..3`, resolves per-MIDI partial chord tie anchors to `#${eventId}__p${idx}`, computes two-pass fully-tied `tiedContinuationIds`, and renders origin-measure MEI 5.0 span XML (`fromScore`, `isTiedContinuation`, `spansStartingInMeasure`, `serializeMeasureSpansXml`).
  - `DurationSpec`, `ClefSpec`, `KeySignatureSpec`, `MetricContext`, `RenderConfig`, and Shared Kernel `Rational` (read-only from `web/src/contracts/rational.ts`): Preserve exact rational arithmetic, dotted-first duration encoding, 5-clef MEI attributes, multi-voice `<mRest>` guards (`voiceCount === 1`), and continuous/paginated Verovio options.
- **Pure State Machine / Reducer (`BarAccidentalState` — `core/accidentals.ts`):** Immutable per-staff accidental reducer with `initial`, `resolveNote`, `resolveChord` (per-tone octave-isolated resolution with same-octave chromatic split guard), `resolveMeasureVoices` (`1..4` layers in chronological exact rational order), `advanceBar`, and `resetKeySignature`.
- **Strategy (`BeamBucketPolicy` / `MetricBeamPolicy` — `core/beaming.ts`):** Encapsulates meter-family bucket rules and mixed `<chord>`/`<note>` flagged-run grouping behind a 2-method strategy injected into `MeiSerializer`.
- **Specifications (`Specification<T>` — `core/validate.ts`, `core/hitMapCoverageSpec.ts`):**
  - `EngraverInputSpec`: enforces disjoint `KindRest`/`KindNote`/`KindChord`, strict ascending chord MIDI, `1..4` voices/staff, `A0..C8` range, and `SpanIndex` validity before serialization.
  - `HitMapCoverageSpec`: enforces `100%` 1:1 AST-to-`EventHitBox` bijection (including `KindChord` and `layerN ∈ 1..4`), zero leaked child `__p*` IDs, positive `bbox`, finite `noteheadCenterY`, and monotonic `anchorX` per `(measure, staff, voice)`.
- **Factory & Ports/Adapters (`createVerovioEngraver` / `VerovioEngraver` — `verovioEngraver.ts`):** Composes pure domain core with `VerovioWasmLoader` and `SvgDomGeometryExtractor` via constructor-injected DIP ports for deterministic Node Vitest contract suites and offline Chromium Verovio 4.5.1 verification.

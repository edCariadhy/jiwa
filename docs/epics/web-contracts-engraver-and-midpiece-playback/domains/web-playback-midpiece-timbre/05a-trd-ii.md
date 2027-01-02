# 05a. TRD II — Domain & Essential Complexity Design (`web-playback-midpiece-timbre`)

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `web-playback-midpiece-timbre` (Wave 2 of 2 — depends on Wave 1 `wasm-contracts-and-delta-cache` merging `TimedEvent.timbrePresetId`; parallel with Wave 2A `engraver-mei-directions`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`web-playback-midpiece-timbre`)  
> **State Diagram:** `state_diagram_needed: false` *(pure stateless validation, memoized immutable value lookup, hot-swap predicate evaluation, and offline rendering projection; zero new `PlaybackSession` transport states or async handoffs)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `web_playback` [`web/src/playback`, `allowed_imports: ["web_contracts"]`], canonical entity `WebAudioPlayer`, shared kernel `Rational` owned by `web_contracts`)  
> **Exclusive Write Scope:** `web/src/playback/core/planValidation.ts`, `web/src/playback/core/validatedPlan.ts`, `web/src/playback/core/policies.ts`, `web/src/playback/core/hotSwap.ts`, `web/src/playback/core/stemExporter.ts`, `web/src/playback/timbre.test.ts`  
> **Read-Only References:** `web/src/contracts/playback.ts`, `web/src/playback/core/timbrePresets.ts`, `web/src/playback/ports.ts`, `web/src/playback/adapters/**`, `web/src/playback/core/__tests__/purity.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/editor/**` (`ports.ts` locked at `15` interfaces), `web/src/playback/core/timbrePresets.ts`, `web/src/playback/adapters/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`

---

## In Three Sentences

Today `ValidatedPlaybackPlan` looks up timbres strictly by `partId`, so per-event `TimedEvent.timbrePresetId` overrides emitted by Go for mid-piece `pizz.` and `arco` switches are ignored during live scheduling, beat-boundary hot-swap reconciliation, and offline WAV stem export. This design validates optional `timbrePresetId` once at the `PlaybackPlan` boundary, resolves built-in per-event overrides through a non-mutating memoized lookup on `ValidatedPlaybackPlan`, and routes all three pure playback consumers through that single lookup without modifying any Web Audio adapter. Every file in `web/src/playback/core/` stays pure and under 500 lines while keeping part base timbres untouched and closing `check:web-playback-midpiece-pizzicato`.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Boundary Validation** | Reject empty, whitespace, `null`, or non-string `ev.timbrePresetId` with `ErrInvalidPlaybackPlan` |
| **Resolution Precedence** | Omitted / same-as-part -> `partBase`; own built-in key -> cached `TimbreProfileVO`; unknown/proto -> `partBase` |
| **Non-Mutation Law** | Private `eventTimbreCache` keyed by `${partId}\0${overrideId}`; `timbresByPart` strictly immutable |
| **Live & Offline Consumers** | Update `LookaheadWindowPolicy`, `HotSwapReconciler` (per-event predicate), and `StemRenderSpec` |
| **Adapters & Ports** | Zero edits to `web/src/playback/adapters/**`, `ports.ts`, `timbrePresets.ts`, or `web/src/editor/**` |
| **Purity & LOC Budget** | Zero forbidden DOM/WebAudio tokens; `stemExporter.ts` stays at `455` LOC (`0` net growth, `<= 500`) |

---

## 1. First-Principles Domain Invariants

Before naming Web Audio nodes, browsers, or adapters, `web-playback-midpiece-timbre` is governed by **seven irreducible domain truths** over its pure playback projection and state transition functions:

```text
BoundaryParse:     fromDTO:              PlaybackPlan -> ValidatedPlaybackPlan | PlaybackDomainError("ErrInvalidPlaybackPlan")
EventTimbreLookup: timbreProfileForEvent: ValidatedPlaybackPlan x Pick<TimedEvent, "partId" | "timbrePresetId"> -> TimbreProfileVO | undefined
LookaheadCollect:  collectDueNotes:      ValidatedPlaybackPlan x PlayheadCursor x ClockSec x WindowSec -> LookaheadCollection
HotSwapReconcile:  reconcile:            SustainingVoiceLedger x ValidatedPlaybackPlan x SwapTimes -> HotSwapReconciliationResult
OfflineStemSlice:  collectRenderable:    StemRenderSpec -> readonly SlicedRenderNote[]
SessionReducer:    dispatch:             State_t x PlaybackCommand -> (State_{t+1}, Effects) | PlaybackDomainError
```

### Concrete Worked Example (Quartet Bar 2 Mid-Piece `pizz.` -> `arco`)

1. Part `p-vln1` declares base timbre `bowed-strings` (with custom user shaping, e.g., `brightnessPct: 68`) in `PlaybackPlan.partTimbres`.
2. Go compiles bar 2 events: `ev-4` (beat 1, `timbrePresetId: "pizzicato-strings"`), `ev-5` (beat 2, `timbrePresetId: "pizzicato-strings"`), and `ev-6` (beat 3 after `arco`, `timbrePresetId` omitted).
3. `ValidatedPlaybackPlan.fromDTO(plan)` validates all `TimedEvent.timbrePresetId` fields once at ingestion and constructs an immutable plan.
4. `LookaheadWindowPolicy.collectDueNotes` resolves `plan.timbreProfileForEvent(ev)`: `ev-4` and `ev-5` emit `ScheduledNoteCommand` with `timbre.presetId === "pizzicato-strings"` and the plucked signature in `SustainingVoiceLedger`, while `ev-6` resolves the exact `partBase` (`bowed-strings`, preserving `brightnessPct: 68`).
5. If Sari inserts `pizz.` on `ev-4` mid-playback, `HotSwapReconciler.reconcile` evaluates `nextPlan.timbreProfileForEvent(ev)?.signature()` per candidate event, fading out the sustaining bowed voice in `15ms` while keeping any unchanged sustaining `pizzicato-strings` voice active.
6. `StemExporter` slices the same bar via `this.plan.timbreProfileForEvent(ev)`, rendering plucked ADSR/recipe envelopes on beats 1–2 and bowed envelopes on beat 3, producing distinct WAV bytes while `plan.timbreForPart("p-vln1")` still reports `bowed-strings`.

### 1.1 Irreducible Domain Truths

1. **Wave 1 Contract Precondition & Strict Write Firewall (`docs/ontology.cue`, `AC-11`, `AC-12`):**
   - `web_playback` (`web/src/playback`) imports exclusively from `web_contracts` (`web/src/contracts`) and sibling files within `web/src/playback`.
   - `TimedEvent.timbrePresetId?: TimbrePresetID` is owned by Wave 1 (`wasm-contracts-and-delta-cache` in `web/src/contracts/playback.ts`). Stage 5 SWE MUST never edit `web/src/contracts/**` or `web/src/editor/**`; if `timbrePresetId` is absent on the working branch, stop and escalate via `bizwf block`.
2. **Parse-Don't-Validate at the `PlaybackPlan` Boundary (`AC-8`):**
   - Inside `validateEvents` (`planValidation.ts`), whenever `ev.timbrePresetId !== undefined`, require `typeof ev.timbrePresetId === "string" && ev.timbrePresetId.trim().length > 0`.
   - Reject `""`, whitespace-only strings (`"   \t\n"`), `null`, numbers, booleans, objects, and arrays by throwing `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`.
   - Accept omitted (`undefined`), all 14 built-in preset IDs, and forward-compatible custom non-empty strings so future custom presets never crash ingestion.
3. **Deterministic Resolution Precedence & Prototype-Key Safety (`AC-9`):**
   - Let `partBase = this.timbresByPart.get(ev.partId)` and `overrideId = ev.timbrePresetId`.
   - **Rule A (Default / Self-Match):** If `!overrideId` or `overrideId === partBase?.dto.presetId`, return `partBase` directly (preserving custom user shaping on the part and reverting cleanly when `arco` omits the override or matches the part default).
   - **Rule B (Memoized Built-In Override):** Check `Object.prototype.hasOwnProperty.call(BUILTIN_TIMBRE_PRESETS, overrideId)` — explicitly blocking prototype properties (`"constructor"`, `"toString"`, `"__proto__"`, `"valueOf"`). On match, return a memoized immutable `TimbreProfileVO` built from `BUILTIN_TIMBRE_PRESETS[overrideId]` for `ev.partId` (handling `bowed -> pizz`, reverse `pizz -> bowed`, and legacy plans without `partTimbres`).
   - **Rule C (Unknown Fallback):** For unknown non-builtin custom IDs, fall back deterministically to `partBase` without polluting `eventTimbreCache`.
4. **Strict Non-Mutation of Part Base Timbre (`AC-9`, `AC-10`):**
   - Resolving per-event overrides MUST NEVER mutate `this.timbresByPart`, `this.cachedPartTimbres`, `timbreForPart(partId)`, `timbreProfileForPart(partId)`, or `partTimbreEntries()`.
   - Cache keys MUST include both `partId` and `overrideId` (`${ev.partId}\0${overrideId}`) so two parts overriding to `"pizzicato-strings"` receive distinct `TimbreProfileVO` instances whose `dto.partId` matches their owning part.
   - Repeated lookups for the same `(partId, overrideId)` return the exact same cached `TimbreProfileVO` instance (`===`) and `timbreForEvent(ev)` always equals `timbreProfileForEvent(ev)?.toDTO()`.
5. **Single Per-Event Resolution Source Across All Three Core Consumers (`AC-10`):**
   - **`LookaheadWindowPolicy` (`policies.ts`):** Resolves `const timbreProfile = plan.timbreProfileForEvent(ev)` and emits `timbre: timbreProfile?.toDTO()` on `ScheduledNoteCommand` and `timbreSignature: timbreProfile?.signature()` on `ScheduledVoiceRecord`.
   - **`HotSwapReconciler` (`hotSwap.ts`):** Evaluates `const nextSig = nextPlan.timbreProfileForEvent(ev)?.signature()` **inside** the `activeInNext.some((ev) => ...)` predicate rather than hoisting `nextPlan.timbreForPart(voice.partId)` outside the loop. Thus a sustaining bowed voice fades out in `15ms` when `nextPlan` adds `pizzicato-strings`, while a sustaining `pizzicato-strings` voice on the same part stays active even if another event on that part switches to `bowed-strings`.
   - **`StemRenderSpec` (`stemExporter.ts`):** Passes `ev: TimedEvent` into `resolveVoiceParams(ev, freqHz, durSec)` and resolves `const vo = this.plan.timbreProfileForEvent(ev)`, yielding plucked ADSR/recipe envelopes on `pizz.` events and bowed envelopes on `arco` events with zero mutation of part base timbre.
6. **Zero Adapter Churn & Live/Offline Parity (`AC-10`, `AC-11`):**
   - All live voice adapters (`SynthFallbackVoiceAdapter`, `HybridSampleVoiceAdapter`, `StudioSampleVoiceAdapter`, `HybridAuditionVoiceAdapter`) already consume per-event `cmd.timbre` directly. Part bus effects (`buildBusAndMixEffects` / `ApplyTimbreFormants`) remain part-level via `partTimbreEntries()` and stay untouched.
7. **Pure Core Static Gate & File-Size Ratchets (`AC-11`):**
   - Every non-test `.ts` file under `web/src/playback/core/` MUST stay `<= 500` lines (`src.split("\n").length <= 500`) and contain zero of the 17 forbidden patterns enforced by `web/src/playback/core/__tests__/purity.test.ts` (including local identifiers named `window` or `performance`).
   - `stemExporter.ts` MUST stay at `<= 455` lines (`0` net LOC growth).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. `PlaybackSession`'s transport state machine (`stopped | starting | playing | paused | disposed`) does not add, remove, or alter any state or transition; this domain strictly refines pure boundary validation and per-event timbre value resolution inside existing pure core modules.

---

## 2. Essential Complexity (Pure Domain Core)

All essential complexity resides inside five existing pure TypeScript modules in `web/src/playback/core/` with zero browser, Web Audio, DOM, timer, WASM, or network dependencies.

### 2.1 File Decomposition & `<= 500` LOC Budget (`coding-ontology/v1`)

| File | Responsibility | Current -> Est. LOC | Ceiling |
| :--- | :--- | :---: | :---: |
| `web/src/playback/core/planValidation.ts` | Validate optional `TimedEvent.timbrePresetId` inside `validateEvents` | `242` -> `~251` | `<= 500` |
| `web/src/playback/core/validatedPlan.ts` | Export `EventTimbreLookup`; add lazy `eventTimbreCache`, `timbreProfileForEvent(ev)`, and `timbreForEvent(ev)` | `272` -> `~308` | `<= 500` |
| `web/src/playback/core/policies.ts` | Resolve per-event `timbreProfile` in `LookaheadWindowPolicy.collectDueNotes`; drop unused `computeTimbreSignature` import | `294` -> `~294` | `<= 500` |
| `web/src/playback/core/hotSwap.ts` | Move per-event timbre signature check inside `activeInNext.some(...)`; drop unused `computeTimbreSignature` import | `231` -> `~228` | `<= 500` |
| `web/src/playback/core/stemExporter.ts` | Update `resolveVoiceParams(ev, freqHz, durSec)` to call `this.plan.timbreProfileForEvent(ev)` | `455` -> `455` | `<= 500` |
| `web/src/playback/timbre.test.ts` | Add deterministic unit & mutant-killing tests covering `AC-8`, `AC-9`, `AC-10` | `874` -> `~1120` *(test)* | N/A |

### 2.2 Detailed Pure-Core Algorithms & Edge Cases

#### A. Boundary Validation (`planValidation.ts` -> `validateEvents`)

Inside the existing `for (let i = 0; i < events.length; i++)` loop in `validateEvents`, append one flat guard clause (`nesting <= 2`, matching `assertNonEmptyString` in `timbrePresets.ts`):

```ts
if (
  ev.timbrePresetId !== undefined &&
  (typeof ev.timbrePresetId !== "string" || ev.timbrePresetId.trim().length === 0)
) {
  throw new PlaybackDomainError(
    "ErrInvalidPlaybackPlan",
    `TimedEvent[${i}] (${ev.eventId}) timbrePresetId must be a non-empty string when present`
  );
}
```

- **Edge cases verified:** `undefined` passes; `"pizzicato-strings"` passes; `"custom-chamber-harp"` passes; `""`, `"   \t\n"`, `null`, `42`, `true`, `{}`, `[]` all throw `PlaybackDomainError` with `code === "ErrInvalidPlaybackPlan"`.

#### B. Non-Mutating Memoized Resolution (`validatedPlan.ts` -> `ValidatedPlaybackPlan`)

Import `BUILTIN_TIMBRE_PRESETS` and `TimbreProfileVO` as runtime values from `./timbrePresets` (keeping `timbrePresets.ts` read-only). Add `private readonly eventTimbreCache = new Map<string, TimbreProfileVO>();` and two public methods:

```ts
export type EventTimbreLookup = Pick<TimedEvent, "partId" | "timbrePresetId">;

timbreProfileForEvent(ev: EventTimbreLookup): TimbreProfileVO | undefined {
  const partBase = this.timbresByPart.get(ev.partId);
  const overrideId = ev.timbrePresetId;
  if (!overrideId || overrideId === partBase?.dto.presetId) {
    return partBase;
  }
  const cacheKey = `${ev.partId}\0${overrideId}`;
  const cached = this.eventTimbreCache.get(cacheKey);
  if (cached) return cached;
  if (!Object.prototype.hasOwnProperty.call(BUILTIN_TIMBRE_PRESETS, overrideId)) {
    return partBase;
  }
  const spec = BUILTIN_TIMBRE_PRESETS[overrideId as keyof typeof BUILTIN_TIMBRE_PRESETS];
  const vo = TimbreProfileVO.fromDTO({
    partId: ev.partId,
    presetId: spec.id,
    basePresetId: spec.id,
    instrument: spec.instrument,
    midiProgram: spec.midiProgram,
    brightnessPct: spec.brightnessPct,
    attackMs: spec.attackMs,
    releaseMs: spec.releaseMs,
    vibratoDepthCents: spec.vibratoDepthCents,
    vibratoRateTenthsHz: spec.vibratoRateTenthsHz,
    warmthPct: spec.warmthPct,
    vowelMorphPct: spec.vowelMorphPct,
  });
  this.eventTimbreCache.set(cacheKey, vo);
  return vo;
}

timbreForEvent(ev: EventTimbreLookup): PartTimbrePlan | undefined {
  return this.timbreProfileForEvent(ev)?.toDTO();
}
```

- **Complexity check:** `timbreProfileForEvent` is 28 LOC, `nesting = 1`, `cognitive = 4`, `params = 1`.
- **Edge cases verified:**
  - Custom part shaping preserved when `ev.timbrePresetId` is omitted or equals `partBase.dto.presetId`.
  - Reverse switch (`partBase = pizzicato-strings`, `ev.timbrePresetId = "bowed-strings"`) builds and caches a `bowed-strings` `TimbreProfileVO`.
  - Legacy plan (`partTimbres` omitted, `partBase === undefined`) with `ev.timbrePresetId = "pizzicato-strings"` builds and caches a `pizzicato-strings` `TimbreProfileVO`.
  - Prototype keys (`"constructor"`, `"toString"`, `"__proto__"`) and unknown custom IDs (`"unknown-future-preset"`) return `partBase` without throwing or inserting into `eventTimbreCache`.
  - Two distinct parts (`p-vln1`, `p-vln2`) overriding to `"pizzicato-strings"` do not collide in `eventTimbreCache` because `cacheKey` includes `ev.partId`.

#### C. Live Lookahead Propagation (`policies.ts` -> `LookaheadWindowPolicy.collectDueNotes`)

Replace lines 244–245 (`const timbre = plan.timbreForPart(ev.partId); const timbreSignature = computeTimbreSignature(timbre);`) with:

```ts
const timbreProfile = plan.timbreProfileForEvent(ev);
const timbre = timbreProfile?.toDTO();
const timbreSignature = timbreProfile?.signature();
```

Remove the now-unused `computeTimbreSignature` import from `policies.ts`. Using `timbreProfile?.signature()` reuses the immutable VO's cached signature with zero per-note string reallocation and exact equality with `computeTimbreSignature(timbre)`.

#### D. Per-Event Hot-Swap Signature Reconciliation (`hotSwap.ts` -> `HotSwapReconciler.reconcile`)

Remove the hoisted `const nextSig = computeTimbreSignature(nextPlan.timbreForPart(voice.partId))` outside `activeInNext.some(...)` and check the candidate event's timbre signature directly inside the predicate:

```ts
for (const voice of sustaining) {
  const remainingActive = voice.endSongSec - swapSongSec;
  const stillMatches = activeInNext.some((ev) => {
    const remainingNext = ev.startSec + ev.durationSec - nextSwapSongSec;
    const nextSig = nextPlan.timbreProfileForEvent(ev)?.signature();
    return (
      ev.partId === voice.partId &&
      ev.staffId === voice.staffId &&
      ev.voiceSlot === voice.voiceSlot &&
      ev.instrument === voice.instrument &&
      ev.midiPitch === voice.midiPitch &&
      voice.timbreSignature === nextSig &&
      Math.abs(remainingNext - remainingActive) <= 0.005
    );
  });
  if (stillMatches) {
    keepIds.add(voice.voiceId);
  } else {
    fadeOutIds.push(voice.voiceId);
  }
}
```

Remove the now-unused `computeTimbreSignature` import from `hotSwap.ts`.

#### E. Offline Stem Export Propagation (`stemExporter.ts` -> `StemRenderSpec`)

Import `TimedEvent` alongside `InstrumentKind` in the existing type import block. Update the single call site in `collectRenderableNotes()` to `this.resolveVoiceParams(ev, freqHz, durSec)` and update `resolveVoiceParams`:

```ts
private resolveVoiceParams(ev: TimedEvent, freqHz: number, durSec: number) {
  const vo = this.plan.timbreProfileForEvent(ev);
  if (vo) {
    return {
      recipe: vo.recipe(), brightness: vo.computeBrightnessFilter(freqHz),
      adsr: vo.computeAdsr(durSec), warmth: vo.computeWarmth(), vibrato: vo.computeVibrato(),
      formants: vo.dto.instrument === "vocal" ? vo.computeVowelFormants() : null,
    };
  }
  const preset: BuiltinTimbrePresetSpec = BUILTIN_TIMBRE_PRESETS[FAMILY_DEFAULT_PRESET[ev.instrument]];
  const recipe = resolveSynthTimbreRecipe(preset.id, ev.instrument);
  const role: PlaybackPartRole = this.profileByPart.get(ev.partId)?.role ?? "melody";
  return {
    recipe, brightness: computeBrightnessFilter(freqHz, recipe, preset.brightnessPct),
    adsr: computeAdsrTimings(preset.attackMs, preset.releaseMs, durSec),
    warmth: computeWarmthDetune(recipe, preset.warmthPct),
    vibrato: computeVibratoParams(preset.vibratoDepthCents, preset.vibratoRateTenthsHz),
    formants: ev.instrument === "vocal" ? getFormantBankSpec(role).bands : null,
  };
}
```

This shrinks positional parameters from `4` to `3` and keeps `stemExporter.ts` at **455 lines** (`0` net LOC growth).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All Web Audio and browser infrastructure adapters remain strictly isolated behind `web/src/playback/ports.ts` and require **zero edits** in this domain:

- **Voice Renderers (`adapters/synthFallbackVoice.ts`, `adapters/hybridVoiceRenderer.ts`, `adapters/studioSampleVoice.ts`):** Already read `cmd.timbre` per scheduled note command; receiving `pizzicato-strings` on `ev-4`/`ev-5` and `bowed-strings` on `ev-6` automatically selects plucked vs. bowed synthesis and envelope shaping with zero adapter changes.
- **Part Mix & Formant Bus (`adapters/partMixBus.ts`, `core/sessionHelpers.ts`):** Continues operating on part-level base timbres (`plan.partTimbreEntries()`). Because `timbreProfileForEvent` never mutates `timbresByPart`, mid-piece `pizz.` events never corrupt part bus routing or vocal formant filters.
- **Player Facade & Audio Context (`webAudioPlayer.ts`, `adapters/webAudioSession.ts`, `adapters/clocks.ts`, `adapters/frameScheduler.ts`):** Unmodified.
- **Natural Studio Stem Renderer (`core/naturalStemRenderer.ts`):** Delegates `fast-offline` mode to `PureStemExporter` and note slicing to `StemRenderSpec.collectRenderableNotes()`, inheriting per-event `timbreProfileForEvent` automatically with zero edits.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Narrow Ports (`ISP <= 4`, `DIP`)

`web-playback-midpiece-timbre` introduces **zero new ports** and adds **zero methods** to existing ports, preserving full ISP/DIP compliance across both `web/src/playback/ports.ts` and locked `web/src/editor/domain/ports.ts` (`15` interfaces):

| Port (File) | Methods | ISP | Epic 3 Delta |
| :--- | :--- | :---: | :--- |
| `VoiceRendererPort` (`playback/ports.ts`) | `scheduleNote`, `cancelVoicesFrom`, `fadeOutVoice`, `stopAll` | `4 / 4` | Unchanged; consumes `ScheduledNoteCommand.timbre` |
| `StemExportPort` (`contracts/playback.ts`) | `renderStem` | `1 / 4` | Unchanged; implemented by `PureStemExporter` |
| `TimbreFormantBusPort` (`playback/ports.ts`) | `applyTimbreFormants` | `1 / 4` | Unchanged; part-level base timbre only |
| `web/src/editor/domain/ports.ts` | `15` exported interfaces | Locked | **Zero edits** |

### 4.2 Exact TypeScript Domain API Delta

```ts
// Consumed from Wave 1 (read-only in this domain): web/src/contracts/playback.ts
export interface TimedEvent {
  // ...existing fields...
  readonly timbrePresetId?: TimbrePresetID;
}

// Exported from web/src/playback/core/validatedPlan.ts
export type EventTimbreLookup = Pick<TimedEvent, "partId" | "timbrePresetId">;

export class ValidatedPlaybackPlan {
  // Existing part-level lookups (strictly non-mutated by event overrides):
  timbreForPart(partId: string): PartTimbrePlan | undefined;
  timbreProfileForPart(partId: string): TimbreProfileVO | undefined;
  partTimbreEntries(): readonly PartTimbrePlan[];

  // New per-event lookups:
  timbreProfileForEvent(ev: EventTimbreLookup): TimbreProfileVO | undefined;
  timbreForEvent(ev: EventTimbreLookup): PartTimbrePlan | undefined;
}
```

### 4.3 Event Timbre Resolution Contract Table

| `partBase` (`timbresByPart`) | `ev.timbrePresetId` | Return Value (`timbreProfileForEvent`) | Mutates `timbresByPart`? |
| :--- | :--- | :--- | :---: |
| `bowed-strings` (custom shaping) | `undefined` | Exact `partBase` (`===`) | No |
| `bowed-strings` (custom shaping) | `"bowed-strings"` | Exact `partBase` (`===`) | No |
| `bowed-strings` | `"pizzicato-strings"` | Cached `TimbreProfileVO` (`pizzicato-strings`, `partId: ev.partId`) | No |
| `pizzicato-strings` | `"bowed-strings"` | Cached `TimbreProfileVO` (`bowed-strings`, `partId: ev.partId`) | No |
| `undefined` (legacy plan) | `"pizzicato-strings"` | Cached `TimbreProfileVO` (`pizzicato-strings`, `partId: ev.partId`) | No |
| `bowed-strings` | `"unknown-future-preset"` | Exact `partBase` (`===`) | No |
| `bowed-strings` | `"constructor"` / `"toString"` / `"__proto__"` | Exact `partBase` (`===`) | No |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `web-playback-midpiece-timbre` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Zero new npm packages; `web/package.json` untouched; pure TypeScript core |
| **III. Config & IV. Backing Services** | Zero env reads, network calls, ambient clocks, or `AudioContext` access in `playback/core` |
| **VI. Stateless Processes** | `eventTimbreCache` is strictly instance-local memoization over immutable built-in specs; zero module-level mutable state |
| **IX. Disposability & X. Dev/Prod Parity** | Identical pure TS engine runs in Vitest (Node) and Vite browser builds |
| **XI. Logs & 12-Factor Agent** | Zero `console.*` writes; structured `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)` on boundary violations; machine-checkable Vitest + oracle gates |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type preserves rich behavioral methods (zero anemic `0`-method core structs):

- **Aggregate Root (`PlaybackSession` in `session.ts`):** Owns transport, lookahead, hot-swap, loop, and tempo-trainer invariants; dispatches typed `PlaybackCommand`s into deterministic `PlaybackEffect[]` without touching adapters directly.
- **Value Object (`ValidatedPlaybackPlan`, `TimbreProfileVO`, `StemRenderSpec`, `StereoPcmBuffer`):** Self-validating immutable objects enforcing invariants at construction (`fromDTO`, `fromRequest`, `allocate`) and exposing rich domain queries (`timbreProfileForEvent`, `timbreForEvent`, `recipe`, `computeAdsr`, `computeBrightnessFilter`, `signature`, `collectRenderableNotes`, `toWav16Bytes`).
- **Policy / Strategy (`LookaheadWindowPolicy`, `HotSwapReconciler`):** Pure stateless behavioral policies encapsulating lookahead note scheduling and sustaining-voice reconciliation, now consuming per-event `timbreProfileForEvent` uniformly.
- **Port & Adapter (`VoiceRendererPort`, `StemExportPort`, `TimbreFormantBusPort`):** Domain-owned narrow ports (`<= 4` methods) keeping Web Audio nodes isolated in `web/src/playback/adapters/**`.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/web-playback-midpiece-timbre/06-software.md`, reject immediately if **any** of the following occur:

- `planValidation.ts` fails to reject `""`, whitespace-only strings, `null`, or non-strings on `ev.timbrePresetId` with `PlaybackDomainError("ErrInvalidPlaybackPlan")`, or rejects valid unknown/custom non-empty strings at ingestion.
- `ValidatedPlaybackPlan.timbreProfileForEvent` mutates `timbresByPart`, `cachedPartTimbres`, `timbreForPart()`, or `partTimbreEntries()`, omits `Object.prototype.hasOwnProperty.call` (allowing `"constructor"`/`"toString"` lookup bugs), fails to return exact `partBase` when `ev.timbrePresetId` is omitted or equals `partBase.dto.presetId` (dropping custom part shaping), or shares a cache key across different `partId`s.
- `LookaheadWindowPolicy` (`policies.ts`), `HotSwapReconciler` (`hotSwap.ts`), or `StemRenderSpec` (`stemExporter.ts`) still calls `timbreForPart` / `timbreProfileForPart` for per-event voice resolution, or `HotSwapReconciler` hoists timbre signature comparison outside `activeInNext.some(...)`.
- Any file in `web/src/playback/core/` fails `purity.test.ts` (`> 500` LOC or any forbidden token), `stemExporter.ts` grows past `455` LOC unnecessarily, or any modified function violates `coding-ontology/v1` ceilings (`> 50` LOC, `nesting > 3`, `> 4` params).
- Any file outside the six exclusive write paths (`planValidation.ts`, `validatedPlan.ts`, `policies.ts`, `hotSwap.ts`, `stemExporter.ts`, `timbre.test.ts`) is modified — especially `web/src/contracts/**`, `web/src/editor/**`, `web/src/playback/core/timbrePresets.ts`, `web/src/playback/adapters/**`, or any Charter Forbidden/Protected path.
- `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (entry JS budget), `bizwf ontology check`, or `check:web-playback-midpiece-pizzicato` in `./scripts/goal-expressive-directions-oracle.sh` fails.

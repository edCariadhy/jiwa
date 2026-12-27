# 05a. TRD II — Domain & Essential Complexity Design (`web-8voice-and-playhead-domain`)

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Bounded Domain:** `web-8voice-and-playhead-domain` (Sequential Wave 1 — merges onto `main` before Wave 2 `web-indigo-hero-chrome-e2e`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `04a-trd-i-c4.md` (`approved_by: goal-charter:free-choral-wedge`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`web-8voice-and-playhead-domain`)  
> **State Diagram:** `state_diagram_needed: false` *(Pure codecs, projections, policies, and value objects over existing `EditorSession` postures; zero new multi-stage lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `web_contracts`, `web_editor`, `web_playback`, `web_core_client`; zero duplicate `Rational` or cross-domain ownership drift)  
> **Exclusive Write Scope:** `web/src/contracts/{score,interop,index}.ts`, `web/src/editor/domain/{studioMood,playheadProjector,overlayProjector,rehearsalState,keyIntentPolicy,editorSession}.ts`, `web/src/playback/core/mixAndStage.ts`, `web/src/editor/domain/__tests__/**`, `web/src/playback/core/__tests__/valueObjects.test.ts`, `web/src/core-client/__tests__/gate2Parity.test.ts`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/ports.ts`, `web/index.html`, `web/src/main.ts`, `web/src/styles/**`, `web/src/editor/adapters/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

The Go engine already supports eight-part divisi scores and exact part links, yet the browser domain layer still collapses sibling voices, glides the playhead across beats, and flakes during parallel parity tests. This Wave 1 design upgrades pure contracts, collision-free link codecs, eight-voice stage spacing, `1..9` rehearsal keys, beat-clicking playhead projection, studio mood parsing, paired vocal roles, and fresh-WASM parity tests. Every module stays pure and `<= 500` LOC, keeping `editorSession.ts` at `491` lines and `ports.ts` untouched at `15` interfaces.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Additions** | New `studioMood.ts` (~75 LOC) and `playheadProjector.ts` (~125 LOC) with zero DOM globals |
| **LOC & Interface Caps** | `editorSession.ts` stays at `491/500` LOC; `ports.ts` stays untouched at `15` interfaces |
| **8-Voice Links & Stage** | `part:<id>` non-fallback, lowercase `s1..b2`, `DIVISI_ARC_DEFAULTS` spacing `>= 0.18` |
| **Beat-Click Playhead** | Exact `activeHit.anchorX` snap, spotlight preference, beat-step fallback, repeat-safe `onsetKey` |
| **Playback & Shortcuts** | `PartProfileResolver` pairs 8 voices as `S,S,A,A,T,T,B,B`; Rehearse keys expand to `1..9` |
| **Parity Stabilization** | Fresh temp WASM build in `beforeAll`, `GOMAXPROCS=1`, `try/finally` dispose, `15ms` p95 |

---

## Worked Example (Pure Eight-Voice Rehearsal & Beat-Click Projection)

Follow how pure domain modules handle singer Rafi rehearsing Tenor 2 (`T2`) in an eight-part `ssaattbb-choir` score without touching a single DOM node:

1. **Hydrate studio mood before UI mount:** `StudioMoodSelection.resolve("pop", "lilac")` applies strict query-over-storage precedence and resolves to `"pop"`, while invalid inputs safely fall back to `"indigo"`.
2. **Initialize collision-free stage geometry:** `RehearsalState.createDefault(ssaattbbScore)` detects duplicate choral roles and maps `S1..B2` onto `DIVISI_ARC_DEFAULTS` so every sibling pair stands `0.18` apart horizontally (`>= 0.16` floor).
3. **Spotlight Tenor 2 via keyboard `6`:** `KeyIntentPolicy.resolve` reads `code: "Digit6"` in Rehearse mode and returns `SetSpotlightByIndex` (`index: 5`), focusing `p_6` (`T2`). Pressing `Shift+6` (`key: "^"`) dispatches `SetHardSoloByIndex` (`index: 5`).
4. **Share and reload an exact link:** `rehearsal.toRehearsalLinkParams(score)` emits lowercase `"t2"` (or `"part:p_6"` if short names collide). On reload, `RehearsalState.fromRehearsalLinkParams` resolves `"t2"` directly to `p_6` without colliding with `T1`, while `"part:p_999"` degrades safely to Full Mix.
5. **Project beat-clicking playhead & vocal pairing:** `PlayheadInterpolationStrategy.project` resolves `T2`'s staff via `resolvePreferredPlayheadStaffId(snapshot)`, snaps `x` strictly to `activeHit.anchorX` across `progressInEvent = 0.05` and `0.85`, attaches `barGlow` and a repeat-pass-distinct `onsetKey`, and `PartProfileResolver` assigns `p_1..p_8` paired vocal formants `S,S,A,A,T,T,B,B`.

---

## 1. First-Principles Domain Invariants

Before naming any browser storage API, SVG node, or test subprocess, `web-8voice-and-playhead-domain` is defined by pure algebraic state transitions and deterministic projections:

```text
Mood Resolution:      (queryTheme?, storedTheme?) -> StudioMood ("indigo" | "lilac" | "pop")
Link Decode:          ScoreDTO x RehearsalLinkParams -> RehearsalState
Link Encode:          RehearsalState x ScoreDTO -> RehearsalLinkParams
Key Intent:           KeyEventDTO x KeyIntentContext -> EditorAction | RejectedInRehearse | null
Playhead Projection:  PlayheadFrame x RenderedScore x PlaybackPlan? x preferredStaffId? -> PlayheadGeometry | null
Vocal Role Pairing:   PlayheadSpan[] x TimedEvent[] x PartTimbrePlan[]? -> PartProfile[]
Session Transition:   EditorSnapshot_t x EditorAction -> (EditorSnapshot_{t+1}, EditorEffect[])
```

### 1.1 Irreducible Domain Truths

1. **Go-Core Wire Parity for 8-Voice Presets & Focus Tokens (`AC-1`):**
   - `EnsemblePreset` includes `"ssaattbb-choir"` matching `PresetSSAATTBBChoir` in Go Core.
   - `RehearsalFocus` allows classic aliases (`"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, `"all"`), lowercase divisi tokens (`"s1"` through `"b2"`), any valid `PartRole`, and explicit `` `part:${string}` `` matching `validateRehearsalFocus` in `pkg/core/score/rehearsal_link.go`.
   - `toRehearsalLinkParams` never emits uppercase tokens (such as `"S2"`) and never emits invalid `part:<id>` strings that fail `^p_[1-9]\d*$`.
2. **Collision-Free Link Precedence & Non-Fallback Explicit IDs (`AC-1`):**
   - `fromRehearsalLinkParams` evaluates non-empty, non-`"all"` focus in strict order: (1) explicit `part:<id>` exact `partId` match, (2) case-insensitive `part.shortName` match, (3) classic `FOCUS_ALIAS_TO_ROLE` role alias match.
   - If `part:<id>` does not exist in `score.parts`, decoding leaves Full Mix (`focusedPartId: null`) and never silently falls back to another voice.
3. **Non-Overlapping Stage Geometry with Zero 4-Part Regression (`AC-1`):**
   - Unique-role parts retain exact `CHORAL_ARC_DEFAULTS` coordinates so existing 4-part SATB tests remain bit-identical.
   - When multiple parts share a role, known unique divisi short names (`s1..b2`) map to `DIVISI_ARC_DEFAULTS` with `0.18` horizontal sibling separation (`>= 0.16` floor); arbitrary duplicate roles fan out deterministically across `[0.08, 0.92]` so no two parts share identical coordinates.
4. **Full 1..9 Rehearse Digit Range Across Keyboard Layouts (`AC-2`):**
   - In Rehearse mode (Canvas scope, no `Ctrl`/`Meta`/`Alt`), `0` maps to `SetFullMix`, digits `1..9` map to `SetSpotlightByIndex` (`0..8`), and `Shift+1..9` maps to `SetHardSoloByIndex` (`0..8`) using `ev.code` (`Digit1..Digit9`) first, then `ev.key` (`1..9`), then shifted symbols (`!`, `@`, `"`, `#`, `£`, `$`, `%`, `^`, `&`, `*`, `(`).
   - Arrange mode bindings (`1..7` durations, `Shift+2..8` chord intervals, `A..G` pitches) remain untouched.
5. **Strict Beat-Clicking Playhead with Zero Horizontal Gliding (`AC-3`):**
   - When an active event hit resolves, `x` equals `activeHit.anchorX` unconditionally regardless of `frame.progressInEvent` (`0.05` and `0.85` return identical `x`).
   - Spotlight or Hard Solo in Rehearse mode resolves `preferredStaffId` from the focused part's primary staff before falling back to `frame.activeEventId` and first active staff entry.
   - Measure fallback without an active hit quantizes `frame.progressInMeasure` onto integer beat steps derived from `Math.round(measureSpan.durationSec / measureSpan.beatDurationSec)` (default `4` when span metadata is absent).
   - Every projected geometry includes `measureId`, `barGlow` covering the measure horizontally and system vertically, discrete `beatIndex`, and repeat-pass-distinct `onsetKey`.
6. **Domain Purity, 500-LOC Ceiling & Frozen 15-Interface `ports.ts` (`AC-4`):**
   - Every file under `web/src/editor/domain/*.ts` and `web/src/playback/core/*.ts` stays `<= 500` LOC with zero forbidden browser/DOM/WASM/Verovio tokens (including inside comments, because `domainPurity.test.ts` scans raw source text).
   - `editorSession.ts` receives only a same-line copy change on line 144 (`"Fork to Arrange"` -> `"Edit copy"`), preserving `491/500` LOC.
   - `web/src/editor/domain/ports.ts` is strictly untouched (`15` `export interface` blocks, `<= 4` methods each).
7. **Paired Eight-Voice Vocal Formants & Reliable Parallel Parity (`AC-1`, `AC-5`):**
   - `PartProfileResolver` recognizes divisi IDs (`s1..b2`) and pairs 8 unnamed vocal parts (`p_1..p_8`) as `S,S,A,A,T,T,B,B` instead of `vocalIdx % 4`, while keeping 1-part (`melody`) and 4-part (`S,A,T,B`) mapping unchanged.
   - `gate2Parity.test.ts` builds a fresh temporary WASM alongside `jiwa-cli` in `beforeAll`, enforces `GOMAXPROCS=1` and `maxBuffer` on every CLI call, disposes every WASM client in `try/finally`, and uses parallel-safe boot/latency/heap gates.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `02b-epic-prd.md` and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Every deliverable in `web-8voice-and-playhead-domain` is a stateless projection, link codec, keyboard policy, or value object operating over existing `EditorSession` postures (`arrange` / `rehearse`) and transport states (`Stopped` / `Playing` / `Paused`).

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & LOC Budget (`<= 500` LOC Hard Ceiling)

| File | Current -> Est. LOC | Pure Core Responsibility |
| :--- | :---: | :--- |
| `web/src/contracts/score.ts` | 259 -> 260 | Add `"ssaattbb-choir"` to `EnsemblePreset` |
| `web/src/contracts/interop.ts` | 56 -> 68 | Add `DivisiFocusToken` and `RehearsalFocus` types |
| `web/src/contracts/index.ts` | 117 -> 119 | Re-export `DivisiFocusToken` and `RehearsalFocus` |
| `web/src/editor/domain/studioMood.ts` | new (~75) | `StudioMood`, `StudioMoodSelection` VO, `isStudioMood`, `resolveStudioMood` |
| `web/src/editor/domain/playheadProjector.ts` | new (~125) | `RectOverlay`, `PlayheadGeometry`, `resolvePreferredPlayheadStaffId`, `PlayheadInterpolationStrategy` |
| `web/src/editor/domain/overlayProjector.ts` | 397 -> ~320 | Re-export playhead symbols; pass `resolvePreferredPlayheadStaffId` in `OverlayProjector.project` |
| `web/src/editor/domain/rehearsalState.ts` | 244 -> ~325 | `DIVISI_ARC_DEFAULTS`, duplicate-role fan-out, collision-free link decode/encode |
| `web/src/editor/domain/keyIntentPolicy.ts` | 256 -> ~280 | `1..9` and `Shift+1..9` Rehearse digit resolution (`Digit1..Digit9` + shifted symbols) |
| `web/src/editor/domain/editorSession.ts` | 491 -> 491 | Same-line copy fix on line 144 (`"Fork to Arrange"` -> `"Edit copy"`) |
| `web/src/playback/core/mixAndStage.ts` | 329 -> ~340 | Divisi ID inference (`s1..b2`) and 8-voice paired `S,S,A,A,T,T,B,B` assignment |

Every function stays `<= 50` LOC with flat early returns (`nesting <= 3`, `cognitive <= 15`, `params <= 4` except optional `preferredStaffId` on `PlayheadInterpolationStrategy.project` preserving 3/4-arg backward compatibility).

### 2.2 Pure Module Algorithms & Edge-Case Contracts

#### A. Pure Studio Mood Resolution (`web/src/editor/domain/studioMood.ts`)

- Exports `StudioMood` (`"indigo" | "lilac" | "pop"`), `DEFAULT_STUDIO_MOOD = "indigo"`, `STUDIO_MOOD_STORAGE_KEY = "jiwa:studio-mood"`, `STUDIO_MOODS`, `isStudioMood`, `resolveStudioMood`, and immutable value object `StudioMoodSelection`.
- Normalization trims whitespace and lowercases string candidates before validating against `"indigo"`, `"lilac"`, or `"pop"`.
- `resolveStudioMood(queryTheme, storedTheme)` checks `queryTheme` first, then `storedTheme`, then returns `"indigo"`.
- `StudioMoodSelection` wraps the resolved `mood` and `source` (`"query" | "storage" | "default"`) with behavioral methods: `withMood(next)`, `toThemeAttribute()`, `isDefault()`, `equals(other)`, and static `resolve(queryTheme, storedTheme)` / `fromSearch(search, storedTheme)`.
- **Purity note:** Avoid mentioning browser global identifiers (`window`, `document`, `HTMLElement`) anywhere in code or comments so `domainPurity.test.ts` stays strictly green.

#### B. Collision-Free Divisi Links & Stage Coordinates (`web/src/editor/domain/rehearsalState.ts`)

- Keep `CHORAL_ARC_DEFAULTS` unchanged. Add `export const DIVISI_ARC_DEFAULTS: Readonly<Record<DivisiFocusToken, StagePosition>>`:
  - `s1: { x: 0.14, y: 0.18 }`, `s2: { x: 0.32, y: 0.22 }`
  - `a1: { x: 0.68, y: 0.22 }`, `a2: { x: 0.86, y: 0.18 }`
  - `t1: { x: 0.20, y: 0.62 }`, `t2: { x: 0.38, y: 0.68 }`
  - `b1: { x: 0.62, y: 0.68 }`, `b2: { x: 0.80, y: 0.62 }`
- **Default stage fan-out helper (`computeDefaultStagePosition`):**
  1. Count parts per `part.role` and lowercase `shortName` across `score.parts`.
  2. If `roleCount === 1`, return `CHORAL_ARC_DEFAULTS[part.role] ?? { x: 0.5, y: 0.5 }`.
  3. If `shortLower` is in `DIVISI_ARC_DEFAULTS` and `shortCount === 1`, return `DIVISI_ARC_DEFAULTS[shortLower]`.
  4. Otherwise fan out `roleCount >= 2` duplicates symmetrically around `base = CHORAL_ARC_DEFAULTS[part.role] ?? { x: 0.5, y: 0.5 }`: `span = Math.min(0.84, (roleCount - 1) * 0.18)`, `startX = Math.max(0.08, Math.min(0.92 - span, base.x - span / 2))`, `x = startX + (span * roleIdx) / (roleCount - 1)`, `y = clampUnit(base.y + (roleIdx % 2 === 0 ? -0.02 : 0.02))`.
- **Link decode helper (`resolveFocusedPartId`):**
  1. Trim `focus`; if empty or `"all"` (case-insensitive), return `null`.
  2. If `raw.startsWith("part:")`, extract `targetId = raw.slice(5)` and return exact `part.partId === targetId` match or `null` (strictly non-fallback).
  3. Match exact case-insensitive `part.shortName.trim().toLowerCase() === lower`.
  4. Fall back to `FOCUS_ALIAS_TO_ROLE[lower]` matching the first part with that role.
- **Link encode helper (`encodeFocusedPart`):**
  1. If unfocused or part missing, return `"all"`.
  2. If `sameRoleCount === 1`, return `ROLE_TO_FOCUS[part.role] ?? "all"`.
  3. If `DIVISI_FOCUS_TOKENS.has(shortLower)` and `shortCount === 1`, return `shortLower as DivisiFocusToken`.
  4. If `/^p_[1-9]\d*$/.test(part.partId)`, return `` `part:${part.partId}` ``.
  5. Fallback to `ROLE_TO_FOCUS[part.role] ?? "all"`.

#### C. Rehearse `1..9` & `Shift+1..9` Policy (`web/src/editor/domain/keyIntentPolicy.ts`)

- Add `SHIFT_REHEARSE_DIGIT_SYMBOLS: Readonly<Record<string, number>>` mapping `"!" -> 1`, `"@" -> 2`, `'"' -> 2`, `"#" -> 3`, `"£" -> 3`, `"$" -> 4`, `"%" -> 5`, `"^" -> 6`, `"&" -> 7`, `"*" -> 8`, `"(" -> 9`.
- Extract flat helper `resolveRehearseDigit(ev: KeyEventDTO): number | null`:
  1. Match `ev.code` against `/^Digit([1-9])$/` -> return digit `1..9`.
  2. Match `ev.key` against `/^[1-9]$/` -> return digit `1..9`.
  3. If `ev.shiftKey`, look up `SHIFT_REHEARSE_DIGIT_SYMBOLS[ev.key]` -> return digit `1..9`.
  4. Return `null`.
- In `resolveRehearse(ev, mod)`: keep `0` (`ev.key === "0"` or `ev.code === "Digit0" && !ev.shiftKey`) -> `{ type: "SetFullMix" }`. For any resolved digit `1..9`, dispatch `SetHardSoloByIndex` when `ev.shiftKey` else `SetSpotlightByIndex` with `index: digit - 1`.

#### D. Beat-Clicking Playhead Projection (`web/src/editor/domain/playheadProjector.ts`)

- Define `RectOverlay` (identical shape to `Rect` in contracts), `PlayheadGeometry`, `resolvePreferredPlayheadStaffId`, and `PlayheadInterpolationStrategy` in `playheadProjector.ts`, and re-export all four from `overlayProjector.ts` (zero circular runtime imports).
- **Spotlight preference (`resolvePreferredPlayheadStaffId`):** Return `focusedPart.staves[0]?.staffId` only when `snapshot.posture === "rehearse"`, `snapshot.score !== null`, `mixState.mode` is `"spotlight"` or `"hard-solo"`, and `focusedPartId` exists.
- **Active event resolution:** Check ordered candidates: `[preferredStaffId ? frame.activeEventIdsByStaff[preferredStaffId] : undefined, frame.activeEventId ?? undefined, Object.values(frame.activeEventIdsByStaff)[0]]`, picking the first ID present in `rendered.events`.
- **Repeat-pass `passKey` resolution:** Look up the active `MeasureSpan` in `plan?.measureSpans` covering `frame.timeSec` (`startSec - 1e-6 <= timeSec <= startSec + durationSec + 1e-6`) for `frame.activeMeasureId`. If `measureSpans` is empty (e.g., synthetic playback plans), fall back to the matching `PlayheadSpan` covering `frame.timeSec` for the resolved event ID. Compute `passKey = Math.round(matchedStartSec * 1000)` (or `0` when `plan` is null).
- **Discrete beat index & snapping:**
  - `beatsInBar = measureSpan && measureSpan.beatDurationSec > 0 ? Math.max(1, Math.round(measureSpan.durationSec / measureSpan.beatDurationSec)) : 4`.
  - `beatIndex = Math.min(beatsInBar - 1, Math.max(0, Math.floor(clamp01(frame.progressInMeasure) * beatsInBar)))`.
  - Always compute `barGlow = { x: measureHit.bbox.x, y: y1, width: measureHit.bbox.width, height: y2 - y1 }`.
  - When `activeHit` exists: `x = activeHit.anchorX` (zero `progressInEvent` addition) and `onsetKey = `${frame.activeMeasureId}@${passKey}:${activeHit.eventId}``.
  - When no `activeHit` exists: `x = measureHit.contentStartX + ((measureHit.contentEndX - measureHit.contentStartX) * beatIndex) / beatsInBar` and `onsetKey = `${frame.activeMeasureId}@${passKey}:beat:${beatIndex}``.

#### E. Eight-Voice Vocal Pairing (`web/src/playback/core/mixAndStage.ts`)

- Extend `PartProfileResolver.inferRoleFromId`: update the four vocal token regexes from `/^p?_?[satb]\b/` to `/^p?_?s[12]?\b/`, `/^p?_?a[12]?\b/`, `/^p?_?t[12]?\b/`, and `/^p?_?b[12]?\b/` so divisi IDs resolve directly.
- Update `PartProfileResolver.assignRoles`: when `vocalEntries.length === 8`, assign unnamed vocal parts using `satbOrder[Math.floor(vocalIdx / 2) % satbOrder.length]!` (`S,S,A,A,T,T,B,B`), while preserving `melody` for 1 vocal part and `vocalIdx % 4` for 4-part ensembles.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

Wave 1 deliberately keeps all browser DOM, CSS, `localStorage`, and SVG adapter code out of scope (deferred to Wave 2 `web-indigo-hero-chrome-e2e`). The sole infrastructure boundary touched in Wave 1 is the Node/Go CLI-vs-WASM parity test harness in `web/src/core-client/__tests__/gate2Parity.test.ts`:

| Reliability Hazard | Hardened Implementation in `gate2Parity.test.ts` |
| :--- | :--- |
| **Stale local WASM skew** | Build both `cliBin` and temporary `wasmBin` (`GOOS=js GOARCH=wasm go build -ldflags=-s -w`) in `beforeAll` (`120_000ms` timeout); pre-read `wasmBytes` once into memory |
| **Parallel CPU oversubscription** | Pass `env: { ...process.env, GOMAXPROCS: "1" }` and `maxBuffer: CLI_MAX_BUFFER` to every `execFileSync` helper (`runReplayViaCli`, `runMxlImportViaCli`, `runEncodeLinkViaCli`) |
| **Unbounded boot & leaked WASM** | Add a `5_000ms` deadline inside `bootRealWasmClient(wasmBytes)` and wrap Tests 2–6 in `try { ... } finally { client.dispose(); await exitPromise; }` |
| **Default 5s Vitest timeouts** | Assign explicit test timeouts: `30_000ms` (Tests 2, 4, 5) and `60_000ms` (Tests 3, 6) |
| **Parallel worker noise on perf gates** | Cold boot = minimum of up to 3 isolated cold boots (`< 300ms`); unified `15ms` p95 ceiling; 200-cycle warm-up before 1,000-cycle heap delta (`< 15 MB`) |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 ISP & DIP Compliance (`ports.ts` Frozen at 15 Interfaces)

- **Zero edits to `web/src/editor/domain/ports.ts`:** `SheetOverlayViewPort.updatePlayhead(geometry: PlayheadGeometry | null)` automatically inherits the optional `measureId`, `barGlow`, `onsetKey`, and `beatIndex` fields through the re-export from `overlayProjector.ts`. All `15` consumer-owned interfaces remain `<= 4` methods each.
- **Dependency Inversion:** Pure domain modules (`studioMood.ts`, `playheadProjector.ts`, `rehearsalState.ts`, `keyIntentPolicy.ts`) depend only on `web/src/contracts` and sibling domain modules; Wave 2 adapters (`StudioMoodAdapter`, `SvgOverlayRenderer`, `EditorShell`) depend inward on these pure exports.
- **Liskov & Backward Compatibility:** `PlayheadInterpolationStrategy.project` adds `preferredStaffId?` as an optional 5th parameter; every 3- or 4-argument caller continues to compile and work unchanged.

### 4.2 Frozen Wave 1 -> Wave 2 Exported TypeScript API Schema

```ts
// web/src/contracts/score.ts
export type EnsemblePreset =
  | "satb-choir"
  | "ssaattbb-choir"
  | "satb-piano"
  | "single-melody"
  | "string-quartet"
  | "clarinet-piano";

// web/src/contracts/interop.ts (re-exported via web/src/contracts/index.ts)
export type DivisiFocusToken = "s1" | "s2" | "a1" | "a2" | "t1" | "t2" | "b1" | "b2";
export type RehearsalFocus =
  | "s" | "a" | "t" | "b" | "pno" | "all"
  | DivisiFocusToken
  | PartRole
  | `part:${string}`;

// web/src/editor/domain/studioMood.ts
export type StudioMood = "indigo" | "lilac" | "pop";
export type StudioMoodSource = "query" | "storage" | "default";
export const DEFAULT_STUDIO_MOOD: StudioMood = "indigo";
export const STUDIO_MOOD_STORAGE_KEY = "jiwa:studio-mood";
export const STUDIO_MOODS: readonly StudioMood[] = ["indigo", "lilac", "pop"];
export function isStudioMood(value: unknown): value is StudioMood;
export function resolveStudioMood(
  queryTheme: string | null | undefined,
  storedTheme: string | null | undefined,
): StudioMood;
export class StudioMoodSelection {
  public readonly mood: StudioMood;
  public readonly source: StudioMoodSource;
  public static resolve(queryTheme?: string | null, storedTheme?: string | null): StudioMoodSelection;
  public static fromSearch(search: string, storedTheme?: string | null): StudioMoodSelection;
  public withMood(next: StudioMood): StudioMoodSelection;
  public toThemeAttribute(): StudioMood;
  public isDefault(): boolean;
  public equals(other: StudioMoodSelection): boolean;
}

// web/src/editor/domain/playheadProjector.ts (re-exported via overlayProjector.ts)
export interface RectOverlay {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface PlayheadGeometry {
  readonly pageIndex: number;
  readonly x: number;
  readonly y1: number;
  readonly y2: number;
  readonly isPaused: boolean;
  readonly measureId?: string;
  readonly barGlow?: RectOverlay;
  readonly onsetKey?: string;
  readonly beatIndex?: number;
}
export function resolvePreferredPlayheadStaffId(snapshot: EditorSnapshot): string | undefined;
export class PlayheadInterpolationStrategy {
  public static project(
    frame: PlayheadFrame | null,
    rendered: RenderedScore,
    plan: PlaybackPlan | null,
    isPaused?: boolean,
    preferredStaffId?: string,
  ): PlayheadGeometry | null;
}

// web/src/editor/domain/rehearsalState.ts
export const DIVISI_ARC_DEFAULTS: Readonly<Record<DivisiFocusToken, StagePosition>>;
```

---

## 5. 12-Factor App / Agent Compliance

| Factor | Domain-Level Enforcement in `web-8voice-and-playhead-domain` |
| :--- | :--- |
| **Dependencies (II)** | Zero new npm or Go dependencies; pure TypeScript stdlib only |
| **Config (III)** | Mood key `STUDIO_MOOD_STORAGE_KEY` exported as constant; zero env/storage reads in pure core |
| **Stateless Processes (VI)** | `PlayheadInterpolationStrategy`, `KeyIntentPolicy`, `PartProfileResolver`, and `resolveStudioMood` are pure stateless functions |
| **Disposability (IX)** | Every WASM client in `gate2Parity.test.ts` disposes inside `try/finally` with `pendingTimeouts() === 0` |
| **Dev/Prod Parity (X)** | `gate2Parity.test.ts` compiles a fresh temp WASM binary from HEAD instead of reading stale gitignored artifacts |
| **Structured Diagnostics (XI)** | `EditorSession` polite announcements emit jargon-free `"Edit copy"` text; parity logs report exact boot/p95/heap telemetry |

---

## 6. Domain Design Patterns & Behavioral Richness

No domain type in `web-8voice-and-playhead-domain` is designed as an anemic `0`-method struct; every behavioral invariant lives on a cohesive domain object or strategy:

- **Aggregate Root (`EditorSession`):** Owns transactional `EditorSnapshot` transitions, enforces `readOnlyHashLock` guards, delegates link serialization to `RehearsalState`, and stays strictly at `491/500` LOC with zero direct external field mutation.
- **Value Object (`RehearsalState`):** Immutable rehearsal domain object owning `createDefault`, `fromRehearsalLinkParams`, `toRehearsalLinkParams`, `withSpotlight`, `withHardSolo`, `withToggleMissingOne`, `withStagePosition`, and `resolveSpotlightStaffN` — guaranteeing collision-free 8-voice link codecs and non-overlapping stage arcs.
- **Value Object (`StudioMoodSelection`):** Immutable mood value object encapsulating query-vs-storage precedence (`resolve`, `fromSearch`), transition (`withMood`), attribute projection (`toThemeAttribute`), and value equality (`equals`).
- **Strategy (`PlayheadInterpolationStrategy`):** Encapsulates spotlight-aware beat-snapping projection, discrete beat-step measure quantization, `barGlow` synthesis, and repeat-pass-distinct `onsetKey` generation isolated from SVG rendering.
- **Policy (`KeyIntentPolicy`, `PartProfileResolver`):** Pure decision policies mapping physical keyboard codes/shifted symbols (`1..9`) to typed `EditorAction` intents and mapping 8-voice vocal rosters to paired `S,S,A,A,T,T,B,B` acoustic profiles.
- **Specification (`IsArrangeOnlyOverlayVisibleSpec`, `CanMutateInPostureSpec`):** Existing `Specification<T>` predicates continue governing overlay suppression and read-only posture invariants cleanly without duplication.

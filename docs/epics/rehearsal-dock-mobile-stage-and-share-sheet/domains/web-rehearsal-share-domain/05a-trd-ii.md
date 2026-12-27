# 05a. TRD II — Domain & Essential Complexity Design (`web-rehearsal-share-domain`)

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 3)  
> **Bounded Domain:** `web-rehearsal-share-domain` (Sequential Wave 1 — merges onto `main` before Wave 2 `web-rehearsal-dock-share-ui`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:free-choral-wedge`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `04a-trd-i-c4.md` (`approved_by: goal-charter:free-choral-wedge`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`web-rehearsal-share-domain`)  
> **State Diagram:** `state_diagram_needed: false` *(Lightweight single-domain UI popover toggles, loop-wrap counter, and pure link/slug helpers over existing `EditorSession` postures; zero new multi-stage lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `web_editor` with `allowed_imports: ["web_contracts"]`; zero duplicate `Rational` or cross-domain ownership drift)  
> **Exclusive Write Scope:** `web/src/editor/domain/{actions,effects,editorSession,rehearsalState,rehearsalPolicy}.ts`, `web/src/editor/domain/__tests__/**`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/ports.ts`, `web/src/editor/domain/timbrePolicy.ts`, `web/src/editor/domain/keyIntentPolicy.ts`, `web/src/contracts/**`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/src/playback/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Choral rehearsal in `jiwa` currently lacks a ramp-independent loop repetition counter, domain-owned popover coordination, rehearsal resets on score loads, and collision-free per-part share URLs. This Wave 1 design extracts a pure `RehearsalPolicy` module to shrink `editorSession.ts` below `480/500` lines, tracks bar-loop wraps from `PlayheadFrame.timeSec`, enforces bidirectional mutual exclusion across popovers and the Timbre panel, and adds deterministic part share slugging and theme-preserving URL formatting in `rehearsalState.ts`. Every module stays pure inside `web/src/editor/domain/` with zero browser globals even in comments, zero Go or playback edits, and zero changes to the frozen 15-interface `ports.ts`.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Policy Extraction** | New `web/src/editor/domain/rehearsalPolicy.ts` (~165 LOC) mirroring `TimbrePolicy` |
| **LOC & Interface Ratchets** | `editorSession.ts` drops from `491` to `~465–475` (`<= 480`); `ports.ts` stays untouched at `15` |
| **Loop-Wrap Rep Counter** | 1-based `loopRepCount` increments on `prevTimeSec - frame.timeSec > 0.05` while `Playing` + loop |
| **Modeless Popover Union** | `ActiveEditorPopover` mutually exclusive with `timbrePanelOpen`; `focusScope` stays `"Canvas"` |
| **Load / Preset Reset** | `RehearsalPolicy.reconcileAfterScoreLoad` resets `RehearsalState` + emits 3 playback sync effects |
| **Share Slugs & URLs** | `resolvePartShareSlugs`, `resolvePartShareSlug`, `toRehearsalLinkParams(score, override?)`, `buildRehearsalShareUrl` |

---

## Worked Example (Pure Rehearsal Policy, Loop Wrap & Divisi Share URL)

Trace how pure Wave 1 domain objects drive choir director Nadia's session with zero DOM, clipboard, or browser globals:

1. **Load an 8-voice preset cleanly:** `EditorSession` receives `DispatchSucceeded` (`origin: "preset"`) with `ssaattbb-choir`. `RehearsalPolicy.reconcileAfterScoreLoad` re-initializes `RehearsalState.createDefault(nextScore, false)` (populating all 8 `DIVISI_ARC_DEFAULTS` stage coordinates), resets `loopRepCount: 1`, clears `activePopover` and `lastShareLink`, and emits `SyncMixState`, `SyncLoopBracket`, and `SyncTempoTrainer`.
2. **Open loop stepper and track wraps without tempo ramp:** After switching to Rehearse posture, dispatching `ToggleActivePopover("loop-stepper")` sets `activePopover: "loop-stepper"` and `timbrePanelOpen: false` while preserving `focusScope: "Canvas"`. Setting `SetLoopBracket({ startMeasureIndex: 0, endMeasureIndex: 0 })` keeps `loopRepCount: 1`. During `Playing` with `rampStepBps === 0`, ticks at `timeSec: 0.40`, `2.45`, `2.41` (40ms jitter), and `0.05` (`2.41 - 0.05 = 2.36 > 0.05`) advance `loopRepCount` from `1` to `2`. Pausing and resuming preserves `loopRepCount: 2` and `activePlayheadFrame`.
3. **Share Tenor 2 (`T2`) without colliding with `T1`:** Opening `ToggleActivePopover("share-sheet")` automatically closes `"loop-stepper"`. `resolvePartShareSlugs(ssaattbbScore)` produces `{ partId: "p_6", slug: "t2", label: "Tenor 2" }`. Dispatching `ShareRehearsalLink({ focusPartId: "p_6", label: "Tenor 2" })` calls `rehearsal.toRehearsalLinkParams(score, "p_6")`, yielding `focus: "t2"` plus active loop/rate, and emits `EncodeAndCopyRehearsalLink`.
4. **Format theme-preserving URL and record link synchronously:** `buildRehearsalShareUrl("http://127.0.0.1:4173/?preset=ssaattbb&audio=synth", "#s=1.abc", "indigo")` strips transient query parameters and returns `"http://127.0.0.1:4173/?theme=indigo#s=1.abc"`. Dispatching `RecordShareLink` persists `lastShareLink` on `EditorSnapshot`.

---

## 1. First-Principles Domain Invariants

Before referencing any DOM element, clipboard API, or adapter, `web-rehearsal-share-domain` is defined as pure deterministic state transitions ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$) and algebraic value transformations:

```text
Session Transition:   EditorSnapshot_t x EditorAction -> (EditorSnapshot_{t+1}, EditorEffect[])
Policy Transition:    EditorSnapshot_t x RehearsalPolicyAction -> (EditorSnapshot_{t+1}, EditorEffect[])
Wrap Counter Rule:    EditorSnapshot_t x PlayheadFrame -> loopRepCount_{t+1} (positive integer >= 1)
Load Reconciliation:  DispatchOrigin x EditorSnapshot_t x ScoreDTO -> RehearsalLoadSync
Part Slug Resolution: ScoreDTO -> PartShareSlugEntry[] (bijective unique slugs across score.parts)
Link Param Encoding:  RehearsalState x ScoreDTO x (partId | null | undefined) -> RehearsalLinkParams
Share URL Assembly:   baseOriginPath x hash x StudioMood -> canonical "?theme=<mood>#s=..." URL
```

### 1.1 Irreducible Domain Truths

1. **Ramp-Independent Loop-Wrap Counting (`AC-1`):**
   - `loopRepCount` is a 1-based positive integer initialized to `1`.
   - On `PlayheadTick`, `loopRepCount` increments by strictly `+1` if and only if all four conditions hold simultaneously:
     1. `snap.transport === "Playing"`
     2. `snap.rehearsal.loopBracket !== null`
     3. `snap.activePlayheadFrame !== null`
     4. `snap.activePlayheadFrame.timeSec - frame.timeSec > LOOP_WRAP_DROP_SEC` (`0.05` seconds, **strictly greater than** so exact `0.05` jitter does not trigger a false increment).
   - Detection reads `PlayheadFrame.timeSec` directly and never depends on `RateChanged` or `rampStepBps > 0`.
2. **Deterministic Rep Reset vs. Pause Preservation (`AC-1`):**
   - `loopRepCount` resets to `1` and `activePlayheadFrame` resets to `null` on: play from `"Stopped"` (`PlayToggle` when `transport === "Stopped"`), `PlayFromStart`, `StopRequested`, `PlaybackEnded`, `stopIfPaused` / `CancelOrNavigate` playback stop, `SetLoopBracket`, `ToggleLoopBracket`, `BootSucceeded`, and `DispatchSucceeded` with `origin === "load"` or `"preset"`.
   - Pausing (`PlayToggle` from `"Playing"` or `VisibilityHidden`) and resuming (`PlayToggle` from `"Paused"`) preserve both `loopRepCount` and `activePlayheadFrame` verbatim so resuming never loses progress or triggers a false wrap increment.
3. **Domain Purity, 500-LOC Ceiling & Frozen 15-Interface `ports.ts` (`AC-2`):**
   - Every file in `web/src/editor/domain/*.ts` stays `<= 500` LOC (`editorSession.ts <= 480`, target `465–475` LOC).
   - Zero forbidden browser/DOM/WASM/Verovio tokens (`window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, `class Rational`) may appear anywhere in `web/src/editor/domain/*.ts` — **including comments**, because `domainPurity.test.ts` scans raw source text.
   - `web/src/editor/domain/ports.ts` remains strictly untouched at `15` exported interfaces (`<= 4` methods each).
4. **Dormant Load/Preset Rehearsal Reset (`AC-2`):**
   - On `DispatchSucceeded` with `origin === "load"` or `"preset"`, `RehearsalPolicy.reconcileAfterScoreLoad` resets `rehearsal` to `RehearsalState.createDefault(nextScore, false)`, resets `loopRepCount: 1`, `activePopover: "none"`, `lastShareLink: null`, `activePlayheadFrame: null`, `pausedSec: 0`, and emits `SyncMixState`, `SyncLoopBracket`, and `SyncTempoTrainer`.
   - Non-load/non-preset origins (`"edit"`, `"timbre"`, `"dsl"`, `"voice"`, `"chord-stack"`, `"chord-entry"`, `"grace-tuplet"`) preserve existing rehearsal state, loop rep count, active popover, and last share link untouched.
5. **Modeless Mutually Exclusive Popover Invariant (`AC-3`):**
   - At most one transient surface is open at any moment: `(activePopover !== "none") XOR timbrePanelOpen` (or both closed).
   - Opening any `ActiveEditorPopover` (`"loop-stepper"`, `"mobile-stage"`, `"share-sheet"`) sets `timbrePanelOpen: false`. Opening `timbrePanelOpen` via `TimbrePolicy` forces `activePopover: "none"` inside `EditorSession`.
   - Opening or closing any `ActiveEditorPopover` never changes `focusScope` (stays `"Canvas"`) and never stops playback.
   - `"share-sheet"` is permitted in both `"arrange"` and `"rehearse"` postures whenever `score !== null`. `"loop-stepper"` and `"mobile-stage"` are permitted only when `posture === "rehearse"` and `score !== null`.
   - `TogglePosture` (when allowed), `SetPosture` (when changing posture), `ForkToArrange`, `BootSucceeded`, and score `load`/`preset` reset `activePopover` to `"none"`.
6. **Backward-Compatible Share Actions & Collision-Free Divisi Slugs (`AC-3`, `AC-4`):**
   - `ShareRehearsalLink` supports optional `focusPartId?: string | null` and `label?: string`: `undefined` uses current `mixState.focusedPartId`, `null` forces full mix (`focus: "all"`), and a part ID encodes that exact part via `toRehearsalLinkParams(score, focusPartId)` (so SSAATTBB `T2` emits `"t2"`, never `"t"` or `"t1"`).
   - `resolvePartShareSlugs(score)` guarantees strictly unique lowercase ASCII slugs (`[a-z0-9-]+`) across every part in `score.parts` using priority: unique `role` -> unique sanitized `shortName` -> sanitized `partId` -> deterministic `-2`/`-3` suffixing.
   - `buildRehearsalShareUrl(baseOriginPath, hash, mood)` strips all existing `?query` and `#hash` segments from `baseOriginPath` (rejecting transient `preset=`/`audio=` params and `"null"` origins), normalizes `hash` to `#s=...`, and places `?theme=<mood>` strictly before `#s=...`.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Popover visibility (`activePopover`) and `loopRepCount` are lightweight single-domain UI fields on `EditorSession`, not a multi-stage business workflow or cross-domain lifecycle, so no `05a-web-rehearsal-share-domain-state.excalidraw` diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & LOC Budget (`<= 500` LOC Hard Ceiling)

| File | Current -> Est. LOC | Pure Core Responsibility |
| :--- | :---: | :--- |
| `web/src/editor/domain/actions.ts` | 222 -> ~236 | Add `ActiveEditorPopover`, `RecordedShareLink`, 3 `EditorSnapshot` fields, 3 new actions + optional fields on `ShareRehearsalLink` |
| `web/src/editor/domain/effects.ts` | 54 -> 55 | Add optional `readonly label?: string` on `EncodeAndCopyRehearsalLink` |
| `web/src/editor/domain/rehearsalState.ts` | 344 -> ~415 | Add `PartShareSlugEntry`, `resolvePartShareSlugs`, `resolvePartShareSlug`, `buildRehearsalShareUrl`, `toRehearsalLinkParams(score, override?)` |
| `web/src/editor/domain/rehearsalPolicy.ts` | new (~165) | Pure `RehearsalPolicy`, `CanOpenPopoverSpec`, `LOOP_WRAP_DROP_SEC`, popover exclusion, loop-wrap counting, load/preset reset |
| `web/src/editor/domain/editorSession.ts` | 491 -> ~472 | Delegate rehearsal/popover/share actions to `RehearsalPolicy`, wire wrap counter + timbre exclusion + load reset (`<= 480` LOC) |

Every function stays `<= 50` LOC, `nesting <= 3`, `cognitive <= 15`, and `params <= 4` using flat early-return guard clauses (`coding-ontology/v1`).

### 2.2 Detailed Pure Algorithms & Edge-Case Contracts

#### A. `RehearsalPolicy` (`web/src/editor/domain/rehearsalPolicy.ts`)

1. **`CanOpenPopoverSpec` (Specification Pattern):**
   - Extends `BaseSpec<{ readonly score: ScoreDTO | null; readonly posture: EditorPosture; readonly popover: Exclude<ActiveEditorPopover, "none"> }>`.
   - `isSatisfiedBy(ctx)`:
     - Guard: if `ctx.score === null` return `false`.
     - If `ctx.popover === "share-sheet"` return `true` (valid in both `"arrange"` and `"rehearse"`).
     - Return `ctx.posture === "rehearse"` (restricts `"loop-stepper"` and `"mobile-stage"` to Rehearse).
2. **`RehearsalPolicy.resolveLoopRepCountOnTick(snap, frame)`:**
   - Guard: `if (snap.transport !== "Playing") return snap.loopRepCount;`
   - Guard: `if (snap.rehearsal.loopBracket === null) return snap.loopRepCount;`
   - Guard: `if (snap.activePlayheadFrame === null) return snap.loopRepCount;`
   - Return `snap.activePlayheadFrame.timeSec - frame.timeSec > LOOP_WRAP_DROP_SEC ? snap.loopRepCount + 1 : snap.loopRepCount;`
3. **`RehearsalPolicy.reconcileAfterScoreLoad(origin, prevSnap, nextScore)`:**
   - Guard: if `origin !== "load" && origin !== "preset"`, return existing `{ rehearsal: prevSnap.rehearsal, loopRepCount: prevSnap.loopRepCount, activePopover: prevSnap.activePopover, lastShareLink: prevSnap.lastShareLink, activePlayheadFrame: prevSnap.activePlayheadFrame, pausedSec: prevSnap.pausedSec, effects: [] }`.
   - Otherwise construct `const rehearsal = RehearsalState.createDefault(nextScore, false);` and return:
     - `rehearsal`
     - `loopRepCount: 1`
     - `activePopover: "none"`
     - `lastShareLink: null`
     - `activePlayheadFrame: null`
     - `pausedSec: 0`
     - `effects: [{ type: "SyncMixState", mixState: rehearsal.mixState }, { type: "SyncLoopBracket", loop: rehearsal.loopBracket }, { type: "SyncTempoTrainer", config: rehearsal.tempoTrainer }]`
4. **`RehearsalPolicy.applyAction(action, snap)`:**
   - Handles `ToggleActivePopover`:
     - Compute `const wantOpen = action.open ?? snap.activePopover !== action.popover;`
     - If `!wantOpen`: return `snap.activePopover === action.popover ? { state: { ...snap, activePopover: "none" }, effects: [] } : { state: snap, effects: [] };`
     - Check `CAN_OPEN_POPOVER_SPEC.isSatisfiedBy({ score: snap.score, posture: snap.posture, popover: action.popover })`. If `false`, return `{ state: snap, effects: [] }`.
     - Return `{ state: { ...snap, activePopover: action.popover, timbrePanelOpen: false }, effects: [] }`.
   - Handles `CloseActivePopover`:
     - If `snap.activePopover === "none"`, return `{ state: snap, effects: [] }`.
     - Return `{ state: { ...snap, activePopover: "none" }, effects: [] }`.
   - Handles `RecordShareLink`:
     - Return `{ state: { ...snap, lastShareLink: Object.freeze({ url: action.url, label: action.label }) }, effects: [] }`.
   - Handles `ShareRehearsalLink`:
     - If `!snap.score`, return `{ state: snap, effects: [] }`.
     - Build `const params = snap.rehearsal.toRehearsalLinkParams(snap.score, action.focusPartId);`
     - Emit `[{ type: "EncodeAndCopyRehearsalLink", params, ...(action.label !== undefined ? { label: action.label } : {}) }]`.
   - Handles all 12 existing rehearsal actions (`SetSpotlight`, `SetSpotlightByIndex`, `SetHardSolo`, `SetHardSoloByIndex`, `ToggleMissingOne`, `SetFullMix`, `ToggleArrangeStaffMute`, `SetLoopBracket`, `ToggleLoopBracket`, `SetTempoTrainerRate`, `ToggleTempoTrainerRamp`, `SetStagePosition`) identically to prior `EditorSession.handleRehearsalAction`, **plus**:
     - Both `SetLoopBracket` and `ToggleLoopBracket` reset `loopRepCount: 1` and `activePlayheadFrame: null` alongside `{ type: "SyncLoopBracket", loop: reh.loopBracket }` and `{ type: "RenderOverlay" }`.

#### B. Collision-Free Share Slugs & URL Builder (`web/src/editor/domain/rehearsalState.ts`)

1. **`sanitizeShareSlug(raw: string): string`** (module-private pure helper):
   - `raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")`.
2. **`resolvePartShareSlugs(score: ScoreDTO): readonly PartShareSlugEntry[]`:**
   - Pre-pass counts `roleCounts` (per `part.role`) and `shortSlugCounts` (per non-empty `sanitizeShareSlug(part.shortName)`).
   - Maintains `used = new Set<string>()` to guarantee mathematical uniqueness across all parts:
     - If `(roleCounts.get(part.role) ?? 0) === 1`: `base = sanitizeShareSlug(part.role)`.
     - Else if `shortSlug.length > 0 && (shortSlugCounts.get(shortSlug) ?? 0) === 1`: `base = shortSlug`.
     - Else: `base = sanitizeShareSlug(part.partId) || shortSlug || sanitizeShareSlug(part.role) || "part"`.
     - Deduplicate against `used`: if `used.has(base)`, try `${base}-2`, `${base}-3`, … until unused; add final `slug` to `used`.
   - `label`: `part.name.trim() || part.shortName.trim() || part.role`.
   - Returns frozen entries in `score.parts` order.
3. **`resolvePartShareSlug(score: ScoreDTO, partId: string): string`:**
   - Finds matching entry in `resolvePartShareSlugs(score)` and returns `entry.slug`, falling back to `sanitizeShareSlug(partId) || "part"`.
4. **`RehearsalState.toRehearsalLinkParams(score: ScoreDTO, focusPartIdOverride?: string | null): RehearsalLinkParams`:**
   - `const effectivePartId = focusPartIdOverride === undefined ? this.mixState.focusedPartId : focusPartIdOverride;`
   - Calls `encodeFocusedPart(score, effectivePartId)` and preserves `loop` and `rate`.
5. **`buildRehearsalShareUrl(baseOriginPath: string, hash: string, mood: StudioMood): string`:**
   - Normalize `base`: strip `#...`, then strip `?...`, trim; if `cleanBase === ""` or `cleanBase === "null"` or `cleanBase.startsWith("null/")`, set `cleanBase = ""`.
   - Normalize `hash`: trim; if starts with `#s=` keep verbatim; else if starts with `s=` prefix `#`; else if starts with `#` normalize `#${rest.startsWith("s=") ? rest : `s=${rest}`}`; else `#s=${trimmed}`.
   - Return `${cleanBase}?theme=${mood}${normalizedHash}`.

#### C. `EditorSession` Integration Rules (`web/src/editor/domain/editorSession.ts`)

| Transition Path | Exact Wave 1 Behavior |
| :--- | :--- |
| `EditorSessionFactory.createBooting` | Initializes `loopRepCount: 1`, `activePopover: "none"`, `lastShareLink: null` |
| `BootSucceeded` | Resets `loopRepCount: 1`, `activePopover: "none"`, `lastShareLink: null`, `activePlayheadFrame: null`, `pausedSec: 0` |
| `TogglePosture` / `SetPosture` / `ForkToArrange` | When transition is permitted, resets `activePopover: "none"` (read-only lock announcement preserves `"Edit copy"`) |
| `TimbrePolicy` delegation | If `res.state.timbrePanelOpen && res.state.activePopover !== "none"`, clears `activePopover: "none"` without editing `timbrePolicy.ts` |
| `PlayToggle` (from `"Stopped"`) | Sets `transport: "Playing"`, `loopRepCount: 1`, `activePlayheadFrame: null`, `StartPlayback(fromSec: 0)` |
| `PlayToggle` (from `"Playing"` / `"Paused"`) | Transitions `"Playing" <-> "Paused"` while **preserving** `loopRepCount` and `activePlayheadFrame` |
| `PlayFromStart` | Sets `transport: "Playing"`, `pausedSec: 0`, `loopRepCount: 1`, `activePlayheadFrame: null` |
| `PlayheadTick` | Computes `loopRepCount = RehearsalPolicy.resolveLoopRepCountOnTick(next, action.frame)` when `Playing` |
| `StopRequested` / `PlaybackEnded` / `stopIfPaused` / `CancelOrNavigate` stop | Resets `transport: "Stopped"`, `pausedSec: 0`, `activePlayheadFrame: null`, `loopRepCount: 1` |
| `DispatchSucceeded` | Calls `RehearsalPolicy.reconcileAfterScoreLoad(action.origin, next, action.score)` and appends its `effects` |

---

## 3. Accidental Complexity (Adapters / Infrastructure)

Wave 1 owns **zero** adapters, DOM elements, CSS rules, or runtime I/O. Every impure concern is intentionally deferred to Wave 2 (`web-rehearsal-dock-share-ui`) behind existing ports and pure domain outputs:

| Impure / Adapter Concern (Deferred to Wave 2) | Isolation Boundary Provided by Wave 1 |
| :--- | :--- |
| Clipboard writes & permission failure fallback | `EditorSession` emits `EncodeAndCopyRehearsalLink` with pure `RehearsalLinkParams`; Wave 2 `EditorShell` formats URL via `buildRehearsalShareUrl`, dispatches `RecordShareLink` synchronously, and calls existing `BrowserFilePort.copyToClipboard` |
| Browser origin/path reading & active mood lookup | Wave 2 `EditorShell` passes raw origin+path string and `StudioMood` value into pure `buildRehearsalShareUrl(baseOriginPath, hash, mood)` |
| Popover DOM rendering & `Escape` key handling | Wave 2 `RehearseDockView`, `ShareSheetView`, `ChromeHeaderView`, and `EditorShell` read `snap.activePopover` and `snap.lastShareLink` and dispatch `ToggleActivePopover` / `CloseActivePopover` |
| 60fps `loop-rep-badge` DOM patching | Wave 2 `RehearseDockView` reads `snap.loopRepCount` and `snap.rehearsal.loopBracket` without modifying `web/src/playback/**` |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 ISP & DIP Compliance (`ports.ts` Strictly Frozen)

- **`web/src/editor/domain/ports.ts` stays at `15` exported interfaces (`<= 4` methods each) with zero diff.**
- Wave 1 adds zero new port interfaces; Wave 2 reuses existing `ScoreInteropPort.encodeRehearsalLink`, `BrowserFilePort.copyToClipboard`, `BrowserFilePort.downloadTextFile`, and `PlaybackRehearsePort` (`setMixState`, `setLoopBracket`, `setTempoTrainer`).
- DIP is preserved: pure domain modules under `web/src/editor/domain/` import only `../../contracts` and sibling domain modules (`web_editor -> ["web_contracts"]` in `docs/ontology.cue`).

### 4.2 Exact Exported Wave 1 TypeScript Contracts

```ts
// web/src/editor/domain/actions.ts
export type ActiveEditorPopover = "none" | "loop-stepper" | "mobile-stage" | "share-sheet";

export interface RecordedShareLink {
  readonly url: string;
  readonly label: string;
}

// Added readonly properties on EditorSnapshot:
//   readonly loopRepCount: number;
//   readonly activePopover: ActiveEditorPopover;
//   readonly lastShareLink: RecordedShareLink | null;

// Updated & added EditorAction union members:
//   | { readonly type: "ShareRehearsalLink"; readonly focusPartId?: string | null; readonly label?: string }
//   | { readonly type: "ToggleActivePopover"; readonly popover: Exclude<ActiveEditorPopover, "none">; readonly open?: boolean }
//   | { readonly type: "CloseActivePopover" }
//   | { readonly type: "RecordShareLink"; readonly url: string; readonly label: string }

// web/src/editor/domain/effects.ts (updated union member):
//   | { readonly type: "EncodeAndCopyRehearsalLink"; readonly params: RehearsalLinkParams; readonly label?: string }
```

```ts
// web/src/editor/domain/rehearsalPolicy.ts
import type { PlayheadFrame, ScoreDTO } from "../../contracts";
import type { ActiveEditorPopover, EditorAction, EditorPosture, EditorSnapshot, RecordedShareLink } from "./actions";
import type { EditorEffect } from "./effects";
import type { RehearsalState } from "./rehearsalState";
import { BaseSpec } from "./specifications";

export const LOOP_WRAP_DROP_SEC = 0.05;

export type RehearsalPolicyAction = Extract<
  EditorAction,
  | { type: "SetSpotlight" } | { type: "SetSpotlightByIndex" }
  | { type: "SetHardSolo" } | { type: "SetHardSoloByIndex" }
  | { type: "ToggleMissingOne" } | { type: "SetFullMix" } | { type: "ToggleArrangeStaffMute" }
  | { type: "SetLoopBracket" } | { type: "ToggleLoopBracket" }
  | { type: "SetTempoTrainerRate" } | { type: "ToggleTempoTrainerRamp" } | { type: "SetStagePosition" }
  | { type: "ShareRehearsalLink" } | { type: "ToggleActivePopover" }
  | { type: "CloseActivePopover" } | { type: "RecordShareLink" }
>;

export interface RehearsalLoadSync {
  readonly rehearsal: RehearsalState;
  readonly loopRepCount: number;
  readonly activePopover: ActiveEditorPopover;
  readonly lastShareLink: RecordedShareLink | null;
  readonly activePlayheadFrame: PlayheadFrame | null;
  readonly pausedSec: number;
  readonly effects: readonly EditorEffect[];
}

export class CanOpenPopoverSpec extends BaseSpec<{
  readonly score: ScoreDTO | null;
  readonly posture: EditorPosture;
  readonly popover: Exclude<ActiveEditorPopover, "none">;
}> {
  public isSatisfiedBy(ctx: {
    readonly score: ScoreDTO | null;
    readonly posture: EditorPosture;
    readonly popover: Exclude<ActiveEditorPopover, "none">;
  }): boolean;
}

export class RehearsalPolicy {
  public static applyAction(
    action: RehearsalPolicyAction,
    snap: EditorSnapshot,
  ): { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[] };

  public static resolveLoopRepCountOnTick(snap: EditorSnapshot, frame: PlayheadFrame): number;

  public static reconcileAfterScoreLoad(
    origin: Extract<EditorAction, { type: "DispatchSucceeded" }>["origin"],
    prevSnap: EditorSnapshot,
    nextScore: ScoreDTO,
  ): RehearsalLoadSync;
}
```

```ts
// web/src/editor/domain/rehearsalState.ts
import type { StudioMood } from "./studioMood";

export interface PartShareSlugEntry {
  readonly partId: string;
  readonly slug: string;
  readonly label: string;
}

export function resolvePartShareSlugs(score: ScoreDTO): readonly PartShareSlugEntry[];
export function resolvePartShareSlug(score: ScoreDTO, partId: string): string;
export function buildRehearsalShareUrl(baseOriginPath: string, hash: string, mood: StudioMood): string;

// Extended method on RehearsalState:
//   public toRehearsalLinkParams(score: ScoreDTO, focusPartIdOverride?: string | null): RehearsalLinkParams;
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `web-rehearsal-share-domain` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Zero new npm or Go dependencies; pure TypeScript stdlib only inside `web/src/editor/domain/` |
| **III–IV. Config & Backing Services** | Zero environment variables, network calls, or browser APIs in domain code; `LOOP_WRAP_DROP_SEC = 0.05` is an explicit immutable constant |
| **VI. Stateless Pure Processes** | `RehearsalPolicy`, `CanOpenPopoverSpec`, `resolvePartShareSlugs`, `resolvePartShareSlug`, and `buildRehearsalShareUrl` are pure, deterministic, and side-effect-free |
| **IX. Disposability & Clean Resets** | `BootSucceeded` and `reconcileAfterScoreLoad` deterministically reset `rehearsal`, `loopRepCount`, `activePopover`, `lastShareLink`, and `activePlayheadFrame` with zero leaked state |
| **XI. Structured Observability** | Every state mutation returns explicit typed `EditorEffect` descriptors (`SyncMixState`, `SyncLoopBracket`, `SyncTempoTrainer`, `EncodeAndCopyRehearsalLink`), making every transition 100% unit-testable without DOM mocks |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain concept is modeled as a behaviorally rich object or cohesive policy — zero anemic 0-method data bags for core state:

- **Aggregate Root (`EditorSession`):** Owns the single transactional boundary for `EditorSnapshot` transitions (`applyAction`, `snapshot`), coordinates cross-policy invariants (bidirectional `activePopover` <-> `timbrePanelOpen` mutual exclusion, transport-to-rep resets, posture lock enforcement), and delegates cohesive rehearsal logic to `RehearsalPolicy` to stay `<= 480` LOC.
- **Value Object (`RehearsalState`):** Immutable value object encapsulating zero-AST-mutation rehearsal state with rich behavioral transitions (`withSpotlight`, `withHardSolo`, `withToggleMissingOne`, `withFullMix`, `withToggleArrangeMute`, `withLoopBracket`, `withTempoRate`, `withRampToggle`, `withStagePosition`, `withUnlockedHash`, `resolveSpotlightStaffN`, and extended `toRehearsalLinkParams(score, focusPartIdOverride?)`).
- **Domain Policy / Strategy (`RehearsalPolicy`):** Cohesive stateless policy module (parallel to `TimbrePolicy`, `ChordVoicePolicy`, `GraceTupletPolicy`, `RepeatVoltaPolicy`, and `EnsemblePartPolicy`) encapsulating rehearsal action dispatch, `PlayheadFrame.timeSec` wrap detection (`resolveLoopRepCountOnTick`), and score load/preset reconciliation (`reconcileAfterScoreLoad`), preventing branch soup inside `EditorSession`.
- **Specification (`CanOpenPopoverSpec`):** Composable predicate extending `BaseSpec` that encodes posture-aware popover eligibility (`share-sheet` in Arrange & Rehearse; `loop-stepper` & `mobile-stage` in Rehearse only; all require a loaded score) in one single source of truth.
- **Factory (`EditorSessionFactory`):** Constructs valid initial `EditorSession` aggregates (`createBooting`) with guaranteed non-null invariants (`loopRepCount: 1`, `activePopover: "none"`, `lastShareLink: null`, default `RehearsalState`).

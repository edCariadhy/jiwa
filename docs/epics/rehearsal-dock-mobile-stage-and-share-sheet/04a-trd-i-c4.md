# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`rehearsal-dock-mobile-stage-and-share-sheet`)

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 3)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:free-choral-wedge`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` *(complete responsive/UI spec frozen in `02b`)*, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [web-rehearsal-share-domain, web-rehearsal-dock-share-ui]`  
> **Execution Waves:** `domain_waves: [web-rehearsal-share-domain:1, web-rehearsal-dock-share-ui:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Singers rehearsing in the browser still lack a touch bar-loop picker, a practice repetition counter, a phone choir stage, and per-part share links for divisi voices. This architecture separates pure rehearsal policies, wrap-based repetition tracking, and collision-free share link helpers in Wave 1 from the chromatic rehearsal dock, mobile stage popover, and modeless share sheet in Wave 2. All work remains strictly client-side inside the web editor layer with zero Go engine edits, zero playback rewrites, and zero interface growth on the frozen ports file.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Ordered waves: `web-rehearsal-share-domain` (Wave 1) then `web-rehearsal-dock-share-ui` (Wave 2) |
| **Ontology Delta** | Zero changes — frozen `docs/ontology.cue` passes cleanly (`180` files, `0` diagnostics) |
| **Domain Purity & LOC** | Extract `rehearsalPolicy.ts`; shrink `editorSession.ts` below `480/500` LOC; freeze `ports.ts` at `15` |
| **Dock & Loop Engine** | Chromatic `data-active-voice`, in-place pill reconciliation, touch loop stepper, `timeSec` rep badge |
| **Mobile `390×844` & Share** | Zero overflow, `>= 44px` taps, 2D stage popover, modeless Share Sheet with Epic 4 `.wav` slot |
| **Goal Oracle Progress** | Advance `./scripts/goal-rehearsal-ux-oracle.sh` from `7/11` (`63.64%`) to `>= 9/11` (`81.82%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Nadia (`1440×900`) and tenor singer Rafi (`390×844`) through an offline rehearsal session:

1. **Chromatic Spotlight with zero re-engraving:** Nadia opens *Abide With Me (Demo)*, presses `\` for Rehearse mode, and presses `2`. The dock sets `data-active-voice="alto"` and tints its active pill to Alto pink while Verovio performs strictly zero re-renders.
2. **Tight loop setup and repetition tracking:** Nadia taps the loop trigger to open the stepper (`1` to `8`) and taps end-decrement down to `1`. The score draws the loop bracket, mounts `×1` on the dock, and increments the badge to `×2` on the bar wrap using frame timestamps even with tempo ramp turned off.
3. **Overflow-free phone rehearsal and 2D stage:** Rafi opens an eight-part score on a `390×844` phone and enters Rehearse mode. Horizontal overflow stays at most `1px`, every visible dock button is at least `44×44px`, and tapping Stage opens a popover with draggable voice bubbles.
4. **Divisi-safe Choral Share Sheet:** Nadia clicks Share in the top bar (works in Arrange or Rehearse) to open the modeless Share Sheet and taps **T2**. The editor synchronously encodes a theme-preserving link (`?theme=indigo#s=...` with `focus=t2`), displays it in the link readout even if clipboard access fails, and hydrates staff `6` on reload without colliding with `T1`.
5. **Ready-made Epic 4 host:** The Share Sheet reserves a hidden typed audio export slot at its bottom so Vertical Epic 4 mounts `.wav` stem downloads without refactoring the sheet adapter.

### Non-Negotiable Architectural Invariants

- **Strict Option B separation (`AGENTS.md`):** Zero edits to `pkg/core/**`, `cmd/**`, or `web/src/playback/**`. All musical mutations stay behind typed Commands and pure domain transitions.
- **Domain purity & LOC ratchet (`domainPurity.test.ts`):** Every file under `web/src/editor/domain/*.ts` must stay at or below `500` lines with zero browser globals even inside comments. Extracting `rehearsalPolicy.ts` trims `editorSession.ts` from `491` down to roughly `465–475` lines.
- **Frozen `ports.ts` ratchet (`valueObjects.test.ts`):** `web/src/editor/domain/ports.ts` stays untouched at strictly `15` exported interfaces (`<= 4` methods each). All interop, clipboard, and playback calls reuse existing ports.
- **Zero-regression selector safety:** Reserve `.jiwa-mobile-tap` strictly for always-visible mobile dock buttons (`ac17` queries without `:visible`), scope the mobile desktop-stage hide rule to `.jiwa-rehearse-dock > .jiwa-stage-2d`, and mount the mobile stage popover after the desktop stage (`ac15`).
- **Protected & forbidden paths (hard proof gate):** Never modify `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 3, `jiwa` completes its tactile offline rehearsal surfaces inside the browser editor while delegating symbolic link encoding, staff engraving, and audio synthesis to frozen local engines.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Nadia (Choir Director)** | End User | Spotlights voices on desktop, dials tight loops, tracks repetitions, shares per-part links |
| **Rafi (Divisi Singer)** | End User | Rehearses exact divisi parts on a `390×844` phone using `44px` controls and stage popover |
| **Browser Clipboard & Touch** | Runtime Host | Formats `?theme=<mood>#s=...` URLs, writes clipboard with readout fallback, captures drags |
| **Go WASM, Verovio & Audio** | Frozen Upstream | Encodes JW1 divisi `#s=` hashes, renders local SVG (`0` spotlight renders), streams `timeSec` |
| **Vitest, Playwright & Oracle** | Verification Gate | Certifies purity ratchets, `ac15`–`ac17`/`ac27`–`ac29`, and `>= 9/11` oracle checks |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes across **two sequentially ordered bounded domains** (`domains: [web-rehearsal-share-domain, web-rehearsal-dock-share-ui]`, `domain_waves: [web-rehearsal-share-domain:1, web-rehearsal-dock-share-ui:2]`) strictly inside the `web_editor` ontology domain.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Popover toggles (`loop-stepper`, `mobile-stage`, `share-sheet`) and `loopRepCount` are lightweight single-domain UI state on `EditorSession`, not a cross-domain lifecycle or approval state machine, so `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix (Ordered Wave 1 -> Wave 2)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`web-rehearsal-share-domain` (Wave 1)** | `web/src/editor/domain/{actions,effects,editorSession,rehearsalState,rehearsalPolicy}.ts`, `web/src/editor/domain/__tests__/**` | `web/src/contracts/**`, `web/src/editor/domain/{ports,studioMood,timbrePolicy}.ts`, `pkg/core/score/rehearsal_link.go` | `ports.ts`, `keyIntentPolicy.ts`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/src/playback/**`, `web/e2e/**`, `pkg/core/**`, protected paths |
| **`web-rehearsal-dock-share-ui` (Wave 2)** | `web/src/editor/adapters/{rehearseDockView,shareSheetView,chromeHeaderView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/{__tests__,adapters/__tests__}/**`, `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` | Wave 1 exports on `main` (`actions`, `effects`, `editorSession`, `rehearsalState`, `rehearsalPolicy`), `tokens.css`, `studioMoodAdapter.ts` | `web/src/editor/domain/**`, `web/src/contracts/**`, `web/src/playback/**`, existing `ac15`–`ac17`/`ac27`–`ac28` specs, `pkg/core/**`, protected paths |

### Rationale for Ordered Waves (`web-rehearsal-share-domain:1` -> `web-rehearsal-dock-share-ui:2`)

1. **Compile-time contract dependency:** Wave 2 adapters (`RehearseDockView`, `ShareSheetView`, `ChromeHeaderView`, `EditorShell`) directly import `ActiveEditorPopover`, `RecordedShareLink`, `resolvePartShareSlugs`, `resolvePartShareSlug`, `buildRehearsalShareUrl`, and the extended `toRehearsalLinkParams` and snapshot fields landed by Wave 1.
2. **Disjoint file ownership:** Wave 1 owns pure domain TypeScript and domain unit tests; Wave 2 owns DOM adapters, responsive CSS, adapter/shell unit tests, and the new `ac29` Playwright suite. Zero files overlap across waves.
3. **Early purity certification:** Merging Wave 1 first proves `domainPurity.test.ts` (`<= 500` LOC, zero browser tokens), `valueObjects.test.ts` (`15` interfaces in `ports.ts`), and `bizwf ontology check --json` before Wave 2 mounts UI controls.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Verified Compliant)

`docs/ontology.cue` is a protected path under the `free-choral-wedge` charter and already models every web domain involved here. Running `bizwf ontology check --json` passes across `180` checked files with `0` diagnostics.

| Ontology Domain | Declared `allowed_imports` | Epic 3 Compliance Verification |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | New `rehearsalPolicy.ts` and `shareSheetView.ts` import only `web_contracts` and intra-domain modules |
| **`web_contracts`** | `[]` | Untouched — existing `RehearsalLinkParams`, `LoopBracket`, and `PlayheadFrame` contracts suffice |
| **`web_playback`** | `["web_contracts"]` | Untouched — wrap detection reads `PlayheadFrame.timeSec` inside `web_editor` |
| **`web_engraver`** | `["web_contracts"]` | Untouched — Spotlight changes remain CSS-only with `0` Verovio renders |
| **Go Domains (`pkg/core/*`)** | Pure stdlib | Untouched — zero AST, command, or rational-beat changes |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** Loop-wrap detection, popover mutual exclusion, part share slugging, and URL assembly live purely inside `web/src/editor/domain/`. DOM reconciliation, pointer capture, `window.location`, and `navigator.clipboard` stay strictly inside `web/src/editor/adapters/`.
- **Deep modules & LOC ceilings:** Extracting `rehearsalPolicy.ts` (~150–200 LOC, mirroring `timbrePolicy.ts`) drops `editorSession.ts` from `491` to `~465–475` lines while isolating all rehearsal transition rules in one cohesive policy.
- **Consumer-owned ports & zero bloat:** Reusing `ScoreInteropPort`, `BrowserFilePort`, and `PlaybackRehearsePort` preserves `ports.ts` at strictly `15` interfaces (`<= 4` methods each) with zero wrapper boilerplate.
- **Flat guard clauses & parse-don't-validate:** `buildRehearsalShareUrl` normalizes raw origin paths and hashes defensively; `resolvePartShareSlugs` deterministically deduplicates arbitrary roles and short names; `RehearsalPolicy` uses flat early returns (`<= 3` nesting depth).

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Wave 1 Domain: `web-rehearsal-share-domain`

#### A. Snapshot, Action & Effect Extensions (`actions.ts`, `effects.ts`)

```ts
// web/src/editor/domain/actions.ts
export type ActiveEditorPopover = "none" | "loop-stepper" | "mobile-stage" | "share-sheet";

export interface RecordedShareLink {
  readonly url: string;
  readonly label: string;
}

// Added readonly fields on EditorSnapshot:
//   readonly loopRepCount: number;                 // 1-based, default 1
//   readonly activePopover: ActiveEditorPopover;   // default "none"
//   readonly lastShareLink: RecordedShareLink | null; // default null

// Extended & new EditorAction variants:
//   | { readonly type: "ShareRehearsalLink"; readonly focusPartId?: string | null; readonly label?: string }
//   | { readonly type: "ToggleActivePopover"; readonly popover: Exclude<ActiveEditorPopover, "none">; readonly open?: boolean }
//   | { readonly type: "CloseActivePopover" }
//   | { readonly type: "RecordShareLink"; readonly url: string; readonly label: string }

// web/src/editor/domain/effects.ts (extended variant):
//   | { readonly type: "EncodeAndCopyRehearsalLink"; readonly params: RehearsalLinkParams; readonly label?: string }
```

- **Backward compatibility:** Existing callers dispatching `{ type: "ShareRehearsalLink" }` without optional fields continue to encode the currently focused rehearsal part (or full mix), preserving `editorShell.test.ts` fallback-download coverage unmodified.

#### B. Pure `RehearsalPolicy` & `EditorSession` Delegation (`rehearsalPolicy.ts`, `editorSession.ts`)

```ts
// web/src/editor/domain/rehearsalPolicy.ts (pure, zero browser tokens even in comments)
export const LOOP_WRAP_DROP_SEC = 0.05;

export class RehearsalPolicy {
  public static applyAction(action: RehearsalPolicyAction, snap: EditorSnapshot): TransitionResult;
  public static resolveLoopRepCountOnTick(snap: EditorSnapshot, frame: PlayheadFrame): number;
  public static reconcileAfterScoreLoad(
    origin: Extract<EditorAction, { type: "DispatchSucceeded" }>["origin"],
    prevSnap: EditorSnapshot,
    nextScore: ScoreDTO,
  ): {
    readonly rehearsal: RehearsalState;
    readonly loopRepCount: number;
    readonly activePopover: ActiveEditorPopover;
    readonly lastShareLink: RecordedShareLink | null;
    readonly activePlayheadFrame: PlayheadFrame | null;
    readonly pausedSec: number;
    readonly effects: readonly EditorEffect[];
  };
}
```

| Policy Rule | Frozen Deterministic Behavior |
| :--- | :--- |
| **Loop-Wrap Rep Counter** | Start `loopRepCount` at `1`. On `PlayheadTick`, while `transport === "Playing"` and `rehearsal.loopBracket !== null`, increment `loopRepCount` by `1` whenever `prevFrame.timeSec - frame.timeSec > 0.05` (works identically with `rampStepBps === 0`). |
| **Rep Reset vs. Pause** | Reset `loopRepCount = 1` and `activePlayheadFrame = null` on play from `Stopped`, `PlayFromStart`, `StopRequested`, `PlaybackEnded`, `SetLoopBracket`, `ToggleLoopBracket`, `BootSucceeded`, and `load` or `preset` dispatch. Preserve both across `Pause` and `Resume`. |
| **Popover Mutual Exclusion** | `ToggleActivePopover` opens the target popover (setting `timbrePanelOpen: false`) or toggles it closed to `"none"`. In `EditorSession`, opening `TimbrePanel` (`timbrePanelOpen === true`) forces `activePopover: "none"`. `focusScope` always stays `"Canvas"`. |
| **Posture & Score Guards** | `share-sheet` opens in Arrange and Rehearse whenever `score !== null`. `loop-stepper` and `mobile-stage` open only in Rehearse when `score !== null`. `TogglePosture`, `SetPosture`, and `ForkToArrange` reset `activePopover: "none"`. |
| **Load & Preset Reset** | On `DispatchSucceeded` with `origin === "load"` or `"preset"`, reset `rehearsal` via `RehearsalState.createDefault(nextScore, false)`, clear `activePopover`/`lastShareLink`, reset `loopRepCount: 1`, and emit `SyncMixState`, `SyncLoopBracket`, and `SyncTempoTrainer`. |
| **`ShareRehearsalLink` Target** | `focusPartId === undefined` uses current `mixState.focusedPartId`; `focusPartId === null` forces full mix (`focus: "all"`); string `focusPartId` encodes that part via `toRehearsalLinkParams(score, focusPartId)`. |

#### C. Collision-Free Share Slugs & URL Builder (`rehearsalState.ts`)

```ts
// web/src/editor/domain/rehearsalState.ts
export interface PartShareSlugEntry {
  readonly partId: string;
  readonly slug: string;
  readonly label: string;
}

export function resolvePartShareSlugs(score: ScoreDTO): readonly PartShareSlugEntry[];
export function resolvePartShareSlug(score: ScoreDTO, partId: string): string;
export function buildRehearsalShareUrl(baseOriginPath: string, hash: string, mood: StudioMood): string;

// Extended method signature on RehearsalState:
//   public toRehearsalLinkParams(score: ScoreDTO, focusPartIdOverride?: string | null): RehearsalLinkParams;
```

- **`resolvePartShareSlugs(score)`:** Sanitize lowercase ASCII tokens (collapsing non-alphanumerics to `-`). Use `part.role` when unique (`soprano`, `alto`, `tenor`, `bass`, `piano`), else unique `shortName` (`s1..b2`, `vln-1`/`vln-2`), else `partId` with `-2`/`-3` collision suffixing.
- **`toRehearsalLinkParams(score, override?)`:** Preserve current `focusedPartId` when `override` is omitted, emit `"all"` when `null`, or call `encodeFocusedPart(score, override)` so `T2` encodes as `"t2"` (hydrating `data-spotlight-staff="6"`), preserving active `loop` and `rate`.
- **`buildRehearsalShareUrl(base, hash, mood)`:** Normalize `hash` to start with `#s=`, strip any `?query` or `#hash` from `base` (ignoring empty/`"null"` origins), and return `${cleanBase}?theme=${mood}${normalizedHash}` without transient `?preset` or `?audio` parameters.

---

### 5.2 Wave 2 Domain: `web-rehearsal-dock-share-ui`

#### A. Chromatic Rehearsal Dock, Loop Stepper & Mobile Stage Popover (`rehearseDockView.ts`, `editor.css`)

- **Chromatic active voice (`data-active-voice`):** Set `data-active-voice` on `.jiwa-rehearse-dock` to the focused part's `role` in Spotlight or Hard Solo, else `"all"`. Bind `--voice-active` from `--v-soprano`/`--v-alto`/`--v-tenor`/`--v-bass` and `--voice-active-fg` to `#14151A` for Tenor in Indigo/Pop (`#FFFFFF` in Lilac) with `0` Verovio renders.
- **In-place `partSig` reconciliation:** Rebuild voice pills, desktop stage nodes, and mobile stage nodes only when `score.parts` signature (`partId:shortName:role`) changes. Patch `data-active-voice`, `aria-pressed`, `loop-rep-badge`, stepper values, and node positions in place across `60fps` `PlayheadTick` frames with zero `replaceChildren()`.
- **Loop trigger & persistent badge:** `[data-testid="loop-popover-trigger"]` (`.jiwa-mobile-tap`) displays `"Loop: Off"` or `"Loop <start>..<end>"` and toggles `loop-stepper`. Mount `[data-testid="loop-rep-badge"]` directly on the dock (hidden when off; `×1`, `×2`, … when active) so it remains visible during playback even if the popover closes.
- **Touch Loop Range Stepper (`#jiwa-loop-popover`):** Display bare 1-based integers on `loop-start-val` and `loop-end-val` (bootstrapping `1..N` when off) with `.jiwa-popover-tap` buttons (`loop-start-dec/inc`, `loop-end-dec/inc`, `loop-clear-btn`). Clicking any bound immediately dispatches clamped 0-indexed `SetLoopBracket`; disable bound limits only when a loop is active and disable `loop-clear-btn` when off. Local `Escape` dispatches `CloseActivePopover` with `stopPropagation()`.
- **Mobile `390×844` 2D Stage Popover:** Show `[data-testid="mobile-stage-toggle"]` (`.jiwa-mobile-tap`) only at `<= 767px` to toggle `[data-testid="mobile-stage-popover"]`. Mount the popover after the inline desktop `.jiwa-stage-2d` (`ac15` `.first()` safety), scope mobile hide to `.jiwa-rehearse-dock > .jiwa-stage-2d`, and normalize drags against the popover stage rect (`touch-action: none`).
- **Overflow, tap & motion guardrails:** Replace inline tempo styles with wrapping `.jiwa-rehearse-tempo` and wrap `.jiwa-rehearse-pills` (`max-width: 100%`) so SATB and SSAATTBB stay `<= 1px` overflow at `390×844`. Reserve `.jiwa-mobile-tap` strictly for always-visible mobile dock buttons (`>= 44×44px`, `ac17`/`ac27`), use `.jiwa-popover-tap` (`>= 44×44px` on mobile) inside popovers, add `180px` mobile workspace clearance, and disable dock/popover animations under `prefers-reduced-motion: reduce`.

#### B. Modeless Choral Share Sheet & Epic 4 Extension Slot (`shareSheetView.ts`, `chromeHeaderView.ts`)

```ts
// web/src/editor/adapters/shareSheetView.ts
export interface ShareSheetStemExportSlot {
  readonly enabled: boolean;
  readonly busyTarget: string | null;
  readonly statusText: string | null;
  readonly onExportFull: () => void;
  readonly onExportPart: (partId: string, slug: string) => void;
}

export interface ShareSheetCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly stemExportSlot?: () => ShareSheetStemExportSlot | null;
}
```

- **`ChromeHeaderView` trigger (`share-trigger`):** Keep `[data-control-group="share"]` at one button (`"Share"`, `aria-controls="jiwa-share-sheet"`), toggling `{ type: "ToggleActivePopover", popover: "share-sheet" }` with `aria-expanded`/`aria-pressed` synced to `snap.activePopover === "share-sheet"`. Preserve `.jiwa-header <= 40px` and `<= 6` control groups.
- **`ShareSheetView` mount & layout:** Mount `[data-testid="share-sheet"]` (`#jiwa-share-sheet`, `role="region"`) directly inside `.jiwa-app` alongside `TimbrePanelView` (never inside `.jiwa-header`, which clips with `overflow-x: auto` on mobile). Style as a `340px` right-aligned desktop card and full-width (`left: 8px; right: 8px`) mobile card.
- **Link controls & synchronous readout:** Render `share-close-btn`, `share-copy-full` (`focusPartId: null`), per-part `share-copy-part-<slug>` buttons from `resolvePartShareSlugs(score)` (reconciled via `partSig`), and `share-last-link` (`data-url` plus single-line ellipsized text preventing mobile horizontal overflow).
- **Epic 4 audio extension slot:** Render `[data-testid="share-audio-slot"]` hidden when `stemExportSlot` is absent or disabled. Epic 4 enables it to mount `export-stem-full`, `export-stem-part-<slug>`, and `stem-export-status` without refactoring `ShareSheetView`.

#### C. `EditorShell` Coordinator Wiring & `Escape` Handling (`editorShell.ts`)

1. **Mount `ShareSheetView`:** Instantiate `ShareSheetView` in `EditorShell.mount`, append `this.shareSheet.root` inside `.jiwa-app` after `this.timbrePanel.root`, and call `this.shareSheet.render(snap)` in `renderViews`.
2. **Synchronous `EncodeAndCopyRehearsalLink`:**
   - Call `const enc = this.deps.coreInterop.encodeRehearsalLink(eff.params);`
   - If `enc.ok`: compute `baseOriginPath = typeof window !== "undefined" && window.location.origin !== "null" ? `${window.location.origin}${window.location.pathname}` : ""`, format `url = buildRehearsalShareUrl(baseOriginPath, enc.hash, this.studioMood.current())`, dispatch `{ type: "RecordShareLink", url, label: eff.label ?? "Rehearsal link" }` **synchronously**, then invoke `void this.deps.files.copyToClipboard(url).catch(() => false)` and announce polite feedback.
   - If `enc.error.code === "ErrPayloadTooLarge"`: preserve the exact `.jiwa.json` fallback download and polite announcement (`editorShell.test.ts:93`).
3. **Modeless window `Escape` dismissal:** In `EditorShell.handleKeyDown`, when `ev.key === "Escape" && snap.focusScope === "Canvas" && !snap.shortcutModalOpen && snap.activePopover !== "none"`, call `ev.preventDefault()` and `this.dispatch({ type: "CloseActivePopover" })` before invoking `KeyIntentPolicy.resolve`. This dismisses any open popover without stopping playback, without trapping canvas focus, and without editing `keyIntentPolicy.ts`.

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :---: |
| **Goal Oracle Progress** | `>= 9/11` (`81.82%`) | `0` regressions on Checks 1–5, 7–8 | `AC-10` |
| **Domain Purity & LOC** | `editorSession <= 475` LOC | Every domain file `<= 500` LOC, `15` ports | `AC-2` |
| **Mobile `390×844` Fit** | `0px` overflow, `>= 44px` taps | `<= 1px` overflow, `0` hidden `.jiwa-mobile-tap` | `AC-7` |
| **Engraving & 60fps Stability** | `0` Verovio renders on Spotlight | `0` pill/node DOM teardowns per `PlayheadTick` | `AC-5` |
| **Offline Purity** | `0` external requests | Synchronous `share-last-link` even if clipboard fails | `AC-8`, `AC-9` |

### Ordered Verification Sequence (Wave 1 -> Wave 2 -> Final Certification)

1. **Wave 1 Gate (`web-rehearsal-share-domain`, `AC-1`–`AC-4`):**
   - `npm --prefix web run typecheck && npm --prefix web run test` verifying `rehearsalPolicy`, `loopRepCount` wrap/pause/reset rules, `activePopover` <-> `timbrePanelOpen` mutual exclusion, `load`/`preset` rehearsal reset, `resolvePartShareSlugs` (SATB + SSAATTBB + arbitrary duplicates), `toRehearsalLinkParams` (`T2` -> `"t2"`), `buildRehearsalShareUrl`, `domainPurity.test.ts` (`<= 500` LOC), and `valueObjects.test.ts` (`15` interfaces in `ports.ts`).
   - `bizwf ontology check --json` (`status: "ok"`, `0` diagnostics).
2. **Wave 2 Gate (`web-rehearsal-dock-share-ui`, `AC-5`–`AC-9`):**
   - `npm --prefix web run typecheck && npm --prefix web run test` (including updated `chromeViews.test.ts`, `editorShell.test.ts`, and new `RehearseDockView` / `ShareSheetView` tests).
   - Offline Playwright suite across `ac15`, `ac17`, `ac27`, `ac28`, and new `ac29-rehearsal-dock-mobile-stage-share.spec.ts` (desktop chromatic dock + Loop Stepper + `loop-rep-badge >= 2` without ramp; mobile `390×844` SATB & SSAATTBB zero overflow + `>= 44px` taps + 2D Stage Popover drag/Escape; Share Sheet SATB Alto & SSAATTBB `T2` round-trips + clipboard-failure resilience).
3. **Final Epic Certification Gate (Stage 7, `AC-10`):**
   - `go test -race -count=1 ./...`, `bizwf ontology check --json`, and `./scripts/goal-rehearsal-ux-oracle.sh` passing at least `9/11` checks (`81.82%`), including `check:e2e-playful-rehearsal-beat-click-and-8voice` and `check:e2e-mobile-390-stage-and-share-sheet`, with zero diffs outside Allowed Paths.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `rehearsal-dock-mobile-stage-and-share-sheet` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm or Go dependencies; vanilla TypeScript adapters and CSS variables only |
| **Config & Backing Services (III, IV)** | Zero servers, secrets, or network calls; clipboard and URL APIs isolated behind `BrowserFilePort` and `EditorShell` |
| **Stateless Pure Core (VI)** | `RehearsalPolicy`, `resolvePartShareSlugs`, `toRehearsalLinkParams`, and `buildRehearsalShareUrl` are pure deterministic functions |
| **Build/Runtime Parity (V, X)** | Unchanged `?v=<sha256>` WASM cache-busting; offline headless Playwright exercises the exact production Vite bundle |
| **Observability & Agentic Contracts (XI, 12-Factor)** | Frozen `data-testid` hooks, `data-active-voice`, `data-url`, synchronous link readout, and `window.__jiwaMetrics` Spotlight counter |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Completely untouched in Epic 3; zero Go code, AST, or rational-beat modifications |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutations; all rehearsal, popover, and share flows dispatch typed Actions via `EditorSession` |
| **1.3 Delegated Engraving & Asset Hashing** | **PASS** | Zero custom engraving or *notasi angka* footprint; `?v=<sha256>` WASM hashing untouched; `0` Verovio renders on Spotlight |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/rehearsal-dock-mobile-stage-and-share-sheet/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Go test zero-regression, TS typecheck, Vitest purity/unit suites, real Demo & preset Playwright E2E, and `>= 9/11` goal oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **two ordered waves**:

1. **Wave 1 — `domains/web-rehearsal-share-domain/` (`web/src/editor/domain/{actions,effects,editorSession,rehearsalState,rehearsalPolicy}.ts`, `web/src/editor/domain/__tests__/**`):**
   - Extract `RehearsalPolicy` into `web/src/editor/domain/rehearsalPolicy.ts` (zero browser tokens even in comments) so `editorSession.ts` drops below `480/500` LOC while `ports.ts` stays untouched at `15` interfaces.
   - Add `ActiveEditorPopover`, `RecordedShareLink`, `loopRepCount`, `activePopover`, `lastShareLink`, `ToggleActivePopover`, `CloseActivePopover`, `RecordShareLink`, and backward-compatible optional fields on `ShareRehearsalLink` and `EncodeAndCopyRehearsalLink`.
   - Implement `PlayheadFrame.timeSec` wrap detection (`prevTimeSec - frame.timeSec > 0.05` while `Playing` with active loop), pause/resume preservation, stop/loop/load resets, bidirectional `activePopover` <-> `timbrePanelOpen` mutual exclusion, and `load`/`preset` rehearsal reset + playback sync effects.
   - Add `resolvePartShareSlugs`, `resolvePartShareSlug`, `buildRehearsalShareUrl`, and `focusPartIdOverride` support on `RehearsalState.toRehearsalLinkParams`.
   - Certify `npm --prefix web run typecheck`, `npm --prefix web run test`, and `bizwf ontology check --json`.
2. **Wave 2 — `domains/web-rehearsal-dock-share-ui/` (`web/src/editor/adapters/{rehearseDockView,shareSheetView,chromeHeaderView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/{__tests__,adapters/__tests__}/**`, `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` — begins after Wave 1 merges onto `main`):**
   - Upgrade `RehearseDockView` with `data-active-voice`, WCAG-safe tenor foreground colors, reduced-motion spring pills, `partSig` in-place reconciliation, touch Loop Range Stepper (`1..N` bootstrap, `.jiwa-popover-tap`), persistent dock `loop-rep-badge`, and Mobile `390×844` 2D Stage Popover (`mobile-stage-toggle` -> `mobile-stage-popover` mounted after inline desktop `.jiwa-stage-2d`).
   - Build modeless `ShareSheetView` mounted in `.jiwa-app` (`share-copy-full`, `share-copy-part-<slug>`, synchronous `share-last-link` with ellipsized text, and hidden `ShareSheetStemExportSlot` for Epic 4) and wire `ChromeHeaderView`'s `share-trigger` toggle while preserving `<= 40px` height and `<= 6` control groups.
   - Wire `EditorShell` for synchronous `RecordShareLink` before async clipboard copy, `.jiwa.json` too-large fallback, and modeless window `Escape` dismissal.
   - Update `editor.css` (`<= 1px` overflow at `390×844`, scoped `.jiwa-rehearse-dock > .jiwa-stage-2d`, `.jiwa-popover-tap` `>= 44×44px`), add unit tests plus `ac29-rehearsal-dock-mobile-stage-share.spec.ts`, and certify zero regressions on `ac15`, `ac17`, `ac27`, `ac28` plus `>= 9/11` `./scripts/goal-rehearsal-ux-oracle.sh`.

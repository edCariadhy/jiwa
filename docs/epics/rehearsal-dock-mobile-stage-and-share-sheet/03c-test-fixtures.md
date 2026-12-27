# 03c. Independent Test Plan & Fixtures — `rehearsal-dock-mobile-stage-and-share-sheet`

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 3)  
> **Stage:** 3B — QA Agent (Independent Black-Box Test Plan & Fixtures)  
> **Upstream Gate Verified:** `01-destination-document.md` (`approved_by: goal-charter:free-choral-wedge`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`)  
> **Black-Box Isolation:** Authored strictly from `02b-epic-prd.md` and `AGENTS.md`. Zero reads of `internal/adapters/*`, `(^|/)src/*`, or SWE implementation code. (`04a-trd-i-c4.md` was still `draft` and no `domains/*/05a-trd-ii.md` existed at authoring time.)

---

## 1. Test Scope, Traceability & Verification Matrix

| AC | User Story | Owning Domain | Fixture / Test Layer | Primary Verification Oracle Command |
| :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `web-rehearsal-share-domain` | Pure unit (`EditorSession` / `RehearsalPolicy` loop rep tracking) | `npm --prefix web run test -- --run` *(target: `rehearsalPolicy.test.ts` / `editorSession.test.ts`)* |
| **AC-2** | US-2 | `web-rehearsal-share-domain` | Static purity, LOC ratchet, `ports.ts` interface ratchet, load/preset reset | `npm --prefix web run test -- --run` *(target: `domainPurity.test.ts`, `valueObjects.test.ts`)* |
| **AC-3** | US-2 | `web-rehearsal-share-domain` | Pure unit (`activePopover` mutual exclusion, posture rules, modeless focus) | `npm --prefix web run test -- --run` *(target: `rehearsalPolicy.test.ts`)* |
| **AC-4** | US-3 | `web-rehearsal-share-domain` | Pure unit (`resolvePartShareSlugs`, `toRehearsalLinkParams`, `buildRehearsalShareUrl`) | `npm --prefix web run test -- --run` *(target: `rehearsalState.test.ts`)* |
| **AC-5** | US-4 | `web-rehearsal-dock-share-ui` | Adapter unit + CSS/WCAG contrast + offline Playwright (`1440×900`) | `npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` |
| **AC-6** | US-4 | `web-rehearsal-dock-share-ui` | Adapter unit + offline Playwright (`loop-popover`, `loop-rep-badge`) | `npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` |
| **AC-7** | US-5 | `web-rehearsal-dock-share-ui` | Offline Playwright mobile (`390×844` SATB & SSAATTBB) + desktop `ac15` | `npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts web/e2e/ac15*.spec.ts web/e2e/ac17*.spec.ts` |
| **AC-8** | US-6 | `web-rehearsal-dock-share-ui` | Adapter unit (`ShareSheetView` + Epic 4 slot) + offline Playwright round-trip | `npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts web/e2e/ac17*.spec.ts web/e2e/ac27*.spec.ts` |
| **AC-9** | Gate | Both | Full Go + TS typecheck + Vitest + E2E regression (`ac15`, `ac16`, `ac17`, `ac27`, `ac28`, `ac29`) | `go test -race -count=1 ./... && npm --prefix web run typecheck && npm --prefix web run test -- --run && npx --prefix web playwright test web/e2e/ac15*.spec.ts web/e2e/ac16*.spec.ts web/e2e/ac17*.spec.ts web/e2e/ac27*.spec.ts web/e2e/ac28*.spec.ts web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` |
| **AC-10** | Gate | Both | Rehearsal UX goal oracle (`>= 9/11`) + protected-path `git diff` audit | `./scripts/goal-rehearsal-ux-oracle.sh` |

> **Note for SEiT:** Exact filenames for newly created unit tests under `web/src/editor/domain/__tests__/` and `web/src/editor/adapters/__tests__/` should be matched by glob or via `npm --prefix web run test -- --run`. All assertions below are black-box contracts derived solely from `02b-epic-prd.md`.

---

## 2. Per-AC Deterministic Fixtures & Mutant-Killing Cases

### AC-1 — Loop Wrap Rep Tracking (`loopRepCount` on `PlayheadFrame.timeSec`)

**Preconditions**
- Score has `8` measures at `96 BPM` (`2.5s` per 4/4 bar).
- Loop bracket `[0, 0]` (measure 1 only, `loopBracket !== null`) or `null` (loop off).
- Tempo ramp disabled (`rampStepBps === 0`) unless explicitly testing ramp compatibility.

**Deterministic Event Sequence → Expected `EditorSnapshot.loopRepCount`**

| Step | Event / Action Dispatched | Transport | `loopBracket` | `frame.timeSec` | Expected `loopRepCount` | Expected `activePlayheadFrame` |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| 0 | Initial state / after `load` or `preset` | `Stopped` | `null` | — | `1` | `null` |
| 1 | `SetLoopBracket({ startBar: 0, endBar: 0 })` | `Stopped` | `[0, 0]` | — | `1` | `null` |
| 2 | Play from `Stopped` | `Playing` | `[0, 0]` | — | `1` | `null` |
| 3 | `PlayheadTick` | `Playing` | `[0, 0]` | `0.40` | `1` | `timeSec: 0.40` |
| 4 | `PlayheadTick` | `Playing` | `[0, 0]` | `2.45` | `1` | `timeSec: 2.45` |
| 5 | `PlayheadTick` *(jitter < 50ms)* | `Playing` | `[0, 0]` | `2.41` | `1` | `timeSec: 2.41` |
| 6 | `PlayheadTick` *(wrap > 50ms)* | `Playing` | `[0, 0]` | `0.05` | **`2`** | `timeSec: 0.05` |
| 7 | `PlayheadTick` *(second wrap)* | `Playing` | `[0, 0]` | `2.48` → `0.02` | **`3`** | `timeSec: 0.02` |
| 8 | Pause | `Paused` | `[0, 0]` | — | **`3`** *(preserved)* | `timeSec: 0.02` *(preserved)* |
| 9 | Resume (`Playing`) | `Playing` | `[0, 0]` | — | **`3`** *(preserved)* | `timeSec: 0.02` *(preserved)* |
| 10 | `PlayheadTick` *(normal forward after resume)* | `Playing` | `[0, 0]` | `0.12` | **`3`** *(no false bump)* | `timeSec: 0.12` |
| 11 | `ToggleLoopBracket` *(off)* | `Playing` | `null` | — | `1` | `null` |
| 12 | `PlayheadTick` *(jump back while loop off)* | `Playing` | `null` | `2.00` → `0.10` | `1` *(no bump)* | `timeSec: 0.10` |
| 13 | `SetLoopBracket([0, 1])` while playing | `Playing` | `[0, 1]` | — | `1` | `null` |
| 14 | `PlayFromStart` *(after rep reached `3`)* | `Playing` | `[0, 1]` | — | `1` | `null` |
| 15 | `StopRequested` *(after rep reached `3`)* | `Stopped` | `[0, 1]` | — | `1` | `null` |
| 16 | `PlaybackEnded` *(after rep reached `3`)* | `Stopped` | `[0, 1]` | — | `1` | `null` |
| 17 | Score `load` or `preset` *(after rep reached `3`)* | `Stopped` | `null` | — | `1` | `null` |

**Boundary & Mutant-Killing Cases**
- **M1.1 (Exact 50ms boundary mutant):** `prevTimeSec = 1.05`, `frame.timeSec = 1.00` (`diff === 0.05`, NOT strictly `> 0.05`). Must NOT increment `loopRepCount`. Kills `>= 0.05` mutant.
- **M1.2 (Just above 50ms boundary):** `prevTimeSec = 1.051`, `frame.timeSec = 1.00` (`diff = 0.051 > 0.05`). MUST increment `loopRepCount` by `1`.
- **M1.3 (Ramp-off silence mutant):** With `rampStepBps === 0` (no tempo ramp callback fired), wraps detected solely from `PlayheadTick.frame.timeSec` MUST still increment `loopRepCount` to `2`, `3`, ….
- **M1.4 (Wrong field name mutant):** Payloads supplying `frame.timeSec` (and NOT `songTimeSec`) must drive wrap detection.
- **M1.5 (Pause/Resume reset mutant):** Pausing at `loopRepCount === 3` and resuming must keep `loopRepCount === 3` and `activePlayheadFrame.timeSec === 0.02`; resetting to `1` on resume or clearing `activePlayheadFrame` kills the test.
- **M1.6 (Non-Playing wrap mutant):** Receiving backward `frame.timeSec` while `transport !== "Playing"` (e.g. `Paused` or `Stopped`) must NOT increment `loopRepCount`.

**Verification Oracle Command:**
```bash
npm --prefix web run typecheck && npm --prefix web run test -- --run
```

---

### AC-2 — Domain Purity, LOC Cap, `ports.ts` Lock & Load/Preset Reset

**Deterministic Checks & Input Fixture**

| Check | Target | Expected Output |
| :--- | :--- | :--- |
| Domain file line cap | Every `web/src/editor/domain/*.ts` | `lines <= 500` |
| `editorSession.ts` shrinkage | `web/src/editor/domain/editorSession.ts` | `lines <= 480` (PRD target `465–475`, reduced via `rehearsalPolicy.ts`) |
| `rehearsalPolicy.ts` existence | `web/src/editor/domain/rehearsalPolicy.ts` | Exists, pure TypeScript, zero browser tokens (including comments) |
| `ports.ts` lock | `web/src/editor/domain/ports.ts` | Strictly `15` exported interfaces, `<= 4` methods each, zero git diff |
| Forbidden browser tokens | All `web/src/editor/domain/*.ts` (raw source incl. comments) | Zero occurrences of forbidden DOM/window/navigator/document tokens |
| Load/preset rehearsal reset | Dispatch `load` or `preset` on session with custom stage drag + `loopBracket: [1, 3]` + `loopRepCount: 4` | `rehearsal` reset to `RehearsalState.createDefault(newScore, false)` (`loopBracket === null`, `loopRepCount === 1`, non-center arc stage positions), playback sync effect emitted |

**Boundary & Mutant-Killing Cases**
- **M2.1 (Comment token leak mutant):** Adding a forbidden browser identifier (e.g. `window.location`, `navigator.clipboard`, `document`) inside a comment in `rehearsalPolicy.ts` or `rehearsalState.ts` must fail `domainPurity.test.ts`.
- **M2.2 (Stale rehearsal state on load mutant):** Start with a 4-part score with `p_2` dragged to `(0.9, 0.9)` and `loopBracket = [0, 2]`. Load an 8-part SSAATTBB preset. All 8 stage positions must be populated from `RehearsalState.createDefault(score, false)` (NOT missing/undefined causing stacked center bubbles), `loopBracket === null`, and playback sync effects emitted.
- **M2.3 (`ports.ts` drift mutant):** Any edit adding a 16th interface or 5th method to `ports.ts` fails `valueObjects.test.ts` and `git diff -- web/src/editor/domain/ports.ts`.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- --run && git diff --exit-code -- web/src/editor/domain/ports.ts && wc -l web/src/editor/domain/*.ts
```

---

### AC-3 — Modeless `activePopover` Mutual Exclusion & Posture Rules

**Deterministic Transition Table (`ActiveEditorPopover = "none" | "loop-stepper" | "mobile-stage" | "share-sheet"`)**

| Initial State `(posture, activePopover, timbrePanelOpen, scoreLoaded)` | Dispatched Action | Expected `(activePopover, timbrePanelOpen, focusScope)` |
| :--- | :--- | :--- |
| `(Arrange, "none", false, true)` | `ToggleActivePopover("share-sheet")` | `("share-sheet", false, "Canvas")` |
| `(Arrange, "share-sheet", false, true)` | `ToggleActivePopover("share-sheet")` | `("none", false, "Canvas")` |
| `(Arrange, "none", true, true)` | `ToggleActivePopover("share-sheet")` | `("share-sheet", false, "Canvas")` *(closes timbre)* |
| `(Arrange, "none", false, true)` | `ToggleActivePopover("loop-stepper")` | `("none", false, "Canvas")` *(rejected in Arrange)* |
| `(Arrange, "none", false, true)` | `ToggleActivePopover("mobile-stage")` | `("none", false, "Canvas")` *(rejected in Arrange)* |
| `(Arrange, "none", false, false)` | `ToggleActivePopover("share-sheet")` | `("none", false, "Canvas")` *(rejected when no score)* |
| `(Rehearse, "none", false, true)` | `ToggleActivePopover("loop-stepper")` | `("loop-stepper", false, "Canvas")` |
| `(Rehearse, "loop-stepper", false, true)` | `ToggleActivePopover("mobile-stage")` | `("mobile-stage", false, "Canvas")` *(closes loop-stepper)* |
| `(Rehearse, "mobile-stage", false, true)` | `ToggleActivePopover("share-sheet")` | `("share-sheet", false, "Canvas")` *(closes mobile-stage)* |
| `(Rehearse, "share-sheet", false, true)` | Open `timbrePanelOpen` | `("none", true, "Canvas")` *(closes activePopover)* |
| `(Rehearse, "share-sheet", false, true)` | Switch posture → `Arrange` | `("none", false, "Canvas")` *(posture reset)* |
| `(Arrange, "share-sheet", false, true)` | Switch posture → `Rehearse` | `("none", false, "Canvas")` *(posture reset)* |
| `(Rehearse, "loop-stepper", false, true)` | `ShareRehearsalLink({ focusPartId: "p_2" })` | Still executes encode-and-copy effect (backward compatible) |

**Boundary & Mutant-Killing Cases**
- **M3.1 (Focus trap mutant):** Opening any popover must leave `focusScope === "Canvas"` (never `"Modal"` or `"Popover"`). Prevents breaking `ac17` (`share-trigger` click → focus `.jiwa-sheet` → press `\`).
- **M3.2 (Stacked popover mutant):** Opening `"mobile-stage"` while `"loop-stepper"` is open must yield `"mobile-stage"` only (never both open).
- **M3.3 (Arrange share block mutant):** Blocking `"share-sheet"` in Arrange mode breaks Oracle Check 10 and must be killed.
- **M3.4 (Legacy action break mutant):** Removing or ignoring `{ type: "ShareRehearsalLink"; focusPartId?: string | null; label?: string }` breaks `editorShell.test.ts` fallback-download tests.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- --run
```

---

### AC-4 — Collision-Free Share Slugs & Theme-Preserving URL Builder

**Fixture 4A — SATB Roster (Unique Roles)**
```json
[
  { "id": "p_1", "shortName": "S", "role": "soprano" },
  { "id": "p_2", "shortName": "A", "role": "alto" },
  { "id": "p_3", "shortName": "T", "role": "tenor" },
  { "id": "p_4", "shortName": "B", "role": "bass" }
]
```
Expected `resolvePartShareSlugs`: `{ p_1: "soprano", p_2: "alto", p_3: "tenor", p_4: "bass" }`.

**Fixture 4B — SSAATTBB Divisi Roster (Shared Roles, Unique ShortNames)**
```json
[
  { "id": "p_1", "shortName": "S1", "role": "soprano" },
  { "id": "p_2", "shortName": "S2", "role": "soprano" },
  { "id": "p_3", "shortName": "A1", "role": "alto" },
  { "id": "p_4", "shortName": "A2", "role": "alto" },
  { "id": "p_5", "shortName": "T1", "role": "tenor" },
  { "id": "p_6", "shortName": "T2", "role": "tenor" },
  { "id": "p_7", "shortName": "B1", "role": "bass" },
  { "id": "p_8", "shortName": "B2", "role": "bass" }
]
```
Expected `resolvePartShareSlugs`: `{ p_1: "s1", p_2: "s2", p_3: "a1", p_4: "a2", p_5: "t1", p_6: "t2", p_7: "b1", p_8: "b2" }`.

**Fixture 4C — String Quartet Roster (Shared Role with Spaces/Punctuation)**
```json
[
  { "id": "p_1", "shortName": "Vln 1", "role": "violin" },
  { "id": "p_2", "shortName": "Vln 2", "role": "violin" }
]
```
Expected `resolvePartShareSlugs`: `{ p_1: "vln-1", p_2: "vln-2" }`.

**Fixture 4D — Arbitrary Duplicate Roles & Duplicate ShortNames**
```json
[
  { "id": "p_1", "shortName": "Voice", "role": "soprano" },
  { "id": "p_2", "shortName": "Voice", "role": "soprano" },
  { "id": "p_3", "shortName": "Voice", "role": "soprano" }
]
```
Expected `resolvePartShareSlugs`: 3 strictly distinct, URL-safe lowercase slugs (`new Set(Object.values(slugs)).size === 3`), falling back to sanitized `partId` and/or indexed suffix.

**Expected Outputs (`toRehearsalLinkParams` & `buildRehearsalShareUrl`)**

| Function Call | Expected Output |
| :--- | :--- |
| `toRehearsalLinkParams(satb, null)` | `focus === "all"` |
| `toRehearsalLinkParams(satb, "p_2")` | Alto focus token (e.g., `"a"` / `"alto"` — round-trips to `p_2`) |
| `toRehearsalLinkParams(ssaattbb, "p_6")` | `focus === "t2"` (**never** `"t"` or `"t1"`) |
| `buildRehearsalShareUrl("http://127.0.0.1:4173/?preset=abide&audio=synth", "#s=abc", "indigo")` | `"http://127.0.0.1:4173/?theme=indigo#s=abc"` |
| `buildRehearsalShareUrl("http://127.0.0.1:4173/?foo=bar&preset=satb", "#s=xyz", "pop")` | Strips `preset` and `audio`, attaches `?theme=pop` immediately before `#s=xyz` |
| `buildRehearsalShareUrl("http://127.0.0.1:4173/", "#s=xyz", "lilac")` | `"http://127.0.0.1:4173/?theme=lilac#s=xyz"` |

**Boundary & Mutant-Killing Cases**
- **M4.1 (Divisi collision mutant):** `toRehearsalLinkParams(ssaattbb, "p_6")` emitting `"t"` or `"t1"` collides with `T1` (`p_5`) and must be killed.
- **M4.2 (Duplicate `data-testid` slug mutant):** Passing Fixture 4D must yield 3 unique slugs; any duplicate value breaks `share-copy-part-<slug>` uniqueness.
- **M4.3 (Transient param leak mutant):** Output URL of `buildRehearsalShareUrl` must NOT contain `preset=` or `audio=`.
- **M4.4 (Hash-before-query mutant):** `?theme=<mood>` must appear strictly **before** `#s=...`, never appended after `#s=...`.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- --run
```

---

### AC-5 — Chromatic Dock, WCAG Contrast & Zero-Teardown Reconciliation

**Deterministic State → DOM Contract (`RehearseDockView`)**

| User Action / Rehearsal Mode | `.jiwa-rehearse-dock[data-active-voice]` | `verovioRendersOnSpotlight` | Contrast / Theme Rule |
| :--- | :---: | :---: | :--- |
| Enter Rehearse (Full Mix) | `"all"` | `0` | Default theme surface |
| Press `1` (Spotlight Soprano) | `"soprano"` | `0` | `--voice-active` bound to `--v-soprano` |
| Press `2` (Spotlight Alto) | `"alto"` | `0` | `--voice-active` bound to `--v-alto` |
| Press `3` or `6` (Spotlight T / T2) | `"tenor"` | `0` | `--voice-active-fg: #14151A` in Indigo & Pop; `#FFFFFF` in Lilac (`#9B6BDB`) |
| Press `Shift+4` (Hard Solo Bass) | `"bass"` | `0` | `--voice-active` bound to `--v-bass` |
| Missing-One mode (single part muted) | `"all"` | `0` | Missing-One stays neutral |
| Press `0` (Return to Full Mix) | `"all"` | `0` | Zero re-engraving |

**In-Place Reconciliation Fixture (60fps `PlayheadTick`)**
1. Capture DOM element references `const pillBefore = document.querySelector(".jiwa-voice-pill")` and `const stageNodeBefore = document.querySelector(".jiwa-stage-node")`.
2. Dispatch `30` consecutive `PlayheadTick` frames with the same score part signature (`partSig`).
3. Assert `document.querySelector(".jiwa-voice-pill") === pillBefore` and `document.querySelector(".jiwa-stage-node") === stageNodeBefore` (zero `replaceChildren()` teardown).
4. Load a different score (changing `partSig` from SATB to SSAATTBB) and assert pill count updates cleanly from `4` voices to `8` voices.

**Boundary & Mutant-Killing Cases**
- **M5.1 (Full teardown mutant):** Replacing dock children on every `PlayheadTick` breaks `===` DOM node identity and kills clicks/drags mid-playback.
- **M5.2 (Missing-One tint mutant):** Showing `"alto"` on `data-active-voice` when Alto is muted in Missing-One mode violates the spec (must be `"all"`).
- **M5.3 (White-on-yellow tenor contrast mutant):** Tenor pill active foreground in Indigo or Pop must be dark (`#14151A` / `rgb(20, 21, 26)`), NOT `#FFFFFF`.
- **M5.4 (Reduced-motion leak mutant):** Under `prefers-reduced-motion: reduce`, dock/pill/popover/share-sheet transition/animation durations must resolve to `0s` / `none`.

**Verification Oracle Command:**
```bash
npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts
```

---

### AC-6 — Touch Loop Range Stepper & Visible `loop-rep-badge`

**Deterministic Interaction Sequence (8-Bar Score, `96 BPM` = `2.5s/bar`, Ramp Off)**

| Step | Action | Expected DOM State |
| :---: | :--- | :--- |
| 1 | Enter Rehearse mode (`loopBracket === null`) | `[data-testid="loop-popover-trigger"]` text contains `"Loop: Off"`; `[data-testid="loop-rep-badge"]` is hidden |
| 2 | Click `loop-popover-trigger` | `[data-testid="loop-popover"]` visible; `loop-start-val === "1"`, `loop-end-val === "8"`; `loop-clear-btn` is **disabled**; `loop-end-dec` is **enabled** |
| 3 | Click `loop-end-dec` (7 times, or to reach `1`) | Clamped at `loop-start-val === "1"`, `loop-end-val === "1"`; `.jiwa-loop-bracket` visible; `loop-popover-trigger` shows `"Loop 1..1"`; `loop-rep-badge` visible with text `"×1"`; `loop-clear-btn` **enabled** |
| 4 | Press `Escape` while focus is inside `loop-popover` | `loop-popover` hidden; `loop-rep-badge` remains visible; playback NOT stopped |
| 5 | Press `Space` to play bar 1 with tempo ramp OFF (`~3.0s` wait) | `loop-rep-badge` increments to `"×2"` (parsed integer `>= 2`) |
| 6 | Click `loop-popover-trigger`, then click `loop-clear-btn` | `loopBracket === null`; `.jiwa-loop-bracket` hidden; `loop-rep-badge` hidden; `loop-popover-trigger` shows `"Loop: Off"` |

**Boundary & Mutant-Killing Cases**
- **M6.1 (1-bar score lock-out mutant):** On a 1-bar score with `loopBracket === null`, start/end bound buttons MUST remain enabled so the user can activate a `1..1` loop from Off.
- **M6.2 (Crossed bounds mutant):** On `Loop 3..3`, clicking `loop-start-inc` or `loop-end-dec` must clamp strictly to `1 <= start <= end <= N` (never `4..3` or `3..2`).
- **M6.3 (Badge hidden when popover closed mutant):** `loop-rep-badge` MUST be mounted directly on `.jiwa-rehearse-dock`, not inside `loop-popover`, so it stays visible during playback after closing the stepper.
- **M6.4 (Formatted integer mutant):** `loop-start-val` and `loop-end-val` must be bare integers (`"1"`, `"8"`), not `"Bar 1"` or `"1 / 8"`.
- **M6.5 (Escape stops playback mutant):** Pressing `Escape` inside `loop-popover` must close the popover without dispatching `StopRequested`.

**Verification Oracle Command:**
```bash
npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts
```

---

### AC-7 — Mobile `390×844` Zero-Overflow, `>= 44px` Taps & 2D Stage Popover

**Viewport Matrix**

| Viewport | Score | Required Assertions |
| :--- | :--- | :--- |
| `390×844` | SATB (4 parts), Rehearse | `document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1`; `.jiwa-rehearse-dock` has no horizontal overflow (`scrollWidth - clientWidth <= 1`) |
| `390×844` | SSAATTBB (8 parts), Rehearse | `scrollWidth - clientWidth <= 1`; voice pills wrap cleanly within `max-width: 100%` |
| `390×844` | SATB & SSAATTBB, Rehearse | **Every** node matching `.jiwa-rehearse-dock .jiwa-mobile-tap` (NO `:visible` filter!) is visible AND has `box.width >= 44 && box.height >= 44` |
| `390×844` | SATB, Rehearse | `[data-testid="mobile-stage-toggle"]` is visible; clicking opens `[data-testid="mobile-stage-popover"]` with `>= 4` `.jiwa-stage-node` bubbles (`touch-action: none`) |
| `390×844` | SATB, Stage Popover drag | Dragging a `.jiwa-stage-node` updates its position normalized to the popover canvas rect without closing the popover or scrolling the page |
| `390×844` | SATB, Stage Popover Escape | Pressing `Escape` closes `mobile-stage-popover` cleanly |
| `1440×900` | SATB, Rehearse (`ac15`) | `[data-testid="mobile-stage-toggle"]` is hidden; inline `.jiwa-rehearse-dock > .jiwa-stage-2d` is visible and comes **before** `[data-testid="mobile-stage-popover"]` in DOM order |

**Boundary & Mutant-Killing Cases**
- **M7.1 (Hidden `.jiwa-mobile-tap` mutant — `ac17` killer):** Putting `.jiwa-mobile-tap` on any button inside collapsible `loop-popover` or `mobile-stage-popover` fails `ac17`'s non-`:visible` selector check. Popover buttons must use `.jiwa-popover-tap` instead.
- **M7.2 (Global `.jiwa-stage-2d` hide mutant):** Using `.jiwa-stage-2d { display: none; }` on mobile instead of `.jiwa-rehearse-dock > .jiwa-stage-2d { display: none; }` hides the stage inside the mobile popover too.
- **M7.3 (Reversed DOM order mutant — `ac15` killer):** Mounting `[data-testid="mobile-stage-popover"]` before the inline desktop `.jiwa-stage-2d` causes desktop `.first()` / `querySelector(".jiwa-stage-2d")` to hit the hidden mobile popover.
- **M7.4 (Popover clip mutant):** Adding `overflow: hidden` to `.jiwa-rehearse-dock` clips popovers anchored at `bottom: calc(100% + 8px)`.

**Verification Oracle Command:**
```bash
npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts web/e2e/ac15*.spec.ts web/e2e/ac17*.spec.ts
```

---

### AC-8 — Choral Share Sheet, Divisi `#s=` Round-Trip & Epic 4 Extension Slot

**Deterministic Header & Sheet Contract**

| Selector / Check | Expected State |
| :--- | :--- |
| `[data-control-group="share"] button` | Count === `1`; `data-testid="share-trigger"`; text === `"Share"`; zero `"Share #s="` copy anywhere |
| `.jiwa-header` height & groups | Height `<= 40px`; `<= 6` control groups |
| `share-trigger` `aria-expanded` | `"false"` when closed; `"true"` when `activePopover === "share-sheet"` |
| `[data-testid="share-sheet"]` parent | Direct sibling inside `.jiwa-app` (NOT descendant of `.jiwa-header`) |
| `share-sheet` open in Arrange | Works with score loaded (Oracle Check 10) |
| `share-sheet` open in Rehearse | Works with score loaded; closes `loop-stepper` / `mobile-stage` |
| `share-sheet` mobile `390×844` | Fixed within viewport (`left >= 0`, `right <= 390`, ellipsized `share-last-link`, zero horizontal overflow) |
| `share-copy-full` click | Synchronously populates `[data-testid="share-last-link"]` `data-url` with `?theme=<mood>` and `#s=...` containing `focus=all` |
| `share-copy-part-alto` (SATB) | Synchronously sets `data-url` focusing Alto; opening URL hydrates Rehearse mode on Alto |
| `share-copy-part-t2` (SSAATTBB) | Synchronously sets `data-url` with `t2` focus; opening URL hydrates Rehearse mode with `data-spotlight-staff="6"` |
| `share-close-btn` / `Escape` | Closes `share-sheet` cleanly without trapping canvas focus |
| `[data-testid="share-audio-slot"]` | Present and hidden by default (`enabled: false`); accepts optional `ShareSheetStemExportSlot` (`enabled`, `busyTarget`, `statusText`, `onExportFull`, `onExportPart`) |

**Boundary & Mutant-Killing Cases**
- **M8.1 (Clipboard failure silence mutant):** Stubbing `navigator.clipboard.writeText = () => Promise.reject(new Error("denied"))` must NOT prevent `[data-testid="share-last-link"]` from synchronously updating `data-url` and text, and must produce zero console/page errors.
- **M8.2 (Header clipping mutant):** Mounting `share-sheet` inside `.jiwa-header` clips it under `overflow-x: auto` on `390px` mobile.
- **M8.3 (T2/T1 collision on round-trip mutant):** Navigating to the copied SSAATTBB `T2` share URL must produce `data-spotlight-staff="6"` (never staff `5` / `T1` or `"all"`).
- **M8.4 (Epic 4 slot visible by default mutant):** Without Epic 4 passing `enabled: true`, `[data-testid="share-audio-slot"]` must stay hidden and expose zero broken/stub export buttons.

**Verification Oracle Command:**
```bash
npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts web/e2e/ac17*.spec.ts web/e2e/ac27*.spec.ts
```

---

### AC-9 — Zero-Regression Verification & New `ac29` Spec

**Required Offline Verification Commands (zero console errors, page errors, HTTP errors, or external requests)**
```bash
go test -race -count=1 ./...
npm --prefix web run typecheck
npm --prefix web run test -- --run
npx --prefix web playwright test \
  web/e2e/ac15*.spec.ts \
  web/e2e/ac16*.spec.ts \
  web/e2e/ac17*.spec.ts \
  web/e2e/ac27*.spec.ts \
  web/e2e/ac28*.spec.ts \
  web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts
```

**Mutant-Killing Check**
- **M9.1 (Modified sibling spec mutant):** None of `ac15`, `ac16`, `ac17`, `ac27`, `ac28`, or `editorShell.test.ts` may be weakened or skipped to make the suite pass.

---

### AC-10 — Goal Oracle & Protected-Path Proof Gate

**Required Oracle Command**
```bash
./scripts/goal-rehearsal-ux-oracle.sh
```

**Expected Oracle Threshold**
- Overall score: **`>= 9/11` (`>= 81.82%`)**.
- Newly passing checks:
  - `check:e2e-playful-rehearsal-beat-click-and-8voice` (Check 9)
  - `check:e2e-mobile-390-stage-and-share-sheet` (Check 10)
- Zero regressions on previously passing Checks 1–5 and 7–8.

**Protected & Forbidden Paths (Must Have Zero Diff)**
```bash
git diff --exit-code -- \
  pkg/core \
  cmd \
  web/src/playback \
  web/src/editor/domain/ports.ts \
  scripts/goal-rehearsal-ux-oracle.sh \
  scripts/goal-verify.sh \
  testdata/corpus \
  docs/ontology.cue \
  .bizwf/goals \
  .github/workflows \
  Makefile \
  go.mod \
  go.sum
```

---

## 3. Frozen Selector & `data-testid` Contract Summary

| Selector / `data-testid` | Layer | Contract |
| :--- | :--- | :--- |
| `.jiwa-rehearse-dock[data-active-voice]` | Dock | `"all"` or focused part `role` |
| `loop-popover-trigger` | Dock | Always-visible `.jiwa-mobile-tap`; `"Loop: Off"` / `"Loop <start>..<end>"` |
| `loop-popover` | Dock child | Non-blocking stepper; Escape closes without stopping audio |
| `loop-start-dec` / `loop-start-inc` | Popover | `.jiwa-popover-tap`; clamped `1..end` |
| `loop-end-dec` / `loop-end-inc` | Popover | `.jiwa-popover-tap`; clamped `start..N` |
| `loop-start-val` / `loop-end-val` | Popover | Bare 1-based integer string |
| `loop-clear-btn` | Popover | Disabled when loop off; clears to `null` |
| `loop-rep-badge` | Dock | Hidden when loop off; `×1`, `×2`, … during wraps |
| `mobile-stage-toggle` | Dock | Visible `<= 767px` (`.jiwa-mobile-tap`) |
| `mobile-stage-popover` | Dock child | After inline desktop `.jiwa-stage-2d`; holds draggable `.jiwa-stage-node` |
| `share-trigger` | Header | Sole button in `share` group; `"Share"`; `aria-expanded` synced |
| `share-sheet` | `.jiwa-app` sibling | Modeless; opens in Arrange & Rehearse |
| `share-close-btn` | Share Sheet | Closes without trapping canvas focus |
| `share-copy-full` | Share Sheet | Full-mix link (`focus=all`) |
| `share-copy-part-<slug>` | Share Sheet | Collision-free per-part link (`alto`, `t2`, …) |
| `share-last-link` | Share Sheet | Synchronous `data-url` + ellipsized text |
| `share-audio-slot` | Share Sheet | Hidden Epic 4 `.wav` stem export slot |

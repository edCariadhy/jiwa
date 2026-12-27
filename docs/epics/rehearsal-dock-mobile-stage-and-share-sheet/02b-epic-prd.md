# 02b. Epic PRD — `rehearsal-dock-mobile-stage-and-share-sheet`

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (Goal `free-choral-wedge`, Vertical Epic 3)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:free-choral-wedge`, human charter approved)  
> **Classification:** `dev_needed: true`, `fe_needed: false` (sidecar workflow flag; complete responsive, mobile, popover, and accessibility specifications are frozen inline below), `state_diagram_needed: false` (popover toggles and loop rep count are lightweight UI state, not a multi-stage lifecycle)  
> **Planned Bounded Domains:** `web-rehearsal-share-domain` (Wave 1) and `web-rehearsal-dock-share-ui` (Wave 2)  
> **Research Council Roster:** Product Manager, Software Architect, Choral Rehearsal UX & Mobile Ergonomics Expert, Editor Domain & Share Contract Architect, Playwright E2E & Regression Guardian

---

## In Three Sentences

Singers rehearsing in the browser lack a touch-friendly bar-loop picker, a practice repetition counter, a mobile choir stage, and per-part share links for divisi voices. This epic upgrades the rehearsal dock with chromatic voice tinting, a bar-range loop stepper with repetition badge, an overflow-free phone stage popover, and a modeless share sheet for every voice part. Everything stays pure and offline in the web layer while leaving existing shortcuts, Go core logic, and the desktop stage untouched.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance the rehearsal UX oracle from `7/11` to at least `9/11` checks |
| **Dock & Loop UX** | Chromatic voice tinting, in-place pill reconciliation, bar stepper, repetition badge |
| **Mobile `390×844`** | Zero horizontal overflow, `>= 44px` tap targets, interactive 2D stage popover |
| **Share Sheet** | Modeless sheet with full-mix and divisi-safe per-part links plus audio slot |
| **Structural Caps** | Shrink session file below `475/500` lines; leave `ports.ts` untouched at `15` |
| **Out of Scope** | Offline WAV stem synthesis, Go core changes, playback engine rewrites |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

After Epics 1 and 2, the goal oracle stands at `7/11` (`63.64%`). Four remaining user-facing gaps block Checks 9 and 10 and prevent Epic 4 from mounting its stem downloads:

1. **Thrashing dock without loop controls:** The rehearsal dock rebuilds every voice pill and stage node on every playback tick, has no active-voice chromatic attribute, cannot pick a custom bar range, and tracks no loop repetitions.
2. **Silent loop wraps when ramp is off:** The playback loop engine only fires rate-change callbacks when tempo ramp is enabled, leaving standard loops without a repetition signal.
3. **Missing mobile choir stage:** Narrow screens (`<= 767px`) hide the 2D choir stage globally, giving phone users no spatial stage control and risking overflow on eight-part divisi scores.
4. **One-shot share button without a sheet:** Clicking Share copies a single link with no per-part spotlight choices, no visible link preview, and no extension slot for Epic 4 audio exports.

### Concrete Worked Example (Phone Rehearsal & Divisi Link Sharing)

1. **Spotlight a voice with zero re-engraving:** Choir director Nadia opens *Abide With Me* on a `1440×900` laptop, enters Rehearse mode (`\`), and presses `2`. The dock tints to Alto pink with zero Verovio re-renders.
2. **Dial in a tight one-bar loop:** Nadia taps the Loop trigger to open the stepper (`1` to `8`) and taps end-decrement down to bar `1`. The score immediately draws the loop bracket and shows repetition badge `×1`.
3. **Practice across wraps:** Nadia presses Space to play measure `1` at `96 BPM` (`2.5s` per bar). When playback wraps back to beat `1`, the badge clicks up to `×2` without tempo ramp turned on.
4. **Adjust voices on a phone:** Tenor singer Rafi opens an eight-part divisi score on a `390×844` phone in Rehearse mode. Every visible dock tap target is at least `44×44px` with zero horizontal scroll, and tapping Stage opens a popover with draggable voice bubbles.
5. **Share an exact divisi part:** Nadia clicks Share in the top bar to open the modeless Share Sheet, taps **T2**, and copies a link carrying `?theme=indigo` and `focus=t2`. When Rafi opens that link, the score loads in read-only Rehearse mode focused on staff `6` (`T2`), never colliding with `T1`.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 3 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director (Nadia)** | Desktop or tablet, offline | Loop tricky bars, track reps, and send exact part links | Loop stepper, rep counter, Share Sheet with per-part links |
| **Divisi Singer (Rafi)** | Mobile phone (`390×844`) | Rehearse an exact part (`T2`, `S2`) with spatial stage control | Overflow-free dock, `44px` targets, mobile 2D stage popover |

### North-Star Measurable Exit Criteria

1. **Green Typecheck, Unit & Go Suites:** Go core tests, TypeScript typecheck, and Vitest pass cleanly, including domain purity, loop rep tracking, share slug resolution, and adapter tests.
2. **Zero-Regression E2E Certification:** Existing desktop and mobile specs (`ac15`, `ac16`, `ac17`, `ac27`, `ac28`) plus new `ac29-rehearsal-dock-mobile-stage-share.spec.ts` pass offline with zero console, page, or HTTP errors.
3. **Oracle Milestone (`>= 9/11`):** The rehearsal UX oracle passes Checks 9 and 10 alongside Checks 1–5 and 7–8, reaching `9/11` (`81.82%`) with zero edits outside allowed paths.

---

## 2. Research Council Decisions (Resolving All 9 Empirical Traps)

Every decision below is grounded in a line-by-line audit of the domain layer, adapters, stylesheets, existing E2E specs, and the frozen oracle script. Zero Go core or playback engine edits are required.

### Decision 1: Domain Purity (`<= 500` LOC), `RehearsalPolicy` & Dormant Load Reset

- **Extract `RehearsalPolicy`:** `editorSession.ts` currently sits at `491/500` lines, enforced by `domainPurity.test.ts`. Extract a pure `web/src/editor/domain/rehearsalPolicy.ts` (mirroring `TimbrePolicy`) owning rehearsal actions, popover mutual exclusion, loop rep tracking, and share link actions. This brings `editorSession.ts` down to roughly `465–475` lines.
- **Zero `ports.ts` changes:** `valueObjects.test.ts` locks `ports.ts` to strictly `15` exported interfaces with at most `4` methods each. Existing interop, playback, and browser file ports already provide every needed method, so `ports.ts` stays untouched.
- **Zero browser tokens in domain comments:** `domainPurity.test.ts` checks raw source including comments for forbidden browser identifiers. Keep all domain modules and comments strictly browser-agnostic.
- **Fix dormant `load`/`preset` rehearsal reset:** `handleDispatchSucceeded` currently omits re-initializing `rehearsal` when loading a score or preset, leaving stage positions empty so bubbles stack at center. Resetting `rehearsal` via `RehearsalState.createDefault(score, false)` and syncing playback on `load`/`preset` ensures clean loop resets and proper arc bubble coordinates on first open.

### Decision 2: `loopRepCount` Wrap Detection on `PlayheadFrame.timeSec`

- **Use `frame.timeSec` (not `songTimeSec`):** The playback contract defines `PlayheadFrame.timeSec`, populated with clamped song time in seconds. Because `sessionLoop.ts` omits rate-change callbacks when tempo ramp is disabled (`rampStepBps === 0`), wrap detection must read `PlayheadTick` frames directly.
- **Wrap threshold and state location:** Store `loopRepCount: number` (1-based, default `1`) on `EditorSnapshot` alongside ephemeral transport state. While `transport === "Playing"` and `loopBracket !== null`, increment `loopRepCount` whenever `prevTimeSec - frame.timeSec > 0.05`. The `50ms` margin rejects clock jitter while catching fast one-bar loops.
- **Reset and pause rules:** Reset `loopRepCount` to `1` (and clear `activePlayheadFrame`) on play from `Stopped`, `PlayFromStart`, `StopRequested`, `PlaybackEnded`, `SetLoopBracket`, `ToggleLoopBracket`, and score `load`/`preset`. Preserve both `loopRepCount` and `activePlayheadFrame` across Pause and Resume so resuming never triggers a false increment.

### Decision 3: Domain-Owned `activePopover` & Modeless `ac17` Safety

- **Single mutually exclusive union:** Add `ActiveEditorPopover = "none" | "loop-stepper" | "mobile-stage" | "share-sheet"` and `lastShareLink` to `EditorSnapshot`, managed by `RehearsalPolicy`. Opening any popover closes the others and closes `timbrePanelOpen`, preventing stacked popovers on `390px` screens.
- **Posture rules:** `share-sheet` opens in both Arrange and Rehearse postures whenever a score is loaded (Oracle Check 10 clicks Share from Arrange). `loop-stepper` and `mobile-stage` open only in Rehearse. Switching posture resets `activePopover` to `"none"`.
- **Modeless focus preserves `ac17`:** Opening any popover keeps `focusScope === "Canvas"` with zero blocking backdrop. In `ac17`, clicking `share-trigger` then focusing `.jiwa-sheet` and pressing `\` works seamlessly with zero test modifications.
- **Backward-compatible `ShareRehearsalLink` action:** Keep `{ type: "ShareRehearsalLink"; focusPartId?: string | null; label?: string }` executing encode-and-copy (so `editorShell.test.ts` fallback-download tests remain green). Wire `share-trigger` clicks to `{ type: "ToggleActivePopover"; popover: "share-sheet" }`.

### Decision 4: Chromatic Dock (`data-active-voice`), Contrast & Zero-Teardown Pills

- **Active voice attribute:** Set `data-active-voice` on `.jiwa-rehearse-dock` to the focused part's role when Spotlight or Hard Solo is active (e.g. `"alto"` on key `2`, `"tenor"` on `T2`), and `"all"` in Full Mix or Missing-One. Keep `verovioRendersOnSpotlight === 0`.
- **WCAG contrast for Tenor amber:** Bind `--voice-active` from `--v-soprano`, `--v-alto`, `--v-tenor`, and `--v-bass`. Because Indigo and Pop tenor yellows lack contrast with white text, pair `--voice-active-fg: #14151A` for tenor in Indigo and Pop, overriding to `#FFFFFF` in Lilac (`#9B6BDB`).
- **In-place `partSig` reconciliation:** `RehearseDockView.render` currently calls `replaceChildren()` on every `60fps` tick, breaking clicks, drags, and spring transitions. Rebuild voice pills and stage nodes only when the score's part signature changes; diff-patch attributes, `aria-pressed`, positions, and badges in place.
- **Reduced-motion spring polish:** Apply a crisp spring scale transition and bounce animation on active `.jiwa-voice-pill` buttons, and disable all dock, stage, popover, and Share Sheet animations inside `@media (prefers-reduced-motion: reduce)`.

### Decision 5: Touch-Friendly Loop Range Stepper & `loop-rep-badge`

- **Trigger and badge in dock:** `[data-testid="loop-popover-trigger"]` displays `"Loop: Off"` or `"Loop <start>..<end>"` and toggles `loop-stepper`. Mount `[data-testid="loop-rep-badge"]` directly on the dock (hidden when `loopBracket === null`, showing `×1`, `×2`, … when active) so it remains visible during playback even if the popover closes.
- **Stepper bootstrapping and clamping:** Inside `[data-testid="loop-popover"]`, display bare 1-based integers on `[data-testid="loop-start-val"]` and `[data-testid="loop-end-val"]` (defaulting to `1` and `N` when `loopBracket === null`). Clicking any start/end increment or decrement immediately dispatches clamped 0-indexed `SetLoopBracket` (`1 <= start <= end <= N`), activating `.jiwa-loop-bracket` and `loop-rep-badge`.
- **Bound-button enablement:** Only disable range-limit buttons once `loopBracket !== null` (and disable `[data-testid="loop-clear-btn"]` when `loopBracket === null`), allowing even a 1-bar score to activate a loop from Off. Pressing `Escape` inside the popover closes it without triggering playback stop.

### Decision 6: Mobile `390×844` Zero-Overflow, `.jiwa-mobile-tap` & Stage Popover

- **Overflow-free `390px` dock:** Replace inline nowrap styles on the tempo row with wrapping flex layout (`.jiwa-rehearse-tempo`). Constrain `.jiwa-rehearse-pills` to `max-width: 100%` on mobile so both 4-part SATB and 8-part SSAATTBB wrap cleanly with `scrollWidth - clientWidth <= 1px`. Add bottom workspace clearance (`180px`) on mobile.
- **Protect `ac17` non-`:visible` selector:** `ac17` queries `.jiwa-rehearse-dock .jiwa-mobile-tap` without a `:visible` filter, failing if any hidden button has `.jiwa-mobile-tap`. Reserve `.jiwa-mobile-tap` strictly for always-visible mobile dock buttons (All, voice pills, mute buttons, loop trigger, tempo buttons, ramp toggle, mobile stage toggle). Give buttons inside collapsible popovers `.jiwa-popover-tap` (`min-width: 44px; min-height: 44px` on mobile) instead.
- **Scoped desktop hide & DOM order (`ac15` safety):** Change the mobile CSS hide rule from bare `.jiwa-stage-2d` to `.jiwa-rehearse-dock > .jiwa-stage-2d { display: none; }`. Show `[data-testid="mobile-stage-toggle"]` only on `<= 767px`. Mount `[data-testid="mobile-stage-popover"]` after the desktop inline stage in DOM order so desktop `.first()` and `querySelector` calls always hit the visible inline desktop stage.
- **Flush mobile popovers:** Anchor both `#jiwa-loop-popover` and `[data-testid="mobile-stage-popover"]` as direct children of `.jiwa-rehearse-dock` (`bottom: calc(100% + 8px); left: 0; right: 0` on `<= 767px`, keeping no `overflow: hidden` on the dock). Normalize mobile stage drags against the popover canvas bounding rect with `touch-action: none`.

### Decision 7: Collision-Free Share Slugs, `?theme=` & Synchronous `share-last-link`

- **Deterministic `resolvePartShareSlugs(score)` (`rehearsalState.ts`):** When a part's `role` is unique in the score, use its sanitized `role` (`soprano`, `alto`, `tenor`, `bass`, `piano`). When multiple parts share a role, use the unique sanitized `shortName` (`s1`..`b2` for SSAATTBB, `vln-1`/`vln-2` for String Quartet), falling back to sanitized `partId` and an indexed suffix so duplicate `data-testid` values are impossible.
- **Per-part link encoding:** Extend `RehearsalState.toRehearsalLinkParams(score, focusPartIdOverride?)` so full-mix (`null`) emits `"all"` and per-part overrides reuse the exact collision-free encoder (`T2` emits `"t2"`, hydrating `data-spotlight-staff="6"`).
- **Theme-preserving URL & synchronous fallback:** Build full share URLs via pure `buildRehearsalShareUrl(baseOriginPath, hash, mood)`, stripping transient `?preset`/`?audio` params and attaching `?theme=<mood>` before `#s=...`. Record `lastShareLink` synchronously upon encoding so `[data-testid="share-last-link"]` immediately exposes `data-url` and text even when clipboard permissions fail in headless browsers.

### Decision 8: Choral Share Sheet Layout & Epic 4 `.wav` Extension Slot

- **Mount inside `.jiwa-app`:** `.jiwa-header` uses `overflow-x: auto` on mobile, which clips positioned descendants. Mount `[data-testid="share-sheet"]` as a direct sibling inside `.jiwa-app` (mirroring `TimbrePanelView`), styled as a fixed responsive panel (`340px` desktop right-aligned; `left: 8px; right: 8px` on `390px` mobile) with single-line ellipsized link preview so long `#s=` strings never overflow.
- **Zero header regressions:** Keep `[data-control-group="share"]` at strictly one button (`data-testid="share-trigger"`, text `"Share"`, `aria-expanded` synced to `activePopover === "share-sheet"`), preserving `.jiwa-header` height `<= 40px` and `<= 6` control groups with zero `"Share #s="` copy anywhere.
- **Epic 4 extension slot (`ShareSheetStemExportSlot`):** Include a dedicated hidden section at the bottom of `ShareSheetView` driven by an optional typed slot prop (`enabled`, `busyTarget`, `statusText`, `onExportFull`, `onExportPart`). Epic 4 enables it to render `export-stem-full`, `export-stem-part-<slug>` (reusing `resolvePartShareSlug`), and `stem-export-status` without refactoring `ShareSheetView`.

### Decision 9: Zero-Regression Compatibility & New E2E Suite (`ac29`)

- **Preserve all sibling specs unmodified:** `ac15` (desktop stage drag + spotlight), `ac16` (tempo + keyboard `l` loop), `ac17` (mobile `share-trigger` + `\` + `44px` tap check), `ac27` (timbre + mobile header), `ac28` (hero + moods + 8-voice keys), and `editorShell.test.ts` (too-large fallback download) all remain green without weakening any existing assertion.
- **Add `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts`:** Certify (1) desktop chromatic dock, Loop Range Stepper clamping, and `loop-rep-badge >= 2` wrap without ramp, (2) mobile `390×844` zero overflow, `>= 44px` tap targets, and interactive 2D Stage Popover drag/Escape, and (3) Share Sheet SATB Alto and SSAATTBB `T2` `#s=` round-trips plus modeless Escape dismissal.

---

## 3. Frozen Selector & `data-testid` Contracts

### Rehearsal Dock & Popover Selectors

| Selector / `data-testid` | Host Element | Behavior & Compatibility |
| :--- | :--- | :--- |
| `.jiwa-rehearse-dock[data-active-voice]` | `RehearseDockView` | `"all"` in Full Mix or Missing-One; part `role` in Spotlight/Solo |
| `loop-popover-trigger` | Dock button | Always-visible `.jiwa-mobile-tap`; toggles `loop-stepper` |
| `loop-popover` | Dock child panel | Non-blocking stepper panel; Escape closes without stopping audio |
| `loop-start-dec` / `loop-start-inc` | Stepper button | `.jiwa-popover-tap`; adjusts clamped start bar (`1..end`) |
| `loop-end-dec` / `loop-end-inc` | Stepper button | `.jiwa-popover-tap`; adjusts clamped end bar (`start..N`) |
| `loop-start-val` / `loop-end-val` | Stepper readout | Bare 1-based integer string (`"1"`, `"8"`) |
| `loop-clear-btn` | Stepper button | Dispatches `SetLoopBracket(null)`; disabled when loop is off |
| `loop-rep-badge` | Dock badge | Hidden when loop is off; displays `×1`, `×2`, … on wraps |
| `mobile-stage-toggle` | Dock button | Visible at `<= 767px` (`.jiwa-mobile-tap`); toggles stage popover |
| `mobile-stage-popover` | Dock child panel | Mounted after desktop `.jiwa-stage-2d`; holds draggable `.jiwa-stage-node` |

### Share Sheet & Extension Slot Selectors

| Selector / `data-testid` | Host Element | Behavior & Compatibility |
| :--- | :--- | :--- |
| `share-trigger` | `ChromeHeaderView` | Label `"Share"`, sole button in `share` group; toggles `share-sheet` |
| `share-sheet` | `ShareSheetView` | Modeless `.jiwa-app` sibling panel; opens in Arrange and Rehearse |
| `share-close-btn` | `ShareSheetView` | Closes `share-sheet` cleanly without trapping canvas focus |
| `share-copy-full` | `ShareSheetView` | Encodes full-mix link (`focus=all`) preserving loop, tempo, mood |
| `share-copy-part-<slug>` | `ShareSheetView` | Per-part spotlight link (`alto` for SATB; `t2` for SSAATTBB) |
| `share-last-link` | `ShareSheetView` | Synchronously exposes full URL in `data-url` and ellipsized text |
| `share-audio-slot` | `ShareSheetView` | Hidden Epic 4 extension container for `.wav` stem export controls |

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `web-rehearsal-share-domain` | Track loop repetitions across wraps without tempo ramp and reset cleanly |
| **US-2** | **P0** | `web-rehearsal-share-domain` | Manage mutually exclusive modeless popovers while keeping domain files `<= 500` LOC |
| **US-3** | **P0** | `web-rehearsal-share-domain` | Generate collision-free SATB/SSAATTBB share slugs and theme-preserving links |
| **US-4** | **P0** | `web-rehearsal-dock-share-ui` | Upgrade Rehearsal Dock with chromatic tinting, zero-teardown pills, and loop stepper |
| **US-5** | **P0** | `web-rehearsal-dock-share-ui` | Ship overflow-free `390×844` dock with `>= 44px` taps and 2D stage popover |
| **US-6** | **P0** | `web-rehearsal-dock-share-ui` | Ship modeless Choral Share Sheet with Epic 4 slot and full E2E certification |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass/fail and governs `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Loop Wrap Rep Tracking):** `EditorSession` exposes `loopRepCount` (starting at `1`) and increments it on `PlayheadTick` whenever `transport === "Playing"`, `loopBracket !== null`, and `prevTimeSec - frame.timeSec > 0.05` (even with `rampStepBps === 0`). It resets to `1` on stop, `PlayFromStart`, `SetLoopBracket`, `ToggleLoopBracket`, and score load/preset, and preserves its count across Pause and Resume.
- **AC-2 (US-2 — Domain Purity, LOC Cap & Load Reset):** `domainPurity.test.ts` passes with every `web/src/editor/domain/*.ts` file `<= 500` lines (`editorSession.ts <= 480` via `rehearsalPolicy.ts`), zero forbidden browser tokens, and `ports.ts` untouched at strictly `15` interfaces. Loading a score or preset resets `rehearsal` via `RehearsalState.createDefault` and emits playback sync effects.
- **AC-3 (US-2 — Modeless `activePopover` Mutual Exclusion):** `activePopover` enforces mutual exclusion among `"loop-stepper"`, `"mobile-stage"`, `"share-sheet"`, and `timbrePanelOpen`, leaves `focusScope === "Canvas"`, permits `"share-sheet"` in Arrange and Rehearse, restricts `"loop-stepper"` and `"mobile-stage"` to Rehearse, and resets to `"none"` on posture switch.
- **AC-4 (US-3 — Collision-Free Share Slugs & Theme URL Builder):** `resolvePartShareSlugs` yields `soprano`/`alto`/`tenor`/`bass` for SATB, `s1`..`b2` for SSAATTBB, and unique fallback slugs for arbitrary duplicate roles/shortNames. `toRehearsalLinkParams(score, focusPartIdOverride)` encodes `T2` as `"t2"` (never `"t"`), and `buildRehearsalShareUrl` emits `<origin><path>?theme=<mood>#s=...` without transient query params.
- **AC-5 (US-4 — Chromatic Dock & Zero-Teardown Reconciliation):** `.jiwa-rehearse-dock` exposes `data-active-voice` matching the focused part role (or `"all"` in Full Mix/Missing-One) with `verovioRendersOnSpotlight === 0`, applies WCAG-safe tenor foreground colors and reduced-motion-compliant spring transitions, and updates pills/stage nodes in place across `60fps` `PlayheadTick` renders without DOM recreation.
- **AC-6 (US-4 — Touch Loop Stepper & Visible Rep Badge):** Clicking `loop-popover-trigger` opens `loop-popover` displaying bare 1-based integers (`1..N` when off). Clicking `loop-start-dec/inc` or `loop-end-dec/inc` dispatches clamped `SetLoopBracket`, shows `.jiwa-loop-bracket`, displays `loop-rep-badge` (`×1`), and increments `loop-rep-badge` to `>= 2` across a 1-bar loop wrap during playback. `loop-clear-btn` clears the loop cleanly.
- **AC-7 (US-5 — Mobile `390×844` Zero-Overflow & 2D Stage Popover):** At `390×844` in Rehearse mode (SATB and SSAATTBB), horizontal overflow is `<= 1px`, every `.jiwa-rehearse-dock .jiwa-mobile-tap` button is visible and `>= 44×44px`, and clicking `mobile-stage-toggle` opens `mobile-stage-popover` with `>= 4` draggable `.jiwa-stage-node` bubbles while preserving desktop inline `.jiwa-stage-2d` drag (`ac15`).
- **AC-8 (US-6 — Choral Share Sheet & Divisi Round-Trip):** Clicking `share-trigger` opens modeless `share-sheet` (mounted in `.jiwa-app`, header stays `<= 40px` and `<= 6` groups, zero `"Share #s="` copy) with `share-copy-full`, `share-copy-part-<slug>`, and `share-last-link` updating synchronously even when clipboard write fails. Navigating to the generated `T2` link hydrates Rehearse mode with `data-spotlight-staff="6"`. `ShareSheetView` exposes the hidden `ShareSheetStemExportSlot` for Epic 4.
- **AC-9 (Zero-Regression Verification & New `ac29` Spec):** `go test -race -count=1 ./...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, existing E2E specs (`ac15`, `ac16`, `ac17`, `ac27`, `ac28`), and new `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` pass offline with zero console, page, or HTTP errors.
- **AC-10 (Goal Oracle & Protected-Path Proof Gate):** `./scripts/goal-rehearsal-ux-oracle.sh` passes at least `9/11` checks (`81.82%`), including `check:e2e-playful-rehearsal-beat-click-and-8voice` and `check:e2e-mobile-390-stage-and-share-sheet`, with zero edits outside allowed paths and zero edits to protected or forbidden paths.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & 2-Wave Fan-Out

| Domain Slice | Wave | Owned Paths | Key Deliverables |
| :--- | :---: | :--- | :--- |
| **`web-rehearsal-share-domain`** | 1 | `web/src/editor/domain/{actions,effects,editorSession,rehearsalState,rehearsalPolicy}.ts`, `web/src/editor/domain/__tests__/**` | `RehearsalPolicy` extraction (`editorSession <= 480` LOC), `loopRepCount` tracking, `activePopover` union, load/preset `rehearsal` reset, `resolvePartShareSlugs`, `buildRehearsalShareUrl` |
| **`web-rehearsal-dock-share-ui`** | 2 | `web/src/editor/adapters/{rehearseDockView,shareSheetView,chromeHeaderView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/{__tests__,adapters/__tests__}/**`, `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` | Chromatic zero-teardown dock, Loop Stepper + rep badge, mobile `390px` Stage Popover, modeless Share Sheet + Epic 4 slot, responsive CSS, unit + `ac29` E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | Rehearsal UX oracle | `>= 9/11` (`81.82%`) | Zero regression on Checks 1–5, 7–8 |
| **Domain Purity** | Domain LOC & `ports.ts` | `editorSession <= 475` LOC | Every domain file `<= 500` LOC, `15` ports |
| **Mobile Fit** | `390×844` overflow & taps | `0px` overflow, `>= 44px` | `<= 1px` overflow, `0` hidden `.jiwa-mobile-tap` |
| **Engraving** | Verovio renders on spotlight | `0` renders | Strictly `0` Verovio re-renders |
| **Offline Purity** | External network requests | `0` requests | Zero CDN assets or clipboard crash |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Implement the Loop Range Stepper, Mobile Stage Popover, and Choral Share Sheet using zero-dependency vanilla TypeScript adapters and CSS custom properties consistent with `TimbrePanelView` and `RehearseDockView`. Avoid third-party modal or popover libraries to keep bundle size small, focus behavior deterministic, and offline Playwright execution fast.
- **Stateless Domain & Port Isolation (12-Factor):** Keep wrap detection, popover state transitions, share slug resolution, and URL formatting completely pure in `web/src/editor/domain/`. Isolate DOM rendering, pointer capture, `window.location`, and `navigator.clipboard` inside adapters with resilient fallback when clipboard APIs are unavailable.

### Explicit Out-of-Scope Guardrails

- **Deferred to Epic 4:** Client-side Offline WAV Stem Exporter (`web/src/playback/core/stemExporter.ts`) and enabling `export-stem-full`, `export-stem-part-*`, and `stem-export-status` inside the Share Sheet slot.
- **Strictly Untouched:** `pkg/core/**`, `cmd/**`, `web/src/playback/**`, `web/src/editor/domain/ports.ts`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.

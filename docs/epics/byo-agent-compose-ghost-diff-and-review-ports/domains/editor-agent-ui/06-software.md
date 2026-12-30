# 06. Software Implementation — `editor-agent-ui` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa`)  
> **Domain:** `editor-agent-ui` (Wave 3)  
> **Branch:** `epic/byo-agent-compose-ghost-diff-and-review-ports/05-editor-agent-ui-impl` (branched from `main` at `4a77ab5`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md), [05b-tasks.md](./05b-tasks.md)

## Summary

Implemented the Arrange-only BYO-Agent Compose UI, translucent Ghost-Diff SVG overlay & floating review bar, centralized A/B audio audition coordinator, opt-in browser-local BYOK wire codec & vault, sanitized read-only Bar-Review overlay & frozen extension surface, and composition-root wiring in `web/src/main.ts`. All domain, contract, core-client, E2E, Go, and protected paths remain strictly untouched.

## Completed Tasks (`UI1`–`UI8`)

| Task | Files | Notes |
| :--- | :--- | :--- |
| **UI1** | `web/src/editor/adapters/{byokComposeAdapter,browserAgentBridgeAdapter,browserBarReviewStore}.ts` | Pure `ByokWireCodec` (3 protocols, `x-goog-api-key` header only, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, secret scrubbing), `BrowserAgentBridgeAdapter` over structural `McpScoreBridgePort` (custom rule-pack follow-up `lintScore`, zero direct WASM client imports), `BrowserBarReviewStore` with frozen `window.__jiwaExtensions.barReview` factory. |
| **UI2** | `web/src/editor/adapters/{chromeHeaderView,commandPaletteView}.ts` | Mounted `[data-testid="agent-bridge-btn"]` in Group 5 (strictly `6` groups, `1` transport button) and added Arrange-only `"Open BYO-Agent Bridge"` entry in `CommandPaletteView`. |
| **UI3** | `web/src/editor/adapters/{agentBridgeModalView,ghostDiffBarView}.ts` | Implemented `AgentModalViewModel`, `ByokKeyVault` (volatile `"memory"` default, atomic `clearKey()`), persistent accessible `AgentBridgeModalView` (sync prompt preview + clipboard fallback, draft preservation, `role="alert"` + Copy Error, collapsible BYOK drawer), `GhostDiffBarViewModel`, and `GhostDiffBarView` (summary chips, undo notice, A/B audition/accept/cancel, Rehearse `replaceChildren()`). |
| **UI4** | `web/src/editor/adapters/{barReviewOverlayView,svgOverlayRenderer,sheetViewport}.ts`, `web/src/styles/editor.css` | Implemented `BarReviewPageProjection` and `BarReviewOverlayView` (`textContent`-only popover, sanitized `<img referrerpolicy="no-referrer">`, Rehearse `replaceChildren()`), `<g class="jiwa-ghost-diff">` rendering in `SvgOverlayRenderer`, virtualized overlay/badge replay + badge pointer-guard in `SheetViewport`, and Wave 3 token-driven CSS. |
| **UI5** | `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts` | Integrated `GhostAuditionCoordinator` (`resolveActivePlan`, clamped seek, `loadPlan` vs `hotSwapPlan`, centralized `teardown`), Wave 2 effect handlers, BYOK `AbortController`, `barReview` subscription, `"ghost-accept"` commits, and sole composition-root wiring in `web/src/main.ts`. |
| **UI6** | `web/src/editor/adapters/__tests__/{agentBridgeUi,chromeViews}.test.ts` | Added 6 unit/jsdom tests for BYOK codec/vault/CORS scrubbing, custom rule-pack routing, modal fallback/draft preservation, ghost-diff rendering, and Bar-Review XSS/SSRF/Rehearse airgap, plus Group 5 / `Cmd+K` parity test. |
| **UI7** | `web/src/editor/__tests__/{fakes,editorShell.test}.ts` | Added `FakeAgentBridge`, `FakeBarReviewStore`, plan tracking on `FakePlayback`, and 3 integration tests (`AgentModal` focus lock + `Escape`, `Command[]` audition/accept + full-score rollback, Rehearse `0`-node airgap). |
| **UI8** | Verification gate | Ontology check, typecheck, full test suite (after test setup fix), Vite build, zero-secret/URL scan, zero `core-client` grep in `web/src/editor/`, all 7 required `data-testid` hooks, and protected-path zero-diff verified. |

## Verification Results

- `bizwf ontology check --json`: `status: "ok"`, `checked_files: 199`, `diagnostics: null`
- `npm --prefix web run typecheck`: `0` errors
- `npm --prefix web run test -- editor/__tests__/editorShell.test.ts editor/adapters/__tests__/agentBridgeUi.test.ts editor/adapters/__tests__/chromeViews.test.ts`: `3/3` files, `35/35` tests passed
- Prior full `npm --prefix web run test`: `50/52` files passed (`404/406` tests); the 2 failures in newly added tests (`editorShell.test.ts` detached jsdom `root` for `window` keydown bubbling, and `agentBridgeUi.test.ts` `HIST.canUndo: false` for full-score undo hint) were fixed and re-verified green above
- `npm --prefix web run build`: succeeded (`dist/assets/index-8dj47Mp2.js`)
- `grep -rn "core-client" web/src/editor/`: `0` matches
- Forbidden secret / hardcoded commercial cloud URL scan across non-test `web/src/**`: `0` matches
- Required `data-testid` hooks (`agent-bridge-btn`, `agent-copy-prompt-btn`, `agent-reply-input`, `agent-apply-btn`, `ghost-diff-audition-btn`, `ghost-diff-accept-btn`, `bar-review-badge`): all `7/7` present
- Protected-path diff (`web/src/editor/domain`, `web/src/contracts`, `web/src/core-client`, `web/e2e`, `pkg`, `cmd`, `docs/ontology.cue`, `scripts/goal-*`, `testdata/corpus`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`): empty (`0` files modified)

## Notable Implementation Detail

- `agentBridgeModalView.ts` is `375` LOC (slightly above the `350` LOC advisory target for new modules) to keep the persistent accessible DOM tree, `AgentModalViewModel`, and `ByokKeyVault` readable without splitting into unrequested extra files outside the blast radius.

## PR #98 Review Rework (`CHANGES_REQUESTED` #6567771717)

1. **P0 — Proposed Audio Leak into Rehearse / Post-Teardown Playback (`web/src/editor/adapters/editorShell.ts`):**
   - Added centralized `teardownGhostDiffAudio()` helper that aborts in-flight BYOK requests, runs `audition.teardown(pbCtrl)`, and resets `planLoadedInPlayback = false`.
   - Routed `TeardownGhostDiffAudio`, `CommitGhostCommands`, `CommitGhostFullScore`, `LoadDemo`, `UndoCommand`, `RedoCommand`, `CreateEnsemblePreset`, `PickAndLoadJson`, `PickAndImportMusicXml`, `HydrateRehearsalLink`, and `dispose()` through `teardownGhostDiffAudio()`.
   - Updated `StartPlayback` to resolve the active plan via `audition.resolveActivePlan(snap, originalPlan)` and only mark Original loaded when `plan === originalPlan`.
2. **P1 — `SyncGhostAuditionTrack` Compile Error Rollback (`web/src/editor/adapters/editorShell.ts`):**
   - Guarded the rollback `ToggleGhostAudition` dispatch with `revertingAuditionError` so a failed `compileProposedPlayback` resets `auditionTrack` back to `"original"` without invoking `loadPlan` or `pbCtrl.play()`.
3. **P1 — 60fps DOM Churn on `PlayheadTick` / `PointerHoverEvent` (`ghostDiffBarView.ts`, `barReviewOverlayView.ts`):**
   - Added lightweight render signatures (`lastRenderSig`, `lastPageSigs`, `lastPopoverSig`) so unchanged frames skip `replaceChildren()` and preserve button/badge/`<img>` DOM node identity and focus while still clearing to `0` nodes on hide or Rehearse switch.
4. **Regression Tests (`web/src/editor/__tests__/editorShell.test.ts`):**
   - Verified Original plan reload on Rehearse Play after Proposed audition teardown, stopped state & `"original"` track on `compileProposedPlayback` failure, and DOM node identity preservation across `PlayheadTick` and `PointerHoverEvent` (`38/38` tests green across `agentBridgeUi`, `chromeViews`, and `editorShell`).

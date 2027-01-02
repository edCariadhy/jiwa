# 06. Software Delivery — `studio-render-adapter-and-lazy-ui`

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa`, Wave 2 of 2)  
> **Bounded Domain:** `studio-render-adapter-and-lazy-ui`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)

## Summary

Implemented Wave 2's hardened browser-local BYOK studio audio HTTP adapter, lazy Arrange-only Studio Render panel with memory-default credential vault and bidirectional A/B mutual exclusion, backward-compatible 3rd right-inspector tab and compact `276px` styling, dynamic-import wiring in `LazyStudioPanels`, ShareSheet-independent `22.05 kHz` WAV export bridge in `EditorShell`, and comprehensive Vitest suite (`byokStudioRender.test.ts`). Addressed all findings from PR #151 Tech Lead review `#6590519784`. All tasks (`SRAU-01` through `SRAU-07`) passed typecheck, full Vitest suite, Vite production build, ontology checks, LOC/ISP/XSS ratchets, and the `3/6` (`50.0%`) goal oracle gate.

## Changed Files (Strict Wave 2 Scope vs. `main`)

- `web/src/editor/adapters/byokStudioRenderAdapter.ts` *(new, `341` LOC)* — Pure `StudioRenderWireCodec` (8 KiB chunked base64, header-only `Token`/`Key`/`Bearer` auth + `Prefer: wait=60` on Replicate, `credentials: "omit"`, `referrerPolicy: "no-referrer"`, same-origin poll validation, secondary URL scheme guard, pre-decode `32 MiB` base64 check, audio MIME/magic verification, secret-scrubbed error mapping) and `ByokStudioRenderAdapter` (`StudioRenderPort`, zero idle fetches, `<= 12` same-origin polls, stripped CDN auth, streaming `32 MiB` cap with reader cancellation).
- `web/src/editor/adapters/studioRenderPanelView.ts` *(new, `426` LOC, zero `innerHTML` / `insertAdjacentHTML`)* — `StudioRenderVault` (`jiwa.studioRender.config.v1`, memory default, atomic mode-switch cleanup, full `Clear Key`), immutable `StudioRenderPanelViewModel`, `StudioRenderAuditionController` (single `ObjectURL`, deterministic revocation, mutual exclusion), and DOM-safe `StudioRenderPanelView` with all required `data-testid` controls and `0`-DOM Rehearse/`< 1024px` airgap.
- `web/src/editor/adapters/arrangeRightInspectorView.ts` *(modified)* — Exports `DockableStudioRenderPanel`, keeps `ArrangeRightInspectorViewModel` unchanged (`activeTab: "rules" | "sound"`), adds backward-compatible `[data-testid="inspector-tab-studio-render"]`, closes Timbre when activating Studio Render, resets `studioTabActive` on Rules/Sound/external Timbre open/Rehearse/`< 1024px`, and never reparents `studioRenderPanel` to `floatingHost`.
- `web/src/styles/editor.css` *(modified)* — Preserves `--inspector-right-width: 276px`, `.jiwa-header <= 40px`, and `.jiwa-dock-tabs`/`.jiwa-dock-tab`; tightens `.jiwa-inspector-tabs`/`.jiwa-inspector-tab` for 3 single-line tabs with ellipsis and adds `.jiwa-studio-render-*` styles.
- `web/src/editor/adapters/lazyStudioPanels.ts` *(modified, `461` LOC, exact `7` slots)* — Dynamically imports `studioRenderPanelView` and `byokStudioRenderAdapter` inside `loadArrangeBundle()` (zero `vite.config.ts` edits), exposes `pauseStudioRenderAudio()`, and disposes `studioRenderPanel` on teardown.
- `web/src/editor/adapters/editorShell.ts` *(modified)* — Adds optional `studioRenderPort` dep, ShareSheet-independent `exportFullScoreWavForStudioRender()` (`22.05 kHz` full mix preserving `stagePositions`, `loopBracket`, and `tempoTrainer`, local `stemBusyTarget = "studio-render"` released in `finally` before HTTP, `this.disposed` guard after `await`, zero downloads/status mutations), and bidirectional `pauseStudioRenderAudio()` hooks across `StartPlayback`, `SyncGhostAuditionTrack`, `VisibilityHidden`, score load/unload, and posture exits.
- `web/src/editor/adapters/__tests__/byokStudioRender.test.ts` *(new, `7` tests)* — Covers `AC-4` through `AC-11` (zero idle fetches, header-only auth, `128 KiB` chunked base64, red-team polling/CDN/scheme/DoS/MIME/magic checks, all 5 secret-scrubbing vectors, ShareSheet-free WAV bridge + deferred in-flight lock/status assertions + mid-export dispose, tab airgap, memory-default vault, `Clear Key`, XSS safety, keyboard isolation, A/B mutual exclusion, staleness badge, download, cancel abort, and single `ObjectURL` revocation).

## Rework Applied (PR #151 Review `#6590519784`)

1. **Restored forbidden `web/src/playback/**` files to `main`:** Reverted the 6 unrelated PR #150 files (`web/src/playback/__tests__/harness.ts`, `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`, `web/src/playback/adapters/__tests__/sessionAndClocks.test.ts`, `web/src/playback/adapters/webAudioSession.ts`, `web/src/playback/config.ts`, `web/src/playback/webAudioPlayer.ts`) back to `main` so `git diff --name-only main` contains strictly Wave 2's exclusive write paths plus this `06-software.md`.
2. **Strengthened `AC-7` busy-lock & ShareSheet status test (`byokStudioRender.test.ts`):** Replaced the no-op flag with a deferred `renderPort.renderAudio` promise, opened ShareSheet while `renderAudio()` is pending, and asserted `share-audio-slot` has `aria-busy="false"`, `export-stem-full` and all `export-stem-part-*` buttons remain enabled, and `stem-export-status` stays empty and hidden.
3. **Removed tautological check (`studioRenderPanelView.ts`):** Dropped the unused `promptText` parameter and redundant `&& promptText.length >= 0` condition from `StudioRenderPanelViewModel.canRender`.

## Earlier Bugs Caught & Fixed During Verification

- **Cancel button UI sync (`studioRenderPanelView.ts`):** Added `this.syncUi()` in the `Cancel` click handler so `Render Studio Audio` re-enables immediately after cancelling.
- **Duplicate `stopScorePlayback()` on Studio Play (`studioRenderPanelView.ts`):** Made `stopScorePlayback` optional on `StudioRenderAuditionController.play()` and omitted it from `StartStudioAudio` since `StudioRenderPolicy` already emits `StopScoreSamples` immediately before `StartStudioAudio`.

## Verification Evidence

- **Typecheck:** `npm --prefix web run typecheck` — `0` errors.
- **Full Web Test Suite:** `npm --prefix web run test` — `79/79` test files passed (`719/719` tests).
- **Production Build:** `npm --prefix web run build` — built in `865ms`; entry bundle `dist/assets/index-CmCB3lwt.js` = `119.67 kB` (gzip `32.31 kB`, within `<= 160 KB` raw budget); async chunks `dist/assets/byokStudioRenderAdapter-CONjNPQ-.js` (`10.93 kB`, gzip `3.92 kB`) and `dist/assets/studioRenderPanelView-C1QbsEXE.js` (`14.63 kB`, gzip `4.40 kB`).
- **Ontology Check:** `bizwf ontology check --repo . --json` — `status: "ok"`, `checked_files: 250`, `diagnostics: null`.
- **Goal Oracle:** `./scripts/goal-byok-studio-and-sustainability-oracle.sh` — `BIZWF_ORACLE_METRIC=50.0`, `checks=3/6` passing (`check:go-core-zero-regression`, `check:byok-audio-render-port-and-adapters`, `check:web-typecheck-and-unit-tests`). Expected remaining `3/6` failures (`check:funding-and-oss-airgap`, `check:e2e-byok-studio-render-ab-audition`, `check:e2e-desktop-only-rail-and-mobile-rehearse-airgap`) belong to Epic 2. *(One intermediate run inside the chained task hit a transient Vitest failure; the clean re-run immediately confirmed `50.0%` / `3/6`.)*
- **Ratchet & XSS Checks:** `byokStudioRenderAdapter.ts` (`341 <= 380`), `studioRenderPanelView.ts` (`426 <= 460`, `0` `innerHTML`/`insertAdjacentHTML`), `lazyStudioPanels.ts` (`461 <= 500`, exact `7` slots), `editorSession.ts` (`493`, untouched), `ports.ts` (`15` `export interface` declarations + `StudioRenderPort` alias, untouched).

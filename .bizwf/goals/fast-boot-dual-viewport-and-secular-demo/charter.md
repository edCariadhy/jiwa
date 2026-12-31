---
goal_id: fast-boot-dual-viewport-and-secular-demo
repo_slug: edCariadhy/jiwa
max_epics: 4
metric_direction: higher
---

# Fast Code-Split Initial Load, WASM Caching, Dual-Viewport Parity & 16-Bar Secular Ode to Joy Demo

Make `jiwa` feel instantaneous on first and repeat visits across both desktop and mobile while landing every visitor directly on a rich, full-length secular SATB score ready to play — eliminating the 1-bar preview placeholder and the monolithic initial JS bundle.

1. **16-Bar Secular Public-Domain Demo (`web/public/demos/ode-to-joy.jiwa.json`):**
   - Replace *"Abide With Me"* as the default demo with a complete **16-measure SATB arrangement of Ludwig van Beethoven's *"Ode to Joy"*** (D Major, `4/4`, 100% public domain, expressive dynamics and secular lyrics across all 4 parts).
   - Must validate cleanly via `jiwa-cli validate` and pass `jiwa-cli lint --pack choral` with **0 diagnostics**.
   - Serve from `web/public/demos/ode-to-joy.jiwa.json` (cache-busted via `?v=<sha256>`) rather than statically inlining a 54 KB JSON file inside the entry JS bundle.
2. **Direct Auto-Load on `/` (No 1-Bar Mockup Barrier):**
   - Opening `/` (when no `#s=` hash or `?preset=` query is provided) immediately fetches `ode-to-joy.jiwa.json` in parallel with WASM bootstrap and renders the full 16-bar engraved SATB score directly onto `.jiwa-sheet` ready for instant `Space` playback — eliminating the fake 1-bar landing preview card.
   - Keep `New Score` presets and `.musicxml`/`.mxl`/`.jiwa.json` import 1 click away in the top `jiwa ▾` menu and `Cmd+K` Command Palette (and update legacy tests that expected `EmptyPresetPicker` on bare `/` cleanly).
3. **Aggressive Code-Splitting & Entry Bundle Diet (`web/vite.config.ts`, `web/src/`):**
   - Shrink the initial entry chunk (`web/dist/assets/index-*.js`) from `473 KB` down to **`<= 160 KB` raw (`<= 60 KB` gzipped)** with `>= 4` split chunks in `web/dist/assets/`.
   - Dynamic-`import()` heavy Arrange/Studio modules strictly on demand: `AgentBridgeModalView` + `ByokComposeAdapter`, `ArrangeLeftDockView`, `ArrangeRightInspectorView`, `ChoralLinterRailView`, `TimbrePanelView`, `ShareSheetView` + `PureStemExporter`, `CommandPaletteView`, and `ShortcutModalView`.
   - Opening a `#s=` rehearsal link on mobile must download **0** Arrange/Agent chunks.
4. **Immutable Repeat-Visit Cache & Progressive Boot (`web/public/sw.js` or `web/src/core-client/assetCache.ts`):**
   - Cache build-hashed `jiwa-core.wasm?v=<hash>`, `wasm_exec.js?v=<hash>`, and `vendor/verovio/*` via the browser Cache API / lightweight offline-safe Service Worker so repeat visits and subsequent WhatsApp rehearsal links open with near-zero network bytes while guaranteeing zero JS↔WASM version skew.
   - Show a clean, non-blocking loading indicator during cold WASM init so slow connections never look frozen.
5. **Dual-Viewport Parity (`Desktop 1440×900` + `Mobile 390×844`):**
   - Verify both viewports in `web/e2e/fast-boot-and-secular-demo.spec.ts` (and across live `scripts/goal-verify.sh`): valid engraved SVG notes on all 16 bars, zero horizontal scroll overflow (`scrollWidth <= innerWidth`), header `<= 40px` (`<= 6` control groups), tappable mobile Rehearse dock, and **0** visible Arrange docks/inspectors/agent modals on mobile Rehearse.

## Scope & Paths

- **Allowed:** `web/src/**`, `web/e2e/**`, `web/public/demos/**`, `web/public/sw.js`, `web/vite.config.ts`, `web/index.html`, `docs/epics/**`
- **Forbidden:** `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Oracle:** `./scripts/goal-fast-boot-secular-demo-oracle.sh` (`metric_direction: higher`, 7/7 checks = 100.0%)
- **Verify:** `./scripts/goal-verify.sh` (enforces both Desktop `1440×900` and Mobile `390×844` live on GitHub Pages)
- **Budget:** `max_epics: 4`

## Pass Bar (7/7 Deterministic Checks)

1. `check:go-core-zero-regression` — `go test -race -count=1 ./pkg/core/...` passes and `jiwa-core.wasm` stays `< 2.5 MB` gzipped.
2. `check:secular-ode-to-joy-demo-asset` — `web/public/demos/ode-to-joy.jiwa.json` exists, has title *"Ode to Joy"*, composer *"Ludwig van Beethoven"*, `>= 16` measures, `>= 4` SATB parts, passes `jiwa-cli validate`, and passes `jiwa-cli lint --pack choral` with `0` diagnostics.
3. `check:entry-js-bundle-budget-and-code-splitting` — `npm --prefix web run build` produces `>= 4` JS chunks with entry `index-*.js <= 160 KB` raw and `<= 60 KB` gzipped, with zero statically inlined `demoAbideWithMe.json`.
4. `check:wasm-cache-and-progressive-boot` — `web/public/sw.js` or `web/src/core-client/assetCache.ts` caches build-hashed `jiwa-core.wasm` via the browser Cache API.
5. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly (preserving `ports.ts` 15-interface ISP invariant and Gate #2 `< 300ms` cold boot).
6. `check:e2e-auto-loaded-secular-demo-and-lazy-chunks` — Playwright `web/e2e/fast-boot-and-secular-demo.spec.ts` loads `/` directly with zero extra clicks, verifies 16-bar *"Ode to Joy"* renders immediately on `.jiwa-sheet` (`>= 60` SVG notes), and verifies a mobile `#s=` rehearsal link fetches zero Arrange/Agent lazy chunks.
7. `check:e2e-dual-viewport-desktop-and-mobile-parity` — Same Playwright E2E verifies both Desktop (`1440×900`) and Mobile (`390×844`): zero horizontal overflow (`scrollWidth <= innerWidth`), valid SVG notes, header `<= 40px` (`<= 6` groups), and `0` visible Arrange dock/inspector/agent nodes on mobile Rehearse.

## Locked Contracts

- **ISP Gate (`web/src/editor/domain/ports.ts`):** Keep exactly `15` `export interface` blocks (`<= 4` methods each).
- **Cache-Busting Invariant (`jiwa/AGENTS.md` §1.3):** Every cached unbundled asset (`jiwa-core.wasm`, `wasm_exec.js`, `ode-to-joy.jiwa.json`, Verovio assets) must key by content hash (`?v=<sha256>`) to prevent JS↔WASM skew behind CDN or Service Worker caches.
- **Offline-First:** Zero external CDN URLs anywhere in HTML, CSS, or TS.

# 06. Software Implementation — `web-indigo-hero-chrome-e2e`

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Bounded Domain:** `web-indigo-hero-chrome-e2e` (Wave 2 — built on merged Wave 1 `web-8voice-and-playhead-domain`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)  
> **Status:** Complete & Verified — ready for Tier 2 Tech Lead review

---

## In Three Sentences

All Wave 2 tasks (`IH1` through `IH6`) are implemented strictly within the declared `web-indigo-hero-chrome-e2e` blast radius with zero edits to `web/src/contracts/**`, `web/src/editor/domain/**` (`ports.ts`, `editorSession.ts`), `web/src/playback/**`, `web/src/core-client/**`, Go core packages, or protected paths. The web shell now ships offline Indigo/Lilac/Pop design tokens with `1..12` staff spotlighting and reduced-motion guards, an asymmetric 60/40 above-the-fold first-run audition hero, a jargon-free Rehearse header with a 3-dot Studio Mood switcher, zero-reflow active-bar glow and beat-pulse SVG overlays with the multi-page playhead wipe fix, and full offline Playwright certification. Every verification gate passes: typecheck, two consecutive parallel Vitest runs (`41/41` files, `297/297` tests), Vite production build, `bizwf ontology check --json` (`180` files, `0` diagnostics), `go test -race -count=1 ./...`, all 11 Playwright E2E specs (`22/22` tests), and `7/11` (`63.64%`) on `./scripts/goal-rehearsal-ux-oracle.sh`.

---

## 1. Completed Tasks (`IH1` .. `IH6`)

| Task | Status | Summary |
| :--- | :---: | :--- |
| **`IH1`** | Done | Removed external CDN dependencies (verified `0` hits), updated `web/index.html` title, replaced `tokens.css` with locked `indigo` / `lilac` / `pop` themes + chromatic `--v-soprano..--v-bass` + legacy alias bridge + local system fonts, and extended `editor.css` with `1..12` staff spotlighting, `.jiwa-active-bar-glow`, zero-X-slide `pulse-a`/`pulse-b` keyframes, `.jiwa-mood-dots`, asymmetric 2-col `.jiwa-hero`, wrapping `.jiwa-rehearse-pills`, mobile `.jiwa-palette-btn` hide, and `@media (prefers-reduced-motion: reduce)`. |
| **`IH2`** | Done | Created `studioMoodAdapter.ts` (`StudioMoodController` 3-method ISP contract + resilient `try/catch` storage adapter delegating strictly to Wave 1 `resolveStudioMood` / `isStudioMood`). Upgraded `svgOverlayRenderer.ts` with pure `selectActivePlayhead` & `nextPulsePhase`, strict Z-order (`barGlow`, `staticGroup`, `playhead`), single post-loop `updatePlayhead` (multi-page wipe fix), CSS-variable strokes, and zero-reflow `pulse-a`/`pulse-b` alternation. |
| **`IH3`** | Done | Detoxed `chromeHeaderView.ts` (`<= 6` control groups, `transport` & `share` strictly `1` button each, `share-trigger` -> `"Share"`, `"Fork to Arrange"` -> `"Edit copy"`, hide `Cmd+K` in Rehearse, 3 mood dots inside `help` group, `"New: SSAATTBB Divisi (8-Part)"` right after `"New: SATB Choir"`). Added `"New: SSAATTBB Divisi (8-Part)"` to `commandPaletteView.ts`, updated `shortcutModalView.ts` to `1–9 / Shift+1–9 / M / 0`, and switched `rehearseDockView.ts` pills row to wrapping `.jiwa-rehearse-pills`. |
| **`IH4`** | Done | Rebuilt `emptyPresetView.ts` with pure `HeroAuditionCadence` VO and asymmetric 60/40 hero (`hero-screen` retaining `.jiwa-empty-picker`, `hero-play-btn`, `hero-waveform`, `hero-audition-soprano|alto|tenor|bass`, `hero-open-score-btn`, `empty-import-musicxml-btn`, contiguous secondary presets, inline 4-staff SVG `hero-preview-card`, 1-arg constructor compat, auto-stop on leaving `EmptyPresetPicker`). Wired `studioMood`, `HeroAuditionController`, timer cleanup on `dispose()`, and `resolvePreferredPlayheadStaffId(snap)` on `UpdatePlayheadFastPath` in `editorShell.ts`. Hydrated Studio Mood pre-mount and added `?preset=ssaattbb-choir` in `main.ts`. |
| **`IH5`** | Done | Added `studioMoodAdapter.test.ts` (precedence, persistence, throwing-storage resilience), extended `chromeViews.test.ts` (header detox, mood dots, SSAATTBB menu, hidden `Cmd+K` in Rehearse, hero testids/audition), extended `viewportAndFile.test.ts` (`barGlow` Z-order, `pulse-a`/`pulse-b` alternation, multi-page playhead wipe fix), updated `ac17-rehearsal-link-mobile.spec.ts` to `share-trigger`, and authored offline `ac28-indigo-hero-beat-click-8voice.spec.ts`. |
| **`IH6`** | Done | Rebuilt gitignored `web/public/jiwa-core.wasm` + `web/dist/` (stale pre-Wave-1 binary caused `unknown ensemble preset` on `ssaattbb-choir` during first E2E run). Passed full certification gate: typecheck, 2x Vitest, build, ontology, `go test -race ./...`, 11/11 E2E specs (22/22 tests), `7/11` (`63.64%`) goal oracle, and protected-path zero-diff audit. |

---

## 2. Changed Files & Diff Scope

**Modified (14 files, `+987 / -67`):**
- `web/index.html`
- `web/src/main.ts`
- `web/src/styles/tokens.css`
- `web/src/styles/editor.css`
- `web/src/editor/adapters/svgOverlayRenderer.ts`
- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/shortcutModalView.ts`
- `web/src/editor/adapters/rehearseDockView.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/adapters/__tests__/viewportAndFile.test.ts`
- `web/e2e/ac17-rehearsal-link-mobile.spec.ts`

**Created (3 files):**
- `web/src/editor/adapters/studioMoodAdapter.ts`
- `web/src/editor/adapters/__tests__/studioMoodAdapter.test.ts`
- `web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts`

**Protected / Must-Never-Touch paths:** Zero diff (`PROTECTED_PATHS_CLEAN`).

---

## 3. Verification Evidence

- **Static offline CDN check:** `0` matches for `fonts.googleapis.com`, `fonts.gstatic.com`, `cdn.jsdelivr.net`, or `unpkg.com` in `web/index.html` and `web/src/styles/`.
- **TypeScript typecheck (`npm --prefix web run typecheck`):** `0` errors.
- **Consecutive Parallel Vitest Runs (2×):** `41 passed (41)` files, `297 passed (297)` tests on both runs.
  - `gate2Parity.test.ts`: `100x 8-bar SATB+Piano` p95 `2.922ms` (`< 15ms`), `1,000x dispatch+undo` heap delta `1.98 MB` (`< 15 MB`).
- **Vite Production Build (`npm --prefix web run build`):** Built cleanly in `475ms` (`dist/index.html`, `dist/assets/index-*.css`, `dist/assets/index-*.js`, plus fresh `dist/jiwa-core.wasm`).
- **Ontology Check (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":180,"diagnostics":null}`.
- **Go Core & CLI/WASM Race Tests (`go test -race -count=1 ./...`):** All 11 packages passed.
- **Playwright Offline E2E (11 specs, 22 tests):** `22 passed (36.7s)` — `ac01`, `ac02`, `ac06`, `ac11`, `ac14`, `ac15`, `ac17`, `ac21`, `ac26`, `ac27`, and `ac28` all green with `0` console, page, external-network, or HTTP `>= 400` errors.
- **Goal Oracle (`./scripts/goal-rehearsal-ux-oracle.sh`):** `BIZWF_ORACLE_METRIC=63.64` (`checks=7/11`) — meets the Wave 2 certification bar (`>= 7/11`). The 4 remaining failing checks (`stem-exporter-contracts`, `e2e-playful-rehearsal-beat-click-and-8voice`, `e2e-mobile-390-stage-and-share-sheet`, `e2e-offline-wav-stem-export`) belong to future vertical epics outside this domain's scope.

---

## 4. Handoff Note

- During initial E2E execution, `web/public/jiwa-core.wasm` (gitignored) held a stale pre-Wave-1 binary from Dec 26 that returned `unknown ensemble preset` for `ssaattbb-choir`. Rebuilding `web/public/jiwa-core.wasm` (`GOOS=js GOARCH=wasm go build -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`) and re-running `npm --prefix web run build` resolved it cleanly.
- No commits were pushed outside normal handoff flow; all working-tree changes match `05b-tasks.md` exclusively. Ready for Tier 2 Tech Lead review.

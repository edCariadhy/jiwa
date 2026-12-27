# 05b. Implementation Task DAG — `web-indigo-hero-chrome-e2e` (`indigo-theme-hero-beat-click-and-8voice-web`)

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Domain:** `web-indigo-hero-chrome-e2e` (Wave 2 — begins after Wave 1 `web-8voice-and-playhead-domain` merges onto `main`)  
> **Exclusive Write Scope:** `web/index.html`, `web/src/main.ts`, `web/src/styles/{tokens,editor}.css`, `web/src/editor/adapters/{studioMoodAdapter,svgOverlayRenderer,emptyPresetView,chromeHeaderView,commandPaletteView,shortcutModalView,rehearseDockView,editorShell}.ts`, `web/src/editor/adapters/__tests__/{studioMoodAdapter,chromeViews,viewportAndFile}.test.ts`, `web/e2e/{ac17-rehearsal-link-mobile,ac28-indigo-hero-beat-click-8voice}.spec.ts`  
> **Must Never Touch:** `web/src/contracts/**`, `web/src/editor/domain/**` (`ports.ts`, `editorSession.ts`, etc.), `web/src/playback/**`, `web/src/core-client/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `[IH1, IH2] -> IH3 -> IH4 -> IH5 -> IH6`.

- `IH1` lands locked offline Indigo 2026 / Lilac / Pop design tokens, chromatic S/A/T/B voice tokens, `1..12` staff spotlight CSS, `.jiwa-active-bar-glow`, zero-X-slide beat-pulse keyframes, `@media (prefers-reduced-motion: reduce)`, asymmetric 60/40 Hero layout CSS, and offline `web/index.html` (`AC-6`, `M6.1`–`M6.4`).
- `IH2` implements resilient `StudioMoodAdapter` (`3`-method `StudioMoodController`) and upgrades `SvgOverlayRenderer` with `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow">`, zero-reflow `pulse-a`/`pulse-b` onset alternation, and the multi-page playhead wipe fix (`AC-8`, `AC-9`, `M9.1`–`M9.2`).
- `IH3` detoxes `ChromeHeaderView` (3 mood dots in `help`, `"Share"` / `share-trigger`, `"Edit copy"`, hide `"Cmd+K"` in Rehearse, `"New: SSAATTBB Divisi (8-Part)"` preserving menu adjacency), adds `"New: SSAATTBB Divisi (8-Part)"` to `CommandPaletteView`, updates `ShortcutModalView` to `1–9`, and wraps 8-voice pills in `RehearseDockView` (`AC-8`, `AC-9`, `M8.1`–`M8.5`).
- `IH4` builds the Asymmetric 60/40 First-Run Audition Hero (`EmptyPresetView` + pure `HeroAuditionCadence`), wires `StudioMoodAdapter`, offline hero chord audition, and spotlight-aware `UpdatePlayheadFastPath` in `EditorShell`, and hydrates Studio Mood pre-mount + `?preset=ssaattbb-choir` in `web/src/main.ts` (`AC-7`, `AC-8`, `AC-9`, `M7.1`–`M7.4`).
- `IH5` adds/updates adapter unit tests (`studioMoodAdapter.test.ts`, `chromeViews.test.ts`, `viewportAndFile.test.ts`), updates `ac17-rehearsal-link-mobile.spec.ts` to `share-trigger`, and authors offline Playwright E2E `web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts` (`AC-7`–`AC-9`, `M7.1`–`M9.4`).
- `IH6` runs the complete Wave 2 certification gate: `go test -race`, `bizwf ontology check`, typecheck, consecutive Vitest runs, Vite build, `ac28` + `ac17` + 9 peer regression E2E specs, `>= 7/11` `./scripts/goal-rehearsal-ux-oracle.sh`, and protected-path zero-diff audit (`AC-10`).

---

### `IH1` — Offline Indigo/Lilac/Pop Tokens, `1..12` Spotlight CSS, Hero & Reduced Motion (`AC-6`, `M6.1`–`M6.4`)

- **deps:** `[]`
- **blast_radius:**
  - `web/index.html`
  - `web/src/styles/tokens.css`
  - `web/src/styles/editor.css`
- **oracle:**
  ```bash
  ! grep -rnE "fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com" web/index.html web/src/styles/ && grep -q "#161748" web/src/styles/tokens.css && grep -q 'data-theme="indigo"' web/src/styles/tokens.css && grep -q 'data-theme="lilac"' web/src/styles/tokens.css && grep -q 'data-theme="pop"' web/src/styles/tokens.css && grep -q 'data-spotlight-staff="12"' web/src/styles/editor.css && grep -q "prefers-reduced-motion" web/src/styles/editor.css && npm --prefix web run build
  ```
- **done_when:**
  - `web/index.html`, `web/src/styles/tokens.css`, and `web/src/styles/editor.css` contain zero external CDN URLs (`fonts.googleapis.com`, `fonts.gstatic.com`, `cdn.jsdelivr.net`, `unpkg.com`).
  - `web/src/styles/tokens.css` defines `:root, :root[data-theme="indigo"]`, `:root[data-theme="lilac"]`, and `:root[data-theme="pop"]` with every locked hex/rgba token from `05a-trd-ii.md` §4.3 (`#161748`, `#EEF2F7`, `#FCFCFA`, `#2D1F4F`, `#E5EAF5`, `#00358A`, `#F3F6FF`, `--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`), preserves `--spotlight-dim: 0.28` and `--header-height: 36px`, maps legacy `--bg-canvas`/`--bg-surface`/`--text-primary`/`--accent-primary`, and uses local system font stacks only.
  - `web/src/styles/editor.css` extends `data-spotlight-staff` dimming rules from `1..6` through `1..12` (both `g.staff[data-n="N"]` and `[data-staff="N"]`), styles `.jiwa-active-bar-glow`, `.jiwa-playhead--pulse-a` / `.jiwa-playhead--pulse-b` (stroke-width/opacity only — strictly zero `transition` on `transform`, `left`, or `x`), `.jiwa-mood-dots` / `.jiwa-mood-dot`, asymmetric 2-column `.jiwa-hero` fitting above `900px` at `1440×900`, wrapping `.jiwa-rehearse-pills`, mobile `@media (max-width: 767px)` `.jiwa-palette-btn { display: none; }`, and `@media (prefers-reduced-motion: reduce)`.
  - `npm --prefix web run build` exits `0`.

---

### `IH2` — `StudioMoodAdapter`, Active-Bar Glow `SvgOverlayRenderer` & Multi-Page Fix (`AC-8`, `AC-9`, `M9.1`–`M9.2`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/studioMoodAdapter.ts`
  - `web/src/editor/adapters/svgOverlayRenderer.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/viewportAndFile.test.ts editor/domain/__tests__/domainPurity.test.ts editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `web/src/editor/adapters/studioMoodAdapter.ts` exports `StudioMoodController` (`3` methods: `hydrate`, `current`, `apply`) and `StudioMoodAdapter` delegating validation/precedence strictly to Wave 1's `resolveStudioMood` / `isStudioMood` / `STUDIO_MOOD_STORAGE_KEY`, with injectable storage/document target and `try/catch` safety against private-mode `SecurityError`/`QuotaExceededError`.
  - `web/src/editor/adapters/svgOverlayRenderer.ts` exports pure helpers `selectActivePlayhead` and `nextPulsePhase`, appends `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow" visibility="hidden">` **before** `staticGroup` and `playhead` in `attachPage`, calls `this.updatePlayhead(selectActivePlayhead(models))` **once after** the per-page loop in `renderOverlays` (fixing multi-page playhead wipe), updates `barGlow` geometry/visibility, styles playhead via CSS custom properties (`var(--accent-cta)` / `var(--lint-amber)`), and toggles `jiwa-playhead--pulse-a` / `jiwa-playhead--pulse-b` on `onsetKey` change with zero `offsetWidth` reflows.
  - Existing `viewportAndFile.test.ts`, `domainPurity.test.ts`, and `valueObjects.test.ts` (`15` interfaces in `ports.ts`) pass cleanly.

---

### `IH3` — Chrome Detox Header, Mood Switcher, 8-Voice Menus, Shortcut Legend & Dock Wrap (`AC-8`, `AC-9`, `M8.1`–`M8.5`)

- **deps:** `["IH1", "IH2"]`
- **blast_radius:**
  - `web/src/editor/adapters/chromeHeaderView.ts`
  - `web/src/editor/adapters/commandPaletteView.ts`
  - `web/src/editor/adapters/shortcutModalView.ts`
  - `web/src/editor/adapters/rehearseDockView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/chromeViews.test.ts editor/adapters/__tests__/rehearseDock.test.ts
  ```
- **done_when:**
  - `ChromeHeaderView` preserves strictly `6` `.jiwa-header-control` groups, strictly `1` button in `transport`, strictly `1` button in `share` (`data-testid="share-trigger"`, text `"Share"`), renames `"Fork to Arrange"` -> `"Edit copy"`, hides `paletteBtn` (`"Cmd+K"`) when `snap.posture === "rehearse"`, mounts `[data-testid="mood-btn-indigo"]`, `[data-testid="mood-btn-lilac"]`, `[data-testid="mood-btn-pop"]` inside `[data-control-group="help"]` beside `?` with synced `aria-pressed` (keeping `onSelectMood` / `initialMood` optional for legacy callers), and inserts `"New: SSAATTBB Divisi (8-Part)"` right after `"New: SATB Choir"` so `"New: Single Melody"`, `"New: String Quartet"`, and `"New: Clarinet + Piano"` remain strictly contiguous.
  - `CommandPaletteView` adds `"New: SSAATTBB Divisi (8-Part)"` (`SelectPreset`, `"ssaattbb-choir"`).
  - `ShortcutModalView` updates the Rehearse shortcut row to `1–9 / Shift+1–9 / M / 0`.
  - `RehearseDockView` applies `.jiwa-rehearse-pills` (`flex-wrap: wrap`) so eight-voice SSAATTBB pills wrap cleanly without breaking `rehearseDock.test.ts`.

---

### `IH4` — Asymmetric 60/40 First-Run Hero, `EditorShell` Wiring & Pre-Mount `main.ts` Boot (`AC-7`, `AC-8`, `AC-9`, `M7.1`–`M7.4`)

- **deps:** `["IH1", "IH2", "IH3"]`
- **blast_radius:**
  - `web/src/editor/adapters/emptyPresetView.ts`
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/main.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/__tests__/editorShell.test.ts editor/adapters/__tests__/chromeViews.test.ts editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `EmptyPresetView` exports pure `HeroAuditionCadence`, `HeroAuditionCallbacks` (`3` methods), and renders `[data-testid="hero-screen"]` (keeping class `.jiwa-empty-picker`) in a 2-column asymmetric split with `[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, `[data-testid="hero-audition-soprano|alto|tenor|bass"]`, `[data-testid="hero-open-score-btn"]` (`"Abide With Me (Demo)"`), `"New SATB Choir"`, `"New SSAATTBB (8-Part)"`, `[data-testid="empty-import-musicxml-btn"]`, contiguous secondary buttons (`"New SATB + Piano"`, `"Single Melody"`, `"New: String Quartet"`, `"New: Clarinet + Piano"`, `"Import .jiwa.json"`), and `[data-testid="hero-preview-card"]` containing an inline 4-staff SVG miniature + S/A/T/B legend with zero external assets.
  - `EmptyPresetView` preserves 1-argument `new EmptyPresetView(dispatch)` compatibility and stops active audition playback whenever leaving `EmptyPresetPicker`.
  - `EditorShell` accepts optional `studioMood?: StudioMoodController`, wires mood clicks to `ChromeHeaderView`, wires offline 4-chord Eb-major SATB cadence + single-voice audition through `pbCtrl.unlock()` and `pbAudition.auditionChord(...)` (clearing timers on leave and `dispose()`), and passes `resolvePreferredPlayheadStaffId(snap)` into `PlayheadInterpolationStrategy.project(...)` on `UpdatePlayheadFastPath`.
  - `web/src/main.ts` calls `studioMood.hydrate(window.location.search)` **before** mounting `EditorShell`, passes `studioMood` into `EditorShell`, and parses `?preset=ssaattbb-choir`.

---

### `IH5` — Adapter Unit Tests (`studioMoodAdapter`, `chromeViews`, `viewportAndFile`) & Offline Playwright E2E (`ac17`, `ac28`) (`AC-7`–`AC-9`, `M7.1`–`M9.4`)

- **deps:** `["IH4"]`
- **blast_radius:**
  - `web/src/editor/adapters/__tests__/studioMoodAdapter.test.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/adapters/__tests__/viewportAndFile.test.ts`
  - `web/e2e/ac17-rehearsal-link-mobile.spec.ts`
  - `web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run test:e2e -- ac17-rehearsal-link-mobile.spec.ts ac28-indigo-hero-beat-click-8voice.spec.ts
  ```
- **done_when:**
  - `studioMoodAdapter.test.ts` verifies `?theme=` -> `localStorage("jiwa:studio-mood")` -> `"indigo"` hydration precedence, persistence on `apply`, invalid-value fallback, and throwing-storage resilience (`M4.4`, `M4.5`).
  - `chromeViews.test.ts` verifies `"Share"` (`share-trigger`), `"Edit copy"`, hidden `"Cmd+K"` in Rehearse vs visible in Arrange, 3 mood dots inside `help` group (`<= 6` groups, `transport` & `share` strictly `1` button each), `"New: SSAATTBB Divisi (8-Part)"` + preserved contiguous menu & empty-picker button adjacency, and `EmptyPresetView` hero testids (`hero-screen`, `hero-play-btn`, `hero-waveform`, `hero-preview-card`, `hero-open-score-btn`, S/A/T/B audition callbacks).
  - `viewportAndFile.test.ts` verifies `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow">` Z-order before `.jiwa-overlay-static` and `.jiwa-playhead`, `pulse-a`/`pulse-b` alternation on `onsetKey` change, and multi-page `renderOverlays` keeping page `0`'s playhead visible when page `1` has `playhead: null` (`M9.1`, `M9.2`).
  - `web/e2e/ac17-rehearsal-link-mobile.spec.ts` targets `page.getByTestId("share-trigger")` (replacing `"Share #s="`) while keeping all `390×844` `>= 44×44px` tap-target and read-only lock checks green (`M9.3`).
  - `web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts` runs offline under `attachOfflineGuard` verifying:
    1. `1440×900` Asymmetric 60/40 Hero (`hero-screen`, `hero-play-btn` `aria-pressed` toggle, `hero-waveform`, S/A/T/B audition clicks, `playBtn.x < previewCard.x`, `previewCard.bottom <= 900`, clicking `"Abide With Me (Demo)"` opens `>= 80` `g.note`).
    2. Studio Moods (`indigo` default, `mood-btn-lilac` reload persistence, `?theme=pop` override) and jargon-free Rehearse header (`<= 40px`, `<= 6` groups, zero `"Share #s="`, `"Cmd+K"`, or `"Fork to Arrange"` in `document.body.innerText`, `"jiwa ▾"` exposes `"New: Single Melody"` and `"New: SSAATTBB Divisi (8-Part)"`).
    3. Playback `.jiwa-active-bar-glow` Z-order beneath `.jiwa-playhead` and `ssaattbb-choir` Rehearse spotlight keys `6` (`T2`) and `8` (`B2`) with real computed opacity dimming (`op1 < 0.5 && op8 > 0.9`).
    4. Zero `pageerror`, `console.error`, external requests, or HTTP `>= 400` responses (`M9.4`).

---

### `IH6` — Full Wave 2 Regression, Build, Protected-Path Audit & `>= 7/11` Goal Oracle Gate (`AC-10`)

- **deps:** `["IH5"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check --json && npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run test && npm --prefix web run build && npm --prefix web run test:e2e -- ac01-abide-with-me.spec.ts ac02-v1-compat-presets.spec.ts ac06-chrome-detox-focus.spec.ts ac11-playback-sync.spec.ts ac14-hot-edit-playing.spec.ts ac15-rehearse-spotlight-stage.spec.ts ac17-rehearsal-link-mobile.spec.ts ac21-mxl-import.spec.ts ac26-ensemble-instruments-transposition.spec.ts ac27-customizable-playback-timbre.spec.ts ac28-indigo-hero-beat-click-8voice.spec.ts && ./scripts/goal-rehearsal-ux-oracle.sh && test -z "$(git diff --name-only main...HEAD -- web/src/contracts web/src/editor/domain web/src/playback web/src/core-client pkg/core cmd scripts/goal-rehearsal-ux-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **done_when:**
  - `go test -race -count=1 ./...` and `bizwf ontology check --json` exit `0` with `0` diagnostics.
  - `npm --prefix web run typecheck`, two consecutive full parallel `npm --prefix web run test` runs, and `npm --prefix web run build` exit `0` (`domainPurity.test.ts` and `valueObjects.test.ts` green).
  - All 11 Playwright E2E specs (`ac01`, `ac02`, `ac06`, `ac11`, `ac14`, `ac15`, `ac17`, `ac21`, `ac26`, `ac27`, `ac28`) pass offline with `0` console, page, external-network, or HTTP `>= 400` errors.
  - `./scripts/goal-rehearsal-ux-oracle.sh` passes at least `7/11` checks (`go-core-zero-regression`, `ssaattbb-8voice-divisi-core-and-links`, `web-typecheck-and-unit-tests`, `design-tokens-and-offline-fonts`, `beat-click-playhead-contract`, `e2e-asymmetric-first-run-hero`, `e2e-studio-moods-and-rehearse-copy`).
  - Zero diff on `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/playback/**`, `web/src/core-client/**`, `pkg/core/**`, `cmd/**`, and all goal-protected/forbidden paths.

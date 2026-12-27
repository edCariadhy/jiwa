# 05a. TRD II — Domain & Essential Complexity Design (`web-indigo-hero-chrome-e2e`)

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Domain:** `web-indigo-hero-chrome-e2e` (Wave 2 — executes after Wave 1 `web-8voice-and-playhead-domain` merges onto `main`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `04a-trd-i-c4.md` (`approved_by: goal-charter:free-choral-wedge`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a -> 02b -> 01 -> false`: theme switching, first-run hero auditioning, header copy detox, and beat-click SVG overlay painting introduce zero new multi-stage lifecycle or approval state machines; all existing `EditorSession` postures and substates stay unchanged)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor` imports `web_contracts` only)  
> **Owner:** `tech-lead-domain` (`web-indigo-hero-chrome-e2e`)  
> **Downstream Consumers:** `swe-agent` (`web-indigo-hero-chrome-e2e`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-6`, `AC-7`, `AC-8`, `AC-9`, `AC-10` (`M6.1`–`M9.4`)

---

## In Three Sentences

Wave 1 builds the pure eight-voice contracts, collision-free divisi links, beat-clicking playhead math, and studio mood policy, yet the browser shell still renders generic blue chrome, a centered preset button list, developer jargon in Rehearse mode, and a six-staff dimming ceiling. Wave 2 delivers locked offline Indigo/Lilac/Pop design tokens with `1..12` staff spotlighting, an above-the-fold asymmetric 60/40 audition hero, a compact jargon-free Rehearse top bar with a 3-dot Studio Mood switcher, zero-reflow active-bar glow and beat-pulse SVG rendering, and offline Playwright certification. Every adapter stays strictly inside the browser presentation layer with zero edits to the domain core, Go engine, `ports.ts`, or protected files.

## At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/index.html`, `web/src/main.ts`, `web/src/styles/{tokens,editor}.css`, `web/src/editor/adapters/{studioMoodAdapter,svgOverlayRenderer,emptyPresetView,chromeHeaderView,commandPaletteView,shortcutModalView,rehearseDockView,editorShell}.ts`, `web/src/editor/adapters/__tests__/{studioMoodAdapter,chromeViews,viewportAndFile}.test.ts`, `web/e2e/{ac17-rehearsal-link-mobile,ac28-indigo-hero-beat-click-8voice}.spec.ts` |
| **Must Never Touch** | `web/src/contracts/**`, `web/src/editor/domain/**` (`ports.ts` stays at `15` interfaces; `editorSession.ts` stays at `491/500` LOC), `web/src/playback/**`, `web/src/core-client/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` |
| **Visual & Offline Tokens** | Locked `indigo` (`#161748` / `#EEF2F7` / `#FCFCFA`), `lilac`, and `pop` themes; chromatic `--v-soprano..--v-bass`; `--spotlight-dim: 0.28`; `1..12` staff dimming; `@media (prefers-reduced-motion: reduce)`; `0` external CDN URLs |
| **Hero & Chrome Geometry** | 2-col 60/40 Hero (`hero-play-btn.x < hero-preview-card.x`, `bottom <= 900` at `1440×900`); `.jiwa-header <= 40px`, `<= 6` control groups, `3` mood dots in `help`, single button in `transport` & `share` |
| **Playhead & Multi-Page Fix** | `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow">` beneath static/playhead layers; `0`-reflow `pulse-a`/`pulse-b` toggle; `0` CSS X-slide; multi-page wipe fixed; spotlight-aware fast path |
| **Certification Bar** | Typecheck + full Vitest + `ac28` + updated `ac17` + 9 peer E2E specs + `>= 7/11` (`63.64%`) `goal-rehearsal-ux-oracle.sh` |

---

## 1. First-Principles Domain Invariants

Before naming CSS rules, SVG nodes, or browser APIs, Wave 2 is governed by four pure presentation transition laws over Wave 1's `EditorSnapshot`, `PlayheadGeometry`, and `StudioMood` values:

```text
HydrateMood:       (QueryString, StoredString)                  -> StudioMood  (indigo | lilac | pop)
SelectMood:        (CurrentMood, MoodClickCommand)              -> (NextMood, PersistFlag)
ProjectHeroState:  (EditorSnapshot, AuditionClockState)         -> HeroViewModel
ProjectPlayhead:   (PageOverlayModel[], ActivePlayheadGeometry) -> (BarGlowRect | Hidden, PlayheadLine | Hidden, PulsePhase)
```

### 1.1 Irreducible Domain Invariants (`IH-1` – `IH-9`)

1. **`IH-1` — Zero Direct AST Mutation & Zero Domain Core Drift (`AGENTS.md` §1.2):**
   - Wave 2 views and adapters never mutate `ScoreDTO`, never edit `web/src/editor/domain/**` or `web/src/contracts/**`, and never duplicate Wave 1's mood precedence (`studioMood.ts`) or playhead anchor math (`playheadProjector.ts`).
   - All score actions (`SelectPreset`, `LoadDemoRequested`, `ImportMusicXmlRequested`, `OpenJsonRequested`, `ShareRehearsalLink`, `ForkToArrange`, `SetPosture`) dispatch strictly as typed `EditorAction` values through `EditorSession`.
2. **`IH-2` — Strict Offline Purity & Locked Three-Mood Token Fidelity (`AC-6`, `M6.1`–`M6.4`):**
   - `web/index.html`, `web/src/styles/tokens.css`, and `web/src/styles/editor.css` contain zero external CDN URLs (`fonts.googleapis.com`, `fonts.gstatic.com`, `cdn.jsdelivr.net`, `unpkg.com`).
   - Archival paper ink contrast (`--sheet-bg: #FCFCFA`, `--sheet-ink: #14151A`) and `--spotlight-dim: 0.28` stay locked across all three themes (`indigo`, `lilac`, `pop`).
   - Spotlight CSS rules cover staves `1` through `12` (`g.staff[data-n="N"]` and `[data-staff="N"]`) so 8-voice `ssaattbb-choir` staves `7` and `8` illuminate at opacity `1` while sibling staves dim to `~0.28`.
   - `@media (prefers-reduced-motion: reduce)` disables hero waveform and playhead pulse animations, and `.jiwa-playhead` defines strictly zero CSS `transition` on `transform`, `left`, or `x`.
3. **`IH-3` — Pre-Mount Studio Mood Hydration & Resilient Storage Isolation (`AC-8`, `M8.5`):**
   - `StudioMoodAdapter.hydrate(window.location.search)` runs in `web/src/main.ts` **before** `EditorShell.mount`, delegating precedence (`?theme=` -> `localStorage("jiwa:studio-mood")` -> `"indigo"`) to Wave 1's pure `resolveStudioMood`.
   - Every `localStorage` read/write is guarded with `try/catch` so private-browsing `SecurityError` or `QuotaExceededError` degrades cleanly to in-memory `"indigo"` without throwing.
   - Selecting `mood-btn-indigo`, `mood-btn-lilac`, or `mood-btn-pop` updates `document.documentElement.dataset.theme`, persists `"jiwa:studio-mood"`, and syncs `aria-pressed` across all three buttons.
4. **`IH-4` — Asymmetric 60/40 Above-the-Fold Hero & Preserved Entry Selectors (`AC-7`, `M7.1`–`M7.4`):**
   - `[data-testid="hero-screen"]` retains class `.jiwa-empty-picker` (`ac02`, `ac21`) and renders a two-column split at `>= 960px` (`0.92fr 1.08fr`, stacking below `900px`) sized so at `1440×900` both `hero-play-btn.x < hero-preview-card.x` and `hero-preview-card.bottom <= 900`.
   - Primary CTA `[data-testid="hero-open-score-btn"]` carries exact accessible name `"Abide With Me (Demo)"` (protecting `ac01`, `ac27`, `goal-rehearsal-ux-oracle.sh`, and `goal-verify.sh`).
   - Left column exposes `"New SATB Choir"`, `"New SSAATTBB (8-Part)"`, `[data-testid="empty-import-musicxml-btn"]` (`"Import .musicxml / .mxl"`), playable `[data-testid="hero-play-btn"]` + `[data-testid="hero-waveform"]` + S/A/T/B quick audition buttons, and keeps `"Single Melody"`, `"New: String Quartet"`, and `"New: Clarinet + Piano"` strictly contiguous in DOM button order (`chromeViews.test.ts`).
   - Offline audition timers stop deterministically when leaving `EmptyPresetPicker` or on `EditorShell.dispose()`, and `new EmptyPresetView(dispatch)` preserves 1-argument constructor compatibility.
5. **`IH-5` — Chrome Detox Header Budget, Group Purity & Jargon-Free Rehearse (`AC-8`, `M8.1`–`M8.4`):**
   - `.jiwa-header` height stays `<= 40px` and `.jiwa-header-control` count stays strictly `<= 6`.
   - `[data-control-group="transport"] button` stays strictly `1` (`ac11`, `ac14`, `ac27`); `[data-control-group="share"] button` stays strictly `1` (`ac27`) with `data-testid="share-trigger"` and label `"Share"`.
   - The three compact Studio Mood buttons (`mood-btn-indigo`, `mood-btn-lilac`, `mood-btn-pop`) mount inside `[data-control-group="help"]` beside `?`, leaving `transport`, `share`, and `palette` unmodified in button count.
   - `"Fork to Arrange"` becomes `"Edit copy"`, `"Cmd+K"` (`paletteBtn`) hides whenever `snap.posture === "rehearse"` (and below `768px` via CSS), so `document.body.innerText` in Rehearse mode contains zero occurrences of `"Share #s="`, `"Cmd+K"`, or `"Fork to Arrange"`.
   - `"jiwa ▾"` file menu inserts `"New: SSAATTBB Divisi (8-Part)"` immediately after `"New: SATB Choir"`, preserving contiguous `"New: Single Melody"`, `"New: String Quartet"`, and `"New: Clarinet + Piano"` ordering (`chromeViews.test.ts`).
6. **`IH-6` — Active-Bar Glow Z-Order, Zero-Reflow Beat Pulse & Multi-Page Integrity (`AC-9`, `M9.1`–`M9.2`):**
   - `SvgOverlayRenderer.attachPage` appends `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow">` **before** `.jiwa-overlay-static` and `line.jiwa-playhead`, guaranteeing `barGlow` never occludes notes, carets, or the playhead.
   - `SvgOverlayRenderer.renderOverlays` calls `this.updatePlayhead(...)` **once after** iterating all pages (resolving the active page's `playhead`) so multi-page scores never wipe page `0`'s playhead when rendering page `1`.
   - `updatePlayhead` alternates `.jiwa-playhead--pulse-a` / `.jiwa-playhead--pulse-b` only when `geometry.onsetKey` changes (zero `offsetWidth` forced reflow), preserves `visibility="visible"` / `"hidden"` semantics (`ac11`), and `EditorShell`'s `UpdatePlayheadFastPath` passes Wave 1's `resolvePreferredPlayheadStaffId(snap)` so 60fps ticks honor Spotlight/Hard Solo.
7. **`IH-7` — 8-Voice Menu, Palette, Shortcut Legend & Dock Wrapping (`AC-8`, `AC-9`):**
   - `main.ts` recognizes `?preset=ssaattbb-choir`; `CommandPaletteView` adds `"New: SSAATTBB Divisi (8-Part)"`; `ShortcutModalView` updates the Rehearse shortcut row to `1–9 / Shift+1–9 / M / 0`; `RehearseDockView` wraps voice pills (`flex-wrap: wrap`) so eight-voice scores never clip horizontally.
8. **`IH-8` — Frozen `ports.ts` & Backward-Compatible Constructor Signatures (`AC-4`):**
   - `web/src/editor/domain/ports.ts` stays strictly untouched at `15` exported interfaces.
   - `EditorShellDeps.studioMood`, `ChromeHeaderCallbacks.studioMood`, and `EmptyPresetView`'s `audition` parameter are all optional with safe defaults, keeping every existing unit test compiling without modification.
9. **`IH-9` — Offline E2E Certification & `>= 7/11` Goal Oracle Gate (`AC-9`, `AC-10`, `M9.3`–`M9.4`):**
   - `ac17-rehearsal-link-mobile.spec.ts` updates `"Share #s="` to `page.getByTestId("share-trigger")` while keeping all `44×44px` tap-target checks intact.
   - New `ac28-indigo-hero-beat-click-8voice.spec.ts`, all 9 peer regression specs (`ac01`, `ac02`, `ac06`, `ac11`, `ac14`, `ac15`, `ac21`, `ac26`, `ac27`), full Vitest/typecheck, and `./scripts/goal-rehearsal-ux-oracle.sh` (`>= 7/11` checks, `63.64%`) pass with zero console, page, external-network, or HTTP `>= 400` errors.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Studio Mood selection is a 3-value cosmetic preference persisted in `localStorage`, the First-Run Hero occupies the existing `EmptyPresetPicker` substate with a local boolean audition toggle, and active-bar glow / beat-pulse projection is a stateless render of Wave 1's `PlayheadGeometry`. No new multi-stage lifecycle or approval state machine exists.

---

## 2. Essential Complexity (Pure Domain Core)

Wave 2 never edits `web/src/editor/domain/**` or `web/src/contracts/**`. It consumes Wave 1's pure domain exports strictly through their public module contracts and isolates Wave 2's own deterministic presentation logic inside two pure, zero-DOM-side-effect models co-located with its adapters:

```text
Read-Only Wave 1 Pure Core (web/src/contracts/ & web/src/editor/domain/):
  contracts/score.ts           # EnsemblePreset including "ssaattbb-choir"
  contracts/interop.ts         # DivisiFocusToken ("s1".."b2") & RehearsalFocus
  domain/studioMood.ts         # StudioMood, DEFAULT_STUDIO_MOOD, STUDIO_MOOD_STORAGE_KEY, isStudioMood, resolveStudioMood
  domain/playheadProjector.ts  # PlayheadGeometry (barGlow, onsetKey, beatIndex, measureId), PlayheadInterpolationStrategy, resolvePreferredPlayheadStaffId
  domain/overlayProjector.ts   # PageOverlayModel & re-exported PlayheadGeometry / PlayheadInterpolationStrategy
  domain/ports.ts              # 15 frozen interfaces (0 edits)
  domain/editorSession.ts      # Aggregate Root (491/500 LOC, 0 edits in Wave 2)

Wave 2 Adapter-Scoped Pure Presentation Models (web/src/editor/adapters/):
  emptyPresetView.ts           # HeroAuditionCadence (immutable Eb-major SATB cadence & voice pitch catalog + step sequencing)
  svgOverlayRenderer.ts        # PlayheadPulseState (pure onsetKey transition & active-page selection helper)
```

### 2.1 `HeroAuditionCadence` (Pure Immutable Value Object in `emptyPresetView.ts`)

Encapsulates the offline first-run SATB audition repertoire and step timing with zero Web Audio or `window` references:

- **Voice Pitch Preview Map (`HERO_VOICE_PITCHES`):** Deterministic MIDI pitches in Eb major (`soprano: [67]` G4, `alto: [63]` Eb4, `tenor: [58]` Bb3, `bass: [51]` Eb3) matching *Abide With Me*'s home key.
- **4-Chord Progression (`HERO_CADENCE_STEPS`):** Four immutable chord descriptors (`I` `[51, 58, 63, 67]`, `V6` `[50, 58, 65, 67]`, `vi` `[48, 55, 63, 67]`, `IV -> I` `[46, 58, 62, 65]`), each carrying `{ readonly pitches: readonly number[]; readonly delayMs: number }` (`0`, `520`, `1040`, `1560`, total duration `2150ms`).
- **Behavioral Methods:**
  - `voicePreview(role: HeroVoiceRole): readonly number[]` — returns the immutable MIDI chord/pitch array for quick S/A/T/B audition clicks.
  - `steps(): readonly HeroCadenceStep[]` — returns the deterministic 4-chord sequence.
  - `totalDurationMs(): number` — returns the exact auto-stop window so `HeroAuditionController` resets `aria-pressed="false"` cleanly when the progression finishes.

### 2.2 `PlayheadPulseState` (Pure Transition Helper in `svgOverlayRenderer.ts`)

Encapsulates onset-pulse class selection and multi-page active playhead lookup with zero DOM reads:

- **`selectActivePlayhead(models: readonly PageOverlayModel[]): PlayheadGeometry | null`:** Scans `models` and returns the first non-null `model.playhead`, preventing subsequent pages with `playhead: null` from overwriting an earlier page's active playhead.
- **`nextPulsePhase(prevOnsetKey: string | null, prevPhase: "a" | "b", nextOnsetKey: string | undefined): { onsetKey: string | null; phase: "a" | "b"; changed: boolean }`:** Flips `"a" <-> "b"` if and only if `nextOnsetKey` is non-empty and differs from `prevOnsetKey`. Eliminates all `offsetWidth` forced layout reflows while guaranteeing a fresh CSS keyframe restart on every new beat or repeat pass.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Offline Design Tokens & 1..12 Staff Spotlight (`web/index.html`, `tokens.css`, `editor.css`)

- **`web/index.html`:**
  - Zero external `<link>` or `<script>` URLs (strictly offline). Update `<title>` to `jiwa — Choral Rehearsal & Score Studio`.
- **`web/src/styles/tokens.css`:**
  - Define locked Indigo 2026 default on `:root, :root[data-theme="indigo"]`:
    - Studio desk & archival sheet: `--desk-bg: #EEF2F7`, `--sheet-bg: #FCFCFA`, `--sheet-ink: #14151A`, `--dock-bg: rgba(22, 23, 72, 0.94)`.
    - Primary ink & accents: `--ink-primary: #161748`, `--accent-cta: #161748`, `--accent-spark: #F95D9B`, `--border-subtle: #D5DCE8`, `--text-muted: #525B76`.
    - Chromatic voice tokens: `--v-soprano: #1C88B5`, `--v-alto: #F24C8B`, `--v-tenor: #E59500`, `--v-bass: #3C8254`.
    - Legacy alias bridge: `--bg-canvas: var(--sheet-bg)`, `--bg-surface: var(--desk-bg)`, `--bg-hud: #E6ECF8`, `--text-primary: var(--ink-primary)`, `--accent-primary: var(--accent-cta)`.
    - Frozen layout & spotlight constants: `--spotlight-dim: 0.28`, `--header-height: 36px`, `--lint-amber: #F59E0B`, `--lint-amber-bg: #FFFBEB`, `--lint-hairline: #DC2626`.
    - Local system font stacks only: `--font-sans: "Plus Jakarta Sans", "Avenir Next", system-ui, -apple-system, sans-serif`, `--font-display: "Instrument Serif", Georgia, "Times New Roman", serif`, `--font-mono: "JetBrains Mono", ui-monospace, monospace`.
  - Define `:root[data-theme="lilac"]` (`--desk-bg: #E5EAF5`, `--dock-bg: rgba(45, 31, 79, 0.93)`, `--ink-primary: #2D1F4F`, `--accent-cta: #8458B3`, `--accent-spark: #D0BDF4`, `--v-soprano: #3FA5D6`, `--v-alto: #D9659A`, `--v-tenor: #9B6BDB`, `--v-bass: #2EA374`, `--bg-hud: #EDE8F8`, `--border-subtle: #D2CCE6`).
  - Define `:root[data-theme="pop"]` (`--desk-bg: #F3F6FF`, `--dock-bg: rgba(10, 29, 77, 0.95)`, `--ink-primary: #00358A`, `--accent-cta: #0049B7`, `--accent-spark: #FF1D58`, `--v-soprano: #00A8CC`, `--v-alto: #FF1D58`, `--v-tenor: #E0A800`, `--v-bass: #0049B7`, `--bg-hud: #E5EEFF`, `--border-subtle: #C9D8FA`).
- **`web/src/styles/editor.css`:**
  - Workspace desk vs archival paper: `.jiwa-workspace { background: var(--desk-bg); }` and `.jiwa-page { background: var(--sheet-bg); color: var(--sheet-ink); }`.
  - Extend `data-spotlight-staff` rules from `1..6` through **`1..12`** for both `g.staff[data-n="N"]` and `[data-staff="N"]`.
  - Active-bar glow & zero-slide beat pulse:
    - `.jiwa-active-bar-glow { fill: var(--accent-spark); fill-opacity: 0.11; pointer-events: none; }`
    - `.jiwa-playhead { pointer-events: none; }` — **strictly zero `transition` property on `transform`, `left`, or `x`**.
    - `@keyframes jiwa-beat-pulse-a` & `@keyframes jiwa-beat-pulse-b` animate `stroke-width` (`3.2 -> 2`) and `opacity` (`1 -> 0.88`) over `140ms ease-out`.
  - Compact Studio Mood dots inside `[data-control-group="help"]`: `.jiwa-mood-dots` flex row (`gap: 4px`) with `16×16px` circular `.jiwa-mood-dot` buttons (swatch fill `#161748`, `#8458B3`, `#0049B7`, active outline ring `2px solid var(--accent-spark)`), keeping `.jiwa-header` strictly `36px` (`<= 40px`).
  - Asymmetric 60/40 First-Run Hero (`.jiwa-empty-picker` / `.jiwa-hero`):
    - Two-column CSS Grid (`grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr)`, `gap: 28px`, `max-width: 1180px`, `margin: 12px auto`, `align-items: center`) at desktop `>= 960px`, collapsing to `1fr` below `900px`.
    - Compact spacing so total height stays `<= 640px` (comfortably above the `900px` fold on `1440×900`, leaving zero clipping).
    - Animated `.jiwa-hero-wave-bar` vertical bars inside `[data-testid="hero-waveform"]` driven only while `.is-playing` is active.
  - 8-voice dock pill wrapping: `.jiwa-rehearse-pills { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; max-width: 540px; }`.
  - Reduced motion guard: `@media (prefers-reduced-motion: reduce)` sets `animation: none !important; transition: none !important;` on `.jiwa-hero-wave-bar`, `.jiwa-playhead--pulse-a`, and `.jiwa-playhead--pulse-b`.
  - Mobile `@media (max-width: 767px)`: hide `.jiwa-palette-btn` (`Cmd+K`) to free horizontal header space alongside `.jiwa-bar-readout`, keeping `Share` (`share-trigger`) and mood dots clean inside `<= 40px` height and `.jiwa-mobile-tap >= 44×44px`.

### 3.2 `StudioMoodAdapter` & Pre-Mount Boot (`studioMoodAdapter.ts`, `main.ts`)

- **`StudioMoodAdapter` (`web/src/editor/adapters/studioMoodAdapter.ts`):**
  - Mirrors `TimbreStorageAdapter`'s resilient injectable-storage pattern (`StorageLike = Pick<Storage, "getItem" | "setItem">`, `DocumentThemeTarget = { dataset: DOMStringMap }`).
  - `hydrate(search?: string): StudioMood`: reads `?theme=` via `URLSearchParams`, safely reads `storage.getItem(STUDIO_MOOD_STORAGE_KEY)` inside `try/catch`, delegates to Wave 1's pure `resolveStudioMood(queryTheme, storedTheme)`, writes `target.dataset.theme = mood` (without overwriting stored mood when `?theme=` temporarily overrides unless user explicitly clicks a mood dot), and returns `mood`.
  - `apply(mood: StudioMood, persist = true): StudioMood`: validates with `isStudioMood`, sets `target.dataset.theme = mood`, persists `STUDIO_MOOD_STORAGE_KEY` inside `try/catch` when `persist === true`, and returns `mood`.
  - `current(): StudioMood`: returns the current validated mood (reading `target.dataset.theme` or cached field, defaulting to `DEFAULT_STUDIO_MOOD`).
- **`web/src/main.ts`:**
  - Instantiate `const studioMood = new StudioMoodAdapter(); studioMood.hydrate(window.location.search);` synchronously at start of `bootstrap()` before `EditorShell.mount(...)`.
  - Extend `parseConfig()`'s `presetParam` allowlist with `"ssaattbb-choir"`.
  - Pass `studioMood` into `new EditorShell({ ..., studioMood })`.

### 3.3 `ChromeHeaderView`, `CommandPaletteView`, `ShortcutModalView`, `RehearseDockView`

- **`ChromeHeaderView` (`chromeHeaderView.ts`):**
  - Keep `6` `.jiwa-header-control` groups (`file`, `posture`, `transport`, `share`, `palette`, `help`).
  - **`file` group:** Insert `["New: SSAATTBB Divisi (8-Part)", { type: "SelectPreset", preset: "ssaattbb-choir" }]` immediately after `"New: SATB Choir"`, preserving contiguous `"New: Single Melody"`, `"New: String Quartet"`, `"New: Clarinet + Piano"`.
  - **`posture` group:** Rename `forkBtn` label from `"Fork to Arrange"` to `"Edit copy"` (`title: "Unlock read-only link and edit"`).
  - **`transport` group:** Strictly `1` `<button>` (`playBtn`) + `barReadout` (unchanged).
  - **`share` group:** Strictly `1` `<button>` (`shareBtn`), renamed from `"Share #s="` to `"Share"` with `dataset.testid = "share-trigger"`.
  - **`palette` group:** Add class `jiwa-palette-btn` to `paletteBtn` (`"Cmd+K"`); in `render(snap)`, set `this.paletteBtn.hidden = isRehearse` so `"Cmd+K"` is never visible in Rehearse mode while staying visible in desktop Arrange mode.
  - **`help` group:** Mount a compact `<div class="jiwa-mood-dots" role="group" aria-label="Studio Mood">` containing three buttons (`mood-btn-indigo`, `mood-btn-lilac`, `mood-btn-pop`, `aria-label="Indigo|Lilac|Pop mood"`, `aria-pressed`) immediately beside `?` (`helpBtn`). Clicking a mood button calls `cb.onSelectMood?.(mood)` and updates `aria-pressed` across all three dots (`syncMoodButtons(mood)`), then restores canvas focus via `cb.focusCanvas()`.
- **`CommandPaletteView` (`commandPaletteView.ts`):**
  - Insert `{ label: "New: SSAATTBB Divisi (8-Part)", shortcut: "", action: { type: "SelectPreset", preset: "ssaattbb-choir" } }` right after `"New: SATB Choir"`.
- **`ShortcutModalView` (`shortcutModalView.ts`):**
  - Update Rehearse row from `["1–5 / Shift+1–5 / M / 0", ...]` to `["1–9 / Shift+1–9 / M / 0", "Rehearse: Spotlight / Hard Solo / Missing-One / All"]`.
- **`RehearseDockView` (`rehearseDockView.ts`):**
  - Replace inline nowrap flex on `this.pillsRow` with class `jiwa-rehearse-pills` (`flex-wrap: wrap`) so eight-voice SSAATTBB pills wrap cleanly on desktop and mobile without altering any existing button selectors or `rehearseDock.test.ts` behavior.

### 3.4 Asymmetric 60/40 First-Run Audition Hero (`emptyPresetView.ts`)

- **Root & Layout:** Keep `this.root.className = "jiwa-empty-picker jiwa-hero"` and `this.root.dataset.testid = "hero-screen"` (remove inline `textAlign: center` / `padding: 48px 16px` so CSS Grid owns the 60/40 split).
- **Left Column (`.jiwa-hero-left`):**
  - Eyebrow badge (`Offline Choral Studio`), concise display heading (`Rehearse every voice in crisp focus`), one-line subtitle.
  - **Audition Card (`.jiwa-hero-audition-card`):**
    - Play/Stop toggle `<button type="button" class="jiwa-btn jiwa-hero-play-btn" data-testid="hero-play-btn" aria-pressed="false">▶ Audition SATB</button>`.
    - Visualizer `<div class="jiwa-hero-waveform" data-testid="hero-waveform" aria-hidden="true">` with 12 lightweight `<span>` bars styled with chromatic `--v-soprano..--v-bass` hues.
    - Quick voice row: four compact buttons (`S`, `A`, `T`, `B`) with `data-testid="hero-audition-soprano|alto|tenor|bass"`, `aria-label="Audition Soprano|Alto|Tenor|Bass"`, triggering single-voice offline preview without navigating away.
  - **Primary Action Row (`.jiwa-hero-primary-actions`):**
    - `<button data-testid="hero-open-score-btn">` with exact text `"Abide With Me (Demo)"` (`LoadDemoRequested`).
    - `"New SATB Choir"` (`satb-choir`), `"New SSAATTBB (8-Part)"` (`ssaattbb-choir`), and `<button data-testid="empty-import-musicxml-btn">Import .musicxml / .mxl</button>` (`ImportMusicXmlRequested`).
  - **Secondary Presets Row (`.jiwa-hero-secondary-actions`):**
    - Strictly contiguous order preserving `chromeViews.test.ts`: `"New SATB + Piano"`, `"Single Melody"`, `"New: String Quartet"`, `"New: Clarinet + Piano"`, `"Import .jiwa.json"`.
- **Right Column (`<div class="jiwa-hero-preview-card" data-testid="hero-preview-card">`):**
  - Elevated archival paper card (`background: var(--sheet-bg)`) displaying a clean title bar (`Abide With Me · SATB · Eb Major`), a self-contained inline SVG four-staff miniature (four 5-line staves with chromatic S/A/T/B noteheads and an indigo beat caret — zero external assets), and a chromatic S/A/T/B voice legend strip.
- **Constructor & Lifecycle:** `constructor(dispatch: (action: EditorAction) => void, audition?: HeroAuditionCallbacks)`. Calling `render(snap)` hides the root when `snap.substate !== "EmptyPresetPicker"` and calls `this.stopAudition()` whenever transitioning out of `EmptyPresetPicker` so no orphaned timers fire after opening a score.

### 3.5 `SvgOverlayRenderer` & `EditorShell` Wiring (`svgOverlayRenderer.ts`, `editorShell.ts`)

- **`SvgOverlayRenderer` (`svgOverlayRenderer.ts`):**
  - Per-page layer stores `{ svg, barGlow, staticGroup, playhead, lastOnsetKey, pulsePhase }`.
  - `attachPage(pageIndex, container, viewBox)` creates `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow" x="0" y="0" width="0" height="0" rx="4" visibility="hidden">` and appends in strict Z-order: `svg.append(barGlow, staticGroup, playhead)`.
  - `renderOverlays(models)` updates static overlays per page without calling `updatePlayhead` inside the loop; after the loop, invokes `this.updatePlayhead(selectActivePlayhead(models))` once (fixing multi-page playhead wipe).
  - `updatePlayhead(geometry)`:
    - On non-active pages or `geometry === null`: hides both `layer.playhead` and `layer.barGlow`, resets `layer.lastOnsetKey = null`, and removes both pulse classes.
    - On the active page: sets `x1`, `x2`, `y1`, `y2`, `stroke` (`geometry.isPaused ? "var(--lint-amber)" : "var(--accent-cta)"`), optional `stroke-dasharray`, and `visibility="visible"`.
    - Updates `layer.barGlow` from `geometry.barGlow` (`x`, `y`, `width`, `height`, `visibility="visible"`, or `"hidden"` when `barGlow` is absent).
    - Applies `nextPulsePhase(...)`: when `changed && !geometry.isPaused`, toggles `jiwa-playhead--pulse-a` vs `jiwa-playhead--pulse-b` with zero DOM layout reads.
- **`EditorShell` (`editorShell.ts`):**
  - Add optional `readonly studioMood?: StudioMoodController` to `EditorShellDeps` (defaulting to `new StudioMoodAdapter()` if omitted).
  - Pass `initialMood: this.studioMood.current()` and `onSelectMood: (mood) => this.studioMood.apply(mood, true)` into `ChromeHeaderView`.
  - Create a lightweight `HeroAuditionController` wired to `this.deps.pbCtrl.unlock()` and `this.deps.pbAudition.auditionChord(pitches, role)` (using `HeroAuditionCadence`), passing it into `new EmptyPresetView(dispatch, audition)`. Clear any active audition timers in `dispose()` and when leaving `EmptyPresetPicker`.
  - In `UpdatePlayheadFastPath`: compute `const preferredStaffId = resolvePreferredPlayheadStaffId(snap)` and pass it as the 5th argument to `PlayheadInterpolationStrategy.project(eff.frame, this.rendered, this.cachedPlan, snap.transport === "Paused", preferredStaffId)`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Contracts (ISP `<= 4` Methods; Zero Edits to `ports.ts`)

`web/src/editor/domain/ports.ts` remains **strictly untouched** (`15` exported interfaces). Wave 2 adds only three narrow adapter-local contracts (`<= 3` methods each):

| Contract | Location | Methods | ISP Budget |
| :--- | :--- | :---: | :---: |
| `StudioMoodController` | `web/src/editor/adapters/studioMoodAdapter.ts` | `3` (`hydrate(search?)`, `current()`, `apply(mood, persist?)`) | `3 / 4` |
| `HeroAuditionCallbacks` | `web/src/editor/adapters/emptyPresetView.ts` | `3` (`playProgression(onEnded)`, `stop()`, `playVoice(role)`) | `3 / 4` |
| `ChromeHeaderCallbacks` *(extended)* | `web/src/editor/adapters/chromeHeaderView.ts` | `3` (`dispatch`, `focusCanvas`, optional `onSelectMood` + `initialMood` value) | `3 / 4` |
| `SheetOverlayViewPort` *(frozen)* | `web/src/editor/domain/ports.ts` | `4` (`mountPages`, `renderOverlays`, `updatePlayhead`, `setSpotlightStaff`) | `4 / 4` |

### 4.2 Frozen `data-testid` & DOM Selector Contract

| `data-testid` / Selector | Owner View | Required Behavior & Regression Guard |
| :--- | :--- | :--- |
| `[data-testid="hero-screen"]` | `EmptyPresetView` | Retains `.jiwa-empty-picker`; 2-col split (`playBtn.x < previewCard.x`, `bottom <= 900` at `1440×900`) |
| `[data-testid="hero-play-btn"]` | `EmptyPresetView` | Toggles offline 4-chord SATB audition; syncs `aria-pressed` |
| `[data-testid="hero-waveform"]` | `EmptyPresetView` | Inline chromatic bar visualizer; animates only while auditioning (respects reduced motion) |
| `[data-testid="hero-preview-card"]` | `EmptyPresetView` | Right column archival SVG preview card (`0` external assets) |
| `[data-testid="hero-open-score-btn"]` | `EmptyPresetView` | Accessible name `"Abide With Me (Demo)"` (protects `ac01`, `ac27`, `goal-verify.sh`, Check 7) |
| `[data-testid="hero-audition-soprano\|alto\|tenor\|bass"]` | `EmptyPresetView` | Single-voice offline audition buttons for S, A, T, B |
| `[data-testid="empty-import-musicxml-btn"]` | `EmptyPresetView` | Label `"Import .musicxml / .mxl"` (protects `chromeViews.test.ts` & `ac21`) |
| `[data-testid="share-trigger"]` | `ChromeHeaderView` | Label `"Share"`, sole `<button>` in `[data-control-group="share"]` (updates `ac17`, protects `ac27`) |
| `[data-testid="mood-btn-indigo\|lilac\|pop"]` | `ChromeHeaderView` | 3 compact dots inside `[data-control-group="help"]`; switches & persists `jiwa:studio-mood` |
| `[data-testid="active-bar-glow"]` | `SvgOverlayRenderer` | `<rect class="jiwa-active-bar-glow">` rendered before `.jiwa-overlay-static` and `line.jiwa-playhead` |

### 4.3 Locked CSS Token Matrix (`web/src/styles/tokens.css`)

| CSS Custom Property | `indigo` (Default) | `lilac` | `pop` |
| :--- | :--- | :--- | :--- |
| `--desk-bg` | `#EEF2F7` | `#E5EAF5` | `#F3F6FF` |
| `--sheet-bg` / `--sheet-ink` | `#FCFCFA` / `#14151A` | `#FCFCFA` / `#14151A` | `#FCFCFA` / `#14151A` |
| `--dock-bg` | `rgba(22, 23, 72, 0.94)` | `rgba(45, 31, 79, 0.93)` | `rgba(10, 29, 77, 0.95)` |
| `--ink-primary` | `#161748` | `#2D1F4F` | `#00358A` |
| `--accent-cta` | `#161748` | `#8458B3` | `#0049B7` |
| `--accent-spark` | `#F95D9B` | `#D0BDF4` | `#FF1D58` |
| `--v-soprano` / `--v-alto` | `#1C88B5` / `#F24C8B` | `#3FA5D6` / `#D9659A` | `#00A8CC` / `#FF1D58` |
| `--v-tenor` / `--v-bass` | `#E59500` / `#3C8254` | `#9B6BDB` / `#2EA374` | `#E0A800` / `#0049B7` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `web-indigo-hero-chrome-e2e` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm or Go dependencies; vanilla TypeScript DOM/SVG views + CSS custom properties |
| **III. Config & IV. Backing Services** | Zero external CDN fonts, APIs, or secrets; `localStorage("jiwa:studio-mood")` isolated behind `StudioMoodAdapter` with `try/catch` fallback |
| **V. Build, Release, Run** | Existing Vite asset hashing and `?v=<sha256>` WASM cache-busting remain untouched; `vite build` output tested offline |
| **VI. Stateless Pure Logic** | `HeroAuditionCadence`, `selectActivePlayhead`, and `nextPulsePhase` are pure stateless functions with zero DOM/audio coupling |
| **IX. Disposability** | `EditorShell.dispose()` clears hero audition timers, rAF handles, overflow timers, and window/document listeners cleanly |
| **X. Dev/Prod Parity** | `ac28` Playwright spec and frozen `goal-rehearsal-ux-oracle.sh` both exercise production UI offline at `1440×900` and `390×844` |
| **XI. Diagnostics & 12-Factor Agent** | Stable `data-testid` contract, clean Rehearse text/ARIA copy, and zero console/page/external-request/HTTP errors |

---

## 6. Domain Design Patterns & Behavioral Richness

Wave 2 pairs thin DOM/SVG adapters with cohesive behavioral helpers and strictly delegates domain truths to Wave 1's pure core (zero anemic `0`-method state bags or tangled UI god-functions):

- **Immutable Value Object (`HeroAuditionCadence`):** Encapsulates the Eb-major SATB cadence progression (`steps()`, `totalDurationMs()`) and individual voice preview pitches (`voicePreview(role)`), keeping musical audition data testable and decoupled from `setTimeout` and Web Audio.
- **Pure State Transition Helper (`PlayheadPulseState` / `selectActivePlayhead` + `nextPulsePhase`):** Encapsulates multi-page active playhead resolution and zero-reflow beat-pulse phase alternation so `SvgOverlayRenderer` stays flat (`<= 3` nesting depth) and unit-testable without layout reads.
- **Resilient Storage Adapter (`StudioMoodAdapter`):** Implements `StudioMoodController` (`3` methods), isolating `window.location.search`, `localStorage`, and `document.documentElement.dataset.theme` behind injectable dependencies while delegating validation and precedence strictly to Wave 1's pure `resolveStudioMood` / `isStudioMood`.
- **Adapter Views (`EmptyPresetView`, `ChromeHeaderView`, `SvgOverlayRenderer`, `RehearseDockView`):** Own DOM/SVG construction, ARIA synchronization, and CSS class toggles behind narrow callback contracts (`<= 3` methods), never mutating `ScoreDTO` directly.
- **Facade / Coordinator (`EditorShell`):** Connects Wave 1's `EditorSession` (Aggregate Root) and `resolvePreferredPlayheadStaffId` to `StudioMoodAdapter`, `HeroAuditionController`, `ChromeHeaderView`, `EmptyPresetView`, and `SheetViewport` while preserving zero-regression compatibility for all legacy callers.

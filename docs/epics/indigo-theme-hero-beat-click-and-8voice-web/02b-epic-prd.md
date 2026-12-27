# 02b. Epic PRD — `indigo-theme-hero-beat-click-and-8voice-web`

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: human`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(sidecar workflow flag; complete Indigo, Lilac, and Pop design tokens, Asymmetric Hero layout, Chrome Detox header, beat-click overlay, and accessibility specifications are frozen inline below so no separate Stage 3b wireframe artifact is needed)* | `state_diagram_needed: false` *(no new multi-stage lifecycle or approval state machine; existing session substates stay unchanged)*  
> **Planned Bounded Domains:** `web-8voice-and-playhead-domain` and `web-indigo-hero-chrome-e2e`  
> **Research Council Roster:** Product Manager, Software Architect, Frontend Design Systems Architect, Music Notation UX Engineer, Web Testing & WASM Reliability Engineer

---

## In Three Sentences

Although the core engine now supports eight-part divisi choir scores and exact part links, the web studio still uses generic blue chrome, slides its playback bar across measures, and collapses sibling voices together. This epic brings the locked indigo offline theme, a split first-run audition screen, a beat-clicking playback caret with active-bar glow, eight-voice web support, and reliable parallel unit tests. Every visual and behavioral change stays offline inside the browser layer while keeping existing shortcuts, saved scores, and the Go engine untouched.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance `free-choral-wedge` oracle from `2/11` (`18.18%`) to `>= 7/11` (`63.64%`) |
| **Visual System** | Locked offline Indigo 2026 default plus Lilac and Pop moods, zero external fonts |
| **Playhead Feel** | Crisp beat-clicking caret with spotlight-aware anchor snapping and active-bar glow |
| **8-Voice Web** | Collision-free divisi link codec, `1..9` shortcuts, non-overlapping stage arc, `1..12` dimming |
| **Structural Caps** | Keep session aggregate at `491/500` lines and `ports.ts` at `15` interfaces |
| **Out of Scope** | Go core edits, Rehearse Dock loop stepper, Share Sheet UI, WAV stem export |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

In goal `free-choral-wedge`, `jiwa` currently passes **2 of 11** oracle checks (`18.18%`). Epic 1 delivered eight-voice divisi scores and collision-free rehearsal link codecs inside the Go engine, leaving five web-layer gaps that block five additional oracle checks:

1. **Legacy blue chrome and incomplete dimming:** The stylesheet still uses generic SaaS blue with no Studio Mood switcher, no chromatic voice tokens, no reduced-motion guard, and CSS spotlight rules that stop at staff 6.
2. **Eight-voice collisions in the web layer:** TypeScript contracts lack the eight-part choir preset and divisi focus tokens, rehearsal link resolution collapses sibling parts like `S2` into `S1`, default stage coordinates overlap sibling pairs, and Rehearse shortcuts stop at digit `5`.
3. **Sliding playhead without measure highlight:** The playhead projector linearly interpolates horizontal position across note progress and ignores the spotlighted staff, creating a floaty bar with no active-bar glow.
4. **Generic start screen and jargon in Rehearse mode:** The start screen displays a centered list of plain buttons instead of an interactive audition split, and the Rehearse top bar still exposes developer strings like `"Share #s="`, `"Cmd+K"`, and `"Fork to Arrange"`.
5. **Flaky parallel unit test runs:** The CLI-versus-WASM parity test suite runs heavy subprocesses under a 5-second default timeout and strict local latency budgets, causing intermittent failures under parallel Vitest workers.

### Concrete Worked Example (First-Run Audition, Mood Switching & 8-Voice Rehearsal)

1. **Audition before opening a score:** Choir director "Nadia" visits `jiwa` on a 1440×900 laptop offline and sees the split Indigo start screen with an instant SATB audition card on the left and a live score preview on the right.
2. **Preview voices and open the demo:** Nadia taps **Audition SATB** to hear a four-chord offline cadence, taps **A** to isolate an Alto preview pitch, and clicks **Abide With Me (Demo)** to open the full engraved four-part score with over 80 rendered notes.
3. **Test moods in a clean Rehearse bar:** Nadia presses backslash (`\`) to enter Rehearse mode—the compact top bar hides `"Cmd+K"`, displays **Share** and **Edit copy**, and lets Nadia switch from **Indigo** to **Lilac** with persistence across reload.
4. **Watch the playhead click on every beat:** Nadia presses **Space** to play; a soft active-bar glow illuminates measure 1 while the playhead caret snaps crisply onto each note onset without sliding between beats.
5. **Rehearse an eight-part divisi choir:** Nadia opens **New: SSAATTBB Divisi (8-Part)** from the `jiwa ▾` file menu, enters Rehearse mode, and presses **6** (`T2`) or **8** (`B2`) to spotlight that exact divisi staff while all seven other staves dim cleanly.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 2 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Nadia")** | Desktop browser, often offline | Audition repertoire quickly, rehearse 4-part and 8-part divisi, and share jargon-free links | Split audition hero, Indigo studio moods, clean Rehearse bar, 8-voice divisi web support |
| **Choir Singer ("Rafi")** | Laptop or tablet in rehearsal | Lock onto an exact divisi line (`S2`, `T2`, `B2`) with clear beat rhythm | Beat-clicking caret, active-bar glow, `1..9` voice keys, `1..12` staff spotlight dimming |

### North-Star Measurable Exit Criteria

1. **Green Typecheck & Stabilized Unit Suite:** `npm --prefix web run typecheck` and `npm --prefix web run test` pass deterministically across repeated full runs, including beat-click snapping, 8-voice divisi codec, `1..9` shortcuts, Studio Mood hydration, and stabilized parity tests.
2. **Offline Playwright Certification:** New and existing offline Playwright specs pass at `1440×900` and `390×844` with zero console, page, external-network, or HTTP errors.
3. **Oracle Milestone (`>= 7/11` Checks):** `./scripts/goal-rehearsal-ux-oracle.sh` passes at least `7/11` checks (`63.64%`), covering Checks 1, 2, 3, 4, 5, 7, and 8 with zero Go core or WASM regressions and zero protected-path edits.

---

## 2. Research Council Decisions (Resolving All 9 Empirical Traps)

Every decision below was audited line-by-line against `pkg/core/score/**`, `web/src/**`, `web/e2e/**`, and the frozen oracle script. Zero Go code edits are required because Epic 1 and `cmd/jiwa-wasm` already support `"ssaattbb-choir"` and lowercase divisi focus tokens.

### Decision 1: Locked Offline Palette, Chromatic Voice Tokens & 1..12 Spotlight

All themes preserve archival engraving contrast (`--sheet-bg: #FCFCFA`, `--sheet-ink: #14151A`) on a calm studio desk with **zero external CDN links or webfont imports** in `web/index.html` or CSS. Use crisp local system font stacks (`"Plus Jakarta Sans", "Avenir Next", system-ui, -apple-system, sans-serif` plus serif display fallback).

#### Locked Theme Token Table (`web/src/styles/tokens.css`)

| CSS Token | `indigo` (Default) | `lilac` | `pop` |
| :--- | :--- | :--- | :--- |
| `--desk-bg` | `#EEF2F7` | `#E5EAF5` | `#F3F6FF` |
| `--dock-bg` | `rgba(22, 23, 72, 0.94)` | `rgba(45, 31, 79, 0.93)` | `rgba(10, 29, 77, 0.95)` |
| `--ink-primary` | `#161748` | `#2D1F4F` | `#00358A` |
| `--accent-cta` | `#161748` | `#8458B3` | `#0049B7` |
| `--accent-spark` | `#F95D9B` | `#D0BDF4` | `#FF1D58` |
| `--v-soprano` | `#1C88B5` | `#3FA5D6` | `#00A8CC` |
| `--v-alto` | `#F24C8B` | `#D9659A` | `#FF1D58` |
| `--v-tenor` | `#E59500` | `#9B6BDB` | `#E0A800` |
| `--v-bass` | `#3C8254` | `#2EA374` | `#0049B7` |

- **Legacy alias mapping:** Map existing semantic variables (`--bg-canvas: var(--sheet-bg)`, `--bg-surface: var(--desk-bg)`, `--text-primary: var(--ink-primary)`, `--accent-primary: var(--accent-cta)`) so every existing view adopts the active mood automatically.
- **Spotlight dimming parity:** Keep `--spotlight-dim: 0.28` on `:root` (`ac15` asserts `~0.28` opacity on dimmed staves) and extend `data-spotlight-staff` CSS rules in `web/src/styles/editor.css` from staves `1..6` through `1..12` for both Verovio `g.staff[data-n="N"]` and `[data-staff="N"]`.
- **Reduced motion & zero X-slide:** Add `@media (prefers-reduced-motion: reduce)` disabling waveform and playhead pulse animations, and strictly forbid any CSS `transition` on `transform`, `left`, or `x` for `.jiwa-playhead`.

### Decision 2: Pure Studio Mood Hydration & Persistence

- **Resolution precedence:** Resolve initial theme in strict order: `?theme=indigo|lilac|pop` query parameter, then `localStorage.getItem("jiwa:studio-mood")`, falling back to `"indigo"`.
- **Clean purity boundary:** Place pure parsing and precedence logic inside `web/src/editor/domain/studioMood.ts` (zero DOM globals) and wrap `localStorage` plus `document.documentElement.dataset.theme` in `web/src/editor/adapters/studioMoodAdapter.ts` with `try/catch` storage fallback.
- **Zero flash on boot:** Hydrate the theme in `web/src/main.ts` before mounting the shell, and wire clicking `mood-btn-indigo`, `mood-btn-lilac`, or `mood-btn-pop` to update `dataset.theme` and persist to `jiwa:studio-mood`.

### Decision 3: Chrome Detox Budget, Copy Cleanup & Strict Selector Safety

Empirical audit uncovered four strict selector invariants across existing E2E and unit tests that govern the top bar:

1. **Six-group and 40px budget:** Keep `.jiwa-header` height `<= 40px` and `.jiwa-header-control` count strictly `<= 6`.
2. **Safe mood-button mount (`help` group):** Existing tests enforce strictly one `<button>` inside `transport` (`ac11`, `ac14`, `ac27`) and strictly one `<button>` inside `share` (`ac27`), while `palette` holds `timbre-trigger`. Mount the three compact mood buttons (`mood-btn-indigo`, `mood-btn-lilac`, `mood-btn-pop`) inside `[data-control-group="help"]` beside `?`.
3. **Jargon removal including hidden announcements:** Rename `"Share #s="` to **Share** (`data-testid="share-trigger"`), rename `"Fork to Arrange"` to **Edit copy**, and hide `"Cmd+K"` in Rehearse mode and on mobile (`<= 767px`). Also update the aria-live announcement in `editorSession.ts` (line 144) from `"Fork to Arrange"` to `"Edit copy"` because screen-reader text appears in `document.body.innerText`.
4. **File menu adjacency preservation:** Add `"New: SSAATTBB Divisi (8-Part)"` to the `jiwa ▾` dropdown right after `"New: SATB Choir"`, keeping `"New: Single Melody"`, `"New: String Quartet"`, and `"New: Clarinet + Piano"` strictly contiguous as asserted by `chromeViews.test.ts`. Also add `"ssaattbb-choir"` to the URL `?preset=` parser in `web/src/main.ts` and the Command Palette.

### Decision 4: Asymmetric 60/40 First-Run Audition Hero & Offline Preview

- **Above-the-fold split layout (`>= 960px`):** Render `[data-testid="hero-screen"]` (retaining class `.jiwa-empty-picker` for `ac02` and `ac21`) as a two-column asymmetric grid (`0.92fr 1.08fr`, stacking to one column below `900px`) fitting cleanly inside `1440×900` so `hero-play-btn.x < hero-preview-card.x` and `hero-preview-card.bottom <= 900`.
- **Left column (Audition & Actions):** Crisp headline, one-line choral studio description, playable SATB Audition Card (`hero-play-btn`, animated `hero-waveform`, and S/A/T/B quick audition buttons), primary CTA `[data-testid="hero-open-score-btn"]` carrying accessible name `"Abide With Me (Demo)"`, plus `"New SATB Choir"`, `"New SSAATTBB (8-Part)"`, and `"Import .musicxml / .mxl"` (`empty-import-musicxml-btn`). Place secondary template buttons (`New SATB + Piano`, `Single Melody`, `New: String Quartet`, `New: Clarinet + Piano`, `Import .jiwa.json`) in a compact row preserving exact adjacency for existing tests.
- **Right column (Live Preview Card):** Render `[data-testid="hero-preview-card"]` as an elevated archival preview card featuring an inline SVG four-staff miniature of *Abide With Me* and a chromatic S/A/T/B legend with zero external assets.
- **Offline chord audition:** Pass optional audition callbacks to `EmptyPresetView` (preserving one-argument constructor compatibility for unit tests). In `EditorShell`, unlock Web Audio and invoke `pbAudition.auditionChord(...)` with built-in offline `"choir-aah"` synthesis to play a short four-chord E-flat cadence on **Audition SATB** or single pitches on S/A/T/B clicks, stopping timers automatically when leaving the start screen or disposing.

#### Frozen Hero & Header `data-testid` Contract

| `data-testid` | Host View | Behavior & Compatibility |
| :--- | :--- | :--- |
| `hero-screen` | `EmptyPresetView` | Keeps `.jiwa-empty-picker` class; visible when `EmptyPresetPicker` active |
| `hero-play-btn` | `EmptyPresetView` | Toggles offline 4-chord SATB cadence; `aria-pressed` synced |
| `hero-waveform` | `EmptyPresetView` | Inline SVG/bar visualizer; animates while audition plays (respects reduced motion) |
| `hero-preview-card` | `EmptyPresetView` | Right column (`playBtn.x < previewCard.x`, bottom `<= 900` at `1440×900`) |
| `hero-open-score-btn` | `EmptyPresetView` | Accessible name `"Abide With Me (Demo)"` (protects `ac01` and `goal-verify.sh`) |
| `share-trigger` | `ChromeHeaderView` | Label `"Share"`, sole button in `[data-control-group="share"]` |
| `mood-btn-indigo` | `ChromeHeaderView` | Mounted in `help` group; applies and persists `"indigo"` |
| `mood-btn-lilac` | `ChromeHeaderView` | Mounted in `help` group; applies and persists `"lilac"` |
| `mood-btn-pop` | `ChromeHeaderView` | Mounted in `help` group; applies and persists `"pop"` |
| `active-bar-glow` | `SvgOverlayRenderer` | `<rect class="jiwa-active-bar-glow">` rendered beneath notes and playhead |

### Decision 5: 8-Voice Divisi Contracts, Collision-Free Links & Stage Geometry

- **Contracts (`score.ts`, `interop.ts`, `index.ts`):** Add `"ssaattbb-choir"` to `EnsemblePreset`. Expand `RehearsalFocus` to include lowercase divisi tokens (`"s1"` through `"b2"`) and explicit part IDs (`part:${string}`), matching Go Core's lowercase-only validator.
- **Collision-free decoding (`rehearsalState.ts`):** After empty/`"all"` checks, resolve focus in strict precedence: (1) exact `partId` match for `part:<id>` (never silently falling back to another part), (2) case-insensitive `part.shortName` match (`s1..b2`, `s/a/t/b`, `pno`), (3) classic role alias (`FOCUS_ALIAS_TO_ROLE`).
- **Collision-free encoding (`rehearsalState.ts`):** Emit compact role aliases when a part's role is unique in the score (`s`, `a`, `t`, `b`, `pno`). When multiple parts share a role, emit lowercase `shortName` if it is a unique divisi token (`s1..b2`), else `part:<partId>` when matching `^p_[1-9]\d*$`.
- **Non-overlapping 8-voice stage coordinates:** Leave `CHORAL_ARC_DEFAULTS` unchanged so 4-part SATB unit tests stay green. When sibling parts share a role, apply `DIVISI_ARC_DEFAULTS` (`s1/s2`, `a1/a2`, `t1/t2`, `b1/b2` spaced by `>= 0.16` horizontally so 22px bubbles never overlap) or deterministic horizontal fan-out for arbitrary duplicate roles.
- **Rehearse shortcuts & 8-voice audio pairing:** Expand `KeyIntentPolicy` Rehearse digit spotlight from `1..5` to `1..9` (`0` = Full Mix), matching `ev.code` (`Digit1..Digit9`), `ev.key` (`1..9`), and shifted symbols so real-keyboard `Shift+1..9` hard-solo works reliably. Update `PartProfileResolver` in `web/src/playback/core/mixAndStage.ts` to infer `s1..b2` and pair 8 vocal parts as `S, S, A, A, T, T, B, B` instead of `vocalIdx % 4`. Allow `.jiwa-rehearse-dock` voice pills to wrap cleanly (`flex-wrap: wrap`) so eight-voice scores never clip.

### Decision 6: Beat-Clicking Playhead Caret & Active-Bar Glow

- **Spotlight-aware snapping:** Extract pure beat-click logic into `web/src/editor/domain/playheadProjector.ts` (re-exported by `overlayProjector.ts`). Pass optional `preferredStaffId` derived from `rehearsal.mixState.focusedPartId` when Spotlight or Hard Solo is active in Rehearse mode, looking up active events in order: preferred staff, then `frame.activeEventId`, then first active staff entry.
- **Zero horizontal gliding:** When an `activeHit` exists, snap `x` strictly to `activeHit.anchorX` regardless of `progressInEvent` (`0.05` and `0.85` return identical `x`). When no `activeHit` exists, compute integer beat count from `measureSpan.durationSec / measureSpan.beatDurationSec` (default `4`) and quantize measure fallback to discrete beat steps.
- **Onset metadata & active-bar glow:** Extend `PlayheadGeometry` with optional fields `measureId?`, `barGlow?`, `onsetKey?`, and `beatIndex?` so existing callers remain type-compatible. Include repeat-pass span start time in `onsetKey` so repeated measures fire distinct beat pulses.
- **Zero-reflow SVG rendering & multi-page fix (`svgOverlayRenderer.ts`):** Paint `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow">` before static overlays and `.jiwa-playhead`, styled via CSS variables. Trigger beat pulse by alternating two CSS keyframe classes on `onsetKey` change (zero `offsetWidth` reflow, zero X transition). Fix the existing multi-page playhead wipe bug by invoking `updatePlayhead(...)` once after the per-page loop instead of inside it.

### Decision 7: Domain Purity (`<= 500` LOC) & `ports.ts` 15-Interface Ratchet

- **Zero net LOC on `editorSession.ts`:** `editorSession.ts` currently sits at `491/500` lines enforced by `domainPurity.test.ts`. Keeping Studio Mood in `studioMood.ts` + `studioMoodAdapter.ts`, reading `preferredStaffId` in `EditorShell` / `OverlayProjector`, and making only a same-line copy edit on line 144 keeps `editorSession.ts` strictly at `491` lines.
- **Zero edits to `ports.ts`:** `valueObjects.test.ts` enforces strictly `15` `export interface` blocks in `ports.ts` with at most `4` methods each. Carrying `barGlow` and `onsetKey` on `PlayheadGeometry` and passing `StudioMoodAdapter` directly to `EditorShell` requires zero changes to `ports.ts`.

### Decision 8: `gate2Parity.test.ts` Stabilization & Local WASM Skew Guard

Empirical diagnosis identified five root causes behind parallel Vitest flakiness in `web/src/core-client/__tests__/gate2Parity.test.ts`: default 5-second timeouts on 66-spawn CLI tests, `GOMAXPROCS` oversubscription, missing `maxBuffer` on replay helpers, missing `try/finally` WASM disposal plus unbounded poll loops, and unbuffered single-shot local latency/heap budgets.

- **Subprocess & lifecycle hardening:** Set explicit `30_000ms` / `60_000ms` test timeouts, pass `GOMAXPROCS: "1"` and `maxBuffer: CLI_MAX_BUFFER` to every CLI helper, pre-read WASM bytes once, enforce a 5-second boot deadline, and wrap every test body in `try { ... } finally { client.dispose(); await exitPromise; }`.
- **Parallel-safe regression gates:** Measure cold boot as the best of up to 3 isolated cold instantiations (`< 300ms`), use a unified `15ms` p95 latency ceiling across local and CI runs, and run a 200-cycle warm-up before measuring the 1,000-cycle steady-state heap delta (`< 15 MB`).
- **Stale local WASM guard:** Build a fresh temporary WASM binary alongside `cliBin` in `beforeAll` (or refresh `web/public/jiwa-core.wasm` cleanly during build/test) so parity tests never compare HEAD `jiwa-cli` against an older gitignored local WASM binary.

### Decision 9: E2E Regression Compatibility & New Epic 2 Spec

- **Update `ac17-rehearsal-link-mobile.spec.ts`:** Update line 7 from `"Share #s="` to `page.getByTestId("share-trigger")` while keeping all 44×44px mobile tap assertions intact.
- **Protect all 26 sibling E2E specs & live verify:** Preserve `"Abide With Me (Demo)"`, `"jiwa ▾"`, `"New: Single Melody"`, `.jiwa-empty-picker`, `<line class="jiwa-playhead">`, `data-spotlight-staff`, `--spotlight-dim: 0.28`, single-button `transport`/`share` groups, and `Control+k` in Arrange mode.
- **Add `web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts`:** Verify the Asymmetric 60/40 Hero above the fold, Indigo/Lilac/Pop mood switching and `?theme=pop` hydration, jargon-free Rehearse header, `.jiwa-active-bar-glow` during playback, and 8-voice `ssaattbb-choir` spotlight keys `6` and `8` with real CSS dimming under `offlineHarness`.

---

## 3. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `web-8voice-and-playhead-domain` | Support 8-voice `ssaattbb-choir` contracts, collision-free divisi links, stage coordinates, and `1..9` shortcuts |
| **US-2** | **P0** | `web-8voice-and-playhead-domain` | Snap playhead strictly to beat anchors with spotlight preference, beat-step fallback, and onset metadata |
| **US-3** | **P0** | `web-8voice-and-playhead-domain` | Stabilize `gate2Parity.test.ts` and add pure Studio Mood resolution under `<= 500` LOC purity caps |
| **US-4** | **P0** | `web-indigo-hero-chrome-e2e` | Ship locked Indigo, Lilac, and Pop offline tokens, chromatic voice colors, `1..12` dimming, and reduced motion |
| **US-5** | **P0** | `web-indigo-hero-chrome-e2e` | Deliver Asymmetric 60/40 First-Run Audition Hero, jargon-free Rehearse header, and Studio Mood switcher |
| **US-6** | **P0** | `web-indigo-hero-chrome-e2e` | Render active-bar glow + 0-reflow beat pulse, update `ac17`, and certify with offline Playwright E2E |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass/fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — 8-Voice Divisi Web Contracts, Links & Stage Geometry):** `EnsemblePreset` includes `"ssaattbb-choir"`, `RehearsalFocus` includes lowercase `"s1"`..`"b2"` and `part:<id>`, `fromRehearsalLinkParams` resolves `part:<id>` -> case-insensitive `shortName` -> role alias without colliding `s2`/`s1` or `t2`/`t1`, `toRehearsalLinkParams` emits Go-valid collision-free focus tokens, `DIVISI_ARC_DEFAULTS` separates sibling divisi parts by `>= 0.16` while keeping 4-part `CHORAL_ARC_DEFAULTS` unchanged, and `PartProfileResolver` assigns paired `S,S,A,A,T,T,B,B` vocal roles on 8-voice scores.
- **AC-2 (US-1 — Rehearse `1..9` & `Shift+1..9` Shortcuts):** `KeyIntentPolicy` maps digits `1..9` in Rehearse mode to `SetSpotlightByIndex` (`0..8`), maps `Shift+1..9` (handling both `ev.code` `Digit1..Digit9` and shifted key symbols) to `SetHardSoloByIndex`, and preserves `0` as `SetFullMix`, verified by unit tests in `keyIntentPolicy.test.ts`.
- **AC-3 (US-2 — Beat-Clicking Playhead Projection & Spotlight Preference):** `PlayheadInterpolationStrategy.project` snaps strictly to `activeHit.anchorX` with zero `progressInEvent` interpolation (unit tests prove identical `x` at `progressInEvent = 0.05` and `0.85`), prefers the spotlighted staff's active event when Spotlight/Solo is active, quantizes measure fallback to discrete beat steps, and emits `barGlow`, `beatIndex`, and repeat-pass-distinct `onsetKey`.
- **AC-4 (US-3 — Domain Purity, 500-LOC Ceiling & 15-Interface `ports.ts`):** `domainPurity.test.ts` passes with every `web/src/editor/domain/*.ts` file `<= 500` lines (`editorSession.ts` stays at `491` lines) and zero browser/DOM references; `valueObjects.test.ts` passes unmodified with `ports.ts` at strictly `15` interfaces; `studioMood.test.ts` verifies `?theme=` -> `localStorage` -> `"indigo"` precedence.
- **AC-5 (US-3 — Reliable Parallel Unit Suite & `gate2Parity` Stabilization):** `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly across consecutive full parallel Vitest runs with zero `gate2Parity.test.ts` timeouts, subprocess oversubscription flakes, or stale-WASM skew failures.
- **AC-6 (US-4 — Locked Offline Design Tokens & 1..12 Staff Spotlight):** `web/src/styles/tokens.css`, `web/src/styles/editor.css`, and `web/index.html` define locked Indigo 2026 (`#161748`, `#EEF2F7`, `#FCFCFA`), Lilac (`#2D1F4F`, `#E5EAF5`), and Pop (`#00358A`, `#F3F6FF`) themes, chromatic `--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass` tokens, `--spotlight-dim: 0.28`, spotlight rules for staves `1..12`, `@media (prefers-reduced-motion: reduce)`, zero X-slide transitions on `.jiwa-playhead`, and zero external CDN URLs.
- **AC-7 (US-5 — Asymmetric 60/40 First-Run Audition Hero):** At `1440×900` offline (`/?audio=synth`), `[data-testid="hero-screen"]` renders above the fold (`hero-play-btn.x < hero-preview-card.x`, `hero-preview-card.bottom <= 900`) with `hero-play-btn`, `hero-waveform`, S/A/T/B offline audition buttons, `[data-testid="hero-open-score-btn"]` (`"Abide With Me (Demo)"` opening `>= 80` SVG `g.note`), `"New SATB Choir"`, `"New SSAATTBB (8-Part)"`, and `"Import .musicxml / .mxl"` while preserving `.jiwa-empty-picker` and existing preset button adjacency.
- **AC-8 (US-5 — Compact Chrome Detox, Studio Moods & Jargon-Free Rehearse):** Default `document.documentElement.dataset.theme` is `"indigo"`, `.jiwa-header` height stays `<= 40px` with `<= 6` `.jiwa-header-control` groups, `transport` and `share` groups each keep strictly one button, `mood-btn-lilac` / `mood-btn-pop` switch and persist via `localStorage("jiwa:studio-mood")`, `?theme=pop` overrides on load, visible Rehearse text contains zero `"Share #s="`, `"Cmd+K"`, or `"Fork to Arrange"` strings, and `"jiwa ▾"` exposes `"New: Single Melody"` and `"New: SSAATTBB Divisi (8-Part)"`.
- **AC-9 (US-6 — Active-Bar Glow, Multi-Page Playhead Fix & Offline E2E Suite):** `SvgOverlayRenderer` renders `.jiwa-active-bar-glow` (`data-testid="active-bar-glow"`) beneath static/playhead layers with 0-reflow beat pulse and fixes multi-page playhead hiding; `ac17-rehearsal-link-mobile.spec.ts` (updated to `share-trigger`), new `ac28-indigo-hero-beat-click-8voice.spec.ts`, and regression specs (`ac01`, `ac02`, `ac06`, `ac11`, `ac14`, `ac15`, `ac21`, `ac26`, `ac27`) pass offline with zero console, page, or HTTP `>= 400` errors.
- **AC-10 (Goal Oracle & Protected-Path Proof Gate):** `./scripts/goal-rehearsal-ux-oracle.sh` passes at least `7/11` checks (`go-core-zero-regression`, `ssaattbb-8voice-divisi-core-and-links`, `web-typecheck-and-unit-tests`, `design-tokens-and-offline-fonts`, `beat-click-playhead-contract`, `e2e-asymmetric-first-run-hero`, `e2e-studio-moods-and-rehearse-copy`) with zero edits outside Allowed Paths and zero edits to forbidden or protected paths.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`web-8voice-and-playhead-domain`** | `web/src/contracts/{score,interop,index}.ts`, `web/src/editor/domain/{studioMood,playheadProjector,overlayProjector,rehearsalState,keyIntentPolicy,editorSession}.ts`, `web/src/playback/core/mixAndStage.ts`, `web/src/editor/domain/__tests__/**`, `web/src/core-client/__tests__/gate2Parity.test.ts` | 8-voice contracts & collision-free links, `DIVISI_ARC_DEFAULTS`, `1..9` shortcuts, beat-clicking `PlayheadInterpolationStrategy`, pure `studioMood`, 8-voice audio role pairing, stabilized `gate2Parity` |
| **`web-indigo-hero-chrome-e2e`** | `web/index.html`, `web/src/main.ts`, `web/src/styles/{tokens,editor}.css`, `web/src/editor/adapters/{studioMoodAdapter,svgOverlayRenderer,emptyPresetView,chromeHeaderView,commandPaletteView,shortcutModalView,rehearseDockView,editorShell}.ts`, `web/src/editor/adapters/__tests__/**`, `web/e2e/ac17-rehearsal-link-mobile.spec.ts`, `web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts` | Indigo/Lilac/Pop offline tokens, `1..12` spotlight CSS, Studio Mood adapter & switcher, Asymmetric 60/40 Audition Hero, jargon-free Rehearse bar, active-bar glow & beat-click SVG renderer, updated `ac17` + new `ac28` E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | `scripts/goal-rehearsal-ux-oracle.sh` | `>= 7/11` (`63.64%`) | Zero regression on Checks 1–2 |
| **Domain Purity** | `domainPurity.test.ts` & `ports.ts` | `0` DOM refs, `15` interfaces | Every `editor/domain/*.ts` `<= 500` LOC |
| **Chrome Detox** | `.jiwa-header` geometry & count | `36px` tall, `6` groups | `<= 40px` height, `<= 6` control groups |
| **Hero Fold** | `1440×900` above-the-fold split | `playBtn.x < preview.x` | Preview bottom `<= 900px`, `0` overflow |
| **Offline Purity** | Runtime network requests | `0` external requests | Zero CDN font or asset downloads |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Author all tokens, Studio Mood switching, Asymmetric Hero layout, and SVG active-bar glow with zero-dependency CSS custom properties and vanilla TypeScript adapters matching existing `web/src/editor/adapters/*View.ts` peers. Avoid CSS frameworks or UI libraries so bundle size stays minimal, offline Playwright harnesses run deterministically, and DOM mutations remain synchronous.
- **Stateless Core & Reproducible Builds (12-Factor):** Pure beat-click projection, divisi focus encoding/decoding, and mood resolution stay stateless inside `web/src/editor/domain/`. Browser storage and `document.documentElement.dataset.theme` side effects remain isolated in `StudioMoodAdapter`, and existing `?v=<sha256>` cache-busting on unbundled WASM assets stays untouched.

### Explicit Out-of-Scope Guardrails

- **Deferred to Epic 3:** Rehearse Dock voice-pill spring micro-bounce, Loop Range Stepper popover, Loop Rep Counter badge, Mobile `390×844` 2D Choir Stage popover, and Per-Part Share Sheet UI.
- **Deferred to Epic 4:** Client-side Offline WAV Stem Exporter (`web/src/playback/core/stemExporter.ts`) and Share Sheet `.wav` download buttons.
- **Strictly Untouched:** `pkg/core/**`, `cmd/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.

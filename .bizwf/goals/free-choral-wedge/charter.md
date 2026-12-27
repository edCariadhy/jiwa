---
goal_id: free-choral-wedge
repo_slug: edCariadhy/jiwa
max_epics: 5
---

# Free Choral Wedge — Indigo Asymmetric UX, Beat-Click Playhead, 8-Voice Divisi & Offline WAV Stems

Deliver the **Free Choral Wedge** across `jiwa` so choir directors and Gen Z / Gen Alpha singers get a tactile, zero-login rehearsal experience spanning both standard 4-part SATB and **8-voice divisi competition scores (`S1, S2, A1, A2, T1, T2, B1, B2`)**:

1. **8-Voice Divisi Support (`ssaattbb-choir`):** Add first-class `ssaattbb-choir` (`S1, S2, A1, A2, T1, T2, B1, B2`) preset and divisi-safe rehearsal link focusing (`s1`, `s2`, `a1`, `a2`, `t1`, `t2`, `b1`, `b2`, or `part:<partId>`) in `pkg/core/score` and `web/`, supporting CSS spotlight up to 12 staves, `1..9` rehearsal keyboard shortcuts, and non-overlapping 8-voice 2D Choir Stage arc coordinates.
2. **Indigo 2026 Asymmetric UX Revamp, Beat-Clicking Playhead & Playful Touches:** Replace generic SaaS-blue chrome with the locked **Hook Agency #12 Indigo 2026** visual system (plus **Lilac 90's #2** and **Bright Pop #3** CSS-token Studio Moods for live A/B testing via `?theme=indigo|lilac|pop`), an **asymmetric 60/40 First-Run Audition Hero**, a **centered sacred engraved score**, a **beat-clicking (non-sliding) playback caret**, all **4 subtle playful Gen Z / Gen Alpha rehearsal touches**, a touch-first mobile (`390×844`) bar-loop range stepper + 2D Choir Stage popover, and a jargon-free WhatsApp Share Sheet with per-part Spotlight links (scaling seamlessly across 4-part SATB and 8-part SSAATTBB).
3. **Client-Side Offline Voice-Part Stem Export (WAV):** Deterministic browser-side 16-bit RIFF/WAVE stem synthesis (`Full Mix`, `Spotlight`, and `Isolated Voice Solo`) reusing the shipped Web Audio timbre/formant DSP catalog, honoring active bar-loop range and tempo trainer rate, slotted directly into the Share Sheet.

## Scope & Paths

- **Allowed:** `pkg/core/score/**`, `cmd/**`, `web/index.html`, `web/src/**`, `web/public/fonts/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden (frozen oracle/verify/corpus/ontology):** `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Oracle:** `./scripts/goal-rehearsal-ux-oracle.sh` (`metric_direction: higher`, 11 checks = 100.0% pass bar)
- **Verify (live GitHub Pages):** `./scripts/goal-verify.sh` — waits for `Deploy to GitHub Pages` (`deploy.yml`) on `HEAD` when present, then runs headless Playwright Chromium smoke checks directly against `https://edcariadhy.github.io/jiwa/` with zero console, page, or HTTP `>= 400` errors.
- **Budget:** `max_epics: 5` (targeting 2–3 clean epics)

## Pass Bar (11/11 Deterministic Checks)

1. `check:go-core-zero-regression` — `go test -count=1 ./pkg/core/...` passes with zero `float64` in non-test `pkg/core/score/*.go` and `GOOS=js GOARCH=wasm` builds `< 2.5 MB` (2,621,440 bytes) gzipped.
2. `check:ssaattbb-8voice-divisi-core-and-links` — `jiwa-cli replay` with `"preset": "ssaattbb-choir"` produces an invariant-valid 8-part score (`S1, S2, A1, A2, T1, T2, B1, B2`, treble/treble/treble/treble/treble-8vb/treble-8vb/bass/bass) that passes `validate` and `compile-playback`; `RehearsalLinkCodec` cleanly encodes and decodes divisi focus values (`s1`, `s2`, `a1`, `a2`, `t1`, `t2`, `b1`, `b2`, and `part:<id>`) without rejecting them or collapsing `s2` into `s1`.
3. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly, including dedicated unit tests covering beat-clicking playhead snapping, 8-voice divisi focus resolution (`s1` vs `s2`, `t1` vs `t2`), Studio Mood persistence, loop rep counting, and deterministic WAV stem encoding/isolation.
4. `check:design-tokens-and-offline-fonts` — `web/src/styles/tokens.css`, `web/src/styles/editor.css`, and `web/index.html` define the locked **Indigo 2026 (`#161748`, `#EEF2F7`, `#FCFCFA`)** default tokens, chromatic S/A/T/B voice colors (`--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`), all 3 CSS-token Studio Moods (`data-theme="indigo"`, `"lilac"`, `"pop"`), CSS spotlight rules for staves `1..8` (up to `12`), `@media (prefers-reduced-motion: reduce)`, and **zero external CDN `<link>` / `@import` URLs** (strict offline compatibility with `offlineHarness.ts`).
5. `check:beat-click-playhead-contract` — `PlayheadInterpolationStrategy` (`web/src/editor/domain/overlayProjector.ts`) snaps strictly onto beat/event `anchorX` (zero linear interpolation by `progressInEvent`), passes unit tests asserting identical `x` at `progressInEvent = 0.05` and `progressInEvent = 0.85` within the same event, and exposes beat onset metadata so the SVG caret clicks crisply on every beat with no CSS X-sliding transition.
6. `check:stem-exporter-contracts` — `web/src/playback/` exports deterministic WAV stem rendering (`encodeWav16` / `renderStemWav` / `StemExportPort`) supporting `full`, `spotlight`, and `hard-solo` modes, honoring `LoopBracket`, `rateBps`, and `PartTimbrePlan`, wired into `web/src/editor/` Share Sheet controls.
7. `check:e2e-asymmetric-first-run-hero` — Headless Playwright (`1440×900`, strict offline request guard blocking external network hosts) against a fresh Vite production build: boots `/?audio=synth` with zero errors; renders `[data-testid="hero-screen"]` in an **asymmetric 2-column split** (left audition card, right live score preview card, both above fold `bottom <= 900` with left `x < right x`); includes `[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, and S/A/T/B quick audition buttons; clicking `Abide With Me (Demo)` / `[data-testid="hero-open-score-btn"]` opens the full engraved SATB score (`>= 80` SVG `g.note`).
8. `check:e2e-studio-moods-and-rehearse-copy` — Headless Playwright (`1440×900`): defaults to `data-theme="indigo"`; clicking `[data-testid="mood-btn-lilac"]` and `[data-testid="mood-btn-pop"]` updates `document.documentElement.dataset.theme` and persists across reload; `?theme=pop` hydrates `data-theme="pop"`; in Rehearse posture, visible UI contains **zero** developer jargon (`"Share #s="`, `"Cmd+K"`, `"Fork to Arrange"`); `.jiwa-header` preserves compact Chrome Detox (`height <= 40px`, `.jiwa-header-control` count `<= 6`, `"jiwa ▾"` file menu intact for `goal-verify.sh`).
9. `check:e2e-playful-rehearsal-beat-click-and-8voice` — Headless Playwright (`1440×900`):
   - On `Abide With Me` in Rehearse posture: clicking Alto pill sets `data-spotlight-staff="2"` with `0` Verovio re-renders and sets `data-active-voice="alto"` on `.jiwa-rehearse-dock`; adjusting bars via `[data-testid="loop-popover-trigger"]` + `[data-testid="loop-end-dec"]` updates `.jiwa-loop-bracket`; during playback, `.jiwa-active-bar-glow` renders, `.jiwa-playhead` clicks crisply on note anchors without CSS X-slide transition, and `[data-testid="loop-rep-badge"]` increments across loop wraps.
   - Loading `?audio=synth&preset=ssaattbb-choir` renders **8 staves (`S1, S2, A1, A2, T1, T2, B1, B2`)**; in Rehearse mode, pressing `2` spotlights `S2` (`data-spotlight-staff="2"`), pressing `6` spotlights `T2` (`data-spotlight-staff="6"`), and pressing `8` spotlights `B2` (`data-spotlight-staff="8"`) with real CSS dimming (`opacity < 0.5` on non-spotlight staves, `1` on spotlight staff).
10. `check:e2e-mobile-390-stage-and-share-sheet` — Headless Playwright at Mobile (`390×844`) and Desktop (`1440×900`): on Mobile `390×844` in Rehearse mode, asserts **zero horizontal overflow** (`scrollWidth <= clientWidth`), all visible `.jiwa-rehearse-dock .jiwa-mobile-tap` targets `>= 44×44px`, and tapping `[data-testid="mobile-stage-toggle"]` opens `[data-testid="mobile-stage-popover"]` with visible `.jiwa-stage-node` bubbles; clicking `[data-testid="share-trigger"]` opens `[data-testid="share-sheet"]` with `[data-testid="share-copy-full"]` and dynamic per-part buttons (`share-copy-part-*`), where both SATB Alto (`data-spotlight-staff="2"`) and SSAATTBB `S2` / `T2` links hydrate read-only Rehearse mode focused on the exact divisi part (never colliding `S2` with `S1` or `T2` with `T1`).
11. `check:e2e-offline-wav-stem-export` — Headless Playwright (`1440×900`): opens `Abide With Me`, sets a 2-bar loop (`Bars 1–2`), opens `[data-testid="share-sheet"]`, and triggers real `.wav` downloads for Full Mix (`[data-testid="export-stem-full"]`), Soprano Isolated Solo (`[data-testid="export-stem-part-soprano"]`), and Bass Isolated Solo (`[data-testid="export-stem-part-bass"]`); parses each downloaded file's RIFF/WAVE PCM16 header, verifies valid duration (`> 1.0s` and `< 20.0s`) and non-silent RMS (`> 0.003`), and mathematically verifies that Soprano Solo WAV and Bass Solo WAV have distinct waveforms (proving real per-part isolation).

## Locked Visual, Divisi & Wire Contracts

### 1. 8-Voice Divisi Core & Link Contract (`pkg/core/score` & `web/src/editor`)

> **Purity & Exact Arithmetic:** Zero `float64` anywhere in `pkg/core/score` (per `docs/ontology.cue`).

- **`EnsemblePreset`:** Add `PresetSSAATTBBChoir EnsemblePreset = "ssaattbb-choir"` constructing 8 vocal parts:
  - `Soprano 1` (`S1`, `soprano`, `treble`), `Soprano 2` (`S2`, `soprano`, `treble`)
  - `Alto 1` (`A1`, `alto`, `treble`), `Alto 2` (`A2`, `alto`, `treble`)
  - `Tenor 1` (`T1`, `tenor`, `treble-8vb`), `Tenor 2` (`T2`, `tenor`, `treble-8vb`)
  - `Bass 1` (`B1`, `bass`, `bass`), `Bass 2` (`B2`, `bass`, `bass`)
- **`RehearsalLinkParams.Focus`:** Accept classic tokens (`""`, `"all"`, `"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, valid `PartRole`) **plus** divisi tokens (`"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"`) and explicit part IDs (`"part:<nodeId>"`, matching `^part:p_[0-9]+$`).
- **Collision-Free Resolution (`rehearsalState.ts`):** When decoding a rehearsal link `focus`, resolve in order: (1) `part:<partId>` exact `partId` match, (2) exact case-insensitive `part.shortName` match (`s1`, `s2`, `a1`, `a2`, `t1`, `t2`, `b1`, `b2`), (3) classic role alias (`s` -> first `soprano`, etc.). When encoding, emit `part.shortName.toLowerCase()` when it is a valid divisi token (`s1..b2`) or `part:<partId>` when multiple parts share a role so `S1` vs `S2` and `T1` vs `T2` never collide.
- **Rehearse Shortcuts & CSS:** Expand `KeyIntentPolicy` Rehearse digit spotlight from `1–5` to `1–9` (`0` = Full Mix). Expand `.jiwa-sheet[data-spotlight-staff="N"]` CSS dimming rules from `1..6` to `1..12`. Offset default 2D Choir Stage arc coordinates for sibling divisi pairs (e.g., `S1` slightly left of `S2`, `T1` slightly left of `T2`) so all 8 voice bubbles remain distinct and draggable.

### 2. Color Tokens (`web/src/styles/tokens.css` — Offline-First, Zero External Fonts)

All themes preserve archival engraving clarity (`--sheet-bg: #FCFCFA`, `--sheet-ink: #14151A`) on a clean studio desk. Default theme is **`indigo`** (Hook Agency #12 Bright & Colorful 2026):

| Token | `indigo` (Default — #12) | `lilac` (#2 Purple 90's) | `pop` (#3 Bright Power) |
|---|---|---|---|
| `--desk-bg` | `#EEF2F7` | `#E5EAF5` | `#F3F6FF` |
| `--dock-bg` | `rgba(22, 23, 72, 0.94)` (`#161748`) | `rgba(45, 31, 79, 0.93)` | `rgba(10, 29, 77, 0.95)` |
| `--ink-primary` | `#161748` | `#2D1F4F` | `#00358A` |
| `--accent-cta` | `#161748` | `#8458B3` | `#0049B7` |
| `--accent-spark` | `#F95D9B` | `#D0BDF4` | `#FF1D58` |
| `--v-soprano` | `#1C88B5` | `#3FA5D6` | `#00A8CC` |
| `--v-alto` | `#F24C8B` | `#D9659A` | `#FF1D58` |
| `--v-tenor` | `#E59500` | `#9B6BDB` | `#E0A800` |
| `--v-bass` | `#3C8254` | `#2EA374` | `#0049B7` |

- **Strict Offline Font Rule:** Never add external `https://fonts.googleapis.com` or CDN links in `web/index.html` or CSS (`offlineHarness.ts` blocks and fails on external network requests). Use crisp local font stack (`"Plus Jakarta Sans", "Avenir Next", system-ui, -apple-system, sans-serif`) or self-hosted fonts under `web/public/fonts/`.
- **Live Theme A/B Switcher:** Resolve initial theme in order: `?theme=indigo|lilac|pop` URL query param -> `localStorage.getItem("jiwa:studio-mood")` -> `"indigo"`. Mount the compact 3-dot switcher (`data-testid="mood-btn-indigo"`, `"mood-btn-lilac"`, `"mood-btn-pop"`) inside an existing `.jiwa-header-control` group so `.jiwa-header-control` count stays `<= 6` and `.jiwa-header` height stays `<= 40px`.

### 3. Layout, Beat-Clicking Caret & Playful Touches

- **Asymmetric First-Run Hero (`EmptyPresetPicker`):** Desktop (`>= 960px`) renders a 2-column asymmetric split (`0.92fr 1.08fr`, both columns above the fold): left = headline, 1-line choral copy, playable SATB Audition Card (`[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, S/A/T/B quick audition buttons), and actions (`[data-testid="hero-open-score-btn"]` carrying accessible name `"Abide With Me (Demo)"` for `ac01` and `goal-verify.sh` compatibility, plus `.mxl` import, `New SATB Choir`, and `New SSAATTBB (8-Part)`). Right = softly elevated/angled live SATB preview card.
- **Beat-Clicking Caret (Zero Sliding):** `PlayheadInterpolationStrategy.project(...)` snaps `x` strictly to the active event's `anchorX` (preferring the spotlighted part's active event when Spotlight/Solo is active, else the latest active onset across staves). Never linearly interpolate `x` via `progressInEvent`. When no `activeHit` exists, quantize measure fallback to discrete beat steps. Emit an `onsetKey` / beat pulse trigger with **zero CSS transition on X** so the playhead clicks crisply onto every beat.
- **4 Subtle Playful Touches (Reduced-Motion Compliant):**
  1. Beat-click pulse on the Play orb & playhead caret + kinetic active-bar glow (`.jiwa-active-bar-glow` / `data-testid="active-bar-glow"` tinted in `--voice-active`).
  2. Spring micro-bounce on chromatic voice pills (`S/A/T/B` or `S1..B2`), touch-friendly **Loop Range Stepper** (`[data-testid="loop-popover-trigger"]`, `[data-testid="loop-start-dec"]`, `[data-testid="loop-start-inc"]`, `[data-testid="loop-end-dec"]`, `[data-testid="loop-end-inc"]`, `[data-testid="loop-clear-btn"]`), and **Loop Rep Counter** (`[data-testid="loop-rep-badge"]` incrementing `×1 -> ×2 -> ×3` on loop wraps).
  3. Interactive **2D Choir Stage Popover** on Mobile (`<= 767px`: `[data-testid="mobile-stage-toggle"]` opens `[data-testid="mobile-stage-popover"]` with draggable pulsing `.jiwa-stage-node` bubbles; desktop keeps `.jiwa-stage-2d` directly interactive for `ac15`).
  4. First-Run Playable Audition Hero Card with animated mini-waveform and instant voice preview.
- **Jargon-Free Rehearse Chrome:** Replace `"Share #s="` with **`Share`** (`data-testid="share-trigger"`), `"Fork to Arrange"` with **`Edit copy`**, and hide `"Cmd+K"` in Rehearse mode and on mobile (`<= 767px`). Keep `"jiwa ▾"` file menu (`New: Single Melody`, `New: SSAATTBB Divisi (8-Part)`, etc.) intact. Update `web/e2e/ac17-rehearsal-link-mobile.spec.ts` (and matching unit tests) to click `"Share"`.

### 4. Share Sheet & Offline WAV Stem Export Contracts

- **Share Sheet (`[data-testid="share-sheet"]`):**
  - `[data-testid="share-copy-full"]` — copies current full-mix rehearsal link (preserving loop, tempo, and `?theme=` mood) and records the link on `[data-testid="share-last-link"]`.
  - Per-part Spotlight copy buttons (`data-testid="share-copy-part-<slug>"` where `<slug>` is the normalized shortName/role: `soprano`/`alto`/`tenor`/`bass` for 4-part SATB and `s1`/`s2`/`a1`/`a2`/`t1`/`t2`/`b1`/`b2` for 8-part SSAATTBB).
  - Practice Audio (`.wav`) section: `[data-testid="export-stem-full"]`, per-part isolated buttons `[data-testid="export-stem-part-<slug>"]`, and status indicator `[data-testid="stem-export-status"]`.
- **Deterministic Offline Stem Synthesizer (`web/src/playback/core/stemExporter.ts`):**
  - Pure deterministic synthesis from `PlaybackPlan` + `MixState` (`full` | `spotlight` | `hard-solo` | `missing-one`) + optional `LoopBracket` + `rateBps` + `PartTimbrePlan[]` into 16-bit RIFF/WAVE `Uint8Array` (22050 Hz or 44100 Hz, peak-normalized `<= 0.95`), reusing the shipped `resolveSynthTimbreRecipe` / ADSR / formant / vibrato parameters so it renders cleanly in all browsers and headless Playwright with zero server round-trips.

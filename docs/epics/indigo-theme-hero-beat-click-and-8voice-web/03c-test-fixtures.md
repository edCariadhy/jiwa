# 03c. Independent Test Plan & Fixtures — `indigo-theme-hero-beat-click-and-8voice-web`

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Stage:** 3B — QA Agent (Independent Black-Box Test Plan & Fixtures)  
> **Upstream Gate Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`)  
> **Black-Box Isolation:** Authored strictly from `02b-epic-prd.md` and `AGENTS.md`. Zero reads of `internal/adapters/*`, `(^|/)src/*`, or SWE implementation code. (`04a-trd-i-c4.md` and `domains/*/05a-trd-ii.md` were not yet published at authoring time.)

---

## 1. Test Scope, Traceability & Verification Matrix

| AC | User Story | Owning Domain | Fixture / Test Layer | Primary Verification Oracle Command |
| :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `web-8voice-and-playhead-domain` | Pure unit (contracts, link codec, stage coords, audio pairing) | `npm --prefix web run test -- --run web/src/editor/domain/__tests__/rehearsalState.test.ts` *(plus `mixAndStage` tests)* |
| **AC-2** | US-1 | `web-8voice-and-playhead-domain` | Pure unit (keyboard policy) | `npm --prefix web run test -- --run web/src/editor/domain/__tests__/keyIntentPolicy.test.ts` |
| **AC-3** | US-2 | `web-8voice-and-playhead-domain` | Pure unit (playhead projector) | `npm --prefix web run test -- --run web/src/editor/domain/__tests__/playheadProjector.test.ts` |
| **AC-4** | US-3 | `web-8voice-and-playhead-domain` | Static purity, LOC ratchet, interface ratchet, mood unit | `npm --prefix web run test -- --run web/src/editor/domain/__tests__/domainPurity.test.ts web/src/editor/domain/__tests__/valueObjects.test.ts web/src/editor/domain/__tests__/studioMood.test.ts` |
| **AC-5** | US-3 | `web-8voice-and-playhead-domain` | Typecheck + consecutive parallel unit runs + parity | `npm --prefix web run typecheck && npm --prefix web run test -- --run && npm --prefix web run test -- --run` |
| **AC-6** | US-4 | `web-indigo-hero-chrome-e2e` | CSS token/rule inspection + offline Playwright | `./scripts/goal-rehearsal-ux-oracle.sh` *(Check: `design-tokens-and-offline-fonts`)* |
| **AC-7** | US-5 | `web-indigo-hero-chrome-e2e` | Offline Playwright (`1440×900`, `/?audio=synth`) | `npx --prefix web playwright test web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts` *(+ `ac01`, `ac02`, `ac21`)* |
| **AC-8** | US-5 | `web-indigo-hero-chrome-e2e` | Offline Playwright + adapter unit (`chromeViews`) | `npx --prefix web playwright test web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts web/e2e/ac11*.spec.ts web/e2e/ac14*.spec.ts web/e2e/ac27*.spec.ts` |
| **AC-9** | US-6 | `web-indigo-hero-chrome-e2e` | Offline Playwright regression + new `ac28` + mobile `ac17` | `npx --prefix web playwright test web/e2e/ac01*.spec.ts web/e2e/ac02*.spec.ts web/e2e/ac06*.spec.ts web/e2e/ac11*.spec.ts web/e2e/ac14*.spec.ts web/e2e/ac15*.spec.ts web/e2e/ac17-rehearsal-link-mobile.spec.ts web/e2e/ac21*.spec.ts web/e2e/ac26*.spec.ts web/e2e/ac27*.spec.ts web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts` |
| **AC-10** | Gate | Both | Goal oracle + git diff protected-path check | `./scripts/goal-rehearsal-ux-oracle.sh && go test -race -count=1 ./...` |

> **Note for SEiT:** Exact filenames for sibling `ac01`..`ac27` specs and unit tests under `web/src/editor/domain/__tests__/` should be resolved with glob matching in the test runner; the contract assertions below are implementation-independent.

---

## 2. Per-AC Deterministic Fixtures & Mutant-Killing Cases

### AC-1 — 8-Voice Divisi Web Contracts, Links & Stage Geometry

**Fixture 1A — 8-Voice SSAATTBB Roster Input**
```json
{
  "preset": "ssaattbb-choir",
  "parts": [
    { "id": "p_1", "shortName": "S1", "role": "soprano" },
    { "id": "p_2", "shortName": "S2", "role": "soprano" },
    { "id": "p_3", "shortName": "A1", "role": "alto" },
    { "id": "p_4", "shortName": "A2", "role": "alto" },
    { "id": "p_5", "shortName": "T1", "role": "tenor" },
    { "id": "p_6", "shortName": "T2", "role": "tenor" },
    { "id": "p_7", "shortName": "B1", "role": "bass" },
    { "id": "p_8", "shortName": "B2", "role": "bass" }
  ]
}
```

**Fixture 1B — 4-Part SATB Roster Input (Regression Control)**
```json
{
  "preset": "satb-choir",
  "parts": [
    { "id": "p_1", "shortName": "S", "role": "soprano" },
    { "id": "p_2", "shortName": "A", "role": "alto" },
    { "id": "p_3", "shortName": "T", "role": "tenor" },
    { "id": "p_4", "shortName": "B", "role": "bass" }
  ]
}
```

**Fixture 1C — Duplicate-Role Ambiguous Roster Input (Fallback Token Control)**
```json
{
  "parts": [
    { "id": "p_1", "shortName": "S", "role": "soprano" },
    { "id": "p_2", "shortName": "S", "role": "soprano" }
  ]
}
```

**Expected Outputs (`fromRehearsalLinkParams` & `toRehearsalLinkParams`)**

| Case | Roster | Input | Expected Output |
| :--- | :--- | :--- | :--- |
| Encode unique role | 1B | `focusedPartId = "p_2"` | `focus = "a"` (compact alias) |
| Encode divisi sibling | 1A | `focusedPartId = "p_2"` (`S2`) | `focus = "s2"` (lowercase divisi token) |
| Encode divisi sibling | 1A | `focusedPartId = "p_6"` (`T2`) | `focus = "t2"` |
| Encode divisi sibling | 1A | `focusedPartId = "p_8"` (`B2`) | `focus = "b2"` |
| Encode non-unique shortName | 1C | `focusedPartId = "p_2"` | `focus = "part:p_2"` (matches `^p_[1-9]\d*$`) |
| Decode exact `part:<id>` | 1A | `s=part:p_6` | `focusedPartId = "p_6"` (T2) |
| Decode case-insensitive `shortName` | 1A | `s=S2`, `s=t2`, `s=B2` | `"p_2"`, `"p_6"`, `"p_8"` (zero collision with `S1`/`T1`/`B1`) |
| Decode role alias on 4-part | 1B | `s=s`, `s=a`, `s=t`, `s=b` | `"p_1"`, `"p_2"`, `"p_3"`, `"p_4"` |
| Decode empty / `"all"` | 1A | `s=""` or `s="all"` | `focusedPartId = null` (Full Mix) |

**Expected Outputs (Stage Geometry & Audio Role Pairing)**
- **8-voice `DIVISI_ARC_DEFAULTS`:** All sibling pairs `(S1, S2)`, `(A1, A2)`, `(T1, T2)`, `(B1, B2)` have horizontal Euclidean distance `|x1 - x2| >= 0.16` (no overlapping 22px bubbles).
- **4-part `CHORAL_ARC_DEFAULTS`:** Unchanged coordinates relative to pre-epic baseline.
- **`PartProfileResolver` on Fixture 1A:** Assigns paired vocal roles in exact order `["S", "S", "A", "A", "T", "T", "B", "B"]` (not `S, A, T, B, S, A, T, B`).

**Boundary & Mutant-Killing Cases**
- **M1.1 (Sibling collision mutant):** `s=s2` must NOT resolve to `"p_1"` (`S1`); `s=t2` must NOT resolve to `"p_5"` (`T1`).
- **M1.2 (Silent fallback mutant):** `s=part:p_999` (non-existent ID) must NOT silently fall back to `"p_1"` or another part; must resolve to `null`/unmatched.
- **M1.3 (Uppercase emit mutant):** `toRehearsalLinkParams` must emit lowercase `"s2"`, never `"S2"`, matching Go Core's lowercase validator.
- **M1.4 (Modulo-4 vocal pairing mutant):** Audio profile resolver using `vocalIdx % 4` on 8 parts produces `S,A,T,B,S,A,T,B` and must be killed.
- **M1.5 (Duplicate arbitrary role overlap mutant):** Two parts sharing role `"soprano"` and identical `shortName` must fan out horizontally (`|x1 - x2| > 0`), never sharing identical `(x, y)`.
- **M1.6 (Zero-edit `EnsemblePreset` mutant):** `"ssaattbb-choir"` must be accepted as a valid `EnsemblePreset` and typecheck cleanly.

**Verification Oracle Command:**
```bash
npm --prefix web run typecheck && npm --prefix web run test -- --run
```

---

### AC-2 — Rehearse `1..9` & `Shift+1..9` Shortcuts

**Deterministic Input → Expected Output Table (`KeyIntentPolicy`, mode = `Rehearse`)**

| Event Input | Expected Intent |
| :--- | :--- |
| `{ mode: "rehearse", code: "Digit0", key: "0", shiftKey: false }` | `SetFullMix` |
| `{ mode: "rehearse", code: "Digit1", key: "1", shiftKey: false }` | `SetSpotlightByIndex(0)` |
| `{ mode: "rehearse", code: "Digit6", key: "6", shiftKey: false }` | `SetSpotlightByIndex(5)` (`T2` on 8-voice) |
| `{ mode: "rehearse", code: "Digit8", key: "8", shiftKey: false }` | `SetSpotlightByIndex(7)` (`B2` on 8-voice) |
| `{ mode: "rehearse", code: "Digit9", key: "9", shiftKey: false }` | `SetSpotlightByIndex(8)` |
| `{ mode: "rehearse", code: "Digit1", key: "!", shiftKey: true }` | `SetHardSoloByIndex(0)` |
| `{ mode: "rehearse", code: "Digit6", key: "^", shiftKey: true }` | `SetHardSoloByIndex(5)` |
| `{ mode: "rehearse", code: "Digit8", key: "*", shiftKey: true }` | `SetHardSoloByIndex(7)` |
| `{ mode: "rehearse", code: "Digit9", key: "(", shiftKey: true }` | `SetHardSoloByIndex(8)` |
| `{ mode: "rehearse", code: "", key: "7", shiftKey: false }` | `SetSpotlightByIndex(6)` (key fallback when `code` omitted) |
| `{ mode: "rehearse", code: "", key: "&", shiftKey: true }` | `SetHardSoloByIndex(6)` (shifted symbol fallback) |

**Boundary & Mutant-Killing Cases**
- **M2.1 (Stops-at-5 mutant):** Inputs `Digit6`..`Digit9` must NOT return `null`/no-op.
- **M2.2 (Shifted symbol dropped mutant):** `Shift+6` reporting `key: "^"` (US layout) or `key: "6"` must both produce `SetHardSoloByIndex(5)`.
- **M2.3 (Off-by-one index mutant):** `Digit1` must map to index `0`, `Digit8` to `7`, `Digit9` to `8`; `Digit0` must map to `SetFullMix`, never `SetSpotlightByIndex(-1)`.
- **M2.4 (Mode leak mutant):** In `Arrange` mode, digit keys must retain existing behavior and NOT fire Rehearse spotlight intents.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- --run web/src/editor/domain/__tests__/keyIntentPolicy.test.ts
```

---

### AC-3 — Beat-Clicking Playhead Projection & Spotlight Preference

**Fixture 3A — Active Hit Snap Input**
```json
{
  "measureId": "m_1",
  "measureSpan": { "x": 100, "width": 400, "durationSec": 2.0, "beatDurationSec": 0.5, "startSec": 0.0 },
  "activeHits": [
    { "eventId": "ev_s1", "staffId": "staff_1", "anchorX": 140 },
    { "eventId": "ev_a1", "staffId": "staff_2", "anchorX": 220 }
  ],
  "frame": { "activeEventId": "ev_s1", "progressInEvent": 0.05 },
  "preferredStaffId": null
}
```

**Expected Outputs**

| Case | Modification to Fixture 3A | Expected Result |
| :--- | :--- | :--- |
| Zero interpolation (early) | `progressInEvent = 0.05` | `x === 140` |
| Zero interpolation (late) | `progressInEvent = 0.85` | `x === 140` *(strictly identical to `0.05`)* |
| Spotlight preference | `preferredStaffId = "staff_2"` | `x === 220` *(prefers `ev_a1` over `frame.activeEventId`)* |
| Fallback when preferred missing | `preferredStaffId = "staff_9"` | `x === 140` *(falls back to `frame.activeEventId`)* |
| Measure beat-step fallback | `activeHits = []`, `durationSec = 2.0`, `beatDurationSec = 0.5` | `x` quantized to discrete beat positions (`100`, `200`, `300`, `400` for beats `0..3`), `beatIndex` in `{0,1,2,3}` |
| Active-bar glow metadata | Any valid measure span | `measureId === "m_1"`, `barGlow` defined covering measure span |
| Repeat-pass `onsetKey` | Pass 1 (`startSec = 0.0`) vs Pass 2 (`startSec = 8.0`) on same `m_1` beat `0` | `onsetKey_pass1 !== onsetKey_pass2` |

**Boundary & Mutant-Killing Cases**
- **M3.1 (Linear gliding mutant):** Any difference in `x` between `progressInEvent = 0.05` and `progressInEvent = 0.85` must fail.
- **M3.2 (Ignore spotlight mutant):** With `preferredStaffId = "staff_2"`, returning `x === 140` fails.
- **M3.3 (Smooth fallback mutant):** With `activeHits = []`, `progressInMeasure = 0.12` and `0.21` (both beat 0 of 4) must snap to the same beat X, while `0.26` (beat 1) jumps to the next step.
- **M3.4 (Repeat-pass collision mutant):** Identical `onsetKey` across repeat passes suppresses the beat pulse on pass 2 and must fail.
- **M3.5 (Non-4/4 default mutant):** With `durationSec = 1.5`, `beatDurationSec = 0.5`, beat count must be `3` (not hardcoded `4`). With missing `beatDurationSec`, fallback defaults to `4` beats.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- --run web/src/editor/domain/__tests__/playheadProjector.test.ts
```

---

### AC-4 — Domain Purity, 500-LOC Ceiling & 15-Interface `ports.ts`

**Deterministic Input → Expected Output Table (`studioMood.ts`)**

| Query Param (`?theme=`) | `localStorage("jiwa:studio-mood")` | Expected Mood |
| :--- | :--- | :--- |
| `"pop"` | `"lilac"` | `"pop"` *(query overrides storage)* |
| `"lilac"` | `"indigo"` | `"lilac"` |
| `"indigo"` | `"pop"` | `"indigo"` |
| `"invalid"` | `"lilac"` | `"lilac"` *(invalid query falls through)* |
| `""` / absent | `"pop"` | `"pop"` |
| `""` / absent | `"unknown"` | `"indigo"` *(default fallback)* |
| `""` / absent | `null` (or throws) | `"indigo"` |

**Structural Ratchets**
- Every file matching `web/src/editor/domain/*.ts` has `lineCount <= 500` (`editorSession.ts` strictly `491` lines).
- Zero browser/DOM globals (`window`, `document`, `localStorage`, `HTMLElement`) in `web/src/editor/domain/*.ts`.
- `ports.ts` has strictly `15` `export interface` blocks, each with `<= 4` methods.

**Boundary & Mutant-Killing Cases**
- **M4.1 (LOC creep mutant):** `editorSession.ts` at `492+` lines (or any domain file `> 500`) fails.
- **M4.2 (DOM leak mutant):** Referencing `localStorage` or `document` inside `studioMood.ts` fails `domainPurity.test.ts`.
- **M4.3 (Interface creep mutant):** Adding a 16th exported interface to `ports.ts` fails `valueObjects.test.ts`.
- **M4.4 (Storage precedence inverted mutant):** `localStorage = "lilac"` overriding `?theme=pop` fails.
- **M4.5 (Storage exception crash mutant):** Throwing on `localStorage.getItem` (private mode) must safely fall back to `"indigo"`.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- --run web/src/editor/domain/__tests__/domainPurity.test.ts web/src/editor/domain/__tests__/valueObjects.test.ts web/src/editor/domain/__tests__/studioMood.test.ts
```

---

### AC-5 — Reliable Parallel Unit Suite & `gate2Parity` Stabilization

**Deterministic Gate Requirements**
- `npm --prefix web run typecheck` exits `0`.
- Two consecutive full parallel runs of `npm --prefix web run test -- --run` exit `0` with zero timeouts, zero `maxBuffer` overflows, zero leaked WASM client instances, and zero stale-WASM version skew.
- Parity test hardening invariants:
  - Explicit test timeouts (`30_000ms` / `60_000ms`), `GOMAXPROCS: "1"`, bounded `maxBuffer`.
  - Cold boot measured as best of up to 3 isolated cold instantiations (`< 300ms`).
  - Unified `15ms` p95 latency ceiling.
  - 200-cycle warm-up before 1,000-cycle steady-state heap delta (`< 15 MB`).
  - Fresh temporary WASM binary built alongside `cliBin` in `beforeAll` so parity never compares HEAD CLI against stale gitignored local WASM.

**Boundary & Mutant-Killing Cases**
- **M5.1 (Default 5s timeout mutant):** Heavy subprocess parity tests revert to 5s timeout and flake under parallel Vitest workers.
- **M5.2 (Leaked WASM mutant):** Throwing mid-test without `try/finally { client.dispose(); await exitPromise; }` leaks worker resources.
- **M5.3 (Stale local WASM mutant):** Removing fresh WASM build causes silent drift between `jiwa-cli` and `web/public/jiwa-core.wasm`.

**Verification Oracle Command:**
```bash
npm --prefix web run typecheck && npm --prefix web run test -- --run && npm --prefix web run test -- --run
```

---

### AC-6 — Locked Offline Design Tokens & `1..12` Staff Spotlight

**Deterministic Token Fixture (`web/src/styles/tokens.css`)**

| Token | `indigo` (Default) | `lilac` | `pop` |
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

**Global Invariants**
- Archival paper preserved: `--sheet-bg: #FCFCFA`, `--sheet-ink: #14151A`.
- Legacy aliases mapped: `--bg-canvas`, `--bg-surface`, `--text-primary`, `--accent-primary`.
- `:root` defines `--spotlight-dim: 0.28`.
- `web/src/styles/editor.css` contains spotlight dimming rules for staves `1` through `12` (`g.staff[data-n="N"]` and `[data-staff="N"]`).
- `@media (prefers-reduced-motion: reduce)` disables waveform and playhead pulse animations.
- Zero CSS `transition` on `transform`, `left`, or `x` for `.jiwa-playhead`.
- Zero external CDN/webfont URLs (`https://`, `fonts.googleapis.com`, etc.) in `web/index.html` or CSS.

**Boundary & Mutant-Killing Cases**
- **M6.1 (Stops-at-staff-6 mutant):** Spotlight on staff `7`, `8`, or `12` leaves other staves at opacity `1.0` instead of `~0.28`.
- **M6.2 (X-slide CSS mutant):** Adding `transition: transform 100ms linear` or `transition: left 100ms` to `.jiwa-playhead` fails.
- **M6.3 (External font leak mutant):** Any `<link href="https://...">` or `@import url("https://...")` fails offline purity check.
- **M6.4 (Reduced motion missing mutant):** Missing `@media (prefers-reduced-motion: reduce)` block fails.

**Verification Oracle Command:**
```bash
./scripts/goal-rehearsal-ux-oracle.sh
```

---

### AC-7 — Asymmetric 60/40 First-Run Audition Hero

**Viewport Fixture:** Desktop `1440×900`, offline URL `/?audio=synth` (zero external requests allowed).

**Required DOM & Geometry Assertions**
- `[data-testid="hero-screen"]` is visible and retains class `.jiwa-empty-picker`.
- `[data-testid="hero-play-btn"]` is visible; clicking toggles `aria-pressed` (`"false"` ↔ `"true"`).
- `[data-testid="hero-waveform"]` is visible.
- S/A/T/B quick audition buttons are visible and clickable without throwing errors.
- `[data-testid="hero-preview-card"]` is visible with bounding box satisfying:
  - `heroPlayBtnBox.x < heroPreviewCardBox.x` (split left-to-right layout)
  - `heroPreviewCardBox.y + heroPreviewCardBox.height <= 900` (above the fold, zero vertical overflow)
- `[data-testid="hero-open-score-btn"]` has accessible name `"Abide With Me (Demo)"`; clicking opens the score with `>= 80` rendered SVG `g.note` elements.
- Action controls visible: `"New SATB Choir"`, `"New SSAATTBB (8-Part)"`, and `[data-testid="empty-import-musicxml-btn"]` (`"Import .musicxml / .mxl"`).
- Existing secondary template buttons preserve exact adjacency required by sibling tests.

**Boundary & Mutant-Killing Cases**
- **M7.1 (Centered stack regression mutant):** At `1440×900`, `heroPlayBtnBox.x >= heroPreviewCardBox.x` (stacked vertically instead of split) fails.
- **M7.2 (Below-fold overflow mutant):** `heroPreviewCardBox.bottom > 900` fails.
- **M7.3 (Demo button rename mutant):** Changing `"Abide With Me (Demo)"` breaks `ac01` and `goal-verify.sh`.
- **M7.4 (Empty demo container mutant):** Clicking Demo with `< 80` rendered `g.note` elements fails.

**Verification Oracle Command:**
```bash
npx --prefix web playwright test web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts
```

---

### AC-8 — Compact Chrome Detox, Studio Moods & Jargon-Free Rehearse

**Deterministic Assertions**
- Initial load (no `?theme=`, cleared `localStorage`): `document.documentElement.dataset.theme === "indigo"`.
- Header budget: `.jiwa-header` bounding height `<= 40px` and `.jiwa-header-control` count `<= 6`.
- Control group purity:
  - `[data-control-group="transport"] button` count strictly `=== 1`.
  - `[data-control-group="share"] button` count strictly `=== 1` and matches `[data-testid="share-trigger"]` with label `"Share"`.
  - Mood buttons (`mood-btn-indigo`, `mood-btn-lilac`, `mood-btn-pop`) mounted inside `[data-control-group="help"]`.
- Mood switching & persistence:
  - Clicking `mood-btn-lilac` sets `dataset.theme === "lilac"` and `localStorage.getItem("jiwa:studio-mood") === "lilac"`.
  - Reloading preserves `dataset.theme === "lilac"`.
  - Navigating to `/?theme=pop` overrides stored `"lilac"` and sets `dataset.theme === "pop"`.
- Rehearse copy hygiene (after pressing `\` to enter Rehearse mode):
  - `document.body.innerText` contains ZERO occurrences of `"Share #s="`, `"Cmd+K"`, or `"Fork to Arrange"` (including screen-reader aria-live text!).
  - Displays `"Share"` and `"Edit copy"`.
- File menu (`jiwa ▾`):
  - Contains `"New: Single Melody"` and `"New: SSAATTBB Divisi (8-Part)"` (right after `"New: SATB Choir"`, keeping `"New: Single Melody"`, `"New: String Quartet"`, `"New: Clarinet + Piano"` contiguous).

**Boundary & Mutant-Killing Cases**
- **M8.1 (Header bloat mutant):** `.jiwa-header` height `> 40px` or `.jiwa-header-control` count `> 6` fails.
- **M8.2 (Mood button wrong group mutant):** Placing mood buttons inside `transport` or `share` breaks `=== 1` button invariant (`ac11`, `ac14`, `ac27`).
- **M8.3 (Hidden aria-live jargon mutant):** Leaving `"Fork to Arrange"` in `editorSession.ts` aria-live announcement leaks into `document.body.innerText` and fails.
- **M8.4 (Non-contiguous menu mutant):** Inserting `"New: SSAATTBB Divisi (8-Part)"` between `"New: Single Melody"` and `"New: String Quartet"` fails `chromeViews.test.ts`.
- **M8.5 (No-persistence mutant):** Reloading after clicking `mood-btn-lilac` reverts to `"indigo"` and fails.

**Verification Oracle Command:**
```bash
npx --prefix web playwright test web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts
```

---

### AC-9 — Active-Bar Glow, Multi-Page Playhead Fix & Offline E2E Suite

**Deterministic Assertions**
- During playback, `SvgOverlayRenderer` renders `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow">` in the SVG DOM beneath `.jiwa-playhead` (`glowIndex < playheadIndex` in parent child order).
- On a multi-page score, `.jiwa-playhead` remains rendered on the active page (not wiped by subsequent page iterations).
- 8-voice rehearsal E2E (`ssaattbb-choir` opened from menu or `?preset=ssaattbb-choir`):
  - Enter Rehearse mode (`\`).
  - Pressing `6` spotlights `T2` (staff 6) and dims sibling staves to `~0.28` opacity.
  - Pressing `8` spotlights `B2` (staff 8) and dims sibling staves (including staff 7 and staff 1) to `~0.28` opacity.
  - `.jiwa-rehearse-dock` wraps cleanly without clipping voice pills.
- Mobile `390×844` check (`ac17-rehearsal-link-mobile.spec.ts`):
  - Targets `page.getByTestId("share-trigger")` instead of `"Share #s="`.
  - Preserves all `44×44px` minimum mobile tap-target assertions.
- Zero `console.error`, zero `pageerror`, zero external network requests, and zero HTTP `>= 400` responses across all offline Playwright specs.

**Boundary & Mutant-Killing Cases**
- **M9.1 (Z-order occlusion mutant):** `.jiwa-active-bar-glow` rendered after `.jiwa-playhead` obscures the caret and fails child-order assertion.
- **M9.2 (Multi-page wipe mutant):** Calling `updatePlayhead` inside the per-page loop clears the playhead on non-final pages.
- **M9.3 (Stale `ac17` selector mutant):** Leaving `"Share #s="` selector in `ac17-rehearsal-link-mobile.spec.ts` breaks the mobile spec.
- **M9.4 (Console/404 noise mutant):** Any console error or HTTP `>= 400` fails the run.

**Verification Oracle Command:**
```bash
npx --prefix web playwright test web/e2e/ac01*.spec.ts web/e2e/ac02*.spec.ts web/e2e/ac06*.spec.ts web/e2e/ac11*.spec.ts web/e2e/ac14*.spec.ts web/e2e/ac15*.spec.ts web/e2e/ac17-rehearsal-link-mobile.spec.ts web/e2e/ac21*.spec.ts web/e2e/ac26*.spec.ts web/e2e/ac27*.spec.ts web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts
```

---

### AC-10 — Goal Oracle & Protected-Path Proof Gate

**Required Oracle Checks (`>= 7/11`, `63.64%`)**
1. `go-core-zero-regression`
2. `ssaattbb-8voice-divisi-core-and-links`
3. `web-typecheck-and-unit-tests`
4. `design-tokens-and-offline-fonts`
5. `beat-click-playhead-contract`
6. `e2e-asymmetric-first-run-hero`
7. `e2e-studio-moods-and-rehearse-copy`

**Strictly Untouched / Protected Paths (Zero Diff Required)**
- `pkg/core/**`
- `cmd/**`
- `scripts/goal-rehearsal-ux-oracle.sh`
- `scripts/goal-verify.sh`
- `testdata/corpus/**`
- `docs/ontology.cue`
- `.bizwf/goals/**`
- `.github/workflows/**`
- `Makefile`, `go.mod`, `go.sum`

**Verification Oracle Command:**
```bash
./scripts/goal-rehearsal-ux-oracle.sh && go test -race -count=1 ./... && git diff --name-only main...HEAD
```

---

## 3. Handoff Note for SEiT (`07-working-tool.md`)

- Execute AC-1..AC-5 unit/parity checks first, then AC-6..AC-9 offline Playwright specs, then AC-10 goal oracle + protected-path diff audit.
- Any failure in `ac01`, `ac02`, `ac06`, `ac11`, `ac14`, `ac15`, `ac17`, `ac21`, `ac26`, `ac27`, or `ac28` or any oracle check below `7/11` blocks sign-off.
- Do not modify `03c-test-fixtures.md` to weaken assertions after reading SWE implementation code; route implementation defects back to the owning domain (`web-8voice-and-playhead-domain` or `web-indigo-hero-chrome-e2e`).

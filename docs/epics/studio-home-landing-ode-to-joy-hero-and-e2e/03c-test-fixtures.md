# 03c. Independent QA Test Plan & Fixtures — `studio-home-landing-ode-to-joy-hero-and-e2e`

> **Epic:** `studio-home-landing-ode-to-joy-hero-and-e2e` (`jiwa` — Goal `studio-home-landing-and-ode-to-joy-hero`, Vertical Epic 1 of 2)  
> **Stage:** 3B — QA Agent (Black-Box Independent Oracle)  
> **Upstream Gate Verified:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:studio-home-landing-and-ode-to-joy-hero`, `hitl_required: true`)  
> **Target Verification Consumer:** `seit-agent` (`07-working-tool.md`)

---

## Black-Box Independence Attestation

This test plan and its deterministic fixtures were authored strictly from approved specification artifacts and repository rules:

- **Read:** `docs/epics/studio-home-landing-ode-to-joy-hero-and-e2e/01-destination-document.md`, `docs/epics/studio-home-landing-ode-to-joy-hero-and-e2e/02b-epic-prd.md`, `docs/epics/studio-home-landing-ode-to-joy-hero-and-e2e/04a-trd-i-c4.md` (placeholder at authoring time), `AGENTS.md`, and `scripts/goal-studio-home-oracle.sh`.
- **Upstream Gate Check:** Confirmed via `bizwf check --epic studio-home-landing-ode-to-joy-hero-and-e2e --json` and `bizwf board --json` that `destination-doc` and `epic-prd` (`02b-epic-prd.md`) are `approved` by `goal-charter:studio-home-landing-and-ode-to-joy-hero`, goal `studio-home-landing-and-ode-to-joy-hero` has `approved_by: "human"`, and epic column is `4_Arch_UX_QA`.
- **Forbidden Paths Honored (`forbid_file_match`):** Zero files matching `internal/adapters/*` or `(^|/)src/*` were read or written. All fixtures derive strictly from the PRD contracts so `SEiT` tests remain an independent behavioral oracle.

---

## Oracle Progress & Scope Target (6/6)

| Oracle Check ID | Scope | Target Status |
| :--- | :--- | :--- |
| `check:go-core-zero-regression` | Go core tests + WASM gzip `<= 2,621,440 B` | **PASS** |
| `check:entry-js-bundle-budget-preserved` | `index-*.js <= 163,840 B` raw / `<= 61,440 B` gz, `>= 4` chunks | **PASS** |
| `check:studio-home-contracts-and-navigation` | Zero hymn copy, Studio Home tokens, `Studio Home` File menu | **PASS** |
| `check:web-typecheck-and-unit-tests` | `tsc` typecheck + Vitest unit suites | **PASS** |
| `check:e2e-studio-home-and-real-ode-to-joy-demo` | Bare `/`, real 16-bar audition, Open Demo, Return Home, MCP | **PASS** |
| `check:e2e-shared-link-bypass-and-dual-viewport-parity` | `#s=` zero-chunk bypass + Desktop `1440x900` & Mobile `390x844` | **PASS** |

- **Expected Summary Line:** `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True`
- **Expected Metric:** `BIZWF_ORACLE_METRIC=100.0`

---

## Acceptance Criteria Test Specifications & Fixtures (`AC-1` – `AC-12`)

### AC-1 — Bare `/` Studio Home Landing (`US-1`)

**Requirement:** Opening bare `/` (no `#s=` hash, no `?preset=` query) renders `[data-testid="studio-home"]`, hides `.jiwa-sheet`, removes `.jiwa-boot-loader`, and warms WASM, Verovio, and `ode-to-joy.jiwa.json` in parallel with zero `"Abide With Me"` or `"W. H. Monk"` copy anywhere on the page or in `emptyPresetView.ts`.

#### Deterministic Input Payload & Expected Output Fixture

| Field / Input | Expected Value / Assertion |
| :--- | :--- |
| Route | `/` (`location.hash === ""`, `location.search === ""`) |
| Root container | `[data-testid="studio-home"]` visible (and retains `.jiwa-empty-picker` class) |
| Score sheet visibility | `.jiwa-sheet` has `hidden === true` while `snap.score === null` (`Booting` and `EmptyPresetPicker`) |
| Boot loader | `.jiwa-boot-loader` removed / absent once mounted |
| Background warmup | Core `init()`, engraver `init()`, and `demoLoader.load()` all start concurrently while Studio Home is painted |
| Featured hero metadata | Contains `"Ode to Joy"` and `"Ludwig van Beethoven"` (`16 bars · SATB · D Major`) |
| Legacy hymn copy | `0` occurrences of `"Abide With Me"` or `"W. H. Monk"` (case-insensitive) in DOM and `emptyPresetView.ts` |
| Initial lazy chunks | `arrange-*.js` and `agent-*.js` NOT fetched on initial bare `/` load |

#### Boundary & Mutant-Killing Test Cases

1. **Direct-boot regression mutant:** Opening bare `/` must NOT transition straight to an active score or expose `.jiwa-sheet` (kills mutant keeping `bootBareWithDemo` active).
2. **Live-deploy visibility race mutant:** Before `coreLife.init()` or `demoLoader.load()` resolves, assert `.jiwa-sheet` is already `hidden === true` (prevents `hero-open-score-btn` vs `.jiwa-sheet` race).
3. **Sequential warmup mutant:** Hold `coreLife.init()` with a deferred promise; assert `demoLoader.load()` is invoked before `coreLife.init()` resolves AND `[data-testid="studio-home"]` is already rendered.
4. **Legacy selector mutant:** Assert `[data-testid="studio-home"]` is used as root (not legacy `hero-screen`).
5. **Unhandled rejection mutant:** Reject background `coreLife.init()` or `demoLoader.load()` on bare `/`; assert zero `unhandledRejection` events.

#### Verification Oracle Command (`SEiT`)

```bash
! grep -rniE 'Abide With Me|W\. H\. Monk' web/src/editor/adapters/emptyPresetView.ts
grep -q 'studio-home' web/src/editor/adapters/emptyPresetView.ts
npm --prefix web run test -- editorShell.test.ts chromeViews.test.ts
npx --prefix web playwright test e2e/studio-home-landing.spec.ts --grep "bare /|Studio Home"
```

---

### AC-2 — Real 16-Bar *Ode to Joy* Audition & Voice Spotlights (`US-2`)

**Requirement:** Clicking `[data-testid="hero-play-btn"]` compiles and plays the real 16-bar `ode-to-joy.jiwa.json` score via Go core (with zero 1-bar `HERO_CADENCE_STEPS` stub remaining in `emptyPresetView.ts`). Clicking `S`, `A`, `T`, or `B` toggles per-voice spotlight cleanly (`aria-pressed`), and clicking `■ Stop` or leaving Studio Home stops playback and resets mix state to full SATB.

#### Deterministic Input Payload & Expected Output Fixture

| Step / Input | Expected State & Side Effects |
| :--- | :--- |
| Source code check | Zero occurrences of `HERO_CADENCE_STEPS` in `web/src/editor/adapters/emptyPresetView.ts` |
| Compiled audition plan | Real `ode-to-joy.jiwa.json` loaded into core session; compiled `PlaybackPlan` has `16` bars, duration `32.0s` |
| Part ID map | Soprano = `p_17`, Alto = `p_97`, Tenor = `p_175`, Bass = `p_253` (extracted by role) |
| Click `[data-testid="hero-play-btn"]` while stopped | Awaits warmup + `demoLoader.load()`, invokes `pbPlan.loadPlan`, `pbRehearse.setMixState`, `pbCtrl.play(0)`; button toggles `aria-pressed="true"` / stop state |
| Click `[data-testid="hero-audition-soprano"]` while playing | Toggles Soprano spotlight live (`aria-pressed="true"`) with zero playback interruption; other voice pills `aria-pressed="false"` |
| Click `[data-testid="hero-audition-alto"]` / `tenor` / `bass` while stopped | Spotlights chosen voice and starts real audition playback |
| Click `[data-testid="hero-play-btn"]` while playing (`■ Stop`) | Calls `pbCtrl.stop()`, resets button to `"▶ Audition"` (`aria-pressed="false"`) |
| Natural end of playback | Resets button to `"▶ Audition"` |
| Leave Studio Home (Open Demo / Template / Import / Dispose) | Stops playback, resets mix state to full SATB, clears `planLoadedInPlayback` |
| Offline demo fetch failure | Degrades politely via status announcement; zero thrown errors or crashes |

#### Boundary & Mutant-Killing Test Cases

1. **1-bar stub mutant:** Fail if `HERO_CADENCE_STEPS` remains in `emptyPresetView.ts` or if audition duration is `< 16` bars / `< 30s`.
2. **Cold-click race mutant:** Click `hero-play-btn` before background warmup resolves; assert audition waits for warmup under the load-epoch guard without throwing an uninitialized-core error.
3. **Spotlight leak mutant:** Spotlight Soprano during hero audition, then click `hero-open-score-btn`; assert mix state resets to full SATB so the editor never opens with Alto/Tenor/Bass muted.
4. **Re-click replay mutant:** Stop and click `hero-play-btn` a second time; assert cached plan and part-ID map are reused without unnecessary redundant compilation.
5. **Voice pill `aria-pressed` mutant:** Assert `aria-pressed` strictly reflects active spotlight state for all 4 pills (`hero-audition-soprano`, `hero-audition-alto`, `hero-audition-tenor`, `hero-audition-bass`).

#### Verification Oracle Command (`SEiT`)

```bash
! grep -q 'HERO_CADENCE_STEPS' web/src/editor/adapters/emptyPresetView.ts
npm --prefix web run test -- editorShell.test.ts lazyStudioPanels.test.ts chromeViews.test.ts
npx --prefix web playwright test e2e/studio-home-landing.spec.ts --grep "audition|spotlight"
```

---

### AC-3 — 1-Click Open Demo (`US-2`)

**Requirement:** Clicking `[data-testid="hero-open-score-btn"]` hides `[data-testid="studio-home"]`, reveals `.jiwa-sheet`, and renders Beethoven's 16-bar *Ode to Joy* with title `"Ode to Joy"`, composer `"Ludwig van Beethoven"`, `>= 16` measures, and `>= 60` SVG `g.note` elements with positive bounding boxes.

#### Deterministic Input Payload & Expected Output Fixture

| Field | Expected Value |
| :--- | :--- |
| Trigger | Click `[data-testid="hero-open-score-btn"]` (`"Open Demo: Ode to Joy"`) |
| Studio Home visibility | `[data-testid="studio-home"]` hidden / detached |
| Sheet visibility | `.jiwa-sheet` visible (`hidden === false`) |
| Metadata | Title `"Ode to Joy"`, Composer `"Ludwig van Beethoven"` |
| Engraved measure count | `>= 16` measures |
| Rendered note count | `>= 60` SVG `g.note` elements inside `.jiwa-sheet` |
| Hit-map / bounding boxes | Every rendered `g.note` / AST `eventId` resolves to `width > 0 && height > 0` |
| Hero audition cleanup | If audition was playing when clicked, playback stops and mix resets to full SATB |

#### Boundary & Mutant-Killing Test Cases

1. **Container-only E2E mutant:** Assert actual engraved `g.note` count `>= 60` and score metadata (`"Ode to Joy"` / `"Ludwig van Beethoven"`), not just `.jiwa-sheet` visibility.
2. **Zero-bbox mutant:** Assert positive `width > 0` and `height > 0` on rendered note bounding boxes.
3. **Cold-click before warmup mutant:** Clicking `hero-open-score-btn` immediately after first paint awaits the shared warmup promise and still renders all `>= 60` notes without error.

#### Verification Oracle Command (`SEiT`)

```bash
npx --prefix web playwright test e2e/studio-home-landing.spec.ts --grep "Open Demo|hero-open-score-btn"
```

---

### AC-4 — Grouped Templates & Import Cards (`US-3`)

**Requirement:** Studio Home displays grouped *New Templates* (`SATB Choir`, `SSAATTBB 8-Part`, `SATB + Piano`, `Single Melody`, `String Quartet`, `Clarinet + Piano`) and *Import Score* (`.musicxml / .mxl` with `empty-import-musicxml-btn`, `.jiwa.json` with `empty-import-json-btn`), each dispatching its typed editor action cleanly.

#### Deterministic Input Payload & Expected Output Fixture

| Card Container (`data-testid`) | Expected Items & Order |
| :--- | :--- |
| `studio-home-templates` | Contiguous 6 ensemble templates: `SATB Choir`, `SSAATTBB 8-Part`, `SATB + Piano`, `Single Melody`, `String Quartet`, `Clarinet + Piano` |
| `studio-home-import` | `[data-testid="empty-import-musicxml-btn"]` (`.musicxml / .mxl`) and `[data-testid="empty-import-json-btn"]` (`.jiwa.json`) |
| `studio-home-agent` | Concise offline-safe MCP description + `[data-testid="hero-connect-agent-btn"]` |

#### Boundary & Mutant-Killing Test Cases

1. **Missing template mutant:** Assert all `6` exact templates are present inside `[data-testid="studio-home-templates"]` in contiguous order.
2. **Detached import button mutant:** Assert clicking `empty-import-musicxml-btn` and `empty-import-json-btn` triggers their respective typed import action/handler (not no-op).
3. **Misplaced card mutant:** Assert import buttons live inside `[data-testid="studio-home-import"]`, not flattened outside the card structure.

#### Verification Oracle Command (`SEiT`)

```bash
npm --prefix web run test -- chromeViews.test.ts
```

---

### AC-5 — Score-Optional MCP Onboarding Entry (`US-4`)

**Requirement:** Clicking `[data-testid="hero-connect-agent-btn"]` on Studio Home (when `score === null`) lazy-loads `agent-*.js` and opens `[data-testid="agent-modal"]` directly on `[data-testid="agent-tab-mcp"]` (`aria-selected="true"`, `[data-testid="agent-panel-mcp"]` visible), where client tabs and Live MCP Self-Test work with zero errors.

#### Deterministic Input Payload & Expected Output Fixture

| Scenario / Input | Expected Output / State |
| :--- | :--- |
| `CanOpenAgentBridgeSpec({ posture: "arrange", score: null, readOnlyHashLock: false, initialTab: "mcp" })` | `true` |
| `CanOpenAgentBridgeSpec({ posture: "arrange", score: null, readOnlyHashLock: false, initialTab: "byok" })` | `false` |
| `CanOpenAgentBridgeSpec({ posture: "arrange", score: null, readOnlyHashLock: false })` (omitted) | `false` (preserves backward compatibility) |
| `CanOpenAgentBridgeSpec({ posture: "rehearse", score: null, readOnlyHashLock: false, initialTab: "mcp" })` | `false` (Rehearse airgap absolute) |
| `CanOpenAgentBridgeSpec({ posture: "arrange", score: null, readOnlyHashLock: true, initialTab: "mcp" })` | `false` (read-only hash lock absolute) |
| Click `hero-connect-agent-btn` on Studio Home | Dispatches `{ type: "OpenAgentBridge", initialTab: "mcp" }`; fetches `agent-*.js` lazily; opens `[data-testid="agent-modal"]` |
| Active tab on open | `[data-testid="agent-tab-mcp"]` has `aria-selected="true"`; `[data-testid="agent-panel-mcp"]` is visible |
| Switch to BYOK tab while `score === null` | **Compose & Preview Diff** button is disabled and shows a hint to open or create a score first |
| Live MCP Self-Test from Studio Home | Succeeds with zero errors (using `__jiwaMcp` registered during core warmup) |

#### Boundary & Mutant-Killing Test Cases

1. **Backward-compat break mutant:** Calling `CanOpenAgentBridgeSpec` without `initialTab` when `score === null` must still return `false`.
2. **Rehearse airgap bypass mutant:** Calling `CanOpenAgentBridgeSpec` with `initialTab: "mcp"` while `posture === "rehearse"` OR `readOnlyHashLock === true` must return `false`.
3. **Wrong default tab mutant:** Re-opening Agent Studio from Studio Home after previously viewing BYOK must switch to `snap.agentModalTab` (`"mcp"`), NOT stick on the stale tab.
4. **Eager agent chunk mutant:** `agent-*.js` must NOT be fetched until `hero-connect-agent-btn` is clicked.
5. **Enabled BYOK submit on null score mutant:** Switching to BYOK while `score === null` must disable Compose & Preview Diff.

#### Verification Oracle Command (`SEiT`)

```bash
npm --prefix web run test -- agentBridgeUi.test.ts editorShell.test.ts
npx --prefix web playwright test e2e/studio-home-landing.spec.ts --grep "MCP|agent"
```

---

### AC-6 — Return-to-Home Navigation & Dirty Guard (`US-5`)

**Requirement:** Clicking **Studio Home** in `jiwa ▾` (`[data-testid="studio-home-menu-btn"]`) or `Cmd+K` Command Palette returns cleanly to `[data-testid="studio-home"]` with `.jiwa-sheet` hidden and playback stopped when clean. When unsaved edits exist, cancelling the discard confirmation keeps the active score intact; confirming discards edits and returns to Studio Home.

#### Deterministic Input Payload & Expected Output Fixture

| Scenario / Input | Expected State & Side Effects |
| :--- | :--- |
| File Menu (`jiwa ▾`) | `"Studio Home"` (`data-testid="studio-home-menu-btn"`) is the **first** item inside `"Open & Import"`, preserving all 4 section headings and contiguous preset order |
| Command Palette (`Cmd+K`) | `"Studio Home"` appears under `"score-file"` category (available in both Arrange and Rehearse) |
| Return while clean (`dirty === false`) | Dispatches `ReturnToStudioHomeRequested` → `ConfirmReturnToStudioHome` → `ReturnToStudioHome`; `score: null`, `substate: "EmptyPresetPicker"`, `posture: "arrange"`, `transport: "Stopped"`, `history` clean, overlays/popovers/errors cleared, `readOnlyHashLock: false`, `StopPlayback`, `SyncUnloadGuard`, `SyncSpotlightCssAttr`, `ClearLocationHash` (when needed) |
| Return while dirty, user **cancels** discard confirm | `ui.confirmDiscardUnsaved()` returns `false`; active score, dirty flag, and `.jiwa-sheet` stay intact |
| Return while dirty, user **confirms** discard confirm | `ui.confirmDiscardUnsaved()` returns `true`; playback stops, cached plans reset, viewport clears/hides, `[data-testid="studio-home"]` appears |
| Malformed `#s=` boot error regression check | `BootFailed` followed by `BootToEmpty` still keeps its error banner visible (because `BootToEmpty` was NOT conflated with `ReturnToStudioHome`) |

#### Boundary & Mutant-Killing Test Cases

1. **Silent-discard mutant:** Mark score dirty, click `studio-home-menu-btn`, return `false` from `confirmDiscardUnsaved()`; assert active score is NOT wiped and `.jiwa-sheet` stays visible.
2. **Error-banner wipe mutant:** Emit `BootFailed` followed by `BootToEmpty` (malformed `#s=`); assert the error banner stays visible (kills mutant merging `ReturnToStudioHome` reset into `BootToEmpty`).
3. **Stale playback / hash lock mutant:** Return home from a playing score or `#s=` link; assert `transport === "Stopped"`, `readOnlyHashLock === false`, and `ClearLocationHash` is emitted when needed.
4. **Menu-order break mutant:** Assert `"Open & Import"` keeps all 4 section headings and contiguous preset ordering with `"Studio Home"` first.

#### Verification Oracle Command (`SEiT`)

```bash
grep -q 'Studio Home' web/src/editor/adapters/chromeHeaderView.ts
npm --prefix web run test -- chromeViews.test.ts editorShell.test.ts
npx --prefix web playwright test e2e/studio-home-landing.spec.ts --grep "Studio Home|dirty|Return"
```

---

### AC-7 — `#s=` Shared-Link Bypass & Zero-Chunk Airgap (`US-6`)

**Requirement:** Opening any `#s=1...` shared link bypasses Studio Home completely, lands straight in Rehearse mode with engraved notes visible, and fetches `0` `arrange-*.js`, `0` `agent-*.js`, and `0` `modals-*.js` chunks.

#### Deterministic Input Payload & Expected Output Fixture

| Metric / Assertion | Expected Value |
| :--- | :--- |
| URL | `/#s=1<valid-encoded-score>` |
| Studio Home visibility | `[data-testid="studio-home"]` NOT rendered / bypassed |
| Mode & notes | Rehearse posture active; `.jiwa-sheet` visible with engraved `g.note` elements (`> 0`) |
| `arrange-*.js` requests | `0` |
| `agent-*.js` requests | `0` |
| `modals-*.js` requests | `0` |

#### Boundary & Mutant-Killing Test Cases

1. **Accidental Studio Home flash mutant:** Opening `#s=1...` must NOT request `modals-*.js` at any point during navigation or settle.
2. **Airgap chunk leak mutant:** Collect all `response.url()` ending in `.js` during `#s=` load; assert zero filenames match `/(^|\/)(arrange|agent|modals)-.*\.js/`.

#### Verification Oracle Command (`SEiT`)

```bash
npx --prefix web playwright test e2e/studio-home-landing.spec.ts --grep "shared link|#s=|bypass"
```

---

### AC-8 — Bundle Budget & Offline Spacing Tokens (`US-1`, `US-6`)

**Requirement:** `npm --prefix web run build` emits `index-*.js <= 160 KB` (`163,840 B`) raw and `<= 60 KB` (`61,440 B`) gzipped across `>= 4` JS chunks. All Studio Home CSS uses `tokens.css` `--space-*` variables with zero external CDN URLs.

#### Deterministic Input Payload & Expected Output Fixture

| Metric | Ceiling / Requirement |
| :--- | :--- |
| `web/dist/assets/index-*.js` raw bytes | `<= 163,840` B (`160 KB`) |
| `web/dist/assets/index-*.js` gzip (level 9) bytes | `<= 61,440` B (`60 KB`) |
| Total split `.js` chunks in `web/dist/assets/` | `>= 4` |
| Studio Home CSS (`web/src/styles/editor.css`) | Uses `--space-*` tokens from `tokens.css`; `0` external CDN URLs (`http://` / `https://`) |

#### Boundary & Mutant-Killing Test Cases

1. **Entry bloat mutant:** Importing `emptyPresetView.ts` or `agentBridgeModalView.ts` statically into `index-*.js` breaks lazy isolation and pushes entry size/chunk assertions.
2. **External CDN leak mutant:** Fail if `web/src/styles/editor.css` introduces any `url(http...)` or `@import url(http...)` external asset.

#### Verification Oracle Command (`SEiT`)

```bash
npm --prefix web run build
python3 - <<'EOF'
import gzip, os, re
assets = "web/dist/assets"
js = sorted(f for f in os.listdir(assets) if f.endswith(".js"))
entry = [f for f in js if f.startswith("index-")][0]
raw = open(os.path.join(assets, entry), "rb").read()
gz = gzip.compress(raw, compresslevel=9)
assert len(raw) <= 163_840, f"{entry} raw {len(raw)} > 163840"
assert len(gz) <= 61_440, f"{entry} gz {len(gz)} > 61440"
assert len(js) >= 4, f"chunks {len(js)} < 4"
css = open("web/src/styles/editor.css", encoding="utf-8").read()
assert "--space-" in css, "editor.css must use --space-* tokens"
assert not re.search(r'url\(\s*["\']?https?://', css, re.I), "external CDN URL in editor.css"
print(f"AC-8 OK: {entry} raw={len(raw)}B gz={len(gz)}B chunks={len(js)}")
EOF
```

---

### AC-9 — Locked Architecture Invariants

**Requirement:** `pkg/core/**` and `web/src/editor/domain/ports.ts` (`15` exported interfaces) remain completely untouched, and every file in `web/src/editor/domain/*.ts` stays `<= 500` LOC with zero DOM or browser global imports.

#### Deterministic Input Payload & Expected Output Fixture

| Gate | Expected Value |
| :--- | :--- |
| `git diff --name-only -- pkg/core web/src/editor/domain/ports.ts` | Empty output |
| `export interface ` count in `web/src/editor/domain/ports.ts` | Exactly `15` |
| Max line count of every `web/src/editor/domain/*.ts` | `<= 500` (including `editorSession.ts` and new `studioHomePolicy.ts`) |
| `studioHomePolicy.ts` LOC | `<= 60` (per Section 4 contract) |
| Domain purity | `valueObjects.test.ts` and `domainPurity.test.ts` pass (`0` DOM/browser globals) |

#### Boundary & Mutant-Killing Test Cases

1. **500-LOC overflow mutant:** Placing full reset logic inline inside `editorSession.ts` (`482 LOC` baseline) pushes it past `500` lines and fails the domain cap.
2. **Port-mutation mutant:** Adding a 16th interface or editing `ports.ts` fails both `git diff` and the `15`-interface check.
3. **Domain DOM leak mutant:** Referencing `window`, `document`, or `HTMLElement` in `studioHomePolicy.ts` fails `domainPurity.test.ts`.

#### Verification Oracle Command (`SEiT`)

```bash
test -z "$(git diff --name-only -- pkg/core web/src/editor/domain/ports.ts)"
test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15
for f in web/src/editor/domain/*.ts; do
  lines=$(wc -l < "$f")
  test "$lines" -le 500 || { echo "FAIL: $f has $lines lines (> 500)"; exit 1; }
done
npm --prefix web run test -- valueObjects.test.ts domainPurity.test.ts
```

---

### AC-10 — Typecheck & Unit Tests Green

**Requirement:** `npm --prefix web run typecheck` and `npm --prefix web run test` pass `100%` with updated assertions across `chromeViews.test.ts`, `agentBridgeUi.test.ts`, `lazyStudioPanels.test.ts`, `editorShell.test.ts`, and new pure domain tests.

#### Deterministic Input Payload & Expected Output Fixture

- `npm --prefix web run typecheck` exits `0` (`0` TypeScript errors).
- `npm --prefix web run test` exits `0` (`100%` Vitest suites pass).
- Pure domain unit tests explicitly cover `StudioHomePolicy` and `CanOpenAgentBridgeSpec` (`initialTab: "mcp"` with `score: null` allowed in Arrange, blocked in Rehearse / `readOnlyHashLock`).

#### Verification Oracle Command (`SEiT`)

```bash
npm --prefix web run typecheck && npm --prefix web run test
```

---

### AC-11 — Dual-Viewport E2E Parity (`US-6`)

**Requirement:** `npx playwright test e2e/studio-home-landing.spec.ts` passes across Desktop (`1440x900`) and Mobile (`390x844`) with header height `<= 40px`, `<= 6` header control groups, zero horizontal overflow (`scrollWidth <= innerWidth + 1`), and zero console, page, or HTTP `>= 400` errors.

#### Deterministic Input Payload & Expected Output Fixture

| Viewport | Dimensions | Header Height | Control Groups | Horizontal Overflow | Console / Page / HTTP >= 400 Errors |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Desktop | `1440x900` | `<= 40px` | `<= 6` | `scrollWidth <= innerWidth + 1` | `0` |
| Mobile | `390x844` | `<= 40px` | `<= 6` | `scrollWidth <= innerWidth + 1` | `0` |

- Mobile key action buttons meet touch-target guideline (`>= 44px` height).
- Spec file resides at `web/e2e/studio-home-landing.spec.ts`.

#### Boundary & Mutant-Killing Test Cases

1. **Header wrap mutant on `390x844`:** Fails if mobile header height exceeds `40px` or control groups exceed `6`.
2. **Sub-pixel overflow mutant:** Fails if `document.documentElement.scrollWidth > window.innerWidth + 1` on either viewport.
3. **Silent runtime error mutant:** Attach listeners for `page.on("console", ...)` (`error`), `page.on("pageerror", ...)`, and `page.on("response", ...)` (`status >= 400`); assert all three arrays are empty.

#### Verification Oracle Command (`SEiT`)

```bash
test -f web/e2e/studio-home-landing.spec.ts
npx --prefix web playwright test e2e/studio-home-landing.spec.ts --reporter=list
```

---

### AC-12 — Full `6/6` Goal Oracle Pass

**Requirement:** `./scripts/goal-studio-home-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` and `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True`. Also confirm zero modifications to Forbidden or Protected Charter Paths.

#### Protected / Forbidden Paths (Must Have Empty `git diff`)

- `scripts/goal-studio-home-oracle.sh`
- `scripts/goal-verify.sh`
- `testdata/corpus/**`
- `docs/ontology.cue`
- `pkg/core/**`
- `.bizwf/goals/**`
- `.github/workflows/**`
- `Makefile`, `go.mod`, `go.sum`

#### Verification Oracle Command (`SEiT`)

```bash
./scripts/goal-studio-home-oracle.sh
go test -race -count=1 ./pkg/core/...
git diff --name-only -- \
  scripts/goal-studio-home-oracle.sh scripts/goal-verify.sh \
  testdata/corpus docs/ontology.cue pkg/core \
  .bizwf/goals .github/workflows Makefile go.mod go.sum
```

---

## Summary Mutant-Killing Matrix

| Behavioral Mutant | Killing AC / Test Case |
| :--- | :--- |
| Bare `/` auto-loads score instead of Studio Home | AC-1 visible `studio-home` + hidden `.jiwa-sheet` |
| `.jiwa-sheet` flashes visible during warmup | AC-1 `hidden === true` while `snap.score === null` |
| Legacy `"Abide With Me"` / `"W. H. Monk"` copy remains | AC-1 grep + E2E text assertion |
| 1-bar `HERO_CADENCE_STEPS` stub left in `emptyPresetView.ts` | AC-2 source grep + real 16-bar (`32.0s`) plan assertion |
| Voice spotlight bleeds into editor after Open Demo | AC-2 teardown test asserting reset to full SATB |
| Cold click on Audition/Open Demo throws before warmup | AC-1 / AC-2 / AC-3 deferred-init race tests |
| Demo open E2E passes without engraving notes | AC-3 asserts `>= 60` SVG `g.note` + positive bboxes |
| Missing template or detached import button | AC-4 contiguous 6-template & import card tests |
| `CanOpenAgentBridgeSpec` breaks score-required BYOK default | AC-5 omitted / `"byok"` `initialTab` returns `false` |
| `#s=` Rehearse bypasses airgap via `initialTab: "mcp"` | AC-5 Rehearse / `readOnlyHashLock` always returns `false` |
| Agent modal re-opens on stale BYOK tab | AC-5 asserts active `agent-tab-mcp` on open from Studio Home |
| Return Home silently discards dirty score | AC-6 cancel confirm preserves score intact |
| `BootToEmpty` clears malformed `#s=` error banner | AC-6 `BootFailed` + `BootToEmpty` regression test |
| `#s=` link loads `arrange-`, `agent-`, or `modals-` chunk | AC-7 network response JS filename filter (`0` matches) |
| Entry chunk exceeds `160 KB` raw / `60 KB` gz | AC-8 build budget check (`<= 163,840 B` / `<= 61,440 B`) |
| `editorSession.ts` > `500` LOC or `ports.ts` modified | AC-9 LOC cap, `15`-interface count, empty `git diff` |
| Mobile header wrap or horizontal overflow | AC-11 `<= 40px` header, `<= 6` groups, `scrollWidth <= innerWidth + 1` |
| Silent console / page / HTTP `>= 400` error in E2E | AC-11 zero-error listeners across both viewports |

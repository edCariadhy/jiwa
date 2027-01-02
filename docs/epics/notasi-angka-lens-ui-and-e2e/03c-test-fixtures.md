# 03c. Independent Test Plan & Fixtures — `notasi-angka-lens-ui-and-e2e`

> **Epic:** `notasi-angka-lens-ui-and-e2e` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 2 of 2 — Final)
> **Stage:** 3B — QA Agent (Black-Box Independent Oracle)
> **Upstream Gate:** `02b-epic-prd.md` (`approved_by: goal-charter:optional-notasi-angka-lens`)
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md`, `01-destination-document.md`, `scripts/goal-notasi-angka-oracle.sh`, `docs/ontology.cue`, `AGENTS.md`, and test-contract surface checks (existing header/palette assertions and `ports.ts` interface lock). Zero implementation edits were performed.
> **Target Test Files for SEiT:** `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/e2e/notasi-angka-lens.spec.ts`

---

## 1. Execution Matrix & Global Oracles

| Gate | Command | Pass Condition | Covers |
| :--- | :--- | :--- | :--- |
| **G1 — Domain Purity & Ontology** | `npx --prefix web vitest run src/editor/domain/__tests__/domainPurity.test.ts && bizwf ontology check --repo . --json` | Exit `0`; `editorSession.ts <= 500` LOC; `status: "ok"` | AC-1, AC-2 |
| **G2 — Chrome & Shell Unit Suite** | `npx --prefix web vitest run src/editor/adapters/__tests__/chromeViews.test.ts src/editor/__tests__/editorShell.test.ts` | Exit `0`; all assertions green | AC-3..AC-8 |
| **G3 — Typecheck & Full Web Unit** | `npm --prefix web run typecheck && npm --prefix web run test` | Exit `0`; `0` TS errors; `ports.ts` lock intact | AC-1, AC-2, AC-8, AC-12 |
| **G4 — Dual-Viewport E2E** | `npx --prefix web playwright test e2e/notasi-angka-lens.spec.ts --reporter=list` | Exit `0`; Desktop `1440x900` & Mobile `390x844` green | AC-9, AC-10, AC-11 |
| **G5 — Frozen Goal Oracle** | `./scripts/goal-notasi-angka-oracle.sh` | `6/6` checks (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`) | AC-12 |
| **G6 — Charter Path Guardrail** | `git status --porcelain && git diff --name-only` | Only `web/src/**`, `web/e2e/**`, `docs/epics/**` touched | AC-2, AC-12 |

---

## 2. Acceptance Criteria Fixtures & Mutant-Killing Cases (`AC-1` – `AC-12`)

### AC-1 (US-1) — Pure Domain Lens State & `500`-Line Ratchet

**Targets:** `web/src/editor/domain/actions.ts`, `effects.ts`, `editorSession.ts`, `studioHomePolicy.ts`, and `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts`

#### Deterministic Input & Expected Output Fixtures

| Case | Initial State & Action | Expected State & Effects |
| :--- | :--- | :--- |
| **1A — Default boot state** | `EditorSessionFactory.createBooting()` | `snapshot().notationLens === "western"` |
| **1B — Switch to notasi-angka (Arrange)** | `posture: "arrange"`, `score !== null`, `SetNotationLens("notasi-angka")` | `notationLens === "notasi-angka"`, emits `SwitchNotationLens("notasi-angka")` |
| **1C — Switch in Rehearse & `#s=` read-only** | `posture: "rehearse"`, `readOnlyHashLock: true`, `SetNotationLens("notasi-angka")` | `notationLens === "notasi-angka"` (NOT blocked by `CanMutateInPostureSpec`) |
| **1D — Idempotent no-op** | `notationLens === "notasi-angka"`, `SetNotationLens("notasi-angka")` | Identical snapshot reference / `effects.length === 0` (no `CoalescedRenderScore`) |
| **1E — Load failure rollback** | `notationLens === "notasi-angka"`, `NotationLensLoadFailed(msg)` | `notationLens === "western"`, `errorBanner === msg`, emits `AnnounceAssertive` |
| **1F — Studio Home reset** | `notationLens === "notasi-angka"`, `ReturnToStudioHome` | `notationLens === "western"` |
| **1G — Manual fixture parity** | `directionNotesPolicy.test.ts` `makeSnap()` | Includes `notationLens: "western"` so typecheck passes |

#### Boundary & Mutant-Killing Cases
- **Kills posture-gating mutant:** `SetNotationLens` and `NotationLensLoadFailed` must be handled before `handleArrangeAction` so Rehearse and `#s=` links can switch lenses.
- **Kills spurious re-render mutant:** Re-selecting the active lens must emit `0` effects (prevents `verovioRendersOnSpotlight > 0`).
- **Kills 500-LOC ratchet breach:** `wc -l web/src/editor/domain/editorSession.ts` must stay `<= 500` (expected `493`–`496`), and `domainPurity.test.ts` passes with zero DOM/browser/`../adapters/` tokens.

#### SEiT Verification Oracle
```bash
wc -l web/src/editor/domain/*.ts
npx --prefix web vitest run src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/directionNotesPolicy.test.ts
```

---

### AC-2 (US-2) — Ontology-Safe DIP Loader & `ports.ts` Lock

**Targets:** `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/editor/domain/ports.ts`, `web/src/engraver/index.ts`, `web/vite.config.ts`

#### Deterministic Contract Assertions
- `EditorShellDeps` accepts optional `loadNotasiAngkaEngraver?: () => Promise<ScoreEngraverPort>` typed solely against existing `ScoreEngraverPort`.
- `web/src/main.ts` wires `() => import("./engraver/notasiAngkaEngraver").then((m) => m.createNotasiAngkaEngraver())`.
- Zero imports matching `engraver` appear anywhere under `web/src/editor/**`.
- `web/src/engraver/index.ts` contains zero references matching `/notasi/i`.
- `web/src/editor/domain/ports.ts` remains completely untouched with exact `15` exported interfaces.
- `web/vite.config.ts` remains completely untouched (outside Charter Allowed Paths).

#### Boundary & Mutant-Killing Cases
- **Kills direct-import ontology breach:** Any static or dynamic `import("../../engraver/...")` inside `web/src/editor/**` fails `bizwf ontology check --repo . --json`.
- **Kills `ports.ts` widening mutant:** Adding any new `export interface` to `web/src/editor/domain/ports.ts` breaks the `15`-interface lock.

#### SEiT Verification Oracle
```bash
bizwf ontology check --repo /home/edcariadhy/projects/jiwa --json
! grep -rn "engraver/notasi" web/src/editor/
! grep -i "notasi" web/src/engraver/index.ts
```

---

### AC-3 (US-2) — Single-Flight, Epoch Fencing & Error Rollback

**Target:** `web/src/editor/adapters/lazyNotationLens.ts` (tested via `editorShell.test.ts`)

#### Deterministic Lifecycle & Race Fixtures

| Case | Scenario | Expected Outcome |
| :--- | :--- | :--- |
| **3A — Single-flight dedup** | Dispatch `SetNotationLens("notasi-angka")` twice while first deferred loader promise is pending | `loadCalls === 1`, `initCalls === 1`; single instance reused |
| **3B — Stale switch-back fence** | Request `notasi-angka` (deferred), immediately switch back to `western`, then resolve deferred load | Instance is cached silently; active view stays Western; no surprise flip to numbered notation |
| **3C — Studio Home mid-load fence** | Request `notasi-angka` (deferred), dispatch `ReturnToStudioHome`, then resolve deferred load | Active view stays on Studio Home; no post-reset render or error |
| **3D — Missing loader rollback** | Construct shell without `loadNotasiAngkaEngraver`, dispatch `SetNotationLens("notasi-angka")` | Rolls back to `"western"`, sets `errorBanner`, populates `[data-testid="status-assertive"]` |
| **3E — Reject + retry recovery** | First load rejects (or `init()` throws); second load resolves | First attempt disposes partial instance, rolls back to `"western"` with `errorBanner` & assertive live text; retry succeeds cleanly |
| **3F — Stale failure suppression** | Request `notasi-angka` (deferred), switch back to `western`, then reject deferred load | No `errorBanner` and no assertive failure alert for the cancelled request |

#### Mutant-Killing Cases
- **Kills missing `inFlight` dedup mutant:** Double-clicking before chunk resolution must never call `loadNotasiAngkaEngraver` or `init()` twice.
- **Kills assertive-live wipe mutant:** Assert `[data-testid="status-assertive"]` still contains non-empty error text *after* `ChromeHeaderView.render()` runs following `NotationLensLoadFailed`.
- **Kills poisoned-cache-on-failure mutant:** Clearing `inFlight` and failed state on rejection is mandatory so a subsequent retry can succeed.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/editor/__tests__/editorShell.test.ts
```

---

### AC-4 (US-2) — Zero Cold-Boot Invocation & Clean Disposal

**Targets:** `web/src/editor/adapters/lazyNotationLens.ts`, `web/src/editor/adapters/editorShell.ts`

#### Deterministic Fixtures
1. **Cold Western boot:** Mount shell with score / demo / `#s=` hash and perform Western renders. Assert `loadNotasiAngkaEngraver` call count is strictly `0`.
2. **Loaded disposal:** Activate `notasi-angka` successfully, then call `shell.dispose()`. Assert both Western `engraver.dispose()` and lazy `notasiEngraver.dispose()` are called exactly `1` time.
3. **Mid-flight disposal:** Dispatch `SetNotationLens("notasi-angka")` with deferred loader, call `shell.dispose()` before resolution, then resolve deferred loader. Assert late-resolved `notasiEngraver.dispose()` is called `1` time with `0` unhandled rejections and `0` post-dispose renders/DOM writes.
4. **Pending rAF fallback:** Queue a render while lazy lens is still loading. Assert `executeRender()` renders safely with Western engraver rather than throwing `ErrEngraverNotReady`.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/editor/__tests__/editorShell.test.ts
```

---

### AC-5 (US-3 & US-4) — Zero-Footprint `jiwa ▾` View Menu

**Target:** `web/src/editor/adapters/chromeHeaderView.ts` (tested via `chromeViews.test.ts`)

#### Deterministic Fixtures
- `.jiwa-header-control` count is strictly `6` (never `>= 7`).
- `.jiwa-dropdown-menu .jiwa-dropdown-section-label` count is strictly `4` (`New Score`, `Open & Import`, `Export`, `View & History`).
- Zero visible elements in `.jiwa-header` (outside hidden `.jiwa-dropdown-menu`) match `/notasi|angka/i` on default boot.
- Inside `View & History`, both buttons exist:
  - `[data-testid="lens-notasi-angka-menu-btn"]` with exact text `"Notation Lens: Notasi Angka"` -> dispatches `{ type: "SetNotationLens", lens: "notasi-angka" }`.
  - `[data-testid="lens-western-menu-btn"]` with exact text `"Notation Lens: Western Staff"` -> dispatches `{ type: "SetNotationLens", lens: "western" }`.
- Clicking either button closes `.jiwa-dropdown-menu` (`hidden === true`) and restores canvas focus.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/editor/adapters/__tests__/chromeViews.test.ts
```

---

### AC-6 (US-3 & US-4) — Zero-Footprint Command Palette

**Target:** `web/src/editor/adapters/commandPaletteView.ts` (tested via `chromeViews.test.ts`)

#### Deterministic Fixtures
- `.jiwa-palette-group-heading` count is strictly `6` (never `>= 7`).
- Both `"Notation Lens: Notasi Angka"` and `"Notation Lens: Western Staff"` live under the existing `Score & File` (`score-file`) category.
- Neither item sets `arrangeOnly: true`: both remain visible and clickable in Arrange, Rehearse, and read-only `#s=` hash-locked snapshots.
- Constructing `CommandPaletteView` and calling `focus()` before `render(snap)` defaults cleanly without throwing.
- Selecting either item dispatches `CancelFocusScope` and the matching `SetNotationLens` action.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/editor/adapters/__tests__/chromeViews.test.ts
```

---

### AC-7 (US-2 & US-5) — Spotlight Parity & Active-Engraver Continuity

**Target:** `web/src/editor/adapters/editorShell.ts`

#### Deterministic Fixtures
1. Switch to `notasi-angka`, enter Rehearse posture, and trigger Alto Spotlight (`SetSpotlight` for staff 2).
2. Assert `viewport.setSpotlightStaff(2)` is applied and `metrics.verovioRendersOnSpotlight === 0`.
3. Switch Spotlight to Bass (staff 4) and back to Full Mix; assert `metrics.verovioRendersOnSpotlight` stays strictly `0`.
4. Confirm switching lenses while active preserves Spotlight CSS attribute, selection overlays, bar reviews, and director notes without dropping transport state.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/editor/__tests__/editorShell.test.ts
```

---

### AC-8 (US-5) — Comprehensive Unit Test Coverage

Both test files must explicitly assert every case below:
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`:
  - `6` `.jiwa-header-control` groups, `4` `.jiwa-dropdown-section-label` headings, `6` `.jiwa-palette-group-heading` headings
  - `0` visible default *notasi angka* controls in `.jiwa-header`
  - Menu (`lens-notasi-angka-menu-btn`, `lens-western-menu-btn`) and Palette lens dispatch in Arrange, Rehearse, and read-only `#s=` mode
- `web/src/editor/__tests__/editorShell.test.ts`:
  - `0` lazy-loader calls on default Western boot
  - Bidirectional switching (`western -> notasi-angka -> western`)
  - Single-flight dedup, stale switch-back cancel, Studio Home mid-load cancel
  - Missing loader / rejection rollback + persistent assertive error + retry recovery
  - Spotlight `0`-render parity (`verovioRendersOnSpotlight === 0`)
  - Disposal teardown (loaded & mid-flight)

#### SEiT Verification Oracle
```bash
npm --prefix web run typecheck && npm --prefix web run test
```

---

### AC-9 (US-6) — Desktop (`1440x900`) Playwright E2E

**Target:** `web/e2e/notasi-angka-lens.spec.ts`

#### Deterministic User Journey (set viewport `1440x900` BEFORE `page.goto("/?audio=synth")`)
1. Attach `attachOfflineGuard(page)` and HTTP `>= 400` response collector (from `web/e2e/helpers/offlineHarness.ts`).
2. Click `[data-testid="hero-open-score-btn"]` (`Try Ode to Joy`) if visible.
3. Assert `[data-testid="score-header-title"]` equals `"Ode to Joy"` and Western `svg g.note` count `>= 20` with positive bounding boxes.
4. **Zero default header footprint:**
   - `.jiwa-header` bounding box height `<= 40px`
   - `.jiwa-header-control` count `<= 6`
   - `0` visible elements inside `.jiwa-header` matching `/notasi|angka/i`
5. Press `ControlOrMeta+k` to open Command Palette, type `Notasi Angka`, click `"Notation Lens: Notasi Angka"`.
6. Assert `svg[data-lens="notasi-angka"]` is visible, contains `do = D`, and renders positive-bbox `g.note` elements (`count >= 20`).
7. **Arrange interaction & playback:** Click a distinct `g.note` (e.g., bar `2` or Alto) and assert `svg.jiwa-overlay rect.jiwa-selection-rect`, `.jiwa-micro-hud`, and `.jiwa-bar-readout` update. Start Play and assert `line.jiwa-playhead` renders.
8. **Rehearse & Spotlight parity:** Switch to Rehearse, tap the Alto voice pill, assert `.jiwa-sheet[data-spotlight-staff="2"]`, non-spotlight staff opacity dimmed (`< 0.5` vs `1`), and `window.__jiwaMetrics.verovioRendersOnSpotlight === 0`.
9. Open Command Palette (or `jiwa ▾` `View & History` while in Rehearse) and select `"Notation Lens: Western Staff"`. Assert `svg[data-lens="notasi-angka"]` is detached/hidden and Western `g.note` count `>= 20` renders cleanly.

---

### AC-10 (US-6) — Mobile (`390x844`) Playwright E2E & Zero Overflow

**Target:** `web/e2e/notasi-angka-lens.spec.ts`

#### Deterministic User Journey (dedicated test, set viewport `390x844` BEFORE `page.goto("/?audio=synth")`)
1. Attach `attachOfflineGuard(page)` and HTTP `>= 400` response collector.
2. Click `[data-testid="hero-open-score-btn"]` if visible; wait for Western `g.note >= 20`.
3. Assert zero default header footprint (`0` visible `/notasi|angka/i` controls inside `.jiwa-header`, `.jiwa-header-control <= 6`).
4. Open `jiwa ▾` file menu (because `.jiwa-palette-btn` is hidden on mobile) and click `[data-testid="lens-notasi-angka-menu-btn"]` (`"Notation Lens: Notasi Angka"`).
5. Assert `svg[data-lens="notasi-angka"]` is visible with `do = D` and positive-bbox `g.note` nodes.
6. **True zero-overflow check:** Assert **both**:
   - `document.documentElement.scrollWidth <= window.innerWidth + 1`
   - `svg[data-lens="notasi-angka"]` bounding box width `<= 390`
7. Click a distinct `g.note` in Arrange and assert selection highlight and `.jiwa-micro-hud` update.
8. Switch to Rehearse, tap Alto Spotlight pill, assert `data-spotlight-staff="2"` and `window.__jiwaMetrics.verovioRendersOnSpotlight === 0`.
9. Open `jiwa ▾` and click `[data-testid="lens-western-menu-btn"]` (`"Notation Lens: Western Staff"`). Assert `svg[data-lens="notasi-angka"]` is gone and Western `g.note >= 20` returns.

---

### AC-11 (US-6) — Zero Runtime Errors & Offline Hygiene

Both Desktop and Mobile Playwright tests assert at teardown:
- `0` `console.error` messages
- `0` uncaught `pageerror` exceptions
- `0` HTTP `>= 400` responses
- `attachOfflineGuard(page)` reports zero blocked external requests

#### SEiT Verification Oracle
```bash
npx --prefix web playwright test e2e/notasi-angka-lens.spec.ts --reporter=list
```

---

### AC-12 (US-6) — Full Verification & `6/6` Frozen Oracle

#### SEiT Verification Oracle
```bash
npm --prefix web run typecheck && npm --prefix web run test
bizwf ontology check --repo /home/edcariadhy/projects/jiwa --json
./scripts/goal-notasi-angka-oracle.sh
git diff --name-only
```
Expected:
- Oracle outputs `BIZWF_ORACLE_METRIC=100.0` and `NOTASI_ANGKA_SUMMARY: checks=6/6 threshold_ok=True`:
  1. `check:go-core-ast-notation-agnostic`
  2. `check:notasi-angka-lens-renderer-and-parser`
  3. `check:notasi-angka-bbox-hitmap-contract`
  4. `check:web-typecheck-and-unit-tests`
  5. `check:zero-default-toolbar-footprint`
  6. `check:e2e-notasi-angka-lens-rehearsal-parity`
- `git diff --name-only` contains only paths under `web/src/**`, `web/e2e/**`, and `docs/epics/**` — zero changes to `web/vite.config.ts`, `pkg/core/**`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

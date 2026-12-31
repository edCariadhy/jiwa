# 05b. Implementation Task DAG — `core` (`arrange-ergonomics-and-mcp-e2e`)

> **Epic:** `arrange-ergonomics-and-mcp-e2e` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 4 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/e2e/arrange-ergonomics-and-mcp.spec.ts` *(plus conditional surgical polish in `web/src/styles/editor.css`, `web/src/editor/adapters/arrangeLeftDockView.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, or `web/src/editor/adapters/agentBridgeModalView.ts` ONLY if live Chromium execution surfaces a concrete layout/interaction defect)*  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/**` (including `ports.ts`), `web/src/styles/tokens.css`, `web/public/**`, `web/e2e/agent-byo-and-review.spec.ts` (and all other existing E2E specs), `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`E2E-01`** | Offline Playwright Suite Scaffold & Test 1: Divisi Split, Staff Catalog, Notation Accordions & Inspector Tabs | `[]` | Create `web/e2e/arrange-ergonomics-and-mcp.spec.ts` using `bootSatbEditorOffline` + real `Abide With Me (Demo)` button; prove `Soprano 2` lands at index `1` with `svg g.note >= baseline`, `+ Add Staff` opens 3-group catalog & adds part, `Notation` tab shows 4 accordion groups & toggles `aria-pressed`, and `Right Inspector` switches `Rules & Lint` <-> `Sound & Timbre` |
| **`E2E-02`** | Test 2: Agent Studio 2-Tab BYOK Presets & Live In-Browser WASM MCP Onboarding Self-Test | `["E2E-01"]` | Verify `0` legacy copy-paste controls (`agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, `agent-apply-btn`), 3 starter chips, 4 BYOK presets offline, 3 MCP client tabs (`antigravity`/`claude`/`cursor`) with `install-jiwa-cli.sh` + expanded manual JSON config paths, `#s=1` starter prompt, and live `7 tools ready.` WASM `tools/list` self-test |
| **`E2E-03`** | Test 3: 1440×900 4-Zone Non-Overlap, Spacing Rhythm & Desktop/Mobile Rehearse Airgap (+ Conditional Surgical Polish) | `["E2E-02"]` | Verify `.jiwa-header <= 40px` & `<= 6` control groups, zero pairwise bounding-box overlap across header/left-dock/workspace/right-inspector, `.jiwa-sheet` containment, and `0` visible Arrange/Inspector/Linter/Agent controls in Rehearse at `1440×900` desktop and `390×844` mobile; apply minimal CSS/adapter fix ONLY if Chromium surfaces a real defect |
| **`E2E-04`** | Full Web Typecheck/Unit/Build, Ontology, Charter Path Guardrail & Frozen Goal Oracle Gate (`8/8 = 100.0%`) | `["E2E-03"]` | Run `typecheck`, `test`, `build`, `bizwf ontology check`, strict Charter Allowed-Paths diff guardrail (restoring `web/public/jiwa-core.wasm` if touched by oracle), and `./scripts/goal-arrange-ergonomics-oracle.sh` (`BIZWF_ORACLE_METRIC=100.0`, `checks=8/8 threshold_ok=True`) |

---

## 2. Shared Architectural & Verification Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Real Entry Point & Rendered Musical Content (`AGENTS.md` §3):** Every demo-based E2E test MUST boot offline via `bootSatbEditorOffline(page, "?audio=synth")`, invoke the real user entry point (`page.getByRole("button", { name: "Abide With Me (Demo)" }).click()`), and assert actual rendered musical content (`.jiwa-page svg g.note` count `> 20` and `[data-testid="score-header-title"]` text `"Abide With Me"`), ending with `guard.assertZeroErrors()` (`0` blocked external requests, `0` `pageerror`s, `0` console errors).
2. **`vite preview` Serves `web/dist/` (No Stale Build Testing):** `web/playwright.config.ts` serves `web/dist/` via `npm run preview`. Always run `npm --prefix web run build` before Playwright runs whenever any file under `web/src/` is edited (and before final verification so `web/dist/` matches `main` + any polish).
3. **Zero Flake & Deterministic Locators:** Never use `page.waitForTimeout(...)`. Use Playwright auto-waiting assertions (`toBeVisible`, `toBeHidden`, `toHaveCount`, `toHaveText`, `toHaveValue`, `toContainText`, `toHaveAttribute`) and independent fresh pages per test.
4. **Exact DOM Contract Alignment (Verified Against Live Code):**
   - `+ Add Staff` toggle has no `data-testid`; target via `page.getByRole("button", { name: "+ Add Staff" })` and assert `page.getByTestId("add-part-picker")` visibility.
   - Manual JSON config path (`[data-testid="agent-mcp-config-path"]`) sits inside collapsed `<details class="jiwa-agent-details">`; click `<summary>` (`"Manual JSON config"`) before asserting visibility and text.
   - `EditorShell` reads `window.innerWidth` at bootstrap (`main.ts:38`, `editorShell.ts:1099`), so mobile `390×844` verification MUST call `page.setViewportSize({ width: 390, height: 844 })` and `page.goto("/?audio=synth")` before opening the demo and switching to Rehearse.
5. **Conditional Polish Ceiling & Hard Proof Gate:**
   - Do **not** touch `web/src/**` unless live Chromium execution reveals a genuine bug.
   - If a surgical fix is needed in `web/src/styles/editor.css` or one of the 3 redesigned adapter views (`arrangeLeftDockView.ts`, `arrangeRightInspectorView.ts`, `agentBridgeModalView.ts`), preserve: `<= 500` LOC per file, `var(--space-*) >= 20`, zero external CDN URLs, zero legacy copy-paste IDs in `agentBridgeModalView.ts`, and `web/src/editor/domain/ports.ts` untouched (exact `15` `export interface` blocks).
   - Keep `web/e2e/arrange-ergonomics-and-mcp.spec.ts` modular and readable (`<= 350` LOC, helpers `<= 50` LOC).
   - Note that `scripts/goal-arrange-ergonomics-oracle.sh` copies a freshly compiled `jiwa-core.wasm` into `web/public/jiwa-core.wasm` during Check 1; because `web/public/**` is outside Charter Allowed Paths, never commit changes to `web/public/jiwa-core.wasm` (`git checkout -- web/public/jiwa-core.wasm` if dirtied).

---

## 3. Detailed Task Specifications

### `E2E-01` — Offline Playwright Suite Scaffold & Test 1: Divisi Split, Staff Catalog, Notation Accordions & Inspector Tabs
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/e2e/arrange-ergonomics-and-mcp.spec.ts` *(create — scaffold shared helpers + Test 1)*
- **Implementation Requirements:**
  - Create `web/e2e/arrange-ergonomics-and-mcp.spec.ts` importing `{ expect, test, type Locator, type Page } from "@playwright/test"` and `{ bootSatbEditorOffline } from "./helpers/offlineHarness"`.
  - Add clean, focused helpers (`<= 50` LOC each):
    - `openAbideWithMeDemo(page: Page): Promise<number>`: clicks `page.getByRole("button", { name: "Abide With Me (Demo)" })`, asserts `.jiwa-sheet` and `[data-testid="score-header-title"]` (`"Abide With Me"`) are visible, waits for `.jiwa-page svg g.note` first element to be visible, asserts total `.jiwa-page svg g.note` count `> 20`, and returns that baseline note count.
    - `requireBox(locator: Locator, label: string)` and `boxesOverlap(a, b, tolerancePx = 1): boolean` (pure bounding-box non-overlap predicate ready for Test 3).
  - Implement Test 1 (`check:e2e-divisi-parts-and-grouped-palettes`):
    1. `await page.setViewportSize({ width: 1440, height: 900 });`
    2. `const guard = await bootSatbEditorOffline(page, "?audio=synth");`
    3. `const baselineNotes = await openAbideWithMeDemo(page);`
    4. Assert `[data-testid="arrange-left-dock"]` is visible and `[data-testid="part-row"] [data-testid="part-select-btn"]` has exact texts `["Soprano", "Alto", "Tenor", "Bass"]`.
    5. Click `[data-testid="part-split-divisi-btn"]` inside the first `[data-testid="part-row"]` (Soprano).
    6. Assert `[data-testid="part-row"]` has count `5`, `[data-testid="part-row"] [data-testid="part-select-btn"]` has exact texts `["Soprano", "Soprano 2", "Alto", "Tenor", "Bass"]` (`Soprano 2` at index `1`, immediately before `Alto`), and `.jiwa-page svg g.note` count is `>= baselineNotes`.
    7. Click `page.getByRole("button", { name: "+ Add Staff" })`, assert `[data-testid="add-part-picker"]` is visible with all 3 grouped category headings (`"Choir"`, `"Keyboard"`, `"Strings & Winds"`), click `[data-testid="add-part-picker"] button[data-template-id="violin"]`, and assert `[data-testid="part-row"]` count is `6` with `"Violin"` appended and `[data-testid="add-part-picker"]` hidden.
    8. Click `[data-testid="dock-tab-notation"]`, assert `aria-selected="true"`, assert `[data-testid="notation-palette"]` is visible with all 4 accordion groups (`[data-group-id="notes-rhythm"]`, `voices-chords`, `expression-lyrics`, `bars-repeats`), click `[data-tool-id="dur-3"]`, `[data-tool-id="dotted"]`, and `[data-tool-id="chord-mode"]`, asserting each reflects `aria-pressed="true"`.
    9. Assert `[data-testid="arrange-right-inspector"]` is visible with `[data-testid="inspector-tab-rules"]` (`aria-selected="true"`) and `[data-testid="rule-pack-select"]` visible; click `[data-testid="inspector-tab-sound"]`, assert `aria-selected="true"` and `[data-testid="arrange-right-inspector"] [data-testid="timbre-panel"]` is visible (in-flow docked); click `[data-testid="inspector-tab-rules"]`, assert `aria-selected="true"` and `[data-testid="rule-pack-select"]` is visible again.
    10. Call `guard.assertZeroErrors()`.
- **`oracle`:**
  ```bash
  npm --prefix web run build && \
  (cd web && npx playwright test e2e/arrange-ergonomics-and-mcp.spec.ts -g "divisi" --reporter=list)
  ```
- **`done_when`:** `web/e2e/arrange-ergonomics-and-mcp.spec.ts` exists and Test 1 passes offline in Chromium with `0` console/page/network errors.

---

### `E2E-02` — Test 2: Agent Studio 2-Tab BYOK Presets & Live In-Browser WASM MCP Onboarding Self-Test
- **`deps`:** `["E2E-01"]`
- **`blast_radius`:**
  - `web/e2e/arrange-ergonomics-and-mcp.spec.ts` *(modify — add Test 2)*
- **Implementation Requirements:**
  - Append Test 2 (`check:e2e-agent-studio-byok-and-mcp-onboarding`) to `web/e2e/arrange-ergonomics-and-mcp.spec.ts`:
    1. `await page.setViewportSize({ width: 1440, height: 900 });`
    2. `const guard = await bootSatbEditorOffline(page, "?audio=synth");`
    3. `await openAbideWithMeDemo(page);`
    4. Click `[data-testid="agent-bridge-btn"]`; assert `[data-testid="agent-modal"]` is visible and `[data-testid="agent-tab-byok"]` has `aria-selected="true"`.
    5. Assert `0` legacy copy-paste controls exist in the DOM:
       - `agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, and `agent-apply-btn` each have `toHaveCount(0)`.
    6. Click each of the 3 musical starter chips (`agent-starter-chip-divisi`, `agent-starter-chip-lint`, `agent-starter-chip-transpose`) and assert `[data-testid="agent-instruction-input"]` has exact values `"Split Soprano into S1/S2 divisi"`, `"Fix choral lint warnings"`, and `"Transpose down a major second"`.
    7. Cycle `[data-testid="agent-byok-preset"]` through `"gemini"`, `"openai"`, `"anthropic"`, and `"custom"` and assert exact auto-filled values on `[data-testid="agent-byok-protocol"]`, `[data-testid="agent-byok-endpoint"]`, and `[data-testid="agent-byok-model"]`:
       - `gemini`: `gemini`, `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`, `gemini-2.5-flash`
       - `openai`: `openai-compatible`, `https://api.openai.com/v1/chat/completions`, `gpt-4o-mini`
       - `anthropic`: `anthropic`, `https://api.anthropic.com/v1/messages`, `claude-sonnet-4-20250514`
       - `custom`: `openai-compatible`, `""`, `""`
    8. Click `[data-testid="agent-tab-mcp"]`; assert `aria-selected="true"` and `[data-testid="agent-panel-mcp"]` is visible (`[data-testid="agent-panel-byok"]` hidden).
    9. Expand `<details class="jiwa-agent-details">` by clicking `page.locator(".jiwa-agent-details > summary")` so `[data-testid="agent-mcp-config-path"]` and `[data-testid="agent-mcp-config-json"]` become visible.
    10. Cycle `[data-testid="agent-mcp-client-antigravity"]`, `[data-testid="agent-mcp-client-claude"]`, and `[data-testid="agent-mcp-client-cursor"]`, verifying for each:
        - `[data-testid="agent-mcp-install-cmd"]` contains `install-jiwa-cli.sh` and `--configure-mcp <client>`.
        - `[data-testid="agent-mcp-config-path"]` contains `~/.gemini/config/mcp_config.json`, `claude_desktop_config.json`, and `~/.cursor/mcp.json` respectively.
    11. Assert `[data-testid="agent-mcp-config-json"]` contains `"mcpServers"` and `"jiwa-cli"`, and `[data-testid="agent-mcp-starter-prompt"]` contains `"#s=1"`.
    12. Click `[data-testid="agent-mcp-selftest-btn"]`; assert `[data-testid="agent-mcp-selftest-status"]` contains `"7 tools ready."` and `[data-testid="agent-mcp-selftest-tools"] li` has count `7`, containing all 7 canonical MCP tool names (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`).
    13. Press `Escape`, assert `[data-testid="agent-modal"]` is hidden, and call `guard.assertZeroErrors()`.
- **`oracle`:**
  ```bash
  (cd web && npx playwright test e2e/arrange-ergonomics-and-mcp.spec.ts -g "Agent Studio" --reporter=list)
  ```
- **`done_when`:** Test 2 passes offline in Chromium with `0` blocked network requests and verifies all BYOK presets, 3 MCP client configs, and the live 7-tool WASM MCP self-test.

---

### `E2E-03` — Test 3: 1440×900 4-Zone Non-Overlap, Spacing Rhythm & Desktop/Mobile Rehearse Airgap (+ Conditional Surgical Polish)
- **`deps`:** `["E2E-02"]`
- **`blast_radius`:**
  - `web/e2e/arrange-ergonomics-and-mcp.spec.ts` *(modify — add Test 3)*
  - *Conditional surgical polish ONLY if live Chromium reveals a genuine defect:* `web/src/styles/editor.css`, `web/src/editor/adapters/arrangeLeftDockView.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, or `web/src/editor/adapters/agentBridgeModalView.ts`
- **Implementation Requirements:**
  - Append Test 3 (`check:e2e-spacing-rhythm-and-rehearse-airgap`) to `web/e2e/arrange-ergonomics-and-mcp.spec.ts`:
    1. **Desktop Arrange 4-Zone Geometry (`1440×900`):**
       - `await page.setViewportSize({ width: 1440, height: 900 });`
       - `const guard = await bootSatbEditorOffline(page, "?audio=synth");`
       - `await openAbideWithMeDemo(page);`
       - Assert `.jiwa-header` bounding-box `height <= 40` and `.jiwa-header-control` count `<= 6`.
       - Measure bounding boxes for `.jiwa-header`, `[data-testid="arrange-left-dock"]`, `.jiwa-workspace`, `[data-testid="arrange-right-inspector"]`, and `.jiwa-sheet` (assert all visible with `width > 0` and `height > 0`).
       - Assert zero pairwise bounding-box overlap (`boxesOverlap(a, b, 1) === false`) across all 4 studio zones (`header`, `leftDock`, `workspace`, `rightInspector`), left-to-right monotonic alignment (`leftDock.x + leftDock.width <= workspace.x + 1` and `workspace.x + workspace.width <= rightInspector.x + 1`), and header top clearance (`header.y + header.height <= Math.min(leftDock.y, workspace.y, rightInspector.y) + 1`).
       - Assert `.jiwa-workspace` clips horizontal overflow (`["auto", "scroll", "hidden"].includes(overflowX)`) and `.jiwa-sheet` stays horizontally aligned inside `.jiwa-workspace` (`sheet.x >= workspace.x - 1`) without visually overlapping either dock.
    2. **Desktop Rehearse Posture Airgap (`1440×900`):**
       - Focus `.jiwa-sheet` and press `"\\"`.
       - Assert `.jiwa-rehearse-dock` is visible.
       - Assert `0` visible Arrange/Inspector/Linter/Agent controls:
         - `[data-testid="arrange-left-dock"]` is hidden AND `children.length === 0`.
         - `[data-testid="arrange-right-inspector"]` is hidden.
         - `.jiwa-linter-rail` is hidden AND `children.length === 0`.
         - `[data-testid="agent-bridge-btn"]` is hidden.
         - `[data-testid="agent-modal"]` is hidden.
    3. **Mobile Rehearse Posture Airgap (`390×844`):**
       - Set viewport `{ width: 390, height: 844 }`, navigate `await page.goto("/?audio=synth")` (so `window.innerWidth === 390` at bootstrap under the active offline guard), wait for `.jiwa-header`, call `await openAbideWithMeDemo(page)`, focus `.jiwa-sheet`, and press `"\\"`.
       - Assert `.jiwa-rehearse-dock` is visible and `document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1`.
       - Assert `[data-testid="arrange-left-dock"]` (`hidden` + `children.length === 0`), `[data-testid="arrange-right-inspector"]` (`hidden`), `.jiwa-linter-rail` (`hidden` + `children.length === 0`), `[data-testid="agent-bridge-btn"]` (`hidden`), and `[data-testid="agent-modal"]` (`hidden`).
    4. Call `guard.assertZeroErrors()`.
  - **Conditional Polish Gate:** If running Playwright exposes a real CSS overlap, header height `> 40px`, mobile overflow, or adapter bug, apply the minimal surgical fix in `web/src/styles/editor.css` or the affected adapter view (respecting all `coding-ontology/v1` and token guardrails), rebuild `web/dist/` via `npm --prefix web run build`, and re-run the entire spec. If all 3 tests pass cleanly on the existing UI, leave `web/src/**` untouched.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/e2e/arrange-ergonomics-and-mcp.spec.ts)" -le 350 && \
  ! grep -n 'waitForTimeout' web/e2e/arrange-ergonomics-and-mcp.spec.ts && \
  npm --prefix web run build && \
  (cd web && npx playwright test e2e/arrange-ergonomics-and-mcp.spec.ts --reporter=list)
  ```
- **`done_when`:** All 3 tests in `web/e2e/arrange-ergonomics-and-mcp.spec.ts` pass offline in Chromium with `0` errors, `<= 350` LOC, and zero `waitForTimeout` calls.

---

### `E2E-04` — Full Web Typecheck/Unit/Build, Ontology, Charter Path Guardrail & Frozen Goal Oracle Gate (`8/8 = 100.0%`)
- **`deps`:** `["E2E-03"]`
- **`blast_radius`:** Verification-only (zero code edits; proves Gates 1–3 of `01-destination-document.md`, `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails).
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` cleanly (preserving `ports.ts` 15-interface lock and `domainPurity.test.ts`).
  - Run `bizwf ontology check` (`0` errors).
  - Run `./scripts/goal-arrange-ergonomics-oracle.sh` and verify exit code `0`, `BIZWF_ORACLE_METRIC=100.0`, and `ARRANGE_ERGONOMICS_SUMMARY: checks=8/8 threshold_ok=True`.
  - If `./scripts/goal-arrange-ergonomics-oracle.sh` modified `web/public/jiwa-core.wasm` during Check 1, restore it (`git checkout -- web/public/jiwa-core.wasm`) since `web/public/**` is outside Charter Allowed Paths and no Go code changed in this epic.
  - Verify `git diff --name-only main` contains zero edits to any Forbidden, Protected, or out-of-scope path.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && \
  bizwf ontology check && \
  ./scripts/goal-arrange-ergonomics-oracle.sh > /tmp/arrange-ergonomics-final-oracle.out 2>&1 && \
  cat /tmp/arrange-ergonomics-final-oracle.out && \
  grep -q '^BIZWF_ORACLE_METRIC=100\.0$' /tmp/arrange-ergonomics-final-oracle.out && \
  grep -q '^ARRANGE_ERGONOMICS_SUMMARY: checks=8/8 threshold_ok=True$' /tmp/arrange-ergonomics-final-oracle.out && \
  rm -f /tmp/arrange-ergonomics-final-oracle.out && \
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true && \
  test -z "$(git diff --name-only main -- pkg cmd web/src/contracts web/src/core-client web/src/engraver web/src/playback web/src/editor/domain web/src/styles/tokens.css web/public docs/ontology.cue testdata/corpus scripts/goal-arrange-ergonomics-oracle.sh scripts/install-jiwa-cli.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** Every command in the oracle exits `0`, `bizwf ontology check` exits `0`, `./scripts/goal-arrange-ergonomics-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` (`checks=8/8 threshold_ok=True`), and zero protected/out-of-scope files (including `web/public/jiwa-core.wasm`) are dirty or modified.

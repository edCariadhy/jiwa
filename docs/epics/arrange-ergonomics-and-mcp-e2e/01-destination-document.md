# 01. Destination Document — `arrange-ergonomics-and-mcp-e2e`

> **Epic:** `arrange-ergonomics-and-mcp-e2e` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, `.bizwf/goals/arrange-studio-ergonomics-and-mcp-onboarding/charter.md`, Vertical Epic 4 of 4)  
> **Workflow Track:** `--type fast` (focused Playwright E2E verification slice in `web/e2e/arrange-ergonomics-and-mcp.spec.ts`, plus optional surgical polish in `web/src/styles/editor.css` or the three redesigned adapter views only if live browser verification surfaces a concrete edge case)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `arrange-studio-ergonomics-and-mcp-onboarding` (`.bizwf/goals/arrange-studio-ergonomics-and-mcp-onboarding/charter.md`)
- **Rationale:** All 5 static, Go core, spacing token, UI contract, and unit-test checks already pass (`5/8 = 62.5%`). The only remaining gap to reach `8/8` (`100.0%`) within the 4-epic budget is adding the offline Playwright E2E suite `web/e2e/arrange-ergonomics-and-mcp.spec.ts` covering divisi/parts/palettes, Agent Studio BYOK/MCP onboarding, and spacing rhythm + Rehearse airgap, along with any minor surgical polish in CSS or the three redesigned adapter views if live browser verification surfaces edge cases.

## Target Paths

- `web/e2e/arrange-ergonomics-and-mcp.spec.ts`
- `web/src/styles/editor.css` (only if live browser layout verification surfaces an overlap/clipping edge case)
- `web/src/editor/adapters/arrangeLeftDockView.ts` (only if live browser verification surfaces an edge case)
- `web/src/editor/adapters/arrangeRightInspectorView.ts` (only if live browser verification surfaces an edge case)
- `web/src/editor/adapters/agentBridgeModalView.ts` (only if live browser verification surfaces an edge case)
- `docs/epics/arrange-ergonomics-and-mcp-e2e/**`

## Verification Criteria

- `web/e2e/arrange-ergonomics-and-mcp.spec.ts` exists and passes cleanly offline via `npx playwright test e2e/arrange-ergonomics-and-mcp.spec.ts --reporter=list` in `web/` with zero blocked external requests, zero `pageerror`s, and zero console errors.
- E2E test for `check:e2e-divisi-parts-and-grouped-palettes` opens `Abide With Me` SATB via the real Demo button, clicks `part-split-divisi-btn` on Soprano, verifies `Soprano 2` lands at part index `1` (immediately before `Alto`) with rendered `svg g.note` count preserved (`>=` baseline), exercises `+ Add Staff` (`add-part-picker`), switches to `dock-tab-notation` to trigger grouped notation actions, and toggles `arrange-right-inspector` between `inspector-tab-rules` and `inspector-tab-sound`.
- E2E test for `check:e2e-agent-studio-byok-and-mcp-onboarding` opens Agent Studio via `agent-bridge-btn`, asserts `0` legacy copy-paste controls (`agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`), verifies BYOK provider presets (`gemini`, `openai`, `anthropic`, `custom`) auto-fill protocol, endpoint URL, and model with zero outbound network calls, switches to `agent-tab-mcp`, cycles Antigravity/Claude/Cursor tabs verifying `install-jiwa-cli.sh` commands and exact config paths, and clicks `agent-mcp-selftest-btn` confirming `7` ready WASM MCP tools.
- E2E test for `check:e2e-spacing-rhythm-and-rehearse-airgap` asserts at `1440×900` in Arrange posture that `.jiwa-header` height `<= 40px`, `.jiwa-header-control` count `<= 6`, and `.jiwa-header`, `arrange-left-dock`, `.jiwa-workspace`/`.jiwa-sheet`, and `arrange-right-inspector` have zero bounding-box overlap, then verifies Rehearse posture at both `1440×900` desktop and `390×844` mobile renders `0` visible Arrange dock, inspector, or agent controls.
- `./scripts/goal-arrange-ergonomics-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` (`checks=8/8 threshold_ok=True`) and `npm --prefix web run typecheck && npm --prefix web run test` pass with zero regressions.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/score/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
Epics 1–3 (`go-core-adjacent-add-part-divisi`, `spacing-tokens-and-arrange-dock-inspector`, and `agent-studio-byok-and-mcp-onboarding`) shipped all Go core, spacing token, Arrange dock/inspector, and 2-tab Agent Studio features, bringing `./scripts/goal-arrange-ergonomics-oracle.sh` to `5/8` (`62.5%`). However, none of the new Arrange Studio ergonomics or live in-browser WASM MCP onboarding flows have real-browser Playwright E2E coverage yet:
1. **No Live-Browser Proof of Adjacent Divisi & Palettes:** While Go core and jsdom unit tests verify `InsertAfterPartID` and dock wiring, no browser test proves that clicking `Split Divisi` on `Abide With Me` SATB renders `Soprano 2` at part index `1` without losing engraved `svg g.note`s, or that `+ Add Staff`, `Notation` accordions, and `Rules & Lint` / `Sound & Timbre` inspector tabs work end-to-end against real WASM + Verovio engraving.
2. **No Live-Browser Proof of Agent Studio & WASM MCP Self-Test:** Unit tests mock `globalThis.__jiwaMcp`, leaving the real browser WASM `tools/list` self-test (`7` tools), BYOK preset auto-fill, and Antigravity/Claude/Cursor onboarding tabs unverified in Chromium.
3. **No Live-Browser Geometry or Mobile Rehearse Airgap Proof:** CSS flex geometry (`1440×900` 4-zone non-overlap, `.jiwa-header <= 40px`, `<= 6` control groups) and Rehearse posture airgap (`1440×900` desktop + `390×844` mobile) cannot be proven in jsdom because jsdom does not compute layout bounding boxes.

### Target Outcome & Measurable Exit Criteria
Add the offline Playwright E2E suite `web/e2e/arrange-ergonomics-and-mcp.spec.ts` (plus any surgical CSS/adapter fix surfaced by real Chromium execution) to close the remaining 3 oracle checks and reach **`8/8` (`100.0%`)** on `./scripts/goal-arrange-ergonomics-oracle.sh`.

- **Measurable Exit Criteria:**
  1. **Offline Zero-Error E2E Suite (`web/e2e/arrange-ergonomics-and-mcp.spec.ts`):**
     - Uses `bootSatbEditorOffline(page, "?audio=synth")` from `web/e2e/helpers/offlineHarness.ts` so every external network request is aborted and every test asserts `guard.assertZeroErrors()` (`0` blocked requests, `0` `pageerror`s, `0` console errors).
     - Invokes the real user entry point (`page.getByRole("button", { name: "Abide With Me (Demo)" }).click()`) and asserts actual rendered musical content (`svg g.note` count `> 20` and `[data-testid="score-header-title"]` text `"Abide With Me"`).
  2. **Test 1 — Divisi, Parts & Grouped Palettes (`check:e2e-divisi-parts-and-grouped-palettes`):**
     - Records baseline `[data-testid="part-row"]` order (`["Soprano", "Alto", "Tenor", "Bass"]`) and baseline `.jiwa-page svg g.note` count.
     - Clicks `[data-testid="part-split-divisi-btn"]` on the Soprano row; asserts 5 `[data-testid="part-row"]` elements with `part-select-btn` labels `["Soprano", "Soprano 2", "Alto", "Tenor", "Bass"]` (`Soprano 2` at index `1`, immediately before `Alto`) and rendered `svg g.note` count `>= baseline`.
     - Clicks `+ Add Staff`, verifies `[data-testid="add-part-picker"]` opens with grouped categories (*Choir*, *Keyboard*, *Strings & Winds*), clicks a catalog template button (`[data-template-id]`), and asserts part row count increments to `6`.
     - Switches to `[data-testid="dock-tab-notation"]`, verifies `[data-testid="notation-palette"]` displays all 4 accordion groups (`notes-rhythm`, `voices-chords`, `expression-lyrics`, `bars-repeats`), triggers grouped notation actions (e.g., duration `[data-tool-id="dur-3"]`, dotted `[data-tool-id="dotted"]`, chord mode `[data-tool-id="chord-mode"]`), and asserts `aria-pressed="true"` state updates.
     - Toggles `[data-testid="arrange-right-inspector"]` between `[data-testid="inspector-tab-rules"]` (`[data-testid="rule-pack-select"]` visible) and `[data-testid="inspector-tab-sound"]` (`[data-testid="timbre-panel"]` visible in-flow), then returns to `Rules & Lint`.
  3. **Test 2 — Agent Studio BYOK & Live WASM MCP Onboarding (`check:e2e-agent-studio-byok-and-mcp-onboarding`):**
     - Opens Agent Studio via `[data-testid="agent-bridge-btn"]` and asserts `[data-testid="agent-modal"]` is visible with **0** DOM occurrences of `[data-testid="agent-copy-prompt-btn"]`, `[data-testid="agent-prompt-preview"]`, and `[data-testid="agent-reply-input"]`.
     - Verifies Tab 1 (`[data-testid="agent-tab-byok"]`) starter chips populate `[data-testid="agent-instruction-input"]`, and cycling `[data-testid="agent-byok-preset"]` across `gemini`, `openai`, `anthropic`, and `custom` auto-fills `[data-testid="agent-byok-protocol"]`, `[data-testid="agent-byok-endpoint"]`, and `[data-testid="agent-byok-model"]` cleanly offline.
     - Switches to Tab 2 (`[data-testid="agent-tab-mcp"]`), cycles `[data-testid="agent-mcp-client-antigravity"]`, `[data-testid="agent-mcp-client-claude"]`, and `[data-testid="agent-mcp-client-cursor"]`, verifying `[data-testid="agent-mcp-install-cmd"]` contains `install-jiwa-cli.sh` + `--configure-mcp <client>` and (after expanding `<details class="jiwa-agent-details">`) `[data-testid="agent-mcp-config-path"]` matches `~/.gemini/config/mcp_config.json`, `claude_desktop_config.json`, and `~/.cursor/mcp.json`.
     - Clicks `[data-testid="agent-mcp-selftest-btn"]` and asserts `[data-testid="agent-mcp-selftest-status"]` contains `"7 tools ready."` and `[data-testid="agent-mcp-selftest-tools"] li` has count `7`.
  4. **Test 3 — Spacing Rhythm, Zero Overlap & Rehearse Airgap (`check:e2e-spacing-rhythm-and-rehearse-airgap`):**
     - At `1440×900` in Arrange posture: asserts `.jiwa-header` bounding-box height `<= 40px`, `.jiwa-header-control` count `<= 6`, and zero bounding-box overlap across `.jiwa-header`, `[data-testid="arrange-left-dock"]`, `.jiwa-workspace`, and `[data-testid="arrange-right-inspector"]` (and verifies `.jiwa-sheet` is visible inside `.jiwa-workspace` without overlapping either dock).
     - Switches to Rehearse posture (`\` shortcut after focusing `.jiwa-sheet`) at `1440×900` desktop and asserts `0` visible `[data-testid="arrange-left-dock"]` (also `children.length === 0`), `[data-testid="arrange-right-inspector"]`, `.jiwa-linter-rail` (`children.length === 0`), `[data-testid="agent-bridge-btn"]`, and `[data-testid="agent-modal"]`.
     - Repeats Rehearse airgap verification at `390×844` mobile viewport (confirming `.jiwa-rehearse-dock` is visible while all Arrange dock, inspector, and agent controls remain hidden with `0` visible nodes).
  5. **Full Verification & Frozen Oracle Gate:**
     - `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` passes cleanly (preserving `ports.ts` 15-interface ISP lock and `domainPurity.test.ts`).
     - `./scripts/goal-arrange-ergonomics-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` (`checks=8/8 threshold_ok=True`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single-slice Playwright E2E verification (`web/e2e/arrange-ergonomics-and-mcp.spec.ts`) plus optional minimal CSS/adapter polish only if Chromium reveals a live layout or interaction bug. Zero Go core, WASM, or `web/src/editor/domain/` mutations.
- **`dev_needed: true` | `fe_needed: false`**: Delivers executable Playwright E2E tests (and at most surgical polish to existing UI); no new product UI features or screens are introduced.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. No stateful lifecycles, status transitions, or approval gates are introduced; this epic verifies already-shipped synchronous UI and WASM contracts in a real browser.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `scripts/goal-arrange-ergonomics-oracle.sh`, `web/playwright.config.ts`, `web/e2e/helpers/offlineHarness.ts`, `web/e2e/rule-packs-and-header.spec.ts`, `web/src/styles/editor.css`, and `web/src/editor/adapters/{arrangeLeftDockView,arrangeNotationPaletteView,arrangeRightInspectorView,agentBridgeModalView}.ts` surfaced **six concrete verification traps**:

1. **`vite preview` Serves `web/dist/` — Stale Build Trap (`web/playwright.config.ts:17`):**
   - *Empirical finding:* `web/playwright.config.ts` runs `npm run preview` (`http://127.0.0.1:4173`) against `web/dist/`. If any surgical edit is made to `web/src/styles/editor.css` or an adapter view, Playwright will silently execute against stale `web/dist/` unless `npm --prefix web run build` runs first.
   - *Decision:* Always run `npm --prefix web run build` before running `npx playwright test` or `./scripts/goal-arrange-ergonomics-oracle.sh` whenever any file under `web/src/` changes.
2. **All 3 E2E Oracle Checks Share One Playwright Invocation (`scripts/goal-arrange-ergonomics-oracle.sh:219-243`):**
   - *Empirical finding:* The frozen oracle runs `npx playwright test e2e/arrange-ergonomics-and-mcp.spec.ts --reporter=list` in `web/` with a `180s` timeout; a single failure in any test fails all 3 checks (`check:e2e-divisi-parts-and-grouped-palettes`, `check:e2e-agent-studio-byok-and-mcp-onboarding`, `check:e2e-spacing-rhythm-and-rehearse-airgap`).
   - *Decision:* Keep the 3 tests tightly scoped, deterministic, and independent (fresh page per test via `bootSatbEditorOffline`), with zero arbitrary `waitForTimeout` sleeps — rely solely on Playwright auto-waiting assertions (`toBeVisible`, `toHaveCount`, `toHaveText`).
3. **`+ Add Staff` Toggle Button Has No Dedicated `data-testid` (`arrangeLeftDockView.ts:147`):**
   - *Empirical finding:* The picker container has `data-testid="add-part-picker"` and each template button has `data-template-id`, whereas the toggle button is located by role/name (`page.getByRole("button", { name: "+ Add Staff" })`).
   - *Decision:* Target the toggle button via `getByRole("button", { name: "+ Add Staff" })` and assert `getByTestId("add-part-picker")` becomes visible — no unnecessary DOM churn in `arrangeLeftDockView.ts`.
4. **Manual JSON Config Path Lives Inside Collapsed `<details>` (`agentBridgeModalView.ts:421-428`):**
   - *Empirical finding:* `[data-testid="agent-mcp-config-path"]` is rendered inside `<details class="jiwa-agent-details">` (collapsed by default), so Playwright `toBeVisible()` will fail unless `<summary>` (`"Manual JSON config"`) is clicked first.
   - *Decision:* Expand `"Manual JSON config"` before asserting `[data-testid="agent-mcp-config-path"]` visibility and exact text across Antigravity, Claude, and Cursor tabs.
5. **4-Zone Bounding-Box Geometry & `.jiwa-workspace` Horizontal Overflow (`editor.css:99-115, 1426-1610`):**
   - *Empirical finding:* At `1440×900`, `.jiwa-left-dock` (`248px`) + `.jiwa-right-inspector` (`280px`) leave `912px` for `.jiwa-workspace` (`flex: 1 1 0%; min-width: 0; overflow: auto;`). Because `.jiwa-workspace` scrolls internally when an engraved page is wide, bounding-box non-overlap must check `.jiwa-header`, `[data-testid="arrange-left-dock"]`, `.jiwa-workspace`, and `[data-testid="arrange-right-inspector"]` (and confirm `.jiwa-sheet` is clipped inside `.jiwa-workspace` with zero visual bleed over the docks). If live Chromium reveals any overlap or `.jiwa-header > 40px`, apply a minimal surgical fix in `web/src/styles/editor.css` while preserving `var(--space-*) >= 20` and zero external CDN URLs.
6. **Hard Proof Gate & Legacy E2E Scope Boundary:**
   - *Empirical finding:* `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, and `docs/ontology.cue` are Forbidden/Protected; `web/src/editor/domain/ports.ts` has an exact 15-interface ISP ratchet.
   - *Decision:* Confine all edits strictly to `web/e2e/arrange-ergonomics-and-mcp.spec.ts` (and only touch `web/src/styles/editor.css` or the 3 adapter views if live Playwright exposes a genuine bug). Do not touch Go core, `web/src/editor/domain/**`, or Forbidden/Protected paths.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - `web/e2e/arrange-ergonomics-and-mcp.spec.ts`: Complete offline Playwright E2E suite covering all 3 remaining goal oracle checks (`check:e2e-divisi-parts-and-grouped-palettes`, `check:e2e-agent-studio-byok-and-mcp-onboarding`, `check:e2e-spacing-rhythm-and-rehearse-airgap`).
  - Minimal surgical fixes in `web/src/styles/editor.css`, `arrangeLeftDockView.ts`, `arrangeRightInspectorView.ts`, or `agentBridgeModalView.ts` **only** if live Chromium execution uncovers a real layout/interaction failure.
- **Explicitly Out of Scope (Non-Goals):**
  - Any edits to `pkg/core/**`, `cmd/**`, `web/src/editor/domain/**` (including `ports.ts`), `web/src/styles/tokens.css`, or any Forbidden/Protected paths.
  - Refactoring legacy E2E specs outside `web/e2e/arrange-ergonomics-and-mcp.spec.ts`.

---

## Acceptance & Verification

1. **Gate 1 — Offline Playwright E2E Suite:**
   - `cd web && npx playwright test e2e/arrange-ergonomics-and-mcp.spec.ts --reporter=list` passes all 3 test cases offline with `0` blocked external requests, `0` `pageerror`s, and `0` console errors.
2. **Gate 2 — Web Typecheck, Unit Tests & Production Build:**
   - `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` passes cleanly with zero regressions (preserving `ports.ts` 15-interface ISP lock).
3. **Gate 3 — Frozen Goal Oracle (`100.0%`):**
   - `./scripts/goal-arrange-ergonomics-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` (`ARRANGE_ERGONOMICS_SUMMARY: checks=8/8 threshold_ok=True`), and `git status` confirms all modified files fall strictly inside Allowed Paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - playwright-e2e-and-offline-harness-specialist  # Designs deterministic offline Playwright tests in web/e2e/arrange-ergonomics-and-mcp.spec.ts using bootSatbEditorOffline, real Demo entry point, SVG note-count & part-index assertions, BYOK presets, live WASM MCP tools/list self-test, and zero-flake auto-waiting locators
  - studio-layout-and-rehearse-airgap-verifier     # Verifies 1440x900 4-zone bounding-box non-overlap (.jiwa-header <= 40px, <= 6 controls, Left Dock, Workspace/Sheet, Right Inspector), 1440x900 + 390x844 mobile Rehearse 0-node airgap, web/dist rebuild hygiene, and minimal surgical CSS/adapter polish if live Chromium surfaces an edge case
```

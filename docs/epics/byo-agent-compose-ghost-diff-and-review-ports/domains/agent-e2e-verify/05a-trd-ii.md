# 05a. TRD II — Domain & Essential Complexity Design (`agent-e2e-verify`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Domain:** `agent-e2e-verify` (Wave 4 — executes only after Waves 1–3 merge onto `main`)  
> **Upstream Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `04a-trd-i-c4.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Classification:** `state_diagram_needed: false` *(stateless Wave 4 offline Playwright verification and goal-oracle certification domain owning solely `web/e2e/agent-byo-and-review.spec.ts`; zero production reducers or persistent domain lifecycles — cross-domain transitions are already encoded in `../../diagrams/04a-state-handoff.excalidraw`)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — zero production code edits in Wave 4)  
> **Owner:** `tech-lead-domain` (`agent-e2e-verify`)  
> **Downstream Consumers:** `swe-agent` (`agent-e2e-verify`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-1`–`AC-11`, `AC-13`, `AC-14` (`FIX-AC1-01..03`, `FIX-AC2-01..03`, `FIX-AC3-01..03`, `FIX-AC4-01..02`, `FIX-AC5-01`, `FIX-AC6-01`, `FIX-AC6-04`, `FIX-AC7-01..02`, `FIX-AC8-01..02`, `FIX-AC9-01`, `FIX-AC10-01..04`, `FIX-AC11-01..03`, `FIX-AC13-01..02`, `FIX-AC14-01..02`)

---

## In Three Sentences

Waves 1 through 3 build the browser MCP bridge, pure agent and diff policies, and Arrange-only UI overlays, yet the epic cannot prove Checks 6 and 7 offline or reach `7/7` on the frozen goal oracle without end-to-end browser certification. Wave 4 delivers a deterministic, zero-network Playwright specification (`web/e2e/agent-byo-and-review.spec.ts`) booted from the real Demo entry point and backed by pure fixture factories, composable specifications, and narrow page-object drivers. Keeping Wave 4 strictly read-only over production code guarantees honest black-box verification and protects every charter boundary.

## At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/e2e/agent-byo-and-review.spec.ts` |
| **Read-Only Dependencies** | Merged Waves 1–3 on `main`, `web/e2e/helpers/offlineHarness.ts`, `demoAbideWithMe.json`, `scripts/goal-*.sh` |
| **Must Never Touch** | `web/src/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` |
| **Entry Point & Content Gate** | Real `Abide With Me (Demo)` button; asserts `g.note >= 80`, positive bbox, title `"Abide With Me"`, tempo `"96"` |
| **Offline & Security Posture** | `bootSatbEditorOffline` (`0` external requests, `0` `console.error`, `0` `pageerror`, `0` XSS/SSRF leaks) |
| **Certification Bar** | `agent-byo-and-review.spec.ts` + 6 peer regression specs + `7/7` (`100.0%`) `goal-agent-mcp-oracle.sh` + `goal-verify.sh` + `bizwf ontology check` |

---

## 1. First-Principles Domain Invariants

Before naming Playwright locators or browser APIs, Wave 4 verification is governed by a pure black-box observation law over each user scenario:

```text
VerifyStep:  BrowserState_t x UserAction -> (DomEvidence, AudioState, NetworkTrace, ConsoleTrace)_{t+1} | AssertionError
```

### 1.1 Irreducible Verification Invariants (`EV-1` – `EV-9`)

1. **`EV-1` — Real User Entry Point & Musical Content Proof (`AGENTS.md` §3, `FIX-AC13-02`):**
   - Every Arrange-mode scenario boots offline via `bootSatbEditorOffline(page, "?audio=synth")` and clicks the real `Abide With Me (Demo)` button (never synthetic score injection or container-only visibility checks).
   - After boot, the spec asserts real engraved musical content: `.jiwa-page svg g.note` count `>= 80` with positive first-note bounding box (`width > 0 && height > 0`), `[data-testid="score-header-title"]` text `"Abide With Me"`, and `[data-testid="score-header-tempo"]` containing `"96"`.
2. **`EV-2` — Strict Offline & Zero-Error Session Purity (`AC-6`, `AC-13`, `FIX-AC6-04`, `FIX-AC13-02`):**
   - Every scenario runs under `bootSatbEditorOffline` / `attachOfflineGuard`, aborting and failing on any non-localhost (`http://127.0.0.1` / `http://localhost` / `data:` / `blob:`) request.
   - Every scenario ends with `guard.assertZeroErrors()`, proving `0` blocked external requests, `0` uncaught `pageerror` events, and `0` `console.error` messages.
3. **`EV-3` — Chrome Detox Budget, `Cmd+K` Parity & `"AgentModal"` Focus Isolation (`AC-1`, `AC-2`, `FIX-AC1-01..02`, `FIX-AC2-01..03`):**
   - Desktop Arrange viewport (`1440x900` / `1280x800`) keeps `.jiwa-header` bounding-box height `<= 40px` and `.jiwa-header-control` count `<= 6`, with `[data-testid="agent-bridge-btn"]` mounted inside `[data-control-group="palette"]`.
   - `CommandPaletteView` (`Control+k` / `Meta+k`) exposes an Agent Bridge command that opens the exact same modal.
   - While `"AgentModal"` is open, dispatching `a`–`g`, `Space`, `\`, and `Control+z` across text input, `agent-reply-input` textarea, BYOK protocol `<select>`, storage opt-in checkbox, and button produces `0` score mutations (`.jiwa-dirty-dot` stays hidden, tempo stays `"96"`), `0` transport state toggles (`aria-pressed === "false"`), and `0` posture switches. Pressing `Escape` closes the modal and restores focus to `.jiwa-sheet`.
4. **`EV-4` — Deterministic Prompt Packet, Clipboard Fallback & Fail-Closed Validation (`AC-3`, `AC-4`, `FIX-AC3-01..03`, `FIX-AC4-01..02`):**
   - `[data-testid="agent-copy-prompt-btn"]` copies a self-contained prompt packet containing all four required sections (exact user instruction, single-line compact `.jiwa.json` v2.0 score payload, active rule-pack name + diagnostics section, and strict JSON reply contract).
   - Rejecting `navigator.clipboard.writeText` with `NotAllowedError` triggers zero console/page errors and expands a readonly preview containing the exact packet.
   - Submitting malformed JSON or a domain-invalid command (`[{"type":"NonExistentCommand"}]`) via `[data-testid="agent-reply-input"]` + `[data-testid="agent-apply-btn"]` renders `[data-testid="agent-validation-error"]` (`role="alert"`) with a Copy Error control, preserves the user's pasted draft verbatim, creates `0` `.jiwa-ghost-diff` markers, and leaves the live score untouched.
5. **`EV-5` — Grounded Command-Array Ghost-Note Diff, A/B Audition & Atomic Single-Step Undo (`AC-5`, `AC-7`, `AC-8`, `AC-9`, `FIX-AC5-01`, `FIX-AC7-01..02`, `FIX-AC8-01..02`, `FIX-AC9-01`):**
   - Submitting a fenced two-command reply grounded in real `demoAbideWithMe.json` IDs (`TransposeEvent` on `m_1 / v_11 / e_86` `+2` diatonic steps + `SetTempo` `112` BPM) enters Ghost-Note Diff preview without dirtying the live score (`tempo` remains `"96"`, `.jiwa-dirty-dot` remains hidden).
   - `.jiwa-overlay` retains `pointer-events: none`, `.jiwa-ghost-diff` SVG markers render with non-zero geometry, and pointer-enabled `[data-testid="ghost-diff-audition-btn"]` + `[data-testid="ghost-diff-accept-btn"]` appear in the floating bar.
   - Toggling `[data-testid="ghost-diff-audition-btn"]` switches Original <-> Proposed cleanly (both stopped/paused and live hot-swap) with `0` console or audio errors.
   - Clicking `[data-testid="ghost-diff-accept-btn"]` clears ghost markers, marks the score dirty, and updates `score-header-tempo` to `"112"`; pressing `Control+z` **once** on `.jiwa-sheet` reverts the atomic `BatchCommand` cleanly back to `"96"`.
6. **`EV-6` — Optional Browser-Local BYOK Empty Defaults & Zero Idle Traffic (`AC-6`, `FIX-AC6-01`, `FIX-AC6-04`):**
   - Expanding the BYOK Compose drawer confirms exactly three protocol modes (`openai-compatible`, `gemini`, `anthropic`), empty initial endpoint/model/API-key fields, untouched `sessionStorage` / `localStorage`, and `0` network requests without explicit Send.
   - Neither `web/src/**` nor `web/e2e/agent-byo-and-review.spec.ts` contains forbidden credential prefixes or real external cloud URLs.
7. **`EV-7` — Provider-Agnostic Bar-Review Port, Sanitized Crop Popover & XSS/SSRF Defense (`AC-10`, `FIX-AC10-01..04`):**
   - Pushing review items through `window.__jiwaExtensions.barReview.setReviews(...)` for valid `demoAbideWithMe.json` measures (`"m_1"`, `"m_2"`, `"m_3"`) plus one invalid ID (`"m-does-not-exist"`) renders strictly `3` `[data-testid="bar-review-badge"]` buttons.
   - Clicking `"m_1"` opens a read-only popover showing plain text, `sourceLabel`, and `<img referrerpolicy="no-referrer">` sourced from an offline `data:image/svg+xml` crop URI (`0` network requests).
   - Clicking `"m_2"` (XSS message `<img src=x onerror="window.__xss=1">` + adversarial `https://example.invalid/crop.png`) and `"m_3"` (`javascript:alert(1)`) proves literal `textContent` escaping (`window.__xss === undefined`) and stripped unsafe crop URIs (`0` `<img>` elements, `0` external requests).
8. **`EV-8` — Universal Rehearse Posture Strict `0`-Node Airgap & `#s=` Read-Only Boot (`AC-1`, `AC-11`, `FIX-AC1-03`, `FIX-AC11-01..03`):**
   - Switching `Arrange -> Rehearse` mid-Ghost-Diff with active Proposed audition, `3` Bar-Review badges, and an open crop popover immediately hides `[data-testid="agent-bridge-btn"]`, removes `100%` of `.jiwa-ghost-diff` SVG markers, removes the floating Ghost-Diff bar, removes all `[data-testid="bar-review-badge"]` and popover nodes (`count === 0`), and stops/restores Original playback.
   - Switching `Arrange -> Rehearse` while the BYO-Agent modal is open closes the modal and resets focus scope.
   - Booting a real `#s=` read-only rehearsal link (generated via `share-trigger` -> `share-copy-part-alto`) with review items injected leaves strictly `0` visible agent buttons, ghost markers, or bar-review badges.
9. **`EV-9` — Production Preview Parity, Zero Production Edits & `7/7` Oracle Gate (`AC-13`, `AC-14`, `FIX-AC14-01..02`):**
   - Because `web/playwright.config.ts` serves `web/dist/` via `npm run preview`, Wave 4 builds `web/dist/` (`npm --prefix web run build`) before executing Playwright or `./scripts/goal-agent-mcp-oracle.sh`.
   - Wave 4 makes `0` edits to `web/src/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, or any protected path; if an upstream Wave 1–3 contract defect is discovered during verification, `swe-agent` bounces to the owning domain (`bizwf bounce`) rather than patching `web/src/**`.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with the domain's stateless verification role, `state_diagram_needed` is explicitly **`false`** for `agent-e2e-verify`. Wave 4 authors only the offline Playwright test suite (`web/e2e/agent-byo-and-review.spec.ts`) and executes verification oracles against Waves 1–3 on `main`. It introduces zero production reducers, zero persistent session entities, and zero new application states; cross-domain handoffs remain canonically specified in `../../diagrams/04a-state-handoff.excalidraw`.

---

## 2. Essential Complexity (Pure Domain Core)

Wave 4 does not modify `web/src/editor/domain/**` or `pkg/core/**`. Its own essential complexity is the **deterministic verification model** — pure, zero-Playwright data builders and assertion predicates co-located at the top of `web/e2e/agent-byo-and-review.spec.ts` so test expectations stay declarative, readable, and immune to drift:

```text
Pure Verification Core (top of web/e2e/agent-byo-and-review.spec.ts):
  AgentE2EFixtureFactory        # Grounded demoAbideWithMe.json proposals, negative payloads, review/XSS matrix
  PromptPacketSpecification     # Composable predicate asserting all 4 required prompt-packet sections
  AirgapInvariantSpecification  # Pure geometry & node-count invariant checker (header <= 40px/<= 6, Rehearse 0-node)
```

### 2.1 `AgentE2EFixtureFactory` (Pure Immutable Fixture Builder)

Centralizes all test payloads with zero Playwright or browser dependencies:

- **`demoInstruction()`:** `"Raise the opening Soprano note by two steps and brighten tempo to 112 BPM"`.
- **`validFencedCommandReply()`:** Produces prose wrapping a single ```` ```json ```` block containing two valid `Command` objects targeting real `demoAbideWithMe.json` IDs:
  ```json
  [
    { "type": "TransposeEvent", "measureId": "m_1", "voiceId": "v_11", "eventId": "e_86", "diatonicSteps": 2 },
    { "type": "SetTempo", "bpm": 112 }
  ]
  ```
- **`malformedJsonReply()`:** `'{"commands": [{"type": "SetTempo",'` (tests pre-WASM fail-closed parser + draft preservation).
- **`unknownCommandReply()`:** `'[{"type": "NonExistentCommand"}]'` (tests stateless `__jiwaMcp` domain error path + `0` live mutations).
- **`offlineSvgCropDataUri()`:** Minimal valid offline `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="24"><rect width="64" height="24" fill="%23334"/></svg>` URI (`0` network traffic).
- **`barReviewTestMatrix()`:** Returns four deterministic `BarReviewItem` records:
  1. `m_1` (`warning`, `"Check opening Soprano breath mark"`, `sourceLabel: "Local OMR"`, safe `offlineSvgCropDataUri()`)
  2. `m_2` (`error`, `'<img src=x onerror="window.__xss=1"> Verify Alto accidental'`, `sourceLabel: "<b>OMR</b>"`, adversarial `cropImageUrl: "https://example.invalid/crop.png"`)
  3. `m_3` (`info`, `"Confirm cadence phrasing"`, adversarial `cropImageUrl: "javascript:alert(1)"`)
  4. `m-does-not-exist` (`info`, `"Must be filtered out cleanly"`)

### 2.2 `PromptPacketSpecification` & `AirgapInvariantSpecification` (Pure Predicates)

- **`PromptPacketSpecification.evaluate(packetText, expectedInstruction)`:**
  - Verifies non-empty `packetText` contains:
    1. Exact `expectedInstruction`.
    2. Compact single-line `.jiwa.json` v2.0 score payload (matches a single line containing `"schemaVersion":"2.0"` and `"Abide With Me"`).
    3. Active rule-pack identifier (`choral`, case-insensitive) and diagnostics section.
    4. Strict JSON reply contract mentioning `commands` / JSON output rules.
  - Returns `{ ok: boolean; missing: readonly string[] }` for crisp, actionable Playwright failure messages.
- **`AirgapInvariantSpecification`:**
  - `checkHeaderBudget({ height, controlCount })` -> asserts `height > 0 && height <= 40` and `controlCount <= 6`.
  - `checkRehearseZeroNodes({ agentBtnVisible, ghostCount, auditionVisible, acceptVisible, badgeCount, popoverCount })` -> asserts `agentBtnVisible === false`, `auditionVisible === false`, `acceptVisible === false`, and all counts strictly `=== 0`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser automation, DOM timing, route interception, clipboard shimming, preview serving, and shell oracle execution sit cleanly in the test infrastructure layer:

### 3.1 Reused Offline Harness & Vite Preview Server

- **Offline Harness (`web/e2e/helpers/offlineHarness.ts`, read-only):**
  - `bootSatbEditorOffline(page, "?audio=synth")` attaches `attachOfflineGuard(page)`, intercepts `**/*` to allow only `http://127.0.0.1`, `http://localhost`, `data:`, and `blob:`, and captures every blocked request, `pageerror`, and `console.error`.
- **Vite Preview Build Requirement (`web/playwright.config.ts`):**
  - `playwright.config.ts` launches `npm run preview` (`http://127.0.0.1:4173`) serving `web/dist/`.
  - `EV1` runs `npm --prefix web run build` prior to any Playwright run or `./scripts/goal-agent-mcp-oracle.sh` so preview serves the merged Wave 1–3 bundle with updated `?v=<sha256>` asset hashes.

### 3.2 Five-Scenario Structure Inside `web/e2e/agent-byo-and-review.spec.ts`

Keep the spec cohesive, deterministic, `<= 450` lines total, with every helper `<= 45` lines and zero arbitrary `waitForTimeout` polling where Playwright auto-waiting locators apply:

1. **Scenario 1 — Chrome Detox Group 5, `Cmd+K` Parity, `"AgentModal"` Focus Lock & BYOK Empty Defaults:**
   - Viewport `1440x900` -> `bootSatbEditorOffline(page, "?audio=synth")` -> click `Abide With Me (Demo)` -> verify `g.note >= 80`, positive bbox, `"Abide With Me"`, `"96"`.
   - Assert `.jiwa-header` height `<= 40px`, `.jiwa-header-control <= 6`, `[data-testid="agent-bridge-btn"]` visible inside `[data-control-group="palette"]`.
   - Open modal -> assert `role="dialog"` visible -> expand BYOK drawer -> verify `3` protocols (`openai-compatible`, `gemini`, `anthropic`), empty endpoint/model/key values, `0` storage writes.
   - Focus each interactive element kind inside the modal (instruction text input, `agent-reply-input` textarea, protocol `<select>`, storage opt-in checkbox, button) and dispatch `a`–`g`, `Space`, `\`, `Control+z` -> assert `.jiwa-dirty-dot` hidden, tempo still `"96"`, play button `aria-pressed === "false"`, and Arrange posture active.
   - Press `Escape` -> modal hidden and `.jiwa-sheet` focused.
   - Press `Control+k` -> filter `"agent"` -> activate entry -> modal opens -> `Escape` closes.
   - `guard.assertZeroErrors()`.
2. **Scenario 2 — Self-Contained Prompt Packet, Clipboard Rejection Fallback & Fail-Closed Paste Errors:**
   - Stub `navigator.clipboard.writeText` to record written text on `window.__capturedClipboard`.
   - Open modal, enter `AgentE2EFixtureFactory.demoInstruction()`, click `[data-testid="agent-copy-prompt-btn"]`, validate captured text via `PromptPacketSpecification`.
   - Re-stub `navigator.clipboard.writeText` to reject (`NotAllowedError`), click Copy Prompt again -> verify readonly preview textarea expands with the full packet and `0` console/page errors occur.
   - Fill `malformedJsonReply()` into `[data-testid="agent-reply-input"]` and click `[data-testid="agent-apply-btn"]` -> verify `[data-testid="agent-validation-error"]` (`role="alert"`) visible, Copy Error button visible, input value preserved verbatim, `0` `.jiwa-ghost-diff` markers, tempo still `"96"`, `.jiwa-dirty-dot` hidden.
   - Repeat with `unknownCommandReply()` -> verify stateless WASM domain error alert, preserved draft, and `0` live mutations.
   - `guard.assertZeroErrors()`.
3. **Scenario 3 — Ghost-Note Diff Projection, A/B Audio Audition, Atomic `BatchCommand` Commit & Single-Step Undo:**
   - Open modal, fill `validFencedCommandReply()`, click `[data-testid="agent-apply-btn"]`.
   - Assert modal closes into Ghost-Note Diff preview without dirtying score (`tempo` still `"96"`, `.jiwa-dirty-dot` hidden), `.jiwa-overlay` has computed `pointer-events: none`, `.jiwa-ghost-diff` has `>= 1` visible marker with positive bbox, and `[data-testid="ghost-diff-audition-btn"]` + `[data-testid="ghost-diff-accept-btn"]` are visible.
   - Toggle `[data-testid="ghost-diff-audition-btn"]` (Original -> Proposed -> Original, exercising both stopped-state `loadPlan` + `play` and live `hotSwapPlan`), verifying button state toggles cleanly with `0` console/audio errors.
   - Click `[data-testid="ghost-diff-accept-btn"]` -> ghost markers drop to `0`, floating bar hides, `.jiwa-dirty-dot` becomes visible, `[data-testid="score-header-tempo"]` updates to `"112"`.
   - Focus `.jiwa-sheet` and press `Control+z` once -> `[data-testid="score-header-tempo"]` reverts to `"96"` atomically.
   - `guard.assertZeroErrors()`.
4. **Scenario 4 — Provider-Agnostic Bar-Review Port, Sanitized Offline Crop Popover & XSS/SSRF Defense:**
   - Call `window.__jiwaExtensions.barReview.setReviews(AgentE2EFixtureFactory.barReviewTestMatrix())` via `page.evaluate`.
   - Assert strictly `3` `[data-testid="bar-review-badge"]` buttons render (ignoring unknown `"m-does-not-exist"`).
   - Click badge `0` (`m_1`) -> verify popover text, `"Local OMR"` label, and `<img referrerpolicy="no-referrer">` whose `src` starts with `"data:image/svg+xml"`.
   - Click badge `1` (`m_2`) -> verify literal `<img src=x onerror=...>` text rendered via `textContent`, `window.__xss === undefined`, and `0` `<img>` elements (external `https:` crop stripped with `0` network requests).
   - Click badge `2` (`m_3`) -> verify `0` `<img>` elements (`javascript:` crop stripped).
   - `guard.assertZeroErrors()`.
5. **Scenario 5 — Universal Rehearse Posture Strict `0`-Node Airgap & `#s=` Read-Only Boot:**
   - Enter Ghost-Note Diff preview, click `[data-testid="ghost-diff-audition-btn"]` to audition Proposed, inject `3` bar reviews, and click badge `0` to open the crop popover.
   - Switch to Rehearse (`page.getByRole("button", { name: "Rehearse" }).click()`) -> verify `AirgapInvariantSpecification.checkRehearseZeroNodes(...)` passes (`agent-bridge-btn` hidden, `0` `.jiwa-ghost-diff` nodes, `ghost-diff-audition-btn` and `ghost-diff-accept-btn` hidden/absent, `0` `bar-review-badge` nodes, `0` open popovers) and transport stops cleanly.
   - Switch back to Arrange, open BYO-Agent modal, switch to Rehearse -> verify modal closes cleanly (`0` open dialogs).
   - Generate a `#s=` read-only link via `share-trigger` -> `share-copy-part-alto` -> read `share-last-link[data-url]` -> navigate to `/?audio=synth#s=...` -> inject bar reviews onto `window.__jiwaExtensions.barReview` -> assert strictly `0` visible agent triggers, ghost markers, or bar-review badges.
   - `guard.assertZeroErrors()`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned E2E Driver Interfaces (ISP `<= 4` Methods Each)

To prevent a sprawling monolithic Playwright file, `web/e2e/agent-byo-and-review.spec.ts` segregates browser actions behind three narrow driver classes (`<= 4` methods each):

| Driver Contract | Methods (`<= 4`) | Responsibility |
| :--- | :---: | :--- |
| **`AgentModalDriver`** | `openFromHeader()`, `copyPrompt(instruction)`, `submitReply(rawText)`, `closeWithEscape()` | Header Group 5 trigger, prompt capture, paste/apply submission, and `Escape` dismissal |
| **`GhostDiffDriver`** | `assertPreviewVisible()`, `toggleAudition()`, `acceptProposal()`, `assertCleared()` | `.jiwa-ghost-diff` SVG checks, A/B audition toggle, atomic Accept, and teardown checks |
| **`BarReviewDriver`** | `injectReviews(items)`, `badgeCount()`, `openBadge(index)`, `assertAirgapped()` | `window.__jiwaExtensions.barReview` injection, badge count/popover clicks, and `0`-node verification |

### 4.2 Consumed Frozen Contracts (Read-Only Surface)

| Frozen Surface | Exact Contract Verified by Wave 4 |
| :--- | :--- |
| **Oracle Check 6 Test IDs** | `agent-bridge-btn`, `agent-copy-prompt-btn`, `agent-reply-input`, `agent-apply-btn` |
| **Oracle Check 7 Test IDs** | `ghost-diff-accept-btn`, `ghost-diff-audition-btn`, `bar-review-badge` |
| **Companion UI Hooks** | `agent-validation-error` (`role="alert"`), `score-header-title`, `score-header-tempo`, `share-trigger`, `share-copy-part-alto`, `share-last-link`, `.jiwa-header`, `.jiwa-header-control`, `.jiwa-overlay`, `.jiwa-ghost-diff`, `.jiwa-dirty-dot`, `.jiwa-sheet` |
| **Extension Port Hook** | `window.__jiwaExtensions.barReview: { getReviews(), setReviews(items), clear() }` (frozen object) |
| **Goal Oracle Output** | `./scripts/goal-agent-mcp-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` and `AGENT_MCP_SUMMARY: checks=7/7 threshold_ok=True` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `agent-e2e-verify` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm or Go dependencies; reuses `@playwright/test` and `offlineHarness.ts` |
| **III. Config & Secrets** | Zero credentials, API keys, or cloud URLs anywhere in `web/e2e/agent-byo-and-review.spec.ts` (uses `example.invalid` for negative SSRF tests) |
| **IV. Backing Services** | 100% offline execution against local `http://127.0.0.1:4173` Vite preview with strict external-request abort |
| **V. Build, Release, Run** | Builds immutable `web/dist/` before running Playwright preview and frozen goal oracle |
| **VI. Stateless Processes** | Every Playwright test runs in a fresh, isolated browser context with zero shared mutable state across tests |
| **IX. Disposability** | Deterministic `expect` auto-waits (zero fragile sleeps) and clean browser context teardown on pass or failure |
| **X. Dev/Prod Parity** | Tests the compiled production Vite bundle (`npm run build` + `npm run preview`) plus live GitHub Pages smoke (`goal-verify.sh`) |
| **XI. Deterministic Diagnostics** | Produces crisp `PromptPacketSpecification` / `AirgapInvariantSpecification` diffs and exact `7/7` oracle telemetry |

---

## 6. Domain Design Patterns & Behavioral Richness

Wave 4 avoids raw unstructured test scripts and anemic `0`-method fixture bags by applying three concrete behavioral patterns inside `web/e2e/agent-byo-and-review.spec.ts`:

- **Specification Pattern (`PromptPacketSpecification`, `AirgapInvariantSpecification`):** Encapsulates multi-clause verification predicates (`evaluate`, `checkHeaderBudget`, `checkRehearseZeroNodes`) returning structured diagnostic outcomes rather than scattering ad-hoc assertions across test bodies.
- **Factory Pattern (`AgentE2EFixtureFactory`):** Encapsulates construction of immutable, `demoAbideWithMe.json`-grounded valid proposals, fail-closed malformed/domain-invalid inputs, offline SVG data URIs, and XSS/SSRF review matrices with zero secret token leakage.
- **Facade / Page-Object Driver Pattern (`AgentModalDriver`, `GhostDiffDriver`, `BarReviewDriver`):** Isolates Playwright DOM selectors, ARIA assertions, and `window.__jiwaExtensions.barReview` bridge calls behind three ISP-segregated (`<= 4` methods) behavioral drivers so every scenario reads clearly as a falsifiable acceptance test.
- **Value Object (`VerificationOutcome`, `BarReviewFixtureItem`):** Immutable typed value descriptors carrying structured evaluation results (`ok`, `missing`) and typed review payloads (`measureId`, `severity`, `message`, `cropImageUrl`, `sourceLabel`) with zero mutable global test state.

# 06. Software Delivery — `agent-e2e-verify` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Domain:** `agent-e2e-verify` (Wave 4 — read-only black-box E2E certification)  
> **Exclusive Write Scope:** `web/e2e/agent-byo-and-review.spec.ts` (435 LOC)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md), [05b-tasks.md](./05b-tasks.md), [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Goal Oracle:** `BIZWF_ORACLE_METRIC=100.0` (`AGENT_MCP_SUMMARY: checks=7/7 threshold_ok=True`)

---

## Summary

Wave 4 delivers the offline Playwright certification suite in [`web/e2e/agent-byo-and-review.spec.ts`](../../../../../../web/e2e/agent-byo-and-review.spec.ts) (435 lines) against merged Waves 1–3 on `main`, with **zero edits** to production code (`web/src/**`, `pkg/**`, `cmd/**`), `docs/ontology.cue`, or any protected path. All 5 scenarios boot from the real `Abide With Me (Demo)` entry point under `bootSatbEditorOffline(page, "?audio=synth")` and pass with zero console, page, or network errors.

## Implementation Architecture

- **Pure Verification Core (zero Playwright dependencies):**
  - `AgentE2EFixtureFactory` — immutable `demoAbideWithMe.json`-grounded proposals (`TransposeEvent` on `m_1/v_11/e_86` `+2` steps + `SetTempo` `112` BPM), negative malformed/unknown command payloads, offline `data:image/svg+xml` crop URI, and 4-item XSS/SSRF bar-review matrix (`m_1`, `m_2`, `m_3`, `m-does-not-exist`).
  - `PromptPacketSpecification` — verifies all 4 required prompt-packet sections (exact instruction, single-line compact `.jiwa.json` v2.0 score payload, `=== ACTIVE RULE PACK:` with `choral`, and JSON reply contract).
  - `AirgapInvariantSpecification` — enforces Chrome Detox header budget (`<= 40px`, `<= 6` controls) and Rehearse `0`-node airgap invariants.
- **ISP-Segregated Drivers (`<= 4` methods each):**
  - `AgentModalDriver` (`openFromHeader`, `copyPrompt`, `submitReply`, `closeWithEscape`)
  - `GhostDiffDriver` (`assertPreviewVisible`, `toggleAudition`, `acceptProposal`, `assertCleared`)
  - `BarReviewDriver` (`injectReviews`, `badgeCount`, `openBadge`, `assertAirgapped`)

## Five Offline Playwright Scenarios

1. **Scenario 1 — Chrome Detox Group 5, `Cmd+K` Parity, `AgentModal` Focus Lock & BYOK Empty Defaults:** Verified `<= 40px` / `<= 6` controls, `[data-testid="agent-bridge-btn"]` in Group 5, 3 BYOK protocols (`openai-compatible`, `gemini`, `anthropic`) with empty fields and zero storage writes, full key isolation (`a`, `Space`, `\`, `Control+z`), `Escape` focus restore to `.jiwa-sheet`, and `Control+k` palette parity.
2. **Scenario 2 — Prompt Packet, Clipboard Fallback & Fail-Closed Validation:** Verified clipboard capture passes `PromptPacketSpecification`, `NotAllowedError` rejection expands the readonly preview without errors, and both malformed JSON and `[{"type":"NonExistentCommand"}]` render `[data-testid="agent-validation-error"]` (`role="alert"`) + Copy Error while preserving draft verbatim with `0` mutations.
3. **Scenario 3 — Ghost-Note Diff Preview, A/B Audition, Atomic Accept & Single-Step Undo:** Verified grounded fenced command array opens Ghost-Diff preview without dirtying live score (`tempo` `"96"`, `.jiwa-overlay` `pointer-events: none`, positive-bbox `.jiwa-ghost-diff`), toggles `ghost-diff-audition-btn` cleanly, commits `112` BPM on Accept, and reverts cleanly to `"96"` with one `Control+z`.
4. **Scenario 4 — Bar-Review Extension Port, Sanitized Offline Crop Popover & XSS/SSRF Defense:** Verified `window.__jiwaExtensions.barReview.setReviews(...)` renders strictly `3` `[data-testid="bar-review-badge"]` buttons (`m-does-not-exist` ignored), safe `data:image/svg+xml` `<img referrerpolicy="no-referrer">` on `m_1`, literal text escaping (`window.__xss === undefined`) and stripped `https://example.invalid/crop.png` on `m_2`, and stripped `javascript:alert(1)` on `m_3`.
5. **Scenario 5 — Rehearse Posture `0`-Node Airgap & `#s=` Read-Only Link Boot:** Verified mid-Ghost-Diff + Proposed audition + active popover `Arrange -> Rehearse` enforces strict `0`-node airgap, mid-modal `Arrange -> Rehearse` closes modal, and real `#s=` link (`share-trigger` -> `share-copy-part-alto`) renders `0` agent/ghost/badge nodes even after `barReview.setReviews(...)`.

## Verification Evidence

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **Go Core & MCP** | `go test -race -count=1 ./...` | Pass (12/12 packages) |
| **Ontology** | `bizwf ontology check --json` | Pass (`199` files, `0` diagnostics) |
| **TS Typecheck** | `npm --prefix web run typecheck` | Pass (`0` errors) |
| **Web Unit Tests** | `npm --prefix web run test` | Pass (`52/52` files, `409/409` tests) |
| **Prod Build** | `npm --prefix web run build` | Pass (`web/dist/` built cleanly) |
| **Offline E2E Suite** | `agent-byo-and-review.spec.ts` + 6 peer specs (`ac01`, `ac06`, `ac11`, `ac15`, `ac17`, `rule-packs-and-header`) | Pass (`12/12` in `10.5s`, `0` errors) |
| **Goal Oracle** | `./scripts/goal-agent-mcp-oracle.sh` | Pass (`BIZWF_ORACLE_METRIC=100.0`, `checks=7/7 threshold_ok=True`) |
| **Live Smoke** | `./scripts/goal-verify.sh` | Pass (`VERIFY_GH_PAGES_OK url=https://edcariadhy.github.io/jiwa/ notes=83 smoke_notes=1`) |
| **Secret & Path Audit** | Static prefix scan + `git diff --name-only main...HEAD` on protected paths | Clean (`STATIC_SECRET_SCAN=clean`, `PROTECTED_PATHS_CLEAN=true`) |

## Notes & Minor Refinements Made

- Fixed Scenario 2's rule-pack predicate to match `AgentPromptPacketBuilder`'s exact `=== ACTIVE RULE PACK:` header format.
- Fixed Scenario 5's mid-modal `Arrange -> Rehearse` check to trigger the header button's DOM click handler via `evaluate` because the `aria-modal="true"` backdrop intentionally intercepts pointer clicks.
- Fixed a TypeScript narrowing cast (`(el as HTMLElement).hidden`) in Scenario 5 and trimmed formatting to 435 LOC (`<= 450` target).

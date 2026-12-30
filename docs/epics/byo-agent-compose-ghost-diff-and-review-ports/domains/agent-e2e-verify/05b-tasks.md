# 05b. Implementation Task DAG — `agent-e2e-verify` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Domain:** `agent-e2e-verify` (Wave 4 — begins strictly after Waves 1–3 merge onto `main`)  
> **Exclusive Write Scope:** `web/e2e/agent-byo-and-review.spec.ts`  
> **Read-Only Dependencies:** Merged Waves 1–3 on `main`, `web/e2e/helpers/offlineHarness.ts`, `web/src/editor/adapters/demoAbideWithMe.json`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`  
> **Must Never Touch:** `web/src/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `EV1 -> EV2 -> EV3 -> EV4`.

- `EV1` verifies that Waves 1–3 are cleanly merged on `main` (all 7 oracle `data-testid`s present in `web/src/**`, typecheck/unit tests/ontology green) and builds `web/dist/` so Playwright `npm run preview` serves the fresh Wave 1–3 bundle.
- `EV2` authors the pure verification core (`AgentE2EFixtureFactory`, `PromptPacketSpecification`, `AirgapInvariantSpecification`, and the three ISP `<= 4`-method drivers `AgentModalDriver`, `GhostDiffDriver`, `BarReviewDriver`) plus Scenarios 1–2 (`Chrome Detox`, `Cmd+K` parity, `"AgentModal"` focus lock, BYOK empty defaults, Prompt Packet + clipboard fallback, and fail-closed paste errors) in `web/e2e/agent-byo-and-review.spec.ts`.
- `EV3` extends `web/e2e/agent-byo-and-review.spec.ts` with Scenarios 3–5 (`Ghost-Note Diff` SVG markers + `A/B` audio audition + atomic `BatchCommand` commit + single-step Undo, `Bar-Review` sanitized offline crop popover + XSS/SSRF defense, and universal `Rehearse` `0`-node airgap + `#s=` read-only link boot).
- `EV4` certifies the complete Wave 4 and epic exit gate: `agent-byo-and-review.spec.ts`, six peer offline regression specs, `7/7` (`100.0%`) `./scripts/goal-agent-mcp-oracle.sh`, `./scripts/goal-verify.sh`, `bizwf ontology check --json`, static secret scan, and protected-path zero-diff audit.

> **Upstream Defect Rule:** If `EV1`–`EV4` reveals a defect in `web/src/**` (missing testid, broken focus lock, leaked Rehearse node, audio error), `swe-agent` MUST NOT edit `web/src/**`; instead run `bizwf bounce --epic byo-agent-compose-ghost-diff-and-review-ports --from-domain agent-e2e-verify --to-domain <owner> --note "<defect>"` so the owning domain fixes it cleanly.

---

### `EV1` — Pre-Flight Wave 1–3 Readiness, Static Test-ID Check & Production Preview Build (`FIX-AC13-01`, `FIX-AC14-01`)

- **deps:** `[]`
- **blast_radius:**
  - `web/dist/**` *(gitignored production build artifact for Playwright `npm run preview`)*
- **oracle:**
  ```bash
  bizwf ontology check --json && npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && python3 -c '
  import os, sys
  req = ("agent-bridge-btn","agent-copy-prompt-btn","agent-reply-input","agent-apply-btn","ghost-diff-accept-btn","ghost-diff-audition-btn","bar-review-badge")
  src = ""
  for r, _, fs in os.walk("web/src"):
      if "__tests__" in r: continue
      for f in fs:
          if f.endswith((".ts",".tsx")): src += open(os.path.join(r, f), encoding="utf-8").read() + "\n"
  missing = [t for t in req if t not in src]
  if missing: print("MISSING:", missing); sys.exit(1)
  print("OK: all 7 oracle testids present in web/src")
  '
  ```
- **done_when:**
  - `bizwf ontology check --json` exits `0` with `0` diagnostics (`web_editor` has `0` imports from `web_core_client`).
  - `npm --prefix web run typecheck`, `npm --prefix web run test` (including `domainPurity.test.ts`, `valueObjects.test.ts`, `wasmMcpClient.test.ts`, and editor policy/shell tests), and `npm --prefix web run build` exit `0`.
  - All `7` required oracle `data-testid`s (`agent-bridge-btn`, `agent-copy-prompt-btn`, `agent-reply-input`, `agent-apply-btn`, `ghost-diff-accept-btn`, `ghost-diff-audition-btn`, `bar-review-badge`) are verified present in non-test `web/src/**`.
  - If any upstream Wave 1–3 prerequisite is not yet merged, `swe-agent` stops and reports via `bizwf block` or `bizwf bounce` without modifying `web/src/**`.

---

### `EV2` — Implement Pure Verification Core, ISP Drivers & Scenarios 1–2 in `agent-byo-and-review.spec.ts` (`FIX-AC1-01..02`, `FIX-AC2-01..03`, `FIX-AC3-01..03`, `FIX-AC4-01..02`, `FIX-AC6-01`, `FIX-AC6-04`)

- **deps:** `["EV1"]`
- **blast_radius:**
  - `web/e2e/agent-byo-and-review.spec.ts`
- **oracle:**
  ```bash
  npm --prefix web run test:e2e -- agent-byo-and-review.spec.ts
  ```
- **done_when:**
  - `web/e2e/agent-byo-and-review.spec.ts` defines pure `AgentE2EFixtureFactory`, `PromptPacketSpecification`, `AirgapInvariantSpecification`, and three ISP-compliant (`<= 4` methods each) drivers (`AgentModalDriver`, `GhostDiffDriver`, `BarReviewDriver`), reusing `bootSatbEditorOffline` from `./helpers/offlineHarness`.
  - **Scenario 1** boots via `bootSatbEditorOffline(page, "?audio=synth")`, clicks the real `Abide With Me (Demo)` button, asserts `g.note >= 80` with positive bbox, `"Abide With Me"` title, `"96"` tempo, `.jiwa-header <= 40px`, `.jiwa-header-control <= 6`, `[data-testid="agent-bridge-btn"]` inside `[data-control-group="palette"]`, BYOK drawer empty defaults (`openai-compatible`, `gemini`, `anthropic`; `0` storage writes; `0` network requests), `"AgentModal"` focus lock (`a`–`g`, `Space`, `\`, `Control+z` across input/textarea/select/checkbox/button yield `0` mutations/transport/posture changes), `Escape` focus restore to `.jiwa-sheet`, and `Cmd+K` palette entry parity.
  - **Scenario 2** captures the copied prompt packet via stubbed `navigator.clipboard.writeText` and passes `PromptPacketSpecification` (all 4 sections + single-line `.jiwa.json` v2.0), verifies `NotAllowedError` clipboard fallback expands the readonly preview without throwing, and proves fail-closed rejection of both malformed JSON and domain-invalid `[{"type":"NonExistentCommand"}]` (`[data-testid="agent-validation-error"]` `role="alert"` + Copy Error visible, draft preserved verbatim, `0` ghost markers, `0` live score mutations).
  - Both scenarios pass offline with `guard.assertZeroErrors()` (`0` blocked requests, `0` `pageerror`, `0` `console.error`).

---

### `EV3` — Add Scenarios 3–5 (Ghost-Diff & A/B Undo, Bar-Review XSS/SSRF Crop, Rehearse Airgap & `#s=`) (`FIX-AC1-03`, `FIX-AC5-01`, `FIX-AC7-01..02`, `FIX-AC8-01..02`, `FIX-AC9-01`, `FIX-AC10-01..04`, `FIX-AC11-01..03`)

- **deps:** `["EV2"]`
- **blast_radius:**
  - `web/e2e/agent-byo-and-review.spec.ts`
- **oracle:**
  ```bash
  npm --prefix web run test:e2e -- agent-byo-and-review.spec.ts
  ```
- **done_when:**
  - **Scenario 3** submits `AgentE2EFixtureFactory.validFencedCommandReply()` (`TransposeEvent` on `m_1 / v_11 / e_86` `+2` steps + `SetTempo` `112` BPM), verifies Ghost-Note Diff preview without dirtying live score (`tempo` still `"96"`, `.jiwa-dirty-dot` hidden, `.jiwa-overlay` `pointer-events: none`, `.jiwa-ghost-diff` positive-bbox SVG markers), toggles `[data-testid="ghost-diff-audition-btn"]` across Original <-> Proposed with `0` console/audio errors, clicks `[data-testid="ghost-diff-accept-btn"]` (ghost markers cleared, `.jiwa-dirty-dot` visible, `score-header-tempo` shows `"112"`), and proves a single `Control+z` on `.jiwa-sheet` reverts `score-header-tempo` cleanly back to `"96"`.
  - **Scenario 4** injects `AgentE2EFixtureFactory.barReviewTestMatrix()` via `window.__jiwaExtensions.barReview.setReviews(...)`, asserts strictly `3` `[data-testid="bar-review-badge"]` buttons (`"m-does-not-exist"` ignored), verifies safe offline `data:image/svg+xml` `<img referrerpolicy="no-referrer">` crop popover on `m_1`, verifies literal `textContent` XSS escaping (`window.__xss === undefined`) and stripped `https://example.invalid/crop.png` on `m_2` (`0` `<img>`, `0` network requests), and verifies stripped `javascript:alert(1)` on `m_3` (`0` `<img>`).
  - **Scenario 5** activates Ghost-Diff + Proposed audition + `3` Bar-Review badges + open crop popover, switches `Arrange -> Rehearse`, and passes `AirgapInvariantSpecification.checkRehearseZeroNodes(...)` (`agent-bridge-btn` hidden, `0` `.jiwa-ghost-diff` nodes, `0` visible audition/accept controls, `0` `bar-review-badge` nodes, `0` popovers, Original audio restored); verifies mid-modal `Arrange -> Rehearse` closes modal; and verifies a real `#s=` read-only rehearsal link (generated via `share-trigger` -> `share-copy-part-alto`) renders strictly `0` agent/ghost/badge nodes even after `barReview.setReviews(...)`.
  - File stays cohesive (`<= 450` lines, helpers `<= 45` lines, nesting `<= 3`, zero forbidden credential prefixes or real external URLs) and all 5 scenarios pass offline with `guard.assertZeroErrors()`.

---

### `EV4` — Full Wave 4 Regression, Frozen `7/7` Goal Oracle, Secret/Ontology Audit & Protected-Path Proof (`FIX-AC6-04`, `FIX-AC13-01..02`, `FIX-AC14-01..02`)

- **deps:** `["EV3"]`
- **blast_radius:**
  - `web/e2e/agent-byo-and-review.spec.ts` *(verification only; no new files)*
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check --json && npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && npm --prefix web run test:e2e -- agent-byo-and-review.spec.ts ac01-abide-with-me.spec.ts ac06-chrome-detox-focus.spec.ts ac11-playback-sync.spec.ts ac15-rehearse-spotlight-stage.spec.ts ac17-rehearsal-link-mobile.spec.ts rule-packs-and-header.spec.ts && ./scripts/goal-agent-mcp-oracle.sh && ./scripts/goal-verify.sh && test -z "$(git diff --name-only main...HEAD -- web/src pkg cmd scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **done_when:**
  - `go test -race -count=1 ./...` and `bizwf ontology check --json` exit `0` with `0` diagnostics.
  - `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` exit `0`.
  - `agent-byo-and-review.spec.ts` and all `6` peer regression specs (`ac01`, `ac06`, `ac11`, `ac15`, `ac17`, `rule-packs-and-header`) pass offline with `0` console, page, or network errors.
  - `./scripts/goal-agent-mcp-oracle.sh` exits `0` emitting `BIZWF_ORACLE_METRIC=100.0` and `AGENT_MCP_SUMMARY: checks=7/7 threshold_ok=True` (`FIX-AC14-01`).
  - `./scripts/goal-verify.sh` exits `0` (`VERIFY_GH_PAGES_OK`).
  - Static secret scan confirms `0` forbidden credential prefixes in `web/src/**` and `web/e2e/agent-byo-and-review.spec.ts`.
  - `git diff --name-only main...HEAD` confirms strictly `0` modifications to `web/src/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum` (`FIX-AC14-02`).

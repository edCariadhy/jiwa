# 06. Software Implementation — `editor-agent-domain` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `editor-agent-domain` (Wave 2 of 4)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Ready for Review (`review_status: ready_for_review`)

---

## 1. Summary

Implemented the pure, deterministic Wave 2 browser-editor domain policies, contracts, multi-system ghost-diff projection, full-score rollback, and universal Rehearse posture airgap strictly within the exclusive write scope:

- **`web/src/editor/domain/navigationPolicy.ts`** (new, `132` LOC): Extracted all 9 navigation/selection/voice-cycle actions from `EditorSession`, preserving `RequiresStopBeforeEditSpec` paused-playback stop semantics (`editorSession.ts` dropped from `481` to `439` LOC prior to `W2-05`).
- **`web/src/editor/domain/actions.ts`** (`299` LOC) & **`web/src/editor/domain/effects.ts`** (`75` LOC): Added `"AgentModal"` `FocusScope`, `"ghost-accept"` `DispatchSucceeded.origin`, `FullScoreRollbackState`, 10 new `EditorSnapshot` fields, 18 new `EditorAction` variants, and 7 declarative `EditorEffect` variants.
- **`web/src/editor/domain/agentBridgePolicy.ts`** (new, `401` LOC): Implemented `CanOpenAgentBridgeSpec`, `IsValidByokEndpointSpec`, `FullScoreRollbackVO`, byte-identical `AgentPromptPacketBuilder`, linear $O(n)$ `indexOf`-based `AgentReplyParser` (UTF-8 byte guard against `AGENT_MAX_MCP_BYTES`, `1..1024` commands, bare/wrapped/full v1.0–v2.0 scores), `AgentBridgePolicy.applyAction`, and `AgentBridgePolicy.applyRehearseAirgap`.
- **`web/src/editor/domain/ghostDiffPolicy.ts`** (new, `341` LOC): Implemented exact `Rational` `BeatDiffKey` value object (grace-note ordinal support, zero `eventId` diffing, zero rest noise), `GhostDiffPolicy.computeDiff`, clef-aware multi-system `(staffId, pageIndex, systemIndex)` `GhostDiffPolicy.projectToPage` (ledger lines for all 5 clefs, removed-measure overlays, `+N bars` stub), and teardown-before-commit `GhostDiffPolicy.applyAction`.
- **`web/src/editor/domain/barReviewPolicy.ts`** (new, `128` LOC): Implemented `IsSafeCropImageUrlSpec` (strict `data:image/{png,jpeg,webp,gif,svg+xml}` and `blob:` allowlist), `BarReviewPolicy.sanitizeCropImageUrl`, `BarReviewPolicy.sanitizeReviews` (unknown `measureId`/empty message filtering, XSS-safe raw text preservation for `textContent`), and Arrange-only `BarReviewPolicy.applyAction`.
- **`web/src/editor/domain/overlayProjector.ts`** (`347` LOC): Added `ghostDiff?: GhostDiffPageOverlay` to `PageOverlayModel` (always populated by `OverlayProjector.project`; returns `EMPTY_GHOST_DIFF_PAGE_OVERLAY` when outside Arrange or when `ghostDiff === null`).
- **`web/src/editor/domain/editorSession.ts`** (`471` LOC, `<= 475` ratchet): Wired all 3 policies, `Escape` modal close, 1-step full-score Undo/Redo rollback via `FullScoreRollbackVO`, `TeardownGhostDiffAudio` ordering on Accept/Cancel/Undo/Redo/non-timbre/non-ghost-accept edits/Rehearse switch/`#s=` boot, and `barReviews` re-sanitization on `load`/`preset`.

> **Cross-Wave Note for Wave 3 (`editor-agent-ui`):** `PageOverlayModel.ghostDiff` is typed optional (`readonly ghostDiff?: GhostDiffPageOverlay`) in Wave 2 so Wave 3's read-only `web/src/editor/adapters/__tests__/viewportAndFile.test.ts` continues to typecheck without out-of-scope edits. `OverlayProjector.project` unconditionally populates `ghostDiff` on every page. Wave 3 may tighten it to required when updating `viewportAndFile.test.ts`.

---

## 2. Task Completion Matrix (`05b-tasks.md`)

| Task ID | Status | Key Deliverables | Oracle Evidence |
| :--- | :--- | :--- | :--- |
| **`W2-01`** | Done | `navigationPolicy.ts`, `actions.ts`, `effects.ts`, `editorSession.ts`, `navigationPolicy.test.ts`, `keyIntentPolicy.test.ts` | `editorSession.ts` dropped to `439` LOC; `typecheck` exit `0`; `5/5` test files (`37/37` tests) pass |
| **`W2-02`** | Done | `agentBridgePolicy.ts`, `agentBridgePolicy.test.ts` | `11/11` tests pass; `100_000`-char unclosed fence rejected `< 50ms`; multi-byte UTF-8 overflow rejected before WASM |
| **`W2-03`** | Done | `ghostDiffPolicy.ts`, `overlayProjector.ts`, `ghostDiffPolicy.test.ts`, `overlayProjector.test.ts` | `4/4` ghost-diff + `6/6` overlay tests pass; multi-system Y isolation & ledger lines verified |
| **`W2-04`** | Done | `barReviewPolicy.ts`, `barReviewPolicy.test.ts` | `3/3` tests pass; all 10 `FIX-AC10-02` allow/deny URI cases verified |
| **`W2-05`** | Done | `editorSession.ts`, `editorSession.test.ts`, `rehearsalPolicy.test.ts` | `editorSession.ts` = `471` LOC (`<= 475`); teardown ordering, 1-step full-score Undo/Redo & Rehearse airgap pass |
| **`W2-06`** | Done | Read-only verification gate | `typecheck` exit `0`, Vitest `51/51` files (`396/396` tests), `bizwf ontology check --json` `status: "ok"` (`193` files), secret/LOC/15-interface & zero-protected-diff gates passed |

---

## 3. Verification Output Summary

- **Typecheck:** `npm --prefix web run typecheck` -> `EXIT:0`.
- **Full Web Unit Suite:** `npm --prefix web run test` -> `51 passed (51)` files, `396 passed (396)` tests (`8.59s`).
- **Ontology Check:** `bizwf ontology check --json` -> `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":193,"diagnostics":null}`.
- **Purity, LOC, Secret & ISP Gates:** `OK: Wave 2 purity, LOC, secret, and ports (15 export interfaces) gates passed`.
  - `editorSession.ts`: `471` LOC (`<= 475`)
  - `agentBridgePolicy.ts`: `401` LOC (`<= 500`)
  - `overlayProjector.ts`: `347` LOC (`<= 500`)
  - `ghostDiffPolicy.ts`: `341` LOC (`<= 500`)
  - `actions.ts`: `299` LOC (`<= 500`)
  - `navigationPolicy.ts`: `132` LOC (`<= 500`)
  - `barReviewPolicy.ts`: `128` LOC (`<= 500`)
  - `effects.ts`: `75` LOC (`<= 500`)
- **Protected / Out-of-Scope Diffs:** `git diff --name-only -- web/src/editor/domain/ports.ts web/src/contracts web/src/core-client web/src/editor/adapters web/src/styles web/src/main.ts web/e2e pkg/core pkg/mcp cmd docs/ontology.cue scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum` -> empty (`OK: zero protected/out-of-scope diffs`).

---

## 4. Diff Scope

- Added: `web/src/editor/domain/navigationPolicy.ts`
- Added: `web/src/editor/domain/agentBridgePolicy.ts`
- Added: `web/src/editor/domain/ghostDiffPolicy.ts`
- Added: `web/src/editor/domain/barReviewPolicy.ts`
- Added: `web/src/editor/domain/__tests__/navigationPolicy.test.ts`
- Added: `web/src/editor/domain/__tests__/agentBridgePolicy.test.ts`
- Added: `web/src/editor/domain/__tests__/ghostDiffPolicy.test.ts`
- Added: `web/src/editor/domain/__tests__/barReviewPolicy.test.ts`
- Modified: `web/src/editor/domain/actions.ts`
- Modified: `web/src/editor/domain/effects.ts`
- Modified: `web/src/editor/domain/overlayProjector.ts`
- Modified: `web/src/editor/domain/editorSession.ts`
- Modified: `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
- Modified: `web/src/editor/domain/__tests__/overlayProjector.test.ts`
- Modified: `web/src/editor/domain/__tests__/editorSession.test.ts`
- Modified: `web/src/editor/domain/__tests__/rehearsalPolicy.test.ts`
- Updated: `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/domains/editor-agent-domain/06-software.md`

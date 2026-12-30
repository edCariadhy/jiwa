# 05b. Implementation Task DAG — `editor-agent-domain` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `editor-agent-domain` (Wave 2 — starts after Wave 1 `agent-contracts` & `wasm-mcp-client` merge onto `main`; merges before Wave 3 `editor-agent-ui`)  
> **Specifications:** [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/editor/domain/{navigation,agentBridge,ghostDiff,barReview}Policy.ts`, `web/src/editor/domain/{actions,effects,editorSession,overlayProjector}.ts`, `web/src/editor/domain/__tests__/**`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/editor/domain/ports.ts` (Wave 1, locked at 15 `export interface` blocks), `web/src/contracts/**` (Wave 1), `web/src/core-client/**` (Wave 1), `web/src/editor/adapters/**` (Wave 3), `web/src/styles/**` (Wave 3), `web/src/main.ts` (Wave 3), `web/e2e/**` (Wave 4), `pkg/core/**`, `pkg/mcp/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`W2-01`** | Extract `NavigationPolicy` & Extend `actions.ts` / `effects.ts` Contracts | `[]` | `navigationPolicy.ts` (`-54` LOC from `editorSession.ts`), `"AgentModal"` `FocusScope`, `"ghost-accept"` origin, new snapshot/action/effect unions, `navigationPolicy.test.ts` + `keyIntentPolicy.test.ts` (`AC-2`) |
| **`W2-02`** | Pure `AgentBridgePolicy` (Prompt Packet, Linear Reply Parser, BYOK Allowlist & Rollback VO) | `["W2-01"]` | `agentBridgePolicy.ts` (`AgentPromptPacketBuilder`, `AgentReplyParser`, `IsValidByokEndpointSpec`, `CanOpenAgentBridgeSpec`, `FullScoreRollbackVO`, `AgentBridgePolicy`), `agentBridgePolicy.test.ts` (`AC-3..AC-6`) |
| **`W2-03`** | Pure `GhostDiffPolicy` & `OverlayProjector` Multi-System Ghost-Diff Projection | `["W2-01"]` | `ghostDiffPolicy.ts` (`BeatDiffKey`, exact rational `computeDiff`, `(staffId, pageIndex, systemIndex)` `projectToPage`, audition/commit reducer), `overlayProjector.ts`, `ghostDiffPolicy.test.ts` + `overlayProjector.test.ts` (`AC-7`, `AC-9`, `AC-11`) |
| **`W2-04`** | Pure `BarReviewPolicy` & Strict Offline Crop URI Sanitizer | `["W2-01"]` | `barReviewPolicy.ts` (`IsSafeCropImageUrlSpec`, `sanitizeCropImageUrl`, `sanitizeReviews`, reducer), `barReviewPolicy.test.ts` (`AC-10`) |
| **`W2-05`** | `EditorSession` Integration, 1-Step Full-Score Rollback & Universal Rehearse Airgap | `["W2-02", "W2-03", "W2-04"]` | Wire all 3 policies into `editorSession.ts` (`<= 475` LOC), `Escape` modal close, 1-step full-score Undo/Redo rollback, `TeardownGhostDiffAudio` ordering, Rehearse airgap, `editorSession.test.ts` + `rehearsalPolicy.test.ts` (`AC-2`, `AC-9`, `AC-11`) |
| **`W2-06`** | Wave 2 Domain Purity, LOC/ISP Ratchets, Ontology & Protected-Path Gate | `["W2-05"]` | Green `typecheck`, full `vitest --run`, `bizwf ontology check --json`, static secret scan, `<= 500` LOC / exact `15` interface checks, zero-diff protected-path audit (`AC-12`, `AC-13`, `AC-14`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Wave 1 Precondition Check:** Before starting `W2-01`, confirm Wave 1 (`agent-contracts`) types in `web/src/contracts/agent.ts` and `web/src/contracts/index.ts` are present on `main`. If Wave 1 has not landed yet, run `bizwf block --epic byo-agent-compose-ghost-diff-and-review-ports --artifact software --domain editor-agent-domain --reason "Waiting on Wave 1 agent-contracts merge to main"`.
2. **Raw-Text Domain Purity (`domainPurity.test.ts`):** Every `web/src/editor/domain/*.ts` file is scanned as raw text **including comments and string literals** for `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, and `class Rational`, plus a hard `<= 500` split-line ceiling. Never write those words even inside comments or prompt templates (use `"score JSON"`, `"score payload"`, `"host"`, `"engraver"`).
3. **Ontology Import Firewall (`docs/ontology.cue`):** Files under `web/src/editor/**` may import ONLY from `../../contracts` (and sibling `web/src/editor/domain/*` modules). Strictly `0` imports from `web/src/core-client/**` or `web/src/editor/adapters/**`.
4. **Frozen `ports.ts` & Zero Secret Prefixes:** Do not modify `web/src/editor/domain/ports.ts` (`15` `export interface` blocks locked by `valueObjects.test.ts`). Never include forbidden credential prefixes (`sk-`+`proj-`, `AIza`+`Sy`, `AK`+`IA`) or commercial cloud URLs anywhere in `web/src/**` (outside test assertions if constructed dynamically).
5. **Complexity Ceilings (`coding-ontology/v1`):** Keep every function `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and positional parameters `<= 4` using flat early-return guard clauses. Never design anemic `0`-method domain classes.

---

## 3. Detailed Task Specifications

### `W2-01` — Extract `NavigationPolicy` & Extend `actions.ts` / `effects.ts` Contracts
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/navigationPolicy.ts` *(new — pure `NavigationAction` & `NavigationPolicy.applyAction` extracted from `editorSession.ts`)*
  - `web/src/editor/domain/actions.ts` *(modify — add `"AgentModal"` to `FocusScope`, `"ghost-accept"` to `DispatchSucceeded.origin`, `FullScoreRollbackState`, 10 new `EditorSnapshot` fields, and 18 new `EditorAction` variants)*
  - `web/src/editor/domain/effects.ts` *(modify — add 7 new `EditorEffect` variants for agent prompt, validation, BYOK, audition sync, teardown, and ghost commits)*
  - `web/src/editor/domain/editorSession.ts` *(modify — delegate the 9 navigation cases to `NavigationPolicy.applyAction`, remove private `handleNavigation`, and initialize the 10 new snapshot fields in `EditorSessionFactory.createBooting`)*
  - `web/src/editor/domain/__tests__/navigationPolicy.test.ts` *(new — unit tests covering all 9 navigation actions including paused-playback stop on `MoveSelection`)*
  - `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts` *(modify — add `FIX-AC2-01..03` tests verifying `focusScope: "AgentModal"` blocks `a`–`g`, `Space`, `\`, `Cmd+Z`, `ArrowDown` and maps `Escape` to `CancelFocusScope`)*
- **Implementation Requirements:**
  - Create `web/src/editor/domain/navigationPolicy.ts` (`<= 120` LOC) migrating all 9 branches of `EditorSession.handleNavigation` (`PointerClickEvent`, `MoveSelection`, `MoveBoundary`, `StepStaff`, `ExtendSelection`, `SelectVerticalSlice`, `SelectVoicePhrase`, `PointerDragSelection`, `CycleVoiceSlot`) verbatim, preserving `RequiresStopBeforeEditSpec` behavior on `MoveSelection`.
  - In `web/src/editor/domain/actions.ts`:
    - Import Wave 1 agent DTOs (`AgentProposal`, `AgentValidationError`, `AgentValidationResult`, `BarReviewItem`, `BarReviewMap`, `ByokProviderConfig`, `GhostDiffModel`) from `../../contracts`.
    - Add `"AgentModal"` to `FocusScope` and `"ghost-accept"` to `DispatchSucceeded.origin`.
    - Export `FullScoreRollbackState` (`{ readonly beforeJson: string; readonly afterJson: string; readonly phase: "applied" | "undone" }`).
    - Add the 10 readonly snapshot fields (`agentModalOpen`, `agentInstruction`, `agentReplyDraft`, `agentPromptPreview`, `agentValidationError`, `agentBusy`, `ghostDiff`, `ghostFullScoreRollback`, `barReviews`, `activeBarReviewMeasureId`) and 18 `EditorAction` variants specified in `05a-trd-ii.md` §4.2.
  - In `web/src/editor/domain/effects.ts`, add `CopyAgentPrompt`, `ValidateAgentReply`, `ComposeWithByok`, `SyncGhostAuditionTrack`, `TeardownGhostDiffAudio`, `CommitGhostCommands`, and `CommitGhostFullScore`.
  - Initialize the 10 new fields in `EditorSessionFactory.createBooting` (`false`, `""`, `""`, `""`, `null`, `false`, `null`, `null`, `{}`, `null`) and confirm `editorSession.ts` drops to `<= 440` lines before `W2-05`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/navigationPolicy.test.ts src/editor/domain/__tests__/keyIntentPolicy.test.ts src/editor/domain/__tests__/editorSession.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **`done_when`:** Typecheck and all 5 test suites pass, `editorSession.ts` drops below `440` LOC with zero navigation regressions, and `"AgentModal"` blocks `100%` of canvas/transport/posture keys while routing `Escape` to `CancelFocusScope`.

---

### `W2-02` — Pure `AgentBridgePolicy` (Prompt Packet, Linear Reply Parser, BYOK Allowlist & Rollback VO)
- **`deps`:** `["W2-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/agentBridgePolicy.ts` *(new — `CanOpenAgentBridgeSpec`, `IsValidByokEndpointSpec`, `FullScoreRollbackVO`, `AgentPromptPacketBuilder`, `AgentReplyParser`, `AgentBridgePolicy`)*
  - `web/src/editor/domain/__tests__/agentBridgePolicy.test.ts` *(new — unit tests covering `FIX-AC3-01..03`, `FIX-AC4-01..02`, `FIX-AC4-05`, `FIX-AC5-01`, `FIX-AC5-03..04`, `FIX-AC6-02`)*
- **Implementation Requirements:**
  - Implement `CanOpenAgentBridgeSpec` (`BaseSpec`): true iff `posture === "arrange" && !readOnlyHashLock && score !== null`.
  - Implement `IsValidByokEndpointSpec` (`BaseSpec<string>`) and `AgentBridgePolicy.validateByokEndpointUrl(rawUrl)`: allow strictly `https:` or loopback `http:` (`localhost`, `127.0.0.1`, `[::1]`); reject empty, non-loopback `http:`, `file:`, `javascript:`, `data:`, and malformed URLs.
  - Implement `FullScoreRollbackVO` with behavioral methods `canUndo()`, `canRedo()`, `markUndone()`, `markApplied()`.
  - Implement `AgentPromptPacketBuilder.build(score, instruction, activeRulePack, diagnostics)`:
    - Produces byte-identical deterministic `AgentPromptPacket` containing user instruction, single-line compact `JSON.stringify(score)` v2.0 payload, active rule-pack name/id + diagnostics list, and strict JSON reply contract aligned with `llms.txt` / `ai.json`.
    - Computes UTF-8 `byteLength` via `new TextEncoder().encode(text).byteLength`.
    - Zero banned words (`document`, `window`, `verovio`, etc.) in code, comments, or template strings!
  - Implement `AgentReplyParser.parse(rawText)` using linear `indexOf("```")` scanning (zero backtracking regex):
    - Rejects empty/whitespace, unclosed fence, `>= 2` fenced blocks, UTF-8 byte length `> AGENT_MAX_MCP_BYTES` (`32 MiB`, measured via `TextEncoder` not UTF-16 `.length` — kills `FIX-AC4-05`), malformed JSON, `0` commands, `> 1024` commands (`AGENT_MAX_COMMANDS`), invalid command elements (missing string `type`), and unknown object shapes.
    - Accepts raw or single fenced JSON for bare `Command[]` (`1..1024`), `{ commands: Command[] }` (without `schemaVersion`), and v1.0/v2.0 full score objects (`schemaVersion: "1.0" | "2.0"`, array `measureMap` and `parts`).
  - Implement `AgentBridgePolicy.formatCopyableError(err)`, `initialSnapshotFields()`, `applyAction(action, snap)` (synchronous `agentPromptPreview` population on `CopyAgentPromptRequested`, fail-closed parse before `ValidateAgentReply`, draft preservation on `AgentValidationFailed`, `ByokComposeSucceeded` piped through identical fail-closed parse + `ValidateAgentReply`, modal close + `GhostDiffPolicy.computeDiff` on `AgentValidationSucceeded`), and `applyRehearseAirgap(snap)`.
  - Author `agentBridgePolicy.test.ts` proving:
    - Repeat `build()` calls are byte-identical and include all 4 sections (`FIX-AC3-01..03`),
    - Every row of `FIX-AC4-01` fails closed with `0` `ValidateAgentReply` effects and preserved `agentReplyDraft` (`FIX-AC4-02`),
    - Multi-byte emoji payload exceeding `32 MiB` UTF-8 bytes (while `< 32M` JS `.length`) rejects before WASM (`FIX-AC4-05`),
    - `1` and `1024` commands pass; `0` and `1025` commands fail (`FIX-AC5-03`),
    - `100_000` chars of unclosed backticks rejects in `< 50ms` (`FIX-AC5-04`),
    - Full `FIX-AC6-02` BYOK endpoint allowlist matrix passes.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/agentBridgePolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** Typecheck, `agentBridgePolicy.test.ts`, and `domainPurity.test.ts` pass, `agentBridgePolicy.ts <= 350` LOC, zero ReDoS on `100_000`-char backticks, and zero banned tokens or secret prefixes.

---

### `W2-03` — Pure `GhostDiffPolicy` & `OverlayProjector` Multi-System Ghost-Diff Projection
- **`deps`:** `["W2-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/ghostDiffPolicy.ts` *(new — `BeatDiffKey` VO, `EMPTY_GHOST_DIFF_PAGE_OVERLAY`, `GhostDiffPageOverlay` types, `GhostDiffPolicy.computeDiff`, `projectToPage`, `applyAction`)*
  - `web/src/editor/domain/overlayProjector.ts` *(modify — add `readonly ghostDiff: GhostDiffPageOverlay` to `PageOverlayModel`, populated via `GhostDiffPolicy.projectToPage` in Arrange posture and strictly `EMPTY_GHOST_DIFF_PAGE_OVERLAY` when `posture !== "arrange"` or `ghostDiff === null`)*
  - `web/src/editor/domain/__tests__/ghostDiffPolicy.test.ts` *(new — unit tests covering `FIX-AC7-01..03`, multi-system `StaffHitBox`, clef-aware ledger lines, appended `+N bars` stub, removed measure rects, audition toggle & teardown-first Accept/Cancel)*
  - `web/src/editor/domain/__tests__/overlayProjector.test.ts` *(modify — assert `page.ghostDiff` populates in Arrange and returns strictly empty arrays + `null` stub in Rehearse)*
- **Implementation Requirements:**
  - Implement `BeatDiffKey` VO using `Rational` from `../../contracts` (never duplicate `class Rational`, never float beats, never match by `eventId`). Handle grace notes via `(offset, graceOrdinal: 1..k)` vs. main events `(offset, graceOrdinal: 0)`.
  - Implement `GhostDiffPolicy.computeDiff(originalScore, proposedScore, proposal, proposedDiagnostics, hadPriorUndo)`:
    - Classifies `added`, `modified`, and `removed` pitched events (`note` / `chord`) ignoring fresh `eventId`s and producing `0` entries for unchanged rests (`FIX-AC7-01`).
    - Computes `GhostDiffSummary` (`addedCount`, `modifiedCount`, `removedCount`, `appendedMeasureCount`, `removedMeasureIds`, `addedPartNames`, `tempoChange`, `metadataChanged`) and `replacesUndoHistoryHint` (`proposal.kind === "full-score" && hadPriorUndo`).
  - Implement `GhostDiffPolicy.projectToPage(diff, originalScore, proposedScore, rendered, pageIndex)`:
    - Looks up `StaffHitBox` strictly by `(staffId, pageIndex, systemIndex)` matching `MeasureHitBox.systemIndex` so system 1 notes never collide with system 0 Y coordinates (`FIX-AC7-02`).
    - Computes clef-aware diatonic `cy` and `ledgerLines` for all 5 `ClefKind`s (`treble`, `treble-8vb`, `alto`, `tenor`, `bass`).
    - Reuses existing `anchorX` for matched original event or same-beat original event, falling back to exact rational beat interpolation inside `[contentStartX, contentEndX]`.
    - Emits `removedMeasures` rects for deleted bars and `appendedStub` (`"+N bars"`) after the final original measure on its page when `appendedMeasureCount > 0` (`FIX-AC7-03`).
  - Implement `GhostDiffPolicy.applyAction(action, snap)`:
    - `ToggleGhostAudition`: toggles `auditionTrack` `"original" <-> "proposed"` and emits `SyncGhostAuditionTrack` + `RenderOverlay`.
    - `CancelGhostDiff`: clears `ghostDiff: null` and emits `TeardownGhostDiffAudio` + `RenderOverlay` + `FocusCanvas`.
    - `AcceptGhostDiff`: emits `TeardownGhostDiffAudio` **strictly before** `CommitGhostCommands` (for `commands` proposals, clearing `ghostFullScoreRollback: null`) or `CommitGhostFullScore` (for `full-score` proposals, recording `ghostFullScoreRollback: { beforeJson, afterJson, phase: "applied" }`).
  - Update `web/src/editor/domain/overlayProjector.ts` to populate `ghostDiff` on every `PageOverlayModel` (strictly `EMPTY_GHOST_DIFF_PAGE_OVERLAY` when `!arrangeVisible || !snapshot.score || !snapshot.ghostDiff`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/ghostDiffPolicy.test.ts src/editor/domain/__tests__/overlayProjector.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** Typecheck and all 3 test suites pass, regenerated `eventId`s produce exact added/modified/removed counts with `0` rest noise, multi-system `systemIndex: 1` notes project onto system 1 Y coordinates, and Rehearse emits an empty `ghostDiff`.

---

### `W2-04` — Pure `BarReviewPolicy` & Strict Offline Crop URI Sanitizer
- **`deps`:** `["W2-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/barReviewPolicy.ts` *(new — `IsSafeCropImageUrlSpec`, `BarReviewPolicy.sanitizeCropImageUrl`, `sanitizeReviews`, `applyAction`)*
  - `web/src/editor/domain/__tests__/barReviewPolicy.test.ts` *(new — unit tests covering every row of `FIX-AC10-01..04`)*
- **Implementation Requirements:**
  - Implement `IsSafeCropImageUrlSpec` (`BaseSpec<string>`) and `BarReviewPolicy.sanitizeCropImageUrl(rawUrl)`:
    - Allow strictly `data:image/png`, `data:image/jpeg`, `data:image/webp`, `data:image/gif`, `data:image/svg+xml` (with `;` or `,` delimiter) and non-empty `blob:` URIs.
    - Reject `http:`, `https:`, `javascript:`, `data:text/html`, and malformed/empty strings by returning `undefined`.
  - Implement `BarReviewPolicy.sanitizeReviews(items, score)`:
    - Drops any item whose `measureId` does not exist in `score.measureMap` (`FIX-AC10-04`) or whose trimmed `message` is empty.
    - Normalizes `severity` (`"info" | "warning" | "error"`, default `"info"`), trims `message` and `sourceLabel`, strips unsafe `cropImageUrl`, preserves raw message text cleanly for `textContent` rendering (`FIX-AC10-03`), and groups deterministically by `measureId`.
  - Implement `BarReviewPolicy.applyAction(action, snap)` for `SetBarReviews`, `ClearBarReviews`, `SelectBarReviewMeasure` (Arrange-only & valid populated `measureId`), and `CloseBarReviewPopover`.
  - Author `barReviewPolicy.test.ts` covering all 10 `cropImageUrl` allowlist/denylist cases in `FIX-AC10-02`, unknown `measureId` filtering (`FIX-AC10-04`), XSS payload preservation as inert plain text, and Arrange-only popover selection.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/barReviewPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** Typecheck, `barReviewPolicy.test.ts`, and `domainPurity.test.ts` pass, `barReviewPolicy.ts <= 200` LOC, and all 4 unsafe URL schemes (`https:`, `http:`, `javascript:`, `data:text/html`) are stripped to `undefined`.

---

### `W2-05` — `EditorSession` Integration, 1-Step Full-Score Rollback & Universal Rehearse Airgap
- **`deps`:** `["W2-02", "W2-03", "W2-04"]`
- **`blast_radius`:**
  - `web/src/editor/domain/editorSession.ts` *(modify — delegate agent/ghost-diff/bar-review actions to policies, wire `CancelFocusScope` modal close, 1-step full-score Undo/Redo rollback, `TeardownGhostDiffAudio` on manual Undo/Redo/load/preset/Rehearse, `barReviews` re-sanitization on score load, and universal Rehearse airgap; keep strictly `<= 475` LOC)*
  - `web/src/editor/domain/__tests__/editorSession.test.ts` *(modify — add integration tests covering `FIX-AC2-01..02`, `FIX-AC9-01..03`, `FIX-AC11-01..03`)*
  - `web/src/editor/domain/__tests__/rehearsalPolicy.test.ts` *(modify — add explicit assertion that `reconcileAfterScoreLoad("ghost-accept", prevSnap, nextScore)` preserves rehearsal mix, stage positions, and loop bracket)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/editorSession.ts`:
    - Use `AgentBridgePolicy.initialSnapshotFields()` inside `EditorSessionFactory.createBooting`.
    - Delegate agent bridge actions (`OpenAgentBridge`..`AgentValidationFailed`) to `AgentBridgePolicy.applyAction`, ghost-diff actions (`ToggleGhostAudition`, `AcceptGhostDiff`, `CancelGhostDiff`) to `GhostDiffPolicy.applyAction`, and bar-review actions (`SetBarReviews`..`CloseBarReviewPopover`) to `BarReviewPolicy.applyAction`.
    - Update `CancelFocusScope`: when `next.focusScope === "AgentModal"`, also set `agentModalOpen: false`, `agentBusy: false` so `Escape` closes the modal cleanly (`FIX-AC2-02`).
    - Update `handleTogglePosture` (when switching `arrange -> rehearse`) and `handleBootSucceeded` (when `isHash` is true): apply `AgentBridgePolicy.applyRehearseAirgap` so `agentModalOpen: false`, `agentBusy: false`, `focusScope: "Canvas"`, `ghostDiff: null`, `activeBarReviewMeasureId: null`, and `{ type: "TeardownGhostDiffAudio" }` is emitted (`FIX-AC11-01..03`).
    - Update `Undo` / `Redo`:
      - If `next.ghostDiff !== null`, clear `ghostDiff: null` and prepend `{ type: "TeardownGhostDiffAudio" }` (`FIX-AC9-03`).
      - On `Undo` with `ghostFullScoreRollback` where `FullScoreRollbackVO.from(rb).canUndo()` is true: flip `phase` to `"undone"` and emit `{ type: "CommitGhostFullScore", scoreJson: rb.beforeJson }` (`FIX-AC9-02`). Otherwise clear `ghostFullScoreRollback: null` and emit `UndoCommand`.
      - On `Redo` with `ghostFullScoreRollback` where `FullScoreRollbackVO.from(rb).canRedo()` is true: flip `phase` to `"applied"` and emit `{ type: "CommitGhostFullScore", scoreJson: rb.afterJson }`. Otherwise emit `RedoCommand`.
    - Update `handleDispatchSucceeded`:
      - If `action.origin !== "ghost-accept" && action.origin !== "timbre"`: clear `ghostFullScoreRollback: null`, and if `next.ghostDiff !== null`, clear `ghostDiff: null` and push `{ type: "TeardownGhostDiffAudio" }`.
      - If `action.origin === "load" || action.origin === "preset"`: re-sanitize `barReviews` via `BarReviewPolicy.sanitizeReviews(Object.values(next.barReviews).flat(), action.score)` and reset `activeBarReviewMeasureId: null`.
    - Verify `wc -l web/src/editor/domain/editorSession.ts` stays `<= 475` lines (hard ceiling `<= 500`).
  - Add integration tests in `editorSession.test.ts` and `rehearsalPolicy.test.ts` verifying:
    - Command-array Accept emits `TeardownGhostDiffAudio` strictly before `CommitGhostCommands` (`FIX-AC9-01`),
    - Full-score Accept sets `replacesUndoHistoryHint` when prior undo exists, emits `TeardownGhostDiffAudio` before `CommitGhostFullScore`, preserves rehearsal state on `DispatchSucceeded("ghost-accept")`, and supports 1-step Undo -> Redo rollback (`FIX-AC9-02`),
    - Mid-modal and mid-ghost-diff `Arrange -> Rehearse` switch and `#s=` hash boot enforce strict airgap + `TeardownGhostDiffAudio` (`FIX-AC11-01..03`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/editorSession.test.ts src/editor/domain/__tests__/rehearsalPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **`done_when`:** Typecheck and all 4 test suites pass, `editorSession.ts <= 475` LOC (`<= 500` ratchet), `TeardownGhostDiffAudio` precedes every commit/airgap transition, and 1-step full-score Undo/Redo passes cleanly.

---

### `W2-06` — Wave 2 Domain Purity, LOC/ISP Ratchets, Ontology & Protected-Path Gate
- **`deps`:** `["W2-05"]`
- **`blast_radius`:**
  - Verification-only gate across `web/src/editor/domain/**` (zero production edits unless fixing a gate failure)
- **Implementation Requirements:**
  - Execute full TypeScript typecheck and full Vitest suite across `web/`.
  - Execute `bizwf ontology check --json` confirming `status: "ok"` and `0` diagnostics (proving `0` `web_core_client` imports inside `web/src/editor/**` and `0` duplicate `Rational`).
  - Execute line-count audit confirming every `web/src/editor/domain/*.ts` file is `<= 500` split lines and `editorSession.ts <= 475`.
  - Execute static secret-prefix check confirming `0` forbidden credential tokens in `web/src/**`.
  - Execute `git diff --name-only` audit confirming `0` edits to `web/src/editor/domain/ports.ts`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/src/main.ts`, `web/e2e/**`, `pkg/core/**`, `pkg/mcp/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  bizwf ontology check --json && \
  python3 -c '
import os, sys
bad = ("sk-" + "proj-", "AIza" + "Sy", "AK" + "IA")
for root, _, files in os.walk("web/src"):
    if "__tests__" in root: continue
    for f in files:
        if not f.endswith((".ts", ".tsx")): continue
        p = os.path.join(root, f)
        txt = open(p, encoding="utf-8").read()
        for tok in bad:
            if tok in txt:
                print(f"FORBIDDEN TOKEN {tok} in {p}"); sys.exit(1)
domain_dir = "web/src/editor/domain"
for f in sorted(os.listdir(domain_dir)):
    if not f.endswith(".ts"): continue
    n = len(open(os.path.join(domain_dir, f), encoding="utf-8").read().splitlines())
    limit = 475 if f == "editorSession.ts" else 500
    if n > limit:
        print(f"LOC LIMIT EXCEEDED: {f} ({n} > {limit})"); sys.exit(1)
print("OK: Wave 2 purity, LOC, and secret gates passed")
' && \
  test -z "$(git diff --name-only -- web/src/editor/domain/ports.ts web/src/contracts web/src/core-client web/src/editor/adapters web/src/styles web/src/main.ts web/e2e pkg/core pkg/mcp cmd docs/ontology.cue scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All commands exit `0` with `0` typecheck errors, `0` Vitest failures, `0` ontology diagnostics, `0` forbidden secret tokens, `editorSession.ts <= 475` LOC, exact `15` `export interface` blocks in `ports.ts`, and `0` out-of-scope or protected-path diffs.

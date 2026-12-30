# 05a. TRD II — Domain & Essential Complexity Design (`editor-agent-domain`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `editor-agent-domain` (Wave 2 — depends on Wave 1 `agent-contracts` and `wasm-mcp-client` merged on `main`; merges before Wave 3 `editor-agent-ui`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `02b-epic-prd.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `04a-trd-i-c4.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`editor-agent-domain`)  
> **State Diagram:** `state_diagram_needed: true` — paired [05a-editor-agent-domain-state.excalidraw](../../diagrams/05a-editor-agent-domain-state.excalidraw) + [05a-editor-agent-domain-state.excalidraw.svg](../../diagrams/05a-editor-agent-domain-state.excalidraw.svg)  
> **Ontology Law:** [docs/ontology.cue](../../../../ontology.cue) (read-only protected law — `web_editor` has `allowed_imports: ["web_contracts"]`; zero `web_core_client` imports, zero duplicate `Rational`) & `coding-ontology/v1` (`System` tier)  
> **Exclusive Write Scope:** `web/src/editor/domain/{navigation,agentBridge,ghostDiff,barReview}Policy.ts`, `web/src/editor/domain/{actions,effects,editorSession,overlayProjector}.ts`, `web/src/editor/domain/__tests__/**`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/ports.ts` (Wave 1, locked at 15 `export interface` blocks), `web/src/contracts/**` (Wave 1), `web/src/core-client/**` (Wave 1), `web/src/editor/adapters/**` (Wave 3), `web/src/styles/**` (Wave 3), `web/src/main.ts` (Wave 3), `web/e2e/**` (Wave 4), `pkg/core/**`, `pkg/mcp/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

`editor-agent-domain` owns the pure, deterministic browser-editor state machine that governs the Arrange-only BYO-Agent/BYOK modal, fail-closed proposal parsing, exact rational beat-keyed Ghost-Note Diff projection, single-step undoable commit semantics, sanitized Bar-Level Review overlays, and universal Rehearse posture airgap. To preserve the hard `500`-line purity ratchet on `editorSession.ts` (`481` lines today), this Wave 2 design first extracts `navigationPolicy.ts` (`-54` lines), then isolates all new pure business rules into three cohesive policy modules (`agentBridgePolicy.ts`, `ghostDiffPolicy.ts`, `barReviewPolicy.ts`) plus `OverlayProjector` ghost-diff projection with zero DOM, audio, network, or WASM globals. Every transition is pure ($\text{State}_t \times \text{Action} \rightarrow (\text{State}_{t+1}, \text{Effect}^*)$), guaranteeing zero live score corruption before explicit Accept and `0` visible agent, ghost-diff, or bar-review overlays in Rehearse posture.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **LOC Ratchet Headroom** | Extract `navigationPolicy.ts` (`-54` LOC); `editorSession.ts` lands at `~455–465` (`<= 500`) |
| **Pure Policy Modules** | `navigationPolicy.ts`, `agentBridgePolicy.ts`, `ghostDiffPolicy.ts`, `barReviewPolicy.ts` (each `< 350` LOC) |
| **Focus & Parsing Safety** | `FocusScope` adds `"AgentModal"`; linear `indexOf` fence scanner (zero ReDoS, `1..1024` cmds) |
| **Beat-Keyed Diffing** | Exact `Rational` beat key `(partId, staffId, measureId, voiceSlot, offset, graceOrdinal)` — never `eventId` |
| **Multi-System Geometry** | `StaffHitBox` matched strictly by `(staffId, pageIndex, systemIndex)`; clef-aware Y + ledger lines |
| **Undo & Airgap Rules** | `BatchCommand` native 1-step Undo; full-score `FullScoreRollbackVO` 1-step Undo/Redo; universal Rehearse wipe |

---

## Worked Example (Pure Reducer Trace Across All Three Sub-Machines)

Trace how pure Wave 2 domain policies process choir arranger Budi's session with zero DOM, clipboard, `fetch`, or WASM globals:

1. **Open modal & lock focus:** In Arrange posture with *Abide With Me* loaded, `EditorSession.applyAction({ type: "OpenAgentBridge" })` checks `CanOpenAgentBridgeSpec`, sets `agentModalOpen: true`, `focusScope: "AgentModal"`, closes any active popover or Timbre panel, and emits `FocusScopeElement("AgentModal")`. While `focusScope === "AgentModal"`, `KeyIntentPolicy.resolve` blocks `a`–`g`, `Space`, `\`, and `Cmd+Z` (`null`) and maps `Escape` to `CancelFocusScope`, which closes the modal and restores `"Canvas"`.
2. **Build deterministic prompt & catch invalid reply fail-closed:** `CopyAgentPromptRequested` calls `AgentPromptPacketBuilder.build(...)` synchronously, populating `agentPromptPreview` with the instruction, compact single-line `.jiwa.json` v2.0 payload, active rule-pack name and diagnostics, and strict JSON reply rules aligned with `llms.txt` and `ai.json`, then emits `CopyAgentPrompt`. Submitting malformed JSON (`{"commands":[`) via `SubmitAgentReply` fails inside `AgentReplyParser.parse` before emitting `ValidateAgentReply`, keeping `agentReplyDraft` verbatim, `0` live edits, and populating `agentValidationError` with copyable feedback.
3. **Compute beat-keyed ghost diff & project multi-system geometry:** Submitting a valid 2-command reply (`TransposeEvent` + `SetTempo(112)`) emits `ValidateAgentReply`. When `AgentValidationSucceeded` returns the stateless proposed score, `GhostDiffPolicy.computeDiff` compares Original and Proposed by exact `Rational` beat key (ignoring newly minted `eventId`s), finds `1 modified` pitched note and `tempoChange: { fromBpm: 96, toBpm: 112 }`, closes the modal, and stores `ghostDiff` with `auditionTrack: "original"`. `OverlayProjector.project` delegates to `GhostDiffPolicy.projectToPage`, resolving `(staffId, pageIndex, systemIndex)` for exact clef-aware notehead Y and ledger lines.
4. **Audition, commit atomically & enforce Rehearse airgap:** `ToggleGhostAudition` flips `auditionTrack` to `"proposed"` and emits `SyncGhostAuditionTrack("proposed")`. `AcceptGhostDiff` emits `TeardownGhostDiffAudio` strictly before `CommitGhostCommands` (a single `BatchCommand`), preserving native 1-step Undo. Separately, `SetBarReviews` sanitizes injected review items (filtering unknown `measureId`s and stripping `https:`/`javascript:`/`data:text/html` crop URIs while allowing `data:image/*` and `blob:`). Switching `SetPosture("rehearse")` clears `agentModalOpen`, `ghostDiff`, and `activeBarReviewMeasureId`, resets `focusScope` to `"Canvas"`, and emits `TeardownGhostDiffAudio` + `RenderOverlay`, causing `OverlayProjector` to emit an empty `GhostDiffPageOverlay`.

---

## 1. First-Principles Domain Invariants

Before naming any browser view, audio engine, or WASM adapter, `editor-agent-domain` is defined as pure deterministic state transitions ($\text{State}_t \times \text{Action} \rightarrow (\text{State}_{t+1}, \text{Effect}^*)$) and total pure functions over immutable contracts:

- **Session Reducer:** `EditorSnapshot_t × EditorAction → (EditorSnapshot_{t+1}, readonly EditorEffect[])`
- **Prompt Packet Builder:** `(ScoreDTO, instruction, RulePackSummary, readonly LintDiagnostic[]) → AgentPromptPacket`
- **Fail-Closed Reply Parser:** `rawText → { ok: true, proposal: AgentProposal } ∪ { ok: false, error: AgentValidationError }`
- **Beat-Keyed Diff Engine:** `(originalScore, proposedScore, proposal, diagnostics, hadPriorUndo) → GhostDiffModel`
- **Multi-System Overlay Projector:** `(GhostDiffModel, originalScore, proposedScore, RenderedScore, pageIndex) → GhostDiffPageOverlay`
- **Bar-Review Sanitizer:** `(readonly BarReviewItem[], ScoreDTO | null) → BarReviewMap`

### 1.1 Layer-3 Pure Reducer State Machine (`state_diagram_needed: true`)

![Layer-3 Pure Reducer State Machine — editor-agent-domain](../../diagrams/05a-editor-agent-domain-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-editor-agent-domain-state.excalidraw](../../diagrams/05a-editor-agent-domain-state.excalidraw)*

### 1.2 Irreducible Domain Truths

1. **Arrange-Only Access & Focus Isolation (`AC-1`, `AC-2`):**
   - `OpenAgentBridge` succeeds if and only if `CanOpenAgentBridgeSpec` holds: `posture === "arrange" && !rehearsal.readOnlyHashLock && score !== null`.
   - When `agentModalOpen === true`, `focusScope` MUST equal `"AgentModal"`, `activePopover` MUST equal `"none"`, and `timbrePanelOpen` MUST equal `false`.
   - Because `KeyIntentPolicy.resolve` gates all non-`"Canvas"` scopes at its top branch, `focusScope === "AgentModal"` guarantees `0` canvas edits, transport toggles, or posture switches on printable keys, `Space`, `\`, or `Cmd+Z`; `Escape` emits `CancelFocusScope`, which closes the modal (`agentModalOpen: false`, `agentBusy: false`) and restores `focusScope: "Canvas"`.
2. **Deterministic Prompt Packet & Synchronous Preview (`AC-3`):**
   - `AgentPromptPacketBuilder.build` is pure and byte-identical on repeat calls for identical inputs.
   - `CopyAgentPromptRequested` stores `agentPromptPreview = packet.text` in `EditorSnapshot` synchronously before emitting `CopyAgentPrompt`, ensuring clipboard-unavailable environments always have a populated readonly preview without throwing.
3. **Fail-Closed Parsing & Zero Pre-Commit Mutation (`AC-4`, `AC-5`):**
   - `AgentReplyParser.parse` runs strictly BEFORE emitting `ValidateAgentReply` and uses linear `indexOf` scanning (zero backtracking regex — completes `< 5ms` on `100_000`-char adversarial backtick input).
   - Valid shapes are strictly: bare `Command[]` (`1..1024`), `{ commands: Command[] }` (`1..1024` without `schemaVersion`), or a full score object (`schemaVersion: "1.0" | "2.0"` with `measureMap` and `parts` arrays). Empty input, unclosed fences, `>= 2` fenced blocks, `0` or `> 1024` commands, malformed JSON, and unknown shapes fail closed with `0` WASM invocations.
   - Any parse, protocol, domain, or bridge error preserves `agentReplyDraft` verbatim, leaves `agentModalOpen: true`, leaves `score` and `history` untouched, and populates `agentValidationError.copyableText`.
4. **BYOK Endpoint Scheme Allowlist (`AC-6`):**
   - `IsValidByokEndpointSpec` permits strictly `https:` URLs and loopback `http:` URLs (`localhost`, `127.0.0.1`, `[::1]`). Empty URLs, non-loopback `http:`, `file:`, `javascript:`, and `data:` fail closed inside the pure domain before emitting `ComposeWithByok`.
   - Zero secret prefixes or hardcoded commercial cloud URLs exist anywhere in `web/src/editor/domain/`.
5. **Exact Rational Beat-Keyed Diffing & Multi-System Geometry (`AC-7`):**
   - Events are matched exclusively by canonical `BeatDiffKey` `(partId, staffId, measureId, voiceSlot, Rational offset, graceOrdinal)` using `Rational` from `../../contracts` — NEVER by `eventId` (which core auto-rest normalization regenerates) and NEVER by floating-point beats.
   - Unchanged rests generate `0` ghost markers; added/modified/removed pitched events (notes and chords) generate exact typed `GhostDiffEventChange` entries.
   - `GhostDiffPolicy.projectToPage` resolves `StaffHitBox` strictly by `(staffId, pageIndex, systemIndex)` matching the measure's `MeasureHitBox.systemIndex`, preventing multi-system Y collisions.
6. **Teardown-Before-Commit & Honest Single-Step Undo (`AC-8`, `AC-9`):**
   - `AcceptGhostDiff`, `CancelGhostDiff`, Rehearse switch, score `load`/`preset`, and manual `Undo`/`Redo` while previewing MUST emit `TeardownGhostDiffAudio` strictly BEFORE any commit or score load effect.
   - Command-array proposals commit as a single `CommitGhostCommands` (`BatchCommand`), preserving all prior native undo history.
   - Full-score proposals record `FullScoreRollbackVO` (`{ beforeJson, afterJson, phase: "applied" }`) and commit via `CommitGhostFullScore` (`origin: "ghost-accept"`), which preserves rehearsal mix, stage, and loop settings via `RehearsalPolicy.reconcileAfterScoreLoad`. Immediate `Undo` restores `beforeJson` (`phase: "undone"`); immediate `Redo` restores `afterJson` (`phase: "applied"`); any subsequent non-rollback edit or score load clears the rollback slot. When `hadPriorUndo === true`, `ghostDiff.replacesUndoHistoryHint` is `true`.
7. **Strict Offline Bar-Review Sanitization (`AC-10`):**
   - `BarReviewPolicy.sanitizeReviews` drops any item referencing a `measureId` absent from `score.measureMap` and drops items with empty trimmed messages.
   - `IsSafeCropImageUrlSpec` permits strictly `data:image/png`, `data:image/jpeg`, `data:image/webp`, `data:image/gif`, `data:image/svg+xml`, and `blob:` URIs. `http:`, `https:`, `javascript:`, and `data:text/html` are stripped to `undefined`.
8. **Universal Rehearse Posture Airgap (`AC-11`):**
   - Entering Rehearse posture (`TogglePosture` -> `"rehearse"`, `SetPosture("rehearse")`, or `BootSucceeded` with `linkParams`) unconditionally forces `agentModalOpen: false`, `agentBusy: false`, `focusScope: "Canvas"`, `ghostDiff: null`, `activeBarReviewMeasureId: null`, and emits `TeardownGhostDiffAudio` + `RenderOverlay`.
   - `OverlayProjector.project` returns an empty `GhostDiffPageOverlay` whenever `posture !== "arrange"` or `ghostDiff === null`.
9. **Domain Purity, 500-LOC Ratchet & Zero-Core-Client Import Firewall (`AC-12`):**
   - Every file in `web/src/editor/domain/*.ts` stays `<= 500` split lines (`editorSession.ts <= 475`, target `~455–465`).
   - Zero occurrences of `domainPurity.test.ts` banned patterns (`window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, `class Rational`) may appear anywhere in `web/src/editor/domain/*.ts` — **including comments and prompt-template string literals**. Use neutral wording such as `"score JSON"`, `"score payload"`, `"host"`, and `"engraver"`.
   - Zero imports from `web/src/core-client/**` (`docs/ontology.cue` `web_editor.allowed_imports: ["web_contracts"]`).
   - `web/src/editor/domain/ports.ts` is strictly read-only in Wave 2 (locked at `15` `export interface` blocks + Wave 1 `export type` aliases `AgentBridgePort` and `BarReviewOverlayPort`).

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Domain File Layout & LOC Budget (`<= 500` LOC Ceiling)

| File | Current -> Target LOC | Pure Domain Responsibility |
| :--- | :---: | :--- |
| `web/src/editor/domain/navigationPolicy.ts` | new (`~95`) | Pure extraction of `EditorSession.handleNavigation` (9 navigation/selection/voice-cycle actions) |
| `web/src/editor/domain/agentBridgePolicy.ts` | new (`~270`) | `AgentPromptPacketBuilder`, `AgentReplyParser` (linear fence scanner), `IsValidByokEndpointSpec`, `CanOpenAgentBridgeSpec`, `FullScoreRollbackVO`, `AgentBridgePolicy` reducer + Rehearse airgap |
| `web/src/editor/domain/ghostDiffPolicy.ts` | new (`~295`) | `BeatDiffKey` VO, exact rational `computeDiff`, clef-aware multi-system `projectToPage`, `GhostDiffPolicy` audition/accept/cancel reducer |
| `web/src/editor/domain/barReviewPolicy.ts` | new (`~145`) | `IsSafeCropImageUrlSpec`, `BarReviewPolicy.sanitizeCropImageUrl`, `sanitizeReviews`, `applyAction` |
| `web/src/editor/domain/actions.ts` | `258 -> ~310` | Add `"AgentModal"` to `FocusScope`, `"ghost-accept"` to `DispatchSucceeded.origin`, `FullScoreRollbackState`, 10 snapshot fields, 17 agent/ghost/review actions |
| `web/src/editor/domain/effects.ts` | `56 -> ~72` | Add 7 declarative effects (`CopyAgentPrompt`, `ValidateAgentReply`, `ComposeWithByok`, `SyncGhostAuditionTrack`, `TeardownGhostDiffAudio`, `CommitGhostCommands`, `CommitGhostFullScore`) |
| `web/src/editor/domain/overlayProjector.ts` | `336 -> ~355` | Add `ghostDiff: GhostDiffPageOverlay` to `PageOverlayModel` via `GhostDiffPolicy.projectToPage` (empty outside Arrange) |
| `web/src/editor/domain/editorSession.ts` | `481 -> ~460` | Delegate navigation to `NavigationPolicy`, delegate agent/ghost/review actions to policies, wire 1-step full-score Undo/Redo, Rehearse airgap, and load/edit teardown |

Every function stays `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and positional parameters `<= 4` using flat early-return guard clauses (`coding-ontology/v1`).

### 2.2 Detailed Pure Algorithms & Edge-Case Contracts

#### A. `NavigationPolicy` (`web/src/editor/domain/navigationPolicy.ts`)

- Exports `NavigationAction` (`Extract<EditorAction, PointerClickEvent | MoveSelection | MoveBoundary | StepStaff | ExtendSelection | SelectVerticalSlice | SelectVoicePhrase | PointerDragSelection | CycleVoiceSlot>`) and `NavigationPolicy.applyAction(action, snap)`.
- Uses `RequiresStopBeforeEditSpec` inside `MoveSelection` to preserve the exact existing paused-transport stop behavior (`StopPlayback` + `{ transport: "Stopped", pausedSec: 0, activePlayheadFrame: null, loopRepCount: 1 }`).
- Zero behavioral drift against existing `editorSession.test.ts`.

#### B. `AgentBridgePolicy` (`web/src/editor/domain/agentBridgePolicy.ts`)

1. **`AgentPromptPacketBuilder.build(score, instruction, activeRulePack, diagnostics): AgentPromptPacket`:**
   - Single-line score serialization: `const compactScore = JSON.stringify(score);` (no indentation or line breaks).
   - Diagnostic summary: if `diagnostics.length === 0`, emit `"(none)"`; else one compact line per diagnostic (`- [${d.severity}] ${d.code} (${d.measureId}): ${d.message}`).
   - Strict reply contract section aligned with `web/public/llms.txt` and `web/public/ai.json`:
     - Explicitly states valid reply shapes: raw JSON or a single fenced JSON block containing either `1..1024` typed `Command` objects (`[...]` or `{"commands":[...]}`) or a full `.jiwa.json` v2.0 score object.
     - Explicitly states exact rational `{ "num": int, "den": int }` duration rules (`den > 0`), valid command `type` discriminators (e.g., `PutEvent`, `TransposeEvent`, `SetTempo`, `SetKeySignature`, `SetTimeSignature`, `AppendMeasure`, `DeleteEvent`), and that every reply is validated statelessly before preview.
     - **Purity hygiene:** Never use banned words (`document`, `window`, `verovio`, etc.) inside the template strings; use `"score payload"` / `"score JSON"`.
   - Byte length: `new TextEncoder().encode(text).byteLength`.
2. **`AgentReplyParser.parse(rawText)` (Linear Fence Scanner — Zero ReDoS):**
   - Step 1: Trim `rawText`. If `trimmed.length === 0`, return fail-closed error (`stage: "parse"`, `code: "ErrEmptyReply"`).
   - Step 2: Locate triple-backtick fences via linear `while ((pos = trimmed.indexOf("```", cursor)) !== -1)` collecting start indices (abort early once `positions.length > 2` -> `ErrMultipleFences`).
   - Step 3:
     - `positions.length === 0` -> `jsonCandidate = trimmed`.
     - `positions.length === 1` -> fail-closed `ErrUnclosedFence`.
     - `positions.length === 2` -> find first `\n` after `positions[0] + 3` (`nlIdx`). If `nlIdx === -1 || nlIdx >= positions[1]` -> fail-closed `ErrInvalidFence`. Extract `trimmed.slice(nlIdx + 1, positions[1]).trim()`.
   - Step 4: Guard UTF-8 byte length against `AGENT_MAX_MCP_BYTES` (`32 MiB`) via `new TextEncoder().encode(jsonCandidate).byteLength`; if exceeded, fail closed (`ErrPayloadTooLarge`).
   - Step 5: `JSON.parse(jsonCandidate)` inside `try/catch`; on throw -> fail-closed `ErrInvalidJson`.
   - Step 6: Classify parsed value:
     - Bare array `Array.isArray(val)` -> validate command array (`validateCommandList`).
     - Plain object with `Array.isArray(val.commands)` and `val.schemaVersion === undefined` -> validate command array (`validateCommandList`).
     - Plain object with `(val.schemaVersion === "1.0" || val.schemaVersion === "2.0") && Array.isArray(val.measureMap) && Array.isArray(val.parts)` -> `{ ok: true, proposal: { kind: "full-score", scoreJson: JSON.stringify(val), score: val as ScoreDTO } }`.
     - Otherwise -> fail-closed `ErrUnsupportedProposalShape`.
   - `validateCommandList(list)`:
     - `list.length === 0` -> `ErrEmptyCommands` (`min 1`).
     - `list.length > AGENT_MAX_COMMANDS` (`1024`) -> `ErrTooManyCommands` (`max 1024`).
     - Every element must be a non-null non-array object with `typeof item.type === "string" && item.type.trim().length > 0` -> else `ErrInvalidCommandEntry`.
3. **`IsValidByokEndpointSpec` & `AgentBridgePolicy.validateByokEndpointUrl(rawUrl)`:**
   - Trim `rawUrl`. Reject empty string.
   - Parse with `new URL(trimmed)`.
   - Allow if `parsed.protocol === "https:"`.
   - Allow if `parsed.protocol === "http:"` and `(parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]")`.
   - Reject everything else (`http:` non-loopback, `file:`, `javascript:`, `data:`, invalid URL) returning a structured `AgentValidationError` (`stage: "parse"`, `code: "ErrInvalidByokEndpoint"`).
4. **`FullScoreRollbackVO`:**
   - Encapsulates `{ readonly beforeJson: string; readonly afterJson: string; readonly phase: "applied" | "undone" }`.
   - Methods: `canUndo(): boolean` (`phase === "applied"`), `canRedo(): boolean` (`phase === "undone"`), `markUndone(): FullScoreRollbackState`, `markApplied(): FullScoreRollbackState`.
5. **`AgentBridgePolicy.applyRehearseAirgap(snap)`:**
   - Returns `{ state, effects }` setting `agentModalOpen: false`, `agentBusy: false`, `focusScope: "Canvas"`, `ghostDiff: null`, `activeBarReviewMeasureId: null`, and emitting `{ type: "TeardownGhostDiffAudio" }` (plus `{ type: "RenderOverlay" }` handled by caller).

#### C. `GhostDiffPolicy` (`web/src/editor/domain/ghostDiffPolicy.ts`)

1. **`BeatDiffKey` Value Object:**
   - Walks every `part -> staff -> measure -> voice (voiceSlot 0..3) -> events`.
   - Maintains exact rational beat cursor `offset = Rational.ZERO` and a `graceRun = 0` counter per voice.
   - For each event:
     - If `ev.kind !== "rest" && ev.grace !== undefined`: increment `graceRun` (`1, 2, ...`); key uses `(partId, staffId, measureId, voiceSlot, offset, graceOrdinal: graceRun)`; do **not** advance `offset`.
     - Else: reset `graceRun = 0`; key uses `(partId, staffId, measureId, voiceSlot, offset, graceOrdinal: 0)`; advance `offset = offset.add(Rational.fromFraction(ev.duration))`.
   - Only pitched events (`ev.kind === "note" || ev.kind === "chord"`) are indexed into the diff map; rests advance `offset` accurately without producing noise entries.
2. **Event Diff Classification (`computeDiff`):**
   - For every key in `proposedMap`:
     - Absent from `originalMap` -> `status: "added"`, `proposedEventId: p.event.eventId`, `pitches: extractPitches(p.event)`.
     - Present in `originalMap` and `!isPitchedEventEquivalent(orig, prop)` (comparing sorted `(step, alter, octave)` pitch arrays, exact `Rational` duration equality, and `grace?.kind`) -> `status: "modified"`, `originalEventId`, `proposedEventId`, `pitches: extractPitches(prop.event)`.
     - Equivalent -> unchanged (omitted).
   - For every key in `originalMap` absent from `proposedMap`:
     - `status: "removed"`, `originalEventId`, `pitches: extractPitches(orig.event)`.
   - Structural deltas (`GhostDiffSummary`):
     - `appendedMeasureCount`: count of `proposedScore.measureMap` items whose `measureId` is not in `originalScore.measureMap`.
     - `removedMeasureIds`: `originalScore.measureMap` IDs absent from `proposedScore.measureMap`.
     - `addedPartNames`: `proposedScore.parts` names whose `partId` is absent from `originalScore.parts`.
     - `tempoChange`: compare `getActiveTempo(originalScore).bpm` vs. `getActiveTempo(proposedScore).bpm`.
     - `metadataChanged`: `title` or `composer` mismatch.
     - `replacesUndoHistoryHint`: `proposal.kind === "full-score" && hadPriorUndo`.
3. **Clef-Aware Multi-System Geometry Projection (`projectToPage`):**
   - Empty short-circuit: returns `EMPTY_GHOST_DIFF_PAGE_OVERLAY` when `diff === null`.
   - Builds lookup maps: `clefByStaffId` (from `proposedScore`, falling back to `originalScore`), `measureIndexById` (from `originalScore.measureMap`), and `offsetAnchorXBySlot` (from `originalScore` + `rendered.events` on `pageIndex`).
   - For each `GhostDiffEventChange`:
     - Look up `mHit = rendered.measures.get(change.measureId)`. Skip if missing or `mHit.pageIndex !== pageIndex`.
     - Look up `staffHit = rendered.staves.find((s) => s.staffId === change.staffId && s.pageIndex === pageIndex && s.systemIndex === mHit.systemIndex)`. Skip if missing.
     - Resolve `x`:
       1. `change.originalEventId` hit on `pageIndex` -> `evHit.anchorX`.
       2. Same `(staffId, measureId, voiceSlot, offset)` anchor in `offsetAnchorXBySlot` -> that `anchorX`.
       3. Fallback linear interpolation within `[mHit.contentStartX, mHit.contentEndX]` using exact rational beat fraction `(offset / measureCapacity)` clamped to `[0.06, 0.94]`, with slight `-8 * graceOrdinal` shift for grace notes.
     - Resolve `cy` and `ledgerLines` for each pitch in `change.pitches`:
       - Diatonic step `d = pitch.octave * 7 + DIATONIC_STEP[pitch.step]` (`C:0, D:1, E:2, F:3, G:4, A:5, B:6`).
       - Clef bottom-line diatonic index (`treble: 30 [E4]`, `treble-8vb: 23 [E3]`, `alto: 24 [F3]`, `tenor: 22 [D3]`, `bass: 16 [G2]`).
       - `halfSpace = (staffHit.staffBottom - staffHit.staffTop) / 8`.
       - `cy = staffHit.staffBottom - (d - bottomLine) * halfSpace`.
       - Ledger lines emitted at every even step `step <= bottomLine - 2` (down to `d`) or `step >= bottomLine + 10` (up to `d`) spanning `[x - 9, x + 9]`.
   - Removed measures: for each `mId` in `diff.summary.removedMeasureIds` present on `pageIndex`, emit `{ measureId: mId, x: mHit.bbox.x, y: mHit.staffTop, width: mHit.bbox.width, height: Math.max(24, mHit.staffBottom - mHit.staffTop) }`.
   - Appended measures stub: if `diff.summary.appendedMeasureCount > 0`, find `lastHit` of the final measure of `originalScore.measureMap`; if `lastHit?.pageIndex === pageIndex`, emit `{ x: lastHit.contentEndX + 10, y: lastHit.staffTop, width: 52, height: Math.max(24, lastHit.staffBottom - lastHit.staffTop), count, label: count === 1 ? "+1 bar" : "+N bars" }`.

#### D. `BarReviewPolicy` (`web/src/editor/domain/barReviewPolicy.ts`)

1. **`IsSafeCropImageUrlSpec` / `BarReviewPolicy.sanitizeCropImageUrl(rawUrl)`:**
   - Guard: `if (typeof rawUrl !== "string") return undefined;`
   - `const trimmed = rawUrl.trim(); if (trimmed.length === 0) return undefined;`
   - Lowercase prefix check against exact allowlist:
     - `data:image/png;`, `data:image/png,`
     - `data:image/jpeg;`, `data:image/jpeg,`
     - `data:image/webp;`, `data:image/webp,`
     - `data:image/gif;`, `data:image/gif,`
     - `data:image/svg+xml;`, `data:image/svg+xml,`
     - `blob:` (must have `trimmed.length > 5`)
   - Returns `trimmed` if matched, else `undefined` (rejects `http:`, `https:`, `javascript:`, `data:text/html`, `data:image/png` without delimiter, etc.).
2. **`BarReviewPolicy.sanitizeReviews(items, score): BarReviewMap`:**
   - Builds `validIds = new Set((score?.measureMap ?? []).map((m) => m.measureId))`.
   - Drops items whose `measureId` is not in `validIds` or whose `message.trim()` is empty.
   - Normalizes `severity` to `"info" | "warning" | "error"` (default `"info"`).
   - Strips unsafe `cropImageUrl` via `sanitizeCropImageUrl`.
   - Groups items by `measureId` preserving arrival order and freezes each array and the outer map.

---

## 3. Accidental Complexity (Adapters / Infrastructure — Strictly Outside Wave 2)

`editor-agent-domain` has **zero** accidental complexity. All I/O, browser globals, rendering, and network/WASM calls remain isolated in sibling waves:

| Concern | Owning Wave & Module | Boundary Contract |
| :--- | :--- | :--- |
| **Stateless WASM MCP Calls (`__jiwaMcp`)** | Wave 1 `wasm-mcp-client` (`web/src/core-client/wasmMcpClient.ts`) | Never imported by `web/src/editor/**`; wired in `web/src/main.ts` |
| **MCP + BYOK Bridge Adapter & `fetch`** | Wave 3 `editor-agent-ui` (`BrowserAgentBridgeAdapter`, `ByokComposeAdapter`) | Implements Wave 1 `AgentBridgePort` (`export type` in `ports.ts`) |
| **Extension Hook & Review Store** | Wave 3 `editor-agent-ui` (`BrowserBarReviewStore`, `main.ts`) | Implements Wave 1 `BarReviewOverlayPort`; exposes frozen global hook |
| **Header Group 5, Palette & Modal DOM** | Wave 3 `editor-agent-ui` (`ChromeHeaderView`, `CommandPaletteView`, `AgentBridgeModalView`) | Dispatches Wave 2 `EditorAction`s; renders Wave 2 `EditorSnapshot` |
| **Ghost SVG & HTML Audition / Badges** | Wave 3 `editor-agent-ui` (`SvgOverlayRenderer`, `SheetViewport`, `GhostDiffBarView`, `BarReviewOverlayView`) | Renders Wave 2 `GhostDiffPageOverlay` & `BarReviewMap` |
| **A/B Audio Hot-Swap & Teardown** | Wave 3 `editor-agent-ui` (`EditorShell`) | Executes Wave 2 `SyncGhostAuditionTrack`, `TeardownGhostDiffAudio`, `CommitGhost*` |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Ports (ISP `<= 4` Methods, DIP — Frozen in Wave 1 `ports.ts`)

`editor-agent-domain` **consumes** the provider-agnostic DTOs from `web/src/contracts/agent.ts` and respects the frozen `ports.ts` contracts without modifying `ports.ts`:

| Port (`export type` in `ports.ts`) | Method Count | ISP Compliance |
| :--- | :---: | :--- |
| `AgentBridgePort` (`validateReply`, `compileProposedPlayback`, `composeWithByok?`) | `3 <= 4` | Declared `export type` — preserves exact `15` `export interface` blocks |
| `BarReviewOverlayPort` (`getReviews`, `setReviews`, `clear`, `subscribe`) | `4 <= 4` | Declared `export type` — preserves exact `15` `export interface` blocks |

### 4.2 Wave 2 Domain Type Extensions (`actions.ts`, `effects.ts`, `overlayProjector.ts`)

#### A. Snapshot & Focus Extensions (`web/src/editor/domain/actions.ts`)

```ts
export type FocusScope =
  | "Canvas"
  | "MiniDslStrip"
  | "InlineTokenEditor"
  | "CommandPalette"
  | "AgentModal";

export interface FullScoreRollbackState {
  readonly beforeJson: string;
  readonly afterJson: string;
  readonly phase: "applied" | "undone";
}

// Added readonly fields on EditorSnapshot:
//   agentModalOpen: boolean;
//   agentInstruction: string;
//   agentReplyDraft: string;
//   agentPromptPreview: string;
//   agentValidationError: AgentValidationError | null;
//   agentBusy: boolean;
//   ghostDiff: GhostDiffModel | null;
//   ghostFullScoreRollback: FullScoreRollbackState | null;
//   barReviews: BarReviewMap;
//   activeBarReviewMeasureId: string | null;
```

#### B. New `EditorAction` Discriminants (`web/src/editor/domain/actions.ts`)

```ts
  | { readonly type: "OpenAgentBridge" }
  | { readonly type: "CloseAgentBridge" }
  | { readonly type: "UpdateAgentInstruction"; readonly instruction: string }
  | { readonly type: "UpdateAgentReplyDraft"; readonly draft: string }
  | { readonly type: "CopyAgentPromptRequested" }
  | { readonly type: "SubmitAgentReply"; readonly rawText?: string }
  | { readonly type: "RequestByokCompose"; readonly config: ByokProviderConfig }
  | { readonly type: "ByokComposeSucceeded"; readonly replyText: string }
  | { readonly type: "ByokComposeFailed"; readonly error: AgentValidationError }
  | { readonly type: "AgentValidationSucceeded"; readonly result: Extract<AgentValidationResult, { readonly ok: true }> }
  | { readonly type: "AgentValidationFailed"; readonly error: AgentValidationError }
  | { readonly type: "ToggleGhostAudition" }
  | { readonly type: "AcceptGhostDiff" }
  | { readonly type: "CancelGhostDiff" }
  | { readonly type: "SetBarReviews"; readonly items: readonly BarReviewItem[] }
  | { readonly type: "ClearBarReviews" }
  | { readonly type: "SelectBarReviewMeasure"; readonly measureId: string }
  | { readonly type: "CloseBarReviewPopover" }
```

And extend `DispatchSucceeded.origin` union with `"ghost-accept"`.

#### C. New `EditorEffect` Discriminants (`web/src/editor/domain/effects.ts`)

```ts
  | { readonly type: "CopyAgentPrompt"; readonly packet: AgentPromptPacket }
  | {
      readonly type: "ValidateAgentReply";
      readonly proposal: AgentProposal;
      readonly currentScore: ScoreDTO;
      readonly activeRulePack: RulePackSummary;
      readonly customRulePackJson?: string;
    }
  | { readonly type: "ComposeWithByok"; readonly promptText: string; readonly config: ByokProviderConfig }
  | { readonly type: "SyncGhostAuditionTrack"; readonly track: AuditionTrack }
  | { readonly type: "TeardownGhostDiffAudio" }
  | { readonly type: "CommitGhostCommands"; readonly commands: readonly Command[]; readonly label?: string }
  | { readonly type: "CommitGhostFullScore"; readonly scoreJson: string }
```

#### D. Ghost-Diff Page Overlay Schema (`web/src/editor/domain/ghostDiffPolicy.ts` & `overlayProjector.ts`)

```ts
export interface GhostDiffLedgerLine {
  readonly x1: number;
  readonly x2: number;
  readonly y: number;
}

export interface GhostDiffNoteMarker {
  readonly key: string;
  readonly status: GhostDiffStatus;
  readonly measureId: string;
  readonly staffId: string;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly ledgerLines: readonly GhostDiffLedgerLine[];
}

export interface GhostDiffRemovedMeasure {
  readonly measureId: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface GhostDiffMeasureStub {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly count: number;
  readonly label: string;
}

export interface GhostDiffPageOverlay {
  readonly markers: readonly GhostDiffNoteMarker[];
  readonly removedMeasures: readonly GhostDiffRemovedMeasure[];
  readonly appendedStub: GhostDiffMeasureStub | null;
}

// Extended PageOverlayModel field:
//   readonly ghostDiff: GhostDiffPageOverlay;
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Dimension | Pure Domain Enforcement in `editor-agent-domain` |
| :--- | :--- |
| **III. Config & Secrets** | Zero embedded endpoints, models, or credentials; `IsValidByokEndpointSpec` rejects unsafe schemes at runtime; `AgentPromptPacketBuilder` never includes API keys |
| **VI. Stateless Processes** | `AgentPromptPacketBuilder`, `AgentReplyParser`, `GhostDiffPolicy.computeDiff`, `GhostDiffPolicy.projectToPage`, and `BarReviewPolicy.sanitizeReviews` are 100% stateless pure functions with zero shared mutable singletons |
| **IX. Disposability & Teardown** | Every exit path from Ghost-Diff (Accept, Cancel, Rehearse switch, score load, manual edit/undo) emits `TeardownGhostDiffAudio` cleanly so adapters never leak audio or stale overlays |
| **XI. Deterministic Agent Loop** | Byte-identical prompt packets, linear fail-closed JSON extraction, structured copyable errors (`stage`, `code`, `message`, `copyableText`), and beat-keyed diff verification before live commit |
| **XII. Offline-First Hygiene** | `IsSafeCropImageUrlSpec` guarantees bar-review crops can never trigger external HTTP(S) fetches; zero network or browser globals exist inside the domain layer |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type carries cohesive behavior — zero anemic `0`-method structs:

- **Aggregate Root (`EditorSession`):** Owns the single transactional boundary over `EditorSnapshot`, enforcing posture guards, modal/popover mutual exclusion, Rehearse airgap teardown, 1-step full-score Undo/Redo rollback arbitration, and effect ordering (`TeardownGhostDiffAudio` before `CommitGhost*`).
- **Immutable Value Objects (`BeatDiffKey`, `FullScoreRollbackVO`, `AgentPromptPacketBuilder`):**
  - `BeatDiffKey` encapsulates exact rational beat identity (`Rational` from `../../contracts`), canonical string serialization (`toKey()`), and structural pitch/duration equivalence checking — making `eventId`-based diff bugs unrepresentable.
  - `FullScoreRollbackVO` encapsulates full-score rollback transitions (`canUndo()`, `canRedo()`, `markUndone()`, `markApplied()`), preventing illegal Undo/Redo phase flips.
- **Specification Pattern (`CanOpenAgentBridgeSpec`, `IsValidByokEndpointSpec`, `IsSafeCropImageUrlSpec`, `IsArrangeOnlyOverlayVisibleSpec`):** Extends existing `BaseSpec<T>` in `specifications.ts` so posture entry, BYOK endpoint scheme checks, crop URI allowlisting, and Arrange-only overlay visibility are composable, reusable, and independently unit-testable.
- **Policy / Strategy Pattern (`NavigationPolicy`, `AgentBridgePolicy`, `GhostDiffPolicy`, `BarReviewPolicy`):** Isolates distinct change actors into cohesive pure policies under `350` LOC each, keeping `editorSession.ts` well below the `500`-line ratchet while eliminating sprawling switch trees.
- **Anti-Corruption Layer / Parser (`AgentReplyParser`):** Parse-don't-validate boundary turning untrusted raw or fenced LLM text into strongly typed discriminated `AgentProposal` unions (`commands` vs. `full-score`) or structured copyable `AgentValidationError`s with guaranteed linear $O(n)$ scan time.
- **Command & Declarative Effect Pattern (`EditorAction` / `EditorEffect`):** Separates pure intent/state transitions from adapter execution (`ValidateAgentReply`, `SyncGhostAuditionTrack`, `TeardownGhostDiffAudio`, `CommitGhostCommands`, `CommitGhostFullScore`), guaranteeing `100%` deterministic offline unit tests without browser or WASM mocks.

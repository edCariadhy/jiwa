# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `02b-epic-prd.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: true` (sidecar `03a-wireframe` omitted), `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [agent-contracts, wasm-mcp-client, editor-agent-domain, editor-agent-ui, agent-e2e-verify]`  
> **Execution Waves:** `domain_waves: [agent-contracts:1, wasm-mcp-client:1, editor-agent-domain:2, editor-agent-ui:3, agent-e2e-verify:4]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Arrangers in the Jiwa browser editor cannot yet collaborate safely with an external assistant, preview proposed edits with before-and-after audio, or view bar-level scan feedback without vendor lock-in. This architecture splits the work into five bounded web domains across four waves, routing every proposal through the stateless browser tool bridge before touching live editor state. Keeping checks fail-closed, offline by default, and strictly hidden in Rehearse posture protects core purity and completes the goal oracle.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Domains and Waves** | 4 waves: contracts and client (1), pure domain (2), UI shell (3), offline E2E (4) |
| **Ontology Boundary** | Zero edits to `docs/ontology.cue`; editor never imports core-client |
| **ISP and Size Ratchets** | Exact 15 `export interface` blocks in ports; domain files stay at most 500 lines |
| **Validation Isolation** | Stateless `__jiwaMcp` validates replies and compiles proposed audio safely |
| **Preview and Undo** | Translucent ghost SVG plus HTML A/B bar; single-step Undo on commit |
| **Goal Oracle Target** | Advance oracle from `5/7` (`71.43%`) to `7/7` (`100.0%`) with zero core edits |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir arranger Budi collaborating with an external assistant and reviewing scan findings on *Abide With Me*:

1. **Open the Arrange-only bridge:** Budi loads the 8-bar demo in Arrange posture and clicks the Agent trigger inside header Group 5. The editor locks focus to `"AgentModal"`, blocking every canvas shortcut while keeping the header at `36px` and `6` control groups.
2. **Export a self-contained prompt:** Budi types his musical request and clicks Copy Prompt. Pure domain logic builds a compact packet with his instruction, single-line score snapshot, active choral diagnostics, and JSON reply rules, with an automatic readonly fallback if clipboard access is blocked.
3. **Fail closed on an invalid reply:** Budi pastes malformed JSON and clicks Apply. The stateless WebAssembly client rejects it inside `__jiwaMcp` without touching `__jiwaCore`, keeps his pasted draft intact, and displays a copyable error alert.
4. **Preview ghost notes and audition A/B audio:** Budi pastes a valid two-command reply. The pure diff engine projects translucent ghost markers onto existing staff hit-boxes, and the floating bar toggles Original (`96 BPM`) versus Proposed (`112 BPM`) audio before committing atomically as one undoable `BatchCommand`.
5. **Inspect bar reviews and airgap in Rehearse:** An external review tool pushes bar findings with an offline crop image onto the read-only review port, showing clickable bar badges in Arrange posture. Switching to Rehearse immediately stops Proposed audio, restores Original playback, and removes every agent, ghost-diff, and review node from the screen.

### Non-Negotiable Architectural Invariants

- **Strict ontology import firewall (`docs/ontology.cue`):** `web_editor` allows imports only from `web_contracts`. No file under `web/src/editor/**` may import from `web/src/core-client/**`; `web/src/main.ts` is the sole composition root wiring `WasmMcpClient` into `EditorShell`.
- **ISP 15-interface and 500-line purity ratchets:** `web/src/editor/domain/ports.ts` must keep strictly `15` `export interface` blocks (`<= 4` methods each), declaring new ports as `export type` aliases. Every file in `web/src/editor/domain/*.ts` must stay `<= 500` split lines and contain zero forbidden browser or DOM tokens, even inside comments or prompt templates.
- **Stateless preview before live mutation:** Every Paste & Apply and optional BYOK reply validates through `WasmMcpClient` (`__jiwaMcp`) first. Live score state (`__jiwaCore`) mutates only after explicit Accept.
- **Offline-first and zero-secret posture:** Booting, editing, copying prompts, validating replies, previewing diffs, auditioning audio, rendering bar crops, and running Playwright tests emit `0` external network requests. Zero hardcoded credential prefixes or cloud URLs may appear anywhere in `web/src/**`.
- **Charter path guardrails:** Restrict all edits strictly to `web/src/**`, `web/e2e/**`, and `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/**`. Never modify `pkg/core/**`, `pkg/mcp/**`, `cmd/**`, `docs/ontology.cue`, or verification scripts.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 3 of `agent-mcp-byo-and-review-ports`, the client-heavy Jiwa browser editor connects arrangers, optional external assistants, and provider-agnostic review tools over local WebAssembly runtimes with zero backend proxy.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choir Arranger (Budi)** | Arrange User | Copies prompt packets, pastes or triggers BYOK, auditions diffs, accepts or undoes |
| **Choir Singer (Sari)** | Rehearse User | Rehearses calmly with strict `0`-node airgap and Original audio lock |
| **External AI or Review Tool** | Optional Consumer | Copy/paste LLM, opt-in user BYOK endpoint, or read-only bar-review hook |
| **Stateless Browser MCP** | Frozen WASM Bridge | Validates replies, lints custom packs, and compiles Proposed audio offline |
| **Score Core, Verovio, Audio** | Frozen Local Runtimes | Commits accepted edits, supplies hit-boxes, and swaps playback plans |
| **Offline E2E & Oracle** | Verification Harness | Certifies Checks 6 and 7 offline and `7/7` goal oracle completion |

---

## 3. C4 Level 2 — Containers & 4-Wave Bounded Domains

This epic executes across **five bounded domains in four ordered waves** (`domains: [agent-contracts, wasm-mcp-client, editor-agent-domain, editor-agent-ui, agent-e2e-verify]`, `domain_waves: [agent-contracts:1, wasm-mcp-client:1, editor-agent-domain:2, editor-agent-ui:3, agent-e2e-verify:4]`). Wave 1 runs two zero-overlap domains in parallel before sequential fan-in across pure domain logic, UI adapters, and offline E2E certification.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Bounded Domain Ownership Matrix (4-Wave Execution Plan)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`agent-contracts` (Wave 1)** | `web/src/contracts/agent.ts`, `web/src/contracts/index.ts`, `web/src/editor/domain/ports.ts` | Existing `web/src/contracts/*.ts`, `valueObjects.test.ts` | `core-client/**`, other `editor/**`, `pkg/**`, `docs/ontology.cue` |
| **`wasm-mcp-client` (Wave 1)** | `web/src/core-client/mcpTypes.ts`, `wasmMcpClient.ts`, `index.ts`, `__tests__/wasmMcpClient.test.ts` | Existing `ScoreDTO`, `Command`, `LintDiagnostic`, `PlaybackPlan`, `DomainError` in `contracts` | `contracts/**`, `editor/**`, `pkg/**`, `cmd/**` |
| **`editor-agent-domain` (Wave 2)** | `web/src/editor/domain/{navigation,agentBridge,ghostDiff,barReview}Policy.ts`, `actions.ts`, `effects.ts`, `editorSession.ts`, `overlayProjector.ts`, domain tests | Wave 1 `contracts/agent.ts` and `ports.ts` on `main` | `ports.ts`, `core-client/**`, `adapters/**`, `pkg/**` |
| **`editor-agent-ui` (Wave 3)** | `web/src/editor/adapters/*`, `web/src/styles/editor.css`, `web/src/main.ts`, `editor/__tests__/*` | Waves 1–2 on `main`, `playback/**`, `engraver/**` | `domain/**`, `contracts/**`, `core-client/**`, `pkg/**` |
| **`agent-e2e-verify` (Wave 4)** | `web/e2e/agent-byo-and-review.spec.ts` | Waves 1–3 on `main`, `web/e2e/helpers/offlineHarness.ts` | `web/src/**`, `pkg/**`, `scripts/goal-*.sh` |

### Rationale for Wave Ordering & Wave 1 Parallelism

1. **Zero-conflict Wave 1 parallelism:** `wasm-mcp-client` imports only types that already exist on `main` (`ScoreDTO`, `Command`, `LintDiagnostic`, `PlaybackPlan`, `DomainError`) and defines its wire types locally in `mcpTypes.ts`. Because TypeScript is structurally typed, `agent-contracts` and `wasm-mcp-client` compile, test, and merge simultaneously with zero file overlap.
2. **Pure core before adapters:** Wave 2 (`editor-agent-domain`) depends on the merged DTOs and `export type` ports from Wave 1, delivering unit-tested policies and overlay models before Wave 3 touches DOM views or audio wiring.
3. **Composition root isolation:** Wave 3 (`editor-agent-ui`) consumes both merged Wave 1 and Wave 2 packages, wiring `WasmMcpClient` strictly inside `web/src/main.ts` so `web/src/editor/**` stays 100% compliant with `docs/ontology.cue`.
4. **End-to-end oracle gate in Wave 4:** `agent-e2e-verify` runs only after all UI, overlay, and audio paths merge onto `main`, proving Checks 6 and 7 offline from the real Demo entry point.

---

## 4. Layer-2 Cross-Domain State Handoff (`state_diagram_needed: true`)

Four bounded subsystems cooperate across one safety-critical lifecycle: Arrange-only modal focus lock, fail-closed stateless validation, beat-keyed ghost preview with A/B audio switching, read-only bar review overlays, and universal Rehearse teardown. Per-domain internal reducers remain deferred to Stage 5 TRD-II.

![Layer-2 Cross-Domain State Handoff](./diagrams/04a-state-handoff.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-state-handoff.excalidraw](./diagrams/04a-state-handoff.excalidraw)*

### Cross-Domain Handoff Contracts

| Handoff Boundary | Producer -> Consumer | Safety Invariant |
| :--- | :--- | :--- |
| **1. Focus & Capture** | `editor-agent-ui` -> `editor-agent-domain` | Entering modal locks `focusScope: "AgentModal"`, blocking `100%` of canvas shortcuts |
| **2. Stateless Check** | `editor-agent-domain` -> `wasm-mcp-client` | Runs on ephemeral Go session inside `__jiwaMcp`; errors return with `0` live edits |
| **3. Diff & Audition** | `editor-agent-domain` -> `editor-agent-ui` + `WebAudio` | Ghost SVG stays `pointer-events: none`; playhead projector follows `loadedPlanSource` |
| **4. Atomic Commit** | `editor-agent-ui` -> `ScoreCore` (`__jiwaCore`) | `teardownGhostDiffAudio` always stops Proposed audio before committing `BatchCommand` or `loadJson` |
| **5. Bar Review Slot** | External Hook -> `BarReviewPolicy` -> HTML Badges | Rejects non-local crop URIs; renders strictly via `textContent` and `no-referrer` images |
| **6. Rehearse Airgap** | `SetPosture("rehearse")` -> All Domains | Closes modal, stops Proposed audio, clears SVG and HTML nodes (`0` visible) |

---

## 5. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits, Strict Domain Boundary Adherence

`docs/ontology.cue` is a **Protected Path** under the goal charter and currently validates cleanly (`186` checked files, `0` diagnostics). All Epic 3 code lives inside three already-registered TypeScript domains plus the composition root and E2E suite, requiring zero edits to `docs/ontology.cue`.

| Ontology Domain (`docs/ontology.cue`) | Allowed Imports | Epic 3 Architectural Delta |
| :--- | :--- | :--- |
| **`web_contracts` (`web/src/contracts`)** | `[]` | Adds `agent.ts` DTOs and exports them via `index.ts`; zero external imports |
| **`web_core_client` (`web/src/core-client`)** | `["web_contracts"]` | Adds `mcpTypes.ts` and stateless `WasmMcpClient`; imports only `../contracts` |
| **`web_editor` (`web/src/editor`)** | `["web_contracts"]` | Adds `export type` ports, pure policies, and UI adapters; strictly `0` imports from `core-client` |
| **`web/src/main.ts` (Composition Root)** | Outside ontology domains | Instantiates `WasmMcpClient`, `BrowserAgentBridgeAdapter`, and `BrowserBarReviewStore` |
| **`pkg/core/**` (8 Go pure domains)** | Frozen | Zero edits; exact rational beats and stdlib purity untouched |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`):** Prompt building, linear fenced-JSON extraction, beat-keyed rational diffing, SVG coordinate projection, and crop URI sanitization live strictly in `web/src/editor/domain/*.ts` with zero DOM, `fetch`, storage, or WASM globals.
- **Cognitive complexity & line ceilings:** Extract `handleNavigation` (`54` lines) from `editorSession.ts` (`481` lines) into `navigationPolicy.ts` first so `editorSession.ts` stays around `455` lines (`<= 500` ratchet). Keep every new policy and view module `<= 350` lines, helpers `<= 50` lines, nesting `<= 3`, and parameters `<= 4`.
- **Consumer-owned ports (`ISP <= 4`):** `AgentBridgePort` (`3` methods) and `BarReviewOverlayPort` (`4` methods) live in `web/src/editor/domain/ports.ts` as `export type` aliases, honoring the exact `15` `export interface` invariant in `valueObjects.test.ts`.
- **Parse-don't-validate at boundaries (`LEAKY_BOUNDARY`):** Parse raw user replies into discriminated `AgentProposal` unions (`commands` vs. `full-score`), parse BYOK endpoints via `URL` protocol allowlists, and parse `BarReviewItem` records through `BarReviewPolicy.sanitizeItems` before storing or rendering.

---

## 6. Frozen Cross-Domain & Package Contracts

### 6.1 Wave 1A Domain: `agent-contracts` (`web/src/contracts/agent.ts`, `index.ts`, `web/src/editor/domain/ports.ts`)

#### A. Provider-Agnostic DTOs (`web/src/contracts/agent.ts`)

```ts
export const AGENT_MAX_COMMANDS = 1024;
export const AGENT_MAX_MCP_BYTES = 32 * 1024 * 1024;

export type AgentProposal =
  | { readonly kind: "commands"; readonly commands: readonly Command[] }
  | { readonly kind: "full-score"; readonly scoreJson: string; readonly score: ScoreDTO };

export interface AgentPromptPacket {
  readonly text: string;
  readonly instruction: string;
  readonly rulePackId: string;
  readonly diagnosticCount: number;
  readonly byteLength: number;
}

export interface AgentValidationError {
  readonly stage: "parse" | "protocol" | "domain" | "bridge";
  readonly code: string;
  readonly message: string;
  readonly copyableText: string;
}

export type AgentValidationResult =
  | {
      readonly ok: true;
      readonly proposal: AgentProposal;
      readonly proposedScore: ScoreDTO;
      readonly diagnostics: readonly LintDiagnostic[];
      readonly affectedMeasureIds: readonly string[];
      readonly createdEventIds: readonly string[];
      readonly changed: boolean;
    }
  | { readonly ok: false; readonly error: AgentValidationError };

export type GhostDiffStatus = "added" | "modified" | "removed";
export type AuditionTrack = "original" | "proposed";

export interface GhostDiffEventChange {
  readonly key: string;
  readonly status: GhostDiffStatus;
  readonly partId: string;
  readonly staffId: string;
  readonly measureId: string;
  readonly voiceSlot: number;
  readonly offsetNum: number;
  readonly offsetDen: number;
  readonly graceOrdinal: number;
  readonly originalEventId?: string;
  readonly proposedEventId?: string;
  readonly pitches: readonly Pitch[];
}

export interface GhostDiffSummary {
  readonly addedCount: number;
  readonly modifiedCount: number;
  readonly removedCount: number;
  readonly appendedMeasureCount: number;
  readonly removedMeasureIds: readonly string[];
  readonly addedPartNames: readonly string[];
  readonly tempoChange: { readonly fromBpm: number; readonly toBpm: number } | null;
  readonly metadataChanged: boolean;
}

export interface GhostDiffModel {
  readonly proposal: AgentProposal;
  readonly originalScore: ScoreDTO;
  readonly proposedScore: ScoreDTO;
  readonly proposedDiagnostics: readonly LintDiagnostic[];
  readonly changes: readonly GhostDiffEventChange[];
  readonly summary: GhostDiffSummary;
  readonly auditionTrack: AuditionTrack;
  readonly replacesUndoHistoryHint: boolean;
}

export type ByokProtocol = "openai-compatible" | "gemini" | "anthropic";
export type ByokStorageMode = "memory" | "session" | "local";

export interface ByokProviderConfig {
  readonly protocol: ByokProtocol;
  readonly endpointUrl: string;
  readonly model: string;
  readonly apiKey: string;
  readonly storageMode: ByokStorageMode;
}

export type ByokComposeResult =
  | { readonly ok: true; readonly replyText: string }
  | { readonly ok: false; readonly error: AgentValidationError };

export type BarReviewSeverity = "info" | "warning" | "error";

export interface BarReviewItem {
  readonly measureId: string;
  readonly severity: BarReviewSeverity;
  readonly message: string;
  readonly cropImageUrl?: string;
  readonly sourceLabel?: string;
}

export type BarReviewMap = Readonly<Record<string, readonly BarReviewItem[]>>;
```

#### B. Open Extension Ports (`web/src/editor/domain/ports.ts` — `export type` Aliases Only)

- **Strict 15-interface guarantee:** Declare both ports strictly as `export type ... = { ... }` aliases (matching `TimbreStoragePort` and `RulePackPort`), never `export interface`.
- **`AgentBridgePort` (3 methods):**
  - `validateReply(req: { readonly currentScore: ScoreDTO; readonly proposal: AgentProposal; readonly activeRulePack: RulePackSummary; readonly customRulePackJson?: string }): AgentValidationResult`
  - `compileProposedPlayback(proposedScore: ScoreDTO, options?: { readonly humanize?: boolean }): { readonly ok: true; readonly plan: PlaybackPlan } | { readonly ok: false; readonly error: AgentValidationError }`
  - `composeWithByok?(req: { readonly promptText: string; readonly config: ByokProviderConfig; readonly signal?: AbortSignal }): Promise<ByokComposeResult>`
- **`BarReviewOverlayPort` (4 methods):**
  - `getReviews(): BarReviewMap`
  - `setReviews(items: readonly BarReviewItem[]): BarReviewMap`
  - `clear(): void`
  - `subscribe(listener: (reviews: BarReviewMap) => void): () => void`

---

### 6.2 Wave 1B Domain: `wasm-mcp-client` (`web/src/core-client/{mcpTypes,wasmMcpClient,index}.ts`)

- **Isolation from `__jiwaCore`:** `WasmMcpClient` resolves `globalThis.__jiwaMcp.handleMcpRequest` (or an injected synchronous `RawMcpTransport` for deterministic unit tests) and never touches `globalThis.__jiwaCore` or `WasmScoreCoreClient` state.
- **Pre-call payload & disposal guards:**
  - Compute UTF-8 byte length via `new TextEncoder().encode(raw).byteLength`; reject requests exceeding `32 MiB` (`33,554,432` bytes) fail-closed before calling WASM.
  - Guard missing bridge or `disposed === true` with deterministic error code `-32603` (`bridge` stage).
- **Two-tier JSON-RPC 2.0 response decoding:**
  - Tier 1 (Protocol error): JSON-RPC `error` object (`-32700` to `-32603`) -> `{ ok: false, kind: "protocol", code, message }`.
  - Tier 2 (Tool domain error): JSON-RPC `result` with `isError: true` -> parse compact `DomainError` JSON from `result.content[0].text` -> `{ ok: false, kind: "domain", error, rawText }`.
  - Success: `result.isError === false` -> parse typed JSON payload from `result.content[0].text` -> `{ ok: true, data }`.
- **Typed stateless methods on `WasmMcpClient`:**
  - `validateScore(score: ScoreDTO)` -> calls MCP `validate_score`
  - `dispatchCommands(score: ScoreDTO, commands: readonly Command[], pack?: string)` -> calls MCP `dispatch_commands`
  - `lintScore(score: ScoreDTO, opts?: { readonly pack?: string; readonly customJson?: string })` -> calls MCP `lint_score`
  - `compilePlayback(score: ScoreDTO, opts?: { readonly humanize?: boolean; readonly revision?: number })` -> calls MCP `compile_playback`
  - `dispose()` -> marks client disposed without calling `__jiwaCore.dispose()` (lifecycle remains owned by `WasmScoreCoreClient`).

---

### 6.3 Wave 2 Domain: `editor-agent-domain` (`web/src/editor/domain/*.ts`)

#### A. Line-Budget Refactor (`navigationPolicy.ts` & `editorSession.ts`)

- Extract `handleNavigation` (`9` action cases, `54` lines) from `editorSession.ts` into `navigationPolicy.ts` with zero behavioral change, dropping `editorSession.ts` to `~427` lines before adding thin policy delegations (`~455` lines final, strictly `<= 500`).
- Extend `FocusScope` in `actions.ts` with `"AgentModal"` and extend `DispatchSucceeded.origin` with `"ghost-accept"`. `KeyIntentPolicy.resolve` automatically blocks `100%` of canvas shortcuts when `focusScope !== "Canvas"` and routes `Escape` to `CancelFocusScope`.
- Keep all strings and comments inside `web/src/editor/domain/*.ts` free of `domainPurity.test.ts` banned words (`window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, duplicate `class Rational`).

#### B. Pure Policies & Overlay Projection

- **`agentBridgePolicy.ts`:**
  - `initialSnapshotFields()`: `agentModalOpen`, `agentInstruction`, `agentReplyDraft`, `agentPromptPreview`, `agentValidationError`, `agentBusy`, `ghostDiff`, `ghostFullScoreRollback`, `barReviews`, `activeBarReviewMeasureId`.
  - `buildPromptPacket(score, instruction, activeRulePack, diagnostics)`: deterministic packet embedding instruction, compact `.jiwa.json` v2.0 score, active rule-pack name and lint list, and strict JSON reply rules aligned with `llms.txt` and `ai.json`.
  - `extractAndParseReply(rawText)`: linear index-scanning extractor (zero backtracking regex) accepting raw JSON or a single fenced JSON code block; supports bare `Command[]` (`1..1024`), `{ commands: Command[] }`, and v1.0/v2.0 full score objects; rejects empty input, `0` or `> 1024` commands, and unknown shapes fail-closed.
  - `validateByokEndpointUrl(rawUrl)`: allows strictly `https:` or loopback `http://localhost` and `http://127.0.0.1` (and `http://[::1]`); rejects `file:`, `javascript:`, `data:`, and non-loopback `http:`.
  - `formatCopyableError(err)`: formats stage, code, and message cleanly for pasting back to an external assistant.
- **`ghostDiffPolicy.ts`:**
  - `computeDiff(originalScore, proposedScore, proposal, proposedDiagnostics, hadPriorUndo)`: computes exact rational beat keys `(partKey, staffId, measureId, voiceSlot, rationalOffset, graceOrdinal)` using `Rational` from `../../contracts`, classifying pitched events (`added`, `modified`, `removed`) while ignoring unchanged rests, plus structural deltas (`appendedMeasureCount`, `removedMeasureIds`, `addedPartNames`, `tempoChange`, `metadataChanged`).
  - `projectToPage(diff, originalScore, proposedScore, rendered, pageIndex)`: looks up `StaffHitBox` strictly by `(staffId, pageIndex, systemIndex)` (matching the measure's system on multi-system pages), computes clef-aware diatonic notehead Y and ledger lines, reuses aligned beat `anchorX` or interpolates inside `[contentStartX, contentEndX]`, emits shaded strike-through rects for removed measures, and emits a dashed `+N bars` stub after the final rendered bar when measures are appended.
- **`barReviewPolicy.ts`:**
  - `sanitizeCropImageUrl(rawUrl)`: trims and accepts strictly `data:image/png`, `data:image/jpeg`, `data:image/webp`, `data:image/gif`, `data:image/svg+xml`, and `blob:` URIs; rejects `http:`, `https:`, `javascript:`, `data:text/html`, and malformed schemes by returning `undefined`.
  - `sanitizeReviews(items, score)`: filters out unknown `measureId`s, normalizes severity (`info`, `warning`, `error`), trims message text, strips unsafe `cropImageUrl`, and groups items deterministically by `measureId`.
- **1-step rollback boundary & Rehearse teardown in `editorSession.ts`:**
  - Accepting a `commands` proposal emits `{ type: "TeardownGhostDiffAudio" }` followed by `{ type: "CommitGhostCommands", commands }`.
  - Accepting a `full-score` proposal stores `{ beforeJson, afterJson, phase: "applied" }` in snapshot state and emits `{ type: "TeardownGhostDiffAudio" }` followed by `{ type: "CommitGhostFullScore", scoreJson }`. Immediate `Undo` restores `beforeJson` (`phase: "undone"`) and immediate `Redo` re-applies `afterJson`; any subsequent normal edit clears the TS rollback slot.
  - `RehearsalPolicy.reconcileAfterScoreLoad` preserves rehearsal mix, stage, and loop settings when `origin === "ghost-accept"`.
  - Switching to Rehearse posture or loading a `#s=` hash link immediately closes `agentModalOpen`, resets `focusScope` to `"Canvas"`, clears `ghostDiff` and `activeBarReviewMeasureId`, and emits `{ type: "TeardownGhostDiffAudio" }` plus `{ type: "RenderOverlay" }`.
- **`overlayProjector.ts`:**
  - Extends `PageOverlayModel` with `readonly ghostDiff: GhostDiffPageOverlay` (empty whenever `posture !== "arrange"` or `snapshot.ghostDiff === null`).

---

### 6.4 Wave 3 Domain: `editor-agent-ui` (`web/src/editor/adapters/*`, `editor.css`, `main.ts`)

#### A. Header, Palette & Modal Adapters

- **`ChromeHeaderView` Group 5 (`paletteGroup`):** Mount `[data-testid="agent-bridge-btn"]` alongside `Cmd+K` and `Timbre` inside existing Group 5 (`data-control-group="palette"`). Keep `.jiwa-header` height `<= 40px` (`36px` target) and `.jiwa-header-control` count strictly `6`. Hide `[data-testid="agent-bridge-btn"]` whenever `posture === "rehearse"` or `score === null`.
- **`CommandPaletteView`:** Add an `"Open BYO-Agent Bridge"` entry opening the same modal in Arrange posture (filtered out or hidden in Rehearse posture).
- **`AgentBridgeModalView` (`role="dialog"`, `aria-modal="true"`):**
  - Renders instruction input, `[data-testid="agent-copy-prompt-btn"]`, auto-expanding readonly prompt preview fallback on clipboard rejection, `[data-testid="agent-reply-input"]` textarea (preserved intact across errors), `[data-testid="agent-apply-btn"]`, and structured `[data-testid="agent-validation-error"]` (`role="alert"`) with a Copy Error button.
  - Collapsible BYOK drawer selecting wire protocol (`openai-compatible`, `gemini`, `anthropic`) with empty default endpoint, model, and API key inputs, memory-only default storage (`memory` with explicit opt-in to `session` or `local`), Clear Key button, and Send button. Never embed forbidden credential prefixes or hardcoded cloud URLs anywhere in code, comments, or placeholders.

#### B. Browser Adapters & Composition Root (`web/src/main.ts`)

- **`ByokComposeAdapter` (in `web/src/editor/adapters/`):** Issues zero network requests until the user explicitly clicks Send. Validates endpoint via `AgentBridgePolicy.validateByokEndpointUrl`, formats wire payloads per protocol, sends Gemini keys strictly via `x-goog-api-key` header (never query string), uses `credentials: "omit"` and `referrerPolicy: "no-referrer"`, never logs or serializes credentials, and converts CORS or offline `TypeError` failures into actionable alerts directing users back to Copy Prompt plus Paste & Apply.
- **`BrowserAgentBridgeAdapter` (in `web/src/editor/adapters/`):** Accepts a structural MCP client interface (defined in `web/src/contracts/agent.ts` — zero imports from `web/src/core-client/`!) plus `ByokComposeAdapter`. For `commands` proposals with a custom rule pack active, calls `dispatchCommands(score, commands, "none")` followed statelessly by `lintScore(proposedScore, { customJson })`.
- **`BrowserBarReviewStore` (in `web/src/editor/adapters/`):** Implements `BarReviewOverlayPort` and exposes a `Object.freeze`-protected read-only registration surface on `window.__jiwaExtensions.barReview` (`setReviews`, `clear`, `getReviews`) mounted in `web/src/main.ts`.
- **`web/src/main.ts`:** Instantiates `const mcp = new WasmMcpClient()`, wraps it in `BrowserAgentBridgeAdapter`, creates `BrowserBarReviewStore`, mounts `window.__jiwaExtensions`, and injects `agentBridge` and `barReview` into `EditorShellDeps`.

#### C. Overlays, Page Virtualization & A/B Audio Wiring

- **`SvgOverlayRenderer`:** Renders `model.ghostDiff` inside `.jiwa-overlay` (`pointer-events: none`) under `<g class="jiwa-ghost-diff">` (translucent notehead ellipses for added/modified/removed, ledger lines, removed-measure strike-through rects, dashed `+N bars` stub). Clears completely on Rehearse switch (`replaceChildren()`).
- **`SheetViewport`:** Caches `lastOverlayModels` on `renderOverlays(models)` and replays the matching page's overlay inside `hydratePage(...)` so multi-page virtualized scores render ghost markers immediately upon scroll. Hosts a pointer-enabled HTML bar-review layer per page (`BarReviewOverlayView`) anchored to `MeasureHitBox` coordinates.
- **`GhostDiffBarView`:** Pointer-enabled floating HTML bar (`z-index: 36`) showing diff summary chips, non-blocking undo hint (for full-score replacement when prior undo exists), `[data-testid="ghost-diff-audition-btn"]`, `[data-testid="ghost-diff-accept-btn"]`, and Cancel button. Hidden and cleared (`0` visible nodes) when `ghostDiff === null` or `posture === "rehearse"`.
- **`BarReviewOverlayView`:** Renders `[data-testid="bar-review-badge"]` buttons per valid reviewed measure in Arrange posture and opens a read-only popover on click using `textContent` exclusively (zero `innerHTML`) and `<img referrerpolicy="no-referrer">` only for sanitized `data:image/*` or `blob:` crop URIs. On Rehearse switch, calls `replaceChildren()` so badge count is strictly `0`.
- **`EditorShell` A/B Audio & Centralized Teardown:**
  - Tracks `proposedPlan: PlaybackPlan | null` and `loadedPlanSource: "original" | "proposed" | null`.
  - Feeds `resolveActivePlan(snap)` (`proposedPlan` when Arrange + `auditionTrack === "proposed"`, else `cachedPlan`) to both `OverlayProjector.project` and `PlayheadInterpolationStrategy.project`.
  - On Audition toggle: calls `pbCtrl.unlock()` synchronously, compiles `proposedPlan` statelessly via `agentBridge.compileProposedPlayback` if needed (handling errors safely without leaving stale state), uses `loadPlan` + clamped `play(fromSec)` when stopped/paused, and uses `hotSwapPlan` when toggling live during playback.
  - Runs centralized `teardownGhostDiffAudio()` BEFORE Accept commit and on Cancel, Rehearse switch, score load, manual Undo/Redo, and `dispose()` — stopping Proposed playback, clearing `proposedPlan`, resetting `loadedPlanSource`, and removing ghost overlays.

---

### 6.5 Wave 4 Domain: `agent-e2e-verify` (`web/e2e/agent-byo-and-review.spec.ts`)

- Boots via `bootSatbEditorOffline` (failing on any external HTTP request) from the real user Demo entry point (*Abide With Me*) and verifies rendered musical content (`g.note` count and score metadata).
- Verifies all 7 required `data-testid`s and end-to-end user journeys:
  1. Chrome Detox header (`<= 40px`, `<= 6` `.jiwa-header-control` groups) and `"AgentModal"` focus isolation (`0` canvas edits on `a`–`g`, `Space`, `\`, `Cmd+Z`, clean `Escape` close).
  2. Copy Prompt Packet (verifying score snapshot, active diagnostics, and reply schema) + fail-closed invalid JSON rejection (alert visible, draft preserved, live score untouched).
  3. Valid Command-array reply -> Ghost-Note Diff `.jiwa-ghost-diff` SVG markers visible -> `[data-testid="ghost-diff-audition-btn"]` toggles Original vs. Proposed with `0` console errors -> `[data-testid="ghost-diff-accept-btn"]` commits atomically -> single `Cmd+Z` reverts cleanly.
  4. Bar-Review port injection via `window.__jiwaExtensions.barReview` with offline `data:image/svg+xml` crop URI -> `[data-testid="bar-review-badge"]` clickable -> crop popover renders `<img>` with `0` network requests, while unsafe `javascript:` / `https:` crop URIs are stripped.
  5. Switching `Arrange -> Rehearse` hides `[data-testid="agent-bridge-btn"]`, closes modal/popover, restores Original audio, and leaves strictly `0` visible ghost-diff or `[data-testid="bar-review-badge"]` nodes.

---

## 7. Performance Envelopes, Verification Gates & 12-Factor Enforcement

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Goal Oracle Metric** | `7/7` (`100.0%`) | Zero regression on Checks 1–5 | `AC-14` |
| **Header Chrome Budget** | `36px`, `6` groups | `<= 40px`, `<= 6` `.jiwa-header-control` | `AC-1` |
| **Domain Purity & ISP** | `<= 460` LOC, `15` ifaces | `<= 500` LOC; exact `15` `export interface` | `AC-12` |
| **Offline & Frame Purity** | `0` net, `0` WASM in rAF | Strictly `0` idle net / rAF / hover WASM | `AC-6`, `AC-12` |
| **MCP Frame Ceiling** | `<= 2 MiB` typical | `32 MiB` (`33,554,432` B) pre-call cap | `AC-4` |

### Ordered Wave Verification Sequence

1. **Wave 1 Gate (Parallel `agent-contracts` & `wasm-mcp-client`, `AC-4`, `AC-12`):**
   - `npm --prefix web run typecheck`, `npm --prefix web run test` (including `valueObjects.test.ts`, `domainPurity.test.ts`, and `wasmMcpClient.test.ts`), and `bizwf ontology check --json` (`0` diagnostics).
2. **Wave 2 Gate (`editor-agent-domain`, `AC-2`–`AC-5`, `AC-7`, `AC-9`–`AC-12`):**
   - `npm --prefix web run typecheck && npm --prefix web run test` covering `navigationPolicy`, `agentBridgePolicy`, `ghostDiffPolicy` (multi-system `StaffHitBox`, appended/removed bars), `barReviewPolicy` (XSS/SSRF URI allowlist), 1-step full-score rollback, and `domainPurity.test.ts` (`<= 500` LOC).
3. **Wave 3 Gate (`editor-agent-ui`, `AC-1`–`AC-13`):**
   - `npm --prefix web run typecheck && npm --prefix web run test` (including `editorShell.test.ts` A/B audition hot-swap, `teardownGhostDiffAudio`, and Rehearse `0`-node airgap), `bizwf ontology check --json` (`0` `core-client` imports in `web/src/editor/`), and static secret/URL scan (`0` forbidden prefixes).
4. **Wave 4 & Final Certification Gate (`agent-e2e-verify`, `AC-13`, `AC-14`):**
   - `npx playwright test e2e/agent-byo-and-review.spec.ts` (offline), `./scripts/goal-agent-mcp-oracle.sh` (`7/7`, `BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`), and `./scripts/goal-verify.sh`, with every changed file strictly inside Charter Allowed Paths.

### 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in Epic 3 |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm packages; zero `go.mod` or backend additions |
| **Config & Secrets (III)** | BYOK URL, model, and key entered strictly at runtime; memory-only default; never exported |
| **Backing Services (IV)** | Static offline browser app; local WASM bridges (`__jiwaMcp`, `__jiwaCore`) and opt-in `fetch` |
| **Stateless Validation (VI)** | Every agent reply validates and compiles audio statelessly inside `__jiwaMcp` before commit |
| **Disposability (IX)** | Centralized `teardownGhostDiffAudio` and `dispose()` guarantee zero leaked timers or audio |
| **Deterministic Agent Loop (XI)** | Self-contained prompt packet, strict JSON contract, copyable error alerts, visual/audio preview |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Zero modifications to `pkg/core/**`; exact rational beats and stdlib purity remain untouched |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Never mutates AST directly; every accepted proposal commits via `BatchCommand` or validated `loadJson` |
| **1.3 Delegated Engraving & Hashing** | **PASS** | Zero custom engraving or *notasi angka* footprint; projects onto Verovio hit-boxes; asset hashes intact |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/` with paired Excalidraw v2 scenes |
| **3. Deterministic Verification Gates** | **PASS** | Go core unchanged, TS typecheck + unit tests + offline Demo Playwright E2E + `7/7` goal oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **five bounded domains across four ordered waves**:

1. **Wave 1A — `domains/agent-contracts/` (`web/src/contracts/agent.ts`, `index.ts`, `web/src/editor/domain/ports.ts`):**
   - Author provider-agnostic DTOs (`AgentPromptPacket`, `AgentProposal`, `AgentValidationResult`, `GhostDiffModel`, `BarReviewItem`, `ByokProviderConfig`, `McpScoreBridgePort`) and export them from `web/src/contracts/index.ts`.
   - Add `AgentBridgePort` (`3` methods) and `BarReviewOverlayPort` (`4` methods) to `web/src/editor/domain/ports.ts` strictly as `export type` aliases, verifying `valueObjects.test.ts` (exact `15` `export interface` blocks) and `domainPurity.test.ts` stay green.
2. **Wave 1B — `domains/wasm-mcp-client/` (`web/src/core-client/{mcpTypes,wasmMcpClient,index}.ts` — runs in parallel with Wave 1A):**
   - Implement stateless JSON-RPC 2.0 `WasmMcpClient` over `globalThis.__jiwaMcp.handleMcpRequest` importing only existing `../contracts` types, enforcing `32 MiB` UTF-8 bounds, `-32603` disposal guards, and two-tier protocol vs. `isError: true` decoding with unit tests.
3. **Wave 2 — `domains/editor-agent-domain/` (`web/src/editor/domain/*` — starts after Wave 1 merges onto `main`):**
   - Extract `navigationPolicy.ts` (`-54` lines from `editorSession.ts`), add `"AgentModal"` focus scope and `"ghost-accept"` origin, and implement pure `agentBridgePolicy.ts`, `ghostDiffPolicy.ts` (beat-keyed rational diff + multi-system `(staffId, pageIndex, systemIndex)` projection), `barReviewPolicy.ts` (`data:image/*` and `blob:` allowlist), 1-step full-score rollback, and `OverlayProjector` ghost-diff projection while keeping every domain file `<= 500` lines and `100%` banned-token free.
4. **Wave 3 — `domains/editor-agent-ui/` (`web/src/editor/adapters/*`, `editor.css`, `main.ts` — starts after Wave 2 merges onto `main`):**
   - Mount Group 5 `[data-testid="agent-bridge-btn"]` (`<= 40px`, `<= 6` groups) and `Cmd+K` entry, build `AgentBridgeModalView`, `ByokComposeAdapter`, `BrowserAgentBridgeAdapter`, `GhostDiffBarView`, `BarReviewOverlayView`, and `BrowserBarReviewStore`.
   - Add `SheetViewport` virtualized overlay replay, `SvgOverlayRenderer` `.jiwa-ghost-diff` layer, `EditorShell` `loadedPlanSource` A/B audition + centralized `teardownGhostDiffAudio` + Rehearse `0`-node airgap, and wire `WasmMcpClient` + frozen `window.__jiwaExtensions.barReview` strictly in `web/src/main.ts` (`0` `core-client` imports in `web/src/editor/`).
5. **Wave 4 — `domains/agent-e2e-verify/` (`web/e2e/agent-byo-and-review.spec.ts` — starts after Wave 3 merges onto `main`):**
   - Author offline Playwright E2E verifying Checks 6 & 7 from the real Demo entry point and certify `./scripts/goal-agent-mcp-oracle.sh` (`7/7`, `100.0%`), `./scripts/goal-verify.sh`, and `bizwf ontology check --json`.

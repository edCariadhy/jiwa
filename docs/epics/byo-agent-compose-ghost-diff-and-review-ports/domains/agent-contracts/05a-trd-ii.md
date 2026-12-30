# 05a. TRD II — Domain & Essential Complexity Design (`agent-contracts`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `agent-contracts` (Wave 1A of 4; executes in parallel with Wave 1B `wasm-mcp-client` with zero file overlap)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `02b-epic-prd.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`agent-contracts`)  
> **State Diagram:** `state_diagram_needed: false` *(explicit opt-out for stateless contracts, immutable value objects, and consumer-owned port definitions; coupled stateful lifecycles for the modal, ghost diff, and bar review belong to Wave 2 `editor-agent-domain`)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_contracts` has `allowed_imports: []`; `web_editor` has `allowed_imports: ["web_contracts"]`)  
> **Exclusive Write Scope:** `web/src/contracts/agent.ts` *(new)*, `web/src/contracts/index.ts` *(modify)*, `web/src/editor/domain/ports.ts` *(modify)*, `web/src/contracts/__tests__/agentContracts.test.ts` *(new)*  
> **Frozen / Forbidden Paths:** `web/src/core-client/**` *(Wave 1B)*, all other `web/src/editor/**` *(Waves 2–3)*, `web/e2e/**` *(Wave 4)*, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Downstream browser domains in Epic 3 need one shared, provider-agnostic vocabulary for prompt packets, reply proposals, ghost diffs, browser-local BYOK configuration, bar reviews, and stateless MCP bridge calls without breaking `docs/ontology.cue`. This design introduces pure DTOs, immutable behavioral value objects, and a four-method structural `McpScoreBridgePort` inside `web/src/contracts/agent.ts`, then exposes `AgentBridgePort` and `BarReviewOverlayPort` in `web/src/editor/domain/ports.ts` strictly as `export type` aliases. Keeping the contract layer dependency-free and preserving the exact fifteen `export interface` ratchet unblocks Waves 2 and 3 cleanly while running in parallel with Wave 1B.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Ontology Isolation** | `web/src/contracts/agent.ts` imports only sibling files in `web/src/contracts/` |
| **ISP Interface Ratchet** | `web/src/editor/domain/ports.ts` stays at strictly `15` `export interface` blocks |
| **Cross-Domain Bridge** | `McpScoreBridgePort` (`4` methods) lets `web/src/editor` avoid `core-client` imports |
| **Behavioral Core** | Immutable `AgentErrorVO`, `AgentProposalBoundsVO`, `ByokConfigPolicyVO`, plus specs |
| **Zero-Secret Posture** | Empty BYOK defaults, volatile memory default, redacted summaries, zero cloud URLs |
| **State Diagram** | `state_diagram_needed: false` (stateless shared-kernel contracts and value objects) |

---

## 1. First-Principles Domain Invariants

### Worked Contract Example (Arranger Budi Validating a Proposal & Clearing a BYOK Key)

1. **Enforce command and payload ceilings:** Before calling WebAssembly, the editor checks Budi's pasted 2-command reply against `AgentProposalBoundsVO.DEFAULT` (`1..1024` commands, `1..33,554,432` bytes), which returns `null` (valid) while rejecting `0` or `1025` commands fail-closed.
2. **Normalize a domain error for assistant retry:** When Budi submits an invalid tempo command, `McpScoreBridgePort.dispatchCommands` returns a tier-2 `McpDomainToolError`. `AgentErrorVO.fromDomainError(err)` produces a frozen `AgentValidationError` (`stage: "domain"`, deterministic `copyableText`) marked retryable for copy-back.
3. **Protect BYOK configuration defaults and redaction:** Opening the BYOK drawer starts from `ByokConfigPolicyVO.empty()`, guaranteeing empty `endpointUrl`, `model`, and `apiKey` with `storageMode: "memory"`. Calling `redactedSummary()` exposes `hasApiKey: true` with zero secret characters, and `withClearedKey()` returns a fresh value object with an empty key.
4. **Preserve consumer-owned port boundaries:** `BrowserAgentBridgeAdapter` (Wave 3) depends only on `McpScoreBridgePort` from `web/src/contracts` and implements `AgentBridgePort` (`3` methods) from `web/src/editor/domain/ports.ts`, allowing `web/src/main.ts` to inject `WasmMcpClient` structurally with zero ontology violations.

### Pure Value-Object Transition Model

`agent-contracts` contains zero mutable runtime state machines. Its only transitions are pure, immutable value-object constructions and projections:

```text
Contract Value Projections (Input -> ValueObject | ContractError):
  AgentErrorVO.create(stage, code, msg)           -> Frozen AgentErrorVO (deterministic copyableText)
  AgentErrorVO.fromDomainError(domErr)            -> Frozen AgentErrorVO (stage = "domain")
  AgentErrorVO.fromProtocolError(code, msg)       -> Frozen AgentErrorVO (stage = "bridge" if -32603 else "protocol")
  AgentProposalBoundsVO.of(maxCmds, maxBytes)     -> Frozen BoundsVO | RangeError (non-integer or <= 0)
  bounds.validateCommandCount(n)                  -> null (1 <= n <= maxCmds) | AgentValidationError(stage = "parse")
  bounds.validateByteLength(bytes)                -> null (1 <= bytes <= maxBytes) | AgentValidationError(stage = "protocol")
  ByokConfigPolicyVO.empty(protocol?)             -> Frozen PolicyVO (empty strings, storageMode = "memory")
  policy.withClearedKey()                         -> Frozen PolicyVO (apiKey = "", other fields preserved)
```

### Irreducible Domain Truths

1. **Zero-Import Shared Kernel (`docs/ontology.cue`):**
   - `web_contracts` allows `allowed_imports: []`. `web/src/contracts/agent.ts` and `web/src/contracts/index.ts` MUST import exclusively from sibling files inside `web/src/contracts/` (`./commands`, `./errors`, `./lint`, `./playback`, `./score`).
   - `web/src/contracts/__tests__/agentContracts.test.ts` MUST import only from `../index` (plus `vitest` and `node:fs`/`node:path` for static contract checks), never from `../../editor/**` or `../../core-client/**`.
   - Never redefine `class Rational` anywhere (protected by `forbid_duplicate_names: true` in `docs/ontology.cue`).
2. **Exact 15-Interface ISP Ratchet (`AC-12`):**
   - `web/src/editor/domain/__tests__/valueObjects.test.ts` regex-counts `export interface` blocks in `web/src/editor/domain/ports.ts` and fails unless the count is strictly `15` (`<= 4` methods each).
   - `AgentBridgePort` (`3` methods) and `BarReviewOverlayPort` (`4` methods) MUST be declared strictly as `export type ... = { ... };` aliases in `web/src/editor/domain/ports.ts`, matching `TimbreStoragePort` and `RulePackPort`.
3. **Domain Purity Hygiene in `ports.ts` (`AC-12`):**
   - `web/src/editor/domain/__tests__/domainPurity.test.ts` scans raw source text (including comments) for banned browser/global tokens (`window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, duplicate `class Rational`) and enforces `<= 500` split lines.
   - `web/src/editor/domain/ports.ts` MUST stay `<= 250` lines and contain zero banned tokens in code or comments.
4. **Structural Compatibility Across Waves 1A, 1B, 2, and 3 (`AC-4`, `AC-5`, `AC-12`):**
   - Every DTO field name in `web/src/contracts/agent.ts` MUST match `04a-trd-i-c4.md` Section 6.1 and `pkg/mcp/schemas.go` JSON tags (`validateScoreOutput`, `lintScoreOutput`, `dispatchCommandsOutput`, `PlaybackPlan`) verbatim.
   - `McpScoreBridgePort` MUST match `WasmMcpClient`'s four stateless methods structurally so `web/src/main.ts` wires `WasmMcpClient` into `BrowserAgentBridgeAdapter` with zero adapter glue and zero `web/src/editor -> web/src/core-client` imports.
5. **Canonical Fail-Closed Bounds (`AC-4`, `AC-5`):**
   - `AGENT_MAX_COMMANDS` MUST equal `1024` (matching `pkg/mcp.MaxDispatchCommands`).
   - `AGENT_MAX_MCP_BYTES` MUST equal `32 * 1024 * 1024` (`33_554_432`, matching `pkg/mcp.MaxMCPMessageBytes`).
   - Bounds validation MUST reject non-integers, `NaN`, `Infinity`, `<= 0`, and values exceeding the ceiling fail-closed.
6. **Zero-Secret & Provider-Agnostic BYOK / Review Contracts (`AC-6`, `AC-10`):**
   - `ByokProtocol` accepts strictly `"openai-compatible"`, `"gemini"`, or `"anthropic"`; `ByokStorageMode` defaults to `"memory"`; `BarReviewSeverity` accepts strictly `"info"`, `"warning"`, or `"error"`.
   - Zero commercial vendor names, hardcoded cloud URLs, or forbidden credential prefixes may appear anywhere in `web/src/contracts/**` or `web/src/editor/domain/ports.ts` (including comments or test fixtures).

### State Diagram Determination (`state_diagram_needed: false`)

Consistent with the Stage 4 rule for purely stateless contract domains, `state_diagram_needed` is explicitly **`false`**. All types in `agent-contracts` are immutable DTOs, stateless specifications, pure value objects, and port type definitions; the stateful editor reducers are modeled in Wave 2 `editor-agent-domain`.

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity lives exclusively in `web/src/contracts/agent.ts`, `web/src/contracts/index.ts`, and the two consumer-owned port aliases in `web/src/editor/domain/ports.ts`:

1. **Canonical Constants & Provider-Agnostic Wire DTOs (`web/src/contracts/agent.ts`):**
   - Runtime constants: `AGENT_MAX_COMMANDS` (`1024`), `AGENT_MAX_MCP_BYTES` (`32 * 1024 * 1024`), `BYOK_PROTOCOLS`, `BYOK_STORAGE_MODES`, `BAR_REVIEW_SEVERITIES`.
   - Discriminated proposal and validation unions: `AgentProposal`, `AgentPromptPacket`, `AgentErrorStage`, `AgentValidationError`, `AgentValidationResult`, `AgentBridgeValidateRequest`, `AgentCompilePlaybackResult`, `AgentByokComposeRequest`.
   - Ghost-note diff and audition models: `GhostDiffStatus`, `AuditionTrack`, `GhostDiffEventChange`, `GhostDiffSummary`, `GhostDiffModel`.
   - Browser-local BYOK and bar-review models: `ByokProtocol`, `ByokStorageMode`, `ByokProviderConfig`, `ByokComposeResult`, `BarReviewSeverity`, `BarReviewItem`, `BarReviewMap`.
   - Stateless MCP bridge payloads matching `pkg/mcp/schemas.go`: `McpPartSummary`, `McpValidateScoreData`, `McpLintScoreData`, `McpDispatchCommandsData`, `McpProtocolError`, `McpDomainToolError`, `McpToolResult<T>`, and the 4-method `McpScoreBridgePort`.
2. **Immutable Behavioral Value Objects (`web/src/contracts/agent.ts`):**
   - **`AgentErrorVO`:** Normalizes stage/code/message, constructs deterministic copy-ready `copyableText`, maps `DomainError` and JSON-RPC protocol/bridge codes (`-32603` -> `"bridge"`), exposes `isRetryableByAssistant()` and `toDTO()`.
   - **`AgentProposalBoundsVO`:** Enforces `[1..maxCommands]` and `[1..maxMcpBytes]` with safe `RangeError` constructor guards, boolean predicates (`isCommandCountValid`, `isByteLengthValid`), and structured fail-closed error builders (`validateCommandCount`, `validateByteLength`).
   - **`ByokConfigPolicyVO`:** Guarantees empty memory-only defaults via `empty()`, protocol/storage type guards, `usesVolatileMemoryOnly()`, `isReadyToSend()`, zero-secret `redactedSummary()`, and immutable `withClearedKey()`.
3. **Generic Specification Interface & Predicates (`web/src/contracts/agent.ts`):**
   - `ContractSpecification<T>` (`isSatisfiedBy(candidate: T): boolean`, ISP `1/4`).
   - `IsValidByokProtocolSpec`, `IsValidBarReviewSeveritySpec`, and `IsWithinAgentBoundsSpec`.
4. **Consumer-Owned Editor Ports (`web/src/editor/domain/ports.ts`):**
   - `export type AgentBridgePort` (`3` methods: `validateReply`, `compileProposedPlayback`, `composeWithByok?`).
   - `export type BarReviewOverlayPort` (`4` methods: `getReviews`, `setReviews`, `clear`, `subscribe`).

### File Layout & Complexity Budget (`coding-ontology/v1`)

| File | Role | Current LOC | Est. Post-Edit LOC |
| :--- | :--- | :---: | :---: |
| `web/src/contracts/agent.ts` | DTOs, constants, `McpScoreBridgePort`, Value Objects, specs | 0 (new) | ~310 (`<= 500`) |
| `web/src/contracts/index.ts` | Re-export types and runtime exports from `./agent` | 125 | ~185 (`<= 500`) |
| `web/src/editor/domain/ports.ts` | Add `AgentBridgePort` and `BarReviewOverlayPort` type aliases | 165 | ~200 (`<= 500`) |
| `web/src/contracts/__tests__/agentContracts.test.ts` | Value-object, bounds, spec, and static ISP/secret tests | 0 (new) | ~210 (test) |

Every method stays `<= 35` LOC (`<= 50` ceiling), nesting `<= 2` (`<= 3` ceiling), and parameters `<= 3` (`<= 4` ceiling) with flat early-return guard clauses.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`agent-contracts` contains **zero** infrastructure or adapter code. All impure mechanics remain strictly outside this domain:

| Impure Concern | Owned By (Outside `agent-contracts`) | Binding Mechanism |
| :--- | :--- | :--- |
| `globalThis.__jiwaMcp` JSON-RPC bridge | Wave 1B `wasm-mcp-client` (`web/src/core-client/`) | `WasmMcpClient` structurally satisfies `McpScoreBridgePort` |
| Prompt packet, fence scan, rational diff, URI sanitize | Wave 2 `editor-agent-domain` (`web/src/editor/domain/`) | Imports DTOs/VOs from `../../contracts` and ports from `./ports` |
| `fetch` BYOK client, DOM modal, SVG/HTML overlays | Wave 3 `editor-agent-ui` (`web/src/editor/adapters/`) | Implements `AgentBridgePort` and `BarReviewOverlayPort` |
| Composition root & global extension hook | Wave 3 `web/src/main.ts` | Wires `WasmMcpClient` into `BrowserAgentBridgeAdapter` |

---

## 4. SOLID Interface Contracts & API Schemas

### Consumer-Owned Interface Contracts (`ISP <= 4`, `DIP`)

| Contract | File | Methods | ISP |
| :--- | :--- | :---: | :---: |
| **`McpScoreBridgePort`** (`export interface`) | `web/src/contracts/agent.ts` | `validateScore`, `dispatchCommands`, `lintScore`, `compilePlayback` | `4 / 4` |
| **`ContractSpecification<T>`** (`export interface`) | `web/src/contracts/agent.ts` | `isSatisfiedBy` | `1 / 4` |
| **`AgentBridgePort`** (`export type` alias) | `web/src/editor/domain/ports.ts` | `validateReply`, `compileProposedPlayback`, `composeWithByok?` | `3 / 4` |
| **`BarReviewOverlayPort`** (`export type` alias) | `web/src/editor/domain/ports.ts` | `getReviews`, `setReviews`, `clear`, `subscribe` | `4 / 4` |

### Exact TypeScript Schema — `web/src/contracts/agent.ts`

```ts
import type { Command } from "./commands";
import type { DomainError } from "./errors";
import type { LintDiagnostic, RulePackSummary } from "./lint";
import type { PlaybackPlan } from "./playback";
import type { KeySignature, Pitch, ScoreDTO, TimeSignature } from "./score";

export const AGENT_MAX_COMMANDS = 1024;
export const AGENT_MAX_MCP_BYTES = 32 * 1024 * 1024;

export const BYOK_PROTOCOLS = ["openai-compatible", "gemini", "anthropic"] as const;
export const BYOK_STORAGE_MODES = ["memory", "session", "local"] as const;
export const BAR_REVIEW_SEVERITIES = ["info", "warning", "error"] as const;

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

export type AgentErrorStage = "parse" | "protocol" | "domain" | "bridge";

export interface AgentValidationError {
  readonly stage: AgentErrorStage;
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

export type ByokProtocol = (typeof BYOK_PROTOCOLS)[number];
export type ByokStorageMode = (typeof BYOK_STORAGE_MODES)[number];

export interface ByokProviderConfig {
  readonly protocol: ByokProtocol;
  readonly endpointUrl: string;
  readonly model: string;
  readonly apiKey: string;
  readonly storageMode: ByokStorageMode;
}

export interface ByokRedactedSummary {
  readonly protocol: ByokProtocol;
  readonly endpointHost: string;
  readonly model: string;
  readonly storageMode: ByokStorageMode;
  readonly hasApiKey: boolean;
}

export type ByokComposeResult =
  | { readonly ok: true; readonly replyText: string }
  | { readonly ok: false; readonly error: AgentValidationError };

export type BarReviewSeverity = (typeof BAR_REVIEW_SEVERITIES)[number];

export interface BarReviewItem {
  readonly measureId: string;
  readonly severity: BarReviewSeverity;
  readonly message: string;
  readonly cropImageUrl?: string;
  readonly sourceLabel?: string;
}

export type BarReviewMap = Readonly<Record<string, readonly BarReviewItem[]>>;

export interface AgentBridgeValidateRequest {
  readonly currentScore: ScoreDTO;
  readonly proposal: AgentProposal;
  readonly activeRulePack: RulePackSummary;
  readonly customRulePackJson?: string;
}

export type AgentCompilePlaybackResult =
  | { readonly ok: true; readonly plan: PlaybackPlan }
  | { readonly ok: false; readonly error: AgentValidationError };

export interface AgentByokComposeRequest {
  readonly promptText: string;
  readonly config: ByokProviderConfig;
  readonly signal?: AbortSignal;
}

export interface McpPartSummary {
  readonly partId: string;
  readonly name: string;
  readonly shortName: string;
  readonly role: string;
  readonly staffCount: number;
}

export interface McpValidateScoreData {
  readonly valid: boolean;
  readonly schemaVersion: string;
  readonly title: string;
  readonly composer: string;
  readonly partCount: number;
  readonly measureCount: number;
  readonly tempoBpm: number;
  readonly timeSignature: TimeSignature;
  readonly keySignature: KeySignature;
  readonly parts: readonly McpPartSummary[];
}

export interface McpLintScoreData {
  readonly packId: string;
  readonly packName: string;
  readonly builtIn: boolean;
  readonly diagnosticCount: number;
  readonly diagnostics: readonly LintDiagnostic[];
}

export interface McpDispatchCommandsData {
  readonly score: ScoreDTO;
  readonly changed: boolean;
  readonly appliedCount: number;
  readonly affectedMeasureIds: readonly string[];
  readonly createdEventIds: readonly string[];
  readonly diagnostics: readonly LintDiagnostic[];
}

export type McpProtocolError = {
  readonly ok: false;
  readonly kind: "protocol";
  readonly code: number;
  readonly message: string;
};

export type McpDomainToolError = {
  readonly ok: false;
  readonly kind: "domain";
  readonly error: DomainError;
  readonly rawText: string;
};

export type McpToolResult<T> =
  | { readonly ok: true; readonly data: T }
  | McpProtocolError
  | McpDomainToolError;

export interface McpScoreBridgePort {
  validateScore(score: ScoreDTO): McpToolResult<McpValidateScoreData>;
  dispatchCommands(
    score: ScoreDTO,
    commands: readonly Command[],
    pack?: string,
  ): McpToolResult<McpDispatchCommandsData>;
  lintScore(
    score: ScoreDTO,
    opts?: { readonly pack?: string; readonly customJson?: string },
  ): McpToolResult<McpLintScoreData>;
  compilePlayback(
    score: ScoreDTO,
    opts?: { readonly humanize?: boolean; readonly revision?: number },
  ): McpToolResult<PlaybackPlan>;
}

export interface ContractSpecification<T> {
  isSatisfiedBy(candidate: T): boolean;
}
```

### Exact Behavioral Class Signatures — `web/src/contracts/agent.ts`

```ts
export class AgentErrorVO {
  readonly stage: AgentErrorStage;
  readonly code: string;
  readonly message: string;
  readonly copyableText: string;
  static create(stage: AgentErrorStage, code: string, message: string): AgentErrorVO;
  static fromDomainError(err: DomainError): AgentErrorVO;
  static fromProtocolError(code: number, message: string): AgentErrorVO;
  isRetryableByAssistant(): boolean;
  toDTO(): AgentValidationError;
}

export class AgentProposalBoundsVO {
  static readonly DEFAULT: AgentProposalBoundsVO;
  readonly maxCommands: number;
  readonly maxMcpBytes: number;
  static of(maxCommands: number, maxMcpBytes: number): AgentProposalBoundsVO;
  isCommandCountValid(count: number): boolean;
  isByteLengthValid(byteLength: number): boolean;
  validateCommandCount(count: number): AgentValidationError | null;
  validateByteLength(byteLength: number): AgentValidationError | null;
}

export class ByokConfigPolicyVO {
  readonly config: ByokProviderConfig;
  static empty(protocol?: ByokProtocol): ByokConfigPolicyVO;
  static fromConfig(config: ByokProviderConfig): ByokConfigPolicyVO;
  static isSupportedProtocol(value: unknown): value is ByokProtocol;
  static isSupportedStorageMode(value: unknown): value is ByokStorageMode;
  usesVolatileMemoryOnly(): boolean;
  isReadyToSend(): boolean;
  redactedSummary(): ByokRedactedSummary;
  withClearedKey(): ByokConfigPolicyVO;
}

export class IsValidByokProtocolSpec implements ContractSpecification<unknown> {
  isSatisfiedBy(candidate: unknown): boolean;
}

export class IsValidBarReviewSeveritySpec implements ContractSpecification<unknown> {
  isSatisfiedBy(candidate: unknown): boolean;
}

export class IsWithinAgentBoundsSpec
  implements ContractSpecification<{ readonly commandCount?: number; readonly byteLength?: number }> {
  constructor(bounds?: AgentProposalBoundsVO);
  isSatisfiedBy(candidate: { readonly commandCount?: number; readonly byteLength?: number }): boolean;
}
```

### Exact Port Additions — `web/src/editor/domain/ports.ts`

```ts
/** Stateless agent validation, proposed playback compilation & optional BYOK compose port (type alias preserves 15 export interfaces in ports.ts) */
export type AgentBridgePort = {
  validateReply(req: AgentBridgeValidateRequest): AgentValidationResult;
  compileProposedPlayback(
    proposedScore: ScoreDTO,
    options?: { readonly humanize?: boolean },
  ): AgentCompilePlaybackResult;
  composeWithByok?(req: AgentByokComposeRequest): Promise<ByokComposeResult>;
};

/** Provider-agnostic read-only bar-level review & crop overlay store port (type alias preserves 15 export interfaces in ports.ts) */
export type BarReviewOverlayPort = {
  getReviews(): BarReviewMap;
  setReviews(items: readonly BarReviewItem[]): BarReviewMap;
  clear(): void;
  subscribe(listener: (reviews: BarReviewMap) => void): () => void;
};
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `agent-contracts` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero npm dependencies; pure TypeScript only |
| **III. Config & Secrets** | `ByokConfigPolicyVO.empty()` enforces empty defaults, volatile memory, and redacted summaries |
| **VI. Stateless Processes** | `McpScoreBridgePort` models purely stateless calls with explicit `score` input per call |
| **IX. Disposability** | `BarReviewOverlayPort.subscribe` returns an explicit unsubscribe cleanup callback |
| **XI. Deterministic Agent Contracts** | Exact `AgentErrorVO` stages, `1..1024` command bounds, and `32 MiB` byte ceiling |

---

## 6. Domain Design Patterns & Behavioral Richness

Passive TypeScript interfaces in `agent.ts` serve strictly as immutable wire DTOs; every contract invariant lives inside behavioral domain classes (zero anemic `0`-method classes):

1. **Value Objects (`AgentErrorVO`, `AgentProposalBoundsVO`, `ByokConfigPolicyVO`):**
   - *Pull Precondition:* Command limits (`1..1024`), byte limits (`32 MiB`), error copy-back formatting, and BYOK redaction/clear-key invariants are shared across Waves 1B, 2, and 3; centralizing them avoids duplicated magic numbers and inconsistent boundary checks.
   - *Behavioral Richness:* Immutable frozen fields with validation, formatting, redaction, and safe key-clearing methods (`validateCommandCount`, `validateByteLength`, `isRetryableByAssistant`, `redactedSummary`, `withClearedKey`).
2. **`Specification<T>` (`ContractSpecification<T>` + `IsValidByokProtocolSpec`, `IsValidBarReviewSeveritySpec`, `IsWithinAgentBoundsSpec`):**
   - *Pull Precondition:* Multiple consumers validate protocol strings, bar-review severities, and payload bounds from untrusted JSON or UI inputs.
   - *Behavioral Richness:* Composable, side-effect-free 1-method predicates encapsulating allowlists and numeric boundary logic.
3. **Factory Constructors (`AgentErrorVO.create` / `fromDomainError` / `fromProtocolError`, `AgentProposalBoundsVO.of`, `ByokConfigPolicyVO.empty` / `fromConfig`):**
   - *Pull Precondition:* Prevents unvalidated or partially populated contract objects (such as negative bounds, blank error codes, or accidental persistent BYOK defaults).
4. **Consumer-Owned Segregated Ports (`McpScoreBridgePort`, `AgentBridgePort`, `BarReviewOverlayPort`):**
   - *Pull Precondition:* Breaks any direct dependency from `web/src/editor/**` to `web/src/core-client/**`, honors `ISP <= 4` methods per port, and preserves the exact `15` `export interface` ratchet in `web/src/editor/domain/ports.ts`.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/agent-contracts/06-software.md`, reject immediately if **any** of the following occur:

- `web/src/editor/domain/ports.ts` declares `AgentBridgePort` or `BarReviewOverlayPort` as `export interface` instead of `export type`, breaks the exact `15` `export interface` count in `valueObjects.test.ts`, exceeds `4` methods on any port, exceeds `500` lines, or introduces any `domainPurity.test.ts` banned token (even inside a comment).
- `web/src/contracts/agent.ts` or `web/src/contracts/__tests__/agentContracts.test.ts` imports anything from `web/src/core-client/**` or `web/src/editor/**` (violating `web_contracts` `allowed_imports: []` in `docs/ontology.cue`), or duplicates `class Rational`.
- Any DTO field name or `McpScoreBridgePort` signature drifts from `04a-trd-i-c4.md` Section 6.1 or `pkg/mcp/schemas.go` (for example renaming `tempoBpm`, `affectedMeasureIds`, `createdEventIds`, `ok: false` discriminants, or `customRulePackJson`).
- Core value objects (`AgentErrorVO`, `AgentProposalBoundsVO`, `ByokConfigPolicyVO`) are omitted or reduced to anemic `0`-method structs, or `ByokConfigPolicyVO.redactedSummary()` leaks `apiKey` bytes.
- Any forbidden secret token prefix or hardcoded commercial cloud URL appears anywhere in `web/src/contracts/**` or `web/src/editor/domain/ports.ts`.
- Any file outside the exclusive Wave 1A write scope is modified, or `npm --prefix web run typecheck`, `npm --prefix web run test`, or `bizwf ontology check --json` fails.

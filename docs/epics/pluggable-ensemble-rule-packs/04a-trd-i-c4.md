# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`pluggable-ensemble-rule-packs`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`), `02b-epic-prd.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` *(complete Arrange-mode linter rail, custom drawer, and Rehearse airgap spec frozen in `02b`)*, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [lint-rule-pack-core, cli-wasm-rule-pack-bridge, web-rule-pack-editor-ui]`  
> **Execution Waves:** `domain_waves: [lint-rule-pack-core:1, cli-wasm-rule-pack-bridge:2, web-rule-pack-editor-ui:3]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Arrangers can compose for choir, strings, and keyboard in Jiwa, yet the score checker only validates four-part choir voice rules and ignores other instruments. This architecture adds a pure, zero-float rule-pack engine in Wave 1, exposes command-line flags and a stateful browser bridge in Wave 2, and wires a pack selector with click-to-jump rows into the Arrange rail in Wave 3. All linting stays local and offline, preserves the clean rehearsal screen, and leaves the engraved score header for the next epic.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Three ordered waves: `lint-rule-pack-core` (1), `cli-wasm-rule-pack-bridge` (2), `web-rule-pack-editor-ui` (3) |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue` (`183` files, `0` diagnostics); `Diagnostic` stays in `lint.go` |
| **Zero-Float Core Engine** | `RulePack` uses exact `measure.Fraction` bounds; multi-staff and per-part tracks fix duplicate roles |
| **CLI & WASM Parity** | `--pack` and `--rules` flags match stateful WASM `listRulePacks` and `setRulePack` byte-for-byte |
| **ISP & Domain Purity** | `ports.ts` stays at `15` interfaces via `export type RulePackPort`; `editorSession.ts <= 490` LOC |
| **Goal Oracle Exit** | Advance `./scripts/goal-rule-packs-oracle.sh` from `2/7` (`28.57%`) to `6/7` (`85.71%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow arranger Maya (`1440×900`), a terminal script user, and singer Rafi through a fully offline rule-pack session:

1. **Inspect a clean choral baseline:** Maya opens *Abide With Me* and enters Arrange posture. `EditorShell.mount()` hydrates the built-in pack catalog (`choral`, `strings`, `keyboard`, `none`) via `listRulePacks()`, defaulting to `choral` with `0` issues and zero canvas halos.
2. **Switch ensemble packs without re-engraving:** Maya changes `rule-pack-select` to `strings`, `keyboard`, and `none`. Each switch calls `setRulePack` atomically in WASM, refreshes `diagnostics`, and emits `RenderOverlay` with zero Verovio re-renders.
3. **Fail closed on malformed custom JSON:** Maya selects **Custom JSON…**, pastes a pack with an empty `id`, and clicks **Apply JSON**. `ParseRulePackJSON` rejects the payload with a typed `DomainError`, leaving the previous active pack untouched while showing an inline error and preserving Maya's draft.
4. **Apply custom soprano bounds and click-to-jump:** Maya caps soprano at MIDI `60..64` and clicks **Apply JSON**. High soprano notes immediately display tessitura halos and clickable rows; clicking the first row dispatches `JumpToDiagnostic`, selecting `eventIds[0]`, scrolling to the note, and focusing the canvas.
5. **Rehearse cleanly and lint in CI:** Rafi presses `\` to enter Rehearse posture, clearing `.jiwa-linter-rail` to `hidden = true` with `0` child nodes. In parallel, CI runs `jiwa-cli lint --pack choral -` and gets byte-identical JSON to WASM.

### Non-Negotiable Architectural Invariants

- **Strict ontology compliance (`docs/ontology.cue`):** Keep `docs/ontology.cue` untouched (`183` files, `0` diagnostics). Keep `Diagnostic` and `ChoralLinter` canonically in `pkg/core/lint/lint.go`, keep `pkg/core/lint` stdlib-only with zero `float32`/`float64`, and keep `web_editor` importing only `web_contracts`.
- **Frozen `15`-interface ISP ratchet (`valueObjects.test.ts`):** `web/src/editor/domain/ports.ts` must keep strictly `15` `export interface` blocks with at most `4` methods each. Declare `RulePackPort` as an `export type` alias matching `TimbreStoragePort`.
- **Pure domain LOC ceiling (`domainPurity.test.ts`):** Every non-test file in `web/src/editor/domain/*.ts` must stay `<= 500` lines with zero DOM, browser, WASM, or Verovio tokens. Extract rule-pack transitions into `rulePackPolicy.ts` (~55 LOC) so `editorSession.ts` stays below `490` lines.
- **WASM gzip & latency budgets (`gate2Parity.test.ts`):** Keep the unstripped `GOOS=js GOARCH=wasm` binary strictly under `2.5 MB` (`2,621,440` B) gzipped (avoid importing `regexp`) and keep *Abide With Me* hot-edit linting under `1.0 ms`.
- **Charter path guardrails (hard proof gate):** Restrict edits strictly to `pkg/core/lint/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, and `docs/epics/**`. Never touch `pkg/core/score/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1 of `rule-packs-and-engraved-header`, `jiwa` generalizes its local symbolic linter from hardcoded SATB rules to pluggable ensemble rule packs across the pure Go library, native CLI, browser WASM engine, and Arrange-only side rail.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Maya (Ensemble Arranger)** | End User | Switches packs, validates custom JSON, clicks diagnostics in Arrange mode |
| **CLI / Agent Pipeline User** | Local Automation | Runs `jiwa-cli lint --pack` or `--rules` on stdin or score files |
| **Rafi (Rehearsing Singer)** | End User | Rehearses offline with `0` visible linter rail nodes or halos |
| **Local Filesystem & Stdio** | Runtime Host | Supplies `.jiwa.json` and `--rules` files; receives compact JSON output |
| **Frozen Local Engines** | Read-Only Upstream | `pkg/core/score`, `docs/ontology.cue`, Verovio, WebAudio stay untouched |
| **Verification & Oracle Gates** | Quality Harness | Certifies Go race tests, Vitest, Playwright E2E, and `6/7` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes across **three sequentially ordered bounded domains** (`domains: [lint-rule-pack-core, cli-wasm-rule-pack-bridge, web-rule-pack-editor-ui]`, `domain_waves: [lint-rule-pack-core:1, cli-wasm-rule-pack-bridge:2, web-rule-pack-editor-ui:3]`), matching the natural compilation boundary from pure Go core to CLI/WASM bridges to the TypeScript web application.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Rule-pack evaluation is a pure deterministic function (`Score + RulePack -> []Diagnostic`) and pack switching is a single atomic swap with fail-closed validation, not a multi-stage cross-domain lifecycle, so `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix (Ordered Wave 1 -> Wave 2 -> Wave 3)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`lint-rule-pack-core` (Wave 1)** | `pkg/core/lint/rulepack.go`, `pkg/core/lint/lint.go`, `pkg/core/lint/lint_test.go` | `pkg/core/measure`, `pkg/core/note`, `pkg/core/score`, `pkg/core/purity_test.go` | `pkg/core/score/**`, `cmd/**`, `web/**`, protected paths |
| **`cli-wasm-rule-pack-bridge` (Wave 2)** | `cmd/jiwa-cli/{main,main_test}.go`, `cmd/jiwa-wasm/{main,protocol,protocol_test}.go` | Wave 1 `pkg/core/lint` exports on `main`, `pkg/core/session`, `pkg/core/score` | `pkg/core/**`, `web/**`, protected paths |
| **`web-rule-pack-editor-ui` (Wave 3)** | `web/src/contracts/{lint,ports,index}.ts`, `web/src/core-client/{types,wasmClient}.ts`, `web/src/core-client/__tests__/wasmClient.test.ts`, `web/src/editor/domain/{actions,effects,ports,rulePackPolicy,editorSession}.ts`, `web/src/editor/domain/__tests__/valueObjects.test.ts`, `web/src/editor/adapters/{choralLinterRailView,editorShell}.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/{fakes,editorShell.test}.ts`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/e2e/rule-packs-and-header.spec.ts` | Wave 2 `jiwa-cli` and `jiwa-core.wasm` exports on `main`, `gate2Parity.test.ts`, `domainPurity.test.ts` | `pkg/core/**`, `cmd/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/index.html`, protected paths |

### Rationale for Ordered 3-Wave Execution

1. **Strict compile-time dependency chain:** Wave 2 (`cmd/jiwa-cli` and `cmd/jiwa-wasm`) imports `RulePack`, `DefaultRulePackRegistry`, `ParseRulePackJSON`, `AnalyzeWithPack`, and `Diagnostic.RulePackID` from Wave 1. Wave 3's `gate2Parity.test.ts`, rebuilt `web/public/jiwa-core.wasm`, and Playwright E2E depend on Wave 2's live CLI flags and WASM `listRulePacks`/`setRulePack` exports on `main`.
2. **Zero file overlap across domains:** Every Go package, CLI/WASM binary, TypeScript contract, domain policy, UI adapter, and E2E spec belongs to exactly one bounded domain.
3. **Incremental oracle progression:** Wave 1 turns Oracle Checks 1 and 2 green; Wave 2 turns Checks 3 and 4 green; Wave 3 turns Checks 5 and 6 green (`6/7`, `85.71%`).

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Protected Path & Full Compliance)

`docs/ontology.cue` is a protected path under the goal charter and currently passes with zero diagnostics (`183` checked files). Every new symbol fits cleanly inside existing declared domain boundaries without modifying `docs/ontology.cue`.

| Ontology Domain | Declared `allowed_imports` | Epic 1 Architectural Compliance |
| :--- | :--- | :--- |
| **`lint`** (`pure: true`) | `["measure", "note", "score"]` | Adds `rulepack.go`; keeps `Diagnostic` and `ChoralLinter` in `lint.go`; stdlib-only, zero `float64` |
| **`web_contracts`** | `[]` | Adds pure type DTOs (`RulePackSummary`, `SetRulePackRequest`, `SetRulePackResult`) and `ScoreCorePort` methods |
| **`web_core_client`** | `["web_contracts"]` | Extends `WasmMethod` and `WasmScoreCoreClient` with `listRulePacks` and `setRulePack` |
| **`web_editor`** | `["web_contracts"]` | Declares `export type RulePackPort`, adds `rulePackPolicy.ts`, wires rail; imports only `web_contracts` |
| **`web/src/main.ts`** | Composition root | Injects `coreRulePacks: core` into `EditorShellDeps` without coupling `web_editor` to `web_core_client` |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** Rule-pack validation and multi-staff/per-part score analysis live purely in `pkg/core/lint` (`Score + RulePack -> []Diagnostic`). Filesystem/stdin I/O stays in `cmd/jiwa-cli`, mutable `activePack` session state stays in `cmd/jiwa-wasm/protocol.go`, and DOM/focus/scroll mutations stay inside `web/src/editor/adapters/`.
- **Deep modules & cognitive ceilings:** Break `AnalyzeWithPack`, `ParseRulePackJSON`, and CLI flag parsing into cohesive helpers (`<= 50` LOC per function, `<= 3` nesting depth, flat guard clauses). Split web rule-pack state logic into `rulePackPolicy.ts` (~55 LOC) to keep `editorSession.ts` well under `500` LOC.
- **Consumer-owned ports & ISP (`<= 4` methods):** `RulePackPort` exposes `2` methods (`listRulePacks`, `setRulePack`) as a `type` alias in `ports.ts`, honoring the `15`-interface static ratchet and keeping tests decoupled via `FakeCore`.
- **Parse-don't-validate at boundaries:** `ParseRulePackJSON` normalizes raw JSON into a validated `RulePack` value object (canonical reduced `measure.Fraction`, `builtIn: false`, validated `PartRole` keys and MIDI ranges) before evaluation or state replacement.

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Wave 1 Domain: `lint-rule-pack-core` (`pkg/core/lint`)

#### A. RulePack Schema, Built-In Registry & Parser (`pkg/core/lint/rulepack.go`)

```go
package lint

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/score"
)

const (
	PackIDChoral   = "choral"
	PackIDStrings  = "strings"
	PackIDKeyboard = "keyboard"
	PackIDNone     = "none"

	MaxRulePackJSONBytes = 64 << 10 // 64 KiB
	MaxRulePackRanges    = 32
)

type PartRangeRule struct {
	MinMIDI        int               `json:"minMidi"`
	MaxMIDI        int               `json:"maxMidi"`
	StrainMIDI     *int              `json:"strainMidi,omitempty"`     // nil or -1 disables strain
	StrainDuration *measure.Fraction `json:"strainDuration,omitempty"` // default 3/4 when StrainMIDI set
}

type VoiceLeadingConfig struct {
	ParallelFifths  bool             `json:"parallelFifths"`
	ParallelOctaves bool             `json:"parallelOctaves"`
	VoiceCrossing   bool             `json:"voiceCrossing"`
	RoleOrder       []score.PartRole `json:"roleOrder,omitempty"`
}

type RulePack struct {
	ID           string                         `json:"id"`
	Name         string                         `json:"name"`
	Description  string                         `json:"description,omitempty"`
	BuiltIn      bool                           `json:"builtIn"`
	Ranges       map[score.PartRole]PartRangeRule `json:"ranges"`
	VoiceLeading VoiceLeadingConfig             `json:"voiceLeading"`
}

type RulePackSummary struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	BuiltIn     bool   `json:"builtIn"`
}

type RulePackRegistry struct { /* ordered immutable built-in packs */ }

func DefaultRulePackRegistry() *RulePackRegistry
func (r *RulePackRegistry) List() []RulePackSummary // canonical order: choral, strings, keyboard, none
func (r *RulePackRegistry) Get(id string) (RulePack, bool)
func (p RulePack) Summary() RulePackSummary
func ParseRulePackJSON(raw []byte) (RulePack, error)
```

| Built-In Pack ID | Display Name | Ranges (Sounding MIDI) | Voice-Leading Rules |
| :--- | :--- | :--- | :--- |
| **`choral`** | `Choral (SATB)` | S `60..79` (strain `79` `3/4`), A `55..74`, T `48..67` (strain `67` `3/4`), B `41..62` | Parallels + crossing enabled; order `[soprano, alto, tenor, bass]` |
| **`strings`** | `Strings` | Violin `55..100`, Viola `48..84`, Cello `36..76` | Parallels + crossing enabled; order `[violin, viola, cello]` |
| **`keyboard`** | `Keyboard` | Piano `21..108`, Organ `36..96` | All voice-leading checks disabled (chordal octaves/fifths idiomatic) |
| **`none`** | `None (Off)` | Empty map | All checks disabled; fast-path returns `[]Diagnostic{}` |

- **Fail-closed `ParseRulePackJSON` contract:**
  - Reject empty input (`ErrInvalidScore`) and `len(raw) > 64 KiB` (`ErrPayloadTooLarge`).
  - Decode via `json.NewDecoder` with `DisallowUnknownFields()`, verify trailing EOF, and run a lightweight token scan rejecting duplicate object keys at any nesting level (`ErrInvalidScore`).
  - Validate `id` (non-empty, trimmed equals raw, `<= 64` chars, strictly ASCII `[a-zA-Z0-9._-]`, `ErrInvalidTarget`), `name` (`<= 128` chars, default to `id` when blank), `description` (`<= 512` chars), and `len(ranges) <= 32`.
  - Validate every `ranges` key with `role.IsValid()` (`ErrInvalidTarget`), `0 <= minMidi <= maxMidi <= 127` (`ErrOutOfRange`), `strainMidi` nil or `-1` (normalized to nil) or within `[minMidi, maxMidi]` (`ErrOutOfRange`), and `strainDuration` valid positive fraction (`num > 0`, `den > 0`, reduced via `measure.NewFraction`, `ErrInvalidDuration`).
  - Validate every `voiceLeading.roleOrder` entry with `role.IsValid()` and reject duplicates (`ErrInvalidTarget`). Always force `pack.BuiltIn = false`.

#### B. Multi-Staff & Per-Part Analysis (`pkg/core/lint/lint.go`)

```go
type Diagnostic struct {
	ID         string       `json:"id"`
	Code       LintCode     `json:"code"`
	Severity   LintSeverity `json:"severity"`
	Message    string       `json:"message"`
	EventIDs   []string     `json:"eventIds"`
	PartIDs    []string     `json:"partIds"`
	MeasureID  string       `json:"measureId"`
	RulePackID string       `json:"rulePackId,omitempty"`
	mIdx       int
	startBeat  measure.Fraction
}

func AnalyzeWithPack(s *score.Score, pack RulePack) []Diagnostic
// ChoralLinter{}.Analyze(s) delegates to AnalyzeWithPack(s, builtinChoralPack)
```

- **Multi-staff & multi-voice coverage:** Inspect all staves (`p.Staves`) and all voices (`m.Voices`) of parts matching `pack.Ranges[p.Role]` using concert sounding MIDI (`writtenMIDI + p.Transpose.Semitones()`), coalescing ties per `(eventID, writtenMIDI)`.
- **Per-part ordered tracks (fixes duplicate-role bug):** Build an ordered slice of `(role, roleRank, partIdx, staffIdx, spans)` tracks for parts whose role appears in `pack.VoiceLeading.RoleOrder`, sorted stably by `(roleRank, partIdx, staffIdx)`. Each track maintains its own strictly sorted beat timeline so binary search (`leadSpanAt`) never corrupts on Violin I + Violin II or `SSAATTBB` divisi.
- **Unique chord diagnostic IDs & `RulePackID`:** Deduplicate range violations per `(code, headEventID)` keeping the most extreme offending pitch (highest for `TESSITURA_HIGH`/`TESSITURA_STRAIN`, lowest for `TESSITURA_LOW`) so `makeDiag` hashes remain unique on chords. Stamp `RulePackID: pack.ID` on every emitted diagnostic, preserve `0` diagnostics on *Abide With Me* under `choral`, and avoid per-call map/pack allocations on the hot `choral` path.

---

### 5.2 Wave 2 Domain: `cli-wasm-rule-pack-bridge` (`cmd/jiwa-cli`, `cmd/jiwa-wasm`)

#### A. CLI Flag & Output Parity Contract (`cmd/jiwa-cli/main.go`)

- **Supported syntax:** `jiwa-cli lint [--pack <id> | --pack=<id> | --rules <path> | --rules=<path>] [--] <score-path | ->` with flags accepted before or after the score target.
- **Default & `none` fast-path:** Omitting both flags defaults to `choral`. `--pack none` outputs `[]\n`.
- **Fail-closed error contract:** Reject mutually exclusive `--pack` and `--rules`, repeated flags, unknown flags, missing flag values, extra positional arguments, `--rules - -`, unknown built-in pack IDs, unreadable rules files, and invalid JSON packs with compact `DomainError` JSON on `stderr` and exit code `1`.
- **Exact JSON parity:** Encode lint output with a `json.Encoder` configured with `SetEscapeHTML(false)` (matching `cmd/jiwa-wasm/protocol.go`) and normalize `nil` slices to `[]lint.Diagnostic{}` so `>=` in `TESSITURA_STRAIN` messages never escapes to `\u003e=`.

#### B. Stateful WASM Bridge Contract (`cmd/jiwa-wasm/main.go`, `cmd/jiwa-wasm/protocol.go`)

```go
const MaxRulePackBytes = 1 << 20 // 1 MiB JS->WASM guard

type SetRulePackRequest struct {
	PackID     string `json:"packId,omitempty"`
	CustomJSON string `json:"customJson,omitempty"`
}

type SetRulePackResponse struct {
	Ok          bool                 `json:"ok"`
	ActivePack  lint.RulePackSummary `json:"activePack"`
	Diagnostics []lint.Diagnostic    `json:"diagnostics"`
	Error       *score.DomainError   `json:"error,omitempty"`
}
```

| Export on `globalThis.__jiwaCore` | Request / Guard | Behavior & Failure Mode |
| :--- | :--- | :--- |
| **`listRulePacks()`** | Zero args | Returns compact JSON array of `lint.RulePackSummary` (`builtIn` camelCase); `"[]"` if disposed |
| **`setRulePack(reqJson)`** | String arg, `<= 1 MiB`, guard `js.TypeUndefined`/`js.TypeNull` | Validates strictly one of `packId` or `customJson`; fails closed (`{ok:false, activePack, diagnostics, error}`) without mutating `h.activePack`; updates `h.activePack` on success and returns recomputed diagnostics |
| **`lint(optPackArg?)`** | Optional string (`packId` or JSON); guard `js.TypeUndefined`/`js.TypeNull` | When omitted/blank, evaluates `h.activePack`; when supplied, performs stateless one-off evaluation without mutating `h.activePack` |
| **Session mutations & reset** | `Dispatch`, `Undo`, `Redo`, `LoadJSON`, `ImportMusicXML`, `DecodeRehearsalLink`, `NewPreset`, `ParseDslAndApply` | `nonNilDiagnostics()` evaluates `lint.AnalyzeWithPack(snap, h.activePack)`. `NewSession()` resets `h.activePack` to `choral`. |

- **WASM size invariant:** Reuse existing `encoding/json`, `bytes`, `strings`, `sort`, `strconv`, and `fmt` packages; never import `regexp`. Verify unstripped `GOOS=js GOARCH=wasm` binary stays strictly `< 2.5 MB` (`2,621,440` B) gzipped.

---

### 5.3 Wave 3 Domain: `web-rule-pack-editor-ui` (`web/src/**`, `web/e2e/**`)

#### A. Shared Contracts & WASM Client (`web/src/contracts/`, `web/src/core-client/`)

```ts
// web/src/contracts/lint.ts (re-exported via web/src/contracts/index.ts)
export interface LintDiagnostic {
  readonly id: string;
  readonly code: LintCode;
  readonly severity: LintSeverity;
  readonly message: string;
  readonly eventIds: readonly string[];
  readonly partIds: readonly string[];
  readonly measureId: string;
  readonly rulePackId?: string;
}

export interface RulePackSummary {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly builtIn: boolean;
}

export type SetRulePackRequest =
  | { readonly packId: string }
  | { readonly customJson: string };

export type SetRulePackResult =
  | {
      readonly ok: true;
      readonly activePack: RulePackSummary;
      readonly diagnostics: readonly LintDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly activePack: RulePackSummary;
      readonly diagnostics: readonly LintDiagnostic[];
      readonly error: DomainError;
    };
```

- Extend `ScoreCorePort` in `web/src/contracts/ports.ts` with `listRulePacks(): readonly RulePackSummary[];` and `setRulePack(req: SetRulePackRequest): SetRulePackResult;`.
- Extend `WasmMethod` in `web/src/core-client/types.ts` with `"listRulePacks" | "setRulePack"` and implement both methods on `WasmScoreCoreClient` in `web/src/core-client/wasmClient.ts`.

#### B. ISP-Safe Port, Pure Policy & Session State (`web/src/editor/domain/`)

```ts
// web/src/editor/domain/ports.ts (type alias preserves strictly 15 export interface blocks)
export type RulePackPort = {
  listRulePacks(): readonly RulePackSummary[];
  setRulePack(req: SetRulePackRequest): SetRulePackResult;
};
```

- **Snapshot fields (`actions.ts`):** Add `availableRulePacks: readonly RulePackSummary[]`, `activeRulePack: RulePackSummary`, `rulePackCustomOpen: boolean`, `rulePackCustomDraft: string`, and `rulePackError: string | null`.
- **Actions & Effects (`actions.ts`, `effects.ts`):**
  - Actions: `HydrateRulePacks`, `SelectRulePack`, `OpenCustomRulePackDrawer`, `UpdateCustomRulePackDraft`, `ApplyCustomRulePackJson`, `CancelCustomRulePack`, `RulePackApplied`, `RulePackFailed`, `JumpToDiagnostic`.
  - Effect: `{ readonly type: "ApplyRulePack"; readonly request: SetRulePackRequest }`.
- **Pure policy extraction (`rulePackPolicy.ts`, ~55 LOC):** Encapsulate default `choral` summary, pack hydration, drawer open/draft/cancel, apply/error transitions, and `JumpToDiagnostic` cursor/selection lookup (via `CursorPosition.findEventById`, emitting `RenderOverlay`, `ScrollEventIntoView`, `FocusCanvas`) so `editorSession.ts` stays `<= 490` LOC. `RulePackApplied` emits `RenderOverlay` and `AnnouncePolite` without re-engraving.

#### C. Composition Root, Shell Coordinator & Arrange-Only Linter Rail (`web/src/main.ts`, `web/src/editor/adapters/`)

- **Composition root & optional shell dep:** Wire `coreRulePacks: core` in `web/src/main.ts` and add `readonly coreRulePacks?: RulePackPort;` (optional so `timbre.test.ts` remains unaffected) to `EditorShellDeps`.
- **Mount hydration & effect execution (`editorShell.ts`):** After `coreLife.init()` in `EditorShell.mount()`, if `deps.coreRulePacks` is provided, call `listRulePacks()` and dispatch `HydrateRulePacks`. Handle `ApplyRulePack` by calling `deps.coreRulePacks.setRulePack(effect.request)` and dispatching `RulePackApplied` or `RulePackFailed`. Pass `{ dispatch: (a) => this.dispatch(a) }` into `new ChoralLinterRailView(...)`.
- **Persistent Arrange-only DOM (`choralLinterRailView.ts`):**
  - Keep constructor deps optional (`constructor(deps: ChoralLinterRailDeps = {})`) for backward compatibility with `chromeViews.test.ts`.
  - When `snap.posture !== "arrange" || !snap.score`, set `root.hidden = true` and `root.replaceChildren()` (`0` child nodes in Rehearse).
  - While in Arrange posture with a score, keep persistent `headerEl`, `selectEl` (`data-testid="rule-pack-select"` with options `choral`, `strings`, `keyboard`, `none`, `custom`), `customDrawerEl` (`rule-pack-custom-drawer` containing `rule-pack-custom-json` `<textarea>`, `rule-pack-apply-btn`, `rule-pack-cancel-btn`, `rule-pack-error` `role="alert"`), `editCustomBtn` (`rule-pack-edit-custom-btn`), and `listEl` attached so pointer hover and playhead ticks never destroy focus inside the custom JSON textarea.
  - Render diagnostic rows as native `<button type="button" class="jiwa-linter-item" data-testid="linter-item">` with `data-lint-code`, `data-event-id`, and `.is-selected` highlight, dispatching `JumpToDiagnostic` on click.
- **Playwright E2E (`web/e2e/rule-packs-and-header.spec.ts`):** Wrap Epic 1 assertions in `test.describe("Rule Packs & Linter Rail", ...)` so Epic 2 can append its sibling header suite cleanly without touching Epic 1 tests.

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Goal Oracle Progress** | `6/7` (`85.71%`) | `0` regressions on Checks 1–6 | `AC-12` |
| **WASM Gzip Size** | `~2.01 MiB` | `< 2.50 MiB` (`2,621,440` B) | `AC-5` |
| **Hot-Edit Lint SLA** | `< 0.5 ms` | `< 1.0 ms` on *Abide With Me* | `AC-2` |
| **Purity & ISP Ratchets** | `0` floats, `<= 490` LOC, `15` ports | `0` floats, `<= 500` LOC, `15` interfaces (`<= 4` methods) | `AC-1`, `AC-7` |
| **Offline & Rehearse Airgap** | `0` HTTP requests, `0` rail nodes | `0` console/page/network errors | `AC-9`, `AC-11` |

### Ordered Verification Sequence (Wave 1 -> Wave 2 -> Wave 3 -> Certification)

1. **Wave 1 Gate (`lint-rule-pack-core`, `AC-1`–`AC-3`):**
   - `go test -race -count=1 ./pkg/core/...` passes with zero `float64` in non-test `pkg/core/lint/*.go` and `pkg/core/score/*.go`, `0` diagnostics on *Abide With Me* under `choral`, multi-staff Piano/Organ and duplicate-role String Quartet / SSAATTBB tests, and fail-closed `ParseRulePackJSON` tests.
   - `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics).
2. **Wave 2 Gate (`cli-wasm-rule-pack-bridge`, `AC-4`–`AC-6`):**
   - `go test -race -count=1 ./cmd/...` passes covering `--pack`/`--rules` flag permutations, fail-closed errors, `SetEscapeHTML(false)` output, stateful `BridgeHandler`, `js.TypeUndefined` guards, and `1 MiB` cap.
   - `GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` compiles strictly below `2.5 MB` gzipped.
3. **Wave 3 Gate (`web-rule-pack-editor-ui`, `AC-7`–`AC-11`):**
   - `npm --prefix web run typecheck && npm --prefix web run test` passes including `valueObjects.test.ts` (`15` interfaces), `domainPurity.test.ts` (`<= 500` LOC), `gate2Parity.test.ts` (byte-identical CLI↔WASM JSON), `wasmClient.test.ts`, `chromeViews.test.ts`, and `editorShell.test.ts`.
   - Rebuild gitignored `web/public/jiwa-core.wasm`, run `npm --prefix web run build`, and certify `npm --prefix web run test:e2e -- e2e/rule-packs-and-header.spec.ts` offline at `1440×900`.
4. **Final Epic Certification Gate (Stage 7, `AC-12`):**
   - `./scripts/goal-rule-packs-oracle.sh` passes **`6/7` checks (`BIZWF_ORACLE_METRIC=85.71`)** with every tracked file inside Charter Allowed Paths.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `pluggable-ensemble-rule-packs` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new Go or npm dependencies (stdlib JSON only, no `regexp` or JSON-schema libs) |
| **Config & Backing Services (III, IV)** | Zero servers, credentials, or external network calls; rule packs are local built-ins or inline user JSON |
| **Stateless Core & Isolated State (VI)** | `pkg/core/lint` is 100% pure (`Score + RulePack -> []Diagnostic`); active pack lives only in `BridgeHandler` |
| **Dev/Prod & CLI/WASM Parity (V, X)** | Identical Go lint engine in CLI and WASM; `SetEscapeHTML(false)` enforces byte-identical JSON output |
| **Agentic & Deterministic Contracts (XI)** | Stable `data-testid` selectors (`rule-pack-select`, `rule-pack-error`, `linter-item`), typed `DomainError` JSON |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | `pkg/core/lint` stays stdlib-only, zero `float64`, exact `measure.Fraction`, dual-target CLI + WASM; `pkg/core/score` untouched |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; rule packs flow through `ScoreCorePort`/`RulePackPort`; `web_editor` imports only `web_contracts` |
| **1.3 Delegated Engraving & Hashing** | **PASS** | Zero custom engraving or *notasi angka* footprint; `?v=<sha256>` WASM cache-busting untouched |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/pluggable-ensemble-rule-packs/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Go `-race` suite, CLI↔WASM parity, TS typecheck/Vitest/ISP/purity tests, real Demo E2E (`g.note > 20`), and `6/7` oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **three ordered waves**:

1. **Wave 1 — `domains/lint-rule-pack-core/` (`pkg/core/lint/{rulepack,lint,lint_test}.go`):**
   - Implement `RulePack`, `PartRangeRule`, `VoiceLeadingConfig`, `RulePackSummary`, `RulePackRegistry`, `DefaultRulePackRegistry()` (`choral`, `strings`, `keyboard`, `none`), and fail-closed `ParseRulePackJSON` (`<= 64 KiB`, `DisallowUnknownFields`, duplicate-key rejection, strict ID/MIDI/strain/rational checks, `builtIn: false` normalization) with zero `float32`/`float64`.
   - Extend `Diagnostic` with `RulePackID string` (`json:"rulePackId,omitempty"`) in `lint.go`, implement `AnalyzeWithPack` across all staves/voices with per-part ordered tracks `(roleRank, partIdx, staffIdx)` and per-`(code, headEventID)` chord deduplication, keep `ChoralLinter{}.Analyze` delegating to immutable `choral` pack (`0` diagnostics on *Abide With Me*), and verify `go test -race -count=1 ./pkg/core/...` plus `bizwf ontology check --json`.
2. **Wave 2 — `domains/cli-wasm-rule-pack-bridge/` (`cmd/jiwa-cli/{main,main_test}.go`, `cmd/jiwa-wasm/{main,protocol,protocol_test}.go` — begins after Wave 1 merges onto `main`):**
   - Upgrade `jiwa-cli lint` with a hand-rolled flag loop supporting `--pack`/`--rules` before or after `<path|->`, `--`, fail-closed `DomainError` JSON on `stderr` + exit `1`, and `SetEscapeHTML(false)` JSON encoding (`[]` on `none`).
   - Store `registry` and `activePack` (default `choral`, reset on `NewSession`) on `BridgeHandler`, wire `nonNilDiagnostics()` to `AnalyzeWithPack`, export `listRulePacks()` and `setRulePack(reqJson)` (with `1 MiB` and `js.TypeUndefined`/`js.TypeNull` guards and fail-closed atomicity) plus optional `lint(optPackArg?)`, and verify `go test -race -count=1 ./cmd/...` plus `< 2.5 MB` gzipped WASM size.
3. **Wave 3 — `domains/web-rule-pack-editor-ui/` (`web/src/**`, `web/e2e/rule-packs-and-header.spec.ts` — begins after Wave 2 merges onto `main`):**
   - Extend `web/src/contracts/{lint,ports,index}.ts` and `web/src/core-client/{types,wasmClient}.ts` with camelCase `RulePackSummary` (`builtIn`), `SetRulePackRequest`/`Result`, `LintDiagnostic.rulePackId?`, `listRulePacks`, and `setRulePack`.
   - Add `export type RulePackPort` in `ports.ts` (strictly `15` interfaces), pure `rulePackPolicy.ts` (~55 LOC keeping `editorSession.ts <= 490` LOC), `JumpToDiagnostic` + pack actions/effects, `coreRulePacks: core` in `web/src/main.ts`, mount hydration and `ApplyRulePack` in `editorShell.ts`, and persistent Arrange-only `ChoralLinterRailView` (`rule-pack-select`, custom drawer, clickable `<button>` rows, `0` Rehearse nodes).
   - Rebuild gitignored `web/public/jiwa-core.wasm` + `web/dist`, add `web/e2e/rule-packs-and-header.spec.ts` (`test.describe("Rule Packs & Linter Rail", ...)`), and certify `go test -race -count=1 ./pkg/core/... ./cmd/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `bizwf ontology check --json`, Playwright E2E, and **`6/7` (`85.71%`)** `./scripts/goal-rule-packs-oracle.sh`.

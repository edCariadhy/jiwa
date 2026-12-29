# 01. Destination Document — `pluggable-ensemble-rule-packs`

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, `.bizwf/goals/rule-packs-and-engraved-header/charter.md`, Vertical Epic 1 of 2)  
> **Workflow Track:** `--type swe` (multi-domain vertical slice across pure Go `pkg/core/lint`, CLI `cmd/jiwa-cli`, WASM bridge `cmd/jiwa-wasm`, TypeScript contracts/core-client/editor UI `web/src/**`, and Playwright E2E `web/e2e/**`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `rule-packs-and-engraved-header` (`.bizwf/goals/rule-packs-and-engraved-header/charter.md`)
- **Rationale:** Implements the complete vertical slice for Pluggable Ensemble Rule Packs across `pkg/core/lint`, `cmd/jiwa-cli`, `cmd/jiwa-wasm`, and `web/src` + `web/e2e`, unlocking 4 of the 5 remaining oracle checks (`2/7 -> 6/7`, `28.57% -> 85.71%`) while keeping WASM exports and TypeScript client contracts aligned in a single cohesive epic and leaving Epic 2 cleanly scoped to the MuseScore-style Engraved Score Header.

## Target Paths

- `pkg/core/lint/rulepack.go`
- `pkg/core/lint/lint.go`
- `pkg/core/lint/lint_test.go`
- `cmd/jiwa-cli/main.go`
- `cmd/jiwa-cli/main_test.go`
- `cmd/jiwa-wasm/main.go`
- `cmd/jiwa-wasm/protocol.go`
- `cmd/jiwa-wasm/protocol_test.go`
- `web/src/contracts/lint.ts`
- `web/src/contracts/ports.ts`
- `web/src/contracts/index.ts`
- `web/src/core-client/types.ts`
- `web/src/core-client/wasmClient.ts`
- `web/src/core-client/__tests__/wasmClient.test.ts`
- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/ports.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/adapters/choralLinterRailView.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/__tests__/fakes.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/src/styles/editor.css`
- `web/e2e/rule-packs-and-header.spec.ts`

## Verification Criteria

- `go test -race -count=1 ./pkg/core/... ./cmd/...` passes with zero `float64` in non-test `pkg/core/lint/*.go` and `pkg/core/score/*.go`, exporting `RulePack`, `DefaultRulePackRegistry` (`choral`, `strings`, `keyboard`, `none`), `ParseRulePackJSON` (fail-closed on empty ID, out-of-range MIDI, `min > max`), optional `Diagnostic.RulePackID`, and `0` diagnostics on `Abide With Me` under `choral` pack.
- `jiwa-cli lint --pack choral|strings|keyboard|none` and `--rules <path.json>` succeed on stdin/file scores, emit valid JSON diagnostic arrays (`[]` for `none`), and fail closed on invalid pack IDs or invalid custom JSON rule packs.
- `cmd/jiwa-wasm` exports `listRulePacks` and `setRulePack` (plus lint pack evaluation), compiles with `GOOS=js GOARCH=wasm` below `2.5 MB` gzipped, and passes `cmd/jiwa-wasm` protocol tests.
- `npm --prefix web run typecheck && npm --prefix web run test` pass, covering rule-pack selection state, custom JSON validation error feedback, and click-to-jump diagnostic rows.
- After rebuilding `web/public/jiwa-core.wasm` (gitignored), headless Playwright (`1440x900`) `web/e2e/rule-packs-and-header.spec.ts` passes: opens `Abide With Me`, switches to Arrange posture, verifies `[data-testid="rule-pack-select"]` lists `choral`, `strings`, `keyboard`, `none` (and custom JSON trigger), switches packs cleanly with zero console/page errors, and verifies Rehearse posture renders `0` visible `.jiwa-linter-rail` nodes.
- `./scripts/goal-rule-packs-oracle.sh` passes `6/7` checks (`check:go-core-zero-regression`, `check:rule-pack-engine-and-json-validation`, `check:cli-lint-pack-flags`, `check:wasm-rule-pack-bridge`, `check:web-typecheck-and-unit-tests`, `check:e2e-rule-pack-selector-and-rehearse-airgap`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/lint/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
`jiwa` now supports multiple ensemble presets (`SATB`, `SSAATTBB`, String Quartet, Piano, Organ, and transposing instruments), yet its linter remains hardcoded to SATB vocal rules:
1. **Hardcoded Vocal-Only Engine (`pkg/core/lint/lint.go`):** `ChoralLinter.Analyze` skips every part where `!p.IsVocal()`, inspects only `p.Staves[0]`, and hardcodes `satbTessitura` plus SATB voice-crossing/parallel-interval pairs. String quartets (`violin`, `viola`, `cello`), keyboards (`piano`, `organ`), and custom arranger rules receive zero lint feedback, and users cannot silence linting (`none`) or supply custom JSON rule packs.
2. **Rigid CLI & WASM Interfaces (`cmd/jiwa-cli`, `cmd/jiwa-wasm`):** `jiwa-cli lint` ignores flags (`--pack`, `--rules`) and always invokes `ChoralLinter{}`. `BridgeHandler` in `cmd/jiwa-wasm` has no `listRulePacks` or `setRulePack` exports and hardcodes `lint.ChoralLinter` inside `nonNilDiagnostics()`.
3. **Passive Linter Rail UI (`web/src/editor/adapters/choralLinterRailView.ts`):** The Arrange-posture linter rail displays static, non-clickable text rows with no rule-pack selector, no custom JSON rule-pack input/error feedback, and no click-to-jump navigation to the offending `eventId`.

### Target Outcome & Measurable Exit Criteria
Deliver a **deterministic, zero-float, notation-agnostic Pluggable Ensemble Rule Pack engine** across Go core, CLI, WASM, and the Arrange-posture Linter Rail, advancing `./scripts/goal-rule-packs-oracle.sh` from **`2/7` (`28.57%`) to `6/7` (`85.71%`)** while keeping `Abide With Me` at `0` diagnostics under `choral` and preserving the Rehearse-posture zero-node airgap.

- **Measurable Exit Criteria:**
  1. **Pure-Go RulePack Engine (`pkg/core/lint`):** Exports `RulePack`, `DefaultRulePackRegistry` (built-in IDs `choral`, `strings`, `keyboard`, `none`), and `ParseRulePackJSON` (fail-closed validation). Extends `Diagnostic` with `RulePackID string` (`json:"rulePackId,omitempty"`). Preserves `ChoralLinter{}.Analyze(s)` backward compatibility and `0` diagnostics on `Abide With Me` under `choral`. Zero `float64` in non-test `pkg/core/lint/*.go` and `pkg/core/score/*.go`.
  2. **CLI Pack & Custom Rules Support (`cmd/jiwa-cli`):** `jiwa-cli lint` supports `--pack choral|strings|keyboard|none` and `--rules <path.json>` (both `--flag val` and `--flag=val` forms, defaulting to `choral` when omitted), emits valid JSON diagnostic arrays (`[]` for `none`), and fails closed with `DomainError` JSON on `stderr` and exit code `1` for unknown pack IDs, mutually exclusive flags, or invalid JSON rule packs.
  3. **Stateful WASM Bridge (`cmd/jiwa-wasm`):** Exports `listRulePacks` and `setRulePack` on `globalThis.__jiwaCore`, persists the active `RulePack` on `BridgeHandler` so `lint`, `dispatch`, `undo`, `redo`, `loadJson`, `importMusicXml`, and `newPreset` all emit diagnostics from the active pack, fails closed without mutating active pack on invalid input, and builds `< 2.5 MB` gzipped under `GOOS=js GOARCH=wasm`.
  4. **Arrange-Only Linter Rail UX (`web/src` + `web/e2e`):** Adds `[data-testid="rule-pack-select"]` (`choral`, `strings`, `keyboard`, `none`, plus custom JSON trigger + inline validation error feedback) and clickable diagnostic rows that select and scroll to `diag.eventIds[0]`. Renders `0` visible `.jiwa-linter-rail` nodes in Rehearse posture. Passes `npm --prefix web run typecheck`, `npm --prefix web run test`, and `web/e2e/rule-packs-and-header.spec.ts`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Multi-domain vertical slice spanning Go pure core (`pkg/core/lint`), Go CLI (`cmd/jiwa-cli`), Go WASM bridge (`cmd/jiwa-wasm`), and TypeScript contracts/core-client/editor UI + Playwright E2E (`web/`).
- **`dev_needed: true` | `fe_needed: true`**: Requires Go domain/bridge implementation, TypeScript contract/session/view wiring, and Playwright browser verification.
- **`state_diagram_needed: false`**: Deliberate opt-out. Rule-pack evaluation is a pure deterministic function (`Score + RulePack -> []Diagnostic`) and pack switching is a single atomic state swap with fail-closed validation — no multi-stage lifecycle, workflow state machine, or approval gate.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `pkg/core/lint/lint.go`, `pkg/core/score/score.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/{main,protocol}.go`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/__tests__/valueObjects.test.ts`, `web/src/editor/adapters/{choralLinterRailView,editorShell}.ts`, and `scripts/goal-rule-packs-oracle.sh` surfaced **seven concrete traps** that must be designed around upfront:

1. **Multi-Part Same-Role & Multi-Staff Indexing Trap (`pkg/core/lint/lint.go:118-174`):**
   - *Empirical finding:* `ChoralLinter.Analyze` skips `!p.IsVocal()`, reads only `p.Staves[0]`, and buckets voice-leading spans into `map[score.PartRole][]voiceLeadSpan`. In a String Quartet, two distinct parts share `score.RoleViolin` (Violin I and Violin II); in SSAATTBB, pairs share vocal roles; in Piano/Organ (`score.RolePiano`, `score.RoleOrgan`), a single part owns **2 staves** (`Staves[0]` RH, `Staves[1]` LH). Bucketing by `PartRole` alone merges Violin I + II into one unsorted slice (breaking `leadSpanAt`'s binary search!) and skips piano left-hand staves.
   - *Decision:* Evaluate range/tessitura across **all staves** of matching parts (`for _, st := range p.Staves`) and track voice-leading spans per ordered part/staff slot rather than collapsing duplicate `PartRole`s into a single slice. Disable parallel fifth/octave checks by default in `keyboard` (where chordal octaves/fifths are idiomatic) while keeping range checks active on both staves; enable range + voice-crossing/parallel checks for `strings` (`violin`, `viola`, `cello`) and `choral` (`soprano`, `alto`, `tenor`, `bass`).
2. **Static ISP Gate on `web/src/editor/domain/ports.ts` (`valueObjects.test.ts:453`):**
   - *Empirical finding:* `valueObjects.test.ts` statically regex-scans `web/src/editor/domain/ports.ts` and asserts `expect(ifaceBlocks.length).toBe(15)` and `<= 4` methods per `export interface`. `ScoreQueryPort` (`ports.ts:38-43`) already has 4 methods (`getScore`, `getHistoryMeta`, `lint`, `compilePlayback`). Adding a 5th method to `ScoreQueryPort` or adding a 16th `export interface` will fail `npm --prefix web run test`.
   - *Decision:* Follow the existing `TimbreStoragePort` pattern (`ports.ts:112`): declare `export type RulePackPort = { listRulePacks(): readonly RulePackSummary[]; setRulePack(req: SetRulePackRequest): SetRulePackResult; }` as a `type` alias (not `export interface`), keeping `ifaceBlocks.length === 15` and every interface `<= 4` methods, while extending `ScoreCorePort` in `web/src/contracts/ports.ts` (outside the static scan).
3. **Stateful Active Pack Across WASM Mutations (`cmd/jiwa-wasm/protocol.go:381`):**
   - *Empirical finding:* `BridgeHandler.nonNilDiagnostics()` runs automatically on every `Dispatch`, `Undo`, `Redo`, `LoadJSON`, `ImportMusicXML`, `DecodeRehearsalLink`, and `NewPreset`. If `setRulePack` did not persist the active `lint.RulePack` on `BridgeHandler`, the very next user edit would silently revert diagnostics back to `choral`.
   - *Decision:* Store `activePack lint.RulePack` (initialized to `choral`) and `registry` on `BridgeHandler`. `setRulePack` accepts either a built-in pack ID or raw custom JSON, validates fail-closed (never mutating `activePack` on error), updates `activePack` on success, and returns the recomputed `diagnostics` + active pack metadata. `lint` also accepts an optional pack argument for stateless one-off evaluation while defaulting to `activePack`.
4. **CLI Space-Separated Flag Parsing & Backward Compatibility (`cmd/jiwa-cli/main.go:107`):**
   - *Empirical finding:* Oracle Check 3 executes `jiwa-cli lint --pack choral -` (space-separated value, not `--pack=choral`), whereas current `cmd/jiwa-cli/main.go` reads `args[1]` directly and fails with `open --pack: no such file or directory`.
   - *Decision:* Parse `--pack <id>`, `--pack=<id>`, `--rules <path>`, and `--rules=<path>` before/after the `<path|->` target, reject conflicting `--pack` + `--rules` or unknown flags with `DomainError` JSON on `stderr` + exit code `1`, and keep `jiwa-cli lint <path|->` defaulting to `choral`.
5. **Zero-`float64` Rational Schema & Fail-Closed JSON Validation (`scripts/goal-rule-packs-oracle.sh:57-76`):**
   - *Empirical finding:* Oracle Check 1 statically rejects any `\bfloat64\b` token in non-test `pkg/core/lint/*.go` and `pkg/core/score/*.go`.
   - *Decision:* Represent strain duration thresholds in `RulePack` JSON strictly with exact rational fields (`measure.Fraction` `{num, den}`), never `float64`. `ParseRulePackJSON` must fail closed on malformed JSON, empty/whitespace `id`, MIDI bounds `< 0` or `> 127`, `minMIDI > maxMIDI`, invalid `strainMIDI` (`< -1` or `> 127` or outside `[minMIDI, maxMIDI]` when `>= 0`), or non-positive/zero-denominator rational durations.
6. **Backward-Compatible `ChoralLinterRailView` & Rehearse Airgap (`chromeViews.test.ts:77`):**
   - *Empirical finding:* `web/src/editor/adapters/__tests__/chromeViews.test.ts:79` instantiates `new ChoralLinterRailView()` with zero arguments and asserts `0` visible nodes in Rehearse posture.
   - *Decision:* Keep `ChoralLinterRailView` constructor options optional (`constructor(deps?: ChoralLinterRailDeps)`), render `[data-testid="rule-pack-select"]`, custom JSON trigger/input + inline error feedback, and clickable diagnostic rows (dispatching event selection + `ScrollEventIntoView`) strictly when `snap.posture === "arrange" && snap.score`, and clear/hide (`hidden = true`, `replaceChildren()`) in Rehearse posture.
7. **Gitignored `web/public/jiwa-core.wasm` Rebuild Before E2E:**
   - *Empirical finding:* `web/public/jiwa-core.wasm` is gitignored (`.gitignore:7`), so rebuilding it with `GOOS=js GOARCH=wasm` for Playwright E2E testing stays clean inside Charter Allowed Paths while keeping the browser WASM exports (`listRulePacks`, `setRulePack`) in sync with `web/src/core-client/wasmClient.ts`.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:** `pkg/core/lint` (`RulePack`, `DefaultRulePackRegistry`, `ParseRulePackJSON`, `Diagnostic.RulePackID`, `choral`/`strings`/`keyboard`/`none` evaluation), `cmd/jiwa-cli` (`lint --pack` and `--rules`), `cmd/jiwa-wasm` (`listRulePacks`, `setRulePack`, stateful `BridgeHandler` pack), `web/src` contracts/WASM client/editor session/linter rail UI + CSS, and `web/e2e/rule-packs-and-header.spec.ts` (Rule Pack & Rehearse airgap checks).
- **Explicitly Out of Scope (Deferred to Epic 2 or Non-Goals):**
  - MuseScore-style Engraved Score Header (`[data-testid="score-header-title"]`, `[data-testid="score-header-composer"]`, `[data-testid="score-header-tempo"]`) — cleanly scoped to Epic 2 of this goal.
  - Persistent cloud/remote rule-pack registries or server-side linting (strictly local-first, offline-first).
  - Any edits to `pkg/core/score/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, or other Forbidden/Protected Paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - pure-go-lint-engine-architect        # Zero-float RulePack schema, multi-staff/multi-part indexing, fail-closed ParseRulePackJSON, choral/Abide With Me exact parity
  - cli-and-wasm-bridge-specialist       # jiwa-cli --pack/--rules flag parsing, stateful BridgeHandler active pack, listRulePacks/setRulePack exports, <2.5MB gzip WASM budget
  - web-editor-isp-and-e2e-integrator    # ISP-safe RulePackPort type alias (15 interfaces / <=4 methods), Arrange-only rule-pack selector & click-to-jump rail, Rehearse airgap & Playwright E2E
```

# 02b. Epic PRD — `pluggable-ensemble-rule-packs`

> **Epic:** `pluggable-ensemble-rule-packs` (Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`, human charter approved)  
> **Classification:** `dev_needed: true`, `fe_needed: false` (sidecar workflow flag; complete Arrange-mode linter rail UI, custom JSON drawer, keyboard focus, and Rehearse airgap specifications are frozen inline below), `state_diagram_needed: false` (rule-pack evaluation is a pure deterministic function and switching is a single atomic swap with fail-closed validation, not a multi-stage lifecycle)  
> **Planned Bounded Domains:** `lint-rule-pack-core` (Wave 1), `cli-wasm-rule-pack-bridge` (Wave 2), and `web-rule-pack-editor-ui` (Wave 3)  
> **Research Council Roster:** Product Manager, Software Architect, Pure-Go Lint Engine Architect, CLI & WASM Bridge Specialist, Web Editor ISP & E2E Integrator

---

## In Three Sentences

Arrangers can already compose for choir, strings, and keyboard in Jiwa, yet the score checker only understands four-part choir voice rules and ignores every other instrument. This epic replaces the hardcoded vocal checker with pluggable rule packs across the core library, command line, browser engine, and side panel, adding built-in choir, string, keyboard, and off modes plus validated custom rules. Switching packs stays offline and deterministic, keeps the rehearsal screen uncluttered, and leaves the engraved score header cleanly scoped to the next epic.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance the rule-packs oracle from `2/7` to `6/7` (`85.71%`) |
| **Built-In Packs** | `choral` (default), `strings`, `keyboard`, `none`, plus custom JSON |
| **Core Guardrails** | Zero `float64` in pure Go; exact rational durations; fail-closed validation |
| **WASM & CLI** | Stateful active pack in WASM; `--pack` and `--rules` flags on CLI |
| **Editor & ISP Caps** | `ports.ts` stays at `15` interfaces; `editorSession.ts <= 500` lines |
| **Out of Scope** | MuseScore engraved score header (Epic 2), cloud packs, `pkg/core/score` edits |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Jiwa supports multiple ensemble presets (`SATB`, `SSAATTBB`, String Quartet, Piano, Organ, and transposing parts), yet its linter remains hardcoded to vocal SATB rules across every layer:

1. **Vocal-only engine:** The Go linter (`pkg/core/lint/lint.go`) skips non-vocal parts, reads only the first staff of each part, and groups voice-leading spans by role alone. That merges duplicate roles such as Violin I and Violin II into one unsorted timeline and skips piano left-hand staves.
2. **Rigid CLI and WASM interfaces:** The CLI (`jiwa-cli lint`) rejects `--pack` and `--rules` flags. The WASM bridge (`cmd/jiwa-wasm`) exposes no pack discovery or switching API and hardcodes `ChoralLinter` on every score mutation.
3. **Passive Arrange-mode linter rail:** The side rail (`choralLinterRailView.ts`) renders static, non-clickable text rows with no rule-pack selector, no custom JSON input or error readout, and no click-to-jump navigation to the offending note.

### Concrete Worked Example (Switching Packs & Fixing a Custom Rule)

1. **Inspect a clean choral baseline:** Arranger Maya opens *Abide With Me* (`1440×900`) and enters Arrange posture. The linter rail defaults to **Choral (SATB)** and shows `0` issues with zero canvas halos.
2. **Silence or switch ensemble checks:** Maya opens the rule-pack selector (`rule-pack-select`), switches to **String Quartet**, then **Keyboard**, and then **None (Off)**. Each switch updates diagnostics atomically with zero Verovio re-renders and zero console errors.
3. **Catch a bad custom pack safely:** Maya picks **Custom JSON…**, pastes an invalid rule pack with an empty `id`, and clicks **Apply JSON**. The bridge fails closed, shows an inline error message, keeps Maya's draft text intact, and leaves the previous pack active.
4. **Apply a tight custom soprano ceiling:** Maya fixes the JSON to cap soprano at MIDI `60..64` and clicks **Apply JSON**. High soprano notes immediately light up with tessitura halos and clickable diagnostic rows in the side rail.
5. **Jump to the offending note and rehearse cleanly:** Maya clicks the first diagnostic row to select and scroll directly to that note, then presses `\` to enter Rehearse posture. All linter rail DOM nodes and canvas halos disappear completely (`0` visible nodes).

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 1 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir & Ensemble Arranger (Maya)** | Desktop (`1440×900`), offline | Lint SATB, string quartet, or keyboard scores with custom limits | Built-in packs, custom JSON validation, click-to-jump rows |
| **CLI / Agent Pipeline User** | Local terminal or CI script | Lint score JSON deterministically with ensemble or custom rules | `--pack` and `--rules` flags with strict JSON diagnostics |
| **Rehearsing Singer (Rafi)** | Browser in Rehearse posture | Practice without editing clutter or diagnostic overlays | Preserved zero-node Rehearse airgap with zero regressions |

### North-Star Measurable Exit Criteria

1. **Pure-Go Core & WASM Budget:** `go test -race -count=1 ./pkg/core/... ./cmd/...` passes with zero `float64` tokens in non-test core lint and score files, `0` diagnostics on *Abide With Me* under `choral`, and a `GOOS=js GOARCH=wasm` binary under `2.5 MB` gzipped.
2. **CLI & WASM Byte Parity:** CLI `--pack` and `--rules` flags and WASM `listRulePacks` and `setRulePack` endpoints enforce identical fail-closed validation and byte-identical default JSON output (`gate2Parity.test.ts` green).
3. **Oracle Milestone (`6/7`):** Typecheck, Vitest, Playwright `rule-packs-and-header.spec.ts`, and `./scripts/goal-rule-packs-oracle.sh` pass `6/7` checks (`85.71%`), leaving only Check 7 (Engraved Score Header) for Epic 2.

---

## 2. Research Council Decisions (Resolving All 12 Empirical Traps)

Every decision below comes from a line-by-line audit of `pkg/core/lint`, `pkg/core/score`, `cmd/jiwa-cli`, `cmd/jiwa-wasm`, `web/src`, and `scripts/goal-rule-packs-oracle.sh`.

### Decision 1: Multi-Staff & Per-Part Track Indexing (Fixes Duplicate-Role Bug)

- **Range checks across all staves and voices:** Evaluate every staff (`p.Staves`) and every voice (`m.Voices`) of parts matching `pack.Ranges[p.Role]` using concert sounding MIDI (`writtenMIDI + transpose`). This covers both treble and bass staves on Piano and Organ as well as polyphonic voices.
- **Per-part ordered voice-leading tracks:** Replace role-bucketed maps with an ordered slice of `(partIdx, staffIdx)` tracks sorted stably by `(roleRank, partIdx, staffIdx)`. Each part keeps its own sorted timeline, fixing binary-search corruption on String Quartet (`Violin I`, `Violin II`) and eight-voice `SSAATTBB` divisi scores while preserving exact SATB parity.
- **Unique chord diagnostic IDs:** Because `makeDiag` hashes `code` plus `eventIds`, deduplicate range violations per `(code, headEventID)` by keeping the most extreme offending pitch (highest for high or strain, lowest for low) so multi-note chords never emit colliding IDs.

### Decision 2: Built-In Rule Packs & Zero-Float Rational Schema

- **Exact built-in pack definitions (`pkg/core/lint/rulepack.go`):**
  - `choral` (**Choral (SATB)**): `soprano` `60..79` (strain `79` for `3/4`), `alto` `55..74`, `tenor` `48..67` (strain `67` for `3/4`), `bass` `41..62`; parallel fifths, parallel octaves, and voice crossing all enabled with role order `[soprano, alto, tenor, bass]`.
  - `strings` (**Strings**): `violin` `55..100`, `viola` `48..84`, `cello` `36..76`; parallel fifths, parallel octaves, and voice crossing enabled with role order `[violin, viola, cello]`.
  - `keyboard` (**Keyboard**): `piano` `21..108`, `organ` `36..96`; all voice-leading checks disabled so idiomatic chordal octaves, fifths, and hand crossings produce zero false positives.
  - `none` (**None (Off)**): empty range map and disabled voice leading; fast-path returns empty slice `[]Diagnostic{}`.
- **Zero floats & frozen error codes:** Express `StrainDuration` strictly as `*measure.Fraction` (`{num, den}`), never `float32` or `float64`. Reuse frozen `score.DomainError` codes (`ErrInvalidScore`, `ErrInvalidTarget`, `ErrOutOfRange`, `ErrInvalidDuration`, `ErrPayloadTooLarge`) because `pkg/core/score/**` is outside charter allowed paths.
- **Backward compatibility & hot-loop speed:** Keep `Diagnostic` and `ChoralLinter` in `pkg/core/lint/lint.go` (matching frozen `docs/ontology.cue`), stamp `RulePackID: pack.ID` on emitted diagnostics, and reuse an immutable built-in `choral` pack so the `< 1ms` golden edit benchmark stays allocation-lean.

### Decision 3: Fail-Closed `ParseRulePackJSON` Validation

- **Strict payload framing:** Reject empty input (`ErrInvalidScore`) and payloads over `64 KiB` (`ErrPayloadTooLarge`). Decode with `DisallowUnknownFields()`, verify trailing EOF, and run a lightweight token scan to reject duplicate JSON object keys (such as duplicate role keys in `ranges`).
- **Strict domain bounds:** Reject empty, padded, >64-char, or non-`[a-zA-Z0-9._-]` IDs; names >128 chars; descriptions >512 chars; >32 range rules; invalid `PartRole` keys; MIDI bounds outside `0..127`; `minMidi > maxMidi`; `strainMidi` outside `-1..127` or outside `[minMidi, maxMidi]` when non-negative; and `strainDuration` with `num <= 0` or `den <= 0`.
- **Canonical normalization:** Always force `builtIn = false` on parsed custom JSON packs, normalize `-1` strain to `nil`, reduce rational durations via `measure.NewFraction`, and default blank `name` to `id`. Never mutate active state on failure.

### Decision 4: CLI Flag Parsing & HTML-Escaping Parity

- **Flexible hand-rolled flag loop (`cmd/jiwa-cli/main.go`):** Parse `--pack <id>`, `--pack=<id>`, `--rules <path>`, and `--rules=<path>` before or after the positional `<path|->` target, plus `--` end-of-flags. Do not use Go's `flag.FlagSet`, which stops at the first positional argument and writes plain text errors.
- **Strict error reporting:** Reject mutually exclusive `--pack` and `--rules`, duplicate flags, unknown flags, missing flag values, unknown pack IDs, extra positional targets, or `--rules - -` (reading both rules and score from stdin) with compact `DomainError` JSON on `stderr` and exit code `1`. Default to `choral` when neither flag is supplied.
- **CLI↔WASM byte parity:** Encode CLI lint JSON with `SetEscapeHTML(false)` (matching `cmd/jiwa-wasm/protocol.go`) and normalize `nil` slices to `[]lint.Diagnostic{}`. Without `SetEscapeHTML(false)`, `>=` in `TESSITURA_STRAIN` escapes to `\u003e=` and breaks `gate2Parity.test.ts`.

### Decision 5: Stateful WASM Bridge & `js.TypeUndefined` Safety

- **Persistent active pack on `BridgeHandler`:** Store `registry` and `activePack` (initialized to `choral`) on `BridgeHandler`. Update `nonNilDiagnostics()` to evaluate using `h.activePack` so `Dispatch`, `ParseDslAndApply`, `Undo`, `Redo`, `LoadJSON`, `ImportMusicXML`, `DecodeRehearsalLink`, `NewPreset`, and `Lint` all honor the selected pack. Reset `activePack` to `choral` on `NewSession()`.
- **Fail-closed `setRulePack` & 1 MiB guard:** Validate input length before converting JS strings into Go memory (`MaxRulePackBytes = 1 << 20`, matching `extractImportBytes`). Reject malformed JSON, missing or mutually exclusive `packId` and `customJson`, unknown built-in IDs, or invalid custom JSON without mutating `h.activePack`.
- **Critical `js.TypeUndefined` argument trap:** `GlobalWasmCommandBridge.call(method, arg?)` always invokes `raw[method](arg)`, passing `len(args) == 1` with `args[0].Type() == js.TypeUndefined` on zero-arg calls. Explicitly guard `js.TypeUndefined` and `js.TypeNull` in `cmd/jiwa-wasm/main.go` for both `lint(optPackArg?)` and `setRulePack(reqJSON)`.
- **WASM gzip budget (`~519 KiB` headroom):** Measured unstripped baseline is `1.99 MiB` gzipped against the `2.50 MiB` (`2,621,440` B) ceiling. Stick strictly to already-linked stdlib packages (`encoding/json`, `bytes`, `strings`, `sort`, `strconv`, `fmt`) and never import `regexp` (~80 KiB bloat).

### Decision 6: Exact TypeScript Contracts & CamelCase Wire Alignment

- **Exact existing symbol names:** Extend `LintDiagnostic` in `web/src/contracts/lint.ts` (not `DiagnosticDTO`) with `readonly rulePackId?: string;`. Extend `WasmMethod` in `web/src/core-client/types.ts` with `"listRulePacks" | "setRulePack"` and add methods to `WasmScoreCoreClient` (not `WasmScoreClient`).
- **Frozen camelCase JSON alignment:** Use `"builtIn"` consistently across Go (`json:"builtIn"`), WASM, and TypeScript (`readonly builtIn: boolean`), alongside `packId`, `customJson`, `activePack`, `minMidi`, `maxMidi`, `strainMidi`, `strainDuration`, and `rulePackId`.
- **Non-breaking session hydration:** Keep `newSession()` envelope unchanged. Call `listRulePacks()` in `EditorShell.mount()` immediately after `coreLife.init()` and dispatch `HydrateRulePacks` so existing session bootstrap tests remain unaffected.

### Decision 7: ISP-Safe `RulePackPort` & 500-Line Domain Purity Split

- **Preserve `ports.ts` static gate (`15` interfaces, `<= 4` methods):** `valueObjects.test.ts` regex-scans `web/src/editor/domain/ports.ts` and requires exactly `15` `export interface` blocks. Declare `export type RulePackPort = { listRulePacks(): readonly RulePackSummary[]; setRulePack(req: SetRulePackRequest): SetRulePackResult; };` as a `type` alias (matching `TimbreStoragePort`) and add an assignability check in `valueObjects.test.ts`.
- **Keep `coreRulePacks` optional on `EditorShellDeps`:** `timbre.test.ts` also constructs `EditorShell` directly, so marking `readonly coreRulePacks?: RulePackPort` optional prevents breaking unrelated suites while wiring `coreRulePacks: core` in `web/src/main.ts` and `editorShell.test.ts`.
- **Extract `rulePackPolicy.ts` for `<= 500` LOC purity:** `editorSession.ts` currently sits at `475/500` lines (enforced by `domainPurity.test.ts`). Place rule-pack state transitions and default built-in summaries in a pure `web/src/editor/domain/rulePackPolicy.ts` (~55 LOC) so `editorSession.ts` stays safely below `490` lines.

### Decision 8: Click-to-Jump Navigation & Live Canvas Overlay Sync

- **Dedicated `JumpToDiagnostic` action:** Unlike pointer clicks on canvas notes, `JumpToDiagnostic` locates `action.eventId` via `CursorPosition.findEventById`, moves the cursor and single-event selection there, and emits `RenderOverlay`, `ScrollEventIntoView`, and `FocusCanvas`.
- **Automatic hairline illumination:** Selecting `diag.eventIds[0]` satisfies `selectedIds.has(id)` in `OverlayProjector.projectLinter`, immediately illuminating voice-leading hairlines (`PARALLEL_FIFTH`, `PARALLEL_OCTAVE`, `VOICE_CROSSING`) on click with zero extra projector code.
- **Immediate overlay sync on pack switch:** `RulePackApplied` emits `RenderOverlay` and `AnnouncePolite`, refreshing canvas tessitura halos and hairlines instantly with zero Verovio re-engraving.

### Decision 9: Inline Arrange-Only Linter Rail Spec & Persistent DOM Nodes

- **Prevent focus loss on hover and playhead ticks:** `EditorShell.renderViews` runs on every pointer hover and playback frame. Keep persistent `headerEl`, `customDrawerEl`, and `listEl` nodes attached while in Arrange posture so typing inside the custom JSON `<textarea>` is never interrupted, and reconcile `<select>` options and diagnostic buttons only when their inputs change.
- **Zero-node Rehearse airgap & zero-arg constructor:** When `snap.posture !== "arrange" || !snap.score`, set `root.hidden = true` and `root.replaceChildren()` so `root.children.length === 0` (preserving `chromeViews.test.ts` and the Rehearse airgap). Keep `ChoralLinterRailView` constructor options optional (`deps: ChoralLinterRailDeps = {}`).
- **Keyboard isolation & accessibility:** Render diagnostic rows as native `<button type="button">` elements (preserving `.jiwa-linter-item` and `data-lint-code`) for built-in `Tab` and `Enter` navigation. Native `<textarea>`, `<select>`, and `<button>` controls are already whitelisted by `domFocusAdapter.ts`, preventing accidental note input while typing JSON.

### Decision 10: Playwright E2E Certification & Epic 2 Coexistence

- **Required local build chain before E2E:** Rebuild gitignored `web/public/jiwa-core.wasm` via `GOOS=js GOARCH=wasm go build`, run `npm --prefix web run build` so Vite hashes the updated WASM into `web/dist`, then run `npm --prefix web run test:e2e -- e2e/rule-packs-and-header.spec.ts`.
- **Epic 2-ready spec structure:** Wrap Epic 1 tests inside `test.describe("Rule Packs & Linter Rail", ...)` in `web/e2e/rule-packs-and-header.spec.ts` so Epic 2 can append its sibling `MuseScore Engraved Score Header` suite without modifying Epic 1 assertions.
- **Real user entry points:** Boot offline at `1440×900`, click the real `Abide With Me (Demo)` button, assert rendered `g.note` count `> 20`, test all built-in pack switches, fail-closed invalid custom JSON, valid tight custom JSON diagnostics plus click-to-jump selection, Rehearse zero-node airgap, and zero console, page, or network errors.

---

## 3. Frozen API, Wire & UI Selector Contracts

### Go Core & WASM Wire Contracts

| Symbol / Endpoint | Layer | Contract Summary |
| :--- | :--- | :--- |
| `RulePack`, `PartRangeRule`, `VoiceLeadingConfig` | `pkg/core/lint` | Pure immutable structs using `measure.Fraction` (zero `float64`) |
| `DefaultRulePackRegistry()` | `pkg/core/lint` | Returns `choral`, `strings`, `keyboard`, `none` in canonical order |
| `ParseRulePackJSON(raw)` | `pkg/core/lint` | Fail-closed JSON parser rejecting bad IDs, bounds, keys, durations |
| `AnalyzeWithPack(s, pack)` | `pkg/core/lint` | Pure deterministic evaluation; stamps `Diagnostic.RulePackID` |
| `jiwa-cli lint [--pack ID or --rules PATH] <file or ->` | `cmd/jiwa-cli` | Defaults to `choral`; prints `[]` on `none`; exits `1` on errors |
| `listRulePacks()` | `cmd/jiwa-wasm` | Returns JSON array of `RulePackSummary` (`builtIn` camelCase) |
| `setRulePack(reqJson)` | `cmd/jiwa-wasm` | Atomic active-pack swap (`packId` or `customJson`); fail-closed |
| `lint(optPackArg?)` | `cmd/jiwa-wasm` | Uses `activePack` when omitted; optional stateless pack override |

### TypeScript Ports & Domain Contracts

| Symbol | File | Contract Summary |
| :--- | :--- | :--- |
| `RulePackSummary`, `SetRulePackRequest`, `SetRulePackResult` | `web/src/contracts/lint.ts` | Canonical camelCase DTOs (`builtIn`, `packId`, `customJson`) |
| `ScoreCorePort` | `web/src/contracts/ports.ts` | Adds `listRulePacks()` and `setRulePack(req)` |
| `RulePackPort` | `web/src/editor/domain/ports.ts` | `export type` alias (2 methods); keeps `15` `export interface` blocks |
| `RulePackPolicy` | `web/src/editor/domain/rulePackPolicy.ts` | Pure policy for pack selection, custom drawer, and error state |
| `JumpToDiagnostic` | `web/src/editor/domain/actions.ts` | Selects `eventId`, emits `RenderOverlay`, `ScrollEventIntoView`, `FocusCanvas` |

### Arrange-Only Linter Rail Selectors (`choralLinterRailView.ts`)

| Selector / `data-testid` | Element | Behavior & Rehearse Rule |
| :--- | :--- | :--- |
| `.jiwa-linter-rail` | `<aside>` | Visible in Arrange (`>= 1024px`); `hidden` + `0` children in Rehearse |
| `rule-pack-select` | `<select>` | Options `choral`, `strings`, `keyboard`, `none`, `custom` |
| `rule-pack-edit-custom-btn` | `<button>` | Shown when a custom pack is active and drawer is collapsed |
| `rule-pack-custom-drawer` | `<div>` | Inline container shown only when `rulePackCustomOpen` is true |
| `rule-pack-custom-json` | `<textarea>` | Monospace custom JSON input preserved across failed apply |
| `rule-pack-apply-btn` / `rule-pack-cancel-btn` | `<button>` | Dispatches `ApplyCustomRulePackJson` or `CancelCustomRulePack` |
| `rule-pack-error` | `<div role="alert">` | Inline fail-closed validation message (`hidden` when null) |
| `linter-item` (`.jiwa-linter-item`) | `<button>` | Clickable row with `data-lint-code`, `data-event-id`, `.is-selected` |

---

## 4. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `lint-rule-pack-core` | Evaluate ensemble scores with pluggable zero-float rule packs (`choral`, `strings`, `keyboard`, `none`) |
| **US-2** | **P0** | `lint-rule-pack-core` | Validate custom JSON rule packs fail-closed with typed domain errors |
| **US-3** | **P0** | `cli-wasm-rule-pack-bridge` | Expose `--pack` and `--rules` flags on CLI with byte-identical WASM parity |
| **US-4** | **P0** | `cli-wasm-rule-pack-bridge` | Expose stateful `listRulePacks` and `setRulePack` on the WASM bridge under `2.5 MB` |
| **US-5** | **P0** | `web-rule-pack-editor-ui` | Switch rule packs, apply custom JSON, and click-to-jump diagnostics in Arrange mode only |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and governs `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Pure-Go RulePack Exports & Zero Floats):** `pkg/core/lint` exports `RulePack`, `DefaultRulePackRegistry` (containing `choral`, `strings`, `keyboard`, `none` in deterministic order), `ParseRulePackJSON`, `AnalyzeWithPack`, and `Diagnostic.RulePackID` (`json:"rulePackId,omitempty"`). Zero `float32` or `float64` tokens appear in non-test `pkg/core/lint/*.go` or `pkg/core/score/*.go`, and `pkg/core/purity_test.go` passes.
- **AC-2 (US-1 — Choral Parity, Multi-Staff & Duplicate-Role Accuracy):** `ChoralLinter{}.Analyze` and `AnalyzeWithPack` with `choral` emit strictly `0` diagnostics on *Abide With Me* and pass all existing `lint_test.go` and `abide_golden_test.go` benchmarks. `strings` catches range and voice-leading violations across duplicate-role parts (`Violin I`, `Violin II`, `Viola`, `Cello`), `keyboard` checks both staves of Piano and Organ with parallels disabled, `none` always returns `[]`, and multi-pitch chords emit unique `Diagnostic.ID` values.
- **AC-3 (US-2 — Fail-Closed `ParseRulePackJSON` Validation):** `ParseRulePackJSON` returns typed `*score.DomainError` and rejects malformed JSON, unknown fields, duplicate JSON keys, payloads `> 64 KiB`, empty or invalid IDs, unknown `PartRole` keys, MIDI bounds outside `0..127`, `minMidi > maxMidi`, invalid `strainMidi`, and non-positive or zero-denominator `strainDuration` rationals. Valid custom packs always normalize `builtIn: false`.
- **AC-4 (US-3 — CLI `--pack` and `--rules` Flags):** `jiwa-cli lint` accepts `--pack choral|strings|keyboard|none`, `--pack=<id>`, `--rules <path.json>`, and `--rules=<path.json>` before or after `<path|->`, defaulting to `choral` when omitted. It outputs valid compact JSON arrays (`[]` for `none`) with `SetEscapeHTML(false)` and exits `1` with `DomainError` JSON on `stderr` for mutually exclusive flags, unknown flags, missing values, unknown pack IDs, `--rules - -`, or invalid custom JSON files.
- **AC-5 (US-4 — Stateful WASM Bridge & Size Budget):** `cmd/jiwa-wasm` exports `listRulePacks` and `setRulePack` on `globalThis.__jiwaCore`, persists `activePack` across `Dispatch`, `ParseDslAndApply`, `Undo`, `Redo`, `LoadJSON`, `ImportMusicXML`, `DecodeRehearsalLink`, `NewPreset`, and `Lint`, resets to `choral` on `NewSession`, supports optional stateless pack override on `lint(optPackArg?)`, guards `js.TypeUndefined` and `> 1 MiB` payloads, and compiles with `GOOS=js GOARCH=wasm` below `2.5 MB` (`2,621,440` B) gzipped.
- **AC-6 (US-4 — WASM Fail-Closed Atomicity & CLI Parity):** Invalid `setRulePack` calls (malformed JSON, unknown `packId`, both or neither fields, invalid `customJson`) return `{ ok: false, error }` without mutating `activePack` or live diagnostics. `cmd/jiwa-wasm` protocol tests and `web/src/core-client/__tests__/gate2Parity.test.ts` pass with byte-identical CLI↔WASM lint JSON.
- **AC-7 (US-5 — TypeScript Contracts, WASM Client & ISP Cap):** `web/src/contracts` exports `RulePackSummary`, `SetRulePackRequest`, `SetRulePackResult`, `LintDiagnostic.rulePackId?`, and updated `ScoreCorePort`. `WasmScoreCoreClient` implements `listRulePacks` and `setRulePack`. `web/src/editor/domain/ports.ts` preserves strictly `15` `export interface` blocks (`<= 4` methods each) via `export type RulePackPort`, and every file in `web/src/editor/domain/*.ts` stays `<= 500` lines (`valueObjects.test.ts` and `domainPurity.test.ts` pass).
- **AC-8 (US-5 — Editor Session & Click-to-Jump Navigation):** `EditorShell.mount()` hydrates rule packs via `listRulePacks()`. Switching packs updates `activeRulePackId` and `diagnostics` and emits `RenderOverlay` without re-engraving. Failed custom JSON sets `rulePackError` without mutating the active pack. Clicking a diagnostic row dispatches `JumpToDiagnostic`, selecting `diag.eventIds[0]` and emitting `ScrollEventIntoView` plus `FocusCanvas`.
- **AC-9 (US-5 — Arrange Linter Rail UI & Rehearse Airgap):** `ChoralLinterRailView` keeps a zero-arg compatible constructor, renders `[data-testid="rule-pack-select"]` (`choral`, `strings`, `keyboard`, `none`, `custom`), custom JSON drawer (`rule-pack-custom-drawer`, `rule-pack-custom-json`, `rule-pack-apply-btn`, `rule-pack-cancel-btn`, `rule-pack-error`), and clickable `<button>` diagnostic rows in Arrange posture without destroying focus on hover or playback ticks, and clears to `hidden = true` with `0` child nodes in Rehearse posture.
- **AC-10 (US-5 — Unit & Integration Suite Green):** `go test -race -count=1 ./pkg/core/... ./cmd/...`, `npm --prefix web run typecheck`, and `npm --prefix web run test` all pass cleanly, including dedicated unit coverage in `lint_test.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/protocol_test.go`, `wasmClient.test.ts`, `chromeViews.test.ts`, and `editorShell.test.ts`.
- **AC-11 (US-5 — Playwright E2E Verification):** After rebuilding `web/public/jiwa-core.wasm` and `web/dist`, headless Playwright (`1440×900`) `web/e2e/rule-packs-and-header.spec.ts` passes offline with zero console, page, or network errors: opens `Abide With Me (Demo)`, verifies `g.note > 20`, switches through `choral`, `strings`, `keyboard`, `none`, verifies fail-closed invalid custom JSON error, applies a valid custom JSON pack producing diagnostics and halos, clicks a diagnostic row to verify selection, and toggles Rehearse (`\`) to confirm `0` visible `.jiwa-linter-rail` nodes.
- **AC-12 (Goal Progress & Charter Proof Gate):** `./scripts/goal-rule-packs-oracle.sh` passes `6/7` checks (`BIZWF_ORACLE_METRIC=85.71`: Checks 1–6 green, only Check 7 remaining for Epic 2), and every changed tracked file stays strictly inside Charter Allowed Paths (`pkg/core/lint/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`) with zero edits to Forbidden or Protected Paths.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & 3-Wave Fan-Out

| Domain Slice | Wave | Owned Paths | Key Deliverables |
| :--- | :---: | :--- | :--- |
| **`lint-rule-pack-core`** | 1 | `pkg/core/lint/{rulepack,lint,lint_test}.go` | `RulePack`, built-in registry, `ParseRulePackJSON`, multi-staff/per-part linter, unit tests |
| **`cli-wasm-rule-pack-bridge`** | 2 | `cmd/jiwa-cli/{main,main_test}.go`, `cmd/jiwa-wasm/{main,protocol,protocol_test}.go` | CLI `--pack` and `--rules`, stateful WASM `listRulePacks`/`setRulePack`/`lint`, protocol tests |
| **`web-rule-pack-editor-ui`** | 3 | `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/e2e/rule-packs-and-header.spec.ts` | Contracts, WASM client, `RulePackPort`, `rulePackPolicy.ts`, interactive rail, unit + E2E tests |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | Rule-packs oracle progress | `6/7` (`85.71%`) | Zero regression on Checks 1–6 |
| **WASM Size** | Unstripped gzip binary | `~2.01 MiB` | `< 2.50 MiB` (`2,621,440` B) |
| **Lint Speed** | *Abide With Me* golden edit loop | `< 0.5 ms` | `< 1.0 ms` hot-edit SLA |
| **Purity & ISP** | Core floats, domain LOC, ports | `0` floats, `<= 490` LOC, `15` ports | `0` floats, `<= 500` LOC, `15` interfaces (`<= 4` methods) |
| **Offline Purity** | External network requests | `0` requests | Strictly zero network or HTTP `>= 400` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Implement rule-pack parsing, duplicate-key checking, and validation using Go's already-linked `encoding/json` and `strings` packages. Avoid external JSON-schema or regex libraries to protect the `2.5 MB` WASM gzip budget and `pkg/core` zero-dependency purity invariant.
- **Stateless Core & Adapter Isolation (12-Factor):** Keep `pkg/core/lint` 100% pure, deterministic, and side-effect-free (`Score + RulePack -> []Diagnostic`). Isolate mutable `activePack` session state inside `cmd/jiwa-wasm/protocol.go`, filesystem/stdin I/O inside `cmd/jiwa-cli/main.go`, and DOM/scroll/focus rendering strictly inside `web/src/editor/adapters/`.

### Explicit Out-of-Scope Guardrails

- **Deferred to Epic 2:** MuseScore-style Engraved Score Header (`score-header-title`, `score-header-composer`, `score-header-tempo`) and Check 7 of `./scripts/goal-rule-packs-oracle.sh`.
- **Non-Goals:** Cloud or remote rule-pack registries, server-side linting, or rule-pack persistence across browser sessions.
- **Strictly Untouched:** `pkg/core/score/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.

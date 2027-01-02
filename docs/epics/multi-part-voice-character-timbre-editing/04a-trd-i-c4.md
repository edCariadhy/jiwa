# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`multi-part-voice-character-timbre-editing`)

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: true`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [editor-timbre-domain, editor-timbre-ui-and-e2e]`  
> **Execution Waves:** `domain_waves: [editor-timbre-domain:1, editor-timbre-ui-and-e2e:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

Conductors and arrangers can shape one part's tone today, yet unifying voice character across multiple staves forces repetitive edits and fragments undo history. Wave 1 adds pure multi-part timbre targeting, mixed-state detection, and flat atomic batch commands in the editor domain, while Wave 2 builds focus-stable part chips, section shortcuts, mixed indicators, and an offline browser suite. Keeping domain files under five hundred lines, ports frozen, and entry bundle growth at zero bytes lifts the goal oracle to eleven of eleven checks.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains** | Two disjoint domains across two ordered execution waves |
| **Wave 1 Foundation** | New `timbreMultiPartPolicy.ts`, synced target list, flat `BatchCommand` |
| **Wave 2 Delivery** | Cached part chips, section shortcuts, mixed UI, offline E2E |
| **Bundle & Chunk Split** | Zero entry-bundle growth (`+0 B`); lazy timbre and arrange chunks |
| **Ontology & Port Gate** | Zero edits to `docs/ontology.cue` (`238` files) or `ports.ts` (`15`) |
| **Goal Oracle Exit** | Lift oracle from `10/11` (`90.91%`) to `11/11` (`100.0%`) offline |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow arranger Nadia, choir director Bima, and singer Sinta working offline on the 16-bar Ode to Joy choir score:

1. **Open the SATB score and inspect targets:** Nadia opens the demo offline and activates the Sound & Timbre panel. Four toggleable part chips (`Soprano`, `Alto`, `Tenor`, `Bass`) and quick shortcuts (`All`, `Upper`, `Lower`) appear alongside the existing single-part dropdown.
2. **Select Tenor and Bass safely:** Bima clicks `Lower` (or toggles Tenor and Bass chips directly). Only Tenor and Bass become pressed; attempting to turn off the sole remaining chip is blocked cleanly with a polite announcement so the target set is never empty.
3. **Apply voice character in one atomic pass:** Bima picks `Choir Ooh`, raises Brightness to `80%`, and softens Warmth to `45%`. Each edit dispatches one flat batch command so Tenor and Bass update together while Soprano and Alto stay completely untouched.
4. **Inspect mixed state across all four parts:** Nadia clicks `All` to compare the whole choir. Because Soprano and Alto differ from Tenor and Bass, the amber mixed badge appears, the preset menu shows `"Mixed presets…"`, and differing slider outputs display `"Mixed"`.
5. **Undo and inspect safely on rehearsal links:** Nadia returns to `Lower` and presses `Ctrl+Z` once to revert Warmth across both parts together, then verifies Redo restores both. Meanwhile, Sinta opens a shared `#s=` rehearsal link and inspects part chips and mixed values while every mutating control remains locked.

### Non-Negotiable Architectural Invariants

- **Strict command-only mutations:** Domain policies and UI adapters never mutate `ScoreDTO` directly; every edit dispatches typed `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, or flat `BatchCommand` payloads through `DispatchTimbreCommand`.
- **Domain purity and 500-line ratchet:** Every file under `web/src/editor/domain/*.ts` must stay at or below `500` lines with zero DOM, browser global, WASM, Verovio, `localStorage`, or adapter imports.
- **Oracle static token lock:** Keep flat `BatchCommand` synthesis wired directly in `web/src/editor/domain/timbrePolicy.ts`, and expose `timbre-part-chip`, `timbre-group-all`, and `timbre-mixed-badge` in `web/src/editor/adapters/timbrePanelView.ts`.
- **Locked editor ports and Vite config:** Leave `web/src/editor/domain/ports.ts` untouched at `15` exported interfaces and leave `web/vite.config.ts` untouched so `index-*.js` absorbs `0 B` of growth.
- **Backward compatibility and live hot-swap:** Preserve single-part `timbre-part-select` behavior, existing single-part unit test payloads, and live playback hot-swap with zero playback stops and zero score re-engravings on timbre commits.
- **Charter path guardrails:** Restrict all edits to `web/src/**`, `web/e2e/**`, and `docs/epics/**`; never touch Go core, WASM contracts, engraver, playback, ontology, or frozen oracle scripts.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 5, `jiwa` connects choir directors, arrangers, and rehearsing singers to the frozen Go WASM engine, Web Audio runtime, Verovio engraver, and local storage through the multi-part voice-character editor subsystem.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Bima (Choir Director)** | Desktop User | Shapes vocal sections via shortcuts and chips during live rehearsal |
| **Nadia (Arranger)** | Desktop User | Targets multi-staff selections, edits voice character, runs 1-step Undo |
| **Sinta (Singer)** | Desktop / Mobile | Inspects chips and mixed readouts on `#s=` links with edits locked |
| **Go Core WASM** | Frozen Upstream | Executes flat `BatchCommand`, tracks 1-step Undo/Redo, exports JSON |
| **Web Audio Playback** | Frozen Runtime | Hot-swaps compiled timbre plans live with zero playback stop |
| **Verovio 4.5.1 WASM** | Frozen Engraver | Engravings stay untouched; timbre commits skip score re-engraving |
| **Storage & Oracle** | Browser / Gate | Persists custom presets locally; Playwright & oracle certify Check 11 |

---

## 3. C4 Level 2 — Containers, Bounded Domains & Execution Waves

This epic executes across **two disjoint bounded domains in two ordered waves** (`domains: [editor-timbre-domain, editor-timbre-ui-and-e2e]`, `domain_waves: [editor-timbre-domain:1, editor-timbre-ui-and-e2e:2]`). Wave 1 merges the pure multi-part state, mixed-state aggregation, and flat `BatchCommand` synthesis onto `main`, unlocking Wave 2 UI adapters, styles, and Playwright E2E with zero file overlap.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Why Two Ordered Execution Waves

- **Compile-time contract handoff:** Wave 2 adapters import `TimbreMultiPartPolicy`, the new `timbreTargetPartIds` snapshot field, and the `ToggleTimbrePart` and `SelectTimbreGroup` action variants landed by Wave 1.
- **Independent domain purity proof:** Wave 1 proves `domainPurity.test.ts`, the `<= 500`-line ratchet across `editorSession.ts` and `timbrePolicy.ts`, and flat `BatchCommand` atomicity before any DOM code lands.
- **Zero merge conflict risk:** Wave 1 edits exclusively inside `web/src/editor/domain/**` and domain tests, while Wave 2 edits exclusively inside `web/src/editor/adapters/**`, `web/src/styles/editor.css`, adapter tests, and `web/e2e/multi-part-timbre-edit.spec.ts`.

### Bounded Domain Ownership Matrix

| Wave & Domain | Exclusive Write Paths | Primary Deliverable |
| :--- | :--- | :--- |
| **W1: `editor-timbre-domain`** | `web/src/editor/domain/{actions,timbrePolicy,timbreMultiPartPolicy,editorSession,studioHomePolicy,staffArrangePolicy}.ts`, domain unit tests | Synced target IDs, `Selection2D` init, groups, mixed summary, flat `BatchCommand` |
| **W2: `editor-timbre-ui-and-e2e`** | `web/src/editor/adapters/{timbrePanelView,arrangeRightInspectorView}.ts`, `web/src/styles/editor.css`, adapter unit tests, `web/e2e/multi-part-timbre-edit.spec.ts` | Cached chips, section buttons, mixed badge/outputs, CSS, offline E2E |

**Shared Test File Coordination:** `web/src/editor/timbre.test.ts` covers both domain policy tests (top section) and `TimbrePanelView` adapter tests (bottom section). Wave 1 updates only domain-layer test blocks and merges to `main` first; Wave 2 subsequently extends adapter-layer test blocks on top of merged Wave 1.

**Read-Only References:** `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/selection2d.ts`, `web/src/editor/domain/cursor.ts`, `web/vite.config.ts`, `web/public/demos/ode-to-joy.jiwa.json`, `web/e2e/helpers/offlineHarness.ts`, and `scripts/goal-expressive-directions-oracle.sh`.

**Must Never Touch:** `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

### Layer-2 Cross-Domain State Handoff Omission (`state_diagram_needed: false`)

No separate Layer-2 state handoff diagram is authored for Epic 5. `TimbrePanelView` is already an existing modeless drawer (`timbrePanelOpen: boolean`) with no new modal focus-scope lifecycle, posture airgap, or async approval state machine; multi-part targeting extends pure synchronous target selection and command synthesis.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes `bizwf ontology check --json` cleanly (`238` checked files, `0` diagnostics). Every new and modified source file remains inside the existing `web_editor` domain, whose declared `allowed_imports` is `["web_contracts"]`.

| Ontology Domain | Declared `allowed_imports` | Epic 5 Compliance |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | Adds pure `timbreMultiPartPolicy.ts` plus adapter updates; zero sibling imports |
| **`web_contracts`** | `[]` | Frozen; consumed read-only by `web_editor` |
| **`web_core_client`, `web_engraver`, `web_playback`** | `["web_contracts"]` | Frozen; zero edits in Epic 5 |
| **`pkg/core/*`** | Pure stdlib domains | Frozen; zero edits in Epic 5 |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** Target normalization, `Selection2D` part extraction, role-group matching, mixed-state detection, and flat `BatchCommand` synthesis live strictly in pure `web/src/editor/domain/*.ts` modules with zero DOM or browser storage references.
- **Cognitive complexity and 500-line ceiling:** Extracting `timbreMultiPartPolicy.ts` (~150–210 lines) keeps `timbrePolicy.ts` (currently `457` lines) and `editorSession.ts` (currently `491` lines) safely at or below `495` lines while preserving `"BatchCommand"` in `timbrePolicy.ts`.
- **Consumer-owned narrow ports:** Zero new interfaces or methods are added to `web/src/editor/domain/ports.ts`, keeping it locked at `15` exported interfaces.
- **Parse-don't-validate at boundaries:** `TimbreMultiPartPolicy` normalizes, deduplicates, and score-orders target part IDs once at action entry, guaranteeing non-empty live targets whenever a score has parts.
- **Gated patterns only:** Compose pure static policy helpers and immutable value summaries with native DOM buttons and ARIA attributes—zero third-party multi-select or chip dependencies.

---

## 5. Frozen Cross-Domain Contracts

### 5.1 Wave 1 — `editor-timbre-domain`

#### A. Snapshot State, New Actions & `editorSession.ts` Line Budget

Extend `EditorSnapshot` in `actions.ts` with one immutable array kept strictly synchronized with `timbreTargetPartId`:

- **Snapshot field:** `readonly timbreTargetPartIds: readonly string[]`.
- **Synchronization invariant:** When `score` has one or more parts, `timbreTargetPartIds` contains at least one valid `partId` in score order and `timbreTargetPartId === timbreTargetPartIds[0]`. When `score === null`, `timbreTargetPartIds` is `[]` and `timbreTargetPartId` is `null`.
- **New `EditorAction` variants (`actions.ts`):**
  - `{ readonly type: "ToggleTimbrePart"; readonly partId: string }`
  - `{ readonly type: "SelectTimbreGroup"; readonly group: TimbreSectionGroup }` where `TimbreSectionGroup = "all" | "upper" | "lower"`.
- **Compact `editorSession.ts` wiring (`<= 495` lines):** Spread `TimbrePolicy.initialSnapshotFields()` inside `EditorSessionFactory.createBooting()`, add `"ToggleTimbrePart"` and `"SelectTimbreGroup"` to the existing timbre switch case, spread `TimbrePolicy.targetsForScore(action.score)` in `handleBootSucceeded`, and pass `timbreTargetPartIds: tSync.timbreTargetPartIds` in `handleDispatchSucceeded`.

#### B. Pure Helper Module (`web/src/editor/domain/timbreMultiPartPolicy.ts`)

Create a pure sibling domain module exporting `TimbreSectionGroup`, `MultiPartTimbreSummary`, and `TimbreMultiPartPolicy` with zero DOM, WASM, adapter, or storage dependencies:

```ts
export type TimbreSectionGroup = "all" | "upper" | "lower";

export interface MultiPartTimbreSummary {
  readonly targetPartIds: readonly string[];
  readonly primaryPartId: string | null;
  readonly presetMixed: boolean;
  readonly mixedFields: ReadonlySet<TimbreShapeKey>;
  readonly hasMixedValues: boolean;
}
```

| Helper Method | Frozen Behavior |
| :--- | :--- |
| **`resolveSelectionPartIds`** | Maps `Selection2D` staff range (`anchorStaffIdx..extentStaffIdx`) via `CursorPosition.listStaves` to unique `partId`s in score order |
| **`resolveTargetPartIds`** | Normalizes valid live target IDs in score order; falls back to primary `resolveTargetPartId` when empty |
| **`togglePartId`** | Adds or removes a valid `partId` in score order; rejects removing the sole active part with a polite warning |
| **`resolveGroupPartIds`** | Maps `"all"` to all parts, `"upper"` to `soprano` or `alto`, and `"lower"` to `tenor` or `bass` in score order |
| **`hasDistinctGroup`** | Returns `true` iff a role group is a non-empty proper subset (`0 < ids.length < score.parts.length`) |
| **`reconcileTargetPartIds`** | Resets to `[parts[0].partId]` on `load` or `preset`; prunes deleted parts on `edit` with fallback to first surviving part |
| **`summarizeMultiPartTimbre`** | Compares resolved effective preset and all 6 slider fields across targets to compute `presetMixed` and `mixedFields` |

#### C. Action Transitions & Lifecycle Sync (`timbrePolicy.ts`, `studioHomePolicy.ts`, `staffArrangePolicy.ts`)

- **`ToggleTimbrePanel` (opening):** When `action.partId` is omitted and `Selection2D` spans two or more distinct parts, initialize `timbreTargetPartIds` from `resolveSelectionPartIds`. Otherwise honor an explicit valid `action.partId` as `[action.partId]`, preserve valid existing `timbreTargetPartIds`, or fall back to `[resolveTargetPartId(...)]`.
- **`SelectTimbrePart`:** Validates `partId` exists and sets `timbreTargetPartIds = [partId]` and `timbreTargetPartId = partId` for full backward compatibility with `timbre-part-select`.
- **`ToggleTimbrePart`:** Calls `togglePartId`; when blocked on the sole remaining part, leaves state unchanged and emits `{ type: "AnnouncePolite", message: "At least one part must remain selected." }`.
- **`SelectTimbreGroup`:** Sets `timbreTargetPartIds` to `resolveGroupPartIds(score, action.group)` when non-empty; safe no-op when empty (for example, `"lower"` on a String Quartet).
- **`FocusPart` (`staffArrangePolicy.ts`):** When `snap.timbrePanelOpen` is `true`, updates both `timbreTargetPartId` and `timbreTargetPartIds` to `[targetPart.partId]`.
- **`StudioHomePolicy.buildReturnReset` (`studioHomePolicy.ts`):** Resets `timbrePanelOpen: false`, `timbreTargetPartId: null`, and `timbreTargetPartIds: []`.
- **Snapshot test fixture ripple:** Add `timbreTargetPartIds: []` (and targeted assertions) to raw `EditorSnapshot` fixtures in `directionNotesPolicy.test.ts`, `studioHomePolicy.test.ts`, and `staffArrangePolicy.test.ts`.

#### D. Flat Atomic `BatchCommand` Synthesis (`web/src/editor/domain/timbrePolicy.ts`)

Keep all multi-part `BatchCommand` synthesis inside `timbrePolicy.ts` (satisfying the oracle's `"BatchCommand"` check directly on `timbrePolicy.ts`):

- **Target resolution:** If explicit `action.partId` is provided, target `[action.partId]` (preserving 100% single-part unit test compatibility). Otherwise target `TimbreMultiPartPolicy.resolveTargetPartIds(...)`.
- **`buildSetPresetCommandForParts`:** Validate built-in preset or resolve `custom:<id>` from score or stored presets. When rehydrating a local-only custom preset, prepend at most **one** `SaveCustomTimbre` command. Append `SetPartTimbre` only for parts whose timbre actually changes. Collapse `0` commands to `null`, `1` command to that single command, and `>= 2` commands to **1 flat `BatchCommand`** (keeping `label: "rehydrate-timbre"` for single-part custom rehydration and `label: "multi-part-timbre"` for multi-part batches).
- **`buildUpdateShapeCommandForParts`:** For each targeted part independently, resolve that part's own base layer, patch onto its existing shape, and prune against its own base shape (preserving explicit `0`s and untouched fields). Emit `SetPartTimbre` only for changed parts and collapse to `null`, a single command, or **1 flat `BatchCommand`** (`label: "multi-part-timbre-shape"`). Duplicate `change` events after `input` collapse cleanly to `null` for 1-step Undo.
- **`buildResetCommandForParts`:** Emit `SetPartTimbre` (`timbre: null`) only for targeted parts with a non-undefined `timbre`, collapsing to `null`, a single command, or **1 flat `BatchCommand`** (`label: "multi-part-timbre-reset"`).
- **`SaveCustomTimbre`:** Derives the saved preset from the primary targeted part (`action.partId ?? targetPartIds[0]`) via the existing single-command path.

---

### 5.2 Wave 2 — `editor-timbre-ui-and-e2e`

#### A. `TimbrePanelView` DOM Contract, Mixed-State UI & Focus Stability (`timbrePanelView.ts`)

Extend `TimbrePanelViewModel` with `targetPartIds`, `summary: MultiPartTimbreSummary`, `canShowGroups`, `hasUpperGroup`, `hasLowerGroup`, and `activeGroup: TimbreSectionGroup | null`, while keeping `partOptionsSignature()` keyed on `${p.partId}:${p.name}:${p.role}`:

| Control / Hook | Contract & Accessibility |
| :--- | :--- |
| **`[data-testid="timbre-part-chip"]`** | `<button type="button">` inside `role="group"`, carrying `data-part-id`, `data-role`, `aria-pressed`, and `data-sole-selected="true"` (never disabled so focus never drops) |
| **`[data-testid="timbre-group-all"]`** | Visible when `parts.length >= 2`; `aria-pressed="true"` iff all parts targeted |
| **`timbre-group-upper` / `lower`** | Visible strictly when `hasDistinctGroup` is `true`; `aria-pressed="true"` on exact match |
| **`[data-testid="timbre-mixed-badge"]`** | `<p role="status" aria-live="polite">`; hidden unless `summary.hasMixedValues` is `true` |
| **`timbre-preset-select` mixed state** | Persistent disabled hidden `"Mixed presets…"` option before `Built-In` `<optgroup>` (keeps `Built-In` at `14`); `value = ""` when `presetMixed`; disables Delete Custom |
| **Slider mixed outputs** | When `mixedFields.has(field)`, set `<output>` to `"Mixed"` and `aria-valuetext="Mixed"` while keeping `<input type="range">` interactive at the primary part's value |

- **In-place DOM caching:** Cache chip buttons in a `Map<string, HTMLButtonElement>` and rebuild chips and `<option>` nodes strictly when `partOptionsSignature()` changes. Normal renders update `aria-pressed`, `dataset`, `.hidden`, `.value`, and `.textContent` in place so `document.activeElement` never detaches on chip clicks or slider drags.
- **Backward-compatible payload rule:** Include `partId: activePartIds[0]` on `SetPartTimbrePreset`, `UpdatePartTimbreShape`, and `ResetPartTimbre` when `activePartIds.length === 1`, and **omit `partId`** when `activePartIds.length > 1` so `TimbrePolicy` resolves `snap.timbreTargetPartIds`. Keep `partId: this.activePartId` on `SaveCustomTimbre` and keep `SelectTimbrePart` on `timbre-part-select`.
- **Read-only `#s=` lock and XSS safety:** Keep chips, section shortcuts, `timbre-part-select`, and mixed-state inspection enabled on `#s=` rehearsal links while disabling preset select, all 6 sliders, reset, and custom preset actions. Use zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML`.

#### B. `ArrangeRightInspectorView` Multi-Part Selection Handoff (`arrangeRightInspectorView.ts`)

Compute `hasMultiPartSelection = TimbreMultiPartPolicy.resolveSelectionPartIds(snap.score, snap.selection).length >= 2` inside `ArrangeRightInspectorViewModel`. When `hasMultiPartSelection` is `true`, `buildSoundTabAction()` returns `{ type: "ToggleTimbrePanel", open: true }` (omitting `partId` so `ToggleTimbrePanel` adopts the multi-part `Selection2D`); otherwise it keeps `{ type: "ToggleTimbrePanel", open: true, partId: this.activePartId }` so existing single-part unit tests remain green.

#### C. Responsive Styling (`web/src/styles/editor.css`)

Style `.jiwa-timbre-groups`, `.jiwa-timbre-part-chips`, `.jiwa-timbre-chip`, and `.jiwa-timbre-mixed-badge` using `display: flex; flex-wrap: wrap` and `min-width: 0` with clear pressed states and high-contrast amber mixed-state styling. Ensure zero horizontal overflow (`scrollWidth <= innerWidth + 1`) across docked (`276px`), floating (`300px`), desktop (`1440x900`), and mobile (`390x844`) viewports.

#### D. Offline Playwright E2E Suite (`web/e2e/multi-part-timbre-edit.spec.ts`)

- **Required static tokens:** Reference `timbre-part-chip`, `timbre-group-all`, `timbre-preset-select`, and `timbre-slider-brightness`.
- **Deterministic SATB verification flow (`/?audio=synth` -> `[data-testid="hero-open-score-btn"]`):**
  1. Assert `>= 60` rendered `.jiwa-page svg g.note` elements on Ode to Joy and open Sound & Timbre (`inspector-tab-sound`).
  2. Assert 4 SATB `timbre-part-chip` controls, last-part guard on sole active chip, `timbre-group-all`/`upper`/`lower`, and chip toggling leaving only Tenor (`p_175`) and Bass (`p_253`) pressed.
  3. Apply `"choir-ooh"`, set `timbre-slider-brightness` to `80`, and set `timbre-slider-warmth` to `45`; verify via `exportJiwaJsonText(page)` that `p_175` and `p_253` both carry `{ presetId: "choir-ooh", shape: { brightnessPct: 80, warmthPct: 45 } }` while Soprano (`p_17`) and Alto (`p_97`) remain `undefined`.
  4. Click `timbre-group-all` to assert visible `[data-testid="timbre-mixed-badge"]` and `"Mixed"` brightness/warmth outputs; return to `timbre-group-lower` to assert the badge hides.
  5. Press `${MOD_KEY}+z` once and assert exported JSON reverts Warmth on **both** Tenor and Bass together; press `${MOD_KEY}+Shift+z` to restore both; press `${MOD_KEY}+z` three times to revert both parts back to `undefined`, and Redo once to restore `"choir-ooh"` on both.
  6. Assert zero horizontal overflow on desktop (`1440x900`) and mobile (`390x844`), zero console/page errors, zero external network requests, and zero HTTP `>= 400` responses.

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 5 |
| :--- | :--- |
| **Pure Core vs. Impure Shell** | Domain policies contain zero DOM, browser, WASM, or storage imports |
| **Explicit Dependencies (12-Factor II)** | Zero new npm or Go dependencies; native DOM and ARIA primitives only |
| **Stateless Processes (12-Factor VI)** | Target selection stays ephemeral UI state; score edits flow via WASM commands |
| **Explicit Cross-Domain Contracts** | Wave 1 and Wave 2 communicate solely through snapshot, action, and summary types |
| **Disjoint Wave Ownership (12-Factor Agent)** | Wave 1 merges domain contracts onto `main` before Wave 2 fans out into UI and E2E |
| **Machine-Checkable Oracles** | Every AC maps to Vitest, purity ratchet, Vite budgets, E2E, and frozen oracle |

---

## 7. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Goal Oracle** | `11/11` (`100.0%`) | All 11 checks `PASS`, zero regressions |
| **Domain File Ceiling** | `<= 495` LOC per file | Hard fail `> 500` LOC (`domainPurity.test.ts`) |
| **Entry JS Bundle** | `~111 KB` raw / `~30 KB` gz (`+0 B`) | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Editor Ports Gate** | Untouched (`15` interfaces) | Exact match `15` `export interface` blocks |
| **Undo Atomicity** | `1` Undo reverts all targeted parts | Zero nested batches; `<= 1` `SaveCustomTimbre` |
| **Responsive Fit** | `0 px` horizontal overflow | `scrollWidth <= innerWidth + 1` |

### Mandatory Stage 6 Verification Gates

1. **Wave 1 Gate (`editor-timbre-domain`):** `npm --prefix web run typecheck` and `npm --prefix web run test` pass `domainPurity.test.ts`, `timbre.test.ts`, `directionNotesPolicy.test.ts`, `studioHomePolicy.test.ts`, and `staffArrangePolicy.test.ts` with `ports.ts` untouched (`15` interfaces).
2. **Wave 2 Unit & Build Gate (`editor-timbre-ui-and-e2e`):** `npm --prefix web run typecheck`, `npm --prefix web run test` (including `timbre.test.ts` and `arrangeErgonomicsViews.test.ts`), and `npm --prefix web run build` pass within `<= 160 KB` raw / `<= 60 KB` gz (`>= 4` chunks, zero `vite.config.ts` edits).
3. **Offline Playwright E2E Gate:** `npx --prefix web playwright test e2e/multi-part-timbre-edit.spec.ts --reporter=list` passes offline with verified SATB Tenor+Bass mutation, untouched Soprano/Alto, single-step Undo/Redo, mixed-state badge, responsive fit, and zero console/page/HTTP `>= 400` errors.
4. **Ontology & Frozen Goal Oracle Gate:** `bizwf ontology check --json` reports `0` diagnostics, and `./scripts/goal-expressive-directions-oracle.sh` reports `checks=11/11` and `BIZWF_ORACLE_METRIC=100.0` with all modified files strictly inside Charter Allowed Paths.

---

## 8. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B layer separation (`AGENTS.md` Section 1):** Pure Go core (`pkg/core`), delegated Verovio engraving behind `EngraverPort`, and the TypeScript Web UI remain strictly separated; all score mutations flow through typed WASM commands.
- **Asset cache-busting (`AGENTS.md` Section 1):** Vite hashes all entry and lazy chunks (`editor-domain-*`, `timbre-*`, `arrange-*`) automatically while `jiwa-core.wasm` and `wasm_exec.js` retain their build-time content-hash query parameters.
- **Ontology and port stability (`docs/ontology.cue`, `ports.ts`):** All Wave 1 and Wave 2 modules stay within `web_editor` (`allowed_imports: ["web_contracts"]`) with zero edits to `docs/ontology.cue`, `web/vite.config.ts`, or `web/src/editor/domain/ports.ts`.
- **Clean repository conventions (`AGENTS.md` Section 2):** All specifications live under `docs/epics/multi-part-voice-character-timbre-editing/` as plain Markdown and paired Excalidraw v2 scenes with zero proprietary YAML frontmatter.

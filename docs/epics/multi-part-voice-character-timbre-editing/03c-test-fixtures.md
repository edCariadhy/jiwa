# 03c. Independent Test Plan & Fixtures — `multi-part-voice-character-timbre-editing`

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Role:** QA Agent (Stage 3B — Black-Box Independent Test Plan & Fixtures)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:expressive-directions-and-director-notes`)  
> **Inputs Read:** `02b-epic-prd.md`, `04a-trd-i-c4.md` (stub), `AGENTS.md`, `web/package.json`, `scripts/goal-expressive-directions-oracle.sh` (Check 11)  
> **Black-Box Guarantee:** Zero files under `internal/adapters/*` or `(^|/)src/*` were read or modified.

---

## 1. Pre-Flight Gate & Scope Summary

| Gate Check | Result | Evidence |
| :--- | :---: | :--- |
| Upstream `02b-epic-prd.md` approved | `PASS` | `bizwf board --json` → `status: "approved"`, `approved_by: "goal-charter:expressive-directions-and-director-notes"` |
| `04a-trd-i-c4.md` / `05a-trd-ii.md` | `STUB` | `04a-trd-i-c4.md` is placeholder (in progress by `software-principal`); no `domains/*/05a-trd-ii.md` published yet |
| Forbidden path isolation | `PASS` | Zero reads/writes to `internal/adapters/*` or `web/src/*` |
| AC coverage | `12/12` | Every criterion `AC-1`..`AC-12` mapped to deterministic fixtures, mutant-killing boundary cases, and SEiT oracle commands |

---

## 2. Shared Deterministic Baseline Fixtures

### Fixture F-0: Ode to Joy SATB Demo Cold Boot (`/?audio=synth`)
```json
{
  "url": "/?audio=synth",
  "entryAction": "click [data-testid=\"hero-open-score-btn\"]",
  "expectedScore": {
    "minRenderedNotes": 60,
    "parts": [
      { "partId": "p_17", "name": "Soprano", "role": "soprano", "defaultPresetId": "choir-aah", "initialTimbre": null },
      { "partId": "p_97", "name": "Alto", "role": "alto", "defaultPresetId": "choir-aah", "initialTimbre": null },
      { "partId": "p_175", "name": "Tenor", "role": "tenor", "defaultPresetId": "choir-aah", "initialTimbre": null },
      { "partId": "p_253", "name": "Bass", "role": "bass", "defaultPresetId": "choir-aah", "initialTimbre": null }
    ]
  },
  "builtInPresetOptionCount": 14,
  "choirOohDefaults": {
    "presetId": "choir-ooh",
    "brightnessPct": 38,
    "warmthPct": 78
  },
  "airgapConstraints": {
    "consoleErrors": 0,
    "pageErrors": 0,
    "externalRequests": 0,
    "httpStatusGte400": 0
  }
}
```

> Note: In exported `.jiwa.json`, untouched parts have `timbre === undefined` (key omitted / absent).

### Fixture F-1: Role-Subset & Edge-Case Part Topologies (Unit Tests)
```json
{
  "soloScoreParts": [
    { "partId": "p_solo", "name": "Melody", "role": "soprano" }
  ],
  "upperOnlyChoirParts": [
    { "partId": "p_s", "name": "Soprano", "role": "soprano" },
    { "partId": "p_a", "name": "Alto", "role": "alto" }
  ],
  "stringQuartetParts": [
    { "partId": "p_v1", "name": "Violin I", "role": "violin" },
    { "partId": "p_v2", "name": "Violin II", "role": "violin" },
    { "partId": "p_va", "name": "Viola", "role": "viola" },
    { "partId": "p_vc", "name": "Cello", "role": "cello" }
  ],
  "satbParts": [
    { "partId": "p_s", "name": "Soprano", "role": "soprano" },
    { "partId": "p_a", "name": "Alto", "role": "alto" },
    { "partId": "p_t", "name": "Tenor", "role": "tenor" },
    { "partId": "p_b", "name": "Bass", "role": "bass" }
  ]
}
```

### Fixture F-2: Unhydrated Custom Preset Fixture (Rehydration Deduplication)
```json
{
  "scoreCustomTimbres": [],
  "storedCustomTimbres": [
    {
      "id": "warm-choir",
      "name": "Warm Choir",
      "basePresetId": "choir-ooh",
      "shape": { "brightnessPct": 30, "warmthPct": 88 }
    }
  ],
  "presetId": "custom:warm-choir"
}
```

### Fixture F-3: Target Edit Payload for SATB Lower Voices (E2E)
```json
{
  "targetPartIds": ["p_175", "p_253"],
  "untouchedPartIds": ["p_17", "p_97"],
  "presetId": "choir-ooh",
  "brightnessPct": 80,
  "warmthPct": 45,
  "expectedAfterAllEdits": {
    "p_17": { "timbreAbsent": true },
    "p_97": { "timbreAbsent": true },
    "p_175": { "presetId": "choir-ooh", "shape": { "brightnessPct": 80, "warmthPct": 45 } },
    "p_253": { "presetId": "choir-ooh", "shape": { "brightnessPct": 80, "warmthPct": 45 } }
  },
  "expectedAfter1Undo": {
    "p_17": { "timbreAbsent": true },
    "p_97": { "timbreAbsent": true },
    "p_175": { "presetId": "choir-ooh", "shape": { "brightnessPct": 80 } },
    "p_253": { "presetId": "choir-ooh", "shape": { "brightnessPct": 80 } }
  },
  "expectedAfter3Undos": {
    "p_17": { "timbreAbsent": true },
    "p_97": { "timbreAbsent": true },
    "p_175": { "timbreAbsent": true },
    "p_253": { "timbreAbsent": true }
  }
}
```

---

## 3. Acceptance Criteria Test Matrix (`AC-1` – `AC-12`)

### AC-1 — Synchronized `timbreTargetPartIds` State & Lifecycle (`US-1`, Domain: `editor-timbre-domain`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Initial State | Event / Action | Expected `timbreTargetPartIds` | Expected `timbreTargetPartId` |
| :--- | :--- | :--- | :--- | :--- |
| `AC1-01` | `createBooting()` (`score: null`) | Initial snapshot | `[]` | `null` |
| `AC1-02` | Booting | `BootSucceeded` (SATB score `p_s, p_a, p_t, p_b`) | `["p_s"]` | `"p_s"` |
| `AC1-03` | Targets `["p_t", "p_b"]` | `DispatchSucceeded` (`origin: "load"` or `"preset"`, new score `p_1, p_2`) | `["p_1"]` | `"p_1"` |
| `AC1-04` | Targets `["p_t", "p_b"]`, `timbrePanelOpen: true` | `StudioHomePolicy.buildReturnReset` | `[]` (`timbrePanelOpen: false`) | `null` |
| `AC1-05` | Targets `["p_t", "p_b"]`, `timbrePanelOpen: true` | `FocusPart` (`partId: "p_a"`) | `["p_a"]` | `"p_a"` |
| `AC1-06` | Targets `["p_t", "p_b"]`, `timbrePanelOpen: false` | `FocusPart` (`partId: "p_a"`) | `["p_t", "p_b"]` (unchanged) | `"p_t"` (unchanged) |
| `AC1-07` | Targets `["p_a", "p_t"]` | `reconcileAfterDispatch` (`RemovePart` removes `p_a`) | `["p_t"]` | `"p_t"` |
| `AC1-08` | Targets `["p_t"]` | `reconcileAfterDispatch` (`RemovePart` removes `p_t`, `p_s` & `p_b` remain) | `["p_s"]` | `"p_s"` |
| `AC1-09` | Empty score (`parts: []`) | `BootSucceeded` / `DispatchSucceeded` (`origin: "load"`) | `[]` | `null` |

- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC1-B1` (Desync invariant): Assert `snap.timbreTargetPartId === (snap.timbreTargetPartIds[0] ?? null)` after EVERY transition above.
  - `AC1-B2` (Fixture ripple): Updated raw/spread `EditorSnapshot` fixtures in `directionNotesPolicy.test.ts`, `studioHomePolicy.test.ts` (asserting `timbreTargetPartIds: []`), and `staffArrangePolicy.test.ts` (asserting `timbreTargetPartIds: ["p_b"]`) must pass with no optional/undefined leakage.
  - `AC1-B3` (Dangling part ID on `RemovePart`): Removing all targeted parts must never leave `timbreTargetPartIds: []` while `nextScore.parts.length > 0`.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- timbre.test.ts directionNotesPolicy.test.ts studioHomePolicy.test.ts staffArrangePolicy.test.ts
  ```

---

### AC-2 — Chip Toggle Guard, Role-Aware Groups & `Selection2D` Init (`US-1`, Domain: `editor-timbre-domain`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Score / Initial Targets | Action | Expected `timbreTargetPartIds` | Side Effect / Announcement |
| :--- | :--- | :--- | :--- | :--- |
| `AC2-01` | SATB, `["p_s"]` | `ToggleTimbrePart("p_t")` | `["p_s", "p_t"]` | None |
| `AC2-02` | SATB, `["p_t"]` | `ToggleTimbrePart("p_s")` | `["p_s", "p_t"]` (score order, NOT click order) | None |
| `AC2-03` | SATB, `["p_s", "p_t"]` | `ToggleTimbrePart("p_s")` | `["p_t"]` (`timbreTargetPartId: "p_t"`) | None |
| `AC2-04` | SATB, `["p_t"]` | `ToggleTimbrePart("p_t")` (sole active) | `["p_t"]` (unchanged) | `AnnouncePolite: "At least one part must remain selected."` |
| `AC2-05` | SATB, `["p_s"]` | `ToggleTimbrePart("p_nonexistent")` | `["p_s"]` (unchanged) | Zero state corruption |
| `AC2-06` | SATB, `["p_s"]` | `SelectTimbreGroup("all")` | `["p_s", "p_a", "p_t", "p_b"]` | `timbreTargetPartId: "p_s"` |
| `AC2-07` | SATB, `["p_s"]` | `SelectTimbreGroup("upper")` | `["p_s", "p_a"]` | `timbreTargetPartId: "p_s"` |
| `AC2-08` | SATB, `["p_s"]` | `SelectTimbreGroup("lower")` | `["p_t", "p_b"]` | `timbreTargetPartId: "p_t"` |
| `AC2-09` | String Quartet (`F-1`), `["p_v1"]` | `SelectTimbreGroup("lower")` | `["p_v1"]` (no-op) | Empty role group never blanks targets |
| `AC2-10` | SATB, `["p_s", "p_t"]` | `SelectTimbrePart("p_b")` | `["p_b"]` | Backward compatible single-select |
| `AC2-11` | SATB, `Selection2D` spanning Tenor + Bass staves (`>= 2` parts) | `ToggleTimbrePanel { open: true }` (no `partId`) | `["p_t", "p_b"]` | Score order |
| `AC2-12` | SATB, `["p_s", "p_a"]`, `Selection2D` spanning 1 part | `ToggleTimbrePanel { open: true, partId: "p_b" }` | `["p_b"]` | Explicit `partId` wins |
| `AC2-13` | SATB, `["p_t", "p_b"]`, `Selection2D: null` | `ToggleTimbrePanel { open: true }` (no `partId`) | `["p_t", "p_b"]` | Preserves existing valid multi-part targets |

- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC2-B1` (Order drift): Toggling `p_b` then `p_s` must normalize to score order `["p_s", "p_b"]`, guaranteeing deterministic `timbreTargetPartId`.
  - `AC2-B2` (Empty target set): Attempting to deselect the sole remaining chip must leave state unchanged AND emit the polite announcement.
  - `AC2-B3` (Re-reversed `Selection2D` range): If `anchorStaffIdx > extentStaffIdx` (upward drag selection), `resolveSelectionPartIds` must still return distinct part IDs in score order.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- timbre.test.ts
  ```

---

### AC-3 — Flat Atomic `BatchCommand` Synthesis & Deduplication (`US-2`, Domain: `editor-timbre-domain`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Targeted Parts & Initial Timbre | Mutation | Expected Command Shape |
| :--- | :--- | :--- | :--- |
| `AC3-01` | `["p_t", "p_b"]`, both `undefined` | `SetPartTimbrePreset("choir-ooh")` | `BatchCommand` (`label: "multi-part-timbre"`), 2 `SetPartTimbre` commands (`p_t`, `p_b`), zero nesting |
| `AC3-02` | `["p_t", "p_b"]`, `p_t` already `choir-ooh`, `p_b` `undefined` | `SetPartTimbrePreset("choir-ooh")` | **Single** `SetPartTimbre` for `p_b` only (not a 1-item `BatchCommand`) |
| `AC3-03` | `["p_t", "p_b"]`, both already `choir-ooh` | `SetPartTimbrePreset("choir-ooh")` | `null` (no-op) |
| `AC3-04` | `["p_t", "p_b"]`, `F-2` unhydrated `custom:warm-choir` | `SetPartTimbrePreset("custom:warm-choir")` | **1 flat** `BatchCommand`: **1** `SaveCustomTimbre` followed by 2 `SetPartTimbre` commands (NO nested `BatchCommand`, NO duplicate `SaveCustomTimbre`) |
| `AC3-05` | Single part `["p_s"]`, `F-2` unhydrated `custom:warm-choir` | `SetPartTimbrePreset("custom:warm-choir")` | **1 flat** `BatchCommand` with `label: "rehydrate-timbre"` (preserves `FIX-AC4-03`) |
| `AC3-06` | `["p_s", "p_t"]`: `p_s` = `choir-aah` + `{ warmthPct: 20 }`, `p_t` = `choir-ooh` + `{ reverbPct: 10 }` | `UpdatePartTimbreShape({ brightnessPct: 80 })` | **1 flat** `BatchCommand` (`label: "multi-part-timbre-shape"`): `p_s` keeps `choir-aah` + `warmthPct: 20`, adds `brightnessPct: 80`; `p_t` keeps `choir-ooh` + `reverbPct: 10`, adds `brightnessPct: 80` |
| `AC3-07` | `["p_t", "p_b"]`, both `choir-ooh` + `{ brightnessPct: 80 }` | `UpdatePartTimbreShape({ brightnessPct: 80 })` (duplicate `change` after `input`) | `null` (no-op; guarantees 1 undo step per slider edit) |
| `AC3-08` | `["p_t", "p_b"]`, both `choir-ooh` (default `brightnessPct: 38`) | `UpdatePartTimbreShape({ brightnessPct: 0 })` | **1 flat** `BatchCommand` preserving explicit `brightnessPct: 0` (NOT pruned as falsy!) |
| `AC3-09` | `["p_t", "p_b"]`, `p_t` has override, `p_b` is `undefined` | `ResetPartTimbre` | **Single** `SetPartTimbre { partId: "p_t", timbre: null }` |
| `AC3-10` | `["p_t", "p_b"]`, both have overrides | `ResetPartTimbre` | **1 flat** `BatchCommand` (`label: "multi-part-timbre-reset"`) with 2 `SetPartTimbre { timbre: null }` |
| `AC3-11` | `["p_t", "p_b"]`, both `undefined` | `ResetPartTimbre` | `null` |
| `AC3-12` | `timbreTargetPartIds: ["p_t", "p_b"]`, explicit `action.partId: "p_s"` | `UpdatePartTimbreShape({ brightnessPct: 85 })` | Targets `["p_s"]` only (single-part backward compat) |
| `AC3-13` | `["p_t", "p_b"]`, `p_t` has custom shape | `SaveCustomTimbre { name: "Warm" }` | Single `SaveCustomTimbre` derived from primary targeted part (`p_t`) |

- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC3-B1` (Zero nested `BatchCommand`): For every emitted `BatchCommand`, assert `cmd.commands.every(c => c.type !== "BatchCommand")`.
  - `AC3-B2` (Single `SaveCustomTimbre`): For `AC3-04`, assert `cmd.commands.filter(c => c.type === "SaveCustomTimbre").length === 1`.
  - `AC3-B3` (Explicit `0` falsy bug): Shape value `0` must survive pruning whenever base shape !== `0`.
  - `AC3-B4` (Oracle token lock): `web/src/editor/domain/timbrePolicy.ts` must directly contain `"BatchCommand"`.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- timbre.test.ts
  ```

---

### AC-4 — Pure Mixed-State Aggregation & `500`-Line Purity Ratchet (`US-3`, Domain: `editor-timbre-domain`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Targeted Parts State | Expected `presetMixed` | Expected `mixedFields` | Expected `hasMixedValues` |
| :--- | :--- | :---: | :--- | :---: |
| `AC4-01` | `["p_s"]` (single part) | `false` | `{}` (empty) | `false` |
| `AC4-02` | `["p_s", "p_a"]`, both `undefined` (both default `choir-aah`) | `false` | `{}` | `false` |
| `AC4-03` | `["p_s", "p_t"]`: `p_s` `undefined` (`choir-aah`), `p_t` explicit `{ presetId: "choir-aah" }` | `false` | `{}` | `false` |
| `AC4-04` | `["p_s", "p_t"]`: `p_s` `choir-aah`, `p_t` `choir-ooh` (no custom shape overrides) | `true` | Fields where `choir-aah` and `choir-ooh` defaults differ (includes `brightnessPct`, `warmthPct`) | `true` |
| `AC4-05` | `["p_t", "p_b"]`: both `choir-ooh`, `p_t` `brightnessPct: 80`, `p_b` `brightnessPct: 38` | `false` | `{"brightnessPct"}` | `true` |
| `AC4-06` | `["p_t", "p_b"]`: both `choir-ooh`, both `{ brightnessPct: 80, warmthPct: 45 }` | `false` | `{}` | `false` |

- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC4-B1` (`500`-line ratchet): Every `web/src/editor/domain/*.ts` file must have `<= 500` lines (target `<= 495` for `timbrePolicy.ts` and `editorSession.ts`).
  - `AC4-B2` (Purity check): Zero `window`, `document`, `HTMLElement`, `localStorage`, `../adapters/`, or WASM imports in `web/src/editor/domain/*.ts` (`domainPurity.test.ts` + `ETD-04`).
  - `AC4-B3` (Ports lock): `web/src/editor/domain/ports.ts` must remain untouched with exact count `15` `export interface` declarations.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- domainPurity.test.ts timbre.test.ts
  ```

---

### AC-5 — Accessible Part Chips & Role-Aware Group Controls (`US-4`, Domain: `editor-timbre-ui-and-e2e`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Score Topology (`F-1`) | Target Part IDs | Expected Chips | Group Button Visibility & `aria-pressed` |
| :--- | :--- | :--- | :--- | :--- |
| `AC5-01` | `soloScoreParts` (1 part) | `["p_solo"]` | Chips container **hidden**; `timbre-part-select` synced | Groups container **hidden** |
| `AC5-02` | `satbParts` (4 parts) | `["p_t", "p_b"]` | 4 `[data-testid="timbre-part-chip"]` (`p_s, p_a` `aria-pressed="false"`; `p_t, p_b` `aria-pressed="true"`) | `all`: visible `false`; `upper`: visible `false`; `lower`: visible `true` |
| `AC5-03` | `satbParts` (4 parts) | `["p_s"]` (sole active) | `p_s` has `aria-pressed="true"`, `data-sole-selected="true"`, **`disabled === false`** | `all`: `false`; `upper`: `false`; `lower`: `false` |
| `AC5-04` | `upperOnlyChoirParts` (S+A only) | `["p_s", "p_a"]` | 2 chips (`aria-pressed="true"`) | `all`: visible `true`; `upper`: **hidden** (equals full score); `lower`: **hidden** (empty) |
| `AC5-05` | `stringQuartetParts` (non-choral) | `["p_v1"]` | 4 chips | `all`: visible `false`; `upper`: **hidden**; `lower`: **hidden** |

- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC5-B1` (Sole chip focus drop): Setting `disabled = true` on the sole active chip is forbidden because it drops keyboard focus; assert `chip.disabled === false` and `chip.dataset.soleSelected === "true"`.
  - `AC5-B2` (Redundant group buttons): `upper` / `lower` must NOT render when their part set is empty OR equals all parts in `score.parts`.
  - `AC5-B3` (Role attribute & text): Each chip has `data-part-id="<partId>"`, `data-role="<role>"`, and `.textContent === part.name`.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- timbre.test.ts
  ```

---

### AC-6 — Mixed-State Badge, Preset Select & `"Mixed"` Slider Readouts (`US-4`, Domain: `editor-timbre-ui-and-e2e`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Mixed State Summary | `[data-testid="timbre-mixed-badge"]` | `timbre-preset-select` | `timbre-delete-custom-btn` | Slider `<output>` & `aria-valuetext` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `AC6-01` | `hasMixedValues: false` | `hidden === true` | Shows active preset; `"Mixed presets…"` option hidden | Enabled iff `isCustomSelected && !readOnly` | Numeric percentage (e.g. `"80%"`, `"45%"`) |
| `AC6-02` | `presetMixed: true`, `mixedFields: { brightnessPct, warmthPct }` | Visible (`hidden === false`), `role="status"`, `aria-live="polite"`, text includes `"Mixed values across N parts"` | `value === ""`, `dataset.mixed === "true"`, persistent `<option value="" disabled hidden>Mixed presets…</option>` outside both `<optgroup>`s | **`disabled === true`** even if primary part is custom | Brightness & Warmth outputs show `"Mixed"` (`dataset.mixed === "true"`, `aria-valuetext="Mixed"`); `<input type="range">` stays enabled at primary part's numeric value |
| `AC6-03` | `presetMixed: false`, `mixedFields: { brightnessPct }` | Visible (`hidden === false`) | Shows shared preset | Normal rule | Brightness shows `"Mixed"`; other sliders show numeric `%` |

- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC6-B1` (`Built-In` optgroup count): The `"Mixed presets…"` `<option>` must sit **before** `optgroup[label="Built-In"]`, keeping `Built-In` option count strictly equal to `14`.
  - `AC6-B2` (Re-selecting primary part's preset): Because `presetSelect.value === ""` when `presetMixed === true`, selecting the primary part's own preset fires `change` and unifies all targeted parts.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- timbre.test.ts
  ```

---

### AC-7 — In-Place DOM Focus Stability & XSS Safety (`US-4`, Domain: `editor-timbre-ui-and-e2e`)

- **Deterministic Input & Expected Output Fixtures:**
  - `AC7-01` (Focus retention on chip click): Focus `timbre-part-chip[data-part-id="p_t"]`, click it, re-render with updated snapshot (same `partId:name:role` signature) → `document.activeElement` is the **exact same DOM node reference** (`===`).
  - `AC7-02` (Focus retention on slider drag): Focus `timbre-slider-brightness`, trigger `input`, re-render with updated snapshot → `document.activeElement` is the **exact same slider node reference** (`===`).
  - `AC7-03` (Role change invalidates cache): Update part `name` or `role` so `partOptionsSignature()` changes → chips and `<option>`s rebuild cleanly with new text/attributes.
  - `AC7-04` (XSS safety): Static source check across `timbrePanelView.ts` and `arrangeRightInspectorView.ts` finds **zero** occurrences of `innerHTML`, `outerHTML`, or `insertAdjacentHTML`; rendering part name `<img src=x onerror="window.__xss=1">` sets literal `textContent` and leaves `window.__xss === undefined`.
- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC7-B1` (Signature missing `role`): Omitting `part.role` from `partOptionsSignature()` fails `AC7-03` when a part's role changes without changing name/ID.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- timbre.test.ts arrangeErgonomicsViews.test.ts
  ```

---

### AC-8 — Backward-Compatible Payloads, `#s=` Lock & Live Hot-Swap (`US-5`, Domain: `editor-timbre-ui-and-e2e`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Context | User Action | Expected Dispatched Action / Control State |
| :--- | :--- | :--- | :--- |
| `AC8-01` | `activePartIds: ["p_s"]` (length 1) | Adjust brightness slider to `85` | `{ type: "UpdatePartTimbreShape", partId: "p_s", patch: { brightnessPct: 85 } }` (includes `partId`) |
| `AC8-02` | `activePartIds: ["p_t", "p_b"]` (length 2) | Select `"choir-ooh"` / adjust brightness / click reset | Action **omits `partId`** so `TimbrePolicy` resolves `snap.timbreTargetPartIds` |
| `AC8-03` | `activePartIds: ["p_t", "p_b"]` (length 2) | Save custom preset `"Warm Choir"` | `{ type: "SaveCustomTimbre", partId: "p_t", name: "Warm Choir" }` (primary part) |
| `AC8-04` | `ArrangeRightInspectorView`, `Selection2D` spans `>= 2` parts | Click `inspector-tab-sound` | `{ type: "ToggleTimbrePanel", open: true }` (**omits `partId`**) |
| `AC8-05` | `ArrangeRightInspectorView`, `Selection2D` is `null` or 1 part | Click `inspector-tab-sound` | `{ type: "ToggleTimbrePanel", open: true, partId: "p_s" }` (preserves existing assertion) |
| `AC8-06` | Read-only `#s=` mode (`readOnly: true`) | Render `TimbrePanelView` | Chips, group buttons, `timbre-part-select`, and mixed-state badge **enabled**; `timbre-preset-select`, all 6 sliders, reset, save/delete custom **disabled** |
| `AC8-07` | Active playback (`playing: true`) | Edit timbre on targeted parts | Zero `StopPlayback` actions; zero `CoalescedRenderScore` actions (live hot-swap) |

- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC8-B1` (Single-part regression): Omitting `partId` when `activePartIds.length === 1` breaks existing `timbre.test.ts` assertions.
  - `AC8-B2` (Multi-part collapse): Including `partId` when `activePartIds.length > 1` collapses a multi-part edit into a single-part edit.
  - `AC8-B3` (Keyboard forwarding): On chip/group `<button>`s, `Escape` closes the drawer to `.jiwa-sheet`; `Space` forwards to `PlayToggle`; `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` forward to Undo/Redo.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- timbre.test.ts arrangeErgonomicsViews.test.ts
  ```

---

### AC-9 — Playwright E2E: SATB Multi-Part Edit & Untouched Parts Isolation (`US-6`, Domain: `editor-timbre-ui-and-e2e`)

- **Spec File:** `web/e2e/multi-part-timbre-edit.spec.ts`
- **Deterministic Step Sequence (`1440x900`, `/?audio=synth`):**
  1. Click `[data-testid="hero-open-score-btn"]` and assert `.jiwa-page svg g.note` count `>= 60`.
  2. Click `[data-testid="inspector-tab-sound"]` and wait for `[data-testid="timbre-panel"]` visible.
  3. Assert 4 `[data-testid="timbre-part-chip"]` buttons (`p_17`, `p_97`, `p_175`, `p_253`) and visible `[data-testid="timbre-group-all"]`, `[data-testid="timbre-group-upper"]`, `[data-testid="timbre-group-lower"]`.
  4. Verify last-part guard: click sole active chip `p_17` -> remains `aria-pressed="true"`.
  5. Exercise `timbre-group-all` (all 4 pressed), `timbre-group-upper` (`p_17, p_97` pressed), `timbre-group-lower` (`p_175, p_253` pressed), and direct chip toggling leaving only `p_175` + `p_253` pressed.
  6. Select `"choir-ooh"` on `[data-testid="timbre-preset-select"]`, set `[data-testid="timbre-slider-brightness"]` to `"80"`, and set `[data-testid="timbre-slider-warmth"]` to `"45"`.
  7. Export `.jiwa.json` via `exportJiwaJsonText(page)` and assert `F-3.expectedAfterAllEdits`: `p_175` and `p_253` both equal `{ presetId: "choir-ooh", shape: { brightnessPct: 80, warmthPct: 45 } }`; `p_17` and `p_97` remain `timbre === undefined`.
- **Boundary / Mutant Killers:**
  - Must use non-default `brightnessPct: 80` and `warmthPct: 45` (vs `choir-ooh` defaults `38` / `78`) so no-op collapse never silently hides broken writes.
  - Must assert required oracle tokens in spec source: `"timbre-part-chip"`, `"timbre-group-all"`, `"timbre-preset-select"`, `"timbre-slider-brightness"`.
- **SEiT Verification Oracle Command:**
  ```bash
  npx --prefix web playwright test e2e/multi-part-timbre-edit.spec.ts --reporter=list
  ```

---

### AC-10 — Playwright E2E: Mixed-State Detection & Atomic Single-Step Undo/Redo (`US-6`, Domain: `editor-timbre-ui-and-e2e`)

- **Spec File:** `web/e2e/multi-part-timbre-edit.spec.ts` (same deterministic flow continuing from `AC-9`)
- **Deterministic Step Sequence:**
  1. Click `[data-testid="timbre-group-all"]`: assert `[data-testid="timbre-mixed-badge"]` is visible, preset select shows `"Mixed presets…"` (`value === ""`), and brightness/warmth `<output>` elements read `"Mixed"`.
  2. Click `[data-testid="timbre-group-lower"]`: assert `[data-testid="timbre-mixed-badge"]` is hidden and outputs read `"80%"` and `"45%"`.
  3. Press `${MOD_KEY}+z` **once**: export `.jiwa.json` and assert `F-3.expectedAfter1Undo` (warmth reverted on **both** `p_175` and `p_253` in 1 step; `p_17` & `p_97` still `undefined`).
  4. Press `${MOD_KEY}+Shift+z` **once**: assert warmth `45` restored on both `p_175` and `p_253`.
  5. Press `${MOD_KEY}+z` **three times**: assert `F-3.expectedAfter3Undos` (both `p_175` and `p_253` reverted to `timbre === undefined`).
  6. Press `${MOD_KEY}+Shift+z` **once**: assert `"choir-ooh"` restored on both `p_175` and `p_253`.
- **Boundary / Mutant Killers:**
  - If slider `input` + `change` pushed 2 undo steps, step 3 would NOT revert warmth on both parts in a single press.
  - If multi-part edits pushed separate per-part commands instead of 1 flat `BatchCommand`, step 3 would revert only `p_253` and leave `p_175` at `45`.
- **SEiT Verification Oracle Command:**
  ```bash
  npx --prefix web playwright test e2e/multi-part-timbre-edit.spec.ts --reporter=list
  ```

---

### AC-11 — Unit, Typecheck, Build, Responsive & Zero-Error Gates (`US-6`, Domain: `editor-timbre-ui-and-e2e`)

- **Deterministic Verification Thresholds:**
  - `npm --prefix web run typecheck` → exit `0`.
  - `npm --prefix web run test` → exit `0` (all suites green, including `domainPurity.test.ts`, `timbre.test.ts`, `directionNotesPolicy.test.ts`, `studioHomePolicy.test.ts`, `staffArrangePolicy.test.ts`, `arrangeErgonomicsViews.test.ts`).
  - `npm --prefix web run build` → exit `0`; `web/dist/assets/index-*.js` raw `<= 160 KB` (`163,840 B`), gzip `<= 60 KB` (`61,440 B`), JS chunk count `>= 4`.
  - Responsive layout in E2E: `document.documentElement.scrollWidth <= window.innerWidth + 1` at both desktop (`1440x900`) and mobile (`390x844`, Rehearse floating drawer).
  - Runtime hygiene in E2E: `0` console errors, `0` `pageerror`, `0` external network requests, `0` HTTP `>= 400` responses.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && npx --prefix web playwright test e2e/multi-part-timbre-edit.spec.ts --reporter=list
  ```

---

### AC-12 — Goal Oracle `11/11` & Charter Path Guardrails (`US-6`)

- **Deterministic Verification Thresholds:**
  - `./scripts/goal-expressive-directions-oracle.sh` exits `0` with:
    - `BIZWF_ORACLE_METRIC=100.0`
    - `EXPRESSIVE_DIRECTIONS_SUMMARY: checks=11/11 threshold_ok=True`
  - `git diff --name-only` contains ONLY paths under `web/src/**`, `web/e2e/**`, and `docs/epics/**`.
  - Zero diff on protected paths: `web/vite.config.ts`, `web/src/editor/domain/ports.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`.
- **SEiT Verification Oracle Command:**
  ```bash
  ./scripts/goal-expressive-directions-oracle.sh && git diff --name-only
  ```

---

## 4. Behavioral Mutant-Killing Summary Matrix

| Mutant Class | Buggy Behavior Introduced | Killed By |
| :--- | :--- | :--- |
| **Non-atomic multi-part dispatch** | Emits `N` separate `SetPartTimbre` commands instead of 1 `BatchCommand` | `AC3-01`, `AC10` (step 3 single undo) |
| **Nested `BatchCommand` / duplicate `SaveCustomTimbre`** | Maps single-part rehydration builder across `N` parts | `AC3-04`, `AC3-B1`, `AC3-B2` |
| **Duplicate slider `change` undo step** | Second identical dispatch after `input` still pushes a command | `AC3-07`, `AC10` (step 3) |
| **Falsy `0` pruning bug** | Drops explicit `brightnessPct: 0` when base !== `0` | `AC3-08`, `AC3-B3` |
| **Empty target set allowed** | Deselecting sole active chip sets `timbreTargetPartIds: []` | `AC2-04`, `AC2-B2`, `AC9` (step 4) |
| **Disabled sole chip drops focus** | Sets `chip.disabled = true` when `targetPartIds.length === 1` | `AC5-03`, `AC5-B1` |
| **Wrong group button visibility** | Shows `Lower` on String Quartet or `Upper` on SA-only choir | `AC5-04`, `AC5-05`, `AC5-B2` |
| **Stale `partId` payload contract** | Omits `partId` on 1-part edits OR includes `partId` on N-part edits | `AC8-01`, `AC8-02`, `AC8-04`, `AC8-05` |
| **Mixed preset blocks re-select** | Leaves `presetSelect.value` at primary part's preset when `presetMixed` | `AC6-02`, `AC6-B2` |
| **`Built-In` optgroup count drift** | Places `"Mixed presets…"` option inside `Built-In` `<optgroup>` | `AC6-02`, `AC6-B1` |
| **DOM rebuild drops focus** | Rebuilds chip/slider nodes on every render instead of caching | `AC7-01`, `AC7-02` |
| **Stale `timbreTargetPartIds` lifecycle** | Fails to clear on Studio Home or prune on `RemovePart` | `AC1-04`, `AC1-07`, `AC1-08` |
| **Single-part test regression on `rehydrate-timbre`** | Renames single-part rehydration batch label | `AC3-05` |

---

## 5. SEiT Execution Sequence

```bash
# 1. Domain purity, unit tests & fixture ripple verification
npm --prefix web run typecheck
npm --prefix web run test

# 2. Bundle budget check (index-*.js <= 160 KB raw / <= 60 KB gz, >= 4 chunks)
npm --prefix web run build

# 3. Offline Playwright E2E Check 11
npx --prefix web playwright test e2e/multi-part-timbre-edit.spec.ts --reporter=list

# 4. Full goal oracle (must report 11/11, BIZWF_ORACLE_METRIC=100.0)
./scripts/goal-expressive-directions-oracle.sh

# 5. Protected-path guardrail check
git status --short && git diff --name-only
```

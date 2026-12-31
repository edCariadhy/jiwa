# 03c. Independent Test Plan & Fixtures — `spacing-tokens-and-arrange-dock-inspector`

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 2 of 4)  
> **Author Role:** QA Agent (Black-Box Independent Test Plan & Fixtures)  
> **Derived Strictly From:** `02b-epic-prd.md`, `01-destination-document.md`, `AGENTS.md`, and `scripts/goal-arrange-ergonomics-oracle.sh` *(zero implementation files read from `src/` or `internal/adapters/`)*  
> **Target Consumers:** `seit-agent` (`07-working-tool.md`), `swe-agent` (verification only — never weaken fixtures to match buggy code)

---

## 1. Traceability Matrix & Oracle Overview

| AC | Story | Wave / Domain | Primary Verification Layer | Oracle Check / Gate |
| :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | Wave 1 (`web-tokens-and-arrange-domain`) | Static CSS Contract + Style Audit | `check:spacing-and-layout-token-system` |
| **AC-2** | US-2 | Wave 1 (`web-tokens-and-arrange-domain`) | Unit (`staffArrangePolicy` / session) | `check:web-typecheck-and-unit-tests` |
| **AC-3** | US-2 | Wave 1 (`web-tokens-and-arrange-domain`) | Unit (`staffArrangePolicy.test.ts`) | `check:web-typecheck-and-unit-tests` |
| **AC-4** | US-2 | Wave 1 (`web-tokens-and-arrange-domain`) | Unit (`staffArrangePolicy` / session) | `check:web-typecheck-and-unit-tests` |
| **AC-5** | US-2 | Wave 1 (`web-tokens-and-arrange-domain`) | Ratchet (`domainPurity`, `valueObjects`, `timbre`) | `check:web-typecheck-and-unit-tests` |
| **AC-6** | US-3 | Wave 2 (`web-arrange-dock-inspector-chrome`) | Adapter Unit (`arrangeErgonomicsViews.test.ts`) | `check:parts-divisi-and-grouped-palettes-contracts` |
| **AC-7** | US-4 | Wave 2 (`web-arrange-dock-inspector-chrome`) | Adapter Unit (`arrangeErgonomicsViews.test.ts`) | `check:web-typecheck-and-unit-tests` |
| **AC-8** | US-5 | Wave 2 (`web-arrange-dock-inspector-chrome`) | Adapter + Shell Unit (`arrangeErgonomicsViews`, `editorShell`) | `check:parts-divisi-and-grouped-palettes-contracts` |
| **AC-9** | US-3..5 | Wave 2 (`web-arrange-dock-inspector-chrome`) | Airgap + Compat Unit (`arrangeErgonomicsViews`, `editorShell`) | `check:web-typecheck-and-unit-tests` |
| **AC-10** | US-6 | Wave 2 (`web-arrange-dock-inspector-chrome`) | Chrome Unit (`chromeViews.test.ts`) | `check:web-typecheck-and-unit-tests` |
| **AC-11** | All | Cross-Cutting | Typecheck + Full Vitest Suite | `check:web-typecheck-and-unit-tests` |
| **AC-12** | All | Cross-Cutting | Goal Oracle + Git Diff Path Audit | `scripts/goal-arrange-ergonomics-oracle.sh` (`4/8 = 50.0%`) |

---

## 2. Canonical Shared Fixtures (Inputs)

All unit and adapter tests reuse these deterministic input fixtures so assertions remain reproducible across runs.

### FX-SCORE-SATB (`Abide With Me` — 4 Vocal Parts)

```json
{
  "scoreId": "fx_satb_abide",
  "title": "Abide With Me",
  "parts": [
    { "partId": "p_s", "name": "Soprano", "shortName": "S", "role": "soprano", "staves": [{ "staffId": "st_s", "clef": "treble" }] },
    { "partId": "p_a", "name": "Alto",    "shortName": "A", "role": "alto",    "staves": [{ "staffId": "st_a", "clef": "treble" }] },
    { "partId": "p_t", "name": "Tenor",   "shortName": "T", "role": "tenor",   "staves": [{ "staffId": "st_t", "clef": "treble-8vb" }] },
    { "partId": "p_b", "name": "Bass",    "shortName": "B", "role": "bass",    "staves": [{ "staffId": "st_b", "clef": "bass" }] }
  ]
}
```

### FX-SCORE-SOLO (Single-Part Melody)

```json
{
  "scoreId": "fx_solo_melody",
  "title": "Solo Study",
  "parts": [
    { "partId": "p_mel", "name": "Melody", "shortName": "Mel", "role": "melody", "staves": [{ "staffId": "st_mel", "clef": "treble" }] }
  ]
}
```

### FX-SCORE-MIXED (Vocal Roman Ordinal + Multi-Staff Keyboard + Transposing Wind)

```json
{
  "scoreId": "fx_mixed_divisi",
  "title": "Mixed Ensemble",
  "parts": [
    { "partId": "p_s1", "name": "Soprano I",   "shortName": "S1",   "role": "soprano",  "staves": [{ "staffId": "st_s1", "clef": "treble" }] },
    { "partId": "p_s2", "name": "Soprano 2",   "shortName": "S2",   "role": "soprano",  "staves": [{ "staffId": "st_s2", "clef": "treble" }] },
    { "partId": "p_pn", "name": "Piano",       "shortName": "Pno",  "role": "piano",    "staves": [{ "staffId": "st_pn_rh", "clef": "treble" }, { "staffId": "st_pn_lh", "clef": "bass" }] },
    { "partId": "p_cl", "name": "Bb Clarinet", "shortName": "Cl",   "role": "clarinet", "transpose": { "diatonic": -1, "chromatic": -2, "octave": 0 }, "staves": [{ "staffId": "st_cl", "clef": "treble" }] }
  ]
}
```

### FX-VIEWPORTS (Geometry Matrix)

| Label | Width × Height | Expected Layout |
| :--- | :--- | :--- |
| Desktop Wide | `1440 × 900` | 4-zone: header `36px`, left dock `248px` (or `36px` collapsed), workspace `912px` (or `1124px` collapsed), right inspector `280px` |
| Desktop Compact | `1280 × 800` | 4-zone: header `36px`, left dock `248px`, workspace `752px`, right inspector `280px` |
| Tablet Breakpoint | `1024 × 768` | Left dock and right inspector hidden (`display: none`), workspace `100%` |
| Phone Rehearse | `390 × 844` | 0 visible Arrange dock/inspector nodes, touch targets `>= 44px`, `scrollWidth - clientWidth <= 1`, `.jiwa-share-sheet` height `<= 784px` |

---

## 3. Acceptance Criteria Test Specifications & Fixtures (`AC-1` – `AC-12`)

---

### AC-1 (US-1): Complete CSS Token Contract & Zero CDN URLs

**Deterministic Input Payload:**
- Read `web/src/styles/tokens.css` and `web/src/styles/editor.css`.

**Expected Output Fixture:**
- `web/src/styles/tokens.css` defines inside `:root, :root[data-theme="indigo"]`:
  - Spacing scale (4px increments): `--space-0: 0px`, `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-5: 20px`, `--space-6: 24px`, `--space-7: 28px`, `--space-8: 32px`.
  - Border radii: `--radius-sm: 4px`, `--radius-md: 6px`, `--radius-lg: 8px`, `--radius-xl: 10px`, `--radius-card: 14px`, `--radius-pill: 999px`.
  - Z-index ladder: `--z-sheet: 1`, `--z-badge: 15`, `--z-hud: 25`, `--z-dock: 30`, `--z-drawer: 32`, `--z-share-sheet: 33`, `--z-popover: 34`, `--z-strip: 35`, `--z-diff: 36`, `--z-review: 37`, `--z-dropdown: 40`, `--z-modal: 50`.
  - Typography scale: `--text-2xs: 10px`, `--text-xs: 11px`, `--text-sm: 12px`, `--text-base: 13px`, `--text-md: 14px`, `--text-lg: 15px`, `--text-xl: 20px`, `--text-2xl: 32px`.
  - Workspace geometry: `--dock-left-width: 248px`, `--dock-left-collapsed-width: 36px`, `--inspector-right-width: 280px`, `--sheet-gutter: var(--space-6)`, `--control-height-sm: 28px`, `--control-height-md: 34px`, `--touch-target-min: 44px`.
- `web/src/styles/editor.css`:
  - Contains `>= 20` matches for `var(--space-[0-9]+)` (target `>= 40`).
  - Declares `min-width: 0` on `.jiwa-workspace`.
  - Uses `var(--z-*)` on layered chrome (docks, drawers, dropdowns, modals).
  - Preserves `.jiwa-score-header` negative bottom margin (`calc(-1 * var(--space-4))`) locked to `.jiwa-sheet` gap (`var(--space-4)`).
  - Preserves `--spotlight-dim: 0.28`, `lilac` and `pop` mood overrides, and `@media (prefers-reduced-motion: reduce)` covering dock/inspector transitions.
  - Zero occurrences of `https?://fonts.(googleapis|gstatic).com` across `tokens.css` and `editor.css`.
  - Uses `@media (max-width: 1024px)` (unified from `1023px`) hiding Left Dock and Right Inspector from flex flow.

**Boundary / Mutant-Killing Cases:**
- **M-1.1 (Missing token):** Delete any single token from `--space-1`..`--space-8`, `--radius-sm/md/lg`, `--z-dock`, `--z-modal`, `--dock-left-width`, `--inspector-right-width`, `--sheet-gutter`, `--touch-target-min` -> oracle check must fail.
- **M-1.2 (Insufficient token consumption):** Reduce `var(--space-[0-9]+)` usages below `20` in `editor.css` -> oracle check must fail.
- **M-1.3 (CDN leak):** Inject `https://fonts.googleapis.com/css2?family=Inter` or `https://fonts.gstatic.com/...` into either CSS file -> oracle check must fail.
- **M-1.4 (Non-4px spacing drift):** Verify `--space-N` values are exact `N * 4px` integers (no `6px`, `10px`, `14px` in `--space-*`).
- **M-1.5 (Z-index inversion):** Verify strictly monotonic ladder: `sheet (1) < badge (15) < hud (25) < dock (30) < drawer (32) < share-sheet (33) < popover (34) < strip (35) < diff (36) < review (37) < dropdown (40) < modal (50)`.
- **M-1.6 (Horizontal overflow mutant):** Removing `min-width: 0` from `.jiwa-workspace` breaks `912px`/`752px` containment at `1440×900` / `1280×800`.

**SEiT Verification Oracle Command:**
```bash
python3 - <<'PY'
import pathlib, re, sys
t = pathlib.Path("web/src/styles/tokens.css").read_text()
e = pathlib.Path("web/src/styles/editor.css").read_text()
req = [
  "--space-0:", "--space-1:", "--space-2:", "--space-3:", "--space-4:",
  "--space-5:", "--space-6:", "--space-7:", "--space-8:",
  "--radius-sm:", "--radius-md:", "--radius-lg:", "--radius-pill:",
  "--z-sheet:", "--z-dock:", "--z-dropdown:", "--z-modal:",
  "--text-xs:", "--text-sm:", "--text-base:", "--text-md:", "--text-lg:",
  "--dock-left-width: 248px", "--inspector-right-width: 280px",
  "--sheet-gutter: var(--space-6)", "--control-height-sm:", "--control-height-md:",
  "--touch-target-min: 44px",
]
missing = [x for x in req if x not in t]
assert not missing, f"missing tokens: {missing}"
for i in range(9):
    m = re.search(rf"--space-{i}:\s*(\d+)px", t)
    assert m and int(m.group(1)) == i * 4, f"bad --space-{i}: {m}"
uses = len(re.findall(r"var\(--space-[0-9]+\)", e))
assert uses >= 20, f"editor.css var(--space-*) count={uses} < 20"
assert not re.search(r"https?://fonts\.(googleapis|gstatic)\.com", t + e), "CDN font URL forbidden"
ws_block = re.search(r"\.jiwa-workspace\s*\{[^}]*\}", e)
assert ws_block and "min-width: 0" in ws_block.group(0), ".jiwa-workspace missing min-width: 0"
print(f"AC-1 PASS (var(--space-*) uses={uses})")
PY
```

---

### AC-2 (US-2): Typed `AddPart` Forwarding & `FocusPart` Action

**Deterministic Input Payload:**
1. Starting from `FX-SCORE-SATB` (measure 1, active staff `st_a`, stale non-null selection on `ev_a1`):
   - Dispatch `{ type: "AddPart", name: "Soprano 2", shortName: "S2", role: "soprano", clefs: ["treble"], insertAfterPartId: "p_s", timbre: { preset: "choir-soprano" } }`.
2. Dispatch `{ type: "FocusPart", partId: "p_b" }` while Timbre panel is open (`timbrePanelOpen: true`).

**Expected Output Fixture:**
1. `AddPart`:
   - Forwards `insertAfterPartId: "p_s"` and `timbre` directly to the Go core command with zero `as any` casts in `actions.ts` / `editorSession.ts`.
   - New part (Go-minted ID matching `/^p_/`, e.g., `p_5`) is inserted at **index `1`** (immediately after `p_s`, before `p_a`).
   - `lastEnteredEventId` does **NOT** equal the minted `p_*` PartID (no PartID pollution).
   - Active cursor/focus moves to the newly minted part's first staff at the current measure.
   - Stale selection is cleared (`selection === null`).
   - `RehearsalState` reconciles to include the new `partId` (e.g., `stagePositions` contains `p_5`, no crash or missing stage node).
2. `FocusPart`:
   - Cursor moves to `p_b`'s first staff (`st_b`) at the **current measure** (measure number preserved).
   - Stale selection is cleared (`selection === null`).
   - `timbreTargetPartId` syncs to `"p_b"` when Timbre is open.

**Boundary / Mutant-Killing Cases:**
- **M-2.1 (Drop `insertAfterPartId`):** Omitting `insertAfterPartId` appends `Soprano 2` at index `4` instead of index `1` -> fails index assertion.
- **M-2.2 (`createdEventId` pollution):** Writing Go's returned `p_*` into `lastEnteredEventId` -> fails `/^p_/` pollution assertion.
- **M-2.3 (Stale selection leak):** Keeping selection pointing to `ev_a1` after `AddPart` or `FocusPart` -> fails `selection === null`.
- **M-2.4 (Non-existent `FocusPart` ID):** Dispatching `{ type: "FocusPart", partId: "p_missing" }` is a safe no-op (no throw, active part unchanged).
- **M-2.5 (Type-safety mutant):** Using `as any` to pass `insertAfterPartId` fails strict grep/typecheck check.
- **M-2.6 (RehearsalState drift):** After `AddPart`, `rehearsal.stagePositions` must contain the new part ID; after `RemovePart`, removed part ID must be purged from `stagePositions`, `focusedPartId`, and `mutedPartIds`.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run typecheck && npm --prefix web run test -- --run staffArrangePolicy editorSession
```

---

### AC-3 (US-2): Pure `staffArrangePolicy.ts` Divisi Naming & `+ Add Staff` Catalog

**Deterministic Input Payload & Expected Output Fixtures:**

#### 3A. Vocal Eligibility Table
| `role` | Eligible for `Split Divisi`? |
| :--- | :---: |
| `"soprano"` | `true` |
| `"alto"` | `true` |
| `"tenor"` | `true` |
| `"bass"` | `true` |
| `"melody"` | `false` |
| `"piano"` | `false` |
| `"organ"` | `false` |
| `"violin"` | `false` |
| `"viola"` | `false` |
| `"cello"` | `false` |
| `"clarinet"` | `false` |
| `"horn"` | `false` |

#### 3B. Deterministic Divisi Sibling Naming Cases
| Case | Existing Parts | Source Part | Expected `name` | Expected `shortName` | Expected `insertAfterPartId` | Expected `partId` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| First split | `FX-SCORE-SATB` | `Soprano` (`S`, `p_s`) | `"Soprano 2"` | `"S2"` | `"p_s"` | omitted (`undefined`) |
| Repeated split | `FX-SCORE-SATB` + `Soprano 2` (`S2`) | `Soprano` (`S`, `p_s`) | `"Soprano 3"` | `"S3"` | `"p_s"` | omitted (`undefined`) |
| Roman numeral strip | `FX-SCORE-MIXED` (`Soprano I`/`S1`, `Soprano 2`/`S2`) | `Soprano I` (`S1`, `p_s1`) | `"Soprano 3"` | `"S3"` | `"p_s1"` | omitted (`undefined`) |
| Alto split | `FX-SCORE-SATB` | `Alto` (`A`, `p_a`) | `"Alto 2"` | `"A2"` | `"p_a"` | omitted (`undefined`) |
| Tenor split | `FX-SCORE-SATB` | `Tenor` (`T`, `p_t`, `treble-8vb`) | `"Tenor 2"` | `"T2"` | `"p_t"` | omitted (`undefined`) |
| Bass split | `FX-SCORE-SATB` | `Bass` (`B`, `p_b`, `bass`) | `"Bass 2"` | `"B2"` | `"p_b"` | omitted (`undefined`) |
| Case-insensitive collision | `FX-SCORE-SATB` + `soprano 2` (`s2`) | `Soprano` (`S`, `p_s`) | `"Soprano 3"` | `"S3"` | `"p_s"` | omitted (`undefined`) |
| Short-name collision only | `FX-SCORE-SATB` + `Sop 2` (`S2`) | `Soprano` (`S`, `p_s`) | `"Soprano 3"` | `"S3"` | `"p_s"` | omitted (`undefined`) |

Inherited fields for every valid split: `role` matches source, `clefs` matches source (bounded to `1..2`, falling back to role default clef if empty), `transpose` preserved if present, `timbre` preserved if present, `partId` is **never** passed (Go core mints `p_<N>`).

#### 3C. Grouped `+ Add Staff` Catalog Fixture
Exact 3 groups:
1. **Choir:** `Soprano` (`["treble"]`), `Alto` (`["treble"]`), `Tenor` (`["treble-8vb"]`), `Bass` (`["bass"]`), `Melody` (`["treble"]`).
2. **Keyboard:** `Piano` (`["treble", "bass"]` — strictly 2 staves), `Organ` (`["treble", "bass"]` — strictly 2 staves).
3. **Strings & Winds:** `Violin` (`["treble"]`), `Viola` (`["alto"]`), `Cello` (`["bass"]`), `Bb Clarinet` (`["treble"]`, `transpose: { diatonic: -1, chromatic: -2, octave: 0 }`), `F Horn` (`["treble"]`, `transpose: { diatonic: -4, chromatic: -7, octave: 0 }`).

Repeated catalog addition: adding `Violin` when `Violin` (`Vln`) already exists yields `"Violin 2"` / `"Vln 2"` (via shared ordinal helper).

**Boundary / Mutant-Killing Cases:**
- **M-3.1 (Non-vocal split allowed):** Calling divisi builder on `melody` or `piano` must return `null` (or ineligible) — never emit an `AddPart` payload.
- **M-3.2 (Client-minted `partId`):** Any returned `AddPart` payload containing a `partId` property fails the test.
- **M-3.3 (Hardcoded `" 2"` suffix):** Fails repeated split (`Soprano 3`) and Roman numeral (`Soprano I` -> `Soprano 3` when `Soprano 2` exists).
- **M-3.4 (Single-clef Piano/Organ):** `Piano` or `Organ` with `clefs.length !== 2` fails catalog validation.
- **M-3.5 (Wrong transposition sign):** `Bb Clarinet` with positive `(1, 2, 0)` or `F Horn` with `(4, 7, 0)` fails exact tuple equality.
- **M-3.6 (Zero DOM / purity):** Importing `staffArrangePolicy.ts` in Node/Vitest without DOM globals must succeed cleanly.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- --run staffArrangePolicy
```

---

### AC-4 (US-2): Sole-Part Removal Guard, Focus Recovery & `AddDynamic` Fallback

**Deterministic Input Payload & Expected Output Fixtures:**

1. **Sole-Part `RemovePart` Guard (`FX-SCORE-SOLO`):**
   - Input: `{ type: "RemovePart", partId: "p_mel" }` when `score.parts.length === 1`.
   - Expected: Command is blocked in `EditorSession` (score still has 1 part `p_mel`), polite announcement equals `"Cannot remove the only remaining part."`, error banner is **NOT** shown (`error === null` / empty).
2. **Multi-Part `RemovePart` Focus Recovery (`FX-SCORE-SATB`):**
   - Case A (remove active middle part `p_a` at index `1`): Next parts are `[p_s, p_t, p_b]`. Focus moves to index `Math.min(1, 2) = 1` (`p_t` / `st_t`). Selection cleared. `p_a` purged from `RehearsalState.stagePositions`, `focusedPartId`, and `mutedPartIds`.
   - Case B (remove active last part `p_b` at index `3`): Next parts are `[p_s, p_a, p_t]`. Focus moves to index `Math.min(3, 2) = 2` (`p_t` / `st_t`). Selection cleared. `p_b` purged from `RehearsalState`.
   - Case C (remove inactive part `p_s` while focused on `p_b`): Focus remains on `p_b`, selection untouched if not inside `p_s`, `p_s` purged from `RehearsalState`.
3. **`AddDynamic` in `NoteEntry` Mode (`selection === null`):**
   - Case A: `selection === null`, cursor sits on an existing note event `ev_cursor` -> `AddDynamic` targets `ev_cursor` (does not silently no-op).
   - Case B: `selection === null`, cursor has no event at slot, `lastEnteredEventId === "ev_last"` -> `AddDynamic` falls back to `"ev_last"`.
   - Case C: `selection === null`, no event at cursor, `lastEnteredEventId === null` -> safe no-op without throwing.

**Boundary / Mutant-Killing Cases:**
- **M-4.1 (Guard delegates to Go error):** Letting sole-part `RemovePart` hit Go core and surface an error banner fails the `error === null` and polite announcement assertions.
- **M-4.2 (Off-by-one neighbor focus):** Removing last part index `3` and selecting index `3` (out of bounds) or resetting to `0` instead of `2` fails Case B.
- **M-4.3 (Dangling `mutedPartIds`):** Leaving deleted `p_a` inside `rehearsal.mutedPartIds` or `rehearsal.focusedPartId` fails cleanup assertion.
- **M-4.4 (Silent `AddDynamic` no-op):** Early-returning on `if (!selection) return;` fails Cases A and B.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- --run staffArrangePolicy editorSession
```

---

### AC-5 (US-2): Pure Domain & ISP Ratchets

**Deterministic Input Payload:**
- Existing repository ratchet suites: `domainPurity.test.ts`, `valueObjects.test.ts`, `timbre.test.ts`.
- `web/src/editor/domain/ports.ts` (zero modifications allowed).

**Expected Output Fixture:**
- Every `web/src/editor/domain/*.ts` file is `<= 500` LOC (`editorSession.ts` target `<= 485` LOC).
- Zero DOM, browser, WASM, `localStorage`, or `../adapters/` imports in `web/src/editor/domain/*.ts`.
- `ports.ts` contains **exact `15`** `export interface` blocks, each with `<= 4` methods.

**Boundary / Mutant-Killing Cases:**
- **M-5.1 (LOC ceiling breach):** Growing `editorSession.ts` to `501` LOC fails `domainPurity.test.ts`.
- **M-5.2 (ISP breach):** Adding a 16th `export interface` in `ports.ts` fails `valueObjects.test.ts`.
- **M-5.3 (Impure domain import):** Adding `document`, `window`, `localStorage`, or `../adapters/` import to `staffArrangePolicy.ts` fails `domainPurity.test.ts` / `timbre.test.ts`.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- --run domainPurity valueObjects timbre
```

---

### AC-6 (US-3): Collapsible Left Dock `Parts & Staves` Tab

**Deterministic Input Payload:**
- Mount `ArrangeLeftDockView` inside `.jiwa-main` before `.jiwa-workspace` in Arrange posture with `FX-SCORE-SATB` (and separately with `FX-SCORE-MIXED` to verify 2-staff Piano and transposing Clarinet).

**Expected Output Fixture:**
- Root element: `<aside class="jiwa-left-dock" data-testid="arrange-left-dock">` is the **first child** of `.jiwa-main`.
- Collapse toggle: `[data-testid="arrange-left-dock-toggle"]` starts with `aria-expanded="true"` (`248px`). Clicking toggles `.is-collapsed` (`36px`), sets `aria-expanded="false"`, and returns focus to `.jiwa-sheet`.
- Tab 1 (`[data-testid="dock-tab-parts"]`):
  - Lists every part in exact score order as `[data-testid="part-row"][data-part-id="<id>"]`.
  - Active part row has class `is-active` and `aria-current="true"`.
  - Clicking `[data-testid="part-select-btn"]` dispatches `{ type: "FocusPart", partId }`.
  - Inline `[data-testid="part-row-clef"][data-staff-id="<staffId>"]` renders **1** `<select>` per staff (**2** for Piano/Organ) and dispatches `SetStaffClef`.
  - Inline `[data-testid="part-row-instrument"]` offers the 12 canonical roles and dispatches `SetPartInstrument`.
  - Inline `[data-testid="part-row-transposition"]` offers 6 presets (+ custom fallback) and dispatches `SetPartTransposition`.
  - `[data-testid="part-split-divisi-btn"]` is present **strictly on vocal rows** (`soprano`, `alto`, `tenor`, `bass`); clicking on Soprano dispatches `AddPart` with `insertAfterPartId: "p_s"`, `name: "Soprano 2"`, `shortName: "S2"`.
  - `[data-testid="part-remove-btn"]` dispatches `RemovePart`; **disabled** when `score.parts.length <= 1` (`FX-SCORE-SOLO`).
- Grouped `+ Add Staff` picker (`[data-testid="add-part-picker"]`):
  - Contains section headings *Choir*, *Keyboard*, and *Strings & Winds*.
  - Clicking `Piano` under *Keyboard* dispatches `AddPart` with `clefs: ["treble", "bass"]`, closes picker, and calls `focusCanvas()`.
- **Collision-free `data-testid` uniqueness:** `.jiwa-left-dock` uses `part-row-instrument` / `part-row-transposition` (never `part-instrument-select` / `part-transposition-select`, which remain unique to `.jiwa-token-bar`).
- **Focus preservation on tick/hover:** Re-rendering with unchanged structural signature (e.g., playhead tick or hover event) does **NOT** destroy/replace the focused `<select>` element in `part-row`.

**Boundary / Mutant-Killing Cases:**
- **M-6.1 (Strict-mode testid collision):** Naming inline selects `part-instrument-select` collides with `.jiwa-token-bar` and fails uniqueness assertion.
- **M-6.2 (Split Divisi on Piano/Melody):** Rendering `part-split-divisi-btn` on a non-vocal row fails vocal-only assertion.
- **M-6.3 (Remove enabled on sole part):** On `FX-SCORE-SOLO`, `part-remove-btn.disabled === false` fails assertion.
- **M-6.4 (Focus drop on tick):** Rebuilding `part-row` DOM on every `render(snap)` drops `document.activeElement` from `<select>` and fails reference-identity assertion (`elBefore === elAfter`).

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- --run arrangeErgonomicsViews
```

---

### AC-7 (US-4): Left Dock `Notation` Accordions & Shortcut Badges

**Deterministic Input Payload:**
- Click `[data-testid="dock-tab-notation"]` in Arrange posture.

**Expected Output Fixture:**
- Renders **4** collapsible `<details open>` accordion groups:
  1. *Notes & Rhythm*: `1/1` (`6`)..`1/32` (`1`), `Beat` (`7`), `Dotted` (`.`), `Rest` (`R`), `Triplet 3:2` (`Y`), `Remove Tuplet` (`Shift+Y`), `Acciaccatura` (`/`), `Appoggiatura` (`P`), `Grace Slash` (`Shift+N`).
  2. *Voices & Chords*: `V1`–`V4`, `Cycle` (`V`), `Add Voice` (`Shift+V`), `Remove Voice`, `Chord Mode` (`Q`), `+3rd`/`+5th`/`+8ve`, `Chord-Stack` (`X`), `Invert`/`Spread` (`I`/`Shift+I`/`[`/`]`), `Pedal Lock` (`Shift+P`).
  3. *Expression & Lyrics*: `Staccato` (`Shift+S`), `Accent` (`U`), `Marcato` (`Shift+U`), `Tenuto` (`Shift+T`), `Fermata` (`H`), `Trill` (`Shift+R`), `Turn` (`O`), `Mordent` (`Shift+O`), `Tie` (`T`), `Slur` (`S`), `Dynamics` (`pp`..`ff`), `Cresc.`/`Dim.`, `Lyrics` (`L`), `Mini-DSL` (`` ` ``).
  4. *Bars & Repeats*: `Append Bar` (`Cmd+B`), `Delete Bar` (`Cmd+⌫`), `Repeat |:` (`{`), `Repeat :|` (`}`), `Cycle Volta` (`;`), `Clear Volta` (`Shift+L`), `Cycle Barline` (`'`), `Double ||`, `Final |]`.
- Each button shows an inline `<kbd>` shortcut badge matching `keyIntentPolicy.ts`.
- Active toggle/selection state sets `aria-pressed="true"` for duration, dot, voice slot, chord mode, chord-stack, pedal lock, expressions, and repeats.
- Clicking any action dispatches its exact `EditorAction` and calls `focusCanvas()`, **EXCEPT** `Lyrics` and `Mini-DSL`, which intentionally move focus into `MiniDslStrip` (must NOT steal focus back to `.jiwa-sheet`).

**Boundary / Mutant-Killing Cases:**
- **M-7.1 (Stolen `Lyrics` / `Mini-DSL` focus):** Calling `focusCanvas()` after `Lyrics` or `Mini-DSL` click breaks text entry -> fails focus target assertion.
- **M-7.2 (Missing `<kbd>` badge):** Any primary tool button missing its shortcut badge fails badge parity check.
- **M-7.3 (Stale `aria-pressed`):** Changing active duration/chordMode/pedalLock in snapshot without updating `aria-pressed` fails reactive state assertion.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- --run arrangeErgonomicsViews
```

---

### AC-8 (US-5): Unified Right Tabbed Inspector & Dual-Posture Timbre Contract

**Deterministic Input Payload:**
- Mount `ArrangeRightInspectorView` as the **third child** of `.jiwa-main` (after `.jiwa-workspace`) with `FX-SCORE-SATB` in Arrange posture.

**Expected Output Fixture:**
- Root element: `<aside class="jiwa-right-inspector" data-testid="arrange-right-inspector">`.
- Two tab buttons: `[data-testid="inspector-tab-rules"]` and `[data-testid="inspector-tab-sound"]`.
- When `snap.timbrePanelOpen === false` (default):
  - `inspector-tab-rules` is active; `rulesSlot` visible containing `linterRail.root` with class `.jiwa-linter-rail--embedded`.
  - `soundSlot` hidden.
- Clicking `inspector-tab-sound`:
  - Dispatches `{ type: "ToggleTimbrePanel", open: true, partId: activePartId }` (syncing the active inspected part).
- When `snap.timbrePanelOpen === true` in Arrange:
  - `inspector-tab-sound` is active; `rulesSlot` hidden; `soundSlot` visible containing `timbrePanel.root` with class `.jiwa-timbre-panel--docked` (in-flow, no floating overlap).
- Clicking `inspector-tab-rules`:
  - Dispatches `{ type: "CloseTimbrePanel" }` and calls `focusCanvas()`.
- Clicking header `[data-testid="timbre-trigger"]` dispatches `{ type: "ToggleTimbrePanel" }`, toggling tabs seamlessly in Arrange.
- Re-rendering with unchanged `posture` / `timbrePanelOpen` does **NOT** reparent `timbrePanel.root` (preserves DOM stability).

**Boundary / Mutant-Killing Cases:**
- **M-8.1 (Separate floating drawer in Arrange):** Rendering `timbrePanel.root` outside `soundSlot` or without `.jiwa-timbre-panel--docked` while in Arrange fails containment assertion.
- **M-8.2 (Wrong `partId` sync):** Clicking `inspector-tab-sound` without forwarding `activePartId` fails payload assertion.
- **M-8.3 (DOM thrash on tick):** Reparenting `timbrePanel.root` on every `render(snap)` fails `appendChild` call-count assertion.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- --run arrangeErgonomicsViews editorShell
```

---

### AC-9 (US-3..US-5): Rehearse 0-Node Airgap & `ac12`/`ac27` Preservation

**Deterministic Input Payload:**
- Transition `EditorShell` between `arrange` -> `rehearse` (`timbrePanelOpen: false`), `rehearse` (`timbrePanelOpen: true` per `ac27`), and `hero` (`score: null`).

**Expected Output Fixture:**
- In `rehearse` (`timbrePanelOpen: false`) and `hero`:
  - `arrange-left-dock` has `hidden === true` and `children.length === 0`.
  - `arrange-right-inspector` has `hidden === true` and its tab bar is hidden.
  - `.jiwa-linter-rail` remains **attached** inside hidden `inspector.root` with `hidden === true` and `children.length === 0` (`rule-packs-and-header.spec.ts:63-65` contract).
  - `timbre-panel` is reparented back to `.jiwa-app`, **without** `.jiwa-timbre-panel--docked`, and is hidden (`hidden === true` / zero visible nodes).
- In `rehearse` with `timbrePanelOpen: true` (`ac27` contract):
  - `timbre-panel` is a direct descendant under `.jiwa-app` (NOT inside hidden `inspector.root`), without `.jiwa-timbre-panel--docked`, visible and interactive until closed.
- Standalone unit tests for `ChoralLinterRailView` (`chromeViews.test.ts`) and `TimbrePanelView` (`timbre.test.ts`) pass unchanged without requiring `ArrangeRightInspectorView`.

**Boundary / Mutant-Killing Cases:**
- **M-9.1 (Left dock leak in Rehearse):** Any non-zero child count or `hidden === false` on `arrange-left-dock` in Rehearse/Hero fails airgap test.
- **M-9.2 (Detached `.jiwa-linter-rail`):** Removing `.jiwa-linter-rail` from DOM in Rehearse breaks `rule-packs-and-header` contract -> must remain attached with `hidden === true` and `children.length === 0`.
- **M-9.3 (Trapped Timbre panel in Rehearse):** Leaving `timbre-panel` inside hidden `inspector.root` when switching to Rehearse mid-playback hides it and breaks `ac27`.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- --run arrangeErgonomicsViews editorShell chromeViews timbre
```

---

### AC-10 (US-6): Grouped Chrome, `Cmd+K` & `?` Modal with Header/Token-Bar Lock

**Deterministic Input Payload:**
- Render `ChromeHeaderView` (File Menu open), `CommandPaletteView` (unfiltered and filtered queries), and `ShortcutModalView`.

**Expected Output Fixture:**
- **Header lock:** `.jiwa-header` height `<= 40px` (`36px`) and **exact `6`** `.jiwa-header-control` groups.
- **`.jiwa-token-bar` lock:** **exact `6`** `button.jiwa-token-chip` controls (index `3` = meter) and **exact `3`** `select.jiwa-token-chip` controls (`clefSelect`, `part-instrument-select`, `part-transposition-select`).
- **`jiwa ▾` File Menu:**
  - Non-`<button>` section labels (`<div class="jiwa-dropdown-section-label" role="presentation">`) for: *New Score*, *Open & Import*, *Export*, *View & History*.
  - Every existing button label, `data-testid`, and exact relative `<button>` order preserved: `SSAATTBB` immediately after `SATB`; `String Quartet` and `Clarinet + Piano` immediately after `Single Melody`.
- **`Cmd+K` Command Palette:**
  - Task categories: *Score & File*, *Parts & Instruments*, *Voices & Chords*, *Expression & Rhythm*, *Bars & Repeats*, *Sound & AI*.
  - Verbatim item labels and substring filtering preserved; pressing `Enter` clicks the first matching `<button>`.
  - `<div class="jiwa-palette-group-heading">` rendered **ONLY** for categories with `>= 1` visible match (zero empty group headings on filtered queries).
- **`?` Keyboard Shortcuts Modal:**
  - All `25` existing shortcut rows preserved verbatim under `4` headings: *Notes & Rhythm*, *Voices, Chords & Voicing*, *Expression, Lyrics & Bars*, *Navigation, Rehearse & Transport*.

**Boundary / Mutant-Killing Cases:**
- **M-10.1 (7th header control group):** Adding dock toggle button into `.jiwa-header` increases `.jiwa-header-control` to `7` -> fails exact-6 assertion.
- **M-10.2 (Section label as `<button>`):** Using `<button>` for File Menu group headers breaks relative button indices (`SSAATTBB` after `SATB`) and keyboard Enter flow.
- **M-10.3 (Empty palette group heading):** Filtering `Cmd+K` to `"fermata"` must render only the heading containing `Fermata`, never empty headings for the other 5 categories.
- **M-10.4 (Dropped shortcut row):** Rendering `24` or `26` rows in `?` modal fails exact-25 assertion.
- **M-10.5 (Token bar chip reorder):** Changing meter button away from index `3` or adding a 4th `<select>` breaks `ac01`/`ac02`/`ac16`/`ac26`.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- --run chromeViews
```

---

### AC-11 (All): Unit Test Coverage & Typecheck

**Expected Output Fixture:**
- New test suites exist and pass:
  - `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts`
  - `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`
- Updated suites pass:
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- `npm --prefix web run typecheck` exits `0` with zero errors.
- `npm --prefix web run test` exits `0` with zero failures.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run typecheck && npm --prefix web run test
```

---

### AC-12 (All): Oracle Advancement & Protected Path Guardrails

**Expected Output Fixture:**
- `./scripts/goal-arrange-ergonomics-oracle.sh` reports:
  - `BIZWF_ORACLE_METRIC=50.0`
  - `ARRANGE_ERGONOMICS_SUMMARY: checks=4/8`
  - Exact 4 passing checks:
    1. `check:go-core-adjacent-add-part-and-zero-regression`
    2. `check:spacing-and-layout-token-system`
    3. `check:parts-divisi-and-grouped-palettes-contracts`
    4. `check:web-typecheck-and-unit-tests`
- Zero diff against base branch in all out-of-scope / protected paths:
  - `pkg/core/**`, `cmd/**`
  - `web/src/editor/domain/ports.ts`
  - `web/src/editor/adapters/agentBridgeModalView.ts`
  - `web/e2e/**`
  - `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`
  - `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

**Boundary / Mutant-Killing Cases:**
- **M-12.1 (Forbidden/protected path touched):** Any diff under the protected list above fails the epic proof gate even if tests pass.
- **M-12.2 (Oracle regression):** Fewer than `4/8` passing checks fails `AC-12`.

**SEiT Verification Oracle Command:**
```bash
./scripts/goal-arrange-ergonomics-oracle.sh; echo "exit=$?"
git diff --name-only origin/main...HEAD | grep -E '^(pkg/core/|cmd/|web/src/editor/domain/ports\.ts$|web/src/editor/adapters/agentBridgeModalView\.ts$|web/e2e/|scripts/|testdata/corpus/|docs/ontology\.cue$|\.bizwf/goals/|\.github/workflows/|Makefile$|go\.mod$|go\.sum$)' && echo "FAIL: protected path modified" && exit 1 || echo "PASS: zero protected paths modified"
```
*(Note: `goal-arrange-ergonomics-oracle.sh` exits non-zero until all 8/8 checks pass in Epic 4; `SEiT` must verify `BIZWF_ORACLE_METRIC=50.0`, `checks=4/8`, and all 4 Epic 1–2 check IDs are absent from the `FAIL` lines.)*

---

## 4. Non-Functional & Structural Contract Checks

| Check | Threshold | Verification Method |
| :--- | :--- | :--- |
| **`editorSession.ts` LOC** | `<= 485` target (`<= 500` hard ceiling) | `wc -l web/src/editor/domain/editorSession.ts` + `domainPurity.test.ts` |
| **`ports.ts` ISP Ratchet** | Exact `15` `export interface`, `<= 4` methods each | `valueObjects.test.ts` |
| **Testid Coverage (Non-Test Adapters)** | All `8` required IDs present (`arrange-left-dock`, `dock-tab-parts`, `dock-tab-notation`, `part-split-divisi-btn`, `add-part-picker`, `arrange-right-inspector`, `inspector-tab-rules`, `inspector-tab-sound`) | `check:parts-divisi-and-grouped-palettes-contracts` |
| **Reduced Motion** | Dock/inspector transitions disabled under `@media (prefers-reduced-motion: reduce)` | Static CSS audit in `editor.css` |
| **Zero External UI/CDN Deps** | No new runtime npm deps or external font URLs | `git diff web/package.json` + `check:spacing-and-layout-token-system` |

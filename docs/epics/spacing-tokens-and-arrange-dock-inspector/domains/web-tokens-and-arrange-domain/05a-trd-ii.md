# 05a. TRD II — Domain & Essential Complexity Design (`web-tokens-and-arrange-domain`)

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 2 of 4)  
> **Bounded Domain:** `web-tokens-and-arrange-domain` (Wave 1 — merges onto `main` before Wave 2 `web-arrange-dock-inspector-chrome`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`), `02b-epic-prd.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`web-tokens-and-arrange-domain`)  
> **State Diagram:** `state_diagram_needed: false` *(every action in this domain — `AddPart`, `RemovePart`, `FocusPart`, `AddDynamic`, `ToggleTimbrePanel` — is a synchronous `EditorSession` command with no multi-stage async validation pipeline, approval loop, or rollback state machine; consistent with `01`, `02b`, and `04a`)*  
> **Ontology Law:** [docs/ontology.cue](../../../../ontology.cue) (read-only protected law — `web_editor` has `allowed_imports: ["web_contracts"]`; zero `web_core_client` imports, zero duplicate `Rational`) & `coding-ontology/v1` (`System` tier)  
> **Exclusive Write Scope:** `web/src/styles/tokens.css`, `web/src/styles/editor.css`, `web/src/editor/domain/actions.ts`, `web/src/editor/domain/staffArrangePolicy.ts`, `web/src/editor/domain/editorSession.ts`, `web/src/editor/domain/rehearsalState.ts`, `web/src/editor/domain/rehearsalPolicy.ts`, `web/src/editor/domain/timbrePolicy.ts`, `web/src/editor/domain/__tests__/**`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/ports.ts` (locked at exact `15` `export interface` blocks), `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/adapters/**` (Wave 2), `web/src/editor/adapters/agentBridgeModalView.ts` (Epic 3), `web/e2e/**` (Epic 4), `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

`web-tokens-and-arrange-domain` establishes the two foundational contracts that Wave 2's Arrange Studio chrome builds upon: a formal 4px CSS spacing, radius, monotonic z-index, typography, and 4-zone flex layout token system (`tokens.css` & `editor.css`), and the pure TypeScript staff/divisi domain engine (`staffArrangePolicy.ts`, typed `actions.ts`, and session/rehearsal/timbre reconciliation). Extracting all new pure staff logic into `staffArrangePolicy.ts` keeps `editorSession.ts` (`471` LOC today) strictly under `<= 485` LOC (well inside the `500`-line purity ratchet) and leaves `ports.ts` completely untouched at its exact `15`-interface ISP lock. Every mutation compiles strictly against `web/src/contracts` with zero `as any` casts, zero DOM or browser globals, zero CDN URLs, and 100% deterministic offline unit-test verification.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **CSS Token System** | Exact 4px `--space-0..8`, radii, monotonic `--z-*` ladder, type scale, 4-zone geometry, `>= 40` `var(--space-*)` uses, `0` CDN URLs |
| **Pure Policy Module** | New `staffArrangePolicy.ts` (`~220` LOC): `DivisiPartNameVO`, specs, vocal-only Split Divisi, 3-group `+ Add Staff` catalog, focus/part reconciliation |
| **LOC & ISP Ratchets** | `editorSession.ts <= 485` LOC, `rehearsalState.ts <= 475` LOC, `timbrePolicy.ts = 457` LOC (`+0`), `ports.ts` untouched (`15` interfaces) |
| **Typed Contract Parity** | `AddPart` adds `insertAfterPartId` & `timbre` (0 `as any`); `FocusPart` added; `ToggleTimbrePanel` adds optional `partId` |
| **Critical Bug Fixes** | Prevent `p_*` `createdEventId` pollution, guard sole-part `RemovePart`, preserve surviving neighbor focus, reconcile `RehearsalState`, enable `NoteEntry` `AddDynamic` |
| **Wave 1 Verification** | `typecheck`, full Vitest (`domainPurity`, `valueObjects`, `timbre`, `staffArrangePolicy`, `editorSession`), `bizwf ontology check`, and Oracle Check 2 |

---

## Worked Example (Pure Reducer & Token Contract Trace)

Trace choir arranger Sari's actions on *Abide With Me* (`FX-SCORE-SATB`: `p_s`, `p_a`, `p_t`, `p_b`) through Wave 1's pure domain core before any Wave 2 view mounts:

1. **Split Soprano divisi deterministically (`AC-2`, `AC-3`):** `StaffArrangePolicy.buildSplitDivisiAction(score, "p_s")` checks `IsVocalDivisiEligibleSpec("soprano") === true`, parses `"Soprano"` / `"S"` via `DivisiPartNameVO`, probes ordinals starting at `n = 2`, and emits `{ type: "AddPart", role: "soprano", name: "Soprano 2", shortName: "S2", clefs: ["treble"], insertAfterPartId: "p_s" }` with no `partId`. `EditorSession` dispatches it as a strictly typed `Command` (zero `as any`). When Go core returns `DispatchSucceeded` (`origin: "edit"`, `createdEventId: "p_5"`), `StaffArrangePolicy.reconcileAfterPartEdit` moves the cursor to `p_5`'s first staff at the current measure, clears stale selection, leaves `lastEnteredEventId` unpolluted (never `"p_5"`), and `RehearsalPolicy` calls `RehearsalState.withReconciledParts(nextScore)` to seed `p_5`'s divisi stage position (`DIVISI_ARC_DEFAULTS.s2`) while preserving user-dragged coordinates on `p_s`, `p_a`, `p_t`, and `p_b`.
2. **Focus a staff and sync Timbre (`AC-2`):** Dispatching `{ type: "FocusPart", partId: "p_b" }` while `timbrePanelOpen === true` calls `StaffArrangePolicy.applyFocusPart`, moving the cursor to `st_b` at the preserved current measure, setting `selection: null`, syncing `timbreTargetPartId: "p_b"`, and emitting `RenderOverlay`. Dispatching `{ type: "ToggleTimbrePanel", open: true, partId: "p_t" }` opens Timbre and targets `"p_t"` directly via `TimbrePolicy`.
3. **Add catalog staff & protect sole-part removal (`AC-3`, `AC-4`):** `StaffArrangePolicy.buildCatalogAddPartAction(score, "piano")` returns `{ type: "AddPart", role: "piano", name: "Piano", shortName: "Pno", clefs: ["treble", "bass"] }` (strictly 2 staves). Adding `"violin"` a second time produces `"Violin 2"` / `"Vln 2"`. On `FX-SCORE-SOLO`, dispatching `{ type: "RemovePart", partId: "p_mel" }` hits `CanRemovePartSpec(score) === false` in `EditorSession` and returns `AnnouncePolite("Cannot remove the only remaining part.")` with zero Go dispatch and `errorBanner: null`. Removing active last part `p_b` (index `3`) on SATB moves focus to surviving neighbor `p_t` (`Math.min(3, 2) = 2`) and purges `p_b` from `rehearsal.stagePositions`, `focusedPartId`, and `mutedPartIds`.
4. **Apply dynamics in `NoteEntry` mode (`AC-4`):** When `selection === null`, `{ type: "AddDynamic", level: "mf" }` calls `StaffArrangePolicy.resolveDynamicFallbackEvent(score, cursor, lastEnteredEventId)`, resolving the event at cursor first, then `lastEnteredEventId`, and emitting `AddSpan(kind: "dynamic")` instead of silently no-oping.

---

## 1. First-Principles Domain Invariants

Before naming any DOM widget or browser event handler, `web-tokens-and-arrange-domain` is defined by pure mathematical transitions ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$) and structural CSS invariants:

- **Session Reducer:** $\text{EditorSnapshot}_t \times \text{EditorAction} \rightarrow (\text{EditorSnapshot}_{t+1}, \text{EditorEffect}^*)$
- **Divisi Builder (Partial Pure Function):** $(\text{ScoreDTO}, \text{PartID}) \rightarrow \text{AddPartAction} \cup \{\text{null}\}$
- **Catalog Builder (Partial Pure Function):** $(\text{ScoreDTO}, \text{TemplateID}) \rightarrow \text{AddPartAction} \cup \{\text{null}\}$
- **Post-Part-Edit Reconciler:** $(\text{ScoreDTO}_{\text{prev}}?, \text{ScoreDTO}_{\text{next}}, \text{Cursor}_{\text{prev}}, \text{Cursor}_{\text{next}}, \text{Selection}_{\text{prev}}, \text{EventID}_{\text{last}}, \text{CreatedID}?) \rightarrow (\text{Cursor}, \text{Selection}, \text{EventID}_{\text{last}})$
- **Rehearsal Part Reconciler:** $\text{RehearsalState}_t \times \text{ScoreDTO}_{\text{next}} \rightarrow \text{RehearsalState}_{t+1}$
- **Token Algebra:** $\forall i \in \{0..8\},\; \text{--space-}i = (4 \cdot i)\text{px}$ and $\text{z}_{\text{sheet}} < \text{z}_{\text{badge}} < \text{z}_{\text{hud}} < \text{z}_{\text{dock}} < \text{z}_{\text{drawer}} < \text{z}_{\text{share-sheet}} < \text{z}_{\text{popover}} < \text{z}_{\text{strip}} < \text{z}_{\text{diff}} < \text{z}_{\text{review}} < \text{z}_{\text{dropdown}} < \text{z}_{\text{modal}}$.

### Irreducible Domain Truths

1. **Exact 4px Spacing Scale & Monotonic Z-Index Ladder (`AC-1`):**
   - Every `--space-i` (`i = 0..8`) in `web/src/styles/tokens.css` equals exact `4 * i` px (`0px`, `4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `28px`, `32px`).
   - All structural tokens are declared in `:root, :root[data-theme="indigo"]` so `:root[data-theme="lilac"]` and `:root[data-theme="pop"]` inherit them without altering any of their 11 color overrides.
   - Z-indices form a strictly increasing total order (`1 < 15 < 25 < 30 < 32 < 33 < 34 < 35 < 36 < 37 < 40 < 50`).
   - `.jiwa-workspace` MUST declare `min-width: 0` inside `display: flex` `.jiwa-main` so `248px` Left Dock + `280px` Right Inspector never trigger horizontal overflow at `1440×900` (`912px` workspace) or `1280×800` (`752px` workspace).
   - Zero `https?://fonts.(googleapis|gstatic).com` URLs may exist in `tokens.css` or `editor.css`, and `editor.css` MUST contain `>= 40` `var(--space-[0-9]+)` usages (oracle hard floor `>= 20`).
   - `.jiwa-score-header` negative bottom margin (`calc(-1 * var(--space-4))`) MUST stay locked to `.jiwa-sheet` gap (`var(--space-4)`), `--spotlight-dim: 0.28` stays frozen, and `@media (max-width: 1024px)` hides `.jiwa-left-dock` and `.jiwa-right-inspector` cleanly.
2. **Vocal-Only Divisi Eligibility & Deterministic Collision-Free Naming (`AC-3`):**
   - `Split Divisi` is legal if and only if `part.role` is in `{"soprano", "alto", "tenor", "bass"}` (matching Go core `PartRole.IsVocal()`; `"melody"` and all instrumental roles are strictly rejected with `null`).
   - Trailing numeric or Roman numerals on `name` (`/^(.*?)(?:\s+(?:\d+|[IVX]+))$/i`) and trailing numeric or space-separated Roman numerals on `shortName` are stripped once to compute `(baseName, shortPrefix)`.
   - Candidate ordinals probe `n = 2, 3, ...` until **neither** `candidateName.toLowerCase()` **nor** `candidateShort.toLowerCase()` collides with any existing `part.name` or `part.shortName` in `score.parts`.
   - Inherited `clefs` are bounded to `1..2` entries (falling back to role default clef if empty), optional `transpose` and `timbre` are preserved, `insertAfterPartId` equals `sourcePart.partId`, and `partId` is **never** populated client-side (Go core mints `p_<N>`).
3. **Go-Valid 3-Group `+ Add Staff` Catalog (`AC-3`):**
   - Exactly three categories (*Choir*, *Keyboard*, *Strings & Winds*) covering 12 canonical staff templates.
   - `Piano` and `Organ` ALWAYS emit strictly 2 clefs (`["treble", "bass"]`); `Bb Clarinet` emits `{ diatonic: -1, chromatic: -2, octaveChange: 0 }` and `F Horn` emits `{ diatonic: -4, chromatic: -7, octaveChange: 0 }` (exact `PartTranspositionDTO` field names from `web/src/contracts/score.ts`).
   - Repeated catalog additions deduplicate cleanly via `DivisiPartNameVO` (`Violin` -> `Violin 2` / `Vln 2`, `Soprano` -> `Soprano 2` / `S2`).
4. **PartID Isolation & Post-Edit Focus Invariants (`AC-2`, `AC-4`):**
   - Go core returns the minted `PartID` (`/^p_/`) in `DispatchResult.createdEventId` after `AddPart`. A `PartID` MUST NEVER overwrite `EditorSnapshot.lastEnteredEventId`; instead it routes cursor focus to the new part's first staff at the current measure and clears stale `selection: null`.
   - `RemovePart` is forbidden when `score.parts.length <= 1` (`CanRemovePartSpec`), emitting `AnnouncePolite(SOLE_PART_REMOVAL_MESSAGE)` with `errorBanner: null` and `0` Go command dispatches.
   - When a part is removed and the previously focused staff no longer exists in `nextScore`, cursor focus MUST land on surviving neighbor index `Math.min(removedIdx, nextScore.parts.length - 1)` at the current measure (clamped) with `selection: null` — overriding `ChordVoicePolicy`'s `startOfScore` fallback. When an inactive part is removed, active cursor remains intact and surviving selections outside the deleted part remain untouched.
5. **Rehearsal Part-List Closure (`AC-2`, `AC-4`):**
   - For every score state reachable via `origin === "edit"`, `RehearsalState.stagePositions` keys MUST equal the exact set of `score.parts[*].partId`, `mutedPartIds` MUST be a subset of valid `partId`s, and `focusedPartId` MUST either be `null` or a valid `partId` (resetting `mode` to `"full"` if the focused part was removed).
6. **Non-Silent `AddDynamic` in `NoteEntry` (`AC-4`):**
   - When `selection === null`, `AddDynamic` MUST check `cursor.resolveEventAt(score)` first, then `CursorPosition.findEventById(score, lastEnteredEventId)`, dispatching `AddSpan(kind: "dynamic")` if either resolves, and no-oping safely only when both are `null`.
7. **Domain Purity, LOC Ceiling & Exact 15-Interface ISP Lock (`AC-5`):**
   - Every `web/src/editor/domain/*.ts` file MUST remain `<= 500` split lines (`editorSession.ts <= 485` target), contain zero banned browser/DOM/WASM/`localStorage`/`../adapters/` tokens (even in comments or string literals), import strictly from `../../contracts` or sibling domain modules (`docs/ontology.cue`), and never modify `web/src/editor/domain/ports.ts` (exact `15` `export interface` blocks).

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 File Layout & LOC Budget (`<= 500` LOC Ratchet)

| File | Current -> Target LOC | Essential Responsibility |
| :--- | :---: | :--- |
| `web/src/styles/tokens.css` | `68 -> ~120` | 4px spacing scale, border radii, monotonic z-index ladder, typography scale, 4-zone workspace geometry tokens |
| `web/src/styles/editor.css` | `1400 -> ~1620` | `>= 40` `var(--space-*)` consumptions, `var(--z-*)` layering, `.jiwa-workspace { min-width: 0 }`, Wave 2 Left Dock / Right Inspector / grouped chrome classes, `<= 1024px` breakpoint, reduced-motion |
| `web/src/editor/domain/actions.ts` | `299 -> ~308` | Add `insertAfterPartId?: string` and `timbre?: PartTimbre` to `AddPart`; add `FocusPart`; add `partId?: string` to `ToggleTimbrePanel` |
| `web/src/editor/domain/staffArrangePolicy.ts` | new (`~235`) | `IsVocalDivisiEligibleSpec`, `CanRemovePartSpec`, `DivisiPartNameVO`, `STAFF_ADD_CATALOG`, `StaffArrangePolicy` (divisi/catalog builders, `applyFocusPart`, `reconcileAfterPartEdit`, `resolveDynamicFallbackEvent`, `buildFallbackDynamicCommand`) |
| `web/src/editor/domain/rehearsalState.ts` | `444 -> ~470` | Add `RehearsalState.withReconciledParts(score)` preserving user stage positions, seeding added parts, and pruning removed part IDs |
| `web/src/editor/domain/rehearsalPolicy.ts` | `223 -> ~250` | Reconcile `RehearsalState` on `origin === "edit"` whenever ordered `partId`s change, emitting `SyncMixState` if mix state changed |
| `web/src/editor/domain/timbrePolicy.ts` | `457 -> 457` (`+0`) | Resolve `ToggleTimbrePanel` open target via `action.partId ?? snap.timbreTargetPartId` |
| `web/src/editor/domain/editorSession.ts` | `471 -> ~483` (`<= 485`) | Thin delegations for `FocusPart`, typed `AddPart`, guarded `RemovePart`, `AddDynamic` fallback, and `reconcileAfterPartEdit` |

Every pure function stays `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and positional parameters `<= 4` using flat guard clauses (`coding-ontology/v1`).

### 2.2 Detailed Pure Algorithms & Edge-Case Contracts

#### A. `DivisiPartNameVO` (`web/src/editor/domain/staffArrangePolicy.ts`)

Encapsulates deterministic base-name parsing, ordinal collision avoidance, and formatting rules:

1. **Base Name Stripping (`stripNameOrdinal`):**
   - `const trimmed = raw.trim();`
   - Match `/^(.*?)(?:\s+(?:\d+|[IVX]+))$/i`. If matched and group 1 trimmed is non-empty, return group 1 trimmed; else return `trimmed`.
   - Examples: `"Soprano"` -> `"Soprano"`, `"Soprano I"` -> `"Soprano"`, `"Soprano 2"` -> `"Soprano"`, `"Bb Clarinet"` -> `"Bb Clarinet"`.
2. **Short Prefix Stripping (`stripShortOrdinal`):**
   - `const trimmed = raw.trim();`
   - Match `/^(.*?)(?:\s*\d+|\s+[IVX]+)$/i`. If matched and group 1 trimmed is non-empty, return group 1 trimmed; else return `trimmed`.
   - Note: requiring whitespace before `[IVX]+` prevents corrupting short names like `"Vln"` or `"Vla"` while still normalizing `"S1"` -> `"S"`, `"S 2"` -> `"S"`, `"S I"` -> `"S"`, `"Vln 2"` -> `"Vln"`.
3. **Collision Index & Probing (`nextSibling` & `deduplicateCatalogName`):**
   - Build case-insensitive sets `usedNames = new Set(score.parts.map(p => p.name.trim().toLowerCase()))` and `usedShorts = new Set(score.parts.map(p => p.shortName.trim().toLowerCase()))`.
   - For **Split Divisi (`DivisiPartNameVO.nextDivisiSibling(score, sourcePart)`):**
     - Always starts at `n = 2` (so `"Soprano"` -> `"Soprano 2"` / `"S2"`, `"Soprano I"` -> `"Soprano 2"` / `"S2"` if unused, or `"Soprano 3"` / `"S3"` if `"Soprano 2"` or `"S2"` is already taken).
     - Short candidate formatting uses compact concatenation `${shortPrefix}${n}` when `shortPrefix.length <= 1` (producing `"S2"`, `"A2"`, `"T2"`, `"B2"`, matching `DIVISI_ARC_DEFAULTS`) and `${shortPrefix}${n}` for divisi sibling splits.
     - Loops `while (usedNames.has(candName.toLowerCase()) || usedShorts.has(candShort.toLowerCase())) { n += 1; }`.
   - For **Catalog Additions (`DivisiPartNameVO.forCatalogTemplate(score, template)`):**
     - First checks if `!usedNames.has(template.label.toLowerCase()) && !usedShorts.has(template.shortName.toLowerCase())`; if both are free, returns `{ name: template.label, shortName: template.shortName }` unchanged (e.g., `"Piano"` / `"Pno"`, `"Violin"` / `"Vln"`).
     - Otherwise probes `n = 2, 3, ...` with `candName = "${baseName} ${n}"` and `candShort = shortPrefix.length <= 1 ? "${shortPrefix}${n}" : "${shortPrefix} ${n}"` (producing `"Soprano 2"` / `"S2"` for Choir and `"Violin 2"` / `"Vln 2"` for Strings & Winds).

#### B. `StaffArrangePolicy` (`web/src/editor/domain/staffArrangePolicy.ts`)

1. **`buildSplitDivisiAction(score, sourcePartId)`:**
   - Guard 1: find `source = score.parts.find(p => p.partId === sourcePartId)`. If missing, return `null`.
   - Guard 2: if `!IS_VOCAL_DIVISI_SPEC.isSatisfiedBy(source.role)`, return `null`.
   - Compute `sibling = DivisiPartNameVO.nextDivisiSibling(score, source)`.
   - Compute `clefs = source.staves.map(s => s.clef).slice(0, 2)`; if empty, fall back to `defaultClefsForRole(source.role)`.
   - Return strictly typed `AddPart` action with `role: source.role`, `name: sibling.name()`, `shortName: sibling.shortName()`, `clefs`, `insertAfterPartId: source.partId`, optional `transpose` (when defined), optional `timbre` (when defined), and **zero `partId` field**.
2. **`buildCatalogAddPartAction(score, templateId)`:**
   - Look up `template` across `STAFF_ADD_CATALOG`. If missing, return `null`.
   - Compute deduplicated `resolved = DivisiPartNameVO.forCatalogTemplate(score, template)`.
   - Return strictly typed `AddPart` action with `role`, `name: resolved.name()`, `shortName: resolved.shortName()`, `clefs: [...template.clefs]`, and optional `transpose: template.transpose` (no `partId`, no `insertAfterPartId`).
3. **`applyFocusPart(partId, snap)`:**
   - Guard: if `!snap.score`, return `{ state: snap, effects: [] }`.
   - Find `targetPart = snap.score.parts.find(p => p.partId === partId)`. If missing, return `{ state: snap, effects: [] }`.
   - Construct cursor via helper `cursorAtPartMeasure(targetPart, snap.cursor.measureId)` (first staff of `targetPart`, preserving `snap.cursor.measureId` when present, else measure index `0`, voice slot `0`, offset `Rational.ZERO`; falls back to `CursorPosition.ghostEnd` if no voices).
   - Sync `timbreTargetPartId = snap.timbrePanelOpen ? targetPart.partId : snap.timbreTargetPartId`.
   - Return `{ state: { ...snap, cursor, selection: null, timbreTargetPartId }, effects: [{ type: "RenderOverlay" }] }`.
4. **`reconcileAfterPartEdit(params)`:**
   - **Branch 1 (`AddPart` minted PartID):** If `createdEventId && /^p_/.test(createdEventId)`:
     - Find `newPart = nextScore.parts.find(p => p.partId === createdEventId)`.
     - Return `{ cursor: newPart ? cursorAtPartMeasure(newPart, prevCursor.measureId) : nextCursor, selection: null, lastEnteredEventId: prevLastEnteredEventId }`.
   - **Branch 2 (Part Removed — Active Staff Vanished):** If `prevScore` exists and `prevCursor.staffId` (or `prevCursor.partId`) existed in `prevScore` but no longer exists in `nextScore`:
     - Find `removedIdx = prevScore.parts.findIndex(p => p.partId === prevCursor.partId || p.staves.some(s => s.staffId === prevCursor.staffId))`.
     - If `nextScore.parts.length > 0 && removedIdx >= 0`:
       - `survivingPart = nextScore.parts[Math.min(removedIdx, nextScore.parts.length - 1)]!`.
       - `cursor = cursorAtPartMeasure(survivingPart, prevCursor.measureId)`.
       - `lastEnteredEventId = prevLastEnteredEventId && CursorPosition.findEventById(nextScore, prevLastEnteredEventId) ? prevLastEnteredEventId : null`.
       - Return `{ cursor, selection: null, lastEnteredEventId }`.
   - **Branch 3 (Inactive Part Removed — Active Staff Survived):** If `prevScore` exists and `nextScore.parts.length < prevScore.parts.length`:
     - Keep `nextCursor` intact; clear `selection` only if `prevSelection !== null && prevSelection.resolveEventIds(nextScore).length === 0`; prune `prevLastEnteredEventId` only if its event disappeared from `nextScore`.
   - **Branch 4 (Regular Edit):** Return `{ cursor: nextCursor, selection: prevSelection, lastEnteredEventId: createdEventId ?? prevLastEnteredEventId }`.
5. **`resolveDynamicFallbackEvent(score, cursor, lastEnteredEventId)` & `buildFallbackDynamicCommand(...)`:**
   - Return `cursor.resolveEventAt(score) ?? (lastEnteredEventId ? CursorPosition.findEventById(score, lastEnteredEventId) : null)`.
   - When non-null, `buildFallbackDynamicCommand` constructs `{ type: "AddSpan", span: { kind: "dynamic", staffId: loc.staffId, startEventId: loc.event.eventId, level } }`.

#### C. `RehearsalState.withReconciledParts` & `RehearsalPolicy` (`rehearsalState.ts`, `rehearsalPolicy.ts`)

1. **`RehearsalState.withReconciledParts(score: ScoreDTO): RehearsalState`:**
   - Build `validIds = new Set(score.parts.map(p => p.partId))` and `defaults = RehearsalState.createDefault(score, this.readOnlyHashLock)`.
   - Build `stagePositions = new Map`: for each `part` in `score.parts`, keep `this.stagePositions.get(part.partId)` if present, else copy `defaults.stagePositions.get(part.partId)!`.
   - Reconcile `mixState`:
     - `focusedAlive = this.mixState.focusedPartId !== null && validIds.has(this.mixState.focusedPartId)`.
     - `mode = this.mixState.mode !== "full" && !focusedAlive ? "full" : this.mixState.mode`.
     - `focusedPartId = focusedAlive ? this.mixState.focusedPartId : null`.
     - `mutedPartIds = this.mixState.mutedPartIds.filter(id => validIds.has(id))`.
   - Preserve `loopBracket`, `tempoTrainer`, and `readOnlyHashLock`.
2. **`RehearsalPolicy.reconcileAfterScoreLoad(origin, prevSnap, nextScore)`:**
   - Preserve existing behavior for `"load"` and `"preset"` (full reset) and `"ghost-accept"` / `"timbre"` / etc. (unchanged).
   - For `origin === "edit"`: detect part-list changes via `hasPartSetOrPositionDrift(prevSnap.score, nextScore, prevSnap.rehearsal)` (ordered `partId` change or any part missing from `stagePositions`).
   - When changed, compute `reconciled = prevSnap.rehearsal.withReconciledParts(nextScore)` and emit `{ type: "SyncMixState", mixState: reconciled.mixState }` if `mixState` changed (`mode`, `focusedPartId`, or `mutedPartIds` changed).

#### D. Formal CSS Token System & 4-Zone Studio Styles (`tokens.css`, `editor.css`)

- **`tokens.css` additions inside `:root, :root[data-theme="indigo"]`:**
  - Spacing: `--space-0: 0px;` through `--space-8: 32px;` (exact 4px multiples).
  - Radii: `--radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-xl: 10px; --radius-card: 14px; --radius-pill: 999px;`.
  - Z-index ladder: `--z-sheet: 1; --z-badge: 15; --z-hud: 25; --z-dock: 30; --z-drawer: 32; --z-share-sheet: 33; --z-popover: 34; --z-strip: 35; --z-diff: 36; --z-review: 37; --z-dropdown: 40; --z-modal: 50;`.
  - Type scale: `--text-2xs: 10px; --text-xs: 11px; --text-sm: 12px; --text-base: 13px; --text-md: 14px; --text-lg: 15px; --text-xl: 20px; --text-2xl: 32px;`.
  - Geometry: `--dock-left-width: 248px; --dock-left-collapsed-width: 36px; --inspector-right-width: 280px; --sheet-gutter: var(--space-6); --control-height-sm: 28px; --control-height-md: 34px; --touch-target-min: 44px;`.
- **`editor.css` refactoring & Wave 2 layout contract:**
  - Systematically migrate spacing (`padding`, `gap`, `margin`), border radii (`var(--radius-*)`), font sizes (`var(--text-*)`), control heights (`var(--control-height-*)`), touch targets (`var(--touch-target-min)`), and every literal `z-index` (`var(--z-*)`) to reach `>= 40` `var(--space-[0-9]+)` references (`>= 20` oracle minimum).
  - Update `.jiwa-main` to `display: flex; min-height: 0; min-width: 0; position: relative;` and `.jiwa-workspace` to `flex: 1 1 0%; min-width: 0; overflow: auto; position: relative; background: var(--desk-bg); padding: var(--space-4) var(--sheet-gutter) 96px;`.
  - Keep `.jiwa-score-header` margin lock `margin-bottom: calc(-1 * var(--space-4));` paired with `.jiwa-sheet { gap: var(--space-4); }`.
  - Add Wave 2 ergonomic layout classes (strictly using `var(--space-*)`, `var(--radius-*)`, `var(--text-*)`, `var(--z-*)`):
    - `.jiwa-left-dock` (`flex: 0 0 var(--dock-left-width); width: var(--dock-left-width); z-index: var(--z-dock);`), `.jiwa-left-dock.is-collapsed` (`flex: 0 0 var(--dock-left-collapsed-width); width: var(--dock-left-collapsed-width);`), `.jiwa-dock-header`, `.jiwa-dock-tabs`, `.jiwa-dock-tab`, `.jiwa-dock-body`, `.jiwa-part-row`, `.jiwa-part-row.is-active`, `.jiwa-part-row-header`, `.jiwa-part-row-controls`, `.jiwa-part-row-actions`, `.jiwa-add-part-picker`, `.jiwa-add-part-group`, `.jiwa-add-part-group-title`, `.jiwa-notation-group`, `.jiwa-notation-grid`, `.jiwa-notation-btn`, `.jiwa-kbd-badge`.
    - `.jiwa-right-inspector` (`flex: 0 0 var(--inspector-right-width); width: var(--inspector-right-width); z-index: var(--z-dock);`), `.jiwa-inspector-tabs`, `.jiwa-inspector-tab`, `.jiwa-inspector-body`, `.jiwa-linter-rail--embedded` (`width: 100%; border-left: none; padding: var(--space-3);`), `.jiwa-timbre-panel--docked` (`position: static; top: auto; right: auto; bottom: auto; width: 100%; border: none; border-radius: 0; box-shadow: none; z-index: auto; padding: var(--space-3);`).
    - Grouped chrome classes: `.jiwa-dropdown-section-label`, `.jiwa-palette-group-heading`, `.jiwa-shortcut-section`, `.jiwa-shortcut-section-title`.
  - Unify `@media (max-width: 1023px)` -> `@media (max-width: 1024px)` hiding `.jiwa-left-dock`, `.jiwa-right-inspector`, and `.jiwa-linter-rail` (`display: none`).
  - Include `.jiwa-left-dock`, `.jiwa-right-inspector`, `.jiwa-dock-tab`, `.jiwa-inspector-tab`, and `.jiwa-part-row` inside `@media (prefers-reduced-motion: reduce)`.

---

## 3. Accidental Complexity (Adapters / Infrastructure — Strictly Outside Wave 1)

`web-tokens-and-arrange-domain` keeps **zero** runtime DOM, event-listener, audio, or WASM code in TypeScript. All imperative browser I/O remains cleanly isolated in sibling waves:

| Accidental Concern | Owning Wave / Layer | Isolation Boundary |
| :--- | :--- | :--- |
| **Left Dock & Notation Palette DOM Views** | Wave 2 (`arrangeLeftDockView.ts`, `arrangeNotationPaletteView.ts`) | Consumes `StaffArrangePolicy` & Wave 1 CSS classes; dispatches typed `EditorAction`s |
| **Right Tabbed Inspector & Timbre Reparenting** | Wave 2 (`arrangeRightInspectorView.ts`, `editorShell.ts`) | Consumes `snap.timbrePanelOpen`, `ToggleTimbrePanel.partId`, and `.jiwa-timbre-panel--docked` |
| **Grouped Top Chrome & Modals** | Wave 2 (`chromeHeaderView.ts`, `commandPaletteView.ts`, `shortcutModalView.ts`) | Consumes `.jiwa-dropdown-section-label`, `.jiwa-palette-group-heading`, `.jiwa-shortcut-section` |
| **Go WASM Command Execution (`AddPart` / `RemovePart`)** | Frozen Core (`pkg/core/score`, `web/src/core-client`) | Accessed strictly via existing `CommandDispatcherPort` (`ports.ts` untouched) |
| **Agent Studio MCP Onboarding & Playwright E2E** | Epics 3 & 4 | Strictly out of scope; zero edits to `agentBridgeModalView.ts` or `web/e2e/**` |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Ports (ISP `<= 4` Methods, DIP — Frozen `ports.ts`)

Wave 1 requires **zero new ports** and **zero modifications** to `web/src/editor/domain/ports.ts`:
- `ports.ts` remains locked at exact `15` `export interface` blocks (`<= 4` methods each) plus the existing `export type` aliases, guaranteeing 100% pass on `valueObjects.test.ts` (`AC-5`).
- All domain files depend inward only on `web/src/contracts` (`ScoreDTO`, `PartDTO`, `PartRole`, `ClefKind`, `PartTranspositionDTO`, `PartTimbre`, `Command`, `Rational`), satisfying `docs/ontology.cue` (`web_editor.allowed_imports: ["web_contracts"]`).

### 4.2 Exact TypeScript Contracts Exported by Wave 1

#### A. Extended `EditorAction` Variants (`web/src/editor/domain/actions.ts`)

```ts
// Import PartTimbre from "../../contracts"
| {
    readonly type: "AddPart";
    readonly role: PartRole;
    readonly name: string;
    readonly shortName: string;
    readonly clefs: readonly ClefKind[];
    readonly transpose?: PartTranspositionDTO;
    readonly timbre?: PartTimbre;
    readonly insertAfterPartId?: string;
  }
| { readonly type: "FocusPart"; readonly partId: string }
| { readonly type: "ToggleTimbrePanel"; readonly open?: boolean; readonly partId?: string }
```

#### B. Pure Staff Arrange Domain Exports (`web/src/editor/domain/staffArrangePolicy.ts`)

```ts
export type StaffCatalogCategoryId = "choir" | "keyboard" | "strings-winds";

export interface StaffCatalogTemplate {
  readonly id: string;
  readonly label: string;
  readonly shortName: string;
  readonly role: PartRole;
  readonly clefs: readonly ClefKind[];
  readonly transpose?: PartTranspositionDTO;
}

export interface StaffCatalogGroup {
  readonly id: StaffCatalogCategoryId;
  readonly label: string;
  readonly items: readonly StaffCatalogTemplate[];
}

export const SOLE_PART_REMOVAL_MESSAGE = "Cannot remove the only remaining part.";

export const STAFF_ADD_CATALOG: readonly StaffCatalogGroup[];

export class IsVocalDivisiEligibleSpec extends BaseSpec<PartRole> {
  public isSatisfiedBy(role: PartRole): boolean;
}

export class CanRemovePartSpec extends BaseSpec<ScoreDTO | null> {
  public isSatisfiedBy(score: ScoreDTO | null): boolean;
}

export class DivisiPartNameVO {
  public static nextDivisiSibling(score: ScoreDTO, sourcePart: PartDTO): DivisiPartNameVO;
  public static forCatalogTemplate(score: ScoreDTO, template: StaffCatalogTemplate): DivisiPartNameVO;
  public name(): string;
  public shortName(): string;
}

export interface PartEditReconcileParams {
  readonly prevScore: ScoreDTO | null;
  readonly nextScore: ScoreDTO;
  readonly prevCursor: CursorPosition;
  readonly nextCursor: CursorPosition;
  readonly prevSelection: Selection2D | null;
  readonly prevLastEnteredEventId: string | null;
  readonly createdEventId?: string;
}

export interface PartEditReconcileResult {
  readonly cursor: CursorPosition;
  readonly selection: Selection2D | null;
  readonly lastEnteredEventId: string | null;
}

export class StaffArrangePolicy {
  public static isVocalDivisiEligible(role: PartRole): boolean;
  public static canRemovePart(score: ScoreDTO | null): boolean;
  public static buildSplitDivisiAction(
    score: ScoreDTO,
    sourcePartId: string,
  ): Extract<EditorAction, { type: "AddPart" }> | null;
  public static buildCatalogAddPartAction(
    score: ScoreDTO,
    templateId: string,
  ): Extract<EditorAction, { type: "AddPart" }> | null;
  public static applyFocusPart(
    partId: string,
    snap: EditorSnapshot,
  ): { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[] };
  public static reconcileAfterPartEdit(params: PartEditReconcileParams): PartEditReconcileResult;
  public static resolveDynamicFallbackEvent(
    score: ScoreDTO,
    cursor: CursorPosition,
    lastEnteredEventId: string | null,
  ): LocatedEvent | null;
  public static buildFallbackDynamicCommand(
    score: ScoreDTO,
    cursor: CursorPosition,
    lastEnteredEventId: string | null,
    level: DynamicLevel,
  ): Command | null;
}
```

#### C. `RehearsalState` Extension (`web/src/editor/domain/rehearsalState.ts`)

```ts
public withReconciledParts(score: ScoreDTO): RehearsalState;
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Dimension | Wave 1 Enforcement in `web-tokens-and-arrange-domain` |
| :--- | :--- |
| **I & II. Codebase & Dependencies** | Zero new npm dependencies, zero CSS frameworks, zero external CDN font URLs |
| **III. Config & Themes** | All spacing, radii, z-indices, type sizes, and dock widths live as CSS custom properties in `tokens.css` inherited cleanly by `indigo`, `lilac`, and `pop` moods |
| **VI. Stateless Processes** | `DivisiPartNameVO`, `StaffArrangePolicy`, `RehearsalState.withReconciledParts`, and `TimbrePolicy` are 100% stateless pure functions/immutable VOs with zero mutable singletons |
| **IX. Disposability & Clean State** | Removing a part immediately purges dangling `partId`s from `RehearsalState` (`stagePositions`, `focusedPartId`, `mutedPartIds`), `timbreTargetPartId`, cursor, and selection |
| **X. Dev/Prod Parity & Offline Determinism** | Pure TS domain runs identically in Node/Vitest and browser bundles with deterministic unit fixtures and static CSS token/oracle verification |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core type in Wave 1 encapsulates real domain invariants and behavior (zero anemic `0`-method classes; every pattern meets its `coding-ontology/v1` Pull Precondition):

- **Aggregate Root (`EditorSession`):** Enforces the single transactional boundary over `EditorSnapshot`, gating sole-part `RemovePart` before dispatch, routing `FocusPart` and `AddDynamic` fallbacks, reconciling `p_*` `AddPart` results without polluting `lastEnteredEventId`, and keeping `RehearsalState` and `TimbrePolicy` consistent on every edit.
- **Immutable Value Objects (`DivisiPartNameVO`, `RehearsalState`):**
  - `DivisiPartNameVO` encapsulates ordinal suffix parsing (numeric and Roman numerals), case-insensitive collision probing across both full and short names, and short-name spacing rules (`S2` vs. `Vln 2`), making duplicate or malformed divisi labels unrepresentable.
  - `RehearsalState` owns `withReconciledParts(score)` so part-list closure (`stagePositions`, `focusedPartId`, `mutedPartIds`) is enforced by the Value Object itself rather than mutated ad-hoc by callers.
- **Specification Pattern (`IsVocalDivisiEligibleSpec`, `CanRemovePartSpec`):** Extends `BaseSpec<T>` in `specifications.ts` to express vocal-only divisi eligibility (matching Go core `PartRole.IsVocal()`) and multi-part removal safety as reusable, composable predicates shared across policy methods and Wave 2 UI enablement.
- **Policy / Strategy & Factory Pattern (`StaffArrangePolicy`, `RehearsalPolicy`, `TimbrePolicy`):** Consolidates staff arrangement rules, catalog/divisi `AddPart` command factory construction, focus recovery, and dynamic fallback resolution into a cohesive ~235-LOC module — keeping `editorSession.ts` flat and under `<= 485` LOC while avoiding variant branch soup.
- **Command & Declarative Effect Pattern (`EditorAction` / `Command` / `EditorEffect`):** Preserves strict Option B separation by emitting typed `AddPart`, `RemovePart`, and `AddSpan` commands to `pkg/core` and declarative `RenderOverlay`, `SyncMixState`, and `AnnouncePolite` effects to adapters.

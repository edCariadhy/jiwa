---
goal_id: expressive-directions-and-director-notes
repo_slug: edCariadhy/jiwa
max_epics: 6
metric_direction: higher
---

# Expressive Text, Expanded Dynamics (sfz/fp), Pizzicato/Arco, Director Notes & Multi-Part Voice Character Editing

Deliver **complete manual editing, engraving, MusicXML round-trip, and playback** for expressive score markings, rehearsal guidance, and ensemble voice-character shaping in `jiwa` — spanning expanded dynamics (`ppp`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`) with non-latching accent playback and UI replace/delete, score text directions (`pizz.` / `arco` with mid-piece string playback switching, italic expression text like `dolce`, tempo text like `rit.`, and rehearsal marks), persistent per-bar/per-part **Director Notes** editable in Arrange and readable in Rehearse, and **multi-staff / multi-part voice character (timbre) editing** (e.g., shaping Tenor + Bass or all vocal parts together in one atomic undoable action).

## Scope & Paths

- **Allowed:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden (frozen oracle/verify/corpus/ontology):** `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Oracle:** `./scripts/goal-expressive-directions-oracle.sh` (`metric_direction: higher`, 11/11 checks = 100.0%)
- **Verify (live GitHub Pages):** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 6`

## Pass Bar (11/11 Deterministic Checks)

1. `check:ast-expanded-dynamics-and-replace` — CLI `replay` + `validate` + undo/redo verifies all 12 dynamic levels (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp` — 13 total tokens), `SetDynamic` replacing an existing dynamic on the same `(staffId, startEventId)` without duplicate errors, `SetDynamic` with `level: null` clearing it, rejection of invalid levels, and zero `float64` in non-test `pkg/core/{score,musicxml,dsl}/*.go`.
2. `check:ast-directions-and-director-notes` — CLI `replay` + `validate` + undo/redo verifies `UpsertDirection` (`technique` `"pizz."`/`"arco"`, `expression` `"dolce"`, `tempo` `"rit."`, `rehearsal` `"A"`), updating an existing direction in-place, `RemoveSpan`, `UpsertDirectorNote` (bar-wide and part-scoped), `RemoveDirectorNote`, automatic pruning on `DeleteMeasure`, and rejection of blank/oversized text or dangling references.
3. `check:playback-sfz-fp-and-pizz-arco` — Deterministic `compile-playback --no-humanize` verifies: (a) `sfz` boosts ONLY the anchored note's velocity without latching subsequent notes; (b) `fp` boosts the anchored note's velocity and settles subsequent notes on that staff to `p` (`54`); (c) `pizz.` on a string staff switches subsequent events to `pizzicato-strings` until `arco` restores the part's bowed timbre preset.
4. `check:musicxml-and-dsl-roundtrip` — `export-xml` -> `import-xml` preserves `sfz`, `fp`, `ppp`, `fff`, `pizz.`, `arco`, `dolce`, `rit.`, and rehearsal mark `A` with zero downgrade warnings; Mini-DSL `@sfz` and `@ppp` compile cleanly into valid commands.
5. `check:corpus-and-ontology-zero-regression` — `go test -race -count=1 ./pkg/core/...` passes, `docs/ontology.cue` remains unmodified and valid, and representative `.mxl` corpus scores (`bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `weber-concertino-clarinet.mxl`) import, validate, and compile playback cleanly.
6. `check:wasm-build-contracts-and-budget` — `GOOS=js GOARCH=wasm` builds with `gzip -9 < 2.5 MB`, `npm --prefix web run build` preserves entry JS budget (`index-*.js <= 160 KB` raw and `<= 60 KB` gzipped, `>= 4` split chunks), `web/src/editor/domain/ports.ts` stays at `15` `export interface` blocks, and `web/src/contracts/` defines `sfz`, `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, and `DirectorNoteDTO`.
7. `check:engraver-mei-directions-and-hitmap` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass; MEI serialization emits `<dynam>` for `sfz`/`fp`/`ppp`/`fff`, `<dir>` for technique/expression, `<tempo>` for tempo text, and `<reh>` for rehearsal marks with deterministic unit coverage.
8. `check:web-playback-midpiece-pizzicato` — `web/src/playback/` consumes per-event `timbrePresetId` (or `technique`) overrides from `TimedEvent` so mid-score `pizz.` ↔ `arco` switches playback synthesis/sampler voice cleanly without mutating the part's base timbre.
9. `check:e2e-dynamics-sfz-pizz-and-text-editing` — Playwright `web/e2e/expressive-directions-and-director-notes.spec.ts` loads the demo offline, applies `sfz`, replaces `sfz` with `mf` and clears it, applies `pizz.` and `arco`, adds custom `"dolce"` expression text via inline popover (verifying typing A–G and Space never triggers pitch entry or playback), asserts rendered SVG `<g class="dynam">` and `<g class="dir">` have positive bounding boxes, and verifies Undo/Redo.
10. `check:e2e-director-notes-arrange-and-rehearse` — Same Playwright E2E adds and edits a persistent Director Note on Bar 2, saves/reloads `.jiwa.json` verifying persistence, switches to **Rehearse** (`\`) verifying the Director Note is visible read-only (and toggleable) with zero Arrange edit controls leaking, and asserts zero console/page/HTTP >= 400 errors.
11. `check:e2e-multi-part-voice-character-editing` — Playwright `web/e2e/multi-part-timbre-edit.spec.ts` opens the SATB demo offline, selects **Tenor + Bass** together via `[data-testid="timbre-part-chip"]` (and tests quick group selection like `[data-testid="timbre-group-all"]`), switches preset (`choir-ooh`) and adjusts brightness/warmth sliders once, asserts **both** Tenor and Bass updated in the score while Soprano and Alto stayed untouched, verifies a single `Control+z` Undo reverts both Tenor and Bass together (and Redo restores both), verifies mixed-value state detection when parts differ, and asserts zero console/page/HTTP >= 400 errors.

## Canonical Wire & Schema Contracts

> **Purity & Exact Arithmetic:** Zero `float64` anywhere in `pkg/core/{measure,note,score,lint,dsl,musicxml}` (per `docs/ontology.cue`). All velocities and timeline math remain integer / exact rational (`measure.Fraction`).

### 1. Expanded Dynamics (`pkg/core/score/span.go`)

Extend `DynamicLevel` to 13 valid tokens:
- Sustaining: `"ppp"` (26), `"pp"` (38), `"p"` (54), `"mp"` (70), `"mf"` (86), `"f"` (102), `"ff"` (116), `"fff"` (124).
- Single-attack accent/sforzando: `"sfz"`, `"sf"`, `"fz"`, `"fp"`, `"sfp"`.
  - Playback (`pkg/core/playback`):
    - `sfz` / `sf` / `fz`: boost ONLY the anchored event's attack velocity (`max(activeVel + 28, 114)`, clamped `<= 127`); do NOT change `activeDynamicVel` for following events.
    - `fp` / `sfp`: boost the anchored event's attack velocity (`max(activeVel + 22, 108)`, clamped `<= 127`), then settle `activeDynamicVel` to `p` (`54`) for subsequent events on that staff.

New undoable command `SetDynamic` (`SetDynamicCommand`):
```json
{ "type": "SetDynamic", "staffId": "s_1", "startEventId": "e_5", "level": "sfz" }
```
- When `level` is non-null: atomically replaces any existing `SpanDynamic` on `(staffId, startEventId)` or inserts a new one.
- When `level` is `null`: removes any existing `SpanDynamic` on `(staffId, startEventId)` (no-op if none).

### 2. Score Text Directions (`pkg/core/score/span.go`)

Add `PrefixDirection = "dir"` (`pkg/core/score/id.go`) and `SpanDirection SpanKind = "direction"` on `Span`:
- `Category DirectionCategory` (`json:"category,omitempty"`): `"technique"` | `"expression"` | `"tempo"` | `"rehearsal"`
- `Text string` (`json:"text,omitempty"`): trimmed non-empty string, `1..120` UTF-8 runes
- `Placement DirectionPlacement` (`json:"placement,omitempty"`): `"above"` | `"below"` (defaults: `"above"` for `technique`/`tempo`/`rehearsal`, `"below"` for `expression`)

New undoable command `UpsertDirection` (`UpsertDirectionCommand`):
```json
{
  "type": "UpsertDirection",
  "spanId": "dir_9",
  "staffId": "s_1",
  "startEventId": "e_5",
  "category": "technique",
  "text": "pizz.",
  "placement": "above"
}
```
- Omit `spanId` to insert a new `SpanDirection`; supply an existing `spanId` to edit its `category`, `text`, or `placement` in-place.
- Delete any direction, dynamic, or hairpin via existing `RemoveSpan` (`{ "type": "RemoveSpan", "spanId": "..." }`).

Mid-score technique playback (`pkg/core/playback` & `web/src/playback`):
- When a `SpanDirection` with `category == "technique"` has text matching `pizz` / `pizz.` / `pizzicato` (case-insensitive), subsequent `TimedEvent`s on that staff emit `timbrePresetId: "pizzicato-strings"` (on `TimedEvent`, `json:"timbrePresetId,omitempty"`).
- When a subsequent `SpanDirection` with `category == "technique"` has text matching `arco` (case-insensitive), events revert to the part's resolved base timbre preset (omitting override or restoring base preset ID).

### 3. Persistent Director Notes (`pkg/core/score`)

Add `PrefixDirectorNote = "dn"` (`pkg/core/score/id.go`) and on `score.Score`:
- `DirectorNotes []DirectorNote` (`json:"directorNotes,omitempty"` — omitted when empty for full v2.0 backward compatibility).

```go
type DirectorNote struct {
    NoteID    NodeID `json:"noteId"`           // prefix "dn"
    MeasureID NodeID `json:"measureId"`        // live measure in MeasureMap
    PartID    NodeID `json:"partId,omitempty"` // optional; empty = all parts
    Text      string `json:"text"`             // trimmed non-empty, <= 280 runes
}
```

New undoable commands:
- `UpsertDirectorNote`: `{ "type": "UpsertDirectorNote", "noteId"?: "dn_1", "measureId": "m_2", "partId"?: "p_1", "text": "Tenors breathe before beat 3" }`
- `RemoveDirectorNote`: `{ "type": "RemoveDirectorNote", "noteId": "dn_1" }`
- Deleting a measure or part automatically prunes any `DirectorNote` referencing it (restored cleanly on Undo).
- Director Notes persist in `.jiwa.json` and do NOT pollute clean MusicXML score exports.

### 4. Web UI Stable Test Hooks (`web/src/editor`)

- Palette tools in `Expression & Lyrics`:
  - Dynamics buttons: `[data-tool-id="dyn-ppp"]`, `[data-tool-id="dyn-sfz"]`, `[data-tool-id="dyn-fp"]`, `[data-tool-id="dyn-fff"]`, `[data-tool-id="dyn-clear"]` (alongside existing `dyn-pp`..`dyn-ff`; clicking a dynamic dispatches `SetDynamic` so replacing/toggling never errors).
  - Quick technique buttons: `[data-tool-id="tech-pizz"]` (`pizz.`), `[data-tool-id="tech-arco"]` (`arco`).
  - Inline editors: `[data-tool-id="add-direction"]` (Expression/Technique/Tempo/Rehearsal), `[data-tool-id="add-director-note"]` (Director Note).
- Inline Direction Popover (must enter `InlineTokenEditor` focus scope while open):
  - `[data-testid="direction-editor-popover"]`
  - `[data-testid="direction-category-select"]`
  - `[data-testid="direction-text-input"]`
  - `[data-testid="direction-save-btn"]`
  - `[data-testid="direction-delete-btn"]`
- Director Note Overlay & Editor:
  - `[data-testid="director-note-badge"]` (rendered per bar with notes in Arrange & Rehearse)
  - `[data-testid="director-note-editor"]` (Arrange-only inline form; 0 edit DOM nodes in Rehearse)
  - `[data-testid="director-note-input"]`
  - `[data-testid="director-note-save-btn"]`
  - `[data-testid="director-note-delete-btn"]`
  - `[data-testid="director-notes-toggle-btn"]` (Rehearse visibility toggle for musicians)

### 5. Multi-Staff / Multi-Part Voice Character Editing (`web/src/editor`)

Extend `TimbrePolicy` and `TimbrePanelView` so conductors/arrangers can shape multiple parts together (e.g., Tenor + Bass, Soprano + Alto, or all ensemble parts) while preserving 100% compatibility with existing single-part `timbre-part-select` flows:
- **Multi-part target set:** Track `timbreTargetPartIds: readonly string[]` in `EditorSnapshot` (kept synced with single-part `timbreTargetPartId` as the primary part, and always non-empty while a score is loaded).
  - Selecting from `[data-testid="timbre-part-select"]` targets that single part (backward compatible).
  - Clicking `[data-testid="timbre-part-chip"]` (`data-part-id="<partId>"`, `aria-pressed="true|false"`) toggles that part in/out of the active target set (guarding against deselecting the last remaining part).
  - Quick section chips: `[data-testid="timbre-group-all"]` (All parts) and role-aware shortcuts when applicable (e.g., `[data-testid="timbre-group-lower"]` for Tenor+Bass, `[data-testid="timbre-group-upper"]` for Soprano+Alto).
  - When a multi-staff 2D canvas selection (`Selection2D`) spans 2+ parts, opening the Sound & Timbre tab initializes targets to those selected parts.
- **Atomic multi-part mutation:** Whenever 2+ parts are targeted, changing preset (`timbre-preset-select`), adjusting any character slider (`brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `warmthPct`, `vowelMorphPct`), applying/saving a custom preset, or clicking **Reset** (`timbre-reset-btn`) dispatches **1 atomic `BatchCommand`** of `SetPartTimbre` commands — so a single Undo/Redo step reverts/restores all targeted parts together.
- **Mixed-state feedback:** When targeted parts differ on preset or a shaping parameter, show `[data-testid="timbre-mixed-badge"]` (and `"Mixed"` label on differing sliders) while still allowing any change to unify all selected parts cleanly.

## Recommended Vertical Epic Decomposition

1. **Core AST Dynamics (`sfz`/`fp`/`ppp`/`fff`), Directions (`pizz.`/`arco`/Text), Director Notes & Undoable Commands** (`pkg/core/score`, `pkg/core/dsl`, `cmd/jiwa-cli`).
2. **Deterministic Playback (`sfz`/`fp` Accents & Mid-Piece `pizz.`/`arco`) + Lossless MusicXML Round-Trip** (`pkg/core/playback`, `pkg/core/musicxml`).
3. **WASM Contracts, MEI/Verovio Engraving (`<dynam>`, `<dir>`, `<tempo>`, `<reh>`) & Web Audio Mid-Piece Timbre Override** (`cmd/jiwa-wasm`, `web/src/contracts`, `web/src/engraver`, `web/src/playback`).
4. **Arrange/Rehearse Inline Editing UI (Dynamic Replace/Clear, Direction Popover, Persistent Director Notes) & E2E Tests** (`web/src/editor`, `web/e2e`).
5. **Multi-Staff / Multi-Part Voice Character (Timbre) Editing, Atomic Batch Undo/Redo & E2E Tests** (`web/src/editor`, `web/e2e`).

## Locked Contracts & Architectural Invariants

- **Ontology Frozen:** Follow `AGENTS.md` and `docs/ontology.cue` (do **not** modify `docs/ontology.cue`).
- **Pure Go Core:** Zero external imports and zero `float64` in `pkg/core/{measure,note,score,lint,dsl,musicxml}`.
- **ISP Gate (`web/src/editor/domain/ports.ts`):** Keep exactly `15` `export interface` blocks (`<= 4` methods each).
- **Budgets:** Keep `jiwa-core.wasm` `< 2.5 MB` gzipped and `web/dist/assets/index-*.js` `<= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` split chunks).
- **Focus & Rehearse Airgap:** Text inputs MUST isolate under `InlineTokenEditor` scope (zero A–G pitch or Space transport leakage); Rehearse posture MUST render zero Arrange edit controls while allowing read-only Director Notes toggle.

---
goal_id: optional-notasi-angka-lens
repo_slug: edCariadhy/jiwa
max_epics: 3
metric_direction: higher
---

# Optional Notasi Angka Notation Lens Extension

Deliver Indonesian numbered musical notation (*notasi angka*) strictly as an **optional pluggable Lens Extension** over the exact same notation-agnostic `pkg/core` AST, with zero default toolbar footprint for Western-staff users.

1. **Pluggable *Notasi Angka* Engraver Lens (`web/src/engraver/`):**
   - Implement a pure TypeScript lens renderer behind the existing narrow `Engraver` contract (`ScoreDTO -> RenderedSVG + Map<eventId, BBox>`).
   - Render authentic Indonesian choral *notasi angka*: `do=<Key>` header metadata, movable-do scale degrees (`1–7`, accidental slashes, rest `0`, sustain dots `.`), octave dots above/below, single/double rhythm overbars (beams), barlines, slurs, multi-stanza lyrics, and SATB vertical system stacking.
   - Include a companion pure parser/converter utility mapping clean *notasi angka* text notation into typed `pkg/core` Commands / `ScoreDTO` without adding notation-specific fields to `pkg/core/score`.
2. **Exact Hit-Map & Rehearsal Parity (`web/src/engraver/`, `web/src/editor/`):**
   - Every rendered AST `eventId` must resolve to a valid non-zero bounding box in the returned hit-map so beat-clicking playhead, selection highlights, bar looping, and Spotlight playback work identically to Western staff engraving.
3. **Zero Default UI Footprint (`jiwa/AGENTS.md` §1.3):**
   - Western staff remains the sole default view with **zero** visible *notasi angka* buttons or toggles in `.jiwa-header` by default.
   - Activate the optional lens solely through `Cmd+K` Command Palette (`Notation Lens: Notasi Angka` / `Notation Lens: Western Staff`) or the `jiwa ▾` View menu.

## Scope & Paths

- **Allowed:** `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden:** `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Oracle:** `./scripts/goal-notasi-angka-oracle.sh` (`metric_direction: higher`, 6/6 checks = 100.0%)
- **Verify:** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 3`

## Pass Bar (6/6 Deterministic Checks)

1. `check:go-core-ast-notation-agnostic` — Zero `notasi`/`angka`/`numberedNotation` identifiers anywhere in `pkg/core/score/*.go`; Go core tests pass and WASM builds `< 2.5 MB` gzipped.
2. `check:notasi-angka-lens-renderer-and-parser` — Pluggable *notasi angka* lens renderer exists under `web/src/engraver`.
3. `check:notasi-angka-bbox-hitmap-contract` — `web/src/engraver/__tests__/notasiAngkaLens.test.ts` proves every AST `eventId` in `Abide With Me` SATB resolves to a valid non-zero bounding box and validates key/octave/overbar projection.
4. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly.
5. `check:zero-default-toolbar-footprint` — Playwright `web/e2e/notasi-angka-lens.spec.ts` asserts `0` visible *notasi angka* controls in `.jiwa-header` by default (`height <= 40px`, `.jiwa-header-control <= 6`).
6. `check:e2e-notasi-angka-lens-rehearsal-parity` — Same Playwright E2E activates the optional lens via Command Palette/menu on BOTH Desktop (`1440×900`) and Mobile (`390×844`, verifying zero horizontal overflow `scrollWidth <= innerWidth`), renders the demo score in numbered notation SVG, clicks a note to move the playhead, and runs Spotlight/Rehearse with zero console errors.

## Locked Contracts

- **Notation-Agnostic AST:** `pkg/core/**` is strictly forbidden in this goal; all movable-do projection happens purely in `web/src/engraver` from existing `KeySignature` + `Pitch` + rational durations.
- **Offline-First & Lazy-Loaded:** Use clean offline-safe monospace/serif SVG typography with zero external webfont CDN URLs, and load the optional lens chunk via dynamic `import()` so initial boot stays fast.
- **Dual-Viewport E2E:** Every E2E check verifies both Desktop (`1440×900`) and Mobile (`390×844`) with zero horizontal overflow.

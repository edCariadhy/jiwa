# Software Implementation — `engraver-mei-directions`

> **Epic:** `web-contracts-engraver-and-midpiece-playback`  
> **Domain:** `engraver-mei-directions` (Wave 2A, synced with `origin/main` at `d5a9c37`)  
> **Branch:** `epic/web-contracts-engraver-and-midpiece-playback/05-engraver-mei-directions-impl`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)

## Summary

Implemented canonical 13-token dynamic validation, 4-category score direction validation and MEI 5.0 serialization, cross-kind span hygiene checks, and exact 1-based rational `@tstamp` wiring while keeping `validate.ts`, `renderConfig.ts`, `ports.ts`, and all adapter/sibling packages untouched.

## Changes (Exclusive Write Scope)

- **`web/src/engraver/core/directions.ts`** *(new, 244 lines via `split("\n").length`)* — Pure module exporting canonical dynamic/direction/hairpin constants, `MAX_DIRECTION_TEXT_RUNES = 120`, `escapeMeiXml`, exact rational `formatMeiTstamp`, `SpanHygieneSpec` (`implements Specification<SpanDTO>`), `DynamicSpanSpec`, and `DirectionSpanSpec` (UTF-8 rune counting via `Array.from(trimmed).length`, `<reh>` with 1-based `tstamp` and `<rend rend="box">` without `startid`, `expression` wrapped in `<rend fontstyle="italic">`).
- **`web/src/engraver/core/spanIndex.ts`** *(modified, 424 lines)* — Added backward-compatible `EventLocation.tstamp?: string`, replaced local `escapeXmlAttr` with `escapeMeiXml`, enforced `SpanHygieneSpec` and duplicate-dynamic guard on `(staffId, startEventId)`, permitted co-located directions on any event kind, and delegated `dynamic`/`direction` MEI output from `serializeMeasureSpansXml`.
- **`web/src/engraver/core/meiSerializer.ts`** *(modified, 461 lines)* — Tracked active `beatType` across `score.measureMap` (including mid-score meter changes) and computed exact cumulative `Rational` onset `tstamp` per voice event (clamping beat 0 and grace notes to `"1"`).
- **`web/src/engraver/__tests__/meiSerializer.test.ts`** *(modified)* — Added `Expressive dynamics and score directions (AC-5, AC-6)` suite (TDD Red → Green) covering all 13 dynamics, 4 direction categories, default/explicit placement, co-location, all 5 anchor kinds, exact `tstamp` (beat 0, fractional onset, 6/8 meter change, grace note), XML trimming/escaping, UTF-8 astral rune boundary (120 pass / 121 fail), duplicate dynamics, invalid enums/blank text/unknown kinds/stray cross-kind fields, and regex mutant killers.
- **`web/src/engraver/__tests__/gate1-multistaff-verovio.spec.ts`** *(modified)* — Added `buildExpressiveDirectionsScore` multi-staff string quartet golden fixture covering all 13 dynamics, all 4 direction categories, non-beat-1 `<reh>`, and whole-measure rests; verifies positive `g.dynam` (`>= 13`), `g.dir` (`>= 3`), `g.tempo` (`>= 1`), `g.reh` (`>= 2`), italic `dolce`, zero leaked `sp-*` IDs, intact `mNumBBox`, zero Verovio warnings/errors, zero external URLs, and zero leaked hosts.

## Verification Evidence

All checks passed after merging current `origin/main` (`d5a9c37`, including PR #137 and PR #139):

- **TDD Red:** 4/4 new `AC-5`/`AC-6` tests failed before implementation (`meiSerializer.test.ts`).
- **`bizwf ontology check`:** `OK ontology check passed (234 files checked)`.
- **Locked ports:** `grep -c '^export interface ' web/src/editor/domain/ports.ts` → `15`.
- **`npm --prefix web run typecheck`:** exit `0`.
- **`npm --prefix web run test`:** `72 passed (72)` test files, `639 passed (639)` tests (including `architectureBoundary.test.ts`, `meiSerializer.test.ts`, `valueObjects.test.ts`, `sessionAndSpecs.test.ts`).
- **Playwright Verovio 4.5.1 WASM (`gate1-multistaff-verovio.spec.ts`):** `1 passed (6.1s)` — `satbPianoP95=32.40ms`, `stress32P95=76.20ms`, `0` warnings, `0` errors, `0` external URLs, `0` leaked hosts.
- **Line-count budgets (`split("\n").length`):** `directions.ts` `244`, `spanIndex.ts` `424`, `meiSerializer.ts` `461`, `validate.ts` `385` (untouched).

## Shared-Checkout Collision Note (Resolved)

PR #137 (`web-playback-midpiece-timbre`) initially swept our 5 `web/src/engraver/**` files from the shared checkout, then dropped them cleanly before merging (`git diff --stat 10c43a9..origin/main -- web/src/engraver/` is empty). Draft PR #138 merges cleanly with `origin/main` and contains strictly our 6 in-scope files.

# 06. Software Implementation — `notasi-angka-projection-and-parser`

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Wave 1)  
> **Bounded Domain:** `notasi-angka-projection-and-parser`  
> **Status:** Complete — ready for Tier 2 Tech Lead review and merge to unlock Wave 2 (`notasi-angka-layout-svg-and-tests`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md), [05b-tasks.md](./05b-tasks.md), [03c-test-fixtures.md](../../03c-test-fixtures.md), [docs/ontology.cue](../../../../ontology.cue), [AGENTS.md](../../../../../AGENTS.md)

## 1. Summary

Implemented the pure, zero-DOM movable-do *notasi angka* projection module and linear-time numbered-text parser strictly within the Wave 1 exclusive write scope:

- [notasiAngkaProjection.ts](file:///home/edcariadhy/projects/jiwa/web/src/engraver/core/notasiAngkaProjection.ts) — `481` lines (`<= 500` ratchet)
- [notasiAngkaParser.ts](file:///home/edcariadhy/projects/jiwa/web/src/engraver/core/notasiAngkaParser.ts) — `479` lines (`<= 500` ratchet)
- [notasiAngkaProjectionParser.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/engraver/__tests__/notasiAngkaProjectionParser.test.ts) — dedicated Wave 1 unit, fixture, round-trip, and security test suite

Zero edits were made to `web/src/engraver/index.ts`, `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `docs/ontology.cue`, or Wave 2 paths.

## 2. Implemented Domain Design (`NAPP-01`, `NAPP-02`, `NAPP-03`)

- **Value Object (`MovableDoScale`):** Covers all `15` major and `15` relative minor keys (`fifths: -7..+7`), anchoring `doBaseOctave` at `4` (`C..G`) and `3` (`A..B`). Performs invertible diatonic step-space projection (`projectPitch` / `toPitch`) with key-relative chromatic slashes (`none`, `raised`, `lowered`, `double-raised`, `double-lowered`), `formatDoLabel()`, and `parseDoHeader()`.
- **Strategy (`NotasiOverbarPolicy`):** Exact `Rational` beat-unit resolution (`1/beatType`), ratio-to-overbar classification (`0..3`, including `1/3` triplets at level `1`), beat-boundary and dotted sub-beat (`3/4`, `3/8`) sustain decomposition, grace-note preservation (`duration = 0`, level `0`), and beat-bucket overbar grouping that never crosses beats.
- **Pure Domain Service (`NotasiAngkaProjector`):** Validates input via `validateEngraverInput`, indexes `staffNByStaffId` and `SpanIndex`, carries forward mid-score key changes (`keyChangeLabel` only on the changing measure), preserves tied continuation events (`isTiedContinuation`) as primary `"sustain"` slots, sorts chord digits descending by sounding MIDI, deduplicates sorted `unifiedOffsets`, and projects non-tie spans (`slurs`, `dynamics`, `hairpins`, `directions`).
- **Specification (`NotasiInputBoundsSpec`):** Implements `Specification<string>` enforcing `<= 65_536` chars and `<= 2_000` lines in one linear scan with zero regexes.
- **Linear Scanner (`NotasiLineScanner`) & Builder (`NotasiScoreBuilder`):** Single-pass `O(n)` tokenizer tracking 1-based `(line, column)` with `Map`-only part/lyric registries and reserved-key rejection (`__proto__`, `constructor`, `prototype`, `toString`, `valueOf`). Supports barlines (`|`, `||`, `|:`, `:|`, `:|:`, `:||:`), depth-bounded subdivisions (max depth `3`, triplet `TupletMetaDTO` tagging), intra-bar sustains and cross-bar ties, curly slurs (including cross-bar), multi-verse lyrics (`L:` / `L1:`..`L4:` with hyphenation and `_` melismas), deterministic monotonic ID minting, typed `Command[]` emission, and final `validateEngraverInput` gating.

## 3. Verification Oracle Results (`NAPP-04`)

All required Wave 1 verification gates passed with exit code `0`:

| Gate | Command | Result |
| :--- | :--- | :--- |
| **Ontology Firewall** | `bizwf ontology check` | `OK ontology check passed (242 files checked)` |
| **TypeScript Typecheck** | `npm --prefix web run typecheck` | Pass (`0` errors) |
| **Wave 1 Suite** | `npx --prefix web vitest run src/engraver/__tests__/notasiAngkaProjectionParser.test.ts` | Pass (`8/8` tests; `60_000`-char timing guard `18ms < 200ms`) |
| **Architecture Boundary** | `npx --prefix web vitest run src/engraver/__tests__/architectureBoundary.test.ts` | Pass (`3/3` tests) |
| **Full Web Test Suite** | `npm --prefix web run test` | Pass (`76/76` test files, `684/684` tests) |
| **Go Core Race Tests** | `go test -race -count=1 ./pkg/core/...` | Pass (all `9` packages green) |
| **LOC Ratchets** | `wc -l web/src/engraver/core/notasiAngkaProjection.ts web/src/engraver/core/notasiAngkaParser.ts` | `481` and `479` lines (both `<= 500`) |
| **Lazy Barrel Isolation** | `! grep -i "notasi" web/src/engraver/index.ts` | Pass (`0` references) |

## 4. Path Audit

- `git status --short` confirms only the 3 Wave 1 exclusive write files (`notasiAngkaProjection.ts`, `notasiAngkaParser.ts`, `notasiAngkaProjectionParser.test.ts`) were created alongside the epic workflow directory.
- `git diff --name-only` is empty (zero modifications to protected or existing files).
- `demoAbideWithMe.json` is loaded in tests via `node:fs` `readFileSync` relative to `__dirname`, preserving zero cross-domain TypeScript imports.

## 5. Non-Blocking Craft Note for Wave 2 / Follow-Up

- Both `notasiAngkaProjection.ts` (`481` lines) and `notasiAngkaParser.ts` (`479` lines) sit comfortably under the `500`-line ratchet; if Wave 2 or future edits add more notation syntax, split `NotasiLineScanner` or the key table into its own helper module to keep headroom.
- Re-running `bizwf handoff` transitions this domain to `in_review` (`ready_for_review`).

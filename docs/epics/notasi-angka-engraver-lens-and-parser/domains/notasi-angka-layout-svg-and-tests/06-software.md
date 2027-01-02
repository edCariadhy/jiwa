# 06. Software Delivery Report — `notasi-angka-layout-svg-and-tests`

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `notasi-angka-layout-svg-and-tests` (Sequential Wave 2)  
> **Upstream Wave:** `notasi-angka-projection-and-parser` merged onto `origin/main` (`b339a19`, PR #146)  
> **Status:** Complete — all local, regression, ontology, boundary, and `4/6` goal-oracle gates passed

---

## Summary of Delivered Changes

Implemented exclusively inside the domain's declared write scope (4 new files, zero modifications to frozen/protected paths):

| File | LOC | Role & Key Abstractions |
| :--- | :---: | :--- |
| `web/src/engraver/core/notasiAngkaLayout.ts` | `438` | Pure zero-DOM responsive beat-grid layout: `NotasiLayoutMetrics` (Value Object), `ResponsiveSystemPackingPolicy` (`SystemPackingStrategy` with desktop `[4, 4]`, tablet `<= 3`, mobile `[2, 2, 2, 2]` & trailing orphan rebalance `[4, 1] -> [3, 2]`), unified cross-staff rational beat grid, multi-voice/chord/grace placement, strict `anchorX` monotonicity, `>= 24px` system gaps, `>= 6px` bar-number clearance, continuous & paginated modes |
| `web/src/engraver/core/notasiAngkaSvg.ts` | `405` | Pure offline Spotlight-safe SVG serializer: `sanitizeSvgText`, `formatSafeCoord`, `SvgSafeWriter` (allowlisted tags, finite coordinates, C0/DEL stripping, XML/HTML escaping), `NotasiSvgSafetySpec` (`Specification<string>` separating raw text from element opening tags), zero `xmlns`, zero external URLs, sibling `[data-staff]` Spotlight hooks (`g.labelAbbr`, `g.slur`, `g.dynam`, `g.hairpin`, `g.dir`), inline `g.voltaBracket` inside `g.measure`, offline sans numeral & serif metadata stacks |
| `web/src/engraver/notasiAngkaEngraver.ts` | `111` | Standalone lazy-loadable `EngraverPort` adapter: `NotasiLensSession` (Aggregate Root managing `Uninitialized / Ready / Rendering / Disposed` with non-poisoning rollback), `NotasiAngkaEngraver`, `createNotasiAngkaEngraver`; zero edits to `web/src/engraver/index.ts` |
| `web/src/engraver/__tests__/notasiAngkaLens.test.ts` | `500+` | Comprehensive Vitest suite covering `AC-1`–`AC-10` (14 test cases): all 15 major/minor keys, mid-score key changes, chromatic/enharmonic/double-accidental projection, Bass bar 6 & Tenor bar 4 `e_156`, chords/triplets/dotted overbars, parser round-trip & DoS/ReDoS/prototype-pollution guards, `91/91` *Abide With Me* hit-map bijection at `1200px`, `390px`, and `360px`, pagination/pickup/dense/grace/multi-voice, Spotlight SVG structure, XSS hardening, and adapter lifecycle. Loads `demoAbideWithMe.json` via Node `readFileSync` to avoid cross-domain TS imports. |

---

## Verification Evidence

All verification gates exited `0` (Checks 5–6 of the goal oracle are intentionally deferred to Epic 2 Playwright E2E):

- **LOC & Purity Ratchet:** `notasiAngkaLayout.ts` (`438 <= 500`), `notasiAngkaSvg.ts` (`405 <= 500`), `notasiAngkaEngraver.ts` (`111`); zero `http(s)://` URLs; zero DOM globals; zero duplicate `Rational`; zero `notasi` references in `web/src/engraver/index.ts`.
- **TypeScript:** `npm --prefix web run typecheck` (`tsc --noEmit`) — `0` errors.
- **Web Unit & Integration Tests:** `npm --prefix web run test` — **77/77 test files passed, 698/698 tests passed** (including `notasiAngkaLens.test.ts` 14/14 and `architectureBoundary.test.ts` 3/3).
- **Go Core Regression:** `go test -race -count=1 ./pkg/core/...` — all 9 packages passed.
- **Ontology Check:** `bizwf ontology check` — `OK ontology check passed (245 files checked)`.
- **Protected-Path Guard:** Zero diffs across `pkg/core`, `web/src/contracts`, `web/src/engraver/index.ts`, `web/src/engraver/verovioEngraver.ts`, `web/src/engraver/core/ports.ts`, `web/src/editor`, `web/src/styles`, `web/e2e`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`.
- **Frozen Goal Oracle:** `./scripts/goal-notasi-angka-oracle.sh` — `BIZWF_ORACLE_METRIC=66.67`, `NOTASI_ANGKA_SUMMARY: checks=4/6` (Checks 1–4 passing).

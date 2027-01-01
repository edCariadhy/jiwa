# 07. Working Tool Certification — `typography-layout-and-engraving-polish`

> **Epic:** `typography-layout-and-engraving-polish` (`jiwa` — supersedes reverted PR #117 / revert PR #119, `--type fast`)
> **Owner:** SEiT Agent (Stage 6 — Black-Box Verification & Certification)
> **Status:** `certified`
> **Date:** 2027-01-02
> **Information Asymmetry:** Certified strictly via black-box oracles against `01-destination-document.md`, `05b-tasks.md`, and `06-software.md`. Zero reads of `internal/adapters/*` or `(^|/)src/*`; zero edits to `domains/*/06-software.md` frontmatter. (`--type fast` epic has no `03c-test-fixtures.md`.)

---

## 1. Pre-Flight & Governance Gate Results

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **Tech Lead Review Gate** | `bizwf check --epic typography-layout-and-engraving-polish` | **PASS** (`column=7_SEiT_Verify, domains=1`, `1 ok, 0 errors`; `core/software` `review_status: approved_by_tech_lead`) |
| **Ontology Conformance** | `bizwf ontology check` | **PASS** (`215` files checked, `0` violations) |
| **Protected Paths** | `git diff --name-only main -- pkg/core web/src/contracts web/src/editor/domain/ports.ts docs/ontology.cue web/public/jiwa-core.wasm` | **PASS** (`0` protected paths touched) |
| **Port Interface Ratchet** | `grep -c '^export interface ' web/src/editor/domain/ports.ts` | **PASS** (`15` interfaces, unchanged) |
| **Static Asset & Overflow Guards** | Font count, CDN URL check, `.jiwa-header` overflow axis check | **PASS** (`4` `.woff2` + `LICENSE.txt`, `0` CDN URLs, no `overflow-x: auto`/`overflow-y: hidden` on desktop `.jiwa-header`) |
| **File-Size Ratchet** | `wc -l web/src/engraver/adapters/svgDomGeometryExtractor.ts web/e2e/typography-and-layout-polish.spec.ts` | **PASS** (`494` LOC `<= 500`, `299` LOC `<= 500`) |
| **Mutation Testing** | `bizwf mutate --repo . --json` | **PASS** (`total_mutants: 0`, `survived_mutants: 0`, `0` failures) |

---

## 2. Black-Box Verification Summary

| Suite / Oracle | Result | Key Metrics |
| :--- | :--- | :--- |
| **Go Core & CLI (`go test -race -count=1 ./...`)** | **PASS** | `12/12` packages green (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core/**`, `pkg/mcp`), `0` races |
| **Web Typecheck (`npm --prefix web run typecheck`)** | **PASS** | `tsc --noEmit` exit `0` |
| **Web Unit & Gate #2 Parity (`npm --prefix web run test`)** | **PASS** | `65/65` test files, `536/536` tests passed in `9.65s` (incl. Gate #2 parity) |
| **Production Build (`npm --prefix web run build`)** | **PASS** | Built in `694ms` |
| **Bundle Budget (`web/dist/assets/`)** | **PASS** | `index-CejmWoOQ.js`: `101,811 B` raw (`<= 163,840 B`), `28,092 B` gzipped (`<= 61,440 B`), `11` JS chunks (`>= 4`), `4` `.woff2` assets (`>= 4`) |
| **Playwright E2E (`cd web && npx playwright test e2e/typography-and-layout-polish.spec.ts e2e/studio-home-landing.spec.ts --reporter=list`)** | **PASS** | `8/8` passed in `10.9s` (desktop `1280×800`, mobile `390×844`, and Studio Home regression suite) |

---

## 3. Acceptance Criteria Verification (`AC-1`..`AC-5`)

- **AC-1 (Offline Webfonts & Bundle Budget):** **PASS** — 4 SIL OFL-1.1 `.woff2` assets + `LICENSE.txt` present, zero external CDN URLs, `index-CejmWoOQ.js` `101.8 KB` raw / `28.1 KB` gz, `11` split chunks.
- **AC-2 (De-Boxed Palette Integrity):** **PASS** — Covered by unit tests and desktop Playwright E2E (`scrollWidth <= clientWidth`, zero label-vs-kbd or button-vs-button overlap).
- **AC-3 (Header Dropdown Unclipped — Desktop & Mobile):** **PASS** — Desktop `.jiwa-header` clean (`overflow-x/y: visible`), mobile fixed dropdown escapes header overflow, verified via `elementFromPoint` hit-tests in both `1280×800` and `390×844` Playwright E2E.
- **AC-4 (Engraving & Tight Note Selection):** **PASS** — Verified by unit tests and Playwright E2E (volta bar-number clearance and lyric-excluding note selection).
- **AC-5 (Full Gates):** **PASS** — Go core, web typecheck/unit/build, bundle budget, Playwright E2E (`8/8`), `bizwf ontology check` (`215` files), and protected-path / `ports.ts` (`15` interfaces) all green.

---

## 4. Closed-Loop Feedback for Next `idea-intake` Cycle

1. **Header dropdown dismissal polish:** As flagged in `06-software.md`, the `jiwa ▾` file menu currently operates as a click toggle without `Escape` or outside-click dismissal; queue a small follow-up UX polish slice if desired.
2. **Playwright config invocation note:** Running `npx --prefix web playwright test` from repo root omits `web/playwright.config.ts` (`baseURL` unset). Always run Playwright from `cd web && npx playwright test` or pass `-c web/playwright.config.ts` in future task oracles.
3. **Mutation test coverage note:** `bizwf mutate` currently reports `total_mutants: 0` in this repository; registering explicit Go/TS mutation targets is recommended if automated mutant injection is desired beyond unit/E2E gates.

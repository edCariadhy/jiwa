# 06. Software Implementation — `editor-lens-ui-and-e2e`

> **Epic:** `notasi-angka-lens-ui-and-e2e` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 2 of 2 — Final)
> **Bounded Domain:** `editor-lens-ui-and-e2e`
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)
> **Final Oracle:** `BIZWF_ORACLE_METRIC=100.0` (`NOTASI_ANGKA_SUMMARY: checks=6/6 threshold_ok=True`)

## Summary

Implemented the optional movable-do *notasi angka* lens UI, pure domain state, race-safe lazy controller, composition-root dependency injection, unit test coverage, and dual-viewport Playwright E2E suite while keeping zero default header footprint and zero frozen/forbidden path modifications.

## Task Execution Status (`ELUI-01`–`ELUI-07`)

| Task | Status | Files Modified / Created | Key Outcome |
| :--- | :---: | :--- | :--- |
| **`ELUI-01`** | Done | `actions.ts`, `effects.ts`, `editorSession.ts`, `studioHomePolicy.ts`, `directionNotesPolicy.test.ts` | Added `NotationLens`, `SetNotationLens` (idempotent, posture-agnostic), `NotationLensLoadFailed` (atomic rollback + assertive announcement), `SwitchNotationLens` effect, and Studio Home reset; `editorSession.ts` at **493 lines** (`<= 500` ceiling). |
| **`ELUI-02`** | Done | `web/src/editor/adapters/lazyNotationLens.ts` (new) | Implemented `LazyNotationLensController` (**143 lines**, `<= 160`) behind segregated `NotationLensLifecyclePort` (3 methods) and `NotationLensQueryPort` (3 methods) with single-flight loading, monotonic epoch fencing, partial-failure disposal, and idempotent teardown. Zero imports from `web/src/engraver/**`. |
| **`ELUI-03`** | Done | `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts` | Added optional `loadNotasiAngkaEngraver` to `EditorShellDeps`, routed `SwitchNotationLens`, guarded pending rAF fallback to Western during load, preserved `.jiwa-workspace` `scrollTop`/`scrollLeft` across mounts, canceled pending loads only on `ConfirmReturnToStudioHome` / Western switch, disposed lazy lens in `dispose()`, and injected dynamic `import("./engraver/notasiAngkaEngraver")` from `main.ts`. |
| **`ELUI-04`** | Done | `web/src/editor/adapters/chromeHeaderView.ts`, `web/src/editor/adapters/commandPaletteView.ts` | Added `Notation Lens: Notasi Angka` and `Notation Lens: Western Staff` exclusively inside `jiwa ▾` → `View & History` (`lens-notasi-angka-menu-btn`, `lens-western-menu-btn`) and `Cmd+K` Command Palette (`score-file`, non-`arrangeOnly`, `activeLens` default `"western"` with `aria-pressed` sync). |
| **`ELUI-05`** | Done | `chromeViews.test.ts`, `editorShell.test.ts` | Added full coverage for zero default header footprint, `View & History` menu, posture-agnostic Command Palette (including `#s=` and pre-render `focus()`), zero cold-boot loads, bidirectional switching, single-flight concurrency, stale cancel/rejection suppression, missing/failing loader rollback with surviving assertive ARIA, partial `init()` cleanup, retry recovery, scroll preservation, Spotlight `0`-render parity, Studio Home reset, and mid-flight dispose. |
| **`ELUI-06`** | Done | `web/e2e/notasi-angka-lens.spec.ts` (new) | Added Desktop (`1440x900`) and Mobile (`390x844`) Playwright specs verifying real Ode to Joy demo entry, zero default header footprint, Command Palette (desktop) / `View & History` menu (mobile) activation, `do = D` + positive-bbox `g.note >= 20`, bar 2 note click selection (`rect.jiwa-selection-rect`, `.jiwa-micro-hud`, desktop `.jiwa-bar-readout`), desktop playback playhead, Rehearse Alto Spotlight (`data-spotlight-staff="2"`, opacity dim `< 0.5` vs `1`, `verovioRendersOnSpotlight === 0`), mobile zero horizontal overflow (`scrollWidth <= innerWidth + 1`, SVG width `<= 390`), round-trip back to Western, and zero console/page/HTTP/offline errors. |
| **`ELUI-07`** | Done | Verification only | Passed typecheck, full Vitest suite (77/77 files, 700/700 tests), dual-viewport Playwright E2E, `bizwf ontology check`, Charter diff audit, import firewall, and `goal-notasi-angka-oracle.sh` (`6/6`, `100.0`). |

## Verification Evidence

- **Typecheck & Unit Tests:** `npm --prefix web run typecheck` exited `0`; `npm --prefix web run test` passed **77/77 test files (700/700 tests)**.
- **Dual-Viewport Playwright E2E:** `npx playwright test e2e/notasi-angka-lens.spec.ts --reporter=list` passed **2/2 tests** (`3.5s` against fresh `vite build` output).
- **Goal Oracle:** `./scripts/goal-notasi-angka-oracle.sh` exited `0` with:
  - `BIZWF_ORACLE_METRIC=100.0`
  - `NOTASI_ANGKA_SUMMARY: checks=6/6 threshold_ok=True`
- **Ontology Check:** `bizwf ontology check --repo . --json` → `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":246,"diagnostics":null}`.
- **Import Firewall & Ratchets:**
  - `web/src/editor/domain/editorSession.ts`: `493` lines (`<= 500`)
  - `web/src/editor/adapters/lazyNotationLens.ts`: `143` lines (`<= 160`)
  - `web/src/editor/domain/ports.ts`: `15` exported interfaces (untouched)
  - `grep -rnE "engraver/notasi" web/src/editor/` returned 0 matches
  - `grep -i "notasi" web/src/engraver/index.ts` returned 0 matches

## Charter & Blast Radius Audit

**Modified (11 files, +402/-5):**
- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/domain/studioHomePolicy.ts`
- `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/src/main.ts`

**Created (2 code/test files):**
- `web/src/editor/adapters/lazyNotationLens.ts`
- `web/e2e/notasi-angka-lens.spec.ts`

All modified and created files fall strictly within Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`). Zero frozen or forbidden files were touched (`pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `web/src/engraver/index.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-*.sh`, `Makefile`, `go.mod`, `go.sum`). Note: `.bizwf/goals/rule-packs-and-engraved-header/` was pre-existing untracked state and untouched.

## Non-Blocking Critique & Follow-Ups

- **Chunking (`web/vite.config.ts`, frozen):** `vite build` currently emits `notasiAngkaEngraver` inside the existing `engraver-*.js` chunk rather than a separate network chunk because `vite.config.ts` is frozen in this epic. Runtime lazy loading remains strictly enforced (`0` instantiations and `0` `init()` calls on Western boot). If separate byte-level network splitting is desired later, a follow-up epic can split `notasiAngkaEngraver` into its own Rollup manual chunk.
- **Note selection in `notasi-angka-lens.spec.ts`:** Bar 2 is targeted via `g.measure[data-n="2"] g.note` so the test deterministically verifies bar-readout advancement from Bar 1 to Bar 2.

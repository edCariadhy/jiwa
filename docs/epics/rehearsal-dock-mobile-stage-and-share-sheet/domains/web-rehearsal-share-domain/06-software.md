# 06. Software Implementation — `web-rehearsal-share-domain`

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 3)  
> **Bounded Domain:** `web-rehearsal-share-domain` (Sequential Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)  
> **Status:** Complete & Verified — ready for Tier 2 Tech Lead review

---

## In Three Sentences

All Wave 1 tasks (`W1-01` through `W1-04`) are implemented strictly within the declared `web-rehearsal-share-domain` blast radius with zero edits to `ports.ts`, `timbrePolicy.ts`, `keyIntentPolicy.ts`, Wave 2 UI/adapter files, Go core packages, or protected paths. Pure domain modules now expose collision-free `resolvePartShareSlugs` / `resolvePartShareSlug`, per-part `toRehearsalLinkParams(score, focusPartIdOverride?)`, theme-preserving `buildRehearsalShareUrl`, `ActiveEditorPopover` / `RecordedShareLink` contracts, and the extracted `RehearsalPolicy` (shrinking `editorSession.ts` from `491` to `475` LOC). Every verification gate passes: `tsc --noEmit`, full Vitest suite (`42/42` files, `314/314` tests including unmodified `editorShell.test.ts` and `gate2Parity.test.ts`), `bizwf ontology check --json` (`181` files, `0` diagnostics), LOC/port ratchets, and zero protected-path diffs.

---

## 1. Completed Tasks (`W1-01` .. `W1-04`)

| Task | Status | Summary |
| :--- | :---: | :--- |
| **`W1-01`** | Done | Added `PartShareSlugEntry`, `sanitizeShareSlug`, `claimUniqueSlug`, `resolvePartShareSlugs`, `resolvePartShareSlug`, `buildRehearsalShareUrl`, and `focusPartIdOverride?: string \| null` on `RehearsalState.toRehearsalLinkParams`. Added AC-4 unit tests covering Fixtures 4A–4D and mutants M4.1–M4.4 in `rehearsalState.test.ts`. |
| **`W1-02`** | Done | Added `ActiveEditorPopover`, `RecordedShareLink`, 3 `EditorSnapshot` fields (`loopRepCount`, `activePopover`, `lastShareLink`), `ToggleActivePopover`, `CloseActivePopover`, `RecordShareLink`, and optional `focusPartId`/`label` on `ShareRehearsalLink` + optional `label` on `EncodeAndCopyRehearsalLink`. Created pure `rehearsalPolicy.ts` (`LOOP_WRAP_DROP_SEC`, `CanOpenPopoverSpec`, `RehearsalPolicy`) and `rehearsalPolicy.test.ts`. |
| **`W1-03`** | Done | Delegated all 12 rehearsal actions + 4 popover/share actions from `editorSession.ts` to `RehearsalPolicy`, deleted inline `handleRehearsalAction`, narrowed `handleTransportAction` type (`491` -> `475` LOC), wired wrap counting, pause/resume/reset invariants, bidirectional `activePopover` <-> `timbrePanelOpen` exclusion, posture popover resets, and `reconcileAfterScoreLoad`. Added AC-1 18-step wrap sequence, AC-2 load/preset reset, and AC-3 mutual exclusion tests to `editorSession.test.ts`. |
| **`W1-04`** | Done | Passed full `tsc --noEmit`, full Vitest suite (`42/42` files, `314/314` tests), `bizwf ontology check --json`, `editorSession.ts <= 480` LOC (`475`), all domain files `<= 500` LOC (max `476`), `ports.ts` untouched (`15` interfaces), and zero out-of-scope or protected-path diffs. |

---

## 2. Changed Files & LOC Ratchets

| File | Action | LOC | Notes |
| :--- | :---: | :---: | :--- |
| `web/src/editor/domain/rehearsalState.ts` | Modified | 444 | `PartShareSlugEntry`, `resolvePartShareSlugs`, `resolvePartShareSlug`, `buildRehearsalShareUrl`, `toRehearsalLinkParams(score, override?)` |
| `web/src/editor/domain/actions.ts` | Modified | 234 | `ActiveEditorPopover`, `RecordedShareLink`, 3 snapshot fields, 3 new actions + optional fields on `ShareRehearsalLink` |
| `web/src/editor/domain/effects.ts` | Modified | 54 | Optional `label?: string` on `EncodeAndCopyRehearsalLink` |
| `web/src/editor/domain/rehearsalPolicy.ts` | Created | 223 | Pure `LOOP_WRAP_DROP_SEC`, `CanOpenPopoverSpec`, `RehearsalPolicy` (zero forbidden tokens even in comments) |
| `web/src/editor/domain/editorSession.ts` | Modified | 475 | Delegated to `RehearsalPolicy`, shrunk from `491` to `475` LOC (`<= 480`), wired wrap tracking, exclusion & load reset |
| `web/src/editor/domain/__tests__/rehearsalState.test.ts` | Modified | — | AC-4 Fixtures 4A–4D, label fallback, `toRehearsalLinkParams` overrides, `buildRehearsalShareUrl`, M4.1–M4.4 |
| `web/src/editor/domain/__tests__/rehearsalPolicy.test.ts` | Created | — | AC-1 wrap thresholds (M1.1–M1.4, M1.6), AC-2 `reconcileAfterScoreLoad` (M2.2), AC-3 popover matrix (M3.1–M3.4) |
| `web/src/editor/domain/__tests__/editorSession.test.ts` | Modified | — | Full AC-1 18-step sequence + `VisibilityHidden`/paused edit/`CancelOrNavigate`, AC-2 preset/load reset, AC-3 bidirectional exclusion & legacy share |

**Diff stat (tracked files):** `6 files changed, 574 insertions(+), 47 deletions(-)` + 2 new files (`rehearsalPolicy.ts`, `rehearsalPolicy.test.ts`).  
**Frozen paths verified untouched (`git diff --exit-code` = `0`):** `web/src/editor/domain/ports.ts` (`156` LOC, `15` interfaces), `web/src/editor/domain/timbrePolicy.ts`, `web/src/editor/domain/keyIntentPolicy.ts`, `web/src/contracts/**`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/src/playback/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`.

---

## 3. Verification Evidence

All commands in `W1-01` .. `W1-04` oracles exited `0`:

- **TypeScript typecheck (`npm --prefix web run typecheck`):** `0` errors.
- **Full Vitest suite (`npm --prefix web run test -- --run`):** `42 passed (42)` files, `314 passed (314)` tests (`8.62s`), including:
  - `domainPurity.test.ts`: `1/1` passed (zero forbidden tokens across all `web/src/editor/domain/*.ts`, all `<= 500` LOC)
  - `valueObjects.test.ts`: `9/9` passed (`ports.ts` locked at `15` interfaces)
  - `rehearsalState.test.ts`: `12/12` passed
  - `rehearsalPolicy.test.ts`: `7/7` passed
  - `editorSession.test.ts`: `14/14` passed
  - `editorShell.test.ts` (unmodified): `8/8` passed
  - `gate2Parity.test.ts`: `6/6` passed (`cold boot=23.27ms`, `100x p95=3.313ms`, `heapDelta=4.69 MB`)
- **Ontology conformance (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":181,"diagnostics":null}`.
- **LOC ratchets:** `editorSession.ts` = `475` (`<= 480`); largest domain file is `cursor.ts` at `476` (`<= 500`).
- **Protected & out-of-scope diff check:** Exit `0` (empty diff).

---

## 4. Implementation Notes & Handoff for Wave 2 (`web-rehearsal-dock-share-ui`)

- **IEEE 754 wrap-boundary note (`M1.1`):** In JavaScript, `1.05 - 1.00 === 0.050000000000000044`, which is strictly `> 0.05`. Caught during TDD Red-Green on `rehearsalPolicy.test.ts`; `RehearsalPolicy.resolveLoopRepCountOnTick` guards with `drop > LOOP_WRAP_DROP_SEC + WRAP_EPSILON_SEC` (`WRAP_EPSILON_SEC = 1e-9`) so exact `0.05s` jitter (`1.05 -> 1.00`) does not falsely increment `loopRepCount` while `0.051s` (`1.051 -> 1.00`) reliably increments.
- **Wave 2 integration surface:** All exported contracts match `05a-trd-ii.md` §4.2 verbatim (`PartShareSlugEntry`, `resolvePartShareSlugs`, `resolvePartShareSlug`, `buildRehearsalShareUrl`, `RehearsalState.toRehearsalLinkParams(score, focusPartIdOverride?)`, `ActiveEditorPopover`, `RecordedShareLink`, `ToggleActivePopover`, `CloseActivePopover`, `RecordShareLink`, `ShareRehearsalLink` optional `focusPartId`/`label`, `EncodeAndCopyRehearsalLink` optional `label`, `LOOP_WRAP_DROP_SEC`, `CanOpenPopoverSpec`, `RehearsalPolicy`).
- **Existing test note:** `domainPurity.test.ts` and `valueObjects.test.ts` resolve `src/editor/domain` relative to `process.cwd()`, so invoke them via `npm --prefix web run test -- --run` or `(cd web && npx vitest run ...)` rather than `npx --prefix web vitest run` from the repo root.

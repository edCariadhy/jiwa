# 05b. Implementation Task DAG — `web-rehearsal-share-domain` (`rehearsal-dock-mobile-stage-and-share-sheet`)

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 3)  
> **Bounded Domain:** `web-rehearsal-share-domain` (Sequential Wave 1 — merges onto `main` before Wave 2 `web-rehearsal-dock-share-ui`)  
> **Specifications:** [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/editor/domain/{actions,effects,editorSession,rehearsalState,rehearsalPolicy}.ts`, `web/src/editor/domain/__tests__/**`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/editor/domain/ports.ts`, `web/src/editor/domain/timbrePolicy.ts`, `web/src/editor/domain/keyIntentPolicy.ts`, `web/src/contracts/**`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/src/playback/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`W1-01`** | Collision-Free Share Slugs, Per-Part Link Override & Theme URL Builder | `[]` | `PartShareSlugEntry`, `resolvePartShareSlugs`, `resolvePartShareSlug`, `buildRehearsalShareUrl`, `toRehearsalLinkParams(score, override?)`, `rehearsalState.test.ts` (AC-4) |
| **`W1-02`** | Rehearsal Snapshot/Action/Effect Contracts & Pure `RehearsalPolicy` | `["W1-01"]` | `ActiveEditorPopover`, `RecordedShareLink`, extended `actions.ts`/`effects.ts`, `rehearsalPolicy.ts`, `createBooting` defaults, `rehearsalPolicy.test.ts` (AC-1..AC-3 policy) |
| **`W1-03`** | `EditorSession` Delegation, Transport Wrap Tracking, Mutual Exclusion & Load Reset | `["W1-02"]` | Shrink `editorSession.ts <= 480` LOC, wire `RehearsalPolicy`, transport rep rules, timbre exclusion & load/preset reset, `editorSession.test.ts` (AC-1..AC-3 session) |
| **`W1-04`** | Wave 1 Purity, LOC/Port Ratchets, Ontology & Scope Verification Gate | `["W1-03"]` | Green `typecheck`, full `vitest --run`, `bizwf ontology check --json`, `<= 480` / `<= 500` LOC checks, `ports.ts` & protected-path zero-diff audit |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Pure Domain Purity & Raw-Text Scanning:** `domainPurity.test.ts` scans raw source text **including comments** of every `web/src/editor/domain/*.ts` file for `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, and `class Rational`, plus `<= 500` LOC. Never mention any of those tokens even inside comments in `rehearsalPolicy.ts`, `rehearsalState.ts`, `actions.ts`, `effects.ts`, or `editorSession.ts`.
2. **LOC & `ports.ts` Ratchets:** `web/src/editor/domain/editorSession.ts` must end at `<= 480` lines (target `465–475`). `web/src/editor/domain/ports.ts` must remain strictly untouched (`15` `export interface` blocks asserted by `valueObjects.test.ts`).
3. **Zero Wave-2, TimbrePolicy, or Go-Core Drift:** Do not edit `timbrePolicy.ts`, `keyIntentPolicy.ts`, `web/src/contracts/**`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/src/playback/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, or any protected/forbidden path.
4. **Strict Wrap Boundary & Backward Compatibility:** Use strictly `prevTimeSec - frame.timeSec > 0.05` (not `>= 0.05`) on `PlayheadFrame.timeSec`. Keep `{ type: "ShareRehearsalLink" }` without optional fields 100% backward compatible so `editorShell.test.ts` stays green.
5. **Complexity Ceilings (`coding-ontology/v1`):** Keep every function `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and `<= 4` parameters using flat early-return guard clauses.

---

## 3. Detailed Task Specifications

### `W1-01` — Collision-Free Share Slugs, Per-Part Link Override & Theme URL Builder
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/rehearsalState.ts` *(modify — add `PartShareSlugEntry`, `resolvePartShareSlugs`, `resolvePartShareSlug`, `buildRehearsalShareUrl`, and `focusPartIdOverride?: string | null` on `RehearsalState.toRehearsalLinkParams`)*
  - `web/src/editor/domain/__tests__/rehearsalState.test.ts` *(modify — add AC-4 tests covering Fixtures 4A–4D and killing mutants M4.1–M4.4)*
- **Implementation Requirements:**
  - Import `type { StudioMood } from "./studioMood"` in `web/src/editor/domain/rehearsalState.ts`.
  - Add pure helper `sanitizeShareSlug(raw: string): string` (`raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")`).
  - Export `PartShareSlugEntry` (`{ readonly partId: string; readonly slug: string; readonly label: string }`), `resolvePartShareSlugs(score: ScoreDTO): readonly PartShareSlugEntry[]`, and `resolvePartShareSlug(score: ScoreDTO, partId: string): string`:
    - Unique `part.role` in `score.parts` -> `sanitizeShareSlug(part.role)` (`soprano`, `alto`, `tenor`, `bass`, `piano`).
    - Shared `part.role` with unique non-empty `sanitizeShareSlug(part.shortName)` -> that sanitized `shortName` (`s1..b2`, `vln-1`/`vln-2`).
    - Otherwise -> `sanitizeShareSlug(part.partId) || shortSlug || sanitizeShareSlug(part.role) || "part"`.
    - Deduplicate against a `used` set with deterministic `-2`, `-3`, … suffixes so zero duplicate slugs are possible.
    - Set `label` to `part.name.trim() || part.shortName.trim() || part.role`.
  - Extend `RehearsalState.toRehearsalLinkParams(score: ScoreDTO, focusPartIdOverride?: string | null): RehearsalLinkParams`:
    - When `focusPartIdOverride === undefined`, encode `this.mixState.focusedPartId` (unchanged behavior).
    - When `focusPartIdOverride === null`, encode `"all"`.
    - When `focusPartIdOverride` is a string, encode via `encodeFocusedPart(score, focusPartIdOverride)` (so SSAATTBB `T2` `"p_6"` emits `"t2"`, never `"t"` or `"t1"`), preserving active `loop` and `rate`.
  - Export `buildRehearsalShareUrl(baseOriginPath: string, hash: string, mood: StudioMood): string`:
    - Strip any `#...` and `?...` from `baseOriginPath` (treating `""`, `"null"`, or `"null/..."` as `""`) so transient `preset=`/`audio=` query parameters never leak.
    - Normalize `hash` so it always starts with `#s=`.
    - Return `${cleanBase}?theme=${mood}${normalizedHash}` with `?theme=<mood>` strictly before `#s=...`.
  - Add unit tests in `web/src/editor/domain/__tests__/rehearsalState.test.ts` covering:
    - Fixture 4A (SATB unique roles -> `soprano`/`alto`/`tenor`/`bass`),
    - Fixture 4B (SSAATTBB divisi -> `s1`..`b2`),
    - Fixture 4C (String Quartet `"Vln 1"`/`"Vln 2"` -> `vln-1`/`vln-2`),
    - Fixture 4D (3 parts with duplicate role + duplicate shortName -> 3 unique URL-safe slugs, plus `resolvePartShareSlug` lookup and unknown-partId fallback),
    - `toRehearsalLinkParams(satb, null)` -> `"all"`, `toRehearsalLinkParams(satb, "p_2")` -> `"a"` (round-tripping to `"p_2"`), `toRehearsalLinkParams(ssaattbb, "p_6")` -> `"t2"` (M4.1), preserving active `loop` and `rate`,
    - `buildRehearsalShareUrl` stripping `?preset=abide&audio=synth` and `?foo=bar&preset=satb` (M4.3), placing `?theme=<mood>` before `#s=...` (M4.4), handling empty/`"null"` origins and bare hash normalization.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/rehearsalState.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **`done_when`:** Typecheck passes, `rehearsalState.test.ts`, `domainPurity.test.ts`, and `valueObjects.test.ts` pass, `rehearsalState.ts` stays `<= 500` LOC with zero forbidden tokens, and mutants M4.1–M4.4 are killed.

---

### `W1-02` — Rehearsal Snapshot/Action/Effect Contracts & Pure `RehearsalPolicy`
- **`deps`:** `["W1-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/actions.ts` *(modify — add `ActiveEditorPopover`, `RecordedShareLink`, 3 `EditorSnapshot` fields, `ToggleActivePopover`, `CloseActivePopover`, `RecordShareLink`, and optional `focusPartId`/`label` on `ShareRehearsalLink`)*
  - `web/src/editor/domain/effects.ts` *(modify — add optional `label?: string` on `EncodeAndCopyRehearsalLink`)*
  - `web/src/editor/domain/rehearsalPolicy.ts` *(new — pure `LOOP_WRAP_DROP_SEC`, `RehearsalPolicyAction`, `RehearsalLoadSync`, `CanOpenPopoverSpec`, `RehearsalPolicy`)*
  - `web/src/editor/domain/editorSession.ts` *(modify minimally — initialize `loopRepCount: 1`, `activePopover: "none"`, `lastShareLink: null` in `EditorSessionFactory.createBooting` so TypeScript compiles cleanly)*
  - `web/src/editor/domain/__tests__/rehearsalPolicy.test.ts` *(new — pure unit tests for `RehearsalPolicy` covering wrap threshold M1.1–M1.4/M1.6, AC-3 popover rules M3.1–M3.4, and `reconcileAfterScoreLoad` M2.2)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/actions.ts`:
    - Export `ActiveEditorPopover = "none" | "loop-stepper" | "mobile-stage" | "share-sheet"` and `RecordedShareLink = { readonly url: string; readonly label: string }`.
    - Add `readonly loopRepCount: number`, `readonly activePopover: ActiveEditorPopover`, and `readonly lastShareLink: RecordedShareLink | null` to `EditorSnapshot`.
    - Extend `ShareRehearsalLink` with `readonly focusPartId?: string | null; readonly label?: string`.
    - Add `ToggleActivePopover` (`popover: Exclude<ActiveEditorPopover, "none">; open?: boolean`), `CloseActivePopover`, and `RecordShareLink` (`url: string; label: string`) to `EditorAction`.
  - In `web/src/editor/domain/effects.ts`:
    - Extend `EncodeAndCopyRehearsalLink` with `readonly label?: string`.
  - Create `web/src/editor/domain/rehearsalPolicy.ts` (~150–185 LOC, zero forbidden browser tokens even in comments):
    - Export `LOOP_WRAP_DROP_SEC = 0.05`, `RehearsalPolicyAction`, `RehearsalLoadSync`, `CanOpenPopoverSpec`, and `RehearsalPolicy`.
    - Implement `RehearsalPolicy.resolveLoopRepCountOnTick(snap, frame)`: return `snap.loopRepCount + 1` strictly when `snap.transport === "Playing"`, `snap.rehearsal.loopBracket !== null`, `snap.activePlayheadFrame !== null`, and `snap.activePlayheadFrame.timeSec - frame.timeSec > LOOP_WRAP_DROP_SEC`.
    - Implement `RehearsalPolicy.reconcileAfterScoreLoad(origin, prevSnap, nextScore)`: reset `rehearsal` via `RehearsalState.createDefault(nextScore, false)`, reset `loopRepCount: 1`, `activePopover: "none"`, `lastShareLink: null`, `activePlayheadFrame: null`, `pausedSec: 0`, and emit `SyncMixState`, `SyncLoopBracket`, and `SyncTempoTrainer` for `origin === "load" || origin === "preset"`; preserve previous values and emit `[]` for all other origins.
    - Implement `RehearsalPolicy.applyAction(action, snap)` handling all 12 rehearsal actions (with `SetLoopBracket` and `ToggleLoopBracket` resetting `loopRepCount: 1` and `activePlayheadFrame: null`), `ToggleActivePopover` (enforcing `CanOpenPopoverSpec`, closing `timbrePanelOpen`, leaving `focusScope` unchanged), `CloseActivePopover`, `RecordShareLink`, and `ShareRehearsalLink` (honoring `focusPartId` undefined/null/string and optional `label`).
  - Initialize the 3 new `EditorSnapshot` fields in `EditorSessionFactory.createBooting` in `web/src/editor/domain/editorSession.ts`.
  - Author `web/src/editor/domain/__tests__/rehearsalPolicy.test.ts` verifying:
    - Exact `0.05` diff does NOT increment (M1.1), `0.051` diff DOES increment (M1.2), ramp-off `PlayheadFrame.timeSec` wraps increment to `2`, `3` (M1.3/M1.4), `Paused`/`Stopped` and `loopBracket === null` do NOT increment (M1.6),
    - Full AC-3 popover matrix (`share-sheet` in Arrange & Rehearse, `loop-stepper` & `mobile-stage` rejected in Arrange, all rejected with `score === null`, mutual exclusion among popovers + `timbrePanelOpen: false`, `focusScope` remains `"Canvas"` — M3.1–M3.3),
    - `ShareRehearsalLink` with omitted, `null`, and `"p_6"` `focusPartId` + optional `label` (M3.4), `RecordShareLink`, and `SetLoopBracket`/`ToggleLoopBracket` resetting `loopRepCount` and `activePlayheadFrame`,
    - `reconcileAfterScoreLoad` resetting custom stage drag + loop + rep count on `"load"`/`"preset"` with 3 sync effects and preserving state on `"edit"`/`"timbre"` (M2.2).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/rehearsalPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **`done_when`:** Typecheck passes, `rehearsalPolicy.test.ts`, `domainPurity.test.ts`, and `valueObjects.test.ts` pass, and zero forbidden browser tokens exist in `rehearsalPolicy.ts` or any other domain file.

---

### `W1-03` — `EditorSession` Delegation, Transport Wrap Tracking, Mutual Exclusion & Load Reset
- **`deps`:** `["W1-02"]`
- **`blast_radius`:**
  - `web/src/editor/domain/editorSession.ts` *(modify — delegate rehearsal/popover/share actions to `RehearsalPolicy`, remove inline `handleRehearsalAction`, shrink file to `<= 480` LOC, wire `resolveLoopRepCountOnTick`, pause/resume/reset rules, bidirectional `activePopover` <-> `timbrePanelOpen` exclusion, posture popover resets, and `reconcileAfterScoreLoad`)*
  - `web/src/editor/domain/__tests__/editorSession.test.ts` *(modify — add full AC-1 18-step loop rep integration test, AC-2 load/preset rehearsal reset test, and AC-3 bidirectional timbre/popover + posture reset tests)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/editorSession.ts`:
    - Route `ShareRehearsalLink`, `ToggleActivePopover`, `CloseActivePopover`, `RecordShareLink`, and all 12 rehearsal actions (`SetSpotlight`..`SetStagePosition`) through `RehearsalPolicy.applyAction(action, next)` and delete the superseded private `handleRehearsalAction` method so `editorSession.ts` drops to `<= 480` LOC (target `465–475`).
    - In `TimbrePolicy` switch case: if `res.state.timbrePanelOpen && res.state.activePopover !== "none"`, commit `{ ...res.state, activePopover: "none" }` so opening Timbre Panel always closes any open popover without modifying `timbrePolicy.ts`.
    - In `handleBootSucceeded`: reset `loopRepCount: 1`, `activePopover: "none"`, `lastShareLink: null`, `activePlayheadFrame: null`, `pausedSec: 0`.
    - In `handleTogglePosture` and `ForkToArrange`: reset `activePopover: "none"` (preserving read-only lock `"Edit copy"` no-op).
    - In `handleTransportAction`, `stopIfPaused`, and `CancelOrNavigate` playback stop:
      - `PlayToggle` from `"Stopped"`: set `transport: "Playing"`, `loopRepCount: 1`, `activePlayheadFrame: null`.
      - `PlayToggle` from `"Playing"` or `"Paused"` and `VisibilityHidden`: preserve `loopRepCount` and `activePlayheadFrame` verbatim (kills M1.5).
      - `PlayFromStart`: set `transport: "Playing"`, `pausedSec: 0`, `loopRepCount: 1`, `activePlayheadFrame: null`.
      - `PlayheadTick`: compute `loopRepCount = RehearsalPolicy.resolveLoopRepCountOnTick(next, action.frame)` when `Playing`.
      - `StopRequested`, `PlaybackEnded`, `stopIfPaused`, `CancelOrNavigate` stop: reset `loopRepCount: 1`, `activePlayheadFrame: null`, `pausedSec: 0`.
    - In `handleDispatchSucceeded`: call `RehearsalPolicy.reconcileAfterScoreLoad(action.origin, next, action.score)`, spread its 6 state fields onto `next`, and push `...rSync.effects` onto `effects`.
  - Add unit tests in `web/src/editor/domain/__tests__/editorSession.test.ts` verifying:
    - Complete AC-1 18-step event sequence from `03c-test-fixtures.md` (initial `1`, loop `[0,0]`, forward ticks, 40ms jitter no-op, wraps to `2` & `3`, pause/resume preserving `3` and `activePlayheadFrame`, forward tick after resume staying `3`, `ToggleLoopBracket` off resetting to `1`, jump back with loop off staying `1`, `SetLoopBracket` while playing resetting to `1`, `PlayFromStart`/`StopRequested`/`PlaybackEnded`/load/preset resetting to `1`, exact `0.05` vs `0.051` boundary — killing M1.1–M1.6),
    - AC-2 load & preset rehearsal reset: drag a stage bubble and set loop bracket `[0, 2]` with `loopRepCount: 3`, then dispatch `DispatchSucceeded` (`origin: "preset"` with 8-part SSAATTBB and `origin: "load"` with SATB) -> verify all 8 `DIVISI_ARC_DEFAULTS` stage positions are populated, `loopBracket === null`, `loopRepCount === 1`, `activePopover === "none"`, `lastShareLink === null`, and `SyncMixState`/`SyncLoopBracket`/`SyncTempoTrainer` effects emitted (M2.2),
    - AC-3 end-to-end mutual exclusion: `ToggleActivePopover("share-sheet")` -> `ToggleTimbrePanel()` clears `activePopover` to `"none"` -> `ToggleActivePopover("share-sheet")` clears `timbrePanelOpen` to `false` -> `TogglePosture` / `SetPosture` / `ForkToArrange` resets `activePopover` to `"none"` -> `focusScope` remains `"Canvas"` throughout (M3.1–M3.3) -> legacy `{ type: "ShareRehearsalLink" }` emits `EncodeAndCopyRehearsalLink` (M3.4).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/editorSession.test.ts src/editor/domain/__tests__/rehearsalPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/__tests__/editorShell.test.ts && \
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 480
  ```
- **`done_when`:** Typecheck and all 4 test suites (including unmodified `editorShell.test.ts`) pass, `editorSession.ts` is `<= 480` lines, and all AC-1/AC-2/AC-3 mutants are killed.

---

### `W1-04` — Wave 1 Purity, LOC/Port Ratchets, Ontology & Scope Verification Gate
- **`deps`:** `["W1-03"]`
- **`blast_radius`:**
  - *Verification-only gate (zero new production edits unless fixing a verification failure within Wave 1 exclusive write scope)*
- **Implementation Requirements:**
  - Run full TypeScript typecheck across `web/`.
  - Run the complete Vitest suite (`npm --prefix web run test -- --run`) to confirm zero regressions across all domain, adapter, playback, and shell unit tests.
  - Run `bizwf ontology check --json` and confirm `"status": "ok"` with `0` diagnostics.
  - Verify LOC ratchets: `web/src/editor/domain/editorSession.ts <= 480` lines and every file in `web/src/editor/domain/*.ts <= 500` lines.
  - Audit `git status --short` and `git diff --exit-code` against frozen/out-of-scope/protected paths (`ports.ts`, `timbrePolicy.ts`, `keyIntentPolicy.ts`, `web/src/contracts/**`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/src/playback/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- --run && \
  bizwf ontology check --json && \
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 480 && \
  git diff --exit-code -- \
    web/src/editor/domain/ports.ts \
    web/src/editor/domain/timbrePolicy.ts \
    web/src/editor/domain/keyIntentPolicy.ts \
    web/src/contracts \
    web/src/editor/adapters \
    web/src/styles \
    web/src/playback \
    web/e2e \
    pkg/core \
    cmd \
    docs/ontology.cue \
    scripts/goal-rehearsal-ux-oracle.sh \
    scripts/goal-verify.sh
  ```
- **`done_when`:** All commands exit `0`, Vitest passes with `0` failures, `bizwf ontology check --json` reports `0` diagnostics, `editorSession.ts <= 480` LOC, every domain file `<= 500` LOC, and zero out-of-scope or protected paths are modified.

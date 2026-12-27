# 06. Software Implementation — `web-8voice-and-playhead-domain`

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Bounded Domain:** `web-8voice-and-playhead-domain` (Sequential Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)  
> **Status:** Complete & Verified — ready for Tier 2 Tech Lead review

---

## In Three Sentences

All Wave 1 tasks (`W1-01` through `W1-07`) are implemented strictly within the declared `web-8voice-and-playhead-domain` blast radius with zero edits to `ports.ts`, Wave 2 UI/adapter files, Go core packages, or protected paths. Pure domain modules now expose `"ssaattbb-choir"` contracts, `StudioMoodSelection`, collision-free divisi link codecs and `DIVISI_ARC_DEFAULTS` spacing, `1..9` / `Shift+1..9` Rehearse digit shortcuts, beat-clicking `PlayheadInterpolationStrategy`, paired 8-voice vocal roles, and hardened fresh-WASM parallel parity tests. Every oracle passes: `tsc --noEmit`, two consecutive full parallel Vitest runs (`40/40` files, `290/290` tests), `bizwf ontology check --json` (`179` files, `0` diagnostics), and `go test -race -count=1 ./pkg/core/...`.

---

## 1. Completed Tasks (`W1-01` .. `W1-07`)

| Task | Status | Summary |
| :--- | :---: | :--- |
| **`W1-01`** | Done | Added `"ssaattbb-choir"` to `EnsemblePreset`, `DivisiFocusToken` & `RehearsalFocus` to `interop.ts` (re-exported from `index.ts`), and pure `studioMood.ts` + `studioMood.test.ts` (AC-4 precedence matrix). |
| **`W1-02`** | Done | Added `DIVISI_ARC_DEFAULTS` (`0.18` horizontal sibling spacing), duplicate-role fan-out (`[0.08, 0.92]`), collision-free `fromRehearsalLinkParams` (`part:<id>` non-fallback -> case-insensitive `shortName` -> role alias), lowercase `toRehearsalLinkParams`, same-line `"Edit copy"` copy fix on `editorSession.ts:144` (`491/500` LOC), `rehearsalState.test.ts`, and updated `editorSession.test.ts`. |
| **`W1-03`** | Done | Added `SHIFT_REHEARSE_DIGIT_SYMBOLS` and `resolveRehearseDigit` in `keyIntentPolicy.ts` covering `1..9`, `Shift+1..9` (`Digit1..Digit9` + shifted US/UK symbols), key fallback when `code` is empty, and `0`/`Digit0` `SetFullMix` without leaking into Arrange; updated `keyIntentPolicy.test.ts`. |
| **`W1-04`** | Done | Extracted pure `playheadProjector.ts` (`RectOverlay`, `PlayheadGeometry`, `resolvePreferredPlayheadStaffId`, beat-clicking `PlayheadInterpolationStrategy`) with strict `activeHit.anchorX` snap, spotlight preference, discrete beat-step fallback, `barGlow`, and repeat-pass-distinct `onsetKey`. Re-exported from `overlayProjector.ts`, wired `resolvePreferredPlayheadStaffId(snapshot)`, added `playheadProjector.test.ts`, and updated `overlayProjector.test.ts`. |
| **`W1-05`** | Done | Updated `PartProfileResolver` in `mixAndStage.ts` to recognize divisi IDs (`s1..b2`, `a1..b2`, `t1..t2`, `b1..b2`) and pair 8 unnamed vocal parts as `S,S,A,A,T,T,B,B` while keeping 1-part (`melody`) and 4-part (`S,A,T,B`) mapping unchanged; added AC-1/M1.4 tests in `web/src/playback/core/__tests__/valueObjects.test.ts`. |
| **`W1-06`** | Done | Hardened `gate2Parity.test.ts`: fresh temporary `jiwa-core.wasm` built alongside `jiwa-cli` in `beforeAll` (`120_000ms`), `GOMAXPROCS=1` + `maxBuffer` on all CLI helpers, `5_000ms` boot deadline, `try/finally` disposal in Tests 2–6, explicit `30_000ms`/`60_000ms` timeouts, best-of-3 cold boot (`< 300ms`), unified `15ms` p95 ceiling, and 200-cycle warm-up before 1,000-cycle heap delta (`< 15 MB`). |
| **`W1-07`** | Done | Passed full typecheck, 2x consecutive parallel Vitest runs, `editorSession.ts` LOC check (`491`), static zero-glide grep, `bizwf ontology check --json`, `go test -race -count=1 ./pkg/core/...`, and zero protected/out-of-scope diffs. |

---

## 2. Changed Files & LOC Ratchets

| File | Action | LOC | Notes |
| :--- | :---: | :---: | :--- |
| `web/src/contracts/score.ts` | Modified | 260 | Added `"ssaattbb-choir"` to `EnsemblePreset` |
| `web/src/contracts/interop.ts` | Modified | 69 | Added `DivisiFocusToken`, `RehearsalFocus`, updated `RehearsalLinkParams.focus` |
| `web/src/contracts/index.ts` | Modified | 119 | Re-exported `DivisiFocusToken`, `RehearsalFocus` |
| `web/src/editor/domain/studioMood.ts` | Created | 79 | Pure `StudioMood`, `StudioMoodSelection` VO, `isStudioMood`, `resolveStudioMood` |
| `web/src/editor/domain/playheadProjector.ts` | Created | 168 | Pure beat-clicking `PlayheadInterpolationStrategy` + `resolvePreferredPlayheadStaffId` |
| `web/src/editor/domain/overlayProjector.ts` | Modified | 330 | Re-exports playhead symbols; passes `resolvePreferredPlayheadStaffId(snapshot)` |
| `web/src/editor/domain/rehearsalState.ts` | Modified | 344 | `DIVISI_ARC_DEFAULTS`, fan-out, collision-free link decode/encode |
| `web/src/editor/domain/keyIntentPolicy.ts` | Modified | 279 | `1..9` & `Shift+1..9` Rehearse digit resolution |
| `web/src/editor/domain/editorSession.ts` | Modified | 491 | Same-line copy change on line 144 (`"Fork to Arrange"` -> `"Edit copy"`) |
| `web/src/playback/core/mixAndStage.ts` | Modified | 330 | Divisi ID regexes + 8-voice paired `S,S,A,A,T,T,B,B` assignment |
| `web/src/editor/domain/__tests__/studioMood.test.ts` | Created | — | Full AC-4 precedence matrix, `fromSearch`, immutability |
| `web/src/editor/domain/__tests__/rehearsalState.test.ts` | Created | — | Fixtures 1A/1B/1C and mutants M1.1, M1.2, M1.3, M1.5, M1.6 |
| `web/src/editor/domain/__tests__/playheadProjector.test.ts` | Created | — | Fixture 3A and mutants M3.1–M3.5 |
| `web/src/editor/domain/__tests__/editorSession.test.ts` | Modified | — | Asserts `"Edit copy"` announcement and absence of `"Fork to Arrange"` |
| `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts` | Modified | — | Full AC-2 matrix (`0..9`, shifted symbols, key fallback, Arrange isolation) |
| `web/src/editor/domain/__tests__/overlayProjector.test.ts` | Modified | — | Updated 2 playhead tests to exact `anchorX`, `barGlow`, repeat-safe `onsetKey` |
| `web/src/playback/core/__tests__/valueObjects.test.ts` | Modified | — | Added 8-voice numeric & divisi ID pairing + 1/4-part regression tests |
| `web/src/core-client/__tests__/gate2Parity.test.ts` | Modified | — | Fresh temp WASM build, `GOMAXPROCS=1`, `maxBuffer`, `try/finally`, parallel-safe perf gates |

**Diff stat (tracked files):** `13 files changed, 425 insertions(+), 218 deletions(-)` + 5 new pure/test files.  
**Frozen paths verified untouched:** `web/src/editor/domain/ports.ts` (15 interfaces, `<= 4` methods each), `web/index.html`, `web/src/main.ts`, `web/src/styles/**`, `web/src/editor/adapters/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 3. Verification Evidence

All commands in the `W1-07` oracle exited `0`:

- **TypeScript typecheck (`npm --prefix web run typecheck`):** `0` errors.
- **Consecutive Parallel Vitest Run #1 (`npm --prefix web run test -- --run`):** `40 passed (40)` files, `290 passed (290)` tests.
  - `jiwa-core.wasm` fresh build: `raw=7,776,611 bytes`, `gzip-9=2,067,880 bytes` (`< 2,621,440 B`)
  - Cold boot (best of up to 3): `28.24ms` (`< 300ms`)
  - `100x 8-bar SATB+Piano` p95: `2.560ms` (`< 15ms`)
  - `1,000x dispatch+undo` heap delta (after 200-cycle warm-up): `4.65 MB` (`< 15 MB`)
- **Consecutive Parallel Vitest Run #2 (`npm --prefix web run test -- --run`):** `40 passed (40)` files, `290 passed (290)` tests.
  - Cold boot (best of up to 3): `27.21ms` (`< 300ms`)
  - `100x 8-bar SATB+Piano` p95: `2.552ms` (`< 15ms`)
  - `1,000x dispatch+undo` heap delta (after 200-cycle warm-up): `1.99 MB` (`< 15 MB`)
- **LOC & Static Beat-Click Contract:**
  - `wc -l web/src/editor/domain/editorSession.ts` = `491` (strictly `491/500`).
  - Zero occurrences of `activeHit.anchorX + ... progressInEvent` in `overlayProjector.ts` or `playheadProjector.ts`.
  - `domainPurity.test.ts` and `valueObjects.test.ts` pass (zero forbidden tokens, all domain files `<= 500` LOC, strictly `15` interfaces in `ports.ts`).
- **Ontology Conformance (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":179,"diagnostics":null}`.
- **Go Core Regression (`go test -race -count=1 ./pkg/core/...`):** All 9 packages passed.
- **Protected & Out-of-Scope Diff Check:** Empty (exit `0`).

---

## 4. Handoff Notes for Wave 2 (`web-indigo-hero-chrome-e2e`)

- All frozen Wave 1 exports match `05a-trd-ii.md` §4.2 verbatim: `"ssaattbb-choir"`, `DivisiFocusToken`, `RehearsalFocus`, `StudioMood`, `StudioMoodSource`, `DEFAULT_STUDIO_MOOD`, `STUDIO_MOOD_STORAGE_KEY`, `STUDIO_MOODS`, `isStudioMood`, `resolveStudioMood`, `StudioMoodSelection`, `RectOverlay`, `PlayheadGeometry`, `resolvePreferredPlayheadStaffId`, `PlayheadInterpolationStrategy`, and `DIVISI_ARC_DEFAULTS`.
- `gate2Parity.test.ts` copies the fresh WASM binary into a `new Uint8Array(new ArrayBuffer(raw.byteLength))` to satisfy strict TypeScript `BufferSource` typing on `WebAssembly.instantiate`.
- Note: Wave 2 (`web-indigo-hero-chrome-e2e`) should begin only after this Wave 1 domain merges onto `main`.

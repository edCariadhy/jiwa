# 05b. Implementation Task DAG — `web-8voice-and-playhead-domain` (`indigo-theme-hero-beat-click-and-8voice-web`)

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Bounded Domain:** `web-8voice-and-playhead-domain` (Sequential Wave 1 — merges onto `main` before Wave 2 `web-indigo-hero-chrome-e2e`)  
> **Specifications:** [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/contracts/{score,interop,index}.ts`, `web/src/editor/domain/{studioMood,playheadProjector,overlayProjector,rehearsalState,keyIntentPolicy,editorSession}.ts`, `web/src/playback/core/mixAndStage.ts`, `web/src/editor/domain/__tests__/**`, `web/src/playback/core/__tests__/valueObjects.test.ts`, `web/src/core-client/__tests__/gate2Parity.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/editor/domain/ports.ts`, `web/index.html`, `web/src/main.ts`, `web/src/styles/**`, `web/src/editor/adapters/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`W1-01`** | 8-Voice Contracts & Pure Studio Mood Value Object | `[]` | `"ssaattbb-choir"`, `DivisiFocusToken`, `RehearsalFocus`, `studioMood.ts`, `studioMood.test.ts` |
| **`W1-02`** | Collision-Free Divisi Links, 8-Voice Stage Geometry & Copy Fix | `["W1-01"]` | `DIVISI_ARC_DEFAULTS`, link codec in `rehearsalState.ts`, `rehearsalState.test.ts`, `editorSession.ts:144` |
| **`W1-03`** | Rehearse `1..9` & `Shift+1..9` Keyboard Shortcuts | `["W1-01"]` | `resolveRehearseDigit` in `keyIntentPolicy.ts`, updated `keyIntentPolicy.test.ts` |
| **`W1-04`** | Beat-Clicking Playhead Projector & Overlay Integration | `["W1-02"]` | `playheadProjector.ts`, `overlayProjector.ts` re-exports, `playheadProjector.test.ts`, updated `overlayProjector.test.ts` |
| **`W1-05`** | 8-Voice Paired Vocal Role Resolution | `["W1-01"]` | `PartProfileResolver` divisi IDs + paired `S,S,A,A,T,T,B,B` in `mixAndStage.ts`, unit tests |
| **`W1-06`** | `gate2Parity.test.ts` Parallel Stability & Fresh-WASM Guard | `["W1-01"]` | Fresh temp WASM in `beforeAll`, `GOMAXPROCS=1`, `try/finally` dispose, parallel-safe perf gates |
| **`W1-07`** | Wave 1 Purity, Ontology, Consecutive Parallel Vitest & Scope Gate | `["W1-02", "W1-03", "W1-04", "W1-05", "W1-06"]` | Full verification of AC-1..AC-5, `<= 500` LOC, 15 interfaces, `bizwf ontology check`, zero scope drift |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Pure Domain Purity & Raw-Text Scanning:** `domainPurity.test.ts` scans raw source text (including comments!) of every `web/src/editor/domain/*.ts` file for `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, and `class Rational`, plus `<= 500` LOC. Never mention those tokens even in comments inside `web/src/editor/domain/*.ts`.
2. **Frozen `ports.ts` & `editorSession.ts` LOC Ratchet:** Never edit `web/src/editor/domain/ports.ts` (`15` `export interface` blocks asserted by `valueObjects.test.ts`). Keep `editorSession.ts` at strictly `491/500` LOC (same-line edit on line 144 only).
3. **Zero Wave-2 or Go-Core Drift:** Do not edit `web/index.html`, `web/src/main.ts`, `web/src/styles/**`, `web/src/editor/adapters/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, or any protected path.
4. **Oracle Static Contract on Beat-Click (`check:beat-click-playhead-contract`):** Neither `overlayProjector.ts` nor `playheadProjector.ts` may add `progressInEvent` to `activeHit.anchorX`. At least one test under `web/src/editor/**/*.test.ts` must exercise `progressInEvent` (`0.05` and `0.85`) and assert exact `anchorX` snapping.
5. **Complexity Ceilings (`coding-ontology/v1`):** Keep every function `<= 50` LOC, nesting `<= 3`, and cognitive complexity `<= 15` using flat early-return guard clauses.

---

## 3. Detailed Task Specifications

### `W1-01` — 8-Voice Contracts & Pure Studio Mood Value Object
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/score.ts` *(modify — add `"ssaattbb-choir"` to `EnsemblePreset`)*
  - `web/src/contracts/interop.ts` *(modify — add `DivisiFocusToken` and `RehearsalFocus`)*
  - `web/src/contracts/index.ts` *(modify — re-export `DivisiFocusToken` and `RehearsalFocus`)*
  - `web/src/editor/domain/studioMood.ts` *(new — pure `StudioMood`, `StudioMoodSelection` VO, `isStudioMood`, `resolveStudioMood`)*
  - `web/src/editor/domain/__tests__/studioMood.test.ts` *(new — unit tests covering AC-4 and M4.4/M4.5)*
- **Implementation Requirements:**
  - Add `"ssaattbb-choir"` to `EnsemblePreset` in `web/src/contracts/score.ts`.
  - Add `DivisiFocusToken` (`"s1" | "s2" | "a1" | "a2" | "t1" | "t2" | "b1" | "b2"`) and `RehearsalFocus` (`"s" | "a" | "t" | "b" | "pno" | "all" | DivisiFocusToken | PartRole | \`part:${string}\``) in `web/src/contracts/interop.ts`, update `RehearsalLinkParams.focus: RehearsalFocus`, and re-export both types from `web/src/contracts/index.ts`.
  - Author `web/src/editor/domain/studioMood.ts` (~75 LOC, zero forbidden tokens in code or comments) exporting `StudioMood`, `StudioMoodSource`, `DEFAULT_STUDIO_MOOD = "indigo"`, `STUDIO_MOOD_STORAGE_KEY = "jiwa:studio-mood"`, `STUDIO_MOODS`, `isStudioMood`, `resolveStudioMood`, and immutable `StudioMoodSelection` value object (`resolve`, `fromSearch`, `withMood`, `toThemeAttribute`, `isDefault`, `equals`).
  - Author `web/src/editor/domain/__tests__/studioMood.test.ts` verifying the full AC-4 precedence matrix (`?theme=pop` over `"lilac"`, invalid query falling back to valid storage, missing/invalid values falling back to `"indigo"`, case-insensitive normalization, `StudioMoodSelection.fromSearch` parsing, and immutability of `withMood`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/studioMood.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **`done_when`:** Typecheck passes, `studioMood.test.ts`, `domainPurity.test.ts`, and `valueObjects.test.ts` pass, `web_contracts` retains zero external imports, and `ports.ts` stays untouched.

---

### `W1-02` — Collision-Free Divisi Links, 8-Voice Stage Geometry & Copy Fix
- **`deps`:** `["W1-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/rehearsalState.ts` *(modify — add `DIVISI_ARC_DEFAULTS`, duplicate-role fan-out, collision-free `fromRehearsalLinkParams` and `toRehearsalLinkParams`)*
  - `web/src/editor/domain/editorSession.ts` *(modify — same-line copy change on line 144: `"Fork to Arrange"` -> `"Edit copy"`)*
  - `web/src/editor/domain/__tests__/rehearsalState.test.ts` *(new — Fixtures 1A/1B/1C and mutants M1.1, M1.2, M1.3, M1.5)*
  - `web/src/editor/domain/__tests__/editorSession.test.ts` *(modify — assert `"Edit copy"` announcement on hash-locked `TogglePosture`)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/rehearsalState.ts`:
    - Keep `CHORAL_ARC_DEFAULTS` unchanged so 4-part SATB tests remain identical.
    - Export `DIVISI_ARC_DEFAULTS` for `s1..b2` (`s1: {0.14, 0.18}`, `s2: {0.32, 0.22}`, `a1: {0.68, 0.22}`, `a2: {0.86, 0.18}`, `t1: {0.20, 0.62}`, `t2: {0.38, 0.68}`, `b1: {0.62, 0.68}`, `b2: {0.80, 0.62}`).
    - Update `RehearsalState.createDefault` so unique-role parts use `CHORAL_ARC_DEFAULTS`, unique divisi short names on duplicate-role parts use `DIVISI_ARC_DEFAULTS`, and arbitrary duplicate roles fan out horizontally within `[0.08, 0.92]` with guaranteed non-zero spacing (`span = Math.min(0.84, (count - 1) * 0.18)`).
    - Update `RehearsalState.fromRehearsalLinkParams` with strict precedence: (1) empty / `"all"` -> Full Mix, (2) `part:<id>` -> exact `partId` match or Full Mix with **zero fallback**, (3) exact case-insensitive `part.shortName` match, (4) `FOCUS_ALIAS_TO_ROLE` role alias match.
    - Update `RehearsalState.toRehearsalLinkParams`: unique role -> `ROLE_TO_FOCUS[role]`; duplicate role -> unique lowercase `shortName` in `{"s1".."b2"}`, else `` `part:${part.partId}` `` when `/^p_[1-9]\d*$/` matches, else `ROLE_TO_FOCUS[role]`.
  - In `web/src/editor/domain/editorSession.ts` line 144, replace `"Read-only rehearsal link — click Fork to Arrange to edit."` with `"Read-only rehearsal link — click Edit copy to edit."` keeping file length strictly at `491` lines.
  - Author `web/src/editor/domain/__tests__/rehearsalState.test.ts` testing Fixtures 1A, 1B, and 1C from `03c-test-fixtures.md`: unique-role alias encode, lowercase `s2`/`t2`/`b2` encode, duplicate `shortName` `"part:p_2"` fallback encode, `part:p_6` decode, case-insensitive `S2`/`t2`/`B2` decode without `S1`/`T1`/`B1` collision, non-existent `part:p_999` returning `null` (no fallback), `|x1 - x2| >= 0.16` across all 4 divisi pairs, unchanged 4-part `CHORAL_ARC_DEFAULTS`, and arbitrary duplicate-role non-overlapping fan-out.
  - Update `web/src/editor/domain/__tests__/editorSession.test.ts` to assert that `TogglePosture` while `readOnlyHashLock === true` emits an `AnnouncePolite` message containing `"Edit copy"` and not `"Fork to Arrange"`.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/editor/domain/__tests__/rehearsalState.test.ts src/editor/domain/__tests__/editorSession.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/domainPurity.test.ts && \
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -eq 491
  ```
- **`done_when`:** All four unit suites pass, `editorSession.ts` is strictly `491` lines, and all AC-1 link/stage mutants (M1.1, M1.2, M1.3, M1.5) are killed.

---

### `W1-03` — Rehearse `1..9` & `Shift+1..9` Keyboard Shortcuts
- **`deps`:** `["W1-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/keyIntentPolicy.ts` *(modify — expand `resolveRehearse` to `1..9` & `Shift+1..9`)*
  - `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts` *(modify — add full AC-2 and M2.1..M2.4 coverage)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/keyIntentPolicy.ts`, add `SHIFT_REHEARSE_DIGIT_SYMBOLS` (`!`, `@`, `"`, `#`, `£`, `$`, `%`, `^`, `&`, `*`, `(` -> `1..9`) and flat helper `resolveRehearseDigit(ev: KeyEventDTO): number | null` checking `/^Digit([1-9])$/` on `ev.code`, then `/^[1-9]$/` on `ev.key`, then shifted symbols when `ev.shiftKey`.
  - In `resolveRehearse`, keep `0` (`ev.key === "0"` or `ev.code === "Digit0" && !ev.shiftKey`) -> `{ type: "SetFullMix" }`, and map digits `1..9` to `SetHardSoloByIndex` (`shiftKey`) or `SetSpotlightByIndex` (`index: digit - 1`).
  - Preserve all Arrange bindings (`1..7` durations, `Shift+Digit2..8` chord intervals, `Alt+*` rejection, non-Canvas focus isolation).
  - Add unit tests in `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts` covering every row of the AC-2 table in `03c-test-fixtures.md` (`Digit0`, `Digit1`, `Digit6`, `Digit8`, `Digit9`, shifted `Digit1`/`!`, `Digit6`/`^`, `Digit8`/`*`, `Digit9`/`(`, empty-`code` fallback for `"7"` and `"&"`, and Arrange mode non-leakage).
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/editor/domain/__tests__/keyIntentPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** All `keyIntentPolicy.test.ts` and `domainPurity.test.ts` tests pass and mutants M2.1–M2.4 are killed.

---

### `W1-04` — Beat-Clicking Playhead Projector & Overlay Integration
- **`deps`:** `["W1-02"]`
- **`blast_radius`:**
  - `web/src/editor/domain/playheadProjector.ts` *(new — pure beat-clicking `PlayheadInterpolationStrategy`, `PlayheadGeometry`, `RectOverlay`, `resolvePreferredPlayheadStaffId`)*
  - `web/src/editor/domain/overlayProjector.ts` *(modify — remove inline `PlayheadInterpolationStrategy`, re-export from `./playheadProjector`, pass `resolvePreferredPlayheadStaffId(snapshot)` in `OverlayProjector.project`)*
  - `web/src/editor/domain/__tests__/playheadProjector.test.ts` *(new — Fixture 3A and mutants M3.1..M3.5)*
  - `web/src/editor/domain/__tests__/overlayProjector.test.ts` *(modify — update the two legacy linear-interpolation assertions to beat-clicking anchor snap + repeat-pass `onsetKey` assertions)*
- **Implementation Requirements:**
  - Create `web/src/editor/domain/playheadProjector.ts` (~125 LOC, zero browser/DOM tokens in code or comments):
    - Export `RectOverlay`, `PlayheadGeometry` (with optional `measureId`, `barGlow`, `onsetKey`, `beatIndex`), `resolvePreferredPlayheadStaffId(snapshot)`, and `PlayheadInterpolationStrategy.project(frame, rendered, plan, isPaused = false, preferredStaffId?)`.
    - Resolve active event hit in order: `preferredStaffId ? frame.activeEventIdsByStaff[preferredStaffId] : undefined`, then `frame.activeEventId`, then `Object.values(frame.activeEventIdsByStaff)[0]`, selecting the first ID found in `rendered.events`.
    - When `activeHit` exists, snap `x` strictly to `activeHit.anchorX` (zero `progressInEvent` addition).
    - Resolve active repeat-pass `measureSpan` from `plan?.measureSpans` covering `frame.timeSec` (falling back to matching `plan?.playheadSpans` when `measureSpans` is empty) to build repeat-pass-distinct `onsetKey` (`${measureId}@${passKey}:${eventId}` or `${measureId}@${passKey}:beat:${beatIndex}`).
    - Compute integer `beatsInBar = measureSpan && measureSpan.beatDurationSec > 0 ? Math.max(1, Math.round(measureSpan.durationSec / measureSpan.beatDurationSec)) : 4` and `beatIndex = Math.min(beatsInBar - 1, Math.max(0, Math.floor(clamp01(frame.progressInMeasure) * beatsInBar)))`.
    - In measure fallback (no `activeHit`), quantize `x = measureHit.contentStartX + ((measureHit.contentEndX - measureHit.contentStartX) * beatIndex) / beatsInBar`.
    - Always emit `measureId: frame.activeMeasureId` and `barGlow: { x: measureHit.bbox.x, y: y1, width: measureHit.bbox.width, height: y2 - y1 }`.
  - Update `web/src/editor/domain/overlayProjector.ts` to import and re-export `PlayheadGeometry`, `PlayheadInterpolationStrategy`, `RectOverlay`, and `resolvePreferredPlayheadStaffId` from `./playheadProjector`, and pass `resolvePreferredPlayheadStaffId(snapshot)` in `OverlayProjector.project`. Confirm zero occurrences of `activeHit.anchorX + ... progressInEvent` in either file.
  - Create `web/src/editor/domain/__tests__/playheadProjector.test.ts` testing: identical `x` at `progressInEvent = 0.05` and `0.85` (M3.1), `preferredStaffId` spotlight selection (M3.2), missing `preferredStaffId` fallback to `activeEventId`, discrete beat-step measure fallback at `progressInMeasure = 0.12`, `0.21`, and `0.26` (M3.3), 3/4 meter (`durationSec = 1.5`, `beatDurationSec = 0.5`) vs missing-span 4-beat default (M3.5), `barGlow` geometry, repeat-pass distinct `onsetKey` (M3.4), and `resolvePreferredPlayheadStaffId` across Arrange / Rehearse Full / Spotlight / Hard Solo / Missing-One.
  - Update `web/src/editor/domain/__tests__/overlayProjector.test.ts` so its two playhead tests verify exact `anchorX` snapping (`110`), `barGlow`, and repeat-pass `onsetKey` inequality (`pass1.onsetKey !== pass2.onsetKey`) instead of legacy linear interpolation (`230` / `155`).
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/editor/domain/__tests__/playheadProjector.test.ts src/editor/domain/__tests__/overlayProjector.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts && \
  ! grep -nE 'activeHit\.anchorX\s*\+.*progressInEvent' web/src/editor/domain/overlayProjector.ts web/src/editor/domain/playheadProjector.ts
  ```
- **`done_when`:** All unit suites pass, zero linear-interpolation code remains in `overlayProjector.ts` or `playheadProjector.ts`, and mutants M3.1–M3.5 are killed.

---

### `W1-05` — 8-Voice Paired Vocal Role Resolution
- **`deps`:** `["W1-01"]`
- **`blast_radius`:**
  - `web/src/playback/core/mixAndStage.ts` *(modify — divisi ID inference & 8-voice paired `S,S,A,A,T,T,B,B` assignment)*
  - `web/src/playback/core/__tests__/valueObjects.test.ts` *(modify — add 8-voice `PartProfileResolver` unit tests killing M1.4)*
- **Implementation Requirements:**
  - In `web/src/playback/core/mixAndStage.ts`:
    - Update `PartProfileResolver.inferRoleFromId` vocal regexes to recognize `s1`/`s2`, `a1`/`a2`, `t1`/`t2`, and `b1`/`b2` (`/^p?_?s[12]?\b/`, `/^p?_?a[12]?\b/`, `/^p?_?t[12]?\b/`, `/^p?_?b[12]?\b/`).
    - Update `PartProfileResolver.assignRoles` so when `vocalEntries.length === 8`, unnamed vocal parts (`p_1..p_8`) assign `satbOrder[Math.floor(vocalIdx / 2) % satbOrder.length]!` (`["soprano","soprano","alto","alto","tenor","tenor","bass","bass"]`) instead of `vocalIdx % 4`, while keeping 1-part (`melody`) and 4-part (`S,A,T,B`) mapping unchanged.
  - In `web/src/playback/core/__tests__/valueObjects.test.ts`, add tests proving:
    - 8 canonical numeric vocal parts (`p_1..p_8`) resolve to `["soprano","soprano","alto","alto","tenor","tenor","bass","bass"]` (kills M1.4).
    - Divisi-named IDs (`p_s1`, `p_s2`, `p_a1`, `p_a2`, `p_t1`, `p_t2`, `p_b1`, `p_b2`) resolve to the same paired roles.
    - 4-part (`p_1..p_4`) still resolves to `S,A,T,B` and 1-part (`p_1`) still resolves to `melody`.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/playback/core/__tests__/valueObjects.test.ts src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`:** `valueObjects.test.ts` and `purity.test.ts` pass, `mixAndStage.ts` stays `<= 500` LOC with zero forbidden imports, and mutant M1.4 is killed.

---

### `W1-06` — `gate2Parity.test.ts` Parallel Stability & Fresh-WASM Guard
- **`deps`:** `["W1-01"]`
- **`blast_radius`:**
  - `web/src/core-client/__tests__/gate2Parity.test.ts` *(modify — fresh temp WASM build, `GOMAXPROCS=1`, `maxBuffer`, boot deadline, `try/finally` disposal, explicit timeouts, parallel-safe perf budgets)*
- **Implementation Requirements:**
  - In `beforeAll` (timeout `120_000ms`), compile both `cliBin` (`./cmd/jiwa-cli`) and temporary `wasmBin` (`GOOS=js GOARCH=wasm go build -ldflags=-s -w -o <tmpDir>/jiwa-core.wasm ./cmd/jiwa-wasm`, `GOMAXPROCS: "2"`), and pre-read `wasmBytes = readFileSync(wasmBin)` once into memory (kills M5.3).
  - Pass `wasmBytes` into Test 1's `gzipSync` payload budget check and into `bootRealWasmClient(wasmBytes)`.
  - Pass `env: { ...process.env, GOMAXPROCS: "1" }` and `maxBuffer: CLI_MAX_BUFFER` to every `execFileSync` call in `runReplayViaCli`, `runMxlImportViaCli`, and `runEncodeLinkViaCli`.
  - Enforce a `5_000ms` boot deadline inside `bootRealWasmClient(wasmBytes)` so an unresponsive WASM module fails fast instead of hanging.
  - Wrap every test body in Tests 2–6 in `try { ... } finally { client.dispose(); await exitPromise; }` (kills M5.2).
  - Set explicit Vitest test timeouts: `30_000` on Tests 2, 4, and 5; `60_000` on Tests 3 and 6 (kills M5.1).
  - In Test 2: measure cold boot as the minimum of up to 3 isolated cold instantiations (`< 300ms`, cleanly disposing each attempt), use a unified `15ms` p95 ceiling (`const p95BudgetMs = 15`), and run a 200-cycle warm-up before measuring the 1,000-cycle steady-state heap delta (`< 15 MB`).
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/core-client/__tests__/gate2Parity.test.ts
  ```
- **`done_when`:** `gate2Parity.test.ts` passes cleanly with zero stale-WASM reliance, zero leaked timeouts, and mutants M5.1–M5.3 killed.

---

### `W1-07` — Wave 1 Purity, Ontology, Consecutive Parallel Vitest & Scope Certification Gate
- **`deps`:** `["W1-02", "W1-03", "W1-04", "W1-05", "W1-06"]`
- **`blast_radius`:** Verification-only (zero file edits; certifies AC-1..AC-5 before Wave 1 PR handoff).
- **Implementation Requirements:**
  - Verify TypeScript compilation (`npm --prefix web run typecheck`).
  - Run two consecutive full parallel Vitest suites (`npm --prefix web run test -- --run && npm --prefix web run test -- --run`) proving zero parallel flakiness across `gate2Parity.test.ts` and all unit suites.
  - Verify `editorSession.ts` stays strictly at `491` lines and `ports.ts` stays completely untouched (`15` interfaces).
  - Run `bizwf ontology check --json` (`status: "ok"`, `0` diagnostics) and `go test -race -count=1 ./pkg/core/...`.
  - Verify zero diffs in Wave-2, Go-core, or protected paths (`ports.ts`, `web/index.html`, `web/src/main.ts`, `web/src/styles`, `web/src/editor/adapters`, `web/e2e`, `pkg/core`, `cmd`, `docs/ontology.cue`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- --run && \
  npm --prefix web run test -- --run && \
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -eq 491 && \
  bizwf ontology check --json && \
  go test -race -count=1 ./pkg/core/... && \
  test -z "$(git diff --name-only -- web/src/editor/domain/ports.ts web/index.html web/src/main.ts web/src/styles web/src/editor/adapters web/e2e pkg/core cmd docs/ontology.cue scripts/goal-rehearsal-ux-oracle.sh scripts/goal-verify.sh testdata/corpus .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All commands in the oracle exit `0`, two consecutive parallel Vitest runs pass with zero flakes, `bizwf ontology check --json` reports `0` diagnostics, and zero out-of-scope or protected files are modified.

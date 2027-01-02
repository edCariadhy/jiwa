# 05b. Implementation Task DAG — `web-playback-midpiece-timbre` (`web-contracts-engraver-and-midpiece-playback`)

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `web-playback-midpiece-timbre` (Wave 2B — requires Wave 1 `wasm-contracts-and-delta-cache` merged on `main` so `TimedEvent.timbrePresetId` exists in `web/src/contracts/playback.ts`; parallel with Wave 2A `engraver-mei-directions`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/playback/core/planValidation.ts`, `web/src/playback/core/validatedPlan.ts`, `web/src/playback/core/policies.ts`, `web/src/playback/core/hotSwap.ts`, `web/src/playback/core/stemExporter.ts`, `web/src/playback/timbre.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/editor/**` (`ports.ts` locked at `15` interfaces), `web/src/playback/core/timbrePresets.ts`, `web/src/playback/adapters/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs |
| :--- | :--- | :--- | :--- |
| **`WPT-01`** | `TimedEvent.timbrePresetId` Validation & Non-Mutating `ValidatedPlaybackPlan` Event Timbre Lookup | `[]` | `AC-8`, `AC-9` |
| **`WPT-02`** | Propagate Per-Event Timbre Resolution Across `LookaheadWindowPolicy`, `HotSwapReconciler` & `StemExporter` | `["WPT-01"]` | `AC-10` |
| **`WPT-03`** | Add Mid-Piece Timbre Unit & Mutant-Killing Tests in `web/src/playback/timbre.test.ts` | `["WPT-02"]` | `AC-8`, `AC-9`, `AC-10` |
| **`WPT-04`** | Purity, Typecheck, Ontology, Locked-Port, Build-Budget & Frozen Goal Oracle Certification | `["WPT-03"]` | `AC-11`, `AC-12` |

> **Wave 1 Pre-Flight Guard:** Before starting `WPT-01`, confirm `timbrePresetId` is declared on `TimedEvent` in `web/src/contracts/playback.ts` (merged from Wave 1 `wasm-contracts-and-delta-cache`). Never edit `web/src/contracts/**` from this domain; if absent, run `bizwf block --epic web-contracts-engraver-and-midpiece-playback --artifact software --domain web-playback-midpiece-timbre --reason "Waiting on Wave 1 wasm-contracts-and-delta-cache merge for TimedEvent.timbrePresetId"`.

---

## 2. Detailed Task Specifications

### `WPT-01` — `TimedEvent.timbrePresetId` Validation & Non-Mutating `ValidatedPlaybackPlan` Event Timbre Lookup
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/core/planValidation.ts` *(modify — keep `<= 500` LOC)*
  - `web/src/playback/core/validatedPlan.ts` *(modify — keep `<= 500` LOC)*
- **Implementation Requirements:**
  - In `web/src/playback/core/planValidation.ts` inside `validateEvents`, add a flat guard validating optional `ev.timbrePresetId`: when `ev.timbrePresetId !== undefined`, require `typeof ev.timbrePresetId === "string" && ev.timbrePresetId.trim().length > 0`; otherwise throw `new PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`. Accept omitted fields, built-in IDs, and custom non-empty strings.
  - In `web/src/playback/core/validatedPlan.ts`:
    - Change `import type { TimbreProfileVO } from "./timbrePresets"` to value imports `import { BUILTIN_TIMBRE_PRESETS, TimbreProfileVO } from "./timbrePresets"`.
    - Export `export type EventTimbreLookup = Pick<TimedEvent, "partId" | "timbrePresetId">;`.
    - Add private instance-local `private readonly eventTimbreCache = new Map<string, TimbreProfileVO>();`.
    - Add `timbreProfileForEvent(ev: EventTimbreLookup): TimbreProfileVO | undefined`:
      1. Look up `partBase = this.timbresByPart.get(ev.partId)` and `overrideId = ev.timbrePresetId`.
      2. If `!overrideId || overrideId === partBase?.dto.presetId`, return `partBase` directly (preserving custom part shaping and reverting cleanly on `arco`).
      3. Check `this.eventTimbreCache.get(`${ev.partId}\0${overrideId}`)`; return cached `TimbreProfileVO` on hit.
      4. Guard built-in lookup via `Object.prototype.hasOwnProperty.call(BUILTIN_TIMBRE_PRESETS, overrideId)` to block prototype keys (`"constructor"`, `"toString"`, `"__proto__"`). Return `partBase` on miss without mutating the cache.
      5. Construct an immutable `TimbreProfileVO` via `TimbreProfileVO.fromDTO({ partId: ev.partId, presetId: spec.id, basePresetId: spec.id, ... })` from `BUILTIN_TIMBRE_PRESETS[overrideId]`, memoize in `eventTimbreCache`, and return it. Never mutate `timbresByPart` or `cachedPartTimbres`.
    - Add `timbreForEvent(ev: EventTimbreLookup): PartTimbrePlan | undefined` returning `this.timbreProfileForEvent(ev)?.toDTO()`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- src/playback/core/__tests__/purity.test.ts src/playback/timbre.test.ts
  ```
- **`done_when`:** `typecheck`, `purity.test.ts`, and existing `timbre.test.ts` pass; both modified files stay `<= 500` LOC with zero forbidden tokens and zero mutations to `timbresByPart`.

---

### `WPT-02` — Propagate Per-Event Timbre Resolution Across `LookaheadWindowPolicy`, `HotSwapReconciler` & `StemExporter`
- **`deps`:** `["WPT-01"]`
- **`blast_radius`:**
  - `web/src/playback/core/policies.ts` *(modify — keep `<= 500` LOC)*
  - `web/src/playback/core/hotSwap.ts` *(modify — keep `<= 500` LOC)*
  - `web/src/playback/core/stemExporter.ts` *(modify — keep `<= 455` LOC, `0` net LOC growth)*
- **Implementation Requirements:**
  - In `web/src/playback/core/policies.ts` (`LookaheadWindowPolicy.collectDueNotes`):
    - Replace `plan.timbreForPart(ev.partId)` and `computeTimbreSignature(timbre)` with `const timbreProfile = plan.timbreProfileForEvent(ev)`, `const timbre = timbreProfile?.toDTO()`, and `const timbreSignature = timbreProfile?.signature()`.
    - Remove the unused `computeTimbreSignature` import.
  - In `web/src/playback/core/hotSwap.ts` (`HotSwapReconciler.reconcile`):
    - Remove the hoisted `nextPlan.timbreForPart(voice.partId)` signature check outside `activeInNext.some(...)`.
    - Inside `activeInNext.some((ev) => ...)`, compute `const nextSig = nextPlan.timbreProfileForEvent(ev)?.signature()` and include `voice.timbreSignature === nextSig` in the match predicate.
    - Remove the unused `computeTimbreSignature` import.
  - In `web/src/playback/core/stemExporter.ts` (`StemRenderSpec`):
    - Import `TimedEvent` in the existing `../../contracts/playback` type import.
    - Update `collectRenderableNotes()` to call `this.resolveVoiceParams(ev, freqHz, durSec)`.
    - Update `resolveVoiceParams(ev: TimedEvent, freqHz: number, durSec: number)` to resolve `const vo = this.plan.timbreProfileForEvent(ev)` and use `ev.instrument` / `ev.partId` on the fallback path. Maintain net-zero line growth (`<= 455` LOC).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- src/playback/core/__tests__/purity.test.ts src/playback/core/__tests__/planAndHotSwap.test.ts src/playback/core/__tests__/stemExporter.test.ts src/playback/__tests__/gate3.hotswap.test.ts src/playback/timbre.test.ts
  ```
- **`done_when`:** All typechecks, purity gates, lookahead, hot-swap, and stem exporter tests pass with zero remaining per-event `timbreForPart` / `timbreProfileForPart` call sites in `policies.ts`, `hotSwap.ts`, or `stemExporter.ts`.

---

### `WPT-03` — Add Mid-Piece Timbre Unit & Mutant-Killing Tests in `web/src/playback/timbre.test.ts`
- **`deps`:** `["WPT-02"]`
- **`blast_radius`:**
  - `web/src/playback/timbre.test.ts` *(modify)*
- **Implementation Requirements:**
  - Add a dedicated `describe` block (e.g., `WPD-06: mid-piece per-event timbrePresetId validation, lookup, hot-swap, and stem export`) covering every fixture and mutant killer in `03c-test-fixtures.md` (`AC-8`, `AC-9`, `AC-10`):
    1. **`AC-8` (Boundary Validation):** Accept omitted `timbrePresetId`, `"bowed-strings"`, `"pizzicato-strings"`, and `"custom-chamber-harp"`. Reject `""`, `"   \t\n"`, `null`, `42`, `true`, `{}`, and `[]` with `PlaybackDomainError` (`code === "ErrInvalidPlaybackPlan"`).
    2. **`AC-9` (Non-Mutating `ValidatedPlaybackPlan` Lookup):**
       - Part base `bowed-strings` with custom shaping (`brightnessPct: 82`) + omitted `timbrePresetId` -> exact `partBase` (`===`) preserving `brightnessPct: 82`.
       - Part base `bowed-strings` with custom shaping + `timbrePresetId: "bowed-strings"` -> exact `partBase` (`===`) preserving `brightnessPct: 82`.
       - Part base `bowed-strings` + `timbrePresetId: "pizzicato-strings"` -> immutable `TimbreProfileVO` with `presetId: "pizzicato-strings"`; repeated lookup returns identical cached reference (`===`); `timbreForEvent(ev)` deep-equals `timbreProfileForEvent(ev)?.toDTO()`.
       - Reverse switch: part base `pizzicato-strings` + `timbrePresetId: "bowed-strings"` -> cached `TimbreProfileVO` with `presetId: "bowed-strings"`.
       - Legacy plan (omitted `partTimbres`) + `timbrePresetId: "pizzicato-strings"` -> cached `TimbreProfileVO` with `presetId: "pizzicato-strings"`.
       - Unknown custom ID (`"unknown-future-preset"`) and prototype keys (`"constructor"`, `"toString"`, `"__proto__"`) -> fall back deterministically to `partBase`.
       - Non-mutation proof: `plan.timbreForPart("p-vln1")` and `plan.partTimbreEntries()` remain identical before and after resolving overrides; two distinct parts overriding to `"pizzicato-strings"` keep distinct `dto.partId` values.
    3. **`AC-10` (Quartet Bar 2 Propagation Across Lookahead, Hot-Swap & Stem Export):**
       - **`LookaheadWindowPolicy`:** `ev-4` and `ev-5` (`timbrePresetId: "pizzicato-strings"`) emit `cmd.timbre?.presetId === "pizzicato-strings"` and matching plucked `ledgerEntries[*].timbreSignature`; `ev-6` (omitted `timbrePresetId`, `arco`) reverts to `cmd.timbre?.presetId === "bowed-strings"` and bowed signature.
       - **`HotSwapReconciler`:** Sustaining bowed voice on `ev-4` fades out (`fadeOutIds` includes voice) when `nextPlan` switches `ev-4` to `"pizzicato-strings"`; sustaining `pizzicato-strings` voice on `ev-5` remains in `keepIds` (zero fade-out) even when another simultaneous event on `p-vln1` switches to `"bowed-strings"` (kills hoisted `timbreForPart` mutant).
       - **`StemExporter` (`StemRenderSpec` + `renderStemWav`):** `StemRenderSpec.fromRequest(...).collectRenderableNotes()` resolves plucked ADSR/recipe (`attackMs: 3`, `sustainRatio: 0.08`) for `ev-4`/`ev-5` and bowed ADSR/recipe (`attackMs: 75`, `sustainRatio: 0.9`) for `ev-6`; `renderStemWav` produces distinct WAV bytes compared to an identical all-bowed plan; `spec.plan.timbreForPart("p-vln1")?.presetId` remains `"bowed-strings"` after export.
- **`oracle`:**
  ```bash
  npm --prefix web run test -- src/playback/timbre.test.ts
  ```
- **`done_when`:** All new `AC-8`, `AC-9`, and `AC-10` tests plus all pre-existing tests in `web/src/playback/timbre.test.ts` pass deterministically.

---

### `WPT-04` — Purity, Typecheck, Ontology, Locked-Port, Build-Budget & Frozen Goal Oracle Certification
- **`deps`:** `["WPT-03"]`
- **`blast_radius`:** *(verification-only; zero additional production file edits)*
- **Implementation Requirements:**
  - Verify TypeScript compilation (`npm --prefix web run typecheck`), full Vitest suite (`npm --prefix web run test` including `src/playback/core/__tests__/purity.test.ts`), and Vite production build (`npm --prefix web run build` keeping `web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` split chunks).
  - Verify `web/src/editor/domain/ports.ts` still has exactly `15` `export interface` blocks and zero files outside the six exclusive write paths (plus `docs/epics/web-contracts-engraver-and-midpiece-playback/domains/web-playback-midpiece-timbre/**`) were modified.
  - Verify `bizwf ontology check --repo . --json` returns `status: "ok"` (`0` diagnostics).
  - Run `./scripts/goal-expressive-directions-oracle.sh` and confirm `check:web-playback-midpiece-pizzicato` passes alongside all previously passing checks (zero regressions on Checks 1–6; `8/11` / `72.73%` once Wave 2A `engraver-mei-directions` also merges).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check --repo . --json && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  test "$(wc -l < web/src/playback/core/stemExporter.ts)" -le 455 && \
  test -z "$(git diff --name-only -- pkg/core cmd web/src/contracts web/src/core-client web/src/engraver web/src/editor web/src/playback/core/timbrePresets.ts web/src/playback/adapters web/e2e docs/ontology.cue scripts/goal-expressive-directions-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum web/package.json)" && \
  (./scripts/goal-expressive-directions-oracle.sh || true) | grep -E 'BIZWF_ORACLE_METRIC=|EXPRESSIVE_DIRECTIONS_SUMMARY:|FAIL check:web-playback-midpiece-pizzicato'
  ```
- **`done_when`:** `typecheck`, full Vitest suite (including `purity.test.ts`), Vite production build within budgets, `bizwf ontology check`, locked `15`-interface ISP gate, `stemExporter.ts <= 455` LOC, and `check:web-playback-midpiece-pizzicato` (zero `FAIL check:web-playback-midpiece-pizzicato` lines) all pass with zero out-of-scope or protected-path edits.

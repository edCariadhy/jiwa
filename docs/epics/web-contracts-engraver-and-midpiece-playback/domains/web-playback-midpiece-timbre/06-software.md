# 06. Software Implementation — `web-playback-midpiece-timbre`

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `web-playback-midpiece-timbre` (Wave 2B)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Wave 1 Precondition:** Verified `TimedEvent.timbrePresetId?: TimbrePresetID` on `origin/main` in `web/src/contracts/playback.ts` (PR #134).  
> **Rework Note (PR #137 review `6588608037`):** Rebuilt branch `epic/web-contracts-engraver-and-midpiece-playback/05-web-playback-midpiece-timbre-impl` on `origin/main` (`10c43a9`) inside an isolated worktree (`/home/edcariadhy/.herdr/worktrees/jiwa/web-playback-midpiece-timbre`) so `git diff --name-only origin/main...HEAD` contains **strictly** the 7 in-scope files (zero sibling `web/src/engraver/**` or cross-epic `docs/epics/sound-engine-ui-switcher-dropzone-and-e2e/**` contamination).

---

## 1. Summary of Changes (Strict 7-File Diff)

| Task | File | LOC | Summary |
| :--- | :--- | :---: | :--- |
| `WPT-01` | `web/src/playback/core/planValidation.ts` | `251` | Added flat guard in `validateEvents` validating optional `ev.timbrePresetId` (accepts omitted, built-in, and non-empty custom strings; rejects `""`, whitespace-only, `null`, and non-strings with `PlaybackDomainError("ErrInvalidPlaybackPlan")`). |
| `WPT-01` | `web/src/playback/core/validatedPlan.ts` | `310` | Exported `EventTimbreLookup`; added private instance-local `eventTimbreCache` keyed by `${ev.partId}\0${overrideId}`, `timbreProfileForEvent(ev)`, and `timbreForEvent(ev)` with `Object.prototype.hasOwnProperty.call` guard and strict non-mutation of `timbresByPart` / `cachedPartTimbres`. |
| `WPT-02` | `web/src/playback/core/policies.ts` | `294` | Updated `LookaheadWindowPolicy.collectDueNotes` to resolve `plan.timbreProfileForEvent(ev)` and emit `timbre` / `timbreSignature` from the VO; removed unused `computeTimbreSignature` import. |
| `WPT-02` | `web/src/playback/core/hotSwap.ts` | `228` | Moved `const nextSig = nextPlan.timbreProfileForEvent(ev)?.signature()` inside `activeInNext.some(...)` in `HotSwapReconciler.reconcile`; removed unused `computeTimbreSignature` import. |
| `WPT-02` | `web/src/playback/core/stemExporter.ts` | `455` | Imported `TimedEvent`; updated `StemRenderSpec.resolveVoiceParams(ev, freqHz, durSec)` and its single call site to resolve `this.plan.timbreProfileForEvent(ev)` with `0` net LOC growth (`455 -> 455`). |
| `WPT-03` | `web/src/playback/timbre.test.ts` | `1171` | Added `WPD-06` suite (`AC-8`, `AC-9`, `AC-10`) covering boundary validation, memoized non-mutating resolution, prototype-key safety, reverse `pizz -> bowed`, legacy omitted `partTimbres`, multi-part cache isolation, `LookaheadWindowPolicy` propagation, `HotSwapReconciler` per-event mutant killer, and `StemRenderSpec` / `renderStemWav` distinct WAV byte proof. |
| Docs | `docs/epics/web-contracts-engraver-and-midpiece-playback/domains/web-playback-midpiece-timbre/06-software.md` | — | This implementation and verification record. |

Zero edits exist outside those 7 paths relative to `origin/main` (`10c43a9`).

---

## 2. Verification Evidence (`WPT-04`, Clean Isolated Worktree)

| Gate | Command | Result |
| :--- | :--- | :--- |
| TypeScript | `npm --prefix web run typecheck` | PASS (`0` errors) |
| Full Web Suite | `npm --prefix web run test` | PASS (`72/72` files, `628/628` tests, including `purity.test.ts`, `timbre.test.ts` `21/21`, and `gate2Parity.test.ts` `6/6`) |
| Production Build Budget | `npm --prefix web run build` | PASS (`13` JS chunks; `index-DfFuKz9f.js` = `102.21 kB` raw / `28.23 kB` gz, well under `160 KB` / `60 KB` / `>= 4` chunks) |
| Ontology Check | `bizwf ontology check --repo . --json` | PASS (`status: "ok"`, `checked_files: 231`, `diagnostics: null`) |
| Locked ISP Gate | `grep -c '^export interface ' web/src/editor/domain/ports.ts` | PASS (`15`) |
| `stemExporter.ts` LOC | `wc -l < web/src/playback/core/stemExporter.ts` | PASS (`455 <= 455`) |
| Exact Scope Guard | `git diff --name-only origin/main...HEAD` | PASS (strictly the 7 in-scope files listed above) |
| Frozen Goal Oracle | `./scripts/goal-expressive-directions-oracle.sh` | `BIZWF_ORACLE_METRIC=63.64` (`checks=7/11`); `check:web-playback-midpiece-pizzicato` PASS; zero regressions on all 6 pre-existing checks (the 4 remaining checks are Wave 2A's unmerged `check:engraver-mei-directions-and-hitmap` plus the 3 future Epic 4/5 E2E checks) |

---

## 3. Non-Blocking Observations

- **No remaining per-event `timbreForPart` / `timbreProfileForPart` call sites:** Verified via `grep -n "timbreForPart\|timbreProfileForPart" web/src/playback/core/{policies,hotSwap,stemExporter}.ts` returning zero matches.
- **Gitignored runtime artifacts in clean worktree:** Copied `jiwa-core.wasm` and `wasm_exec.js` from main checkout strictly for running `wasmClient.test.ts`, `wasmMcpClient.test.ts`, and `gate2Parity.test.ts` (never tracked/committed).

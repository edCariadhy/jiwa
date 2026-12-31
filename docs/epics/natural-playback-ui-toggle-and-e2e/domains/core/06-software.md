# 06. Software Implementation — `core` (`natural-playback-ui-toggle-and-e2e`)

> **Epic:** `natural-playback-ui-toggle-and-e2e` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 4 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Status:** Complete & Ready for Review  
> **Task Plan:** [05b-tasks.md](./05b-tasks.md)

---

## 1. Summary of Changes

Implemented `NPU-01` through `NPU-04` strictly within the blast radius declared in `05b-tasks.md`, leaving `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `web/src/styles/**`, `web/public/audio/**`, `web/public/jiwa-core.wasm`, `scripts/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum` untouched.

| File | Action | Purpose |
| :--- | :--- | :--- |
| `web/src/playback/index.ts` | Modified | Added `QualityAwareStemExporterDeps`, `QualityAwareStemExporter` (`StemExportPort` strategy delegate), `createQualityAwareStemExporter`, `WebAudioPlaybackRuntime`, and `createWebAudioPlaybackRuntime` sharing a single `StudioSampleLoader` between live `WebAudioPlayer` and offline `NaturalStudioStemExporter` (via `createStudioLoaderOfflineResolver`), with zero cold-boot fetches and 100% backwards-compatible `createWebAudioPlayer`. |
| `web/src/playback/__tests__/naturalStudioPlayback.test.ts` | Modified | Added `NPU-01` unit tests covering dynamic `fast-offline` <-> `studio-samples` delegation on `QualityAwareStemExporter`, zero cold-boot fetches on `createWebAudioPlaybackRuntime`, `?audio=synth` (`forceSynth`) lock, pre-prefetch natural reverb tail rendering, and `createWebAudioPlayer` compatibility. |
| `web/src/editor/adapters/timbrePanelView.ts` | Modified | Added consumer-owned structural types (`EditorPlaybackQualityMode`, `EditorPlaybackQualityPort`, 3 methods `<= 4` ISP ceiling, zero `../../playback` import), optional quality callbacks on `TimbrePanelCallbacks`, subtle `<select data-testid="playback-quality-select">` using existing `.jiwa-timbre-field`/`.jiwa-timbre-select` classes (`Fast Offline` / `Studio Samples`), immediate DOM snap-back when locked (`forceSynth`), `syncQualityMode(...)`, and unconditional enabled state on read-only `#s=` links (`498 LOC <= 500 LOC`). |
| `web/src/editor/adapters/editorShell.ts` | Modified | Added optional `pbQuality?: EditorPlaybackQualityPort` to `EditorShellDeps` (intra-domain import from `./timbrePanelView`), passed quality callbacks to `TimbrePanelView`, synced initial mode, and subscribed to `onQualityModeChange` with deterministic cleanup in `this.unsubs`. |
| `web/src/main.ts` | Modified | Replaced `createPureStemExporter` + `createWebAudioPlayer` with `createWebAudioPlaybackRuntime({ forceSynth: config.forceSynth })` and wired `pbQuality: playback` and quality-aware `stemExporter` into `EditorShell`. |
| `web/src/editor/timbre.test.ts` | Modified | Added `NPU-02` unit tests verifying optional omission of `playback-quality-select`, option labels/values, change callbacks, locked snap-back, `syncQualityMode`, and enabled state under `readOnlyHashLock`. |
| `web/src/editor/__tests__/editorShell.test.ts` | Modified | Added `NPU-02` integration test verifying initial `pbQuality` sync, UI-to-port forwarding, external `onQualityModeChange` updates, and clean unsubscribe on `shell.dispose()`. |
| `web/e2e/natural-playback.spec.ts` | Created | Added 4 Playwright E2E tests (`NPU-03.1..NPU-03.4`) verifying choir (`Abide With Me (Demo)`) and orchestral (`string-quartet`, `clarinet-piano`) live mode switching, local HTTP 200 cache-busted (`?v=<64-hex>`) `studio-bank.json` / WAV / hall IR loading, `?audio=studio` boot, `?audio=synth` lock with zero studio fetches, read-only `#s=` rehearsal link usability, Chrome header detox (`<= 40px`, `<= 6` control groups, `transport === 1`) on desktop (`1280x800`) and mobile (`390x844`), and zero console/page/network errors. |

---

## 2. Verification & Oracle Evidence

| Check | Command | Result |
| :--- | :--- | :--- |
| **`NPU-01` & `NPU-02` Targeted Suites** | `wc -l timbrePanelView.ts` + `tsc --noEmit` + `bizwf ontology check` + `vitest run` (8 files) | `498 LOC <= 500`; `tsc` exit `0`; `ontology check passed (208 files checked)`; `8/8` test files, `88/88` tests passed |
| **`NPU-03` Playwright E2E** | `npm --prefix web run build && (cd web && npx playwright test e2e/natural-playback.spec.ts --reporter=list)` | `4/4` tests passed in `6.0s` (0 console/page/network errors) |
| **`NPU-04` Full Web Suite & Build** | `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` | `57/57` test files, `461/461` tests passed (including `gate2Parity.test.ts`); Vite built in `645ms` |
| **Ontology Gate** | `bizwf ontology check` | `OK ontology check passed (208 files checked)` |
| **Goal Oracle** | `./scripts/goal-natural-playback-oracle.sh` | `BIZWF_ORACLE_METRIC=100.0`, `NATURAL_PLAYBACK_SUMMARY: checks=6/6 threshold_ok=True` |
| **Protected / Out-of-Scope Diff** | `git diff --name-only main -- <protected paths>` (after restoring `web/public/jiwa-core.wasm`) | Empty (`0` unauthorized edits) |

---

## 3. Non-Blocking Craft Notes

- `web/src/editor/adapters/timbrePanelView.ts` is now `498 LOC` (under the `500 LOC` ceiling). If future epics add more controls to the timbre drawer, extract `TimbrePanelViewModel` or the custom-preset section into a sibling module under `web/src/editor/adapters/`.
- `web/src/editor/domain/ports.ts` remains untouched with zero edits, and `web_editor` has zero imports from `web/src/playback` (DIP satisfied via consumer-owned `EditorPlaybackQualityPort`).

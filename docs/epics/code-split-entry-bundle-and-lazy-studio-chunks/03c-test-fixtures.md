# 03c. Test Plan & Independent Fixtures — `code-split-entry-bundle-and-lazy-studio-chunks`

> **Epic:** `code-split-entry-bundle-and-lazy-studio-chunks` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 2 of 4)  
> **Stage:** 3B — QA Agent (Independent Black-Box Test Plan & Fixtures Author)  
> **Upstream Gate:** `02b-epic-prd.md` verified approved (`bizwf check` -> `column: "4_Arch_UX_QA"`, `ok: true`, `failures: 0`)  
> **Allowed Inputs Used:** `02b-epic-prd.md`, `01-destination-document.md`, `04a-trd-i-c4.md`, `AGENTS.md`, `web/package.json`, `scripts/goal-fast-boot-secular-demo-oracle.sh`  
> **Black-Box Isolation:** Zero implementation files under `src/*` or `internal/adapters/*` were read or written. All fixtures derive strictly from the approved PRD contract.

---

## 1. Acceptance Criteria Traceability Matrix

| AC | User Story | Scenario / Suite | Key Oracle Surface |
| :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | Build Budget & 10-Chunk DAG | `npm --prefix web run build` + `web/dist/assets/*.js` inspection |
| **AC-2** | US-1, US-5 | `T8` — Mobile `#s=` Zero-Lazy-Load | Build import graph + `lazyStudioPanels.test.ts` (`T8`) |
| **AC-3** | US-1, US-4 | Static Import Purity Audit | `main.ts` & `editorShell.ts` import scan |
| **AC-4** | US-2 | Lean `liveRuntime.ts` & Barrel Compat | `liveRuntime.ts` + `playback/index.ts` unit & import checks |
| **AC-5** | US-3 | `T6` — `LazyAgentBridgeAdapter` Lifecycle | `lazyStudioPanels.test.ts` (`T6`) |
| **AC-6** | US-4 | `T1`, `T2`, `T3` — Single-Flight, Dispose, Error | `lazyStudioPanels.test.ts` (`T1`–`T3`) |
| **AC-7** | US-4 | `T4a`, `T4b` — Independent Timbre & `ac27` Docking | `lazyStudioPanels.test.ts` (`T4a`, `T4b`) |
| **AC-8** | US-4, US-5 | `T5` — Comment Anchors & Deferred Focus | `lazyStudioPanels.test.ts` (`T5`) |
| **AC-9** | US-2, US-5 | `T7` — Dual Sync/Async `StemExportPort` | `lazyStudioPanels.test.ts` (`T7`) |
| **AC-10** | US-3, US-6 | ISP Invariant, Frozen Contracts & Gate #2 | `git diff`, `ports.ts` count, `gate2Parity.test.ts` |
| **AC-11** | US-6 | Deterministic Suite & Zero Regressions | `npm --prefix web run typecheck && npm --prefix web run test` |
| **AC-12** | US-6 | Goal Oracle (`4/7`) & Charter Guardrails | `./scripts/goal-fast-boot-secular-demo-oracle.sh` + `git status` |

---

## 2. Shared Deterministic Test Harness Specification (`T1`–`T8`)

For `SEiT` implementing `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, use **controllable deferred promises** rather than real timers or fixed microtask counts:

```ts
export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

export function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
```

### Canonical Fixture Payloads

| Fixture ID | Description | Deterministic Payload |
| :--- | :--- | :--- |
| **`FX-HASH-MOBILE`** | Mobile choir rehearsal deep link | `window.location.hash = "#s=<valid-compressed-ode-to-joy-or-minimal-satb-score>"`, posture `"rehearse"`, viewport `390x844` |
| **`FX-BUILD-BUDGET`** | Production Vite bundle thresholds | `MAX_ENTRY_JS_RAW_BYTES = 163840` (160 KB), `MAX_ENTRY_JS_GZ_BYTES = 61440` (60 KB), `MIN_JS_CHUNKS = 4`, `TARGET_JS_CHUNKS = 10` |
| **`FX-CHUNKS-COLD`** | Allowed cold-boot static imports from `index-*.js` | `["contracts", "editor-domain", "engraver", "playback"]` |
| **`FX-CHUNKS-LAZY`** | Forbidden in cold-boot static closure | `["arrange", "agent", "timbre", "share-stem", "modals"]` |
| **`FX-LEGACY-DEMO`** | Forbidden statically inlined demo signature | Both substrings `"Abide With Me"` AND `"W. H. Monk"` absent from `index-*.js` |
| **`FX-AGENT-UNLOADED`** | Pre-load `AgentBridgePort` error contract | Typed `AgentErrorVO` with code `"ErrBridgeNotReady"` (before load) or `"ErrBridgeLoadFailed"` (after load rejection); zero thrown exceptions |
| **`FX-MAIN-CHILDREN`** | Canonical `.jiwa-main` child element order in Arrange | `["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]` |
| **`FX-CHARTER-ALLOWED`** | Allowed changed path globs | `web/src/**`, `web/e2e/**`, `web/public/demos/**`, `web/public/sw.js`, `web/vite.config.ts`, `web/index.html`, `docs/epics/**` |
| **`FX-CHARTER-PROTECTED`** | Must have zero diffs | `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` |

---

## 3. Acceptance Criteria Test Fixtures & Mutant Kill Matrix (`AC-1` – `AC-12`)

### AC-1 — Entry Bundle Budget & Acyclic Chunk Topology (`US-1`)

- **Input Payload:** Clean production build of `web/` with `vite.config.ts` `manualChunks(id)` isolating `contracts`, `editor-domain`, `engraver`, and `playback` (excluding offline stem exporters), with `base: "./"`, default `assetsDir: "assets"`, and `modulePreload: true`.
- **Expected Output Fixture:**
  - Exit code `0` with `0` Rollup circular-chunk warnings on stderr/stdout.
  - `web/dist/assets/` contains `>= 4` JS chunks (targeting exact `10`: `index-*.js`, `contracts-*.js`, `engraver-*.js`, `playback-*.js`, `editor-domain-*.js`, `arrange-*.js`, `agent-*.js`, `share-stem-*.js`, `modals-*.js`, `timbre-*.js`).
  - `index-*.js` raw size `<= 163,840 B` (target `~88–94 KB`).
  - `index-*.js` gzip-9 size `<= 61,440 B` (target `~24–27 KB`).
  - `index-*.js` does **not** contain both `"Abide With Me"` and `"W. H. Monk"`.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M1.1 (`manualChunks` omitted or returns `undefined`):** `index-*.js` inflates to ~400–514 KB raw -> fails raw & gzip budget.
  2. **Mutant M1.2 (`manualChunks` returns `"index"`):** Collides with or renames entry chunk -> breaks oracle `f.startswith("index-")` or inflates entry chunk.
  3. **Mutant M1.3 (`contracts` not isolated as leaf chunk):** Rollup creates a cycle between `engraver` and `editor-domain`/`index` -> caught by stderr circular-chunk warning check.
  4. **Mutant M1.4 (`stemExporter` / `naturalStemRenderer` matched by `/src/playback/` rule before stem rule):** Stem renderers fold into `playback-*.js` instead of `share-stem-*.js` -> detected by checking `share-stem-*.js` exists and `playback-*.js` has no static stem renderer exports.
  5. **Mutant M1.5 (Legacy demo statically imported):** Caught by `FX-LEGACY-DEMO` substring check.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run build 2>&1 | tee /tmp/jiwa-build.log && \
  ! grep -qi "circular" /tmp/jiwa-build.log && \
  python3 -c '
  import gzip, os, sys
  d = "web/dist/assets"
  js = sorted(f for f in os.listdir(d) if f.endswith(".js"))
  print("JS_CHUNKS", len(js), js)
  assert len(js) >= 4, f"expected >= 4 chunks, got {len(js)}"
  idx = [f for f in js if f.startswith("index-")]
  assert idx, f"missing index-*.js in {js}"
  raw = open(os.path.join(d, idx[0]), "rb").read()
  gz = len(gzip.compress(raw, compresslevel=9))
  print(f"ENTRY {idx[0]} raw={len(raw)} gz={gz}")
  assert len(raw) <= 163840, f"raw {len(raw)} > 163840"
  assert gz <= 61440, f"gz {gz} > 61440"
  txt = raw.decode("utf-8", errors="ignore")
  assert not ("Abide With Me" in txt and "W. H. Monk" in txt), "legacy demo inlined"
  '
  ```

---

### AC-2 — Mobile `#s=` Rehearsal Zero-Lazy-Load Invariant (`US-1`, `US-5`)

- **Input Payload:**
  1. Static import graph extracted from `web/dist/assets/index-*.js` and its transitive static ES `import` closure.
  2. Runtime `EditorShell` mounted with `FX-HASH-MOBILE` and spy loaders for all 7 lazy slots (`arrange`, `agentModal`, `timbrePanel`, `shareSheet`, `commandPalette`, `shortcutModal`, `emptyPreset`), followed by: Alto spotlight toggle, Play, PlayheadTick (x5), and Stop.
- **Expected Output Fixture:**
  - Static closure of `index-*.js` references **only** `FX-CHUNKS-COLD` (`contracts`, `editor-domain`, `engraver`, `playback`); **0** static references to `FX-CHUNKS-LAZY` (`arrange`, `agent`, `timbre`, `share-stem`, `modals`).
  - Runtime spy call counts across all 7 lazy slots after mount + spotlight + play + 5 playhead ticks + stop: `{ arrange: 0, agentModal: 0, timbrePanel: 0, shareSheet: 0, commandPalette: 0, shortcutModal: 0, emptyPreset: 0 }`.
  - `shell.whenPanelsSettled()` resolves immediately with `0` pending promises.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M2.1 (Unconditional `await import("./onCanvasTokenView")` left inside `mount()`):** `arrange` loader spy count becomes `>= 1` -> killed by `T8`.
  2. **Mutant M2.2 (Barrel retention leaks `agent-*.js` into `index-*.js` static imports):** Static import graph scan finds `agent-` in `index-*.js` -> killed by build closure check.
  3. **Mutant M2.3 (`PlayheadTick` triggers any lazy slot check):** Spy count rises during 5 simulated ticks -> killed by post-tick assertion.
- **SEiT Verification Oracle Command:**
  ```bash
  python3 -c '
  import os, re
  d = "web/dist/assets"
  js = [f for f in os.listdir(d) if f.endswith(".js")]
  entry = [f for f in js if f.startswith("index-")][0]
  visited, stack = set(), [entry]
  while stack:
      cur = stack.pop()
      if cur in visited: continue
      visited.add(cur)
      src = open(os.path.join(d, cur), encoding="utf-8", errors="ignore").read()
      for m in re.findall(r"""from\s*["'\'']\.\/([^"'\'']+\.js)["'\'']|import\s*["'\'']\.\/([^"'\'']+\.js)["'\'']""", src):
          dep = m[0] or m[1]
          if dep in js and dep not in visited:
              stack.append(dep)
  print("COLD_CLOSURE", sorted(visited))
  for bad in ("arrange-", "agent-", "timbre-", "share-stem-", "modals-"):
      hits = [f for f in visited if f.startswith(bad)]
      assert not hits, f"forbidden lazy chunk in static cold closure: {hits}"
  ' && npm --prefix web run test -- lazyStudioPanels
  ```

---

### AC-3 — Barrel & Runtime Value-Import Elimination (`US-1`, `US-4`)

- **Input Payload:** Source files `web/src/main.ts` and `web/src/editor/adapters/editorShell.ts`.
- **Expected Output Fixture:**
  - `web/src/main.ts`:
    - Imports `WasmScoreCoreClient` directly from `./core-client/wasmClient` (not `./core-client` barrel).
    - Imports live playback directly from `./playback/liveRuntime` (not `./playback` barrel).
    - Contains **0** static imports of `WasmMcpClient`, `ByokComposeAdapter`, `BrowserAgentBridgeAdapter`, `stemExporter`, or `naturalStemRenderer`.
  - `web/src/editor/adapters/editorShell.ts`:
    - Contains **0** static runtime imports from any of the 14 lazy view files (`arrangeLeftDockView`, `arrangeNotationPaletteView`, `arrangeRightInspectorView`, `choralLinterRailView`, `onCanvasTokenView`, `cursorMicroHudView`, `miniDslStripView`, `ghostDiffBarView`, `agentBridgeModalView`, `timbrePanelView`, `shareSheetView`, `commandPaletteView`, `shortcutModalView`, `emptyPresetView`).
    - In particular, **0** runtime imports of `StemExportTarget`, `HeroAuditionCadence`, and **0** type-only imports that resolve to runtime imports of `EditorPlaybackQualityPort` from `timbrePanelView`.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M3.1 (`main.ts` imports `{ WasmScoreCoreClient } from "./core-client"`):** Barrel pulls top-level `new TextEncoder()` from `wasmMcpClient.ts` -> caught by regex check on `main.ts`.
  2. **Mutant M3.2 (`editorShell.ts` keeps `import { StemExportTarget } from "./shareSheetView"`):** Pins `share-stem` chunk into entry -> caught by static import scan.
  3. **Mutant M3.3 (`editorShell.ts` keeps `import { HeroAuditionCadence } from "./emptyPresetView"`):** Pins `modals` chunk into entry -> caught by static import scan.
  4. **Mutant M3.4 (`editorShell.ts` keeps `import type { EditorPlaybackQualityPort } from "./timbrePanelView"`):** Violates AC-3's explicit ban on even that import -> caught by static import scan.
- **SEiT Verification Oracle Command:**
  ```bash
  python3 -c '
  import re
  main = open("web/src/main.ts", encoding="utf-8").read()
  assert "./core-client/wasmClient" in main, "main.ts must import WasmScoreCoreClient directly"
  assert "./playback/liveRuntime" in main, "main.ts must import liveRuntime directly"
  for sym in ("WasmMcpClient", "ByokComposeAdapter", "BrowserAgentBridgeAdapter", "stemExporter", "naturalStemRenderer"):
      assert not re.search(rf"\bimport\b[^;]*{sym}", main), f"main.ts statically imports {sym}"

  shell = open("web/src/editor/adapters/editorShell.ts", encoding="utf-8").read()
  lazy_views = [
      "arrangeLeftDockView", "arrangeNotationPaletteView", "arrangeRightInspectorView",
      "choralLinterRailView", "onCanvasTokenView", "cursorMicroHudView",
      "miniDslStripView", "ghostDiffBarView", "agentBridgeModalView",
      "timbrePanelView", "shareSheetView", "commandPaletteView",
      "shortcutModalView", "emptyPresetView",
  ]
  for v in lazy_views:
      hits = re.findall(rf"^\s*import\b[^;]*\./{v}[\"'\'']", shell, re.M)
      assert not hits, f"editorShell.ts statically imports {v}: {hits}"
  print("AC-3 STATIC IMPORT PURITY OK")
  '
  ```

---

### AC-4 — Lean Live Playback Runtime & Barrel Compatibility (`US-2`)

- **Input Payload:**
  - Static import scan of `web/src/playback/liveRuntime.ts`.
  - Unit tests invoking `createLiveWebAudioPlaybackRuntime()`, calling `loadStemExporter()` twice concurrently, simulating a transient first rejection followed by a second call, switching `player.getQualityMode()`, and verifying `createWebAudioPlaybackRuntime()` / `createWebAudioPlayer()` from `web/src/playback/index.ts`.
- **Expected Output Fixture:**
  - `liveRuntime.ts` has **0** static imports of `stemExporter` or `naturalStemRenderer`.
  - Exports `createLiveWebAudioPlayerCore`, `createStudioLoaderOfflineResolver`, and `createLiveWebAudioPlaybackRuntime`.
  - Calling `createLiveWebAudioPlaybackRuntime()` creates **0** `AudioContext` instances and triggers **0** network fetches.
  - Concurrent `loadStemExporter()` calls resolve to the **exact same** `StemExportPort` instance with **1** loader invocation.
  - Rejecting the first `loadStemExporter()` clears the cached promise so a subsequent call invokes the loader again and succeeds.
  - Calling `renderStem()` routes through live `player.getQualityMode()` (studio vs. synth) using the active studio sample loader.
  - Existing `playback/index.ts` exports remain 100% compatible (`naturalStudioPlayback.test.ts` and `stemExporter.test.ts` pass untouched).
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M4.1 (Rejected `loadStemExporter()` promise stays memoized forever):** Second call returns stale rejection instead of retrying -> killed by transient-error recovery test.
  2. **Mutant M4.2 (Quality mode captured once at exporter load time):** Changing `player.getQualityMode()` after load renders with stale mode -> killed by live-delegate quality check.
  3. **Mutant M4.3 (`stemExporter` statically imported in `liveRuntime.ts`):** Defeats lazy stem splitting -> killed by static import scan.
- **SEiT Verification Oracle Command:**
  ```bash
  ! grep -En "^import .*stemExporter|^import .*naturalStemRenderer" web/src/playback/liveRuntime.ts && \
  npm --prefix web run test -- naturalStudioPlayback stemExporter
  ```

---

### AC-5 — `LazyAgentBridgeAdapter` Lifecycle & Proactive Warming (`US-3`)

- **Input Payload (Scenario `T6`):**
  - Instantiate `LazyAgentBridgeAdapter` with a deferred loader returning `{ validateReply, compileProposedPlayback, composeWithByok, dispose }`.
  - Call sequence:
    1. Pre-load `validateReply(...)` and `compileProposedPlayback(...)`.
    2. Two concurrent `ensureLoaded()` calls while deferred promise is pending.
    3. Reject first loader attempt; verify subsequent `ensureLoaded()` retries and succeeds.
    4. Call `composeWithByok(..., { signal })` with (a) pre-aborted `AbortSignal` and (b) signal aborted **mid-load** while `ensureLoaded()` is pending.
    5. Call `dispose()` mid-load before loader resolves, then resolve the loader.
    6. Mount `EditorShell`, set `agentModalOpen = true`, assert `ensureLoaded()` starts proactively; trigger `ValidateAgentReply` before warming resolves and verify it awaits warming and guards against disposal/score change.
- **Expected Output Fixture:**
  - Pre-load sync calls return typed `AgentErrorVO` (`FX-AGENT-UNLOADED`) without throwing, and kick off background loading.
  - Concurrent `ensureLoaded()` calls invoke loader exactly `1` time; `isLoaded()` transitions `false -> true` only after resolve.
  - After transient failure, error slot clears and next `ensureLoaded()` invokes loader a 2nd time and succeeds.
  - Pre-aborted `composeWithByok()` returns aborted error without invoking underlying bridge; mid-load abort checks `signal` after `ensureLoaded()` and does not invoke underlying bridge.
  - Disposing mid-load automatically invokes `dispose()` on the late-arriving MCP client so `0` handles leak.
  - `EditorShell` starts `ensureLoaded()` when `agentModalOpen` opens and awaits it inside `ValidateAgentReply`.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M5.1 (Pre-load sync call throws instead of returning `AgentErrorVO`):** Killed by step 1 assertion.
  2. **Mutant M5.2 (`AbortSignal` only checked before `ensureLoaded()`, not after):** Mid-load cancel still calls underlying `composeWithByok` -> killed by step 4b.
  3. **Mutant M5.3 (Mid-load `dispose()` ignores late-arriving MCP handle):** Late resource `dispose` spy count is `0` instead of `1` -> killed by step 5.
  4. **Mutant M5.4 (Failed `ensureLoaded()` leaves poisoned promise):** Retry never calls loader again -> killed by step 3.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- lazyStudioPanels -t "T6|LazyAgentBridgeAdapter"
  ```

---

### AC-6 — `LazyStudioPanels` Single-Flight, Disposal & Anti-Retry-Storm (`US-4`)

- **Input Payload (Scenarios `T1`, `T2`, `T3`):**
  - **`T1` (Single-flight deduplication):** Fire 3 rapid consecutive renders requiring `arrange` (snapshots `v1`, `v2`, `v3`) before deferred loader resolves; then resolve loader.
  - **`T2` (Mid-flight `dispose()` cancellation):** Trigger lazy slot load, call `shell.dispose()` (or `panels.dispose()`) before deferred promise resolves, then resolve the loader.
  - **`T3` (Load failure & anti-retry-storm):** Reject deferred loader for a slot on rising edge; emit 10 `PlayheadTick` renders while demand stays true; drop demand to false and re-raise demand to true with a succeeding deferred loader.
- **Expected Output Fixture:**
  - `T1`: Loader invoked exact `1` time; after resolve, `view.render` called with **latest** snapshot `v3` (not stale `v1`).
  - `T2`: `0` DOM nodes mounted, `0` `view.render()` calls, `0` `focus()` calls, `0` thrown errors or unhandled promise rejections.
  - `T3`: `onLoadError` invoked once on rejection; `0` additional loader invocations across the 10 `PlayheadTick` renders (total still `1`); on next rising-edge trigger, loader invoked a `2`nd time and mounts/renders cleanly.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M6.1 (No single-flight promise map):** Loader invoked `3` times in `T1` -> killed.
  2. **Mutant M6.2 (Renders snapshot captured at trigger time instead of latest snapshot):** Renders `v1` instead of `v3` -> killed.
  3. **Mutant M6.3 (Missing `disposed` check before DOM attach):** Late-mounted DOM node appears after `dispose()` -> killed by `T2`.
  4. **Mutant M6.4 (Missing `wasNeeded` rising-edge guard):** 10 `PlayheadTick` renders trigger 10 retries -> killed by `T3`.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- lazyStudioPanels -t "T1|T2|T3"
  ```

---

### AC-7 — Independent `TimbrePanelView` & `ac27` Docking (`US-4`)

- **Input Payload (Scenarios `T4a`, `T4b`):**
  - **`T4a` (Timbre-first):** In Rehearse posture, set `timbrePanelOpen = true`, settle panels, emit external `pbQuality.onQualityModeChange("studio")`; then switch to Arrange posture and settle panels; then switch back to Rehearse.
  - **`T4b` (Arrange-first):** Enter Arrange posture and settle panels (with no Timbre open); then set `timbrePanelOpen = true` and settle panels; then switch to Rehearse; then call `dispose()` and emit `pbQuality` change.
- **Expected Output Fixture:**
  - In `T4a` (Rehearse): `arrange` loader spy count is `0`; `timbre-panel` mounts floating as a direct child of `.jiwa-app`; initial and external `pbQuality` mode syncs immediately.
  - Switching to Arrange docks `timbre-panel` inside `arrange-right-inspector` via `attachTimbrePanel(panel)`.
  - Returning to Rehearse reparents `timbre-panel` back under `.jiwa-app` (zero duplicate `timbre-panel` nodes).
  - In `T4b`: `ArrangeRightInspectorView` mounts cleanly with optional `timbrePanel?: DockableTimbrePanel | null` omitted; when Timbre opens later, it docks cleanly; after `dispose()`, external `pbQuality` listener is unsubscribed (`0` updates).
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M7.1 (Opening Timbre in Rehearse pulls `arrange` chunk):** `arrange` spy count `>= 1` -> killed by `T4a`.
  2. **Mutant M7.2 (Only Timbre-first or only Arrange-first wires docking):** Either `T4a` or `T4b` fails parent check -> killed.
  3. **Mutant M7.3 (Duplicate `timbre-panel` created on posture toggle):** `querySelectorAll("[data-role='timbre-panel']").length !== 1` -> killed.
  4. **Mutant M7.4 (`onQualityModeChange` not unsubscribed on dispose):** Stale callback fires after `dispose()` -> killed by `T4b`.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- lazyStudioPanels -t "T4a|T4b"
  ```

---

### AC-8 — Comment-Anchor DOM Order & Deferred Focus (`US-4`, `US-5`)

- **Input Payload (Scenario `T5`):**
  - Mount `EditorShell`, trigger Arrange posture (even after other modals or Timbre opened first), and settle panels. Inspect `.jiwa-main` children, `.jiwa-workspace` children, and `.jiwa-app` direct children for floating panels (`agent-modal`, `share-sheet`, `command-palette`, `shortcut-modal`, floating `timbre-panel`).
  - Trigger deferred focus for `CommandPalette` (and `AgentModal` / `MiniDslStrip`):
    - **Case 5a:** Keep `focusScope` matching until loader resolves.
    - **Case 5b:** Change `focusScope` (simulate Escape) **before** loader resolves.
- **Expected Output Fixture:**
  - `.jiwa-main` child class/id order matches `FX-MAIN-CHILDREN` (`["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]`).
  - `.jiwa-workspace` order is `[tokenView, emptyView, viewport]` (for whichever slots are mounted).
  - Floating modals, `share-sheet`, and floating `timbre-panel` have `.jiwa-app` as their direct `parentElement` (zero extra wrapper `<div>`s).
  - **Case 5a:** `view.render(latestSnap)` is called strictly **before** `focus()`.
  - **Case 5b:** `focus()` is **skipped** (`0` calls) because `latestSnap.focusScope` no longer matches.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M8.1 (Wrapper `<div>` used instead of comment anchors):** Fails direct `parentElement === .jiwa-app` or `main.children` order check.
  2. **Mutant M8.2 (`focus()` called before `view.render()`):** Focus targets unrendered/detached element -> killed by call-order assertion in Case 5a.
  3. **Mutant M8.3 (Missing `focusScope` re-check after await):** Focus stolen after Escape -> killed by Case 5b.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- lazyStudioPanels -t "T5"
  ```

---

### AC-9 — Dual Sync/Async `StemExportPort` Wiring (`US-2`, `US-5`)

- **Input Payload (Scenario `T7`):**
  - Variant A: Omit both `stemExporter` and `loadStemExporter` from `EditorShellDeps`.
  - Variant B: Provide synchronous `stemExporter` spy.
  - Variant C: Provide deferred `loadStemExporter` spy:
    1. Click Export WAV twice rapidly while deferred promise is pending.
    2. Reject first load attempt; verify busy state clears and `console.error` count is `0`.
    3. Click Export WAV again with resolving deferred loader; verify exporter caches (subsequent click does not re-invoke loader).
    4. Trigger Export WAV with pending loader and call `dispose()` mid-load; then resolve loader.
- **Expected Output Fixture:**
  - Variant A: `share-audio-slot` is hidden with `0` export buttons.
  - Variant B: Synchronous export invokes `stemExporter.renderStem()` immediately.
  - Variant C:
    - First click sets `aria-busy="true"` synchronously; second concurrent click is blocked (`loader` called `1` time).
    - On load error, `aria-busy` clears in `finally`, `console.error` called `0` times, retry succeeds.
    - Once resolved, exporter is cached (`loader` not re-called on next export).
    - Mid-load `dispose()` cancels WAV download (`0` download triggers).
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M9.1 (Missing single-flight / re-entry guard on button click):** Two rapid clicks invoke loader twice -> killed.
  2. **Mutant M9.2 (Missing `finally` cleanup on error):** Button remains stuck `aria-busy="true"` -> killed.
  3. **Mutant M9.3 (Missing `disposed` check after await):** Download fires after shell unmount -> killed.
  4. **Mutant M9.4 (Logs `console.error` on expected load failure):** Fails `console.error` count `=== 0` check -> killed.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- lazyStudioPanels -t "T7"
  ```

---

### AC-10 — ISP Invariant, Frozen Contracts & Cold-Boot Gate (`US-3`, `US-6`)

- **Input Payload:** Git diff against `HEAD`/`main`, structural interface count of `web/src/editor/domain/ports.ts`, `AgentBridgePort` method count, and `gate2Parity.test.ts`.
- **Expected Output Fixture:**
  - `git diff -- web/src/editor/domain/ports.ts web/src/contracts/playback.ts` is **empty** (0 lines changed).
  - Exact `15` `export interface` blocks in `web/src/editor/domain/ports.ts`, each `<= 4` methods.
  - Exact `3` methods on `AgentBridgePort` (`validateReply`, `compileProposedPlayback`, `composeWithByok`).
  - `gate2Parity.test.ts` passes the `< 300ms` WASM cold-boot latency budget.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M10.1 (`ensureLoaded` or `isLoaded` added to `AgentBridgePort` in `ports.ts`):** Breaks `git diff` and `3`-method count -> killed.
  2. **Mutant M10.2 (`StemExportPort` changed to async Promise return):** Breaks `git diff` on `contracts/playback.ts` -> killed.
  3. **Mutant M10.3 (Cold-boot regression >= 300ms):** Killed by `gate2Parity.test.ts`.
- **SEiT Verification Oracle Command:**
  ```bash
  git diff --exit-code -- web/src/editor/domain/ports.ts web/src/contracts/playback.ts && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  npm --prefix web run test -- gate2Parity
  ```

---

### AC-11 — Deterministic Verification Suite & Zero Regressions (`US-6`)

- **Input Payload:** Full TypeScript typecheck and full Vitest suite including new `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` (`T1`–`T8`) and `whenPanelsSettled()` updates in `web/src/editor/__tests__/editorShell.test.ts` and `web/src/editor/timbre.test.ts`.
- **Expected Output Fixture:**
  - `npm --prefix web run typecheck` exits `0` with `0` errors.
  - `npm --prefix web run test` exits `0` with `0` failed or skipped regressions.
  - Four previously eager-presence assertions in `editorShell.test.ts` explicitly assert pre-trigger deferral (`null` before click/open) and mounted presence after `await shell.whenPanelsSettled()`.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M11.1 (Flaky microtask loop instead of `whenPanelsSettled()`):** Fails under cold Vitest transform latency.
  2. **Mutant M11.2 (Weakened test deleting DOM assertions instead of awaiting settle):** Caught in review / behavioral regression check.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```

---

### AC-12 — Goal Oracle (`4/7`) & Charter Path Guardrails (`US-6`)

- **Input Payload:** Live repository state after Phase 1–3 implementation.
- **Expected Output Fixture:**
  - `./scripts/goal-fast-boot-secular-demo-oracle.sh` reports:
    - `BIZWF_ORACLE_METRIC=57.14`
    - `FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=4/7 threshold_ok=False` (expected since Epics 3–4 own Checks 4, 6, 7)
    - Passing checks: `check:go-core-zero-regression`, `check:secular-ode-to-joy-demo-asset`, `check:entry-js-bundle-budget-and-code-splitting`, `check:web-typecheck-and-unit-tests`.
  - Every modified/added file matches `FX-CHARTER-ALLOWED`.
  - **Zero** modified/added files match `FX-CHARTER-PROTECTED`.
- **Boundary / Mutant-Killing Cases:**
  1. **Mutant M12.1 (Any edit to `pkg/core/**`, `web/src/contracts/**`, `ports.ts`, or oracle scripts):** Fails `git diff --exit-code` guardrail check.
  2. **Mutant M12.2 (Regression in Go core, Ode to Joy demo, or web tests):** Drops oracle below `4/7` (`< 57.14%`).
- **SEiT Verification Oracle Command:**
  ```bash
  out="$(./scripts/goal-fast-boot-secular-demo-oracle.sh 2>&1 || true)"
  echo "$out"
  echo "$out" | grep -q "FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=4/7" && \
  echo "$out" | grep -q "BIZWF_ORACLE_METRIC=57.14" && \
  ! echo "$out" | grep -q "FAIL check:go-core-zero-regression" && \
  ! echo "$out" | grep -q "FAIL check:secular-ode-to-joy-demo-asset" && \
  ! echo "$out" | grep -q "FAIL check:entry-js-bundle-budget-and-code-splitting" && \
  ! echo "$out" | grep -q "FAIL check:web-typecheck-and-unit-tests" && \
  git diff --exit-code -- \
    pkg/core web/src/contracts web/src/editor/domain/ports.ts \
    scripts/goal-fast-boot-secular-demo-oracle.sh scripts/goal-verify.sh \
    testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows \
    Makefile go.mod go.sum
  ```

---

## 4. Handoff Notes for `SEiT` & `SWE`

1. **Zero Flake Rule:** Never use `setTimeout` or hardcoded `Promise.resolve()` chains to wait for dynamic imports in `lazyStudioPanels.test.ts` — always use `createDeferred<T>()` loader spies or `await shell.whenPanelsSettled()`.
2. **Pre-Trigger Deferral Assertions:** In updated `editorShell.test.ts` / `timbre.test.ts`, assert lazy nodes are absent (`null`) **before** the trigger action when testing deferral, then assert presence **after** `await shell.whenPanelsSettled()`.
3. **OSS Sidecar Hygiene:** Do not add YAML frontmatter to any Markdown file under `docs/epics/`.

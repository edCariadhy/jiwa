# 05b. Implementation Task DAG — `playback-spectrum-hook` (`web-audio-spectrum-tap-and-hero-hook`)

> **Epic:** `web-audio-spectrum-tap-and-hero-hook` (`jiwa` — Goal `studio-home-product-hero-and-audio-viz`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `playback-spectrum-hook` (Single Wave 1 bounded slice)  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope (Charter-Allowlisted):** `web/src/playback/ports.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`, `web/src/playback/__tests__/harness.ts`, `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`, `web/src/editor/adapters/__tests__/heroAuditionController.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`  
> **Zero-Touch Out-of-Scope, Deferred & Protected Paths:** `web/src/editor/domain/ports.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/main.ts`, `web/src/playback/liveRuntime.ts`, `web/src/styles/**`, `web/e2e/**`, `pkg/core/**`, `docs/ontology.cue`, `web/package.json`, `web/package-lock.json`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`PSH-01`** | Playback Spectrum Port & Passive `AnalyserNode` Tap | `[]` | `AudioSpectrumFrame`, `AudioSpectrumTapPort`, `PassiveSpectrumTap` in `partMixBus.ts`, unit tests in `loaderAndMixBus.test.ts` |
| **`PSH-02`** | `WebAudioPlayer` Safe Delegation & Contract Tests | `["PSH-01"]` | `WebAudioPlayerDeps.mixBus` widening, `sampleAudioFrame()`, opt-in `harness.ts`, `webAudioPlayer.contract.test.ts` |
| **`PSH-03`** | Ontology-Safe `HeroAuditionController` Gating & Unit Tests | `[]` | `HeroAudioSpectrumFrame`, `HeroAuditionRuntime.sampleAudioFrame?`, gated `HeroAuditionController.sampleAudioFrame()`, unit tests |
| **`PSH-04`** | `EditorShell` Bound Feature Detection & `T10` Wiring Test | `["PSH-02", "PSH-03"]` | Erased type-only import, `resolvePlaybackAudioFrameSampler`, `heroAuditionRuntime` wiring in `editorShell.ts`, `T10` in `lazyStudioPanels.test.ts` |
| **`PSH-05`** | Full Regression, Ontology, Bundle Budget, Guardrail & Goal Oracle Gate | `["PSH-01", "PSH-02", "PSH-03", "PSH-04"]` | Go race suite, TS strict check, full Vitest, Vite bundle budget, `bizwf ontology check`, allowlist diff check, frozen goal oracle (`>= 2/7`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Strictly Passive Side-Branch:** Never connect `AnalyserNode` to `ctx.destination` or place it in series. Preserve `headroomTrim (0.42) -> limiter (-2 dB / 12:1) -> ctx.destination` (and direct fallback without compressor) bit-for-bit.
2. **TypeScript 5.8 `ArrayBuffer` Narrowing (Zero Unsafe Casts):** Keep public parameters typed as `Uint8Array`, internal caches as `Uint8Array<ArrayBuffer> | null`, and narrow caller buffers with `buf.length >= minLen && buf.buffer instanceof ArrayBuffer`. Size frequency buffers to `frequencyBinCount` (`128`) and waveform buffers to `fftSize` (`256`).
3. **Zero Eager `AudioContext` Creation:** `sampleSpectrum()` MUST NOT call `this.session.getAudioContext()` or `ensureMasterBus()`.
4. **Ontology & Locked Port Firewall:** Keep `web/src/editor/domain/ports.ts` completely untouched (`15` exported interfaces). Add zero imports from `web/src/playback/**` inside `web/src/editor/**` production files, and use an erased `import type { HeroAudioSpectrumFrame }` in `editorShell.ts` so `HeroAuditionController` remains in its lazy chunk.
5. **Charter Path Allowlist:** Place `T10` in `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`; **never** edit `web/src/editor/__tests__/editorShell.test.ts`, `lazyStudioPanels.ts`, `emptyPresetView.ts`, `main.ts`, `liveRuntime.ts`, `pkg/core/**`, or any protected/deferred file.
6. **Complexity Ceilings (`coding-ontology/v1`):** Keep every new function/method `<= 50` LOC, `nesting <= 3`, `cognitive <= 15`, and `params <= 4` using flat early-return guard clauses.

---

## 3. Detailed Task Specifications

### `PSH-01` — Playback Spectrum Port & Passive `AnalyserNode` Tap (`AC-1`, `AC-2`, `AC-3`, `AC-4`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/ports.ts` *(modify — append `AudioSpectrumFrame` and `AudioSpectrumTapPort`; leave `PartMixBusPort` untouched)*
  - `web/src/playback/adapters/partMixBus.ts` *(modify — add pure dimension/sample-rate/buffer guards, cohesive internal `PassiveSpectrumTap` helper, `implements AudioSpectrumTapPort`, `sampleSpectrum()`, context-swap cleanup, and fault-isolated `dispose()`)*
  - `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts` *(modify — keep existing `createFakeAudioEnv()` unchanged so AC-4/AC-5 stay untouched; add opt-in `fakeAnalyser` tests covering `AC2-F1..F4`, `AC3-F1..F8`, `AC4-F1..F8` and all mutant killers)*
- **Implementation Requirements:**
  - In `web/src/playback/ports.ts`, append:
    - `export interface AudioSpectrumFrame { readonly frequencyData: Uint8Array; readonly timeDomainData: Uint8Array; readonly sampleRate: number; readonly fftSize: number; }`
    - `export interface AudioSpectrumTapPort { sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null; }`
    - Do **not** modify `PartMixBusPort` or any existing interface.
  - In `web/src/playback/adapters/partMixBus.ts`:
    - Add constants `DEFAULT_SPECTRUM_FFT_SIZE = 256`, `DEFAULT_SPECTRUM_SMOOTHING = 0.82`, `DEFAULT_SPECTRUM_SAMPLE_RATE = 44100`.
    - Add pure helpers `resolvePositiveSampleRate`, `resolveSpectrumDimensions`, and `isUsableArrayBufferView(buf, minLen): buf is Uint8Array<ArrayBuffer>`.
    - Add cohesive internal class `PassiveSpectrumTap` (`attach(ctx, tapSource)`, `sample(freqOut?, waveOut?)`, `dispose()`):
      - `attach`: calls `this.dispose()` first (handles context swap `ctx2 !== ctx1`), exits cleanly if `typeof ctx.createAnalyser !== "function"`, creates `analyser`, sets `fftSize = 256` and `smoothingTimeConstant = 0.82`, connects `tapSource.connect(analyser)` (never calls `analyser.connect(...)`), all inside `try { ... } catch { this.dispose(); }`.
      - `sample`: never calls `session.getAudioContext()` or `ensureMasterBus()`; returns `null` if `!this.analyser || !this.ctx || this.ctx.state === "closed"` or if `getByteFrequencyData`/`getByteTimeDomainData` are not functions; resolves safe `{ fftSize, binCount }` and `sampleRate`; uses valid `ArrayBuffer`-backed caller buffers or lazily allocates & reuses `Uint8Array<ArrayBuffer>` caches (`binCount` for frequency, `fftSize` for waveform, reallocating only if dimensions change); reads both inside `try/catch` and returns the `AudioSpectrumFrame` (or `null` on throw).
      - `dispose`: captures `this.analyser`, nulls `analyser`, `ctx`, `freqBuf`, `waveBuf`, and calls `analyser.disconnect()` inside its own `try/catch`.
    - Update `WebAudioPartMixBusAdapter`:
      - Implement `AudioSpectrumTapPort` and hold `private readonly spectrumTap = new PassiveSpectrumTap()`.
      - In `ensureMasterBus(ctx)`: preserve existing dry/limiter routing bit-for-bit, then call `this.spectrumTap.attach(ctx, this.masterLimiter ?? headroomTrim)`.
      - Add `sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null { return this.spectrumTap.sample(freqOut, waveOut); }`.
      - In `dispose()`: call `this.spectrumTap.dispose()` in its own fault-isolated step independent of `this.masterOut?.disconnect()` and `this.masterLimiter?.disconnect()`.
  - In `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`:
    - Leave existing `createFakeAudioEnv()` and existing AC-4/AC-5 assertions untouched.
    - Add a dedicated `describe("WebAudioPartMixBusAdapter passive spectrum tap (AC-2..AC-4)")` block testing:
      - Limiter tap (`AC2-F1`): `limiter.connect(fakeAnalyser)`, `fakeAnalyser.connect` called `0` times, `fftSize === 256`, `smoothingTimeConstant === 0.82`, dry path unchanged.
      - No-compressor fallback tap (`AC2-F2`): `headroomTrim.connect(fakeAnalyser)`, `fakeAnalyser.connect` called `0` times.
      - Context swap (`AC2-F3`) and `tapSource.connect(analyser)` throw isolation (`AC2-B5`).
      - Live sampling & deterministic bytes (`AC3-F1`), `frequencyData.length === 128`, `timeDomainData.length === 256`, `sampleRate === 48000`, `fftSize === 256`.
      - Zero-allocation reference reuse across consecutive calls (`AC3-F2`: `f2.frequencyData === f1.frequencyData`, `f2.timeDomainData === f1.timeDomainData`).
      - Caller-provided valid `ArrayBuffer` buffers (`AC3-F3`), undersized caller buffer fallback (`AC3-F4`), `SharedArrayBuffer` fallback when available (`AC3-F5`), invalid `sampleRate` (`undefined`, `0`, `-48000`, `NaN`, `Infinity`) -> `44100` (`AC3-F6`), missing `frequencyBinCount` derivation (`AC3-F7`), and dimension-change reallocation (`AC3-F8`).
      - Zero eager `AudioContext` creation (`AC4-F1`: spy on `session.getAudioContext`, `0` calls), missing `createAnalyser` -> `null` (`AC4-F2`), `ctx.state = "closed"` -> `null` with `0` reads (`AC4-F3`), partial `AnalyserNode` mock -> `null` (`AC4-F4`), throwing read -> `null` (`AC4-F5`), fault-isolated `dispose()` when `masterOut.disconnect` throws (`AC4-F6`) and when `analyser.disconnect` throws (`AC4-F7`), and idempotent post-dispose `dispose()` + `sampleSpectrum() === null` (`AC4-F8`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/playback/adapters/__tests__/loaderAndMixBus.test.ts
  ```
- **`done_when`:** Typecheck passes with zero TS 5.8 errors, all existing and new `loaderAndMixBus.test.ts` cases pass, `PartMixBusPort` is unchanged, and `ports.ts` under `editor/domain/` is untouched.

---

### `PSH-02` — `WebAudioPlayer` Safe Delegation & Contract Tests (`AC-5`)
- **`deps`:** `["PSH-01"]`
- **`blast_radius`:**
  - `web/src/playback/webAudioPlayer.ts` *(modify — widen `mixBus` with `& Partial<AudioSpectrumTapPort>`, add `sampleAudioFrame()`)*
  - `web/src/playback/__tests__/harness.ts` *(modify — add opt-in `sampleSpectrum?: AudioSpectrumTapPort["sampleSpectrum"]` to `createPlaybackTestHarness`)*
  - `web/src/playback/__tests__/webAudioPlayer.contract.test.ts` *(modify — add `AC5-F1..F4` contract tests)*
- **Implementation Requirements:**
  - In `web/src/playback/webAudioPlayer.ts`:
    - Import `AudioSpectrumFrame` and `AudioSpectrumTapPort` from `./ports`.
    - Widen `WebAudioPlayerDeps.mixBus` and private `this.mixBus` with `& Partial<AudioSpectrumTapPort>`.
    - Add public method:
      ```ts
      sampleAudioFrame(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null {
        if (this.session.internalTransportState === "disposed") return null;
        return this.mixBus.sampleSpectrum?.(freqOut, waveOut) ?? null;
      }
      ```
    - Do **not** gate on `isPlaying` so chord audition, reverb tails, and idle/paused/stopped contract probes continue to delegate while undisposed.
  - In `web/src/playback/__tests__/harness.ts`:
    - Add optional `sampleSpectrum?: AudioSpectrumTapPort["sampleSpectrum"]` to `createPlaybackTestHarness(opts?)` and attach it onto `mixBus` only when provided (preserving `undefined` default for all existing tests).
  - In `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`:
    - Add contract tests verifying:
      - Missing `mixBus.sampleSpectrum` returns `null` without throwing (`AC5-F1`).
      - Present `mixBus.sampleSpectrum` forwards `(freqOut, waveOut)` verbatim and returns the exact frame (`AC5-F2`).
      - Undisposed player delegates across `"idle"`, `"paused"`, and `"stopped"` transport states (`AC5-F3`).
      - After `player.dispose()`, `player.sampleAudioFrame(freqOut, waveOut)` returns `null` and does **not** invoke `mixBus.sampleSpectrum` (`AC5-F4`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/playback/__tests__/webAudioPlayer.contract.test.ts
  ```
- **`done_when`:** Typecheck passes, all existing and new `webAudioPlayer.contract.test.ts` tests (including the 1,000-cycle leak test) pass, and mutants `AC5-B1..B3` are killed.

---

### `PSH-03` — Ontology-Safe `HeroAuditionController` Gating & Unit Tests (`AC-6`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/heroAuditionController.ts` *(modify — export local `HeroAudioSpectrumFrame`, add optional `HeroAuditionRuntime.sampleAudioFrame`, implement gated + catch-guarded `HeroAuditionController.sampleAudioFrame()`)*
  - `web/src/editor/adapters/__tests__/heroAuditionController.test.ts` *(modify — add `AC6-F1..F7` tests)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/heroAuditionController.ts`:
    - Add **zero** imports from `web/src/playback/**`.
    - Export local structural mirror `HeroAudioSpectrumFrame` (`readonly frequencyData: Uint8Array; readonly timeDomainData: Uint8Array; readonly sampleRate: number; readonly fftSize: number`).
    - Add optional `readonly sampleAudioFrame?: (freqOut?: Uint8Array, waveOut?: Uint8Array) => HeroAudioSpectrumFrame | null;` onto `HeroAuditionRuntime`.
    - Add public method on `HeroAuditionController`:
      ```ts
      public sampleAudioFrame(
        freqOut?: Uint8Array,
        waveOut?: Uint8Array,
      ): HeroAudioSpectrumFrame | null {
        if (this.disposed || !this.playing || !this.runtime.sampleAudioFrame) return null;
        try {
          return this.runtime.sampleAudioFrame(freqOut, waveOut) ?? null;
        } catch {
          return null;
        }
      }
      ```
    - Do **not** modify `emptyPresetView.ts` (`HeroAuditionCallbacks` widening belongs to Epic 2).
  - In `web/src/editor/adapters/__tests__/heroAuditionController.test.ts`:
    - Add unit tests verifying `ctrl.sampleAudioFrame(freqOut, waveOut)` returns:
      - `null` with `0` runtime calls while idle (`AC6-F1`), while async warmup/loading is pending (`AC6-F2`), after `stop()` (`AC6-F4`), and after `dispose()` while previously playing (`AC6-F5`).
      - Exact fixture frame with forwarded `(freqOut, waveOut)` while actively playing (`AC6-F3`).
      - `null` without throwing when `runtime.sampleAudioFrame` is omitted (`AC6-F6`) or throws synchronously (`AC6-F7`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/adapters/__tests__/heroAuditionController.test.ts && \
  ! grep -nE "from\s+['\"][^'\"]*playback" web/src/editor/adapters/heroAuditionController.ts
  ```
- **`done_when`:** Typecheck passes, all `heroAuditionController.test.ts` cases pass, zero `playback/**` imports exist in `heroAuditionController.ts`, and mutants `AC6-B1..B4` are killed.

---

### `PSH-04` — `EditorShell` Bound Feature Detection & `T10` Wiring Test (`AC-7`)
- **`deps`:** `["PSH-02", "PSH-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/editorShell.ts` *(modify — erased `import type { HeroAudioSpectrumFrame }`, exported `resolvePlaybackAudioFrameSampler`, wire `heroAuditionRuntime.sampleAudioFrame`)*
  - `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` *(modify — add `T10` covering `AC7-F1` and `AC7-F2`)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/editorShell.ts`:
    - Add strictly erased type-only import: `import type { HeroAudioSpectrumFrame } from "./heroAuditionController";` (zero runtime value imports from `heroAuditionController.ts` or `web/src/playback/**`).
    - Define internal `AudioFrameSamplerLike` interface and `hasAudioFrameSampler(value: unknown): value is AudioFrameSamplerLike` guard.
    - Export `resolvePlaybackAudioFrameSampler(pbCtrl: PlaybackControlPort): ((freqOut?: Uint8Array, waveOut?: Uint8Array) => HeroAudioSpectrumFrame | null) | undefined` returning `(freqOut, waveOut) => pbCtrl.sampleAudioFrame(freqOut, waveOut)` (preserving `this === pbCtrl` binding!) when detected, or `undefined` otherwise.
    - Inside `EditorShell.mount()` in `heroAuditionRuntime`, add:
      `sampleAudioFrame: resolvePlaybackAudioFrameSampler(this.deps.pbCtrl),`
    - Do **not** touch `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/emptyPresetView.ts`, or `web/src/editor/__tests__/editorShell.test.ts`.
  - In `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`:
    - Add `T10` verifying:
      - Direct helper check on `resolvePlaybackAudioFrameSampler`: preserves `this === pbCtrl` binding and forwards `(freqOut, waveOut)`; returns `undefined` when omitted.
      - Mounted `EditorShell` (`T10a`): bare-boot `EditorShell.mount(root)` with `pbCtrl` carrying a `this`-dependent `sampleAudioFrame(freqOut, waveOut)` method (`this.marker === "live-pb-ctrl"`) and `demoLoader` returning `JSON.stringify(makeSampleScore("Ode to Joy"))`; capture the live `HeroAuditionController` instance via `vi.spyOn(HeroAuditionController.prototype, "subscribe")`; verify `sampleAudioFrame()` returns `null` while idle, returns the fixture frame with `this === pbCtrl` and forwarded `(freqOut, waveOut)` after clicking `[data-testid="hero-play-btn"]` (`aria-pressed="true"`), and returns `null` after stopping.
      - Mounted `EditorShell` without sampler (`T10b`): bare-boot `EditorShell.mount(root)` with standard `FakePlayback` (no `sampleAudioFrame` method); click play, wait for playing, verify `sampleAudioFrame()` returns `null` without throwing; restore spy and dispose shells cleanly.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/adapters/__tests__/lazyStudioPanels.test.ts && \
  ! grep -nE "from\s+['\"][^'\"]*playback" web/src/editor/adapters/editorShell.ts && \
  ! grep -nE "import\s+\{[^}]*\}\s+from\s+['\"][^'\"]*heroAuditionController" web/src/editor/adapters/editorShell.ts
  ```
- **`done_when`:** Typecheck passes, `lazyStudioPanels.test.ts` (`T1–T10`) passes, `editorShell.ts` has zero `playback/**` imports and zero runtime import of `heroAuditionController`, and mutants `AC7-B1..B3` are killed.

---

### `PSH-05` — Full Regression, Ontology, Bundle Budget, Guardrail & Goal Oracle Certification Gate (`AC-8`, `AC-9`)
- **`deps`:** `["PSH-01", "PSH-02", "PSH-03", "PSH-04"]`
- **`blast_radius`:** Verification-only (zero file edits; certifies `AC-1`–`AC-9` before PR handoff).
- **Implementation Requirements:**
  - Run pure-Go core race test suite (`go test -race -count=1 ./pkg/core/...`).
  - Run strict TypeScript check and full Vitest suite (`npm --prefix web run typecheck && npm --prefix web run test`).
  - Run production Vite build (`npm --prefix web run build`) and verify `>= 4` JS chunks and `web/dist/assets/index-*.js <= 163840 B` raw and `<= 61440 B` level-9 gzipped.
  - Run `bizwf ontology check --json` and confirm `status: "ok"` with `0` diagnostics.
  - Verify static boundary invariants: `web/src/editor/domain/ports.ts` has `15` exported interfaces and zero diff; zero non-test `web/src/editor/**` files import from `playback/**`; zero out-of-scope, deferred, or protected files appear in `git diff --name-only`.
  - Run `./scripts/goal-product-hero-audio-viz-oracle.sh` and confirm `[PASS] check:web-audio-analyser-tap` and `[PASS] check:ports-ontology-and-bundle-budget` with `BIZWF_ORACLE_METRIC >= 28.57` (`>= 2/7`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  test "$(grep -cE '^\s*export\s+interface\s+' web/src/editor/domain/ports.ts)" -eq 15 && \
  ! grep -rnE --exclude-dir=__tests__ "from\s+['\"][^'\"]*playback" web/src/editor/ && \
  ! grep -nE "import\s+\{[^}]*\}\s+from\s+['\"][^'\"]*heroAuditionController" web/src/editor/adapters/editorShell.ts && \
  bizwf ontology check --json && \
  test -z "$(git diff --name-only -- web/src/editor/domain/ports.ts web/src/editor/__tests__/editorShell.test.ts web/src/editor/adapters/lazyStudioPanels.ts web/src/editor/adapters/emptyPresetView.ts web/src/editor/adapters/heroAudioVisualizer.ts web/src/main.ts web/src/playback/liveRuntime.ts web/src/styles web/e2e pkg/core docs/ontology.cue web/package.json web/package-lock.json scripts .bizwf .github Makefile go.mod go.sum)" && \
  (./scripts/goal-product-hero-audio-viz-oracle.sh | tee /tmp/product-hero-oracle.out || true) && \
  grep -q '\[PASS\] check:web-audio-analyser-tap' /tmp/product-hero-oracle.out && \
  grep -q '\[PASS\] check:ports-ontology-and-bundle-budget' /tmp/product-hero-oracle.out
  ```
- **`done_when`:** Go core race tests, TS typecheck, full Vitest suite, Vite build & bundle budgets, `bizwf ontology check` (`0` diagnostics), static boundary & charter path checks all exit `0`, and the frozen goal oracle reports `[PASS]` for both `check:web-audio-analyser-tap` and `check:ports-ontology-and-bundle-budget` (`>= 2/7`, `BIZWF_ORACLE_METRIC >= 28.57`).

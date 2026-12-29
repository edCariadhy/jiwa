# 02b. Epic PRD — `offline-wav-stem-export`

> **Epic:** `offline-wav-stem-export` (Goal `free-choral-wedge`, Vertical Epic 4 — Final Epic)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: human`, goal charter approved)  
> **Classification:** `dev_needed: true`, `fe_needed: false` (sidecar workflow flag; complete Share Sheet audio slot, busy-state, accessibility, and mobile fit specifications are frozen inline below), `state_diagram_needed: false` (offline WAV export is a pure functional render behind a single idle/busy guard, not a multi-stage lifecycle)  
> **Planned Bounded Domains:** `web-playback-stem-exporter` (Wave 1) and `web-editor-stem-export-ui` (Wave 2)  
> **Research Council Roster:** Product Manager, Software Architect, Pure DSP & WAV Encoding Architect, Editor Ports & Share Sheet Integrator, Playwright Download & Oracle Guardian

---

## In Three Sentences

Singers and choir directors can now rehearse four-part and eight-part scores in the browser, yet they cannot download offline practice audio for commuting singers. This epic adds a pure, deterministic stereo WAV stem exporter in the playback engine and activates the pre-built Practice Audio section inside the Share Sheet. Every export runs locally with zero server calls, honors the active bar loop and tempo, and stays isolated to the web layer so existing checks remain untouched.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance the rehearsal UX oracle from `9/11` to `11/11` (`100.00%`) |
| **Audio Format** | Stereo 16-bit PCM RIFF/WAVE at `22050 Hz` default, peak-normalized `<= 0.95` |
| **Export Modes** | Pure core supports `full`, `spotlight`, `hard-solo`, `missing-one`; UI exports Full and Hard Solo |
| **Rehearsal Fidelity** | Honors active bar loop, tempo rate, stage pan, and compiled part timbres |
| **Architecture Guardrails** | `stemExporter.ts <= 500` lines; `ports.ts` stays at `15` interfaces (`<= 4` methods) |
| **Out of Scope** | MP3/AAC encoding, server rendering, sample-asset decoding, Go core edits |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

After Epics 1 through 3, the goal oracle stands at `9/11` (`81.82%`). Only two checks remain (`check:stem-exporter-contracts` and `check:e2e-offline-wav-stem-export`), blocked by three concrete gaps:

1. **No offline audio renderer or WAV encoder:** The playback package only plays real-time audio through Web Audio nodes. There is no pure, deterministic stereo PCM16 RIFF/WAVE synthesizer that runs identically in unit tests and offline browsers.
2. **Dormant Share Sheet audio section:** The Share Sheet already contains the Practice Audio layout and test hooks, yet the editor shell omits the audio callback slot, leaving the entire section hidden.
3. **Text-only file download port:** The browser file port currently accepts only string payloads and sits at its four-method static limit, leaving no binary download path for WAV bytes.

### Concrete Worked Example (Two-Bar Commute Stem Pack)

1. **Frame a tricky passage:** Choir director Nadia opens *Abide With Me* (`96 BPM`, `4/4`), switches to Rehearse mode (`\`), and sets the loop stepper to bars `1` through `2` (`5.0s` canonical length).
2. **Open the Share Sheet without playing first:** Nadia clicks **Share** in the top bar without ever pressing Play. The Practice Audio section appears below the link buttons with **Full Mix** and per-part buttons (`Soprano`, `Alto`, `Tenor`, `Bass`).
3. **Download the full-choir track:** Nadia clicks **Full Mix**. The editor compiles the playback plan on demand, renders a stereo `22050 Hz` PCM16 WAV (`~5.4s`, `~480 KB`) in under `50ms`, triggers `abide-with-me-full.wav`, and shows `"Downloaded abide-with-me-full.wav"`.
4. **Download isolated voice parts:** Nadia immediately clicks **Soprano** and then **Bass**. Each click downloads a hard-solo WAV (`abide-with-me-soprano.wav` and `abide-with-me-bass.wav`) with distinct waveforms (`diffRms > 0.005`) while keeping the Share Sheet open.
5. **Slow down and share an eight-part divisi stem:** Nadia drops practice tempo to `75%` and exports a slower `~7.1s` track, or loads an eight-voice divisi score to export distinct `s1` and `s2` stems for group chats on commutes.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 4 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director (Nadia)** | Desktop or tablet, offline | Export full and isolated voice tracks for a tight bar loop | One-click `.wav` stem downloads inside the Share Sheet |
| **Divisi Singer (Rafi)** | Phone or commuter audio player | Practice an exact divisi part (`S2`, `T2`) offline at slower tempo | Distinct per-part solo `.wav` files scaled to practice tempo |

### North-Star Measurable Exit Criteria

1. **Pure Deterministic WAV Engine:** `stemExporter.ts` stays at or under `500` lines, passes playback purity tests, and renders valid stereo PCM16 RIFF/WAVE files across all four mix modes.
2. **ISP-Safe Editor Integration:** Binary `.wav` downloads flow through the existing browser file port while preserving strictly `15` exported interfaces (`<= 4` methods each) in `ports.ts`.
3. **Goal Completion (`11/11`):** Go core tests, TypeScript typecheck, Vitest, updated `ac29`, new `ac30`, and the rehearsal UX oracle all pass at `100.00%` with zero edits outside allowed paths.

---

## 2. Research Council Decisions (Resolving All 10 Empirical Traps)

Every decision below comes from a direct code audit of the playback core, editor domain, adapters, stylesheets, existing specs, and frozen oracle script. Zero Go core or WASM changes are required.

### Decision 1: Pure Deterministic DSP Without Web Audio (`<= 500` LOC)

- **Avoid `OfflineAudioContext`:** Playback purity tests scan every non-test file under `web/src/playback/core/` for forbidden browser and Web Audio tokens and enforce a `500`-line cap. Synthesizing directly into stereo float buffers guarantees bit-identical output in Vitest and headless Chromium with zero browser dependencies.
- **Avoid the banned `window` identifier:** Playback purity tests reject any unquoted identifier named `window` (alongside `performance`, `document`, `editor`, `engraver`, and `ScoreDTO`). Name loop-slice variables `loopWin` or `sliceRange`.
- **Single self-contained module:** Keep the encoder, DSP synthesizer, and port factory in `web/src/playback/core/stemExporter.ts` (target `310–350` lines), add `"ErrInvalidStemExport"` to `errors.ts`, and re-export the public API from `web/src/playback/index.ts`.

### Decision 2: Canonical `StemExportPort`, `encodeWav16` & `renderStemWav` Contracts

- **Frozen public contract:** Export `StemExportRequest`, `StemExportResult`, `StemExportPort`, `encodeWav16`, `renderStemWav`, and `createPureStemExporter` from `stemExporter.ts` and `web/src/playback/index.ts`.
- **Canonical 44-byte RIFF/WAVE PCM16 header:** `encodeWav16` writes little-endian `RIFF`, `WAVE`, `fmt ` (`audioFormat = 1`, `channels = 2`, `bitsPerSample = 16`), and interleaved `int16` stereo `data` samples, clamping non-finite inputs safely to `0`.
- **Oracle substring compliance:** `stemExporter.ts` explicitly handles and validates all four mix modes (`full`, `spotlight`, `hard-solo`, `missing-one`) alongside `"RIFF"` and `"WAVE"` headers, directly satisfying the static oracle contract check.

### Decision 3: Reuse Existing Playback Core Primitives & Guard DSP Edge Cases

- **Reuse validated core value objects:** Validate input plans via `ValidatedPlaybackPlan.fromDTO`, resolve mix gains via `PartMixPolicy`, compute stereo pan and air-absorption cutoff via `StagePositionVO`, slice bars via `LoopWindow`, scale duration via `TempoTrainerState`, and shape notes via `TimbreProfileVO`.
- **Key strictly by `partId`:** In eight-voice divisi scores, `S1` and `S2` share the `"soprano"` role. Key all mix gains, timbre lookups, and stage overrides strictly by `partId` so divisi stems isolate cleanly without cross-bleed.
- **Fallback timbres and Nyquist clamping:** When `partTimbres` is omitted, fall back to family defaults in `BUILTIN_TIMBRE_PRESETS` and `getFormantBankSpec`. Validate `sampleRate` as an integer in `8000..96000` (default `22050`) and clamp all filter cutoffs to `30..0.45 * sampleRate` so high formants never diverge to `NaN`.

### Decision 4: Loop Slicing, Tempo Scaling, Release Tail & Silent Safety

- **Clip straddling events cleanly:** Clamp event start times with `Math.max(0, startSec + timingOffsetUs / 1_000_000)` to handle negative humanization offsets, clip each note cleanly against `[sliceStartSec, sliceEndSec]`, and scale onset and duration through `TempoTrainerState`.
- **Bounded release tail:** Cap effective note release tails at `0.45s` after the slice end. A two-bar `96 BPM` loop (`5.0s`) renders around `5.35–5.45s` (`~480 KB` at `22050 Hz`), staying fast (`< 50ms`) and well inside the oracle's `1.0s..20.0s` duration window.
- **Zero-`NaN` normalization and empty scores:** Peak-normalize stereo output to `0.92` (`<= 0.95` ceiling) only when peak amplitude exceeds `1e-6`. Empty or rest-only slices emit at least `64` zero-filled stereo frames (`256` data bytes, exceeding the parser's `100`-byte floor) with zero `NaN` values.

### Decision 5: ISP-Safe Binary Download Port (`15` Interfaces, `<= 4` Methods)

- **Preserve the static port invariant:** `valueObjects.test.ts` locks `web/src/editor/domain/ports.ts` to strictly `15` exported interfaces with at most `4` methods each. Widen `BrowserFilePort.downloadTextFile` to accept `string | Uint8Array` instead of adding a fifth method or sixteenth interface.
- **Strict TypeScript `BlobPart` & deferred URL cleanup:** In `BrowserFileAdapter`, copy binary input with `new Uint8Array(content)` before creating the `Blob` so strict TypeScript typing passes cleanly. Defer `URL.revokeObjectURL(url)` with a `5000ms` timer (guarded by `typeof setTimeout === "function"`) so Chromium never truncates binary Blob downloads.
- **Fake compatibility:** Widen `FakeFiles` in `web/src/editor/__tests__/fakes.ts` to store `string | Uint8Array` plus `mimeType`, keeping all existing text-download unit assertions intact.

### Decision 6: Lazy `cachedPlan` Compilation & `planLoadedInPlayback` Trap

- **Compile on demand before first Play:** Oracle Check 11 opens *Abide With Me*, sets a two-bar loop, and immediately exports without ever pressing Play. `EditorShell` must compile `cachedPlan` lazily when it is `null` and a score is loaded.
- **Prevent broken post-export playback:** `StartPlayback` currently calls `pbPlan.loadPlan` only when `cachedPlan` is `null`. Add a `planLoadedInPlayback` boolean flag on `EditorShell` (reset whenever `cachedPlan` is cleared, including on `HydrateRehearsalLink`, score load, preset, and timbre edits) so stem export can reuse `cachedPlan` without skipping `loadPlan` on later playback or triggering unwanted sample prefetches.
- **Zero domain-layer churn:** Because compiled `PlaybackPlan.partTimbres` already reflects every timbre preset and custom tweak (and timbre edits already clear `cachedPlan`), no changes are needed in `editorSession.ts`, `actions.ts`, `effects.ts`, or `rehearsalPolicy.ts`.

### Decision 7: Share Sheet Export Modes, Deterministic Filenames & Busy Lifecycle

- **Explicit mode overrides per button:** Clicking `export-stem-full` invokes `mode: "full"` with `focusedPartId: null` and empty `mutedPartIds` so muted rehearsal parts never yield a blank full mix. Clicking `export-stem-part-<slug>` invokes `mode: "hard-solo"` with `focusedPartId: partId` and empty `mutedPartIds` for strict per-part isolation.
- **Deterministic filenames:** Sanitize `score.metadata.title` to lowercase alphanumeric slugs (fallback `"score"`), producing `<score-slug>-full.wav` for Full Mix and `<score-slug>-<part-slug>.wav` for parts (reusing `resolvePartShareSlugs`).
- **Back-to-back click reliability:** Inject an optional `stemExporter` on `EditorShellDeps` (defaulting to `createPureStemExporter()`). Track `stemBusyTarget` and `stemStatusText` on `EditorShell`, guard against concurrent clicks while busy, clear `stemBusyTarget` immediately in `finally` after triggering download, keep `share-sheet` open across clicks, and surface errors in `stemStatusText` without uncaught rejections or `console.error`.

### Decision 8: Dynamic `ShareSheetView` Slot Binding & Mobile `390×844` Polish

- **Fix stale slot callback binding:** Add an optional `getStemExportSlot` getter to `ShareSheetCallbacks` while preserving `stemExportSlot` for existing unit tests. Store the active slot during `render()` and route button clicks through it so updates to busy and status state never read stale closures.
- **Keep default-hidden contract for isolated views:** When neither `getStemExportSlot` nor `stemExportSlot` is supplied, `share-audio-slot` stays hidden with zero buttons so `shareSheetView.test.ts` remains green unchanged.
- **Mobile fit, disabled styles, and jargon ban:** Add `aria-busy` on `share-audio-slot`, `overflow-wrap: anywhere` on `.jiwa-share-audio-status`, and `.jiwa-btn:disabled` styling in `editor.css`. On `390×844`, eight-part `ssaattbb-choir` still fits comfortably inside `.jiwa-share-sheet`'s `784px` max-height with zero horizontal overflow and zero forbidden Rehearse jargon (`"Share #s="`, `"Cmd+K"`, `"Fork to Arrange"`).

### Decision 9: Update Two Legacy Hidden-Slot Tests (`editorShell.test.ts` & `ac29`)

- **Expected test updates from Epic 3 placeholders:** Both `web/src/editor/__tests__/editorShell.test.ts` (line 270) and `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` (lines 159–163) explicitly asserted that `share-audio-slot` remained hidden before Epic 4 existed.
- **Aligned assertions:** Update both assertions to verify that `share-audio-slot` is now visible with `export-stem-full` and per-part export buttons, while keeping all Share Sheet link round-trip and mobile overflow assertions at full strength.

### Decision 10: Comprehensive `ac30` E2E Certification & Divisi Note Entry

- **Four deterministic scenarios in `web/e2e/ac30-offline-wav-stem-export.spec.ts`:**
  1. *Abide With Me* (`1440×900`, Bars `1–2` loop): sequential downloads of Full, Soprano, and Bass WAVs validating PCM16 RIFF/WAVE headers, `1.0s < durationSec < 20.0s`, `rms > 0.003`, Soprano-vs-Bass `diffRms > 0.005`, visible `stem-export-status`, and re-enabled buttons.
  2. **Tempo scaling:** switching practice rate to `75%` increases Full Mix WAV duration by more than `20%` while remaining valid and non-silent.
  3. **Eight-voice divisi isolation:** because `ssaattbb-choir` starts with blank rests, `ac30` enters distinct notes into `S1` and `S2` before downloading `export-stem-part-s1` and `export-stem-part-s2`, proving `diffRms > 0.005` with zero role collision.
  4. **Strict offline & error gate:** asserts zero external network requests, zero `console.error`, zero `pageerror`, and zero HTTP `>= 400` responses across every scenario.

---

## 3. Frozen API, Port & Selector Contracts

### Playback Core Export API (`web/src/playback/core/stemExporter.ts`)

| Symbol | Kind | Contract Summary |
| :--- | :--- | :--- |
| `encodeWav16` | Function | `(left, right, sampleRate) -> Uint8Array` stereo PCM16 RIFF/WAVE |
| `renderStemWav` | Function | `(request: StemExportRequest) -> StemExportResult` pure DSP synthesis |
| `StemExportPort` | Interface | `{ renderStem(request: StemExportRequest): StemExportResult }` |
| `createPureStemExporter` | Factory | Returns default pure `StemExportPort` backed by `renderStemWav` |
| `StemExportRequest` | Interface | `plan`, `mix`, optional `loopBracket`, `tempo`, `stagePositions`, `sampleRate` |
| `StemExportResult` | Interface | `wavBytes`, `sampleRate`, `channels: 2`, `frameCount`, `durationSec`, `peakLinear` |

### Share Sheet Audio Slot Selectors (`web/src/editor/adapters/shareSheetView.ts`)

| Selector / `data-testid` | Host Element | Behavior & Compatibility |
| :--- | :--- | :--- |
| `share-audio-slot` | `ShareSheetView` | Visible when slot active; sets `aria-busy` during render |
| `export-stem-full` | Audio slot button | Exports `mode: "full"` as `<score-slug>-full.wav` |
| `export-stem-part-<slug>` | Audio slot button | Exports `mode: "hard-solo"` as `<score-slug>-<slug>.wav` |
| `stem-export-status` | Status line | `role="status"`, `aria-live="polite"`, shows progress or filename |

---

## 4. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `web-playback-stem-exporter` | Encode stereo PCM16 RIFF/WAVE bytes deterministically with zero `NaN` |
| **US-2** | **P0** | `web-playback-stem-exporter` | Synthesize full, spotlight, hard-solo, and missing-one stems with loop and tempo |
| **US-3** | **P0** | `web-editor-stem-export-ui` | Support binary `.wav` downloads through `BrowserFilePort` without breaking ISP caps |
| **US-4** | **P0** | `web-editor-stem-export-ui` | Wire lazy-compiled offline stem downloads and status feedback into the Share Sheet |
| **US-5** | **P0** | `web-editor-stem-export-ui` | Certify WAV fidelity, tempo scaling, divisi isolation, and `11/11` goal oracle |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass/fail and governs `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Pure RIFF/WAVE PCM16 Encoder & Purity Cap):** `web/src/playback/core/stemExporter.ts` exports `encodeWav16`, `renderStemWav`, `StemExportPort`, and `createPureStemExporter` (re-exported via `web/src/playback/index.ts`), stays `<= 500` lines, passes `purity.test.ts`, and emits canonical 44-byte stereo PCM16 RIFF/WAVE headers (`fmt = 1`, `channels = 2`, `bitsPerSample = 16`) with `NaN`-safe clamping.
- **AC-2 (US-2 — Multi-Mode Stem Synthesis & Isolation):** `renderStemWav` supports `full`, `spotlight`, `hard-solo`, and `missing-one` modes via `PartMixPolicy`, reuses `StagePositionVO` panning and `TimbreProfileVO` timbre/formant/ADSR/vibrato parameters, peak-normalizes to `<= 0.95`, and produces audible non-silent WAV output (`rms > 0.003`) with Soprano-vs-Bass `hard-solo` `diffRms > 0.005`.
- **AC-3 (US-2 — Loop Slicing, Tempo Scaling & Empty/Divisi Safety):** `renderStemWav` clips events cleanly to `LoopWindow` (handling negative `timingOffsetUs` and bounded `<= 0.45s` release tails), scales duration inversely with `TempoTrainerState` rate, isolates eight-voice divisi parts strictly by `partId` (`S1` vs `S2`, `T1` vs `T2`), clamps filters below Nyquist, and emits `>= 64` valid zero-filled stereo frames with zero `NaN` on empty or rest-only scores.
- **AC-4 (US-3 — ISP-Safe Binary Download Port & Adapter):** `web/src/editor/domain/ports.ts` preserves strictly `15` exported interfaces with `<= 4` methods each (`valueObjects.test.ts` passes) by widening `BrowserFilePort.downloadTextFile` to `string | Uint8Array`. `BrowserFileAdapter` wraps binary payloads via `new Uint8Array(content)` into a `Blob` and defers `URL.revokeObjectURL` via timer to prevent Chromium download truncation.
- **AC-5 (US-4 — Lazy Plan Compile & Safe Post-Export Playback):** `EditorShell` compiles `PlaybackPlan` on demand when exporting before first Play (`cachedPlan === null`), tracks `planLoadedInPlayback` so pressing Play afterwards still loads the plan into playback without duplicate WASM compiles, and resets cached plan and status text on score load, preset, timbre edit, and rehearsal link hydration.
- **AC-6 (US-4 — Live Share Sheet Wiring, Filenames & Busy Guard):** `EditorShell` activates `ShareSheetView`'s audio slot (`export-stem-full`, `export-stem-part-<slug>`, `stem-export-status`), dispatches `full` with empty mutes for Full Mix and `hard-solo` with empty mutes for part buttons, honors active `loopBracket`, `tempoTrainer`, and `stagePositions`, generates deterministic `<score-slug>-full.wav` and `<score-slug>-<part-slug>.wav` filenames, prevents concurrent duplicate renders via `stemBusyTarget`, clears busy state immediately after download, keeps `share-sheet` open, and reports failures without uncaught rejections or `console.error`.
- **AC-7 (US-4 — Mobile `390×844` Fit & Zero Jargon):** With `share-audio-slot` enabled on both SATB and eight-voice SSAATTBB scores, `390×844` mobile layout maintains `<= 1px` horizontal overflow, `.jiwa-share-sheet` stays scrollable inside viewport bounds, `.jiwa-header` remains `<= 40px` with `<= 6` control groups, and visible text contains zero forbidden Rehearse jargon (`"Share #s="`, `"Cmd+K"`, `"Fork to Arrange"`).
- **AC-8 (US-5 — Dedicated Unit Tests & Legacy Slot Test Updates):** `web/src/playback/core/__tests__/stemExporter.test.ts` verifies WAV headers, RMS, loop bounds, tempo scaling, all four mix modes, Soprano-vs-Bass and divisi `S1`-vs-`S2`/`T1`-vs-`T2` isolation, and empty/rest-only safety. `browserFileAdapter.test.ts`, `shareSheetView.test.ts`, `editorShell.test.ts`, and `ac29-rehearsal-dock-mobile-stage-share.spec.ts` all pass with updated active audio-slot assertions.
- **AC-9 (US-5 — Dedicated `ac30` E2E Certification):** `web/e2e/ac30-offline-wav-stem-export.spec.ts` passes offline with zero console, page, external-network, or HTTP `>= 400` errors, verifying *Abide With Me* two-bar Full/Soprano/Bass WAV headers, duration (`1.0s..20.0s`), RMS (`> 0.003`), Soprano-vs-Bass isolation (`diffRms > 0.005`), `75%` tempo duration scaling, and eight-voice `S1`-vs-`S2` divisi isolation.
- **AC-10 (Goal Completion & Proof Gate):** `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, and `./scripts/goal-rehearsal-ux-oracle.sh` all pass with **11/11 checks (`BIZWF_ORACLE_METRIC=100.00`)** and zero edits outside charter allowed paths or inside forbidden/protected paths.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & 2-Wave Fan-Out

| Domain Slice | Wave | Owned Paths | Key Deliverables |
| :--- | :---: | :--- | :--- |
| **`web-playback-stem-exporter`** | 1 | `web/src/playback/core/{errors,stemExporter}.ts`, `web/src/playback/index.ts`, `web/src/playback/core/__tests__/stemExporter.test.ts` | `encodeWav16`, `renderStemWav`, `StemExportPort`, `createPureStemExporter`, pure DSP + unit tests |
| **`web-editor-stem-export-ui`** | 2 | `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/{browserFileAdapter,shareSheetView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/**/__tests__/**`, `web/e2e/{ac29,ac30}-*.spec.ts` | Binary `BrowserFilePort`, dynamic Share Sheet slot, lazy `EditorShell` wiring, unit + `ac30` E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | Rehearsal UX oracle | `11/11` (`100.00%`) | Zero regression on Checks 1–10 |
| **Synthesis Speed** | 2-bar SATB WAV (`22050 Hz`) | `< 50 ms` | `< 500 ms` in headless Chromium |
| **Purity & ISP** | Playback LOC & editor ports | `~330` LOC, `15` ports | `<= 500` LOC, `15` interfaces (`<= 4` methods) |
| **Audio Quality** | Peak headroom & isolation | Peak `0.92`, `diffRms > 0.005` | Peak `<= 0.95`, `rms > 0.003`, zero `NaN` |
| **Offline Purity** | External network requests | `0` requests | Strictly zero network or HTTP `>= 400` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Implement the 44-byte RIFF/WAVE PCM16 encoder and stereo additive/formant synthesizer directly in ~`330` lines of zero-dependency TypeScript inside `web/src/playback/core/`. Avoid external audio encoder packages (`lamejs`, `ffmpeg.wasm`, `audiobuffer-to-wav`) to preserve zero runtime bundle bloat, deterministic offline execution, and `purity.test.ts` compliance.
- **Stateless Pure Core & Port Isolation (12-Factor):** Keep all audio synthesis and binary WAV encoding purely functional in `web/src/playback/core/stemExporter.ts` with zero global state, timers, or DOM coupling. Confine Blob creation, download anchor clicks, `URL.revokeObjectURL` cleanup, and UI status rendering strictly inside `web/src/editor/adapters/`.

### Explicit Out-of-Scope Guardrails

- **Not Included in Epic 4:** Compressed audio codecs (MP3, OGG, AAC), server-side audio export, offline decoding of external sample recordings via `AudioContext.decodeAudioData`, or ZIP batch packaging.
- **Strictly Untouched:** `pkg/core/**`, `cmd/**`, `web/index.html`, `web/src/editor/domain/{actions,effects,editorSession,rehearsalPolicy,rehearsalState}.ts`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.

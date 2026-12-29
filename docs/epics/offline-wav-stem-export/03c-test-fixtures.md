# 03c. Independent Test Plan & Fixtures — `offline-wav-stem-export`

> **Epic:** `offline-wav-stem-export` (Goal `free-choral-wedge`, Vertical Epic 4)  
> **Upstream Gate:** `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`) and `01-destination-document.md` (`approved_by: human`)  
> **Author:** QA Agent (Stage 3B — Black-Box Independence)  
> **Forbidden Paths Respected:** Zero reads or writes under `internal/adapters/*` or `(^|/)src/*`

## In Three Sentences

This test plan defines independent, black-box fixtures and mutant-killing checks for offline stereo WAV stem export without reading any implementation source code. It covers every acceptance criterion from `AC-1` through `AC-10`, spanning the pure RIFF/WAVE encoder, multi-mode stem DSP, browser download port, Share Sheet UI wiring, mobile fit, and end-to-end Playwright certification. Passing every oracle command here confirms the rehearsal UX goal advances cleanly from `9/11` to `11/11` with zero regressions.

## At-a-Glance Snapshot

| Dimension | Specification |
| :--- | :--- |
| **Coverage** | All `10` criteria (`AC-1` through `AC-10`), `2` bounded domains |
| **Independence** | Authored solely from `02b-epic-prd.md` and `AGENTS.md` |
| **Audio Baseline** | Stereo 16-bit PCM RIFF/WAVE, `22050 Hz`, peak `<= 0.95` |
| **Isolation Gates** | `rms > 0.003` per stem; `diffRms > 0.005` across voices |
| **Mobile Target** | `390×844`, overflow `<= 1px`, header `<= 40px`, zero jargon |
| **Goal Exit Gate** | `11/11` (`BIZWF_ORACLE_METRIC=100.00`), zero offline errors |

## Concrete Worked Verification Flow (Two-Bar Commute Pack)

1. Load *Abide With Me* (`96 BPM`, `4/4`) in a fresh browser session without pressing Play.
2. Switch to Rehearse mode and set the loop stepper to bars `1` through `2` (`5.0s` canonical slice).
3. Open **Share** and click **Full Mix** (`export-stem-full`), capturing `abide-with-me-full.wav` (`~5.4s`, `~480 KB`).
4. Click **Soprano** and then **Bass** back to back while the Share Sheet stays open.
5. Verify valid PCM16 RIFF/WAVE headers, `rms > 0.003`, Soprano-vs-Bass `diffRms > 0.005`, and re-enabled buttons.
6. Confirm zero external requests, zero console or page errors, and normal playback if Play is pressed afterwards.

---

## 1. Pure Core Encoder & DSP Fixtures (`web-playback-stem-exporter`)

### AC-1: Pure RIFF/WAVE PCM16 Encoder & Purity Cap

**Fixture inputs & expected outputs:**

| Fixture | Deterministic Input | Expected Output |
| :--- | :--- | :--- |
| `FX-01a` | `left=[0, 0.5, -0.5, 1]`, `right=[0, -0.5, 0.5, -1]`, `22050 Hz` | `60` bytes total; `44`-byte header + `16`-byte LE PCM16 data |
| `FX-01b` | `left=[NaN, Infinity, 2.5]`, `right=[-Infinity, -2.5, 0]` | Non-finite clamped to `0`; overflow clamped to int16 bounds |
| `FX-01c` | Static scan of `web/src/playback/core/stemExporter.ts` | `<= 500` lines; exports all `6` contract symbols via `index.ts` |

**Expected 44-byte RIFF/WAVE header (`FX-01a`):**

| Byte Offset | Field | Expected LE Value |
| :--- | :--- | :--- |
| `0..3` / `4..7` | ChunkID / ChunkSize | `"RIFF"` / `52` (`36 + 16`) |
| `8..11` / `12..15` | Format / Subchunk1ID | `"WAVE"` / `"fmt "` |
| `16..19` / `20..21` | Subchunk1Size / AudioFormat | `16` / `1` (PCM) |
| `22..23` / `24..27` | NumChannels / SampleRate | `2` / `22050` |
| `28..31` / `32..33` | ByteRate / BlockAlign | `88200` / `4` |
| `34..35` / `36..39` | BitsPerSample / Subchunk2ID | `16` / `"data"` |
| `40..43` | Subchunk2Size | `16` (`4` frames × `2` ch × `2` bytes) |

**Required static contract tokens (`FX-01c`):**

- Exported symbols: `encodeWav16`, `renderStemWav`, `StemExportPort`, `createPureStemExporter`, `StemExportRequest`, `StemExportResult`.
- Oracle-checked substrings present: `"RIFF"`, `"WAVE"`, `"full"`, `"spotlight"`, `"hard-solo"`, `"missing-one"`.
- Zero banned identifiers (`window`, `performance`, `document`, `editor`, `engraver`, `ScoreDTO`, `OfflineAudioContext`).

**Mutant-killing boundary cases:**

- **M1.1 (Endianness):** Big-endian header fields fail offset `4..7`, `20..35`, and `40..43` checks.
- **M1.2 (Channel math):** Mono `channels=1` or wrong `byteRate`/`blockAlign` fails header check.
- **M1.3 (NaN leak):** Unclamped `NaN` or `Infinity` fails zero-mapping assertion in `FX-01b`.
- **M1.4 (Wraparound):** Out-of-range `2.5` / `-2.5` wrapping int16 fails sign-preserving clamp check.
- **M1.5 (Purity/LOC):** Exceeding `500` lines or naming a variable `window` fails purity gate.

**SEiT oracle command:**

```bash
npm --prefix web run test -- stemExporter purity && wc -l web/src/playback/core/stemExporter.ts
```

### AC-2: Multi-Mode Stem Synthesis & Isolation

**Fixture inputs & expected outputs (`FX-02a`):**

Use a deterministic 4-part SATB `PlaybackPlan` (`2` bars, `96 BPM`, `4/4`, `sampleRate: 22050`) with distinct pitches: Soprano `C5`, Alto `G4`, Tenor `E4`, Bass `C3`.

| Fixture | Mix Request | Expected Result |
| :--- | :--- | :--- |
| `FX-02a` | `mode: "full"` | Valid stereo WAV, `rms > 0.003`, `peakLinear <= 0.95` |
| `FX-02b` | `mode: "hard-solo"` (Soprano vs Bass) | Each `rms > 0.003`; waveform `diffRms > 0.005` |
| `FX-02c` | `mode: "spotlight"` (Soprano) | Valid stereo WAV; differs from `full` and `hard-solo` |
| `FX-02d` | `mode: "missing-one"` (Soprano) | Valid stereo WAV; differs from `full` and `hard-solo` |
| `FX-02e` | `partTimbres` omitted | Falls back to family defaults without throwing |
| `FX-02f` | Asymmetric `stagePositions` | Left and right channel RMS differ measurably |
| `FX-02g` | Repeated identical call | Byte-for-byte identical `wavBytes` (deterministic) |

**Mutant-killing boundary cases:**

- **M2.1 (Collapsed mix mode):** Ignoring `mode` makes Soprano and Bass identical (`diffRms === 0`).
- **M2.2 (Missing headroom):** Skipping normalization or peaking `> 0.95` fails `peakLinear <= 0.95`.
- **M2.3 (Mono pan bug):** Copying L to R ignores `StagePositionVO` and fails `FX-02f`.
- **M2.4 (Missing timbre crash):** Omitting `partTimbres` throws instead of using presets (`FX-02e`).
- **M2.5 (Non-determinism):** Using `Math.random` or clock breaks byte equality in `FX-02g`.

**SEiT oracle command:**

```bash
npm --prefix web run test -- stemExporter
```

### AC-3: Loop Slicing, Tempo Scaling & Empty/Divisi Safety

**Fixture inputs & expected outputs:**

| Fixture | Deterministic Input | Expected Output |
| :--- | :--- | :--- |
| `FX-03a` | 4-bar score (`96 BPM`), loop bars `1–2` | `durationSec` in `5.0..5.45s` (`<= 0.45s` tail) |
| `FX-03b` | Beat-0 note with `timingOffsetUs: -250000` | Start clamped to `>= 0`; straddling note clipped |
| `FX-03c` | Loop bars `1–2` at `100%` vs `75%` rate | `durationAt75 > durationAt100 * 1.20` |
| `FX-03d` | `ssaattbb-choir`, distinct `S1`/`S2` and `T1`/`T2` | `S1` vs `S2` and `T1` vs `T2` `diffRms > 0.005` |
| `FX-03e` | Empty or rest-only 2-bar slice | `frameCount >= 64` (`>= 256` data bytes), zero `NaN` |
| `FX-03f` | `sampleRate: 8000` with high formants | Cutoffs clamped below `3600 Hz` (`0.45 * 8000`) |
| `FX-03g` | Invalid `sampleRate` (`4000`, `192000`, `22050.5`, `NaN`) | Throws / returns `ErrInvalidStemExport` |

**Mutant-killing boundary cases:**

- **M3.1 (Role collision):** Keying mix or timbre by `role` instead of `partId` breaks `S1`-vs-`S2` and `T1`-vs-`T2`.
- **M3.2 (Ignored loop):** Rendering all 4 bars (~`10s`) fails `FX-03a` upper duration bound.
- **M3.3 (Runaway tail):** Release tail exceeding `0.45s` fails `FX-03a` ceiling.
- **M3.4 (Inverted tempo):** Multiplying instead of dividing by rate shrinks `75%` duration (`FX-03c`).
- **M3.5 (Empty buffer):** Zero-frame output fails `frameCount >= 64` (`>= 100`-byte parser floor).
- **M3.6 (Nyquist blow-up):** Unclamped filter at `8000 Hz` emits `NaN` samples (`FX-03f`).

**SEiT oracle command:**

```bash
npm --prefix web run test -- stemExporter
```

---

## 2. Editor Ports, Adapters & Share Sheet Fixtures (`web-editor-stem-export-ui`)

### AC-4: ISP-Safe Binary Download Port & Adapter

**Fixture inputs & expected outputs:**

| Fixture | Deterministic Input | Expected Output |
| :--- | :--- | :--- |
| `FX-04a` | Static scan of `web/src/editor/domain/ports.ts` | Strictly `15` exported interfaces; `<= 4` methods each |
| `FX-04b` | `Uint8Array` WAV bytes (`FX-01a`), `"abide-with-me-full.wav"` | `Blob` copied via `new Uint8Array(content)`, `audio/wav` MIME |
| `FX-04c` | Plain `string` text download | Existing text download path works unchanged |
| `FX-04d` | `FakeFiles` receiving `string` and `Uint8Array` | Stores both payload types plus `mimeType` |

**Mutant-killing boundary cases:**

- **M4.1 (ISP breach):** Adding a 5th method to `BrowserFilePort` or a 16th interface fails `valueObjects.test.ts`.
- **M4.2 (Early revoke):** Synchronous `URL.revokeObjectURL` fails deferred `5000ms` timer check.
- **M4.3 (Sliced view leak):** Passing a subarray without copying via `new Uint8Array(content)` corrupts Blob bytes.

**SEiT oracle command:**

```bash
npm --prefix web run test -- valueObjects browserFileAdapter
```

### AC-5: Lazy Plan Compile & Safe Post-Export Playback

**Fixture inputs & expected outputs:**

| Fixture | Sequence | Expected State |
| :--- | :--- | :--- |
| `FX-05a` | Load score (`cachedPlan === null`), click **Full Mix** | Compiles plan lazily, downloads `.wav`, no sample prefetch |
| `FX-05b` | After `FX-05a`, press Play | `pbPlan.loadPlan` called once; reuses `cachedPlan` |
| `FX-05c` | Load new score, change preset, edit timbre, or hydrate link | Clears `cachedPlan`, `planLoadedInPlayback`, `stemStatusText` |

**Mutant-killing boundary cases:**

- **M5.1 (Null plan crash):** Exporting before first Play throws or no-ops instead of compiling.
- **M5.2 (Skipped `loadPlan`):** Reusing `cachedPlan` without `planLoadedInPlayback` breaks audio playback.
- **M5.3 (Stale cache):** Editing timbre or loading a score leaves old plan or status active.

**SEiT oracle command:**

```bash
npm --prefix web run test -- editorShell
```

### AC-6: Live Share Sheet Wiring, Filenames & Busy Guard

**Fixture inputs & expected outputs:**

| Fixture | Deterministic Input | Expected Output |
| :--- | :--- | :--- |
| `FX-06a` | `ShareSheetView` with no slot or getter | `share-audio-slot` hidden; zero export buttons |
| `FX-06b` | *Abide With Me* with a muted part; click **Full Mix** | `mode: "full"`, empty mutes, `abide-with-me-full.wav` |
| `FX-06c` | Click **Soprano** (`export-stem-part-soprano`) | `mode: "hard-solo"`, empty mutes, `abide-with-me-soprano.wav` |
| `FX-06d` | Blank or punctuation-only title (`"!!!"`) | Slug falls back to `"score"` (`score-full.wav`) |
| `FX-06e` | Concurrent double-click during slow export | `aria-busy="true"`, single render, clears in `finally` |
| `FX-06f` | Injected exporter throws error | Error in `stem-export-status`, zero `console.error` |

**Additional invariants:**

- `share-sheet` remains open across back-to-back Full and part clicks.
- `stem-export-status` exposes `role="status"` and `aria-live="polite"`.
- Dynamic `getStemExportSlot` prevents stale closure state on button clicks.

**Mutant-killing boundary cases:**

- **M6.1 (Muted full mix):** Passing rehearsal `mutedPartIds` into `full` export silences voices.
- **M6.2 (Stale slot closure):** Caching initial slot without getter freezes busy/status updates.
- **M6.3 (Duplicate render):** Missing `stemBusyTarget` guard triggers two renders on double-click.
- **M6.4 (Locked busy flag):** Throwing inside exporter without `finally` leaves buttons disabled.

**SEiT oracle command:**

```bash
npm --prefix web run test -- shareSheetView editorShell
```

### AC-7: Mobile `390×844` Fit & Zero Jargon

**Fixture inputs & expected outputs:**

| Fixture | Viewport & Score | Expected Layout Invariants |
| :--- | :--- | :--- |
| `FX-07a` | `390×844`, SATB *Abide With Me* | Overflow `<= 1px`; header `<= 40px`, `<= 6` groups |
| `FX-07b` | `390×844`, `ssaattbb-choir` (8 parts) | `.jiwa-share-sheet` scrollable (`<= 784px` max-height) |
| `FX-07c` | Visible Share Sheet copy | Zero `"Share #s="`, `"Cmd+K"`, or `"Fork to Arrange"` |

**Mutant-killing boundary cases:**

- **M7.1 (Horizontal overflow):** 8-part slot buttons widening sheet past `390px` fail `<= 1px` check.
- **M7.2 (Jargon regression):** Reintroducing `"Share #s="`, `"Cmd+K"`, or `"Fork to Arrange"` fails text ban.

**SEiT oracle command:**

```bash
npx --prefix web playwright test e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts
```

---

## 3. Unit Suite Updates, `ac30` E2E & Goal Proof Gate

### AC-8: Dedicated Unit Tests & Legacy Slot Updates

- Confirm `web/src/playback/core/__tests__/stemExporter.test.ts` covers `FX-01` through `FX-03`.
- Confirm `browserFileAdapter.test.ts`, `shareSheetView.test.ts`, and `editorShell.test.ts` pass with active audio-slot assertions where wired and default-hidden where omitted.
- Confirm `ac29-rehearsal-dock-mobile-stage-share.spec.ts` asserts `share-audio-slot` is visible with Full and per-part buttons while preserving Share link round-trip and mobile checks.

**SEiT oracle command:**

```bash
npm --prefix web run test && npx --prefix web playwright test e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts
```

### AC-9: Dedicated `ac30` Offline E2E Certification

Four mandatory scenarios in `web/e2e/ac30-offline-wav-stem-export.spec.ts`:

| Scenario | Input Setup | Hard Pass Assertion |
| :--- | :--- | :--- |
| `E2E-1` | *Abide With Me*, `1440×900`, bars `1–2`, no Play | Full, Soprano, Bass WAVs; `1.0s < dur < 20.0s`, `rms > 0.003`, `diffRms > 0.005` |
| `E2E-2` | Same score, tempo set to `75%` | Full Mix WAV duration increases `> 20%` vs `100%` |
| `E2E-3` | `ssaattbb-choir` with distinct notes in `S1`, `S2` | `s1` and `s2` WAVs valid, `diffRms > 0.005` |
| `E2E-4` | All scenarios above | `0` external requests, `0` `console.error`, `0` `pageerror`, `0` HTTP `>= 400` |

**SEiT oracle command:**

```bash
npx --prefix web playwright test e2e/ac30-offline-wav-stem-export.spec.ts
```

### AC-10: Final Goal Proof Gate & Protected-Path Audit

Run all four mandatory verification gates in sequence:

```bash
go test -race -count=1 ./pkg/core/...
npm --prefix web run typecheck
npm --prefix web run test
./scripts/goal-rehearsal-ux-oracle.sh
```

**Expected final state:**

- Go core, typecheck, Vitest, `ac29`, and `ac30` all exit `0`.
- Rehearsal UX oracle reports **`11/11` (`BIZWF_ORACLE_METRIC=100.00`)**.
- `git diff --name-only` shows zero edits inside protected paths (`pkg/core/**`, `cmd/**`, `web/index.html`, `web/src/editor/domain/{actions,effects,editorSession,rehearsalPolicy,rehearsalState}.ts`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).

---

## 4. Acceptance Criteria Traceability Matrix

| Criterion | Fixtures | Domain Owner | Verification Oracle |
| :--- | :--- | :--- | :--- |
| `AC-1` | `FX-01a..c` | `web-playback-stem-exporter` | `stemExporter`, `purity`, `wc -l` |
| `AC-2` | `FX-02a..g` | `web-playback-stem-exporter` | `npm --prefix web run test -- stemExporter` |
| `AC-3` | `FX-03a..g` | `web-playback-stem-exporter` | `npm --prefix web run test -- stemExporter` |
| `AC-4` | `FX-04a..d` | `web-editor-stem-export-ui` | `valueObjects`, `browserFileAdapter` |
| `AC-5` | `FX-05a..c` | `web-editor-stem-export-ui` | `editorShell` |
| `AC-6` | `FX-06a..f` | `web-editor-stem-export-ui` | `shareSheetView`, `editorShell` |
| `AC-7` | `FX-07a..c` | `web-editor-stem-export-ui` | Playwright `ac29` |
| `AC-8` | `AC-1..AC-7` | `web-editor-stem-export-ui` | `npm --prefix web run test` + `ac29` |
| `AC-9` | `E2E-1..4` | `web-editor-stem-export-ui` | Playwright `ac30` |
| `AC-10` | Full suite | Both domains | Go + TS + Vitest + oracle (`11/11`) |

---
goal_id: natural-sampled-orchestral-and-choir-playback
repo_slug: edCariadhy/jiwa
max_epics: 4
metric_direction: higher
---

# Natural Sampled Orchestral & Choir Playback with Hall Reverb

Upgrade `jiwa`'s audio realism beyond synthetic MIDI/oscillator tones for both choral ensembles and orchestral arrangements while preserving zero-latency startup (`< 300ms` cold boot) and full offline support.

1. **Lazy-Loaded Studio Sample Bank (`web/public/audio/studio-bank.json`, `web/src/playback/`):**
   - Preserve the existing 450 KB offline fast-boot pack (`node scripts/build-audio-pack.mjs --verify` must continue passing with zero regression).
   - Add a lazy-loaded, cache-busted (`?v=<sha256>`), open-license (CC0/MIT) **Studio Sample Bank** covering five core families: **`choir`** (SATB multi-zone vowels), **`strings`** (violin/viola/cello/contrabass), **`brass`** (horns/trumpets/low brass), **`woodwinds`**, and **`piano`** (plus organ/percussion mappings).
2. **Expressive Acoustic DSP & Stereo Hall Reverb (`web/src/playback/adapters/`):**
   - Wire a real Web Audio `ConvolverNode` (`createConvolver`) stereo concert-hall impulse response (generated deterministically or bundled CC0 IR) with dry/wet send per part mix channel.
   - Add expressive attack/release shaping, velocity-sensitive low-pass warmth, and smooth legato/crossfade transitions on `StudioSample` voice adapters, falling back instantaneously to `HybridSampleVoiceAdapter` / `SynthFallbackVoiceAdapter` before the studio bank finishes loading.
3. **Natural Offline `.wav` Stem Export (`web/src/playback/`):**
   - Upgrade offline PCM16 `.wav` stem rendering (`Full Mix`, `Spotlight`, `Isolated Solo`) so exported audio uses the active natural sampled engine + hall reverb — delivering studio-ready stems for both choir singers and downstream audio workflows.
4. **Clean Mode Toggle & Zero Regression (`web/src/editor/`, `web/e2e/`):**
   - Provide a subtle quality selector (`Fast Offline` vs. `Studio Samples`) in playback/timbre settings without violating Chrome header detox (`height <= 40px`, `.jiwa-header-control <= 6`) or external CDN zero-leak rules.

## Scope & Paths

- **Allowed:** `web/src/**`, `web/e2e/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, `docs/epics/**`
- **Forbidden:** `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Oracle:** `./scripts/goal-natural-playback-oracle.sh` (`metric_direction: higher`, 6/6 checks = 100.0%)
- **Verify:** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 4`

## Pass Bar (6/6 Deterministic Checks)

1. `check:go-core-zero-regression` — `go test -race -count=1 ./pkg/core/...` passes and `jiwa-core.wasm` stays `< 2.5 MB` gzipped.
2. `check:offline-audio-pack-and-studio-manifest` — `node scripts/build-audio-pack.mjs --verify` passes AND `web/public/audio/studio-bank.json` exists with valid license metadata and `choir`, `strings`, `brass`, `woodwinds`, `piano` families.
3. `check:orchestral-and-choir-sampler-contracts` — `web/src/playback` implements `StudioSample` bank adapter and `ConvolverNode` (`createConvolver`) reverb send with instant fallback.
4. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass (including `gate2Parity.test.ts` cold boot `< 300ms` and `ports.ts` ISP check).
5. `check:offline-wav-stem-natural-render` — `web/src/playback/__tests__/naturalStudioPlayback.test.ts` verifies non-silent RMS PCM16 `.wav` output for both SATB choir and orchestral presets.
6. `check:e2e-natural-playback-and-mode-switch` — Playwright `web/e2e/natural-playback.spec.ts` verifies Synth/Fast ↔ Studio Samples switching, playback start/stop, and zero console/network errors.

## Locked Contracts

- **Cold Boot & Offline Safety:** Never block initial app boot on studio sample downloads; lazy-load on demand or background idle with build-time `?v=<sha256>` cache busting and zero third-party CDN URLs.
- **License Hygiene:** Every bundled or generated audio asset must carry explicit CC0/MIT/permissive attribution in `studio-bank.json` and `LICENSE.txt`.

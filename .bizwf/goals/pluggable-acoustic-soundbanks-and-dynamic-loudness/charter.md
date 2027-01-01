---
goal_id: pluggable-acoustic-soundbanks-and-dynamic-loudness
repo_slug: edCariadhy/jiwa
max_epics: 5
metric_direction: higher
---

# Pluggable Acoustic Soundbanks (Studio, CC0, SoundFont) & Audible Dynamic Loudness

Deliver **audible musical dynamics** (`ppp`–`fff`, hairpins) and a **pluggable, lazily downloaded 4-mode acoustic sound architecture** in `jiwa` so users can play immediately offline and switch effortlessly between **Fast Offline**, **Studio Bank**, **CC0 Acoustic** (real curated multi-zone acoustic recordings), and **SoundFont (`.sf2`/`.sf3` remote pack + local file drop)** — without bloating `jiwa`'s entry bundle or committing multi-MB binaries into `edCariadhy/jiwa`.

## Architectural Decisions & Prerequisites

1. **Audible Dynamics First (Root Cause Fixed):**
   - Replace linear `velocity / 127` gain scaling (`6.6 dB` `p`→`ff`) with exponential musical gain `velocityToMusicalGain(velocity, maxGain)` (`0.03 + 0.97 * (v/127)^2`, yielding `>= 12 dB` `p`→`ff`, `>= 17 dB` `pp`→`ff`, `~23 dB` `ppp`→`sfz`) and velocity-modulated low-pass brightness `velocityToBrightnessScale(velocity)` + hairpin cutoff ramps across every voice renderer and WAV stem exporter.
   - Replace the dynamics-crushing `-12 dB` 4:1 compressor on `PartMixBus` with a `0.42` (`-7.5 dB`) headroom trim feeding a transparent safety peak limiter (`threshold: -2`, `knee: 4`, `ratio: 12`, `attack: 0.003`, `release: 0.08`).
   - Reference implementation already verified locally on branch `fix/musical-dynamic-gain-and-headroom` (commit `c9f7f64`).
2. **Pluggable Sound Engine Port (`web/src/playback/`):**
   - Define a narrow consumer-owned `SoundEnginePlugin` / `SoundEngineRegistry` inside `web/src/playback/` (never bloating `web/src/editor/domain/ports.ts`, which remains locked at `15` `export interface` blocks).
   - Keep `Fast Offline` (`fast-offline`) as the instant zero-download fallback, alongside `Studio Bank` (`studio-samples`), `CC0 Acoustic` (`cc0-acoustic`), and `SoundFont` (`soundfont`).
   - Every heavy engine adapter (`cc0-acoustic`, `soundfont`) MUST be dynamically imported (`import(...)`) into lazy split chunks so initial boot downloads zero extra JS and zero audio banks.
3. **External CORS Asset Host (`edCariadhy/jiwa-soundbanks`):**
   - Never commit multi-MB `.wav`/`.flac`/`.sf2`/`.sf3` binaries into `edCariadhy/jiwa` (`web/public/audio/**` is frozen in `Forbidden`).
   - Real curated CC0 recordings (e.g., Salamander Piano, VSCO2 / Philharmonia / curated CC0 Choir & Strings — **never** synthesized `Math.cos` harmonic loops!) and a curated 14-instrument MIT `.sf3` pack live on a dedicated sibling GitHub Pages host (`https://edCariadhy.github.io/jiwa-soundbanks/`, configurable via `VITE_SOUNDBANK_BASE_URL` or runtime override) which natively serves `Access-Control-Allow-Origin: *`.
   - Remote asset downloads must stream progress, verify manifest metadata, persist offline via browser Cache API, and fall back cleanly to built-in audio on network error or offline state.
   - **SoundFont local file drop:** Users can also drop or pick any local `.sf2`/`.sf3` file from disk, persisted locally in browser storage (IndexedDB / Cache API) with zero server upload.

## Scope & Paths

- **Allowed:** `web/src/**`, `web/e2e/**`, `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`, `docs/epics/**`
- **Forbidden (frozen oracle/verify/ontology/core/repo-audio):** `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/public/audio/**`
- **Oracle:** `./scripts/goal-pluggable-soundbanks-oracle.sh` (`metric_direction: higher`, 8/8 checks = 100.0%)
- **Verify (live GitHub Pages):** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 5`

## Pass Bar (8/8 Deterministic Checks)

1. `check:musical-dynamic-gain-and-headroom` — `studioExpression.ts` exports `velocityToMusicalGain` and `velocityToBrightnessScale`; `partMixBus.ts` uses `0.42` headroom trim + transparent safety limiter (`threshold: -2`, `ratio: 12`); `hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`, and `stemExporter.ts` all route through `velocityToMusicalGain`; unit tests verify `>= 12 dB` (`p`→`ff`) and `>= 17 dB` (`pp`→`ff`) dynamic span plus hairpin LPF cutoff ramp.
2. `check:pluggable-sound-engine-registry` — `web/src/playback/` defines a pluggable sound-engine registry supporting all 4 engine IDs (`fast-offline`, `studio-samples`, `cc0-acoustic`, `soundfont`) via dynamic `import(...)` (zero eager import in `web/src/main.ts`), while `web/src/editor/domain/ports.ts` stays at `15` `export interface` blocks.
3. `check:lazy-soundbank-loader-and-cache` — Implements a manifest-driven lazy soundbank loader targeting a configurable static CORS base URL (defaulting to `https://edCariadhy.github.io/jiwa-soundbanks/`), supporting progress callbacks, Cache API persistence, manifest validation, and clean offline/HTTP-error fallback without unhandled rejections.
4. `check:cc0-acoustic-engine-adapter` — Implements the lazy-loaded `cc0-acoustic` multi-zone sample playback adapter consuming real multi-velocity / multi-pitch manifest entries, routed through `velocityToMusicalGain` + `velocityToBrightnessScale` + shared `PartMixBus`, with deterministic Vitest coverage.
5. `check:soundfont-sf2-sf3-and-local-drop` — Implements the lazy-loaded `soundfont` engine adapter supporting both lazy-fetched curated `.sf2`/`.sf3` packs and local client-side `.sf2`/`.sf3` file drop/upload persisted in local browser storage (IndexedDB/Cache API, zero server upload), routed through `velocityToMusicalGain` + `PartMixBus`, with deterministic Vitest coverage.
6. `check:ui-sound-engine-switcher-and-dropzone` — Exposes mode controls (`[data-testid="sound-engine-mode-fast-offline"]`, `[data-testid="sound-engine-mode-studio-samples"]`, `[data-testid="sound-engine-mode-cc0-acoustic"]`, `[data-testid="sound-engine-mode-soundfont"]`), local SoundFont file input (`[data-testid="soundfont-local-file-input"]`), and download/fallback status indicator (`[data-testid="soundbank-status"]`) with persisted preference (`localStorage`).
7. `check:bundle-budget-ontology-and-tests` — `go test -race -count=1 ./pkg/core/...`, `docs/ontology.cue` validation, `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` all pass with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks).
8. `check:e2e-pluggable-sound-engines-and-fallback` — Playwright `web/e2e/pluggable-sound-engines.spec.ts` boots offline with zero upfront soundbank fetches, switches across all 4 engines (serving local fixture manifests/banks via Playwright route interception + uploading a local fixture `.sf2` via `[data-testid="soundfont-local-file-input"]`), verifies graceful fallback banner on simulated HTTP 503/offline failure, plays back with zero console/page/unhandled errors.

## Canonical Stable UI & Engine Contracts

- Engine IDs: `"fast-offline"` | `"studio-samples"` | `"cc0-acoustic"` | `"soundfont"`
- Default remote manifest base URL: `https://edCariadhy.github.io/jiwa-soundbanks/` (overridable via `import.meta.env.VITE_SOUNDBANK_BASE_URL` or test hook)
- Stable UI `data-testid` hooks:
  - `sound-engine-mode-fast-offline`
  - `sound-engine-mode-studio-samples`
  - `sound-engine-mode-cc0-acoustic`
  - `sound-engine-mode-soundfont`
  - `soundfont-local-file-input`
  - `soundbank-status`
- Audio authenticity guardrail: CC0 and SoundFont packs hosted externally in `edCariadhy/jiwa-soundbanks` must be human-curated real acoustic recordings / MIT SoundFont subsets (verified by Edgar before publishing live); E2E specs use tiny deterministic fixture stubs intercepted locally so CI stays 100% offline and fast.

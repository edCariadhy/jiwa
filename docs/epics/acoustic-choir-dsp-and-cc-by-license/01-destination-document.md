# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

Real human choral soundbanks (`thepok/epic-choir`, derived from VocalSet under `CC-BY-4.0`) currently fail or sound unnatural in Jiwa's remote soundbank engines (`cc0-acoustic` and `soundfont`) due to three verified playback-layer issues:

1. **License allowlist blocks permissive `CC-BY-4.0` real human choir packs:** `web/src/playback/core/soundbankManifest.ts` (`ALLOWED_LICENSES`) rejects `"CC-BY-4.0"`, preventing `edCariadhy/jiwa-soundbanks` v2 from shipping real 20-singer SATB VocalSet choir samples (commercial use and redistribution allowed with attribution).
2. **Sawtooth-synth DSP degrades real recorded acoustic voices:**
   - In `web/src/playback/core/cc0AcousticCatalog.ts` (`Cc0NoteExpression.forNote`), when `PartTimbrePlan` is present, `timbreVo.computeBrightnessFilter(freq)` uses the oscillator synth recipe's `lpfMult` (`5.0` for `choir-aah`), applying a ~650–800 Hz lowpass cutoff to Bass/Tenor notes that strips human vocal formants (`1100–3200 Hz`). Acoustic sample voices should anchor brightness on `StudioExpressionProfile` (matching `SoundFontNoteExpression.forNote`) and respect user `brightnessPct` without applying synth-oscillator `freq * lpfMult` choking.
   - In `web/src/playback/adapters/cc0AcousticEngine.ts` and `web/src/playback/adapters/soundfontEngine.ts`, default timbre presets (`choir-aah`, `choir-ooh`, `bowed-strings`, etc.) attach an immediate `t=0` constant-rate sine pitch LFO (`±12 cents` at `5.2 Hz`) to real recorded samples that already carry natural choral/ensemble vibrato and chorus, causing a mechanical warble. Acoustic sample and SoundFont renderers should not apply artificial synth vibrato LFOs to recorded vocal/acoustic samples (or keep sample playback clean of default synth-preset LFOs unless explicitly elevated).
3. **Permanent manifest caching prevents soundbank pack upgrades (`v1 -> v2`):** `Cc0AcousticEngine` and `SoundfontEngine` call `soundbankLoader.loadManifest(...)` without `bypassCache: true`, so `LazySoundbankLoader` caches `cc0/manifest.json` and `soundfont/manifest.json` indefinitely in `jiwa-soundbanks-v1`. Returning browsers would stay pinned to v1 even after v2 publishes. Manifest fetches should bypass Cache API (or revalidate network-first with cache fallback when offline) while keeping binary audio assets (`.ogg`, `.sf3`) cached under versioned URLs (`v1/`, `v2/`).

## Acceptance & Verification

- `ALLOWED_LICENSES` in `web/src/playback/core/soundbankManifest.ts` permits `"CC-BY-4.0"` (preserving rejection of NC/SA/unrecognized licenses).
- `Cc0NoteExpression.forNote` preserves vocal formants on low/mid pitches (`>= 2400 Hz` default cutoff for `choir-aah` at Bass C3 `midi=48`, `vel=80`) while still responding monotonically to `brightnessPct` and velocity hairpins.
- `Cc0AcousticEngine` and `SoundfontEngine` do not attach robotic `t=0` sine pitch LFOs to default acoustic/choir presets; recorded human choral samples play naturally without mechanical warble.
- Manifest fetches (`cc0/manifest.json`, `soundfont/manifest.json`) fetch fresh manifests when online (`bypassCache: true` with safe offline fallback or network-first manifest refresh) while binary assets remain cached in Cache API.
- `npm run typecheck` and `npm test` in `web/` pass with updated unit tests covering `CC-BY-4.0`, acoustic vocal LPF formant preservation, clean vibrato handling, and manifest refresh behavior.

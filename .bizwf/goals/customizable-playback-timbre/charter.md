---
goal_id: customizable-playback-timbre
repo_slug: edCariadhy/jiwa
max_epics: 8
---

# Full-stack customizable playback timbre in jiwa

Deliver **complete, full-stack customizable playback timbre** across `jiwa` — spanning the canonical Go AST (`pkg/core/score`), undoable editing commands, deterministic playback compilation (`pkg/core/playback`), lossless MusicXML import/export round-trip (`pkg/core/musicxml`), CLI & WASM bridge (`cmd/`), built-in Web Audio DSP timbre/formant/envelope/vibrato synthesis (`web/src/playback`), and Rehearse/Arrange UI with custom user presets persisted in both the score AST and `localStorage` (`web/src/editor`).

## Scope & Paths

- **Allowed:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden (frozen oracle/verify/corpus/ontology):** `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Oracle:** `./scripts/goal-timbre-oracle.sh` (`metric_direction: higher`, 12 checks = 100.0% pass bar)
- **Verify (live GitHub Pages):** `./scripts/goal-verify.sh` — waits for `Deploy to GitHub Pages` (`deploy.yml`) on `HEAD` when present, then runs headless Playwright Chromium smoke checks directly against `https://edcariadhy.github.io/jiwa/` with zero console, page, or HTTP >= 400 errors.
- **Budget:** `max_epics: 8`

## Pass Bar (12/12 Deterministic Checks)

1. `check:ast-timbre-schema` — `SetPartTimbre` replay on `demoAbideWithMe.json`, JSON round-trip + `validate`, undo/redo fidelity, rejection of unknown `presetId` and out-of-range integer shaping (`brightnessPct: 150`, `attackMs: -5`), and zero `float64` in non-test `pkg/core/score/*.go` and `pkg/core/musicxml/*.go`.
2. `check:ast-custom-presets` — `SaveCustomTimbre` + `SetPartTimbre` (`custom:velvet-choir`), `DeleteCustomTimbre` maintaining score validity (no dangling refs), undo restoring the custom preset, and `validate` rejecting dangling `custom:does-not-exist`.
3. `check:preset-catalog-coverage` — All 14 mandatory curated built-in preset IDs validate and compile playback cleanly.
4. `check:playback-plan-timbre-compilation` — Byte-identical deterministic `compile-playback --no-humanize` output with resolved `partTimbres` and `TimedEvent.instrument` updated to match each part's chosen timbre family.
5. `check:musicxml-timbre-roundtrip` — `export-xml` emits standard MIDI programs (`74`, `54`, `46`) and preserves exact `presetId` + integer `shape` across re-import with zero `WarnUnsupportedElement` warnings; importing external `<midi-program>74</midi-program>` and `<midi-program>5</midi-program>` resolves to `flute` and `electric-piano`.
6. `check:corpus-zero-regression` — `go test -count=1 ./pkg/core/...` passes, `web/public/demos/happy-birthday.jiwa.json` validates + compiles, and 4 representative corpus scores (`bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `weber-concertino-clarinet.mxl`, `joplin-maple-leaf-rag.mxl`) import, validate, and compile playback cleanly.
7. `check:wasm-build-and-contracts` — `GOOS=js GOARCH=wasm` build succeeds with `gzip -9` size `< 2.5 MB` (2,621,440 bytes), and `web/src/contracts/` defines `PartTimbre`, `TimbreShape`, `CustomTimbrePreset`, `SetPartTimbre`, `SaveCustomTimbre`, and `DeleteCustomTimbre`.
8. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass, with dedicated `*timbre*.test.ts` suites in both `web/src/playback/` and `web/src/editor/`.
9. `check:web-playback-timbre-dsp` — All 14 built-in preset IDs, DSP shaping parameters (`brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `warmthPct`, `vowelMorphPct`), LFO vibrato modulation, and multi-vowel formant profiles are wired into `web/src/playback/` and `web/src/contracts/playback.ts`.
10. `check:web-editor-timbre-controls` — `web/src/editor/` dispatches `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, exposes all stable `data-testid` hooks below, and persists custom presets to `localStorage`.
11. `check:web-e2e-timbre-controls-playback` — Headless Playwright check against a fresh temp bundle: load `Abide With Me (Demo)`, open Timbre panel, switch preset to `flute`, adjust brightness and vibrato depth sliders, play/stop via `Space`, undo via `Control+z` verifying preset reverts, zero console/page/HTTP >= 400 errors.
12. `check:web-e2e-timbre-custom-preset-persistence` — Headless Playwright check: save custom preset `"Warm Rehearsal"`, select it, reload page, load Demo, reopen Timbre panel, and assert `"Warm Rehearsal"` persisted in `[data-testid="timbre-preset-select"]` with zero runtime errors.

## Canonical Wire & Schema Contracts

> **Purity & Exact Arithmetic:** Zero `float64` anywhere in `pkg/core/score` or `pkg/core/musicxml` (per `docs/ontology.cue`). All shaping parameters are bounded integers.

### Score AST (`pkg/core/score`)

- On `score.Part`: `Timbre *PartTimbre` (`json:"timbre,omitempty"`). Backward compatible: `nil` means the part role's canonical default preset.
- On `score.Score`: `CustomTimbres []CustomTimbrePreset` (`json:"customTimbres,omitempty"`).

```go
type TimbrePresetID string

type PartTimbre struct {
    PresetID TimbrePresetID `json:"presetId"`          // built-in ID or "custom:<id>"
    Shape    *TimbreShape   `json:"shape,omitempty"`
}

type CustomTimbrePreset struct {
    ID           string         `json:"id"`               // [a-z0-9][a-z0-9-]{0,39}
    Name         string         `json:"name"`             // non-empty display label
    BasePresetID TimbrePresetID `json:"basePresetId"`     // valid built-in preset ID
    Shape        *TimbreShape   `json:"shape,omitempty"`
}

type TimbreShape struct {
    BrightnessPct       *int `json:"brightnessPct,omitempty"`       // 0..100
    AttackMs            *int `json:"attackMs,omitempty"`            // 1..500
    ReleaseMs           *int `json:"releaseMs,omitempty"`           // 10..2000
    VibratoDepthCents   *int `json:"vibratoDepthCents,omitempty"`   // 0..50
    VibratoRateTenthsHz *int `json:"vibratoRateTenthsHz,omitempty"` // 0..100 (0.0..10.0 Hz)
    WarmthPct           *int `json:"warmthPct,omitempty"`           // 0..100
    VowelMorphPct       *int `json:"vowelMorphPct,omitempty"`       // 0..100
}
```

### 14 Mandatory Curated Built-In Preset IDs

Optional extras (e.g., `soft-brass`, `reed-organ`, `celesta-bell`, `warm-sine`) may also be added.

- **Vocal (4):** `choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`
- **Keyboard (3):** `grand-piano`, `felt-piano`, `electric-piano`
- **Strings (2):** `bowed-strings`, `pizzicato-strings`
- **Woodwind (3):** `clarinet`, `flute`, `oboe`
- **Brass (1+):** `french-horn`
- **Organ (1+):** `pipe-organ`

### Undoable Commands (`pkg/core/score`)

- `SetPartTimbre` (`SetPartTimbreCommand`):
  `{ "type": "SetPartTimbre", "partId": "...", "timbre": { "presetId": "...", "shape": { ... } } | null }`
- `SaveCustomTimbre` (`SaveCustomTimbreCommand`):
  `{ "type": "SaveCustomTimbre", "preset": { "id": "...", "name": "...", "basePresetId": "...", "shape": { ... } } }`
- `DeleteCustomTimbre` (`DeleteCustomTimbreCommand`):
  `{ "type": "DeleteCustomTimbre", "id": "..." }` — keeps the score valid by detaching/resetting any part referencing `"custom:<id>"` (to its `basePresetId` or `nil`); `Undo` restores both the custom preset and referencing parts cleanly.

Validation rules:
- Unknown built-in `presetId` or dangling `"custom:<id>"` fails `Validate()`.
- Any out-of-range integer shaping field (e.g., `brightnessPct: 150`, `attackMs: -5`, `releaseMs: 5` or `2500`, `vibratoDepthCents: 60`, `vibratoRateTenthsHz: 120`, `warmthPct: -1`, `vowelMorphPct: 101`) fails `Validate()`.
- Note: implementations using value `int` fields (with `0` = preset default) are acceptable if negative and above-max values fail `Validate()`, though `*int` pointers are preferred so `0` is distinguishable from "unset".

### Playback Plan (`pkg/core/playback`)

- `Plan` exposes `PartTimbres` (`json:"partTimbres,omitempty"`) — either a slice of `{ partId, presetId, basePresetId, instrument, brightnessPct, attackMs, releaseMs, vibratoDepthCents, vibratoRateTenthsHz, warmthPct, vowelMorphPct }` or a map keyed by `partId` — deterministically resolved for every part in the score.
- `TimedEvent.Instrument` reflects the part's resolved timbre instrument family (e.g., `flute` -> `woodwind`, `pizzicato-strings` -> `strings`).

### MusicXML Round-Trip (`pkg/core/musicxml`)

- Export emits standard `<score-instrument>` + `<midi-instrument><midi-program>` matching the resolved timbre preset:
  - `grand-piano`: `1`, `felt-piano`: `1`, `electric-piano`: `5`, `pipe-organ`: `20`, `bowed-strings`: `49` (or `41`–`43`), `pizzicato-strings`: `46`, `choir-aah`: `53`, `choir-ooh`: `54`, `choir-eeh`: `53`, `choir-hum`: `53`, `french-horn`: `61`, `oboe`: `69`, `clarinet`: `72`, `flute`: `74`.
- Export preserves exact preset ID (including `custom:<id>`) + integer `TimbreShape` across export -> re-import with zero `WarnUnsupportedElement` warnings (e.g., via `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:...">`).
- Import maps `<midi-program>` (e.g., `74` -> `flute`, `5` -> `electric-piano`, `46` -> `pizzicato-strings`, `54` -> `choir-ooh`) and restores `jiwa:timbre:*` metadata cleanly.

### Web UI Stable Test Hooks (`web/src/editor`)

- `[data-testid="timbre-trigger"]` — button opening the Timbre panel/drawer in Rehearse/Arrange UI
- `[data-testid="timbre-panel"]` — visible container for per-part timbre controls
- `[data-testid="timbre-preset-select"]` — `<select>` listing built-in presets + saved custom presets as `<option value="...">`
- Sliders (`<input type="range">`):
  - `[data-testid="timbre-slider-brightness"]`
  - `[data-testid="timbre-slider-attack"]`
  - `[data-testid="timbre-slider-release"]`
  - `[data-testid="timbre-slider-vibrato-depth"]`
  - `[data-testid="timbre-slider-warmth"]`
  - `[data-testid="timbre-slider-vowel-morph"]`
- `[data-testid="timbre-reset-btn"]` — resets active part timbre to default
- Custom preset controls:
  - `[data-testid="timbre-save-custom-name"]` (`<input type="text">`)
  - `[data-testid="timbre-save-custom-btn"]` (`<button>`)
- Custom presets are persisted in both the score AST (`SaveCustomTimbre`) and `localStorage` so they survive page reload.

## Recommended Vertical Epic Decomposition

1. **Core AST Timbre Schema, 14+ Built-In Catalog, Custom Presets & Undoable Commands** (`pkg/core/score`, `cmd/jiwa-cli`).
2. **Deterministic Playback Compiler Timbre Resolution & MusicXML Timbre Round-Trip** (`pkg/core/playback`, `pkg/core/musicxml`).
3. **WASM Bridge, TypeScript Contracts & Web Audio DSP Timbre Engine** (`web/src/contracts`, `web/src/playback`, `cmd/jiwa-wasm`) — curated preset recipes, ADSR, LPF brightness, LFO vibrato, warmth detune, multi-vowel vocal formant morphing, live hot-swap & audition.
4. **Web Editor Timbre Controls, Shaping Sliders, Custom Preset Library (`localStorage` + AST), Undo/Redo & E2E Tests** (`web/src/editor`, `web/e2e`).

## Architectural Invariants

- Follow `AGENTS.md` and `docs/ontology.cue` (do **not** modify `docs/ontology.cue`).
- Keep `pkg/core/**` **pure stdlib Go** (`INV-CORE-PURE`, `INV-PLAYBACK-PURE`, `INV-MUSICXML-PURE`).
- Use exact rational beat arithmetic (`measure.Fraction`) and bounded integer shaping parameters — zero `float64` in `measure`, `note`, `score`, `lint`, `dsl`, or `musicxml`.
- Keep all playback synthesis local to built-in Web Audio APIs with zero external network dependencies.
- Preserve Gate #2 WASM payload budget (`gzip -9 jiwa-core.wasm < 2.5 MB`).

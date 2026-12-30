# jiwa Roadmap

## In Three Sentences

Browser-based music editors often feel sluggish, hide behind heavy servers, or lock musicians into rigid desktop workflows. `jiwa` delivers a fast, client-heavy open-source score editor backed by a pure symbolic core compiled to WebAssembly, designed to serve choral and ensemble rehearsals with zero server overhead. Future milestones expand rehearsal sharing, pluggable notation lenses, and clean extension slots while keeping the core strictly notation-agnostic and local-first.

## At a Glance

| Dimension | Direction |
|---|---|
| Runtime model | Client-heavy browser app (Go WASM core, Verovio, Web Audio) |
| Semantic core | Pure rational-beat AST, ensemble and transposition agnostic |
| Primary workflow focus | Fast keyboard editing, expressive playback, choir rehearsal prep |
| Interchange formats | `.jiwa.json`, MusicXML (`.musicxml`, `.mxl`), shareable links |
| Extension model | Narrow overlay and provider ports outside `pkg/core` |
| License | `AGPL-3.0-only` (see [LICENSE](../LICENSE)) |

## Worked Example: From Import to Rehearsal Link

1. A choir director opens `jiwa` in the browser with zero account setup and drops an existing `.mxl` score onto the canvas.
2. The Go WASM core validates every bar with exact rational timing while Verovio engraves clean multi-part staves locally.
3. The director adjusts vocal timbre presets, tweaks a dynamic marking from the keyboard, and solos Alto with Spotlight playback.
4. One click exports a shareable rehearsal link or voice-isolated practice audio so singers can rehearse their part on mobile.

## Shipped Foundations

All core symbolic, engraving, client-side audio, and rehearsal-sharing milestones below are merged on `main`:

| Milestone | Key Capabilities |
|---|---|
| Single-score MVP | Keyboard-first entry, rational beats, Verovio engraving, Web Audio playhead, undo/redo |
| Multi-part choir & links | Multi-part sync, clefs, dynamics, lyrics, Mute/Solo/Spotlight, rehearsal link codec |
| Expressive notation | Polyphonic chords, 4 voices per staff, articulations, fermatas, grace notes, tuplets, repeats |
| Ensemble & transposition | Generic instrument catalog, written vs. sounding transposition, `.mxl` browser import |
| Customizable timbre DSP | Core timbre schema, MusicXML persistence, Web Audio vocal/instrument formant shaping |
| 8-voice divisi (`SSAATTBB`) | First-class `ssaattbb-choir` preset (`S1..B2`), collision-free divisi link focus, 12-staff spotlight, `1–9` shortcuts |
| Studio onboarding & moods | Asymmetric first-run audition hero, offline-first Indigo 2026 default theme with Lilac/Pop moods, beat-clicking playhead |
| Mobile rehearsal & stem export | Touch-first rehearsal dock (`390×844`), 2D choir stage popover, loop range stepper & rep counter, Share Sheet, offline PCM16 `.wav` stem export (`Full Mix`, `Spotlight`, `Isolated Solo`) |
| Pluggable ensemble rule packs | Selectable `choral` (default), `strings`, `keyboard`, `none`, and validated custom JSON rule packs across `pkg/core/lint`, `jiwa-cli`, `jiwa-wasm`, and the Arrange-only linter rail with click-to-jump diagnostics |
| Engraved score header & tempo | MuseScore-style sheet header directly above Measure 1 (centered serif title, right-aligned italic composer, engraved SVG quarter-note tempo mark `= BPM`) with inline Arrange editing and read-only Rehearse presentation |

## Upcoming Open-Source Milestones

### 1. Optional Notation Lenses (`notasi-angka`)

- **Pluggable numbered-notation renderer:** Deliver Indonesian numbered musical notation (*notasi angka*) as an optional lens over the exact same semantic AST.
- **Zero core bloat:** Keep alternate notation lenses opt-in with zero default toolbar footprint for Western-staff users.

### 2. Open Extension Ports (Overlays & Audition)

- **Ghost-note diff overlay:** Translucent preview layer on the score canvas with A/B playback audition (Original vs. Proposed) before applying typed Commands.
- **Bar-level review & rehearsal overlays:** Narrow read-only UI slots for external providers or plugins to attach bar-level review flags, cropped source comparisons, or rehearsal heatmaps without mutating `pkg/core` directly.
- **Provider-agnostic contracts:** Keep external integrations strictly behind narrow TypeScript and JSON Command ports outside pure `pkg/core`.

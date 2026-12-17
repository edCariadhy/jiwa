# 01. Destination Document — `single-score-mvp`

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Workflow Track:** `--type swe` (multi-domain architecture: `score-core`, `engraver`, `playback`, `editor-ui`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`

---

## Essential Problem & Outcome

### The Problem
Musicians, arrangers, and future AI-assisted notation workflows lack a calm, fast, web-native score editor that treats musical semantics as a first-class, deterministic data model rather than a tangled DOM/canvas drawing tree. Existing desktop tools (Sibelius, MuseScore, Dorico) are heavy native installs with opaque internal models, while lightweight web notation demos either lack keyboard-first entry speed, break rhythmic bar invariants with floating-point beats, or tightly couple UI state to rendering internals.

### Target Outcome & Exit Criterion
Deliver a complete, playable, single-voice treble-staff score editor under `jiwa`'s **Option B** architecture (`pkg/core` in Pure Go compiled to WASM + native CLI, `web/` in TypeScript, and delegated Western staff engraving behind a narrow `Engraver` port):

- **Measurable Exit Criterion:** A musician on a standard laptop keyboard (no numpad required) can enter an 8-bar melody (*Happy Birthday*, 3/4 time with pickup/anacrusis or leading-rest entry) purely from the keyboard in **under 60 seconds**, see a cleanly engraved staff with accurate beaming and accidentals, press `Space` to hear Web Audio piano playback with a smoothly synchronized moving playhead, undo/redo every edit cleanly (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`), and save/reload the exact score as `.jiwa.json` with zero data loss.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Separation of Concerns:** `pkg/core` (Go) owns the notation-agnostic semantic AST, exact rational `Fraction` arithmetic (zero floating-point beats), validated Command/Inverse mutation engine, and pure `PlaybackCompiler`. `web/` (TypeScript) never mutates the AST directly; all edits dispatch typed Commands.
2. **Stable Structural IDs:** Every structural node (`measureId`, `voiceId`, `eventId`) has a deterministic, stable ID so `Map<eventId, BBox>` hit-testing, playhead tracking, and future Epic 2–4 extensions (SATB, agentic diffs, *notasi angka*) work without AST redesign.
3. **Delegated Engraving Only:** Western staff engraving is strictly delegated behind `Engraver: Score -> RenderedSVG + Map<eventId, BBox>` (Verovio WASM or VexFlow). Zero custom staff-engraving engine code.
4. **Hot-Path Boundary Hygiene:** JS-to-WASM calls occur only on discrete user commands (note/rest entry, navigation/mutation, load/save, playback compilation) — never on 60fps playhead animation frames or pointer hover hit-testing.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: This is a greenfield vertical MVP delivering an interactive browser-based music editor backed by a Go/WASM semantic core. Offline research alone cannot satisfy the playable exit criterion; full engineering implementation across four bounded domains is required.
- **`fe_needed: true`**: Interactive score viewport, SVG overlay (beat cursor, selection highlight, moving playhead), keyboard input controller, and Web Audio playback UI are core to the epic.
- **`state_diagram_needed: true`**: Opt-in justified by three coupled stateful lifecycles that cause subtle race conditions if left implicit:
  1. **Editor Interaction Modes:** `Navigate` <-> `NoteEntry` <-> `Playing` <-> `Paused` (e.g., keypresses during playback must deterministically pause or reject edits without corrupting cursor state).
  2. **Web Audio Lifecycle:** `Suspended` -> (user gesture) -> `LoadingSoundFont` -> `Ready` -> `Playing` / `SynthFallback`.
  3. **Document & History Lifecycle:** `Clean` -> `Dirty` -> `Undo/Redo` (branch truncation on new mutation) -> `Saved (.jiwa.json)`.

### Anti-Agreement Challenges & Unresolved Assumptions to Grill in Stage 2

Before freezing contracts in `02b-epic-prd.md` and `04a-trd-i-c4.md`, the Research Council **must** challenge and resolve five high-risk assumptions from `00-seed.md`:

1. **Verovio WASM vs. VexFlow (`Engraver` Port Risk — Highest Technical Risk)**
   - *Assumption in seed:* Either Verovio WASM (MEI -> SVG) or VexFlow will satisfy `Score -> RenderedSVG + Map<eventId, BBox>` cleanly.
   - *Challenge:* Verovio offers publication-grade engraving and native MEI `@xml:id` preservation, but introduces an AST-to-MEI serializer and a multi-megabyte WASM payload; VexFlow is lighter and direct, but manual beaming/wrapping is fragile and `eventId -> BBox` DOM tagging can break across versions.
   - *Required Decision:* Pick **one** concrete backing engine in Stage 2/4 based on empirical latency (`< 50ms` p95 re-render for 8 bars), `100%` `eventId -> BBox` hit-map fidelity, and bundle size.

2. **Anacrusis / Pickup Bar vs. Bar Auto-Rest Invariant (*Happy Birthday* Trap)**
   - *Assumption in seed:* Fixture #2 (*Happy Birthday*) mentions *"Pickup/anacrusis or 3/4-to-4/4 rhythmic structure"*, while Fixture #3 enforces strict bar auto-rest fill and `ROADMAP.md` defers dotted durations and ties to Epic 2.
   - *Challenge:* *Happy Birthday* is canonically 3/4 with a 1-beat pickup (two eighth notes). If `Measure` only allows full time-signature capacity (`3/4`), users either cannot enter a real pickup bar or must manually pad leading rests. Additionally, without dotted durations in Epic 1, the canonical *Happy Birthday* fixture must explicitly specify straight eighth notes (`1/8 + 1/8`) rather than dotted-eighth + sixteenth.
   - *Required Decision:* Decide whether Epic 1 supports an explicit optional pickup measure (`pickupDuration` / `anacrusis`) OR defines *Happy Birthday* with explicit leading rests in bar 1, and freeze the exact rhythmic transcription in `03c-test-fixtures.md`.

3. **Beat-Overflow Semantics Without Ties**
   - *Assumption in seed:* Fixture #4 says beat overflow is *"cleanly handled or rejected"*.
   - *Challenge:* "Handled or rejected" is ambiguous. Because cross-barline ties are explicitly deferred to Epic 2, silently truncating or auto-splitting notes violates user intent.
   - *Required Decision:* Recommend **strict rejection** with a typed domain error (`ErrBarOverflow`) plus non-destructive UI feedback (cursor flash/hint) while preserving 100% of bar duration invariants.

4. **Keyboard Ergonomics for the `< 60s` Exit Criterion (No Numpad Assumption)**
   - *Assumption in seed:* `1–6` duration, `A–G` pitch, `R` rest, arrow keys.
   - *Challenge:* Without **nearest-octave pitch placement** (relative to the previous note), quick octave shifts (`Shift+Up/Down` or `Cmd/Ctrl+Up/Down`), accidental toggles (`#`, `b`, `n` or chromatic step), and laptop-friendly top-row `1–6` duration mapping, entering an octave-leaping melody like *Happy Birthday* (`G4 -> G5`) will feel clunky and fail the 60-second benchmark.
   - *Required Decision:* Freeze the exact keymap (top-row `1–6` duration scale, accidental keys, octave shift, note-entry vs. navigation mode) in `02b-epic-prd.md` and `03a-wireframe.md`.

5. **Web Audio SoundFont Bundling & Headless CI Reliability**
   - *Assumption in seed:* Web Audio SoundFont playback works reliably with `Space` and passes E2E browser checks.
   - *Challenge:* Full GM `.sf2` banks are 5–30 MB and external CDN fetches cause flaky offline/CI Playwright tests.
   - *Required Decision:* Specify a locally bundled lightweight piano sampler (single-instrument subset) with a deterministic Web Audio oscillator/synth fallback for headless CI, targeting `< 300ms` cold-start playback latency after first user gesture.

### Cheapest Pre-Implementation Falsification Gates (Zero/Minimal Code)
Before fanning out SWE implementation across the 4 domains, validate the two riskiest seams:
1. **Engraver Latency & Hit-Map Gate:** Verify on a minimal 8-bar *Happy Birthday* payload that the chosen engraver (Verovio WASM or VexFlow) renders SVG in `< 50ms` p95 and exposes non-zero `DOMRect`/`BBox` entries for `100%` of AST `eventId`s (notes and rests).
2. **Go WASM Payload & Command Round-Trip Gate:** Verify standard Go (`GOOS=js GOARCH=wasm`) with exact rational `Fraction` arithmetic compiles cleanly, stays within acceptable gzipped bundle budget (`< 2 MB` gzipped), and executes a Command round-trip (`apply` + `PlaybackCompiler`) in `< 5ms`.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (Epic 1):**
- Single treble staff, single monophonic voice per measure.
- Basic time signatures (`4/4`, `3/4`, `2/4`) and basic key signatures (e.g., C, G, F, D, Bb major — exact set frozen in PRD).
- Notes, rests, accidentals (sharp, flat, natural), and exact rational durations (whole, half, quarter, eighth, sixteenth).
- Bar auto-rest invariant fill on insert/delete; deterministic beat-overflow handling.
- Sibelius-style keyboard entry, selection/cursor navigation, pitch/octave adjustment, unlimited undo/redo.
- Delegated SVG engraving with `Map<eventId, BBox>` hit-testing and SVG overlay (beat cursor, selection highlight, moving playhead).
- Pure Go `PlaybackCompiler` (`Score -> TimedEvent[]`) + thin TypeScript Web Audio piano player (`Space` play/pause).
- Versioned `.jiwa.json` save/load.

**Explicitly Out of Scope (Deferred to Epics 2–4):**
- AI agent, LLM command bar, MCP bridge, or shadow-note diffing (Epic 3).
- Multi-part / SATB staves, multi-voice polyphony, bass/alto/tenor clefs (Epic 2).
- Dotted durations, ties, slurs, dynamics, articulations, lyrics (Epic 2).
- Full MusicXML import/export (Epic 2).
- Custom Western staff engraving engine from scratch (Never).
- Indonesian numbered musical notation / *notasi angka* renderer (Epic 4 — though the AST must remain notation-agnostic so Epic 4 plugs in cleanly).
- Multi-score library, user accounts, cloud storage, or authentication.

### Planned Domain Fan-Out (Post-Design)
Once design contracts (`01-destination-document.md` through `04a-trd-i-c4.md`) are approved, implementation splits cleanly into 4 domains:
1. `score-core` (`pkg/core` in Go -> WASM + CLI)
2. `engraver` (`web/` TypeScript `Engraver` port & adapter)
3. `playback` (Go `PlaybackCompiler` + thin TS Web Audio player)
4. `editor-ui` (`web/` viewport, SVG overlay, keyboard controller, `.jiwa.json` I/O, E2E tests)

---

## Nominated Research Council Experts

`nominated_personas: [music-engraving-specialist, symbolic-music-ast-architect, web-audio-playback-engineer, notation-ux-keyboard-ergonomist]`

1. **`music-engraving-specialist`**: Evaluates Verovio WASM (MEI -> SVG) vs. VexFlow against `jiwa`'s `Engraver` port (`Score -> RenderedSVG + Map<eventId, BBox>`), benchmarking re-render latency, beaming/accidental/pickup-bar accuracy, bundle weight, and deterministic SVG `eventId` hit-mapping.
2. **`symbolic-music-ast-architect`**: Audits the pure-Go canonical AST (`Score`, `MeasureMap`, `Part`, `Staff`, `Measure`, `Voice`, `Event`), stable node IDs, exact rational `Fraction` arithmetic, bar auto-rest & pickup-bar invariants, Command/Inverse undo-redo contracts, and `.jiwa.json` forward-compatibility for Epics 2–4 (SATB, agentic diffs, *notasi angka*).
3. **`web-audio-playback-engineer`**: Designs deterministic `Score -> TimedEvent[]` compilation, Web Audio lookahead scheduling synchronized with `requestAnimationFrame` playhead interpolation over `BBox` coordinates, lightweight locally-bundled piano SoundFont delivery, and headless CI audio fallback.
4. **`notation-ux-keyboard-ergonomist`**: Audits Sibelius-style keyboard ergonomics (laptop-friendly `1–6` duration mapping, nearest-octave placement, accidental/octave shortcuts, beat-overflow feedback, and editor mode state transitions) to guarantee the `< 60s` *Happy Birthday* entry exit criterion.

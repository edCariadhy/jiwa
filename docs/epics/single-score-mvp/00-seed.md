# Epic 1 Seed: `single-score-mvp`

## 1. Objective & Exit Criterion

Build a complete, calm, single-score playable melody editor under the Option B architecture (`pkg/core` in pure Go -> WASM + CLI, `web/` in TypeScript, delegated engraving).

**Exit Criterion:** A musician can enter an 8-bar melody (e.g., *Happy Birthday*) purely from the keyboard in under 60 seconds, view a cleanly engraved staff, press `Space` to hear Web Audio playback with a moving playhead, undo/redo cleanly, and save/load `.jiwa.json`.

## 2. Explicit Out-of-Scope Guardrails (Epic 1)

To keep Epic 1 tightly bounded and verifiable, do **not** implement any of the following in this epic:
- AI agent, LLM command bar, or shadow-note diffing
- Multi-part / SATB staves or multi-voice polyphony
- Lyrics, slurs, dynamics, or articulations
- Full MusicXML import/export
- Custom Western staff engraving engine from scratch
- Numbered musical notation (*notasi angka*)
- Multi-score library, accounts, or authentication

## 3. Domain Seams (Contracts to Freeze in Design)

Once the interface contracts are frozen during design (`01-destination` through `04a-trd-i-c4`), implementation fans out cleanly across four bounded domains:

1. **`score-core` (`pkg/core`, Go):**
   - Canonical semantic musical AST (`Score`, `Part`, `Staff`, `Measure`, `Voice`, `Note`/`Rest`) with stable node IDs.
   - Exact rational `Fraction` beat arithmetic (zero floats).
   - Validated Command API (`apply(score, cmd) -> {score, inverse}`) enforcing bar-duration auto-rest invariants and undo/redo.
   - Pure unit, property, and golden-fixture tests (`go test -race`).

2. **`engraver` (`web/`, TypeScript adapter):**
   - Narrow `Engraver` port: `Score -> RenderedSVG + Map<eventId, BBox>`.
   - Backed by Verovio WASM (MEI -> SVG) or VexFlow.
   - Deterministic invariant: every AST `eventId` in the score maps to a valid non-zero bounding box in the hit-map.

3. **`playback` (Go compiler + thin Web Audio player):**
   - Pure `PlaybackCompiler` (`Score -> TimedEvent[]`) in `pkg/core` with deterministic timing and MIDI-pitch unit tests.
   - Thin TypeScript Web Audio SoundFont player consuming `TimedEvent[]` and driving playhead frame callbacks.

4. **`editor-ui` (`web/`, TypeScript):**
   - Calm single-sheet viewport with SVG overlay for beat cursor, selection highlight, and playback playhead.
   - Sibelius-style keyboard input (`1–6` duration, `A–G` pitch, `R` rest, arrow navigation/transposition, `Cmd/Ctrl+Z` undo/redo, `Space` play/pause).
   - `.jiwa.json` save/load and end-to-end browser verification.

## 4. Golden Test Fixtures Seed

Design-phase test fixtures (`03c-test-fixtures`) should codify at least these four deterministic scenarios:
1. **C-Major Scale:** 8 quarter notes across two 4/4 bars verifying pitch, rational beat offsets, and playback `TimedEvent` timings.
2. **Happy Birthday (8-bar melody):** Pickup/anacrusis or 3/4-to-4/4 rhythmic structure, repeated notes, and full end-to-end keyboard entry flow.
3. **Bar Auto-Rest Fill:** Inserting a quarter note into an empty 4/4 bar automatically fills the remaining `3/4` duration with valid rests.
4. **Beat-Overflow Boundary:** Attempting to insert a duration exceeding remaining bar capacity is cleanly handled or rejected without corrupting measure duration invariants.

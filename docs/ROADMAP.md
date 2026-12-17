# jiwa Roadmap

`jiwa` is built in bite-sized, independently playable vertical epics so each milestone delivers a usable musical tool before expanding scope.

## Epic 1 — `single-score-mvp` (Current Target)

- **Goal:** A complete, playable single-voice score editor driven purely from the keyboard.
- **Capabilities:** Single treble staff, 4/4 and basic key/time signatures, notes/rests/accidentals with exact rational durations, delegated staff engraving, Sibelius-style keyboard entry, Web Audio playback with synchronized moving playhead, undo/redo, and `.jiwa.json` save/load.
- **Seed:** [docs/epics/single-score-mvp/00-seed.md](./epics/single-score-mvp/00-seed.md)

## Epic 2 — `satb-choir`

- **Goal:** Multi-part choral and ensemble arranging with full musical expression.
- **Capabilities:** Multi-part vertical synchronization (SATB choir + optional piano), multi-voice engraving, different clefs (treble, bass, alto/tenor), dynamics, MIDI variation (velocity/instrument/humanization), per-part Mute/Solo playback, dotted durations, ties, slurs, lyrics, and basic MusicXML import/export.

## Epic 3 — `agentic-audition`

- **Goal:** Auditionable AI-assisted composition and arrangement.
- **Capabilities:** Token-efficient symbolic score projection for LLMs, Command-patch tool API over `pkg/core`, dual integration paths (**local agent:** `Editor <-> Rex <-> MCP <-> Score-Core`; **native LLM:** `Score-Core -> LLM Gateway` via an adapter outside pure `pkg/core`), translucent ghost/shadow note overlay for proposed edits, and A/B audio audition (Play Original vs. Play Proposed) before accepting changes.

## Epic 4 — `notasi-angka` (Optional)

- **Goal:** Native Indonesian numbered musical notation (*notasi angka*) as a second renderer over the exact same notation-agnostic semantic AST.

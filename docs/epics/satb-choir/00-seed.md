# Epic 2 Seed: `satb-choir` (Multistaff + Living Musical IDE UX)

## 1. Objective & Exit Criterion

Evolve `jiwa` from a single-voice melody editor into a **multistaff SATB choir & ensemble studio** driven by an out-of-the-box **Path A × Path C ("Living Musical IDE for Ensembles & Choirs")** UX — breaking free from Sibelius/MuseScore desktop-engraver conventions while strictly preserving `jiwa`'s Option B architecture (`pkg/core` in Pure Go -> WASM + CLI, `web/` in TypeScript, delegated Verovio WASM engraving, `0`-WASM `60fps` `rAF` playhead).

**Exit Criterion:**
1. An arranger can create or import (basic MusicXML) an 8-bar **SATB choir (+ optional piano)** piece with treble/bass/alto/tenor clefs, dotted durations, ties (including Flow Auto-Tie across barlines), slurs, dynamics, and hyphenated lyrics using **Homophonic Shadow Rhythm**, **Voicing Transforms**, or the summonable **Mini-DSL & Lyric Strip** — without navigating multi-row ribbon toolbars.
2. While arranging, `jiwa` surfaces non-blocking **inline choral linting** (tessitura strain halos and hover-revealed voice-leading hairlines) and supports **hot edit-while-looping** without stopping transport.
3. With one click (or via a serverless compressed `#s=...` **Rehearsal Link**), a choir singer enters **Rehearse Posture**, spotlights their part (other staves dimmed to `28%` visual cue context + `-11 dB` sustained **Warm Vocal Formant Pad** harmonic bed), loops a bar range with the client-side **Tempo Trainer**, adjusts the **2D Acoustic Choir Stage**, and plays back expressive MIDI-varied audio (velocity/dynamics/humanization/instrument blend) with `60fps` playhead sync.

---

## 2. Multistaff & Out-of-the-Box UX Scope (Epic 2)

### A. Multistaff Musical Semantics (Roadmap Core)
- **Multi-Part Vertical Synchronization:** SATB choir (`Soprano`, `Alto`, `Tenor`, `Bass`) plus optional `Piano` grand staff, with exact rational `Fraction` beat alignment across all parts and voices.
- **Multi-Voice Engraving & Clefs:** Treble, Bass, Alto, Tenor (and octave-transposing treble `treble-8vb` for Tenor) clefs; multiple voices per staff where needed.
- **Full Choral Expression:** Dotted durations, cross-barline and intra-bar ties, phrase slurs, dynamic markings (`pp`–`ff`, hairpins), and hyphenated syllable lyrics bound to pitched events (skipping tied continuations).
- **Expressive Playback & Interop:** Per-part velocity/dynamics shaping, subtle musical humanization, instrument selection (Crisp Piano + lightweight `< 450 KB` loop-sustained **Warm Vocal Formant Pad**), per-part Mute/Solo/Spotlight mixing, and **basic MusicXML import/export**.

### B. Out-of-the-Box UX (Path A × Path C — Beyond Sibelius/MuseScore)
1. **Chrome Detox & Continuous Canvas:**
   - Collapse Epic 1's 16-widget toolbar into a calm `36px` minimal header + **direct-clickable on-canvas score tokens** (Title, Key, Time, `♩ = BPM`) + a compact **Contextual Cursor Micro-HUD** + `Cmd+K` command palette.
   - Default to **Continuous Vertical-System Flow** (unpaginated canvas); treat A4/Letter multi-page layout strictly as Print/PDF preview.
   - Unlock **Hot Edit-While-Playing**: mutating commands dispatch during playback, recompiling `PlaybackPlan` (`< 2ms`) and hot-swapping on the next beat boundary without stopping transport.
2. **Post-Sibelius Multistaff Input & Direct Manipulation:**
   - **2D Musical Selection Algebra:** `Event` → `VerticalSlice` (beat column across SATB) → `VoicePhrase` (time span in 1 part) → `RegionBlock` (bars `M..N` across parts).
   - **Homophonic "Shadow Rhythm" Projection:** Dropping into `A`, `T`, or `B` projects Soprano's rhythmic skeleton as faint guide stems in `jiwa-overlay` so arrangers type only pitches (`A–G`) without switching durations per note, overriding duration only for passing tones.
   - **Flow Auto-Tie Across Barlines:** Entering a duration exceeding remaining bar capacity splits and ties cleanly across the barline as a single atomic `Patch` / undo step (while keeping `pkg/core` bar-capacity invariants 100% strict).
   - **Voicing as a First-Class Object:** Vertical stack entry (`C` toggle stepping `S→A→T→B` with cumulative chord preview), deterministic voicing shortcuts (`Alt+Up/Down` cycle inner voicing inversion keeping Soprano locked; `[`/`]` Close ↔ Open/Drop-2 spread; `Shift+P` Bass pedal lock).
   - **Summonable Backtick (`` ` ``) Mini-DSL & Lyric Strip:** Zero-chrome 1-line floating bar accepting pitch-duration shorthand (`g4:8 g:8 | a:4`), key-aware relative degrees, or `L: Ha-ppy birth-day` hyphenated lyrics — parsed deterministically in `pkg/core` into atomic `Command[]` batches.
3. **Arrange ↔ Rehearse Continuum:**
   - **Arrange Posture ("Silence = Good" Choral Linter):** Pure-Go `pkg/core/lint` (`< 1ms`) emitting typed `Diagnostic[]` (`eventId` pairs) rendered in `jiwa-overlay` as soft amber tessitura strain halos (e.g., Tenor `G4–A4`, Alto `< G3`) and hover-revealed dashed voice-leading hairlines (`∥5`, `∥8`, voice-crossing).
   - **Rehearse Posture:** Clickable left-margin Part Pills (`S`, `A`, `T`, `B`) activating **Part-Focus Spotlight** (focused part `100%` contrast + Crisp Piano/Vocal blend at `0 dB`; other parts `28%` opacity cue context + `-11 dB` sustained Warm Vocal Formant Pad harmonic bed; `Shift+Click` hard solo; `M` missing-one self-test mute).
   - **Bar-Range Loop, Client-Side Tempo Trainer & 2D Stage:** Drag measure numbers to pin a Loop Bracket (`75% | 90% | 100% | +5%/loop` via pure client-side rate scaling — zero AST mutation), `140×80px` **2D Acoustic Choir Stage** (`StereoPannerNode` + proximity), and serverless compressed URL-hash (`#s=...`) **Read-Only Rehearsal Links**.

---

## 3. Explicit Out-of-Scope Guardrails (Epic 2)

To keep Epic 2 tightly bounded and verifiable, do **not** implement the following in this epic:
- ***Notasi Angka* (Indonesian Numbered Musical Notation):** Strictly deferred to **Epic 4 as a pluggable Lens Extension** (zero core UI footprint when unused; preserve notation-agnostic AST and `EngraverPort` / `jiwa-overlay` seams so Epic 4 plugs in without core changes).
- **Agentic AI / LLM `Cmd+K` Ghost-Note Diffs, MCP bridge, and Cassette `TakeGroup` (`A/B/C`) branching:** Deferred to **Epic 3 (`agentic-audition`)**.
- **Explicitly Rejected UX Anti-Patterns:** Do *not* build an unbarred/barline-free sketch mode, Prezi-style infinite semantic ZUI, continuous 60fps AI/mood dials, or overlapping Git-style measure branches.
- **Custom Western Staff Engraving Engine:** Never; keep Western staff engraving delegated behind `EngraverPort` (Verovio WASM).
- **Cloud Accounts / Backend Storage:** Rehearsal links must remain 100% serverless/client-side via compressed URL hash (`#s=...`) and `.jiwa.json` / `.musicxml` local files.

---

## 4. Domain Seams (Contracts to Freeze in Design)

1. **`score-core` (`pkg/core`, Pure Go -> WASM + CLI):**
   - Multi-part `Parts[]` (`S, A, T, B, Piano`), multi-voice staves, clefs, dotted durations, ties, slurs, dynamics, lyrics, and backward-compatible `.jiwa.json` schema evolution.
   - Atomic composite `Patch` commands for Flow Auto-Tie Across Barlines, Voicing Transforms (`CycleVoicingInversion`, `SetVoicingSpread`, `TogglePedalLock`), and pure-Go Mini-DSL/Lyric parser (`pkg/core/dsl`).
   - Pure-Go choral linter (`pkg/core/lint`: `Score -> Diagnostic[]` for tessitura strain, parallel 5ths/8ves, voice crossing).
   - Basic MusicXML importer/exporter (`pkg/core/musicxml`) with round-trip golden tests.
2. **`engraver` (`web/`, TypeScript `EngraverPort`):**
   - Extend `MeiSerializer` for multi-staff `<scoreDef>`, `<staffGrp>` (choir bracket + piano brace), clefs, multi-voice `<layer>`, ties, slurs, `<dynam>`, and `<verse>/<syl>` lyrics while preserving `100%` `eventId -> EventHitBox` and `measureId -> MeasureHitBox` fidelity.
   - Continuous unpaginated system flow layout default + Print/PDF pagination option.
3. **`playback` (Go `PlaybackCompiler` + TypeScript `WebAudioPlayer`):**
   - Extend `PlaybackCompiler` (`Score -> TimedEvent[]`) with `PartID`, dynamics/velocity curve, tied-note duration merging, and deterministic humanization seed.
   - Add `< 450 KB` loop-sustained **Warm Vocal Formant Pad** alongside bundled Piano samples, per-part `GainNode`/`StereoPannerNode` bus graph (Spotlight `-11 dB` harmonic bed + 2D Acoustic Choir Stage), client-side Tempo Trainer rate scaling, and beat-boundary hot-swap during live editing.
4. **`editor-ui` (`web/`, TypeScript):**
   - Minimal `36px` header + clickable on-canvas score tokens + Contextual Cursor Micro-HUD + `Cmd+K` palette + summonable Backtick (`` ` ``) Mini-DSL/Lyric strip.
   - 2D Selection Algebra (`Event`, `VerticalSlice`, `VoicePhrase`, `RegionBlock`) + Homophonic Shadow Rhythm overlay + Inline Choral Linter projections in `OverlayProjector`.
   - Arrange ↔ Rehearse Posture toggle, clickable `S/A/T/B` Part Pills (`28%` Spotlight dimming), drag-measure Loop Bracket + Tempo Trainer, 2D Choir Stage popover, and Brotli/Deflate `#s=...` Read-Only Rehearsal Link generator/loader.

---

## 5. Golden Test Fixtures Seed

1. **4-Bar SATB Chorale (*Abide With Me* / *Old Hundredth* excerpt):** Verifies 4-part vertical alignment, treble/bass/tenor-8vb clefs, dotted half/quarter notes, dynamics, lyrics, and deterministic multi-part `PlaybackCompiler` output.
2. **Homophonic Shadow Rhythm & Flow Auto-Tie:** Verifies entering Soprano melody with cross-barline auto-tie (`Patch` atomicity + single undo), then entering Alto pitches against projected Shadow Rhythm stems with a single mid-bar eighth-note split.
3. **Voicing Transforms & Choral Linter:** Verifies `CycleVoicingInversion` (Soprano pitch invariant), `SetVoicingSpread` (`Close` ↔ `Open`), and `pkg/core/lint` flagging Tenor tessitura strain (`> G4`) and Alto–Tenor parallel 5ths with exact `eventId` pairs.
4. **MusicXML Round-Trip & Serverless Rehearsal Link:** Verifies importing a 4-bar SATB `.musicxml` score, exporting back without beat/pitch corruption, and serializing/hydrating a `#s=...&mode=rehearse&focus=alto&loop=1-4&rate=0.8` URL in read-only Rehearsal Posture.

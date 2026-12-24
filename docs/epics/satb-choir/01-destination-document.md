# 01. Destination Document — `satb-choir`

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Workflow Track:** `--type swe` (multi-domain architecture: `score-core`, `engraver`, `playback`, `editor-ui`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`

---

## Essential Problem & Outcome

### The Problem
Epic 1 (`single-score-mvp`) proved `jiwa`'s Option B foundation (Pure Go semantic AST -> WASM/CLI, delegated Verovio WASM engraving, `0`-WASM `60fps` `rAF` playhead, keyboard-first entry), but it is limited to a single monophonic treble staff with no dotted durations, ties, slurs, dynamics, lyrics, or ensemble mixing. Choral arrangers and choir directors currently have to bounce between heavy desktop engravers (Sibelius, MuseScore, Dorico) with multi-row ribbon chrome for arranging and separate MIDI/MP3 export pipelines for singer rehearsal tracks. No lightweight web-native tool unifies fast multistaff choral arranging with zero-friction, link-shareable singer rehearsal over a single deterministic symbolic AST.

### Target Outcome & Exit Criterion
Evolve `jiwa` into a **multistaff SATB choir & ensemble studio** ("Living Musical IDE for Ensembles & Choirs") while strictly preserving Option B boundaries (`pkg/core` in Pure Go -> WASM + CLI, `web/` in TypeScript, delegated Verovio WASM engraving, `0`-WASM `60fps` `rAF` playhead):

- **Measurable Exit Criterion:**
  1. **Arranging & Interop:** An arranger can create from scratch or import (basic MusicXML) an 8-bar **SATB choir (+ optional Piano)** piece with treble/bass/alto/tenor (`treble-8vb`) clefs, dotted durations, intra-bar and cross-barline ties (including atomic Flow Auto-Tie), phrase slurs, dynamics (`pp`–`ff`, hairpins), and hyphenated lyrics — using a calm `36px` header + on-canvas score tokens, **2D Selection Algebra**, **Homophonic Shadow Rhythm**, **Voicing Transforms**, or the summonable **Mini-DSL & Lyric Strip** — and export/reload cleanly via `.jiwa.json` (v1 backward-compatible) and `.musicxml`.
  2. **Live Feedback & Hot Editing:** While arranging, `pkg/core/lint` surfaces non-blocking inline choral diagnostics (tessitura strain halos and hover-revealed voice-leading hairlines) in `< 1ms`, and edits dispatched during playback recompile `PlaybackPlan` (`< 2ms`) and hot-swap on the next beat boundary without stopping transport.
  3. **Zero-Friction Rehearsal:** With one click (or by opening a serverless compressed `#s=...` **Read-Only Rehearsal Link**), a singer enters **Rehearse Posture**, spotlights their part (focused part `100%` contrast + `0 dB`; other parts dimmed to `28%` visual cue context + `-11 dB` sustained **Warm Vocal Formant Pad** harmonic bed), pins a bar-range **Loop Bracket** with client-side **Tempo Trainer** (`75% | 90% | 100% | +5%/loop`, zero AST mutation), adjusts the **2D Acoustic Choir Stage**, and hears expressive multi-part Web Audio playback with `60fps` playhead sync.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Option B Layer Boundaries & Ontology Purity:** `pkg/core` (Go) remains stdlib-only (`pure: true` in `docs/ontology.cue`, zero external imports, zero `float64` in `measure`/`note`, zero DOM/UI side effects). All new pure-Go domains (`lint`, `dsl`, `musicxml`) must register in `docs/ontology.cue` and pass `bizwf ontology check` and `go test -race -count=1 ./...`. `web/` never mutates the musical AST directly; all edits dispatch typed Commands (including atomic composite `Patch` batches) to `pkg/core`.
2. **Notation-Agnostic AST & Backward Compatibility:** Every structural node (`partId`, `staffId`, `measureId`, `voiceId`, `eventId`) retains deterministic stable IDs. Epic 1 `.jiwa.json` files must load cleanly without data loss, and the AST must remain strictly notation-agnostic so Epic 3 (`agentic-audition`) and Epic 4 (*notasi angka* lens) plug in without AST redesign.
3. **Delegated Engraving Only:** Western staff engraving remains strictly behind `EngraverPort` (`Score -> RenderedSVG + Map<eventId, BBox>` via Verovio WASM). Never build a custom Western staff engraver.
4. **Hot-Path Boundary Hygiene:** JS-to-WASM calls happen only on discrete user commands, file/link hydration, or playback compilation — never on `60fps` playhead `rAF` frames, Tempo Trainer rate interpolation, or pointer hover hit-testing.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Epic 2 delivers substantial multi-domain production software across Go/WASM (`score-core`, `playback`, `lint`, `dsl`, `musicxml`) and TypeScript (`engraver`, `playback`, `editor-ui`). Offline research alone cannot satisfy the interactive arranging, live-editing, and rehearsal exit criteria.
- **`fe_needed: true`**: Chrome Detox (`36px` header, on-canvas tokens, Micro-HUD, `Cmd+K`), continuous vertical-system canvas, 2D Selection Algebra, Homophonic Shadow Rhythm, inline linter overlays, Rehearse Posture (`S/A/T/B` Part Pills, Loop Bracket, Tempo Trainer, 2D Acoustic Choir Stage), and `#s=...` link hydration are core UI deliverables.
- **`state_diagram_needed: true`**: Opt-in is strictly justified by three coupled stateful lifecycles that will cause subtle race conditions and focus bugs if left implicit:
  1. **Posture & Input Focus Lifecycle:** `Arrange` (`Navigate` <-> `NoteEntry` <-> `ChordStack` <-> `MiniDSL/LyricStrip` <-> `CommandPalette`) <-> `Rehearse` (`FullMix` <-> `PartSpotlight(part)` <-> `HardSolo(part)` <-> `MissingOneMute(part)` | `ReadOnlyHashLink`).
  2. **Hot-Edit Playback, Loop & Tempo-Trainer Lifecycle:** `Stopped` -> `Playing` -> `HotEditPending (BeatBoundarySwap)` -> `LoopWrap (RateStep)` -> `Paused` / `Stopped`, keeping Web Audio voice handles and `60fps` `rAF` playhead synchronized without stuck or double-triggered notes.
  3. **2D Selection & Overlay Lifecycle:** `Event` <-> `VerticalSlice` <-> `VoicePhrase` <-> `RegionBlock`, coupled with Shadow Rhythm projection and non-blocking Choral Linter diagnostic hover states.

### Anti-Agreement Challenges & Unresolved Assumptions to Grill in Stage 2

Before freezing contracts in `02b-epic-prd.md` and `04a-trd-i-c4.md`, the Research Council **must** challenge and resolve six high-risk assumptions from `00-seed.md` (grounded in the actual Epic 1 codebase):

1. **Shortcut Collision Bug in Seed (`C` Key vs. Pitch `C`) & Focus-Scope Isolation (`editor-ui` Risk)**
   - *Assumption in seed:* Binding `C` to vertical chord-stack toggle, `` ` `` to Mini-DSL strip, `Alt+Up/Down` to voicing inversion, `[`/`]` to close/open spread, `Shift+P` to bass pedal, and `M` to missing-one mute will coexist cleanly with Epic 1's Sibelius-style keyboard entry.
   - *Challenge:* In Epic 1, `A–G` enters pitches directly — binding bare `C` to "vertical stack toggle" **directly collides with entering the note C**! Likewise, `Alt+Up/Down` conflicts with OS/browser behaviors on some Linux/macOS setups, and bare single-letter shortcuts (`M`, `[`, `]`) will collide with typing inside the Mini-DSL/Lyric Strip or on-canvas title editor unless focus scopes are strictly isolated.
   - *Required Decision:* Audit and freeze a 100% collision-free keymap in `02b-epic-prd.md` and `03a-wireframe.md` (never shadowing `A–G` pitch entry), with explicit focus-scope isolation between Canvas, Mini-DSL/Lyric Strip, Inline Token Editor, and `Cmd+K` Palette.

2. **Scope Density & Surface-Area Bloat Risk (Core Multistaff vs. Novel IDE Metaphors)**
   - *Assumption in seed:* Epic 2 can ship 15+ major features in one pass — multistaff SATB+Piano, multi-voice, clefs, dotted/ties/slurs/dynamics/lyrics, MusicXML import/export, Chrome Detox, Continuous Flow, Hot Edit-While-Playing, 2D Selection Algebra, Shadow Rhythm, Flow Auto-Tie, Voicing Transforms, Mini-DSL/Lyric Strip, Choral Linter, Rehearse Posture, Warm Vocal Formant Pad, Loop/Tempo Trainer, 2D Choir Stage, and `#s=...` links — without destabilizing contracts or blowing latency budgets.
   - *Challenge:* Shipping five novel interaction paradigms simultaneously alongside a foundational single-staff -> multistaff AST/engraver/playback rewrite creates high integration risk in `editor-ui` and `score-core`.
   - *Required Decision:* Freeze crisp, minimal v1 boundaries for each novel UX surface in `02b-epic-prd.md` (e.g., exact Mini-DSL grammar subset, exact Voicing Transform heuristics on diatonic/SATB chords, exact 4-bar/8-bar fixture coverage) and explicitly cut any non-essential configurability (e.g., arbitrary custom ensemble builders beyond SATB + optional Piano) so every shipped capability is rock-solid and E2E-tested.

3. **Verovio WASM Multistaff Continuous-Flow Latency & Multi-Layer Hit-Map Fidelity (`engraver` Risk — Highest Technical Risk)**
   - *Assumption in seed:* Verovio WASM can render an 8-bar SATB (+ Piano = 6 staves) score with `<verse>/<syl>`, `<dynam>`, `<tie>`, `<slur>`, and multi-voice `<layer>`s in Continuous Vertical-System Flow while keeping fast live-edit re-render latency and `100%` `eventId -> EventHitBox` + `measureId -> MeasureHitBox` fidelity.
   - *Challenge:* Epic 1's `MeiSerializer` hardcodes `score.parts[0].staves[0].measures[i].voices[0]` and a single treble `<staffDef>`. Scaling to 4–6 staves with lyrics, hairpins, and unpaginated vertical flow (`breaks: "none"` / tall virtual page) can push Verovio re-render latency past `100–250ms` per keypress, degrading live editing and complicating `BBox` extraction for multi-staff measure columns, tied note continuations, and multi-layer chords.
   - *Required Decision:* Benchmark Verovio WASM on an 8-bar SATB + Piano MEI fixture with lyrics/ties/slurs/dynamics; freeze the exact Verovio continuous-flow configuration, SVG `partId`/`staffId`/`measureId`/`eventId` hit-map schema, and p95 latency budget (`< 80ms` or coalesced frame scheduling during rapid typing/hot-edit).

4. **Cross-Barline Span Invariants, Ontology Purity & Backward Compatibility (`score-core` Risk)**
   - *Assumption in seed:* Ties (including Flow Auto-Tie), slurs, dynamics/hairpins, lyrics, clefs, and dotted durations layer cleanly onto Epic 1's `pkg/core` with `.jiwa.json` backward compatibility.
   - *Challenge:* In Epic 1, `note.Event` holds only `{EventID, Kind, Duration, Pitch}`, `Staff.Validate()` rejects any clef other than `"treble"`, and `Measure.Validate()` enforces strict bar capacity per voice. Cross-barline ties, slurs, and hairpins are **cross-event / cross-measure spans**: deleting, overwriting, or splitting an event in bar `N` can leave dangling span endpoints in bar `N+1` unless ownership and cascade-cleanup invariants are formally specified. Furthermore, `pkg/core/musicxml`, `pkg/core/dsl`, and `pkg/core/lint` must stay 100% stdlib-only (`encoding/xml`, zero external deps, zero `float64` in `measure`/`note`) and register cleanly in `docs/ontology.cue`.
   - *Required Decision:* Freeze the canonical AST representation for ties, slurs, dynamics/hairpins, lyrics (syllabic types + skipping tied continuations), and clefs (`treble`, `treble-8vb`, `alto`, `tenor`, `bass`); define dangling-span cleanup invariants on mutation; define `.jiwa.json` v1 -> v2 load compatibility; and specify `docs/ontology.cue` additions.

5. **Hot Edit-While-Playing Beat-Boundary Swap & Tempo Trainer Race Conditions (`playback` Risk)**
   - *Assumption in seed:* Mutating commands during playback recompile `PlaybackPlan` in `< 2ms` and hot-swap on the next beat boundary without stopping transport, while simultaneously supporting client-side Tempo Trainer (`75% | 90% | 100% | +5%/loop`), per-part Spotlight (`0 dB` vs. `-11 dB` harmonic bed), 2D Choir Stage stereo panning, and tied-note duration merging.
   - *Challenge:* Epic 1's `playback.Compile` walks only `Parts[0].Staves[0]`, hardcodes `Velocity: 90`, and emits fixed `StartSec` for a static plan. Hot-swapping a mutated `PlaybackPlan` mid-playback can cause orphaned/stuck `AudioBufferSourceNode`s, double-triggered notes on the swap beat, or playhead discontinuities when combined with Loop Bracket wrapping and non-1.0x Tempo Trainer rate scaling (or tempo changes edited mid-stream).
   - *Required Decision:* Freeze the deterministic hot-swap state machine (active voice release/sustain handling, beat-boundary quantization, pure client-side `rate` clock scaling over canonical `StartSec` with zero AST mutation, and tied-note coalescing in `PlaybackCompiler`), plus the `< 450 KB` Warm Vocal Formant Pad loop-sample/synthesis architecture and headless CI fallback.

6. **Serverless `#s=...` Rehearsal Link URL Length Ceiling & "Basic MusicXML" Interop Trap**
   - *Assumption in seed:* An 8-bar SATB (+ optional Piano) score compresses cleanly into a `#s=...` URL hash, and "basic MusicXML import/export" round-trips reliably.
   - *Challenge:* Raw `.jiwa.json` for 8 bars of SATB+Piano with stable IDs, lyrics, dynamics, and ties can reach `15–40 KB`; base64url-encoded compressed payloads can exceed practical browser/messenger URL limits (`~4–8 KB` in WhatsApp/Slack/mobile Safari) unless canonicalized/compacted before compression. Meanwhile, real-world MusicXML files from MuseScore/Sibelius use `<divisions>`, `<backup>`, `<forward>`, `<part-list>`, and `<transpose>` — an unspecified "basic" importer will silently drop notes or corrupt bar alignment.
   - *Required Decision:* Freeze a compact canonical URL-hash wire encoding + deterministic size ceiling (e.g., `< 4096` chars for 8-bar SATB chorale, with explicit graceful fallback to `.jiwa.json` export when exceeded) and freeze the exact MusicXML v1 supported element matrix + non-fatal warning list for unsupported tags.

### Cheapest Pre-Implementation Falsification Gates (Zero/Minimal Code)
Before fanning out SWE implementation across the 4 domains, validate the three riskiest seams:
1. **Gate 1 — Verovio Multistaff Continuous-Flow & Hit-Map Gate:** Serialize an 8-bar SATB + Piano MEI fixture (with treble/bass/tenor-8vb clefs, ties, slurs, dynamics, and hyphenated lyrics) and render in Verovio WASM continuous vertical-system flow — verify `< 80ms` p95 render latency and `100%` non-zero `BBox` resolution for every `eventId` and `measureId`.
2. **Gate 2 — Pure-Go Multistaff WASM, Hot-Swap Compile, Lint & Ontology Gate:** Verify `pkg/core` (including `lint`, `dsl`, `musicxml` with stdlib only) compiles to WASM within `< 2.5 MB` gzipped, executes `apply + PlaybackCompiler + lint` in `< 5ms` on an 8-bar SATB+Piano fixture, and passes `bizwf ontology check` + `go test -race -count=1 ./...`.
3. **Gate 3 — Serverless `#s=...` Size Ceiling & Vocal Formant Pad Budget Gate:** Verify an 8-bar SATB chorale with lyrics compresses into `< 4096` URL-hash characters with lossless read-only rehearsal hydration, and verify the loop-sustained Warm Vocal Formant Pad stays `< 450 KB` with clean loop continuity and deterministic headless CI fallback.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (Epic 2):**
- Multistaff SATB choir (`Soprano`, `Alto`, `Tenor`, `Bass`) + optional `Piano` grand staff with exact rational vertical synchronization and multi-voice staves (`voices[]`).
- Clefs: `treble`, `treble-8vb` (Tenor), `alto`, `tenor`, `bass`.
- Musical expression: dotted durations, intra-bar and cross-barline ties (including atomic Flow Auto-Tie), phrase slurs, dynamics (`pp`–`ff`, crescendo/decrescendo hairpins), and hyphenated syllable lyrics bound to pitched events (skipping tied continuations).
- Chrome Detox (`36px` minimal header, clickable on-canvas score tokens, Contextual Cursor Micro-HUD, `Cmd+K` palette) and Continuous Vertical-System Flow default (with Print/PDF pagination view).
- Multistaff input & manipulation: 2D Selection Algebra (`Event`, `VerticalSlice`, `VoicePhrase`, `RegionBlock`), Homophonic Shadow Rhythm overlay, deterministic Voicing Transforms, and summonable Backtick (`` ` ``) Mini-DSL & Lyric Strip (parsed in pure Go `pkg/core/dsl`).
- Pure-Go Choral Linter (`pkg/core/lint`: tessitura strain, parallel 5ths/8ves, voice crossing) projected non-blockingly in `jiwa-overlay`.
- Expressive multi-part playback: `PlaybackCompiler` with `PartID`, velocity/dynamics curves, tied-note coalescing, deterministic humanization, `< 450 KB` Warm Vocal Formant Pad + Piano samples, per-part `GainNode`/`StereoPannerNode` bus, and beat-boundary Hot Edit-While-Playing.
- Rehearse Posture: `S/A/T/B` Part Pills (`28%` visual dim + `-11 dB` harmonic bed Spotlight, `Shift+Click` hard solo, Missing-One mute), drag-measure Loop Bracket + client-side Tempo Trainer (`75% | 90% | 100% | +5%/loop`), `140×80px` 2D Acoustic Choir Stage, and serverless compressed `#s=...` Read-Only Rehearsal Links.
- Backward-compatible `.jiwa.json` load/save and bounded MusicXML import/export (`pkg/core/musicxml`).

**Explicitly Out of Scope (Deferred or Rejected):**
- ***Notasi Angka* (Indonesian Numbered Musical Notation):** Strictly deferred to **Epic 4** as a pluggable Lens Extension (zero core UI footprint in Epic 2; preserve notation-agnostic AST and `EngraverPort`/`jiwa-overlay` seams).
- **Agentic AI / LLM `Cmd+K` Ghost-Note Diffs, MCP bridge, and Cassette `TakeGroup` (`A/B/C`) branching:** Strictly deferred to **Epic 3 (`agentic-audition`)**.
- **Rejected UX Anti-Patterns:** Unbarred/barline-free sketch mode, Prezi-style infinite semantic ZUI, continuous 60fps AI/mood dials, and overlapping Git-style measure branches.
- **Custom Western Staff Engraving Engine:** Never; keep Western staff engraving delegated behind `EngraverPort` (Verovio WASM).
- **Cloud Accounts, Backend Storage, or Collaborative Sync:** Rehearsal links remain 100% serverless/client-side via `#s=...` and local `.jiwa.json` / `.musicxml` files.
- **Arbitrary Full-Orchestra Score Setup / Complete MusicXML 4.0 Spec:** Epic 2 targets SATB (+ optional Piano) and a explicitly documented, deterministic MusicXML v1 subset.

### Planned Domain Fan-Out (Post-Design)
Once design contracts (`01-destination-document.md` through `04a-trd-i-c4.md`) are approved, implementation splits cleanly across 4 domains:
1. `score-core` (`pkg/core` in Go -> WASM + CLI, including `lint`, `dsl`, `musicxml`)
2. `engraver` (`web/` TypeScript `EngraverPort` & multistaff `MeiSerializer` + continuous flow)
3. `playback` (Go `PlaybackCompiler` + TS `WebAudioPlayer` Spotlight/Stage/Tempo-Trainer/Hot-Swap)
4. `editor-ui` (`web/` Chrome Detox, 2D Selection, Shadow Rhythm, Voicing/Mini-DSL/Lyric UI, Choral Linter overlay, Rehearse Posture, `#s=...` Rehearsal Links, E2E tests)

---

## Nominated Research Council Experts

`nominated_personas: [music-engraving-specialist, symbolic-music-ast-architect, web-audio-playback-engineer, notation-ux-keyboard-ergonomist, choral-arranger-pedagogue]`

1. **`music-engraving-specialist`**: Evaluates Verovio WASM multistaff engraving (`<staffGrp>` choir bracket + piano brace, `<layer>` multi-voice, `G`/`F`/`C3`/`C4`/`G-8vb` clefs, ties, slurs, `<dynam>`, `<verse>/<syl>`), continuous vertical-system flow vs. Print/PDF pagination, p95 live-edit render latency, and `100%` `eventId`/`measureId` SVG hit-map fidelity.
2. **`symbolic-music-ast-architect`**: Designs the pure-Go multistaff/multi-voice AST evolution, cross-barline span invariants (ties, slurs, hairpins) with dangling-span cleanup, atomic Flow Auto-Tie `Patch` semantics, stdlib-only `pkg/core/dsl` and `pkg/core/musicxml` codecs, `.jiwa.json` v1->v2 backward compatibility, and `docs/ontology.cue` compliance.
3. **`web-audio-playback-engineer`**: Designs multi-part `PlaybackCompiler` (tied-note coalescing, dynamics/velocity curves, deterministic humanization), the `< 450 KB` loop-sustained Warm Vocal Formant Pad, per-part `GainNode`/`StereoPannerNode` Spotlight and 2D Acoustic Choir Stage mixing graph, beat-boundary hot-swap during live editing, client-side Tempo Trainer rate scaling, and headless CI fallback.
4. **`notation-ux-keyboard-ergonomist`**: Resolves keyboard shortcut collisions (including `C` vs. pitch `C`), defines strict focus-scope isolation across Canvas / Mini-DSL / Lyric Strip / `Cmd+K`, and shapes Chrome Detox, 2D Selection Algebra, Homophonic Shadow Rhythm, Voicing Transforms, and the Arrange <-> Rehearse state machine.
5. **`choral-arranger-pedagogue`**: Validates choral musicology and rehearsal ergonomics — SATB tessitura thresholds, voice-leading lint rules (`∥5`, `∥8`, voice crossing) tuned for zero nagging ("Silence = Good"), Part-Focus Spotlight `-11 dB` harmonic bed balance, and zero-friction choir singer `#s=...` Rehearsal Link workflows.

# 02b. Epic PRD — `satb-choir`

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: human`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`  
> **Planned Bounded Domains:** `score-core`, `engraver`, `playback`, `editor-ui`  
> **Research Council Roster:** Product Manager, Software Architect, Music Engraving Specialist, Symbolic Music AST Architect, Web Audio Playback Engineer, Notation UX & Keyboard Ergonomist, Choral Arranger & Pedagogue

---

## 1. Problem Framing & Product Vision

### Problem Statement
Epic 1 (`single-score-mvp`) proved `jiwa`'s Option B foundation (Pure Go semantic AST -> WASM/CLI, delegated Verovio WASM engraving, `0`-WASM `60fps` `rAF` playhead, keyboard-first entry), but it is constrained to a single monophonic treble staff with no dotted durations, ties, slurs, dynamics, lyrics, or ensemble mixing. Choral arrangers and choir directors must still shuttle between heavy desktop engravers (Sibelius, MuseScore, Dorico) cluttered with multi-row ribbon chrome for arranging and disconnected MIDI/MP3 export pipelines for singer rehearsal tracks. No lightweight, local-first web tool unifies fast multistaff choral arranging with zero-friction, link-shareable singer rehearsal over a single deterministic symbolic AST.

### Target Personas

| Persona | Profile & Environment | Core Job-to-Be-Done | Epic 2 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Primary: Choral Arranger / Director ("Budi")** | Community/church choir arranger on a MacBook or Linux laptop (no numpad). | Arrange 4-part SATB (+ optional Piano) scores rapidly without desktop ribbon clutter, catch singability issues quietly, and share rehearsal tracks in seconds. | Chrome Detox (`36px` header), Homophonic Shadow Rhythm, atomic Flow Auto-Tie, Voicing Transforms, Backtick Mini-DSL/Lyric strip, "Silence = Good" Choral Linter, Hot Edit-While-Playing, MusicXML interop, and 1-click `#s=...` Rehearsal Links. |
| **Primary: Choir Singer ("Sari")** | Amateur Alto singer opening a shared link on laptop or phone before rehearsal. | Learn her harmony part quickly without installing software or creating accounts, loop tricky bars slower, and test herself against the choir. | Zero-friction Read-Only `#s=...` Rehearsal Link, `S/A/T/B` Part Spotlight (`28%` visual cue context + `-11 dB` Warm Vocal Formant Pad), Missing-One self-test mute, Loop Bracket + Tempo Trainer (`75% -> +5%/loop`), and 2D Acoustic Choir Stage. |
| **Secondary: CLI / Agentic Engineer ("Nadia")** | Maintainer verifying core invariants and preparing Epic 3 (`agentic-audition`) and Epic 4 (*notasi angka* lens). | Run deterministic multistaff commands, lint, DSL parsing, playback compilation, and MusicXML codecs identically across native CLI and browser WASM without AST redesign. | 8 stdlib-only pure-Go domains in `pkg/core`, `docs/ontology.cue` purity enforcement, lossless Epic 1 v1.0 `.jiwa.json` compatibility, and byte-identical CLI/WASM parity. |

### North-Star Measurable Exit Criterion
1. **Arranging & Interop:** An arranger creates from scratch or imports (`.musicxml`) an 8-bar **SATB choir (+ optional Piano)** piece with `treble`/`treble-8vb`/`alto`/`tenor`/`bass` clefs, dotted durations, intra-bar and cross-barline ties (including atomic Flow Auto-Tie), phrase slurs, dynamics (`pp`–`ff`, hairpins), and hyphenated lyrics — using a calm `36px` header, clickable on-canvas tokens, **2D Selection Algebra**, **Homophonic Shadow Rhythm**, **Voicing Transforms**, or the **Backtick Mini-DSL & Lyric Strip** — and exports/reloads cleanly via `.jiwa.json` (v1.0 backward-compatible) and `.musicxml`.
2. **Live Feedback & Hot Editing:** Pure-Go `pkg/core/lint` surfaces non-blocking inline choral diagnostics (`< 1ms`) with `0` false positives on standard choral writing, and edits dispatched while `Playing` recompile `PlaybackPlan` (`< 2ms`) and hot-swap on the next beat boundary without stopping transport.
3. **Zero-Friction Rehearsal:** With one click (or by opening a serverless `< 4096`-char compressed `#s=...` **Read-Only Rehearsal Link**), a singer enters **Rehearse Posture**, spotlights their part (`100%` contrast + `0 dB` Lead Blend; other parts `28%` opacity + `-11 dB` sustained **Warm Vocal Formant Pad**), pins a bar-range **Loop Bracket** with client-side **Tempo Trainer** (`75% | 90% | 100% | +5%/loop`, zero AST mutation), adjusts the `140×80px` **2D Acoustic Choir Stage**, and hears expressive multi-part playback with `60fps` playhead sync.

---

## 2. Research Council Decisions (Resolving All 6 Destination Challenges)

The 7-member Research Council audited the Epic 1 codebase and vendored `verovio@4.5.1` WASM, resolving all 6 challenges from `01-destination-document.md` into binding Epic 2 specifications.

### Decision 1 (Challenge #1): 100% Collision-Free Keymap & Strict 4-Scope Focus Isolation
- **Sacred `A–G` Pitch Entry & Zero `Alt+*` Hazard:**
  - `A–G` (unmodified) **always** enter pitches in `Arrange` Canvas `NoteEntry` — Epic 1 pitch keys are never shadowed, and **zero commands bind to `Shift+A..G`** so sticky Shift/CapsLock never triggers tools.
  - Seed's colliding `C` (Vertical Chord-Stack toggle) is replaced with **`X`**.
  - Seed's OS-hazardous `Alt+Up/Down` (Voicing Inversion) is replaced with **`I` / `Shift+I`**; **zero `Alt+*` shortcuts exist anywhere in Epic 2**.
  - Seed's `M` (Missing-One Mute) is strictly scoped to **`Rehearse Posture`** only (`Shift+M` toggles staff audition mute in `Arrange`).
  - `Tab` / `Shift+Tab` remain reserved for WCAG focus traversal; **`\`** (Backslash) toggles `Arrange ↔ Rehearse`.
- **Frozen Canvas Keymap (`Arrange Posture`):**
  - **Pitch & Rest:** `A–G` (diatonic pitch with part-aware midpoint on first note), `R` (rest).
  - **Durations (Sticky):** `1` (`1/32`, activating Epic 1 reserved slot), `2–6` (`1/16..1/1`, top row + Numpad), `7` (`1/BeatType`), `.` (toggle single-dotted `×3/2`, activating Epic 1 reserved key).
  - **Pitch & Accidentals:** `Up`/`Down` (±1 diatonic step), `Shift+Up/Down` or `Cmd/Ctrl+Up/Down` (±1 octave), `=`/`-`/`0` (`♯`/`♭`/`♮`).
  - **Entry & Voice Layers:** `N`/`Enter` (`NoteEntry`), **`X`** (Vertical Chord-Stack `S→A→T→B` with cumulative audition), **`V`** (cycle `Voice 1 ↔ Voice 2`).
  - **Expression:** **`T`** (Toggle Tie), **`S`** (Toggle Slur), **`<` / `>`** (`Shift+,` / `Shift+.`, Crescendo / Decrescendo Hairpin).
  - **2D Navigation & Selection:** `Left`/`Right` (event), `Cmd/Ctrl+Left/Right` (bar), `Home`/`End`, **`K` / `J`** (Staff Up / Down), `Shift+Left/Right` (horizontal extend), `Shift+K/J` (vertical extend), **`W`** (select full SATB `VerticalSlice`), `Shift+W` (select full bar `VoicePhrase`).
  - **Voicing Transforms:** **`I` / `Shift+I`** (Cycle Inversion Up/Down, Soprano locked), **`[` / `]`** (Close / Open Drop-2 spread), **`Shift+P`** (Bass Pedal Lock).
  - **Strips, Palette, History & Transport:** `` ` `` (Mini-DSL Strip), **`L`** (Lyric Strip), `Cmd/Ctrl+K` (Command Palette), `\` (`Arrange ↔ Rehearse`), `Space`/`Shift+Space` (Play/Pause/From-Start), `Cmd/Ctrl+Z`/`Cmd/Ctrl+Shift+Z` (Undo/Redo), `Cmd/Ctrl+B`/`Cmd/Ctrl+Backspace` (Add/Delete Bar), `Cmd/Ctrl+S`/`Cmd/Ctrl+O` (Save/Open), `?` (Shortcut Legend), `Esc` (unwind `ChordStack -> NoteEntry -> Navigate(Event) -> Stop`).
- **Frozen Canvas Keymap (`Rehearse Posture` — Read-Only):**
  - `1–5` (Part-Focus Spotlight `S/A/T/B/Pno`), `0` (Full Mix), `Shift+1..5` (Hard Solo), **`M`** (Missing-One Self-Test Mute on spotlighted part), `L` (Loop Bracket toggle), `Space`/`Shift+Space`/`Esc` (Transport), `\` (`Arrange` if unlocked), `Cmd/Ctrl+K`, `?`.
- **Strict 4-Scope Focus Isolation:**
  1. **`Canvas`** (default resting scope, `tabindex="0"`): only scope where single-key shortcuts fire.
  2. **`MiniDSL/LyricStrip`** (`` ` `` or `L`): native text input owns 100% of printable keys; `Tab` toggles `DSL ↔ Lyric`; `Enter` commits atomic `Patch` & returns focus to `Canvas` (`Shift+Enter` commits & advances bar); `Esc` discards & returns focus to `Canvas`.
  3. **`InlineTokenEditor`** (clicking Title, Composer, Tempo, Key, Time, Clef): input/popover owns all keys; `Enter`/`Esc` returns focus to `Canvas`.
  4. **`CommandPalette`** (`Cmd/Ctrl+K`) & `?` Legend: modal input owns all keys; `Enter`/`Esc` returns focus to `Canvas`.

### Decision 2 (Challenge #2): Scope Cuts & Crisp Minimal v1 UX Boundaries
To prevent integration bloat across 4 domains, Epic 2 freezes strict v1 boundaries:
- **Ensemble & Notation Cuts:** Strictly **3 ensemble presets** (`SATB Choir`, `SATB + Piano`, and `Single Melody` for v1 compat); strictly **5 clefs** (`treble`, `treble-8vb`, `alto`, `tenor`, `bass`, staff-level only); up to **2 voices/staff** (`voices[0..1]`); dynamics `pp, p, mp, mf, f, ff` + `cresc.`/`dim.` hairpins; single-dotted entry in UI (double-dotted preserved losslessly on import/engrave). No orchestral instrument builder, transposing wind parts, articulations/ornaments, or 3+ voices/staff.
- **Chrome Detox (`36px` Header + On-Canvas Tokens + Micro-HUD + `Cmd+K`):**
  - `36px` header holds at most **6 controls**: `jiwa` + File menu (with Dirty dot), `Arrange | Rehearse` Posture pill (or `Rehearse (Read-Only)` + `Fork to Arrange`), compact Transport (`Play/Pause` + `Bar M.B`), Share Rehearsal Link button, `Cmd+K` chip, `?` icon.
  - Title/Composer, Tempo, Key, Time/Pickup, Clefs (via Part Pill hover badge), and Measure Numbers (Loop drag) are directly interactive on-canvas in `Arrange`.
  - Contextual Cursor Micro-HUD (`~28px` single-row pill) adapts cleanly to `NoteEntry`/`ChordStack`, `Event`, `VerticalSlice`/`RegionBlock`, `VoicePhrase`, or the bottom-center `Rehearse Dock`.
- **2D Selection Algebra:** Single contiguous 2D rectangle (no disjoint multi-cursors): `Event` -> `VerticalSlice` (beat column across SATB) -> `VoicePhrase` (contiguous events in 1 voice) -> `RegionBlock` (staves × beat span).
- **Homophonic Shadow Rhythm:** Auto-activates in `Arrange · NoteEntry` when cursor is on a `Rest` in `A`, `T`, or `B` (`Voice 1`) aligned with a Soprano note onset `t` and no manual duration override is active. Projects faint Soprano guide stems (`opacity: 0.30`; active slot `0.55`) onto the target staff; typing `A–G` adopts Soprano's duration automatically; pressing any duration key (`1–7`, `.`) overrides for passing tones until the next Soprano onset.
- **Voicing Transforms (Pure-Go Atomic `Patch`):** Operates on SATB `VerticalSlice` (or aligned slices of `RegionBlock`) with `>= 3` pitched vocal notes (Piano/rests/tied continuations excluded), enforcing strict ordering `p_B <= p_T <= p_A <= p_S`:
  - `CycleVoicingInversion` (`I`/`Shift+I`): rotates `(A, T, B)` through slice pitch classes strictly below locked `p_S` (or rotates only `(A, T)` when `pedalLock: true`).
  - `SetVoicingSpread` (`[` Close / `]` Open Drop-2): packs `A, T` tightly below locked `p_S` (`[`), or drops the 2nd-highest close-position tone down 1 octave for classic choral Open/Drop-2 spacing (`]`); idempotent round-trip.
  - `TogglePedalLock` (`Shift+P`): session modifier locking Bass pitch during transforms.
- **Minimal v1 Mini-DSL & Lyric Strip (`pkg/core/dsl`):**
  - **Note-DSL:** Whitespace-delimited tokens: `|` (barline advance with auto-rest fill), `@pp..@ff` (dynamic on next note), `r[:dur]` (rest), `<abs_pitch|deg_pitch>[:dur][~]` where `abs_pitch := [a-gA-G][#|b|n]?[2-6]?`, `deg_pitch := [1-7][#|b]?['|,]*`, `dur := (1|2|4|8|16|32)\.?`. Sticky duration; overflow uses Flow Auto-Tie; compiles into 1 atomic `Patch`.
  - **Lyric Mode (`L` or `L:` prefix):** Space-delimited hyphenated words (`A-bide`, `e-ven-tide`), `_` (melisma), `.` (skip note). Maps strictly onto pitched notes, **skipping rests and tied continuations** (`tieStop == true`).

### Decision 3 (Challenge #3): Multistaff Verovio 4.5.1 Continuous Flow, MEI 5.0 & `< 80ms` Hit-Map
- **Empirical Verovio 4.5.1 Benchmark (Vendored WASM):** 50 warm iterations on an 8-bar SATB + Piano score (6 staves, 70 syllables, ties, slurs, dynamics, hairpins, 2-layer Piano RH) measured **`p50 = 18.43ms`**, **`p95 = 21.85ms`** WASM render time.
- **Continuous Vertical-System Flow vs. Print/PDF (`EngraverOptions.layoutMode`):**
  - **Critical Verovio Rule:** Never use `breaks: "none"` (produces an infinite horizontal ribbon). Continuous Vertical-System Flow uses **`breaks: "auto"` + `pageHeight: 60000` + `adjustPageHeight: true`**, while Print/PDF uses `layoutMode: "paginated"` (`pageHeight` A4/Letter ratio, `adjustPageHeight: false`).
  - **Mandatory Multistaff Options:** `condense: "none"` (prevents Verovio from dropping empty staves on system 2+, which would break 100% hit-map coverage and Part Pills), `mnumInterval: 1` (emits `g.mNum` above every bar for Loop Bracket drag), and `svgAdditionalAttribute: ["staff@n", "layer@n", "measure@n", "tie@staff", "slur@staff", "dynam@staff", "hairpin@staff"]` (enables **`0ms` pure-CSS `28%` Spotlight dimming** with zero WASM re-render).
- **MEI 5.0 Multistaff Rules:**
  - Choir wrapped in `<staffGrp symbol="bracket" bar.thru="false">`; Piano wrapped in `<staffGrp symbol="brace" bar.thru="true">`.
  - Clefs: `treble` (`G/2`), `treble-8vb` (`G/2 clef.dis="8" clef.dis.place="below"`), `alto` (`C/3`), `tenor` (`C/4`), `bass` (`F/4`).
  - Multi-`<layer>`: 2-voice staves emit `stem.dir="up"` on Layer 1, `stem.dir="down"` on Layer 2, and explicit `<rest>` (never `<mRest>`); per-staff `BarAccidentalState` resolved chronologically across layers.
  - Dotted durations (`@dots="1"|"2"`) resolve in `DurationSpec.fromRational` **before** the non-dyadic `<tuplet>` fallback; beaming supports dotted-8th + 16th.
  - **Origin-Measure Invariant:** `<tie>`, `<slur>`, `<hairpin>` MUST emit inside the `<measure>` of `startid` with `staff="{staffN}"` (`0` Verovio console warnings). `<verse n="1"><syl>` skips every `tiedContinuationId`.
- **Latency & Extended Hit-Map (`p95 < 80ms`):**
  - Optimize `SvgDomGeometryExtractor` with (1) page-level `pageMarginToRoot` CTM caching (1 inverse/page), (2) per-`(systemIndex, staffN)` staff-line Y caching, and (3) single-pass DOM traversal — projecting **`~32–36ms` p95** end-to-end on 8-bar SATB+Piano (`> 2×` headroom). Coalesce rapid edit bursts in `editor-ui` to at most 1 synchronous `EngraverPort.render()` per `rAF`.
  - Extend `RenderedScore` with `partId`, `staffId`, `voiceId`, `staffN`, `layerN`, `noteheadCenterY` on `EventHitBox`; `measureNumber`, `contentStartX`, `mNumBBox` on `MeasureHitBox`; plus `StaffHitBox[]`, `SystemHitBox[]`, and `staffNByStaffId`.

### Decision 4 (Challenge #4): Canonical v2.0 AST, Span Cleanup Invariants, Backward Compatibility & Ontology Purity
- **AST Evolution (`pkg/core/{measure,note,score}`):**
  - Expand pitch bounds to full 88-key piano/choral range **`A0` (MIDI `21`) – `C8` (MIDI `108`)** with clef-aware default octaves (`treble: 4`, `treble-8vb: 3`, `alto: 4`, `tenor: 3`, `bass: 3`).
  - Dotted durations remain exact reduced `measure.Fraction`s (`3/2, 3/4, 3/8, 3/16, 3/32`; `7/8, 7/16`) with `Fraction.DecomposeWestern()` — zero separate `dots` field. Compound meters (`6/8, 9/8, 12/8`) decompose beat-aligned `3/8` rests.
  - `Event.Lyrics []Lyric` (`verse 1..4`, `text`, `syllabic: single|begin|middle|end`) strictly forbidden on rests and on any `Tie.EndEventID`.
  - `Part` adds `ShortName` and `Role` (`soprano|alto|tenor|bass|piano|melody`); every `(part, staff)` maintains `len(Measures) == len(MeasureMap)` and `1..2` voices per measure matching `EffectiveCapacity(i)`.
  - Score-level `Spans []Span` (`t_`, `sl_`, `dyn_`, `hp_` deterministic `NodeID`s) stores `tie`, `slur`, `dynamic`, `hairpin` with exact rational temporal ordering, contiguous same-pitch non-branching tie chains, and non-overlapping per-staff hairpins.
- **Dangling-Span Cleanup & Atomic `Patch` / `BatchCommand`:**
  - Stage 4 of `Score.Apply` runs a deterministic `reconcileSpans` pass before `Score.Validate()`: deleting/overwriting/resizing/pitch-changing any span endpoint or deleting/inserting a measure automatically removes only invalidated spans (while preserving untouched spanning slurs/hairpins and batch-transposed ties).
  - `PutEventCommand{AutoTie: true}` executes Flow Auto-Tie (splitting across barlines, auto-appending measures if needed, minting contiguous `Tie` spans, suppressing lyrics on continuations) as **1 atomic `Patch`**; `BatchCommand` executes Voicing Transforms, 2D Selection mutations, and Mini-DSL/Lyric commits as **1 atomic `Patch`** — guaranteeing **byte-exact 1-step `Undo`/`Redo`**.
- **`.jiwa.json` v1.0 -> v2.0 Compatibility:**
  - Epic 2 saves canonical `schemaVersion: "2.0"` (so Epic 1 readers fail fast rather than silently dropping multistaff data). `score.DecodeJSON` accepts both `"1.0"` and `"2.0"`, automatically upgrading v1.0 in memory (`Role = "melody"`, `Spans = nil`) while preserving **100%** of existing `NodeID`s, `NextID`, pitches, and durations losslessly.
- **Ontology & Purity DAG (`docs/ontology.cue` + `pkg/core/purity_test.go`):**
  - Register 3 new stdlib-only pure-Go domains: `lint` (`pkg/core/lint`), `dsl` (`pkg/core/dsl`), `musicxml` (`pkg/core/musicxml`), each depending only on `["measure", "note", "score"]` (and `playback` depending on `["measure", "note", "score"]`). Enforce `forbid_type: "float64"` in `measure`, `note`, `score`, `lint`, `dsl`, `musicxml`, `forbid_import: "non-stdlib"` across all 8 domains, ISP `<= 4` methods, and anti-anemic-model gates.

### Decision 5 (Challenge #5): Multi-Part `PlaybackCompiler`, Beat-Boundary Hot-Swap, Tempo Trainer & `< 450 KB` Vocal Pad
- **Multi-Part `PlaybackCompiler` (`pkg/core/playback`):**
  - Separates **coalesced audio notes (`Events []TimedEvent`)**, **1:1 visual playhead entries (`PlayheadSpans []PlayheadSpan`, covering every note, rest, and tied continuation)**, and **gapless bar/tempo geometry (`MeasureSpans []MeasureSpan`)**.
  - **Tied-Note Coalescing:** Merges tied chains per `(part, staff, voiceSlot, midiPitch)` into a single sustained `TimedEvent` (`TiedEventIDs[]`) with zero re-attack across barlines while preserving individual `PlayheadSpan` entries (`TiedFromID`) for smooth playhead tracking.
  - **Dynamics & Deterministic Humanization:** Maps `pp=38, p=54, mp=70, mf=86, f=102, ff=116` with exact rational linear hairpin interpolation (`Velocity` -> `EndVelocity` sustain ramp). Deterministic FNV-64a hash (`hash/fnv`, zero `math/rand`) seeded by `(partID, voiceID, eventID, startBeat)` applies `±6ms` integer `TimingOffsetUs` and `±4` velocity jitter (toggleable via `CompileOptions{Humanize}` for golden tests).
- **Two-Phase Beat-Boundary Hot Edit-While-Playing:**
  - On mid-playback edit in `Arrange`, Go WASM compiles `nextPlan` (`< 2ms`) and queues `HotSwapPending` at the earliest beat boundary `swapBeat` with `swapClockSec >= now + 25ms` (`MIN_SWAP_LEAD_SEC`); rapid edits coalesce in `O(1)`.
  - **Audio Commit (`LookaheadTick`):** Cancels future-scheduled voices (`>= swapClockSec`), leaves unchanged sustaining voices ringing uninterrupted, micro-fades (`15ms` gain ramp, never double-calling `AudioBufferSourceNode.stop()`) invalidated/shortened voices at `swapClockSec`, and schedules `nextPlan` from `>= swapBeat`.
  - **Visual Commit (`PlayheadTick`):** Promotes `activePlan` and re-anchors `PlayheadCursor` at `swapClockSec` (`0` WASM calls in `rAF`, zero playhead jump even on live BPM edits). Deleting the currently playing final bar cleanly wraps to loop start (if looped) or fades out and stops.
- **Client-Side Loop Bracket & Tempo Trainer:**
  - Pure client-side integer basis-point rate (`rateBps ∈ {7500, 9000, 10000}`, `rampStepBps ∈ {0, 500}`, capped at `10000` = `100%`) over immutable `1.0x` `Plan` — **zero AST mutation, zero WASM calls**. Mid-playback rate changes re-anchor `(curSongSec, clockNowSec)` cleanly; Loop Wrap pre-schedules Bar `M` Beat 1 sample-accurately across the wrap boundary (`<= 5ms` audio-playhead sync).
- **Spotlight Bus Graph, 2D Choir Stage & `< 450 KB` Warm Vocal Formant Pad:**
  - Per-part bus (`15ms` smoothing, master `DynamicsCompressorNode`): Spotlight drives focused part at `0 dB` (Vocal `-2 dB` + Crisp Piano `-5 dB` Lead Blend) and non-focused parts at **`-11 dB` (`0.282`)** Warm Vocal Formant Pad; Hard Solo = `-∞ dB` others; Missing-One = `-∞ dB` target, `0 dB` others.
  - `140×80px` 2D Stage `(x, y) ∈ [0,1]×[0,1]`: `pan = (2x - 1) * 0.85`, `distanceDb = -6.0 * y`, warmth LPF `4200 - 1400*y Hz`; default Choral Arc `S(0.22,0.20), A(0.78,0.20), T(0.35,0.65), B(0.65,0.65), Pno(0.50,0.85)`.
  - **Hybrid Vocal Pad (`~414.4 KB` total audio pack `< 450 KB`):** 13 Epic 1 Piano MP3s (`285.3 KB`) + 1 low bass Piano MP3 `Gb2` (`21.9 KB`) + **4 zero-crossing looped 16-bit 22.05 kHz mono WAV vocal excitation zones** (`E2, C3, C4, C5`, `~107.2 KB`) routed through a shared 3-band parallel `BiquadFilterNode` formant bank (`F1/F2/F3` tuned per `S/A/T/B`, preventing chipmunk pitch-shift distortion and MP3 loop glitches). Deterministic headless CI `SynthFallback` + `PerformanceClock`.

### Decision 6 (Challenge #6): Serverless `#s=...` Encoding (`JW1`), MusicXML v1 Matrix & "Silence = Good" Linter
- **Pure-Go Serverless `#s=...` Wire Format (`JW1`):**
  - URL format: `#s=1.<base64url(flate9(JW1))>&mode=rehearse&focus=<s|a|t|b|all>&loop=<start>-<end>&rate=<0.5..1.25>`.
  - Implemented in pure Go (`compress/flate` level 9 + `encoding/base64.RawURLEncoding`) for 100% cross-browser & CLI determinism. Strips redundant `NodeID`s (re-minted deterministically on hydrate), tokenizes voice bars (`G4/4|b:A-`), and indexes spans by integer coordinates.
  - **Proven Size Budget:** 8-bar SATB + lyrics + 36 spans = **`~1,020–1,155 chars`** (`~28%` of hard **`MAX_REHEARSAL_HASH_CHARS = 4096`**); 8-bar SATB + Piano = `~1,445–1,675 chars`. Exceeding `4096` chars returns `ErrPayloadTooLarge` and prompts 1-click `.jiwa.json` download. Hydrate enforces a `256 KB` `io.LimitReader` zip-bomb cap and full `Score.Validate()`.
- **Bounded MusicXML v1 Matrix (`pkg/core/musicxml`, stdlib `encoding/xml`):**
  - Supports `<score-partwise>` (`.musicxml`/`.xml`; rejects `<score-timewise>` and `.mxl` ZIP with clear error), `<part-list>`, `<divisions>` (exact `Fraction(d, 4*divisions)`), `<time>`, `<key>`, `<clef>` + `<clef-octave-change>`, `<transpose>` (applied to sounding pitch + `WarnTranspositionApplied`), `<note>`/`<rest>`/`<dot>`/`<chord>` (2nd pitch -> Voice 2), `<voice>`/`<staff>`/`<backup>`/`<forward>` (up to 2 voices/staff), `<tie>`/`<tied>`, `<slur>`, `<direction>/<dynamics>/<wedge>`, and `<lyric>/<syllabic>/<text>` (stripping tied continuations with `WarnLyricOnTiedNote`).
  - Unsupported tags (`<grace>`, `<tuplet>`, `<articulations>`, `<ornaments>`, `<fermata>`, `<pedal>`, `<barline repeat>`) never crash or corrupt bar sums; they emit deterministic sorted non-fatal `ImportResult.Warnings` (`WarnUnsupportedElement`, `WarnDynamicCoerced`, `WarnChordTruncated`, `WarnExtraVoiceDropped`, `WarnUnclosedSpan`, `WarnLyricOnTiedNote`, `WarnBarPaddedOrTrimmed`, `WarnTranspositionApplied`).
- **"Silence = Good" Choral Linter (`pkg/core/lint`, `< 1ms`):**
  - **Sounding SATB Tessitura Bounds (Silent = 0 warnings):** Soprano `C4(60)–G5(79)` (sustained `G5 >= 3/4` warns), Alto `G3(55)–D5(74)`, Tenor `C3(48)–G4(67)` (sustained `G4 >= 3/4` warns), Bass `F2(41)–D4(62)`. Tied chains deduplicate to 1 diagnostic on head `eventId`; Piano/Melody parts ignored.
  - **Voice-Leading Rules (Exact Rational Coalesced Spans, Zero False Positives):**
    - `PARALLEL_FIFTH` (`∥5`, `d1 % 12 == 7 && d2 % 12 == 7`, `d1,d2 > 0`, excluding diminished 5ths) and `PARALLEL_OCTAVE` (`∥8`, `d1 % 12 == 0 && d2 % 12 == 0`) across all 6 vocal SATB pairs, strictly requiring **no resting voice**, **both voices moving (`du != 0 && dl != 0`)**, and **same direction** (excluding repeated chords, unison-to-unison repetitions, oblique motion, and contrary motion).
    - `VOICE_CROSSING` across adjacent pairs `(S,A), (A,T), (T,B)` strictly when `U.midi < L.midi` on non-empty rational overlap (unisons `U == L` and rests are silent).
  - Non-blocking in `Arrange` (amber halos + hover-revealed dashed hairlines); hidden completely in `Rehearse`.

---

## 3. Frozen Golden Reference Fixture #1 (*Abide With Me*, SATB)

**Piece:** *Abide With Me* (*Eventide*, W. H. Monk, 1861 — Public Domain).  
**Setup:** `SATB Choir` (`4` parts), **Eb Major** (`fifths = -3`: `Bb, Eb, Ab`), **`4/4`**, **`96 BPM`** (`1/4 = 0.625s`, `1 bar = 2.500s`, 4-bar = `10.000s`, 8-bar = `20.000s`).  
**Clefs:** Soprano `treble`, Alto `treble`, Tenor `treble-8vb` (sounding pitches listed), Bass `bass`.  
**Verified Baseline:** **`0` `pkg/core/lint` diagnostics** across all 8 bars (`0` tessitura strain, `0` `∥5`, `0` `∥8`, `0` crossings).

| Bar | Dynamics / Hairpins | Soprano (`treble`) | Alto (`treble`) | Tenor (`treble-8vb`, sounding) | Bass (`bass`) | Lyrics (Syllabic Type) |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `mf` (b1) | `[slur:start]` `G4(1/2)` `G4(1/4)` `F4(1/4)` | `Eb4(1/2)` `D4(1/4)` `D4(1/4)` | `Bb3(1/2)` `Bb3(1/4)` `Ab3(1/4)` | `Eb3(1/2)` `Bb2(1/4)` `Bb2(1/4)` | `A-` *(begin)*, `-bide` *(end)*, `with` *(single)* |
| **2** | `cresc.` (b3 → B3 b1) | `Eb4(1/2)` `Bb4(1/2)` `[slur:end]` | `Eb4(1/2)` `Eb4(1/2)` | `G3(1/2)` `Bb3(1/2)` | `[slur:start]` `C3(1/4)` `Bb2(1/4)` `[slur:end]` `G2(1/2)` | `me;` *(single; Bass b2 melisma)*, `fast` *(single)* |
| **3** | `f` (b1) | `[slur:start]` `C5(1/4)` `Bb4(1/4)` `Bb4(1/4)` `Ab4(1/4)` | `Eb4(1/4)` `Eb4(1/4)` `D4(1/4)` `D4(1/4)` | `Ab3(1/4)` `G3(1/4)` `F3(1/4)` `Bb3(1/4)` | `Ab2(1/4)` `Eb3(1/4)` `Bb2(1/4)` `Bb2(1/4)` | `falls`, `the`, `e-` *(begin)*, `-ven-` *(middle)* |
| **4** | `mf` (b1) | `G4(3/4)` `[slur:end]` `Rest(1/4)` | `Eb4(3/4)` `Rest(1/4)` | **`Bb3(1/2)~` `Bb3(1/4)`** `Rest(1/4)` | `Eb3(3/4)` `Rest(1/4)` | `-tide;` *(end; Tenor b3 tied cont. skipped)* |
| **5** | `mp` (b1), `cresc.` (b3 → B6 b1) | `[slur:start]` `G4(1/2)` `Ab4(1/4)` `Bb4(1/4)` | `Eb4(1/2)` `Eb4(1/4)` `Eb4(1/4)` | `Bb3(1/2)` `C4(1/4)` `Bb3(1/4)` | `Eb3(1/2)` `Ab2(1/4)` `G2(1/4)` | `The`, `dark-` *(begin)*, `-ness` *(end)* |
| **6** | `f` (b1) | `C5(1/2)` `Bb4(1/2)` `[slur:end]` | `Eb4(1/2)` `Eb4(1/2)` | `Ab3(1/2)` `G3(1/2)` | `Ab2(1/2)` `[slur:start]` **`Eb3(3/8)` `D3(1/8)`** `[slur:end]` | `deep-` *(begin)*, `-ens;` *(end; Bass b4.5 melisma)* |
| **7** | `mf` (b1), `cresc.` (b3 → B8 b1) | `[slur:start]` `Ab4(1/4)` `F4(1/4)` `G4(1/4)` **`A♮4(1/4)`** | `F4(1/4)` `D4(1/4)` `Eb4(1/4)` `Eb4(1/4)` | `Ab3(1/4)` `Bb3(1/4)` `Bb3(1/4)` `F3(1/4)` | `C3(1/4)` `Bb2(1/4)` `Eb3(1/4)` `C3(1/4)` | `Lord,`, `with`, `me`, `a-` *(begin)* |
| **8** | `f` (b1) | `Bb4(3/4)` `[slur:end]` `Rest(1/4)` | `D4(3/4)` `Rest(1/4)` | `F3(3/4)` `Rest(1/4)` | `Bb2(3/4)` `Rest(1/4)` | `-bide.` *(end)* |

### Explicit Out-of-Scope Guardrails (Deferred or Rejected)
- ***Notasi Angka* (Indonesian Numbered Musical Notation):** Strictly deferred to **Epic 4** as a pluggable Lens Extension (zero UI/AST footprint in Epic 2; keep AST notation-agnostic and `EngraverPort`/`jiwa-overlay` seams intact).
- **Agentic AI / LLM `Cmd+K` Ghost-Note Diffs, MCP bridge, and Cassette `TakeGroup` (`A/B/C`) branching:** Strictly deferred to **Epic 3 (`agentic-audition`)**.
- **Rejected Anti-Patterns:** Unbarred/barline-free sketch mode, Prezi-style infinite semantic ZUI, continuous 60fps AI/mood dials, overlapping Git-style measure branches, custom Western staff engraving engine, cloud accounts/backend storage, and compressed `.mxl` / full MusicXML 4.0 layout fidelity.

---

## 4. Business & User Lifecycle (State Model)

Three coupled, user-facing lifecycles govern Epic 2 (**Posture & Input Focus**, **Hot-Edit Playback, Loop & Tempo-Trainer**, and **2D Selection & Diagnostic Overlay**). Lower-level cross-domain handoffs and internal reducer states are deferred to `04a-trd-i-c4.md` and `domains/*/05a-trd-ii.md`.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants
1. **Deterministic Entry & Read-Only Guard:** New blank score opens in `Arrange: Canvas Note Entry`; `.jiwa.json`/`.musicxml` opens in `Arrange: Canvas Navigate`; `#s=...` opens directly in `Rehearse (Read-Only Hash Link)` pre-hydrated to URL `focus`/`loop`/`rate` and locks `Arrange` until the user explicitly clicks `Fork to Arrange`.
2. **Universal `Esc` Focus-Return:** Pressing `Esc` in `Mini-DSL/Lyric Strip`, `Inline Token Editor`, `Command Palette`, or `?` Legend discards uncommitted input and **always** returns keyboard focus immediately to `Canvas`.
3. **Hot-Edit Safety (`Playing` vs. `Paused`):** Editing while `Playing` in `Arrange Posture` transitions through `Hot-Edit Pending (Beat-Boundary Swap)` and commits cleanly on the next beat boundary without stopping transport (blocked in `Rehearse Posture`). Editing while `Paused` first cancels the stale paused playhead (`Paused -> Stopped`) so playback never resumes against an outdated timeline.
4. **Zero-Mutation Tempo Trainer:** Reaching the end of a pinned Loop Bracket `[Bar M..N]` wraps seamlessly to Bar `M` Beat 1; if `+5%/loop` is enabled and speed `< 100%`, client-side rate steps `+5%` (capped at `100%`) with zero mutation to the score's saved BPM or dirty state.
5. **Posture Overlay Separation:** Switching to `Rehearse Posture` immediately hides all Arrange-only overlays (`2D Selection`, `Shadow Rhythm`, `Choral Linter`) and activates `Rehearse` visual cue dimming (`28%` non-spotlight staves + Loop Bracket).

---

## 5. Prioritized User Stories (`US-1` – `US-12`)

| ID | Priority | Owning Domains | User Story |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core`, `engraver`, `editor-ui` | **Multistaff SATB (+ Piano) Setup, Clefs & v1 Compatibility:** Create `SATB Choir`, `SATB + Piano`, or `Single Melody` scores with exact rational vertical sync, 5 clefs (`treble`, `treble-8vb`, `alto`, `tenor`, `bass`), up to 2 voices/staff, and lossless Epic 1 `.jiwa.json` v1.0 loading. |
| **US-2** | **P0** | `score-core`, `engraver`, `editor-ui` | **Full Choral Expression & Atomic Flow Auto-Tie:** Enter dotted durations, intra-bar and cross-barline ties (including atomic Flow Auto-Tie in 1 undo step), phrase/melisma slurs, dynamics (`pp`–`ff`, hairpins), and hyphenated lyrics skipping tied continuations, with automatic dangling-span cleanup. |
| **US-3** | **P0** | `engraver`, `editor-ui` | **Chrome Detox & Continuous Vertical-System Flow:** Arrange inside a calm `36px` header (`<= 6` controls), directly clickable on-canvas tokens, Contextual Cursor Micro-HUD, `Cmd+K` palette, and Continuous Vertical-System Flow default (with Print/PDF pagination view). |
| **US-4** | **P0** | `score-core`, `editor-ui` | **2D Selection Algebra & Collision-Free Focus Scopes:** Select and batch-edit `Event`, `VerticalSlice`, `VoicePhrase`, and `RegionBlock` using a 100% collision-free keymap (`A–G` sacred, zero `Alt+*`) with strict 4-scope focus isolation. |
| **US-5** | **P0** | `score-core`, `editor-ui` | **Homophonic Shadow Rhythm Projection:** Dropping into Alto, Tenor, or Bass projects Soprano's rhythmic skeleton as subtle overlay stems so typing `A–G` adopts Soprano's duration automatically, overriding only for passing tones. |
| **US-6** | **P1** | `score-core`, `editor-ui` | **Voicing Transforms & Vertical Stack Entry:** Enter vertical chords `S→A→T→B` (`X`) with cumulative audition, and transform selected SATB slices via `CycleVoicingInversion` (`I`/`Shift+I`, Soprano locked), `SetVoicingSpread` (`[`/`]` Close ↔ Open Drop-2), and `TogglePedalLock` (`Shift+P`) as 1-step atomic patches. |
| **US-7** | **P1** | `score-core`, `editor-ui` | **Summonable Backtick (`` ` ``) Mini-DSL & Lyric Strip:** Enter pitch-duration shorthand, key-relative scale degrees, or hyphenated lyrics (`L:`) in a 1-line strip parsed deterministically in pure Go (`pkg/core/dsl`) into 1 atomic `Patch`. |
| **US-8** | **P0** | `score-core`, `editor-ui` | **"Silence = Good" Pure-Go Choral Linter:** Receive non-blocking inline diagnostics from `pkg/core/lint` (`< 1ms`) flagging SATB tessitura strain (soft amber halos) and hover-revealed `∥5`, `∥8`, and voice-crossing hairlines with `0` false positives on standard choral writing, hidden in Rehearse Posture. |
| **US-9** | **P0** | `playback`, `score-core`, `editor-ui` | **Expressive Multi-Part Playback & Hot Edit-While-Playing:** Hear multi-part Web Audio playback (merged ties, velocity/hairpin curves, deterministic humanization, local Piano + `< 450 KB` Warm Vocal Formant Pad) where edits during playback hot-swap cleanly on the next beat boundary without stopping transport. |
| **US-10** | **P0** | `playback`, `editor-ui` | **Rehearse Posture — Spotlight, Hard Solo, Missing-One & 2D Stage:** Click `S/A/T/B` Part Pills for Spotlight (`100%` + `0 dB` Lead Blend vs. `28%` + `-11 dB` Vocal Formant Pad), `Shift+Click` Hard Solo, Missing-One mute (`M`), and drag the `140×80px` 2D Acoustic Choir Stage. |
| **US-11** | **P0** | `playback`, `editor-ui` | **Bar-Range Loop Bracket & Client-Side Tempo Trainer:** Drag measure numbers to loop bars `M..N` and practice at `75% | 90% | 100% | +5%/loop` via pure client-side rate scaling (zero AST mutation, `60fps` playhead sync). |
| **US-12** | **P0** | `score-core`, `editor-ui` | **Serverless `#s=...` Rehearsal Links & MusicXML Interop:** Share a serverless `< 4096`-char Read-Only Rehearsal Link (desktop & mobile web ready) and import/export bounded SATB `.musicxml` scores via stdlib-only `pkg/core/musicxml`. |

---

## 6. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-20`)

Every criterion below is strictly pass/fail and serves as the independent black-box specification for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

| ID | Linked US | Verification Layer | Falsifiable Pass / Fail Criterion |
| :--- | :---: | :--- | :--- |
| **AC-1** | US-1, US-2, US-8, US-9 | Go Core + CLI/WASM + E2E | **Golden Fixture #1 (`Abide With Me` 4-Bar & 8-Bar SATB):** Building/loading the frozen 8-bar Eb-major `4/4` `96 BPM` SATB fixture (`treble`, `treble`, `treble-8vb`, `bass`) produces exact rational offsets across all 4 parts, exact `PlaybackPlan` duration **`10.000s`** (4-bar) / **`20.000s`** (8-bar) (`0` drift), coalesced Tenor Bar 4 tie (`3/4 = 1.875s` with 2 `PlayheadSpan`s), explicit `A♮4` (`MIDI 69`) in Bar 7, hyphenated lyrics skipping Tenor Bar 4 Beat 3, and **`0`** `pkg/core/lint` diagnostics. |
| **AC-2** | US-1 | Go Core + Playwright E2E | **Epic 1 `.jiwa.json` v1.0 Backward Compatibility & Ensemble Presets:** All Epic 1 v1.0 golden fixtures (*C-Major Scale*, *Happy Birthday*, `5/10`, `8/10`) decode losslessly into v2.0 preserving 100% of `NodeID`s, `NextID`, pitches, durations, engraving, and playback. Creating `SATB Choir`, `SATB + Piano`, and `Single Melody` initializes exact parts, clefs, roles, and synchronized `MeasureMap` capacities. |
| **AC-3** | US-2 | Go Core Unit + Property + E2E | **Flow Auto-Tie Across Barlines & Dangling-Span Cleanup:** Entering `Note(1/2)` at Bar 1 Beat 4 (`3/4`) in `4/4` executes as **1 atomic `Patch`** splitting into `Bar 1 Beat 4 Note(1/4) ~ Bar 2 Beat 1 Note(1/4)` (preserving `sum == EffectiveCapacity` in both bars); `1` `Undo` restores both bars byte-identically. Across `>= 500` randomized mutation sequences (deletes, overwrites, resizes, pitch edits, measure inserts/deletes), `reconcileSpans` leaves **`0`** dangling span endpoints and `Score.Validate()` holds 100%. |
| **AC-4** | US-2 | Go Core + Engraver + E2E | **Dotted Durations, Slurs, Dynamics & Hyphenated Lyrics:** Dotted notes (`3/2, 3/4, 3/8, 3/16`), intra-bar/cross-barline ties, slurs, dynamics (`pp..ff`, `cresc.`/`dim.` hairpins), and `single|begin|middle|end` lyrics serialize to MEI 5.0 with origin-measure spans, `@dots`, and `<verse>/<syl>` skipping tied continuations, and round-trip losslessly in `.jiwa.json` v2.0. |
| **AC-5** | US-1, US-3 | Vitest + Playwright E2E | **Gate #1 — Multistaff Continuous-Flow Engraving & 100% Hit-Map:** Rendering 8-bar SATB + Piano (6 staves, multi-layer RH, ties/slurs/dynamics/lyrics) in Verovio 4.5.1 Continuous Vertical-System Flow (`breaks: "auto"`, `pageHeight: 60000`, `condense: "none"`) resolves **100%** of AST `eventId`s, `measureId`s, `(systemIndex, staffId)`s, and `systemIndex`es with finite positive `bbox` & `noteheadCenterY`, achieves **`< 80ms` p95** warm re-render latency, emits `0` Verovio console warnings, and toggles cleanly to paginated Print/PDF view. |
| **AC-6** | US-3, US-4 | Playwright E2E | **Chrome Detox & 4-Scope Collision-Free Focus Isolation:** Top header height `<= 40px` (`36px` target) with `<= 6` top-level controls; clicking on-canvas Title, Key, Time, or `♩=BPM` edits inline and returns focus to `Canvas`. Pressing `A–G` in `Arrange` `NoteEntry` **always** enters pitches `A–G` (`X` toggles Chord-Stack; zero `Alt+*` shortcuts); typing inside `MiniDSL/LyricStrip`, `InlineTokenEditor`, or `CommandPalette` fires `0` Canvas/Transport shortcuts; `Esc` always returns focus to `Canvas`. |
| **AC-7** | US-4 | Go Core + Playwright E2E | **2D Selection Algebra:** Keyboard (`W`, `Shift+W`, `K/J`, `Shift+K/J`, `Shift+Left/Right`) and pointer gestures cleanly form `Event`, `VerticalSlice`, `VoicePhrase`, and `RegionBlock` selections; batch mutations (transpose, dynamics, slurs/hairpins, delete-to-rest) execute via `BatchCommand` in **1 atomic undo step**. |
| **AC-8** | US-5 | Go Core + Playwright E2E | **Golden Fixture #2 (`Homophonic Shadow Rhythm`):** After entering a 4-bar Soprano melody, placing `NoteEntry` caret on an Alto rest aligned with a Soprano onset renders Shadow Rhythm guide stems in `jiwa-overlay`; typing pitches `A–G` adopts Soprano's duration without duration-key switching; pressing a manual duration key overrides for passing tones and resumes Shadow Rhythm on the next aligned Soprano onset. |
| **AC-9** | US-6 | Go Core Unit + Playwright E2E | **Golden Fixture #3 (`Voicing Transforms`):** On any SATB `VerticalSlice` (`>= 3` pitched voices): (a) `CycleVoicingInversion` (`I`/`Shift+I`) rotates inner/lower voices keeping Soprano strictly invariant and `S >= A >= T >= B`; (b) `SetVoicingSpread` (`[`/`]`) toggles `Close ↔ Open Drop-2` idempotently keeping Soprano locked; (c) `TogglePedalLock` (`Shift+P`) locks Bass pitch across transforms. Every transform unwinds in **1** undo step. |
| **AC-10** | US-7 | Go Core Unit + Playwright E2E | **Pure-Go Mini-DSL & Lyric Strip (`pkg/core/dsl`):** Pressing `` ` `` or `L` opens the 1-line strip; submitting `g4:8 g \| a:4 b:4.` or scale degrees or `L: A-bide with me;` parses deterministically in stdlib-only `pkg/core/dsl` into 1 atomic `Patch`, skips rests and tied continuations in Lyric mode, and shows inline `{column, token, message}` errors with `0` AST mutation on invalid input. |
| **AC-11** | US-8 | Go Core Unit + Property | **Choral Linter Accuracy & "Silence = Good" (`pkg/core/lint`):** (a) 8-bar *Abide With Me* emits **`0`** diagnostics; (b) injecting Tenor `A4 (69)`, Alto `F#3 (54)`, Soprano `A5 (81)`, Bass `E2 (40)`, or sustained Tenor `G4 >= 3/4` emits exact `TESSITURA_*` diagnostics anchored on head `eventId`; (c) injecting `∥5` (simple/compound), `∥8`, and adjacent `VOICE_CROSSING` (`U < L`) emits exact `eventIds`; (d) repeated chords, unison repetitions, oblique/contrary motion, `P5->d5`, adjacent unisons (`U == L`), rests, and Piano/Melody parts emit **`0`** false positives; (e) runtime **`< 1ms`** on 8–32 bar SATB+Piano. |
| **AC-12** | US-8 | Playwright E2E | **Non-Blocking Linter Overlay & Posture Separation:** In `Arrange`, tessitura strain renders soft amber halos centered at `(anchorX, noteheadCenterY)` and voice-leading dashed hairlines reveal on hover/selection without blocking any edit; switching to `Rehearse` hides all linter nodes (`0` visible). |
| **AC-13** | US-9 | Go Core + Playback Gate #3 | **Expressive Multi-Part `PlaybackCompiler` & `< 450 KB` Audio Pack:** `Compile(score)` emits per-part `PartID`, merges tied chains into 1 sustained `TimedEvent` + `N` `PlayheadSpan`s, shapes velocity across `pp..ff` and hairpins (`Velocity -> EndVelocity`), and applies deterministic FNV-64a humanization (zero `math/rand`, byte-identical CLI ↔ WASM). Combined local audio pack (14 Piano MP3s + 4 looped Vocal Formant Pad WAVs) stays **`<= 450 KB`** with verified zero-click loop continuity, `0` external CDN calls, and headless CI `SynthFallback`. |
| **AC-14** | US-9 | Playback Unit + Playwright E2E | **Hot Edit-While-Playing (Beat-Boundary Swap):** Dispatching edits during `Playing` in `Arrange` recompiles `PlaybackPlan` in **`< 2ms`** and hot-swaps on the next beat boundary (`>= 25ms` lead) without stopping transport; untouched sustaining voices keep ringing, invalidated voices micro-fade over `15ms`, `0` stuck/double-triggered voices or `InvalidStateError` occur, deleted playing bars handle cleanly, and `60fps` `rAF` makes **`0` WASM calls**. |
| **AC-15** | US-10 | Playback Unit + Playwright E2E | **Rehearse Posture Spotlight, Hard Solo, Missing-One & 2D Stage:** Clicking `A` Part Pill sets Alto `0 dB` (`1.0`) Lead Blend / `100%` opacity and `S, T, B` to **`-11 dB` (`≈ 0.282`)** Warm Vocal Formant Pad / **`28%` CSS opacity (`0ms` re-render)**; `Shift+Click` Hard Solo mutes non-focused parts (`0.0`); `M` Missing-One mutes target (`0.0`) keeping target `100%` visible and ensemble `0 dB`. Dragging `140×80px` 2D Stage tokens updates `StereoPannerNode.pan` (`[-0.85..+0.85]`) and depth gain (`0..-6 dB`) smoothly (`15ms` ramp). |
| **AC-16** | US-11 | Playback Unit + Playwright E2E | **Bar-Range Loop Bracket & Client-Side Tempo Trainer:** Dragging measure numbers pins Loop Bracket `[M..N]` wrapping sample-accurately with `0` clicks; selecting `75% | 90% | 100% | +5%/loop` scales playback clock & `60fps` playhead strictly client-side (advancing `+5%` per loop up to `100%`, sync `<= 25ms`) with **`0` AST mutations**, **`0` WASM calls**, and `isDirty` unchanged. |
| **AC-17** | US-12 | Go Core + Playwright E2E | **Serverless `#s=...` Read-Only Rehearsal Link (`JW1`):** Encoding 8-bar *Abide With Me* with lyrics produces a complete URL hash strictly **`< 4096` chars** (`~1.1–1.2 KB` projected). Opening `#s=...&mode=rehearse&focus=alto&loop=1-4&rate=0.8` in fresh desktop (`1280×800`) and mobile (`390×844`) contexts hydrates losslessly into Read-Only Rehearse Posture with Alto Spotlight, Loop `[1..4]`, and `80%` rate active, blocks edits until `Fork to Arrange`, and plays on first tap (`< 300ms`). Payloads `> 4096` chars trigger graceful `.jiwa.json` fallback; decompression enforces `256 KB` zip-bomb cap. |
| **AC-18** | US-12 | Go Core + CLI/WASM Parity | **Golden Fixture #4 (`MusicXML v1 Round-Trip`):** Exporting 8-bar *Abide With Me* via stdlib-only `pkg/core/musicxml` and re-importing restores all 4 parts, clefs (`treble`, `treble-8vb`, `bass`), key, time, tempo, pitches (`A♮4`), rational durations, dots, ties, slurs, dynamics, and lyrics with `0` warnings and exact bar capacities; unsupported tags emit deterministic sorted non-fatal warnings without corrupting measures. |
| **AC-19** | All | Go Core + Ontology + Gate #2 | **Gate #2 — 8-Domain Ontology Purity & WASM Budget:** `pkg/core/{measure,note,score,session,playback,lint,dsl,musicxml}` remain 100% stdlib-only (`0` external imports, `0` illegal `float64`, ISP `<= 4`), registered in `docs/ontology.cue` passing `bizwf ontology check` and `TestStaticCorePurity`; `Apply + PlaybackCompiler + lint` runs **`< 5ms` p95** in WASM on 8-bar SATB+Piano; `jiwa-core.wasm` stays **`< 2.5 MB` gz**; native CLI ↔ browser WASM outputs are byte-identical across all 4 golden fixtures. |
| **AC-20** | All | Full CI Release Gate | **Zero-Error Verification & Out-of-Scope Guardrails:** `go test -race -count=1 ./...`, `tsc --noEmit`, Vitest unit/contract tests, and offline Playwright E2E tests (external origins aborted) pass with `0` errors and `0` console/page errors; static audit confirms `0` stubs for deferred Epic 3 (AI/MCP/`TakeGroup`) or Epic 4 (*notasi angka*) and `0` custom Western staff engraving outside `EngraverPort`. |

---

## 7. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Acyclic Dependency DAG
- **`score-core` (`pkg/core/*` pure Go stdlib-only + `cmd/jiwa-wasm` + `cmd/jiwa-cli`):** 8 pure domains (`measure -> []`, `note -> [measure]`, `score -> [measure, note]`, `session -> [score]`, `playback/lint/dsl/musicxml -> [measure, note, score]`). Owns v2.0 AST, Span reconciliation, `BatchCommand`, `PlaybackCompiler`, Choral Linter, Mini-DSL parser, MusicXML v1 codec, and `JW1` Rehearsal Hash codec. `syscall/js` stays strictly inside `cmd/jiwa-wasm`.
- **`engraver` (`web/src/engraver/`):** `EngraverPort` backed by vendored `verovio@4.5.1` WASM + multistaff MEI 5.0 serializer + page-CTM-cached `SvgDomGeometryExtractor`. Read-only over `ScoreDTO`; zero editor/audio state.
- **`playback` (`web/src/playback/`):** `WebAudioPlayer` consuming immutable `PlaybackPlan`. Owns dual-input per-part Spotlight/Stage bus graph, 4-zone looped WAV + 3-band formant bank Vocal Pad, 14-zone Piano sampler, two-phase Beat-Boundary Hot-Swap reducer, integer basis-point Tempo Trainer + Loop Wrap scheduler, and headless CI `SynthFallback`. Zero AST walking, zero WASM calls.
- **`editor-ui` (`web/src/editor/`):** Vanilla TypeScript + Vite + direct SVG overlay (`jiwa-overlay`). Owns Chrome Detox `36px` header, clickable score tokens, Micro-HUD, 4-scope Focus/Keymap router, 2D Selection Algebra, Shadow Rhythm & Linter overlay projection, Rehearse Posture & 2D Choir Stage UI, and `#s=...` hash hydration. Dispatches typed Commands only.

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target (p50) | Hard Ceiling (p95 / Max) | Blocker? |
| :--- | :--- | :---: | :---: | :---: |
| **Pure-Go Hot-Edit** | WASM `Apply + PlaybackCompiler + lint` (8-bar SATB+Piano) | `< 2.5ms` | **`< 5ms`** (`Apply < 1.5ms`, `Compile < 2ms`, `Lint < 1ms`) | **Yes** |
| **Multistaff Engraving** | Full `Engraver.render()` + hit-map (8-bar SATB+Piano / 32-bar SATB) | `~32–36ms` | **`< 80ms`** / **`< 180ms`** | **Yes** |
| **Spotlight Visual Dim** | Switching `S/A/T/B` Part Pill (`28%` CSS opacity) | `< 1ms` | **`< 5ms`**, **`0` WASM / Verovio calls** | **Yes** |
| **Hot-Swap Audio Lead** | Beat-boundary swap lead & anti-click micro-fade | `25ms` lead / `15ms` fade | **`0` stuck/double voices, `0` stops** | **Yes** |
| **60fps Hot Path** | `rAF` playhead frame JS work & Tempo Trainer scaling | `< 0.5ms` | **`< 2ms`**, **`0` WASM calls** | **Yes** |
| **Playback Cold Start** | First `Space`/tap gesture → first sound (desktop & mobile) | `< 120ms` | **`< 300ms`** (`< 50ms` warm) | **Yes** |
| **Go WASM Payload** | `jiwa-core.wasm` (`-trimpath -ldflags="-s -w"`, gzipped) | `~1.85 MB` | **`< 2.5 MB`** (`< 2,621,440 B`) | **Yes** |
| **Audio Pack Budget** | Total `web/public/audio/*` (14 Piano MP3 + 4 Vocal WAV) | `~414.4 KB` | **`<= 450 KB`** (`0` CDN requests) | **Yes** |
| **Rehearsal Link Size** | 8-bar SATB + lyrics `#s=1.<payload>&...` total hash | `~1,150 chars` | **`< 4096 chars`** (`256 KB` decode cap) | **Yes** |
| **Accessibility** | Full keyboard operability (`Tab` untrapped), contrast, live regions | 100% keyboard | `>= 4.5:1` contrast, `aria-live`, `>= 44px` mobile dock targets | **Yes** |

### 12-Factor Parity Constraints
Zero third-party Go dependencies in `pkg/core`; lockfile-pinned TS dependencies in `web/`; zero external runtime network requests (offline-first CI aborts all non-localhost origins); zero secrets or backend DBs (`.jiwa.json`, `.musicxml`, `#s=...` are self-contained); reproducible `GOOS=js GOARCH=wasm` + `vite build`; `cmd/jiwa-cli` shares 100% of `pkg/core` with `cmd/jiwa-wasm`; structured typed errors/warnings/diagnostics with zero stdout/stderr writes in `pkg/core`.

---

## 8. Pre-Implementation Falsification Gates (Go / No-Go Before SWE Fan-Out)

All 3 gates MUST pass green before fanning out parallel SWE implementation across the 4 domains:

1. **Gate #1 — Verovio 4.5.1 Multistaff Continuous-Flow & Hit-Map Gate (`gate1-multistaff-verovio.spec.ts`):**
   - Run 50 warm renders on 8-bar SATB + Piano (6 staves, multi-layer RH, ties, slurs, dynamics, hairpins, hyphenated lyrics) + 30 warm renders on 32-bar SATB + all-5-clefs/non-dyadic regression + `continuous`/`paginated` parity in offline Headless Chromium.
   - **Pass Criteria:** `p95 < 80ms` (8-bar SATB+Piano), `p95 < 180ms` (32-bar); `100%` `eventId`/`measureId`/`staffId`/`systemIndex` coverage (`staves.length === systems.length * staffCount`, `mNumBBox !== null`); `0` Verovio console warnings; `0` external network calls; `0` leaked DOM hosts after 10 dispose cycles.
2. **Gate #2 — Pure-Go 8-Domain Ontology, WASM Budget, Latency & Interop Gate:**
   - Register `lint`, `dsl`, `musicxml` in `docs/ontology.cue` & `pkg/core/purity_test.go`; build `jiwa-core.wasm` (`-trimpath -ldflags="-s -w"`); run `BenchmarkHotEditSATBPiano` and golden round-trips.
   - **Pass Criteria:** `bizwf ontology check` + `go test -race -count=1 ./pkg/core/...` pass (`0` violations); gzipped `jiwa-core.wasm < 2.5 MB`; `Apply + Compile + lint < 5ms` p95 in WASM; Epic 1 v1.0 `.jiwa.json` loads losslessly; 8-bar *Abide With Me* `#s=...` `< 4096` chars; MusicXML export/import round-trips with `0` warnings; Flow Auto-Tie + DeleteMeasure leave `0` dangling spans with exact 1-step Undo.
3. **Gate #3 — `< 450 KB` Vocal Formant Pad Continuity & Hot-Swap Determinism Gate:**
   - Verify total `web/public/audio/* <= 460,800 B` (Vocal WAVs `<= 131,072 B`), `manifest.json` SHA-256 integrity, and loop-point amplitude continuity (`|s[loopStart] - s[loopEnd]| < 0.005`, zero click across 10s loop).
   - Run deterministic `PlaybackSession` + `FakeClock` + `RecordingVoiceSpy` suite covering edit behind/at playhead, deleted mid/final bar, burst edits, Loop Wrap + `+5%/loop` ramp, and live rate change: **`0` stuck/double voices, `0` `InvalidStateError`, `<= 5ms` sync, `0` WASM calls in `rAF`, `0` AST mutations**, plus clean headless Chromium CI `SynthFallback`.

---

## 9. Downstream Stage Handoff Contracts

### For `ui-ux-agent` (`03a-wireframe.md` & `03b-design.md`)
- Author paired Excalidraw v2 wireframes (`./diagrams/*.excalidraw[.svg]`, zero ASCII boxes) covering `US-1`–`US-12`: Chrome Detox `36px` header + Continuous Vertical-System Flow canvas, on-canvas score tokens & Micro-HUD variants, 2D Selection Algebra (`Event`/`VerticalSlice`/`VoicePhrase`/`RegionBlock`), Homophonic Shadow Rhythm overlay, Backtick Mini-DSL/Lyric Strip, "Silence = Good" amber tessitura halo + hover-revealed voice-leading hairline, Rehearse Posture (`S/A/T/B` Part Pills with `28%` Spotlight dimming, Loop Bracket drag, Tempo Trainer, `140×80px` 2D Acoustic Choir Stage), and Mobile `390×844` Read-Only `#s=...` Rehearsal Dock (`>= 44px` tap targets).
- Enforce the frozen **collision-free keymap** (`A–G` sacred, `X` Chord-Stack, `I`/`Shift+I` Inversion, `K`/`J` Staff Up/Down, `\` Posture toggle, zero `Alt+*`) and 4-scope focus isolation in the `?` Shortcut Legend and component focus specs.

### For `qa-agent` (`03c-test-fixtures.md`)
- Author independent black-box golden fixtures strictly from this PRD:
  1. `abide-with-me-satb.fixture.json` (`AC-1`, `AC-4`, `AC-11`, `AC-13`, `AC-17`, `AC-18`: frozen 4-bar & 8-bar Eb-major `4/4` `96 BPM` SATB chorale with `0` lint warnings)
  2. `shadow-rhythm-and-auto-tie.fixture.json` (`AC-3`, `AC-8`: cross-barline Flow Auto-Tie atomic `Patch` + 1-step Undo + Alto Shadow Rhythm pitch entry & eighth-note passing-tone override)
  3. `voicing-and-choral-lint.fixture.json` (`AC-9`, `AC-11`: `CycleVoicingInversion`, `SetVoicingSpread` Close/Open, `TogglePedalLock`, positive lint injections `TESSITURA_*`/`∥5`/`∥8`/`CROSS` + negative zero-false-positive cases)
  4. `dsl-and-lyric-strip.fixture.json` (`AC-10`: Note-DSL, scale degrees, `L:` hyphenated lyrics skipping rests & tied continuations, and syntax-error zero-mutation cases)
  5. `musicxml-and-rehearsal-link.fixture.json` (`AC-17`, `AC-18`: MusicXML v1 round-trip + unsupported-tag warning matrix + `#s=1.<payload>&mode=rehearse&focus=alto&loop=1-4&rate=0.8` desktop/mobile hydration + `> 4096`-char fallback)
  6. `v1-legacy-compat.fixture.json` (`AC-2`: Epic 1 `.jiwa.json` v1.0 lossless load & playback/engraving regression)
- Map `AC-1` through `AC-20` 1-to-1 to Go unit/property/CLI tests, Vitest contract tests, and offline Playwright E2E oracles for `seit-agent`.

### For `software-principal` (`04a-trd-i-c4.md`)
- Author C4 Level 1 & Level 2 diagrams + Layer-2 Cross-Domain State Handoff (`04a-state-handoff.excalidraw[.svg]`) spanning `score-core`, `engraver`, `playback`, and `editor-ui`.
- Freeze exact Go 8-domain package interfaces & `docs/ontology.cue` schema, `cmd/jiwa-wasm` & `cmd/jiwa-cli` envelopes, `ScoreDTO`/`Command`/`BatchCommand`/`Span`/`Diagnostic`/`PlaybackPlan` v2.0 TypeScript contracts, extended `EngraverPort` (`EventHitBox`/`MeasureHitBox`/`StaffHitBox`/`SystemHitBox`, `layoutMode`), `WebAudioPlayer` hot-swap/Spotlight/Stage port, and Gate #1–#3 executable test specs.

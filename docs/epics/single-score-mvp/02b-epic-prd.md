# 02b. Epic PRD — `single-score-mvp`

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: human`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`  
> **Planned Bounded Domains:** `score-core`, `engraver`, `playback`, `editor-ui`  
> **Research Council Roster:** Product Manager, Software Architect, Music Engraving Specialist, Symbolic Music AST Architect, Web Audio Playback Engineer, Notation UX & Keyboard Ergonomist

---

## 1. Problem Framing & Product Vision

### Problem Statement
Musicians and arrangers sketching melodies on a laptop face a broken trade-off: desktop notation suites (Sibelius, MuseScore, Dorico) impose heavy native installs and opaque internal state, while lightweight web notation demos sacrifice keyboard-first speed, break bar rhythms with floating-point beat math, and tightly couple musical semantics to DOM/canvas rendering. Simultaneously, future agentic composition workflows (Epic 3) and alternative notation renderers such as Indonesian *notasi angka* (Epic 4) require a notation-agnostic, deterministic semantic AST with stable node IDs and headless CLI parity.

### Target Personas

| Persona | Profile & Environment | Core Job-to-Be-Done | Epic 1 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Primary: Laptop Melody Arranger ("Raka")** | Composer, choir arranger, or songwriter on a MacBook/Linux laptop without a numeric keypad. | Capture a melody rapidly from the keyboard, audition it immediately with realistic piano audio, refine pitches/rhythms, and save a portable file. | Sibelius-speed laptop entry (`< 60s` for 8 bars), unbreakable bar rhythm invariants, instant `Space` piano playback with synchronized playhead, lossless `.jiwa.json` save/load. |
| **Secondary: Agentic & CLI Workflow Developer ("Nadia")** | Engineer building automated verification pipelines and preparing Epic 3 (MCP/LLM auditioning) and Epic 4 (*notasi angka*). | Manipulate and verify scores deterministically across native Go CLI and browser WASM using identical Commands, rational beats, and stable node IDs. | Pure stdlib Go core (`pkg/core`), zero float beats, deterministic monotonic IDs (`m_`, `v_`, `e_`), byte-identical native CLI and WASM execution. |

### North-Star Measurable Exit Criterion
A musician on a standard laptop keyboard (no numpad required) can enter an 8-bar melody (*Happy Birthday*, `3/4` time with 1-beat pickup) purely from the keyboard in **under 60 seconds**, view a cleanly engraved treble staff with accurate beaming and accidentals, press `Space` to hear Web Audio piano playback with a smoothly synchronized moving playhead, undo/redo every edit cleanly (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`), and export/reload `.jiwa.json` with zero data loss.

---

## 2. Research Council Decisions (Resolving All 5 Destination Challenges)

The 6-member Research Council evaluated and resolved every open challenge from `01-destination-document.md` into binding Epic 1 product and architecture decisions:

### Decision 1: Delegated Engraver Backing Engine — **Verovio WASM (`MEI -> SVG`)**
- **Decision:** Commit to **Verovio WASM** (standard non-Humdrum build, `verovio/wasm` + `verovio/esm`) behind the narrow TypeScript `Engraver` port (`Score -> RenderedScore`), fed by a pure, unit-tested TypeScript `Score -> MEI` serializer (~250 LOC).
- **Rationale:**
  1. Preserves every AST `@xml:id` verbatim on SVG `<g>` nodes (`<note xml:id="e_1">` → `<g class="note" id="e_1">`), guaranteeing deterministic `100%` `eventId -> BBox` hit-mapping for notes and rests.
  2. Provides full multi-system page layout, justification, clef/key repetition on line wraps, and native `<measure metcon="false" n="0">` pickup-bar spacing — whereas VexFlow is a glyph library lacking a system layout engine (which would violate `AGENTS.md`'s rule against building custom engraving layout).
  3. Eliminates an Epic 2 rewrite (Verovio natively handles SATB `<staffGrp>`, multi-`<layer>` collision avoidance, cross-system ties/slurs, lyrics, and MusicXML import).
- **Mandatory Serializer Pre-Passes:** Because Verovio does not auto-group `<beam>` tags or render visible glyphs from `@accid.ges` alone, the pure `Score -> MEI` serializer runs two deterministic rational passes: (a) metric `<beam>` grouping for `< 1/4` runs (`4/4`: half-bar/beat groups; `3/4`, `2/4`, `5/4`: per-quarter beat; compound `6/8`, `9/8`, `12/8`: per `3/8` beat; odd/non-dyadic meters such as `7/8`, `5/10`, `8/10`: per beat unit `1/D` or sub-beat group, never crossing barlines), and (b) bar-state accidental resolution emitting explicit `@accid` (plus cautionary accidentals on next-bar reversion).
- **Arbitrary & Non-Dyadic Time Signature Serialization (`5/10`, `8/10`, etc.):** Serialize arbitrary `TimeSignature{Beats, BeatType}` directly to MEI `meter.count="{Beats}" meter.unit="{BeatType}"` (supporting any positive integer numerator and denominator, including irrational/non-dyadic denominators like `10`). For non-dyadic event durations (such as a `1/10` beat or non-dyadic residual rest), serialize using exact rational mensural/tuplet scaling against the nearest power-of-2 base duration (e.g., `1/10 = (4/5) × (1/8)` via `<tuplet num="5" numbase="4"><note xml:id="..." dur="8"/></tuplet>`) while preserving `@xml:id` 1:1 on the underlying `<note>` / `<rest>` element.
- **Strict 1:1 `<mRest>` Bijection Rule:** Emit `<mRest xml:id="{event.id}"/>` **only** when a non-pickup measure contains literally one `Rest` event equal to `EffectiveCapacity(m)` (e.g., an empty `4/4`, `2/4`, `5/10`, or `8/10` bar). When a measure contains multiple rests (e.g., empty `3/4` `[Rest(1/2), Rest(1/4)]` or partially filled bars), emit each `<rest xml:id="{event.id}"/>` individually so `100%` of AST `eventId`s resolve to distinct non-zero BBoxes.
- **Unbounded Multi-Page Engraving:** Because Epic 1 imposes **no upper limit on measure count**, `Engraver` supports Verovio multi-page vertical output (`getPageCount()` + stacked/virtualized page SVGs) so scores with hundreds of measures remain responsive without a single monolithic DOM reflow.
- **Coordinate Normalization:** All returned `BBox` and `anchorX` (notehead center, excluding leading accidentals) coordinates MUST be normalized into the single root SVG `viewBox` coordinate space (`0 0 W H`) per page/sheet so browser zoom/resize never invalidates hit-maps and `60fps` overlay updates cause zero DOM reflows.
- **Contingency Rule (Gate #1):** If Verovio fails Pre-Implementation Gate #1 (`p95 >= 50ms` on 8 bars or gzipped WASM `> 2.0 MB`), fall back to VexFlow only after passing the identical 5-criterion Gate #1 harness.

### Decision 2: Flexible Time Signatures (Including Non-Dyadic `5/10`, `8/10`), Anacrusis & Frozen *Happy Birthday* Transcription
- **Flexible Arbitrary Rational Time Signatures:** `TimeSignature{Beats, BeatType}` accepts **any positive integers `Beats >= 1` and `BeatType >= 1`** (not limited to power-of-2 denominators), with exact rational capacity `BarDuration = Fraction{Beats, BeatType}` reduced via GCD (e.g., `4/4 = 1/1`, `3/4 = 3/4`, `6/8 = 3/4`, `7/8 = 7/8`, `5/10 = 1/2`, `8/10 = 4/5`). The UI exposes quick presets (`4/4`, `3/4`, `2/4`, `6/8`, `5/4`, `7/8`) alongside custom `Beats / BeatType` integer inputs so musicians can enter arbitrary meters such as `5/10` or `8/10` directly.
- **Anacrusis / Pickup Measure:** Support an explicit optional **anacrusis / pickup duration** (`capacityOverride?: Fraction`) on Measure 0 (`index == 0`), where `0 < capacityOverride < BarDuration` (UI presets: `None`, `1/16`, `1/8`, `1/4`, `1/2`, plus `k/BeatType` beat-unit multiples strictly `< BarDuration`).
- **Rationale:** Adds one optional field on `MeasureMeta[0]`, preserves the universal capacity invariant (`sum(event.duration) == EffectiveCapacity(m)`), maps natively to Verovio `<measure n="0" metcon="false">`, requires zero special-case math in `PlaybackCompiler`, and eliminates two awkward silent beats before "Happy" plays on `Space`.
- **Metric Origin Rule:** A pickup measure sits at the tail of a metrical bar: `metricOrigin = BarDuration - EffectiveCapacity`. For a `1/4` pickup in `3/4`, `metricOrigin = 2/4` (beat 3). Display bar numbering labels a pickup bar as Bar `0` and the first full bar as Bar `1`.
- **Frozen Golden Fixture #2 (*Happy Birthday*, C Major, `3/4`, `120 BPM`, straight eighths `1/8 + 1/8`):**
  - 9 measures total (Bar `0` pickup `1/4` + Bars `1..8` full `3/4`), **25 pitched notes + 1 auto-filled trailing rest = 26 events**, exact total duration **`25/4` whole notes (`12.50s`)**:
    - **Bar 0 (pickup, `1/4`):** `G4(1/8), G4(1/8)` *(0.00s)*
    - **Bar 1 (`3/4`):** `A4(1/4), G4(1/4), C5(1/4)` *(0.50s)*
    - **Bar 2 (`3/4`):** `B4(1/2), G4(1/8), G4(1/8)` *(2.00s)*
    - **Bar 3 (`3/4`):** `A4(1/4), G4(1/4), D5(1/4)` *(3.50s)*
    - **Bar 4 (`3/4`):** `C5(1/2), G4(1/8), G4(1/8)` *(5.00s)*
    - **Bar 5 (`3/4`):** `G5(1/4), E5(1/4), C5(1/4)` *(6.50s — tests `G4 -> G5` octave leap)*
    - **Bar 6 (`3/4`):** `B4(1/4), A4(1/4), F5(1/8), F5(1/8)` *(8.00s)*
    - **Bar 7 (`3/4`):** `E5(1/4), C5(1/4), D5(1/4)` *(9.50s)*
    - **Bar 8 (`3/4`):** `C5(1/2), Rest(1/4)` *(11.00s; auto-rest at 12.00s, end 12.50s)*

### Decision 3: Beat-Overflow Semantics & Generalized Rational Auto-Rest Fill
- **Strict Rejection (`ErrBarOverflow`):** Because cross-barline ties are deferred to Epic 2, any mutation whose span exceeds `EffectiveCapacity(m)` (`PutEvent`, `SetEventDuration`, or shrinking `TimeSignature`/`PickupDuration` over existing non-rest notes) MUST fail with typed error `ErrBarOverflow` carrying `{measureId, voiceId, offset, attemptedDuration, remainingCapacity}`.
- **Zero-Mutation Guarantee:** On `ErrBarOverflow`, the AST is byte-for-byte unchanged, no undo entry is appended, cursor position stays anchored, and the UI displays non-destructive amber caret feedback + exact actionable recovery hint (zero modal dialogs).
- **Generalized Exact Rational Rest Decomposition (Dyadic + Non-Dyadic Safe):**
  - **Dyadic meters & spans** (`BeatType` is a power of 2 and `[barStart, barEnd)` endpoints are multiples of `1/16`): decompose greedily from `{1/1, 1/2, 1/4, 1/8, 1/16}` selecting the largest `d <= remaining` where `(metricOrigin + pos).IsMultipleOf(d)`. This guarantees beat-boundary-safe Western engraving rests (e.g., `4/4` after `Note(1/4)` produces `[Rest(1/4), Rest(1/2)]`; `3/4` after `Note(1/4)` produces `[Rest(1/4), Rest(1/4)]`; never bridging beats 2–3).
  - **Non-dyadic / irrational meters & spans** (e.g., `5/10`, `8/10`, `3/6`, `7/12`, or any remainder whose reduced denominator is not a power of 2): an empty non-pickup bar initializes as a single full-capacity whole-bar `Rest(EffectiveCapacity)` (rendered as `<mRest/>`); partial gaps decompose along exact meter beat-unit boundaries (`1/BeatType`, e.g., `1/10`) and dyadic powers where aligned, emitting an exact reduced rational residual `Rest(rem)` if needed so termination is mathematically guaranteed and `sum(event.duration) == EffectiveCapacity(m)` holds across **100%** of arbitrary `Beats/BeatType` meters.
  - **ID Preservation:** Unchanged events/rests at identical `(offset, duration)` retain their existing `EventID`.

### Decision 4: Laptop-First Keyboard Ergonomics (No Numpad Required)
- **Frozen Keymap (Sibelius Keypad Order on Top Row + Numpad Mirror):**
  - **Durations (Sticky):** `2` = Sixteenth (`1/16`), `3` = Eighth (`1/8`), `4` = Quarter (`1/4`, default), `5` = Half (`1/2`), `6` = Whole (`1/1`), **`7` = Active Meter Beat Unit (`1/BeatType`)** (e.g., `1/10` in `5/10` or `8/10`, `1/8` in `6/8`/`7/8`, `1/4` in `4/4`/`3/4`, enabling direct beat-by-beat keyboard entry in any arbitrary or non-dyadic meter). (`1` reserved for 32nd and `.` reserved for dotted durations in Epic 2 — non-destructive status hint, zero future keymap breakage.)
  - **Entry:** `A–G` (case-insensitive, enters diatonic pitch in active key signature via nearest-octave placement), `R` (rest of active duration).
  - **Deterministic Nearest-Octave Placement:** Uses linear diatonic staff position `octave * 7 + stepIndex(C=0..B=6)`. First pitched note defaults to octave `4` (`C4–B4`); subsequent notes scan backward across rests/barlines to the nearest prior `Note` and pick `o ∈ {prev-1, prev, prev+1}` (clamped to `C3..C7`) minimizing diatonic distance. Because `7` is odd, distance is uniquely in `{0, 1, 2, 3}` (mathematically tie-free).
  - **Pitch & Accidental Modifiers (Unified Target: `selectedEventId` in `Navigate`, `lastEnteredEventId` in `NoteEntry`):**
    - `Up` / `Down`: shift ±1 diatonic step within active key signature.
    - `Shift+Up` / `Shift+Down` (alias `Cmd/Ctrl+Up/Down`): shift ±1 octave, clamped to `C3..C7`.
    - `=` (aliases `+`, `#`): Sharp (`♯`); `-` (alias `_`): Flat (`♭`); `0`: Natural (`♮`). Zero conflict with `A–G` pitch keys.
  - **Navigation, Deletion & Seamless Bar Growth:**
    - `N` / `Enter` enters `NoteEntry`; `Esc` exits `NoteEntry` or stops playback to `Navigate`.
    - `Left` / `Right` moves event-by-event; `Cmd/Ctrl+Left/Right` jumps bar-by-bar; `Home` / `End` jumps to score start/end.
    - `Backspace` (in `NoteEntry`: step back 1 event and replace with rest; in `Navigate`: replace selected note with rest); `Delete` replaces current event with rest (bar invariant preserved).
    - **Ghost End-of-Score Caret (`+`):** Filling the final beat of the last bar parks the caret at a ghost `+` slot (avoiding dangling empty bars); typing `A–G` or `R` there atomically appends a new measure + inserts the event in **1 undo step**. Explicit `Cmd/Ctrl+B` appends a bar; `Cmd/Ctrl+Backspace` deletes the current bar (guarded when `len == 1`).
  - **Transport, History & File I/O:** `Space` (play/pause from selection/cursor, or from Bar 0 if at ghost end caret), `Shift+Space` (play from start), `Cmd/Ctrl+Z` (undo), `Cmd/Ctrl+Shift+Z` / `Ctrl+Y` (redo), `Cmd/Ctrl+S` (export `.jiwa.json`), `Cmd/Ctrl+O` (open `.jiwa.json`), `?` (toggle shortcut legend).
- **`< 60s` Keystroke Budget Proof:** Entering the full 9-bar *Happy Birthday* transcription requires exactly **39 entry keystrokes** (`25` pitches + `11` duration switches + `3` octave shifts + `0` manual bar-adds; 22/25 notes = 88% land in the exact octave automatically). Including 3s setup and 2 typo corrections, a typical laptop musician (1.5 keys/s) completes the entire melody in **~34 seconds** (comfortably `< 60s`).

### Decision 5: Sounding Pitch Single Source of Truth, Local Piano Sampler & Headless CI Fallback
- **Canonical Sounding Pitch:** `Note.Pitch` stores `{step: "C".."B", alter: -1|0|+1, octave: 3..7}` representing the **true sounding spelled pitch** (e.g., diatonic B-flat in F major is `{step: "B", alter: -1, octave: 4}`). `PlaybackCompiler` computes MIDI directly via `(octave + 1)*12 + stepSemitone[step] + alter` with zero accidental double-application, while `Engraver` computes visible accidental glyphs from `(Pitch, KeySignature, barAccidentalState)`.
- **`PlaybackPlan` Contract (`Score -> PlaybackPlan`):** Emits **all** events (notes AND rests, with `isRest: true, midiPitch: -1, velocity: 0` for rests) in exact rational `startBeat`/`durationBeat` (whole-note units) plus gapless `startSec`/`durationSec` computed once from reduced fractions (`(num * 240) / (den * tempoBpm)`). Zero floating-point drift; smooth playhead interpolation across silent beats.
- **Locally-Bundled Piano Sampler:** Ship **13 locally-bundled acoustic piano MP3 samples** (minor-third spacing `C3`–`C6`, mono 44.1 kHz 96 kbps CBR, ~330 KB total, permissively licensed CC0/CC-BY source via checked-in build script) with decode-time leading-silence trim (removing ~25ms MP3 encoder padding) and priority decode of only the samples used by the current score on first `Space` gesture (`~45–95ms` gesture-to-sound, well under `< 300ms`). **Zero external CDN requests.**
- **Deterministic CI Fallback (`SynthFallback` + `ClockSource`):** If sample decode fails/times out, `?audio=synth` is set, or headless Chromium reports a frozen `AudioContext.currentTime`, automatically switch to a 2-oscillator + LPF ADSR Web Audio piano synth (`SynthFallback`) paired with `PerformanceClock` (`performance.now() / 1000`) when audio hardware clocks are stalled — ensuring `100%` deterministic Playwright E2E playhead and playback tests.

---

## 3. Frozen Scope & Musical Vocabulary

### Epic 1 Musical Vocabulary

| Dimension | Frozen Epic 1 Scope | Validation & Forward-Compatibility Rules |
| :--- | :--- | :--- |
| **Structure** | Single `Part`, single `Staff` (`treble` clef), single `Voice` per `Measure` | AST stores `MeasureMap`, `Parts[]`, `Staves[]`, `Measures[]`, `Voices[]` as slices so Epic 2 SATB adds zero breaking schema changes. |
| **Time Signatures** | **Flexible arbitrary rational `Beats / BeatType`** (`Beats >= 1`, `BeatType >= 1` integers, including non-dyadic meters such as `5/10`, `8/10`, plus presets `4/4` default, `3/4`, `2/4`, `6/8`, `5/4`, `7/8`) | Exact `BarDuration = Fraction{Beats, BeatType}` (reduced); score-wide from Bar 0 in Epic 1, sparse mid-score changes in Epic 2 (`MeasureMeta.TimeSignature`). |
| **Pickup / Anacrusis** | Optional on Bar 0 (`capacityOverride`) | Exact rational `0 < cap < BarDuration` (UI presets: `None, 1/16, 1/8, 1/4, 1/2` + `k/BeatType` multiples `< BarDuration`). |
| **Key Signatures** | 7 Major keys: `C, G, D, A, F, Bb, Eb` (`fifths ∈ [-3..+3]`, `mode: "major"`) | Schema accepts `fifths ∈ [-7..+7]` and `"minor"` for Epic 2+. |
| **Durations** | Standard dyadic `1/1`, `1/2`, `1/4` (default), `1/8`, `1/16`, **plus active meter beat unit `1/BeatType`** (e.g., `1/10` in `5/10` / `8/10`) and exact rational residual rests | Exact reduced `Fraction{num, den}` (`den > 0`); zero floating-point beats. |
| **Accidentals** | Flat (`-1`), Natural (`0`), Sharp (`+1`) | Stored as sounding `Pitch.Alter`; schema allows `-2..+2` for Epic 2+. |
| **Pitch Range** | `C3` (MIDI 48) – `C7` (MIDI 96) inclusive | Practical treble-staff bounds; clamps transposition cleanly without overflow. |
| **Tempo** | `40` – `240` BPM integer (default `120` BPM) | Structured `Tempo{beatUnit: 1/4, bpm}` ready for compound meters in Epic 2. |
| **Score Bounds** | **Minimum `1` measure; NO artificial upper limit on measure count** (default blank score = 4 bars of `4/4`, C Major, `120` BPM) | Unbounded dynamic `MeasureMap`/`Measures` slices (bounded only by host/browser memory); deleting the final remaining measure fails cleanly with `ErrMinMeasures`. |
| **File Format** | `.jiwa.json` (`schemaVersion: "1.0"`) | Strict load validation: rejects unsupported major version, invalid fractions, duplicate IDs, or broken bar capacity sums. |

### Explicit Out-of-Scope Guardrails (Deferred to Epics 2–4)
Do **not** implement UI controls, commands, or dead stubs in Epic 1 for:
- AI agent, LLM command bar, MCP bridge, or shadow-note diffing (Epic 3)
- Multi-part / SATB staves, multi-voice polyphony, bass/alto/tenor clefs (Epic 2)
- Dotted durations, `1/32` notes, free-form nested/polyrhythmic tuplets (beyond exact meter-beat representation for non-dyadic time signatures), ties, slurs, dynamics, articulations, lyrics (Epic 2)
- Full MusicXML import/export (Epic 2)
- Custom Western staff engraving engine from scratch (Never)
- Indonesian numbered musical notation / *notasi angka* renderer (Epic 4 — AST stays strictly notation-agnostic)
- Multi-score library, user accounts, cloud storage, authentication, or mobile/touch layouts

---

## 4. Business & User Lifecycle (State Model)

Three coupled, user-facing lifecycles govern the editor experience (**Editor Session Mode**, **Document Persistence & History**, and **Audio Readiness**). Lower-level cross-domain handoffs and per-domain internal reducer states are explicitly deferred to `04a-trd-i-c4.md` and `domains/*/05a-trd-ii.md`.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants & Edge-Case Contracts
1. **Initial Session Entry:** A new blank score opens in **`NoteEntry`** (Bar 1, Beat 0, quarter-note duration active) and **`NewClean`**. Loading an existing `.jiwa.json` opens safely in **`Navigate`** (first event selected) and **`Saved`**.
2. **Read-Only Guard During `Playing`:** Pressing mutating keys (`A–G`, `R`, `Backspace`, `Delete`, `Cmd/Ctrl+Z`) while **`Playing`** does **not** mutate the AST or disrupt playback; a calm status hint displays *"Playing — press Space to pause or Esc to stop and edit."* Only `Space` (→ `Paused`) and `Esc` / end-of-score (→ `Navigate`) exit `Playing`.
3. **Zero Stale Playhead During `Paused`:** Explicit edit/navigation actions (`N`/`Enter` → `NoteEntry` at paused beat; arrows/click/Undo/Redo → `Navigate`) immediately cancel the paused playhead so the audio timeline never desyncs from an edited score. Raw `A–G`/`R` presses while `Paused` are safely ignored with a calm hint (*"Paused — press Space to resume, or N to edit here"*). Tab backgrounding (`visibilitychange === 'hidden'`) automatically pauses playback at the exact current timestamp.
4. **Zero-Mutation `ErrBarOverflow` Self-Loop:** Overflowing a bar keeps the session in **`NoteEntry`**, leaves the AST and undo stack untouched, flashes the caret warm amber, and announces remaining beat capacity via `aria-live="assertive"`.
5. **Single-Gesture Audio Unlock (Zero Double-Tap):** Pressing `Space` in **`Audio: Idle`** synchronously unlocks the browser audio session, transitions through **`Loading`** (decoding only priority samples for the active score in `< 150ms`), and chains directly into **`Playing`** (`Ready` with piano sampler, or `Fallback` with Web Audio synth) without requiring a second `Space` press.
6. **Dirty Tracking & Undo Branch Truncation:** `Dirty` reflects `revision !== cleanRevision` (returning to `Saved` or `NewClean` if the user undoes back to the saved/initial revision). Any new mutation while redo history is non-empty truncates the redo branch. Browser `beforeunload` and `Cmd/Ctrl+O` guard against accidental loss of `Dirty` work.

---

## 5. Prioritized User Stories (`US-1` – `US-8`)

| ID | Priority | Owning Domains | User Story |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core`, `editor-ui` | **Score Setup & Unbounded Measure Structure:** As a **musician**, I want to create a new score with title/composer, flexible arbitrary time signature (presets `4/4, 3/4, 2/4, 6/8, 5/4, 7/8` plus custom positive integer `Beats/BeatType` including non-dyadic meters like `5/10` and `8/10`), optional pickup bar on Bar 0, key signature (`C, G, D, A, F, Bb, Eb` major), and tempo (`40–240` BPM), and grow/remove measures freely with no artificial upper measure cap, so that I can frame melodies of any meter and length. |
| **US-2** | **P0** | `score-core`, `editor-ui` | **Sibelius-Style Laptop Keyboard Entry:** As a **laptop musician**, I want to pick rational durations (`2–6` standard dyadic + `7` active meter beat unit `1/BeatType`), type pitches (`A–G`) with tie-free nearest-octave placement, enter rests (`R`), apply accidentals (`=`, `-`, `0`), and seamlessly append bars at the ghost end caret, so that I can enter an 8-bar melody in under 60 seconds without a numpad or mouse. |
| **US-3** | **P0** | `score-core`, `editor-ui` | **Bar Auto-Rest Invariants & Beat-Overflow Guard:** As a **musician**, I want every measure (across standard, odd, non-dyadic like `5/10`/`8/10`, and pickup bars) to automatically fill remaining gaps with exact rational rests on insert or delete, and to strictly reject overflowing durations with calm inline feedback, so that my score never becomes rhythmically illegal. |
| **US-4** | **P0** | `score-core`, `engraver`, `editor-ui` | **Navigation, Pointer Hit-Testing & Pitch Editing:** As a **musician**, I want to navigate events via arrow keys (`Left`/`Right`, `Cmd/Ctrl+Left/Right`, `Home`/`End`) or by clicking any note/rest on the engraved staff, adjust pitch diatonically (`Up`/`Down`) or by octave (`Shift+Up`/`Shift+Down`), and delete notes back to rests (`Backspace`/`Delete`), so that I can polish melodies quickly. |
| **US-5** | **P0** | `score-core`, `editor-ui` | **Unlimited Byte-Equivalent Undo / Redo:** As a **musician**, I want to undo (`Cmd/Ctrl+Z`) and redo (`Cmd/Ctrl+Shift+Z` / `Ctrl+Y`) any sequence of edits with exact state and ID restoration, so that I can experiment fearlessly. |
| **US-6** | **P0** | `engraver`, `editor-ui` | **Delegated Staff Engraving & Interactive SVG Overlay:** As a **musician**, I want my score rendered cleanly via delegated Western engraving with accurate beaming, accidentals, and a crisp unified-`viewBox` overlay showing the active beat caret, selection highlight, and playback playhead, so that spatial feedback is always exact. |
| **US-7** | **P0** | `playback`, `engraver`, `editor-ui` | **Web Audio Piano Playback & Synchronized Playhead:** As a **musician**, I want to press `Space` to hear locally-bundled piano playback (with seamless synth fallback in constrained/CI environments) accompanied by a 60fps moving playhead that handles line wraps cleanly, and press `Space` to pause/resume or `Esc` to stop, so that I can immediately audition my melody. |
| **US-8** | **P0** | `score-core`, `editor-ui` | **Lossless `.jiwa.json` Persistence & CLI/WASM Parity:** As a **musician and CLI developer**, I want to save and reload versioned `.jiwa.json` (`schemaVersion: "1.0"`) files with strict validation and guaranteed byte-for-byte parity between native Go CLI and browser WASM, so that scores remain portable and headlessly verifiable. |

---

## 6. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-16`)

Every criterion below is strictly pass/fail and serves as the independent black-box specification for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

| ID | Linked US | Verification Layer | Falsifiable Pass / Fail Criterion |
| :--- | :--- | :--- | :--- |
| **AC-1** | US-2, US-7, US-8 | Go Core + CLI/WASM + E2E | **Golden Fixture #1 (`C-Major Scale`):** Entering 8 quarter notes (`C4 D4 E4 F4 G4 A4 B4 C5`) across two `4/4` bars at `120 BPM` yields exact derived rational measure offsets `0/1, 1/4, 1/2, 3/4` in bars 1 and 2, exact MIDI pitches `[60, 62, 64, 65, 67, 69, 71, 72]`, and `PlaybackCompiler` `TimedEvent` start times `[0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5] s` (`0` cumulative floating-point drift). |
| **AC-2** | US-1, US-2, US-4, US-7 | Playwright E2E + Timed Check | **Golden Fixture #2 (`Happy Birthday` & `< 60s` Flow):** Entering the frozen 9-bar `3/4` C-major *Happy Birthday* transcription (Bar `0` `1/4` pickup `G4(1/8), G4(1/8)` + Bars `1..8` full `3/4` straight eighths including `G4 -> G5` leap and trailing auto-rest in Bar 8) purely from the keyboard (zero pointer clicks after setup) produces the exact 26-event canonical AST (`25/4` total beats, `12.50s` at `120 BPM`), executes in `<= 45` entry keystrokes in automated E2E with `0` errors, and completes in `< 60s` on human keyboard walkthrough. |
| **AC-3** | US-3 | Go Core Unit + Property Tests | **Golden Fixture #3 (`Bar Auto-Rest Fill`):** Inserting `Note(1/4)` at offset `0/1` of an empty `4/4` bar produces `[Note(1/4), Rest(1/4), Rest(1/2)]` (never bridging beats 2–3); inserting `Note(1/4)` at offset `0/1` of an empty `3/4` bar produces `[Note(1/4), Rest(1/4), Rest(1/4)]`. Deleting any note replaces it with beat-aligned canonical rests preserving unchanged `EventID`s. Across `>= 1,000` randomized valid command sequences (covering `4/4`, `3/4`, `2/4`, `6/8`, `7/8`, `5/10`, `8/10`, and pickup bars), **100%** of voices satisfy `sum(event.duration) == EffectiveCapacity(measure)` with guaranteed termination. |
| **AC-4** | US-3 | Go Core + Playwright E2E | **Golden Fixture #4 (`Beat-Overflow Boundary`):** Attempting to insert `Note(1/2)` at offset `3/4` of a `4/4` bar (remaining `1/4`), or resizing an event / shrinking time signature or pickup duration past an existing note, returns typed error `ErrBarOverflow` with exact `{measureId, voiceId, offset, attemptedDuration, remainingCapacity}`, leaves the AST byte-for-byte unchanged, appends `0` entries to undo history, and renders non-destructive amber UI feedback + `aria-live="assertive"` hint within `<= 100ms`. |
| **AC-5** | US-1, US-2, US-3 | Go Core Unit + Static AST Check | **Exact Rational Arithmetic & Deterministic IDs:** All AST durations and measure capacities use normalized `Fraction{Num, Den int64}` (`Den > 0`, `gcd(|Num|, Den) == 1`, zero is `{0, 1}`). Sixteen `1/16` notes in `4/4` sum to exact `{1, 1}`. Static Go AST check confirms **0** `float32`/`float64` fields in AST/Command structs and **0** `uuid`/`time.Now`/`math/rand` calls in `pkg/core`; all node IDs follow `^[a-z]+_[1-9][0-9]*$` minted monotonically from `Score.NextID`. |
| **AC-6** | US-1, US-2, US-7 | Go Core + Engraver + Playback | **Key Signatures & Sounding Accidentals:** Setting key signature across all 7 supported major keys (`C, G, D, A, F, Bb, Eb`) and applying `=` (`♯`), `-` (`♭`), or `0` (`♮`) stores canonical sounding `Pitch.Alter`, renders the accurate visible accidental glyph (including bar-state suppression and next-bar cautionary accidental in MEI), and compiles exact MIDI pitch (e.g., typing `F` in G major -> `F#4` MIDI `66`; pressing `0` -> `F4` MIDI `65`; pressing `-` -> `Fb4` MIDI `64`). |
| **AC-7** | US-2, US-4 | Go Core + Playwright E2E | **Nearest-Octave Placement & Clamped Transposition:** Entering `A–G` selects the unique octave minimizing diatonic step distance (`<= 3` diatonic steps from nearest prior note; octave `4` if first note). `Up`/`Down` shifts target note `±1` diatonic step in active key signature; `Shift+Up`/`Shift+Down` shifts `±1` octave; pitch edits clamp cleanly to `C3..C7` (MIDI `48..96`) without panic or corruption. |
| **AC-8** | US-5 | Go Core Property + Playwright E2E | **Byte-Equivalent Undo / Redo & Dirty Tracking:** Applying `N = 50` mixed commands (inserts, ghost-caret bar appends, deletes, pitch/accidental edits, duration resizes, key/time/pickup/tempo changes, add/delete measure), executing `50` undos, and executing `50` redos restores **byte-identical** canonical `.jiwa.json` (including every `measureId`, `voiceId`, `eventId`, and `nextId`). Performing a new edit after partial undo truncates the redo branch (`canRedo == false`). Undoing back to the saved/initial revision restores `isDirty == false`. |
| **AC-9** | US-4, US-6 | Vitest Contract + Playwright E2E | **100% `eventId -> BBox` Hit-Map & Re-Render Latency:** Across all golden fixtures (including `5/10` and `8/10`) and multi-page scores, `Engraver.render()` outputs valid SVG and `events: Map<EventId, EventHitBox>` containing **100%** of AST `eventId`s (all notes, individual rests, and `<mRest>`) with finite `bbox.width > 0 && bbox.height > 0`, valid notehead `anchorX`, and strictly monotonic X order within every measure. Clicking the center of any event's `bbox` selects that exact `eventId`. Warm re-render latency is **`< 50ms` p95** for 8 bars (`< 120ms` p95 for 32 bars), with multi-page/chunked rendering scaling cleanly for arbitrarily long scores. |
| **AC-10** | US-7 | Go Core Unit | **Pure Gapless `PlaybackCompiler`:** `Compile(score)` emits all events (notes and rests) in monotonic score order with exact rational `startBeat`/`durationBeat`, gapless `startSec`/`durationSec` (`ev[i].startSec + ev[i].durationSec == ev[i+1].startSec`), exact `midiPitch` (`0..127` for notes, `-1` for rests), and `velocity` (`90` for notes, `0` for rests) across `40–240` BPM, pickup bars, and arbitrary/non-dyadic meters (e.g., at `120 BPM`: `5/10` bar = `1.00s`, `8/10` bar = `1.60s`, each `1/10` beat = `0.20s`, `0` drift). |
| **AC-11** | US-7 | Playwright E2E + Telemetry Check | **Web Audio Playback, Playhead Sync & Mode Safety:** Pressing `Space` starts playback in **`< 300ms`** from local assets (**0** external network requests; locally bundled 13-sample piano in standard browser, deterministic `SynthFallback` + `ClockSource` in headless CI). The SVG playhead interpolates smoothly across every event `anchorX` (never sweeping backward across system line breaks; snapping cleanly at barlines/line wraps) within `±50ms` of audio clock. `Space` pauses at exact position and resumes without jump; `Esc` stops cleanly. Mutating keypresses during `Playing` leave the AST unchanged. **Zero** JS-to-WASM calls occur inside `requestAnimationFrame` or pointer hover callbacks. |
| **AC-12** | US-8 | Go Core + Playwright E2E | **Lossless `.jiwa.json` v1.0 Round-Trip & Negative Validation:** Exporting and re-importing any valid score produces byte-for-byte identical canonical AST JSON (`schemaVersion: "1.0"`, metadata, `nextId`, and all node IDs). Loading malformed JSON, missing or unsupported major `schemaVersion` (e.g. `"2.0"`), invalid fractions (`den <= 0`), duplicate IDs, unsupported vocabulary, or broken bar capacity sums rejects cleanly with a clear error banner and leaves the active score untouched. |
| **AC-13** | US-8 | Go CLI + Playwright WASM Parity | **Native CLI ↔ Browser WASM Parity:** Replaying the command scripts for all 4 golden fixtures via native `cmd/jiwa-cli` and via the browser `cmd/jiwa-wasm` bridge yields **byte-for-byte identical** canonical `.jiwa.json` and `PlaybackPlan` JSON. |
| **AC-14** | All | Architecture & Static Audit | **Option B & Out-of-Scope Guardrails:** (a) Zero `syscall/js`, DOM, browser, network, or third-party dependencies in `pkg/core`; (b) zero custom Western staff-engraving glyph-layout code outside the delegated `Engraver` adapter; (c) zero UI controls or dead stubs for deferred Epic 2–4 features (SATB, dotted notes, ties, slurs, lyrics, dynamics, MusicXML, AI/MCP, *notasi angka*, auth/cloud). |
| **AC-15** | All | CI Release Gate Suite | **Zero-Error Full Verification Suite:** `go test -race -count=1 ./...` passes (`0` failures, `0` races); `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` produces gzipped `jiwa-core.wasm < 2.0 MB`; `tsc --noEmit`, Vitest unit/contract tests, and offline Playwright E2E tests (all external URLs aborted) pass with `0` errors and `0` uncaught browser console/page errors. |
| **AC-16** | US-1, US-2, US-3, US-6, US-8 | Go Core + Engraver + Playwright E2E | **Flexible / Non-Dyadic Time Signatures & Unbounded Measure Count:** (a) Setting custom time signatures `5/10` (`BarDuration = 1/2`), `8/10` (`BarDuration = 4/5`), `7/8`, and `6/8` via UI or Command succeeds cleanly, allows entering `1/10` beat-unit notes (key `7`) and standard durations without breaking `sum(duration) == EffectiveCapacity(m)`, engraves the exact `5/10` and `8/10` meter numerals with `100%` `eventId -> BBox` coverage, and compiles exact gapless playback (`5/10 = 1.00s`, `8/10 = 1.60s` at `120 BPM`); invalid meters (`Beats <= 0` or `BeatType <= 0`) reject cleanly; (b) Creating, editing, exporting, and re-importing a score with **`>= 300` measures** (exceeding any legacy 256 cap) succeeds with zero artificial measure-count rejection and lossless `.jiwa.json` round-trip. |

---

## 7. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Unidirectional Dependency Rules
- **`score-core` (`pkg/core/` pure Go stdlib-only + `cmd/jiwa-wasm/` + `cmd/jiwa-cli/`):** Canonical AST, `Fraction`, deterministic `NextID`, pure `Apply(score, cmd) -> (Score, Inverse, AffectedMeasures, err)`, `History`, `PlaybackCompiler`, and `.jiwa.json` v1.0 codec. `syscall/js` is strictly isolated inside `cmd/jiwa-wasm/`.
- **`engraver` (`web/src/engraver/`):** Implements `EngraverPort` (`init`, `render`, `dispose`) backed by Verovio WASM + pure `Score -> MEI` serializer. Reads `ScoreDTO` only; owns zero editor/audio state.
- **`playback` (`web/src/playback/`):** Implements `PlaybackPort` consuming compiled `PlaybackPlan` (`TimedEvent[]`). Owns 13-sample local piano decoder, `SynthFallback`, `ClockSource`, and 25ms/100ms lookahead audio scheduler. Zero AST walking and zero WASM calls.
- **`editor-ui` (`web/src/editor/`):** Strict vanilla TypeScript + Vite + direct SVG DOM overlay (no React/Redux VDOM overhead fighting imperative SVG). Depends exclusively on `ports` (`ScoreCorePort`, `EngraverPort`, `PlaybackPort`) and shared read-only DTOs; never mutates the AST directly.

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target (p50) | Hard Ceiling (p95 / Max) | Release Blocker? |
| :--- | :--- | :---: | :---: | :---: |
| **User Velocity** | 8-bar *Happy Birthday* keyboard-only entry | `~34s` (`39` keys) | **`< 60s`** (`<= 45` E2E keys) | **Yes** |
| **WASM Command** | JS ↔ WASM `dispatch` / `undo` / `redo` round-trip (8–32 bars) | `< 2ms` | **`< 5ms`** | **Yes** |
| **Engraving Latency** | Full `Engraver.render()` + `BBox` extraction (8 bars / 32 bars) | `< 25ms` / `< 75ms` | **`< 50ms`** / **`< 120ms`** | **Yes** |
| **Keystroke-to-Paint** | Keypress → WASM → Engrave → Overlay paint (8 bars) | `< 35ms` | **`< 65ms`** | **Yes** |
| **Playback Cold Start** | First `Space` gesture → first audio frame | `< 100ms` | **`< 300ms`** (`< 50ms` warm) | **Yes** |
| **60fps Hot Path** | `rAF` playhead frame JS work & WASM crossings | `< 0.5ms` | **`< 2ms`**, **`0` WASM calls** | **Yes** |
| **Bundle Budgets (gz)** | `jiwa-core.wasm` (Standard Go 1.27, `-s -w`) | `<= 1.2 MB` | **`< 2.0 MB`** | **Yes** |
| **Bundle Budgets (gz)** | Verovio non-Humdrum `.wasm` static asset | `<= 1.8 MB` | **`<= 2.0 MB`** | **Yes** |
| **Bundle Budgets (gz)** | Web App JS + CSS (`web/src/`) | `<= 50 KB` | **`<= 80 KB`** | **Yes** |
| **Audio Assets** | 13-sample local piano MP3 pack (lazy-prefetched) | `~330 KB` | **`<= 400 KB`** (`0` CDN calls) | **Yes** |
| **Accessibility** | Keyboard operability, contrast, live regions | 100% keyboard | `>= 4.5:1` contrast, `aria-live` | **Yes** |

### Toolchain, Browser Support & 12-Factor Parity
- **Toolchain:** Standard Go (`GOOS=js GOARCH=wasm`, rejecting TinyGo to preserve 100% `encoding/json` and `go test -race` parity; `wasm_exec.js` copied from `GOROOT` during build), TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), Vite, Vitest, Playwright, npm with committed `package-lock.json`.
- **JS ↔ WASM Boundary:** UTF-8 JSON command/response envelopes over an in-memory Go session handle (`cmd/jiwa-wasm`) so JS sends only ~150-byte commands while `pkg/core` remains 100% pure/stateless. For large unbounded scores (`100+` measures), `dispatch` supports incremental `affectedMeasures` delta updates (full `ScoreDTO` on `exportJson`/load) to keep round-trip latency under `< 5ms` p95.
- **Offline-First (12-Factor IV & V):** Zero external runtime network calls (no remote SoundFonts, no CDN WASM, no Google Fonts). Playwright CI aborts all non-localhost origins.
- **Supported Environments:** Tier 1 desktop browsers (latest 2 Chromium/Edge, Firefox, Safari macOS, `>= 1024x640` hardware keyboard) + Mandatory CI Gate on Linux Headless Chromium (Playwright).

---

## 8. Pre-Implementation Falsification Gates (Go / No-Go Before SWE Fan-Out)

Before fanning out SWE implementation across the 4 bounded domains, two time-boxed throwaway spikes (`<= 3 hours` each) MUST pass green:

1. **Gate #1 — Engraver Latency, Hit-Map, Non-Dyadic Meters & Multi-Page Fidelity (`Verovio WASM`):**
   - Run 50 warm mutations on 8-bar *Happy Birthday* (pickup `1/4`, beamed eighths, octave leap, accidental + cautionary natural, `<mRest>` bar), 30 warm mutations on a 32-bar stress fixture, a **`5/10` & `8/10` non-dyadic meter fixture** (verifying `meter.count/meter.unit` numerals and `1/10` note/rest `@xml:id` preservation), and a **multi-page `300`-measure pagination check** in Headless Chromium with external network aborted.
   - **Pass Criteria:** `100%` `eventId -> BBox` coverage (`width > 0 && height > 0`, valid notehead `anchorX`) across all fixtures including `5/10` and `8/10`; 8-bar p95 `< 50ms` (32-bar `< 120ms`); strictly monotonic `anchorX` per measure; pickup bar width `< 0.75×` full bar width; multi-page rendering handles `>= 300` measures cleanly; Verovio `.wasm` `<= 2.0 MB` gzipped; `0` external network requests.
2. **Gate #2 — Go WASM Payload, Command Round-Trip & Native Parity:**
   - Build minimal `pkg/core` (`Fraction`, AST, `PutEvent`/`Undo`, `PlaybackCompiler`, JSON codec) via Standard Go `GOOS=js GOARCH=wasm -ldflags="-s -w"`.
   - **Pass Criteria:** `gzip -9 jiwa-core.wasm < 2.0 MB`; streaming cold boot `< 300ms`; 100 `dispatch + compilePlayback` cycles p95 `< 5ms`; byte-identical native Go CLI (`go test -race`) vs. browser WASM output; 1,000 dispatch/undo cycles with `< 10 MB` heap delta and zero leaked `js.Func` handles.

---

## 9. Downstream Stage Handoff Contracts

### For `ui-ux-agent` (`03a-wireframe.md` & `03b-design.md`)
- Cover all 8 user stories (`US-1`–`US-8`) in paired Excalidraw v2 wireframes (`./diagrams/*.excalidraw[.svg]`, zero ASCII boxes) showing: default blank `NoteEntry` canvas, populated 8-bar *Happy Birthday* view, `Navigate` selection highlight, `Playing`/`Paused` playhead overlay, `ErrBarOverflow` non-destructive amber feedback, and `?` keyboard shortcut legend.
- Specify exact calm single-sheet layout: compact top bar (Title, Key `C..Eb`, Time presets + custom `Beats/BeatType` integer inputs supporting arbitrary meters like `5/10` and `8/10`, Pickup `None|1/16..1/2|k/D`, BPM `40–240`, Duration pills `2–6` + active meter beat-unit pill `7` (`1/D`), Play/Pause, Undo/Redo, Add Bar, Save/Load, `?`) with immediate focus-return to the score canvas; centered scrollable multi-page SVG sheet + unified-`viewBox` overlay; quiet bottom status bar (`role="status"`, `aria-live`).
- Define distinct non-color-only geometry for `NoteEntry` caret + `lastEnteredEventId` halo + ghost `+` end caret, `Navigate` rounded selection pill, and `Playing`/`Paused` solid/dashed playhead (`>= 4.5:1` contrast, `prefers-reduced-motion` compliance).

### For `qa-agent` (`03c-test-fixtures.md`)
- Author independent black-box golden fixtures strictly from this PRD for all 4 core scenarios plus key-signature accidental coverage:
  1. `c-major-scale.fixture.json` (`AC-1`)
  2. `happy-birthday.fixture.json` (`AC-2`: frozen 9-bar `3/4` with `1/4` pickup + exact 39-key input script)
  3. `bar-auto-rest-fill.fixture.json` (`AC-3`: `4/4`, `3/4`, `2/4`, `6/8`, `7/8`, `5/10`, `8/10`, and pickup rest decompositions + delete preservation)
  4. `beat-overflow-boundary.fixture.json` (`AC-4`: `PutEvent`, `SetEventDuration`, and `SetTimeSignature` rejections)
  5. `key-sig-accidentals.fixture.json` (`AC-6`: F major / G major sounding pitch, explicit `♯`/`♭`/`♮`, and bar-state reset)
  6. `flexible-meter-and-unbounded-bars.fixture.json` (`AC-16`: `5/10` and `8/10` scores with `1/10` beat-unit notes + `300`-measure unbounded score round-trip)
  7. `invalid-jiwa-json.fixtures` (`AC-12`: malformed JSON, unsupported major version, invalid fractions, invalid time signatures `<= 0`, duplicate IDs, broken bar sums)
- Map `AC-1` through `AC-16` 1-to-1 to Go unit/property/CLI tests, Vitest contract tests, and offline Playwright E2E oracles for `seit-agent`.

### For `software-principal` (`04a-trd-i-c4.md`)
- Author C4 Level 1 (System Context) and Level 2 (Containers) + Layer-2 Cross-Domain State Handoff (`04a-state-handoff.excalidraw[.svg]`) covering handoffs across `score-core`, `engraver`, `playback`, and `editor-ui`.
- Freeze exact Go package layout (`pkg/core`, `cmd/jiwa-wasm`, `cmd/jiwa-cli`), TypeScript port interfaces (`ScoreCorePort`, `EngraverPort`, `PlaybackPort`), JSON command/response envelope & `.jiwa.json` v1.0 schema, Verovio MEI serialization contract, and Gate #1 / Gate #2 execution specs.

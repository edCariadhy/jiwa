# 03c. Independent Test Plan & Black-Box Fixtures — `satb-choir`

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Upstream Gate:** `02b-epic-prd.md` (`approved_by: human` via `01-destination-document.md`, workflow state `4_Arch_UX_QA`)  
> **Authored By:** QA Agent (Black-Box Independent Oracle)  
> **Information Asymmetry Guarantee:** Authored strictly from `02b-epic-prd.md`, `docs/ontology.cue`, and `AGENTS.md` without reading or referencing any SWE implementation files (`internal/adapters/*`, `src/*`).

---

## 1. Fixture Inventory & Canonical References

All machine-readable golden and negative fixture payloads live under `docs/epics/satb-choir/fixtures/`:

| # | Fixture File | Linked ACs | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | [abide-with-me-satb.fixture.json](./fixtures/abide-with-me-satb.fixture.json) | `AC-1`, `AC-4`, `AC-11`, `AC-13`, `AC-17`, `AC-18` | Frozen 4-bar & 8-bar Eb-major `4/4` `96 BPM` SATB chorale (*Abide With Me*) with exact rational offsets, coalesced Tenor Bar 4 tie, `A♮4`, hyphenated lyrics, and `0` lint diagnostics. |
| 2 | [v1-legacy-compat.fixture.json](./fixtures/v1-legacy-compat.fixture.json) | `AC-2` | Epic 1 `.jiwa.json` v1.0 lossless decode/upgrade expectations and Epic 2 `SATB Choir`, `SATB + Piano`, and `Single Melody` preset specifications. |
| 3 | [shadow-rhythm-and-auto-tie.fixture.json](./fixtures/shadow-rhythm-and-auto-tie.fixture.json) | `AC-3`, `AC-8` | Atomic cross-barline Flow Auto-Tie `Patch` + 1-step Undo, `>= 500`-iteration dangling-span cleanup property suite, and Homophonic Shadow Rhythm + passing-tone override. |
| 4 | [voicing-and-choral-lint.fixture.json](./fixtures/voicing-and-choral-lint.fixture.json) | `AC-9`, `AC-11` | `CycleVoicingInversion`, `SetVoicingSpread` (`Close ↔ Open Drop-2`), `TogglePedalLock`, positive `TESSITURA_*`/`∥5`/`∥8`/`VOICE_CROSSING` injections, and `0`-false-positive negative vectors. |
| 5 | [dsl-and-lyric-strip.fixture.json](./fixtures/dsl-and-lyric-strip.fixture.json) | `AC-10` | Pure-Go Note-DSL, key-relative scale degrees, `L:` hyphenated lyrics skipping rests & tied continuations, and syntax-error zero-mutation vectors. |
| 6 | [musicxml-and-rehearsal-link.fixture.json](./fixtures/musicxml-and-rehearsal-link.fixture.json) | `AC-17`, `AC-18` | Bounded MusicXML v1 round-trip + unsupported-tag warning matrix, and `#s=1.<jw1>&mode=rehearse&focus=alto&loop=1-4&rate=0.8` hydration + `4096`-char budget & `256 KB` zip-bomb cap. |

---

## 2. Acceptance Criteria Verification Matrix (`AC-1` – `AC-20`)

Every Acceptance Criterion from `02b-epic-prd.md` is mapped below to:
1. **Concrete Deterministic Input Payload & Expected Output Fixture**
2. **Boundary / Invariant Violation Cases (Mutant Killers)**
3. **Exact SEiT Verification Oracle Command**

---

### `AC-1` — Golden Fixture #1 (`Abide With Me` 4-Bar & 8-Bar SATB)
- **Linked US:** `US-1`, `US-2`, `US-8`, `US-9`
- **Fixture:** [abide-with-me-satb.fixture.json](./fixtures/abide-with-me-satb.fixture.json)
- **Deterministic Input & Expected Output:**
  - Setup: `SATB Choir` (`treble`, `treble`, `treble-8vb`, `bass`), Eb Major (`fifths: -3`), `4/4`, `96 BPM` (`1/4 = 0.625s`, `1 bar = 2.500s`).
  - Expected AST & `PlaybackPlan`:
    - Exact rational offsets summing to `{1, 1}` in every bar across all 4 parts.
    - Exact `PlaybackPlan` duration: **`10.000s`** (4-bar) and **`20.000s`** (8-bar) with `0` float drift.
    - Tenor Bar 4 `Bb3(1/2)~Bb3(1/4)` coalesces into `1` sustained `TimedEvent` (`midiPitch: 58`, `startBeat: {3, 1}`, `durationBeat: {3, 4}`, `startSec: 7.5`, `durationSec: 1.875`) and `2` `PlayheadSpan`s; Bar 4 Beat 3 tied continuation has `0` lyrics.
    - Bar 7 Soprano Beat 4 resolves to explicit `A♮4` (`midi: 69`, `alter: 0`).
    - `pkg/core/lint` emits **`0`** diagnostics across all 8 bars.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Treble-8vb octave shift bug):* Tenor sounding `Bb3` (`MIDI 58`) must not be shifted down an extra octave to `Bb2` (`46`) in `PlaybackPlan`.
  - *Mutant 2 (Tied continuation lyric leak):* Assigning `-tide;` across Tenor Bar 4 must skip Beat 3 (`tieStop == true`).
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestGoldenAbideWithMeSATB && npx playwright test --grep "AC-1.*Abide With Me"
  ```

---

### `AC-2` — Epic 1 `.jiwa.json` v1.0 Backward Compatibility & Ensemble Presets
- **Linked US:** `US-1`
- **Fixture:** [v1-legacy-compat.fixture.json](./fixtures/v1-legacy-compat.fixture.json)
- **Deterministic Input & Expected Output:**
  - Decode Epic 1 v1.0 fixtures (*C-Major Scale*, *Happy Birthday*, `5/10`, `8/10`) into v2.0 AST: `100%` of `NodeID`s, `NextID`, pitches, and rational durations preserved losslessly; `Role` defaults to `"melody"`, `Spans` is empty; re-saving writes `schemaVersion: "2.0"`.
  - Creating `SATB Choir`, `SATB + Piano`, and `Single Melody` initializes exact parts, clefs (`treble`, `treble-8vb`, `bass`), roles, and synchronized `MeasureMap` capacities.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (ID re-minting on v1 load):* Any `NodeID` or `NextID` drift during v1->v2 decode MUST FAIL.
  - *Mutant 2 (Silent v2 downgrade):* Saving as `"1.0"` when `Spans` or multistaff parts exist MUST FAIL.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestV1LegacyCompat|TestEnsemblePresets" && npx playwright test --grep "AC-2.*Preset"
  ```

---

### `AC-3` — Flow Auto-Tie Across Barlines & Dangling-Span Cleanup
- **Linked US:** `US-2`
- **Fixture:** [shadow-rhythm-and-auto-tie.fixture.json](./fixtures/shadow-rhythm-and-auto-tie.fixture.json) (`flowAutoTie`, `danglingSpanCleanup`)
- **Deterministic Input & Expected Output:**
  - `PutEventCommand{AutoTie: true}` with `Note(1/2)` at Bar 1 Beat 4 (`{3, 4}`) in `4/4` executes as **1 atomic `Patch`**: splits into Bar 1 Beat 4 `Note(1/4)` (`tieStart: true`) + Bar 2 Beat 1 `Note(1/4)` (`tieStop: true`), `sum == {1, 1}` in both bars, `1` `Tie` span minted.
  - `1` `Undo` restores both bars byte-identically (`undoDepthDelta == 1`, `tieSpansCount == 0`).
  - Across `>= 500` randomized mutation sequences (deletes, overwrites, resizes, pitch edits, measure inserts/deletes), `reconcileSpans` leaves **`0`** dangling span endpoints and `Score.Validate()` passes `100%`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (2-step Undo leak):* Splitting across a barline must never require `2` Undos.
  - *Mutant 2 (Orphaned tie after pitch edit):* Changing pitch of `Tie.StartEventID` without updating `EndEventID` must remove the invalidated `Tie` span cleanly.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestFlowAutoTie|TestPropertyReconcileSpans" && npx playwright test --grep "AC-3.*Auto-Tie"
  ```

---

### `AC-4` — Dotted Durations, Slurs, Dynamics & Hyphenated Lyrics
- **Linked US:** `US-2`
- **Fixture:** [abide-with-me-satb.fixture.json](./fixtures/abide-with-me-satb.fixture.json)
- **Deterministic Input & Expected Output:**
  - Dotted durations (`3/2, 3/4, 3/8, 3/16`), intra-bar/cross-barline ties, slurs, dynamics (`pp..ff`, `cresc.`/`dim.` hairpins), and `single|begin|middle|end` lyrics serialize to MEI 5.0 with origin-measure spans, `@dots`, and `<verse>/<syl>` skipping tied continuations, and round-trip losslessly in `.jiwa.json` v2.0.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Non-dyadic tuplet fallback on dotted note):* `3/8` must emit `@dur="4" @dots="1"`, never `<tuplet>`.
  - *Mutant 2 (Wrong-measure span emission):* Cross-bar `<slur>` or `<hairpin>` emitted in `endid` measure instead of `startid` origin measure MUST FAIL.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestV2JsonExpressionRoundTrip && npx vitest run web/src/engraver/
  ```

---

### `AC-5` — Gate #1: Multistaff Continuous-Flow Engraving & 100% Hit-Map
- **Linked US:** `US-1`, `US-3`
- **Deterministic Input & Expected Output:**
  - Render 8-bar SATB + Piano (6 staves, multi-layer RH, ties/slurs/dynamics/lyrics) in Verovio 4.5.1 Continuous Vertical-System Flow (`breaks: "auto"`, `pageHeight: 60000`, `adjustPageHeight: true`, `condense: "none"`, `mnumInterval: 1`).
  - **100%** of AST `eventId`s, `measureId`s, `(systemIndex, staffId)`s, and `systemIndex`es resolve with finite positive `bbox` & `noteheadCenterY`; `mNumBBox !== null`; warm re-render **`p95 < 80ms`** (8-bar SATB+Piano) and **`< 180ms`** (32-bar SATB); `0` Verovio console warnings; toggles cleanly to `layoutMode: "paginated"`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (`breaks: "none"` horizontal ribbon):* `systems.length` on 8-bar SATB+Piano must be `>= 2` (vertical flow), never `1` ultra-wide ribbon.
  - *Mutant 2 (`condense: "auto"`):* Empty staves on system 2+ must never be dropped (`staves.length === systems.length * staffCount`).
- **SEiT Oracle Command:**
  ```bash
  npx playwright test --grep "gate1-multistaff-verovio|AC-5"
  ```

---

### `AC-6` — Chrome Detox & 4-Scope Collision-Free Focus Isolation
- **Linked US:** `US-3`, `US-4`
- **Deterministic Input & Expected Output:**
  - Top header height `<= 40px` (`36px` target) with `<= 6` top-level controls; clicking on-canvas Title, Key, Time, or `♩=BPM` edits inline and returns focus to `Canvas`.
  - Pressing `A–G` in `Arrange` `NoteEntry` **always** enters pitches `A–G`; `X` toggles Vertical Chord-Stack; zero `Alt+*` shortcuts exist.
  - Typing inside `MiniDSL/LyricStrip`, `InlineTokenEditor`, or `CommandPalette` fires `0` Canvas/Transport shortcuts; `Esc` always returns focus to `Canvas`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (CapsLock / `Shift+A..G` shadowing):* `Shift+C` or `Shift+M` in `NoteEntry` must never silently swallow pitch entry or trigger `ChordStack` (`X`).
  - *Mutant 2 (Spacebar leak in input):* Pressing `Space` inside `MiniDSL/LyricStrip` or `InlineTokenEditor` must insert a space character, never toggle audio playback.
- **SEiT Oracle Command:**
  ```bash
  npx playwright test --grep "AC-6.*Focus|AC-6.*Chrome"
  ```

---

### `AC-7` — 2D Selection Algebra
- **Linked US:** `US-4`
- **Deterministic Input & Expected Output:**
  - Keyboard (`W`, `Shift+W`, `K/J`, `Shift+K/J`, `Shift+Left/Right`) and pointer gestures form `Event`, `VerticalSlice`, `VoicePhrase`, and `RegionBlock` selections.
  - Batch mutations (transpose, dynamics, slurs/hairpins, delete-to-rest) execute via `BatchCommand` in **1 atomic undo step**.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Disjoint multi-cursor):* Selection must remain a single contiguous 2D rectangle; attempting disjoint selection must normalize or replace cleanly.
  - *Mutant 2 (Partial undo on `RegionBlock`):* `1` `Undo` after transposing a 4×2 `RegionBlock` must revert all 8 cells simultaneously.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestBatchCommandAtomicity && npx playwright test --grep "AC-7.*Selection"
  ```

---

### `AC-8` — Golden Fixture #2 (`Homophonic Shadow Rhythm`)
- **Linked US:** `US-5`
- **Fixture:** [shadow-rhythm-and-auto-tie.fixture.json](./fixtures/shadow-rhythm-and-auto-tie.fixture.json) (`shadowRhythm`)
- **Deterministic Input & Expected Output:**
  - After entering 4-bar Soprano (`G4(1/2), G4(1/4), F4(1/4)` in Bar 1), focusing Alto Bar 1 Beat 1 `Rest` in `NoteEntry` renders Shadow Rhythm guide stems (`0.55` active slot, `0.30` remaining slots) in `jiwa-overlay`.
  - Pressing `E` adopts Soprano's `1/2` duration (`Eb4(1/2)`); pressing `4, D, C` overrides to `1/8` passing tones (`D4(1/8), C4(1/8)`); at Beat 4 aligned with Soprano's `F4(1/4)`, Shadow Rhythm resumes and `D` adopts `1/4`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Sticky override leak):* Manual `1/8` override must reset on the next aligned Soprano onset rather than staying stuck at `1/8`.
  - *Mutant 2 (Unaligned rest):* Cursor on a rest *not* aligned with any Soprano onset must not project Shadow Rhythm.
- **SEiT Oracle Command:**
  ```bash
  npx playwright test --grep "AC-8.*Shadow Rhythm"
  ```

---

### `AC-9` — Golden Fixture #3 (`Voicing Transforms`)
- **Linked US:** `US-6`
- **Fixture:** [voicing-and-choral-lint.fixture.json](./fixtures/voicing-and-choral-lint.fixture.json) (`voicingTransforms`)
- **Deterministic Input & Expected Output:**
  - On SATB `VerticalSlice` (`C5, G4, E4, C3`):
    - `CycleVoicingInversion` (`I`/`Shift+I`) rotates inner/lower voices keeping Soprano strictly invariant (`72`) and `S >= A >= T >= B`.
    - `SetVoicingSpread` (`[` Close / `]` Open Drop-2) toggles `Close ↔ Open Drop-2` idempotently (`Close -> Open -> Close` == `Close`) keeping Soprano locked.
    - `TogglePedalLock` (`Shift+P`) locks Bass (`48`) across transforms.
    - Every transform unwinds in **1** undo step.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Soprano mutation):* Any transform changing Soprano pitch MUST FAIL.
  - *Mutant 2 (Voice inversion violation):* Any transform producing `A > S`, `T > A`, or `B > T` MUST FAIL.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestGoldenVoicingTransforms && npx playwright test --grep "AC-9.*Voicing"
  ```

---

### `AC-10` — Pure-Go Mini-DSL & Lyric Strip (`pkg/core/dsl`)
- **Linked US:** `US-7`
- **Fixture:** [dsl-and-lyric-strip.fixture.json](./fixtures/dsl-and-lyric-strip.fixture.json)
- **Deterministic Input & Expected Output:**
  - Pressing `` ` `` or `L` opens the 1-line strip; submitting `g4:8 g | a:4 b:4.` or `@mf 3:2~ 3:4 r:4` or `L: A-bide with me;` parses deterministically in stdlib-only `pkg/core/dsl` into **1 atomic `Patch`**.
  - Lyric mode skips rests (`e2`) and tied continuations (`e3`); invalid tokens (`g4:3`, `@fff`) return `{column, token, message}` with `0` AST mutation.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Partial DSL commit on error):* Syntax error on token #2 must leave token #1 uncommitted (`0` AST change).
  - *Mutant 2 (Global key ignored in scale-degree mode):* `@mf 3:2` in Eb Major (`fifths: -3`) must resolve to `G4` (`67`), not `E4`.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/dsl/... && npx playwright test --grep "AC-10.*DSL"
  ```

---

### `AC-11` — Choral Linter Accuracy & "Silence = Good" (`pkg/core/lint`)
- **Linked US:** `US-8`
- **Fixtures:** [abide-with-me-satb.fixture.json](./fixtures/abide-with-me-satb.fixture.json), [voicing-and-choral-lint.fixture.json](./fixtures/voicing-and-choral-lint.fixture.json) (`choralLint`)
- **Deterministic Input & Expected Output:**
  - 8-bar *Abide With Me* emits **`0`** diagnostics.
  - Positive injections emit exact codes anchored on head `eventId`: Tenor `A4(69)` -> `TESSITURA_HIGH`, Alto `F#3(54)` -> `TESSITURA_LOW`, Soprano `A5(81)` -> `TESSITURA_HIGH`, Bass `E2(40)` -> `TESSITURA_LOW`, sustained Tenor `G4(3/4)` -> `TESSITURA_STRAIN`, plus `PARALLEL_FIFTH`, `PARALLEL_OCTAVE`, and `VOICE_CROSSING`.
  - Negative vectors (repeated chords, unison repetitions, oblique/contrary motion, `P5->d5`, adjacent unisons `U == L`, rests, Piano/Melody parts) emit **`0`** false positives.
  - Runtime **`< 1ms`** on 8–32 bar SATB+Piano.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Diminished 5th false positive):* `P5 -> d5` (`G4/C3 -> F4/B2`) must emit `0` `PARALLEL_FIFTH` diagnostics.
  - *Mutant 2 (Tied chain duplicate):* A tied sustained Tenor `G4` across barline must emit `1` diagnostic on head `eventId`, not `2`.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 -bench=BenchmarkLint ./pkg/core/lint/...
  ```

---

### `AC-12` — Non-Blocking Linter Overlay & Posture Separation
- **Linked US:** `US-8`
- **Deterministic Input & Expected Output:**
  - In `Arrange`, tessitura strain renders soft amber halos centered at `(anchorX, noteheadCenterY)` and voice-leading dashed hairlines reveal on hover/selection without blocking any click or keystroke.
  - Switching to `Rehearse` (`\`) hides all linter nodes (`0` visible in DOM).
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Pointer-event interception):* Linter halo/hairline SVG nodes must have `pointer-events: none` (or never block clicking underlying noteheads).
- **SEiT Oracle Command:**
  ```bash
  npx playwright test --grep "AC-12.*Linter"
  ```

---

### `AC-13` — Expressive Multi-Part `PlaybackCompiler` & `< 450 KB` Audio Pack
- **Linked US:** `US-9`
- **Fixture:** [abide-with-me-satb.fixture.json](./fixtures/abide-with-me-satb.fixture.json)
- **Deterministic Input & Expected Output:**
  - `Compile(score)` emits per-part `PartID`, merges tied chains into `1` sustained `TimedEvent` + `N` `PlayheadSpan`s, shapes velocity across `pp=38..ff=116` and hairpins (`Velocity -> EndVelocity`), and applies deterministic FNV-64a humanization (byte-identical CLI ↔ WASM).
  - Combined `web/public/audio/*` <= **`460,800 B`** (`450 KB`), Vocal WAVs <= `131,072 B`, zero-click loop continuity (`|s[loopStart] - s[loopEnd]| < 0.005`), `0` external CDN calls, and headless CI `SynthFallback`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Non-deterministic `math/rand` leak):* Compiling twice with `Humanize: true` across CLI and WASM must yield byte-identical `PlaybackPlan` JSON.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/playback/... && npx vitest run web/src/playback/
  ```

---

### `AC-14` — Hot Edit-While-Playing (Beat-Boundary Swap)
- **Linked US:** `US-9`
- **Deterministic Input & Expected Output:**
  - Dispatching edits during `Playing` in `Arrange` recompiles `PlaybackPlan` in **`< 2ms`** and hot-swaps on the next beat boundary (`swapClockSec >= now + 25ms`) without stopping transport.
  - Untouched sustaining voices keep ringing; invalidated voices micro-fade over `15ms`; `0` stuck/double-triggered voices or `InvalidStateError`; deleted playing bars handle cleanly; `60fps` `rAF` makes **`0` WASM calls**.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (`AudioBufferSourceNode.stop()` double-call):* Rapid burst edits before `swapClockSec` must coalesce in `O(1)` and never throw `InvalidStateError`.
- **SEiT Oracle Command:**
  ```bash
  npx vitest run web/src/playback/ && npx playwright test --grep "AC-14.*Hot"
  ```

---

### `AC-15` — Rehearse Posture Spotlight, Hard Solo, Missing-One & 2D Stage
- **Linked US:** `US-10`
- **Deterministic Input & Expected Output:**
  - Clicking `A` Part Pill sets Alto `0 dB` (`1.0`) / `100%` opacity and `S, T, B` to **`-11 dB` (`≈ 0.282`)** / **`28%` CSS opacity (`0ms` re-render)**.
  - `Shift+Click` Hard Solo mutes non-focused parts (`0.0`); `M` Missing-One mutes target (`0.0`) keeping target `100%` visible and ensemble `0 dB`.
  - Dragging `140×80px` 2D Stage tokens updates `StereoPannerNode.pan` (`[-0.85..+0.85]`) and depth gain (`0..-6 dB`) smoothly (`15ms` ramp).
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (WASM re-render on Spotlight click):* Clicking `S/A/T/B` Part Pills must execute `0` Verovio WASM renders.
- **SEiT Oracle Command:**
  ```bash
  npx vitest run web/src/playback/ && npx playwright test --grep "AC-15.*Rehearse"
  ```

---

### `AC-16` — Bar-Range Loop Bracket & Client-Side Tempo Trainer
- **Linked US:** `US-11`
- **Deterministic Input & Expected Output:**
  - Dragging measure numbers pins Loop Bracket `[M..N]` wrapping sample-accurately with `0` clicks.
  - Selecting `75% | 90% | 100% | +5%/loop` scales playback clock & `60fps` playhead strictly client-side (advancing `+5%` per loop up to `100%`, sync `<= 25ms`) with **`0` AST mutations**, **`0` WASM calls**, and `isDirty` unchanged.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Speed > 100% overshoot):* `+5%/loop` starting at `97%` or `100%` must cap strictly at `100%` (`rateBps == 10000`).
- **SEiT Oracle Command:**
  ```bash
  npx vitest run web/src/playback/ && npx playwright test --grep "AC-16.*Loop|AC-16.*Tempo"
  ```

---

### `AC-17` — Serverless `#s=...` Read-Only Rehearsal Link (`JW1`)
- **Linked US:** `US-12`
- **Fixtures:** [abide-with-me-satb.fixture.json](./fixtures/abide-with-me-satb.fixture.json), [musicxml-and-rehearsal-link.fixture.json](./fixtures/musicxml-and-rehearsal-link.fixture.json)
- **Deterministic Input & Expected Output:**
  - Encoding 8-bar *Abide With Me* with lyrics produces a URL hash strictly **`< 4096` chars**.
  - Opening `#s=...&mode=rehearse&focus=alto&loop=1-4&rate=0.8` in desktop (`1280×800`) and mobile (`390×844`) hydrates losslessly into `Rehearse (Read-Only)` with Alto Spotlight, Loop `[1..4]`, and `80%` rate active, blocks edits until `Fork to Arrange`, and plays on first tap (`< 300ms`).
  - Payloads `> 4096` chars return `ErrPayloadTooLarge` and prompt `.jiwa.json` download; decompression enforces `256 KB` zip-bomb cap.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Zip-bomb / >256 KB inflate):* Maliciously compressed payload expanding past `262,144` bytes must abort cleanly via `io.LimitReader`.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestRehearsalHashJW1 && npx playwright test --grep "AC-17.*Rehearsal Link"
  ```

---

### `AC-18` — Golden Fixture #4 (`MusicXML v1 Round-Trip`)
- **Linked US:** `US-12`
- **Fixtures:** [abide-with-me-satb.fixture.json](./fixtures/abide-with-me-satb.fixture.json), [musicxml-and-rehearsal-link.fixture.json](./fixtures/musicxml-and-rehearsal-link.fixture.json)
- **Deterministic Input & Expected Output:**
  - Exporting 8-bar *Abide With Me* via stdlib-only `pkg/core/musicxml` and re-importing restores all 4 parts, clefs (`treble`, `treble-8vb`, `bass`), key, time, tempo, pitches (`A♮4`), rational durations, dots, ties, slurs, dynamics, and lyrics with **`0` warnings** and exact bar capacities.
  - Unsupported tags (`<grace/>`, `<sfz/>`, lyric on `<tie type="stop"/>`, `<transpose>`) emit deterministic sorted non-fatal warnings without corrupting measures; `<score-timewise>` and `.mxl` ZIP reject cleanly.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Bar capacity corruption on `<grace/>`):* Importing a score with `<grace/>` must emit `WarnUnsupportedElement` while keeping `sum(event.duration) == EffectiveCapacity(m)`.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/musicxml/...
  ```

---

### `AC-19` — Gate #2: 8-Domain Ontology Purity & WASM Budget
- **Linked US:** All
- **Deterministic Input & Expected Output:**
  - `pkg/core/{measure,note,score,session,playback,lint,dsl,musicxml}` remain 100% stdlib-only (`0` external imports, `0` illegal `float64`, ISP `<= 4`), registered in `docs/ontology.cue`.
  - `bizwf ontology check` and `go test -race -count=1 ./pkg/core/...` pass; `Apply + PlaybackCompiler + lint` runs **`< 5ms` p95** in WASM on 8-bar SATB+Piano; gzipped `jiwa-core.wasm < 2.5 MB`; native CLI ↔ browser WASM outputs are byte-identical across all 4 golden fixtures.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (`float64` in `lint`/`dsl`/`musicxml`):* Any `float64` type reference in pure rational domains must fail `TestStaticCorePurity` and `bizwf ontology check`.
- **SEiT Oracle Command:**
  ```bash
  bizwf ontology check && go test -race -count=1 ./pkg/core/...
  ```

---

### `AC-20` — Full CI Release Gate & Out-of-Scope Guardrails
- **Linked US:** All
- **Deterministic Input & Expected Output:**
  - `go test -race -count=1 ./...`, `tsc --noEmit`, Vitest unit/contract tests, and offline Playwright E2E tests (external origins aborted) pass with `0` errors and `0` console/page errors.
  - Static audit confirms `0` stubs for deferred Epic 3 (AI/MCP/`TakeGroup`) or Epic 4 (*notasi angka*) and `0` custom Western staff engraving outside `EngraverPort`.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./... && cd web && npx tsc --noEmit && npx vitest run && npx playwright test
  ```

---

## 3. Pre-Implementation Falsification Gates Summary (`SEiT` Checklist)

| Gate | Target | Blocking Pass Criterion |
| :--- | :--- | :--- |
| **Gate #1** | Verovio 4.5.1 Multistaff Continuous-Flow & Hit-Map | `p95 < 80ms` (8-bar SATB+Piano), `p95 < 180ms` (32-bar), `100%` hit-map coverage, `0` Verovio warnings, `0` leaked DOM hosts. |
| **Gate #2** | Pure-Go 8-Domain Ontology, WASM Budget & Interop | `bizwf ontology check` + `go test -race -count=1 ./pkg/core/...` pass, `jiwa-core.wasm < 2.5 MB` gz, `Apply+Compile+lint < 5ms` p95, `#s=... < 4096` chars. |
| **Gate #3** | `< 450 KB` Vocal Formant Pad & Hot-Swap Determinism | `web/public/audio/* <= 460,800 B`, loop click `< 0.005`, `0` stuck/double voices, `0` `InvalidStateError`, `<= 5ms` sync, `0` WASM calls in `rAF`. |

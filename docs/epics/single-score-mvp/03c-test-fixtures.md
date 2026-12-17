# 03c. Independent Test Plan & Black-Box Fixtures — `single-score-mvp`

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Upstream Gate:** `02b-epic-prd.md` (`approved_by: human`)  
> **Authored By:** QA Agent (Black-Box Independent Oracle)  
> **Information Asymmetry Guarantee:** Authored strictly from `02b-epic-prd.md` and `AGENTS.md` without reading or referencing any SWE implementation files.

---

## 1. Fixture Inventory & Canonical References

All machine-readable golden and negative fixture payloads live under `docs/epics/single-score-mvp/fixtures/`:

| # | Fixture File | Linked ACs | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | [c-major-scale.fixture.json](./fixtures/c-major-scale.fixture.json) | `AC-1`, `AC-5`, `AC-10`, `AC-13` | 8-note C-major scale across two `4/4` bars at `120 BPM`, exact offsets, MIDI, and `0`-drift playback times. |
| 2 | [happy-birthday.fixture.json](./fixtures/happy-birthday.fixture.json) | `AC-2`, `AC-7`, `AC-9`, `AC-10`, `AC-11`, `AC-13` | Frozen 9-bar `3/4` C-major *Happy Birthday* with `1/4` pickup, 25 notes + 1 auto-rest (`26` events, `25/4` beats, `12.50s`), exact `39`-key script. |
| 3 | [bar-auto-rest-fill.fixture.json](./fixtures/bar-auto-rest-fill.fixture.json) | `AC-3`, `AC-5`, `AC-16` | Beat-aligned rest decomposition across `4/4`, `3/4`, `2/4`, `6/8`, `7/8`, `5/10`, `8/10`, and pickup `1/4` in `3/4`, plus delete ID preservation. |
| 4 | [beat-overflow-boundary.fixture.json](./fixtures/beat-overflow-boundary.fixture.json) | `AC-4`, `AC-8` | Typed `ErrBarOverflow` rejections (`PutEvent`, `SetEventDuration`, `SetTimeSignature`, `SetPickupDuration`) with zero AST/undo mutation. |
| 5 | [key-sig-accidentals.fixture.json](./fixtures/key-sig-accidentals.fixture.json) | `AC-6`, `AC-9`, `AC-10` | Sounding `Pitch.Alter`, `=`/`-`/`0` modifiers, MEI bar-state suppression & cautionary accidentals, and all 7 major keys (`C, G, D, A, F, Bb, Eb`). |
| 6 | [flexible-meter-and-unbounded-bars.fixture.json](./fixtures/flexible-meter-and-unbounded-bars.fixture.json) | `AC-9`, `AC-10`, `AC-12`, `AC-16` | Non-dyadic meters (`5/10`, `8/10`) with key `7` (`1/BeatType`), invalid meter rejections (`<= 0`), and `300`-measure unbounded round-trip. |
| 7 | [invalid-jiwa-json.fixture.json](./fixtures/invalid-jiwa-json.fixture.json) | `AC-12`, `AC-16` | 11 negative `.jiwa.json` v1.0 vectors (malformed JSON, missing/unsupported version, bad fractions, duplicate IDs, broken bar sums, out-of-range tempo/pitch). |

---

## 2. Acceptance Criteria Verification Matrix (`AC-1` – `AC-16`)

Every Acceptance Criterion from `02b-epic-prd.md` is mapped below to:
1. **Deterministic Input Payload & Expected Output**
2. **Boundary / Mutant-Killing Invariant Cases**
3. **Exact SEiT Verification Oracle Command**

---

### `AC-1` — Golden Fixture #1 (`C-Major Scale`)
- **Linked US:** `US-2`, `US-7`, `US-8`
- **Fixture:** `fixtures/c-major-scale.fixture.json`
- **Deterministic Input & Expected Output:**
  - Setup: C Major (`fifths: 0, mode: "major"`), `4/4`, `120 BPM`, 2 bars.
  - Input: 8 quarter notes (`1/4`) entered sequentially: `C, D, E, F, G, A, B, C`.
  - Expected AST:
    - Bar 0 (display Bar 1): `C4(0/1)`, `D4(1/4)`, `E4(1/2)`, `F4(3/4)`, each duration `1/4`.
    - Bar 1 (display Bar 2): `G4(0/1)`, `A4(1/4)`, `B4(1/2)`, `C5(3/4)`, each duration `1/4`.
  - Expected `PlaybackCompiler` output: `8` non-rest `TimedEvent`s with `midiPitch: [60, 62, 64, 65, 67, 69, 71, 72]`, `startSec: [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5]`, `durationSec: 0.5` each, total `4.0s`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Float drift):* Tempo `120 BPM` across 8 notes must yield exact `3.5` (not `3.4999999999999996`) and `startBeat` `{7, 4}` (never unreduced `{14, 8}`).
  - *Mutant 2 (Octave wrap bug):* `B4 -> C` must choose `C5` (MIDI `72`, +1 diatonic step) rather than `C4` (MIDI `60`, -6 steps).
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestGoldenCMajorScale
  ```

---

### `AC-2` — Golden Fixture #2 (`Happy Birthday` & `< 60s` Flow)
- **Linked US:** `US-1`, `US-2`, `US-4`, `US-7`
- **Fixture:** `fixtures/happy-birthday.fixture.json`
- **Deterministic Input & Expected Output:**
  - Setup: C Major, `3/4`, Bar 0 `pickupDuration: 1/4`, `120 BPM`.
  - Input (exact 39 keystrokes, zero pointer clicks after setup):
    `3, G, G, 4, A, G, C, 5, B, 3, G, G, 4, A, G, D, Shift+ArrowUp, 5, C, 3, G, G, 4, G, Shift+ArrowUp, E, C, B, A, 3, F, Shift+ArrowUp, F, 4, E, C, D, 5, C`
  - Expected AST: `9` measures (Bar `0` pickup `1/4` + Bars `1..8` full `3/4`), `25` pitched notes + `1` trailing `Rest(1/4)` in Bar 8 = `26` events, total duration `25/4` whole notes (`12.50s` at `120 BPM`), `G4 -> G5` leap in Bar 5.
  - Expected E2E budget: `<= 45` entry keystrokes, `0` console/page errors, wall-clock completion `< 60s`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Dangling empty bar / ghost caret failure):* Filling Bar 3 (`4`th initial bar) must park at ghost `+` caret; typing `5, C` for Bar 4 must atomically append Bar 4 without requiring manual `Cmd/Ctrl+B`.
  - *Mutant 2 (Pickup offset error):* Bar 0 `startSec` must be `0.00s` and Bar 1 `startSec` must be `0.50s` (not `1.50s`).
- **SEiT Oracle Command:**
  ```bash
  npx playwright test --grep "AC-2.*Happy Birthday"
  ```

---

### `AC-3` — Golden Fixture #3 (`Bar Auto-Rest Fill`)
- **Linked US:** `US-3`
- **Fixture:** `fixtures/bar-auto-rest-fill.fixture.json`
- **Deterministic Input & Expected Output:**
  - `4/4`: empty -> `[Rest(1/1)]`; insert `Note(1/4)` at `0/1` -> `[Note(1/4), Rest(1/4), Rest(1/2)]`.
  - `3/4`: empty -> `[Rest(1/2), Rest(1/4)]`; insert `Note(1/4)` at `0/1` -> `[Note(1/4), Rest(1/4), Rest(1/4)]`.
  - `2/4`: empty -> `[Rest(1/2)]`; insert `Note(1/4)` at `0/1` -> `[Note(1/4), Rest(1/4)]`.
  - `6/8`: empty -> `[Rest(1/2), Rest(1/4)]`; insert `Note(1/8)` at `0/1` -> `[Note(1/8), Rest(1/8), Rest(1/4), Rest(1/4)]`.
  - `7/8`: empty -> `[Rest(1/2), Rest(1/4), Rest(1/8)]`; insert `Note(1/8)` at `0/1` -> `[Note(1/8), Rest(1/8), Rest(1/4), Rest(1/4), Rest(1/8)]`.
  - `5/10` & `8/10`: empty -> `[Rest(1/2)]` and `[Rest(4/5)]`; after `Note(1/10)` at `0/1`, `sum(event.duration) == EffectiveCapacity(m)` with positive reduced rational rests.
  - Pickup `1/4` in `3/4`: empty -> `[Rest(1/4)]`; insert `Note(1/8)` at `0/1` -> `[Note(1/8), Rest(1/8)]`.
  - Delete preservation: deleting `N2` in `[N1(1/4), N2(1/4), N3(1/4), N4(1/4)]` replaces slot 1 with `Rest(1/4)` while keeping `N1`, `N3`, `N4` `EventID`s identical.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Beat-2-3 bridge in `4/4`):* Producing `[Note(1/4), Rest(1/2), Rest(1/4)]` or `[Note(1/4), Rest(3/4)]` MUST FAIL.
  - *Mutant 2 (Property fuzzing):* `>= 1,000` randomized valid command sequences across `4/4, 3/4, 2/4, 6/8, 7/8, 5/10, 8/10` and pickup bars must maintain `sum(event.duration) == EffectiveCapacity(m)` on 100% of voices.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestGoldenBarAutoRestFill|TestPropertyBarCapacityInvariant"
  ```

---

### `AC-4` — Golden Fixture #4 (`Beat-Overflow Boundary`)
- **Linked US:** `US-3`
- **Fixture:** `fixtures/beat-overflow-boundary.fixture.json`
- **Deterministic Input & Expected Output:**
  - `PutEvent(Note(1/2))` at offset `3/4` of `4/4` bar -> returns `ErrBarOverflow{measureId, voiceId, offset: 3/4, attemptedDuration: 1/2, remainingCapacity: 1/4}`.
  - `SetEventDuration(Note_2, 1/1)` at offset `1/4` -> returns `ErrBarOverflow{offset: 1/4, attemptedDuration: 1/1, remainingCapacity: 3/4}`.
  - `SetTimeSignature(3, 4)` when `Note(1/4)` exists at `3/4` -> returns `ErrBarOverflow`.
  - `SetPickupDuration(1/4)` when `Note(1/4)` exists at `1/4` in `1/2` pickup -> returns `ErrBarOverflow`.
  - UI: amber caret feedback + `aria-live="assertive"` hint rendered within `<= 100ms`, zero modal dialogs.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Partial mutation before error):* Canonical `.jiwa.json` before and after rejected command MUST be byte-for-byte identical, and `undoDepth` MUST increase by `0`.
  - *Mutant 2 (Exact-fit false positive):* Inserting `Note(1/4)` at offset `3/4` (remaining `1/4`) MUST SUCCEED.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestGoldenBeatOverflowBoundary && npx playwright test --grep "AC-4.*Overflow"
  ```

---

### `AC-5` — Exact Rational Arithmetic & Deterministic IDs
- **Linked US:** `US-1`, `US-2`, `US-3`
- **Deterministic Input & Expected Output:**
  - Sixteen `1/16` notes in `4/4` sum to exact `{Num: 1, Den: 1}`.
  - Every `Fraction` satisfies `Den > 0`, `gcd(|Num|, Den) == 1`, and zero is `{0, 1}`.
  - All node IDs match `^[a-z]+_[1-9][0-9]*$` minted monotonically from `Score.NextID`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Float leakage):* Static Go AST check over `pkg/core` confirms `0` `float32`/`float64` fields in AST/Command structs and `0` imports/calls to `uuid`, `time.Now`, or `math/rand` in `pkg/core`.
  - *Mutant 2 (Unreduced fraction):* `2/4 + 2/4` must equal `{1, 1}`, never `{4, 4}` or `{2, 2}`.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestFractionInvariants|TestDeterministicIDs|TestStaticCorePurity"
  ```

---

### `AC-6` — Golden Fixture #5 (`Key Signatures & Sounding Accidentals`)
- **Linked US:** `US-1`, `US-2`, `US-7`
- **Fixture:** `fixtures/key-sig-accidentals.fixture.json`
- **Deterministic Input & Expected Output:**
  - G Major (`fifths: 1`): `F` -> `F#4` (MIDI `66`, no `@accid` in MEI); `0` -> `F4` (MIDI `65`, `@accid="n"`); `-` -> `Fb4` (MIDI `64`, `@accid="f"`). Next bar `F` -> `F#4` (MIDI `66`, cautionary `@accid="s"` in MEI).
  - F Major (`fifths: -1`): `B` -> `Bb4` (MIDI `70`); `0` -> `B4` (MIDI `71`, `@accid="n"`); `=` -> `B#4` (MIDI `72`, `@accid="s"`).
  - Spot-check all 7 major keys (`C, G, D, A, F, Bb, Eb`) for exact diatonic MIDI pitches.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Double accidental application):* `PlaybackCompiler` must NOT add key signature `alter` on top of `Pitch.Alter` (would turn `F#4` into `F##4` = MIDI `67`).
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestKeySigAccidentals && npx vitest run --grep "AC-6"
  ```

---

### `AC-7` — Nearest-Octave Placement & Clamped Transposition
- **Linked US:** `US-2`, `US-4`
- **Deterministic Input & Expected Output:**
  - First note `C` -> `C4`. Subsequent `A–G` scans backward across rests/barlines to nearest prior `Note` and picks `o ∈ {prev-1, prev, prev+1}` minimizing `|octave*7 + stepIndex - prevPos|` (uniquely `<= 3` steps).
  - `Up`/`Down` shifts `±1` diatonic step in active key signature; `Shift+Up`/`Shift+Down` shifts `±1` octave.
  - Clamping: `Shift+Down` at `C3` (MIDI `48`) stays `>= C3`; `Shift+Up` at `C7` (MIDI `96`) stays `<= C7`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Rest breaks lookback):* `[C5, Rest(1/4), Rest(1/4), B]` must place `B4` (adjacent to `C5`), NOT `B3` or `B4` from default octave `4`.
  - *Mutant 2 (Out-of-bounds panic):* Repeated `Shift+Up` 10 times from `C6` must clamp cleanly at `C7` with `0` panics.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestNearestOctavePlacement|TestPitchClamping"
  ```

---

### `AC-8` — Byte-Equivalent Undo / Redo & Dirty Tracking
- **Linked US:** `US-5`
- **Deterministic Input & Expected Output:**
  - Apply `N = 50` mixed commands (inserts, ghost-caret appends, deletes, pitch/accidental edits, duration resizes, key/time/pickup/tempo changes, add/delete measure), execute `50` undos, execute `50` redos -> canonical `.jiwa.json` (including all IDs and `nextId`) is **byte-for-byte identical** to post-50-commands state.
  - Editing after partial undo truncates redo branch (`canRedo == false`).
  - Undoing back to initial/saved revision restores `isDirty == false`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (ID drift on redo):* Redoing an insert must restore the exact original `eventId` (and `nextId`), not mint a new ID.
  - *Mutant 2 (Delete last measure guard):* Deleting the sole remaining measure (`len(Measures) == 1`) fails with `ErrMinMeasures` and leaves `undoDepth` unchanged.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestUndoRedoByteEquivalence && npx playwright test --grep "AC-8.*Undo"
  ```

---

### `AC-9` — 100% `eventId -> BBox` Hit-Map & Re-Render Latency
- **Linked US:** `US-4`, `US-6`
- **Deterministic Input & Expected Output:**
  - Across all golden fixtures (including `5/10`, `8/10`, and `300`-measure multi-page scores), `Engraver.render()` returns valid SVG and `events: Map<EventId, EventHitBox>` containing `100%` of AST `eventId`s.
  - Every hit-box satisfies `bbox.width > 0 && bbox.height > 0`, finite `anchorX`, and strictly monotonic `anchorX` within each measure.
  - Clicking the center `(bbox.x + bbox.width/2, bbox.y + bbox.height/2)` of any event selects that exact `eventId`.
  - Latency: 8-bar warm re-render `< 50ms` p95; 32-bar `< 120ms` p95.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (`<mRest>` ID omission):* Empty `4/4`, `2/4`, `5/10`, `8/10` bars emit `<mRest xml:id="..."/>` and MUST appear in `events` hit-map with `width > 0, height > 0`.
  - *Mutant 2 (Multi-rest `3/4` bar):* Empty `3/4` bar `[Rest(1/2), Rest(1/4)]` must have `2` distinct entries in `events` hit-map.
- **SEiT Oracle Command:**
  ```bash
  npx vitest run --grep "AC-9|Engraver" && npx playwright test --grep "AC-9.*HitMap|Latency"
  ```

---

### `AC-10` — Pure Gapless `PlaybackCompiler`
- **Linked US:** `US-7`
- **Deterministic Input & Expected Output:**
  - `Compile(score)` emits all events (notes and rests) in monotonic score order.
  - Gapless invariant: `ev[i].startSec + ev[i].durationSec == ev[i+1].startSec` for all `i`.
  - Rests have `isRest: true, midiPitch: -1, velocity: 0`; notes have `isRest: false, midiPitch ∈ [48..96], velocity: 90`.
  - Non-dyadic `120 BPM`: `5/10` bar = `1.00s`, `8/10` bar = `1.60s`, each `1/10` beat = `0.20s`.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Skipping rests):* Omitting rests from `PlaybackPlan` breaks gapless playhead interpolation across silent bars and MUST FAIL.
  - *Mutant 2 (Tempo bounds `40` and `240` BPM):* At `40 BPM`, `1/4` note = `1.50s`; at `240 BPM`, `1/4` note = `0.25s`.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestPlaybackCompiler
  ```

---

### `AC-11` — Web Audio Playback, Playhead Sync & Mode Safety
- **Linked US:** `US-7`
- **Deterministic Input & Expected Output:**
  - Pressing `Space` starts playback in `< 300ms` with `0` external network requests.
  - Playhead interpolates across `anchorX` within `±50ms` of audio clock, never sweeping backward across system line breaks.
  - `Space` pauses at exact position and resumes without jump; `Esc` stops to `Navigate`.
  - Mutating keypresses (`A–G`, `R`, `Backspace`, `Delete`, `Cmd/Ctrl+Z`) during `Playing` leave AST unchanged.
  - `0` JS-to-WASM calls occur inside `requestAnimationFrame` or pointer hover callbacks.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Stale paused playhead):* Pressing `Left`/`Right` or `N` while `Paused` must cancel the paused playhead before editing.
- **SEiT Oracle Command:**
  ```bash
  npx playwright test --grep "AC-11.*Playback"
  ```

---

### `AC-12` — Lossless `.jiwa.json` v1.0 Round-Trip & Negative Validation
- **Linked US:** `US-8`
- **Fixture:** `fixtures/invalid-jiwa-json.fixture.json`
- **Deterministic Input & Expected Output:**
  - Export -> re-import of any valid score yields byte-for-byte identical canonical `.jiwa.json` (`schemaVersion: "1.0"`, metadata, `nextId`, all IDs).
  - All 11 negative vectors in `invalid-jiwa-json.fixture.json` reject cleanly, display an error banner in UI, and leave the active score untouched.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Silent coercion):* Loading `schemaVersion: "2.0"` or broken bar capacity sum must NEVER silently auto-repair or load partial state.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run TestJiwaJsonRoundTripAndValidation && npx playwright test --grep "AC-12"
  ```

---

### `AC-13` — Native CLI ↔ Browser WASM Parity
- **Linked US:** `US-8`
- **Deterministic Input & Expected Output:**
  - Replaying command scripts for Golden Fixtures #1, #2, #3, and #4 via native `cmd/jiwa-cli` and via browser `cmd/jiwa-wasm` yields **byte-for-byte identical** canonical `.jiwa.json` and `PlaybackPlan` JSON.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (WASM JSON serialization divergence):* Any field ordering, `omitempty`, or float formatting difference between `jiwa-cli` and `jiwa-wasm` MUST FAIL.
- **SEiT Oracle Command:**
  ```bash
  npx playwright test --grep "AC-13.*Parity"
  ```

---

### `AC-14` — Option B & Out-of-Scope Guardrails
- **Linked US:** All
- **Deterministic Input & Expected Output:**
  - `pkg/core` has `0` `syscall/js`, DOM, browser, network, or third-party dependencies (`go.mod` stdlib-only for core).
  - Zero custom Western staff-engraving glyph-layout code outside delegated `Engraver` adapter.
  - Zero UI controls or dead stubs for deferred Epic 2–4 features (SATB, dotted notes, ties, slurs, lyrics, dynamics, MusicXML, AI/MCP, *notasi angka*, auth/cloud).
- **SEiT Oracle Command:**
  ```bash
  go list -f '{{.Imports}}' ./pkg/core/... && rg -n "syscall/js" pkg/core/ ; test $? -eq 1
  ```

---

### `AC-15` — Zero-Error Full Verification Suite
- **Linked US:** All
- **Deterministic Input & Expected Output:**
  - `go test -race -count=1 ./...` exits `0` (`0` failures, `0` races).
  - `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` produces gzipped `jiwa-core.wasm < 2.0 MB`.
  - `tsc --noEmit`, `vitest run`, and offline Playwright E2E tests pass with `0` errors and `0` uncaught console/page errors.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./... && npx tsc --noEmit && npx vitest run && npx playwright test
  ```

---

### `AC-16` — Flexible / Non-Dyadic Time Signatures & Unbounded Measure Count
- **Linked US:** `US-1`, `US-2`, `US-3`, `US-6`, `US-8`
- **Fixture:** `fixtures/flexible-meter-and-unbounded-bars.fixture.json`
- **Deterministic Input & Expected Output:**
  - Setting `5/10` (`BarDuration = 1/2`), `8/10` (`BarDuration = 4/5`), `7/8`, `6/8` succeeds; key `7` enters `1/10` notes in `5/10` and `8/10`; `sum(duration) == EffectiveCapacity(m)` holds; Verovio engraves `5/10` and `8/10` numerals with `100%` `eventId -> BBox` coverage; `PlaybackCompiler` produces `1.00s` (`5/10`) and `1.60s` (`8/10`) at `120 BPM`.
  - Invalid meters (`Beats <= 0` or `BeatType <= 0`) reject cleanly without mutating AST.
  - Creating, editing measure `299`, exporting, and re-importing a `300`-measure score succeeds with `0` artificial measure caps and lossless round-trip.
- **Boundary / Mutant-Killing Cases:**
  - *Mutant 1 (Power-of-2 denominator check):* Rejecting `BeatType = 10` as non-dyadic MUST FAIL.
  - *Mutant 2 (Legacy 256-bar cap):* Rejecting measure `257` or `300` MUST FAIL.
- **SEiT Oracle Command:**
  ```bash
  go test -race -count=1 ./pkg/core/... -run "TestFlexibleMeters|TestUnbounded300Measures" && npx playwright test --grep "AC-16"
  ```

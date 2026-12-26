# 05b. Implementation Task DAG — `musicxml-playback` (`chords-and-multi-voice`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — requires Wave 1 `score-core` contracts)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan delivers lossless MusicXML chord and four-voice import/export plus polyphonic playback compilation across six ordered tasks. MusicXML tasks (`MP-01`–`MP-03`) and playback compilation (`MP-04`) can execute independently once Wave 1 `score-core` lands, converging on the 16-score corpus CLI gate (`MP-05`) and purity/ontology verification (`MP-06`). Every task pairs an explicit file blast radius with a deterministic Go test oracle.

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **MP-01** | Part-Level `staffVoiceMap`, String `<voice>` & Grace-First `<chord/>` Grouping | `[]` | `AC-7` (`F-07C`, `F-07N1`–`F-07N3`, `M-12`–`M-15`) |
| **MP-02** | MIDI-Keyed Partial Chord Ties & Two-Pass Reconciler | `["MP-01"]` | `AC-7` (`F-07B` import/reconcile) |
| **MP-03** | Lossless `<chord/>`, 4-Voice (`sIdx*4+vIdx+1`) & Multi-Staff `<direction>` Export | `["MP-02"]` | `AC-7` (`F-07A`, `F-07B` round-trip, `M-14`) |
| **MP-04** | Polyphonic `playback.Compile`, Per-Pitch Tie/Hairpin Coalescing & Shared Humanization | `[]` | `AC-8` (`F-08A`–`F-08C`, `F-08N1`, `F-08N3`, `M-16`–`M-17`) |
| **MP-05** | 16/16 Corpus MusicXML Round-Trip, Polyphony & Staff-2 Direction CLI Suite | `["MP-03", "MP-04"]` | `AC-6`, `AC-8` (`F-06A`, `F-06N1`, `F-08N2`) |
| **MP-06** | Domain Purity, Rational Invariant, Ontology & Frozen-Boundary Gate | `["MP-05"]` | `AC-5`, `AC-6`–`AC-8` (Wave 2 release gate) |

---

## 2. Detailed Task Specifications

### `MP-01` — Part-Level `staffVoiceMap`, String `<voice>` & Grace-First `<chord/>` Grouping
- **`deps`:** `[]` *(Wave 2 start; depends on Wave 1 `score-core` landed on branch)*
- **`blast_radius`:**
  - `pkg/core/musicxml/import_types.go`
  - `pkg/core/musicxml/voice_map.go` *(new)*
  - `pkg/core/musicxml/import.go`
  - `pkg/core/musicxml/import_measure.go`
  - `pkg/core/musicxml/chord_voice_test.go` *(new)*
- **Implementation Requirements:**
  - Change `xmlNote.Voice` in `import_types.go` from `int` to `string`; update `pendingNote` to hold per-MIDI tie maps (`tieStarts`, `tieStops map[int]note.Pitch`).
  - Author `pkg/core/musicxml/voice_map.go` with `staffVoiceMap` (`buildStaffVoiceMap`, `slot`, `maxSlot`), `normalizeVoiceID` (trimmed string, empty defaults to `"1"`), natural sort comparator (`compareVoiceID`: integer ascending before non-integer, lexicographic tie-break), and `pendingNote` behavioral methods (`mergeChordTone`, `isFullyTiedStop`, `addSlurSpans`, `mergeLyrics`).
  - Update `parseXMLPart` (`import.go`) to build `staffVoiceMap` across all measures of the part, size `voicesByStaff` and `lastPrimaryIdx` to `score.MaxVoicesPerStaff` (4), and reset `lastPrimaryIdx` entries to `-1` on `<backup>` and `<forward>`.
  - Update `handleImportedNote` (`import_measure.go`):
    - Keep `xn.Grace != nil` early return FIRST before duration, voice lookup, chord merging, or cursor/pointer mutation (`F-07N3`, kills `M-15`).
    - Resolve `(sIdx, vSlot)` via `st.voiceMap.slot` before chord merging; when `!ok`, emit `WarnExtraVoiceDropped` and advance `st.cursor` ONLY when `xn.Chord == nil` (`F-07N1`).
    - Merge `<chord/>` onto `st.voicesByStaff[sIdx][vSlot][lastPrimaryIdx]` keeping primary `EventID`/`Duration`, ascending unique MIDI pitches, deduplicated slurs, and unique-verse lyrics (`1..4`); ignore orphan `<chord/>` after bar start, rest, or backup/forward (`F-07N2`).
    - Preserve parsed lyrics on pitched notes until `finalizeImportedMeasure` checks `isFullyTiedStop()`.
  - Update `finalizeImportedMeasure` to pin `pn.ev.IsPitched()` (not just `IsNote()`) and emit dense `Voices[0..maxActiveSlot]` (floor `0`, empty intermediate slots filled via `NormalizeGaps` whole-bar rests) so `vIdx == vSlot` across barlines (`F-07C`).
  - Author unit tests in `chord_voice_test.go` covering `F-07C` (cross-barline voice stability), `F-07N1` (5th voice dropped + cursor rule), `F-07N2` (orphan `<chord/>` after rest/bar start), `F-07N3` (`<grace/>` + `<chord/>`), empty `<voice>` defaulting to `"1"`, sparse staff-2 voices `"5","6" -> 0,1`, and chord lyric merging.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(VoiceMap|ChordGrouping|SparseVoice|OrphanChord|GraceChord)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All voice-mapping and chord-grouping unit tests pass with `-race`, zero regressions in existing `pkg/core/musicxml` tests, and `import_measure.go` stays under 500 LOC.

---

### `MP-02` — MIDI-Keyed Partial Chord Ties & Two-Pass Reconciler
- **`deps`:** `["MP-01"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/import.go`
  - `pkg/core/musicxml/import_measure.go`
  - `pkg/core/musicxml/reconcile.go`
  - `pkg/core/musicxml/reconcile_internal_test.go`
  - `pkg/core/musicxml/chord_voice_test.go`
- **Implementation Requirements:**
  - Replace `openTies map[[2]int]score.NodeID` with `map[tieOpenKey]openTieEntry` keyed by `{staffIdx, voiceSlot, midi}` storing `{eventID, isChord, pitch}`.
  - In `finalizeImportedMeasure`:
    - Strip `pn.ev.Lyrics` and emit `WarnLyricOnTiedNote` ONLY when `pn.isFullyTiedStop()` (every pitch in `pn.ev.AllPitches()` is in `pn.tieStops`), keeping lyrics intact on partially-tied chords.
    - Iterate `pn.ev.AllPitches()` in strictly ascending MIDI order to match stops then record starts, minting deterministic `SpanID`s and setting `TiePitch` to a deep-copied `*note.Pitch` whenever `open.isChord || pn.ev.IsChord()` (`nil` for single-note ties).
  - Update `pkg/core/musicxml/reconcile.go`:
    - Widen `isPitchedEvent` and `acceptSlur` to `ev.IsPitched()`.
    - Add `resolveImportTieMIDI(sp, startEv, endEv)` mirroring `score.resolveTieMIDI` (allowing `TiePitch == nil` on `Note -> Note` and `Note <-> Chord`, rejecting `Chord -> Chord` with `TiePitch == nil`).
    - Key `tieOut` and `tieIn` by `tiePitchKey{eventID, midi}` and accumulate `tieInMIDIs map[score.NodeID]map[int]bool`.
    - Update `stripTiedContinuationLyrics(s)` to two-pass behavior: strip `ev.Lyrics` only when every pitch in `ev.AllPitches()` is present in `tieInMIDIs[evID]`.
  - Add white-box tests in `reconcile_internal_test.go` and black-box import tests in `chord_voice_test.go` covering partial chord ties (`note->chord`, `chord->note`, 2-of-4 `chord->chord`), ambiguous `chord->chord` tie rejection (`TiePitch == nil`), same-MIDI branching rejection, and partially-tied vs fully-tied lyric survival.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(PartialChordTie|Reconcile.*)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All partial chord-tie import and reconciliation tests pass with `-race`, `s.Validate() == nil` holds on every reconciled fixture, and deterministic `SpanID`/warning ordering is verified.

---

### `MP-03` — Lossless `<chord/>`, 4-Voice (`sIdx*4+vIdx+1`) & Multi-Staff `<direction>` Export
- **`deps`:** `["MP-02"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/export.go`
  - `pkg/core/musicxml/chord_voice_test.go`
- **Implementation Requirements:**
  - Update `exportMusicXML` (`pkg/core/musicxml/export.go`):
    - Precompute `eventByID` and key `tieStartSet` / `tieStopSet` by `tiePitchKey{eventID, midi}` (resolving `TiePitch == nil` spans via endpoint pitches).
    - Change export voice numbering from `sIdx*2 + vIdx + 1` to `voiceNum := sIdx*score.MaxVoicesPerStaff + vIdx + 1` (`1..4` on staff 0, `5..8` on staff 1; kills `M-14`).
    - Emit `<staff>%d</staff>` inside dynamic, wedge-start, and wedge-stop `<direction>` blocks whenever `len(p.Staves) > 1`.
  - Update `writeNoteXML`:
    - Iterate `i, p := range ev.AllPitches()` for pitched events; emit `<chord/>` before `<pitch>` when `i > 0`.
    - Emit per-MIDI `<tie>` and `<notations><tied/>` tags.
    - Emit `<slur>` on `i == 0` only, and emit `<lyric>` on `i == 0` only when the event is NOT fully incoming-tied (`!allEventPitchesTied(ev, tieStops)`).
  - Add round-trip fixtures in `chord_voice_test.go` proving `F-07A` (4+4 grand-staff voices `1..4` & `5..8`, zero collisions), `F-07B` (`note->chord`, `chord->note`, 2-of-4 `chord->chord` ties with exact MIDI preservation and ascending-MIDI `SpanID` order), chord lyric round-trip (including on partially-tied chord), and staff-2 dynamic/hairpin round-trip.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/musicxml/...
  ```
- **`done_when`:** All `pkg/core/musicxml` tests (including `F-07A`, `F-07B`, `F-07C`, `F-07N1`–`F-07N3`, and existing SATB/MXL/reconcile suites) pass with `-race` and zero warnings on clean round-trips.

---

### `MP-04` — Polyphonic `playback.Compile`, Per-Pitch Tie/Hairpin Coalescing & Shared Humanization
- **`deps`:** `[]` *(parallelizable with `MP-01`–`MP-03`; depends only on Wave 1 `score-core`)*
- **`blast_radius`:**
  - `pkg/core/playback/tie_graph.go` *(new)*
  - `pkg/core/playback/playback.go`
  - `pkg/core/playback/chord_playback_test.go` *(new)*
- **Implementation Requirements:**
  - Author `pkg/core/playback/tie_graph.go` (stdlib + `measure`/`note`/`score`, zero `float32`/`float64` fields so `purity_test.go` float allowlist stays green):
    - Define `tieNodeKey{eventID string, midi int}` and `tieGraph` with behavioral methods `newTieGraph`, `isContinuation`, `resolveChain`, and `playheadTiedFrom`.
    - Resolve `SpanTie` MIDI via `TiePitch` (or single-note endpoint when `TiePitch == nil`) and trace per-MIDI tie chains cleanly across `Note` and `Chord` boundaries.
    - `playheadTiedFrom(ev)`: returns `""` for rests, untied events, and partially-tied chords; returns tie-chain head `EventID` ONLY for tied single notes and fully-tied chords (kills `M-16`).
  - Update `compilePlan` (`pkg/core/playback/playback.go`):
    - Build `evTiming` before `newTieGraph(s, evTiming)`.
    - Emit strictly 1 `PlayheadSpan` per AST event using `tg.playheadTiedFrom(ev)`.
    - For `ev.IsPitched()`, compute `deterministicHumanize` ONCE per AST event when `opts.Humanize == true` so sibling chord tones share identical `TimingOffsetUs` and `velDelta` (`0` when `Humanize == false`; kills `M-17`).
    - Loop `ev.AllPitches()`, skip incoming-tied MIDIs, coalesce each pitch's `totalDur` and `TiedEventIDs`, evaluate hairpin `EndVelocity` at each pitch's own `totalEnd`, apply shared `velDelta`, and append `TimedEvent` with `VoiceSlot: vIdx` (`0..3`).
    - Preserve exact deterministic sort comparator `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)`.
  - Author `pkg/core/playback/chord_playback_test.go` covering `F-08A` (4-tone chord with 2 partial ties across barline), `F-08B` (per-pitch hairpin `EndVelocity`), `F-08C` (shared chord humanization `Humanize: true` vs `false`), `F-08N1` (fully-tied chord continuation), `F-08N3` (4-voice + chord deterministic sort order), and 4-voice playback (`VoiceSlot` `0..3`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/playback/...
  ```
- **`done_when`:** All `F-08*` and existing Epic 1/2 playback tests pass with `-race`, zero regressions in `TestPlaybackCompiler`, and `TestStaticCorePurity` remains green.

---

### `MP-05` — 16/16 Corpus MusicXML Round-Trip, Polyphony & Staff-2 Direction CLI Suite
- **`deps`:** `["MP-03", "MP-04"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/mxl_corpus_test.go`
- **Implementation Requirements:**
  - Update `countPitchedTones(s *score.Score) int` in `cmd/jiwa-cli/mxl_corpus_test.go` to sum `len(e.AllPitches())` across all events so multi-note chord tones are counted accurately.
  - Expand `TestCorpusMXLRoundTripCLI` to load and run ALL 16 scores from `testdata/corpus/manifest.json` (asserting `len(manifest.Scores) == 16`) through the full 5-stage CLI pipeline (`import-xml` -> `validate` -> `compile-playback` -> `export-xml` -> `import-xml`):
    - Assert exit code `0` and `imp.Ok == true` on all 16/16 scores (0 `NormalizeGaps` errors; explicitly covering former crashers `weber-concertino-clarinet`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`; kills `M-12`).
    - Assert **0 `WarnChordTruncated`** and **0 `WarnExtraVoiceDropped`** on both initial import and round-trip re-import across all 16 scores (kills `M-13`, `M-14`).
    - Assert exact `parts` and `measureMap` counts and `rtTones * 100 >= origTones * 98` (`>= 98%` retention).
    - Assert `max_simul_staff >= 3` (simultaneous active `TimedEvent`s at the same onset on one `StaffID`) on `joplin-maple-leaf-rag`, `mozart-k155-mvt1`, and `schumann-dichterliebe-no2` (`F-08N2`).
    - Assert chord lyrics survive round-trip on `verdi-la-donna-e-mobile`.
    - Assert staff-2 dynamics/hairpins (`Span.StaffID == p.Staves[1].StaffID`) survive export -> re-import on `weber-concertino-clarinet`, `handel-lascia-chio-pianga`, `joplin-maple-leaf-rag`, and `verdi-la-donna-e-mobile`.
  - Keep existing `FX-4.B1` binary stdin pipe parity and negative corrupt `.mxl` exit-1 checks intact.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All 16/16 corpus scores pass the 5-stage CLI round-trip with 0 chord/voice warnings, `>= 98%` tone retention, `max_simul_staff >= 3` on the 3 target scores, Verdi chord lyrics intact, and staff-2 directions preserved.

---

### `MP-06` — Domain Purity, Rational Invariant, Ontology & Frozen-Boundary Gate
- **`deps`:** `["MP-05"]`
- **`blast_radius`:**
  - `docs/epics/chords-and-multi-voice/domains/musicxml-playback/06-software.md` *(Stage 5 SWE report; repo-wide verification gate)*
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./...` confirming `TestStaticCorePurity` passes (0 forbidden imports, 0 external deps, 0 floats outside playback's allowlist, ISP `<= 4` methods, anti-anemic receiver methods).
  - Run `bizwf ontology check` and confirm `status: "ok"`.
  - Verify zero `float32`/`float64` identifiers exist in non-test files under `pkg/core/musicxml/`.
  - Verify `coding-ontology/v1` budgets: every non-DTO domain type (`staffVoiceMap`, `pendingNote`, `staffPendingSpans`, `spanReconciler`, `tieGraph`, `MusicXMLCodec`, `DefaultPlaybackCompiler`) has `>= 1` receiver method, functions `<= 50 LOC`, `nesting <= 3`, and files `<= 500 LOC`.
  - Verify `git diff --name-only` stays strictly inside `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`, and `docs/epics/chords-and-multi-voice/domains/musicxml-playback/**`, with zero edits to frozen/protected paths.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && \
    test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
    ! grep -rnE '\bfloat(32|64)\b' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/
  ```
- **`done_when`:** Full Go test suite passes with `-race`, `bizwf ontology check` returns `status: "ok"`, zero floats exist in `pkg/core/musicxml/`, zero frozen paths are touched, and all `AC-6`–`AC-8` (`F-06*`–`F-08*`, `M-12`–`M-17`) oracles are green.

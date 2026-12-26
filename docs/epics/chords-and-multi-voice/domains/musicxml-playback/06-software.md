# 06. Software Implementation Report — `musicxml-playback` (`chords-and-multi-voice`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Wave 2, depends on merged Wave 1 `score-core` PR #28)  
> **Bounded Domain:** `musicxml-playback`  
> **Branch:** `epic/chords-and-multi-voice/05-musicxml-playback-impl` (branched from `main` at `fb5af95`)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`, `docs/epics/chords-and-multi-voice/domains/musicxml-playback/06-software.md`

---

## Summary of Changes

All six tasks (`MP-01`–`MP-06`) from [05b-tasks.md](./05b-tasks.md) are implemented using TDD Red-Green-Refactor within strict blast-radius, purity, and `coding-ontology/v1` limits:

| Task | Status | Key Changes |
| :--- | :---: | :--- |
| **MP-01** | Done | Added `staffVoiceMap` (part-level per-staff natural voice sort `0..3`) and `pendingNote` behavioral methods in `pkg/core/musicxml/voice_map.go`; switched `xmlNote.Voice` to `string` (`import_types.go`); updated `import.go` (`voicesByStaff`/`lastPrimaryIdx` sized to `score.MaxVoicesPerStaff`, reset on `<backup>`/`<forward>`); updated `import_measure.go` (grace-first guard, `<chord/>` grouping with ascending MIDI & deduped lyrics/slurs, orphan `<chord/>` ignore, dense `0..maxActiveSlot` voices). |
| **MP-02** | Done | Replaced `openTies` with MIDI-keyed `map[tieOpenKey]openTieEntry` in `import.go` / `import_measure.go`; emitted ascending-MIDI `SpanTie` with `TiePitch` only when either endpoint is a chord (keeping `nil` on single-note ties) and `WarnUnclosedSpan` on unmatched tie stops; updated `reconcile.go` to `tiePitchKey`-indexed tie validation via `sp.ResolveTieMIDI`, `IsPitched()` slurs, and two-pass lyric stripping only on fully-tied events. |
| **MP-03** | Done | Updated `pkg/core/musicxml/export.go` with `eventByID` + `tiePitchKey` tie sets, `sIdx*score.MaxVoicesPerStaff + vIdx + 1` voice numbering (`1..4` / `5..8`), `<chord/>` before `<pitch>` on tones `i > 0`, per-MIDI `<tie>`/`<tied>`, `<slur>` and non-fully-tied `<lyric>` on `i == 0` only, and `<staff>%d</staff>` inside multi-staff `<direction>` blocks. |
| **MP-04** | Done | Added `pkg/core/playback/tie_graph.go` (`tieNodeKey`, `tieGraph` with `isContinuation`, `resolveChain`, `playheadTiedFrom`) using exact rational durations only; updated `playback.go` to emit 1:1 `PlayheadSpan` (`TiedFromID == ""` on partially-tied chords), per-pitch `TimedEvent`s with independent tie/hairpin coalescing, and shared per-event FNV-64a humanization. |
| **MP-05** | Done | Updated `cmd/jiwa-cli/mxl_corpus_test.go` to sum `len(e.AllPitches())` and run all 16 corpus scores from `testdata/corpus/manifest.json` through `import-xml -> validate -> compile-playback -> export-xml -> import-xml`, asserting 0 `WarnChordTruncated`, 0 `WarnExtraVoiceDropped`, `>= 98%` tone retention, `max_simul_staff >= 3` on Joplin/Mozart K.155/Schumann Dichterliebe No. 2, Verdi chord lyrics survival, and staff-2 direction preservation on Weber/Handel/Joplin/Verdi. |
| **MP-06** | Done | Verified `go test -race -count=1 ./...`, `bizwf ontology check`, zero `float32`/`float64` in `pkg/core/musicxml/`, zero edits to frozen paths, and all non-test Go files `<= 500` LOC. |

---

## Modified & Added Files

- `pkg/core/musicxml/voice_map.go` *(new, 234 LOC)*
- `pkg/core/musicxml/import_types.go` *(252 LOC)*
- `pkg/core/musicxml/import.go` *(318 LOC)*
- `pkg/core/musicxml/import_measure.go` *(490 LOC)*
- `pkg/core/musicxml/reconcile.go` *(290 LOC)*
- `pkg/core/musicxml/export.go` *(399 LOC)*
- `pkg/core/musicxml/chord_voice_test.go` *(new)*
- `pkg/core/musicxml/reconcile_internal_test.go`
- `pkg/core/playback/tie_graph.go` *(new, 101 LOC)*
- `pkg/core/playback/playback.go` *(351 LOC)*
- `pkg/core/playback/chord_playback_test.go` *(new)*
- `cmd/jiwa-cli/mxl_corpus_test.go`

---

## Deterministic Verification Evidence

- **`go test -race -count=1 ./...`:** PASS across all 11 packages (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`), including `TestStaticCorePurity`.
- **16/16 Corpus CLI Round-Trip (`TestCorpusMXLRoundTripCLI`):** 100% tone retention across all 16 scores, 0 `WarnChordTruncated`, 0 `WarnExtraVoiceDropped`:
  - `weber-concertino-clarinet`: `4748/4748`, `staff2Dirs=6`, `maxSimul=4`
  - `handel-lascia-chio-pianga`: `633/633`, `staff2Dirs=2`, `maxSimul=3`
  - `verdi-la-donna-e-mobile`: `364/364`, `staff2Dirs=1`, `chordLyrics=5`, `maxSimul=3`
  - `schumann-dichterliebe-no2`: `254/254`, `maxSimul=4`
  - `joplin-maple-leaf-rag`: `1581/1581`, `staff2Dirs=2`, `maxSimul=4`
  - `mozart-k155-mvt1`: `2472/2472`, `maxSimul=3`
  - `FX-4.B1` binary stdin pipe parity and corrupt `.mxl` exit-1 checks: PASS.
- **`bizwf ontology check`:** `OK    ontology check passed (134 files checked)`.
- **Frozen-boundary check:** Zero changes to `docs/ontology.cue`, `testdata/corpus`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, or `go.sum`.
- **Float ban (`pkg/core/musicxml/`):** Zero `float32`/`float64` identifiers in non-test files.
- **File size ratchet:** Largest modified non-test file is `pkg/core/musicxml/import_measure.go` at `490` LOC (`<= 500`).

---

## Non-Blocking Notes

- `pkg/core/musicxml/import_measure.go` is at `490/500` LOC; any future MusicXML import expansion should extract `staffPendingSpans` into its own file.
- `pkg/core/musicxml/export.go` does not sort `slurStarts`/`slurEnds` beyond `s.Spans` input order, which is already deterministic across repeated runs.

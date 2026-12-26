# 06. Software Implementation Report — `musicxml-playback` (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`)  
> **Bounded Domain:** `musicxml-playback` (Wave 2)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** `ready_for_review`

## Summary

Implemented the 4-tier MusicXML instrument role classifier, lossless transposition and two-priority concert-key round-tripping, non-melody `<part-list>` instrument export, written `<key>` and bar-1 `<transpose>` emission, and 6-family sounding playback compilation with written-key ornaments and `[21..108]` MIDI clamping. All 16 corpus scores pass the 5-stage CLI round-trip with exact roles, preserved transpositions and concert keys, zero `WarnTranspositionApplied`, and accurate instrument families.

## Completed Tasks

| Task ID | Summary | Files Touched |
| :--- | :--- | :--- |
| **MP-01** | XML instrument wire structs (`xmlScoreInstrument`, `xmlMidiInstrument`, `xmlTranspose.Diatonic *int`), 12-role defaults, bar-1 `partPreScan`, and 4-tier `partRoleClassifier` with DAW-default guards and clef disambiguation | `pkg/core/musicxml/import_types.go`, `pkg/core/musicxml/ensemble.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/export.go`, `pkg/core/musicxml/ensemble_test.go` |
| **MP-02** | Lossless `transposeDecoder` (omitted diatonic derivation + octave overflow folding), two-priority `concertKeyResolver`, preserved written AST pitches, stopped emitting `WarnTranspositionApplied`, updated warning matrix test | `pkg/core/musicxml/ensemble.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/import_measure.go`, `pkg/core/musicxml/codec_test.go`, `pkg/core/musicxml/ensemble_test.go` |
| **MP-03** | `partInstrumentExporter` emitting `<score-instrument>` + `<midi-instrument>` for all 11 non-melody roles (omitted for `RoleMelody`), per-part written `<key>` via `ActivePartKeySignature`, and bar-1 `<transpose>` after `<clef>` | `pkg/core/musicxml/ensemble.go`, `pkg/core/musicxml/export.go`, `pkg/core/musicxml/ensemble_test.go` |
| **MP-04** | Six canonical `InstrumentKind` constants (`vocal`, `piano`, `strings`, `woodwind`, `brass`, `organ`) with `IsValid()`, `partSoundProfile` clamping sounding MIDI to `[21..108]`, written-key ornament realization, and written-MIDI tie/grace matching | `pkg/core/playback/playback.go`, `pkg/core/playback/instrument.go`, `pkg/core/playback/instrument_playback_test.go` |
| **MP-05** | 16/16 corpus role, transposition, concert-key, zero `WarnTranspositionApplied`, and 6-family playback assertions across initial import and round-trip re-import | `cmd/jiwa-cli/mxl_corpus_test.go`, `pkg/core/musicxml/codec_test.go` |
| **MP-06** | Race tests, ontology check, zero-float check in `pkg/core/musicxml/`, 500-LOC budget check, and frozen-boundary verification | `docs/epics/ensemble-instruments-transposition/domains/musicxml-playback/06-software.md` |

## Verification Results

- `go test -race -count=1 ./pkg/core/musicxml/...` — PASS (14.553s)
- `go test -race -count=1 ./pkg/core/playback/...` — PASS (1.169s)
- `go test -race -count=1 ./cmd/jiwa-cli/...` — PASS (14.355s, 16/16 corpus scores)
- `go test -race -count=1 ./cmd/jiwa-wasm/... ./pkg/core ./pkg/core/dsl/... ./pkg/core/lint/... ./pkg/core/measure/... ./pkg/core/note/... ./pkg/core/score/... ./pkg/core/session/...` — PASS
- `bizwf ontology check` — `OK ontology check passed (167 files checked)`
- Zero `float32`/`float64` identifiers in non-test files under `pkg/core/musicxml/`
- Frozen paths untouched (`docs/ontology.cue`, `testdata/corpus`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`)

## File Line Counts (<= 500 LOC)

- `pkg/core/musicxml/ensemble.go`: 459 LOC
- `pkg/core/musicxml/import_types.go`: 336 LOC
- `pkg/core/musicxml/import.go`: 290 LOC
- `pkg/core/musicxml/import_measure.go`: 473 LOC
- `pkg/core/musicxml/export.go`: 418 LOC
- `pkg/core/playback/instrument.go`: 53 LOC
- `pkg/core/playback/playback.go`: 441 LOC

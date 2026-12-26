# 06. Software Delivery Report — `musicxml-playback` (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — built on Wave 1 `score-core` merged at `6e0a52c`)  
> **Branch:** `epic/grace-notes-and-tuplets/05-musicxml-playback-impl`  
> **Status:** `in_review` / `ready_for_review`

---

## Summary

Implemented lossless MusicXML grace-note and exact-rational tuplet import/export alongside deterministic exact-rational grace-stealing and zero-drift tuplet playback across `pkg/core/musicxml`, `pkg/core/playback`, and the 16-score corpus CLI gate in `cmd/jiwa-cli`.

All changes remain strictly inside the `musicxml-playback` blast radius (`pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`), with zero edits to frozen paths, zero floating-point identifiers in non-test `pkg/core/musicxml/`, zero float fields on new `pkg/core/playback/` internal structs, and every non-test file below the 500-LOC budget.

## Task Completion Matrix

| Task | Status | Files Touched | Verification |
| :--- | :--- | :--- | :--- |
| **MP-01** — Typed Grace & Tuplet XML Decoding, Exact Rational Derivation, Group Tracking & Pinning | Done | `pkg/core/musicxml/import_types.go`, `grace_tuplet.go`, `voice_map.go`, `import.go`, `import_measure.go`, `grace_tuplet_test.go` | `TestGraceImportAndEdgeCases`, `TestTupletImportExactAndNested`, `TestWeberGraceAndTupletCorpus` |
| **MP-02** — Chronological Grace-Anchored Slur Reconciliation & Grace-Tie Ban | Done | `pkg/core/musicxml/reconcile.go`, `import_measure.go`, `grace_tuplet_test.go` | `TestGraceSlurAndGraceTieRejected`, `TestReconcileImportedSpans` |
| **MP-03** — Lossless Grace & Tuplet MusicXML Export + Overflow-Safe Divisions | Done | `pkg/core/musicxml/grace_tuplet.go`, `export.go`, `grace_tuplet_test.go` | `TestGraceAndTupletExportAndSafeDivisions`, `TestWeberGraceAndTupletCorpus` (`divisions=3432`) |
| **MP-04** — Exact-Rational Grace-Note Playback Realization & Gapless Metric Playhead | Done | `pkg/core/playback/grace.go`, `playback.go`, `grace_tuplet_playback_test.go` | `TestGracePlaybackAcciaccaturaAndAppoggiatura`, `TestGracePlaybackNachschlagAndTieHost` |
| **MP-05** — Exact-Rational Tuplet Playback Compilation, Tie/Articulation Composition & Drift Stress | Done | `pkg/core/playback/grace_tuplet_playback_test.go` | `TestTupletPlaybackExactAndDriftStress` (`F-08B`, `F-08C`, `F-08N1`, `F-08N2`) |
| **MP-06** — 16/16 Corpus Grace & Tuplet Round-Trip, 4 Unblocked Scores & Playback CLI Gate | Done | `cmd/jiwa-cli/mxl_corpus_test.go` | `TestCorpusMXLRoundTripCLI` (16/16 scores, 0 grace/tuplet/time-modification warnings, gapless per-staff `PlayheadSpans`, Weber 34 graces / 3 tuplet rests, Haydn 30 graces) |
| **MP-07** — Domain Purity, Rational Invariant, LOC Budgets, Ontology & Frozen-Boundary Gate | Done | `docs/epics/grace-notes-and-tuplets/domains/musicxml-playback/06-software.md` | Full Go race suite, `bizwf ontology check` (151 files), float grep, 500-LOC check, frozen-path diff |

## Key Design Notes

- **Dedicated cohesive files:** Kept `import_measure.go` (`469` LOC), `export.go` (`430` LOC), `reconcile.go` (`346` LOC), and `playback.go` (`450` LOC) comfortably under the `500`-LOC ceiling by placing grace/tuplet MusicXML logic in `pkg/core/musicxml/grace_tuplet.go` (`401` LOC) and playback grace scheduling in `pkg/core/playback/grace.go` (`269` LOC).
- **Updated legacy grace-warning assertions:** Three prior MusicXML tests (`chord_voice_test.go`, `codec_test.go`, `reconcile_test.go`) explicitly asserted that `<grace/>` emitted `WarnUnsupportedElement`; updated them to reflect supported grace decoding while preserving the `<repeat>` unsupported-element warning check.
- **No external dependencies or schema changes:** Both `XMLCodec` (2 methods) and `Compiler` (1 method) remain unchanged and backward-compatible.

## Verification Output

- `go test -race -count=1 ./pkg/core/musicxml/... ./pkg/core/playback/...` — PASS (`musicxml`: 11.347s, `playback`: 1.158s)
- `go test -race -count=1 ./...` — PASS for `cmd/jiwa-cli` (15.241s), `cmd/jiwa-wasm` (3.648s), `pkg/core` (1.197s), `pkg/core/dsl` (1.018s), `pkg/core/lint` (1.021s), `pkg/core/measure` (1.014s), `pkg/core/note` (1.020s), `pkg/core/score` (1.351s), `pkg/core/session` (1.359s); `musicxml` and `playback` re-run green after fixing test fixture node IDs and Weber corpus path.
- `bizwf ontology check` — `OK ontology check passed (151 files checked)`
- Frozen-path diff check — empty
- Non-test float check (`pkg/core/musicxml/`) — zero matches
- 500-LOC check (`pkg/core/musicxml/`, `pkg/core/playback/`) — PASS

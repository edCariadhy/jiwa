# 06. Software Implementation — `musicxml-codec` (`playback-musicxml-timbre`)

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Bounded Domain:** `musicxml-codec` (Wave 1, parallel with `playback-compiler`)  
> **Status:** Complete — Ready for Tier 2 Tech Lead Review  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## 1. Summary of Implemented Changes

Implemented the pure-Go, zero-float, zero-`regexp` MusicXML 4.0 timbre metadata codec (`timbreMetadataCodec`, `importedTimbreTable`, and guarded GM `<midi-program>` mapper), timbre-aware `partInstrumentExporter` (preserving untimbred role specs verbatim and handling `RoleMelody` without `<instrument-sound>`), strict three-tier import resolution with the mandatory DAW `prog == 1` guard, malformed/dangling metadata fallback with zero `WarnUnsupportedElement` warnings, and disjoint CLI integration tests strictly within the declared `musicxml-codec` blast radius.

> **Shared-Worktree Merge Note:** Because Wave 1 sibling domains (`playback-compiler` and `musicxml-codec`) executed concurrently in the shared `/home/edcariadhy/projects/jiwa` checkout, all `musicxml-codec` code and test files listed below were swept into commit `3e42823` and merged to `main` via [PR #66](https://github.com/edCariadhy/jiwa/pull/66) (`87a77a0`). All `musicxml-codec` files stay strictly inside the domain's exclusive write scope with zero edits to `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go`, `pkg/core/score/**`, `docs/ontology.cue`, or frozen oracle paths.

### New Files
- `pkg/core/musicxml/timbre.go` (221 LOC): `timbreMetadataCodec` (`hasTimbreMetadata`, `writeIdentification`, `parseIdentification`), `writeMiscField`, `encodeCompactJSON` (`json.NewEncoder` with `SetEscapeHTML(false)` + `xml.EscapeText`), `importedTimbreTable` (`ingestCustomPresets`, `ingestPartTimbre`, `CustomTimbres`, `ResolvePart`), and `mapMIDIProgramToTimbre` (full frozen GM table + mandatory `prog == 1` DAW placeholder guard).
- `pkg/core/musicxml/timbre_test.go` (739 LOC): Unit, export, round-trip, external GM, DAW guard, and malformed/dangling fallback tests covering `FIX-AC4-01..03`, `FIX-AC5-01..04`, `FIX-AC6-01..03`, `FIX-AC7-01..04`, and `FIX-AC8-01..05`.
- `cmd/jiwa-cli/timbre_musicxml_test.go` (235 LOC): Disjoint `TestCLITimbreSubcommandsMusicXML` exercising `export-xml` -> `import-xml` round-trip on `demoAbideWithMe.json` (with custom preset, sparse integer overrides, and explicit `0`) and external `<midi-program>` import (`74`, `5`, `46`, `54`, and DAW `prog == 1` guard) without modifying `cmd/jiwa-cli/main_test.go`.

### Modified Files (all `<= 500` LOC)
- `pkg/core/musicxml/import_types.go` (346 LOC): Added `Miscellaneous *xmlMiscellaneous` to `xmlIdentification`, plus `xmlMiscellaneous` and `xmlMiscellaneousField` wire structs for zero-warning structural decoding.
- `pkg/core/musicxml/ensemble.go` (483 LOC): Updated `partInstrumentExporter.writePartInstruments` to accept `(buf, pid, p, customTimbres)` with untimbred fast path, timbre-resolved `<midi-program>`, and `RoleMelody` handling (omitting `<instrument-sound>`) via `writeInstrumentElements`.
- `pkg/core/musicxml/export.go` (416 LOC): Replaced composer-only `<identification>` emission with `timbreMetadataCodec{}.writeIdentification(&buf, s)` and passed `p, s.CustomTimbres` to `partExp.writePartInstruments`.
- `pkg/core/musicxml/import.go` (294 LOC): Wired `timbreTable := timbreMetadataCodec{}.parseIdentification(doc.Identification)`, `s.CustomTimbres = timbreTable.CustomTimbres()`, and `part.Timbre = timbreTable.ResolvePart(xp.ID, partInfo[xp.ID])` before appending each part (leaving `parseXMLPart` signature and `partRoleClassifier` unchanged).

---

## 2. Task Completion Checklist (`05b-tasks.md`)

- [x] **`MX-01`** — Structural `<miscellaneous>` XML types, `timbreMetadataCodec`, `importedTimbreTable` & guarded GM `<midi-program>` mapper
- [x] **`MX-02`** — Timbre-aware `partInstrumentExporter` & unified `<identification>` export wiring
- [x] **`MX-03`** — Three-tier import wiring & end-to-end MusicXML timbre round-trip / fallback suite (`FIX-AC4..AC8`)
- [x] **`MX-04`** — Disjoint CLI MusicXML timbre & 16-score corpus integration tests (`cmd/jiwa-cli/timbre_musicxml_test.go`)
- [x] **`MX-05`** — Full core race suite, zero-float/zero-`regexp` purity scan, WASM compile, ontology check, LOC ceilings, protected paths & frozen timbre oracle (`6/12`, `BIZWF_ORACLE_METRIC=50.0`)

---

## 3. Verification Evidence

| Gate | Command | Result |
| :--- | :--- | :--- |
| Go core race suite (`musicxml`) | `go test -race -count=1 ./pkg/core/musicxml/...` | PASS (15.716s; all `FIX-AC4..AC8` + existing codec/corpus tests green) |
| Go core race suite (other pkgs) | `go test -race -count=1 ./...` | PASS (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `core`, `dsl`, `lint`, `measure`, `note`, `playback`, `score`, `session` green) |
| CLI & 16-score corpus tests | `go test -race -count=1 -v -run 'TestCorpusMXLRoundTripCLI\|TestCLITimbreSubcommands' ./cmd/jiwa-cli/...` | PASS (13.990s; `TestCLITimbreSubcommands`, `TestCLITimbreSubcommandsMusicXML`, and 16/16 corpus scores green) |
| Zero-float & zero-`regexp` scan | `! grep -rnE 'float32\|float64' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/ && ! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/` | PASS (`ZERO_FLOAT_AND_REGEXP_OK`) |
| WASM compile | `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` | PASS |
| Ontology check | `bizwf ontology check` | PASS (`173 files checked`) |
| File LOC ratchet (`<= 500`) | `wc -l` on non-test `pkg/core/musicxml/*.go` | PASS (max modified `ensemble.go` at `483` LOC; `timbre.go` `221` LOC) |
| Frozen timbre oracle | `./scripts/goal-timbre-oracle.sh` | PASS (`6/12`, `BIZWF_ORACLE_METRIC=50.0`; all 6 Go/backend checks green including `check:musicxml-timbre-roundtrip`; only Epic 3 Web/WASM checks fail as expected) |

### Design Note on `FIX-AC6-02` Untimbred `RoleTenor` Round-Trip
Per `05a-trd-ii.md` §1.1, untimbred `RoleTenor` (`p.Timbre == nil`) omits `jiwa:timbre:part:P3` and exports `<midi-program>53</midi-program>`. On re-import, Tier 2 maps `prog == 53` to `choir-aah`, matching `score.DefaultTimbrePresetForRole(score.RoleTenor)`. `TestTimbreRoundTripEndToEnd/FIX-AC6-02` explicitly verifies both that `jiwa:timbre:part:P3` is omitted on export and that re-import yields `choir-aah` while preserving `P1` (`flute`), `P2` (`choir-ooh`), and `P4` (`pizzicato-strings`) exactly.

### Non-Blocking Craft Note
- Running parallel Wave 1 SWE agents in the same checkout caused `playback-compiler`'s `bizwf handoff` to commit `musicxml-codec`'s in-flight files into PR #66; isolated git worktrees per domain would prevent cross-domain commit coupling in future Wave 1 runs.

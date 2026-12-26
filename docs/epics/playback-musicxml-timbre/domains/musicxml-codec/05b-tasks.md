# 05b. Implementation Task DAG — `musicxml-codec` (`playback-musicxml-timbre`)

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Bounded Domain:** `musicxml-codec` (Wave 1, parallel with `playback-compiler`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `cmd/jiwa-cli/timbre_musicxml_test.go`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`MX-01`** | Structural `<miscellaneous>` XML Types, `timbreMetadataCodec`, `importedTimbreTable` & Guarded GM `<midi-program>` Mapper | `[]` | `AC-5`, `AC-7`, `AC-8` (`FIX-AC5-01..04`, `FIX-AC7-01..04`, `FIX-AC8-01..05`) |
| **`MX-02`** | Timbre-Aware `partInstrumentExporter` & Unified `<identification>` Export Wiring | `["MX-01"]` | `AC-4`, `AC-5` (`FIX-AC4-01..03`, `FIX-AC5-01..04`) |
| **`MX-03`** | Three-Tier Import Wiring & End-to-End MusicXML Timbre Round-Trip / Fallback Suite | `["MX-02"]` | `AC-6`, `AC-7`, `AC-8` (`FIX-AC6-01..03`, `FIX-AC7-01..04`, `FIX-AC8-01..05`) |
| **`MX-04`** | Disjoint CLI MusicXML Timbre & 16-Score Corpus Integration Tests (`cmd/jiwa-cli/timbre_musicxml_test.go`) | `["MX-03"]` | `AC-10` (`FIX-AC10-01`, `FIX-AC10-02`) |
| **`MX-05`** | Full Core Race Suite, Zero-Float/Zero-`regexp` Purity Scan, WASM Compile, Ontology Check, LOC Ceilings, Protected Paths & Frozen Timbre Oracle Gate | `["MX-04"]` | `AC-9`, `AC-10` (`FIX-AC9-01..02`, `FIX-AC10-01..03`) |

---

## 2. Detailed Task Specifications

### `MX-01` — Structural `<miscellaneous>` XML Types, `timbreMetadataCodec`, `importedTimbreTable` & Guarded GM `<midi-program>` Mapper
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/musicxml/import_types.go` *(extend `xmlIdentification` with `Miscellaneous *xmlMiscellaneous`, add `xmlMiscellaneous` and `xmlMiscellaneousField`)*
  - `pkg/core/musicxml/timbre.go` *(new)*
  - `pkg/core/musicxml/timbre_test.go` *(new — unit tests for codec writer, two-pass parser, GM program mapper, DAW `prog=1` guard, and malformed/dangling fallback)*
- **Implementation Requirements:**
  - Extend `xmlIdentification` in `pkg/core/musicxml/import_types.go` with `Miscellaneous *xmlMiscellaneous` (`xml:"miscellaneous"`) plus `xmlMiscellaneous` (`Fields []xmlMiscellaneousField`) and `xmlMiscellaneousField` (`Name string` attr, `Text string` chardata) so `<miscellaneous>` decodes structurally with zero `WarnUnsupportedElement` warnings.
  - Author `pkg/core/musicxml/timbre.go` using strictly Go stdlib (`bytes`, `encoding/json`, `encoding/xml`, `fmt`, `strings`) + `github.com/jiwa/jiwa/pkg/core/score` — **zero** `regexp` imports and **zero** literal `float32`/`float64` tokens anywhere (including comments or string literals):
    - Define `timbreFieldCustom = "jiwa:timbre:custom"` and `timbreFieldPartPrefix = "jiwa:timbre:part:"`.
    - Implement `timbreMetadataCodec` with `hasTimbreMetadata(s *score.Score) bool`, `writeIdentification(buf *bytes.Buffer, s *score.Score) error`, and `parseIdentification(ident *xmlIdentification) importedTimbreTable`:
      - `writeIdentification` omits `<identification>` when composer is empty and `!hasTimbreMetadata(s)`, preserves compact single-line `<identification><creator type="composer">...</creator></identification>\n` when only composer is present, and otherwise writes a single `<identification>` with `<creator type="composer">` (if non-empty) strictly before `<miscellaneous>` containing `jiwa:timbre:custom` (normalized `s.CustomTimbres`, only when non-empty) followed by `jiwa:timbre:part:P1..Pn` (normalized `p.Timbre`, only when non-nil).
      - Marshal JSON via `encodeCompactJSON` (`json.NewEncoder` with `SetEscapeHTML(false)`, trimming trailing `\n`) and escape text via `xml.EscapeText` so `&`, `<`, `>` produce `&amp;`, `&lt;`, `&gt;` (`FIX-AC5-01`).
      - `parseIdentification` performs two passes over `ident.Miscellaneous.Fields`: Pass 1 decodes, normalizes, validates, and deduplicates (`first valid wins`) `jiwa:timbre:custom` into `customTimbres` + `validCustomIDs`; Pass 2 decodes, normalizes, and validates `jiwa:timbre:part:<xmlPartID>` against `validCustomIDs`, silently discarding malformed JSON, out-of-range integers, unknown presets, or dangling `custom:<missing>` references.
    - Implement `importedTimbreTable` with `CustomTimbres() []score.CustomTimbrePreset` (returns `nil` when empty; cloned slice otherwise) and `ResolvePart(xmlPartID string, meta xmlScorePart) *score.PartTimbre` enforcing strict 3-tier precedence (Tier 1 `partTimbres[xmlPartID].Clone()` -> Tier 2 first positive `mi.MidiProgram` via `mapMIDIProgramToTimbre` -> Tier 3 `nil`).
    - Implement `mapMIDIProgramToTimbre(prog int) (score.TimbrePresetID, bool)` covering the exact frozen GM table (`1` -> ignored DAW guard; `2..4 -> grand-piano`; `5..6 -> electric-piano`; `17..21 -> pipe-organ`; `41..44`, `49..52 -> bowed-strings`; `46 -> pizzicato-strings`; `53`, `55 -> choir-aah`; `54 -> choir-ooh`; `61 -> french-horn`; `69..70 -> oboe`; `72 -> clarinet`; `73..76 -> flute`; all others -> no match).
  - Author initial unit tests in `pkg/core/musicxml/timbre_test.go` covering `mapMIDIProgramToTimbre` (full table + `prog=1` guard + `0`/unmapped), `writeIdentification` (all 4 combinations + XML escaping + determinism), and `parseIdentification` / `ResolvePart` (malformed JSON, duplicate custom ID first-wins, out-of-range shaping, dangling custom ref, Tier-1 over Tier-2 precedence, out-of-order fields).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(MIDIProgram|Identification|TimbreMeta)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All unit tests in `timbre_test.go` pass with `-race`, `timbre.go` and `import_types.go` are each `<= 500` LOC, and zero float tokens or `regexp` imports exist in `pkg/core/musicxml/`.

---

### `MX-02` — Timbre-Aware `partInstrumentExporter` & Unified `<identification>` Export Wiring
- **`deps`:** `["MX-01"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/ensemble.go` *(update `partInstrumentExporter.writePartInstruments` + add `writeInstrumentElements` helper; keep `<= 500` LOC)*
  - `pkg/core/musicxml/export.go` *(call `timbreMetadataCodec{}.writeIdentification(&buf, s)` and pass `p, s.CustomTimbres` to `partExp.writePartInstruments`)*
  - `pkg/core/musicxml/timbre_test.go` *(add `FIX-AC4-01..03` and `FIX-AC5-01..04` tests via `MusicXMLCodec.Export`)*
- **Implementation Requirements:**
  - Update `partInstrumentExporter.writePartInstruments(buf *bytes.Buffer, pid string, p score.Part, customTimbres []score.CustomTimbrePreset)` in `pkg/core/musicxml/ensemble.go`:
    - When `p.Timbre == nil`: preserve `exportInstrumentSpecs[p.Role]` verbatim (omitting `RoleMelody`, keeping Violin `41`, Viola `42`, Cello `43`; `FIX-AC4-03`).
    - When `p.Timbre != nil`: resolve `resolved, err := score.ResolvePartTimbre(p, customTimbres)`. For the 11 non-melody roles in `exportInstrumentSpecs`, keep `spec.name` and `spec.sound` while emitting `resolved.MIDIProgram` (`FIX-AC4-01`). For `score.RoleMelody`, emit `<score-instrument id="<pid>-I1"><instrument-name>Melody</instrument-name></score-instrument>` (no `<instrument-sound>`) plus `<midi-instrument>` with `resolved.MIDIProgram` (`FIX-AC4-02`).
    - Factor shared XML tags into private `writeInstrumentElements(buf, instID, name, sound string, program int)` so `writePartInstruments` stays flat (`<= 30` LOC, nesting `<= 2`) and `ensemble.go` stays `<= 500` LOC.
  - Update `exportMusicXML` in `pkg/core/musicxml/export.go`:
    - Replace the `if s.Metadata.Composer != ""` block with `if err := (timbreMetadataCodec{}).writeIdentification(&buf, s); err != nil { return nil, err }`.
    - Update `partExp.writePartInstruments(&buf, pid, p, s.CustomTimbres)` inside the `<part-list>` loop.
  - Expand `pkg/core/musicxml/timbre_test.go` covering:
    - `FIX-AC4-01`: 4-part explicit timbre export (`flute -> 74`, `choir-ooh -> 54`, `electric-piano -> 5`, `pizzicato-strings -> 46`) retaining `<instrument-sound>` for all 4 roles.
    - `FIX-AC4-02`: `score.RoleMelody` with explicit `flute` emits `<instrument-name>Melody</instrument-name>`, zero `<instrument-sound>`, and `<midi-program>74</midi-program>`.
    - `FIX-AC4-03`: untimbred 12-role export preserves 11/11 tag counts and Violin `41`/Viola `42`/Cello `43`.
    - `FIX-AC5-01..04`: single `<identification>` with composer before `<miscellaneous>`, XML-escaped `"Warm & Reed <1>"`, deterministic field order (`custom`, `P1`, `P3`, omitting nil `P2`), omitted `<identification>` on empty metadata, timbre-only `<identification>` without `<creator>`, and byte-identical repeated export.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(ExportInstrumentMetadata|TransposeAndConcertKey|TimbreExport|Identification)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All `FIX-AC4-01..03`, `FIX-AC5-01..04`, and existing `ensemble_test.go` tests pass with `-race`, and `ensemble.go` and `export.go` remain `<= 500` LOC.

---

### `MX-03` — Three-Tier Import Wiring & End-to-End MusicXML Timbre Round-Trip / Fallback Suite
- **`deps`:** `["MX-02"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/import.go` *(wire `timbreMetadataCodec{}.parseIdentification`, `s.CustomTimbres`, and `part.Timbre = timbreTable.ResolvePart(...)`)*
  - `pkg/core/musicxml/timbre_test.go` *(add end-to-end `FIX-AC6-01..03`, `FIX-AC7-01..04`, `FIX-AC8-01..05` tests through `MusicXMLCodec.{Export,Import}`)*
- **Implementation Requirements:**
  - Update `importMusicXML` in `pkg/core/musicxml/import.go`:
    - Before the `for i, xp := range doc.Parts` loop, call `timbreTable := timbreMetadataCodec{}.parseIdentification(doc.Identification)` and assign `s.CustomTimbres = timbreTable.CustomTimbres()`.
    - Inside the part loop, after `parseXMLPart` succeeds and before `s.Parts = append(s.Parts, part)`, assign `part.Timbre = timbreTable.ResolvePart(xp.ID, partInfo[xp.ID])`.
    - Leave `parseXMLPart` signature and `partRoleClassifier` completely untouched.
  - Expand `pkg/core/musicxml/timbre_test.go` covering end-to-end `MusicXMLCodec.{Export,Import}`:
    - `FIX-AC6-01`: Full round-trip with `custom:velvet-choir` + sparse shape + explicit `0`, `felt-piano`, `choir-eeh` + `vowelMorphPct: 12`, `choir-hum`; verify `Score.Validate()` passes, zero `WarnUnsupportedElement`, exact `CustomTimbres`, exact sparse `*int` overrides (unset fields remain `nil`), and preserved roles.
    - `FIX-AC6-02`: `Abide With Me`-style 4-part fixture (`P1 flute`, `P2 choir-ooh`, `P3 nil`, `P4 pizzicato-strings`) verifying `<midi-program>` `74`/`54`/`46` and lossless re-import with zero warnings.
    - `FIX-AC6-03`: Confirm re-imported `parts[0..3]` preserve timbres even when re-imported internal `PartID`s differ from pre-export internal IDs (`"part-internal-aaa"` etc.).
    - `FIX-AC7-01..04`: External MusicXML without `jiwa:timbre:*` covering every mapped GM program (`2..4`, `5..6`, `17..21`, `41..44`, `46`, `49..52`, `53`, `54`, `55`, `61`, `69..70`, `72`, `73..76`), DAW `prog=1` guard on single-staff Soprano (`Timbre == nil`, `Role == soprano`) and two-staff Piano (`Timbre == nil`, `Role == piano`, resolves to `grand-piano`), `prog=0`/`25`/`128` -> `nil`, and Tier-1 `felt-piano` winning over Tier-2 `<midi-program>74</midi-program>`.
    - `FIX-AC8-01..05`: Malformed `jiwa:timbre:custom` JSON, duplicate custom IDs (first valid wins), malformed `jiwa:timbre:part:P1` JSON, out-of-range shaping (`brightnessPct: 150`, `attackMs: 0`), unknown preset (`kazoo-supreme`), and dangling `custom:missing` -> all succeed `Import` + `Score.Validate()` with zero `WarnUnsupportedElement` and exact expected Tier-2/`nil` fallback.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/musicxml/...
  ```
- **`done_when`:** Every test in `pkg/core/musicxml/...` (including all `FIX-AC4..AC8` fixtures and all pre-existing codec/ensemble/barline/expression/grace/mxl/reconcile tests) passes with `-race`, and `import.go` remains `<= 500` LOC.

---

### `MX-04` — Disjoint CLI MusicXML Timbre & 16-Score Corpus Integration Tests (`cmd/jiwa-cli/timbre_musicxml_test.go`)
- **`deps`:** `["MX-03"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/timbre_musicxml_test.go` *(new — zero edits to `cmd/jiwa-cli/main.go` or `cmd/jiwa-cli/main_test.go`)*
- **Implementation Requirements:**
  - Author `TestCLITimbreSubcommandsMusicXML` in `cmd/jiwa-cli/timbre_musicxml_test.go` (name intentionally prefixed with `TestCLITimbreSubcommands` so QA's `-run 'TestCorpusMXLRoundTripCLI|TestCLITimbreSubcommands'` executes it cleanly alongside `main_test.go` without symbol collision):
    1. **Subtest (b) `export-xml` -> `import-xml` round-trip (`FIX-AC10-02`):** Load `web/src/editor/adapters/demoAbideWithMe.json`, apply `SaveCustomTimbre` + `SetPartTimbre` (`P1: flute` with brightness `85`/attack `25`/release `180`/vibrato `15`/`52`/warmth `30`, `P2: choir-ooh` with `vowelMorphPct: 85`, `P3: custom:<id>` with explicit `0` override, `P4: pizzicato-strings` with `releaseMs: 120`) via `run([]string{"replay", "-"}, ...)`, run `export-xml -`, assert `<midi-program>74</midi-program>`, `<midi-program>54</midi-program>`, `<midi-program>46</midi-program>` and single `<identification>`, run `import-xml -`, assert zero `WarnUnsupportedElement`, exact `CustomTimbres`, exact per-part `presetId` and sparse integer `shape` (including explicit `0`), and `validate -` exit `0`.
    2. **Subtest (c) external `<midi-program>` import (`FIX-AC10-02`):** Pipe external MusicXML without `jiwa:timbre:*` containing programs `74`, `5`, `46`, `54`, and `1` (single-staff Soprano) into `import-xml -`, asserting `flute`, `electric-piano`, `pizzicato-strings`, `choir-ooh`, and `nil` (DAW guard) respectively, plus `validate -` exit `0`.
  - Verify `TestCorpusMXLRoundTripCLI` (all 16 corpus scores in `cmd/jiwa-cli/mxl_corpus_test.go`) passes with zero regression and zero false `grand-piano` assignment from DAW `<midi-program>1</midi-program>` (`FIX-AC10-01`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestCorpusMXLRoundTripCLI|TestCLITimbreSubcommands' ./cmd/jiwa-cli/...
  ```
- **`done_when`:** `TestCLITimbreSubcommandsMusicXML`, `TestCLITimbreSubcommands`, and all 16 subtests of `TestCorpusMXLRoundTripCLI` pass with `-race`, and `cmd/jiwa-cli/main.go` and `cmd/jiwa-cli/main_test.go` remain untouched.

---

### `MX-05` — Full Core Race Suite, Zero-Float/Zero-`regexp` Purity Scan, WASM Compile, Ontology Check, LOC Ceilings, Protected Paths & Frozen Timbre Oracle Gate
- **`deps`:** `["MX-04"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-4`–`AC-10`, `FIX-AC9-01..02`, `FIX-AC10-01..03`).
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./...` (including `TestStaticCorePurity` and all CLI/corpus tests).
  - Verify zero literal `float32`/`float64` tokens and zero `"regexp"` imports across all non-test `pkg/core/musicxml/*.go` files (`FIX-AC9-01`).
  - Verify `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` compiles cleanly without modifying `web/public/jiwa-core.wasm`.
  - Run `bizwf ontology check` (`status: ok`, `0` diagnostics).
  - Confirm every non-test Go file in `pkg/core/musicxml/` is strictly `<= 500` LOC (`coding-ontology/v1`).
  - Confirm `git diff --name-only` touches zero frozen, protected, or sibling-domain paths (`FIX-AC9-02`).
  - Run `./scripts/goal-timbre-oracle.sh` and confirm `check:musicxml-timbre-roundtrip` plus all four prior checks (`check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, `check:corpus-zero-regression`) PASS (`>= 5/12` / `BIZWF_ORACLE_METRIC >= 41.67` on isolated Wave 1 branch; `>= 6/12` / `>= 50.00` once sibling `playback-compiler` also merges).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && ! grep -rnE 'float32|float64' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/ && ! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/ && GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm && bizwf ontology check && awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' $(ls pkg/core/musicxml/*.go | grep -v '_test.go$') && test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/note pkg/core/score pkg/core/playback pkg/core/session pkg/core/lint pkg/core/dsl pkg/core/purity_test.go cmd/jiwa-cli/main.go cmd/jiwa-cli/main_test.go cmd/jiwa-wasm web testdata/corpus scripts/goal-timbre-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && (./scripts/goal-timbre-oracle.sh || true) | tee /tmp/timbre-oracle.out && grep -q 'BIZWF_ORACLE_METRIC=' /tmp/timbre-oracle.out && ! grep -qE '^\[FAIL\] check:(ast-timbre-schema|ast-custom-presets|preset-catalog-coverage|musicxml-timbre-roundtrip|corpus-zero-regression)\b' /tmp/timbre-oracle.out && awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 41.67)}' /tmp/timbre-oracle.out
  ```
- **`done_when`:** All Go race tests, purity/float/`regexp` scans, WASM compile, `bizwf ontology check`, `<= 500` LOC check, protected-path check, and `./scripts/goal-timbre-oracle.sh` (`check:musicxml-timbre-roundtrip` + all 4 prior checks PASS, `BIZWF_ORACLE_METRIC >= 41.67` on isolated Wave 1 branch) pass with exit code `0`.

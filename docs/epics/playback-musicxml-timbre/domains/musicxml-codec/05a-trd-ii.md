# 05a. TRD II — Domain & Essential Complexity Design (`musicxml-codec`)

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Bounded Domain:** `musicxml-codec` (Wave 1, parallel with `playback-compiler`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:customizable-playback-timbre`), `02b-epic-prd.md` (`approved_by: goal-charter:customizable-playback-timbre`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:customizable-playback-timbre`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`musicxml-codec`)  
> **State Diagram:** `state_diagram_needed: false` *(pure, stateless MusicXML export/import codec transforms `(Score) -> XMLBytes | DomainError` and `(XMLBytes) -> (Score, []Warning) | DomainError` with zero multi-stage lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `musicxml` [`pkg/core/musicxml`, `allowed_imports: ["measure", "note", "score"]`, `pure: true`], enforcing `INV-MUSICXML-PURE` and `INV-RATIONAL-BEATS-MUSICXML`)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `cmd/jiwa-cli/timbre_musicxml_test.go`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `pkg/core/musicxml` exports MIDI programs strictly from `Part.Role` and omits all `jiwa:timbre:*` metadata, silently losing custom presets and integer shaping overrides on export while ignoring external `<midi-program>` hints on import. This design adds a pure-Go, zero-float `timbreMetadataCodec` and `importedTimbreTable`, upgrades `partInstrumentExporter` to emit timbre-aware `<midi-program>` values while keeping untimbred roles byte-compatible, and wires strict three-tier import resolution with a mandatory DAW program-1 guard. All 16 corpus scores, role classifiers, and existing `ensemble_test.go` contracts remain green with zero `WarnUnsupportedElement` warnings and zero write overlap with sibling Wave 1 domain `playback-compiler`.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Codec Scope** | `pkg/core/musicxml/**` (stdlib-only, zero floats, zero `regexp`) + `cmd/jiwa-cli/timbre_musicxml_test.go` |
| **Export Metadata** | Single unified `<identification>` (`<creator type="composer">` before `<miscellaneous>`) carrying `jiwa:timbre:custom` and `jiwa:timbre:part:P1..Pn` |
| **Export Instruments** | Untimbred `p.Timbre == nil` preserves `exportInstrumentSpecs[p.Role]` verbatim; explicit `p.Timbre != nil` emits `resolved.MIDIProgram` and keeps `<instrument-sound>` for non-melody roles |
| **Import Precedence** | 3-tier: `jiwa:timbre:part:<xmlPartID>` -> guarded `<midi-program>` (skipping `prog == 1`) -> `nil` (role default) |
| **Boundary Safety** | Parse-don't-validate `jiwa:timbre:custom` before parts; malformed/dangling metadata silently falls back without failing `Score.Validate()` |
| **State Diagram** | `state_diagram_needed: false` (pure stateless transformations) |

---

## 1. First-Principles Domain Invariants

Before referencing any CLI binary, WASM bridge, or Web UI, `musicxml-codec` is governed by **eight irreducible domain truths** across two pure stateless transformations:

```text
Export: Score_valid -> (XMLBytes_4.0) | DomainError
Import: XMLBytes    -> (Score_valid, SortedWarnings) | DomainError

Round-Trip Law (jiwa-exported scores):
  Import(Export(S)).Score.CustomTimbres == S.CustomTimbres
  Import(Export(S)).Score.Parts[i].Timbre == S.Parts[i].Timbre.Normalize()
  Import(Export(S)).Warnings contains ZERO WarnUnsupportedElement for timbre tags
```

### 1.1 Irreducible Domain Truths

1. **Single-Source Timbre Semantics (`pkg/core/score` Law):**
   - `pkg/core/musicxml` never duplicates the 14-preset catalog, 12-role defaults, custom slug grammar, or shaping bounds.
   - Export derives `<midi-program>` exclusively through `score.ResolvePartTimbre(p, s.CustomTimbres)`; import validates decoded `CustomTimbrePreset` and `PartTimbre` values exclusively through `score`'s own `Normalize()` and `Validate()` methods.
2. **MusicXML 4.0 Single `<identification>` & Deterministic Ordering (`AC-5`):**
   - A valid `<score-partwise>` document contains **at most one** `<identification>` element (`FIX-AC5-01`).
   - When `s.Metadata.Composer == ""`, `len(s.CustomTimbres) == 0`, and every part has `p.Timbre == nil`, `<identification>` is omitted completely (`FIX-AC5-02`).
   - When `<identification>` is emitted, `<creator type="composer">` (if non-empty) strictly precedes `<miscellaneous>` per MusicXML 4.0 XSD order (`FIX-AC5-01`, `FIX-AC5-03`).
   - Inside `<miscellaneous>`, fields emit in strictly deterministic order:
     1. `jiwa:timbre:custom` (compact JSON of normalized `s.CustomTimbres`, emitted only when `len(s.CustomTimbres) > 0`).
     2. `jiwa:timbre:part:P1` .. `jiwa:timbre:part:Pn` in `s.Parts` index order (compact JSON of `p.Timbre.Normalize()`, emitted only when `p.Timbre != nil`).
   - All field payloads are encoded with `json.NewEncoder` (`SetEscapeHTML(false)`) and escaped via `xml.EscapeText`, ensuring special characters (`&`, `<`, `>`) emit XML-valid entities (`&amp;`, `&lt;`, `&gt;`), explicit `0` `*int` overrides remain serialized, and repeated exports are byte-identical (`FIX-AC5-01`, `FIX-AC5-04`).
3. **XML `score-part id` Binding Resilience (`AC-5`, `AC-6`):**
   - Per-part metadata keys use exported XML part IDs (`P1`, `P2`, ...) rather than internal `Part.PartID` values (`p_1`, `p_2`, ...), because `importMusicXML` mints fresh `PartID`s on every import (`FIX-AC6-03`).
   - On import, `jiwa:timbre:part:<xp.ID>` matches the `<part id="...">` attribute regardless of minted internal `PartID`s.
4. **Backward-Compatible `<score-instrument>` / `<midi-instrument>` Export (`AC-4`):**
   - **Untimbred fast path (`p.Timbre == nil`):** Preserves `exportInstrumentSpecs[p.Role]` verbatim — omitting `<score-instrument>` and `<midi-instrument>` for `score.RoleMelody` (maintaining 11/11 tag counts in `TestExportInstrumentMetadataRoundTripAllRoles`) and preserving Violin `41`, Viola `42`, and Cello `43` (`FIX-AC4-03`).
   - **Explicit timbre on 11 non-melody roles (`p.Timbre != nil`):** Retains `spec.name` and `spec.sound` inside `<score-instrument id="<pid>-I1">` (so `PartRole` round-trips cleanly via Tier-2 `<instrument-sound>`), while emitting `<midi-program><resolved.MIDIProgram></midi-program>` inside `<midi-instrument id="<pid>-I1">` (`FIX-AC4-01`).
   - **Explicit timbre on `score.RoleMelody` (`p.Timbre != nil`):** Emits `<score-instrument id="<pid>-I1"><instrument-name>Melody</instrument-name></score-instrument>` (strictly zero `<instrument-sound>` and zero competing role keywords) paired with `<midi-instrument id="<pid>-I1">` carrying `<midi-program><resolved.MIDIProgram></midi-program>` (`FIX-AC4-02`).
5. **Structural Zero-Warning Decoding (`AC-6`):**
   - `xmlIdentification` declares `Miscellaneous *xmlMiscellaneous` (`xml:"miscellaneous"`) with `Fields []xmlMiscellaneousField` (`xml:"miscellaneous-field"`, `name` attr + `chardata`).
   - Structural decoding guarantees zero `WarnUnsupportedElement` warnings on both valid and malformed `jiwa:timbre:*` metadata (`FIX-AC6-01`, `FIX-AC6-02`, `FIX-AC8-01..05`).
6. **Three-Tier Import Precedence & Mandatory DAW Program-1 Guard (`AC-6`, `AC-7`):**
   - Every imported part resolves `Part.Timbre` through a strict, deterministic three-tier waterfall without altering `partRoleClassifier`:
     - **Tier 1 (`jiwa:timbre:part:<xp.ID>`):** Exact validated `PartTimbre` (preserves `custom:<id>`, `felt-piano` vs `grand-piano`, `choir-eeh`/`choir-hum` vs `choir-aah`, and sparse `*int` overrides including explicit `0`; always beats Tier 2, `FIX-AC6-01`, `FIX-AC7-04`).
     - **Tier 2 (External `<midi-program>`):** First positive `mi.MidiProgram` in `meta.MidiInstruments` mapped via the canonical GM table (`2..4 -> grand-piano`, `5..6 -> electric-piano`, `17..21 -> pipe-organ`, `41..44|49..52 -> bowed-strings`, `46 -> pizzicato-strings`, `53|55 -> choir-aah`, `54 -> choir-ooh`, `61 -> french-horn`, `69..70 -> oboe`, `72 -> clarinet`, `73..76 -> flute`; `FIX-AC7-01`).
     - **Mandatory DAW Guard (`prog == 1`):** Program `1` MUST return no match (`"", false`) so single-staff non-piano corpus scores stamped with DAW default Acoustic Grand Piano (`bach-bwv1.6`, `corelli-op3no1-grave`, `monteverdi-madrigal-3-1`) keep `Part.Timbre == nil`, while two-staff `RolePiano` scores still resolve to `grand-piano` via Tier 3 (`FIX-AC7-02`, `FIX-AC10-01`).
     - **Tier 3 (Role default):** Unknown or `0` MIDI programs leave `Part.Timbre = nil` (`FIX-AC7-03`).
7. **Custom-First Import Ordering & Graceful Malformed/Dangling Fallback (`AC-8`):**
   - `jiwa:timbre:custom` is decoded, normalized, validated, and deduplicated (**first valid entry wins**) into `s.CustomTimbres` and a `validCustomIDs` set **before** decoding per-part `jiwa:timbre:part:<id>` entries (even if `<miscellaneous>` lists part fields before the custom field).
   - Any malformed JSON, invalid custom preset, out-of-range shaping integer, unknown preset ID, or dangling `custom:<missing>` reference is silently discarded so Tier 1 cleanly falls through to Tier 2 or `nil`. Import never fails `s.Validate()` on corrupt third-party metadata and never emits `WarnUnsupportedElement` (`FIX-AC8-01..05`).
8. **Stdlib-Only Purity, Zero Float Tokens, Zero `regexp` & Disjoint Wave 1 Boundaries (`AC-9`, `AC-10`):**
   - `pkg/core/musicxml` imports only Go 1.27 stdlib + `{measure, note, score}` (`docs/ontology.cue`: `INV-MUSICXML-PURE`, `INV-RATIONAL-BEATS-MUSICXML`).
   - Non-test `pkg/core/musicxml/*.go` files contain **zero** occurrences of literal `float32`/`float64` tokens (even in comments or string literals) and **zero** `"regexp"` imports (`FIX-AC9-01`).
   - Every non-test Go file stays `<= 500` LOC (`coding-ontology/v1`).
   - All protected paths and sibling Wave 1 paths (`pkg/core/playback/**`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-cli/main.go`) remain strictly untouched (`FIX-AC9-02`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. MusicXML serialization and deserialization are pure, stateless document codecs with zero entity lifecycles or multi-step transitions.

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core/musicxml`)

### 2.1 File Layout & LOC Budget (`coding-ontology/v1` `<= 500` LOC)

#### New Pure-Go Timbre Module & Tests

| File | Responsibility | Est. LOC |
| :--- | :--- | :---: |
| `pkg/core/musicxml/timbre.go` *(new)* | `timbreMetadataCodec`, `importedTimbreTable`, `writeIdentification`, `encodeCompactJSON`, `parseIdentification`, `ResolvePart`, `mapMIDIProgramToTimbre` | ~185 |
| `pkg/core/musicxml/timbre_test.go` *(new)* | Unit, export, round-trip, external GM, DAW guard, and malformed/dangling fallback tests (`FIX-AC4-01..03`, `FIX-AC5-01..04`, `FIX-AC6-01..03`, `FIX-AC7-01..04`, `FIX-AC8-01..05`) | ~390 |
| `cmd/jiwa-cli/timbre_musicxml_test.go` *(new)* | Disjoint CLI integration tests (`TestCLITimbreSubcommandsMusicXML`) exercising `export-xml` and `import-xml` (`FIX-AC10-02`) without touching `main_test.go` | ~220 |

#### Surgical Extensions to Existing Files (`pkg/core/musicxml`)

| File | Current -> Est. LOC | Exact Responsibility Delta |
| :--- | :---: | :--- |
| `pkg/core/musicxml/import_types.go` | 336 -> ~347 | Add `Miscellaneous *xmlMiscellaneous` to `xmlIdentification`, plus `xmlMiscellaneous` and `xmlMiscellaneousField` wire structs |
| `pkg/core/musicxml/export.go` | 418 -> ~420 | Replace composer-only `<identification>` block with `timbreMetadataCodec{}.writeIdentification(&buf, s)`; pass `p, s.CustomTimbres` to `partExp.writePartInstruments` |
| `pkg/core/musicxml/ensemble.go` | 459 -> ~478 | Update `partInstrumentExporter.writePartInstruments` to `(buf, pid, p, customTimbres)` with untimbred fast path, timbre-aware `<midi-program>`, and `RoleMelody` handling via `writeInstrumentElements` helper |
| `pkg/core/musicxml/import.go` | 290 -> ~294 | Call `timbreTable := timbreMetadataCodec{}.parseIdentification(doc.Identification)`, set `s.CustomTimbres = timbreTable.CustomTimbres()` before part loop, and set `part.Timbre = timbreTable.ResolvePart(xp.ID, partInfo[xp.ID])` before appending each part |

Every production file remains strictly `<= 500` LOC (highest modified file `ensemble.go` ~478 LOC; `import_measure.go` untouched at 473 LOC). Every new or modified function stays `<= 50` LOC with flat early returns (`nesting <= 3`, `params <= 4`). Note that attaching `part.Timbre` in `importMusicXML` keeps `parseXMLPart`'s existing signature unchanged (zero parameter bloat).

### 2.2 Detailed Core Algorithms & Edge Cases

#### A. Unified `<identification>` Writer & Compact JSON Escaping (`timbre.go`, `export.go`)
- Constants:
  - `timbreFieldCustom = "jiwa:timbre:custom"`
  - `timbreFieldPartPrefix = "jiwa:timbre:part:"`
- **`timbreMetadataCodec.hasTimbreMetadata(s *score.Score) bool`:**
  - Returns `true` if `len(s.CustomTimbres) > 0` or any `p.Timbre != nil` in `s.Parts`; otherwise `false`.
- **`timbreMetadataCodec.writeIdentification(buf *bytes.Buffer, s *score.Score) error`:**
  1. `hasComposer := s.Metadata.Composer != ""`
  2. `hasTimbre := c.hasTimbreMetadata(s)`
  3. If `!hasComposer && !hasTimbre`: return `nil` (zero `<identification>` emitted; `FIX-AC5-02`).
  4. If `hasComposer && !hasTimbre`: emit exact existing single-line `  <identification><creator type="composer">...</creator></identification>\n` preserving byte-identical output for untimbred scores.
  5. Otherwise (`hasTimbre == true`):
     - Emit `  <identification>\n`.
     - If `hasComposer`: emit `    <creator type="composer">` + `xml.EscapeText(s.Metadata.Composer)` + `</creator>\n` (strictly before `<miscellaneous>`).
     - Emit `    <miscellaneous>\n`.
     - If `len(s.CustomTimbres) > 0`: build normalized copy of `s.CustomTimbres` (`cp.Normalize()`), marshal via `encodeCompactJSON`, and emit `      <miscellaneous-field name="jiwa:timbre:custom">` + `xml.EscapeText(raw)` + `</miscellaneous-field>\n`.
     - For `i, p := range s.Parts`: if `p.Timbre == nil`, `continue`; marshal `p.Timbre.Normalize()` via `encodeCompactJSON`, and emit `      <miscellaneous-field name="jiwa:timbre:part:P%d">` + `xml.EscapeText(raw)` + `</miscellaneous-field>\n`.
     - Emit `    </miscellaneous>\n  </identification>\n`.
- **`encodeCompactJSON(v any) ([]byte, error)`:**
  - Allocates a local `bytes.Buffer`, creates `enc := json.NewEncoder(&buf)`, calls `enc.SetEscapeHTML(false)` (preserving literal `&`, `<`, `>` for clean XML entity escaping via `xml.EscapeText`, satisfying `FIX-AC5-01`), calls `enc.Encode(v)`, and trims the single trailing `'\n'`.
  - Uses zero floating-point types because `score.CustomTimbrePreset` and `score.PartTimbre` contain only `string`, `TimbrePresetID`, and `*int` fields.

#### B. Timbre-Aware `partInstrumentExporter` (`ensemble.go`)
- Signature: `func (e partInstrumentExporter) writePartInstruments(buf *bytes.Buffer, pid string, p score.Part, customTimbres []score.CustomTimbrePreset)`
- Flat guard-clause logic:
  1. **Untimbred fast path (`p.Timbre == nil`):**
     - `spec, ok := exportInstrumentSpecs[p.Role]`; if `!ok`, return immediately (`RoleMelody` emits nothing; Violin `41`, Viola `42`, Cello `43` preserved verbatim; `FIX-AC4-03`).
     - Call `e.writeInstrumentElements(buf, pid+"-I1", spec.name, spec.sound, spec.program)` and return.
  2. **Explicit timbre path (`p.Timbre != nil`):**
     - `resolved, err := score.ResolvePartTimbre(p, customTimbres)`. If `err != nil`, fall back defensively to `exportInstrumentSpecs[p.Role]` (unreachable after `s.Validate()` in `exportMusicXML`, but panic-free if invoked directly).
     - If `spec, ok := exportInstrumentSpecs[p.Role]; ok`: call `e.writeInstrumentElements(buf, pid+"-I1", spec.name, spec.sound, resolved.MIDIProgram)` (retains `spec.sound` so `PartRole` round-trips cleanly; `FIX-AC4-01`).
     - Else (`score.RoleMelody`): call `e.writeInstrumentElements(buf, pid+"-I1", "Melody", "", resolved.MIDIProgram)` (empty `sound` omits `<instrument-sound>` completely; `FIX-AC4-02`).
- **`writeInstrumentElements(buf *bytes.Buffer, instID, name, sound string, program int)`:**
  - Writes `<score-instrument id="<instID>">`, `<instrument-name><name></instrument-name>`, optional `<instrument-sound><sound></instrument-sound>` (only when `sound != ""`), `</score-instrument>`, followed by `<midi-instrument id="<instID>">`, `<midi-channel>1</midi-channel>`, `<midi-program><program></midi-program>`, `</midi-instrument>`.

#### C. Boundary Parsing & Three-Tier Resolution (`timbre.go`, `import_types.go`, `import.go`)
- **`timbreMetadataCodec.parseIdentification(ident *xmlIdentification) importedTimbreTable`:**
  1. Return empty `importedTimbreTable{}` if `ident == nil || ident.Miscellaneous == nil`.
  2. **Pass 1 (`jiwa:timbre:custom` first — order-independent):**
     - Scan `ident.Miscellaneous.Fields` for `f.Name == timbreFieldCustom`.
     - Decode `[]score.CustomTimbrePreset` via `json.Unmarshal([]byte(strings.TrimSpace(f.Text)), &rawList)`. On unmarshal error, ignore cleanly (`FIX-AC8-01`).
     - For each `raw` in `rawList`: `norm := raw.Normalize()`; skip if `norm.Validate() != nil` or `validCustomIDs[norm.ID]` (first valid entry wins; `FIX-AC8-02`); append to `customTimbres` and mark `validCustomIDs[norm.ID] = true`.
  3. **Pass 2 (`jiwa:timbre:part:<xmlPartID>` validated against `validCustomIDs`):**
     - Scan `ident.Miscellaneous.Fields` for `xmlPartID, ok := strings.CutPrefix(f.Name, timbreFieldPartPrefix)`.
     - Skip empty `xmlPartID` or already-parsed `xmlPartID` (first valid wins).
     - Unmarshal `strings.TrimSpace(f.Text)` into `var pt score.PartTimbre`; skip on JSON error (`FIX-AC8-03`).
     - Call `norm := (&pt).Normalize()`; skip if `norm.Validate() != nil` (`FIX-AC8-04`, `FIX-AC8-05`).
     - If `cid, isCustom := norm.PresetID.CustomID(); isCustom && !validCustomIDs[cid]`, skip dangling reference (`FIX-AC8-01`, `FIX-AC8-05`).
     - Store `partTimbres[xmlPartID] = norm`.
- **`importedTimbreTable.CustomTimbres() []score.CustomTimbrePreset`:**
  - Returns `nil` when empty (preserving `omitempty` nil-empty invariant on `Score.CustomTimbres`), otherwise a cloned slice.
- **`importedTimbreTable.ResolvePart(xmlPartID string, meta xmlScorePart) *score.PartTimbre`:**
  1. **Tier 1:** If `pt, ok := t.partTimbres[xmlPartID]; ok && pt != nil`, return `pt.Clone()` (`FIX-AC6-01`, `FIX-AC7-04`).
  2. **Tier 2:** Extract first `mi.MidiProgram > 0` from `meta.MidiInstruments`. If `presetID, ok := mapMIDIProgramToTimbre(prog); ok`, return `&score.PartTimbre{PresetID: presetID}` (`FIX-AC7-01`).
  3. **Tier 3:** Return `nil` (covering `prog == 1` DAW guard, `prog == 0`, unmapped GM programs, and missing `<midi-instrument>`; `FIX-AC7-02`, `FIX-AC7-03`).
- **`mapMIDIProgramToTimbre(prog int) (score.TimbrePresetID, bool)`:**
  - Exact frozen switch table from `04a-trd-i-c4.md` Section 5.2:
    - `prog == 1` -> `"", false` (DAW placeholder guard)
    - `prog >= 2 && prog <= 4` -> `"grand-piano", true`
    - `prog == 5 || prog == 6` -> `"electric-piano", true`
    - `prog >= 17 && prog <= 21` -> `"pipe-organ", true`
    - `(prog >= 41 && prog <= 44) || (prog >= 49 && prog <= 52)` -> `"bowed-strings", true`
    - `prog == 46` -> `"pizzicato-strings", true`
    - `prog == 53 || prog == 55` -> `"choir-aah", true`
    - `prog == 54` -> `"choir-ooh", true`
    - `prog == 61` -> `"french-horn", true`
    - `prog == 69 || prog == 70` -> `"oboe", true`
    - `prog == 72` -> `"clarinet", true`
    - `prog >= 73 && prog <= 76` -> `"flute", true`
    - default -> `"", false`
- **`importMusicXML` (`import.go`) integration:**
  - Immediately before the `for i, xp := range doc.Parts` loop:
    ```go
    timbreTable := timbreMetadataCodec{}.parseIdentification(doc.Identification)
    s.CustomTimbres = timbreTable.CustomTimbres()
    ```
  - Inside the loop, right after `parseXMLPart` succeeds and before `s.Parts = append(s.Parts, part)`:
    ```go
    part.Timbre = timbreTable.ResolvePart(xp.ID, partInfo[xp.ID])
    ```
  - `s.Validate()` at the end of `importMusicXML` verifies `TimbreSpec` and `Part.Validate()` across the completed score.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`musicxml-codec` contains **zero** filesystem, stdin/stdout, CLI flag, WASM, network, or DOM logic inside `pkg/core/musicxml`:

- **Native CLI (`cmd/jiwa-cli`):** `cmd/jiwa-cli/main.go` requires **zero edits** because `export-xml` and `import-xml` already delegate directly to `musicxml.MusicXMLCodec{}.Export` and `musicxml.MusicXMLCodec{}.Import`.
- **Disjoint CLI Integration Tests (`cmd/jiwa-cli/timbre_musicxml_test.go`):** Following `04a-trd-i-c4.md` Section 3 (parallel Wave 1 isolation), CLI round-trip and external-MIDI tests live in a new file `cmd/jiwa-cli/timbre_musicxml_test.go` under `func TestCLITimbreSubcommandsMusicXML(t *testing.T)`. This avoids touching `cmd/jiwa-cli/main_test.go` (where Epic 1's `TestCLITimbreSubcommands` already exists), prevents merge conflicts with `playback-compiler`, and is automatically matched by QA's `-run 'TestCorpusMXLRoundTripCLI|TestCLITimbreSubcommands'` regex (`AC-10`).
- **WASM Bridge & Web UI (`cmd/jiwa-wasm`, `web/`):** Untouched in Epic 2; browser import/export automatically inherits lossless timbre round-trip once `jiwa-core.wasm` is rebuilt in Epic 3.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: `<= 2` Methods `<= 4`)

No new interfaces are introduced (preventing speculative wrapper abstractions for a single stdlib codec); the existing consumer-owned port in `pkg/core/musicxml/codec.go` stays unchanged:

| Package | Interface | Methods | ISP Budget |
| :--- | :--- | :--- | :---: |
| `pkg/core/musicxml` | `XMLCodec` | `Import(raw []byte) (ImportResult, error)`, `Export(s *score.Score) ([]byte, error)` | `2 / 4` |

### 4.2 Frozen XML & Wire Schemas

#### MusicXML 4.0 `<identification>` Extension (`pkg/core/musicxml/import_types.go`)

```go
type xmlIdentification struct {
	Creators      []xmlCreator      `xml:"creator"`
	Miscellaneous *xmlMiscellaneous `xml:"miscellaneous"`
}

type xmlMiscellaneous struct {
	Fields []xmlMiscellaneousField `xml:"miscellaneous-field"`
}

type xmlMiscellaneousField struct {
	Name string `xml:"name,attr"`
	Text string `xml:",chardata"`
}
```

#### Exported `<identification>` Example (Combined Composer + Custom + Part Timbres)

```xml
  <identification>
    <creator type="composer">J.S. Bach</creator>
    <miscellaneous>
      <miscellaneous-field name="jiwa:timbre:custom">[{&#34;id&#34;:&#34;warm-reed&#34;,&#34;name&#34;:&#34;Warm &amp; Reed &lt;1&gt;&#34;,&#34;basePresetId&#34;:&#34;oboe&#34;,&#34;shape&#34;:{&#34;warmthPct&#34;:90}}]</miscellaneous-field>
      <miscellaneous-field name="jiwa:timbre:part:P1">{&#34;presetId&#34;:&#34;custom:warm-reed&#34;}</miscellaneous-field>
      <miscellaneous-field name="jiwa:timbre:part:P3">{&#34;presetId&#34;:&#34;flute&#34;,&#34;shape&#34;:{&#34;vibratoDepthCents&#34;:0}}</miscellaneous-field>
    </miscellaneous>
  </identification>
```

#### Exported `<score-part>` Instrument Contract (`ensemble.go`)

| Part Condition | `<score-instrument>` | `<midi-instrument>` |
| :--- | :--- | :--- |
| `p.Timbre == nil`, `RoleMelody` | *(omitted)* | *(omitted)* |
| `p.Timbre == nil`, 11 non-melody roles | `spec.name` + `spec.sound` | `channel=1`, `program=spec.program` (Violin `41`, Viola `42`, Cello `43`) |
| `p.Timbre != nil`, 11 non-melody roles | `spec.name` + `spec.sound` | `channel=1`, `program=resolved.MIDIProgram` |
| `p.Timbre != nil`, `RoleMelody` | `<instrument-name>Melody</instrument-name>` *(no `<instrument-sound>`)* | `channel=1`, `program=resolved.MIDIProgram` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `musicxml-codec` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; 100% Go 1.27 stdlib (`bytes`, `encoding/json`, `encoding/xml`, `fmt`, `strings`) + `{measure, note, score}` DAG (`INV-MUSICXML-PURE`); zero `regexp`, frozen `go.mod` |
| **III. Config & IV. Backing Services** | Zero env vars, filesystem reads, network sockets, or clocks; all XML/Score payloads pass as explicit byte slices or immutable structs |
| **VI. Stateless Processes** | `MusicXMLCodec.{Import,Export}`, `timbreMetadataCodec`, `importedTimbreTable`, and `partInstrumentExporter` hold zero mutable global state and are concurrency-safe under `-race` |
| **X. Dev/Prod Parity** | Identical Go codec compiles for native `jiwa-cli` and browser `jiwa-core.wasm` (`GOOS=js GOARCH=wasm`) with minimal binary overhead |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes in `pkg/core/musicxml`; deterministic sorted `[]Warning` (zero `WarnUnsupportedElement` for timbre metadata) and typed `*score.DomainError` errors |

---

## 6. Domain Design Patterns & Behavioral Richness

All new domain types carry cohesive domain behavior (zero anemic `0`-method domain structs; wire-only XML unmarshal DTOs remain private in `import_types.go` and are parsed immediately at the boundary):

- **Codec / Translator Strategy (`timbreMetadataCodec` in `pkg/core/musicxml/timbre.go`):** Encapsulates bidirectional MusicXML `<identification><miscellaneous>` serialization (`hasTimbreMetadata`, `writeIdentification`) and two-pass boundary decoding (`parseIdentification`), matching `pkg/core/musicxml`'s existing cohesive translator idiom (`partRoleClassifier`, `transposeDecoder`, `concertKeyResolver`).
- **Parse-Don't-Validate Value Object (`importedTimbreTable` in `pkg/core/musicxml/timbre.go`):** Holds pre-normalized, pre-validated custom presets and part timbre bindings constructed exclusively by `parseIdentification`, exposing `CustomTimbres()` and `ResolvePart(xmlPartID, meta)` to enforce the strict three-tier precedence and DAW program-1 guard with deep cloning and zero invalid state leaking to `Score.Validate()`.
- **Exporter Strategy (`partInstrumentExporter` in `pkg/core/musicxml/ensemble.go`):** Encapsulates `<score-instrument>`, `<midi-instrument>`, and `<transpose>` serialization (`writePartInstruments`, `writeInstrumentElements`, `writeTranspose`), cleanly separating the untimbred role fast path from timbre-resolved GM program emission.
- **Repository / Codec Port (`XMLCodec` implemented by `MusicXMLCodec` in `pkg/core/musicxml/codec.go`):** Preserves the narrow 2-method port (`ISP <= 4`, `DIP`) with zero breaking API changes for CLI, WASM, or corpus callers.
- **`coding-ontology/v1` Craft Guardrails:** Placing all timbre metadata and GM mapping logic in cohesive `pkg/core/musicxml/timbre.go` keeps every non-test file strictly `<= 500` LOC (`ensemble.go` ~478 LOC, `export.go` ~420 LOC, `import_types.go` ~347 LOC, `import.go` ~294 LOC, `timbre.go` ~185 LOC), every function `<= 50` LOC with flat guard clauses (`nesting <= 3`), and zero premature interfaces.

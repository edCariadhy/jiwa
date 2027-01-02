# 05a. TRD II — Domain & Essential Complexity Design (`musicxml-core`)

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2)  
> **Bounded Domain:** `musicxml-core` (Wave 1B — parallel with `playback-core`, zero shared write paths)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`musicxml-core`)  
> **State Diagram:** `state_diagram_needed: false` *(stateless snapshot-to-snapshot MusicXML 4.0 export/import codec with zero multi-stage domain lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `musicxml` [`pkg/core/musicxml`, `allowed_imports: ["measure", "note", "score"]`, `pure: true`, `INV-RATIONAL-BEATS-MUSICXML`, `INV-MUSICXML-PURE`])  
> **Exclusive Write Scope:** `pkg/core/musicxml/directions.go` (new), `pkg/core/musicxml/export.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/import_measure.go`, `pkg/core/musicxml/import_types.go`, `pkg/core/musicxml/reconcile.go`, `pkg/core/musicxml/expression_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/playback/**`, `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today the MusicXML codec still carries dead coercion branches for expanded dynamics, discards `<words>`, `<rehearsal>`, and `<direction placement>` on import, omits `SpanDirection` on export, and drops direction spans during reconciliation. This design completes pure, standard MusicXML 4.0 round-tripping for all 13 canonical dynamics and all 4 `SpanDirection` categories with XML escaping, explicit placement preservation, multi-direction co-location buffering, and deterministic `<words>` classification. Isolating direction logic into `pkg/core/musicxml/directions.go` keeps every non-test file below `500` lines, preserves zero floating-point tokens, and guarantees zero regressions across all 16 corpus fixtures.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **13 Canonical Dynamics** | Lossless export/import via `DynamicLevel.IsValid()` with zero `WarnDynamicCoerced`; clean coercion map for unsupported tags |
| **Standard MusicXML 4.0 Export** | `<direction placement="above\|below">` with `<rehearsal>` or `<words>` via `xml.EscapeText` and optional `<staff>N</staff>` |
| **Placement & Co-Location Import** | Read `placement` from `item.Attrs` before `wrapXML`; buffer `pendingDirs [][]pendingDirection` per staff in document order |
| **Deterministic `<words>` Classifier** | Pure stdlib `directionClassifier` (`Sanitize`, `ParsePlacement`, `ClassifyWords`, `DecodeDirection`) into `technique` / `tempo` / `expression` |
| **Reconciliation & Corpus Safety** | `spanReconciler.acceptSpan` accepts valid co-located `SpanDirection`; blank `<words>` silently skipped; `>120` UTF-8 runes safely truncated |
| **Purity & Craft Ceilings** | Stdlib-only, flat `pkg/core/musicxml` package, zero float tokens (code/strings/comments), every non-test file `<= 500` LOC |
| **State Diagram** | `state_diagram_needed: false` (pure stateless XML <-> `*score.Score` transformation) |

---

## 1. First-Principles Domain Invariants

Before naming any CLI flag, browser bridge, or transport, `musicxml-core` is governed by **eight irreducible domain truths** over its pure codec transformations:

```text
Export:    Score_valid -> XML_4.0_Bytes | DomainError
Import:    RawBytes    -> ImportResult(Score_valid, SortedWarnings) | DomainError
RoundTrip: Import(Export(s)) preserves all 13 DynamicLevels (0 WarnDynamicCoerced)
           and all 4 SpanDirection categories, text, placement, and co-location order
Reconcile: reconcileImportedSpans(s) guarantees s.Validate() == nil for every returned Score
```

### Concrete Worked Example (Co-Located Multi-Direction & 13-Dynamic Round-Trip)

1. Arranger Sari exports a score where beat 1 carries `sfz` and technique `"pizz."` (`above`), beat 2 carries `fp` and expression `"dolce"` (`below`), beat 3 carries `ppp` plus co-located tempo `"rit."` and rehearsal `"A"` (both `above`), and beat 4 carries `fff` and technique `"arco"` (`above`).
2. `exportMusicXML` indexes `dirsAtEvent` in `s.Spans` order and writes `<dynamics><sfz/></dynamics>` (unchanged `<direction>` format) alongside `<direction placement="above"><direction-type><words>pizz.</words></direction-type></direction>`, escaping any `&`, `<`, or `>` via `xml.EscapeText` and appending `<staff>N</staff>` on multi-staff parts.
3. On re-import, `importMusicXML` extracts `placement` directly from `item.Attrs` (before `wrapXML` discards attributes), decodes all `<rehearsal>` and `<words>` elements across `<direction-type>` children in document order, sanitizes text, classifies `<words>`, and appends every `pendingDirection` to `partSpans.pendingDirs[dirStaffIdx]`.
4. When the next pitched note on that staff arrives, `attachDirections` mints `dir_*` IDs and attaches every buffered direction in document order via `Span.Normalize()`; any direction stranded at measure end flushes with `WarnUnclosedSpan` (`Element: "direction"`).
5. `spanReconciler` validates each `SpanDirection` (unique `SpanID`, `sp.Validate()`, live `StartEventID` on `StaffID`) while allowing multiple co-located directions on beat 3 (`rit.` + `A`), yielding a `Score` that passes `Score.Validate()` with zero `WarnDynamicCoerced` warnings.

### 1.1 Irreducible Domain Truths

1. **Pure Stdlib & Absolute Rational Purity (`INV-MUSICXML-PURE`, `INV-RATIONAL-BEATS-MUSICXML`, `AC-11`):**
   - `pkg/core/musicxml` imports only Go standard library packages plus `measure`, `note`, and `score`. It never imports `playback`, `dsl`, `lint`, `session`, `os`, `time`, `net`, or any third-party package.
   - Zero `float32` or `float64` identifiers may appear anywhere in non-test `pkg/core/musicxml/*.go` — including string literals and `/* */` block comments (the frozen oracle's scanner strips only `//` line comments).
   - Keep the flat package layout (`pkg/core/musicxml/*.go`); never add subpackages (`TestStaticCorePurity` rejects unknown directories under `pkg/core/`).
2. **Lossless 13-Token Dynamic Mapping & Clean Coercion Table (`AC-7`):**
   - `mapXMLDynamic(tag string)` checks `score.DynamicLevel(t).IsValid()` first, passing all 13 canonical tokens (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`) with `coerced = false` and zero `WarnDynamicCoerced`.
   - Dead coercion branches for `ppp`, `fff`, `sfz`, `sf`, `fz`, `fp`, and `sfp` are removed. Unsupported tokens coerce deterministically with `coerced = true`:
     - `pppp`, `ppppp`, `pppppp` -> `DynPPP`
     - `ffff`, `fffff`, `ffffff` -> `DynFFF`
     - `sffz`, `sff` -> `DynSFZ`
     - `sfpp` -> `DynSFP`
     - `rf`, `rfz` -> `DynF`
     - any other tag -> `DynMF`
3. **Standard MusicXML 4.0 Emission, Escaping & Placement Preservation (`AC-8`):**
   - Export uses zero custom XML attributes or proprietary namespaces: `DirectionRehearsal` emits `<rehearsal>...</rehearsal>`, while `DirectionTechnique`, `DirectionExpression`, and `DirectionTempo` emit `<words>...</words>`.
   - `writeTextDirectionXML` emits `<direction placement="above|below">` using `sp.EffectivePlacement()`, escapes text via `xml.EscapeText` (safely handling `&`, `<`, `>`, such as Monteverdi's `gì<Lar`), and emits `<staff>N</staff>` when `len(p.Staves) > 1`.
   - Existing `writeDirectionXML` for `<dynamics>` and `<wedge>` remains byte-identical so existing tests stay green.
   - On import, `placement` MUST be read from `item.Attrs` via `attrValue(item.Attrs, "placement")` *before* `wrapXML("direction", item.Inner)` strips outer attributes. Only `"above"` and `"below"` (trimmed, case-insensitive) are accepted; invalid or missing values normalize to `""` so `Span.Normalize()` fills `Category.DefaultPlacement()`.
4. **Per-Staff Slice Buffering for Co-Located Directions (`AC-9`):**
   - Plain rests are discarded and re-minted during `NormalizeGaps`, and grace notes return before span attachment. Therefore pending directions buffer per staff in `pendingDirs [][]pendingDirection` (a slice, never a single pointer) and attach in document order when `attachToPitchedNote` fires.
   - Multiple `<direction>` siblings, multiple `<direction-type>` children within one `<direction>`, and multiple `<rehearsal>` / `<words>` children within one `<direction-type>` all accumulate in order without overwriting earlier entries or leaking across staves on multi-staff parts.
5. **Deterministic Text Sanitization & UTF-8 Rune-Safe Bounds (`AC-10`):**
   - `directionClassifier.Sanitize(raw)` trims leading and trailing whitespace (`strings.TrimSpace`). Blank or whitespace-only `<words>` / `<rehearsal>` (e.g., `<words></words>` in `handel-lascia-chio-pianga.mxl`) return `("", false)` and are silently ignored with **zero warnings** and **zero spans**.
   - Texts exceeding `score.MaxDirectionTextRunes` (`120` UTF-8 runes) truncate cleanly on rune boundaries (`[]rune`), then re-trim via `strings.TrimSpace`, guaranteeing `utf8.ValidString(text) == true` and `1 <= runeCount <= 120`.
6. **Deterministic `<words>` -> `DirectionCategory` Classification (`AC-9`):**
   - Normalize input for matching by lowercasing, collapsing whitespace (`strings.Fields`), and stripping trailing `.,;:!`.
   - Classify deterministically into `DirectionTechnique`, `DirectionTempo`, or fallback `DirectionExpression` using pure lookup tables and leading-token matching (zero `regexp`, zero locale-dependent logic).
   - `<rehearsal>` always maps directly to `DirectionRehearsal`.
7. **Unanchored Measure-End Flushing & `spanReconciler` Parity (`AC-10`):**
   - In `flushMeasure`, any `pendingDirs[sIdx]` remaining at the end of a measure with no following pitched note is cleared and emits one `WarnUnclosedSpan` per dropped direction with `MeasureNumber: st.mNum`, `PartName: st.pName`, and `Element: "direction"`.
   - In `spanReconciler.acceptSpan`, `case score.SpanDirection: ok = true` mirrors `score.SpanIntegritySpec`: pre-switch guards already enforce non-empty unique `SpanID`, `sp.Validate()`, and live `StartEventID` belonging to `sp.StaffID`, while allowing multiple co-located `SpanDirection` spans on the same `(staffId, startEventId)`.
8. **Determinism & 16-File Corpus Zero-Regression (`AC-11`, `AC-12`):**
   - `Export` iterates `s.Spans` in slice order and `Parts`/`Staves`/`Measures`/`Voices`/`Events` in index order — zero map-iteration order dependence.
   - `Import` sorts warnings via `Warning.SortKey()`.
   - Zero-warning corpus guards (`bach-bwv101.7.mxl`, `mozart-k545-mvt1-expo.mxl`), `bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `handel-lascia-chio-pianga.mxl`, `weber-concertino-clarinet.mxl`, and `schumann-op41no1-mvt2.mxl` all import, validate, and round-trip cleanly.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. `MusicXMLCodec.{Import,Export}` is a pure, stateless transformation over immutable byte slices and `*score.Score` snapshots with no multi-stage lifecycle or persistent state machine.

---

## 2. Essential Complexity (Pure Domain Core)

All essential complexity resides inside `pkg/core/musicxml/` as flat, stdlib-only Go files.

### 2.1 File Decomposition & `<= 500` LOC Budget (`coding-ontology/v1`)

`pkg/core/musicxml/import_measure.go` currently sits at `473` LOC (`27` lines below the `500`-LOC ceiling). Placing `pendingDirection`, `directionClassifier`, and `*staffPendingSpans`'s direction helper methods inside the new sibling file `pkg/core/musicxml/directions.go` keeps `import_measure.go` at `~477` LOC and every non-test file well below `500` LOC:

| File | Action | Responsibility | Current / Est. LOC |
| :--- | :--- | :--- | :---: |
| `pkg/core/musicxml/directions.go` | **Create** | `pendingDirection` Value Object (`ToSpan`), `directionClassifier` (`Sanitize`, `ParsePlacement`, `ClassifyWords`, `DecodeDirection`), `*staffPendingSpans` direction helpers (`addDirection`, `attachDirections`, `flushMeasureDirections`), `writeTextDirectionXML` | `0` -> `~195` |
| `pkg/core/musicxml/import_types.go` | **Modify** | Add `Rehearsals []string` & `Words []string` to `xmlDirectionType`; prune dead dynamic coercions and refine `mapXMLDynamic` | `346` -> `~355` |
| `pkg/core/musicxml/import.go` | **Modify** | Read `placement` from `item.Attrs` before `wrapXML`; decode `<rehearsal>`/`<words>` via `directionClassifier.DecodeDirection` into `partSpans.addDirection` | `294` -> `~303` |
| `pkg/core/musicxml/import_measure.go` | **Modify** | Add `pendingDirs [][]pendingDirection` field + slice init; invoke `sp.attachDirections` in `attachToPitchedNote` and `sp.flushMeasureDirections` in `flushMeasure` | `473` -> `~477` |
| `pkg/core/musicxml/export.go` | **Modify** | Index `dirsAtEvent` in `s.Spans` order; emit `writeTextDirectionXML` before `writeNoteXML` per event | `416` -> `~426` |
| `pkg/core/musicxml/reconcile.go` | **Modify** | Add `case score.SpanDirection: ok = true` in `spanReconciler.acceptSpan` | `346` -> `~348` |
| `pkg/core/musicxml/expression_test.go` | **Modify** | Add unit, round-trip, classifier, sanitizer, reconciler, and corpus tests for `AC-7`–`AC-10`, `AC-12` | `415` -> `~760` *(test file)* |

### 2.2 Detailed Pure-Core Algorithms & Edge Cases

#### A. Text Sanitization & Placement Parsing (`directions.go`)
- **`(directionClassifier).Sanitize(raw string) (string, bool)`:**
  1. `trimmed := strings.TrimSpace(raw)`; if `trimmed == ""` return `"", false` (silently skipped, zero warnings).
  2. If `utf8.RuneCountInString(trimmed) > score.MaxDirectionTextRunes`: slice `runes := []rune(trimmed)` to `runes[:score.MaxDirectionTextRunes]`, convert back to `string`, and `strings.TrimSpace` again. If empty after re-trim, return `"", false`.
  3. Return `trimmed, true`.
- **`(directionClassifier).ParsePlacement(raw string) score.DirectionPlacement`:**
  - Switch `strings.ToLower(strings.TrimSpace(raw))`: `"above"` -> `score.DirectionAbove`, `"below"` -> `score.DirectionBelow`, default -> `""`.

#### B. Deterministic `<words>` Classifier (`directions.go`)
- **`(directionClassifier).ClassifyWords(text string) score.DirectionCategory`:**
  1. Normalize: `fields := strings.Fields(strings.ToLower(text))`; if `len(fields) == 0` return `score.DirectionExpression`.
  2. Join collapsed lowercase tokens: `norm := strings.TrimRight(strings.Join(fields, " "), ".,;:!")`.
  3. **Technique check (highest precedence so `pizz.`/`arco` never misclassify):**
     - Exact match in `techniqueExact`: `"pizz"`, `"pizzicato"`, `"arco"`, `"coll'arco"`, `"col arco"`, `"con sord"`, `"con sordino"`, `"con sordini"`, `"senza sord"`, `"senza sordino"`, `"senza sordini"`, `"sul pont"`, `"sul ponticello"`, `"sul tasto"`, `"col legno"`, `"trem"`, `"tremolo"`, `"div"`, `"divisi"`, `"unis"`, `"unisono"`, `"ord"`, `"ordinario"`, `"nat"`, `"naturale"`, `"mute"`, `"muted"`, `"open"`, `"solo"`, `"tutti"`, `"a2"`, `"a 2"`, `"harm"`, `"harmonic"`, `"harmonics"`, `"flageolet"`, `"spicc"`, `"spiccato"`, `"una corda"`, `"tre corde"`, `"l.h"`, `"r.h"`, `"m.g"`, `"m.d"`, `"ped"`.
     - Prefix match in `techniquePrefixes` (multi-word safe prefixes): `"con sord"`, `"senza sord"`, `"sul pont"`, `"sul tasto"`, `"col legno"`, `"una corda"`, `"tre corde"`.
  4. **Tempo check:**
     - Exact match in `tempoExact`: `"rit"`, `"ritard"`, `"ritardando"`, `"riten"`, `"ritenuto"`, `"rall"`, `"rallentando"`, `"accel"`, `"accelerando"`, `"stringendo"`, `"allarg"`, `"allargando"`, `"rubato"`, `"a tempo"`, `"tempo i"`, `"tempo primo"`, `"in tempo"`, `"l'istesso tempo"`, `"piu mosso"`, `"più mosso"`, `"meno mosso"`, `"piu lento"`, `"più lento"`, `"meno lento"`, `"poco rit"`, `"molto rit"`, `"poco accel"`, `"molto accel"`, `"poco rall"`, `"molto rall"`, `"poco piu lento"`, `"poco più lento"`.
     - Prefix match: `strings.HasPrefix(norm, "tempo ")` (covers `"Tempo Di Marcia"`, `"Tempo I"`, `"Tempo primo"`).
     - Leading-word match (`first := strings.TrimRight(fields[0], ".,;:!")`) in `tempoLeadingWords`: `"grave"`, `"largo"`, `"larghetto"`, `"lento"`, `"adagio"`, `"adagietto"`, `"andante"`, `"andantino"`, `"moderato"`, `"allegretto"`, `"allegro"`, `"vivace"`, `"vivo"`, `"presto"`, `"prestissimo"`, `"maestoso"` (covers `"Adagio ma non troppo"`, `"Andante maestoso"`, `"Allegro"`, `"Presto"`, `"Larghetto"`).
  5. **Expression fallback:** Return `score.DirectionExpression` (covers `"dolce"`, `"espressivo"`, `"cantabile"`, `"risoluto"`, `"con passione"`, `"cresc."`, `"dim."`, `"sempre"`, `"mezza voce"`, `"con fuoco"`).

#### C. Direction Decoding, Buffering & Attachment (`directions.go`, `import.go`, `import_measure.go`)
- **`(directionClassifier).DecodeDirection(dir xmlDirection, placementAttr string) []pendingDirection`:**
  - Computes `placement := c.ParsePlacement(placementAttr)` once for the `<direction>` element.
  - Iterates `dir.DirectionTypes` in document order:
    - For each `rawReh` in `dt.Rehearsals`: if `txt, ok := c.Sanitize(rawReh); ok`, appends `pendingDirection{Category: score.DirectionRehearsal, Text: txt, Placement: placement}`.
    - For each `rawWords` in `dt.Words`: if `txt, ok := c.Sanitize(rawWords); ok`, appends `pendingDirection{Category: c.ClassifyWords(txt), Text: txt, Placement: placement}`.
- **`(pendingDirection).ToSpan(s *score.Score, staffID, eventID score.NodeID) score.Span`:**
  - Constructs a `score.Span{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: staffID, StartEventID: eventID, Category: d.Category, Text: d.Text, Placement: d.Placement}` and returns `.Normalize()`.
- **`(*staffPendingSpans).attachDirections(st, staffIdx, stID, eventID)`:**
  - Appends `d.ToSpan(st.s, stID, eventID)` to `st.s.Spans` for each buffered `pendingDirection` in slice order and clears `sp.pendingDirs[staffIdx] = nil`.
- **`(*staffPendingSpans).flushMeasureDirections(st, staffIdx)`:**
  - Emits `WarnUnclosedSpan` (`MeasureNumber: st.mNum`, `PartName: st.pName`, `Element: "direction"`) for each unanchored `pendingDirection` and clears `sp.pendingDirs[staffIdx] = nil`.

#### D. Export Ordering & Escaping (`export.go`, `directions.go`)
- In `exportMusicXML`:
  - Add `dirsAtEvent := make(map[string][]score.Span)`.
  - In the `for _, sp := range s.Spans` switch, add `case score.SpanDirection: dirsAtEvent[string(sp.StartEventID)] = append(dirsAtEvent[string(sp.StartEventID)], sp)`.
  - Inside the per-event loop right after `dynAtEvent` and before `hpStarts` / `writeNoteXML`, iterate `for _, dirSp := range dirsAtEvent[ev.EventID]` and call `writeTextDirectionXML(&buf, dirSp, sIdx+1, multiStaff)`.
- `writeTextDirectionXML(buf *bytes.Buffer, sp score.Span, staffNum int, multiStaff bool)`:
  - Chooses `<rehearsal>` when `sp.Category == score.DirectionRehearsal`, else `<words>`.
  - Writes `      <direction placement="%s"><direction-type><%s>` with `sp.EffectivePlacement()`, escapes `sp.Text` with `xml.EscapeText(buf, []byte(sp.Text))`, closes `</%s></direction-type>`, optionally writes `<staff>%d</staff>` when `multiStaff`, and closes `</direction>\n`.

#### E. Span Reconciliation (`reconcile.go`)
- In `spanReconciler.acceptSpan(sp score.Span) bool`, add `case score.SpanDirection: ok = true`.
- Pre-switch guards already reject empty or duplicate `SpanID`, invalid `sp.Validate()` (invalid category, empty or `>120`-rune text, invalid placement, forbidden fields like `EndEventID`), and missing or cross-staff `StartEventID`. No per-event uniqueness cap is applied, permitting co-located directions.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All filesystem I/O, CLI stdin/stdout plumbing, WASM exports, and browser adapters live strictly outside `pkg/core/musicxml` and require **zero production edits** in Vertical Epic 2:

- **CLI Adapter (`cmd/jiwa-cli/main.go`):** Unmodified. Calls `musicxml.MusicXMLCodec{}.Export` and `.Import` directly for `export-xml` and `import-xml`, automatically picking up 13-dynamic round-trip and `SpanDirection` support for the frozen oracle (`check:musicxml-and-dsl-roundtrip`).
- **WASM Bridge (`cmd/jiwa-wasm/`):** Unmodified. Browser rebuild and TypeScript contract updates are scoped to Vertical Epic 3.
- **MXL Archive Unpacking (`pkg/core/musicxml/mxl.go`):** Unmodified. Operates purely on in-memory `[]byte` ZIP streams via `archive/zip` + `bytes.Reader` and feeds normalized XML directly into `importMusicXML`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interfaces (`ISP <= 4` Methods, DIP)

No new public interfaces are needed (`coding-ontology/v1` forbids premature interfaces without `>= 2` implementations or a new I/O boundary). The existing narrow 2-method port remains unchanged:

```go
// Existing canonical port in pkg/core/musicxml/codec.go (2 methods <= 4 ISP max)
type XMLCodec interface {
	Import(raw []byte) (ImportResult, error)
	Export(s *score.Score) ([]byte, error)
}
```

### 4.2 MusicXML 4.0 Direction & Dynamic Wire Schema

#### Exported `<direction>` Shapes

| AST Span | Exported MusicXML 4.0 Fragment |
| :--- | :--- |
| `SpanDynamic{Level: lvl}` (`13` canonical tokens) | `<direction><direction-type><dynamics><{lvl}/></dynamics></direction-type>[<staff>N</staff>]</direction>` *(unchanged)* |
| `SpanDirection{Category: "rehearsal", Text, Placement}` | `<direction placement="{above\|below}"><direction-type><rehearsal>{escaped}</rehearsal></direction-type>[<staff>N</staff>]</direction>` |
| `SpanDirection{Category: "technique"\|"expression"\|"tempo", Text, Placement}` | `<direction placement="{above\|below}"><direction-type><words>{escaped}</words></direction-type>[<staff>N</staff>]</direction>` |

#### Imported `xmlDirectionType` Decoding Contract

```go
type xmlDirectionType struct {
	Dynamics   *xmlDynamics `xml:"dynamics"`
	Wedge      *xmlWedge    `xml:"wedge"`
	Rehearsals []string     `xml:"rehearsal"`
	Words      []string     `xml:"words"`
}
```

#### Warning Contract (`pkg/core/musicxml/codec.go`, unchanged `WarningCode` enum)

| Scenario | Warning Code | `Element` | Behavior |
| :--- | :--- | :--- | :--- |
| Any of 13 canonical dynamics | *(none)* | — | Lossless `SpanDynamic` |
| Unsupported dynamic (`pppp+`, `ffff+`, `sffz`, `sff`, `sfpp`, `rf`, `rfz`, unknown) | `WarnDynamicCoerced` | `<tag>` | Coerced to canonical `DynamicLevel` |
| Blank / whitespace-only `<words>` or `<rehearsal>` | *(none)* | — | Silently skipped |
| `<words>` / `<rehearsal>` > `120` UTF-8 runes | *(none)* | — | Truncated on rune boundary + re-trimmed |
| Unanchored direction at measure end | `WarnUnclosedSpan` | `"direction"` | Dropped during `flushMeasure` |
| Invalid or orphaned `SpanDirection` in reconciler | `WarnUnclosedSpan` | `"direction"` | Dropped during `reconcileImportedSpans` |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `musicxml-core` |
| :--- | :--- |
| **I & II. Codebase & Dependencies** | Single repo; zero new external dependencies (`go.mod` and `go.sum` untouched); stdlib-only (`encoding/xml`, `strings`, `unicode/utf8`, `bytes`, `fmt`) |
| **III. Config** | Zero environment variables or hidden runtime flags; all classification and coercion tables are deterministic compile-time constants |
| **VI. Stateless Processes** | `MusicXMLCodec`, `directionClassifier`, and `spanReconciler` hold zero mutable global state and are safe under concurrent `-race` calls |
| **IX. Disposability** | Pure in-memory slice/buffer transforms with bounded rune truncation (`MaxDirectionTextRunes = 120`) and zero goroutine or file leaks |
| **X. Dev/Prod Parity** | Identical pure Go package compiles for native `jiwa-cli` and browser `GOOS=js GOARCH=wasm` |
| **XI. Structured Observability** | Non-fatal anomalies emit typed, deterministically sorted `Warning` structs (`Code`, `MeasureNumber`, `PartName`, `Element`, `Message`) — never `fmt.Println` or ad-hoc logs |

---

## 6. Domain Design Patterns & Behavioral Richness

Every domain type in `musicxml-core` carries cohesive behavior; zero new anemic `0`-method data structs are introduced (excluding pure `encoding/xml` wire-DTO structs in `import_types.go`).

- **Value Object (`pendingDirection` in `pkg/core/musicxml/directions.go`):** Immutable decoded direction payload (`Category`, `Text`, `Placement`) exposing `ToSpan(s *score.Score, staffID, eventID score.NodeID) score.Span`, guaranteeing every imported direction mints a `dir_*` ID and applies `Span.Normalize()` before entering `Score.Spans`.
- **Strategy / Stateless Domain Service (`directionClassifier` in `pkg/core/musicxml/directions.go`):** Encapsulates text sanitization (`Sanitize`), attribute placement parsing (`ParsePlacement`), deterministic `<words>` taxonomy classification (`ClassifyWords`), and `<direction>` decoding (`DecodeDirection`) behind one cohesive receiver type with zero global mutable state.
- **Stateful Measure Accumulator (`staffPendingSpans` in `pkg/core/musicxml/import_measure.go` + `directions.go`):** Encapsulates per-staff deferral invariants across rests and grand-staff parts via `addDirection`, `attachDirections`, and `flushMeasureDirections` alongside existing dynamic and hairpin buffering, preventing raw slice mutation in `import.go`.
- **Domain Integrity Reconciler (`spanReconciler` in `pkg/core/musicxml/reconcile.go`):** Mirrors `score.SpanIntegritySpec` and `UniqueIDSpec` as a dedicated post-import filter (`acceptSpan` with `case score.SpanDirection:`), guaranteeing every imported `Score` satisfies `Score.Validate()` while reporting deterministic `WarnUnclosedSpan` diagnostics.
- **Anti-Anemic Verification:** Existing `MusicXMLCodec` (2 methods) and `Warning` (1 method) remain enforced by `TestStaticCorePurity`, and every new domain abstraction (`pendingDirection`, `directionClassifier`) owns explicit behavioral methods.

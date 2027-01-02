# 05b. Implementation Task DAG — `musicxml-core` (`playback-and-musicxml-expressive-directions`)

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2)  
> **Bounded Domain:** `musicxml-core` (Wave 1B — parallel with `playback-core`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/musicxml/directions.go` (new), `pkg/core/musicxml/export.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/import_measure.go`, `pkg/core/musicxml/import_types.go`, `pkg/core/musicxml/reconcile.go`, `pkg/core/musicxml/expression_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/playback/**`, `pkg/core/score/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs |
| :--- | :--- | :--- | :--- |
| **`MX-01`** | Pure `directionClassifier`, `pendingDirection`, Text Sanitizer & XML Direction Writer | `[]` | `AC-8`, `AC-9`, `AC-10`, `AC-11` |
| **`MX-02`** | 13-Token `mapXMLDynamic` Cleanup & Multi-Child `xmlDirectionType` Schema | `["MX-01"]` | `AC-7`, `AC-9`, `AC-11` |
| **`MX-03`** | Placement-Preserving Import, Per-Staff Multi-Direction Buffering & `spanReconciler` | `["MX-01", "MX-02"]` | `AC-8`, `AC-9`, `AC-10`, `AC-11` |
| **`MX-04`** | `SpanDirection` Export Indexing, Placement Emission & XML Escaping | `["MX-03"]` | `AC-7`, `AC-8`, `AC-11` |
| **`MX-05`** | Comprehensive 13-Dynamic, Direction Round-Trip, Classifier, Reconciler & Corpus Tests | `["MX-04"]` | `AC-7`, `AC-8`, `AC-9`, `AC-10`, `AC-12` |
| **`MX-06`** | Full Purity, Zero-Float Scan, LOC Ceiling, Ontology & Frozen Oracle Certification | `["MX-05"]` | `AC-11`, `AC-12` |

---

## 2. Detailed Task Specifications

### `MX-01` — Pure `directionClassifier`, `pendingDirection`, Text Sanitizer & XML Direction Writer
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/musicxml/directions.go` *(create — keep `<= 250` LOC)*
- **Implementation Requirements:**
  - Create `pkg/core/musicxml/directions.go` (stdlib-only: `bytes`, `encoding/xml`, `fmt`, `strings`, `unicode/utf8`, plus `github.com/jiwa/jiwa/pkg/core/score`; zero `float32`/`float64` identifiers anywhere in code, strings, or comments).
  - Define immutable Value Object `pendingDirection` (`Category score.DirectionCategory`, `Text string`, `Placement score.DirectionPlacement`) with method `ToSpan(s *score.Score, staffID, eventID score.NodeID) score.Span` minting `score.PrefixDirection` (`dir_*`) and returning `.Normalize()`.
  - Define stateless domain service `directionClassifier` with cohesive receiver methods:
    - `Sanitize(raw string) (string, bool)`: trims whitespace, returns `("", false)` for blank strings (silently skipped, zero warnings), and truncates strings exceeding `score.MaxDirectionTextRunes` (`120` UTF-8 runes) on clean `[]rune` boundaries followed by `strings.TrimSpace`.
    - `ParsePlacement(raw string) score.DirectionPlacement`: maps trimmed case-insensitive `"above"` -> `score.DirectionAbove`, `"below"` -> `score.DirectionBelow`, otherwise `""`.
    - `ClassifyWords(text string) score.DirectionCategory`: normalizes lowercase collapsed whitespace and trailing `.,;:!` and classifies deterministically into `DirectionTechnique`, `DirectionTempo`, or fallback `DirectionExpression` covering every token in `05a-trd-ii.md` Section 2.2B and `03c-test-fixtures.md` Section 3.9 (`pizz.`, `pizzicato`, `arco`, `coll'arco`, `col arco`, `con sord.`, `senza sord.`, `sul pont.`, `sul tasto`, `col legno`, `trem.`, `div.`, `unis.`, `ord.`, `nat.`, `mute`, `muted`, `open`, `solo`, `tutti`, `a2`, `a 2`, `harm.`, `harmonic`, `harmonics`, `flageolet`, `spicc.`, `una corda`, `tre corde`, `l.h.`, `r.h.`, `m.g.`, `m.d.`, `ped.`, tempo modifiers, `tempo ` prefix, and leading Italian tempo words).
    - `DecodeDirection(dir xmlDirection, placementAttr string) []pendingDirection`: iterates `dir.DirectionTypes`, `dt.Rehearsals`, and `dt.Words` in document order using `Sanitize`, `ParsePlacement`, and `ClassifyWords`.
  - Implement `*staffPendingSpans` direction helpers (`addDirection`, `attachDirections`, `flushMeasureDirections`) in `directions.go` so `import_measure.go` stays safely under `500` LOC:
    - `attachDirections` appends `d.ToSpan(...)` in buffered order and clears `sp.pendingDirs[staffIdx]`.
    - `flushMeasureDirections` emits one `WarnUnclosedSpan` (`MeasureNumber: st.mNum`, `PartName: st.pName`, `Element: "direction"`) per unanchored direction and clears `sp.pendingDirs[staffIdx]`.
  - Implement `writeTextDirectionXML(buf *bytes.Buffer, sp score.Span, staffNum int, multiStaff bool)` emitting `<direction placement="above|below"><direction-type><rehearsal|words>...</rehearsal|words></direction-type>[<staff>N</staff>]</direction>\n` using `sp.EffectivePlacement()` and `xml.EscapeText`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/musicxml/... && ! grep -rnE '\bfloat(32|64)\b' pkg/core/musicxml/directions.go && test "$(wc -l < pkg/core/musicxml/directions.go)" -le 500
  ```
- **`done_when`:** `directions.go` compiles cleanly with zero external imports, zero float tokens (code/strings/comments), `<= 500` LOC, and existing `pkg/core/musicxml` tests stay green. *(Note: `DecodeDirection` references `dt.Rehearsals`/`dt.Words`, so wire `MX-02` in the same compilation unit or right after `MX-01` before running `go test`.)*

---

### `MX-02` — 13-Token `mapXMLDynamic` Cleanup & Multi-Child `xmlDirectionType` Schema
- **`deps`:** `["MX-01"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/import_types.go` *(modify — keep `<= 500` LOC)*
- **Implementation Requirements:**
  - In `xmlDirectionType`, add `Rehearsals []string` (`xml:"rehearsal"`) and `Words []string` (`xml:"words"`) alongside existing `Dynamics` and `Wedge`.
  - In `mapXMLDynamic(tag string) (score.DynamicLevel, bool)`:
    - Preserve fast path `lvl := score.DynamicLevel(t); if lvl.IsValid() { return lvl, false }` so all 13 canonical dynamics import with zero `WarnDynamicCoerced`.
    - Remove dead unreachable cases (`ppp`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`).
    - Refine retained coercions with `coerced = true`:
      - `"pppp"`, `"ppppp"`, `"pppppp"` -> `score.DynPPP`
      - `"ffff"`, `"fffff"`, `"ffffff"` -> `score.DynFFF`
      - `"sffz"`, `"sff"` -> `score.DynSFZ`
      - `"sfpp"` -> `score.DynSFP`
      - `"rf"`, `"rfz"` -> `score.DynF`
      - `default` -> `score.DynMF`
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/musicxml/... && test "$(wc -l < pkg/core/musicxml/import_types.go)" -le 500
  ```
- **`done_when`:** `pkg/core/musicxml` builds and passes all existing tests (including `codec_test.go`'s `<rfz/>` coercion test), `import_types.go` stays `<= 500` LOC, and zero dead coercion branches remain.

---

### `MX-03` — Placement-Preserving Import, Per-Staff Multi-Direction Buffering & `spanReconciler`
- **`deps`:** `["MX-01", "MX-02"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/import.go` *(modify — keep `<= 500` LOC)*
  - `pkg/core/musicxml/import_measure.go` *(modify — keep `<= 500` LOC)*
  - `pkg/core/musicxml/reconcile.go` *(modify — keep `<= 500` LOC)*
- **Implementation Requirements:**
  - In `pkg/core/musicxml/import_measure.go`:
    - Add `pendingDirs [][]pendingDirection` to `staffPendingSpans` and initialize `pendingDirs: make([][]pendingDirection, staffCount)` in `newStaffPendingSpans`.
    - In `attachToPitchedNote`, call `sp.attachDirections(st, staffIdx, stID, eventID)` right after dynamic attachment.
    - In `flushMeasure`, call `sp.flushMeasureDirections(st, sIdx)` per staff.
  - In `pkg/core/musicxml/import.go` (`case "direction":`):
    - Extract raw placement directly from `attrValue(item.Attrs, "placement")` (preserving the attribute before `wrapXML("direction", item.Inner)` discards it).
    - Decode text directions via `(directionClassifier{}).DecodeDirection(dir, attrValue(item.Attrs, "placement"))` and enqueue each returned `pendingDirection` via `partSpans.addDirection(dirStaffIdx, pd)` while preserving existing `dir.Sound.Tempo`, `dt.Dynamics`, and `dt.Wedge` handling untouched.
  - In `pkg/core/musicxml/reconcile.go` (`spanReconciler.acceptSpan`):
    - Add `case score.SpanDirection: ok = true` in the `switch sp.Kind` block so valid co-located `SpanDirection` spans pass reconciliation while invalid or orphaned ones continue to be dropped with `WarnUnclosedSpan` (`Element: "direction"`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/musicxml/... && \
  test "$(wc -l < pkg/core/musicxml/import.go)" -le 500 && \
  test "$(wc -l < pkg/core/musicxml/import_measure.go)" -le 500 && \
  test "$(wc -l < pkg/core/musicxml/reconcile.go)" -le 500
  ```
- **`done_when`:** All existing tests (including `TestCorpusExpressionRoundTripFixtures` zero-warning guards for `bach-bwv101.7.mxl` and `mozart-k545-mvt1-expo.mxl` and `TestReconcileImportedSpans`) pass with `-race`, and all three modified files remain `<= 500` LOC.

---

### `MX-04` — `SpanDirection` Export Indexing, Placement Emission & XML Escaping
- **`deps`:** `["MX-03"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/export.go` *(modify — keep `<= 500` LOC)*
- **Implementation Requirements:**
  - In `exportMusicXML`:
    - Add `dirsAtEvent := make(map[string][]score.Span)` alongside `dynAtEvent`.
    - In the `for _, sp := range s.Spans` switch, add `case score.SpanDirection: dirsAtEvent[string(sp.StartEventID)] = append(dirsAtEvent[string(sp.StartEventID)], sp)` preserving exact `s.Spans` order.
    - Inside the per-event export loop right after `dynAtEvent` and before `hpStarts` / `writeNoteXML`, emit every direction anchored to `ev.EventID` via `writeTextDirectionXML(&buf, dirSp, sIdx+1, multiStaff)`.
    - Keep `writeDirectionXML` unchanged for `<dynamics>` and `<wedge>` so existing `<dynamics>` / `<wedge>` and `<staff>` formatting stays byte-identical.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/musicxml/... && test "$(wc -l < pkg/core/musicxml/export.go)" -le 500
  ```
- **`done_when`:** `export.go` stays `<= 500` LOC and all `pkg/core/musicxml` tests pass with `-race`.

---

### `MX-05` — Comprehensive 13-Dynamic, Direction Round-Trip, Classifier, Reconciler & Corpus Tests
- **`deps`:** `["MX-04"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/expression_test.go` *(modify)*
- **Implementation Requirements:**
  - Add deterministic unit, boundary, white-box, and corpus tests in `pkg/core/musicxml/expression_test.go` covering every fixture and mutant-killing case in `03c-test-fixtures.md` Sections 3.7–3.10 and 3.12 (`AC-7` through `AC-10`, `AC-12`):
    1. **`AC-7` (13-Dynamic Lossless & Coercion Matrix):**
       - Loop over all 13 canonical tokens (`ppp..fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`), export to XML (assert `<dynamics><token/></dynamics>`), re-import, assert exact `SpanDynamic.Level` preserved with zero `WarnDynamicCoerced`.
       - Verify coercion matrix (`pppp`/`ppppp`/`pppppp` -> `ppp`, `ffff`/`fffff`/`ffffff` -> `fff`, `sffz`/`sff` -> `sfz`, `sfpp` -> `sfp`, `rf`/`rfz` -> `f`, `customunknown` -> `mf`) emits `WarnDynamicCoerced` for every unsupported tag.
    2. **`AC-8` (`SpanDirection` Export, XML Escaping & Placement):**
       - Verify `<rehearsal>` vs `<words>`, explicit placement override (`dolce` with `above` stays `above` on round-trip), case-insensitive `placement="ABOVE"` import, invalid `placement="middle"` normalizing to default `below`, XML special character escaping (`"a & b < c > d"`, `"gì<Lar"`), multi-staff `<staff>2</staff>` attachment to `st2b`, and unchanged `<dynamics>`/`<wedge>` formatting (`AC8-B1..B4`).
    3. **`AC-9` (Co-Located Multi-Direction Import & Deterministic Classifier):**
       - Test all 4 co-location fixtures (`AC9-C1`: sibling `<direction>` `rit.` + `A`; `AC9-C2`: one `<direction>` with two `<direction-type>` `Allegro` + `dolce`; `AC9-C3`: one `<direction-type>` with multiple `<words>` / `<rehearsal>` children; `AC9-C4`: two-staff cross-staff isolation `pizz.` on staff 1 vs `dolce` on staff 2).
       - Table-test every `<words>` token in `03c-test-fixtures.md` Section 3.9 (`technique`, `tempo`, `expression`) plus `"coll'arco"`, `"col arco"`, `"Tempo Di Marcia"`, `"Adagio ma non troppo"`.
    4. **`AC-10` (Sanitization, Flushing & `spanReconciler`):**
       - `AC10-S1`: `<words></words>`, `<words>   \n\t </words>`, `<rehearsal>  </rehearsal>` -> 0 spans, 0 warnings.
       - `AC10-S2`: 150x `"é"` multi-byte UTF-8 `<words>` -> truncated to `<= 120` valid UTF-8 runes, re-trimmed, `utf8.ValidString == true`, `Score.Validate() == nil`.
       - `AC10-S3`: `<words>rit.</words>` at measure end with no following pitched note -> dropped with `WarnUnclosedSpan` (`Element: "direction"`).
       - `AC10-R1` & `AC10-R2`: white-box `reconcileImportedSpans` accepting 2 valid co-located `SpanDirection` spans on `(st1, e1)` while dropping invalid `SpanDirection` entries (empty `SpanID`, duplicate `SpanID`, missing `StartEventID`, wrong `StaffID`, blank/oversized text) with `WarnUnclosedSpan` (`Element: "direction"`).
    5. **`AC-12` (Corpus Compatibility):**
       - Verify `bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `handel-lascia-chio-pianga.mxl` (blank `<words>` cleanly skipped), `weber-concertino-clarinet.mxl` (lossless `fz`/`ppp`, anchored `<words>` including co-located `Allegro` + `dolce`, valid round-trip), and `schumann-op41no1-mvt2.mxl` (`pizz.`/`arco` technique directions and `fp`/`sf` dynamics) all import, pass `Score.Validate()`, and round-trip cleanly.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/musicxml/...
  ```
- **`done_when`:** All new and existing tests in `pkg/core/musicxml/...` pass with `-race` and zero flaky or non-deterministic failures.

---

### `MX-06` — Full Purity, Zero-Float Scan, LOC Ceiling, Ontology & Frozen Oracle Certification
- **`deps`:** `["MX-05"]`
- **`blast_radius`:** Verification-only (zero additional source edits; confirms exclusive write scope inside `pkg/core/musicxml/**`)
- **Implementation Requirements:**
  - Execute the complete Stage 6 verification suite:
    1. Full pure-Go core race suite (`go test -race -count=1 ./pkg/core/...`) including `TestStaticCorePurity`.
    2. Static zero-float scan across non-test `pkg/core/musicxml/*.go` (catching code, string literals, and block comments).
    3. Non-test Go file LOC ceiling verification (`<= 500` LOC for every file in `pkg/core/musicxml/*.go` excluding `*_test.go`).
    4. `bizwf ontology check --repo . --json` (`0` diagnostics, `docs/ontology.cue` untouched).
    5. Protected-path & cross-domain diff check confirming zero edits outside `pkg/core/musicxml/{directions.go,export.go,import.go,import_measure.go,import_types.go,reconcile.go,expression_test.go}` and `docs/epics/playback-and-musicxml-expressive-directions/domains/musicxml-core/**`.
    6. Frozen goal oracle `./scripts/goal-expressive-directions-oracle.sh` confirming `check:musicxml-and-dsl-roundtrip` and `check:corpus-and-ontology-zero-regression` PASS alongside all three Epic 1 checks (note: `check:playback-sfz-fp-and-pizz-arco` is owned by parallel Wave 1A domain `playback-core`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  ! grep -rnE '\bfloat(32|64)\b' pkg/core/musicxml --include='*.go' --exclude='*_test.go' && \
  for f in pkg/core/musicxml/*.go; do case "$f" in *_test.go) continue;; esac; test "$(wc -l < "$f")" -le 500 || exit 1; done && \
  bizwf ontology check --repo . --json && \
  test -z "$(git diff --name-only -- pkg/core/playback pkg/core/score pkg/core/dsl pkg/core/purity_test.go cmd web docs/ontology.cue testdata/corpus scripts/goal-expressive-directions-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-expressive-directions-oracle.sh || true) | grep -E 'BIZWF_ORACLE_METRIC=|EXPRESSIVE_DIRECTIONS_SUMMARY:|FAIL check:(ast-|musicxml-|corpus-)'
  ```
- **`done_when`:** All pure-Go core tests and `TestStaticCorePurity` pass with `-race`, zero float tokens exist in non-test `pkg/core/musicxml/*.go`, every non-test Go file is `<= 500` LOC, `bizwf ontology check --json` reports zero diagnostics, zero forbidden/protected paths are modified, and `./scripts/goal-expressive-directions-oracle.sh` passes `check:musicxml-and-dsl-roundtrip`, `check:corpus-and-ontology-zero-regression`, and all Epic 1 checks (zero `FAIL check:(ast-|musicxml-|corpus-)` lines).

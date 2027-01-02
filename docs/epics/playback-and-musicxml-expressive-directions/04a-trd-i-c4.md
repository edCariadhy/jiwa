# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`playback-and-musicxml-expressive-directions`)

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2 of 5)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [playback-core, musicxml-core]`  
> **Execution Waves:** `domain_waves: [playback-core:1, musicxml-core:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, frozen `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

Today sudden accents stay loudly latched across following notes, mid-piece plucked string markings have no playback effect, and MusicXML export drops every score text direction. This architecture finishes the pure Go core across two parallel Wave 1 domains so playback realizes sudden accents and plucked switches while MusicXML round-trips all thirteen dynamics and four direction categories losslessly. Both domains stay strictly standard-library Go with zero cross-imports and zero changes to browser code or protected files.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Two parallel Wave 1 domains: `playback-core` and `musicxml-core` |
| **Ontology & Purity Lock** | Zero edits to `docs/ontology.cue`; zero floats in `musicxml` |
| **Playback Dynamic Model** | Two-table sustaining vs. accent lookup, `ppp..fff` clamp (`26..124`) |
| **Mid-Piece Timbre Wire** | Optional `TimedEvent.timbrePresetId` override toggled by `pizz.` and `arco` |
| **MusicXML Round-Trip** | Lossless 13 dynamics, `<words>`/`<rehearsal>` export, classifier, placement, reconciler |
| **Goal Oracle Exit** | Lift expressive oracle from `3/11` (`27.27%`) to `>= 5/11` (`>= 45.45%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow ensemble arranger Sari through a two-bar string quartet excerpt with eight quarter notes on Violin I:

1. **Mark sustaining and accent dynamics:** Sari puts piano (`p`, velocity `54`) on bar 1 beat 1, sudden sforzando (`sfz`) on beat 2, and forte-piano (`fp`) on beat 4.
2. **Compile expressive velocities:** The playback compiler emits beat 1 at `54`, spikes beat 2 to `114`, returns beat 3 to `54`, spikes beat 4 to `108` with tail velocity `54`, and settles subsequent notes to `54` until mezzo-forte (`mf`) overrides it.
3. **Switch string technique mid-piece:** Sari anchors `"pizz."` on bar 2 beat 1 and `"arco"` on beat 3. Compiled events on beats 1–2 carry `timbrePresetId: "pizzicato-strings"`, while beat 3 clears the override to restore bowed playback.
4. **Add score text directions and export:** Sari places `"dolce"` below beat 2 and co-locates `"rit."` with rehearsal mark `"A"` above beat 3, then exports standard MusicXML 4.0.
5. **Re-import with zero data loss:** Re-importing the XML restores all dynamics with zero downgrade warnings and recovers all five directions with original categories, text, and staff placements intact.

### Non-Negotiable Architectural Invariants

- **Pure stdlib Go and zero cross-imports:** Both `pkg/core/playback` and `pkg/core/musicxml` import only Go standard library packages plus `measure`, `note`, and `score`. Neither package ever imports the other.
- **Zero floats in rational packages:** Non-test files under `pkg/core/musicxml/` must contain zero `float32` or `float64` identifiers anywhere in code, strings, or block comments. No new float fields are allowed on structs in `pkg/core/playback/`.
- **Single source of truth for dynamics:** Playback dynamic calculations reuse `score.DynamicLevel` methods (`IsSustaining`, `IsAccent`, `SettleLevel`, `ResolveAttackVelocity`, `Velocity`) instead of duplicating velocity tables.
- **Repeat-unrolled determinism:** Both accent lookups and string technique timelines run over the unrolled repeat steps so repeats and voltas evaluate cleanly without leaking state across jumps.
- **Flat package layout and protected paths:** Keep all Go files in the existing flat package directories at or below `500` lines, and never modify `docs/ontology.cue`, corpus fixtures, oracle scripts, `Makefile`, or `go.mod`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2 of `expressive-directions-and-director-notes`, `jiwa` upgrades its pure Go playback compiler and MusicXML 4.0 codec on top of the frozen Epic 1 score model, unblocking Epics 3–5 browser integration.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Ensemble Arranger ("Sari")** | End User | Auditions accents and plucked strings; exchanges standard MusicXML 4.0 files |
| **Web & Audio Engineer ("Bima")** | Downstream Consumer | Consumes `TimedEvent.timbrePresetId` and `SpanDirection` in Epics 3–5 |
| **Verification & Oracle Harness** | Quality Gate | Runs Go race tests, purity checks, ontology checks, corpus, and oracle |
| **Frozen Score AST (`pkg/core/score`)** | Upstream Core | Supplies immutable scores, 13-token dynamic helpers, and timbre catalog |
| **External Notation Tools & Corpus** | External Format | Exchanges `.musicxml` and `.mxl` files across 16 real-world corpus fixtures |
| **`jiwa-cli` & Future WASM / Web UI** | Consumers | CLI delegates with zero edits; WASM and Web Audio follow in Epic 3 |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic fans out across **two strictly independent Wave 1 bounded domains** (`domains: [playback-core, musicxml-core]`, `domain_waves: [playback-core:1, musicxml-core:1]`). Both read the frozen `pkg/core/score` kernel merged in Epic 1 and share zero write paths or package imports.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission:** `state_diagram_needed: false` applies here, and the two domains do not share a cross-domain stateful lifecycle. Both `DefaultPlaybackCompiler.Compile` and `MusicXMLCodec` are pure stateless snapshot transformations over immutable `*score.Score` values, so `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix (Parallel Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`playback-core` (Wave 1)** | `pkg/core/playback/{expression.go,playback.go,expression_playback_test.go}` | `pkg/core/{measure,note,score}`, `pkg/core/playback/{instrument.go,repeats.go,grace.go,ornament.go,tie_graph.go}` | `pkg/core/musicxml/**`, `pkg/core/score/**`, `pkg/core/dsl/**`, `cmd/**`, `web/**`, `docs/ontology.cue`, `scripts/**` |
| **`musicxml-core` (Wave 1)** | `pkg/core/musicxml/{directions.go,export.go,import.go,import_measure.go,import_types.go,reconcile.go,expression_test.go}` | `pkg/core/{measure,note,score}`, `pkg/core/musicxml/codec.go`, `testdata/corpus/**` | `pkg/core/playback/**`, `pkg/core/score/**`, `pkg/core/dsl/**`, `cmd/**`, `web/**`, `docs/ontology.cue`, `scripts/**` |

### Rationale for Parallel Wave 1 Execution

1. **Zero package coupling:** `docs/ontology.cue` and `purity_test.go` forbid imports between `playback` and `musicxml`, so neither domain can break the other's compilation.
2. **Disjoint file ownership:** Every file written by `playback-core` sits under `pkg/core/playback/`, while every file written by `musicxml-core` sits under `pkg/core/musicxml/`.
3. **Independent verification before merge:** Each domain independently passes `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check`, and its respective frozen oracle check before Wave 1 merges onto `main`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits & Full Boundary Conformance

`docs/ontology.cue` is a Charter Protected Path and passes `bizwf ontology check` across `219` checked files with zero diagnostics. Every edited file and the new internal file `pkg/core/musicxml/directions.go` reside strictly inside existing declared domains, requiring **zero edits** to `docs/ontology.cue`.

| Ontology Domain | Declared `allowed_imports` | Epic 2 Structural Delta |
| :--- | :--- | :--- |
| **`playback`** | `["measure", "note", "score"]` | Updates `expression.go`, `playback.go`, and unit tests |
| **`musicxml`** | `["measure", "note", "score"]` | Adds `directions.go`; updates export, import, reconcile, and tests |
| **`measure`, `note`, `score`, `dsl`** | Pure rational Go DAG | Frozen read-only upstream kernel (untouched in Epic 2) |
| **`web_*` (5 TypeScript domains)** | `["web_contracts"]` or `[]` | Untouched (deferred to Vertical Epics 3–5) |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **500-LOC file ceiling discipline:** `pkg/core/playback/playback.go` sits at `460` lines and `pkg/core/musicxml/import_measure.go` sits at `473` lines. Encapsulating dynamic/technique logic as receiver methods on `expressionTables` in `expression.go` (`274 -> ~410` lines) and isolating XML direction classification in `directions.go` (`~150` lines) keeps every non-test file below `500` lines.
- **Deep cohesive modules and flat guard clauses:** Keep function nesting at or below `3`, positional parameters at or below `4` (using typed context structs where needed), and handle error or empty-guard paths first via early returns.
- **Zero premature interfaces or subpackages:** Keep existing 1-method `playback.Compiler` and 2-method `musicxml.XMLCodec` ports unchanged, add zero new subpackages (`purity_test.go` forbids unknown package directories), and preserve anti-anemic receiver methods on core types.

---

## 5. Frozen Cross-Domain & Module Contracts

### 5.1 Upstream Read-Only Kernel Contract (`pkg/core/score`)

Both Wave 1 domains depend strictly on frozen symbols already merged on `main`:

| Upstream Symbol (`pkg/core/score`) | Consumer | Frozen Behavioral Guarantee |
| :--- | :--- | :--- |
| **`DynamicLevel` helpers (`direction.go`)** | `playback-core`, `musicxml-core` | 13 valid tokens; `Velocity` (`26..124`), `IsAccent`, `IsSustaining`, `SettleLevel`, `ResolveAttackVelocity` |
| **`SpanDirection` (`direction.go`, `span.go`)** | `playback-core`, `musicxml-core` | 4 categories (`technique`, `expression`, `tempo`, `rehearsal`), `EffectivePlacement`, `Normalize`, `MaxDirectionTextRunes` (`120`) |
| **`TimbrePresetID` (`timbre_catalog.go`)** | `playback-core` | Built-in `"pizzicato-strings"` and `"bowed-strings"` presets via `ResolvePartTimbre` |

### 5.2 Playback Expressive Dynamics & Timbre Contract (`playback-core`)

Replace the single-slice dynamic lookup in `pkg/core/playback/expression.go` with a cohesive `expressionTables` struct whose methods encapsulate velocity and technique resolution for `compilePlan` in `pkg/core/playback/playback.go`.

#### Sustaining Timeline, Two-Tier Accents & Hairpin Rules

| Component | Frozen Contract |
| :--- | :--- |
| **Sustaining timeline (`dynPoint`)** | Sustaining levels append `strictAfter: false`; `fp`/`sfp` append `p` (`54`) with `strictAfter: true`; sort via `sort.SliceStable` placing `!strictAfter` first |
| **Loop-break guard (`activeDynamicVel`)** | Match `cmp < 0` or `cmp == 0 && !strictAfter`; break **only** when `cmp > 0` so same-beat `strictAfter` never hides a sustaining mark |
| **Hairpin bounds & endpoints** | Widen `clampDynVelocity` to `[26, 124]`; `dynamicAtOrNear` matches only `!strictAfter` (`p < fp` ramps); hairpin start includes `strictAfter` (`fp < f` starts at `54`) |
| **Two-tier accent lookup** | `accentsByStepEvent` stores every accent (including grace); `accentsByStaff` stores non-grace accents only (`!event.IsGrace()`) |
| **Attack, tail & ornament rules** | Non-grace queries written `pos`; `fp`/`sfp` set `EndVelocity` to `54` (+ humanize) outside hairpins; ornaments spike slice `0` only; graces check only `accentsByStepEvent` |

#### Mid-Piece `pizz.` / `arco` Wire & Timeline Contract

- **Wire schema (`pkg/core/playback/playback.go`):** Add `TimbrePresetID score.TimbrePresetID` with JSON tag `json:"timbrePresetId,omitempty"` directly after `Instrument` on `TimedEvent`. Scores without technique switches produce byte-identical JSON.
- **Normalization & matching (`pkg/core/playback/expression.go`):** Inspect only `SpanDirection` spans with `Category == score.DirectionTechnique`. Normalize text by trimming whitespace, lowercasing, and trimming trailing `.,:;!`.
- **State transitions (`techniquesByStaff`):** Track technique switches per staff along the unrolled repeat timeline using `sort.SliceStable`. Match `"pizz"` or `"pizzicato"` to `"pizzicato-strings"`. Match `"arco"`, `"coll'arco"`, or `"col arco"` to clear the override (`""`), except when the part's `BasePresetID` is `"pizzicato-strings"`, in which case emit `"bowed-strings"`.
- **Propagation scope:** Ignore unrelated technique text (such as `"con sord."` or `"trem."`) and non-technique categories. Apply to any part role without changing `TimedEvent.Instrument`, and propagate across notes, chords, tied chains, rest-anchored switches, leading/trailing grace notes, and ornament slices.

### 5.3 MusicXML 4.0 Direction & 13-Dynamic Contract (`musicxml-core`)

Keep MusicXML output 100% standard MusicXML 4.0 with zero custom attributes and zero floating-point identifiers anywhere under `pkg/core/musicxml/`.

#### 13-Dynamic Map, Export & Placement Decode

| File | Frozen Contract |
| :--- | :--- |
| **`import_types.go` (`mapXMLDynamic`)** | All 13 canonical tokens pass lossless via `IsValid()`; prune dead branches; coerce `pppp+` -> `ppp`, `ffff+` -> `fff`, `sffz`/`sff` -> `sfz`, `sfpp` -> `sfp`, `rf`/`rfz` -> `f`, unknown -> `mf` |
| **`import_types.go` (`xmlDirectionType`)** | Add `Rehearsals []string` (`xml:"rehearsal"`) and `Words []string` (`xml:"words"`) alongside existing `Dynamics` and `Wedge` |
| **`import.go` (`placement` decode)** | Read `placement` from `item.Attrs` via `attrValue(item.Attrs, "placement")` before `wrapXML` strips attributes; parse `"above"`/`"below"` case-insensitively |
| **`export.go` (`writeTextDirectionXML`)** | Index `dirsAtEvent` in `s.Spans` order; emit `<direction placement="above|below">` with `<rehearsal>` or `<words>` escaped via `xml.EscapeText` plus optional `<staff>N</staff>` |

#### Deterministic `<words>` Classifier, Buffering & Reconciliation

- **Pure classifier & sanitizer (`pkg/core/musicxml/directions.go`):** Trim whitespace on `<words>` and `<rehearsal>`, silently skip blank values with zero warnings, and truncate values exceeding `120` UTF-8 runes on clean rune boundaries followed by re-trimming.
- **Category rules (`classifyWordsDirection`):** Map canonical technique tokens (`pizz`, `pizzicato`, `arco`, `con sord`, `senza sord`, `sul pont`, `sul tasto`, `col legno`, `trem`, `tremolo`, `div`, `divisi`, `unis`, `ord`, `nat`, `mute`, `muted`, `open`, `solo`, `tutti`, `a2`, `a 2`, `harm`, `harmonic`, `flageolet`, `spicc`, `una corda`, `tre corde`, `l.h`, `r.h`, `m.g`, `m.d`, `ped`) to `technique`. Map canonical tempo modifiers and leading Italian tempo headings (`rit`, `ritard`, `rall`, `accel`, `stringendo`, `allarg`, `rubato`, `a tempo`, `tempo i`, `piu mosso`, `meno mosso`, `poco rit`, `grave`, `largo`, `lento`, `adagio`, `andante`, `moderato`, `allegretto`, `allegro`, `vivace`, `presto`, `maestoso`) to `tempo`. Fall back to `expression` for remaining words (such as `dolce`, `espressivo`, `cantabile`).
- **Multi-direction buffering (`pkg/core/musicxml/import_measure.go`):** Add per-staff slice storage (`pendingDirs [][]pendingDirection`) to `staffPendingSpans` so co-located marks (`rit.` + `A` or `Allegro` + `dolce`) accumulate in document order, attach via `Span.Normalize()` on `attachToPitchedNote`, and flush unanchored end-of-measure entries with `WarnUnclosedSpan` (`Element: "direction"`).
- **Span reconciliation (`pkg/core/musicxml/reconcile.go`):** Add `case score.SpanDirection: ok = true` in `spanReconciler.acceptSpan`. Existing pre-switch checks validate unique `SpanID`, `sp.Validate()`, and live `StartEventID` on `StaffID` while permitting multiple co-located directions on one note.

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Baseline | Target / Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :---: |
| **Frozen Goal Oracle** | `3/11` (`27.27%`) | `>= 5/11` (`>= 45.45%`), Checks 1–5 `PASS` | `AC-12` |
| **Core Purity & Float Ban** | `0` violations | Zero floats in `musicxml` (code, strings, comments) | `AC-11` |
| **Ontology Diagnostics** | `0` across `219` files | `0` diagnostics (`bizwf ontology check`) | `AC-11` |
| **Concurrency & Determinism** | `100%` pass | `0` races; byte-identical JSON, XML, and warnings | `AC-11` |
| **Corpus Compatibility** | `16` fixtures | `0` regressions on `bach`, `mozart`, `weber`, zero-warn tests | `AC-12` |
| **Non-Test Go File Ceiling** | `<= 500` LOC | Every modified/new non-test Go file `<= 500` LOC | `AC-11` |

### Mandatory Stage 6 & Stage 7 Verification Sequence

1. **Pure Go Core & Race Suite (`AC-1`–`AC-11`):** Run `go test -race -count=1 ./pkg/core/...` verifying all new playback and MusicXML round-trip tests, `purity_test.go`, and corpus zero-warning tests pass cleanly.
2. **Ontology & Diff Guardrails (`AC-11`):** Run `bizwf ontology check --repo . --json` (`0` diagnostics) and verify `git diff --name-only` touches only allowed paths under `pkg/core/playback/`, `pkg/core/musicxml/`, and `docs/epics/playback-and-musicxml-expressive-directions/`.
3. **Frozen Goal Oracle (`AC-12`):** Run `./scripts/goal-expressive-directions-oracle.sh` confirming `check:playback-sfz-fp-and-pizz-arco` and `check:musicxml-and-dsl-roundtrip` pass alongside all three Epic 1 checks (`>= 5/11`, `BIZWF_ORACLE_METRIC >= 45.45`).

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `playback-and-musicxml-expressive-directions` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single repository; zero new Go dependencies; `go.mod` and `go.sum` untouched |
| **Stateless Processes (VI)** | `DefaultPlaybackCompiler.Compile` and `MusicXMLCodec` hold zero mutable global state |
| **Dev/Prod Parity (X)** | Native `jiwa-cli` and browser `jiwa-wasm` compile the exact same pure Go core packages |
| **Deterministic Agent Contracts (XI)** | Exact JSON tags (`timbrePresetId`), XML 4.0 schemas, and machine-checked oracle proofs |
| **Clean Isolation Boundaries (XII)** | Parallel Wave 1 domains share zero write paths and communicate strictly via frozen `score.Score` |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Stdlib-only Go, exact rational beats in `musicxml`, zero DOM/IO side effects, dual CLI+WASM safe |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Completely untouched in Epic 2; deferred cleanly to Epics 3–5 |
| **1.3 Delegated Engraving & Assets** | **PASS** | Verovio engraver and unbundled WASM assets untouched |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/playback-and-musicxml-expressive-directions/`, Excalidraw pairs, zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Enforces Go race suite, `purity_test.go`, `bizwf ontology check`, corpus tests, and frozen oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **two Wave 1 bounded domains in parallel**:

### Wave 1A — `domains/playback-core/`

- **Owned Paths:** `pkg/core/playback/expression.go`, `pkg/core/playback/playback.go`, `pkg/core/playback/expression_playback_test.go`.
- **Implementation Contract:**
  - Introduce cohesive `expressionTables` in `expression.go` storing sustaining `dynPoint` (`strictAfter` flag for `fp`/`sfp` settle to `54`), two-tier accents (`accentsByStepEvent` for all accents + `accentsByStaff` for non-grace accents), hairpins widened to `[26, 124]`, and per-staff normalized `techniquesByStaff` (`pizz.`/`pizz`/`pizzicato` vs. `arco`/`coll'arco`/`col arco`).
  - Fix `activeDynamicVel` to break only on `cmp > 0`, restrict `dynamicAtOrNear` to `!strictAfter` so `p < fp` ramps cleanly, and allow `strictAfter` at hairpin start so `fp < f` starts at `54`.
  - Add `TimbrePresetID score.TimbrePresetID` (`json:"timbrePresetId,omitempty"`) to `TimedEvent` in `playback.go`; delegate velocity and technique resolution to `expressionTables` methods so `playback.go` stays `<= 500` lines.
  - Ensure `fp`/`sfp` set `EndVelocity = 54` (+ humanize) outside hairpins, ornaments spike slice `0` only, grace notes check only `accentsByStepEvent`, and `arco` emits `"bowed-strings"` only when the part's `BasePresetID == "pizzicato-strings"` (otherwise `""`).
- **Verification Focus:** Add comprehensive tests in `expression_playback_test.go` covering `AC-1` through `AC-6`, run `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check`, and confirm `check:playback-sfz-fp-and-pizz-arco` passes in `./scripts/goal-expressive-directions-oracle.sh`.

### Wave 1B — `domains/musicxml-core/`

- **Owned Paths:** `pkg/core/musicxml/directions.go` (new), `pkg/core/musicxml/export.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/import_measure.go`, `pkg/core/musicxml/import_types.go`, `pkg/core/musicxml/reconcile.go`, `pkg/core/musicxml/expression_test.go`.
- **Implementation Contract:**
  - Create `directions.go` (zero `float32`/`float64` anywhere in code, strings, or comments) with `sanitizeDirectionText` (trim, skip blank, 120-rune safe truncation), `parseDirectionPlacement` (`above`/`below` case-insensitive), and deterministic `classifyWordsDirection` (`technique`, `tempo`, `expression`).
  - Clean up dead coercion branches in `import_types.go:mapXMLDynamic` (keeping `pppp+`, `ffff+`, `sffz`/`sff`, `sfpp`, `rf`/`rfz`, unknown coercions) and add `Rehearsals []string` and `Words []string` to `xmlDirectionType`.
  - Extract `placement` from `item.Attrs` in `import.go` before `wrapXML`, decode `<rehearsal>` and `<words>` in document order into per-staff `pendingDirs [][]pendingDirection` on `staffPendingSpans` (`import_measure.go`), attach via `Span.Normalize()` on `attachToPitchedNote`, and flush unanchored directions in `flushMeasure` with `WarnUnclosedSpan` (`Element: "direction"`).
  - Add `dirsAtEvent` indexing and `writeTextDirectionXML` in `export.go` emitting `<direction placement="above|below">` with `xml.EscapeText` and multi-staff `<staff>`, and add `case score.SpanDirection: ok = true` in `reconcile.go:spanReconciler.acceptSpan`.
- **Verification Focus:** Add comprehensive tests in `expression_test.go` covering `AC-7` through `AC-10` plus 16-file corpus regression, keep every non-test file `<= 500` lines, run `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check`, and confirm `check:musicxml-and-dsl-roundtrip` passes in `./scripts/goal-expressive-directions-oracle.sh`.

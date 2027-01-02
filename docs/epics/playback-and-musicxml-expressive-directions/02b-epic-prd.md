# 02b. Epic PRD — `playback-and-musicxml-expressive-directions`

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(pure-Go core playback and MusicXML domains; WASM contracts, Verovio MEI engraving, Web Audio, and Editor UI wait for Epics 3–5)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `playback-core` (`pkg/core/playback`) and `musicxml-core` (`pkg/core/musicxml`)  
> **Research Council Roster:** Product Manager, Software Architect, Playback Compiler Architect, MusicXML Interop Specialist, Go Core Purity Reviewer

---

## In Three Sentences

Today sudden accents stay loudly latched forever, mid-piece plucked string markings have no effect on playback, and MusicXML export drops every score text direction. This second vertical epic completes the pure Go core by teaching playback to realize sudden accents and plucked string switches while teaching MusicXML export and import to preserve all thirteen dynamics and four direction categories losslessly. Existing score files, rehearsal links, and corpus fixtures stay compatible, while browser engraving, Web Audio, and inline editors wait for later epics.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Epic** | Vertical Epic 2 of `expressive-directions-and-director-notes` (3/11 to 5/11 checks, 45.45%) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false` |
| **Playback Dynamics** | Two-table sustaining vs. accent model, `ppp..fff` clamp bounds (`26..124`) |
| **Mid-Piece Timbre** | Optional `TimedEvent.timbrePresetId` override toggled by `pizz.` and `arco` |
| **MusicXML Round-Trip** | Lossless 13 dynamics, `<words>`/`<rehearsal>` export, import, placement, reconcile |
| **Out of Scope** | `pkg/core/score`, `pkg/core/dsl`, WASM, TypeScript, Web UI, protected paths |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

In goal `expressive-directions-and-director-notes`, Epic 1 landed the 13-token dynamic vocabulary and score text directions in `pkg/core/score`, lifting the oracle to **3 of 11** checks (`27.27%`). Four concrete core-engine gaps now block downstream WASM, engraving, and Web Audio epics:

1. **Accent dynamics latch permanently:** The playback expression builder records every dynamic into one sustaining timeline. As a result, `sfz`, `sf`, and `fz` stay latched at `114` forever, while `fp` and `sfp` stay latched at `108` instead of settling to `p` (`54`).
2. **Hairpin clamp bounds exclude extreme dynamics:** Fallback hairpin targets still clamp to `pp..ff` (`[38, 116]`) instead of `ppp..fff` (`[26, 124]`).
3. **No mid-piece technique timbre switching:** `TimedEvent` has no per-event timbre override field, so string technique directions like `pizz.` and `arco` cannot switch playback between plucked and bowed presets.
4. **MusicXML drops score text directions:** The exporter ignores direction spans, the importer discards `<words>`, `<rehearsal>`, and `<direction placement>`, and the span reconciler drops any direction span on sight.

### Concrete Worked Example (String Quartet Rehearsal & Round-Trip)

1. **Set sustaining and accent dynamics:** Arranger "Sari" writes eight quarter notes across two bars for Violin I, marking bar 1 beat 1 as `p` (`54`), beat 2 as `sfz`, and beat 4 as `fp`.
2. **Compile expressive velocities:** The playback compiler emits beat 1 at `54`, spikes beat 2 to `114` without altering the active level, returns beat 3 to `54`, spikes beat 4 to `108` with an `endVelocity` of `54`, and settles subsequent notes to `54` until `mf` overrides it.
3. **Switch string technique mid-piece:** Sari marks bar 2 beat 1 with technique `"pizz."` and beat 3 with `"arco"`. Compiled events on beats 1–2 carry `timbrePresetId: "pizzicato-strings"`, while beat 3 clears the override so playback returns to the violin's default bowed preset.
4. **Export and re-import MusicXML:** Sari adds `"dolce"` below beat 2 and co-locates `"rit."` and rehearsal mark `"A"` above beat 3, then exports to MusicXML 4.0 and imports the XML back.
5. **Verify zero-loss round-trip:** All four dynamics (`sfz`, `fp`, `ppp`, `fff`) return with zero downgrade warnings, and all five directions (`pizz.`, `dolce`, `rit.`, `A`, `arco`) return with their original categories, text, and placements intact.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 2 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Ensemble Arranger ("Sari")** | Score authoring & exchange | Audition accents and plucked strings; exchange XML cleanly | Realistic `sfz`/`fp`/`pizz.` playback and lossless MusicXML |
| **Web & Audio Engineer ("Bima")** | Epics 3–5 WASM / Web Audio | Consume deterministic per-event timbre overrides | Clean `TimedEvent.timbrePresetId` contract with zero bloat |

### North-Star Measurable Exit Criteria

1. **Expressive Playback (`playback-core`):** `pkg/core/playback` delivers non-latching `sfz`/`sf`/`fz` spikes, `fp`/`sfp` spike-then-settle (`velocity` + `endVelocity`), `ppp..fff` hairpin bounds (`[26, 124]`), and repeat-unrolled `pizz.`/`arco` `TimedEvent.timbrePresetId` overrides.
2. **Lossless MusicXML (`musicxml-core`):** `pkg/core/musicxml` round-trips all 13 canonical dynamics with zero downgrade warnings and all 4 direction categories with placement, XML escaping, co-location, and reconciliation preserved.
3. **Purity, Corpus & Frozen Oracle:** `go test -race -count=1 ./pkg/core/...`, `bizwf ontology check`, corpus fixture validation, and `./scripts/goal-expressive-directions-oracle.sh` pass (`>= 5/11` checks, `BIZWF_ORACLE_METRIC >= 45.45`).

---

## 2. Research Council Decisions (Resolving All 6 Challenges + 10 Discovered Traps)

Every decision below was verified against `pkg/core/playback/**`, `pkg/core/musicxml/**`, `pkg/core/score/{direction.go,span.go,timbre_catalog.go}`, `pkg/core/purity_test.go`, `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, and all 16 fixtures in `testdata/corpus/**`.

### Decision 1 (Challenge #1 + Traps A–E): Two-Table Sustaining vs. Accent Playback Model

Replace the single-table dynamic lookup in `pkg/core/playback/expression.go` with a cohesive `expressionTables` structure that reuses `score.DynamicLevel` helpers (`IsSustaining`, `IsAccent`, `SettleLevel`, `ResolveAttackVelocity`, `Velocity`) without duplicating token logic.

- **Sustaining timeline with strict-after settle (`dynPoint.strictAfter` — Trap A):**
  - Sustaining dynamics (`ppp..fff`) append `{beat: onset, velocity: lvl.Velocity(), strictAfter: false}`.
  - Settle accents (`fp`, `sfp`) append `{beat: onset, velocity: settle.Velocity(), strictAfter: true}` (velocity `54`) so the settle takes effect strictly *after* the accent's own onset.
  - Sort per-staff `[]dynPoint` with `sort.SliceStable` by `beat` ascending, ordering `!strictAfter` before `strictAfter` on equal beats.
  - **Loop-break guard:** `activeDynamicVel(beat, list)` matches `cmp < 0 || (cmp == 0 && !d.strictAfter)` and breaks **only** on `cmp > 0` so a same-beat `strictAfter` entry never short-circuits a same-beat sustaining entry.
- **Hairpin interaction & clamp bounds (Trap B):**
  - `dynamicAtOrNear(endBeat, sList)` matches **only** `!d.strictAfter` points so `p < fp` and `p < sfz` never flatten onto a `54` settle point and instead ramp cleanly before the accent spikes.
  - Hairpin `startVel` uses `activeDynamicVelForHairpinStart(startBeat, sList)` (which includes `strictAfter: true` at `cmp <= 0`) so `fp < f` starts its wedge at `p` (`54`) and crescendos to `102`.
  - Widen `clampDynVelocity` from `[38, 116]` to `[score.DynPPP.Velocity(), score.DynFFF.Velocity()]` (`[26, 124]`). Zero existing tests break.
- **Two-tier accent keying & grace-note isolation (Trap D):**
  - Store `accentsByStepEvent` (`map[stepEventKey]score.DynamicLevel`) for every accent span (including grace-anchored) and `accentsByStaff` (`map[string][]accentPoint`) for non-grace accent spans only (`!t.event.IsGrace()`).
  - Non-grace pitched events query written `pos` (not grace-shifted `noteStart`), checking `accentsByStepEvent` first and falling back to `accentsByStaff` at `pos` so multi-voice simultaneous attacks and rest-anchored staff accents work cleanly.
  - Grace notes check **only** `accentsByStepEvent`, preventing a host note's `sfz` from double-spiking a leading grace note that shares `onsetBeat`.
- **`EndVelocity` & ornament non-double-spiking (Traps C & E):**
  - Outside hairpins, `sfz`/`sf`/`fz` set `endVel = startVel`; `fp`/`sfp` set `startVel = clampVelocity(lvl.ResolveAttackVelocity(baseVel) + prof.velocityDelta())` and `endVel = clampVelocity(settle.Velocity() + humanizeDelta)` (`54`), giving Web Audio genuine forte-to-piano decay on sustained or tied `fp` notes.
  - Inside hairpins, `endVel` continues using `resolveVelocityAt(totalEnd, ..., true)` plus articulation and humanize deltas.
  - On accented ornamented notes (`ornRealizer.subdivide`), only slice `0` receives the accent spike; slices `1..N-1` evaluate hairpin, `fp` settle (`54`), or sustaining `baseVel` without re-spiking.
  - Tied continuations are skipped as today (never re-articulated), while `fp` on a continuation or rest still registers its `strictAfter` settle point; repeat/volta unrolling works automatically via `stepsByEventID`.

#### Dynamic Realization Matrix (`pkg/core/playback`)

| Marking | Attack Velocity (`Velocity`) | Tail (`EndVelocity`, no hairpin) | Sustaining After Onset |
| :--- | :--- | :--- | :--- |
| **`ppp..fff`** | `lvl.Velocity()` (`26..124`) | Same as `Velocity` | Latches at `lvl.Velocity()` |
| **`sfz`, `sf`, `fz`** | `max(active+28, 114)` clamped `[1..127]` | Same as `Velocity` | Unchanged (non-latching) |
| **`fp`, `sfp`** | `max(active+22, 108)` clamped `[1..127]` | `54` (`p`, + humanize) | Settles to `54` (`p`) |

### Decision 2 (Challenge #2): Mid-Piece `pizz.` / `arco` Timbre Switching

Add an optional per-event timbre override field on `TimedEvent` in `pkg/core/playback/playback.go` while leaving `instrument.go` and `pkg/core/score` untouched.

- **Wire contract:** Add `TimbrePresetID score.TimbrePresetID` with tag `json:"timbrePresetId,omitempty"` directly after `Instrument` on `TimedEvent`. Using `score.TimbrePresetID` matches `PartTimbrePlan.BasePresetID` and keeps existing JSON byte-identical for scores without `pizz.`/`arco`.
- **Canonical preset values:**
  - Default (no active switch): `""` (omitted in JSON).
  - Active `pizz.`: `"pizzicato-strings"` (verified canonical entry in `pkg/core/score/timbre_catalog.go`).
  - Active `arco`: `""` (reverts to the part's `PartTimbrePlan`, preserving custom or shaped presets) — **except** when `partTimbres[pIdx].BasePresetID == "pizzicato-strings"`, in which case `arco` emits `"bowed-strings"`.
- **Token normalization & scope:**
  - Filter strictly to `sp.Kind == score.SpanDirection && sp.Category == score.DirectionTechnique`.
  - Normalize via `strings.TrimRight(strings.ToLower(strings.TrimSpace(sp.Text)), ".,:;!")`.
  - Match `pizz` and `pizzicato` to `pizzicato-strings`; match `arco`, `coll'arco`, and `col arco` to `arco`; ignore all other technique text (such as `con sord.` or `trem.`) without altering state.
  - Track per-staff (`techniquesByStaff`) along the repeat-unrolled timeline using `sort.SliceStable` for deterministic co-located tie-breaking; apply on any part role (so vocal/demo scores work too) while keeping `TimedEvent.Instrument` unchanged; propagate to pitched notes, chords, tied chains, rest-anchored transitions, grace notes, and ornament slices.

### Decision 3 (Challenge #3 + Traps 3 & 4): 13-Token Dynamics & Multi-Direction Import Buffering

Keep all 13 canonical dynamics lossless across MusicXML export/import and buffer co-located text directions cleanly per staff in `pkg/core/musicxml`.

- **13-token dynamic cleanup (`import_types.go:mapXMLDynamic`):**
  - All 13 canonical tokens already return `(lvl, false)` via `lvl.IsValid()` with zero `WarnDynamicCoerced`.
  - Remove unreachable coercion branches (`ppp`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`) and refine retained coercions: `pppp`/`ppppp`/`pppppp` to `DynPPP`, `ffff`/`fffff`/`ffffff` to `DynFFF`, `sffz`/`sff` to `DynSFZ`, `sfpp` to `DynSFP`, `rf`/`rfz` to `DynF`, and unknown tags to `DynMF` (keeping `codec_test.go`'s `<rfz/>` warning test green).
- **Multi-child `<direction-type>` decoding (Trap 4):**
  - Expand `xmlDirectionType` with `Rehearsals []string` (`xml:"rehearsal"`) and `Words []string` (`xml:"words"`).
  - Iterate `dir.DirectionTypes`, `dt.Rehearsals`, and `dt.Words` in document order while preserving existing `Dynamics`, `Wedge`, and `Sound.Tempo` handling.
- **Per-staff slice buffering (`staffPendingSpans` — Trap 3):**
  - Plain rests are discarded and re-minted during `NormalizeGaps`, and grace notes return before span attachment.
  - Store `pendingDirs [][]pendingDirection` per staff (a slice, never a single pointer) so co-located directions (such as `rit.` + `A` or `Allegro` + `dolce`) attach in document order on `attachToPitchedNote` via `Span.Normalize()` without overwriting each other or leaking across staves.
  - In `flushMeasure`, drop any unanchored `pendingDirs` with `WarnUnclosedSpan` (`Element: "direction"`).

### Decision 4 (Challenge #4 + Trap 5): Deterministic `<words>` Classifier & Text Sanitization

Keep MusicXML output 100% standard MusicXML 4.0 (zero custom attributes): export `rehearsal` via `<rehearsal>` and `technique`, `expression`, and `tempo` via `<words>`, using a pure stdlib classifier in `pkg/core/musicxml/directions.go` on import.

- **Sanitization (Trap 5 — empirically verified in corpus):**
  - Trim leading and trailing whitespace (`strings.TrimSpace`). Silently skip blank or whitespace-only `<words>` / `<rehearsal>` with zero warnings (handling real blank `<words></words>` in `handel-lascia-chio-pianga.mxl`).
  - If trimmed text exceeds `score.MaxDirectionTextRunes` (`120` UTF-8 runes), truncate cleanly on rune boundaries (`[]rune`) and re-trim so `Score.Validate()` never fails on long prose.
- **Deterministic `<words>` classification rules:**
  - Lowercase and strip trailing `.,;:` from the full string and leading tokens via `strings.Fields`.
  - **`DirectionTechnique`:** Matches canonical technique tokens or prefixes (`pizz`, `pizzicato`, `arco`, `con sord`, `senza sord`, `sul pont`, `sul tasto`, `col legno`, `trem`, `tremolo`, `div`, `divisi`, `unis`, `unisono`, `ord`, `ordinario`, `nat`, `naturale`, `mute`, `muted`, `open`, `solo`, `tutti`, `a2`, `a 2`, `harm`, `harmonic`, `harmonics`, `flageolet`, `spicc`, `spiccato`, `una corda`, `tre corde`, `l.h`, `r.h`, `m.g`, `m.d`, `ped`).
  - **`DirectionTempo`:** Matches canonical tempo modifiers or headings (`rit`, `ritard`, `ritardando`, `riten`, `ritenuto`, `rall`, `rallentando`, `accel`, `accelerando`, `stringendo`, `allarg`, `allargando`, `rubato`, `a tempo`, `tempo i`, `tempo primo`, `in tempo`, `l'istesso tempo`, `piu mosso`, `più mosso`, `meno mosso`, `piu lento`, `più lento`, `meno lento`, `poco rit`, `molto rit`, `poco accel`, `molto accel`, `poco rall`, `poco piu lento`, `poco più lento`), prefix `tempo `, or leading Italian tempo word (`grave`, `largo`, `larghetto`, `lento`, `adagio`, `adagietto`, `andante`, `andantino`, `moderato`, `allegretto`, `allegro`, `vivace`, `vivo`, `presto`, `prestissimo`, `maestoso`).
  - **`DirectionExpression`:** Fallback for all remaining `<words>` (such as `dolce`, `espressivo`, `cantabile`, `risoluto`, `con passione`, `cresc.`, `dim.`, `sempre`, `mezza voce`).

### Decision 5 (Challenge #5 + Trap 6): `spanReconciler` & Full Corpus Zero-Regression

- **Reconciler support (`pkg/core/musicxml/reconcile.go` — Trap 6):**
  - Add `case score.SpanDirection: ok = true` to `spanReconciler.acceptSpan`. Existing pre-switch checks already enforce non-empty unique `SpanID`, `sp.Validate()`, and live `StartEventID` belonging to `sp.StaffID`, while allowing multiple co-located directions on the same event (matching `score.SpanIntegritySpec`).
- **Empirical 16-file corpus verification:**
  - `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl` have zero `<words>`/`<rehearsal>` (zero change).
  - `weber-concertino-clarinet.mxl` gains lossless `fz`/`ppp` dynamics and imports 20 anchored `<words>` (including co-located `Allegro` + `dolce`), dropping 3 trailing/all-rest `<words>` cleanly with `WarnUnclosedSpan`.
  - Zero-warning corpus guards stay green: `bach-bwv101.7.mxl` has zero `<words>`, and `mozart-k545-mvt1-expo.mxl`'s single `<words>Allegro</words>` attaches to staff 1 with zero warnings.
  - `schumann-op41no1-mvt2.mxl` automatically imports real `pizz.`/`arco` technique directions and `fp`/`sf` dynamics cleanly.

### Decision 6 (Challenge #6 + Traps 1 & 2): Placement Preservation & Safe XML Escaping

- **Attribute-preserving placement decode (`import.go` — Trap 1):**
  - `wrapXML("direction", item.Inner)` discards `item.Attrs`, so `xml:"placement,attr"` on `xmlDirection` would always decode empty.
  - Extract `placement := parseDirectionPlacement(attrValue(item.Attrs, "placement"))` directly from `item.Attrs` (matching `"above"`/`"below"` case-insensitively; otherwise `""` so `Span.Normalize()` fills `Category.DefaultPlacement()`).
- **Escaped export with placement (`export.go` — Trap 2):**
  - Index `dirsAtEvent := make(map[string][]score.Span)` in `s.Spans` order and emit right before `writeNoteXML` for `ev.EventID`.
  - Add `writeTextDirectionXML` emitting `<direction placement="above|below"><direction-type><rehearsal|words>...</rehearsal|words></direction-type>[<staff>N</staff>]</direction>\n` using `sp.EffectivePlacement()` and `xml.EscapeText` (preventing broken XML on `&`, `<`, `>` such as Monteverdi's `gì<Lar`).
  - Leave `writeDirectionXML` unchanged for `<dynamics>` and `<wedge>` so existing `<staff>` assertions remain green.

### Decision 7 (Purity, Craft Ceilings & Zero Cross-Layer Churn)

- **Flat package layout & 500-LOC file ceiling:** Both `pkg/core/playback/playback.go` (460 LOC) and `pkg/core/musicxml/import_measure.go` (473 LOC) sit near 500 LOC. Keep new playback expression helpers in `pkg/core/playback/expression.go` and new MusicXML direction helpers in `pkg/core/musicxml/directions.go` (never create subpackages, which `purity_test.go` forbids).
- **Float bans & oracle scanner trap:** Keep zero `float32`/`float64` anywhere in non-test `pkg/core/musicxml/*.go` — including string literals and block comments, because the oracle's scanner strips only `//` line comments. Add zero new float fields to any struct in `pkg/core/playback/*.go`.
- **Zero CLI/WASM production churn:** Confirmed `cmd/jiwa-cli/main.go` and `cmd/jiwa-wasm/protocol.go` delegate directly to `DefaultPlaybackCompiler` and `MusicXMLCodec`, serializing `TimedEvent.timbrePresetId` and `SpanDirection` with zero edits required.

---

## 3. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `playback-core` | Realize `ppp..fff`, non-latching `sfz`/`sf`/`fz`, and `fp`/`sfp` spike-then-settle dynamics |
| **US-2** | **P0** | `playback-core` | Switch `TimedEvent.timbrePresetId` mid-piece via `pizz.` and `arco` technique directions |
| **US-3** | **P0** | `musicxml-core` | Export and import all 13 canonical dynamics with zero downgrade warnings |
| **US-4** | **P0** | `musicxml-core` | Export, import, classify, escape, and reconcile all 4 `SpanDirection` categories with placement |
| **US-5** | **P0** | Both domains | Pass purity, ontology, 16-file corpus regression, and frozen goal oracle gates (`>= 5/11`) |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass/fail and defines the black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — `ppp`/`fff` Velocities & Hairpin Clamp Bounds):** Compiling sustaining `ppp` and `fff` emits velocities `26` and `124`. Fallback hairpins without an explicit target clamp within `[26, 124]` (`ppp..fff`), allowing a diminuendo from `pp` (`38`) to reach `26` and a crescendo from `ff` (`116`) to reach `124`.
- **AC-2 (US-1 — `sfz`/`sf`/`fz` Non-Latching Spikes):** Placing `sfz`, `sf`, or `fz` on an event spikes that event's `Velocity` via `ResolveAttackVelocity(activeVel)` (e.g., from `p` = `54` to `114`, and `endVelocity` = `114` outside hairpins) without altering the sustaining dynamic for subsequent notes (which return to `54`).
- **AC-3 (US-1 — `fp`/`sfp` Spike-Then-Settle & Hairpin Composition):** Placing `fp` or `sfp` spikes the anchored event's `Velocity` via `ResolveAttackVelocity(activeVel)` (e.g., `108` from `p`, `127` from `ff`), sets `EndVelocity` to `54` (`p`) outside hairpins, and settles subsequent events to `54` until overridden. Furthermore, `p < fp` ramps upward before spiking (never flattens to `54`), and `fp < f` starts its hairpin at `54` and ramps to `102`.
- **AC-4 (US-1 — Multi-Voice, Grace, Ornament, Tied & Repeat Isolation):** An accent on a host note spikes simultaneous chord tones and same-beat voice attacks on that staff without double-spiking a leading grace note. On an ornamented note, only slice `0` spikes while slices `1..N-1` do not re-spike. Tied continuations do not re-articulate, rest-anchored `fp` settles later notes to `54`, and repeated/volta sections re-evaluate deterministically.
- **AC-5 (US-2 — Mid-Piece `pizz.`/`arco` Timbre Override):** `TimedEvent` serializes `timbrePresetId` (`omitempty`). Technique `pizz.`/`pizz`/`pizzicato` (case-insensitive, punctuation-tolerant) sets `timbrePresetId: "pizzicato-strings"` on anchored and subsequent notes on that staff; `arco`/`coll'arco` clears `timbrePresetId` (omitted in JSON) for standard parts, or sets `"bowed-strings"` if the part's `BasePresetID` is `"pizzicato-strings"`. Scores without `pizz.`/`arco` omit `timbrePresetId` byte-identically.
- **AC-6 (US-2 — Technique Scope, Propagation & Non-Interference):** Non-technique categories (`expression`, `tempo`, `rehearsal`) and unrelated technique text (`con sord.`, `trem.`) never toggle `timbrePresetId`. `pizz.`/`arco` work on any part role without mutating `TimedEvent.Instrument`, stay staff-scoped on multi-staff parts, work when anchored to rests, propagate to grace notes and ornament slices, and follow repeat/volta unrolling.
- **AC-7 (US-3 — Lossless 13-Dynamic MusicXML Round-Trip):** Exporting and re-importing all 13 canonical dynamics (`ppp..fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`) preserves every token identically with zero `WarnDynamicCoerced` warnings. Unsupported markings (`pppp`, `ffff`, `sffz`, `sfpp`, `rf`, `rfz`, unknown) still emit `WarnDynamicCoerced` and coerce deterministically (`codec_test.go` remains green).
- **AC-8 (US-4 — `SpanDirection` MusicXML Export, XML Escaping & Placement):** Exporting `SpanDirection` emits `<direction placement="above|below">` with `<rehearsal>` for `rehearsal` and `<words>` for `technique`, `expression`, and `tempo`, XML-escapes special characters (`&`, `<`, `>`), emits `<staff>N</staff>` on multi-staff parts, and preserves explicit `placement` overrides on round-trip (reading `placement` from `item.Attrs`, not lost inside `wrapXML`).
- **AC-9 (US-4 — Co-Located Multi-Direction Import & Deterministic Classification):** Importing multiple `<words>`/`<rehearsal>` elements before one pitched note (e.g., `rit.` + `A`, or `Allegro` + `dolce`) preserves every direction in document order without overwriting. Deterministic classification round-trips `("technique", "pizz.")`, `("technique", "arco")`, `("expression", "dolce")`, `("tempo", "rit.")`, and `("rehearsal", "A")` accurately.
- **AC-10 (US-4 — Sanitization, Flushing & `spanReconciler` Support):** Blank or whitespace-only `<words>`/`<rehearsal>` are silently ignored with zero warnings; texts exceeding `120` UTF-8 runes truncate cleanly on rune boundaries; unanchored end-of-measure directions drop with `WarnUnclosedSpan` (`Element: "direction"`). `spanReconciler` accepts valid `SpanDirection` spans (including co-located directions) and drops invalid or orphaned ones cleanly.
- **AC-11 (US-5 — Purity, Ontology, File Ceilings & Zero Regressions):** `go test -race -count=1 ./pkg/core/...` and `bizwf ontology check --repo .` pass with stdlib-only imports, zero cross-imports between `playback` and `musicxml`, zero `float32`/`float64` in non-test `pkg/core/musicxml/*.go` (including strings and comments), zero new float fields in `pkg/core/playback`, flat package layout, and zero edits to forbidden or protected paths.
- **AC-12 (US-5 — Corpus Compatibility & Frozen Goal Oracle Gate):** All corpus fixtures (`bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `weber-concertino-clarinet.mxl`, plus existing zero-warning corpus tests) import, validate, and compile playback with zero regressions. Running `./scripts/goal-expressive-directions-oracle.sh` passes `check:playback-sfz-fp-and-pizz-arco` and `check:musicxml-and-dsl-roundtrip` alongside all 3 Epic 1 checks (`>= 5/11`, `BIZWF_ORACLE_METRIC >= 45.45`).

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`playback-core`** | `pkg/core/playback/{expression.go,playback.go,expression_playback_test.go}` | Two-table sustaining/accent model, `ppp..fff` clamps, `TimbrePresetID`, `pizz.`/`arco` timeline |
| **`musicxml-core`** | `pkg/core/musicxml/{export.go,import.go,import_measure.go,import_types.go,reconcile.go,directions.go,expression_test.go}` | 13-dynamic cleanup, `<words>`/`<rehearsal>` export/import/classifier, `placement`, `spanReconciler` |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | `goal-expressive-directions-oracle.sh` | `>= 5/11` (`>= 45.45%`) | Zero regression on Checks 1, 2, 5 |
| **Core Purity** | `purity_test.go` + `bizwf ontology check` | Zero floats in `musicxml` | Zero float tokens in code, strings, comments |
| **Determinism** | Playback JSON, XML output, Warning sort | Byte-identical across runs | Zero map-iteration order dependence |
| **Concurrency** | `go test -race -count=1 ./pkg/core/...` | `100%` pass | `0` races or flaky tests |
| **Craft Hygiene** | Non-test Go file size | `<= 500` LOC per file | Flat 8-domain layout, `<= 4` interface methods |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Keep `pkg/core/playback` and `pkg/core/musicxml` 100% Go stdlib-only (using `encoding/xml`, `strings`, `sort`, `unicode/utf8`; zero `regexp`, zero external XML/audio libraries) so native CLI and browser WASM share one compact, deterministic binary.
- **Stateless & Reproducible (12-Factor):** Both `DefaultPlaybackCompiler.Compile` and `MusicXMLCodec.{Export,Import}` remain pure snapshot transformations with zero filesystem, clock, network, or global mutable state and zero changes to `go.mod`.

### Explicit Out-of-Scope & Protected Path Guardrails

- **Deferred to Vertical Epics 3–5:** Changes to `pkg/core/score` or `pkg/core/dsl` (completed in Epic 1), WASM rebuild and TypeScript contracts (`cmd/jiwa-wasm`, `web/src/contracts`), Verovio MEI `<dynam>`/`<dir>`/`<tempo>`/`<reh>` engraving (`web/src/engraver`), Web Audio mid-piece `timbrePresetId` switching (`web/src/playback`), and Arrange/Rehearse/Multi-part Timbre UI and Playwright E2E (`web/src/editor`, `web/e2e`).
- **Forbidden / Protected Paths (Never Modify):** `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

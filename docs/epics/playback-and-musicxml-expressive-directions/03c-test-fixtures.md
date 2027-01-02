# 03c. Independent Test Plan & Fixtures — `playback-and-musicxml-expressive-directions`

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Oracle)  
> **Authoritative Upstream Contract:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:expressive-directions-and-director-notes`; goal `approved_by: human`)  
> **Bounded Domains:** `playback-core` (`pkg/core/playback`) and `musicxml-core` (`pkg/core/musicxml`)  
> **Flags:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md` and `AGENTS.md` without reading any implementation files in `pkg/`, `cmd/`, `internal/adapters/*`, or `src/*`.

---

## 1. Test Baseline Fixture Conventions & Verification Oracles

Unless a case overrides IDs, fixtures use this deterministic minimal score (`QUARTET_MIN`):

| Symbol | Value | Role |
| :--- | :--- | :--- |
| `m1`, `m2` | `MeasureID` | Bar 1 and Bar 2 in 4/4 (`MeasureMap`) |
| `p1` | `PartID` | Violin I (default `BasePresetID: "bowed-strings"`, staff `st1`) |
| `p2` | `PartID` | Piano / two-staff part (`st2a`, `st2b`) for staff-scoping & `<staff>N</staff>` checks |
| `p_pizz` | `PartID` | Part whose `BasePresetID` is `"pizzicato-strings"` (for `arco` revert check) |
| `p_vox` | `PartID` | Vocal part (for role-agnostic `pizz.`/`arco` check) |
| `e1..e4` | `EventID` | Quarter notes on `st1` in `m1` (beats 1, 2, 3, 4) |
| `e5..e8` | `EventID` | Quarter notes on `st1` in `m2` (beats 1, 2, 3, 4) |
| `e_rest` | `EventID` | Rest event used for rest-anchored dynamic/technique tests |
| `e_grace` | `EventID` | Leading grace note sharing `onsetBeat` with its host pitched note |
| `e_orn` | `EventID` | Ornamented note subdivided by the ornament realizer into slices `0..N-1` |
| `e_tie1`, `e_tie2` | `EventID` | Tied note pair (`e_tie2` is the continuation) |

### Canonical Verification Oracle Commands (for `SEiT`)

```bash
# Oracle 1: Full pure-Go core test suite with race detector
go test -race -count=1 ./pkg/core/...

# Oracle 2: Targeted playback, musicxml, and static purity suites
go test -race -count=1 ./pkg/core/playback/... ./pkg/core/musicxml/... ./pkg/core -run 'TestStaticCorePurity'

# Oracle 3: Ontology conformance check (docs/ontology.cue unmodified)
bizwf ontology check --repo .

# Oracle 4: Frozen goal oracle (>= 5/11 checks, BIZWF_ORACLE_METRIC >= 45.45)
./scripts/goal-expressive-directions-oracle.sh

# Oracle 5: Static forbidden float-token scan in musicxml (includes strings & block comments)
! grep -rnE '\bfloat(32|64)\b' pkg/core/musicxml --include='*.go' --exclude='*_test.go'

# Oracle 6: Protected-path immutability & 500-LOC non-test Go file ceiling
git diff --name-only -- docs/ontology.cue scripts/goal-expressive-directions-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum
wc -l pkg/core/playback/*.go pkg/core/musicxml/*.go | grep -v '_test.go'
```

---

## 2. Acceptance Criteria Coverage Matrix (`AC-1` – `AC-12`)

| AC | Story | Primary Fixture Section | Verification Oracle(s) |
| :--- | :---: | :--- | :--- |
| `AC-1` | US-1 | Section 3.1 (`ppp`/`fff` Velocities & Hairpin Clamps) | Oracle 1, Oracle 2, Oracle 4 |
| `AC-2` | US-1 | Section 3.2 (`sfz`/`sf`/`fz` Non-Latching Spikes) | Oracle 1, Oracle 2, Oracle 4 (`check:playback-sfz-fp-and-pizz-arco`) |
| `AC-3` | US-1 | Section 3.3 (`fp`/`sfp` Spike-Then-Settle & Hairpin Composition) | Oracle 1, Oracle 2, Oracle 4 (`check:playback-sfz-fp-and-pizz-arco`) |
| `AC-4` | US-1 | Section 3.4 (Multi-Voice, Grace, Ornament, Tied & Repeat Isolation) | Oracle 1, Oracle 2 |
| `AC-5` | US-2 | Section 3.5 (Mid-Piece `pizz.`/`arco` Timbre Override & JSON Contract) | Oracle 1, Oracle 2, Oracle 4 (`check:playback-sfz-fp-and-pizz-arco`) |
| `AC-6` | US-2 | Section 3.6 (Technique Scope, Propagation & Non-Interference) | Oracle 1, Oracle 2 |
| `AC-7` | US-3 | Section 3.7 (Lossless 13-Dynamic MusicXML Round-Trip & Coercions) | Oracle 1, Oracle 2, Oracle 4 (`check:musicxml-and-dsl-roundtrip`) |
| `AC-8` | US-4 | Section 3.8 (`SpanDirection` Export, XML Escaping & Placement) | Oracle 1, Oracle 2, Oracle 4 (`check:musicxml-and-dsl-roundtrip`) |
| `AC-9` | US-4 | Section 3.9 (Co-Located Multi-Direction Import & Classifier) | Oracle 1, Oracle 2, Oracle 4 (`check:musicxml-and-dsl-roundtrip`) |
| `AC-10` | US-4 | Section 3.10 (Sanitization, Flushing & `spanReconciler`) | Oracle 1, Oracle 2 |
| `AC-11` | US-5 | Section 3.11 (Purity, Ontology, File Ceilings & Protected Paths) | Oracle 1, Oracle 2, Oracle 3, Oracle 5, Oracle 6 |
| `AC-12` | US-5 | Section 3.12 (Corpus Regression & Frozen Goal Oracle Gate) | Oracle 1, Oracle 4 |

---

## 3. Detailed Test Fixtures & Mutant-Killing Cases

### 3.1 `AC-1` — `ppp`/`fff` Velocities & Hairpin Clamp Bounds (`US-1`)

#### Deterministic Input Payload & Expected Output

Fixture `FX-AC1-EXTREMES`: `QUARTET_MIN` with `humanize=false`, `articulationDelta=0`:
- `m1`: `e1` has `dyn=ppp`; `e2` has `dyn=pp` with hairpin `diminuendo` (`e2..e4`, no explicit end dynamic).
- `m2`: `e5` has `dyn=ff` with hairpin `crescendo` (`e5..e7`, no explicit end dynamic); `e8` has `dyn=fff`.

| Event | Expected `Velocity` | Rationale |
| :--- | :---: | :--- |
| `e1` (`ppp`) | `26` | Canonical `DynPPP.Velocity()` |
| `e2` (`pp`, dim start) | `38` | Canonical `DynPP.Velocity()` |
| `e4` (dim end, fallback target) | `>= 26` and `< 38` (reaches `26` when unbounded) | Clamp floor widened from `38` to `26` |
| `e5` (`ff`, cresc start) | `116` | Canonical `DynFF.Velocity()` |
| `e7` (cresc end, fallback target) | `<= 124` and `> 116` (reaches `124` when unbounded) | Clamp ceiling widened from `116` to `124` |
| `e8` (`fff`) | `124` | Canonical `DynFFF.Velocity()` |

#### Boundary / Mutant-Killing Cases

| Case ID | Input | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC1-B1` | Diminuendo starting at `pp` (`38`) with no target dynamic | End velocity drops below `38`, floored at `26` (not clamped to `38`) | Legacy `[38, 116]` lower clamp left in place |
| `AC1-B2` | Crescendo starting at `ff` (`116`) with no target dynamic | End velocity rises above `116`, capped at `124` (not clamped to `116`) | Legacy `[38, 116]` upper clamp left in place |
| `AC1-B3` | Diminuendo starting at `ppp` (`26`) with no target dynamic | Stays at `26` (never drops below `26` or `1`) | Missing lower clamp on fallback hairpin |
| `AC1-B4` | Crescendo starting at `fff` (`124`) with no target dynamic | Stays at `124` (never exceeds `124` in fallback hairpin) | Missing upper clamp on fallback hairpin |

**Oracle:** Oracle 1, Oracle 2, Oracle 4.

---

### 3.2 `AC-2` — `sfz`/`sf`/`fz` Non-Latching Spikes (`US-1`)

#### Deterministic Input Payload & Expected Output

Fixture `FX-AC2-SFZ`: `m1` has `e1=p` (`54`), `e2=<accent>`, `e3` (none), `e4` (none), parameterized over `<accent> ∈ {"sfz", "sf", "fz"}`.

| Event | Expected `Velocity` | Expected `EndVelocity` (no hairpin) | Sustaining State After |
| :--- | :---: | :---: | :---: |
| `e1` (`p`) | `54` | `54` | `54` |
| `e2` (`sfz`/`sf`/`fz`) | `114` | `114` | `54` (unchanged) |
| `e3` (none) | `54` | `54` | `54` |
| `e4` (none) | `54` | `54` | `54` |

#### Boundary / Mutant-Killing Cases

| Case ID | Input | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC2-B1` | `mf` (`86`) on `e1`, `sfz` on `e2`, none on `e3` | `e2.Velocity=114`, `e3.Velocity=86` | Accent latches into sustaining timeline |
| `AC2-B2` | `f` (`102`) on `e1`, `sf` on `e2`, none on `e3` | `e2.Velocity=127` (`min(102+28, 127)`), `e3.Velocity=102` | Constant `114` returned instead of `ResolveAttackVelocity(activeVel)` |
| `AC2-B3` | `mf` (`86`) on `e1` + `fz` on `e2`, then `e3` | `e2.Velocity=114`, `e2.EndVelocity=114`, `e3.Velocity=86` | `fz` mistakenly handled as `fp` settle (`54`) |
| `AC2-B4` | `p` (`54`) + crescendo wedge `e1..e3` with `sfz` on `e3` | `e2` ramps upward from `54` (never flattens to `54` or `114`), `e3` spikes | `dynamicAtOrNear` polluted by accent entry |

**Oracle:** Oracle 1, Oracle 2, Oracle 4 (`check:playback-sfz-fp-and-pizz-arco`).

---

### 3.3 `AC-3` — `fp`/`sfp` Spike-Then-Settle & Hairpin Composition (`US-1`)

#### Deterministic Input Payload & Expected Output

Fixture `FX-AC3-FP`: `m1` has `e1=p` (`54`), `e2=<settleAccent>`, `e3` (none), `e4=mf` (`86`), parameterized over `<settleAccent> ∈ {"fp", "sfp"}`.

| Event | Expected `Velocity` | Expected `EndVelocity` (no hairpin) | Sustaining State After |
| :--- | :---: | :---: | :---: |
| `e1` (`p`) | `54` | `54` | `54` |
| `e2` (`fp`/`sfp`) | `108` | `54` | `54` (settled) |
| `e3` (none) | `54` | `54` | `54` |
| `e4` (`mf`) | `86` | `86` | `86` |

Fixture `FX-AC3-HAIRPIN`:
- **Sub-case A (`p < fp`):** `e1=p` (`54`), crescendo wedge `e1..e3`, `e3=fp`.
- **Sub-case B (`fp < f`):** `e1=fp`, crescendo wedge `e1..e3`, `e3=f` (`102`).
- **Sub-case C (`ff` then `fp`):** `e1=ff` (`116`), `e2=fp`, `e3` (none).

| Sub-case | Key Assertion |
| :--- | :--- |
| `FX-AC3-HAIRPIN-A` (`p < fp`) | `e2.Velocity > 54` (ramps upward; does **not** flatten to `54` settle point), `e3.Velocity` spikes above `e2`, `e3.EndVelocity == 54` |
| `FX-AC3-HAIRPIN-B` (`fp < f`) | `e1.Velocity == 108`, hairpin starts at `p` (`54`), `e2.Velocity` strictly between `54` and `102`, `e3.Velocity == 102` |
| `FX-AC3-HAIRPIN-C` (`ff`, `fp`, none) | `e2.Velocity == 127` (`clamp(116+22, 1, 127)`), `e2.EndVelocity == 54`, `e3.Velocity == 54` |

#### Boundary / Mutant-Killing Cases

| Case ID | Input | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC3-B1` | Same-beat `mf` (`86`) and `fp` on `e1` | `e1.Velocity=108`, `e1.EndVelocity=54`, `e2.Velocity=54` | Loop-break on `cmp >= 0` lets `strictAfter` short-circuit same-beat sustaining entry |
| `AC3-B2` | `fp` on `e1` with no preceding dynamic | `e1.Velocity=108`, `e1.EndVelocity=54`, `e2.Velocity=54` | Missing default active velocity or missing `strictAfter` settle |
| `AC3-B3` | `sfp` on `e1` with humanize delta `h` | `e1.EndVelocity == clamp(54 + h, 1, 127)` | `EndVelocity` left equal to `Velocity` (`108`) outside hairpins |
| `AC3-B4` | `fp` on `e1` inside `p < f` hairpin | `EndVelocity` follows hairpin target at `totalEnd` rather than forcing `54` | Unconditional `EndVelocity = 54` override inside hairpin |

**Oracle:** Oracle 1, Oracle 2, Oracle 4 (`check:playback-sfz-fp-and-pizz-arco`).

---

### 3.4 `AC-4` — Multi-Voice, Grace, Ornament, Tied & Repeat Isolation (`US-1`)

#### Deterministic Input & Expected Output Cases

| Case ID | Fixture Setup | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC4-V1` | Chord on `e1` (`C4`, `E4`, `G4`) with `sfz` on `e1` | All 3 chord pitches emit `Velocity=114`; next beat returns to `54` | Keying accents only to first pitch of chord |
| `AC4-V2` | Two voices on `st1` attacking at beat 1 (`v1: e1`, `v2: e1_v2`), `sfz` on `e1` | Both `e1` and `e1_v2` emit `Velocity=114`; beat 2 returns to `54` | Missing `accentsByStaff` fallback for simultaneous voice attacks |
| `AC4-G1` | Leading grace note `e_grace` before host `e1`, `sfz` anchored to `e1` | `e_grace.Velocity == 54` (NOT spiked); `e1.Velocity == 114` | Grace note querying `accentsByStaff` at shared `onsetBeat` (double-spike bug) |
| `AC4-G2` | Leading grace note `e_grace` before host `e1`, `sfz` anchored directly to `e_grace` | `e_grace.Velocity == 114`; `e1.Velocity == 54` | Ignoring `accentsByStepEvent` on grace notes |
| `AC4-O1` | Ornamented note `e_orn` (`trill`/`turn`, >= 2 slices) with `sfz` on `e_orn` | Slice `0` has `Velocity=114`; slices `1..N-1` have `Velocity == 54` (not `114`) | Re-spiking every subdivision slice of an ornamented note |
| `AC4-O2` | Ornamented note `e_orn` (>= 2 slices) with `fp` on `e_orn` | Slice `0` has `Velocity=108`; slices `1..N-1` settle to `54` | Slices `1..N-1` repeating `108` instead of settling to `54` |
| `AC4-T1` | Tied pair `e_tie1` → `e_tie2`, `fp` anchored to `e_tie2` (continuation) | Continuation does NOT re-articulate; next note after `e_tie2` emits `Velocity=54` | Dropping `strictAfter` settle when `fp` sits on a tied continuation |
| `AC4-R1` | Rest `e_rest` in `m1` with `fp`, followed by `e2` after `mf` | `e2.Velocity == 54` (settled by rest-anchored `fp`) | Ignoring rest-anchored `fp` settle point |
| `AC4-REP` | Repeat bar `|: m1 :|` with `e1=p`, `e2=sfz`, `e3` (none) | Pass 1 and Pass 2 both emit `e1=54`, `e2=114`, `e3=54` | Non-repeat-aware accent keying (`eventID` instead of `stepEventKey`) |

**Oracle:** Oracle 1, Oracle 2.

---

### 3.5 `AC-5` — Mid-Piece `pizz.`/`arco` Timbre Override & JSON Contract (`US-2`)

#### Deterministic Input Payload & Expected Output

Fixture `FX-AC5-PIZZ`: `p1` (`BasePresetID: "bowed-strings"`) with `m1` (`e1..e4`) and `m2` (`e5..e8`):
- `e1`: none
- `e2`: `SpanDirection{Category: "technique", Text: "pizz."}`
- `e5`: `SpanDirection{Category: "technique", Text: "arco"}`

| Event | Expected `TimbrePresetID` | JSON Key `"timbrePresetId"` Present? |
| :--- | :--- | :---: |
| `e1` | `""` | No (`omitempty`) |
| `e2` | `"pizzicato-strings"` | Yes |
| `e3`, `e4` | `"pizzicato-strings"` | Yes |
| `e5..e8` | `""` | No (`omitempty`) |

#### Boundary / Mutant-Killing Cases

| Case ID | Input | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC5-B1` | Token variants `"PIZZ."`, `"pizz"`, `"Pizzicato!"`, `"pizz.,"` | All set `"pizzicato-strings"` | Case-sensitive or punctuation-sensitive matching |
| `AC5-B2` | Token variants `"ARCO"`, `"arco."`, `"coll'arco"`, `"col arco:"` | All reset to `""` on standard part | Missing `coll'arco` / `col arco` normalization |
| `AC5-B3` | Part `p_pizz` with `BasePresetID: "pizzicato-strings"`, `arco` on `e2` | `e1.TimbrePresetID == ""`, `e2.TimbrePresetID == "bowed-strings"` | `arco` always clearing to `""` on a pizzicato-base part |
| `AC5-B4` | Score with zero `pizz.`/`arco` directions | JSON output contains zero `"timbrePresetId"` keys (byte-identical to baseline) | Missing `omitempty` JSON tag |
| `AC5-B5` | Co-located `"pizz."` then `"arco"` at same event/beat (in `s.Spans` order) | Deterministic winner (`sort.SliceStable` keeps last in order: `""`) | Map-iteration non-determinism |

**Oracle:** Oracle 1, Oracle 2, Oracle 4 (`check:playback-sfz-fp-and-pizz-arco`).

---

### 3.6 `AC-6` — Technique Scope, Propagation & Non-Interference (`US-2`)

| Case ID | Fixture Setup | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC6-S1` | `SpanDirection{Category: "expression", Text: "pizz."}` | `TimbrePresetID` remains `""` | Failing to filter `Category == DirectionTechnique` |
| `AC6-S2` | `tempo` `"pizz."` and `rehearsal` `"pizz."` | `TimbrePresetID` remains `""` | Failing to filter `Kind == SpanDirection && Category == DirectionTechnique` |
| `AC6-S3` | `pizz.` on `e1`, `con sord.` on `e2`, `trem.` on `e3` | `e1`, `e2`, `e3` all keep `"pizzicato-strings"` | Unknown technique text resetting timbre state |
| `AC6-S4` | `p_vox` (vocal part role) with `pizz.` on `e1` | `e1.TimbrePresetID == "pizzicato-strings"`, `e1.Instrument` unchanged | Restricting `pizz.`/`arco` to string-only part roles or mutating `Instrument` |
| `AC6-S5` | Two-staff part `p2` (`st2a`, `st2b`), `pizz.` on `st2a` beat 1 | `st2a` events get `"pizzicato-strings"`; `st2b` events stay `""` | Keying technique timeline per part instead of per staff |
| `AC6-S6` | `pizz.` anchored to `e_rest` before `e2` | `e2` receives `"pizzicato-strings"` | Dropping rest-anchored technique transitions |
| `AC6-S7` | Under active `pizz.`, compile chord, tied pair, grace note, and ornament slices | Every emitted event/slice carries `"pizzicato-strings"` | Missing override propagation on grace/ornament/chord/tie paths |
| `AC6-S8` | Repeat bar `|: e1 (no dir) e2 (pizz.) :|` | Pass 1: `e1=""`, `e2="pizzicato-strings"`; Pass 2: `e1="pizzicato-strings"`, `e2="pizzicato-strings"` | Not evaluating technique timeline on unrolled repeat steps |

**Oracle:** Oracle 1, Oracle 2.

---

### 3.7 `AC-7` — Lossless 13-Dynamic MusicXML Round-Trip & Coercions (`US-3`)

#### Deterministic 13-Token Lossless Matrix

For each token `d ∈ ["ppp","pp","p","mp","mf","f","ff","fff","sfz","sf","fz","fp","sfp"]`:
- Input: Score with `SpanDynamic{Level: d}` on `e1`.
- Round-trip: `xml := Export(score)` → `reimported, warnings := Import(xml)`.
- Expected:
  1. `xml` contains `<dynamics><d/></dynamics>`.
  2. `reimported` contains exactly one `SpanDynamic` with `Level == d`.
  3. Zero `WarnDynamicCoerced` warnings emitted.

#### Deterministic Coercion Matrix (Unsupported Markings)

| Input XML Tag | Expected `DynamicLevel` | `WarnDynamicCoerced` Emitted? |
| :--- | :--- | :---: |
| `<pppp/>`, `<ppppp/>`, `<pppppp/>` | `"ppp"` | Yes |
| `<ffff/>`, `<fffff/>`, `<ffffff/>` | `"fff"` | Yes |
| `<sffz/>`, `<sff/>` | `"sfz"` | Yes |
| `<sfpp/>` | `"sfp"` | Yes |
| `<rf/>`, `<rfz/>` | `"f"` | Yes |
| `<customunknown/>` | `"mf"` | Yes |

**Oracle:** Oracle 1, Oracle 2, Oracle 4 (`check:musicxml-and-dsl-roundtrip`).

---

### 3.8 `AC-8` — `SpanDirection` Export, XML Escaping & Placement (`US-4`)

#### Deterministic Input Payload & Expected Output

| Direction Span | Expected XML Fragment | Round-Trip `Placement` |
| :--- | :--- | :---: |
| `{Category:"rehearsal", Text:"A", Placement:"above"}` | `<direction placement="above"><direction-type><rehearsal>A</rehearsal></direction-type></direction>` | `"above"` |
| `{Category:"technique", Text:"pizz.", Placement:"above"}` | `<direction placement="above"><direction-type><words>pizz.</words></direction-type></direction>` | `"above"` |
| `{Category:"expression", Text:"dolce", Placement:"below"}` | `<direction placement="below"><direction-type><words>dolce</words></direction-type></direction>` | `"below"` |
| `{Category:"tempo", Text:"rit.", Placement:"above"}` | `<direction placement="above"><direction-type><words>rit.</words></direction-type></direction>` | `"above"` |
| `{Category:"expression", Text:"dolce", Placement:"above"}` (explicit override) | `<direction placement="above"><direction-type><words>dolce</words></direction-type></direction>` | `"above"` (not reset to default `"below"`) |
| `{Category:"expression", Text:"a & b < c > d"}` | Contains `a &amp; b &lt; c &gt; d` (valid XML) | Text equals `"a & b < c > d"` |
| `{Category:"technique", Text:"pizz.", StaffID:"st2b"}` (part `p2` has 2 staves) | Contains `<staff>2</staff>` | Attached to `st2b` |

#### Boundary / Mutant-Killing Cases

| Case ID | Input | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC8-B1` | Import `<direction placement="ABOVE"><direction-type><words>dolce</words></direction-type></direction>` | `Placement == "above"` (case-insensitive attr read from `item.Attrs`) | Reading `placement` after `wrapXML` stripped attrs |
| `AC8-B2` | Import `<direction placement="middle"><direction-type><words>dolce</words></direction-type></direction>` | Invalid placement ignored; `Span.Normalize()` fills `Category.DefaultPlacement()` (`"below"`) | Copying invalid placement string directly onto `Span` |
| `AC8-B3` | Export `<expression>` with `"gì<Lar"` | Valid XML with `gì&lt;Lar`; re-imports cleanly as `"gì<Lar"` | Unescaped string interpolation in `writeTextDirectionXML` |
| `AC8-B4` | Export score containing `<dynamics>` and `<wedge>` | Existing `<dynamics>`/`<wedge>` formatting and `<staff>` tags unchanged | Regression in `writeDirectionXML` |

**Oracle:** Oracle 1, Oracle 2, Oracle 4 (`check:musicxml-and-dsl-roundtrip`).

---

### 3.9 `AC-9` — Co-Located Multi-Direction Import & Classifier (`US-4`)

#### Co-Location Fixtures (Document Order Preservation)

| Case ID | Input XML Before `e1` | Expected Attached Spans (in order) | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC9-C1` | Two sibling `<direction>` elements: `<words>rit.</words>`, then `<rehearsal>A</rehearsal>` | `[("tempo","rit."), ("rehearsal","A")]` | Single-pointer `pendingDir` overwriting first direction |
| `AC9-C2` | One `<direction>` with two `<direction-type>`: `<words>Allegro</words>`, then `<words>dolce</words>` | `[("tempo","Allegro"), ("expression","dolce")]` | Only decoding first `<direction-type>` |
| `AC9-C3` | One `<direction-type>` with multiple `<words>` / `<rehearsal>` children | All children decoded in document order | Singular `xml:"words"` instead of `[]string` |
| `AC9-C4` | Two-staff part: `<words>pizz.</words>` on `<staff>1</staff>`, `<words>dolce</words>` on `<staff>2</staff>` | `st1` gets `"pizz."`, `st2` gets `"dolce"` | Sharing one buffer across staves |

#### Deterministic `<words>` Classifier Matrix

| Input `<words>` | Expected `Category` |
| :--- | :--- |
| `"pizz."`, `"pizzicato"`, `"arco"`, `"con sord."`, `"senza sord."`, `"sul pont."`, `"sul tasto"`, `"col legno"`, `"trem."`, `"div."`, `"unis."`, `"ord."`, `"nat."`, `"solo"`, `"tutti"`, `"a2"`, `"harm."`, `"spicc."`, `"una corda"`, `"tre corde"`, `"ped."` | `DirectionTechnique` |
| `"rit."`, `"ritardando"`, `"riten."`, `"rall."`, `"accel."`, `"stringendo"`, `"allarg."`, `"rubato"`, `"a tempo"`, `"Tempo I"`, `"più mosso"`, `"meno mosso"`, `"poco rit."`, `"molto accel."`, `"Allegro"`, `"Andante maestoso"`, `"Adagio"`, `"Presto"`, `"Largo"` | `DirectionTempo` |
| `"dolce"`, `"espressivo"`, `"cantabile"`, `"risoluto"`, `"con passione"`, `"cresc."`, `"dim."`, `"sempre"`, `"mezza voce"` | `DirectionExpression` |

**Oracle:** Oracle 1, Oracle 2, Oracle 4 (`check:musicxml-and-dsl-roundtrip`).

---

### 3.10 `AC-10` — Sanitization, Flushing & `spanReconciler` (`US-4`)

| Case ID | Input | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC10-S1` | `<words></words>`, `<words>   \n\t </words>`, `<rehearsal>  </rehearsal>` | Silently skipped; **0** spans created; **0** warnings emitted | Emitting empty-text span (fails `Validate()`) or spurious warning |
| `AC10-S2` | `<words>` containing 150 multi-byte UTF-8 runes (e.g. `"é"` repeated 150x) | Truncated cleanly to `<= 120` valid UTF-8 runes, re-trimmed; `utf8.ValidString(text) == true`; `Score.Validate() == nil` | Byte-slicing UTF-8 mid-rune or exceeding `MaxDirectionTextRunes` |
| `AC10-S3` | `<words>rit.</words>` at end of measure with no following pitched note | Dropped during `flushMeasure` with `WarnUnclosedSpan` (`Element: "direction"`) | Silent drop or panic on nil event anchor |
| `AC10-R1` | `spanReconciler` given 2 valid co-located `SpanDirection` spans on `(st1, e1)` | Both accepted and retained | Reconciler dropping `SpanDirection` or rejecting co-location |
| `AC10-R2` | `spanReconciler` given `SpanDirection` with empty `SpanID`, duplicate `SpanID`, missing `StartEventID`, wrong `StaffID`, or invalid text | Invalid span dropped cleanly; valid spans unaffected | Bypassing validation checks for `SpanDirection` |

**Oracle:** Oracle 1, Oracle 2.

---

### 3.11 `AC-11` — Purity, Ontology, File Ceilings & Protected Paths (`US-5`)

1. `go test -race -count=1 ./pkg/core/...` exits `0` with zero races.
2. `bizwf ontology check --repo .` exits `0`.
3. `TestStaticCorePurity` passes: stdlib-only imports, zero cross-imports between `pkg/core/playback` and `pkg/core/musicxml`, flat package layout (zero new subpackages).
4. Zero `\bfloat(32|64)\b` matches anywhere in non-test `pkg/core/musicxml/*.go` (including string literals and block comments).
5. Zero new float fields added to structs in `pkg/core/playback/*.go`.
6. Every non-test `.go` file in `pkg/core/playback` and `pkg/core/musicxml` stays `<= 500` LOC.
7. `git diff --name-only` shows zero edits to protected paths listed in Oracle 6.

**Oracle:** Oracle 1, Oracle 2, Oracle 3, Oracle 5, Oracle 6.

---

### 3.12 `AC-12` — Corpus Compatibility & Frozen Goal Oracle Gate (`US-5`)

1. **Zero-regression corpus fixtures:** `bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl`, `bach-bwv101.7.mxl` (zero `<words>`, zero warnings), `mozart-k545-mvt1-expo.mxl` (single `<words>Allegro</words>` on staff 1, zero warnings), `handel-lascia-chio-pianga.mxl` (blank `<words></words>` ignored cleanly).
2. **Expressive corpus fixtures:**
   - `weber-concertino-clarinet.mxl`: lossless `fz`/`ppp` dynamics, anchored `<words>` imported (including co-located `Allegro` + `dolce`), trailing/all-rest `<words>` dropped cleanly with `WarnUnclosedSpan`.
   - `schumann-op41no1-mvt2.mxl`: real `pizz.`/`arco` technique directions and `fp`/`sf` dynamics import, validate, and compile playback cleanly.
3. **Frozen goal oracle:** `./scripts/goal-expressive-directions-oracle.sh` exits `0` with `>= 5/11` checks passed (`BIZWF_ORACLE_METRIC >= 45.45`), including:
   - All 3 Epic 1 checks passing with zero regression.
   - `check:playback-sfz-fp-and-pizz-arco` = PASS.
   - `check:musicxml-and-dsl-roundtrip` = PASS.

**Oracle:** Oracle 1, Oracle 4.

---

## 4. Mutant-Killing Summary Checklist for `SEiT`

Before approving `07-working-tool.md`, `SEiT` must verify all high-risk mutants are killed by automated tests:

- [ ] Legacy `[38, 116]` hairpin clamp replaced by `[26, 124]` (`AC1-B1`, `AC1-B2`).
- [ ] `sfz`/`sf`/`fz` never latch into the sustaining timeline (`AC2-B1..B3`).
- [ ] `fp`/`sfp` `strictAfter` settle does not flatten `p < fp` or short-circuit same-beat sustaining entries (`AC3-B1`, `FX-AC3-HAIRPIN-A/B`).
- [ ] Grace note does not double-spike from host `sfz` (`AC4-G1`); ornament slices `1..N-1` do not re-spike (`AC4-O1/O2`).
- [ ] `pizz.`/`arco` omit `timbrePresetId` when inactive, revert to `"bowed-strings"` on pizzicato-base parts, stay staff-scoped, and never mutate `Instrument` (`AC5-B3/B4`, `AC6-S1..S8`).
- [ ] All 13 canonical dynamics round-trip with zero `WarnDynamicCoerced` (`AC-7`).
- [ ] `placement` attribute extracted from `item.Attrs`, XML special chars escaped (`AC8-B1..B3`).
- [ ] Multi-direction `<words>`/`<rehearsal>` slice buffering preserves document order (`AC9-C1..C4`).
- [ ] Blank `<words>` silently skipped; >120 UTF-8 runes truncated cleanly on rune boundaries; unanchored directions emit `WarnUnclosedSpan` (`AC10-S1..S3`).
- [ ] `spanReconciler` accepts valid `SpanDirection` and rejects invalid ones (`AC10-R1/R2`).
- [ ] Zero `float32`/`float64` tokens in `pkg/core/musicxml/*.go` (non-test), `bizwf ontology check` clean, oracle `>= 5/11` (`AC-11`, `AC-12`).

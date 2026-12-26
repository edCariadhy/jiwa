# 03c. Test Plan & Independent Fixtures — `repeats-and-voltas`

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Owner:** QA Agent (Stage 3B — Independent Black-Box Oracle)  
> **Upstream Gate Verified:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:corpus-mxl-ensemble-support`, `hitl_required: true`)  
> **Information Asymmetry:** Authored strictly from `02b-epic-prd.md`, `01-destination-document.md`, `AGENTS.md`, and `testdata/corpus/manifest.json`. Zero implementation files (`internal/adapters/*`, `(^|/)src/*`, `pkg/core/**/*.go`, `web/src/**`) were read or modified.  
> **Coverage:** 14/14 Acceptance Criteria (`AC-1`–`AC-14`), 16/16 Corpus Scores, 24 Behavioral Mutants (`M-01`–`M-24`).

---

## 1. Traceability Matrix (`AC-1` – `AC-14`)

| AC | Story | Domain | Positive Fixture IDs | Negative / Boundary / Mutant Fixture IDs | Mutants Killed | Primary SEiT Oracle Command |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `score-core` | `F-01A`, `F-01B`, `F-01C`, `F-01D` | `F-01N1`–`F-01N6` | `M-01`, `M-02`, `M-03`, `M-04` | `go test -race -count=1 ./pkg/core/score/...` |
| **AC-2** | US-1 | `score-core` | `F-02A`, `F-02B`, `F-02C` | `F-02N1`–`F-02N3` | `M-05`, `M-06` | `go test -race -count=1 ./pkg/core/score/...` |
| **AC-3** | US-2 | `score-core` | `F-03A`, `F-03B`, `F-03C`, `F-03D` | `F-03N1`–`F-03N3` | `M-07`, `M-08` | `go test -race -count=1 ./pkg/core/score/...` |
| **AC-4** | US-1..2 | `score-core` | `F-04A` | `F-04N1` | `M-09` | `go test -race -count=1 ./... && bizwf ontology check` |
| **AC-5** | US-3 | `musicxml-playback` | `F-05A` (16/16 corpus matrix) | `F-05N1` | `M-10` | `go test -race -count=1 ./pkg/core/musicxml/... ./cmd/jiwa-cli/...` |
| **AC-6** | US-3 | `musicxml-playback` | `F-06A`, `F-06B`, `F-06C`, `F-06D`, `F-06E` | `F-06N1`–`F-06N3` | `M-10`, `M-11`, `M-12`, `M-13` | `go test -race -count=1 ./pkg/core/musicxml/...` |
| **AC-7** | US-4 | `musicxml-playback` | `F-07A`, `F-07B`, `F-07C` | `F-07N1`–`F-07N2` | `M-14`, `M-15`, `M-16` | `go test -race -count=1 ./pkg/core/playback/...` |
| **AC-8** | US-4 | `musicxml-playback` | `F-08A`, `F-08B`, `F-08C` | `F-08N1`–`F-08N2` | `M-17`, `M-18` | `go test -race -count=1 ./pkg/core/playback/...` |
| **AC-9** | US-5 | `engraver-mei` | `F-09A`, `F-09B`, `F-09C`, `F-09D` | `F-09N1`–`F-09N3` | `M-19`, `M-20` | `cd web && npm test -- --run src/engraver/` |
| **AC-10** | US-5 | `engraver-mei` | `F-10A` | `F-10N1`, `F-10N2` | `M-20`, `M-21` | `cd web && npm test -- --run src/engraver/` |
| **AC-11** | US-7 | `web-editor-repeats` | `F-11A`, `F-11B`, `F-11C` | `F-11N1`, `F-11N2` | `M-22` | `cd web && npm test -- --run src/playback/ src/core-client/` + gzip check |
| **AC-12** | US-6 | `web-editor-repeats` | `F-12A`, `F-12B`, `F-12C` | `F-12N1`–`F-12N3` | `M-09`, `M-23` | `cd web && npm run typecheck && npm test -- --run src/editor/` |
| **AC-13** | US-6, US-7 | `web-editor-repeats` | `F-13A`, `F-13B`, `F-13C` | `F-13N1` | `M-23`, `M-24` | `cd web && npx playwright test e2e/ac25-repeats-and-voltas.spec.ts` |
| **AC-14** | All | All | `F-14A` | `F-14N1` | All | `./scripts/goal-corpus-oracle.sh && ./scripts/goal-verify.sh` |

---

## 2. Detailed Fixtures & Mutant-Killing Cases by AC

### AC-1 — Canonical `MeasureMeta` Schema & Backward Compatibility (`score-core`)

#### Positive Fixtures
- **`F-01A` — Valid orthogonal barlines, repeat count, and grouped volta JSON round-trip:**
  ```json
  {
    "measureId": "m48",
    "number": 48,
    "barlineLeft": "repeat-start",
    "barlineRight": "repeat-end",
    "repeatTimes": 3,
    "volta": {
      "groupId": "vol_m48_m51",
      "numbers": [1, 2],
      "text": "1., 2.",
      "openRight": false
    }
  }
  ```
  - **Expected Output:** `HeaderSpec` / `Score.Validate() == nil`. Accepts all canonical `BarlineStyle` values:
    - `barlineLeft` in `{"", "repeat-start", "double"}`
    - `barlineRight` in `{"", "double", "final", "repeat-end", "repeat-both"}`
    - `repeatTimes` `0` (default two passes) or `2..16` when `barlineRight` is `"repeat-end"` or `"repeat-both"`.
  - Marshal → unmarshal preserves all four fields losslessly.
- **`F-01B` — Contiguous multi-bar closed 1st ending & open 2nd ending:**
  - Input: `MeasureMap` with bars `m48..m51` sharing `{ groupId: "vol_1", numbers: [1], openRight: false }` and `m52` with `{ groupId: "vol_2", numbers: [2], openRight: true }`.
  - **Expected Output:** `Score.Validate() == nil`; `openRight: true` preserved on `m52`.
- **`F-01C` — Legacy `.jiwa.json` & `#s=1.` `JW1` backward compatibility:**
  - Input: Existing `.jiwa.json` fixtures without `barlineLeft`, `barlineRight`, `repeatTimes`, or `volta` keys, and existing `#s=1.` `JW1` links.
  - **Expected Output:** Decodes with `Validate() == nil` and re-encodes **byte-identically** without emitting `barlineLeft`, `barlineRight`, `repeatTimes`, `volta`, or trailing `bl=`, `br=`, `rt=`, `vo=` tokens (kills `M-04`).
- **`F-01D` — Repeated/volta `JW1` round-trip:**
  - Input: Score containing `barlineLeft: "repeat-start"`, `barlineRight: "repeat-end"`, `repeatTimes: 3`, and grouped `volta` (`groupId`, `numbers: [1, 2]`, `text`, `openRight: true`).
  - **Expected Output:** `EncodeJW1` → `DecodeJW1` preserves `BarlineLeft`, `BarlineRight`, `RepeatTimes`, and `Volta` (`GroupID`, `Numbers`, `Text`, `OpenRight`) losslessly via `bl=`, `br=`, `rt=`, and `vo=` segments on `M\t...` lines.

#### Boundary & Invariant Violation Cases
- **`F-01N1` (Invalid `barlineLeft` placement):** `barlineLeft: "final"`, `"repeat-end"`, `"repeat-both"`, or `"heavy-heavy"` → MUST fail `HeaderSpec` validation (kills `M-01`).
- **`F-01N2` (Invalid `barlineRight` placement):** `barlineRight: "repeat-start"` or `"unknown"` → MUST fail `HeaderSpec` validation (kills `M-01`).
- **`F-01N3` (`repeatTimes` without right repeat):** `barlineRight: ""` or `"double"` or `"final"` with `repeatTimes: 3` → MUST fail validation (kills `M-02`).
- **`F-01N4` (`repeatTimes` out of bounds):** `barlineRight: "repeat-end"` with `repeatTimes: 1` or `repeatTimes: 17` or `-1` → MUST fail validation (kills `M-02`).
- **`F-01N5` (Invalid volta numbers):** `volta.numbers` empty, contains `0` or `17`, unsorted (`[2, 1]`), or duplicate (`[1, 1]`), OR empty `volta.groupId` → MUST fail validation (kills `M-03`).
- **`F-01N6` (Non-contiguous or mismatched `volta.groupId`):** Measures `[m1(vol_a, [1]), m2(nil), m3(vol_a, [1])]` OR adjacent `[m1(vol_a, [1], openRight=false), m2(vol_a, [2], openRight=false)]` OR mismatched `text`/`openRight` within the same `groupId` → MUST fail `HeaderSpec` validation (kills `M-03`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-2 — Structural Edit & Diff Integrity (`score-core`)

#### Positive Fixtures
- **`F-02A` — Deep copy in `MeasureMeta.Clone()`:**
  - Input: `MeasureMeta` with `Volta: &VoltaMeta{GroupID: "v1", Numbers: []int{1, 2}, Text: "1-2", OpenRight: true}`.
  - Action: Clone `meta`, mutate `cloned.Volta.Numbers[0] = 9`.
  - **Expected Output:** Original `meta.Volta.Numbers[0]` remains `1` (no shared slice aliasing) (kills `M-05`).
- **`F-02B` — `measureMetaEqual` detects every barline/repeat/volta delta:**
  - Input: Four pairs differing solely in: (1) `BarlineLeft`, (2) `BarlineRight`, (3) `RepeatTimes`, (4) `Volta` (`GroupID`, `Numbers`, `Text`, or `OpenRight`).
  - **Expected Output:** `BatchCommand` undo/redo diffs detect all four changes and restore the prior snapshot byte-identically (kills `M-05`).
- **`F-02C` — `AppendMeasureCommand` & `DeleteMeasureCommand` preserve volta contiguity:**
  - Input: 4-bar score where `m2` and `m3` share `Volta.GroupID = "v1"`.
  - Actions:
    1. Insert a new measure between `m2` and `m3` via `AppendMeasureCommand`.
    2. Delete `m2` from a 3-bar volta `[m2, m3, m4]` via `DeleteMeasureCommand`.
  - **Expected Output:** Case 1 inherits `v1`'s `Volta` on the inserted measure so `Score.Validate() == nil`. Case 2 leaves `[m3, m4]` contiguous with identical `v1` metadata so `Score.Validate() == nil` (kills `M-06`).

#### Boundary & Invariant Violation Cases
- **`F-02N1` (Insert outside volta does not leak volta):** Insert after `m3` when `m4` has `Volta == nil` → new bar has `Volta == nil`.
- **`F-02N2` (Delete sole bar of volta):** Deleting the only bar carrying `v1` removes `v1` cleanly without dangling references in `MeasureMap`.
- **`F-02N3` (Nil vs. empty `Volta` comparison):** `measureMetaEqual` treats `Volta == nil` and non-nil `Volta` as unequal without panicking on nil dereference.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-3 — Typed Repeat, Volta & Barline Commands + Atomic Undo/Redo (`score-core`)

#### Positive Fixtures
- **`F-03A` — `SetBarlineCommand` (`"SetBarline"`):**
  - Input:
    ```json
    { "type": "SetBarline", "measureId": "m4", "barlineLeft": "double", "barlineRight": "final", "repeatTimes": 0 }
    ```
  - **Expected Output:** `m4.BarlineLeft == "double"`, `m4.BarlineRight == "final"`, `m4.RepeatTimes == 0`; `Delta.UpdatedMeasures` contains `["m4"]`; 1 Undo restores original barlines byte-identically; 1 Redo re-applies.
- **`F-03B` — `ToggleRepeatCommand` (`"ToggleRepeat"`):**
  - Input: Toggle `"start"` on `m1` (twice) and toggle `"end"` with `times: 3` on `m4` (twice).
  - **Expected Output:**
    - First `"start"` sets `m1.BarlineLeft = "repeat-start"`; second clears to `""`.
    - First `"end"` (`times: 3`) sets `m4.BarlineRight = "repeat-end"`, `RepeatTimes = 3`; second clears to `""`, `RepeatTimes = 0`.
    - Each toggle unwinds in 1 atomic Undo/Redo step (kills `M-07`).
- **`F-03C` — `SetVoltaCommand` (`"SetVolta"`):**
  - Input: Apply `numbers: [1]`, `text: ""`, `openRight: false` across contiguous `measureIds: ["m7", "m8"]`.
  - **Expected Output:** Both `m7` and `m8` share one deterministic non-empty `groupId` with `numbers: [1], openRight: false`; `Delta.UpdatedMeasures` contains `["m7", "m8"]`; 1 Undo clears both atomically.
- **`F-03D` — `ClearVoltaCommand` (`"ClearVolta"`) & `UnmarshalCommand` registration:**
  - Input: 2-bar volta `[m7, m8]`; run `ClearVolta` with `wholeGroup: true` on `m7`, then undo and run with `wholeGroup: false` on `m7`.
  - **Expected Output:** `wholeGroup: true` clears both `m7` and `m8`; `wholeGroup: false` clears only `m7` while `m8` remains a valid 1-bar volta. All 4 command types round-trip through `UnmarshalCommand` (`pillar:editor-commands` Go **5/5** families) (kills `M-08`).

#### Boundary & Invariant Violation Cases
- **`F-03N1` (Non-existent `measureId`):** Any of the 4 commands targeting `"m_missing"` → returns typed validation error with zero score mutation (kills `M-07`).
- **`F-03N2` (Non-contiguous `measureIds` in `SetVoltaCommand`):** `measureIds: ["m1", "m3"]` (skipping `m2`) or empty `measureIds` → MUST fail validation with zero mutation (kills `M-08`).
- **`F-03N3` (Invalid `ToggleRepeatCommand` side or `times`):** `side: "middle"`, or `side: "start"` with `times: 3`, or `times: 1`/`17` → MUST fail validation.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/score/...
```

---

### AC-4 — Core Purity & Protected-Path Guardrails (`score-core`)

#### Positive Fixtures
- **`F-04A` — Race, purity, ontology & protected-path check:**
  - **Expected Output:** `go test -race -count=1 ./...`, `TestStaticCorePurity`, and `bizwf ontology check` all pass with zero external dependencies, zero `float64` outside allowlisted `playback` fields, and `<= 4` methods per interface.

#### Boundary & Invariant Violation Cases
- **`F-04N1` (Protected/forbidden path diff check):**
  - `git diff --name-only` MUST NOT contain any of:
    `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` (kills `M-09`).

#### Oracle Command
```bash
go test -race -count=1 ./... && bizwf ontology check && git diff --name-only
```

---

### AC-5 — Zero Repeat/Ending Warnings & 16/16 Corpus Scores Passing (`musicxml-playback`)

#### Positive Fixtures
- **`F-05A` — Full 16/16 corpus CLI round-trip pipeline:**
  - Input: Every score in `testdata/corpus/manifest.json` (all 16 entries, listed in Section 4).
  - Pipeline: `jiwa-cli import-xml` → `validate` → `compile-playback` → `export-xml` → re-`import-xml` → `validate`.
  - **Expected Output:**
    - **0** `WarnUnsupportedElement` warnings for `repeat` or `ending` across all 16 scores.
    - All **5 newly unblocked scores** pass Part A cleanly:
      1. `mozart-k458-mvt2`
      2. `haydn-op74no1-mvt3`
      3. `schumann-op41no1-mvt2`
      4. `verdi-la-donna-e-mobile`
      5. `joplin-maple-leaf-rag`
    - All 11 previously passing scores remain passing (**16/16 total**).

#### Boundary & Invariant Violation Cases
- **`F-05N1` (Zero regression on navigation markers):** `handel-lascia-chio-pianga` (`<segno/>`, `Fine`, `D.S. al Fine.`) continues passing Part A with zero disallowed warnings (D.C./D.S./Segno/Coda remain out of scope) (kills `M-10`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/musicxml/... ./cmd/jiwa-cli/...
```

---

### AC-6 — Corpus Edge-Case Normalization & Multi-Part Lossless Export (`musicxml-playback`)

#### Positive Fixtures
- **`F-06A` — Exact corpus structural counts recovered on import:**
  - Across the 5 repeated corpus scores, importer recovers all **23 repeat signs** (`joplin` 8, `haydn` 6, `mozart` 5, `schumann` 3, `verdi` 1) and all **52 barline styles** (`light-heavy`, `light-light`, `heavy-light`) with zero warnings (kills `M-10`).
- **`F-06B` — Multi-bar volta & open `discontinue` bracket (`schumann-op41no1-mvt2`):**
  - **Expected Output:** Bars `m48..m51` share one contiguous `Volta.GroupID` with `Numbers: [1]`, `OpenRight: false`, and `m51.BarlineRight == "repeat-end"`; bar `m52` carries `Volta.Numbers: [2]` with `OpenRight: true` (kills `M-11`).
- **`F-06C` — Implicit 2nd ending & ending barlines (`joplin-maple-leaf-rag`):**
  - **Expected Output:** All 4 repeated strains preserved; `m18` (implicit 2nd ending) has `Volta == nil` (no fabricated bracket emitted on export); `m68` and `m85` retain their double/final barline styles on 2nd endings (kills `M-11`).
- **`F-06D` — Orphan `<ending type="stop">` normalization (`mozart-k458-mvt2`, `haydn-op74no1-mvt3`):**
  - **Expected Output:**
    - `mozart-k458-mvt2`: m38 (orphan `stop`, `number=""`) normalized to single-bar 1st ending (`Numbers: [1]`) before m39 (`Numbers: [2], OpenRight: true`); m62 (orphan `stop`, `number="2"`) normalized to single-bar 1st ending (`Numbers: [1]`) before m63 (`Numbers: [2], OpenRight: true`).
    - `haydn-op74no1-mvt3`: m74 (orphan `stop`, `number=""`) normalized to single-bar 1st ending (`Numbers: [1]`) before m75 (`Numbers: [2], OpenRight: true`).
    - Zero warnings emitted (kills `M-12`).
- **`F-06E` — Multi-part MusicXML export & `repeat-both` split round-trip:**
  - Input: Multi-part score with `BarlineLeft: "repeat-start"`, `BarlineRight: "repeat-end"`, `RepeatTimes: 3`, grouped volta, and an editor-authored `BarlineRight: "repeat-both"` on bar `k` (with bar `k+1` present).
  - **Expected Output:** Exported XML emits `<barline>` on **every `<part>`'s `<measure>`**; `repeat-both` on bar `k` exports as right backward repeat on bar `k` and left forward repeat on bar `k+1`; re-import retains `>= 98%` tones and preserves repeat/volta metadata (kills `M-13`).

#### Boundary & Invariant Violation Cases
- **`F-06N1` (Mid-bar `<barline location="middle">`):** Synthetic MusicXML containing `<barline location="middle">` is ignored gracefully with zero crash and zero validation failure.
- **`F-06N2` (Unclosed `<ending type="start">`):** Synthetic MusicXML with `<ending number="1" type="start">` and no closing `stop`/`discontinue` before a backward repeat or final bar closes cleanly with `OpenRight: true` (kills `M-12`).
- **`F-06N3` (`repeat-both` on final measure with no `k+1`):** Export succeeds without out-of-bounds panic and preserves backward repeat on bar `k` (kills `M-13`).

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/musicxml/...
```

---

### AC-7 — Deterministic Repeat/Volta Unrolling & Cycle Guard (`musicxml-playback`)

#### Positive Fixtures
- **`F-07A` — Exact unrolled measure counts & `TotalDurationBeat > written_dur` on all 5 repeated corpus scores:**

| Corpus Score | Expected Unrolled Step Count | Repeat Anchor Requirement |
| :--- | :---: | :--- |
| `verdi-la-donna-e-mobile` | **70** | Backward repeat jumps to m1 |
| `mozart-k458-mvt2` | **122** | m28→m9, m38→m29, m62→m40 (implicit forward scoping) |
| `haydn-op74no1-mvt3` | **208** | m14→m1, m60→m15, m74→m61, m97→m76 |
| `schumann-op41no1-mvt2` | **103** | 4-bar 1st ending m48–51 skipped on pass 2 to m52 |
| `joplin-maple-leaf-rag` | **145** | Pickup bar + 4 repeated strains, m18 implicit 2nd ending |

  - **Expected Output:** Every score above satisfies `TotalDurationBeat > written_dur` using exact `measure.Fraction` sums (kills `M-14`, `M-15`).
- **`F-07B` — Custom `repeatTimes: 3` plays exactly 3 passes:**
  - Input: 2-bar synthetic score with `m1.BarlineLeft = "repeat-start"`, `m2.BarlineRight = "repeat-end"`, `m2.RepeatTimes = 3`.
  - **Expected Output:** Unrolls to exactly **6** steps: `[m1, m2, m1, m2, m1, m2]`.
- **`F-07C` — Implicit 2nd ending resets `pass = 1` and updates `repeatStart`:**
  - Input: 4-bar synthetic score: `m1(repeat-start)`, `m2(volta [1], repeat-end)`, `m3(no volta)`, `m4(final)`.
  - **Expected Output:** Unrolls to `[m1, m2, m1, m3, m4]` (5 steps); pass 2 skips `m2`, lands on `m3`, resets `pass = 1`, and updates `repeatStart = m3` (kills `M-15`).

#### Boundary & Invariant Violation Cases
- **`F-07N1` (Adversarial nested/cyclic repeats):** Score containing back-to-back `repeat-end` bars targeting earlier repeated sections with `repeatTimes: 16` → MUST terminate deterministically under hard cycle guard: **max 16 jumps per repeat barline** and **max `max(len(MeasureMap)*8, 512)` total unrolled steps**, returning a valid gapless plan (kills `M-16`).
- **`F-07N2` (Score with zero repeats/voltas):** Unrolled step sequence is identity `[0..N-1]` with `TotalDurationBeat == written_dur`.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/playback/...
```

---

### AC-8 — Sequential `MeasureSpans` & Jump-Safe Ties, Fermatas, Dynamics, Grace Notes (`musicxml-playback`)

#### Positive Fixtures
- **`F-08A` — Strictly sequential `MeasureSpans` & gapless `PlayheadSpans`:**
  - Input: Compiled plans for all 5 repeated corpus scores.
  - **Expected Output:**
    - `MeasureSpans[i].MeasureIndex == i` strictly for `0..len-1`.
    - `MeasureSpans[i].MeasureID` and `MeasureNumber` point to the written bar.
    - Gapless `StartSec`/`DurationSec` across `[0, TotalDurationSec]` (`drift <= 1e-6s`).
    - `PlayheadSpans` form a strict gapless cover per staff across `[0, TotalDurationSec]` (kills `M-17`).
- **`F-08B` — Jump-safe ties (`schumann-op41no1-mvt2` m35–36 & m51–52):**
  - **Expected Output:**
    - On `m35 → repeat jump`: tie from `m35` to `m36` **breaks cleanly** (note re-articulates on jump target).
    - On `m35 → m36` (pass 2 linear continuation): tie **sustains unbroken** across the barline.
    - On `m51 → repeat jump`: tie from `m51` to `m52` **breaks cleanly** (kills `M-18`).
- **`F-08C` — Per-occurrence fermatas, dynamics, hairpins & grace notes:**
  - Input: Repeated 2-bar score containing a fermata on `m1`, dynamic `p` on `m1` and `f` on `m2`, a hairpin across `m1→m2`, and a trailing grace note on `m2`.
  - **Expected Output:** Fermata time-stretch applies on **both** passes without overwriting pass 1; pass-2 dynamics reset correctly; hairpin spans only monotonic non-jumping `(k, k+1)` steps; pass-2 trailing grace note does **not** trim pass-1 notes (kills `M-18`).

#### Boundary & Invariant Violation Cases
- **`F-08N1` (Zero-length or overlapping `MeasureSpans`):** Any `DurationSec <= 0` or `abs(next.StartSec - (prev.StartSec + prev.DurationSec)) > 1e-6` → MUST fail plan validation.
- **`F-08N2` (Hairpin across repeat jump):** Hairpin written from a bar before a repeat jump must not stretch backwards across time or merge pass 1 and pass 2 into one inverted span.

#### Oracle Command
```bash
go test -race -count=1 ./pkg/core/playback/...
```

---

### AC-9 — Verovio 4.5.1 MEI Barlines & Grouped `<ending>` Containers (`engraver-mei`)

#### Positive Fixtures
- **`F-09A` — Direct MEI barline attribute emission:**
  - Input: Measures covering `repeat-start`, `repeat-end`, `repeat-both`, `double`, and `final`.
  - **Expected Output:** `MeiSerializer` directly emits `left="rptstart"`, `left="dbl"`, `right="rptend"`, `right="rptboth"`, `right="dbl"`, and `right="end"` on `<measure>` elements (kills `M-19`).
- **`F-09B` — Grouped `<ending>` containers (closed & open):**
  - Input: Contiguous 2-bar 1st ending (`groupId: "v1", numbers: [1], openRight: false`) followed by 1-bar open 2nd ending (`groupId: "v2", numbers: [2], openRight: true`).
  - **Expected Output:**
    - One `<ending n="1." lendsym="angledown" rendsym="angledown">` wrapping both 1st-ending `<measure>` elements.
    - One `<ending n="2." lendsym="angledown" rendsym="none">` wrapping the 2nd-ending `<measure>` element (kills `M-20`).
- **`F-09C` — Mid-score `<scoreDef>` placement around `<ending>`:**
  - Input: (1) Key/meter change on the opening bar of a volta; (2) key/meter change on the second bar inside a multi-bar volta.
  - **Expected Output:** Case 1 places `<scoreDef>` immediately **before** `<ending>`; case 2 places `<scoreDef>` **inside** `<ending>` right before its measure. Both compile with **0 Verovio 4.5.1 log warnings**.
- **`F-09D` — Module LOC budgets:**
  - **Expected Output:** `web/src/engraver/core/validate.ts` is strictly `< 420` LOC; `web/src/engraver/core/meiSerializer.ts` is `<= 500` LOC (repeat/volta helpers extracted to `web/src/engraver/core/repeats.ts`).

#### Boundary & Invariant Violation Cases
- **`F-09N1` (Invalid barline/volta DTO in TS validator):** `web/src/engraver/core/repeats.ts` rejects invalid `barlineLeft`/`barlineRight`, out-of-range `repeatTimes`, and non-contiguous `volta.groupId` before MEI emission (kills `M-19`).
- **`F-09N2` (Back-to-back repeat barlines):** Measure `k` with `right="rptend"` followed by measure `k+1` with `left="rptstart"` emits valid separate attributes so Verovio merges them cleanly with 0 warnings.
- **`F-09N3` (No duplicate `<ending>` wrapper per bar):** A 4-bar volta (`m48..m51`) produces **exactly 1** `<ending>` element, NOT 4 (kills `M-20`).

#### Oracle Command
```bash
cd web && npm test -- --run src/engraver/
```

---

### AC-10 — Golden Verovio Render & 100% 1:1 Hit-Map Bijection (`engraver-mei`)

#### Positive Fixtures
- **`F-10A` — Golden fixture rendered in vendored Verovio 4.5.1 WASM:**
  - Input: Golden score containing `rptstart`, `rptend`, `rptboth`, `dbl`, `end`, a 2-bar closed 1st ending, an open `discontinue` 2nd ending, and a mid-score key change.
  - **Expected Output:**
    - Rendered SVG contains visible `g.voltaBracket` and `g.barLine` groups.
    - **0** Verovio log warnings.
    - `HitMapCoverageSpec` passes with **100% 1:1 AST `eventId` bijection** and strictly positive bounding boxes (`width > 0 && height > 0`) for every `eventId` (kills `M-21`).
    - `architectureBoundary.test.ts` passes.

#### Boundary & Invariant Violation Cases
- **`F-10N1` (Events inside `<ending>` retain hit-map entries):** Every note/rest ID inside a multi-bar `<ending>` resolves in the hit-map (kills `M-21`).
- **`F-10N2` (No custom SVG volta/barline fallback):** Zero hand-drawn repeat dots or volta bracket `<path>`/`<line>` geometry outside Verovio's SVG output.

#### Oracle Command
```bash
cd web && npm test -- --run src/engraver/
```

---

### AC-11 — WASM Parity, Plan Validation & Payload Budget (`web-editor-repeats`)

#### Positive Fixtures
- **`F-11A` — WASM binary budget & cache-busting:**
  - **Expected Output:** `gzip -9 -c web/public/jiwa-core.wasm | wc -c` is strictly **`< 2,621,440`** bytes (2.5 MB). Asset fetch carries updated `?v=<sha256>` cache-busting query param.
- **`F-11B` — `validatePlaybackPlanDTO` & `ValidatedPlaybackPlan` on repeated scores:**
  - Input: Unrolled playback plans for all 5 repeated corpus scores (`verdi`, `mozart-k458`, `haydn-op74no1`, `schumann-op41no1`, `joplin`).
  - **Expected Output:** `validatePlaybackPlanDTO` returns zero errors; `resolveFrameAt`, `LoopWindow`, and `HotSwapReconciler` operate across repeated `measureId`s with zero exceptions (kills `M-22`).
- **`F-11C` — `gate2Parity.test.ts` CLI-WASM byte-identical parity:**
  - **Expected Output:** Byte-identical output between native Go CLI and `jiwa-core.wasm` on `SetBarline`, `ToggleRepeat`, `SetVolta`, `ClearVolta`, and repeated `.mxl` imports.

#### Boundary & Invariant Violation Cases
- **`F-11N1` (Non-sequential `measureIndex` rejected):** Synthetic plan with `measureSpans[1].measureIndex = 0` MUST be rejected by `validatePlaybackPlanDTO` (kills `M-22`).
- **`F-11N2` (Gzipped WASM ceiling):** Build fails if `gzip -9` exceeds `2,621,440` bytes.

#### Oracle Command
```bash
gzip -9 -c web/public/jiwa-core.wasm | wc -c && cd web && npm test -- --run src/playback/ src/core-client/
```

---

### AC-12 — Collision-Free Shortcuts, Command Palette, Micro-HUD & Ratchets (`web-editor-repeats`)

#### Positive Fixtures
- **`F-12A` — Collision-free keyboard shortcuts (`KeyIntentPolicy`):**
  - Verify all 5 shortcuts map cleanly with zero collisions against `A–G`, `Shift+A..G` ban, `Alt+*` ban, or existing Epic 1–4 bindings:
    - `{` (`Shift+[`) → `ToggleRepeat("start")` on active measure
    - `}` (`Shift+]`) → `ToggleRepeat("end")` on active measure
    - `;` → cycle Volta (`1.` / `2.` / clear) via `SetVolta` / `ClearVolta`
    - `'` → cycle Barline (regular / `double` / `final`) via `SetBarline`
    - `Shift+L` → `ClearVolta(wholeGroup: true)` on active measure's volta
  - All 4 commands are wired in `web/src/editor/` outside `__tests__` (reaching **5/5 Go** and **5/5 Web** command families in `pillar:editor-commands`) (kills `M-23`).
- **`F-12B` — Command Palette, Shortcut Modal & Micro-HUD:**
  - `Cmd+K` (`CommandPaletteView`) exposes explicit repeat, volta, and barline actions.
  - `?` (`ShortcutModalView`) documents `{`, `}`, `;`, `'`, and `Shift+L`.
  - `CursorMicroHudView` renders active bar badges (`|:`, `:|`, `||`, `|]`, `1.`, `2.`).
- **`F-12C` — Domain purity & size ratchets:**
  - `editorSession.ts <= 500` LOC (policy extracted to `web/src/editor/domain/repeatVoltaPolicy.ts`), `ports.ts` untouched (`15` interfaces, `<= 4` methods), `ChromeHeaderView` untouched (`<= 6` controls), `domainPurity.test.ts` green.

#### Boundary & Invariant Violation Cases
- **`F-12N1` (Sacred pitch & `Alt+*` guard):** Pressing `A–G`, `Shift+A..G`, or `Alt+;` never triggers repeat/volta/barline commands (kills `M-23`).
- **`F-12N2` (`Shift+L` on measure without volta):** Dispatches safely as no-op or clean error without crashing or corrupting undo stack.
- **`F-12N3` (Protected UI ratchet):** Any edit increasing `ports.ts` method count `> 4` or `ChromeHeaderView` controls `> 6` fails review.

#### Oracle Command
```bash
cd web && npm run typecheck && npm test -- --run src/editor/
```

---

### AC-13 — Playwright Offline E2E `ac25-repeats-and-voltas.spec.ts` (`web-editor-repeats`)

#### Positive Fixtures
- **`F-13A` — Keyboard editing + Undo/Redo flow:**
  - Load editor in Chromium → press `{` and `}` (assert Verovio repeat barlines rendered and Micro-HUD shows `|:` / `:|`) → press `;` to cycle 1st/2nd endings (assert `g.voltaBracket` visible) → press `'` to cycle double/final barlines → press `Shift+L` (assert volta cleared) → Undo/Redo restores each state cleanly (kills `M-24`).
- **`F-13B` — Command Palette (`Cmd+K`) flow:**
  - Open `Cmd+K` and invoke repeat, volta, and barline actions; assert rendered SVG updates and zero console/page errors.
- **`F-13C` — Real `.mxl` upload flow (`joplin-maple-leaf-rag.mxl` & `schumann-op41no1-mvt2.mxl`):**
  - Upload both `.mxl` files through the real file-import user entry point → assert `g.note` count `> 0`, `g.voltaBracket` visible, `import-error-banner` hidden, zero repeat/ending warnings, unrolled playback advances cleanly, and zero console/page errors (kills `M-24`).

#### Boundary & Invariant Violation Cases
- **`F-13N1` (Zero browser runtime errors):** Any `console.error`, uncaught `pageerror`, or HTTP `>= 400` response fails the spec.

#### Oracle Command
```bash
cd web && npx playwright test e2e/ac25-repeats-and-voltas.spec.ts
```

---

### AC-14 — Full Build, 16/16 Corpus Oracle & Live GitHub Pages Gate (All Domains)

#### Positive Fixtures
- **`F-14A` — End-to-end release gates:**
  - `go test -race -count=1 ./...` passes.
  - `cd web && npm run typecheck && npm test && npm run build` passes.
  - `./scripts/goal-corpus-oracle.sh` reports:
    - `scores = 16/16`
    - `pillars >= 7/8` (`mxl-web`, `chords`, `multi-voice`, `articulations-fermata-ornaments`, `grace-notes`, `repeats-voltas`, and `editor-commands` green)
    - `BIZWF_ORACLE_METRIC >= 95.83`
  - Post-deploy `./scripts/goal-verify.sh` passes on live `https://edcariadhy.github.io/jiwa/` with zero console, page, or HTTP `>= 400` errors.

#### Boundary & Invariant Violation Cases
- **`F-14N1` (Zero forbidden-path edits & zero regressions):** Confirm `git diff --name-only` contains zero frozen/protected files and zero regression in any of the 11 previously passing corpus scores.

#### Oracle Command
```bash
go test -race -count=1 ./... && (cd web && npm run typecheck && npm test && npm run build) && ./scripts/goal-corpus-oracle.sh && ./scripts/goal-verify.sh
```

---

## 3. Behavioral Mutant Catalog (`M-01` – `M-24`)

| Mutant ID | Targeted AC | Simulated Bug / Mutation | Killed By |
| :--- | :---: | :--- | :--- |
| `M-01` | AC-1 | Validator allows `barlineLeft: "final"` or `barlineRight: "repeat-start"` | `F-01N1`, `F-01N2` |
| `M-02` | AC-1 | Validator allows `repeatTimes` on non-repeat barline or outside `2..16` | `F-01N3`, `F-01N4` |
| `M-03` | AC-1 | Validator skips volta contiguity, duplicate/unsorted numbers, or group equality check | `F-01N5`, `F-01N6` |
| `M-04` | AC-1 | Legacy `.jiwa.json` or `JW1` emits empty barline/volta keys/tokens | `F-01C` |
| `M-05` | AC-2 | `MeasureMeta.Clone()` aliases `Volta.Numbers` or `measureMetaEqual` ignores a field | `F-02A`, `F-02B` |
| `M-06` | AC-2 | `AppendMeasureCommand` breaks volta contiguity when inserting mid-volta | `F-02C` |
| `M-07` | AC-3 | `ToggleRepeatCommand` fails to toggle off, leaves stale `RepeatTimes`, or mutates invalid ID | `F-03B`, `F-03N1` |
| `M-08` | AC-3 | `SetVoltaCommand` accepts non-contiguous bars or `UnmarshalCommand` misses a command | `F-03D`, `F-03N2` |
| `M-09` | AC-4, AC-12 | External dep / `float64` leak, protected file edit, or `ports.ts` / header ratchet breach | `F-04N1`, `F-12N3` |
| `M-10` | AC-5, AC-6 | Importer emits `WarnUnsupportedElement` for `<repeat>` or `<ending>` | `F-05A`, `F-06A` |
| `M-11` | AC-6 | Multi-bar volta splits `GroupID`, `discontinue` sets `OpenRight=false`, or Joplin m18 gets fabricated bracket | `F-06B`, `F-06C` |
| `M-12` | AC-6 | Orphan `<ending type="stop">` dropped or unclosed `<ending type="start">` fails import | `F-06D`, `F-06N2` |
| `M-13` | AC-6 | Exporter writes `<barline>` only on part 0 or panics on final-bar `repeat-both` | `F-06E`, `F-06N3` |
| `M-14` | AC-7 | Playback skips unrolling (`TotalDurationBeat == written_dur`) or wrong pass count | `F-07A`, `F-07B` |
| `M-15` | AC-7 | Unmatched backward repeat jumps to `m0` instead of prior repeat boundary / fails to reset `pass` | `F-07A`, `F-07C` |
| `M-16` | AC-7 | Cycle guard missing on pathological nested repeats (infinite loop / OOM) | `F-07N1` |
| `M-17` | AC-8 | `MeasureSpan.MeasureIndex` emits written bar index instead of sequential `stepIdx` | `F-08A`, `F-11N1` |
| `M-18` | AC-8 | Ties stay unbroken across repeat jumps, or pass-2 fermata/grace overwrites pass-1 timing | `F-08B`, `F-08C` |
| `M-19` | AC-9 | `MeiSerializer` omits `rptstart`/`rptend`/`rptboth`/`dbl`/`end` or skips validator | `F-09A`, `F-09N1` |
| `M-20` | AC-9 | Multi-bar volta emits one `<ending>` per bar or wrong `rendsym` for `openRight` | `F-09B`, `F-09N3` |
| `M-21` | AC-10 | Hit-map drops event IDs inside `<ending>` containers or emits zero bounding boxes | `F-10A`, `F-10N1` |
| `M-22` | AC-11 | `validatePlaybackPlanDTO` accepts non-sequential `measureIndex` or WASM breaks parity | `F-11B`, `F-11C`, `F-11N1` |
| `M-23` | AC-12 | Shortcut collision with `A–G`/`Alt+*` or missing Command Palette / Micro-HUD wiring | `F-12A`, `F-12N1` |
| `M-24` | AC-13 | E2E fails to render `g.voltaBracket` on keyboard toggle or `.mxl` upload, or logs console error | `F-13A`, `F-13C`, `F-13N1` |

---

## 4. 16/16 Corpus Verification Matrix (`testdata/corpus/manifest.json`)

| # | Corpus ID | Category | Format | Repeat/Volta Role in Slice 5 | Target Result |
| :---: | :--- | :--- | :---: | :--- | :---: |
| 1 | `bach-bwv1.6` | choral | `mxl` | Regression guard (no repeat regressions) | PASS |
| 2 | `bach-bwv10.7` | choral | `mxl` | Regression guard | PASS |
| 3 | `bach-bwv101.7` | choral | `mxl` | Regression guard | PASS |
| 4 | `monteverdi-madrigal-3-1` | choral | `mxl` | Regression guard | PASS |
| 5 | `chorale-with-parallels` | choral | `mxl` | Regression guard | PASS |
| 6 | `mozart-k155-mvt1` | chamber | `mxl` | Regression guard | PASS |
| 7 | `mozart-k458-mvt2` | chamber | `mxl` | **Newly unblocked** (5 repeats, orphan stops m38/m62, 122 unrolled steps) | PASS |
| 8 | `haydn-op74no1-mvt3` | chamber | `mxl` | **Newly unblocked** (6 repeats, orphan stop m74, 208 unrolled steps) | PASS |
| 9 | `schumann-op41no1-mvt2` | chamber | `mxl` | **Newly unblocked** (3 repeats, 4-bar 1st ending m48–51, open m52, jump-safe ties, 103 steps) | PASS |
| 10 | `corelli-op3no1-grave` | chamber | `xml` | Regression guard | PASS |
| 11 | `weber-concertino-clarinet` | ensemble | `mxl` | Regression guard | PASS |
| 12 | `handel-lascia-chio-pianga` | ensemble | `mxl` | Out-of-scope D.S./Segno/Fine regression guard (0 disallowed warnings) | PASS |
| 13 | `verdi-la-donna-e-mobile` | ensemble | `mxl` | **Newly unblocked** (1 backward repeat m35→m1, 70 unrolled steps) | PASS |
| 14 | `schumann-dichterliebe-no2` | keyboard-vocal | `xml` | Regression guard | PASS |
| 15 | `mozart-k545-mvt1-expo` | keyboard-vocal | `mxl` | Regression guard | PASS |
| 16 | `joplin-maple-leaf-rag` | keyboard-vocal | `mxl` | **Newly unblocked** (8 repeats, 4 strains, implicit 2nd ending m18, double/final m68/m85, 145 steps) | PASS |

---

## 5. Recommended SEiT Execution Order

1. **Core & Purity (`score-core`):** Run `go test -race -count=1 ./pkg/core/score/... && bizwf ontology check` (`AC-1`–`AC-4`).
2. **MusicXML & Unrolled Playback (`musicxml-playback`):** Run `go test -race -count=1 ./pkg/core/musicxml/... ./pkg/core/playback/... ./cmd/jiwa-cli/...` (`AC-5`–`AC-8`).
3. **Engraver, Hit-Map & WASM Parity (`engraver-mei`, `web-editor-repeats`):** Check `gzip -9 -c web/public/jiwa-core.wasm | wc -c` (`< 2,621,440`), then run `cd web && npm run typecheck && npm test` (`AC-9`–`AC-12`).
4. **Playwright E2E (`web-editor-repeats`):** Run `cd web && npx playwright test e2e/ac25-repeats-and-voltas.spec.ts` (`AC-13`).
5. **Corpus Oracle & Live Pages (All):** Run `./scripts/goal-corpus-oracle.sh` (`16/16` scores, `>= 7/8` pillars, `>= 95.83`) and post-deploy `./scripts/goal-verify.sh` (`AC-14`).

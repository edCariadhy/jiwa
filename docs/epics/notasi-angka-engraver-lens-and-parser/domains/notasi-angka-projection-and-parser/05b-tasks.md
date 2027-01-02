# 05b. Implementation Task DAG — `notasi-angka-projection-and-parser` (`notasi-angka-engraver-lens-and-parser`)

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `notasi-angka-projection-and-parser` (Wave 1 — merges onto `main` first to unlock Wave 2 `notasi-angka-layout-svg-and-tests`)  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/engraver/core/notasiAngkaProjection.ts`, `web/src/engraver/core/notasiAngkaParser.ts`, `web/src/engraver/__tests__/notasiAngkaProjectionParser.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/engraver/core/notasiAngkaLayout.ts`, `web/src/engraver/core/notasiAngkaSvg.ts`, `web/src/engraver/notasiAngkaEngraver.ts`, `web/src/engraver/__tests__/notasiAngkaLens.test.ts`, `web/src/engraver/index.ts`, `web/src/engraver/core/ports.ts`, `web/src/engraver/core/validate.ts`, `web/src/contracts/**`, `web/src/editor/**`, `web/e2e/**`, `pkg/core/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`NAPP-01`** | Movable-Do Scale & Overbar Projection Core | `[]` | `web/src/engraver/core/notasiAngkaProjection.ts` (`MovableDoScale`, `NotasiOverbarPolicy`, `NotasiAngkaProjector`, frozen DTOs) |
| **`NAPP-02`** | Linear-Time *Notasi Angka* Text Parser & Command Emitter | `["NAPP-01"]` | `web/src/engraver/core/notasiAngkaParser.ts` (`NotasiInputBoundsSpec`, `NotasiLineScanner`, `NotasiScoreBuilder`, `parseNotasiAngka`) |
| **`NAPP-03`** | Wave 1 Unit, Fixture & Mutant-Killer Suite | `["NAPP-02"]` | `web/src/engraver/__tests__/notasiAngkaProjectionParser.test.ts` covering `AC-1`..`AC-4`, *Abide With Me* projection, and parser round-trips |
| **`NAPP-04`** | Wave 1 Boundary, Ontology & Regression Verification | `["NAPP-03"]` | Typecheck, Vitest (`architectureBoundary.test.ts`), `bizwf ontology check`, LOC check, and Go core cleanliness check |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Pure Core & LOC Ratchets:** Both `notasiAngkaProjection.ts` and `notasiAngkaParser.ts` MUST stay `<= 500` lines (`src.split("\n").length`), with zero DOM tokens (`window`, `document`, `HTMLElement`, `SVGElement`, `DOMPoint`, `getBBox`, `getScreenCTM`), zero external `http(s)://` URLs, zero cross-domain imports, zero duplicate `Rational` types, and zero `TODO`/`FIXME`/`NotImplemented` markers.
2. **Exact Rational Arithmetic Only:** Import `Rational` exclusively from `../../contracts/rational`. Never compute beat positions, durations, or bucket boundaries with floating-point numbers.
3. **Behavioral Richness & Complexity Ceilings:** Keep functions `<= 50` LOC, `nesting <= 3`, `cognitive <= 15`, and `params <= 4` using flat early-return guard clauses. Avoid anemic `0`-method classes.
4. **Zero-Backtracking Security:** Never run unbounded backtracking regexes over parser input; store all dynamic part/lyric keys in `Map` instances (never plain objects indexed by untrusted strings).
5. **Test Fixture Import Hygiene:** Load `demoAbideWithMe.json` via `node:fs` `readFileSync` relative to `__dirname` inside tests rather than a static TypeScript `import` from `../../editor/...`.

---

## 3. Detailed Task Specifications

### `NAPP-01` — Movable-Do Scale & Overbar Projection Core (`AC-1`, `AC-2`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/engraver/core/notasiAngkaProjection.ts` *(create — pure core module, target ~380–430 LOC, hard ceiling `<= 500`)*
- **Implementation Requirements:**
  - Import `Rational` from `../../contracts/rational`, read-only DTO types from `../../contracts/score` and `../../contracts/engraver`, and existing core helpers (`EngraverError`, `KeySignatureSpec`, `MetricContext`, `SpanIndex`, `DirectionSpanSpec`, `computeMidiPitch`, `isValidPitchInRange`).
  - Export all frozen projection types specified in `05a-trd-ii.md` Section 4.2 (`ChromaticSlash`, `ProjectedDigit`, `ProjectedSlotKind`, `ProjectedSlot`, `ProjectedOverbarGroup`, `ProjectedEvent`, `ProjectedVoice`, `ProjectedMeasureStaff`, `ProjectedMeasure`, `ProjectedStaffMeta`, `ProjectedSpans`, `ProjectedNotasiScore`).
  - Implement immutable Value Object `MovableDoScale`:
    - Static table covering all `15` keys (`fifths: -7..+7`) with exact major tonic (`Cb` through `C#`), relative minor tonic (`Ab` through `A#`), and `doBaseOctave` (`4` for `C..G`, `3` for `A..B`).
    - Static factories `fromKeySignature(keySig)`, `fromKeySpec(keySpec)`, and `parseDoHeader(raw)` (accepting `do = <Major>` and `do = <Major> (la = <Minor>)`, validating exact relative-minor match, returning `null` on invalid keys).
    - `formatDoLabel()` emitting `do = <Major>` for major and `do = <Major> (la = <Minor>)` for minor.
    - `projectPitch(pitch)` using diatonic step-space math (`diatonic = octave * 7 + stepIndex`), `octaveOffset = Math.floor(diff / 7)`, `degree = (((diff % 7) + 7) % 7) + 1`, and chromatic slash from `pitch.alter - keySpec.defaultAlter(pitch.step)` (clamping `>= +2` to `"double-raised"` and `<= -2` to `"double-lowered"`).
    - `toPitch(digit)` inverting diatonic step-space back to a spelled `Pitch` and returning `null` if `alter` leaves `-2..+2` or `isValidPitchInRange(pitch)` is false.
  - Implement stateless Strategy `NotasiOverbarPolicy`:
    - `beatUnitFor(ts)` returning `Rational.of(1, ts.beatType)`.
    - `levelForRatio(ratio)` mapping `>= 1` to `0`, `>= 1/2` or `=== 1/3` to `1`, `>= 1/4` to `2`, and `< 1/4` to `3`.
    - `decomposeEventSlots(...)`:
      - Grace notes (`duration === 0`) emit single `primarySlot` with `overbarLevel: 0` and empty `sustainSlots`.
      - Regular events split at metric beat boundaries `(k * beatUnit) - metricOrigin`, then split any sub-beat slice with `ratio === 3/4` into `(1/2, 1/4)` or `ratio === 3/8` into `(1/4, 1/8)` of `beatUnit`.
      - Primary slot gets `"rest"` for rests, `"sustain"` for tied continuations (`SpanIndex.isTiedContinuation(eventId)`), `"chord"` with digits sorted descending by `computeMidiPitch` for chords, and `"note"` for notes. Secondary slices get `"rest"` for rests and `"sustain"` for notes/chords.
    - `groupOverbars(slots, beatUnit, metricOrigin)` grouping maximal contiguous runs of non-grace slots with `overbarLevel >= level` per `metricOrigin.add(slot.onset).bucketIndex(beatUnit)` for levels `1`, `2`, `3`.
  - Implement `NotasiAngkaProjector` and export `formatDoKeyLabel`, `projectPitchToNotasiDigit`, and `projectScoreToNotasiAngka`:
    - Track active `TimeSignature` and `MovableDoScale` across `score.measureMap`, setting `keyChangeLabel` on mid-score key changes (`measureIndex > 0` when `meta.keySignature` is defined) and carrying forward across subsequent bars.
    - Compute sorted deduplicated `unifiedOffsets` per measure across all staves and voices.
    - Project all non-tie spans into `ProjectedSpans` (`slurs`, `dynamics`, `hairpins`, `directions` with resolved default placement via `DirectionSpanSpec.fromSpan(span).effectivePlacement()`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/architectureBoundary.test.ts && \
  test "$(wc -l < web/src/engraver/core/notasiAngkaProjection.ts)" -le 500
  ```
- **`done_when`:** `notasiAngkaProjection.ts` compiles cleanly under strict TypeScript, stays `<= 500` lines, exports every frozen type and function from `05a-trd-ii.md` Section 4.2, and passes `architectureBoundary.test.ts`.

---

### `NAPP-02` — Linear-Time *Notasi Angka* Text Parser & Command Emitter (`AC-3`, `AC-4`)
- **`deps`:** `["NAPP-01"]`
- **`blast_radius`:**
  - `web/src/engraver/core/notasiAngkaParser.ts` *(create — pure core module, target ~390–440 LOC, hard ceiling `<= 500`)*
- **Implementation Requirements:**
  - Import `Rational` from `../../contracts/rational`, `Command` from `../../contracts/commands`, score DTO types from `../../contracts/score`, `MovableDoScale` and `ChromaticSlash` from `./notasiAngkaProjection`, `validateEngraverInput` from `./validate`, and `Specification` from `./ports`.
  - Export `NotasiParseErrorCode`, `NotasiParseError`, `ParseNotasiAngkaResult`, and `parseNotasiAngka(input: string): ParseNotasiAngkaResult`.
  - Implement `NotasiInputBoundsSpec implements Specification<string>` enforcing `<= 65_536` chars and `<= 2_000` lines in one linear scan with zero regexes.
  - Implement `NotasiLineScanner`:
    - Linear-time `O(n)` single-pass character tokenizer tracking 1-based `line` and `column` with zero backtracking regexes.
    - Recognizes barlines (`|`, `||`, `|:`, `:|`, `:|:`, `:||:`), subdivision parentheses `(`, `)`, slur braces `{`, `}`, rest `0`, sustain `.`, and note tokens (`1`–`7`, optional `/` or `\` or `//` or `\\`, arbitrary `'` or `,` octave suffixes).
    - Emits `ErrSyntax` with exact `(line, column)` on unrecognized characters, invalid digits (`8`, `9`), or malformed tokens.
  - Implement depth-bounded measure & subdivision parsing:
    - Enforces `MAX_BEAM_DEPTH = 3` (`ErrBeamDepth` on depth `4`), `MAX_MEASURES = 256`, `MAX_EVENTS_PER_BAR = 64`, `MAX_TOTAL_EVENTS = 8_192`, `MAX_PARTS = 12` (`ErrInputLimitExceeded`), and MIDI `21..108` via `scale.toPitch(digit)` (`ErrPitchRange`).
    - Assigns exact `Rational` durations: `beatUnit` per top-level slot, `parentDur.div(Rational.of(k, 1))` per `k`-item subdivision; attaches valid `TupletMetaDTO` (`tup_<n>`) on `3`-item atomic equal subdivisions when `parentDur / 2` is dyadic.
    - Handles intra-bar `.` sustaining the preceding pitched note (rejecting `.` at bar `1` onset or after a rest with `ErrSyntax`), cross-bar leading `.` creating a tied continuation note matching the prior bar's trailing pitch plus a `TieSpanDTO`, and `{...}` slur groups creating a `SlurSpanDTO` (rejecting unmatched/nested delimiters with `ErrSyntax`).
    - Checks exact measure capacity (`ErrMeasureCapacity`) and equal measure count across parts.
  - Implement header, part, and multi-verse lyric handling using `Map` exclusively:
    - Supports `title:`, `composer:`, `do = <Key>` (with optional `(la = <Minor>)` via `MovableDoScale.parseDoHeader`), `time: N/D`, `tempo: BPM`, ignoring blank and `#`/`//` comment lines.
    - Rejects reserved keys (`__proto__`, `constructor`, `prototype`, `toString`, `valueOf`) with `ErrUnknownPart`; maps standard tags (`S`, `A`, `T`, `B`, `M`, `S1`/`S2`, `A1`/`A2`, `T1`/`T2`, `B1`/`B2`, `V1`..`V12`, `P1`..`P12`); appends repeated part blocks sequentially.
    - Parses `L:` and `L1:`..`L4:` with optional `(PartTag)` (`ErrInvalidHeader` on verse outside `1..4`), handling hyphen continuation (`A- bide` and `A- -bide`) and `_` melismas, skipping rests and tied continuations.
  - Implement `NotasiScoreBuilder`:
    - Uses a fresh local monotonic `IdMinter` starting at `1` (`m_`, `p_`, `s_`, `v_`, `e_`, `t_`, `sl_`, `tup_`) and sets `score.nextId` deterministically.
    - Emits canonical v2.0 `ScoreDTO` and replayable `Command[]` (`InitEnsemblePreset`, optional `AddPart`, `SetBarline`, `PutEvent`, `SetEventLyrics`, `AddSpan`).
    - Runs `validateEngraverInput(score)` before returning `{ ok: true, score, commands }` (returning `ErrScoreValidation` on any failure).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/architectureBoundary.test.ts && \
  test "$(wc -l < web/src/engraver/core/notasiAngkaParser.ts)" -le 500
  ```
- **`done_when`:** `notasiAngkaParser.ts` compiles cleanly under strict TypeScript, stays `<= 500` lines, passes `architectureBoundary.test.ts`, and never throws uncaught exceptions on malformed input.

---

### `NAPP-03` — Wave 1 Unit, Fixture & Mutant-Killer Suite (`AC-1`, `AC-2`, `AC-3`, `AC-4`)
- **`deps`:** `["NAPP-02"]`
- **`blast_radius`:**
  - `web/src/engraver/__tests__/notasiAngkaProjectionParser.test.ts` *(create — dedicated Wave 1 Vitest suite)*
- **Implementation Requirements:**
  - Load `web/src/editor/adapters/demoAbideWithMe.json` via `readFileSync(resolve(__dirname, "../../editor/adapters/demoAbideWithMe.json"), "utf8")` (zero static cross-domain TypeScript imports).
  - **Projection tests (`AC-1`, `AC-2`):**
    - All `15` major and `15` minor keys (`fifths: -7..+7`) matching `03c-test-fixtures.md` Fixture 1A headers verbatim.
    - All `14` rows of Fixture 1B: *Abide With Me* Soprano/Alto/Tenor/Bass pitches, `A4` -> `4/`, `Db4` -> `7\,`, high-key `A`/`B` anchor (`A3` and `B3` at `octaveOffset: 0`), enharmonic pairs `Cb4` vs `B3` and `E#4` vs `F4`, double sharp/flat safety (`F##4`, `Bbb4`).
    - Mid-score key change (`C` -> `Eb` -> carry-forward in measure `2` with `keyChangeLabel` only on measure `1`).
    - `Abide With Me` full projection: `91` events preserved, `do = Eb`, Soprano `100%` undotted, Soprano bar `7` `e_215` -> `4/`, Tenor bar `4` `e_156` -> primary `"sustain"` slot with preserved `eventId`, Bass bar `6` `e_197` sustain `.` + `e_199` `7,,` grouped under one level-`1` overbar in beat bucket `3`.
    - Meter `beatUnit` (`4/4`, `3/4`, `2/4`, `6/8`, `3/8`, `2/2`), whole/half/dotted-half/quarter/eighth/triplet `1/12`/sixteenth/thirty-second, `3/16 + 1/16` nested levels `1` and `2`, `3/32` nested levels `2` and `3`, cross-beat non-merging mutant killer (4 eighths -> 2 separate groups), rest multi-beat `0 0`, chord top-to-bottom descending MIDI order (`[Eb4, G4, Bb4]` -> `5, 3, 1`), and grace note `duration = 0`.
  - **Parser positive & round-trip tests (`AC-3`):**
    - Fixture 3A four-part SATB *Abide With Me* excerpt: `ok: true`, `validateEngraverInput(score) === []`, all IDs match `/^[a-z]+_[1-9][0-9]*$/`, byte-identical JSON across repeated calls, valid `InitEnsemblePreset`/`PutEvent`/`SetEventLyrics` commands, and re-projecting the parsed score via `projectScoreToNotasiAngka` recovers exact degrees, octaves, slashes, and lyrics.
    - Fixture 3B syntax coverage: minor header `do = Eb (la = C)`, `M:` and `V1:`..`V4:`, chromatic slashes `4/` and `7\`, octave suffixes `'`/`''`/`,`/`,,`, rests `0`, cross-bar tie `M: 1 . 2 3 | . 4 5 6 |` (`TieSpanDTO` + `AddSpan`), subdivisions `(1 2)`, `(1 2 3)`, `(1 (2 3))`, `(1 (2 (3 4)))`, curly slurs `{1 2 3}` (`SlurSpanDTO` + `AddSpan`), barlines `|`, `||`, `|:`, `:|`, `:|:`, `:||:` (`SetBarline`), and multi-verse lyrics `L1`..`L4` with `A- bide` hyphenation.
  - **Parser negative, boundary & security tests (`AC-4`):**
    - All `16` cases (`4A`..`4P`) from `03c-test-fixtures.md`: underfilled/overfilled bars, invalid key `do = H`, invalid token `8` with exact column, unmatched `(` and `{`, leading `.` in bar `1`, `65_537` chars, `2_001` lines, depth-`4` nesting `((((1))))`, `13` parts, `257` measures, `65` events/bar, `L5:` verse, MIDI `> 108` and `< 21`, `__proto__:`/`constructor:` prototype-pollution guard (`({} as Record<string, unknown>).polluted === undefined`), and `60_000`-char linear-time `< 200 ms` ReDoS guard.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/engraver/__tests__/notasiAngkaProjectionParser.test.ts
  ```
- **`done_when`:** All tests in `notasiAngkaProjectionParser.test.ts` pass with `0` failures and `0` skipped cases.

---

### `NAPP-04` — Wave 1 Boundary, Ontology & Regression Verification (`AC-1`..`AC-4`, `AC-11`)
- **`deps`:** `["NAPP-03"]`
- **`blast_radius`:**
  - Read-only verification across `web/**`, `pkg/core/**`, and `docs/ontology.cue` *(no new files)*
- **Implementation Requirements:**
  - Run TypeScript typecheck, full web unit test suite (including `architectureBoundary.test.ts`), `bizwf ontology check`, Go core notation-agnostic check, LOC ceiling checks (`<= 500`), and `git diff --name-only` audit confirming zero edits outside the 3 Wave 1 exclusive write paths (plus epic docs).
- **`oracle`:**
  ```bash
  bizwf ontology check && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  go test -race -count=1 ./pkg/core/... && \
  test "$(wc -l < web/src/engraver/core/notasiAngkaProjection.ts)" -le 500 && \
  test "$(wc -l < web/src/engraver/core/notasiAngkaParser.ts)" -le 500 && \
  ! grep -i "notasi" web/src/engraver/index.ts
  ```
- **`done_when`:** `bizwf ontology check` exits `0` (`0` diagnostics), `npm --prefix web run typecheck` and `npm --prefix web run test` (including `architectureBoundary.test.ts` and `notasiAngkaProjectionParser.test.ts`) pass with `0` errors, `go test -race -count=1 ./pkg/core/...` passes, both core files are `<= 500` LOC, `web/src/engraver/index.ts` has zero `notasi` references, and `git diff --name-only` touches zero Protected/Forbidden or Wave 2 paths.

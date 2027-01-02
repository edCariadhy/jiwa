# 03c. Independent Test Plan & Fixtures — `notasi-angka-engraver-lens-and-parser`

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 1 of 2)  
> **Stage:** 3B — QA Agent (Black-Box Independent Oracle)  
> **Upstream Gate:** `02b-epic-prd.md` (human-approved; `bizwf check` column `4_Arch_UX_QA`, `ok: true`)  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md`, `01-destination-document.md`, `scripts/goal-notasi-angka-oracle.sh`, and `AGENTS.md`. Zero files under `internal/adapters/*` or `(^|/)src/*` were read or written.  
> **Target Test File for SEiT:** `web/src/engraver/__tests__/notasiAngkaLens.test.ts`

---

## 1. Execution Matrix & Global Oracles

| Gate | Command | Pass Condition | Covers |
| :--- | :--- | :--- | :--- |
| **G1 — Lens Unit & Hit-Map** | `npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts` | Exit `0`; all assertions green | AC-1..AC-10 |
| **G2 — Typecheck & Boundary** | `npm --prefix web run typecheck && npm --prefix web run test` | Exit `0`; `0` TS errors; `architectureBoundary.test.ts` green | AC-11 |
| **G3 — Frozen Goal Oracle** | `./scripts/goal-notasi-angka-oracle.sh` | `4/6` checks (`BIZWF_ORACLE_METRIC=66.67`); checks 1–4 `PASS` | AC-12 |
| **G4 — Path Isolation Guard** | `git status --porcelain` & `git diff --name-only` | Only `web/src/engraver/**` and `docs/epics/**` modified; `pkg/core/**`, `web/src/engraver/index.ts`, `web/src/editor/**` untouched | AC-8, AC-12 |
| **G5 — LOC & Purity Check** | `wc -l web/src/engraver/core/notasiAngka*.ts` | Each file `<= 500` lines; zero DOM tokens; zero `http(s)://` URLs | AC-1, AC-3, AC-5, AC-6, AC-11 |

---

## 2. Acceptance Criteria Fixtures & Mutant-Killing Cases (`AC-1` – `AC-12`)

### AC-1 (US-1) — Movable-Do Key, Octave & Chromatic Projection

**Module under test:** `web/src/engraver/core/notasiAngkaProjection.ts`

#### Deterministic Input & Expected Output Fixtures

**Fixture 1A — All 15 Key Signatures (`fifths: -7..+7`, Major & Minor)**

| `fifths` | Major Tonic | Major Header | Relative Minor Tonic | Minor Header |
| :---: | :---: | :--- | :---: | :--- |
| `-7` | `Cb` | `do = Cb` | `Ab` | `do = Cb (la = Ab)` |
| `-6` | `Gb` | `do = Gb` | `Eb` | `do = Gb (la = Eb)` |
| `-5` | `Db` | `do = Db` | `Bb` | `do = Db (la = Bb)` |
| `-4` | `Ab` | `do = Ab` | `F` | `do = Ab (la = F)` |
| `-3` | `Eb` | `do = Eb` | `C` | `do = Eb (la = C)` |
| `-2` | `Bb` | `do = Bb` | `G` | `do = Bb (la = G)` |
| `-1` | `F` | `do = F` | `D` | `do = F (la = D)` |
| `0` | `C` | `do = C` | `A` | `do = C (la = A)` |
| `+1` | `G` | `do = G` | `E` | `do = G (la = E)` |
| `+2` | `D` | `do = D` | `B` | `do = D (la = B)` |
| `+3` | `A` | `do = A` | `F#` | `do = A (la = F#)` |
| `+4` | `E` | `do = E` | `C#` | `do = E (la = C#)` |
| `+5` | `B` | `do = B` | `G#` | `do = B (la = G#)` |
| `+6` | `F#` | `do = F#` | `D#` | `do = F# (la = D#)` |
| `+7` | `C#` | `do = C#` | `A#` | `do = C# (la = A#)` |

**Fixture 1B — Diatonic Octave Anchor (`doBaseOctave`: `4` for `C..G`, `3` for `A..B`)**

Formula: `diff = (octave * 7 + stepIndex) - tonicDiatonic`, `octaveOffset = Math.floor(diff / 7)`, `degree = (((diff % 7) + 7) % 7) + 1`.

| Context | Input Pitch (`step`, `alter`, `octave`) | Key (`fifths`, `mode`) | Expected `degree` | Expected `octaveOffset` | Expected `slash` | Expected Token |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| *Abide With Me* Soprano tonic | `E`, `-1`, `4` | `-3`, `major` | `1` | `0` | `""` | `1` |
| *Abide With Me* Soprano high | `C`, `0`, `5` | `-3`, `major` | `6` | `0` | `""` | `6` |
| *Abide With Me* Soprano bar 7 raised 4th | `A`, `0`, `4` | `-3`, `major` | `4` | `0` | `"/"` | `4/` |
| *Abide With Me* Alto low | `D`, `0`, `4` | `-3`, `major` | `7` | `-1` | `""` | `7,` |
| *Abide With Me* Alto high | `F`, `0`, `4` | `-3`, `major` | `2` | `0` | `""` | `2` |
| *Abide With Me* Tenor range | `F`, `0`, `3` / `C`, `0`, `4` | `-3`, `major` | `2` / `6` | `-1` / `-1` | `""` | `2,` / `6,` |
| *Abide With Me* Bass low | `G`, `0`, `2` | `-3`, `major` | `3` | `-2` | `""` | `3,,` |
| *Abide With Me* Bass high | `E`, `-1`, `3` | `-3`, `major` | `1` | `-1` | `""` | `1,` |
| Lowered 7th in `Eb` major | `D`, `-1`, `4` | `-3`, `major` | `7` | `-1` | `"\\"` | `7\,` |
| High-key anchor check (`A` major) | `A`, `0`, `3` | `+3`, `major` | `1` | `0` | `""` | `1` |
| High-key anchor check (`B` major) | `B`, `0`, `3` | `+5`, `major` | `1` | `0` | `""` | `1` |
| Enharmonic boundary `Cb4` vs `B3` | `C`, `-1`, `4` vs `B`, `0`, `3` | `0`, `major` | `1` vs `7` | `0` vs `-1` | `"\\"` vs `""` | `1\` vs `7,` |
| Enharmonic boundary `E#4` vs `F4` | `E`, `+1`, `4` vs `F`, `0`, `4` | `0`, `major` | `3` vs `4` | `0` vs `0` | `"/"` vs `""` | `3/` vs `4` |
| Double sharp/flat safety | `F`, `+2`, `4` / `B`, `-2`, `4` | `0`, `major` | `4` / `7` | `0` / `0` | double-raised / double-lowered | no throw |

**Fixture 1C — Mid-Score Key Change**
- Input: Measure `0` has `fifths: 0, mode: "major"` (`C4` -> `1`), Measure `1` has `fifths: -3, mode: "major"` (`Eb4` -> `1`, `A4` -> `4/`), Measure `2` omits `keySignature` (inherits `fifths: -3`).
- Expected: Measure `1` carries inline key-change label `do = Eb`; Measure `2` continues projecting in `Eb` major (`Eb4` -> `1`, NOT `3\`).

#### Boundary & Mutant-Killing Cases
- **Kills semitone mod-12 mutant:** `Cb4` and `B3` in `C` major must yield different `(degree, octaveOffset, slash)` tuples (`(1, 0, "\")` vs `(7, -1, "")`).
- **Kills raw-`alter` mutant:** `A4` (`alter: 0`) in `Eb` major (default `Ab`) must emit `4/`, NOT `4`.
- **Kills fixed-`C4`-octave mutant:** In `A` major and `B` major, `A3` and `B3` must have `octaveOffset: 0` (NOT `-1`).
- **Kills relative-major omission mutant:** `fifths: -3, mode: "minor"` must emit `do = Eb (la = C)`, with `C4` mapped to degree `6` (NOT `1`).
- **Kills key-change reset mutant:** Measure `2` following a mid-score key change at measure `1` must retain the new key.
- **Purity & LOC:** `notasiAngkaProjection.ts` is `<= 500` lines and contains zero DOM tokens.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
wc -l web/src/engraver/core/notasiAngkaProjection.ts
```

---

### AC-2 (US-1) — Exact Rational Sustain Dots, Ties, Chords & Overbars

**Module under test:** `web/src/engraver/core/notasiAngkaProjection.ts`

#### Deterministic Input & Expected Output Fixtures

**Fixture 2A — Active `beatUnit` by Meter**
- `4/4`, `3/4`, `2/4` -> `beatUnit = 1/4`
- `6/8`, `3/8` -> `beatUnit = 1/8`
- `2/2` -> `beatUnit = 1/2`

**Fixture 2B — Duration-to-Slot & Overbar Level Matrix (in `4/4`, `beatUnit = 1/4`)**

| Event Duration | `slotDur / beatUnit` | Visual Slots | Overbar Level |
| :--- | :---: | :--- | :---: |
| `1/1` (whole) | `4/1` | `1`, `.`, `.`, `.` | `0` |
| `1/2` (half) | `2/1` | `1`, `.` | `0` |
| `3/4` (dotted half) | `3/1` | `1`, `.`, `.` | `0` |
| `1/4` (quarter) | `1/1` | `1` | `0` |
| `1/8` (eighth) | `1/2` | primary (`1/8`) | `1` |
| `1/12` (triplet eighth) | `1/3` | primary (`1/12`) | `1` |
| `1/16` (sixteenth) | `1/4` | primary (`1/16`) | `2` |
| `1/32` (thirty-second) | `1/8` | primary (`1/32`) | `3` |
| `3/16` + `1/16` (dotted eighth + sixteenth) | `3/4` -> split `1/2 + 1/4` | primary (`1/8`, lvl `1`) + `.` (`1/16`, lvl `2`) + note (`1/16`, lvl `2`) | `1` spanning all 3, `2` spanning dot+16th |
| `3/32` (dotted sixteenth) | `3/8` -> split `1/4 + 1/8` | primary (`1/16`, lvl `2`) + `.` (`1/32`, lvl `3`) | `2` spanning both, `3` on dot |

**Fixture 2C — *Abide With Me* Specific Musical Cases**
- **Bass bar `6` (`3/8 + 1/8` across beats 3–4):** Dotted quarter `Eb3` at beat 3 emits primary `1,` at beat 3 (`0` bars), sustain dot `.` at beat 4 (`1/8`, level `1`), followed by eighth `D3` (`7,,`, `1/8`, level `1`). Both `.` and `7,,` share a single contiguous level-`1` overbar in beat bucket 3.
- **Tenor bar `4` tied continuation (`e_156`):** `SpanIndex.isTiedContinuation("e_156") === true`. Projects as primary sustain dot `.` inside its own `<g class="note">` and keeps its own `EventHitBox`.
- **Rests:** Quarter rest projects as `0`; half rest across two beats projects as `0 0`.
- **Chords:** `[Eb4, G4, Bb4]` in `Eb` major stacks vertically top-to-bottom as `5`, `3`, `1` inside a single `<g class="note chord">` with `1` `EventHitBox`.

#### Boundary & Mutant-Killing Cases
- **Kills floating-point drift mutant:** Three `1/12` triplet eighths must sum to exact `1/4` (`Rational.of(1, 4)`), grouped under one level-`1` overbar in the same beat bucket.
- **Kills cross-beat beaming mutant:** Four consecutive eighths across beats 1 and 2 must form **two** separate level-`1` overbar groups (bucket 0 and bucket 1), never one 4-note bar across beats.
- **Kills dropped-tie mutant:** Removing or merging `e_156`'s hitbox must fail `HitMapCoverageSpec`.
- **Kills inverted-chord mutant:** Highest pitch must sit at the smallest Y coordinate (top) and lowest pitch at the largest Y coordinate (bottom).
- **Kills duplicate-`Rational` mutant:** File must import `Rational` from `../../contracts/rational`.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
```

---

### AC-3 (US-2) — Pure *Notasi Angka* Text Parser & Round-Trip Determinism

**Module under test:** `web/src/engraver/core/notasiAngkaParser.ts`

#### Deterministic Input & Expected Output Fixtures

**Fixture 3A — Four-Part SATB Excerpt**
```text
title: Abide With Me
composer: W. H. Monk
do = Eb
time: 4/4
tempo: 96
S: 3 . 3 2 | 1 . 5 . |
L1(S): A- bide with | me; fast |
A: 1 . 7, 7, | 1 . 1 . |
T: 5, . 5, 4, | 3, . 5, . |
B: 1, . 5,, 5,, | 6,, 5,, 3,, . |
```
Expected:
- `result.ok === true`
- `validateEngraverInput(result.score)` returns `[]`
- Every structural ID matches `/^[a-z]+_[1-9][0-9]*$/` (`m_`, `p_`, `s_`, `v_`, `e_`, `t_`, `sl_`)
- `result.commands` contains valid typed commands including `InitEnsemblePreset`, `PutEvent`, and `SetEventLyrics`
- Repeated calls produce identical serialized JSON (`JSON.stringify(r1) === JSON.stringify(r2)`)
- Passing `result.score` to `NotasiAngkaEngraver.render(score, { pageWidthPx: 1200 })` returns `validateHitMapCoverage(score, rendered) === []`

**Fixture 3B — Syntax Feature Coverage**
- Minor key header: `do = Eb (la = C)`
- Single-part tag: `M:` and numbered voices `V1:`..`V4:`
- Chromatic slashes: `4/` (raised), `7\` (lowered)
- Octave suffixes: `'`, `''` (up), `,`, `,,` (down)
- Rests: `0`
- Cross-bar tie: `M: 1 . 2 3 | . 4 5 6 |` emits a `TieSpanDTO` connecting bar 1's final note (`3`) to bar 2's leading tied continuation (`3`), plus `AddSpan` command
- Parenthesized beat subdivisions: `(1 2)` (two eighths), `(1 2 3)` (triplet), nested `(1 (2 3))` (depth 2) and `(1 (2 (3 4)))` (depth 3)
- Curly slur group: `{1 2 3}` emits `SlurSpanDTO` and `AddSpan` command
- Barlines: single `|`, double `||`, repeat start `|:`, repeat end `:|`, repeat both `:|:`, emitting `SetBarline` commands
- Multi-verse lyrics: `L1(S):` through `L4(S):` (and default `L:`) attached to correct verse indexes `1..4`

#### Boundary & Mutant-Killing Cases
- **Kills non-deterministic ID mutant:** Calling `parseNotasiAngka` twice in a row must yield identical `m_`, `p_`, `e_`, `t_`, `sl_` IDs (no global auto-increment leak).
- **Kills cross-bar tie omission mutant:** Leading `.` immediately after `|` in measure `>= 2` must preserve the previous measure's final pitch and create a `TieSpanDTO`.
- **Kills invalid command emission mutant:** Every emitted command must carry a recognized discriminant (`InitEnsemblePreset`, `AddPart`, `SetBarline`, `PutEvent`, `SetEventLyrics`, `AddSpan`).
- **Purity & LOC:** `notasiAngkaParser.ts` is `<= 500` lines with zero DOM tokens and zero `pkg/core` or `editor` imports.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
wc -l web/src/engraver/core/notasiAngkaParser.ts
```

---

### AC-4 (US-2) — Parser Malformed-Input Diagnostics & DoS Guards

**Module under test:** `web/src/engraver/core/notasiAngkaParser.ts`

#### Deterministic Negative Fixtures (all must return `{ ok: false, errors }` with `{ code, line, column, message }`, never throw/hang)

| Case | Input Payload | Expected Behavior |
| :--- | :--- | :--- |
| **4A — Underfilled bar** | `do = C\ntime: 4/4\nM: 1 2 3 |` | `ok: false`, error referencing bar capacity on line 3 |
| **4B — Overfilled bar** | `do = C\ntime: 4/4\nM: 1 2 3 4 5 |` | `ok: false`, error referencing bar capacity on line 3 |
| **4C — Invalid key** | `do = H\nM: 1 2 3 4 |` | `ok: false`, invalid key diagnostic |
| **4D — Invalid token** | `do = C\nM: 1 2 8 4 |` | `ok: false`, invalid token diagnostic with exact column |
| **4E — Unmatched delimiters** | `do = C\nM: (1 2 3 4 |` and `M: {1 2 3 4 |` | `ok: false`, delimiter error |
| **4F — Leading tie in bar 1** | `do = C\nM: . 2 3 4 |` | `ok: false`, no preceding note to sustain/tie |
| **4G — Oversized char count** | `" ".repeat(65_537)` | `ok: false` (exceeds `65_536` chars) |
| **4H — Oversized line count** | `"\n".repeat(2_001)` | `ok: false` (exceeds `2_000` lines) |
| **4I — Deep beam nesting** | `do = C\nM: ((((1)))) 2 3 4 |` | `ok: false` (exceeds depth `3`) |
| **4J — Too many parts** | `13` distinct part tags | `ok: false` (exceeds `12` parts) |
| **4K — Too many measures** | `257` measures of `1 2 3 4 |` | `ok: false` (exceeds `256` measures) |
| **4L — Too many events/bar** | `65` subdivided events in one bar | `ok: false` (exceeds `64` events/bar-voice) |
| **4M — Too many verses** | `L1:`..`L5:` | `ok: false` (exceeds `4` lyric verses) |
| **4N — MIDI out of range** | `do = C\nM: 1'''''' 2 3 4 |` (`> 108`) and `1,,,,,` (`< 21`) | `ok: false` (MIDI outside `21..108`) |
| **4O — Prototype pollution** | `__proto__: 1 2 3 4 |\nconstructor: 1 2 3 4 |` | `ok: false` or safe `Map` handling; `Object.prototype` unmodified |
| **4P — ReDoS timing guard** | `60_000` chars of repeated spaces / valid bar tokens | Completes in `< 200 ms` (linear `O(n)`) |

#### Boundary & Mutant-Killing Cases
- **Kills off-by-one ceiling mutant:** Exact limit (`65_536` chars? or valid small score at nesting depth `3`) is accepted, while limit `+ 1` (`depth 4`, `65_537` chars, `2_001` lines, `13` parts, `257` bars, `65` events/bar, `5` verses) is rejected.
- **Kills plain-object indexing mutant:** `({} as Record<string, unknown>).polluted` remains `undefined` after parsing `__proto__:` and `toString:`.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
```

---

### AC-5 (US-3) — Zero-DOM Responsive Beat-Grid Layout & Pagination

**Module under test:** `web/src/engraver/core/notasiAngkaLayout.ts`

#### Deterministic Input & Expected Output Fixtures

| Case | Input | Expected Geometry |
| :--- | :--- | :--- |
| **5A — Desktop wrapping** | *Abide With Me* (`8` bars, `4` staves), `pageWidthPx: 1200` | `2` systems of `4` bars (`[4, 4]`); `page.width <= 1200`; `viewBox` width `1200` |
| **5B — Mobile 390px wrapping** | *Abide With Me*, `pageWidthPx: 390` | `<= 2` bars/system (`[2, 2, 2, 2]`); `page.width <= 390` |
| **5C — Mobile 360px wrapping** | *Abide With Me*, `pageWidthPx: 360` | `<= 2` bars/system (`[2, 2, 2, 2]`); `page.width <= 360` |
| **5D — Pagination mode** | *Abide With Me*, `mode: "paginated"`, tight `pageHeightPx` | `pages.length >= 2`; global `systemIndex` strictly contiguous (`0, 1, 2, ...`) |
| **5E — Continuous mode** | *Abide With Me*, `mode: "continuous"` (default) | `pages.length === 1` |
| **5F — Cross-staff beat grid** | Simultaneous beat offsets in S/A/T/B of bar 1 | All 4 staves align at identical X coordinates for matching rational offsets |
| **5G — System gap & bar-number clearance** | *Abide With Me*, desktop & mobile | Gap between adjacent systems `>= 24px`; `staff1.top - mNumBBox.bottom >= 6px` |
| **5H — Pickup bar** | Score with anacrusis measure `0` | Pickup bar `mNumBBox === null`; measure `1` has positive `mNumBBox` |
| **5I — Dense bar compression** | `16` sixteenth notes in 1 bar at `pageWidthPx: 360` | Right edge `<= 360px`; monotonic `anchorX` preserved (sub-pixel OK) |
| **5J — Multi-voice & grace notes** | `layerN: 1..4` and grace note before principal note | Separate vertical sub-rows per layer; grace note `anchorX < principal.anchorX` |
| **5K — Compact archival header** | *Abide With Me*, page `0` | `30px` header strip with `do = Eb` (left) and `4/4` / `96` (right) |

#### Boundary & Mutant-Killing Cases
- **Kills overflow mutant:** Every `page.width <= Math.max(1, Math.floor(options.pageWidthPx))` across `360`, `390`, `1200`, `1440`.
- **Kills page-local `systemIndex` mutant:** In paginated mode, page `1`'s first system index equals `page0.systems.length`, NOT `0`.
- **Kills `mNumBBox` collision mutant:** Clicking Soprano top edge cannot intersect `mNumBBox` (`mNumBBox.y + mNumBBox.height <= staff1Top - 6`).
- **Purity & LOC:** `notasiAngkaLayout.ts` is `<= 500` lines with zero DOM tokens (`getBBox`, `document`, `window`, `SVGElement`, etc.).

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
wc -l web/src/engraver/core/notasiAngkaLayout.ts
```

---

### AC-6 (US-4) — Offline-Safe, Spotlight-Compatible SVG Generation

**Module under test:** `web/src/engraver/core/notasiAngkaSvg.ts`

#### Deterministic Assertions on Rendered SVG Markup
- Starts with `<svg ` carrying `viewBox="..."`, `width="..."`, `height="..."`, and `data-lens="notasi-angka"`.
- **No `xmlns` attribute** and **zero** `http://` or `https://` substrings anywhere in emitted SVG (or source file).
- Contains `<title>`, `do = Eb` header text, `g.staff[data-n="1"]`..`g.staff[data-n="4"]`, `g.measure`, `g.note`, `g.rest` (when rests present), and `g.mNum` on numbered bars.
- **Spotlight anti-double-dimming:** `g.labelAbbr`, `g.slur`, `g.dynam`, `g.hairpin`, and `g.dir` with `[data-staff]` appear as **siblings outside** `g.staff[data-n]`. No descendant inside `g.staff[data-n]` carries a `data-staff` attribute.
- **Verovio volta CSS guard:** Zero `<g class="ending">` elements appear immediately before `<g class="measure">`; volta brackets render inside `g.measure` as `<g class="voltaBracket">`.
- **Offline typography:** Numerals/rests/sustain dots use `var(--font-sans, ...)` with `tabular-nums` (never `JetBrains Mono`). Text metadata/lyrics/bar numbers/labels use `var(--font-score, ...)`.
- **Allowed tag allowlist only:** `<svg>`, `<title>`, `<style>`, `<g>`, `<text>`, `<line>`, `<path>`, `<circle>`, `<rect>`.

#### Boundary & Mutant-Killing Cases
- **Kills `xmlns` boundary mutant:** Emitting `xmlns="http://www.w3.org/2000/svg"` fails both this test and `architectureBoundary.test.ts`.
- **Kills double-dimming mutant:** Any `[data-staff]` inside `g.staff[data-n]` fails.
- **Kills volta transform trap mutant:** Any `<g class="ending">` preceding `<g class="measure">` fails.
- **Purity & LOC:** `notasiAngkaSvg.ts` is `<= 500` lines with zero DOM tokens.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
wc -l web/src/engraver/core/notasiAngkaSvg.ts
```

---

### AC-7 (US-4) — SVG DOM-XSS & Coordinate Hardening

**Module under test:** `web/src/engraver/core/notasiAngkaSvg.ts`

#### Adversarial Input Fixtures
Inject the following payloads across `title`, `composer`, part names, lyric syllables, directions, volta labels, and IDs:
1. `<script>alert(1)</script>`
2. `<img src=x onerror=alert(1)>`
3. `"><svg onload=alert(1)>`
4. `'<foreignObject><body onload=alert(1)></body></foreignObject>`
5. `<use href="javascript:alert(1)"/>`
6. Control characters: `"A\u0000b\u0007c\u001bd\u007fe"`
7. Non-finite coordinate test (direct SVG serializer call or layout boundary): `NaN`, `Infinity`, `-Infinity`

#### Expected Output Assertions
- Zero unescaped `<script`, `<img`, `<foreignObject`, `<use`, or `on[a-z]+=` attributes in emitted SVG.
- Literal angle brackets/quotes/ampersands are XML/HTML-escaped (`&lt;`, `&gt;`, `&quot;`, `&#39;` or `&apos;`, `&amp;`).
- Zero raw C0 (`\u0000`–`\u001f`) or DEL (`\u007f`) control characters in output.
- Zero `NaN` or `Infinity` strings in any SVG coordinate attribute.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
```

---

### AC-8 (US-5) — Standalone Lazy-Loadable `NotasiAngkaEngraver`

**Module under test:** `web/src/engraver/notasiAngkaEngraver.ts`

#### Deterministic Lifecycle Fixtures
1. **Exports:** `NotasiAngkaEngraver` class and `createNotasiAngkaEngraver()` factory exported from `web/src/engraver/notasiAngkaEngraver.ts`.
2. **Uninitialized render:** Calling `render(score, opts)` before `init()` rejects/throws `ErrEngraverNotReady`.
3. **Idempotent init:** Calling `init()` twice succeeds without error.
4. **Invalid input non-poisoning rollback:** After `init()`, calling `render()` with invalid `RenderConfig` (e.g., `pageWidthPx: 0` or `pageWidthPx: Number.NaN`) or malformed `ScoreDTO` throws `ErrInvalidScoreInput`. Calling `render()` immediately afterward with valid *Abide With Me* input **succeeds** (state remains `"Ready"`).
5. **Hit-map enforcement:** `render()` delegates through `buildRenderedScore(score, rawPages, durationMs)` so incomplete hit-map geometry throws `ErrHitMapIncomplete`.
6. **Disposed state:** After `dispose()`, both `init()` and `render()` reject/throw `ErrEngraverDisposed`.
7. **Lazy isolation:** `web/src/engraver/index.ts` contains zero imports or re-exports of `NotasiAngkaEngraver` or `notasiAngka*`.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
! grep -i "notasi" web/src/engraver/index.ts
```

---

### AC-9 (US-6) — 100% *Abide With Me* SATB Hit-Map Bijection

**Input fixture:** `web/src/editor/adapters/demoAbideWithMe.json` (`8` measures, `91` events, `4` SATB staves, `Eb` major, `4/4`, `96` BPM)

#### Expected Output Assertions (at `pageWidthPx: 1200`, `390`, and `360`)
- `validateHitMapCoverage(score, rendered)` returns `[]` at all three widths.
- Exactly `91` AST `eventId`s resolve to finite non-zero `EventHitBox` entries.
- Exactly `8` numbered measures have positive `mNumBBox`.
- `rendered.staves.length === rendered.systems.length * 4`.
- Within every `(measureId, staffId, voiceId)`, `eBox[i].anchorX > eBox[i - 1].anchorX`.
- Every `page.width <= options.pageWidthPx`.

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
```

---

### AC-10 (US-6) — Comprehensive Projection, Parser & Edge-Case Suite

`web/src/engraver/__tests__/notasiAngkaLens.test.ts` must include explicit passing test cases for all of the following:
- All `15` major and `15` minor keys (`fifths: -7..+7`)
- Mid-score key changes with carry-forward
- Chromatic slashes (`4/`, `7\`, double sharp/flat safety) and enharmonic boundaries (`Cb4`/`B3`, `E#4`/`F4`)
- Octave dots (`-2..+2`) and high-key `A`/`B` anchor rule
- Rational overbars (`3/8 + 1/8` Bass bar 6 `. 7`, `1/16`, `1/32`, `3/16 + 1/16`, `1/12` triplets)
- Tied continuations (Tenor bar 4 `e_156` rendered as `.` with preserved `EventHitBox`)
- Chords (stacked vertically, single `EventHitBox`)
- Multi-voice layers (`1..4`)
- Pickup bars (`mNumBBox === null`)
- Grace notes (offset left of principal note)
- Multi-stanza lyrics (`verses 1..4`)
- Slurs (`g.slur[data-staff]` sibling outside `g.staff`)
- Parser-to-engraver round-trips (`parseNotasiAngka` -> `NotasiAngkaEngraver.render` -> `validateHitMapCoverage === []`)
- SVG XSS sanitization and finite-coordinate hardening
- Parser DoS/ReDoS bounds and prototype-pollution guards

#### SEiT Verification Oracle
```bash
npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
```

---

### AC-11 (US-6) — Architecture Boundary, Typecheck & Full Web Test Gate

#### SEiT Verification Oracle
```bash
npm --prefix web run typecheck && npm --prefix web run test
```
Expected: exit `0`, `0` TypeScript errors, and `architectureBoundary.test.ts` passing (`<= 500` LOC per file under `web/src/engraver/core/`, zero DOM/cross-domain imports, zero external URLs, zero duplicate `Rational`, zero stub markers).

---

### AC-12 (US-6) — Goal Oracle Lift & Charter Guardrails

#### SEiT Verification Oracle
```bash
./scripts/goal-notasi-angka-oracle.sh
git diff --name-only
```
Expected:
- Oracle emits `BIZWF_ORACLE_METRIC=66.67` and `NOTASI_ANGKA_SUMMARY: checks=4/6` with these exact 4 checks passing:
  1. `check:go-core-ast-notation-agnostic`
  2. `check:notasi-angka-lens-renderer-and-parser`
  3. `check:notasi-angka-bbox-hitmap-contract`
  4. `check:web-typecheck-and-unit-tests`
- Checks 5 and 6 (`check:zero-default-toolbar-footprint`, `check:e2e-notasi-angka-lens-rehearsal-parity`) remain out of scope for Epic 1 (Epic 2 Playwright E2E).
- `git diff --name-only` contains zero paths under `pkg/core/**`, `web/src/engraver/index.ts`, `web/src/editor/**`, `web/vite.config.ts`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

# 05a. TRD II — Domain & Essential Complexity Design (`notasi-angka-projection-and-parser`)

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `notasi-angka-projection-and-parser` (Wave 1; merges onto `main` before Wave 2 `notasi-angka-layout-svg-and-tests`)  
> **Upstream Gates:** [01-destination-document.md](../../01-destination-document.md) (approved), [02b-epic-prd.md](../../02b-epic-prd.md) (approved), [03c-test-fixtures.md](../../03c-test-fixtures.md) (approved), [04a-trd-i-c4.md](../../04a-trd-i-c4.md) (`approved_by: human`), [docs/ontology.cue](../../../../ontology.cue), [AGENTS.md](../../../../../AGENTS.md)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false` *(pure deterministic projection and parsing functions with zero mutable session state machine)*  
> **Exclusive Write Scope:** `web/src/engraver/core/notasiAngkaProjection.ts`, `web/src/engraver/core/notasiAngkaParser.ts`, `web/src/engraver/__tests__/notasiAngkaProjectionParser.test.ts`

---

## In Three Sentences

Choir directors need authentic Indonesian numbered musical notation without adding notation-specific rules to the Go core. This Wave 1 design introduces a pure movable-do projection module and a linear-time numbered-text parser that translate between canonical scores, projected beat slots, and replayable core commands. Sharing one invertible diatonic scale model between both modules keeps each file well below the line limit while guaranteeing lossless pitch round-trips and exact rational rhythm math.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Additions** | `notasiAngkaProjection.ts` (~400 LOC) and `notasiAngkaParser.ts` (~420 LOC) |
| **Shared Diatonic Model** | Single invertible `MovableDoScale` value object across projection and parsing |
| **Exact Rhythm Math** | Imports `Rational` from contracts with zero floating-point beat arithmetic |
| **Security & DoS Bounds** | Linear-time character scanner, zero backtracking regexes, `Map`-only lookups |
| **Wave 2 Seam** | Freezes `ProjectedNotasiScore` and `ParseNotasiAngkaResult` for Wave 2 layout |
| **Verification Gates** | `AC-1`..`AC-4`, `architectureBoundary.test.ts`, typecheck, `bizwf ontology check` |

---

## Worked Concrete Example (*Abide With Me* Projection & Round-Trip)

Follow choir director Sari and arranger Budi through Wave 1 using *Abide With Me* (`Eb` major, `4/4`, `96` BPM, `8` bars, `91` events):

1. **Resolve the relative movable-do scale:** `MovableDoScale` reads `fifths: -3` and `mode: "major"` from measure `0`. It emits the header `do = Eb` and anchors the undotted middle octave at `Eb4`, keeping all twenty Soprano notes undotted (`0`).
2. **Project chromatic slashes and octave dots:** In Soprano bar `7`, `A4` natural exceeds the key's default `Ab` by one semitone and projects to raised fourth (`4/`). In Bass bar `6`, `Ab2` sits two octaves below `Eb4` and projects to `4,,`.
3. **Split rational sustain dots and overbars:** In Bass bar `6`, dotted quarter `Eb3` (`3/8`) splits across the beat-`4` boundary into primary `1,` (`1/4`, level `0`) and sustain `.` (`1/8`, level `1`). The sustain dot and following eighth `D3` (`7,,`, `1/8`, level `1`) share beat bucket `3` and merge into one level-`1` overbar group.
4. **Preserve tied continuation events:** In Tenor bar `4`, `SpanIndex.isTiedContinuation` flags `e_156` as tied from `e_154`. Projection emits a primary `"sustain"` slot inside `e_156`'s own `ProjectedEvent` so Wave 2 preserves all `91` event hit-boxes.
5. **Parse numbered text back to score and commands:** Budi passes a four-voice numbered excerpt to `parseNotasiAngka`. The linear scanner tokenizes degrees, octave suffixes, slashes, subdivisions, ties, slurs, and lyrics, builds deterministic canonical IDs, validates the score via `validateEngraverInput`, and returns `{ ok: true, score, commands }`.

---

## 1. First-Principles Domain Invariants

This domain models **two pure, deterministic mathematical transformations**:

- **Projection:** `ScoreDTO -> ProjectedNotasiScore | EngraverError("ErrInvalidScoreInput")`
- **Text Parsing:** `string -> { ok: true, score: ScoreDTO, commands: Command[] } | { ok: false, errors: NotasiParseError[] }`

Neither transformation holds mutable session state or async lifecycle transitions, confirming `state_diagram_needed: false` by first principles.

### Irreducible Domain Truths

1. **Relative Movable-Do Key Algebra (`15` Keys):** Every `fifths` value from `-7` to `+7` maps deterministically to one relative major `do` tonic and one relative minor `la` tonic. Major keys render `do = <Major>`; minor keys render `do = <Major> (la = <Minor>)` with the minor tonic mapped to degree `6`.
2. **Diatonic Step-Space Invertibility:** Pitch-to-degree projection operates strictly in diatonic step space (`C=0` through `B=6`), never semitone modulo-12 math. Anchoring `doBaseOctave` at `4` for tonics `C..G` and `3` for `A..B` guarantees enharmonic separation (`Cb4` vs `B3`) and strict round-trip invertibility.
3. **Key-Relative Chromatic Slash Semantics:** Accidental slashes represent delta `pitch.alter - keySpec.defaultAlter(pitch.step)`. Delta `0` emits `"none"`, `+1` emits `"raised"`, `-1` emits `"lowered"`, `>= +2` emits `"double-raised"`, and `<= -2` emits `"double-lowered"` without throwing.
4. **Mid-Score Key Change Carry-Forward:** Any `measureMap[i].keySignature` after measure `0` replaces the active scale from measure `i` onward and populates `keyChangeLabel`. Subsequent measures without a new key signature inherit that active scale.
5. **Exact Rational Beat-Boundary & Dotted Sub-Beat Decomposition:** All beat math uses `Rational` from contracts with zero floating-point beats. Each event splits at metric beat boundaries (`beatUnit = 1 / beatType`), and sub-beat slices equal to `3/4` or `3/8` of a beat split into half-plus-quarter sustain pairs.
6. **Beat-Bucket Overbar Partitioning:** Every non-grace slot receives overbar level `0` (`>= 1`), `1` (`[1/2, 1)` or triplet `1/3`), `2` (`[1/4, 1/2)`), or `3` (`< 1/4`) relative to `beatUnit`. Maximal contiguous runs at each level `1..3` group strictly within one metric beat bucket (`bucketIndex(beatUnit)`), never crossing beats.
7. **AST Event Bijection & Chord Ordering:** Tied continuation events keep their own `ProjectedEvent` with a primary `"sustain"` slot so zero AST events vanish. Chords sort digits top-to-bottom by descending sounding MIDI inside one primary `"chord"` slot.
8. **Linear-Time Parsing, Canonical IDs & DoS Ceilings:** The text parser runs in single-pass `O(n)` time with zero backtracking regexes and `Map`-only registries. Every successful parse mints fresh deterministic IDs matching `^[a-z]+_[1-9][0-9]*$` and passes `validateEngraverInput` before returning `ok: true`.

### Relative Movable-Do Key Tables (`fifths: -7..+7`)

#### Flat Keys (`fifths: -7..-1`)

| `fifths` | Major Tonic (`do`) | Base Octave | Minor Header (`mode: "minor"`) |
| :---: | :---: | :---: | :--- |
| `-7` | `Cb` | `4` | `do = Cb (la = Ab)` |
| `-6` | `Gb` | `4` | `do = Gb (la = Eb)` |
| `-5` | `Db` | `4` | `do = Db (la = Bb)` |
| `-4` | `Ab` | `3` | `do = Ab (la = F)` |
| `-3` | `Eb` | `4` | `do = Eb (la = C)` |
| `-2` | `Bb` | `3` | `do = Bb (la = G)` |
| `-1` | `F` | `4` | `do = F (la = D)` |

#### Natural & Sharp Keys (`fifths: 0..+7`)

| `fifths` | Major Tonic (`do`) | Base Octave | Minor Header (`mode: "minor"`) |
| :---: | :---: | :---: | :--- |
| `0` | `C` | `4` | `do = C (la = A)` |
| `+1` | `G` | `4` | `do = G (la = E)` |
| `+2` | `D` | `4` | `do = D (la = B)` |
| `+3` | `A` | `3` | `do = A (la = F#)` |
| `+4` | `E` | `4` | `do = E (la = C#)` |
| `+5` | `B` | `3` | `do = B (la = G#)` |
| `+6` | `F#` | `4` | `do = F# (la = D#)` |
| `+7` | `C#` | `4` | `do = C# (la = A#)` |

### Parser Hard Security & Complexity Ceilings

| Bound | Hard Ceiling | Rejection Code |
| :--- | :---: | :--- |
| **Input characters** | `65_536` chars | `ErrInputLimitExceeded` |
| **Input lines** | `2_000` lines | `ErrInputLimitExceeded` |
| **Distinct parts** | `12` parts | `ErrInputLimitExceeded` |
| **Measures per part** | `256` measures | `ErrInputLimitExceeded` |
| **Events per bar-voice** | `64` events | `ErrInputLimitExceeded` |
| **Total score events** | `8_192` events | `ErrInputLimitExceeded` |
| **Lyric verses** | `4` verses (`1..4`) | `ErrInvalidHeader` |
| **Subdivision depth** | `3` nested groups | `ErrBeamDepth` |
| **Sounding pitch range** | MIDI `21..108` (`A0..C8`) | `ErrPitchRange` |

---

## 2. Essential Complexity (Pure Domain Core)

Both Wave 1 modules live inside `web/src/engraver/core/` with zero DOM tokens, zero browser globals, zero external URLs, and zero imports from sibling domains.

### 2.1 `web/src/engraver/core/notasiAngkaProjection.ts` (~380–430 LOC, ceiling `<= 500`)

Reuses `Rational` from contracts plus `EngraverError`, `KeySignatureSpec`, `MetricContext`, `SpanIndex`, `computeMidiPitch`, and `isValidPitchInRange` from existing core files.

- **`MovableDoScale` (Immutable Value Object):**
  - Constructed via `fromKeySignature(keySig)`, `fromKeySpec(keySpec)`, or `parseDoHeader(raw)` (supporting `do = <Major>` and `do = <Major> (la = <Minor>)` with exact relative-minor verification).
  - Computes `diatonicNumber(step, octave) = octave * 7 + stepIndex` and `tonicDiatonic = doBaseOctave * 7 + tonicStepIndex`.
  - `projectPitch(pitch)` returns `{ degree, octaveOffset, slash }` using Euclidean division `Math.floor(diff / 7)` and `(((diff % 7) + 7) % 7) + 1`.
  - `toPitch(digit)` reconstructs the exact spelled `Pitch`, validating `alter` in `-2..+2` and `isValidPitchInRange(pitch)` so parser round-trips stay lossless.
- **`NotasiOverbarPolicy` (Stateless Strategy):**
  - `beatUnitFor(ts)` returns `Rational.of(1, ts.beatType)` (`1/4` in `4/4`, `1/8` in `6/8`, `1/2` in `2/2`).
  - `levelForRatio(ratio)` maps `>= 1` to `0`, `>= 1/2` or `=== 1/3` to `1`, `>= 1/4` to `2`, and `< 1/4` to `3`.
  - `decomposeEventSlots(...)` splits regular events across metric beat boundaries `(k * beatUnit) - metricOrigin`, splits `3/4`-beat and `3/8`-beat slices into primary plus sustain pairs, emits visual `"rest"` slots per beat for multi-beat rests, and preserves grace notes at `duration = 0` with `overbarLevel = 0`.
  - `groupOverbars(slots, beatUnit, metricOrigin)` scans non-grace slots for each level `1..3` and emits maximal contiguous `ProjectedOverbarGroup` runs within each metric beat bucket.
- **`NotasiAngkaProjector` (Pure Domain Service):**
  - Indexes global 1-based `staffNByStaffId` and `eventLocationById`, builds `SpanIndex.fromScore`, tracks active `TimeSignature` and `MovableDoScale` across `score.measureMap`, projects all staves and voices, collects sorted deduplicated `unifiedOffsets` per measure, and projects non-tie spans into `ProjectedSpans` (`slurs`, `dynamics`, `hairpins`, `directions`).
  - Exposes exported facade functions `formatDoKeyLabel`, `projectPitchToNotasiDigit`, and `projectScoreToNotasiAngka`.

### 2.2 `web/src/engraver/core/notasiAngkaParser.ts` (~390–440 LOC, ceiling `<= 500`)

Reuses `Rational` from contracts, `MovableDoScale` from `./notasiAngkaProjection`, `validateEngraverInput` from `./validate`, and `Specification` from `./ports`.

- **`NotasiInputBoundsSpec` (implements `Specification<string>`):**
  - Verifies input type, `<= 65_536` characters, and `<= 2_000` lines in one linear pass with zero regex backtracking.
- **`NotasiLineScanner` (Linear `O(n)` Character Tokenizer):**
  - Scans each part line left-to-right with exact 1-based `(line, column)` tracking.
  - Emits typed tokens for barlines (`single`, `double`, `repeat-start`, `repeat-end`, `repeat-both` accepting both `:|:` and `:||:`), grouping delimiters `(`, `)`, `{`, `}`, rest `0`, sustain `.`, and note tokens (digit `1`–`7`, optional `/` or `\` or `//` or `\\`, optional `'`/`''` or `,`/`,,` octave suffixes).
  - Any unknown character or invalid digit (`8`, `9`) records a structured `ErrSyntax` diagnostic with exact line and column.
- **Depth-Bounded Measure & Subdivision Parser:**
  - Parses top-level beat slots (each `beatUnit`) and parenthesized subdivisions `(...)` up to depth `3` (depth `4` emits `ErrBeamDepth`).
  - Inside a subdivision with `k` items, assigns exact rational duration `parentDur.div(Rational.of(k, 1))`; when `k === 3` produces three equal atomic events and `parentDur / 2` is dyadic, attaches valid `TupletMetaDTO` (`tup_<n>`).
  - Intra-bar `.` extends the immediately preceding pitched note's exact rational duration (rejecting `.` after a rest or at bar `1` onset with `ErrSyntax`); leading `.` at bar index `>= 1` creates a tied continuation note matching the previous bar's final pitch plus a pending cross-bar `TieSpanDTO`.
  - Curly `{...}` groups span one or more pitched notes (including across barlines) and emit a `SlurSpanDTO`; unmatched or nested braces emit `ErrSyntax`.
  - Validates every measure's exact rational sum against `beatUnit * beats` (`ErrMeasureCapacity`) and checks equal measure counts across parts.
- **Header, Part & Multi-Verse Lyric Resolution (`Map`-Only):**
  - Rejects reserved keys (`__proto__`, `constructor`, `prototype`, `toString`, `valueOf`) and stores all parts and lyric queues in `Map` instances.
  - Accepts standard part tags (`S`, `A`, `T`, `B`, `M`, `S1`/`S2`, `A1`/`A2`, `T1`/`T2`, `B1`/`B2`, `V1`..`V12`, `P1`..`P12`); repeated part lines append measures sequentially, and a 13th distinct part tag fails with `ErrInputLimitExceeded`.
  - Parses `L:` / `L1:`..`L4:` with optional `(PartTag)`, rejecting out-of-range verses (`L0:`, `L5:`) with `ErrInvalidHeader`. Tracks hyphen continuation (`A- bide` and `A- -bide`) to set `"begin"`, `"middle"`, `"end"`, and `"single"` syllabics accurately, skipping `_` melismas and tied continuations.
- **`NotasiScoreBuilder` (Deterministic Factory & Command Emitter):**
  - Uses a fresh local monotonic `IdMinter` starting at `1` (`m_`, `p_`, `s_`, `v_`, `e_`, `t_`, `sl_`, `tup_`) so repeated parses produce byte-identical JSON.
  - Emits canonical `ScoreDTO` (`schemaVersion: "2.0"`) and typed `Command[]` (`InitEnsemblePreset` using `"satb-choir"` for exact `[S, A, T, B]` or `"single-melody"` plus `AddPart` for extra parts, `SetBarline`, `PutEvent`, `SetEventLyrics`, and `AddSpan`).
  - Runs `validateEngraverInput(score)` as the final parse-don't-validate gate, returning `ErrScoreValidation` if any invariant fails.

### Pure Core File-Size Budget Check

| File (`web/src/engraver/core/`) | Current Lines | Target Lines | Hard Ceiling |
| :--- | :---: | :---: | :---: |
| **`notasiAngkaProjection.ts` (new)** | 0 | ~380–430 | `<= 500` |
| **`notasiAngkaParser.ts` (new)** | 0 | ~390–440 | `<= 500` |
| **Existing `core/*.ts` (untouched)** | unchanged | unchanged | `<= 500` |

---

## 3. Accidental Complexity (Adapters / Infrastructure)

Wave 1 touches **zero adapters, zero browser APIs, zero Go files, and zero entry-point barrels**:

- **No DOM or SVG Coupling:** Wave 1 produces pure immutable data (`ProjectedNotasiScore`, `ScoreDTO`, `Command[]`). All SVG serialization, responsive layout, and `EngraverPort` wiring belong exclusively to Wave 2 (`notasi-angka-layout-svg-and-tests`).
- **Lazy-Load Isolation Preserved:** `web/src/engraver/index.ts` remains untouched with zero static imports of `notasiAngkaProjection.ts` or `notasiAngkaParser.ts`.
- **Fixture Boundary Hygiene in Tests:** Inside `web/src/engraver/__tests__/notasiAngkaProjectionParser.test.ts`, load `demoAbideWithMe.json` via `node:fs` `readFileSync` relative to `__dirname` rather than a static TypeScript `import` from `../../editor/...`, preserving zero cross-domain import edges.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interfaces (ISP `<= 4` Methods)

Wave 1 reuses `Specification<T>` (`2` methods) from `web/src/engraver/core/ports.ts` with zero edits to `ports.ts` or `web/src/contracts/**`, and introduces one narrow internal strategy interface if needed (`<= 4` methods).

| Interface / Class | Methods | Role in Wave 1 |
| :--- | :---: | :--- |
| **`Specification<string>`** | `2` (`isSatisfiedBy`, `failureReasons`) | Implemented by `NotasiInputBoundsSpec` for pre-parse DoS guards |
| **`MovableDoScale`** | `3` instance (`formatDoLabel`, `projectPitch`, `toPitch`) | Invertible relative movable-do Value Object shared by projection and parser |
| **`NotasiOverbarPolicy`** | `4` (`beatUnitFor`, `levelForRatio`, `decomposeEventSlots`, `groupOverbars`) | Exact rational beat-slot splitting and overbar grouping strategy |
| **`NotasiScoreBuilder`** | `3` (`addPartData`, `attachLyrics`, `build`) | Deterministic canonical `ScoreDTO` and `Command[]` factory |

### 4.2 Frozen Projection Schema (`web/src/engraver/core/notasiAngkaProjection.ts`)

```ts
export type ChromaticSlash =
  | "none"
  | "raised"
  | "lowered"
  | "double-raised"
  | "double-lowered";

export interface ProjectedDigit {
  readonly degree: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly octaveOffset: number;
  readonly slash: ChromaticSlash;
}

export type ProjectedSlotKind = "note" | "chord" | "rest" | "sustain";

export interface ProjectedSlot {
  readonly slotKey: string;
  readonly ownerEventId: string;
  readonly kind: ProjectedSlotKind;
  readonly onset: Rational;
  readonly duration: Rational;
  readonly digits: readonly ProjectedDigit[];
  readonly overbarLevel: 0 | 1 | 2 | 3;
  readonly isPrimary: boolean;
}

export interface ProjectedOverbarGroup {
  readonly level: 1 | 2 | 3;
  readonly startSlotKey: string;
  readonly endSlotKey: string;
  readonly startOffset: Rational;
  readonly endOffset: Rational;
}

export interface ProjectedEvent {
  readonly eventId: string;
  readonly kind: "note" | "chord" | "rest";
  readonly onset: Rational;
  readonly duration: Rational;
  readonly isGrace: boolean;
  readonly graceKind?: GraceKind;
  readonly isTiedContinuation: boolean;
  readonly primarySlot: ProjectedSlot;
  readonly sustainSlots: readonly ProjectedSlot[];
  readonly lyrics: readonly LyricDTO[];
  readonly articulations?: readonly ArticulationKind[];
  readonly fermata?: FermataKind;
  readonly ornaments?: readonly OrnamentKind[];
  readonly tuplet?: TupletMetaDTO;
}

export interface ProjectedVoice {
  readonly voiceId: string;
  readonly layerN: LayerN;
  readonly events: readonly ProjectedEvent[];
  readonly overbarGroups: readonly ProjectedOverbarGroup[];
}

export interface ProjectedMeasureStaff {
  readonly partId: string;
  readonly staffId: string;
  readonly staffN: number;
  readonly voices: readonly ProjectedVoice[];
}

export interface ProjectedMeasure {
  readonly measureId: string;
  readonly measureIndex: number;
  readonly measureNumber: number;
  readonly isPickup: boolean;
  readonly capacity: Rational;
  readonly timeSignature: TimeSignature;
  readonly beatUnit: Rational;
  readonly keySignature: KeySignature;
  readonly keyChangeLabel: string | null;
  readonly tempo: Tempo | null;
  readonly barlineLeft?: BarlineStyle;
  readonly barlineRight?: BarlineStyle;
  readonly repeatTimes?: number;
  readonly volta?: VoltaMetaDTO;
  readonly unifiedOffsets: readonly Rational[];
  readonly staves: readonly ProjectedMeasureStaff[];
}

export interface ProjectedStaffMeta {
  readonly partId: string;
  readonly partName: string;
  readonly shortName: string;
  readonly role: PartRole;
  readonly staffId: string;
  readonly staffN: number;
}

export interface ProjectedSpans {
  readonly slurs: readonly {
    readonly spanId: string;
    readonly staffId: string;
    readonly staffN: number;
    readonly voiceSlot: VoiceSlot;
    readonly startEventId: string;
    readonly endEventId: string;
  }[];
  readonly dynamics: readonly {
    readonly spanId: string;
    readonly staffId: string;
    readonly staffN: number;
    readonly startEventId: string;
    readonly level: DynamicLevel;
  }[];
  readonly hairpins: readonly {
    readonly spanId: string;
    readonly staffId: string;
    readonly staffN: number;
    readonly startEventId: string;
    readonly endEventId: string;
    readonly direction: HairpinDirection;
  }[];
  readonly directions: readonly {
    readonly spanId: string;
    readonly staffId: string;
    readonly staffN: number;
    readonly startEventId: string;
    readonly category: DirectionCategory;
    readonly text: string;
    readonly placement: DirectionPlacement;
  }[];
}

export interface ProjectedNotasiScore {
  readonly title: string;
  readonly composer: string;
  readonly doKeyLabel: string;
  readonly rootTimeSignature: TimeSignature;
  readonly rootTempo: Tempo | null;
  readonly hasPickup: boolean;
  readonly staves: readonly ProjectedStaffMeta[];
  readonly measures: readonly ProjectedMeasure[];
  readonly spans: ProjectedSpans;
  readonly staffNByStaffId: ReadonlyMap<string, number>;
}

export class MovableDoScale {
  static fromKeySignature(keySig: KeySignature): MovableDoScale;
  static fromKeySpec(keySpec: KeySignatureSpec): MovableDoScale;
  static parseDoHeader(raw: string): MovableDoScale | null;
  readonly keySpec: KeySignatureSpec;
  formatDoLabel(): string;
  projectPitch(pitch: Pitch): ProjectedDigit;
  toPitch(digit: ProjectedDigit): Pitch | null;
}

export function formatDoKeyLabel(keySig: KeySignature): string;
export function projectPitchToNotasiDigit(pitch: Pitch, keySpec: KeySignatureSpec): ProjectedDigit;
export function projectScoreToNotasiAngka(score: ScoreDTO): ProjectedNotasiScore;
```

### 4.3 Frozen Parser Schema (`web/src/engraver/core/notasiAngkaParser.ts`)

```ts
export type NotasiParseErrorCode =
  | "ErrInputLimitExceeded"
  | "ErrSyntax"
  | "ErrInvalidHeader"
  | "ErrUnknownPart"
  | "ErrMeasureCapacity"
  | "ErrPitchRange"
  | "ErrBeamDepth"
  | "ErrScoreValidation";

export interface NotasiParseError {
  readonly code: NotasiParseErrorCode;
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

export type ParseNotasiAngkaResult =
  | { readonly ok: true; readonly score: ScoreDTO; readonly commands: readonly Command[] }
  | { readonly ok: false; readonly errors: readonly NotasiParseError[] };

export function parseNotasiAngka(input: string): ParseNotasiAngkaResult;
```

---

## 5. 12-Factor App / Agent Compliance

| Factor / Rule | Compliance in `notasi-angka-projection-and-parser` |
| :--- | :--- |
| **II. Dependencies** | Zero new npm or Go packages; `package.json`, `go.mod`, and `go.sum` untouched |
| **III. Config** | Zero env vars or mutable globals; limits and key tables are frozen constants |
| **VI. Stateless Processes** | Local `IdMinter` per parse call guarantees byte-identical deterministic outputs |
| **XI. Structured Errors** | Typed `NotasiParseError` with `{ code, line, column, message }` and `EngraverError` |
| **Ontology Firewall** | Strictly inside `web_engraver`, importing only `web_contracts` and intra-domain core |
| **Disjoint Wave 1 Scope** | Zero file overlap with Wave 2 layout, SVG, adapter, or `notasiAngkaLens.test.ts` |
| **Charter Path Guardrails** | Zero edits to `pkg/core/**`, `web/src/engraver/index.ts`, `docs/ontology.cue`, or scripts |

---

## 6. Domain Design Patterns & Behavioral Richness

All core domain types encapsulate invariants and domain behavior with zero anemic `0`-method data structs.

- **Value Object (`MovableDoScale`):** Immutable value object constructed strictly via validating static factories (`fromKeySignature`, `fromKeySpec`, `parseDoHeader`). Owns `formatDoLabel()`, `projectPitch(pitch)`, and `toPitch(digit)`, serving as the single invertible source of truth for all `15` major/minor keys across both projection and parsing.
- **Strategy / Policy (`NotasiOverbarPolicy`):** Stateless behavioral policy encapsulating exact `Rational` beat-unit resolution (`beatUnitFor`), ratio-to-overbar classification (`levelForRatio`), beat-boundary and dotted sub-beat slot splitting (`decomposeEventSlots`), and beat-bucket overbar grouping (`groupOverbars`).
- **Specification (`NotasiInputBoundsSpec` implementing `Specification<string>`):** Composable pre-parse guard enforcing character and line ceilings in linear time before tokenization starts, mirroring `EngraverInputSpec`, `SpanHygieneSpec`, and `HitMapCoverageSpec`.
- **Factory / Builder (`NotasiScoreBuilder`) & Pure Domain Service (`NotasiAngkaProjector`):** `NotasiScoreBuilder` encapsulates deterministic ID minting, prototype-safe `Map` registries, ceiling checks, `ScoreDTO` assembly, typed `Command[]` emission, and `validateEngraverInput` gating. `NotasiAngkaProjector` coordinates `KeySignatureSpec`, `MetricContext`, `SpanIndex`, `MovableDoScale`, and `NotasiOverbarPolicy` to transform any valid `ScoreDTO` into an immutable `ProjectedNotasiScore`.

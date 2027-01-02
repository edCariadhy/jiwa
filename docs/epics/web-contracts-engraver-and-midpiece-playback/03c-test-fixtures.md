# 03c. Test Plan & Independent Fixtures — `web-contracts-engraver-and-midpiece-playback`

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:expressive-directions-and-director-notes`)  
> **Coverage:** `AC-1` – `AC-12` (100% pass/fail oracle coverage across all 3 bounded domains)

---

## Black-Box Independence Attestation

This artifact was authored strictly from:
- [02b-epic-prd.md](./02b-epic-prd.md) (human/charter-approved)
- Repository `AGENTS.md` architectural and verification rules

No implementation file matching `internal/adapters/*` or `(^|/)src/*` (including `web/src/**`) was read or modified while authoring these fixtures. `04a-trd-i-c4.md` and `domains/*/05a-trd-ii.md` were not yet published at authoring time. All fixtures below serve as an independent black-box oracle for `SEiT` (`07-working-tool.md`).

---

## At-a-Glance Coverage Matrix

| AC | Domain | Primary Test Target | Mutant Focus |
| :--- | :--- | :--- | :--- |
| **AC-1** | `wasm-contracts-and-delta-cache` | `web/src/contracts/{score,playback,ports,index}.ts` | Missing dynamic token, missing re-export, wrong optionality |
| **AC-2** | `wasm-contracts-and-delta-cache` | `web/src/contracts/commands.ts` | Optional `level?:` instead of required nullable `level: DynamicLevel \| null` |
| **AC-3** | `wasm-contracts-and-delta-cache` | `web/src/core-client/__tests__/deltaCache.test.ts` | Leaving `directorNotes: undefined` key, empty array kept, mutating `prev` |
| **AC-4** | `wasm-contracts-and-delta-cache` | `cmd/jiwa-wasm/protocol_test.go` | `omitempty` clearing, undo/redo delta flags, `arco` revert, `>16`-bar pruning |
| **AC-5** | `engraver-mei-directions` | `SpanIndex.fromScore` / `directions.ts` | UTF-16 `.length` vs UTF-8 rune count, duplicate dynamic, stray cross-kind fields |
| **AC-6** | `engraver-mei-directions` | `MeiSerializer` (`meiSerializer.test.ts`) | `<reh startid>` trap, upright `<dir>`, missing XML escape, `tstamp="0"` |
| **AC-7** | `engraver-mei-directions` | `gate1-multistaff-verovio.spec.ts` | Suppressed `g.mNum`, Verovio warnings, non-note leakage into `rendered.events` |
| **AC-8** | `web-playback-midpiece-timbre` | `planValidation.ts` | Accepting `""`, `"   "`, `null`, or numeric `timbrePresetId` |
| **AC-9** | `web-playback-midpiece-timbre` | `ValidatedPlaybackPlan` (`timbre.test.ts`) | Prototype keys (`"constructor"`), mutating `timbresByPart`, reverse `pizz -> arco` |
| **AC-10** | `web-playback-midpiece-timbre` | `LookaheadWindowPolicy`, `HotSwapReconciler`, `StemExporter` | Hoisted `timbreForPart` in hot-swap, bowed WAV bytes matching plucked WAV |
| **AC-11** | All 3 domains | Purity, boundary, ISP, WASM & Vite budgets | `validate.ts >= 420` LOC, forbidden token, `ports.ts != 15` interfaces, bundle bloat |
| **AC-12** | All 3 domains | Full test suite + frozen goal oracle (`8/11`) | Regression on Checks 1–5, protected-path edits |

---

## Canonical Shared Worked Fixture: Two-Bar String Quartet ("Sari")

Reuse this deterministic scenario across `AC-3`, `AC-4`, `AC-6`, `AC-7`, and `AC-10`:

- **Score:** 2 measures (`m1`, `m2`), `4/4`, part `p-vln1` (staff `s-vln1`, base timbre `bowed-strings`), tempo `♩ = 96`.
- **Measure 1 (`m1`):**
  - `ev-1` at beat `0/1` (quarter note C5) — dynamic `sfz`, direction `technique` `"pizz."` (default `above`), direction `expression` `"dolce"` (default `below`), direction `rehearsal` `"A"` (`tstamp="1"`, default `above`).
  - `ev-2` at beat `1/1` (quarter note D5) — no span.
  - `ev-3` at beat `2/1` (half note E5) — direction `tempo` `"rit."` (default `above`).
  - Director note `dn-1` scoped to `m1` (bar-wide, no `partId`): `"Bring out the upbeat entry"`.
- **Measure 2 (`m2`):**
  - `ev-4` at beat `0/1` (quarter note F5) — compiled `timbrePresetId: "pizzicato-strings"`.
  - `ev-5` at beat `1/1` (quarter note G5) — compiled `timbrePresetId: "pizzicato-strings"`.
  - `ev-6` at beat `2/1` (half note A5) — direction `technique` `"arco"`, `timbrePresetId` omitted (reverts to `bowed-strings`).

---

## Domain 1: `wasm-contracts-and-delta-cache` (`AC-1` – `AC-4`)

### `AC-1` — Wire-Exact TypeScript Score & Playback Contracts

**Deterministic Input Fixtures (type-level compile assertions):**
```ts
import type {
  DynamicLevel,
  DirectionCategory,
  DirectionPlacement,
  DirectionSpanDTO,
  DirectorNoteDTO,
  ScoreDTO,
  SpanDTO,
  ScoreDelta,
  TimedEvent,
} from "../contracts";

const ALL_DYNAMICS: readonly DynamicLevel[] = [
  "ppp", "pp", "p", "mp", "mf", "f", "ff", "fff",
  "sfz", "sf", "fz", "fp", "sfp",
];
const ALL_CATEGORIES: readonly DirectionCategory[] = [
  "technique", "expression", "tempo", "rehearsal",
];
const ALL_PLACEMENTS: readonly DirectionPlacement[] = ["above", "below"];

const dirSpan: DirectionSpanDTO = {
  kind: "direction",
  spanId: "sp-dir-1",
  staffId: "s-vln1",
  startEventId: "ev-1",
  category: "technique",
  text: "pizz.",
  placement: "above",
};
const asUnion: SpanDTO = dirSpan;
const note: DirectorNoteDTO = {
  noteId: "dn-1",
  measureId: "m1",
  partId: "p-vln1",
  text: "Keep light",
};
const barWideNote: DirectorNoteDTO = {
  noteId: "dn-2",
  measureId: "m2",
  text: "Watch cutoff",
};
const scoreDelta: ScoreDelta = {
  directorNotesChanged: true,
  directorNotes: [note, barWideNote],
};
const timedWithOverride: TimedEvent = {
  eventId: "ev-4",
  partId: "p-vln1",
  staffId: "s-vln1",
  timbrePresetId: "pizzicato-strings",
} as TimedEvent;
```

**Expected Output:**
- `ALL_DYNAMICS` contains exact cardinality `13` (no missing or extra tokens).
- `ScoreDTO` accepts omitted `directorNotes` and `directorNotes: readonly DirectorNoteDTO[]`.
- `ScoreDelta` accepts omitted `directorNotesChanged` and omitted `directorNotes` (matching Go `omitempty`).
- All new symbols are re-exported from `web/src/contracts/index.ts`.

**Boundary / Mutant-Killing Cases:**
- `@ts-expect-error`: `const badDyn: DynamicLevel = "rfz"` must fail typecheck.
- `@ts-expect-error`: `const badCat: DirectionCategory = "ornament"` must fail typecheck.
- `@ts-expect-error`: `const badPlace: DirectionPlacement = "left"` must fail typecheck.
- `@ts-expect-error`: omitting `text` or `category` on `DirectionSpanDTO` must fail typecheck.

**Verification Oracle Command:**
```bash
npm --prefix web run typecheck
```

---

### `AC-2` — Wire-Exact TypeScript Commands

**Deterministic Input Fixtures (type-level compile assertions):**
```ts
import type {
  Command,
  SetDynamic,
  UpsertDirection,
  UpsertDirectorNote,
  RemoveDirectorNote,
  AddSpanPayload,
} from "../contracts";

const setDyn: SetDynamic = {
  type: "SetDynamic",
  staffId: "s-vln1",
  eventId: "ev-1",
  level: "sfz",
};
const clearDyn: SetDynamic = {
  type: "SetDynamic",
  staffId: "s-vln1",
  eventId: "ev-1",
  level: null,
};
const upsertDir: UpsertDirection = {
  type: "UpsertDirection",
  spanId: "sp-dir-1",
  staffId: "s-vln1",
  startEventId: "ev-1",
  category: "technique",
  text: "pizz.",
  placement: "above",
};
const upsertNote: UpsertDirectorNote = {
  type: "UpsertDirectorNote",
  noteId: "dn-1",
  measureId: "m1",
  partId: "p-vln1",
  text: "Bring out the upbeat entry",
};
const removeNote: RemoveDirectorNote = {
  type: "RemoveDirectorNote",
  noteId: "dn-1",
};
const addDirSpan: AddSpanPayload = {
  kind: "direction",
  spanId: "sp-dir-2",
  staffId: "s-vln1",
  startEventId: "ev-1",
  category: "expression",
  text: "dolce",
};
const allCommands: readonly Command[] = [setDyn, clearDyn, upsertDir, upsertNote, removeNote];
```

**Expected Output:**
- Zero TypeScript errors across `web/src/**`, including zero regressions in `web/src/editor/**`.

**Boundary / Mutant-Killing Cases:**
- **Required nullable mutant killer:** `@ts-expect-error` on `{ type: "SetDynamic", staffId: "s-vln1", eventId: "ev-1" }` (omitting `level`). If a mutant defines `level?: DynamicLevel | null`, this assertion fails — preventing silent dynamic deletion in Go JSON unmarshaling.
- `@ts-expect-error`: `AddSpanPayload` with `kind: "direction"` and missing `category` or `text` must fail typecheck.

**Verification Oracle Command:**
```bash
npm --prefix web run typecheck
```

---

### `AC-3` — `ImmutableDeltaScoreCache` `directorNotes` Semantics

**Deterministic Input & Expected Output Fixtures:**

| Case | `prev.directorNotes` | Incoming `ScoreDelta` | Expected `nextScore.directorNotes` | Extra Invariant |
| :--- | :--- | :--- | :--- | :--- |
| **3a. Insert / Replace** | absent (`"directorNotes" in prev === false`) | `{ directorNotesChanged: true, directorNotes: [dn1] }` | `[dn1]` | `prev` unchanged (`"directorNotes" in prev === false`) |
| **3b. Update existing** | `[dn1]` | `{ directorNotesChanged: true, directorNotes: [dn1, dn2] }` | `[dn1, dn2]` | `prev.directorNotes` still length `1` |
| **3c. Clear via `undefined`** | `[dn1]` | `{ directorNotesChanged: true }` | **key omitted** | `"directorNotes" in nextScore === false` |
| **3d. Clear via `[]`** | `[dn1]` | `{ directorNotesChanged: true, directorNotes: [] }` | **key omitted** | `"directorNotes" in nextScore === false` |
| **3e. Unrelated edit (notes present)** | `[dn1]` | `{ directorNotesChanged: false }` (or flag omitted) | `[dn1]` | `nextScore.directorNotes === prev.directorNotes` (strict reference equality) |
| **3f. Unrelated edit (notes absent)** | absent | `{}` (tempo/note edit) | **key omitted** | `"directorNotes" in nextScore === false` |

**Boundary / Mutant-Killing Cases:**
- **Own-property mutant killer:** Assert `Object.prototype.hasOwnProperty.call(nextScore, "directorNotes") === false` in cases `3c`, `3d`, and `3f` (kills `nextScore = { ...prev, directorNotes: undefined }` and `directorNotes: []`).
- **Immutability mutant killer:** Freeze `prev` and `prev.directorNotes` with `Object.freeze(...)` before calling `applyDelta`.
- **Stale-overwrite mutant killer:** Pass `{ directorNotesChanged: false, directorNotes: [dn2] }` and assert `prev.directorNotes` (`[dn1]`) is preserved verbatim.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- src/core-client/__tests__/deltaCache.test.ts
```

---

### `AC-4` — WASM Bridge Protocol Round-Trip Tests (`cmd/jiwa-wasm/protocol_test.go`)

**Deterministic Input & Expected Output Fixtures:**
1. **`SetDynamic` lifecycle:**
   - Insert `"sfz"` on `(s-vln1, ev-1)` -> `spansChanged: true`, dynamic span persisted with `level: "sfz"`.
   - Replace in-place with `"fp"` on same `(s-vln1, ev-1)` -> span count unchanged (no duplicate).
   - Clear with explicit JSON `"level": null` -> dynamic span removed, `spansChanged: true`.
   - Invalid level `"rfz"` -> protocol returns non-nil error and leaves score unchanged.
2. **`UpsertDirection` & `AddSpan` (`direction`):**
   - Dispatch `UpsertDirection` (`pizz.`, `dolce`, `rit.`, `A`, `arco`) -> all persisted verbatim with expected `category`, `text`, and optional `placement`.
   - Dispatch `AddSpan` with `kind: "direction"` -> persisted and readable in returned score JSON.
3. **`UpsertDirectorNote` & `RemoveDirectorNote` (`omitempty` raw JSON):**
   - Insert bar-wide note (`partId` omitted) -> `directorNotesChanged: true`, present in raw JSON.
   - Promote/update note to part-scoped (`partId: "p-vln1"`) -> replaces same `noteId`, preserves single entry.
   - Unrelated tempo edit -> raw delta JSON omits `"directorNotesChanged"` and `"directorNotes"`.
   - Remove last director note -> `directorNotesChanged: true`, raw score JSON **omits** `"directorNotes"` key (check via `map[string]any` key presence, not Go slice length).
4. **`>16`-bar `DeleteMeasure` note pruning:**
   - Build a `>= 17`-measure score with a director note on measure `17`, delete measure `17`, assert note is pruned and `directorNotesChanged: true` in delta.
5. **Undo / Redo round-trips:**
   - Undo `UpsertDirection` / `SetDynamic` -> `spansChanged: true` and `affectedMeasureIds` may be empty (`len == 0`); redo restores span.
   - Undo `UpsertDirectorNote` / `RemoveDirectorNote` -> `directorNotesChanged: true` and `affectedMeasureIds` may be empty (`len == 0`); redo restores state.
6. **`CompilePlayback` `timbrePresetId` emission:**
   - Bowed base + bar-2 `pizz.` + bar-2 beat-3 `arco` -> beat 1–2 events emit `"timbrePresetId": "pizzicato-strings"`, beat 3 omits `"timbrePresetId"` (or reverts to bowed).
   - `pizzicato-strings` base + bar-2 `arco` -> bar-2 events emit `"timbrePresetId": "bowed-strings"`.

**Boundary / Mutant-Killing Cases:**
- Assert raw JSON map keys (`_, ok := rawScore["directorNotes"]`) rather than typed struct fields so Go `omitempty` regressions are caught immediately.
- Assert `RemoveDirectorNote` on nonexistent `noteId` does not corrupt existing notes.

**Verification Oracle Command:**
```bash
go test -race -count=1 ./cmd/jiwa-wasm/...
```

---

## Domain 2: `engraver-mei-directions` (`AC-5` – `AC-7`)

### `AC-5` — Engraver Validation for 13 Dynamics & Directions

**Deterministic Valid Input Cases (must succeed):**
- Every one of the 13 `DynamicLevel` tokens: `ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`.
- Every `DirectionCategory`: `technique`, `expression`, `tempo`, `rehearsal` (with `placement` omitted, `"above"`, and `"below"`).
- Co-located directions: `technique` `"pizz."`, `expression` `"dolce"`, and `rehearsal` `"A"` all anchored to the same `(staffId, startEventId)`.
- Anchor event types: note, chord, rest, whole-measure rest (`mRest`), and grace note.
- Multi-byte/astral UTF-8 text of **exactly 120 Unicode code points** (e.g., `"𝄞".repeat(120)` — UTF-16 `.length` is `240`, UTF-8 rune count is `120`) -> **MUST PASS**.

**Boundary / Mutant-Killing Reject Cases (every case must throw `EngraverError("ErrInvalidScoreInput")`):**
- Unknown `span.kind` (e.g., `"ornament"`).
- Invalid `dynamic.level` (e.g., `"rfz"`, `""`, `"MF"`).
- Duplicate dynamic on the same `(staffId, startEventId)` (two `kind: "dynamic"` spans sharing both IDs).
- Invalid `direction.category` (e.g., `"dynamics"`, `""`).
- Invalid `direction.placement` (e.g., `"left"`, `"auto"`).
- Blank or whitespace-only `direction.text` (`""`, `"   \t\n"`).
- Overlong `direction.text` of **121 Unicode code points** (`"a".repeat(121)` and `"𝄞".repeat(121)`).
- Cross-kind field hygiene violations:
  - `dynamic` carrying stray `endEventId`, `direction`, `category`, `text`, `placement`, or `tiePitch`.
  - `direction` carrying stray `level`, `direction`, `endEventId`, or `tiePitch`.
  - `tie` / `slur` / `hairpin` carrying stray `category`, `text`, or `placement`.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- src/engraver/__tests__/meiSerializer.test.ts
```

---

### `AC-6` — MEI 5.0 Serialization & XML Escaping

**Deterministic Input & Expected MEI Output Fixtures:**

| Input Span (`xml:id="sp-1"`, `staff="1"`, `startEventId="ev-1"`) | Exact Expected MEI Fragment |
| :--- | :--- |
| `dynamic`, `level: "sfz"` | `<dynam xml:id="sp-1" staff="1" startid="#ev-1">sfz</dynam>` |
| `direction`, `technique`, `text: "pizz."` (default place) | `<dir xml:id="sp-1" staff="1" startid="#ev-1" place="above">pizz.</dir>` |
| `direction`, `technique`, `text: "sul tasto"`, `placement: "below"` | `<dir xml:id="sp-1" staff="1" startid="#ev-1" place="below">sul tasto</dir>` |
| `direction`, `expression`, `text: "dolce"` (default place) | `<dir xml:id="sp-1" staff="1" startid="#ev-1" place="below"><rend fontstyle="italic">dolce</rend></dir>` |
| `direction`, `tempo`, `text: "rit."` (default place) | `<tempo xml:id="sp-1" staff="1" startid="#ev-1" place="above">rit.</tempo>` |
| `direction`, `rehearsal`, `text: "A"`, beat `0/1` (`tstamp="1"`) | `<reh xml:id="sp-1" staff="1" tstamp="1" place="above"><rend rend="box">A</rend></reh>` |
| `direction`, `rehearsal`, `text: "B"`, `4/4` beat `2/1` (`onset = 2/4`, `beatType = 4`) | `<reh xml:id="sp-1" staff="1" tstamp="3" place="above"><rend rend="box">B</rend></reh>` |
| `direction`, `expression`, `text: '  A&B <"c"> \'d\'  '` | `<dir xml:id="sp-1" staff="1" startid="#ev-1" place="below"><rend fontstyle="italic">A&amp;B &lt;&quot;c&quot;&gt; &apos;d&apos;</rend></dir>` |

**Boundary / Mutant-Killing Cases:**
- **`<reh>` `startid` mutant killer:** Assert `/<reh\b[^>]*\bstartid=/` does **NOT** match any emitted `<reh>` element.
- **`<reh>` `tstamp="0"` / missing `tstamp` mutant killer:** Every `<reh>` has a 1-based `tstamp` attribute (`>= 1`); grace notes and beat `0` clamp to `tstamp="1"`.
- **Upright `<dir>` mutant killer:** Every `expression` direction contains `<rend fontstyle="italic">...</rend>` inside `<dir>` (never `fontstyle="italic"` directly on `<dir>`).
- **Multi-staff targeting:** Span on staff `2` emits `staff="2"` and references staff `2`'s event ID.
- **Trimming & escaping:** Leading/trailing whitespace is stripped; raw unescaped `&`, `<`, `>`, `"`, `'` never appear inside emitted element text or attributes.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- src/engraver/__tests__/meiSerializer.test.ts
```

---

### `AC-7` — Verovio 4.5.1 SVG Rendering & Hit-Map Preservation

**Deterministic Input Fixture:**
- Multi-staff / quartet score containing all 13 `DynamicLevel` tokens and all 4 `DirectionCategory` spans (including a boxed `<reh>` on measure 1, a pickup or whole-measure-rest measure, and an italic `expression` direction).

**Expected Output Assertions (against real vendored Verovio 4.5.1 WASM):**
- `runtimeWarnings` is `[]` (strictly zero warnings, zero errors).
- SVG contains non-empty `g.dynam`, `g.dir`, `g.tempo`, and `g.reh` groups, each with positive bounding box (`width > 0 && height > 0`).
- Italic `expression` text renders with italic styling (`font-style="italic"` on `<tspan>`).
- Every measure's `MeasureHitBox.mNumBBox` remains present and non-zero (`width > 0 && height > 0`), including measures with `<reh>`, pickups, endings, and whole-measure rests.
- `rendered.events` count and every AST `eventId -> BBox` entry match the baseline without leaking any `sp-*` direction/dynamic/tempo/rehearsal IDs into `rendered.events`.

**Boundary / Mutant-Killing Cases:**
- If `<reh>` emits `startid` or omits `tstamp`, Verovio emits `time pointing element(s) could not be matched` and drops `g.mNum` — both assertions fail immediately.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- src/engraver/__tests__/meiSerializer.test.ts src/engraver/__tests__/gate1-multistaff-verovio.spec.ts
```

---

## Domain 3: `web-playback-midpiece-timbre` (`AC-8` – `AC-10`)

### `AC-8` — `TimedEvent.timbrePresetId` Validation

**Deterministic Valid Input Cases:**
- `timbrePresetId` omitted (`undefined`).
- Built-in preset IDs: `"bowed-strings"`, `"pizzicato-strings"`.
- Forward-compatible custom non-empty string: `"custom-chamber-harp"`.

**Boundary / Mutant-Killing Reject Cases (every case must throw `PlaybackDomainError("ErrInvalidPlaybackPlan")`):**
- Empty string: `timbrePresetId: ""`
- Whitespace-only string: `timbrePresetId: "   \t\n"`
- Explicit null: `timbrePresetId: null as unknown as string`
- Non-string primitives/objects: `42`, `true`, `{}`, `[]` (cast through `unknown`).

**Verification Oracle Command:**
```bash
npm --prefix web run test -- src/playback/timbre.test.ts
```

---

### `AC-9` — Non-Mutating `ValidatedPlaybackPlan` Event Timbre Resolution

**Deterministic Input & Expected Output Fixtures:**

| Part Base Timbre | `ev.timbrePresetId` | Expected `timbreProfileForEvent(ev)` Result |
| :--- | :--- | :--- |
| `bowed-strings` (with custom shaping) | omitted | Exact `partBase` instance (custom shaping preserved) |
| `bowed-strings` (with custom shaping) | `"bowed-strings"` | Exact `partBase` instance (custom shaping preserved) |
| `bowed-strings` | `"pizzicato-strings"` | Cached immutable `TimbreProfileVO` with `presetId: "pizzicato-strings"` |
| `pizzicato-strings` | `"bowed-strings"` | Cached immutable `TimbreProfileVO` with `presetId: "bowed-strings"` (reverse switch) |
| `none` (legacy plan without `partTimbres`) | `"pizzicato-strings"` | Cached immutable `TimbreProfileVO` with `presetId: "pizzicato-strings"` |
| `bowed-strings` | `"unknown-future-preset"` | Falls back deterministically to `partBase` |
| `bowed-strings` | `"constructor"` / `"toString"` / `"__proto__"` | Falls back deterministically to `partBase` (prototype-key guard) |

**Boundary / Mutant-Killing Cases:**
- **Caching identity:** Calling `timbreProfileForEvent(ev)` twice for the same `(partId, overrideId)` returns the same cached instance (`===`).
- **Non-mutation:** Snapshot `plan.timbreForPart("p-vln1")` and `plan.partTimbreEntries()` before and after resolving `pizzicato-strings` overrides; assert identical preset IDs, signatures, and entry counts.
- **Method parity:** `plan.timbreForEvent(ev)` matches `plan.timbreProfileForEvent(ev)?.toDTO()`.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- src/playback/timbre.test.ts
```

---

### `AC-10` — Propagation Across `LookaheadWindowPolicy`, `HotSwapReconciler`, and `StemExporter`

**Deterministic Input Fixture (Quartet Bar 2):**
- Part `p-vln1` base timbre: `bowed-strings`.
- `ev-4` (beat `0/1`, `timbrePresetId: "pizzicato-strings"`).
- `ev-5` (beat `1/1`, `timbrePresetId: "pizzicato-strings"`).
- `ev-6` (beat `2/1`, `timbrePresetId` omitted — reverts to `bowed-strings`).

**Expected Output Assertions:**
1. **`LookaheadWindowPolicy`:**
   - `ScheduledNoteCommand` for `ev-4` and `ev-5` has `cmd.timbre.presetId === "pizzicato-strings"` and matching `ScheduledVoiceRecord.timbreSignature`.
   - `ScheduledNoteCommand` for `ev-6` has `cmd.timbre.presetId === "bowed-strings"` and the bowed `timbreSignature`.
2. **`HotSwapReconciler`:**
   - Given active sustaining bowed voice on `ev-4` and `nextPlan` switching `ev-4` to `"pizzicato-strings"` -> reconciler emits a **fade-out / release** for that sustaining bowed voice.
   - Given active `pizzicato-strings` voice on `ev-5` and `nextPlan` keeping `ev-5` as `"pizzicato-strings"` while another event on the same part switches to `"bowed-strings"` -> `ev-5` stays **active** (kills hoisted `nextPlan.timbreForPart(voice.partId)` mutant).
3. **`StemExporter`:**
   - `resolveVoiceParams` resolves plucked ADSR/recipe params for `ev-4`/`ev-5` and bowed params for `ev-6`.
   - Exporting bar 2 with `pizzicato-strings` override produces **distinct WAV bytes** compared to an all-bowed export of identical pitches and timings.
   - After export, `plan.timbreForPart("p-vln1")` still reports `"bowed-strings"`.

**Verification Oracle Command:**
```bash
npm --prefix web run test -- src/playback/timbre.test.ts
```

---

## Cross-Cutting Gates (`AC-11` – `AC-12`)

### `AC-11` — Purity, Architecture Boundary, Locked Ports & Asset Budgets

| Gate | Threshold / Invariant | Verification Command |
| :--- | :--- | :--- |
| **Engraver architecture boundary** | Every file `<= 500` LOC; `validate.ts < 420` LOC (untouched); `renderConfig.ts` untouched; zero DOM/adapter/sibling imports; zero `TODO`/`FIXME` | `npm --prefix web run test -- src/engraver/__tests__/architectureBoundary.test.ts` |
| **Playback purity** | Every file `<= 500` LOC; zero of the 17 forbidden browser/DOM tokens | `npm --prefix web run test -- src/playback/core/__tests__/purity.test.ts` |
| **Locked ISP gate** | `web/src/editor/domain/ports.ts` has exactly `15` `export interface` blocks; zero edits under `web/src/editor/**` | `test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15` |
| **WASM size budget** | `web/public/jiwa-core.wasm` gzip-9 `< 2.5 MB` (`<= 2,621,440` bytes) | `gzip -9 -c web/public/jiwa-core.wasm \| wc -c` |
| **Vite JS bundle budget** | `web/dist/assets/index-*.js` `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` split chunks | `npm --prefix web run build` + chunk/size inspection |

### `AC-12` — Full Verification & Frozen Goal Oracle Gate (`8/11` / `72.73%`)

**Full Verification Suite (run in order):**
```bash
go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/...
npm --prefix web run typecheck
npm --prefix web run test
npm --prefix web run build
./scripts/goal-expressive-directions-oracle.sh
```

**Expected Output:**
- All commands exit `0`.
- Frozen oracle passes **8 of 11** checks (`BIZWF_ORACLE_METRIC = 72.73`), specifically:
  - `check:wasm-build-contracts-and-budget` — PASS
  - `check:engraver-mei-directions-and-hitmap` — PASS
  - `check:web-playback-midpiece-pizzicato` — PASS
  - All 5 pre-existing Epic 1–2 checks — PASS (zero regression)
- `git diff --name-only` shows **zero** changes to protected or out-of-scope paths: `pkg/core/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/src/engraver/core/validate.ts`, `web/src/engraver/core/renderConfig.ts`.

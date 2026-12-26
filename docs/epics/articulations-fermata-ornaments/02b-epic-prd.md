# 02b. Epic PRD — `articulations-fermata-ornaments`

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(no new screens or wireframes; surgical Web UI expression shortcuts, Command Palette actions, Micro-HUD badges, and Verovio MEI engraving are fully specified below)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `score-core`, `musicxml-playback`, `engraver-mei`, `web-editor-expression`  
> **Research Council Roster:** Product Manager, Software Architect, Symbolic Music AST Architect, MusicXML Interop Specialist, Music Engraving Specialist, Web Audio Playback Engineer, Notation UX & Keyboard Ergonomist

---

## In Three Sentences

Today `jiwa` discards every staccato, accent, marcato, tenuto, fermata, trill, turn, and mordent during import, which accounts for over four-fifths of all remaining benchmark warnings and blocks three real classical scores from passing. This epic adds expressive articulations, fermatas on notes and rests, and key-aware ornaments across the pure-Go core, MusicXML codec, deterministic playback engine, Verovio engraving layer, and keyboard-first Web editor. Existing files stay backward-compatible, while grace notes, repeats, expanded ensemble roles, and tuplets remain deferred to Slices 4 through 7.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Slice** | Vertical Slice 3 of `corpus-mxl-ensemble-support` (full-stack expressions) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false` (surgical canvas UX), `state_diagram_needed: false` |
| **Canonical AST** | Deduplicated `articulations[]`, optional `fermata` (notes, chords, rests), `ornaments[]` |
| **Playback Model** | Exact rational staccato/accent shaping, global `big.Rat` fermata hold, diatonic ornaments |
| **MEI & Editor UX** | Child `<artic>`, measure-level `<fermata>`/`<trill>`/`<turn>`/`<mordent>`; collision-free keys + `Cmd+K` |
| **Out of Scope** | Grace notes, repeats/voltas, expanded instruments, tuplets, and protected file edits |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement
Real choral, chamber, piano, and solo-with-accompaniment scores rely on articulations, fermatas, and ornaments to convey phrasing, cadence holds, and melodic decoration. Today, four coupled gaps strip all of these markings from `jiwa`:

1. **Massive corpus warning loss:** Every `<articulations>`, `<fermata>`, and `<ornaments>` tag inside MusicXML `<notations>` falls through to `WarnUnsupportedElement` in `import_measure.go`. That accounts for **1,388 of 1,698 remaining disallowed warnings (81.7%)** across the 16-score benchmark corpus.
2. **Three scores blocked solely by this slice:** Both Bach chorales (`bach-bwv10.7` with 16 fermatas, `bach-bwv101.7` with 24 fermatas) and `mozart-k545-mvt1-expo` (1 trill) fail the corpus oracle for no other reason. Eight additional scores lose 1,347 expression markings on import.
3. **Flat playback and missing engraving:** `pkg/core/playback` cannot shorten staccato notes, emphasize accents, synchronize ensemble fermatas, or realize diatonic ornaments. Likewise, `meiSerializer.ts` emits no `<artic>`, `<fermata>`, or ornament tags, keeping the expression pillar red.
4. **No typed expression commands or UI shortcuts:** `pkg/core/score` and `web/src/editor` lack undoable expression commands, leaving the editor-commands pillar stuck at 1 of 5 command families.

### Concrete Worked Example (Weber Clarinet Concertino m37 & m26 + Bach Chorale Cadence)
1. **Import a real ensemble score:** Arranger "Budi" opens `weber-concertino-clarinet.mxl` (staccatos, accents, trills, turns, plus measure 37 with a fermata on a whole-bar rest in Clarinet and a quarter rest in Piano).
2. **Canonical parsing & rest-fermata pinning:** `pkg/core/musicxml` parses `<articulations>`, `<fermata>`, and `<ornaments>` with zero unsupported warnings, deduplicates repeated tags, and pins both fermata-bearing rests through `NormalizeGaps` so neither rest fermata disappears.
3. **Synchronized playback compilation:** `pkg/core/playback` builds one global exact-rational fermata hold map so measure 37 stretches by 3/2 in wall-clock seconds across Clarinet and Piano simultaneously, realizes m26's trill using the active key signature's diatonic upper neighbor, and shortens staccato release gates by 1/2 without beat drift.
4. **Delegated Verovio MEI engraving:** `MeiSerializer` emits `<artic artic="stacc"/>` inside `<note>` or `<chord>`, and emits measure-level `<fermata>`, `<trill>`, `<turn>`, and `<mordent>` control events after `</staff>` — including `<fermata>` targeting `<mRest>` in m37 with zero Verovio warnings and a 1:1 event hit-map.
5. **Collision-free keyboard editing:** Budi selects a note and presses `Shift+S` (staccato), `U` (accent), `H` (fermata), and `Shift+R` (trill), sees the badges update in the Micro-HUD, and undoes cleanly in 1 step per command.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Slice 3 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Arranger / Conductor ("Budi")** | Desktop browser on macOS or Linux | Import classical choral/chamber scores with markings intact and add phrasing fast via keyboard | Zero expression loss, synchronized fermata holds, collision-free shortcuts + `Cmd+K` |
| **CLI / Agentic Maintainer ("Nadia")** | Native Go CLI and CI runners | Round-trip expressive MusicXML deterministically across CLI, WASM, playback, and Verovio MEI | Pure-Go expression AST, typed undoable commands, 0 corpus expression warnings |

### North-Star Measurable Exit Criterion
1. **Pure-Go AST & Typed Undoable Commands (`score-core`):** `note.Event` stores canonical deduplicated `Articulations`, `Fermata` (allowed on notes, chords, and rests), and `Ornaments` with backward-compatible `omitempty` JSON and `jw1` links. Three typed commands (`ToggleArticulationCommand`, `SetFermataCommand`, `ToggleOrnamentCommand`) pass `go test -race -count=1 ./...`, `TestStaticCorePurity`, and `bizwf ontology check` with zero edits to `docs/ontology.cue`.
2. **16/16 Corpus Expression Round-Trip & Deterministic Playback (`musicxml-playback`):** All 16 corpus scores pass import, validate, compile-playback, export, and re-import with **0 `WarnUnsupportedElement`** for `articulations`, `fermata`, or `ornaments`, immediately flipping `bach-bwv10.7`, `bach-bwv101.7`, and `mozart-k545-mvt1-expo` to PASS (**7/16** scores green). Playback deterministically realizes staccato, accent, marcato, tenuto, globally synchronized fermatas, and key-aware diatonic ornaments with zero float beat drift.
3. **Delegated Verovio 4.5.1 MEI 5.0 Engraving (`engraver-mei`):** `MeiSerializer` emits valid `<artic>`, measure-level `<fermata>` (targeting `<note>`, `<chord>`, `<rest>`, and `<mRest>`), `<trill>`, `<turn>`, and `<mordent>` with 0 Verovio log warnings and 100% 1:1 `HitMapCoverageSpec` bijection.
4. **WASM Parity, Web Editor & Live Pages (`web-editor-expression`):** Rebuilt `jiwa-core.wasm` stays `< 2.5 MB` gzip-9 with `?v=<sha256>` cache-busting, CLI-WASM parity passes, collision-free shortcuts + `Cmd+K` actions + Micro-HUD badges keep `editorSession.ts <= 500` LOC and `ports.ts` untouched, and Playwright E2E + `./scripts/goal-corpus-oracle.sh` (`scores >= 7/16`, `pillar:articulations-fermata-ornaments` green, `BIZWF_ORACLE_METRIC >= 37.5`) + live GitHub Pages `./scripts/goal-verify.sh` pass with zero errors.

---

## 2. Research Council Decisions (Resolving All 7 Destination Challenges)

Every decision below was empirically verified against all 16 scores in `testdata/corpus/`, vendored Verovio 4.5.1 WASM, `pkg/core/purity_test.go`, `bizwf ontology check`, `web/src/playback/core/planValidation.ts`, and existing Web test ratchets.

### Decision 1 (Challenge #1): Canonical Event Expression Fields & Rest-Fermata Pinning
- **Pure-Go AST fields (`pkg/core/note/event.go`):**
  - Add string enums `ArticulationKind` (`staccato`, `accent`, `marcato`, `tenuto`), `FermataKind` (`normal`, `angled`, `square`), and `OrnamentKind` (`trill`, `turn`, `mordent`) with `IsValid()` methods.
  - Add `Articulations []ArticulationKind`, `Fermata *FermataKind`, and `Ornaments []OrnamentKind` on `note.Event` using `omitempty` JSON tags for 100% v1/v2 backward compatibility.
  - Enforce canonical fixed ordering with zero duplicates in `Event.Validate()`: articulations in `[staccato, accent, marcato, tenuto]` order and ornaments in `[trill, turn, mordent]` order. Reject `Articulations` and `Ornaments` on `KindRest`; permit `Fermata` on `KindNote`, `KindChord`, and `KindRest`.
  - Provide pure normalization and mutation helpers (`NormalizeArticulations`, `NormalizeOrnaments`, `ToggleArticulation`, `WithFermata`, `ToggleOrnament`, `EqualExpressions`) and deep-copy all three fields in `Event.Clone()` so pitch, chord, duration, and lyric edits preserve expressions automatically.
- **Rest-fermata preservation across `NormalizeGaps`:**
  - Empirical corpus scan confirmed 2 rest fermatas in `weber-concertino-clarinet` m37 (one whole-bar rest in Clarinet and one quarter rest in Piano).
  - In `pkg/core/musicxml/import_measure.go`, pin any event where `(pn.ev.IsPitched() || pn.ev.Fermata != nil) && pn.offset.Cmp(cap) < 0` into `NormalizeGaps`, which already protects pinned rest IDs via `usedRestIDs`.
  - In `pkg/core/score/apply_event.go`, extend `collectSurvivingNotes` to preserve non-overlapping fermata-bearing rests (`ev.IsPitched() || ev.Fermata != nil`). In `applySetTimeSignature` and `applySetPickupDuration`, only pin fermata rests whose end offset fits within the new measure capacity so shrinking a bar never triggers an overflow error.
  - Update `measureEqual` (`apply_helpers.go`) to compare `EqualExpressions` so `BatchCommand` diff patches detect expression edits, and extend `jw1.go` with an optional expression suffix (omitted when empty so existing `#s=1.` links stay byte-identical).

### Decision 2 (Challenge #2): Lossless MusicXML Import/Export & Duplicate-Tag Normalization
- **Typed `<notations>` decoding (`pkg/core/musicxml/import_types.go`, `import_measure.go`):**
  - Add `Articulations`, `Fermatas`, and `Ornaments` struct fields on `xmlNotations` ahead of `Other []xmlAnyItem` so Go's XML decoder consumes all 1,388 corpus expression tags with zero `WarnUnsupportedElement` warnings.
  - Map `<staccato/>` to `staccato`, `<accent/>` to `accent`, `<strong-accent/>` to `marcato`, `<tenuto/>` to `tenuto`, `<detached-legato/>` to `staccato` + `tenuto`, and `<staccatissimo/>` to `staccato`.
  - Map `<fermata>` text `"angled"` and `"square"` to `angled` and `square`, defaulting empty or `"normal"` to `normal`. Map `<trill-mark/>` to `trill`, `<turn/>` (and inverted/delayed variants) to `turn`, and `<mordent/>` / `<inverted-mordent/>` to `mordent`.
  - Safely ignore rare non-corpus sub-tags (such as `<breath-mark/>`, `<caesura/>`, `<wavy-line/>`, `<accidental-mark/>`) without emitting forbidden expression warnings.
- **Import deduplication & defensive chord merging:**
  - Run `NormalizeArticulations` and `NormalizeOrnaments` during import, resolving all 7 duplicate `<staccato/>` notes in `haydn-op74no1-mvt3` m1–4 deterministically.
  - Even though the corpus has 0 expressions on secondary `<chord/>` notes, defensively merge any secondary `<chord/>` expressions onto the primary chord event in `mergeChordTone`.
- **Lossless export (`pkg/core/musicxml/export.go`):**
  - On rests with `ev.Fermata != nil`, emit `<notations><fermata type="upright"/>...</notations>` (including text body for `angled` and `square`).
  - On notes and primary chord tones (`i == 0`), emit `<articulations>`, `<fermata>`, and `<ornaments>` inside `<notations>` (`<strong-accent type="up"/>` for `marcato`, `<trill-mark/>` for `trill`, `<turn/>` for `turn`, `<mordent/>` for `mordent`).

### Decision 3 (Challenge #3): Globally Synchronized Multi-Part Fermata Playback
- **Exact `math/big.Rat` global hold timeline (`pkg/core/playback`):**
  - Empirical corpus scan found 52 fermatas across 5 scores, including simultaneous SATB cadences (`bach-bwv10.7`, `bach-bwv101.7`), rest+note fermatas (`weber-concertino-clarinet` m37), and tied-continuation fermatas (`bach-bwv10.7` P1 m22).
  - Collect every event with `ev.Fermata != nil` across all parts, staves, and voices as a beat interval `[onsetBeat, endBeat)` with exact rational hold factor: `normal = 3/2`, `angled = 5/4`, and `square = 2/1`.
  - Split `[0, totalDurationBeat)` at all measure boundaries and fermata endpoints. Multiply each elementary segment's exact `*big.Rat` seconds by the **maximum** active fermata hold factor covering that segment (ensuring simultaneous SATB fermatas stretch once by 3/2, never compounded).
  - Build a prefix-summed exact `*big.Rat` lookup (`beatToSecRat`) with zero `float64` fields on internal structs (preserving `TestStaticCorePurity`).
- **Gapless plan validation guarantee:**
  - Drive `MeasureSpan.StartSec`/`DurationSec`, `PlayheadSpan.StartSec`/`DurationSec`, `TimedEvent.StartSec`/`DurationSec`, and `TotalDurationSec` from the exact same `beatToSecRat` map.
  - Keep `TotalDurationBeat`, `MeasureSpan.DurationBeat`, and `PlayheadSpan.DurationBeat` strictly equal to written rational beats so `pillar:repeats-voltas` and `web/src/playback/core/planValidation.ts` both pass with zero drift or gaps.

### Decision 4 (Challenge #4): Tied-Chain Articulation Shaping & Key-Aware Diatonic Ornaments
- **Empirical tied-note findings:** The corpus contains `staccato` on a tie-stop release note (`schumann-op41no1-mvt2` P1 m56), `accent` on tie-start notes (`handel`, `schumann-dichterliebe-no2`), and `trill-mark` on tie-start notes (`weber` m233, m236).
- **Articulation velocity and gate shaping (`pkg/core/playback/expression.go`):**
  - Read attack articulations from the tie-chain head event (`headEv`): `accent` adds `+18` velocity, `marcato` adds `+26` velocity with `3/4` gate, and `tenuto` adds `+6` velocity with `1/1` gate (clamped to `[1..127]`).
  - Read release articulation (`staccato`) from the tie-chain tail event (`tailEv`, identical to `headEv` when untied): apply `1/2` sounding gate (`3/4` when paired with `tenuto`).
  - Compute `soundingDurBeat = totalDur * gate` in exact rational arithmetic and map `[pos, pos + soundingDurBeat)` through `beatToSecRat`, while keeping `PlayheadSpan` at full written duration for gapless visual tracking.
- **Key-aware diatonic ornament subdivision:**
  - Use the measure's active `KeySignature` and existing `Pitch.TransposeDiatonic(+1 / -1, key)` so every upper/lower neighbor stays strictly diatonic (zero hardcoded chromatic `+2` errors).
  - If an event carries multiple ornaments, realize the highest-priority canonical ornament (`trill` > `turn` > `mordent`). On a `KindChord`, ornament only the top pitch while sustaining lower chord tones cleanly. On a tied-start ornament, realize across the coalesced chain duration.
  - Exact rational slice schedules (sharing `ev.EventID`, sorted deterministically, while keeping strictly 1 `PlayheadSpan` per AST `EventID`):
    - **Trill:** Alternating `[main, upper]` slices using exact `step = min(1/32, dur/2)` (capped at 32 slices for long holds, preserving exact remainder on the final slice).
    - **Turn:** 4 equal exact rational slices of `dur/4`: `[upper, main, lower, main]`.
    - **Mordent:** 3 exact rational slices `[main, lower, main]` with `slice = min(1/32, dur/8)` (falling back to equal thirds `dur/3` on short notes) and exact remainder on the third slice.

### Decision 5 (Challenge #5): Verovio 4.5.1 MEI 5.0 Engraving & 1:1 Hit-Map Bijection
Empirical probe against vendored Verovio 4.5.1 WASM verified **0 log warnings** across all target shapes:
- **Child `<artic>` elements (`meiSerializer.ts`):**
  - Map `staccato -> stacc`, `accent -> acc`, `marcato -> marc`, `tenuto -> ten`.
  - Emit `<artic artic="..."/>` (space-separated tokens in canonical order) inside `<note>` or `<chord>` (after child `<note>`s and before `<verse>`).
- **Measure-level control events (`meiSerializer.ts`):**
  - Emit after `</staff>` inside `<measure>` alongside `SpanIndex` output using deterministic non-colliding IDs (`fm_${evId}`, `tr_${evId}`, `tu_${evId}`, `mo_${evId}`):
    - Fermata: `<fermata xml:id="fm_${evId}" staff="${staffN}" startid="#${evId}" form="norm"[ shape="angular|square"] place="above"/>`. Empirically verified to render cleanly with a real glyph on `<note>`, `<chord>`, `<rest>`, and **`<mRest>`** (`weber` m37).
    - Ornaments: `<trill xml:id="tr_${evId}" .../>`, `<turn xml:id="tu_${evId}" ... form="upper"/>`, and `<mordent xml:id="mo_${evId}" ... form="lower"/>` with `staff="${staffN}" startid="#${evId}" place="above"`.
- **Hit-map bijection & LOC ratchets:**
  - Verovio renders `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent`, none of which match `SvgDomGeometryExtractor`'s `[id].chord, [id].note, [id].rest, [id].mRest` selector. Every AST `eventId` retains a 1:1 `EventHitBox` with notehead-centered anchor and positive bbox.
  - Keep `validate.ts < 420` LOC and `meiSerializer.ts <= 500` LOC (extracting a small pure `expressionMei.ts` helper if needed) so `architectureBoundary.test.ts` stays green.

### Decision 6 (Challenge #6): Typed Expression Commands & Protected Ontology Purity
- Add `pkg/core/score/command_expression.go` and `pkg/core/score/apply_expression.go` defining three validated, undoable command structs registered in `UnmarshalCommand` and `Score.applyWithoutReconcile`:
  - `ToggleArticulationCommand` (`"ToggleArticulation"`): toggles one `ArticulationKind` on a pitched event (rejects rests with `ErrInvalidTarget`).
  - `SetFermataCommand` (`"SetFermata"`): sets or clears (`nil`) `Fermata` on any note, chord, or rest (idempotent no-op if unchanged).
  - `ToggleOrnamentCommand` (`"ToggleOrnament"`): toggles one `OrnamentKind` on a pitched event (rejects rests with `ErrInvalidTarget`).
- All three structs match `pillar:editor-commands`'s `Articulation|Fermata|Ornament` regex, use atomic 1-step Undo/Redo via `replaceSingleEvent`, and require zero edits to protected `docs/ontology.cue`.

### Decision 7 (Challenge #7): Collision-Free Keyboard UX, Command Palette & Domain Ratchets
Audit of `web/src/editor/domain/keyIntentPolicy.ts` confirmed `A–G` are sacred (`Shift+A..G` banned), `Alt+*` is globally banned, and `"` collides with UK `Shift+2`. The Council freezes a 100% layout-independent, collision-free Arrange keymap:

| Shortcut | Action | Dispatched Command | Target Scope |
| :--- | :--- | :--- | :--- |
| **`Shift+S`** | Toggle Staccato | `ToggleArticulation("staccato")` | Pitched event(s) |
| **`U`** | Toggle Accent | `ToggleArticulation("accent")` | Pitched event(s) |
| **`Shift+U`** | Toggle Marcato | `ToggleArticulation("marcato")` | Pitched event(s) |
| **`Shift+T`** | Toggle Tenuto | `ToggleArticulation("tenuto")` | Pitched event(s) |
| **`H`** | Toggle Fermata | `SetFermata("normal" / null)` | Note, chord, or rest |
| **`Shift+R`** | Toggle Trill | `ToggleOrnament("trill")` | Pitched event(s) |
| **`O`** | Toggle Turn | `ToggleOrnament("turn")` | Pitched event(s) |
| **`Shift+O`** | Toggle Mordent | `ToggleOrnament("mordent")` | Pitched event(s) |

- **UI surfaces & zero header bloat:**
  - Expose all 8 actions in `CommandPaletteView` (`Cmd+K`) and list them in `ShortcutModalView` (`?`).
  - Show active expression badges (e.g., `stacc, fermata, trill`) in the text-only `CursorMicroHudView` (`role="status"`), keeping the 36px `ChromeHeaderView` strictly `<= 6` controls.
- **500-LOC & ISP ratchets:**
  - `editorSession.ts` is currently 492 LOC (500-LOC cap). Extract pure `web/src/editor/domain/expressionPolicy.ts` to resolve targets (supporting multi-event `Selection2D` via `BatchCommand`, cursor event, and `lastEnteredEventId`) and format HUD badges, keeping `editorSession.ts <= 500` LOC and `ports.ts` untouched (15 interfaces, `<= 4` methods each).

---

## 3. Prioritized User Stories (`US-1` – `US-7`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core` | Represent canonical articulations, fermatas (including rests), and ornaments on `note.Event` |
| **US-2** | **P0** | `score-core` | Edit expressions atomically via `ToggleArticulation`, `SetFermata`, `ToggleOrnament` with 1-step Undo |
| **US-3** | **P0** | `musicxml-playback` | Import and export `<articulations>`, `<fermata>`, `<ornaments>` across 16 corpus scores with 0 warnings |
| **US-4** | **P0** | `musicxml-playback` | Realize staccato, accent/marcato/tenuto, synchronized fermatas, and diatonic ornaments in playback |
| **US-5** | **P0** | `engraver-mei` | Engrave MEI `<artic>`, `<fermata>` (including `<mRest>`), `<trill>`, `<turn>`, `<mordent>` with 1:1 hit-map |
| **US-6** | **P0** | `web-editor-expression` | Toggle articulations, fermatas, and ornaments via collision-free shortcuts, `Cmd+K`, and Micro-HUD |
| **US-7** | **P0** | `web-editor-expression` | Verify CLI-WASM parity, `< 2.5 MB` WASM, Playwright E2E, corpus oracle, and live GitHub Pages |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-14`)

Every criterion below is strictly pass/fail and serves as the independent black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

### Pure-Go Core & Commands (`score-core`)
- **AC-1 (US-1 — Canonical Expression AST & Backward Compatibility):** `note.Event` validates canonical, deduplicated `Articulations` (`staccato`, `accent`, `marcato`, `tenuto`), `Fermata` (`normal`, `angled`, `square` — allowed on notes, chords, and rests), and `Ornaments` (`trill`, `turn`, `mordent`), rejecting `Articulations`/`Ornaments` on rests and rejecting unsorted or duplicate slices. Existing v1/v2 `.jiwa.json` fixtures and `#s=1.` links decode byte-compatibly; expressive scores round-trip losslessly through `.jiwa.json` and `jw1`.
- **AC-2 (US-1 — Rest-Fermata Pinning Across Normalization & Edits):** A `KindRest` carrying a `Fermata` survives `NormalizeGaps`, neighboring `PutEvent`/`DeleteEvent`/`SetEventDuration` edits, and `SetTimeSignature` (when within new bar capacity) without losing its `Fermata`. Editing pitch, chord tones, duration, or lyrics preserves existing expressions on the event.
- **AC-3 (US-2 — Typed Expression Commands & Atomic Undo/Redo):** `pkg/core/score/command_expression.go` exports `ToggleArticulationCommand`, `SetFermataCommand`, and `ToggleOrnamentCommand` registered in `UnmarshalCommand` (clearing Go's `artic-ferm-orn` family in `pillar:editor-commands`). `ToggleArticulation` and `ToggleOrnament` reject rests with `ErrInvalidTarget`, `SetFermata` works on notes/chords/rests and no-ops when unchanged, `BatchCommand` diff patches detect expression changes via `measureEqual`, and every command unwinds byte-identically in 1 Undo/Redo step.
- **AC-4 (US-1..US-2 — Core Purity & Protected-Path Guardrails):** `go test -race -count=1 ./...`, `TestStaticCorePurity`, and `bizwf ontology check` pass with 0 external deps, 0 `float64` outside allowlisted `playback` output fields, `<= 4` interface methods, and zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, or `Makefile`.

### MusicXML Interop & Deterministic Playback (`musicxml-playback`)
- **AC-5 (US-3 — Zero Corpus Expression Warnings & 3 Newly Unblocked Scores):** Running `jiwa-cli import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores produces **0 `WarnUnsupportedElement`** for `articulations`, `fermata`, or `ornaments`. `bach-bwv10.7`, `bach-bwv101.7`, and `mozart-k545-mvt1-expo` pass all Part A oracle checks, raising passing corpus scores to **`>= 7/16`**.
- **AC-6 (US-3 — Duplicate Tag Normalization, Rest Fermatas & Lossless Export):** Importing `haydn-op74no1-mvt3` deduplicates all 7 duplicate `<staccato/>` notes cleanly without validation errors; importing `weber-concertino-clarinet` preserves both rest fermatas in m37 across import, export, and re-import. Synthetic round-trip fixtures prove lossless preservation of all 4 articulations, stacked articulations, all 3 fermata shapes on note/chord/rest, and all 3 ornaments (`<trill-mark/>`, `<turn/>`, `<mordent/>`).
- **AC-7 (US-4 — Synchronized Multi-Part Fermata Timing Without Beat Drift):** Compiling `bach-bwv10.7` (SATB simultaneous fermatas), `bach-bwv101.7`, and `weber-concertino-clarinet` m37 stretches fermata beat intervals globally in wall-clock seconds via exact `big.Rat` scaling (`normal = 3/2`, `angled = 5/4`, `square = 2/1`, taking `max` on simultaneous fermatas). `TotalDurationBeat`, `MeasureSpan.DurationBeat`, and `PlayheadSpan.DurationBeat` remain strictly written rational beats; all parts stay aligned after every fermata, `MeasureSpans` and `PlayheadSpans` stay gapless ending at `TotalDurationSec`, and tied-continuation fermatas extend their tied chain cleanly.
- **AC-8 (US-4 — Articulation Shaping & Key-Aware Diatonic Ornaments):** `playback.Compile` shortens staccato sounding gates by exact `1/2` (checking tie-chain tail event for tied-release staccatos like `schumann-op41no1-mvt2` m56; `3/4` when paired with `tenuto`), applies clamped velocity/gate shaping for `accent` (`+18`), `marcato` (`+26`, `3/4`), and `tenuto` (`+6`, `1/1`), and subdivides `trill`, `turn`, and `mordent` using active `KeySignature` diatonic neighbors in exact rational arithmetic (ornamenting top pitch on chords, realizing across tied-start chains, and preserving strictly 1 `PlayheadSpan` per AST `EventID`).

### Delegated Verovio MEI 5.0 Engraving (`engraver-mei`)
- **AC-9 (US-5 — MEI 5.0 `<artic>`, `<fermata>`, `<trill>`, `<turn>`, `<mordent>` Serialization):** `web/src/contracts/score.ts` and `web/src/engraver/core/validate.ts` enforce the exact same expression invariants as Go core while keeping `validate.ts < 420` LOC. `MeiSerializer` emits `<artic artic="..."/>` inside `<note>`/`<chord>` and measure-level `<fermata>`, `<trill>`, `<turn>`, and `<mordent>` control events after `</staff>` (satisfying all 3 MEI checks in `pillar:articulations-fermata-ornaments`), with **0 Verovio 4.5.1 log warnings**.
- **AC-10 (US-5 — Golden Verovio Render & 100% 1:1 Hit-Map Bijection):** Rendering a golden fixture containing all 4 articulations, stacked articulations, note/chord/rest/`mRest` fermatas (including `angled`/`square`), and `trill`/`turn`/`mordent` in vendored Verovio 4.5.1 WASM produces visible `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent` SVG groups, passes `HitMapCoverageSpec` with 100% 1:1 AST `eventId` bijection and non-zero bounding boxes, and passes `architectureBoundary.test.ts`.

### WASM Bridge, Web Editor & Live Verification (`web-editor-expression`)
- **AC-11 (US-7 — WASM Parity, Plan Validation & Payload Budget):** Rebuilt `web/public/jiwa-core.wasm` stays **`< 2,621,440 B` (`2.5 MB`) gzip-9** with updated `?v=<sha256>` cache-busting. `web/src/playback/core/planValidation.ts` validates compiled plans containing fermatas (including `bach-bwv10.7`), staccatos, and diatonic ornaments with 0 errors, and `gate2Parity.test.ts` proves byte-identical CLI-WASM parity on `ToggleArticulation`/`SetFermata`/`ToggleOrnament` replays plus `bach-bwv10.7.mxl` and `weber-concertino-clarinet.mxl`.
- **AC-12 (US-6 — Collision-Free Shortcuts, Command Palette & Domain Ratchets):** `web/src/editor/` wires `ToggleArticulation`, `SetFermata`, and `ToggleOrnament` outside `__tests__` (advancing `pillar:editor-commands` to `2/5` in Web). `Shift+S`, `U`, `Shift+U`, `Shift+T`, `H`, `Shift+R`, `O`, and `Shift+O` work without collisions; `Cmd+K` exposes all 8 actions; `ShortcutModalView` documents them; `CursorMicroHudView` displays active expression badges; and `A–G`, `Shift+A..G` ban, `Alt+*` ban, `ports.ts` (`15` interfaces, `<= 4` methods), `editorSession.ts <= 500` LOC (via `expressionPolicy.ts`), and 36px header (`<= 6` controls) remain 100% intact.
- **AC-13 (US-6, US-7 — Playwright Offline E2E `ac23-articulations-fermata-ornaments.spec.ts`):** End-to-end Chromium tests verify: (a) entering a note and pressing `Shift+S`, `U`, `H`, and `Shift+R` renders visible `g.artic`, `g.fermata`, and `g.trill` SVG elements with positive bboxes and updates the Micro-HUD, while Undo removes them cleanly; (b) pressing `H` on a rest renders a rest `g.fermata`; (c) invoking `Cmd+K` toggles `Turn` and `Mordent` rendering `g.turn` and `g.mordent`; (d) uploading `bach-bwv10.7.mxl` and `weber-concertino-clarinet.mxl` renders `g.fermata`, `g.artic`, and `g.trill` elements with zero error banner, zero expression warnings, and zero console/page errors.
- **AC-14 (All — Full Build, Corpus Oracle & Live GitHub Pages Gate):** `go test -race -count=1 ./...`, `npm run typecheck && npm test && npm run build`, local Playwright E2E, `./scripts/goal-corpus-oracle.sh` (`scores >= 7/16`, `pillar:articulations-fermata-ornaments` green, `pillar:mxl-web` green, `BIZWF_ORACLE_METRIC >= 37.5`), and post-deploy `./scripts/goal-verify.sh` on live `https://edcariadhy.github.io/jiwa/` pass with zero console, page, or HTTP `>= 400` errors and zero forbidden-path edits.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`score-core`** | `pkg/core/note/**`, `pkg/core/score/**` | Expression enums/fields/validation, rest-fermata pinning, `command_expression.go`/`apply_expression.go`, `jw1`, purity tests |
| **`musicxml-playback`** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**` | Lossless `<articulations>`/`<fermata>`/`<ornaments>` codec, dedup + rest pinning, `big.Rat` fermatas, shaping & diatonic ornaments |
| **`engraver-mei`** | `web/src/contracts/**`, `web/src/engraver/**` | Expression DTOs & commands, `validate.ts` checks, MEI `<artic>`/`<fermata>`/`<trill>`/`<turn>`/`<mordent>`, Verovio & hit-map tests |
| **`web-editor-expression`** | `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/editor/**`, `web/e2e/**` | WASM rebuild & parity, `expressionPolicy.ts`, collision-free keymap, `Cmd+K` + HUD badges, Vitest & Playwright E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Corpus Fidelity** | Expression warnings across 16 scores | `0` warnings; `7/16` scores passing | `0` `artic`/`fermata`/`ornament` warnings |
| **WASM Payload** | `gzip -9 web/public/jiwa-core.wasm` | `~1.85–1.95 MiB` (`1.80 MiB` base) | `< 2.5 MB` (`2,621,440 B`) |
| **Engraving** | Verovio 4.5.1 expression log warnings | `0` warnings, 100% 1:1 hit-map | `0` warnings, `< 4,000 ms` `.mxl` load |
| **Determinism** | Native CLI vs. WASM JSON/XML/playback | Byte-identical output | `0` diffs across CLI and WASM |
| **Purity & LOC** | Go stdlib-only / TS domain LOC / ISP | `0` ext deps, `< 500` LOC, `<= 4` | `TestStaticCorePurity` + `domainPurity` + `architectureBoundary` |

### Build-vs-Buy & 12-Factor App Constraints
- **Build vs. Buy:** Delegate all Western articulation, fermata, and ornament glyph layout strictly to vendored Verovio 4.5.1 WASM behind `EngraverPort` (zero custom SVG symbol rendering). Keep `pkg/core/**` 100% Go stdlib-only so CLI and browser WASM share one deterministic AST, MusicXML codec, and exact-rational playback compiler.
- **Stateless & Local-First (12-Factor):** Zero backend dependencies or external CDN requests; reproducible builds from pinned `go.mod` and `web/package-lock.json`; rebuilt `jiwa-core.wasm` retains Vite's build-time `?v=<sha256>` cache-buster to prevent JS-WASM version skew on GitHub Pages.

### Explicit Out-of-Scope Guardrails (Deferred to Slices 4–8)
- Grace notes (`pillar:grace-notes`) — Slice 4.
- Repeats, volta endings, and unrolled repeat playback (`pillar:repeats-voltas`) — Slice 5.
- Expanded `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), and transposition UI (`pillar:ensemble-instruments-transposition`) — Slice 6.
- Tuplets, double-dotted UI entry, pedal, ottava, chord symbols, and metronome marks — Slice 7.
- Non-corpus jazz/extended articulation variants (`doit`, `plop`, `scoop`, `falloff`, `schleifer`, multi-bar `wavy-line` spanners) and *notasi angka* lens UI.
- Any edits to frozen/protected paths: `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

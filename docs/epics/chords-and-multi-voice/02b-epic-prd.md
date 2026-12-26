# 02b. Epic PRD — `chords-and-multi-voice`

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(no new screens or wireframes; surgical Web UI chord/4-voice keymap, Micro-HUD badge, `Cmd+K` actions, and Verovio MEI `<chord>` engraving are fully specified below)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `score-core`, `musicxml-playback`, `engraver-mei`, `web-editor-chords`  
> **Research Council Roster:** Product Manager, Software Architect, Symbolic Music AST Architect, MusicXML Interop Specialist, Music Engraving Specialist, Web Audio Playback Engineer, Notation UX & Keyboard Ergonomist

---

## In Three Sentences

Today `jiwa` stores only one note per beat in a voice and caps every staff at two voices, which crashes three real chamber imports and drops over a thousand chord tones and left-hand voices across the benchmark library. This epic adds true multi-note chords and up to four voices per staff across the pure-Go core, MusicXML codec, polyphonic playback, Verovio engraving, and keyboard-first Web editor. Single-note files stay backward-compatible, while articulations, grace notes, repeats, and tuplets remain deferred to Slices 3 through 7.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Slice** | Vertical Slice 2 of `corpus-mxl-ensemble-support` (full-stack chords and 4 voices per staff) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false` (surgical canvas UX only), `state_diagram_needed: false` |
| **Canonical AST** | Disjoint `KindChord` (`pitches[]` len `>= 2`, strictly ascending MIDI); `MaxVoicesPerStaff = 4` (`0..3`) |
| **Partial Chord Ties** | Optional `tiePitch` on `SpanTie`, MIDI-keyed tie coalescing, and child `<note xml:id="...__p0">` MEI anchors |
| **Editor UX** | `Q` chord mode, `Shift+Digit2..8` interval stack, `Shift+Backspace` pop, `V`/`Shift+V` + `Cmd+K` voice actions |
| **Out of Scope** | Articulations, grace notes, repeats/voltas, tuplets, pedal, cross-staff chords, and protected file edits |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement
Real piano, chamber, and vocal-reduction scores combine 3–4 note chords with 2–4 independent voices on a single staff. Today, four coupled ceilings in `jiwa` break these scores end-to-end:

1. **Fake chords crash multi-voice bars:** `pkg/core/musicxml/import_measure.go` shoves `<chord/>` tones into voice slot `1`. Whenever a staff has both a chord and a second voice, `NormalizeGaps` fails with overlapping spans on `weber-concertino-clarinet`, `handel-lascia-chio-pianga`, and `schumann-dichterliebe-no2`.
2. **Truncated chords and dropped left-hand voices:** Any 3rd+ chord tone emits `WarnChordTruncated` (548 warnings). Hardcoding `xn.Voice > 4` drops 501 valid grand-staff voices numbered `5` and `6` on staff 2 (`verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`), while `export.go` uses `sIdx*2 + vIdx + 1`.
3. **Partial chord ties and monophonic playback/engraving:** Four corpus scores contain 26 chord occurrences with partial ties (subset of tones tied). Single-event tie keys fail validation or over-sustain untied tones, `playback` cannot emit `>= 3` simultaneous pitches from one chord event, and Verovio MEI engraving lacks `<chord>` serialization and 3–4 `<layer>` hit-map support.
4. **No same-staff chord editing or 4-voice controls:** The Web editor has cross-staff SATB stacking (`X`), but no typed `*Chord*Command` editing flow and hardcoded 2-voice checks across `cursor.ts`, `validate.ts`, and `planValidation.ts`.

### Concrete Worked Example (4-Voice Piano + Partial Chord Tie)
1. **Import a real piano-clarinet score:** Arranger "Budi" opens `weber-concertino-clarinet.mxl` (`4`-tone chords, 2 voices per piano staff, 16 partial chord-tie occurrences).
2. **Per-staff voice mapping & chord grouping:** `pkg/core/musicxml` maps staff 1 voices `["1", "2"] -> [0, 1]` and staff 2 voices `["3", "4"] -> [0, 1]` at part level, groups `<chord/>` tones onto each preceding primary note into `KindChord` (sorted ascending by MIDI), and records per-MIDI `SpanTie{TiePitch}` spans.
3. **Polyphonic playback compilation:** `pkg/core/playback` emits 4 simultaneous `TimedEvent`s at the chord onset sorted ascending by MIDI, coalesces only the 3 tied tones across the barline, ends the 1 untied tone cleanly, and emits strictly 1 `PlayheadSpan` per chord `EventID`.
4. **Delegated Verovio MEI engraving:** `MeiSerializer` emits `<chord xml:id="e_12">` with deterministic child `<note xml:id="e_12__p0"/>` elements, resolves per-tone accidentals, anchors each partial `<tie>` to child note IDs, and assigns `up/down/up/down` stems across up to 4 `<layer>` elements.
5. **1:1 Hit-Map & keyboard editing:** `SvgDomGeometryExtractor` indexes `<g id="e_12" class="chord">` as one `EventHitBox` (ignoring nested child `g.note` IDs). Budi presses `Shift+5` (`AddChordToneCommand`) to stack a fifth, `Shift+Backspace` (`RemoveChordToneCommand`) to pop it back, and `Shift+V` to add Voice 3 — all with atomic 1-step Undo/Redo.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Slice 2 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Arranger / Pianist ("Budi")** | Desktop browser on macOS or Linux | Import real piano/chamber `.mxl` scores, stack same-staff chords rapidly, and edit 3–4 polyphonic voices | Zero-crash 16/16 corpus import, `Q` chord mode + `Shift+2..8` interval stack, `V`/`Shift+V` 4-voice flow |
| **CLI / Agentic Maintainer ("Nadia")** | Native Go CLI and CI runners | Round-trip chord and multi-voice scores deterministically across CLI, WASM, playback, and Verovio MEI | Pure-Go `KindChord` AST, 4-voice cap lift, partial chord ties, CLI-WASM parity, `< 2.5 MB` gz WASM |

### North-Star Measurable Exit Criterion
1. **Pure-Go Chord AST, 4-Voice Cap & Typed Commands (`score-core`):** `KindChord` (`pitches[]` sorted ascending by MIDI), `MaxVoicesPerStaff = 4` (`voiceSlot` `0..3`), `RemoveVoiceCommand` for voices `1..3` with span-slot remapping, partial chord-tie `Span.TiePitch`, and 4 typed `*Chord*Command` structs pass `go test -race -count=1 ./...`, `TestStaticCorePurity`, and `bizwf ontology check` with zero edits to `docs/ontology.cue`.
2. **16/16 Corpus MusicXML Round-Trip & Polyphonic Playback (`musicxml-playback`):** All 16 corpus scores pass `import-xml -> validate -> compile-playback -> export-xml -> re-import` with **0 `NormalizeGaps` errors**, **0 `WarnChordTruncated`**, **0 `WarnExtraVoiceDropped`**, exact part/bar counts, `>= 98%` pitched tone retention, and `max_simul_staff >= 3` on `joplin-maple-leaf-rag`, `mozart-k155-mvt1`, and `schumann-dichterliebe-no2`.
3. **Delegated Verovio MEI `<chord>` & 4-Layer Hit-Map (`engraver-mei`):** Verovio 4.5.1 renders `<chord xml:id="...">` with child `<note xml:id="...__pN"/>` partial-tie anchors, per-tone accidentals, chord lyrics, beamed chords, and 4 `<layer n="1..4">` voices with 100% 1:1 `EventHitBox` bijection (`HitMapCoverageSpec` green) and 0 Verovio log warnings.
4. **WASM Parity, Collision-Free Web Editor & Live Pages (`web-editor-chords`):** Rebuilt `jiwa-core.wasm` stays `< 2.5 MB` gz with `?v=<sha256>` cache-busting, CLI-WASM parity passes on chord/4-voice replays and `.mxl` corpus files, collision-free `Q` / `Shift+2..8` / `Shift+Backspace` / `V` / `Shift+V` / `Cmd+K` UX preserves all Epic 2 keymap/header/ISP invariants, and Playwright E2E + live GitHub Pages `./scripts/goal-verify.sh` pass with zero console, page, or HTTP `>= 400` errors.

---

## 2. Research Council Decisions (Resolving All 7 Destination Challenges)

Every decision below was empirically validated against all 16 scores in `testdata/corpus/`, vendored `verovio@4.5.1` WASM, `pkg/core/purity_test.go`, `bizwf ontology check`, and existing Web test ratchets.

### Decision 1 (Challenge #1): Clean `<chord/>` Grouping, Part-Level Voice Mapping & Multi-Staff Export
- **Root cause eliminated (`pkg/core/musicxml/import_measure.go`):** Stop routing `<chord/>` tones into voice slot `1`. Instead, attach every `<chord/>` tone onto the immediately preceding primary pitched `pendingNote` in the same `(sIdx, vSlot)` (promoting `KindNote` to `KindChord`), without advancing `st.cursor`.
- **Edge-case ordering in `handleImportedNote`:**
  1. Check `xn.Grace != nil` **first** and return without touching `st.cursor`, `st.lastNoteOffset`, or `lastPrimaryIdx` (0 grace chords exist in corpus, yet order prevents future corruption).
  2. Resolve `vSlot` **before** chord merging; if `vSlot < 0` (>4 voices on one staff), emit `WarnExtraVoiceDropped` and advance `st.cursor` only if `xn.Chord == nil`.
  3. Keep the primary note's duration defensively on `<chord/>`, merge slurs (deduped by slur number) and non-duplicate-verse `<lyric>`s (`verdi-la-donna-e-mobile` has 5 chords with lyrics), sort/deduplicate chord pitches ascending by MIDI, and ignore orphan `<chord/>` tones after a rest or bar start.
- **Part-level per-staff voice mapping (`import.go`, `import_types.go`):**
  - Change `xmlNote.Voice` from `int` to `string` (trimmed; empty defaults to `"1"` so `bach-bwv10.7` and `bach-bwv101.7` work cleanly).
  - Pre-scan all measures of a part to collect distinct non-grace `(sIdx, voiceStr)` pairs per staff, sort naturally (integer ascending, else lexicographic), and assign local slots `0..3` per staff (mapping `"5","6" -> 0,1` on staff 2 in Handel, Verdi, and Joplin, and `"2" -> 0` on staff 2 in Mozart K.545).
  - Part-level mapping keeps cross-barline ties/slurs on voices `3`, `4`, `5` aligned to one `voiceSlot` across every barline.
  - Emit dense `m.Voices[0..maxActiveSlot]` in `finalizeImportedMeasure` (floor `0`, empty intermediate slots filled with canonical whole-bar rests) so `vIdx == vSlot` always holds.
- **Lossless MusicXML export (`pkg/core/musicxml/export.go`):**
  - Change voice numbering from `sIdx*2 + vIdx + 1` to `voiceNum := sIdx*4 + vIdx + 1` (staff 0 -> `1..4`, staff 1 -> `5..8`).
  - For `KindChord`, emit one `<note>` per pitch in ascending `AllPitches()` order, adding `<chord/>` before `<pitch>` on tones `i > 0`, per-tone `<tie>`/`<tied>`, and `<slur>`/`<lyric>` on `i == 0` only.
  - Fix multi-staff `<direction>` export bug: emit `<staff>%d</staff>` inside `<direction>` whenever `len(p.Staves) > 1` so staff-2 dynamics and hairpins (16 across Weber, Handel, Joplin, Verdi) round-trip onto staff 2.

### Decision 2 (Challenge #2): Partial Chord Ties (`TiePitch`) & Partially-Tied Lyrics Rule
- **AST & JSON contract (`pkg/core/score/span.go`, `web/src/contracts/score.ts`):**
  - Add optional `TiePitch *note.Pitch` (`json:"tiePitch,omitempty"`) on Go `score.Span` and `readonly tiePitch?: Pitch` on TS `TieSpanDTO`.
  - Single-note ties omit `tiePitch` (`nil`), preserving 100% byte-identical `.jiwa.json` v2.0 output. Non-tie spans (`slur`, `dynamic`, `hairpin`) reject non-nil `TiePitch` with `ErrInvalidSpan`.
  - Add deep `Span.Clone()` and value-based `Span.Equal(other Span)` and update `Score.Clone()`, `cloneSpans()`, and `spansEqual()` (`delta.go`) away from shallow pointer copies.
- **Canonical `resolveTieMIDI(sp, startEv, endEv)` helper:**
  - Both endpoints must satisfy `IsPitched()`.
  - If `sp.TiePitch != nil`: valid iff both endpoints contain `sp.TiePitch.MIDI()` (handles chord-to-chord, note-to-chord, chord-to-note, and note-to-note uniformly).
  - If `sp.TiePitch == nil`: valid for `KindNote -> KindNote` (equal MIDI) and `KindNote <-> KindChord` (chord contains note MIDI); `KindChord -> KindChord` without `TiePitch` is rejected with `ErrInvalidSpan`.
  - Key tie branching checks (`tieOut`/`tieIn`) by `{eventID, midi}` across `score/validate.go`, `score/span.go`, `musicxml/reconcile.go`, `playback/playback.go`, and `lint/lint.go`.
  - Also widen `SpanSlur` endpoint validation from `IsNote()` to `IsPitched()` across `score` and `musicxml`.
- **Two-pass partially-tied lyrics rule:**
  - Lyrics are **allowed** on partially-tied chords (when at least 1 tone is newly attacked) and forbidden/stripped **only** on fully-tied events where every pitch in `AllPitches()` has an incoming tie.
  - Evaluate incoming ties in pass 1 before stripping or rejecting lyrics in pass 2 (order-independent across multiple chord ties). Keep `Score.TiedContinuationIDs()` returning fully-tied `EventID`s and add `Score.TiedIncomingMIDIs()` for `playback`, `lint`, and `musicxml`.
  - When `reconcileSpans()` strips lyrics, record those modified measures in `Patch.Touched` so Undo/Redo stays byte-exact.
- **MusicXML & Verovio partial tie plumbing:**
  - Key `import.go` `openTies` by `{staffIdx, voiceSlot, midi}` and `export.go` `tieStartSet`/`tieStopSet` by `{eventID, midi}`, iterating chord ties in ascending MIDI order for deterministic `SpanID` minting.
  - Empirical Verovio 4.5.1 test proved `<tie startid="#chordId" endid="#chordId"/>` renders an **empty `<g class="tie"/>` with zero `<path>`**. Therefore `MeiSerializer` MUST assign deterministic child IDs `xml:id="${evId}__p${idx}"` to every `<note>` inside `<chord>` and resolve `<tie>` endpoints in `SpanIndex` to child note IDs (`#${evId}__p${idx}` for chord endpoints, `#${evId}` for note endpoints).

### Decision 3 (Challenge #3): Disjoint `KindChord` AST & Typed `*Chord*Command` Family
- **Canonical `note.Event` representation (`pkg/core/note/event.go`, `pitch.go`):**
  - Add `KindChord EventKind = "chord"` and `Pitches []Pitch` (`json:"pitches,omitempty"`).
  - Enforce disjoint single-source-of-truth invariants in `Event.Validate()`:
    - `KindRest`: `Pitch == nil && len(Pitches) == 0 && len(Lyrics) == 0`.
    - `KindNote`: `Pitch != nil && len(Pitches) == 0`.
    - `KindChord`: `Pitch == nil && len(Pitches) >= 2`, every pitch valid, **strictly ascending sounding MIDI** (`Pitches[i-1].MIDI() < Pitches[i].MIDI()`).
  - Add pure helpers: `Pitch.Compare`, `NormalizeChordPitches`, `NewChord`, `IsChord`, `IsPitched`, `AllPitches`, `ContainsMIDI`, `TopPitch`, `BottomPitch`, `WithPitches`, `AddPitch`, `RemovePitch`, and deep `Clone` (copying `Pitches`).
  - `RemovePitch` on a 2-note chord converts cleanly back to `KindNote` (`Pitch = &remaining[0]`, `Pitches = nil`) while **preserving `EventID`, `Duration`, and `Lyrics`**.
- **Downstream call-site audit (preventing nil-`Pitch` drops/panics):**
  - `note/voice.go`: `HasNotesPast` -> `IsPitched()`; `LastNoteBefore` -> `TopPitch()`.
  - `score/apply_event.go`: `collectSurvivingNotes` -> `IsPitched()`; `applyTransposeEvent` transposes all chord tones, re-sorts, and rejects clamping MIDI collisions.
  - `score/apply_helpers.go`: `measureEqual` compares `Pitches` slices so `BatchCommand` diff patches detect chord edits.
  - `score/jw1.go`: add `c:<p1>,<p2>,...:<num>/<den>[:<lyrics>]` token and optional 7th tab `<tiePitch>` on `S\ttie` lines (100% backward compatible with existing `#s=1.` links).
  - `lint/lint.go`: key ties by `(eventID, midi)`, check tessitura across `AllPitches()`, and read `TopPitch()`/`BottomPitch()` for voice-leading grid.
  - `dsl/lyric.go`: use `IsPitched()` (skipping only fully-tied continuations); `score/apply_voicing.go` safely skips `KindChord`.
- **Typed `*Chord*Command` family (`pkg/core/score/command_chord.go` & `apply_chord.go`):**
  - **`AddChordToneCommand` (`"AddChordTone"`):** Upgrades `KindNote -> KindChord` or inserts sorted pitch into `KindChord` preserving `EventID`, `Duration`, `Lyrics`. Exact duplicate is a no-op; same-MIDI different spelling returns `ErrInvalidTarget`. When upgrading `KindNote -> KindChord`, materializes `TiePitch: &origPitch` on any legacy `TiePitch == nil` `SpanTie` touching `EventID`.
  - **`RemoveChordToneCommand` (`"RemoveChordTone"`):** Removes exact `Pitch` from `KindChord`; downgrades 2-note chord to `KindNote` preserving `EventID`, `Duration`, `Lyrics`; `reconcileSpans()` prunes ties on the removed pitch.
  - **`SetChordPitchesCommand` (`"SetChordPitches"`):** Replaces pitches (`len >= 1`, unique valid MIDI) on `KindNote`/`KindChord`, preserving `EventID`, `Duration`, `Lyrics` and materializing legacy `TiePitch` on upgrade.
  - **`PutChordCommand` (`"PutChord"`):** Inserts a new `KindChord` (`len >= 2`) at `Offset`; with `AutoTie: true`, splits across barlines, provisions missing voices `0..vIdx`, and emits per-pitch `SpanTie{TiePitch: &p}` across segments.
  - **Protected `docs/ontology.cue` compliance:** Empirically verified `bizwf ontology check` passes without editing `docs/ontology.cue`.

### Decision 4 (Challenge #4): Verovio 4.5.1 MEI `<chord>`, Per-Tone Accidentals, Hit-Map & 500-LOC Hygiene
- **MEI 5.0 serialization (`web/src/engraver/core/meiSerializer.ts`, `beaming.ts`, `accidentals.ts`):**
  - Emit `<chord xml:id="${ev.eventId}" dur="..." [dots="..."] [stem.dir="..."]>` with child `<note xml:id="${ev.eventId}__p${idx}" pname="..." oct="..." [accid="..."] [accid.ges="..."]/>`, followed by direct child `<verse n="..."><syl .../></verse>` (empirically verified: 0 Verovio log warnings).
  - Lift `stem.dir` rule for `voiceCount >= 2` to alternating `layerN % 2 === 1 ? "up" : "down"` (`1: up`, `2: down`, `3: up`, `4: down`).
  - Update `beaming.ts` (`PitchedEventDTO = NoteEventDTO | ChordEventDTO`) so `<beam>` mixes `<chord>` and `<note>` cleanly.
  - Extend `BarAccidentalState` (`accidentals.ts`) to resolve accidentals per chord tone in chronological `(onset, layerIdx, seqIdx)` order, preserving `step:octave` isolation across octaves (e.g., `F#4` + `F♮5`).
- **1:1 `EventHitBox` bijection & `g.note` DOM preservation (`svgDomGeometryExtractor.ts`):**
  - Empirically verified Verovio 4.5.1 puts an `id` on every child `<g class="note">` inside `<g id="e_5" class="chord">`.
  - Query `[id].chord, [id].note, [id].rest, [id].mRest` and filter out nested chord notes via `.filter((el) => !(el.classList.contains("note") && el.closest("g.chord") !== null))`.
  - This yields strictly 1 `EventHitBox` per AST chord while keeping every `<g class="note">` in the SVG DOM for `goal-corpus-oracle.sh`.
  - Compute chord `anchorX` as `(minNoteheadLeft + maxNoteheadRight) / 2` and `noteheadCenterY` as `(minNoteheadCenterY + maxNoteheadCenterY) / 2` via existing page-level CTM cache.
  - Generalize `LayerN = 1 | 2 | 3 | 4` across `engraver.ts`, `errors.ts`, `svgDomGeometryExtractor.ts`, `hitMapNormalizer.ts`, and `HitMapCoverageSpec`.
- **`500`-LOC ratchet compliance (`architectureBoundary.test.ts`):**
  - `web/src/engraver/core/validate.ts` is currently 465 LOC (500-LOC cap). Extract `HitMapCoverageSpec` into `web/src/engraver/core/hitMapCoverageSpec.ts` and re-export it from `validate.ts`, keeping both files well below 350 LOC while lifting `measure.voices.length > 2` to `> 4`.

### Decision 5 (Challenge #5): 4-Voice Cap Lift, `RemoveVoiceCommand` Slot Remapping & Polyphonic Playback
- **4-voice cap lift across Go & TypeScript (`MaxVoicesPerStaff = 4`, `VoiceSlot = 0 | 1 | 2 | 3`):**
  - Lift `> 2` / `0..1` checks in `pkg/core/score/{part.go, span.go, command.go, apply_structure.go}`, `web/src/contracts/{score.ts, commands.ts, playback.ts}`, `web/src/engraver/core/validate.ts`, `web/src/playback/core/planValidation.ts:192` (**critical runtime blocker** currently throwing `ErrInvalidPlaybackPlan` on voices 2–3), `web/src/playback/{ports.ts, core/hotSwap.ts}`, and `web/src/editor/domain/{cursor.ts:156, cursor.ts:334, selection2d.ts}` (fixing `cursor.ts:156` which currently collapses voices 2–3 into slot 0).
  - Fix latent panic in `pkg/core/score/apply_event.go:133`: `applyPutEventAutoTie` must provision missing voices `0..vIdx` on spilled/appended measures before indexing `Voices[vIdx]`.
- **`RemoveVoiceCommand` (`1..3`) span remapping (`pkg/core/score/apply_structure.go`):**
  - Reject primary voice `vIdx == 0` with `ErrInvalidTarget`; remove arbitrary `vIdx` in `1..len-1`.
  - For `SpanTie`/`SpanSlur` on `c.StaffID`: decrement `VoiceSlot` on same-measure spans in shifted voices `v > vIdx`; leave deleted-voice spans and broken cross-bar spans for `reconcileSpans()` to prune cleanly.
  - Ensure `Patch.SpansChanged = true` carries `BeforeSpans`/`AfterSpans` so Undo/Redo and `ImmutableDeltaScoreCache` (`web/src/core-client/deltaCache.ts`) stay byte-identical.
- **Polyphonic playback (`pkg/core/playback/playback.go` & `web/src/playback/`):**
  - Emit one `TimedEvent` per non-tied pitch in `ev.AllPitches()` sorted deterministically by `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)`.
  - Coalesce ties per `(eventID, midi)` (per-pitch duration, `TiedEventIDs`, and hairpin `EndVelocity`).
  - Emit strictly 1 `PlayheadSpan` per AST `EventID` (`TiedFromID = ""` on partially-tied chords; head `EventID` only when all pitches are tied).
  - Compute FNV-64a humanization once per AST chord event (shared across sibling chord tones so block chords attack tightly together; `0` when `Humanize: false`).
  - Verified `web/src/playback` already keys `activeVoices` by composite `voiceId`, reconciles `HotSwapReconciler` by `(partId, staffId, voiceSlot, midiPitch, remainingDur)`, and exposes `PlaybackPort.auditionChord(pitches, partRole)` (8-pitch cap, RMS gain scaling) with zero port method additions.

### Decision 6 (Challenge #6): Collision-Free Same-Staff Chord & 4-Voice UX (Zero Epic 2 Regressions)
Audit of `web/src/editor/domain/keyIntentPolicy.ts` confirmed two hard Epic 2 bans: **`Alt+*` is globally rejected** and **`Shift+A..G` is banned in Arrange**. The Council freezes a 100% collision-free UX:

- **Same-staff chord editing (Arrange only; keeps `A–G` sacred and `X` SATB `ChordStackSession` untouched):**
  - **`Q`** (`ToggleSameStaffChordMode`): toggles Dorico-style same-staff chord mode (`chordInputMode`). Pressing `A–G` on a rest inserts the root (`PutEvent`, keeping caret anchored); subsequent `A–G` presses dispatch `AddChordToneCommand` onto the active event (auto-selecting nearest pitch above top pitch) and audition via `auditionChord`. `Q`, `Esc`, or `ArrowRight` exits cleanly.
  - **`Shift+Digit2..8`** (matched via `ev.code` `/^Digit([2-8])$/` with synthetic `ev.key` fallback so US `#` / UK `£` shift-symbols work): Sibelius-style instant diatonic 2nd..octave stack above top pitch via `AddChordToneCommand`.
  - **`Shift+Backspace` / `Shift+Delete`** (without `Cmd/Ctrl`): removes top pitch via `RemoveChordToneCommand` (reduces 2-note chord back to `KindNote`).
- **4-voice navigation, creation & removal (zero header bloat; `36px` header stays `<= 6` controls):**
  - **`V`**: cycles active voice slot `(voiceSlot + 1) % measure.voices.length` across `V1..VN` (polite status hint when only 1 voice exists).
  - **`Shift+V`**: dispatches `AddVoiceCommand` (up to 4 voices/staff) and moves caret to the new voice.
  - **`Cmd+K` Command Palette**: adds `Remove Active Voice (V2–V4)` (dispatches `RemoveVoiceCommand`), `Switch to Voice 1..4`, `Toggle Chord Mode (Same-Staff)`, `Add Chord Tone: +3rd/+5th/+Octave`, and `Remove Top Chord Tone`. Update `ShortcutModalView` legend accordingly.
  - **`CursorMicroHudView`** (remains text-only `role="status"`): displays `V2/4` when `voices.length > 1`, `Chord Entry (Q)` when `chordInputMode` is on, and `Select (chord · 3)` on chord selection.
- **Editor purity, ISP & LOC ratchets (`domainPurity.test.ts`, `valueObjects.test.ts`):**
  - Extract pure `web/src/editor/domain/chordVoicePolicy.ts` (~140 LOC) so `editorSession.ts` (currently 466 LOC) stays well under the `500`-LOC cap.
  - Zero edits to `web/src/editor/domain/ports.ts` (preserves exact `15` interfaces and `<= 4` methods/interface).
  - Update `selection2d.ts` (`buildTransposeBatch`, `buildDeleteBatch`), `editorSession.ts` (`ToggleTie`, `SetAccidental`, `AddVoice`/`RemoveVoice` cursor reconciliation), and `shadowRhythm.ts` to handle `ev.kind === "chord"` alongside `"note"`.

### Decision 7 (Challenge #7): Honest Scope Boundary vs. Composite Oracle Pillars
In `scripts/goal-corpus-oracle.sh`, the composite `pillar:chords` and `pillar:multi-voice` bits also require their shared corpus scores to pass Part A with zero `WarnUnsupportedElement` for features explicitly scoped to **Slices 3–7** (`grace`, `repeat`, `ending`, `articulations`, `ornaments`, `fermata`, `tuplet`, `pedal`).

Slice 2 stays strictly scoped to **chords + 4 voices** and verifies every Slice 2 criterion directly:
- **16/16** corpus scores pass `import-xml -> validate -> compile-playback -> export-xml -> re-import` with **0 `NormalizeGaps` errors**, **0 `WarnChordTruncated`**, **0 `WarnExtraVoiceDropped`**, exact part/bar counts, and `>= 98%` pitched tone retention.
- `max_simul_staff >= 3` on `joplin-maple-leaf-rag`, `mozart-k155-mvt1`, and `schumann-dichterliebe-no2`.
- `<chord` present in `meiSerializer.ts`, voice cap lifted from `2` to `4` in both `part.go` and `validate.ts`, and `chord` family hit in `pillar:editor-commands` (both Go `*Chord*Command` structs and Web editor wiring).
- Live GitHub Pages passes `./scripts/goal-verify.sh` and `pillar:mxl-web` with zero regressions.

---

## 3. Prioritized User Stories (`US-1` – `US-7`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core` | Store multi-note `KindChord` events (sorted unique MIDI) with 100% `.jiwa.json` v1/v2 and `#s=1.` compat |
| **US-2** | **P0** | `score-core` | Edit chords atomically via `AddChordTone`, `RemoveChordTone`, `SetChordPitches`, and `PutChord` with 1-step Undo |
| **US-3** | **P0** | `score-core` | Lift staff voice cap to 4 (`0..3`) with arbitrary `RemoveVoice` (`1..3`) span-slot remapping and partial `SpanTie` |
| **US-4** | **P0** | `musicxml-playback` | Import and export chords, sparse voices (`5`,`6`), and partial ties cleanly across all 16 corpus scores |
| **US-5** | **P0** | `musicxml-playback` | Compile multi-note chords into simultaneous `TimedEvent`s (`>= 3` on staff) with per-pitch tie coalescing |
| **US-6** | **P0** | `engraver-mei` | Engrave MEI `<chord>`, partial child-note `<tie>`, per-tone accidentals, and 4 `<layer>`s with 1:1 hit-map |
| **US-7** | **P0** | `web-editor-chords` | Edit same-staff chords (`Q`, `Shift+2..8`, `Shift+Backspace`) and 4 voices (`V`, `Shift+V`, `Cmd+K`) in Web UI |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-14`)

Every criterion below is strictly pass/fail and serves as the independent black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

### Pure-Go Core & Commands (`score-core`)
- **AC-1 (US-1 — Canonical `KindChord` AST & Backward Compatibility):** `note.Event` enforces disjoint `KindRest`/`KindNote`/`KindChord` invariants (`KindChord` requires `>= 2` pitches in strictly ascending MIDI order). Existing v1/v2 single-note `.jiwa.json` fixtures (*Abide With Me*, Epic 1 fixtures) and `#s=1.` rehearsal links decode byte-compatibly; chord scores round-trip losslessly through `.jiwa.json` and `jw1` `#s=1.` links.
- **AC-2 (US-2 — Typed `*Chord*Command` Family & Atomic Undo/Redo):** `pkg/core/score/command_chord.go` exports `AddChordToneCommand`, `RemoveChordToneCommand`, `SetChordPitchesCommand`, and `PutChordCommand` (all matching `pillar:editor-commands`'s `Chord` struct check). Upgrading `KindNote -> KindChord` preserves `EventID`/`Duration`/`Lyrics` and materializes `TiePitch` on legacy ties; removing a pitch from a 2-note chord downgrades to `KindNote` preserving `EventID`/`Duration`/`Lyrics`; `PutChordCommand{AutoTie: true}` splits across barlines provisioning voices `0..vIdx` with per-pitch `SpanTie`s; every command unwinds byte-identically in 1 Undo/Redo step.
- **AC-3 (US-3 — 4-Voice Cap Lift & `RemoveVoiceCommand` Slot Remapping):** `MaxVoicesPerStaff = 4` is enforced across `part.go` (no `len(m.Voices) > 2`), `span.go`, `command.go`, and `apply_structure.go`. `AddVoiceCommand` adds voices up to 4 and rejects a 5th. `RemoveVoiceCommand` rejects primary voice 0, removes any voice `1..3`, decrements `VoiceSlot` on same-measure shifted-voice spans, prunes deleted/broken cross-bar spans, populates `Patch.SpansChanged`, and restores exact voice order and `VoiceSlot`s on 1-step Undo.
- **AC-4 (US-3 — Partial Chord Ties & Partially-Tied Lyrics Rule):** `SpanTie` accepts optional `TiePitch` (rejected on `slur`/`dynamic`/`hairpin`), allows multiple distinct-MIDI ties between two chord events while rejecting same-MIDI branching ties, and rejects `KindChord -> KindChord` ties with `TiePitch == nil`. Lyrics are permitted on partially-tied chords and stripped/rejected only when all chord pitches are incoming-tied; `Span.Clone()`/`Span.Equal()` prevent pointer aliasing; `pkg/core/lint` never panics on chords and checks all chord pitches for tessitura.
- **AC-5 (US-1..US-3 — Core Purity & Protected-Path Guardrails):** `go test -race -count=1 ./...`, `TestStaticCorePurity`, and `bizwf ontology check` pass with 0 external deps, 0 `float64` outside `playback`, `<= 4` interface methods, and zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, or `Makefile`.

### MusicXML Interop & Polyphonic Playback (`musicxml-playback`)
- **AC-6 (US-4 — 16/16 Corpus MusicXML Round-Trip Zero Chord/Voice Warnings):** Running `jiwa-cli import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores in `testdata/corpus/manifest.json` succeeds 16/16 with **0 `NormalizeGaps` errors**, **0 `WarnChordTruncated`**, **0 `WarnExtraVoiceDropped`**, exact `parts` and `measureMap` counts, and `>= 98%` pitched tone retention (including chord lyrics in `verdi-la-donna-e-mobile` and staff-2 dynamics/wedges in `weber`, `handel`, `joplin`, `verdi`).
- **AC-7 (US-4 — Partial Chord-Tie & Sparse-Voice Unit Fixtures):** Synthetic MusicXML round-trip fixtures prove: (a) 4 voices on staff 1 (`1..4`) and 4 voices on staff 2 (`5..8`) round-trip with `voiceNum := sIdx*4 + vIdx + 1` and 0 collisions; (b) a 5th voice on one staff emits `WarnExtraVoiceDropped` without corrupting cursor; (c) partial chord ties (`note->chord`, `chord->note`, 2-of-4 `chord->chord`) preserve exact tied MIDI pitches across export/re-import; (d) `<grace/>` + `<chord/>` never corrupts chord grouping.
- **AC-8 (US-5 — Polyphonic Playback & Per-Pitch Tie Coalescing):** `playback.Compile` emits one `TimedEvent` per non-tied chord pitch in deterministic ascending `MIDIPitch` order (`max_simul_staff >= 3` on `joplin-maple-leaf-rag`, `mozart-k155-mvt1`, `schumann-dichterliebe-no2`), coalesces tied chord pitches independently of untied sibling tones (including per-pitch hairpin `EndVelocity`), emits strictly 1 `PlayheadSpan` per AST `EventID` (`TiedFromID == ""` on partially-tied chords), and shares deterministic FNV-64a humanization across sibling tones of one chord.

### Delegated Verovio MEI Engraving (`engraver-mei`)
- **AC-9 (US-6 — MEI `<chord>`, Partial Ties, Accidentals & 4-Layer Serialization):** `web/src/engraver/core/validate.ts` lifts voice cap to 4 (no `.voices.length > 2`) and validates `KindChord` (`pitches.length >= 2`, strictly ascending MIDI) while staying `< 500` LOC (via extracted `hitMapCoverageSpec.ts`). `MeiSerializer` emits `<chord xml:id="...">` with child `<note xml:id="...__pN"/>`, child-note `<tie>` anchors, chord `<verse>/<syl>`, beamed `<chord>`+`<note>` runs, per-tone accidentals (including same-step different-octave), and 4 `<layer n="1..4">` voices (`up/down/up/down` stems) with **0 Verovio 4.5.1 log warnings**.
- **AC-10 (US-6 — 1:1 `EventHitBox` Bijection & `layerN: 1..4` Extraction):** Rendering a golden 4-voice + 4-tone-chord + partial-tie MEI fixture in vendored Verovio 4.5.1 WASM produces **100% 1:1 AST `eventId` bijection** (`HitMapCoverageSpec` green): every `g.chord` yields exactly 1 `EventHitBox` with positive `bbox`, notehead-centered `anchorX`/`noteheadCenterY`, and `layerN` in `1..4`, nested `g.chord g.note` IDs are excluded from `events`, and DOM `g.note` elements remain intact; `architectureBoundary.test.ts` passes.

### WASM Bridge, Web Playback, Web Editor & Live Verification (`web-editor-chords`)
- **AC-11 (US-5, US-7 — Web Playback 4-Voice Validation & WASM Parity/Budget):** `web/src/playback/core/planValidation.ts` accepts `voiceSlot` in `0..3` (rejecting `-1`/`4`) and multi-tone chords sharing `eventId`/`startSec`; `HotSwapReconciler` preserves unchanged sustaining chord tones during live chord edits. Rebuilt `web/public/jiwa-core.wasm` stays **`< 2,621,440 B` (`2.5 MB`) gzip-9** with updated `?v=<sha256>` cache-busting, and `gate2Parity.test.ts` proves byte-identical CLI-WASM parity on `*Chord*Command`/4-voice replays plus `joplin-maple-leaf-rag.mxl` and `weber-concertino-clarinet.mxl`.
- **AC-12 (US-7 — Collision-Free Chord & 4-Voice Editor Domain):** `web/src/editor/` wires `AddChordTone`, `RemoveChordTone`, `PutChord`/`SetChordPitches`, `AddVoice`, and `RemoveVoice` (clearing `pillar:editor-commands`'s Web `Chord` check outside `__tests__`). `Q` toggles same-staff chord mode, `Shift+Digit2..8` (via `ev.code`) stacks diatonic intervals, `Shift+Backspace` pops top tone, `V` cycles `V1..VN`, `Shift+V` adds up to 4 voices, and `Cmd+K` exposes `Remove Active Voice (V2–V4)` and `Switch to Voice 1..4`. `A–G`, `X` SATB `ChordStackSession`, `Shift+A..G` ban, `Alt+*` ban, `ports.ts` (`15` interfaces, `<= 4` methods), `editorSession.ts` (`< 500` LOC via `chordVoicePolicy.ts`), and `36px` header (`<= 6` controls) all remain 100% intact.
- **AC-13 (US-7 — Playwright Offline E2E `ac22-chords-and-multivoice.spec.ts`):** End-to-end Chromium tests verify: (a) same-staff chord entry via `Q` + `Shift+Digit3/5` renders `g.chord` + `>= 3` child `g.note` elements with positive bboxes, hit-testing selects `.jiwa-selection-rect`, `Shift+Backspace` reduces 3 -> 2 -> 1 note, Undo restores chord, and exported JSON contains `kind: "chord"`; (b) `Shift+V` x3 creates 4 rendered `g.layer`s, `V` cycles `V1..V4`, `Cmd+K` removes V2 cleanly, Undo restores 4 voices; (c) uploading `joplin-maple-leaf-rag.mxl` and `weber-concertino-clarinet.mxl` hides `import-error-banner`, renders `>= 10` `g.chord` and `>= 50` `g.note` elements with positive bboxes, and emits 0 `WarnChordTruncated` / `WarnExtraVoiceDropped` warnings and 0 console/page errors.
- **AC-14 (All — Full Build, Oracle Sub-Criteria & Live GitHub Pages Gate):** `go test -race -count=1 ./...`, `npm run typecheck && npm test && npm run build`, local Playwright E2E, and post-deploy `./scripts/goal-verify.sh` + `./scripts/goal-corpus-oracle.sh` on live `https://edcariadhy.github.io/jiwa/` pass with `pillar:mxl-web` green, zero chord/voice failures across all 16 corpus scores, zero console/page/HTTP `>= 400` errors, and zero forbidden-path edits.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`score-core`** | `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**` | `KindChord` AST, `MaxVoicesPerStaff = 4`, `Span.TiePitch`, `RemoveVoice` slot remapping, `command_chord.go`/`apply_chord.go`, `jw1`, purity tests |
| **`musicxml-playback`** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**` | `<chord/>` grouping, part-level voice mapping (`0..3`), partial chord ties, `sIdx*4+vIdx+1` + `<staff>` export, polyphonic `Compile`, 16/16 corpus tests |
| **`engraver-mei`** | `web/src/contracts/**`, `web/src/engraver/**` | `ChordEventDTO`, `VoiceSlot`, `LayerN`, `validate.ts` + `hitMapCoverageSpec.ts`, MEI `<chord>` + child-note `<tie>` + 4 layers + accidentals + extractor tests |
| **`web-editor-chords`** | `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**` | `planValidation.ts` `0..3` lift, `chordVoicePolicy.ts`, `Q`/`Shift+2..8`/`Shift+Backspace`/`V`/`Shift+V`/`Cmd+K`, cursor/selection chord fixes, WASM parity, E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Corpus Fidelity** | Chord/voice warnings across 16 corpus scores | `0` warnings, `100%` tone retention | `0` `NormalizeGaps`, `>= 98%` retention |
| **WASM Payload** | `gzip -9 web/public/jiwa-core.wasm` | `~1.82–1.90 MiB` (`1.73 MiB` base) | `< 2.5 MB` (`2,621,440 B`) |
| **Engraving** | Verovio 4.5.1 MEI chord + 4-layer log warnings | `0` warnings, `100%` 1:1 hit-map | `0` warnings, `< 4,000 ms` `.mxl` load |
| **Determinism** | Native CLI vs. WASM output on chord/4-voice | Byte-identical JSON/XML/playback | `0` diffs across CLI and WASM |
| **Purity & LOC** | Go stdlib-only / TS core LOC / port methods | `0` ext deps, `< 490` LOC, `<= 4` | `TestStaticCorePurity` + `domainPurity` + `architectureBoundary` |

### Build-vs-Buy & 12-Factor App Constraints
- **Build vs. Buy:** Keep Western staff engraving strictly delegated to vendored `verovio@4.5.1` WASM behind `EngraverPort` (zero custom engraving layout logic). Keep `pkg/core/**` 100% Go stdlib-only so CLI and browser WASM share one deterministic AST, MusicXML codec, and playback compiler.
- **Stateless & Local-First (12-Factor):** Zero backend dependencies or external CDN requests; reproducible builds from pinned `go.mod` and `web/package-lock.json`; rebuilt `jiwa-core.wasm` carries Vite's build-time `?v=<sha256>` cache-buster to prevent JS-WASM skew on GitHub Pages.

### Explicit Out-of-Scope Guardrails (Deferred to Slices 3–8)
- Articulations, fermatas, and ornaments (`pillar:articulations-fermata-ornaments`) — Slice 3.
- Grace notes (`pillar:grace-notes`) — Slice 4.
- Repeats, volta endings, and unrolled playback (`pillar:repeats-voltas`) — Slice 5.
- Expanded `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), and transposition UI — Slice 6.
- Tuplets, double-dotted UI entry, pedal, ottava, chord symbols, and metronome marks — Slice 7.
- Cross-staff chords (0 occurrences in corpus), heterorhythmic chords (0 occurrences in corpus), and *notasi angka* lens UI.
- Any edits to frozen/protected paths: `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

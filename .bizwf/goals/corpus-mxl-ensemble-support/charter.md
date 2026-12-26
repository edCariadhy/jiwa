---
goal_id: corpus-mxl-ensemble-support
repo_slug: edCariadhy/jiwa
max_epics: 10
---

# Full-stack musical feature & .mxl/MusicXML corpus support in jiwa

Deliver **complete, full-stack musical feature coverage** across `jiwa` — not import-only — spanning the canonical Go AST, validated editing commands, deterministic playback compiler, delegated Verovio MEI engraving, lossless MusicXML / compressed `.mxl` import & export round-trip, CLI, WASM bridge, and Web UI editor.

## Scope & Paths

- **Allowed:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden (frozen oracle/corpus/verify):** `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`
- **Oracle:** `./scripts/goal-corpus-oracle.sh` (`metric_direction: higher`, 24 checks = 16 corpus scores + 8 full-stack feature pillars)
- **Verify (live GitHub Pages):** `./scripts/goal-verify.sh` — waits for `Deploy to GitHub Pages` (`deploy.yml`) on `HEAD` when present, then runs headless Playwright Chromium smoke checks directly against `https://edcariadhy.github.io/jiwa/` (not a local preview server) with zero console, page, or HTTP >= 400 errors.
- **Budget:** `max_epics: 10`

## Pass Bar

1. **>= 90% (15/16) corpus scores** pass end-to-end (`import-xml` -> `validate` -> `compile-playback` -> `export-xml` -> re-import) with:
   - zero `WarnChordTruncated` / `WarnExtraVoiceDropped` warnings,
   - zero `WarnUnsupportedElement` warnings for `grace`, `repeat`, `ending`, `articulations`, `ornaments`, `fermata`, `time-modification`, `tuplet`, `pedal`, `octave-shift`, `harmony`, or `metronome`,
   - exact `parts` and `measureMap` match and `>= 98%` pitched note/chord-tone retention on round-trip.
2. **8/8 full-stack feature pillars** pass:
   - `pillar:mxl-web`: WASM build succeeds AND live `https://edcariadhy.github.io/jiwa/` accepts `.mxl` uploads (`bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`), renders `>= 20` SVG notes with valid bounding boxes, and emits zero console, page, or HTTP >= 400 errors.
   - `pillar:chords`: 3+ tone chords imported without truncation, compiled to >= 3 simultaneous playback pitches on a staff, and serialized as `<chord` in MEI.
   - `pillar:multi-voice`: Up to 4+ voices per staff across AST (`part.go`), engraver (`validate.ts`), and corpus without `WarnExtraVoiceDropped`.
   - `pillar:articulations-fermata-ornaments`: Zero unsupported warnings + MEI `<artic`, `<fermata`, and ornament tags (`<trill`/`<mordent`/`<turn`/`<ornam`).
   - `pillar:grace-notes`: Zero `grace` warnings + MEI `grace=` rendering.
   - `pillar:repeats-voltas`: Zero `repeat`/`ending` warnings + unrolled playback (`totalDurationBeat > written_dur`) + MEI `rptstart`/`rptend`/`<ending`.
   - `pillar:ensemble-instruments-transposition`: Chamber/wind/transposing corpus scores pass + `>= 9` `PartRole` constants in `score.go` + `>= 4` `InstrumentKind` constants in `playback.go`.
   - `pillar:editor-commands`: Typed `*Command` structs for >= 4 of 5 feature families (`chord`, `artic-ferm-orn`, `grace`, `repeat-volta`, `ensemble-inst-transp`) and Web UI editor support for >= 3 of 5.

## Curated 16-Score Corpus & Audited Feature Matrix

- **5 Choral / Vocal** (`choral`, CPDL-style): Bach BWV 1.6, 10.7, 101.7; Monteverdi Madrigal 3.1; chorale with parallels (all `.mxl`).
- **5 String Quartet / Baroque Chamber** (`chamber`, OpenScore/IMSLP/KernScores-style): Mozart K.155 mvt 1 & K.458 mvt 2, Haydn Op.74 No.1 mvt 3, Schumann Op.41 No.1 mvt 2 (`.mxl`), Corelli Op.3 No.1 Grave (`.xml`).
- **3 Wind / Transposing / Vocal-Instrumental Ensembles** (`ensemble`, IMSLP/PDMX/Orchestra-style): Weber Clarinet Concertino, Handel *Lascia ch'io pianga*, Verdi *La donna è mobile* (all `.mxl`).
- **3 Lieder / Grand-Staff Keyboard** (`keyboard-vocal`, OpenScore Lieder/Mutopia-style): Schumann *Dichterliebe* No.2 (`.xml`), Mozart K.545 mvt 1 exposition (`.mxl`), Joplin *Maple Leaf Rag* (`.mxl`).

**Audited features present across the 16 scores:** dotted (15/16), ties (13/16), slurs (12/16), tempo/expression words (11/16), chords (10/16), dynamics (9/16), chords >=3 (8/16), articulations (8/16), lyrics (7/16), tuplets (6/16), hairpins (6/16), multi-staff (6/16), fermata (5/16), grace notes (5/16), repeats (5/16), voices >2 (5/16), ornaments (4/16), voltas/endings (4/16), mid-piece key change (4/16), pickup/anacrusis (2/16), double-dotted (2/16), mid-piece meter change (2/16), metronome (2/16), chord symbols (1/16), transposition (1/16), pedal (1/16).

## Recommended Vertical Epic Decomposition

1. **Compressed `.mxl` Container Codec & Web/CLI/WASM Import:** stdlib `archive/zip` with `META-INF/container.xml` rootfile resolution, zip-bomb/path-traversal bounds, CLI + WASM + Web binary picker + Vitest `.mxl` tests.
2. **True Multi-Note Chords & Up to 4 Voices per Staff:** AST, Commands, `part.go` / `validate.ts` voice cap lift, MusicXML chord/voice round-trip, MEI `<chord`, playback polyphony.
3. **Articulations, Fermatas, & Ornaments (Full Stack):** AST attributes/spans, typed Commands, MusicXML codec, MEI `<artic`/`<fermata`/ornament serialization, playback velocity/duration shaping.
4. **Grace Notes (Full Stack):** Zero-duration/pre-beat AST grace representation, Commands, MusicXML codec, MEI `grace=`, playback stealing/ornament timing.
5. **Repeats, Volta Endings, & Unrolled Playback:** Barline/ending metadata on `MeasureMap`, Commands, MusicXML codec, MEI `rptstart`/`rptend`/`<ending`, playback unrolling.
6. **Ensemble Instruments, Transposition, & Clefs:** Expanded `PartRole` (`>= 9`) and `InstrumentKind` (`>= 4`), written/sounding transposition preservation, Web preset/instrument controls.
7. **Tuplets, Double-Dotted, Pedal, Ottava, Chord Symbols & Metronome Marks:** Eliminate remaining MusicXML unsupported warnings across all 16 corpus scores.
8. **Web Editor Toolbars, Intents & Polish:** Wire full-stack editing commands for chords, articulations/fermatas/ornaments, grace notes, repeats/voltas, and ensemble/instrument/transpose controls into `web/src/editor/`.

## Architectural Invariants

- Follow `AGENTS.md` and `docs/ontology.cue` (do **not** modify `docs/ontology.cue`).
- Keep `pkg/core/**` **pure stdlib Go** (`INV-MUSICXML-PURE`, `INV-CORE-PURE`, `INV-PLAYBACK-PURE` — use `archive/zip`, never third-party deps).
- Use **exact rational beat arithmetic** (`measure.Fraction`) — never `float64` in `measure`, `note`, `score`, `lint`, `dsl`, or `musicxml`.
- Delegate staff engraving through the narrow `Engraver` port (Verovio MEI).
- Preserve Gate #2 WASM payload budget (`gzip -9 jiwa-core.wasm < 2.5 MB`).

# 03a. Wireframes & Screen Flows — `single-score-mvp`

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Upstream Gate:** `02b-epic-prd.md` (`approved_by: human`)  
> **Owner:** `ui-ux-agent`  
> **Downstream Consumers:** `software-principal` (`04a-trd-i-c4.md`), `swe-agent` (`web/src/editor/`)

---

## 1. Calm Single-Sheet Editor Layout & Core States

The `jiwa` Epic 1 workspace is a distraction-free, single-sheet notation editor (`>= 1024×640` desktop viewport) organized into three vertical bands:
1. **Compact Top Bar (`48px`):** Title/Composer inline trigger, Key Signature (`C, G, D, A, F, Bb, Eb` major), Time Signature presets (`4/4, 3/4, 2/4, 6/8, 5/4, 7/8`) + custom `Beats/BeatType` integer popover (`5/10`, `8/10`, etc.), Pickup/Anacrusis selector (`None, 1/16..1/2, k/BeatType`), Tempo (`40–240` BPM), sticky Duration pills (`2`–`6` + adaptive `7` meter beat unit `1/D`), Transport (`Play/Pause`), History (`Undo`, `Redo`), `+ Bar`, `Open`/`Save` (`.jiwa.json`), and `?` Shortcut Legend. **Focus-Return Rule:** Every top-bar control returns keyboard focus to the score canvas immediately on commit/blur so `A–G` / `Space` entry never stalls.
2. **Centered Scrollable Multi-Page SVG Sheet (`max-width: 920px`):** Warm paper sheet (`#FFFFFF`) over a quiet desk (`#F4F5F7`) containing stacked/virtualized Verovio SVG pages and a unified-`viewBox` interactive SVG overlay (`NoteEntry` caret + `lastEnteredEventId` halo + ghost `+` end caret, `Navigate` selection pill, `Playing`/`Paused` playhead).
3. **Quiet Bottom Status Bar (`32px`, `role="status"`):** Mode badge (`NOTE ENTRY` / `NAVIGATE` / `PLAYING` / `PAUSED`), active bar/beat/duration readout, audio readiness indicator (`Piano Ready` / `Synth Fallback`), persistence state (`NewClean` / `Saved` / `Dirty`), and `aria-live` feedback region.

![Editor Layout and Core States](./diagrams/03a-editor-layout-and-states.excalidraw.svg)

*Canonical editable Excalidraw source: [03a-editor-layout-and-states.excalidraw](./diagrams/03a-editor-layout-and-states.excalidraw)*

---

## 2. Overlay Geometry, Error Guards & Modal States

![Overlay Geometry, Error Guards & Modal States](./diagrams/03a-overlay-states-and-feedback.excalidraw.svg)

*Canonical editable Excalidraw source: [03a-overlay-states-and-feedback.excalidraw](./diagrams/03a-overlay-states-and-feedback.excalidraw)*

### Screen State Inventory

| State | Trigger | Visual & Spatial Representation | Interactive Behavior & Recovery |
| :--- | :--- | :--- | :--- |
| **Loading (Initial Boot)** | App mount (`Verovio` + `jiwa-core.wasm`) | Top bar skeleton controls; centered paper sheet displays a subtle 5-line staff shimmer (`< 300ms`). | Keyboard input queues or unlocks cleanly once WASM + Engraver `init()` resolve. |
| **Empty / `NewClean`** | New score (`4/4`, 4 bars, `C` Maj, `120` BPM) | 4 empty bars with `<mRest/>` whole-bar rests; `NoteEntry` vertical caret at Bar 1 Beat 0; pill `4` (`1/4`) active; status `NewClean`. | Immediate `A–G` or `R` entry without clicking; `isDirty == false`. |
| **Populated (`NoteEntry`)** | Active melody entry (e.g., *Happy Birthday*) | Engraved Verovio SVG; vertical teal caret (`2.5px`) at target beat + circular `lastEnteredEventId` halo; ghost `+` dashed slot after final beat. | `A–G` inserts note and advances caret; `=/-/0` or `Up/Down` edits `lastEnteredEventId`; typing at ghost `+` appends bar + inserts in 1 undo step. |
| **Populated (`Navigate`)** | `Esc` from `NoteEntry`, click event `BBox`, or `.jiwa.json` load | Rounded sky-blue selection pill (`rgba(2,132,199,0.14)` fill + `2px #0284C7` border) around `selectedEventId` `BBox`. | `Left/Right`, `Cmd+Left/Right`, `Home/End` move selection; `Up/Down` / `Shift+Up/Down` / `=/-/0` / `Bksp` edit selected event; `N`/`Enter` enters `NoteEntry`. |
| **`Playing` / `Paused`** | `Space` / `Shift+Space` | `Playing`: solid `2.5px #0F766E` vertical playhead with filled top diamond interpolating at `60fps` across `anchorX`. `Paused`: dashed `2.5px #D97706` playhead with hollow diamond. | Mutating keys (`A–G`, `R`, `Cmd+Z`) during `Playing` or `Paused` do **not** mutate AST; calm status hint explains how to pause/resume/edit. `Esc` stops to `Navigate`. |
| **`ErrBarOverflow` Guard** | Inserting/resizing past `EffectiveCapacity(m)` | Caret flashes warm amber (`#D97706`, `3px`) + dashed amber overflow preview box; `aria-live="assertive"` banner shows exact remaining beat capacity. | Zero AST mutation, zero undo stack push, cursor stays anchored; user picks smaller duration (`2–7`) or moves to next bar (`Cmd+Right`). |
| **Import Error (`.jiwa.json`)** | `Cmd+O` / Open with invalid JSON, bad `schemaVersion`, or broken capacity | Dismissible inline red error banner (`#FEF2F2` / `#DC2626`) pinned above the paper sheet. | Active score remains 100% untouched; banner dismisses on `Esc`, click `×`, or next valid edit. |
| **Shortcut Legend (`?`)** | Press `?` or click `?` button | Centered 2-column modal card (`560px` max width) over `rgba(15,23,42,0.35)` backdrop; groups Entry, Pitch/Accidentals, Navigation, Playback/File. | `Esc` or `?` closes modal and restores focus to the score canvas. |

---

## 3. User Flow Transitions & 100% PRD Story Coverage (`US-1`–`US-8`)

![User Flow and Story Mapping](./diagrams/03a-user-flow-transitions.excalidraw.svg)

*Canonical editable Excalidraw source: [03a-user-flow-transitions.excalidraw](./diagrams/03a-user-flow-transitions.excalidraw)*

| Story ID | PRD Requirement Summary | Mapped View / Region | Mapped States & Controls |
| :--- | :--- | :--- | :--- |
| **US-1** | Score setup (Title, Key `C..Eb`, flexible/non-dyadic Time `4/4..5/10..8/10`, Pickup, BPM `40–240`, unbounded bars) | Top Bar + Custom Meter Popover + Multi-Page Sheet | Inline Title, Key dropdown, Time presets + `Beats/BeatType` inputs, Pickup selector, BPM input, `+ Bar` (`Cmd+B`), virtualized stacked pages (`300+` bars). |
| **US-2** | Sibelius-style laptop entry (`2–6` + `7` meter beat unit, `A–G`, `R`, `=/-/0`, ghost `+` append) | Top Bar Duration Pills + Paper Sheet Overlay | Sticky pills `2–6` & adaptive `7: 1/D`, `NoteEntry` caret, `lastEnteredEventId` halo, ghost `+` end-of-score dashed slot. |
| **US-3** | Bar auto-rest invariants & `ErrBarOverflow` guard | Paper Sheet + Overlay + Bottom Status Bar | `<mRest/>` / beat-aligned rests on insert/delete; `ErrBarOverflow` amber caret + dashed overflow box + `aria-live="assertive"` hint. |
| **US-4** | Keyboard navigation, pointer `BBox` hit-testing, pitch/octave edits, `Bksp`/`Del` | Paper Sheet + Unified-`viewBox` Overlay | `Navigate` rounded selection pill, pointer hit-test on event `BBox`, `Up/Down` & `Shift+Up/Down` pitch/octave feedback. |
| **US-5** | Unlimited byte-equivalent Undo / Redo & dirty tracking | Top Bar History + Status Bar | `Undo` (`Cmd+Z`) / `Redo` (`Cmd+Shift+Z`) disabled states, `NewClean` / `Saved` / `Dirty` indicator in status bar. |
| **US-6** | Delegated Verovio engraving + unified-`viewBox` overlay | Centered Multi-Page Sheet + Overlay `<svg>` | Verovio SVG `<g id="e_...">` hit targets + normalized `viewBox` overlay layer (zero DOM reflows on zoom/resize). |
| **US-7** | Web Audio piano playback (`Space`), synth fallback, `60fps` playhead | Top Bar Transport + Overlay Playhead + Status Bar | `Play/Pause` button, `Playing` solid diamond playhead, `Paused` dashed playhead, Audio readiness badge (`Piano Ready` / `Synth Fallback`). |
| **US-8** | Lossless `.jiwa.json` v1.0 Save/Load & validation | Top Bar File Controls + Inline Error Banner | `Open` (`Cmd+O`) / `Save` (`Cmd+S`), `beforeunload` dirty guard, inline import error banner preserving active score. |

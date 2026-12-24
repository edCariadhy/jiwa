# 03a. Wireframes — `satb-choir`

> **Dual-File Excalidraw Contract:** All visual wireframes are authored as canonical Excalidraw v2 JSON scenes under `./diagrams/` and rendered to `.excalidraw.svg` previews. Zero ASCII box-drawing wireframes are used.

## 1. Visual Wireframes

### 1.1 Compose Workspace (`36px` Chrome Detox + Continuous Vertical-System Flow)
![Compose Workspace Wireframe](./diagrams/03a-compose-workspace.excalidraw.svg)

- **Source:** [`03a-compose-workspace.excalidraw`](./diagrams/03a-compose-workspace.excalidraw)
- **Covers:** `36px` header (`<= 6` controls), Continuous Vertical-System Flow canvas, on-canvas clickable tokens (`Key`, `Meter`, `Tempo`, `Setup`), 2D Selection Algebra (`Event`, `VerticalSlice`, `VoicePhrase`, `RegionBlock`), Homophonic Shadow Rhythm overlay, Contextual Cursor Micro-HUD, Backtick (`` ` ``) Mini-DSL & Lyric Strip, "Silence = Good" amber tessitura halo + hover-revealed `∥5`/`∥8`/`CROSS` hairlines, and 4-Scope Focus Isolation.

### 1.2 Rehearse Posture (Desktop) & Mobile `390×844` Read-Only `#s=...` Dock
![Rehearse Posture & Mobile Wireframe](./diagrams/03a-rehearse-and-mobile.excalidraw.svg)

- **Source:** [`03a-rehearse-and-mobile.excalidraw`](./diagrams/03a-rehearse-and-mobile.excalidraw)
- **Covers:** `\` Posture toggle, `S/A/T/B` Part Pills (`100%` + `0 dB` Lead Blend vs. `28%` + `-11 dB` Warm Vocal Formant Pad), `Shift+Click` Hard Solo, `M` Missing-One mute, `140×80px` 2D Acoustic Choir Stage, Bar-Range Loop Bracket (`M..N`), Client-Side Tempo Trainer (`75% | 90% | 100% | +5%/loop`), hidden linter in Rehearse Posture, and Mobile `390×844` Read-Only `#s=...` Rehearsal Dock (`>= 44×44px` tap targets).

---

## 2. Screen States (Loading, Empty, Error, Populated)

| State | Trigger | Visual & Interactive Behavior |
| :--- | :--- | :--- |
| **Loading** | Initial boot or `#s=...` hydration | Skeleton `36px` header + centered progress indicator while Verovio 4.5.1 WASM and `< 450 KB` Warm Vocal Formant Pad initialize. Interactive controls disabled until ready. |
| **Empty** | New session without `#s=...` or fixture | Clean canvas with 3 primary actions: **New SATB Choir**, **New SATB + Piano**, **Import `.jiwa.json` / `.musicxml`**, plus quick-load **Abide With Me (Golden Fixture)**. |
| **Error** | Invalid `` ` `` DSL syntax, malformed `.musicxml`, or `#s=...` > 4096 chars | Non-blocking inline banner or toast with exact reason. **Zero AST mutation** on DSL/import failure; for `> 4096`-char URL, offers `.jiwa.json` / `.musicxml` file export fallback. |
| **Populated** | Active score loaded | Full Continuous Vertical-System Flow (default) or Print/PDF pagination view, with `60fps` playhead sync, hit-map `< 80ms`, and posture-appropriate overlays. |

---

## 3. User Flow Transitions

1. **Posture Toggle (`\`):** `Compose Posture` ↔ `Rehearse Posture`. Entering Rehearse hides the Choral Linter rail/halos and activates `S/A/T/B` Part Pills + `140×80px` 2D Acoustic Choir Stage.
2. **4-Scope Focus Isolation:**
   - `Canvas` (default): `A–G` pitch entry sacred, `X` Chord-Stack, `I`/`Shift+I` Inversion, `[`/`]` Spread, `Shift+P` PedalLock, `K`/`J` Staff Up/Down.
   - `Strip` (`` ` ``): Opens 1-line Mini-DSL / `L:` Lyric Strip; `Enter` applies 1 atomic `Patch` and returns focus to `Canvas`; `Esc` cancels with `0` mutation.
   - `Modal` (`Cmd+K` or `?`): Opens Command Palette or Shortcut Legend; `Esc` closes and restores `Canvas` focus.
   - `Header/Transport` (`Tab`): Navigates `<= 6` header controls and Rehearsal Dock.
3. **Share & Mobile Hydration:** Clicking `Share #s=` encodes `< 4096`-char `JW1` URL; opening on `390×844` mobile viewport boots directly into Read-Only Rehearsal Dock with `>= 44×44px` tap targets.

---

## 4. 100% PRD Story Coverage (`US-1` – `US-12`)

| Story | View / Component | Covered States |
| :--- | :--- | :--- |
| **US-1** | Empty State Setup + On-Canvas Tokens (`Key`, `Meter`, `Tempo`, `Setup`) | Empty, Populated |
| **US-2** | Compose Canvas (Dotted durations, Flow Auto-Tie, Slurs, Dynamics, `L:` Lyrics) | Populated |
| **US-3** | `36px` Chrome Detox Header + Continuous Vertical-System Flow + Micro-HUD + `Cmd+K` | Loading, Empty, Populated |
| **US-4** | 2D Selection Algebra (`Event`, `VerticalSlice`, `VoicePhrase`, `RegionBlock`) + 4-Scope Focus | Populated |
| **US-5** | Homophonic Shadow Rhythm Overlay (Alto/Tenor/Bass adopting Soprano skeleton) | Populated |
| **US-6** | Chord-Stack (`X`), `CycleVoicingInversion` (`I`/`Shift+I`), `SetVoicingSpread` (`[`/`]`), `TogglePedalLock` (`Shift+P`) | Populated |
| **US-7** | Backtick (`` ` ``) Mini-DSL & Lyric Strip | Populated, Error |
| **US-8** | "Silence = Good" Choral Linter (Amber tessitura halo + hover `∥5`/`∥8`/`CROSS` hairlines, hidden in Rehearse) | Populated |
| **US-9** | Multi-Part Web Audio Playback + Beat-Boundary Hot-Swap | Populated |
| **US-10** | Rehearse Posture (`S/A/T/B` Part Pills `28%` Spotlight, Hard Solo, `M` Mute, `140×80px` 2D Stage) | Populated |
| **US-11** | Bar-Range Loop Bracket (`M..N`) + Client-Side Tempo Trainer (`75% \| 90% \| 100% \| +5%/loop`) | Populated |
| **US-12** | Serverless `#s=...` Rehearsal Links (Desktop & Mobile `390×844`) + `.musicxml` Import/Export | Loading, Error, Populated |

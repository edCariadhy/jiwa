# 03b. Design System & Interaction Specs — `satb-choir`

## 1. Design Tokens

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#FFFFFF` | Score paper & primary engraving surface |
| `--bg-surface` | `#F8FAFC` | `36px` header, right rail, system containers |
| `--bg-hud` | `#EFF6FF` | Contextual Cursor Micro-HUD & 2D Acoustic Stage |
| `--text-primary` | `#0F172A` | Primary labels, active part pills, notation ink |
| `--text-muted` | `#64748B` | Secondary metadata, inactive system previews |
| `--accent-primary` | `#2563EB` | Active selection, `60fps` playhead, focus rings |
| `--lint-amber` | `#F59E0B` / `#FFFBEB` | Tessitura strain halo (`TESSITURA_*`) |
| `--lint-hairline` | `#DC2626` (hover-only) | `∥5`, `∥8`, and `CROSS` voice-leading hairlines |
| `--spotlight-dim` | `opacity: 0.28` | Non-spotlighted parts in Rehearse Posture |
| `--header-height` | `36px` | Chrome Detox top bar (`<= 6` controls) |

---

## 2. Typography & Color Hierarchy

- **UI Sans:** `Inter, system-ui, -apple-system, sans-serif` (`13px` body, `12px` Micro-HUD/lint, `15px` modal/rail headings).
- **Monospace (DSL / Shortcuts):** `JetBrains Mono, ui-monospace, monospace` (`12px` for `` ` `` Mini-DSL strip and `?` Shortcut Legend).
- **Hierarchy:** Engraving ink (`#0F172A`) > Active Selection/Playhead (`#2563EB`) > Amber Tessitura Halo (`#F59E0B`, non-blocking) > Dimmed Rehearsal Staves (`28%` opacity).

---

## 3. Responsive Breakpoints

| Breakpoint | Width | Layout Behavior |
| :--- | :--- | :--- |
| **Desktop** | `>= 1024px` | `36px` header + Continuous Vertical-System Flow canvas + optional Choral Linter rail (hidden in Rehearse Posture). |
| **Tablet** | `768px – 1023px` | `36px` header + full-width score canvas; Linter rail collapses to badge counter. |
| **Mobile (Read-Only `#s=...`)** | `390×844` | Compact top bar (`Title | Focus | Loop`), auto-zoomed score viewport, and bottom **Rehearsal Dock** (`Play/Pause`, `Loop`, `75%|90%|100%`, `S/A/T/B` pills). |

---

## 4. Accessibility (a11y) & 4-Scope Focus Isolation

- **Tap Targets:**
  - Mobile (`390×844` Rehearsal Dock): minimum **`44×44px`** on all transport, tempo, and `S/A/T/B` pill buttons.
  - Desktop: minimum **`32×32px`** on header and pill controls.
- **ARIA & Screen Readers:**
  - `role="application"` on score canvas with `aria-label="SATB Score Editor"` and live region (`aria-live="polite"`) announcing selection (`"Alto, measure 1, beat 1, Eb4 quarter"`).
  - `S/A/T/B` Part Pills use `aria-pressed` for Spotlight/Solo and `aria-label="Mute Alto"` for Missing-One (`M`).
- **4-Scope Focus Isolation:**
  1. `Canvas`: `A–G` sacred for pitch entry; zero `Alt+*` bindings.
  2. `Strip` (`` ` ``): Traps text input until `Enter` (commit) or `Esc` (cancel).
  3. `Modal` (`Cmd+K`, `?`): Focus-trapped dialog; `Esc` restores previous `Canvas` focus.
  4. `Header/Transport`: Standard `Tab` order; `Space` toggles playback globally except inside `Strip` text input.

---

## 5. Interaction Micro-Specs

- **Collision-Free Keymap:**
  - `A–G`: Pitch entry (adopts Soprano Shadow Rhythm duration in A/T/B).
  - `X`: Vertical Chord-Stack (`S→A→T→B`) with cumulative audition.
  - `I` / `Shift+I`: `CycleVoicingInversion` (Soprano locked).
  - `[` / `]`: `SetVoicingSpread` (Close ↔ Open Drop-2).
  - `Shift+P`: `TogglePedalLock`.
  - `K` / `J`: Staff Up / Down.
  - `\`: Toggle Compose ↔ Rehearse Posture.
  - `` ` ``: Summon 1-line Mini-DSL / `L:` Lyric Strip.
  - `M`: Missing-One mute on focused part.
- **2D Acoustic Choir Stage (`140×80px`):** Dragging `S/A/T/B` nodes updates stereo pan (`-1.0` to `+1.0`) and depth gain in real time without mutating the AST.
- **Bar-Range Loop Bracket & Tempo Trainer:** Dragging measure numbers sets `loop=M..N`; Tempo Trainer (`75% | 90% | 100% | +5%/loop`) scales Web Audio playback rate client-side with `60fps` playhead sync.

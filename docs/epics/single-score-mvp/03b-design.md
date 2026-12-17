# 03b. Design System & Interaction Micro-Specs — `single-score-mvp`

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Upstream Gate:** `02b-epic-prd.md` (`approved_by: human`)  
> **Owner:** `ui-ux-agent`  
> **Downstream Consumer:** `swe-agent` (`web/src/editor/`, `web/src/styles/`)

---

## 1. Design Tokens (CSS Custom Properties)

All tokens are defined in `:root` with zero external asset or font dependencies (12-Factor offline-first compliance).

```css
:root {
  /* Surfaces */
  --jiwa-bg-desk: #f4f5f7;
  --jiwa-bg-paper: #ffffff;
  --jiwa-bg-chrome: #ffffff;
  --jiwa-bg-subtle: #f8fafc;
  --jiwa-border-subtle: #e2e8f0;
  --jiwa-border-strong: #cbd5e1;

  /* Ink & Hierarchy */
  --jiwa-ink-primary: #0f172a;    /* 17.4:1 on #fff */
  --jiwa-ink-secondary: #334155;  /* 10.7:1 on #fff */
  --jiwa-ink-muted: #475569;      /* 7.5:1 on #fff (WCAG AA >= 4.5:1) */

  /* Semantic Accents */
  --jiwa-accent-entry: #0f766e;       /* Deep Teal: 5.4:1 on #fff */
  --jiwa-accent-entry-tint: #ccfbf1;
  --jiwa-accent-nav: #0369a1;         /* Deep Sky: 5.9:1 on #fff */
  --jiwa-accent-nav-tint: rgba(2, 132, 199, 0.14);
  --jiwa-accent-warn: #b45309;        /* Deep Amber: 5.0:1 on #fff */
  --jiwa-accent-warn-bg: #fffbeb;
  --jiwa-accent-error: #b91c1c;       /* Deep Red: 6.4:1 on #fff */
  --jiwa-accent-error-bg: #fef2f2;

  /* Typography (Zero External Fonts) */
  --jiwa-font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --jiwa-font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  /* Spacing & Layout */
  --jiwa-topbar-h: 48px;
  --jiwa-statusbar-h: 32px;
  --jiwa-sheet-max-w: 920px;
  --jiwa-radius-sm: 4px;
  --jiwa-radius-md: 6px;
  --jiwa-radius-lg: 10px;

  /* Elevation & Z-Index */
  --jiwa-shadow-sheet: 0 2px 12px rgba(15, 23, 42, 0.08);
  --jiwa-shadow-popover: 0 8px 24px rgba(15, 23, 42, 0.14);
  --jiwa-z-overlay: 10;
  --jiwa-z-chrome: 20;
  --jiwa-z-popover: 30;
  --jiwa-z-modal: 40;
}
```

---

## 2. Typography & Color Hierarchy

| Role | Token / Font | Size / Weight | Color Token | Contrast Ratio |
| :--- | :--- | :--- | :--- | :---: |
| **Score Title (Sheet)** | `--jiwa-font-sans` | `20px / 600` | `--jiwa-ink-primary` | `17.4:1` |
| **Top Bar Controls** | `--jiwa-font-sans` | `12px / 500` | `--jiwa-ink-secondary` | `10.7:1` |
| **Duration / Shortcut Keys** | `--jiwa-font-mono` | `11px / 600` | `--jiwa-ink-primary` | `17.4:1` |
| **Status Bar & Hints** | `--jiwa-font-sans` | `12px / 400` | `--jiwa-ink-muted` | `7.5:1` |
| **Engraved Notation** | Verovio Bravura/Leipzig | SVG paths | `#0f172a` on `#ffffff` | `17.4:1` |
| **Error / Overflow Text** | `--jiwa-font-sans` | `12px / 500` | `--jiwa-accent-warn` / `--jiwa-accent-error` | `>= 5.0:1` |

---

## 3. Responsive Breakpoints (Desktop-First `>= 1024×640`)

| Breakpoint | Viewport Width | Top Bar Behavior | Sheet & Overlay Behavior |
| :--- | :--- | :--- | :--- |
| **Compact Desktop** | `1024px – 1199px` | Compact pill padding (`6px 8px`), Title input `max-width: 110px`, secondary labels (`Open`/`Save`) collapse to icon + `aria-label` + tooltip. | Sheet scales fluidly (`width: calc(100% - 32px)`) while preserving SVG `viewBox` aspect ratio. |
| **Standard Laptop (Primary)** | `1200px – 1439px` | Full single-row `48px` toolbar with all labels visible and zero wrapping. | Centered `920px` paper sheet with comfortable `#f4f5f7` desk margins. |
| **Wide Desktop** | `>= 1440px` | Centered toolbar inner container (`max-width: 1280px`) so controls stay within easy eye scan. | Centered `920px` paper sheet; multi-page vertical stack with `24px` page gap. |

---

## 4. Accessibility (a11y) & Focus Management

1. **Keyboard-First Canvas & Focus-Return Contract:**
   - The score viewport container carries `tabindex="0"`, `role="application"`, and `aria-label="Score editor canvas. Press question mark for keyboard shortcuts."`
   - Any top-bar interaction (selecting Key, Time, Pickup, Tempo, Duration pill, `+ Bar`, `Undo`, `Redo`) **must** return focus to the score canvas immediately upon commit/click (`canvasEl.focus({ preventScroll: true })`) so subsequent `A–G`, `R`, or `Space` keystrokes never accidentally re-trigger a dropdown or button.
2. **Tap Targets & Focus Rings:**
   - All interactive toolbar buttons and duration pills maintain a minimum `32×32px` hit area (`40×32px` for Play/Pause); modal close and primary confirmation buttons maintain `>= 44×36px`.
   - Visible `:focus-visible` outline: `2px solid #0369a1` with `2px` offset.
3. **ARIA Live Regions:**
   - Quiet bottom status bar (`role="status"`, `aria-live="polite"`) announces mode transitions (`Note Entry`, `Navigate`, `Playing`, `Paused`), bar/beat position, and non-destructive mode hints.
   - `ErrBarOverflow` and `.jiwa.json` import errors use `aria-live="assertive"` so screen readers announce capacity rejections within `<= 100ms`.
4. **Reduced Motion (`prefers-reduced-motion: reduce`):**
   - Disables CSS transitions on the amber overflow pulse and modal fade; keeps the `60fps` `Playing` playhead functional (since it is a direct time-synchronized indicator) while disabling decorative shimmer animations.

---

## 5. Interaction Micro-Specs (Unified-`viewBox` Overlay)

All interactive overlays render inside a sibling `<svg class="jiwa-overlay">` sharing the **exact `viewBox`** of each Verovio `<svg>` page (`pointer-events: none` on the overlay; hit-testing uses `EngraverPort.events` `BBox` map or `data-event-id` lookup).

| Visual Element | Distinct Non-Color-Only Geometry | Color & Stroke | Behavioral Micro-Spec |
| :--- | :--- | :--- | :--- |
| **`NoteEntry` Beat Caret** | Vertical bar spanning `staffTop - 10` to `staffBottom + 10` with small top/bottom serifs (`6px` wide). | `#0f766e` (`2.5px` solid) | Anchors at `anchorX` of current target event (or right edge of last event before ghost `+`). |
| **`lastEnteredEventId` Halo** | `22×22` circular ring centered on the last entered notehead/rest. | `#0f766e` (`1.5px` stroke, `#ccfbf1` at `35%` fill) | Clarifies which event `Up/Down` and `=/-/0` will modify while in `NoteEntry`. |
| **Ghost `+` End Caret** | `30×32` dashed rounded rect with centered `+` glyph immediately after the final barline. | `#0f766e` (`1.5px` dashed, `#f0fdfa` fill) | Focused when cursor advances past the final beat of the last measure; typing `A–G` or `R` atomically appends a bar + inserts event in 1 undo step. |
| **`Navigate` Selection Pill** | Rounded rectangle (`rx="6"`) wrapping `event.bbox` with `6px` padding. | `#0369a1` (`2px` solid, `rgba(2,132,199,0.14)` fill) | Moves on `Left/Right`, `Cmd+Left/Right`, `Home/End`, or pointer click within `event.bbox`. |
| **`Playing` Playhead** | Solid vertical line (`2.5px`) + filled `10×10` top diamond marker. | `#0f766e` (`2.5px` solid) | Driven by `rAF` interpolating `anchorX` from `ClockSource` (`0` WASM calls). Snaps cleanly at barlines and system line wraps—never sweeps backward. |
| **`Paused` Playhead** | Dashed vertical line (`2.5px`, `stroke-dasharray: 5 4`) + hollow `10×10` top diamond. | `#b45309` (`2.5px` dashed) | Cleared immediately on any edit or navigation action (`N`, arrows, click, Undo/Redo). |
| **`ErrBarOverflow` Feedback** | Caret thickens to `3px` + dashed overflow preview box extending rightward. | `#b45309` (`#fef3c7` at `75%` fill) | Pulses for `600ms` (`<= 100ms` onset); AST, cursor, and undo stack remain unchanged. |

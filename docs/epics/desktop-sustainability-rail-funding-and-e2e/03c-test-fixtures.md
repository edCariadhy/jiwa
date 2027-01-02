# 03c. Test Plan & Independent Fixtures — `desktop-sustainability-rail-funding-and-e2e`

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures)  
> **Upstream Gate:** `02b-epic-prd.md` (`approved_by: human`, epic column `4_Arch_UX_QA`)  
> **Coverage:** `AC-1` – `AC-10` (100% pass/fail oracle coverage across Wave 1 and Wave 2 bounded domains)

---

## Black-Box Independence Attestation

This artifact was authored strictly from:
- [02b-epic-prd.md](./02b-epic-prd.md) (human-approved epic PRD)
- [04a-trd-i-c4.md](./04a-trd-i-c4.md) (stub at authoring time)
- Repository `AGENTS.md` architectural and verification rules
- `web/package.json` (verification script names)
- `scripts/goal-byok-studio-and-sustainability-oracle.sh` (frozen goal verification oracle)

No implementation file matching `internal/adapters/*` or `(^|/)src/*` (including `web/src/**`) was read or modified while authoring these fixtures. No `domains/*/05a-trd-ii.md` files were published at authoring time. All fixtures below serve as an independent black-box oracle for `SEiT` (`07-working-tool.md`).

---

## At-a-Glance Coverage Matrix

| AC | Wave / Domain | Primary Test Target | Mutant Focus |
| :--- | :--- | :--- | :--- |
| **AC-1** | Wave 1 — `oss-funding-and-rail-policy-ui` | `.github/FUNDING.yml`, `README.md`, `web/index.html` | Missing funding manifest/section, ad script injected in HTML, loud commercial clutter |
| **AC-2** | Wave 1 — `oss-funding-and-rail-policy-ui` | `web/src/editor/domain/sustainabilityRailPolicy.ts` | DOM globals, `> 500` LOC, `ports.ts != 15`, `editorSession.ts != 493`, permissive width/posture/hash gate |
| **AC-3** | Wave 1 — `oss-funding-and-rail-policy-ui` | `SustainabilityRailPolicy` runtime sponsor config | Non-HTTPS URL, embedded `user:pass@`, ad-network domain, oversized text, non-offline default |
| **AC-4** | Wave 1 — `oss-funding-and-rail-policy-ui` | `web/src/editor/adapters/desktopSustainabilityRailView.ts` | `hidden = true` leaving DOM nodes, `innerHTML` usage, missing `noopener noreferrer`, idle fetch |
| **AC-5** | Wave 1 — `oss-funding-and-rail-policy-ui` | `lazyStudioPanels.ts`, `editorShell.ts` | Eager import, `vite.config.ts` edit, `!= 7` slots, `#s=` unlock leak, leaked `resize` listener |
| **AC-6** | Wave 1 — `oss-funding-and-rail-policy-ui` | `arrangeRightInspectorView.ts`, `web/src/styles/editor.css` | Sheet overlap, `--inspector-right-width != 276px`, `.jiwa-header > 40px`, ViewModel mutation |
| **AC-7** | Wave 1 — `oss-funding-and-rail-policy-ui` | Vitest suites (policy, view, purity, ergonomics, lazy, contracts) | Uncovered `1279/1280` boundary, sticky `#s=`, XSS/URL fallback, resize teardown, regression |
| **AC-8** | Wave 2 — `dual-viewport-byok-and-rail-e2e` | `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` | Wrong route order, idle request on empty submit, key in URL, invalid outbound WAV, console/page errors |
| **AC-9** | Wave 2 — `dual-viewport-byok-and-rail-e2e` | `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` | Overlapping rail, header `> 40px`, ad script, non-zero rail nodes in any of 4 airgap modes, overflow |
| **AC-10** | All waves | Full typecheck, unit, build, ontology, goal oracle & git diff | Oracle `< 100.0%`, `threshold_ok=False`, or edits to Forbidden/Protected Paths |

---

## Canonical Shared Worked Fixtures

Reuse these deterministic synthetic values across `AC-1` through `AC-10` (zero real credentials, live ad SDKs, or external network calls):

### Personas & Viewports
- **Desktop Arranger ("Maya"):** `1440x900`, `posture = "arrange"`, loaded *Ode to Joy* via `hero-open-score-btn`, non-shared link (`isSharedRehearsalLink = false`). Expected `.jiwa-right-inspector` width `276px`, `.jiwa-header` height `<= 40px`.
- **Narrow Desktop ("Maya" resized):** `1200x900` (and boundary `1279x900` vs `1280x900`), `posture = "arrange"`, loaded score.
- **Desktop Rehearse:** `1440x900`, `posture = "rehearse"`, loaded score.
- **Choir Singer ("Tika"):** `390x844` mobile, shared `#s=` Alto rehearsal link generated via Share Sheet. Expected `scrollWidth <= innerWidth + 1`, `0` rail DOM nodes, `0` external ad requests.
- **Unlocked Desktop Shared Link:** `1440x900`, booted from `#s=` Alto link, then clicked `Edit copy` (`readOnlyHashLock` flips to `false`, session remains permanently airgapped).

### Synthetic BYOK Studio Render Inputs (Epic 1 integration, `AC-8`)
- **Mock Endpoint:** `"https://mock-studio-render.test/v1/render"`
- **Synthetic API Key:** `"test-byok-key-9f8e7d6c"`
- **Style Prompt:** `"Warm cathedral chamber choir with subtle hall reverb and legato phrasing"`
- **Minimal Valid PCM16 WAV Builder (`44` bytes):**
  ```ts
  export function makeMinimalPcm16Wav(byteLength = 44): Uint8Array {
    const size = Math.max(44, byteLength);
    const buf = new Uint8Array(size);
    const dv = new DataView(buf.buffer);
    // "RIFF" + chunk size + "WAVE"
    buf.set([0x52, 0x49, 0x46, 0x46], 0);
    dv.setUint32(4, size - 8, true);
    buf.set([0x57, 0x41, 0x56, 0x45], 8);
    // "fmt " subchunk: PCM (1), mono (1), 22050 Hz, 16-bit
    buf.set([0x66, 0x6d, 0x74, 0x20], 12);
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, 22050, true);
    dv.setUint32(28, 44100, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    // "data" subchunk
    buf.set([0x64, 0x61, 0x74, 0x61], 36);
    dv.setUint32(40, size - 44, true);
    return buf;
  }
  ```

### Synthetic Runtime Sponsor Config Fixtures (`AC-3`)
```ts
export const VALID_RUNTIME_SPONSOR_CONFIG = {
  title: "Support jiwa development",
  body: "Help keep open-source choral arranging free for choirs everywhere.",
  ctaLabel: "Sponsor on GitHub",
  ctaUrl: "https://github.com/sponsors/edCariadhy",
};

export const BOUNDARY_MAX_LENGTH_SPONSOR_CONFIG = {
  title: "A".repeat(60),
  body: "B".repeat(140),
  ctaLabel: "C".repeat(32),
  ctaUrl: "https://saweria.co/jiwa-choir",
};
```

---

## Wave 1: `oss-funding-and-rail-policy-ui` (`AC-1` – `AC-7`)

### `AC-1` — OSS Funding Hygiene & Static Script Ban

**Deterministic Input Payload & Expected Output Fixture:**
1. `.github/FUNDING.yml` exists, is non-empty, and declares:
   - `github: edCariadhy` (or YAML array containing `edCariadhy`)
   - `custom:` entry (or list) suitable for Indonesian QRIS/GoPay tip-jar platforms (e.g., Saweria / Trakteer HTTPS URL).
2. `README.md` contains a heading matching `^## Support jiwa$` with concise copy referencing both:
   - GitHub Sponsors
   - QRIS/GoPay tip-jar platforms (Saweria or Trakteer).
3. `web/index.html` has **zero** diff vs `HEAD` (untouched) and contains `0` case-insensitive matches for:
   - `googlesyndication`
   - `doubleclick`
   - `pagead2`

**Boundary / Mutant-Killing Test Cases:**
- *Mutant 1a (Missing funding manifest):* Delete `.github/FUNDING.yml` -> must fail `AC-1` and oracle check `check:funding-and-oss-airgap`.
- *Mutant 1b (Missing README section):* Rename or omit `## Support jiwa` in `README.md` -> must fail `AC-1`.
- *Mutant 1c (Static ad script injected):* Add `<script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>` (or `doubleclick`) to `web/index.html` -> must fail `AC-1` and `check:funding-and-oss-airgap`.
- *Mutant 1d (Unintended `web/index.html` edit):* Any modification to `web/index.html` -> caught by `git diff --exit-code web/index.html`.
- *Mutant 1e (Loud commercial clutter):* Ensure `## Support jiwa` has no popup/script tags or aggressive badge walls.

**SEiT Verification Oracle Command:**
```bash
test -s .github/FUNDING.yml \
  && grep -Eq 'github:[[:space:]]*(\[[^]]*edCariadhy|edCariadhy)' .github/FUNDING.yml \
  && grep -Eq '^custom:' .github/FUNDING.yml \
  && grep -Eq '^## Support jiwa$' README.md \
  && grep -Eiq 'github sponsors' README.md \
  && grep -Eiq 'qris|gopay|saweria|trakteer' README.md \
  && ! grep -Eiq 'googlesyndication|doubleclick|pagead2' web/index.html \
  && git diff --exit-code web/index.html
```

---

### `AC-2` — Pure `<= 500`-Line Eligibility Policy & Port/Session Locks

**Deterministic Input Payload & Expected Output Fixture:**
Target module: `web/src/editor/domain/sustainabilityRailPolicy.ts` exporting `SUSTAINABILITY_RAIL_MIN_WIDTH_PX = 1280` and `SustainabilityRailPolicy.evaluateEligibility(input)`.

| Case ID | `viewportWidth` | `posture` | `hasScore` | `isSharedRehearsalLink` | Expected Eligible |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `ELIG-01` | `1280` | `"arrange"` | `true` | `false` | `true` |
| `ELIG-02` | `1440` | `"arrange"` | `true` | `false` | `true` |
| `ELIG-03` | `1279` | `"arrange"` | `true` | `false` | `false` |
| `ELIG-04` | `1279.99` | `"arrange"` | `true` | `false` | `false` |
| `ELIG-05` | `1200` | `"arrange"` | `true` | `false` | `false` |
| `ELIG-06` | `390` | `"arrange"` | `true` | `false` | `false` |
| `ELIG-07` | `0` | `"arrange"` | `true` | `false` | `false` |
| `ELIG-08` | `-1440` | `"arrange"` | `true` | `false` | `false` |
| `ELIG-09` | `NaN` | `"arrange"` | `true` | `false` | `false` |
| `ELIG-10` | `Infinity` | `"arrange"` | `true` | `false` | `false` |
| `ELIG-11` | `1440` | `"rehearse"` | `true` | `false` | `false` |
| `ELIG-12` | `1440` | `"arrange"` | `false` | `false` | `false` |
| `ELIG-13` | `1440` | `"arrange"` | `true` | `true` | `false` |
| `ELIG-14` | `1440` | `"rehearse"` | `false` | `true` | `false` |

Structural locks:
- `sustainabilityRailPolicy.ts`: `<= 500` lines, zero imports from `adapters/`, zero occurrences of `window`, `document`, `HTMLElement`, or `navigator`.
- `web/src/editor/domain/ports.ts`: untouched, exact `15` `export interface` declarations.
- `web/src/editor/domain/editorSession.ts`: untouched, exact `493` lines.

**Boundary / Mutant-Killing Test Cases:**
- *Mutant 2a (Off-by-one width `>` instead of `>=`):* `ELIG-01` (`1280`) must return `true`; `ELIG-03` (`1279`) and `ELIG-04` (`1279.99`) must return `false`.
- *Mutant 2b (Missing `Number.isFinite` check):* `ELIG-09` (`NaN`) and `ELIG-10` (`Infinity`) must both return `false` (`Infinity >= 1280` would be `true` without `Number.isFinite`).
- *Mutant 2c (Missing posture / score / shared-link guard):* `ELIG-11`, `ELIG-12`, and `ELIG-13` each flip exactly one gate from `ELIG-02` to isolate single-clause deletions.
- *Mutant 2d (Line-count or interface drift):* Verify `wc -l` and `export interface` counts explicitly.

**SEiT Verification Oracle Command:**
```bash
test "$(wc -l < web/src/editor/domain/sustainabilityRailPolicy.ts)" -le 500 \
  && test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 \
  && test "$(wc -l < web/src/editor/domain/editorSession.ts)" -eq 493 \
  && git diff --exit-code web/src/editor/domain/ports.ts web/src/editor/domain/editorSession.ts \
  && npm --prefix web run test -- domainPurity sustainabilityRailPolicy
```

---

### `AC-3` — Fail-Closed Runtime Sponsor Config Validation

**Deterministic Input Payload & Expected Output Fixture:**
- Default (no runtime config / `undefined` / `null`): resolves to an offline static OSS support card requiring `0` outbound network requests.
- `VALID_RUNTIME_SPONSOR_CONFIG`: accepted and returned with normalized plain-text fields.
- `BOUNDARY_MAX_LENGTH_SPONSOR_CONFIG` (`title = 60`, `body = 140`, `ctaLabel = 32`): accepted cleanly.

**Invalid Config Rejection Matrix (every row MUST fall back silently to the offline static support card without throwing):**

| Case ID | Mutated Field / Payload | Reason Rejected |
| :--- | :--- | :--- |
| `CFG-01` | `ctaUrl: "http://example.com/sponsor"` | Non-HTTPS (`http:`) |
| `CFG-02` | `ctaUrl: "javascript:alert(1)"` | Dangerous scheme (`javascript:`) |
| `CFG-03` | `ctaUrl: "data:text/html,<script>alert(1)</script>"` | Dangerous scheme (`data:`) |
| `CFG-04` | `ctaUrl: "blob:https://jiwa.local/abc"` | Dangerous scheme (`blob:`) |
| `CFG-05` | `ctaUrl: "vbscript:msgbox(1)"` | Dangerous scheme (`vbscript:`) |
| `CFG-06` | `ctaUrl: "https://user:pass@github.com/sponsors/edCariadhy"` | Embedded URL credentials |
| `CFG-07` | `ctaUrl: "not-a-valid-url"` | Malformed URL |
| `CFG-08` | `ctaUrl: "https://pagead2.googlesyndication.com/pagead/js"` | Forbidden ad domain (`googlesyndication`) |
| `CFG-09` | `ctaUrl: "https://stats.g.doubleclick.net/r"` | Forbidden ad domain (`doubleclick`) |
| `CFG-10` | `ctaUrl: "https://pagead2.example.test/ad"` | Forbidden ad token (`pagead2`) |
| `CFG-11` | `ctaUrl: "https://www.googleadservices.com/pagead"` | Forbidden ad domain (`googleadservices`) |
| `CFG-12` | `ctaUrl: "https://adservice.google.com/adsid"` | Forbidden ad domain (`adservice`) |
| `CFG-13` | `title: "A".repeat(61)` | Title exceeds `60` chars |
| `CFG-14` | `body: "B".repeat(141)` | Body exceeds `140` chars |
| `CFG-15` | `ctaLabel: "C".repeat(33)` | CTA label exceeds `32` chars |
| `CFG-16` | `title: ""` / `body: "   "` / `ctaLabel: ""` | Empty/whitespace-only copy |
| `CFG-17` | `title: "<img src=x onerror=alert(1)>"` | Plain-text only (never interpreted as HTML; safe text or fallback) |

**Boundary / Mutant-Killing Test Cases:**
- *Mutant 3a (Length off-by-one `<` instead of `<=`):* `BOUNDARY_MAX_LENGTH_SPONSOR_CONFIG` (`60 / 140 / 32`) must be accepted; `CFG-13/14/15` (`61 / 141 / 33`) must fall back.
- *Mutant 3b (Throwing instead of fail-closed fallback):* Every `CFG-01..CFG-16` case must return the static fallback card without throwing an exception.
- *Mutant 3c (Case-sensitive scheme/domain check):* Uppercase variants like `"JAVASCRIPT:alert(1)"` or `"https://PAGEAD2.googlesyndication.com/x"` must also fall back.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- sustainabilityRailPolicy
```

---

### `AC-4` — Physical `0`-Node DOM Airgap & Zero-`innerHTML` Hygiene

**Deterministic Input Payload & Expected Output Fixture:**
Target module: `web/src/editor/adapters/desktopSustainabilityRailView.ts`.
- When `evaluateEligibility(...)` is `true`:
  - Inserts `<aside data-testid="desktop-sustainability-rail">` before the comment anchor inside `.jiwa-right-inspector`.
  - `document.querySelectorAll('[data-testid="desktop-sustainability-rail"]').length === 1`.
  - External `<a href="...">` elements set `target="_blank"` and `rel` containing both `"noopener"` and `"noreferrer"`.
  - Zero `<script>`, `<iframe>`, or tracking `<img>` beacon elements are created.
  - Emits `0` `fetch` / `XMLHttpRequest` calls for the default offline static card.
- When `evaluateEligibility(...)` is `false` (mobile `390x844`, narrow `< 1280px`, Rehearse posture, Studio Home `hasScore = false`, or `#s=` shared link) or after `dispose()`:
  - Calls `.remove()` physically on the `<aside>` element.
  - `document.querySelectorAll('[data-testid="desktop-sustainability-rail"]').length === 0` (not merely `hidden = true` or `display: none`).

**Boundary / Mutant-Killing Test Cases:**
- *Mutant 4a (`hidden = true` instead of `remove()`):* Assert `querySelectorAll('[data-testid="desktop-sustainability-rail"]').length === 0` across every ineligible transition and after `dispose()`.
- *Mutant 4b (`innerHTML` / `outerHTML` / `insertAdjacentHTML`):* Static grep check confirms zero occurrences in `desktopSustainabilityRailView.ts`, plus runtime XSS fixture (`title: "<img src=x onerror=alert(1)>"`) renders literal text with `querySelectorAll('img').length === 0`.
- *Mutant 4c (Missing `noopener noreferrer`):* Query every `<a>` inside the rail and assert `target === "_blank"` and `rel` tokens include `"noopener"` and `"noreferrer"`.
- *Mutant 4d (Double mount on repeated renders):* Calling render twice while eligible keeps `length === 1` (never duplicates nodes).

**SEiT Verification Oracle Command:**
```bash
! grep -En 'innerHTML|outerHTML|insertAdjacentHTML|document\.write' web/src/editor/adapters/desktopSustainabilityRailView.ts \
  && npm --prefix web run test -- desktopSustainabilityRailView
```

---

### `AC-5` — Lazy Loading, Sticky `#s=` Airgap & Live `window` Resize Teardown

**Deterministic Input Payload & Expected Output Fixture:**
1. `web/src/editor/adapters/lazyStudioPanels.ts`:
   - Dynamically imports `desktopSustainabilityRailView.ts` inside `loadArrangeBundle()` (via `import(...)`, zero static top-level import).
   - Preserves exact `7` loader slots checked by `lazyStudioPanels.test.ts`.
   - Calls `sustainabilityRail?.dispose()` inside `LazyStudioPanels.dispose()`.
2. `web/vite.config.ts`: untouched (`git diff --exit-code web/vite.config.ts`).
3. `web/src/editor/adapters/editorShell.ts`:
   - Captures `openedFromSharedLink = hash.startsWith("#s=")` on `mount()`.
   - Evaluates shared-link airgap as `openedFromSharedLink || currentHash.startsWith("#s=") || readOnlyHashLock`.
   - Attaches a `window` `resize` listener on `mount()` that re-renders `lazyPanels` when not disposed, and registers listener removal in `unsubs`.

**Boundary / Mutant-Killing Test Cases:**
- *Mutant 5a (Sticky `#s=` unlocked via `Edit copy`):* Boot with `location.hash = "#s=alto-fixture"`, then flip `readOnlyHashLock` to `false` and clear hash -> `isSharedRehearsalLink` must remain `true`, keeping `0` rail DOM nodes.
- *Mutant 5b (Missing resize listener cleanup):* Spy on `window.removeEventListener("resize", ...)`; call `dispose()`, then dispatch `window.dispatchEvent(new Event("resize"))` -> must invoke `removeEventListener` and perform `0` post-dispose renders or mounts.
- *Mutant 5c (Resize across threshold):* Start at `1440` (`1` node) -> resize to `1279` (`0` nodes) -> resize to `1280` (`1` node) -> resize to `1200` (`0` nodes).
- *Mutant 5d (Eager bundle import):* Verify `desktopSustainabilityRailView` is imported lazily with `import(...)` and `web/vite.config.ts` is unchanged.

**SEiT Verification Oracle Command:**
```bash
git diff --exit-code web/vite.config.ts \
  && grep -Eq 'import\([^)]*desktopSustainabilityRailView' web/src/editor/adapters/lazyStudioPanels.ts \
  && npm --prefix web run test -- lazyStudioPanels desktopSustainabilityRailView
```

---

### `AC-6` — Non-Overlapping Inspector Footer Layout & Zero Regressions

**Deterministic Input Payload & Expected Output Fixture:**
1. `web/src/styles/editor.css`:
   - Defines `.jiwa-sustainability-rail` with `flex: 0 0 auto` positioned below `.jiwa-inspector-body` inside `.jiwa-right-inspector`.
   - Preserves `--inspector-right-width: 276px`.
2. `web/src/editor/adapters/arrangeRightInspectorView.ts`:
   - Accepts optional `sustainabilityRail` dependency (backward-compatible for callers omitting it).
   - Places a neutral comment anchor at the bottom of `.jiwa-right-inspector`.
   - Never mutates `ArrangeRightInspectorViewModel`, never alters `TimbrePanelView` docking, and never reparents the rail into `floatingHost`.

**Boundary / Mutant-Killing Test Cases:**
- *Mutant 6a (Breaking existing callers):* `arrangeErgonomicsViews.test.ts` constructs `ArrangeRightInspectorView` without passing `sustainabilityRail` -> must still pass cleanly.
- *Mutant 6b (Width or layout regression):* `--inspector-right-width` changed from `276px`, or `.jiwa-sustainability-rail` missing `flex: 0 0 auto`.
- *Mutant 6c (Rail reparented to `floatingHost`):* Assert rail stays strictly inside `.jiwa-right-inspector`.

**SEiT Verification Oracle Command:**
```bash
grep -Eq '\.jiwa-sustainability-rail' web/src/styles/editor.css \
  && grep -Eq -- '--inspector-right-width:[[:space:]]*276px' web/src/styles/editor.css \
  && npm --prefix web run test -- arrangeErgonomicsViews
```

---

### `AC-7` — Vitest Policy, Adapter & Regression Suite

**Deterministic Input Payload & Expected Output Fixture:**
All six test suites must exist and pass with zero failures or skipped assertions:
- `sustainabilityRailPolicy.test.ts` (new)
- `desktopSustainabilityRailView.test.ts` (new)
- `domainPurity.test.ts` (existing)
- `arrangeErgonomicsViews.test.ts` (existing)
- `lazyStudioPanels.test.ts` (existing)
- `agentContracts.test.ts` (existing)

**Boundary / Mutant-Killing Test Cases:**
- Confirm new tests explicitly cover: `1279` vs `1280` width boundary, posture toggles, sticky `#s=` links, fail-closed XSS/URL/length rejection, live resize mount/detach, and `dispose()` listener cleanup.
- Confirm full `npm --prefix web run test` suite passes with zero regressions.

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run test -- sustainabilityRailPolicy desktopSustainabilityRailView domainPurity arrangeErgonomicsViews lazyStudioPanels agentContracts \
  && npm --prefix web run test
```

---

## Wave 2: `dual-viewport-byok-and-rail-e2e` (`AC-8` – `AC-9`)

### `AC-8` — Playwright BYOK Studio Render & A/B Audition (`1440x900`)

**Deterministic Input Payload & Expected Output Fixture:**
Target spec: `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`.
1. Register `console` and `pageerror` collectors failing on any error.
2. **LIFO route ordering invariant:**
   - First call `bootSatbEditorOffline(page, "?audio=synth")` (registers catch-all offline guard).
   - **Afterward** register `await page.route("https://mock-studio-render.test/**", ...)`.
3. Boot via real user entry point: click `[data-testid="hero-open-score-btn"]` and wait for `.jiwa-page svg g.note` count `> 0`.
4. Open `[data-testid="inspector-tab-studio-render"]`.
5. **Fail-closed empty submit check:** Click `[data-testid="studio-render-btn"]` with empty inputs -> assert inline error visible and `mockHitCount === 0`.
6. **Valid BYOK submit & wire-level assertions:** Fill endpoint `"https://mock-studio-render.test/v1/render"`, synthetic key `"test-byok-key-9f8e7d6c"`, and prompt `"Warm cathedral chamber choir with subtle hall reverb and legato phrasing"`. Submit `[data-testid="studio-render-btn"]`.
   - Inside mock handler, assert:
     - `Authorization` header is present and non-empty.
     - Request URL does **not** contain `"test-byok-key-9f8e7d6c"`.
     - Outbound base64 WAV payload decodes to `Uint8Array` with `length >= 44`, ASCII `"RIFF"` at bytes `0..3`, and ASCII `"WAVE"` at bytes `8..11`.
   - Fulfill `200 OK`, `contentType: "audio/wav"`, body = `Buffer.from(makeMinimalPcm16Wav(44))`.
7. Assert status text includes `"Studio Audio Ready"`.
8. Toggle `[data-testid="studio-render-track-studio"]` -> assert `aria-pressed="true"` (and score track `"false"`).
9. Toggle `[data-testid="studio-render-track-score"]` -> assert `aria-pressed="true"` (and studio track `"false"`).
10. Trigger playback cleanly and assert `0` console errors and `0` page errors.

**Boundary / Mutant-Killing Test Cases:**
- *Mutant 8a (Route registered before `bootSatbEditorOffline`):* Catch-all offline guard intercepts first and fails the test — proves LIFO ordering matters.
- *Mutant 8b (Empty input fires outbound request):* `mockHitCount === 0` assertion catches bypassed client validation.
- *Mutant 8c (API key leaked in query string):* `!url.includes(SYNTHETIC_KEY)` catches URL key leaks.
- *Mutant 8d (Malformed outbound WAV):* Byte-level `RIFF` / `WAVE` / `>= 44` check catches truncated or non-WAV exports.
- *Mutant 8e (Broken A/B mutual exclusion):* Asserting both `aria-pressed` states catches dual-active or stuck toggles.

**SEiT Verification Oracle Command:**
```bash
npx --prefix web playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list
```

---

### `AC-9` — Playwright Desktop Rail Geometry & 4-Way `0`-Node Airgap

**Deterministic Input Payload & Expected Output Fixture:**
In `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`:
1. **Desktop Arrange (`1440x900`, non-shared score):**
   - `page.locator('[data-testid="desktop-sustainability-rail"]')` has count `1` and is visible.
   - Bounding-box disjointness against `.jiwa-sheet`:
     `rail.right <= sheet.left + 1 || rail.left >= sheet.right - 1 || rail.bottom <= sheet.top + 1 || rail.top >= sheet.bottom - 1`.
   - `.jiwa-header` bounding-box height `<= 40`.
   - Document contains `0` `<script>` tags whose `src` matches `googlesyndication|doubleclick|pagead2`.
2. **Airgap Mode 1 — Desktop Rehearse (`1440x900`):**
   - Switch to Rehearse posture -> rail DOM count is exact `0`.
   - Switch back to Arrange -> rail DOM count returns to `1`.
3. **Airgap Mode 2 — Live Resize (`1200x900` -> `1440x900`):**
   - `await page.setViewportSize({ width: 1200, height: 900 })` -> rail DOM count is exact `0`.
   - `await page.setViewportSize({ width: 1440, height: 900 })` -> rail DOM count returns to `1`.
4. **Airgap Mode 3 — Shared `#s=` Rehearsal Link (locked & unlocked via `Edit copy`):**
   - Generate an Alto `#s=` rehearsal link from the Share Sheet.
   - Open that `#s=` URL at `1440x900` -> rail DOM count is exact `0`.
   - Click `Edit copy` -> rail DOM count remains exact `0` (sticky airgap).
5. **Airgap Mode 4 — Mobile (`390x844`):**
   - Open the `#s=` link (and/or score) at `390x844`.
   - Rail DOM count is exact `0`.
   - Horizontal overflow check: `document.documentElement.scrollWidth <= window.innerWidth + 1`.
   - `0` console errors, `0` page errors, `0` external ad requests.

**Boundary / Mutant-Killing Test Cases:**
- *Mutant 9a (Using `toBeHidden()` instead of `toHaveCount(0)`):* Always assert `await expect(rail).toHaveCount(0)` so hidden DOM nodes fail immediately.
- *Mutant 9b (Forgetting `Edit copy` re-check):* Explicitly click `Edit copy` and re-assert `toHaveCount(0)` to kill non-sticky shared-link implementations.
- *Mutant 9c (Mocked mobile only without live resize):* Explicitly resize `1440x900 -> 1200x900 -> 1440x900` on the same page to kill mount-only width checks.

**SEiT Verification Oracle Command:**
```bash
npx --prefix web playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list
```

---

## Full-Epic Gate (`AC-10`)

### `AC-10` — `6/6` (`100.0%`) Goal Oracle & Charter Path Guardrails

**Deterministic Expected Output Fixture:**
- `npm --prefix web run typecheck` exits `0`.
- `npm --prefix web run test` exits `0`.
- `npm --prefix web run build` exits `0`.
- `bizwf ontology check` exits `0`.
- `./scripts/goal-byok-studio-and-sustainability-oracle.sh` exits `0` and prints:
  ```text
  BIZWF_ORACLE_METRIC=100.0
  BYOK_STUDIO_SUSTAINABILITY_SUMMARY: checks=6/6 threshold_ok=True
  ```
- **Charter Protected / Forbidden Paths (must have empty diff):**
  - `pkg/core/**`
  - `web/vite.config.ts`
  - `web/index.html`
  - `web/src/editor/domain/ports.ts`
  - `web/src/editor/domain/editorSession.ts`
  - `docs/ontology.cue`
  - `.github/workflows/**`
  - `scripts/goal-byok-studio-and-sustainability-oracle.sh`
  - `scripts/goal-verify.sh`
  - `testdata/corpus/**`
  - `.bizwf/goals/**`

**SEiT Verification Oracle Command:**
```bash
npm --prefix web run typecheck \
  && npm --prefix web run test \
  && npm --prefix web run build \
  && bizwf ontology check \
  && ./scripts/goal-byok-studio-and-sustainability-oracle.sh \
  && git diff --exit-code -- \
       pkg/core web/vite.config.ts web/index.html \
       web/src/editor/domain/ports.ts web/src/editor/domain/editorSession.ts \
       docs/ontology.cue .github/workflows \
       scripts/goal-byok-studio-and-sustainability-oracle.sh \
       scripts/goal-verify.sh testdata/corpus .bizwf/goals
```

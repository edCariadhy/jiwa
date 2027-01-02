# 03c. Test Plan & Independent Fixtures — `byok-studio-audio-render-port-and-ui`

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 1 of 2)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures)  
> **Upstream Gate:** `02b-epic-prd.md` (human-approved, epic column `4_Arch_UX_QA`)  
> **Coverage:** `AC-1` – `AC-12` (100% pass/fail oracle coverage across Wave 1 and Wave 2 bounded domains)

---

## Black-Box Independence Attestation

This artifact was authored strictly from:
- [02b-epic-prd.md](./02b-epic-prd.md) (human-approved epic PRD)
- [01-destination-document.md](./01-destination-document.md) (intake header & Charter Path Guardrails)
- Repository `AGENTS.md` architectural and verification rules
- `scripts/goal-byok-studio-and-sustainability-oracle.sh` (frozen verification oracle script)

No implementation file matching `internal/adapters/*` or `(^|/)src/*` (including `web/src/**`) was read or modified while authoring these fixtures. `04a-trd-i-c4.md` was still a stub at authoring time and no `domains/*/05a-trd-ii.md` files were published. All fixtures below serve as an independent black-box oracle for `SEiT` (`07-working-tool.md`).

---

## At-a-Glance Coverage Matrix

| AC | Wave / Domain | Primary Test Target | Mutant Focus |
| :--- | :--- | :--- | :--- |
| **AC-1** | Wave 1 — `studio-render-contracts-and-policy` | `web/src/contracts/{studioRender,index}.ts` | External imports, wrong bounds constant, missing re-export, secret/cloud URL token |
| **AC-2** | Wave 1 — `studio-render-contracts-and-policy` | `web/src/editor/domain/ports.ts` | `export interface StudioRenderPort` breaking `15`-interface ISP gate, extra methods |
| **AC-3** | Wave 1 — `studio-render-contracts-and-policy` | `web/src/editor/domain/studioRenderPolicy.ts` | DOM globals, `editorSession.ts != 493` LOC, `>500` LOC, permissive URL/key/WAV check |
| **AC-4** | Wave 2 — `studio-render-adapter-and-lazy-ui` | `web/src/editor/adapters/byokStudioRenderAdapter.ts` | Idle fetch, wrong auth header scheme, `credentials !== "omit"`, spread-arg base64 overflow |
| **AC-5** | Wave 2 — `studio-render-adapter-and-lazy-ui` | `ByokStudioRenderAdapter` (red-team security) | Cross-origin poll leak, `>12` polls, `Authorization` on CDN fetch, HTML/SVG or `>32 MiB` body |
| **AC-6** | Wave 2 — `studio-render-adapter-and-lazy-ui` | Secret scrubbing across adapter & panel errors | Unredacted raw key, URL-encoded key, or echoed `Authorization:` header in error text |
| **AC-7** | Wave 2 — `studio-render-adapter-and-lazy-ui` | `EditorShell` + `LazyStudioPanels` WAV bridge | Coupling to `shareSheetSlot`, browser download side effect, lock held across HTTP fetch |
| **AC-8** | Wave 2 — `studio-render-adapter-and-lazy-ui` | `lazyStudioPanels.ts`, `studioRenderPanelView.ts`, `arrangeRightInspectorView.ts` | `vite.config.ts` edit, `!= 7` slots, missing `data-testid`, Rehearse/mobile DOM leakage |
| **AC-9** | Wave 2 — `studio-render-adapter-and-lazy-ui` | Vault hygiene, XSS & keyboard isolation | Non-memory default, stale storage after `Clear Key`, `innerHTML` usage, shortcut bleed |
| **AC-10** | Wave 2 — `studio-render-adapter-and-lazy-ui` | A/B audition, staleness, download & teardown | Simultaneous playback, missing `studio-render-stale-badge`, unrevoked `ObjectURL` |
| **AC-11** | All waves | `studioRenderPolicy.test.ts`, `byokStudioRender.test.ts`, existing suites | Uncovered security/state branch or regression in `arrangeErgonomicsViews` / `lazyStudioPanels` |
| **AC-12** | All waves | Typecheck, Vitest, Vite build, ontology & goal oracle | Oracle `< 50.0%`, build/typecheck error, or edit outside Charter Allowed Paths |

---

## Canonical Shared Worked Fixture: *Ode to Joy* Desktop Arrange ("Maya")

Reuse these deterministic synthetic values across `AC-1` through `AC-10` (zero real credentials or live cloud URLs):

- **Viewport / Posture:** Desktop Arrange `1440x900` (`.jiwa-right-inspector` width `276px`, `.jiwa-header <= 40px`).
- **Synthetic Credentials & Endpoints:**
  - Test API Key: `"test-byok-key-9f8e7d6c"` (URL-encoded variant for scrub testing: `encodeURIComponent("test-byok-key-9f8e7d6c+ab/cd=")` -> `"test-byok-key-9f8e7d6c%2Bab%2Fcd%3D"`).
  - Replicate Endpoint: `"https://render.example.test/v1/predictions"`
  - Fal.ai Endpoint: `"https://fal.example.test/v1/audio-render"`
  - Custom Remote Endpoint: `"https://custom.example.test/v1/render"`
  - Custom Loopback Endpoint: `"http://127.0.0.1:8787/render"` (also `"http://localhost:8787/render"` and `"http://[::1]:8787/render"`)
- **Style Prompt:** `"Warm cathedral chamber choir with subtle hall reverb and legato phrasing"`
- **Synthetic Minimal Valid WAV (`44` bytes):**
  ```ts
  function makeValidWav(byteLength = 44): Uint8Array {
    const buf = new Uint8Array(Math.max(44, byteLength));
    // RIFF header ("RIFF" .... "WAVE")
    buf.set([0x52, 0x49, 0x46, 0x46], 0);
    const dv = new DataView(buf.buffer);
    dv.setUint32(4, buf.byteLength - 8, true);
    buf.set([0x57, 0x41, 0x56, 0x45], 8);
    // "fmt " subchunk (PCM16, mono, 22050 Hz)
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
    dv.setUint32(40, buf.byteLength - 44, true);
    return buf;
  }
  ```
- **Synthetic Valid Rendered Audio Headers (magic-byte verified):**
  - WAV: starts with `[0x52, 0x49, 0x46, 0x46, ..., 0x57, 0x41, 0x56, 0x45]` (`RIFF....WAVE`)
  - MP3 (`ID3`): starts with `[0x49, 0x44, 0x33]`
  - OGG (`OggS`): starts with `[0x4f, 0x67, 0x67, 0x53]`
  - FLAC (`fLaC`): starts with `[0x66, 0x4c, 0x61, 0x43]`

---

## Wave 1: `studio-render-contracts-and-policy` (`AC-1` – `AC-3`)

### `AC-1` — Typed Contracts, Zero Imports & Zero Secret Tokens

**Deterministic Input Fixture (constants & DTO shape):**
```ts
import {
  STUDIO_RENDER_MIN_WAV_BYTES,
  STUDIO_RENDER_MAX_WAV_BYTES,
  STUDIO_RENDER_MAX_DURATION_SEC,
  STUDIO_RENDER_MAX_PROMPT_CHARS,
  STUDIO_RENDER_MAX_OUTPUT_BYTES,
  type StudioRenderProvider,
  type StudioRenderStorageMode,
  type StudioRenderAuditionTrack,
  type StudioRenderErrorStage,
  type StudioRenderConfig,
  type StudioRenderRequest,
  type StudioRenderResult,
  type StudioRenderError,
} from "../contracts";

// Exact expected bound constants:
const expectedBounds = {
  minWavBytes: 44,
  maxWavBytes: 16 * 1024 * 1024,      // 16 MiB (16777216)
  maxDurationSec: 180,
  maxPromptChars: 1000,
  maxOutputBytes: 32 * 1024 * 1024,   // 32 MiB (33554432)
};

// Exhaustive union coverage:
const providers: readonly StudioRenderProvider[] = ["replicate", "fal", "custom"];
const storageModes: readonly StudioRenderStorageMode[] = ["memory", "session", "local"];
const auditionTracks: readonly StudioRenderAuditionTrack[] = ["score-samples", "studio-render"];
const errorStages: readonly StudioRenderErrorStage[] = [
  "validation", "export", "network", "http", "response", "cancelled",
];
```

**Expected Output:**
- `STUDIO_RENDER_MIN_WAV_BYTES === 44`
- `STUDIO_RENDER_MAX_WAV_BYTES === 16_777_216`
- `STUDIO_RENDER_MAX_DURATION_SEC === 180`
- `STUDIO_RENDER_MAX_PROMPT_CHARS === 1000`
- `STUDIO_RENDER_MAX_OUTPUT_BYTES === 33_554_432`
- All DTOs (`StudioRenderConfig`, `StudioRenderRequest`, `StudioRenderResult`, `StudioRenderError`) and constants are re-exported from `web/src/contracts/index.ts`.

**Boundary & Mutant-Killing Cases:**
1. **Zero external imports:** `web/src/contracts/studioRender.ts` matches `0` `import ... from` statements (even relative imports).
2. **Zero forbidden secret/cloud tokens:** Scan `web/src/contracts/studioRender.ts` and `web/src/contracts/index.ts` (code and comments) for common API key prefixes and hardcoded cloud URL prefixes — expected `0` matches.
3. **Missing re-export mutant:** Importing every exported type and constant from `web/src/contracts/index.ts` must typecheck cleanly without falling back to `studioRender.ts`.

**SEiT Verification Oracle:**
```bash
npm --prefix web run typecheck && npm --prefix web run test -- agentContracts
```

---

### `AC-2` — Locked `15`-Interface `ports.ts` ISP Gate

**Deterministic Input Fixture:**
- Inspect `web/src/editor/domain/ports.ts` exports via AST/regex and typecheck:
  - `StudioRenderPort` is declared as `export type StudioRenderPort = { renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>; };`
  - Count of `export interface ` declarations in `ports.ts`.

**Expected Output:**
- Exact `export interface` count in `web/src/editor/domain/ports.ts` is **`15`**.
- `StudioRenderPort` is an `export type` alias with **exact `1` method** (`renderAudio`).
- Zero hardcoded cloud URLs or secret prefixes in code or comments.

**Boundary & Mutant-Killing Cases:**
1. **Interface-count mutant:** Changing `export type StudioRenderPort` to `export interface StudioRenderPort` must fail `agentContracts.test.ts`, `valueObjects.test.ts`, and `soundbankManifest.test.ts` (`16 !== 15`).
2. **ISP bloat mutant:** Adding a second method (e.g., `cancel()` or `listModels()`) to `StudioRenderPort` violates the single-method segregated port contract.
3. **Secret/URL comment mutant:** Adding any cloud URL example or key prefix inside a JSDoc comment in `ports.ts` must fail `agentContracts.test.ts`.

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- agentContracts valueObjects soundbankManifest && python3 -c "import re; s=open('web/src/editor/domain/ports.ts').read(); n=len(re.findall(r'^export interface ', s, re.M)); assert n==15, f'expected 15 interfaces, got {n}'; assert re.search(r'^export type StudioRenderPort\b', s, re.M), 'StudioRenderPort must be export type'; print('ISP_OK', n)"
```

---

### `AC-3` — Pure `<= 500`-Line Domain Policy & Untouched `editorSession.ts`

**Deterministic Input Fixtures & Expected Outcomes:**

| Case ID | Input | Expected Policy Decision |
| :--- | :--- | :--- |
| `VAL-OK-1` | `provider: "replicate"`, `endpoint: "https://render.example.test/v1/predictions"`, `apiKey: "test-byok-key-9f8e7d6c"`, `prompt: "Warm cathedral chamber choir"`, `wavBytes: makeValidWav(44)`, `durationSec: 12` | Valid (`ok: true`) |
| `VAL-OK-2` | `provider: "custom"`, `endpoint: "http://127.0.0.1:8787/render"`, `apiKey: ""`, `prompt: "Studio mix"`, `wavBytes: makeValidWav(1024)`, `durationSec: 180` | Valid (`ok: true`, loopback `http:` allows empty key) |
| `VAL-OK-3` | `provider: "custom"`, `endpoint: "http://localhost:8787/render"` and `"http://[::1]:8787/render"` | Valid (`ok: true`) |
| `VAL-ERR-PROMPT-EMPTY` | `prompt: "   \n\t  "` | Rejected (`stage: "validation"`) |
| `VAL-ERR-PROMPT-LEN` | `prompt: "a".repeat(1001)` | Rejected (`stage: "validation"`) |
| `VAL-ERR-PROMPT-MAX` | `prompt: "a".repeat(1000)` | Valid (`ok: true`) |
| `VAL-ERR-URL-HTTP` | `endpoint: "http://render.example.test/v1/render"` (non-loopback HTTP) | Rejected (`stage: "validation"`) |
| `VAL-ERR-URL-SCHEME` | `endpoint: "javascript:alert(1)"` / `"file:///etc/passwd"` / `"data:text/plain,hi"` | Rejected (`stage: "validation"`) |
| `VAL-ERR-URL-CREDS` | `endpoint: "https://user:pass@render.example.test/v1/render"` | Rejected (`stage: "validation"`) |
| `VAL-ERR-URL-BAD` | `endpoint: "not a url"` / `""` | Rejected (`stage: "validation"`) |
| `VAL-ERR-KEY-REMOTE` | `provider: "replicate"` or `"fal"` or remote `"custom"` with `apiKey: "   "` | Rejected (`stage: "validation"`) |
| `VAL-ERR-WAV-SMALL` | `wavBytes: new Uint8Array(43)` (and `new Uint8Array(0)`) | Rejected (`stage: "validation"`) |
| `VAL-ERR-WAV-LARGE` | `wavBytes: new Uint8Array(16 * 1024 * 1024 + 1)` | Rejected (`stage: "validation"`) |
| `VAL-ERR-DUR-ZERO` | `durationSec: 0` or `-1` or `NaN` or `Infinity` | Rejected (`stage: "validation"`) |
| `VAL-ERR-DUR-LARGE` | `durationSec: 180.01` | Rejected (`stage: "validation"`) |

**State Machine & Staleness Fixtures:**
1. **Render phase transitions:** `idle` -> `exporting-wav` -> `rendering` -> `ready` (with monotonic request token incremented per start).
2. **Stale token guard:** Completing token `1` after token `2` has started must be ignored (no regression from `rendering` to stale `ready`).
3. **Cancel & error transitions:** `exporting-wav` or `rendering` -> `cancelled` or `error`; retrying starts fresh token and transitions cleanly back to `exporting-wav`.
4. **A/B audition transitions:**
   - Default track is `"score-samples"`.
   - Switching to `"studio-render"` before a render is `"ready"` fails closed / remains `"score-samples"`.
   - Switching between `"score-samples"` and `"studio-render"` once `"ready"` is mutually exclusive (never both active).
5. **Score revision staleness:**
   - Recording a ready render at revision fingerprint `rev-A` (`snap.history.revision = 3`, score ref `S1`): querying staleness with `(3, S1)` -> `isStale: false`.
   - Editing score (`(4, S1)` or `(3, S2)`) -> `isStale: true` while preserving `"ready"` state so prior audio stays auditionable and downloadable.
6. **Secret scrubbing helper:**
   - Raw key, URL-encoded key, and `Authorization: Token ...` / `Key ...` / `Bearer ...` substrings are replaced with a redacted placeholder in all outputs.

**Boundary & Mutant-Killing Cases:**
1. **Line-count ratchet:** `web/src/editor/domain/studioRenderPolicy.ts` is `<= 500` lines; `web/src/editor/domain/editorSession.ts` is untouched at **exact `493` lines**.
2. **Zero-DOM purity:** `studioRenderPolicy.ts` has zero references to `window`, `document`, `fetch`, `localStorage`, `sessionStorage`, `HTMLAudioElement`, `URL.createObjectURL`, or `AbortController` (passes `domainPurity.test.ts`).
3. **Boundary off-by-one mutants:** `43 B` fails / `44 B` passes; `16 MiB` passes / `16 MiB + 1` fails; `180s` passes / `180.01s` fails; `1000` chars passes / `1001` chars fails.

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- domainPurity studioRenderPolicy && python3 -c "p=open('web/src/editor/domain/studioRenderPolicy.ts').read().splitlines(); e=open('web/src/editor/domain/editorSession.ts').read().splitlines(); assert len(p)<=500, f'policy {len(p)} > 500'; assert len(e)==493, f'editorSession {len(e)} != 493'; print('LOC_OK', len(p), len(e))"
```

---

## Wave 2: `studio-render-adapter-and-lazy-ui` (`AC-4` – `AC-11`)

### `AC-4` — Zero Idle Network & Header-Only BYOK Framing

**Deterministic Input Fixtures (mocked `fetch`):**
1. **Construction / idle check:** Instantiate `new ByokStudioRenderAdapter(mockFetch)` and wait one microtask tick -> assert `mockFetch.mock.calls.length === 0`.
2. **Pre-flight validation before `fetch`:** Call `renderAudio(...)` with invalid prompt (`""`) or non-loopback `http://` URL -> returns `{ stage: "validation" }` error with `mockFetch.mock.calls.length === 0`.
3. **Provider wire framing matrix:**

| Provider | Expected `Authorization` Header | Extra Header / Body Expectations |
| :--- | :--- | :--- |
| `replicate` | `Token test-byok-key-9f8e7d6c` | `Prefer: wait=60`; JSON body contains prompt & `data:audio/wav;base64,...` data URI |
| `fal` | `Key test-byok-key-9f8e7d6c` | JSON body contains prompt & WAV data URI |
| `custom` | `Bearer test-byok-key-9f8e7d6c` | JSON body contains prompt, WAV data URI, sample rate, and duration |

4. **Strict fetch options (every primary call):**
   - `credentials === "omit"`
   - `referrerPolicy === "no-referrer"`
   - `signal` is forwarded from the request `AbortSignal`
   - API key never appears in the request URL query string or JSON body.
5. **Large WAV chunked base64 test:** Pass a valid `128 KiB` (`131_072` bytes) WAV buffer (exceeds `64 KiB` spread-argument call stack limit) -> encodes cleanly to base64 with no `RangeError: Maximum call stack size exceeded`.

**Boundary & Mutant-Killing Cases:**
1. **Pre-aborted signal:** Calling `renderAudio` with an already-aborted `AbortSignal` returns `stage: "cancelled"` without issuing a network request (or immediately rejects as cancelled).
2. **Header leak mutant:** Asserting `url.search === ""` and `!JSON.stringify(init.body).includes(apiKey)` kills any mutant putting keys in query params or bodies.

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- byokStudioRender
```

---

### `AC-5` — Red-Team URL, Polling, DoS & MIME Defenses

**Deterministic Red-Team Fixtures (mocked `fetch`):**

| Case ID | Mocked Upstream Response | Expected Result |
| :--- | :--- | :--- |
| `SEC-POLL-OK` | Replicate returns `{ status: "processing", urls: { get: "https://render.example.test/v1/predictions/p1" } }`, then poll #2 returns `{ status: "succeeded", output: "https://cdn.example.test/out.wav" }` | Poll #1 sends `Authorization` (same origin); CDN download sends **NO** `Authorization` header; returns valid WAV `Blob` |
| `SEC-POLL-XORIGIN` | Replicate returns `{ status: "processing", urls: { get: "https://evil.example.test/v1/predictions/p1" } }` | Fails closed immediately; `mockFetch` is NOT called for `evil.example.test` |
| `SEC-POLL-CAP` | Replicate returns `{ status: "processing", urls: { get: "https://render.example.test/v1/predictions/p1" } }` on every call | Stops at `<= 12` polls and fails closed (`ErrAsyncStillPending` / response error) |
| `SEC-CDN-NOAUTH` | Fal.ai returns `{ audio: { url: "https://storage.example.test/out.mp3" } }` (also test `audio_file.url` and Replicate array `output: [...]`) | Secondary `fetch` has `Authorization === undefined`, `credentials: "omit"`, `referrerPolicy: "no-referrer"` |
| `SEC-CDN-SCHEME` | Provider JSON returns `{ output: "javascript:alert(1)" }` or `"http://cdn.example.test/out.wav"` | Fails closed without secondary `fetch` |
| `SEC-DOS-B64` | Provider JSON returns base64 string whose decoded size exceeds `32 MiB` | Rejected **before** full base64 decode allocation |
| `SEC-DOS-STREAM` | Secondary audio response streams chunks totaling `32 MiB + 1` bytes | Aborts/cancels reader and fails closed |
| `SEC-MIME-HTML` | Response has `Content-Type: text/html` (or `image/svg+xml`) and body `<html><script>alert(1)</script></html>` | Rejected (`stage: "response"`); no `Blob` returned |
| `SEC-EMPTY-BODY` | Response has `Content-Type: audio/wav` and `0`-byte body | Rejected (`stage: "response"`) |
| `SEC-MAGIC-SNIFF` | Raw `application/octet-stream` with valid `RIFF....WAVE`, `ID3`, `OggS`, or `fLaC` header | Accepted; non-audio magic bytes rejected |

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- byokStudioRender
```

---

### `AC-6` — Universal Secret Scrubbing

**Deterministic Input Fixture:**
- Synthetic secret with special URL chars: `const SECRET = "test-byok-key-9f8e7d6c+ab/cd=";`
- Encoded secret: `const ENCODED = encodeURIComponent(SECRET);`
- Inject `SECRET`, `ENCODED`, and `"Authorization: Bearer " + SECRET` into:
  1. HTTP `401` / `500` response body text
  2. HTTP `statusText`
  3. Rejected `fetch` `TypeError` network message
  4. Provider JSON error field (`{ error: ... }` / `{ detail: ... }`)
  5. Secondary audio asset download HTTP error body

**Expected Output:**
- For all 5 vectors, `result.message` (and rendered panel `[data-testid="studio-render-error"]` textContent):
  - Does **NOT** contain `SECRET`
  - Does **NOT** contain `ENCODED`
  - Does **NOT** contain `"Bearer " + SECRET`, `"Token " + SECRET`, or `"Key " + SECRET`
  - Still remains human-readable and actionable (contains status/stage context).

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- studioRenderPolicy byokStudioRender
```

---

### `AC-7` — ShareSheet-Independent WAV Export Bridge

**Deterministic Input Fixture:**
- Instantiate `EditorShell` with a loaded score, `shareSheetSlot` **NOT** loaded, and an injected `studioRenderPort` mock (plus stubbed `StemExportPort`).
- Configure `rehearsal.stagePositions`, `rehearsal.loopBracket`, and `rehearsal.tempoTrainer`.

**Expected Output:**
1. Triggering the Studio Render export helper succeeds **without** opening or loading `shareSheetSlot`.
2. Resolves `loadStemExporter()`, reuses `ensureCachedPlan()`, and constructs a full-mix `StemExportRequest` at `22050 Hz` preserving `stagePositions`, `loopBracket`, and `tempoTrainer`.
3. Does **NOT** trigger a browser file download for the intermediate input WAV.
4. Acquires `stemBusyTarget = "studio-render"` strictly during local exporter resolution + synchronous WAV rendering, and releases it **before** invoking `studioRenderPort.renderAudio(...)`.
5. Leaves ShareSheet's `stemStatusText` untouched.
6. **Disposal guard mutant:** Disposing `EditorShell` while awaiting `loadStemExporter()` halts cleanly with zero subsequent calls to `studioRenderPort.renderAudio(...)` and zero state mutations.

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- byokStudioRender
```

---

### `AC-8` — Lazy Arrange-Only Tab, `data-testid` Contract & Airgap

**Deterministic Input Fixtures & Assertions:**
1. **Zero `vite.config.ts` edits & exact 7 slots:** `lazyStudioPanels.test.ts` remains green with exact `7` loader slots (`arrange`, `agentModal`, `timbrePanel`, `shareSheet`, `commandPalette`, `shortcutModal`, `emptyPreset`).
2. **Dynamic import airgap:** Studio Home and `#s=` Rehearse cold boot do **not** call `loadArrangeBundle()`, so neither `studioRenderPanelView.ts` nor `byokStudioRenderAdapter.ts` loads outside Arrange posture.
3. **Tab wiring inside `.jiwa-right-inspector` (`276px` width preserved, `.jiwa-header <= 40px`):**
   - `ArrangeRightInspectorViewModel` remains backward-compatible (`activeTab: "rules" | "sound"`).
   - 3rd tab `[data-testid="inspector-tab-studio-render"]` renders only when `studioRenderPanel` is attached.
   - Clicking `inspector-tab-studio-render` closes any open Timbre drawer (`CloseTimbrePanel`); clicking `Rules & Lint`, `Sound & Timbre`, or external `timbre-trigger` clears `studioTabActive`.
4. **Required `data-testid` surface inside the Studio Render panel:**
   - `inspector-tab-studio-render`
   - `studio-render-prompt`
   - `studio-render-btn`
   - Provider, endpoint, key, storage mode, clear key, cancel, status, error, A/B track buttons (`Score Samples` / `Studio Render`), play, download, and `studio-render-stale-badge` controls.
5. **0-DOM airgap:** Leaving Arrange, unloading a score, or viewport `< 1024px` (e.g., `390x844` mobile) resets `studioTabActive`, pauses studio audio, and clears panel children to **`0` DOM nodes** (never reparented to `floatingHost`).

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- lazyStudioPanels arrangeErgonomicsViews byokStudioRender
```

---

### `AC-9` — Vault Hygiene, Keyboard Safety & Zero-`innerHTML`

**Deterministic Input Fixtures & Expected Output:**
1. **Memory-default storage (`jiwa.studioRender.config.v1`):**
   - Entering an API key with default `memory` mode writes **0** keys to `sessionStorage` and `localStorage`.
   - Switching to `session` writes strictly to `sessionStorage` and removes any `localStorage` entry.
   - Switching to `local` writes strictly to `localStorage` and removes any `sessionStorage` entry.
   - Switching back to `memory` clears **both** `sessionStorage` and `localStorage`.
2. **Clear Key:** Clicking Clear Key wipes in-memory key, deletes `jiwa.studioRender.config.v1` from both `sessionStorage` and `localStorage`, and resets password input value to `""` (`autocomplete="off"`).
3. **Zero-`innerHTML` XSS defense:**
   - Pass `<img src=x onerror="window.__xss=1">` in prompt, endpoint, and simulated provider error message.
   - Assert rendered error/status displays literal text via `.textContent`, no `<img>` element is created, and `window.__xss` stays `undefined`.
   - Static check: `studioRenderPanelView.ts` contains `0` occurrences of `innerHTML` or `insertAdjacentHTML`.
4. **Keyboard isolation:** Typing letter keys (e.g. `c`, `d`, `Space`) inside `<textarea data-testid="studio-render-prompt">`, endpoint `<input type="url">`, and key `<input type="password">` does not trigger canvas note-entry or transport shortcuts.

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- byokStudioRender && python3 -c "s=open('web/src/editor/adapters/studioRenderPanelView.ts').read(); assert 'innerHTML' not in s and 'insertAdjacentHTML' not in s, 'forbidden DOM HTML sink found'; print('XSS_SINK_FREE')"
```

---

### `AC-10` — Mutual-Exclusion A/B Audition, Staleness, Download & Cleanup

**Deterministic Sequence Fixture:**
1. Render succeeds with stubbed `HTMLAudioElement` (`play`, `pause`, `currentTime`, `src`) -> status displays `"Studio Audio Ready"`, `Studio Render` track becomes selectable.
2. Start `Studio Render` playback while `Score Samples` is active -> `Score Samples` `stop()` is called **before** `audio.play()`.
3. Start `Score Samples` (`StartPlayback` or `SyncGhostAuditionTrack`) while `Studio Render` is playing -> `audio.pause()` is called **before** score playback begins.
4. Dispatch `VisibilityHidden`, load a new score, or leave Arrange -> `audio.pause()` is called and audition resets cleanly.
5. Edit score (bump revision fingerprint) -> `[data-testid="studio-render-stale-badge"]` appears (`"Score changed"`), while `Studio Render` remains playable and downloadable.
6. Click download control -> invokes `BrowserFilePort.downloadTextFile(...)` (with rendered bytes preserved alongside the `Blob`).
7. Cancel in-flight render -> `AbortController.abort()` is invoked.
8. Re-render after a ready render, or call `dispose()` -> previous `ObjectURL` is passed to `URL.revokeObjectURL(...)` exactly once (no leaked URLs), and active requests abort cleanly.

**SEiT Verification Oracle:**
```bash
npm --prefix web run test -- byokStudioRender
```

---

### `AC-11` — Comprehensive Vitest Coverage & Zero Regressions

**Expected Output:**
- Both new test files exist and pass `100%`:
  - `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts`
  - `web/src/editor/adapters/__tests__/byokStudioRender.test.ts`
- Existing suites remain `100%` green:
  - `arrangeErgonomicsViews.test.ts`
  - `lazyStudioPanels.test.ts`
  - `agentContracts.test.ts`
  - `valueObjects.test.ts`
  - `soundbankManifest.test.ts`
  - `domainPurity.test.ts`

**SEiT Verification Oracle:**
```bash
npm --prefix web run test
```

---

### `AC-12` — Goal Oracle Advancement & Charter Path Guardrails

**Expected Output:**
1. `npm --prefix web run typecheck` exits `0`.
2. `npm --prefix web run test` exits `0`.
3. `npm --prefix web run build` exits `0`.
4. `bizwf ontology check` exits `0`.
5. `./scripts/goal-byok-studio-and-sustainability-oracle.sh` reports:
   - `BIZWF_ORACLE_METRIC=50.0` (or `>= 50.0`)
   - `checks=3/6` passing (`check:go-core-zero-regression`, `check:byok-audio-render-port-and-adapters`, `check:web-typecheck-and-unit-tests`).
   - *(Note: Epic 2 owns checks 3, 5, and 6 — `.github/FUNDING.yml`, desktop rail, and Playwright E2E spec — so exit code `1` from those 3 remaining checks is expected in Epic 1 as long as `BIZWF_ORACLE_METRIC >= 50.0` and checks 1, 2, 4 pass.)*
6. **Charter Path Guardrail check:** `git diff --name-only` contains **only** paths under `web/src/**` and `docs/epics/**` — zero edits to `pkg/core/**`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/FUNDING.yml`, `README.md`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, or `.github/workflows/**`.

**SEiT Verification Oracle:**
```bash
npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && bizwf ontology check && (./scripts/goal-byok-studio-and-sustainability-oracle.sh || true) && git status --short
```

---

## SEiT Execution Sequence & Exit Gate

1. **Wave 1 Gate (`AC-1` – `AC-3`):** Typecheck, `agentContracts`, `valueObjects`, `soundbankManifest`, `domainPurity`, `studioRenderPolicy`, and LOC/ISP checks.
2. **Wave 2 Gate (`AC-4` – `AC-10`):** `byokStudioRender`, `lazyStudioPanels`, `arrangeErgonomicsViews`, and XSS sink-free check.
3. **Final Proof Gate (`AC-11` – `AC-12`):** Full `npm --prefix web run test`, `npm --prefix web run build`, `bizwf ontology check`, `./scripts/goal-byok-studio-and-sustainability-oracle.sh` (`>= 50.0%`, `3/6` checks), and `git diff --name-only` Charter Allowed Paths audit.

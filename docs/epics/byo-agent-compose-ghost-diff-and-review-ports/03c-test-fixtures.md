# 03c. Independent Test Plan & Fixtures — `byo-agent-compose-ghost-diff-and-review-ports`

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures Author)  
> **Upstream Gate:** `02b-epic-prd.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`, epic in `4_Arch_UX_QA`)  
> **Allowed Inputs Used:** `02b-epic-prd.md` (human-approved), `04a-trd-i-c4.md` (stub), `scripts/goal-agent-mcp-oracle.sh` (frozen oracle contract), `AGENTS.md`  
> **Information Asymmetry:** Authored strictly without reading or writing any implementation file matching `internal/adapters/*` or `(^|/)src/*`. All fixtures derive exclusively from the approved PRD contract and frozen goal oracle, serving as an independent verification oracle for `SEiT`.

---

## 1. Test Matrix Summary (`AC-1` – `AC-14`)

| AC | User Story | Bounded Domain(s) | Focus | Fixture IDs | Primary Mutant-Kill Strategy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `editor-agent-ui`, `editor-agent-domain` | Group 5 header trigger, `<= 40px` / `<= 6`, `Cmd+K`, read-only hide | `FIX-AC1-01..03` | Kill Group overflow (`> 6`), header `> 40px`, missing palette cmd, `#s=` leak |
| **AC-2** | US-1 | `editor-agent-ui`, `editor-agent-domain` | `"AgentModal"` focus lock, shortcut suppression, `Escape` return | `FIX-AC2-01..03` | Kill checkbox/select/button `Space` leak, `a`–`g` edit leak, broken `Escape` |
| **AC-3** | US-2 | `editor-agent-domain`, `editor-agent-ui` | Deterministic prompt packet & clipboard unavailable fallback | `FIX-AC3-01..03` | Kill missing score/lint/contract sections, throw on rejected clipboard API |
| **AC-4** | US-2 | `wasm-mcp-client`, `editor-agent-domain`, `editor-agent-ui` | Fail-closed stateless WASM validation, copyable error, 0 mutations | `FIX-AC4-01..05` | Kill `> 32 MiB` bypass, `> 1024` cmds, cleared draft on error, dirty undo stack |
| **AC-5** | US-2 | `editor-agent-domain`, `wasm-mcp-client` | Raw & fenced JSON extraction, bare/wrapped cmds & full scores | `FIX-AC5-01..04` | Kill backtracking regex, dropped custom-pack `lint_score`, wrong MCP tool |
| **AC-6** | US-3 | `agent-contracts`, `editor-agent-ui` | BYOK protocols, scheme allowlist, memory-only default, zero idle net | `FIX-AC6-01..04` | Kill `http:` non-loopback, query-string key leak, auto-fetch, hardcoded URL |
| **AC-7** | US-4 | `editor-agent-domain`, `editor-agent-ui` | Beat-keyed ghost diff SVG overlay, `(staffId, pageIndex, systemIndex)` | `FIX-AC7-01..04` | Kill `eventId` diffing, dropped `systemIndex`, missing `+N bars`, pointer block |
| **AC-8** | US-4 | `wasm-mcp-client`, `editor-agent-ui` | A/B audio audition (`loadPlan`/`hotSwapPlan`), playhead sync | `FIX-AC8-01..03` | Kill stale `loadedPlanSource`, missing gesture unlock, playhead desync |
| **AC-9** | US-4 | `editor-agent-domain`, `editor-agent-ui` | Atomic `BatchCommand` vs. full-score TS rollback & teardown | `FIX-AC9-01..03` | Kill multi-step undo for batch, lost rehearsal state, missing history notice |
| **AC-10** | US-5 | `agent-contracts`, `editor-agent-domain`, `editor-agent-ui` | `BarReviewOverlayPort`, `textContent` XSS & `cropImageUrl` allowlist | `FIX-AC10-01..04` | Kill `innerHTML` XSS, `https:`/`javascript:`/`data:text/html` crop, bad ID |
| **AC-11** | US-6 | `editor-agent-domain`, `editor-agent-ui`, `agent-e2e-verify` | Rehearse strict `0`-node airgap & Proposed audio teardown | `FIX-AC11-01..03` | Kill lingering badge/ghost/modal, Proposed audio leak into Rehearse |
| **AC-12** | Arch | `agent-contracts`, `editor-agent-domain` | Strictly `15` `export interface`, `<= 500` LOC, purity & 0-WASM `rAF` | `FIX-AC12-01..03` | Kill 16th `export interface`, `editorSession.ts > 500`, banned word leak |
| **AC-13** | Verify | All | Typecheck, unit tests, offline Playwright Demo-entry E2E | `FIX-AC13-01..02` | Kill missing unit suite, console/page/HTTP error, container-only assertion |
| **AC-14** | Oracle | All | Frozen `7/7` oracle (`100.0%`), `goal-verify.sh`, protected paths | `FIX-AC14-01..02` | Kill `< 7/7`, `threshold_ok != True`, edit in `pkg/core/**` or forbidden path |

---

## 2. Detailed Fixtures & Verification Oracles (`AC-1` – `AC-14`)

### AC-1 — Chrome Detox Header Group 5 & `Cmd+K` Entry

**`FIX-AC1-01` — Arrange Posture Header Budget (Desktop Viewport `1280x720`):**
- **Precondition:** Boot editor offline via the real Demo button (*Abide With Me*, 8 bars) in Arrange posture.
- **Expected DOM & Geometry:**
  - `[data-testid="agent-bridge-btn"]` is visible and mounted inside Group 5 (`paletteGroup`) alongside `Cmd+K` and `Timbre`.
  - `.jiwa-header` bounding-box height `<= 40px` (target `36px`).
  - Count of `.jiwa-header-control` elements is strictly `<= 6` (target `6`).

**`FIX-AC1-02` — Command Palette Entry Parity:**
- **Action:** Press `Meta+k` (or `Control+k`) to open `CommandPaletteView` and search `"agent"` (case-insensitive).
- **Expected:** Exactly one Agent Bridge command entry is listed; selecting it opens the same BYO-Agent modal and closes the palette.

**`FIX-AC1-03` — Boundary / Mutant Killer (Rehearse & Read-Only `#s=` Boot):**
- **Input:** Boot a read-only `#s=` rehearsal link, and separately switch Arrange -> Rehearse.
- **Expected:** `[data-testid="agent-bridge-btn"]` is NOT visible (hidden or absent); opening `Cmd+K` (if available) does NOT expose an active Agent modal trigger; clicking or forcing shortcut yields `0` open modals.

**Oracle Command:**
```bash
npm --prefix web exec -- playwright test e2e/agent-byo-and-review.spec.ts --reporter=list
```

---

### AC-2 — `"AgentModal"` Focus Isolation & Shortcut Suppression

**`FIX-AC2-01` — Focus Scope Entry & Keystroke Matrix:**
- **Precondition:** Arrange posture, Demo score loaded, open BYO-Agent modal (`focusScope === "AgentModal"`).
- **Input sequence dispatched across every interactive element type inside the modal** (`input[type="text"]`, `textarea[data-testid="agent-reply-input"]`, `input[type="checkbox"]`, `select`, `button`):
  - Note pitch keys: `a`, `b`, `c`, `d`, `e`, `f`, `g`
  - Transport key: `Space`
  - Posture toggle key: `\`
  - Undo key: `Control+z` / `Meta+z`
- **Expected:**
  - `0` score mutations (AST JSON snapshot before === after, undo stack depth unchanged).
  - `0` playback transport state changes (stays stopped).
  - `0` posture switches (stays Arrange).

**`FIX-AC2-02` — Escape Close & Focus Restoration:**
- **Action:** Press `Escape` while focus is inside `agent-reply-input` or a BYOK input.
- **Expected:** Modal closes, `focusScope` resets to `"Canvas"`, and `document.activeElement` returns to `.jiwa-sheet` (or contained within it).

**`FIX-AC2-03` — Boundary / Mutant Killer (Checkbox & Select `Space` Leak):**
- **Action:** Expand BYOK drawer, focus the storage opt-in checkbox and the protocol `<select>`, and press `Space` and `ArrowDown`.
- **Expected:** Checkbox toggles normally / select changes normally; `0` transport toggles or canvas cursor moves occur.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/agentBridge
npm --prefix web exec -- playwright test e2e/agent-byo-and-review.spec.ts --reporter=list
```

---

### AC-3 — Self-Contained Prompt Packet & Clipboard Fallback

**`FIX-AC3-01` — Deterministic Prompt Packet Structure:**
- **Input:**
  - Instruction: `"Raise the opening Soprano note by two steps and brighten tempo to 112 BPM"`
  - Score snapshot: single-line compact `.jiwa.json` v2.0 string
  - Active rule pack: `"choral"` with diagnostics `[{"ruleId":"CHORAL-001","measureId":"m1","message":"Sample warning"}]`
- **Action:** Click `[data-testid="agent-copy-prompt-btn"]`.
- **Expected Packet Contents (all 4 required sections, byte-identical on repeat calls):**
  1. Exact user instruction string.
  2. Compact single-line `.jiwa.json` v2.0 score payload (no embedded multi-line pretty-printing inside the JSON line).
  3. Active rule-pack name (`"choral"`) and formatted diagnostics (`CHORAL-001`, `m1`).
  4. Strict JSON reply contract matching `llms.txt` / `ai.json` (accepting raw or single fenced JSON for command array, `{ "commands": [...] }`, or full score object).

**`FIX-AC3-02` — Clipboard API Success Path:**
- **Input:** Mocked `copyToClipboard` resolving cleanly.
- **Expected:** Readonly preview area is populated synchronously before clipboard resolution, and a polite status confirmation announces copy success.

**`FIX-AC3-03` — Boundary / Mutant Killer (Clipboard API Unavailable / Rejected):**
- **Input:** Mocked `copyToClipboard` rejecting with `NotAllowedError` (or `navigator.clipboard === undefined`).
- **Expected:** Zero uncaught exceptions, zero `role="alert"` fatal crash; readonly prompt preview textarea auto-expands containing the full packet, and status text reports fallback guidance.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/agentBridge
```

---

### AC-4 — Fail-Closed Stateless Validation & Copyable Errors

**`FIX-AC4-01` — Invalid Input Rejection Matrix (0 Live Score Mutations):**
| Case | Input to `agent-reply-input` | Expected Validation Layer | Expected Result |
| :--- | :--- | :--- | :--- |
| Empty | `""` or `"   \n\t  "` | Pre-WASM parser | Fail-closed `[data-testid="agent-validation-error"]` |
| Malformed JSON | `{"commands": [{"type": "SetTempo",` | Pre-WASM parser | Fail-closed syntax error, 0 WASM calls |
| Unknown top-level shape | `{"hello": "world"}` or `"just text"` or `42` | Pre-WASM parser | Fail-closed shape error, 0 WASM calls |
| Unclosed code fence | ```` ```json\n[] ```` | Pre-WASM parser | Fail-closed fence error |
| Multiple fenced blocks | Two separate ```` ```json ... ``` ```` blocks | Pre-WASM parser | Fail-closed ambiguous-fence error |
| Empty command array | `[]` or `{"commands": []}` | Pre-WASM parser | Fail-closed count error (`min 1`) |
| Oversized command count | `1025` valid-shaped command objects | Pre-WASM parser | Fail-closed count error (`max 1024`) |
| Oversized UTF-8 payload | String with `Buffer.byteLength > 32 * 1024 * 1024` | `WasmMcpClient` guard | Reject BEFORE calling `__jiwaMcp` |
| Domain-invalid command | `[{"type":"NonExistentCommand"}]` | `__jiwaMcp` (`isError: true`) | Domain error rendered in alert |

**`FIX-AC4-02` — Error Preservation & Copy Error Action:**
- **Action:** Submit any row from `FIX-AC4-01` via `[data-testid="agent-apply-btn"]`.
- **Expected:**
  - `[data-testid="agent-validation-error"]` renders with `role="alert"`.
  - User's exact pasted text inside `[data-testid="agent-reply-input"]` remains untouched (never cleared).
  - Live score snapshot and undo stack depth are strictly unchanged (`0` mutations).
  - Copy Error button is visible and copies structured diagnostic feedback (error category + message + guidance).

**`FIX-AC4-03` — `WasmMcpClient` Bridge Unavailable & Disposed Guards:**
- **Input:** `globalThis.__jiwaMcp` undefined, or client `dispose()` already called.
- **Expected:** Returns typed JSON-RPC error result with code `-32603` (never throws unhandled exception, never touches `__jiwaCore`).

**`FIX-AC4-04` — Protocol Error vs. Domain Tool Error Distinction:**
- **Input A:** JSON-RPC response `{ "jsonrpc": "2.0", "id": 1, "error": { "code": -32602, "message": "invalid params" } }`.
- **Input B:** JSON-RPC response `{ "jsonrpc": "2.0", "id": 2, "result": { "isError": true, "content": [{ "type": "text", "text": "bar overflow" }] } }`.
- **Expected:** Typed discriminated union distinguishes `kind: "protocol-error"` (A) from `kind: "tool-error"` (B) so UI messages stay accurate.

**`FIX-AC4-05` — Boundary / Mutant Killer (Multi-Byte UTF-8 Payload Length):**
- **Input:** Payload where JS `.length` is below `32 MiB` but UTF-8 byte length exceeds `32 MiB` (e.g., 4-byte emoji characters).
- **Expected:** Guard measures UTF-8 **byte** length (via `TextEncoder`), NOT JS UTF-16 code unit `.length`, and rejects before invoking WASM.

**Oracle Command:**
```bash
npm --prefix web run test -- core-client/wasmMcpClient editor/agentBridge
```

---

### AC-5 — Raw & Fenced JSON Extraction for Commands & Scores

**`FIX-AC5-01` — Accepted Input Forms Matrix:**
| Form | Sample Payload | Expected MCP Tool Sequence |
| :--- | :--- | :--- |
| Raw bare `Command[]` | `[{"type":"SetTempo","bpm":112}]` | `dispatch_commands` -> (if custom pack) `lint_score` -> `compile_playback` |
| Fenced bare `Command[]` | Prose + ```` ```json\n[{"type":"SetTempo","bpm":112}]\n``` ```` | Same as above |
| Raw wrapped object | `{"commands":[{"type":"SetTempo","bpm":112}]}` | Same as above |
| Fenced wrapped object | Prose + ```` ```\n{"commands":[...]}\n``` ```` | Same as above |
| Full v1.0 / v2.0 score | `{"schemaVersion":"2.0", ...}` (or `"1.0"`) | `validate_score` -> `compile_playback` |

**`FIX-AC5-02` — Custom Rule-Pack Follow-Up Route:**
- **Precondition:** Active rule pack is a user custom JSON pack (`customJson` non-empty).
- **Action:** Submit a valid `Command[]` reply.
- **Expected:** `dispatch_commands` is invoked with `pack: "none"`, followed statelessly by `lint_score` passing `customJson` (mutant killer: passing custom name straight to `dispatch_commands` fails because `pkg/mcp/tools.go` only resolves built-in pack names).

**`FIX-AC5-03` — Exact Command Count Boundary:**
- **Valid:** `1` command and `1024` commands are accepted by the parser.
- **Invalid:** `0` commands and `1025` commands are rejected before WASM invocation.

**`FIX-AC5-04` — Boundary / Mutant Killer (Linear Fence Scanning / No ReDoS):**
- **Input:** `100_000` characters of unclosed backticks and whitespace (no matching closing fence).
- **Expected:** Rejects cleanly in `< 50ms` via linear index scanning with zero catastrophic regex backtracking.

**Oracle Command:**
```bash
npm --prefix web run test -- core-client/wasmMcpClient editor/agentBridge
```

---

### AC-6 — Optional Browser-Local BYOK Security & Zero Idle Network

**`FIX-AC6-01` — Empty Defaults & Supported Protocol Modes:**
- **Precondition:** Open BYO-Agent modal and expand the collapsible BYOK Compose section.
- **Expected:**
  - Protocol selector supports strictly: `"openai-compatible"`, `"gemini"`, `"anthropic"`.
  - Endpoint URL, model name, and API key inputs all start empty (`""`).
  - Default storage mode is volatile JS memory only (`sessionStorage` / `localStorage` untouched).
  - Explicit storage opt-in toggle and one-click Clear Key button are present.

**`FIX-AC6-02` — Endpoint Scheme Allowlist (Mutant Killers):**
| Endpoint Input | Expected Validation |
| :--- | :--- |
| `https://example.invalid/v1/chat/completions` | Allowed |
| `http://localhost:11434/v1/chat/completions` | Allowed (loopback) |
| `http://127.0.0.1:8080/api/generate` | Allowed (loopback) |
| `http://example.invalid/v1/chat/completions` | **Rejected** (non-loopback HTTP) |
| `file:///etc/passwd` | **Rejected** (forbidden scheme) |
| `javascript:alert(1)` | **Rejected** (forbidden scheme) |
| `data:text/plain,hi` | **Rejected** (forbidden scheme) |
| `""` (empty) | **Rejected** (required) |

**`FIX-AC6-03` — Wire Security & Header Rules (Mocked `fetch`):**
- **Gemini mode:** Key sent strictly via header `x-goog-api-key` — NEVER in URL query string (`?key=`).
- **All modes:** `credentials: "omit"` and `referrerPolicy: "no-referrer"` set on `fetch` init.
- **Zero key leakage:** Key never appears in `console.*`, thrown error messages, `.jiwa.json` exports, or `#s=` hashes; Clear Key removes key from memory and any opted-in Web Storage slot.
- **CORS / offline failure:** Rejected `fetch` returning `TypeError("Failed to fetch")` surfaces a safe error message directing the user back to Copy Prompt + Paste & Apply, with `0` key bytes echoed.

**`FIX-AC6-04` — Zero Idle Network & Zero Secret Tokens in `web/src`:**
- Booting editor, opening modal, copying prompt, pasting/applying replies, previewing diff, auditioning audio, and rendering crops trigger `0` network requests (`fetch` only fires on explicit BYOK Send click).
- Static scan of `web/src/**` (excluding test files) finds `0` forbidden credential prefixes (OpenAI project key prefix, Google API key prefix, AWS access key prefix) and `0` hardcoded commercial cloud endpoints.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/agentBridge
python3 -c '
import os, sys
bad = ("sk-" + "proj-", "AIza" + "Sy", "AK" + "IA")
hits = []
for root, _, files in os.walk("web/src"):
    if "__tests__" in root: continue
    for f in files:
        if not f.endswith((".ts", ".tsx")): continue
        txt = open(os.path.join(root, f), encoding="utf-8").read()
        for tok in bad:
            if tok in txt: hits.append(f"{root}/{f}:{tok}")
if hits:
    print("\n".join(hits)); sys.exit(1)
print("OK: zero forbidden secret tokens")
'
```

---

### AC-7 — Beat-Keyed Translucent Ghost-Note Diff Projection

**`FIX-AC7-01` — Beat-Keyed Classification (Ignoring Fresh `eventId`s):**
- **Input:** Original and Proposed scores where EVERY `eventId` is regenerated, while:
  - Bar 1 Soprano beat `0/1` pitch changes `F4 -> A4` (`modified`).
  - Bar 1 Soprano beat `1/1` adds a quarter note `C5` (`added`).
  - Bar 2 Alto beat `0/1` pitched note becomes a rest (`removed`).
  - Bar 2 Tenor unchanged rest stays a rest (`unchanged` — ignored).
- **Expected:** Diff produces exactly `1 modified`, `1 added`, `1 removed`, `0` rest noise markers, and live score dirty flag remains `false`.

**`FIX-AC7-02` — Multi-System Geometry & Pointer-Events Split:**
- **Input:** Score spanning 2+ systems on the same page (`systemIndex: 0` and `systemIndex: 1`).
- **Expected:**
  - Ghost markers look up `StaffHitBox` by `(staffId, pageIndex, systemIndex)` so system 1 notes NEVER project onto system 0 Y coordinates.
  - `.jiwa-ghost-diff` SVG markers mount inside `.jiwa-overlay` with `pointer-events: none`.
  - Floating Ghost-Diff action bar mounts in a pointer-enabled HTML layer (`z-index: 36`).

**`FIX-AC7-03` — Appended Measures, Removed Measures & Header/Part Delta:**
- **Input:** Proposed score appends 2 new measures beyond `RenderedScore`.
- **Expected:** Dashed `+2 bars` stub renders after the final rendered bar; removed measures render shaded strike-through overlays; added parts or tempo/key header changes appear as summary chips in the floating bar.

**`FIX-AC7-04` — Virtualized Page Hydration Replay:**
- **Action:** Trigger Ghost-Diff on a multi-page score where page 2 is lazily hydrated after diff entry.
- **Expected:** `SheetViewport` replays cached ghost overlay models onto page 2 when hydrated, without re-running WASM validation.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/ghostDiff
```

---

### AC-8 — Original vs. Proposed A/B Audio Audition

**`FIX-AC8-01` — Toggle From Stopped/Paused State:**
- **Precondition:** Ghost-Diff active (`Original` at `96 BPM`, `Proposed` at `112 BPM`).
- **Action:** Click `[data-testid="ghost-diff-audition-btn"]`.
- **Expected:**
  - Audio unlocked synchronously on the user gesture.
  - Proposed plan loaded via `loadPlan` + clamped `play(fromSec)`.
  - `loadedPlanSource === "proposed"` and `activeAuditionTrack === "proposed"`.
  - `OverlayProjector` and `PlayheadInterpolationStrategy` consume the Proposed plan.
  - `0` console or audio errors.

**`FIX-AC8-02` — Live Hot-Swap Toggle During Playback:**
- **Action:** While playing on Proposed, click `[data-testid="ghost-diff-audition-btn"]` again.
- **Expected:** Switches via `hotSwapPlan` back to Original (`loadedPlanSource === "original"`, `activeAuditionTrack === "original"`) with clamped playhead time when track durations differ.

**`FIX-AC8-03` — Boundary / Mutant Killer (MCP `compile_playback` Error Handling):**
- **Input:** Proposed score whose stateless `compile_playback` returns `isError: true`.
- **Expected:** Audition button handles failure gracefully (stays on `"original"`, surfaces non-fatal feedback, zero unhandled rejection, zero corrupted playhead state).

**Oracle Command:**
```bash
npm --prefix web run test -- editor/editorShell editor/ghostDiff
```

---

### AC-9 — Atomic Commit & Single-Step Undo Honesty

**`FIX-AC9-01` — Command-Array Proposal Uses Native `BatchCommand`:**
- **Precondition:** Make 1 prior manual edit in Arrange (undo depth = `1`). Apply a valid 2-command reply (e.g., raise opening Soprano note + set tempo to `112 BPM`) and click `[data-testid="ghost-diff-accept-btn"]`.
- **Expected:**
  - Any active Proposed audition stops BEFORE commit dispatch.
  - Both edits commit atomically as `1` native `BatchCommand` (undo depth = `2`).
  - Pressing Undo **once** reverts both edits cleanly while keeping prior manual edit intact (undo depth = `1`).
  - Pressing Redo re-applies both edits atomically.
  - Score is marked dirty; Ghost-Diff overlay clears.

**`FIX-AC9-02` — Full-Score Proposal TS Rollback Snapshot:**
- **Precondition:** Make 1 prior manual edit (so prior native undo history exists). Apply a valid full `.jiwa.json` score proposal.
- **Expected:**
  - Ghost-Diff floating bar displays a non-blocking notice stating full-score replacement resets earlier undo history while keeping 1-step Undo for the proposal.
  - Clicking Accept commits via origin `"ghost-accept"`, preserving rehearsal mix and loop settings.
  - Pressing Undo **once** restores `beforeScore`; pressing Redo re-applies `afterScore`.

**`FIX-AC9-03` — Boundary / Mutant Killer (Teardown Triggers):**
- **Triggers:** Accept, Cancel, Rehearse switch, score load, manual Undo/Redo, and `dispose()`.
- **Expected:** Every trigger calls the centralized `teardownGhostDiffAudio` path: stops Proposed playback if active, resets `activeAuditionTrack = "original"`, clears cached plan flags, and clears ghost overlays.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/editorShell editor/agentBridge
```

---

### AC-10 — Provider-Agnostic Bar-Review & Sanitized Crop Popover

**`FIX-AC10-01` — Valid Extension Injection & Popover:**
- **Input:** Push 3 review items via `BarReviewOverlayPort` / `window.__jiwaExtensions.barReview.setReviews(...)` for valid `measureId`s (`"m1"`, `"m2"`, `"m3"`) with severities `"info"`, `"warning"`, `"error"`, plain message text, `sourceLabel`, and a valid `data:image/png;base64,...` `cropImageUrl`.
- **Expected:**
  - Exactly `3` pointer-enabled `[data-testid="bar-review-badge"]` elements render over measures `m1..m3` in Arrange posture.
  - Clicking a badge opens the read-only comparison popover displaying the message, `sourceLabel`, and `<img referrerpolicy="no-referrer">` with the `data:image/png` source.

**`FIX-AC10-02` — `cropImageUrl` Allowlist (XSS & SSRF Mutant Killers):**
| `cropImageUrl` Input | Expected |
| :--- | :--- |
| `data:image/png;base64,iVBORw0KGgo=` | **Allowed** (`<img referrerpolicy="no-referrer">`) |
| `data:image/jpeg;base64,/9j/4AAQ=` | **Allowed** |
| `data:image/webp;base64,UklGR=` | **Allowed** |
| `data:image/gif;base64,R0lGODlh` | **Allowed** |
| `data:image/svg+xml;utf8,<svg/>` | **Allowed** |
| `blob:http://localhost:5173/abc-123` | **Allowed** |
| `https://example.invalid/crop.png` | **Rejected** (0 network requests, no `<img>`) |
| `http://example.invalid/crop.png` | **Rejected** (0 network requests, no `<img>`) |
| `javascript:alert(1)` | **Rejected** (no `<img>`) |
| `data:text/html,<script>alert(1)</script>` | **Rejected** (no `<img>`) |

**`FIX-AC10-03` — Message XSS Defense:**
- **Input:** Review `message: "<img src=x onerror=\"window.__xss=1\"> Check bar 2"` and `sourceLabel: "<b>OMR</b>"`.
- **Expected:** Rendered strictly via `textContent`; literal angle brackets appear as plain text, `0` child `<img>` or `<b>` nodes created from message/source, `window.__xss === undefined`.

**`FIX-AC10-04` — Invalid `measureId` Filtering:**
- **Input:** Review item referencing non-existent `measureId: "m-does-not-exist"`.
- **Expected:** Gracefully ignored (`0` badge rendered for unknown ID, `0` console error or throw).

**Oracle Command:**
```bash
npm --prefix web run test -- editor/barReview
npm --prefix web exec -- playwright test e2e/agent-byo-and-review.spec.ts --reporter=list
```

---

### AC-11 — Rehearse Posture Strict `0`-Node Airgap & Audio Restoration

**`FIX-AC11-01` — Mid-Modal Switch (`Arrange -> Rehearse`):**
- **Precondition:** BYO-Agent modal open with BYOK drawer expanded and draft reply text entered; 3 Bar-Review badges visible.
- **Action:** Switch posture to Rehearse.
- **Expected:** Modal closes immediately, `focusScope` resets to `"Canvas"`, `[data-testid="agent-bridge-btn"]` hidden, `0` visible `[data-testid="bar-review-badge"]` nodes, `0` open popovers.

**`FIX-AC11-02` — Mid-Ghost-Diff & Active Audition Switch (`Arrange -> Rehearse`):**
- **Precondition:** Ghost-Diff active, Proposed audio actively playing, and a Bar-Review crop popover open.
- **Action:** Switch posture to Rehearse.
- **Expected:**
  - Proposed playback stops and resets to `"original"` (`activeAuditionTrack === "original"`).
  - `0` `.jiwa-ghost-diff` SVG markers remain.
  - Floating Ghost-Diff / audition HTML bar removed (`replaceChildren()`).
  - `0` `[data-testid="bar-review-badge"]` nodes and `0` popover nodes remain.

**`FIX-AC11-03` — `#s=` Read-Only Boot Airgap:**
- **Action:** Boot directly into a `#s=` rehearsal link with review items injected onto `window.__jiwaExtensions.barReview`.
- **Expected:** Strictly `0` visible agent buttons, `0` ghost markers, `0` bar-review badges.

**Oracle Command:**
```bash
npm --prefix web exec -- playwright test e2e/agent-byo-and-review.spec.ts --reporter=list
```

---

### AC-12 — ISP 15-Interface & Domain Purity Ratchets

**`FIX-AC12-01` — Exact `15` Exported Interfaces in `ports.ts`:**
- `web/src/editor/domain/ports.ts` contains strictly `15` `export interface` blocks (`<= 4` methods each).
- `AgentBridgePort` (`<= 3` methods: `validateReply`, `compileProposedPlayback`, `composeWithByok?`) and `BarReviewOverlayPort` (`4` methods: `getReviews`, `setReviews`, `clear`, `subscribe`) are declared strictly as `export type` aliases.
- **Mutant killer:** Changing either alias to `export interface` must fail `valueObjects.test.ts`.

**`FIX-AC12-02` — Pure Domain Line Budget (`<= 500` Split Lines):**
- Every file under `web/src/editor/domain/*.ts` (including `editorSession.ts`, `navigationPolicy.ts`, `agentBridgePolicy.ts`, `ghostDiffPolicy.ts`, `barReviewPolicy.ts`, `overlayProjector.ts`) has `<= 500` split lines (`editorSession.ts` target `<= 460` lines).

**`FIX-AC12-03` — Zero Banned Tokens & Zero WASM in `rAF`/Hover:**
- `domainPurity.test.ts` passes with `0` occurrences of banned browser/global tokens (including in comments and string literals, e.g., using `"score JSON"` / `"host"` instead of banned DOM names) and `0` WASM calls inside `rAF` or hover loops.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/domainPurity editor/valueObjects
```

---

### AC-13 — Typecheck, Unit Tests & Offline E2E Gate

**`FIX-AC13-01` — Full Web Typecheck & Unit Suite:**
- All TypeScript types compile cleanly with `0` errors.
- Unit suites covering `WasmMcpClient`, `agentBridgePolicy`, `ghostDiffPolicy`, `barReviewPolicy`, and `editorShell` all pass.

**`FIX-AC13-02` — Offline Playwright E2E (`web/e2e/agent-byo-and-review.spec.ts`):**
- Uses `bootSatbEditorOffline` and clicks the real Demo entry point (not container-only checks).
- Asserts real rendered musical content (`g.note` count and score metadata), `0` external network requests, `0` console errors, `0` uncaught `pageerror` events, and full Checks 6 & 7 workflows.

**Oracle Command:**
```bash
npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web exec -- playwright test e2e/agent-byo-and-review.spec.ts --reporter=list
```

---

### AC-14 — Goal Oracle & Charter Path Proof Gate

**`FIX-AC14-01` — Frozen Agent-MCP Oracle (`7/7` = `100.0%`):**
- Expected output lines:
  - `BIZWF_ORACLE_METRIC=100.0`
  - `AGENT_MCP_SUMMARY: checks=7/7 threshold_ok=True`
- Required testids verified present in `web/src`:
  - Check 6: `agent-bridge-btn`, `agent-copy-prompt-btn`, `agent-reply-input`, `agent-apply-btn`
  - Check 7: `ghost-diff-accept-btn`, `ghost-diff-audition-btn`, `bar-review-badge`

**`FIX-AC14-02` — Protected / Forbidden Path Zero-Diff Check:**
- Zero diffs against `HEAD` (or base branch) in:
  `pkg/core/**`, `go.mod`, `go.sum`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`.

**Oracle Command:**
```bash
./scripts/goal-agent-mcp-oracle.sh && ./scripts/goal-verify.sh
git diff --name-only -- pkg/core go.mod go.sum scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile
```

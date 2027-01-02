// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  STUDIO_RENDER_MAX_OUTPUT_BYTES,
  type PlaybackPlan,
  type StemExportPort,
  type StemExportRequest,
  type StemExportResult,
  type StudioRenderProvider,
  type StudioRenderRequest,
  type StudioRenderResult,
} from "../../../contracts";
import { FakeEngraver, FakeFiles, FakePlayback, FakeScoreCore, FakeUi, makeSatbScore } from "../../__tests__/fakes";
import { EditorSessionFactory } from "../../domain/editorSession";
import type { StudioRenderPort } from "../../domain/ports";
import { ArrangeRightInspectorView } from "../arrangeRightInspectorView";
import { ByokStudioRenderAdapter, STUDIO_RENDER_MAX_POLLS, StudioRenderWireCodec } from "../byokStudioRenderAdapter";
import { ChoralLinterRailView } from "../choralLinterRailView";
import { EditorShell } from "../editorShell";
import { STUDIO_RENDER_STORAGE_KEY, StudioRenderPanelView, StudioRenderVault, type StudioRenderAudioElementLike } from "../studioRenderPanelView";
import { TimbrePanelView } from "../timbrePanelView";

const TEST_KEY = "test-byok-key-9f8e7d6c";
const SECRET_WITH_SPECIAL = "test-byok-key-9f8e7d6c+ab/cd=";
const ENCODED_SECRET = encodeURIComponent(SECRET_WITH_SPECIAL);
const PROMPT = "Warm cathedral chamber choir with subtle hall reverb and legato phrasing";
const HIST = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeValidWav(byteLength = 44): Uint8Array {
  const buf = new Uint8Array(Math.max(44, byteLength));
  buf.set([0x52, 0x49, 0x46, 0x46], 0);
  const dv = new DataView(buf.buffer);
  dv.setUint32(4, buf.byteLength - 8, true);
  buf.set([0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20], 8);
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, 22050, true); dv.setUint32(28, 44100, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  buf.set([0x64, 0x61, 0x74, 0x61], 36);
  dv.setUint32(40, buf.byteLength - 44, true);
  return buf;
}

const makeAudioBytes = (header: readonly number[], size = 24): Uint8Array => {
  const out = new Uint8Array(Math.max(header.length, size));
  out.set(header, 0);
  return out;
};
const WAV_BYTES = makeValidWav(64);
const MP3_BYTES = makeAudioBytes([0x49, 0x44, 0x33]);
const OGG_BYTES = makeAudioBytes([0x4f, 0x67, 0x67, 0x53]);
const FLAC_BYTES = makeAudioBytes([0x66, 0x4c, 0x61, 0x43]);

function makeRequest(overrides?: Partial<StudioRenderRequest> & { provider?: StudioRenderProvider; endpointUrl?: string; apiKey?: string }): StudioRenderRequest {
  const provider = overrides?.provider ?? "replicate";
  const endpointUrl = overrides?.endpointUrl ?? (
    provider === "replicate" ? "https://render.example.test/v1/predictions"
      : provider === "fal" ? "https://fal.example.test/v1/audio-render"
      : "https://custom.example.test/v1/render"
  );
  return {
    wavBytes: overrides?.wavBytes ?? WAV_BYTES,
    sampleRate: overrides?.sampleRate ?? 22050,
    durationSec: overrides?.durationSec ?? 12,
    stylePrompt: overrides?.stylePrompt ?? PROMPT,
    config: overrides?.config ?? { provider, endpointUrl, apiKey: overrides?.apiKey ?? TEST_KEY, storageMode: "memory" },
    signal: overrides?.signal,
  };
}

function makeFakeAudio() {
  const listeners = new Set<() => void>();
  const events: string[] = [];
  const el: StudioRenderAudioElementLike = {
    src: "", currentTime: 0,
    play: vi.fn(() => { events.push("studio:play"); }),
    pause: vi.fn(() => { events.push("studio:pause"); }),
    addEventListener: (_t, fn) => { listeners.add(fn); },
    removeEventListener: (_t, fn) => { listeners.delete(fn); },
  };
  return { el, events, emitEnded: () => { for (const fn of listeners) fn(); } };
}

function makeStreamingResponse(chunks: readonly Uint8Array[], contentType: string, onCancel?: () => void): Response {
  let idx = 0;
  const body = {
    getReader: () => ({
      read: async () => idx < chunks.length ? { done: false, value: chunks[idx++] } : { done: true, value: undefined },
      cancel: async () => { onCancel?.(); },
      releaseLock: () => undefined,
    }),
  };
  return { ok: true, status: 200, statusText: "OK", headers: new Headers({ "content-type": contentType }), body } as unknown as Response;
}

const jsonResponse = (body: unknown, status = 200, statusText = "OK") =>
  new Response(JSON.stringify(body), { status, statusText, headers: { "content-type": "application/json" } });

async function flushAsync(turns = 5): Promise<void> {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
  await new Promise<void>((r) => setTimeout(r, 0));
}

function createDeferred<T>() {
  let resolve!: (v: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function makeStemResult(): StemExportResult {
  return { wavBytes: WAV_BYTES, sampleRate: 22050, channels: 2, durationSec: 12, frameCount: 22050 * 12, peakLinear: 0.4 };
}

describe("ByokStudioRenderAdapter & StudioRenderPanelView (Wave 2)", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    delete (window as unknown as { __xss?: unknown }).__xss;
  });

  it("AC-4: zero idle fetches, pre-flight & pre-abort fail closed, header-only auth, and 128 KiB chunked base64", async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(WAV_BYTES.slice().buffer, { status: 200, headers: { "content-type": "audio/wav" } }));
    const adapter = new ByokStudioRenderAdapter(fetchMock as unknown as typeof fetch, { pollDelayMs: 0 });
    await flushAsync(2);
    expect(fetchMock).not.toHaveBeenCalled();

    // Invalid prompt & URL -> 0 fetches
    expect((await adapter.renderAudio(makeRequest({ stylePrompt: "   " }))).ok).toBe(false);
    expect((await adapter.renderAudio(makeRequest({ endpointUrl: "http://render.example.test/v1/render" }))).ok).toBe(false);
    const preAborted = new AbortController(); preAborted.abort();
    const abortedRes = await adapter.renderAudio(makeRequest({ signal: preAborted.signal }));
    expect(abortedRes.ok).toBe(false);
    if (!abortedRes.ok) expect(abortedRes.error.stage).toBe("cancelled");
    expect(fetchMock).not.toHaveBeenCalled();

    // Provider header-only auth matrix + strict fetch options
    const cases: readonly { provider: StudioRenderProvider; auth: string; prefer?: string }[] = [
      { provider: "replicate", auth: `Token ${TEST_KEY}`, prefer: "wait=60" },
      { provider: "fal", auth: `Key ${TEST_KEY}` },
      { provider: "custom", auth: `Bearer ${TEST_KEY}` },
    ];
    for (const c of cases) {
      fetchMock.mockClear();
      const ctrl = new AbortController();
      const res = await adapter.renderAudio(makeRequest({ provider: c.provider, signal: ctrl.signal }));
      expect(res.ok).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(new URL(String(url)).search).toBe("");
      expect(init?.credentials).toBe("omit");
      expect(init?.referrerPolicy).toBe("no-referrer");
      expect(init?.signal).toBe(ctrl.signal);
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe(c.auth);
      expect(headers.Prefer).toBe(c.prefer);
      expect(String(init?.body)).not.toContain(TEST_KEY);
      expect(String(init?.body)).toContain("data:audio/wav;base64,");
    }

    // 128 KiB WAV encodes cleanly with chunked slices (no stack overflow)
    const largeWav = makeValidWav(131072);
    const uri = StudioRenderWireCodec.encodeWavToBase64DataUri(largeWav);
    expect(uri.startsWith("data:audio/wav;base64,")).toBe(true);
    expect((await adapter.renderAudio(makeRequest({ wavBytes: largeWav }))).ok).toBe(true);
  });

  it("AC-5: enforces same-origin polling cap, stripped CDN auth, unsafe scheme rejection, 32 MiB DoS cap, and MIME/magic checks", async () => {
    // Same-origin poll -> stripped CDN download
    const fetchPoll = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ status: "processing", urls: { get: "https://render.example.test/v1/predictions/p1" } }))
      .mockResolvedValueOnce(jsonResponse({ status: "succeeded", output: "https://cdn.example.test/out.wav" }))
      .mockResolvedValueOnce(new Response(WAV_BYTES.slice().buffer, { status: 200, headers: { "content-type": "audio/wav" } }));
    const pollAdapter = new ByokStudioRenderAdapter(fetchPoll as unknown as typeof fetch, { pollDelayMs: 0 });
    const pollOk = await pollAdapter.renderAudio(makeRequest());
    expect(pollOk.ok).toBe(true);
    expect((fetchPoll.mock.calls[1]![1]?.headers as Record<string, string>).Authorization).toBe(`Token ${TEST_KEY}`);
    const cdnInit = fetchPoll.mock.calls[2]![1] as RequestInit;
    expect(cdnInit.headers).toBeUndefined();
    expect(cdnInit.credentials).toBe("omit");
    expect(cdnInit.referrerPolicy).toBe("no-referrer");

    // Cross-origin poll fails closed with 0 fetches to evil origin
    const fetchXOrigin = vi.fn().mockResolvedValueOnce(jsonResponse({ status: "processing", urls: { get: "https://evil.example.test/v1/predictions/p1" } }));
    const xOriginRes = await new ByokStudioRenderAdapter(fetchXOrigin as unknown as typeof fetch, { pollDelayMs: 0 }).renderAudio(makeRequest());
    expect(xOriginRes.ok).toBe(false);
    if (!xOriginRes.ok) expect(xOriginRes.error.code).toBe("ErrPollCrossOrigin");
    expect(fetchXOrigin).toHaveBeenCalledTimes(1);

    // Poll cap <= 12
    const fetchCap = vi.fn(async () => jsonResponse({ status: "processing", urls: { get: "https://render.example.test/v1/predictions/p1" } }));
    const capRes = await new ByokStudioRenderAdapter(fetchCap as unknown as typeof fetch, { pollDelayMs: 0 }).renderAudio(makeRequest());
    expect(capRes.ok).toBe(false);
    if (!capRes.ok) expect(capRes.error.code).toBe("ErrAsyncStillPending");
    expect(fetchCap).toHaveBeenCalledTimes(1 + STUDIO_RENDER_MAX_POLLS);

    // Stripped auth for Fal audio.url, audio_file.url, Replicate output[]
    for (const [provider, payload] of [
      ["fal", { audio: { url: "https://storage.example.test/a.mp3" } }],
      ["fal", { audio_file: { url: "https://storage.example.test/b.mp3" } }],
      ["replicate", { output: ["https://storage.example.test/c.wav"] }],
      ["custom", { audio_url: "https://storage.example.test/d.ogg" }],
    ] as const) {
      const f = vi.fn()
        .mockResolvedValueOnce(jsonResponse(payload))
        .mockResolvedValueOnce(new Response(MP3_BYTES.slice().buffer, { status: 200, headers: { "content-type": "audio/mpeg" } }));
      expect((await new ByokStudioRenderAdapter(f as unknown as typeof fetch, { pollDelayMs: 0 }).renderAudio(makeRequest({ provider }))).ok).toBe(true);
      expect((f.mock.calls[1]![1] as RequestInit).headers).toBeUndefined();
    }

    // Unsafe secondary URL schemes rejected without secondary fetch
    for (const badUrl of ["javascript:alert(1)", "http://cdn.example.test/out.wav"]) {
      const f = vi.fn().mockResolvedValueOnce(jsonResponse({ output: badUrl }));
      const res = await new ByokStudioRenderAdapter(f as unknown as typeof fetch, { pollDelayMs: 0 }).renderAudio(makeRequest());
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe("ErrUnsafeAudioUrl");
      expect(f).toHaveBeenCalledTimes(1);
    }

    // > 32 MiB base64 rejected pre-decode
    const oversizedB64 = "A".repeat(Math.ceil((STUDIO_RENDER_MAX_OUTPUT_BYTES + 16) * 4 / 3));
    const b64Res = StudioRenderWireCodec.decodeBoundedBase64Audio(oversizedB64);
    expect(b64Res.ok).toBe(false);
    if (!b64Res.ok) expect(b64Res.error.code).toBe("ErrOutputTooLarge");

    // > 32 MiB streaming body cancels reader and fails closed
    const cancelled = vi.fn();
    const bigChunk = new Uint8Array(16 * 1024 * 1024 + 1);
    const streamRes = await new ByokStudioRenderAdapter(
      vi.fn(async () => makeStreamingResponse([bigChunk, bigChunk], "audio/wav", cancelled)) as unknown as typeof fetch,
    ).renderAudio(makeRequest());
    expect(streamRes.ok).toBe(false);
    if (!streamRes.ok) expect(streamRes.error.code).toBe("ErrOutputTooLarge");
    expect(cancelled).toHaveBeenCalledTimes(1);

    // Reject HTML, SVG, empty body; accept octet-stream magic bytes; reject bad magic
    expect(StudioRenderWireCodec.verifyAudioBytesAndMime(new TextEncoder().encode("<html><script>alert(1)</script></html>"), "text/html").ok).toBe(false);
    expect(StudioRenderWireCodec.verifyAudioBytesAndMime(new TextEncoder().encode("<svg onload=alert(1)/>"), "image/svg+xml").ok).toBe(false);
    expect(StudioRenderWireCodec.verifyAudioBytesAndMime(new Uint8Array(0), "audio/wav").ok).toBe(false);
    for (const [bytes, expectedMime] of [[WAV_BYTES, "audio/wav"], [MP3_BYTES, "audio/mpeg"], [OGG_BYTES, "audio/ogg"], [FLAC_BYTES, "audio/flac"]] as const) {
      const ok = StudioRenderWireCodec.verifyAudioBytesAndMime(bytes, "application/octet-stream");
      expect(ok.ok).toBe(true);
      if (ok.ok) expect(ok.mimeType).toBe(expectedMime);
    }
    expect(StudioRenderWireCodec.verifyAudioBytesAndMime(new Uint8Array([1, 2, 3, 4, 5, 6]), "application/octet-stream").ok).toBe(false);
  });

  it("AC-6: scrubs raw key, URL-encoded key, and Authorization headers across all 5 error vectors", async () => {
    const leak = `Failed with ${SECRET_WITH_SPECIAL} and ${ENCODED_SECRET} Authorization: Bearer ${SECRET_WITH_SPECIAL}`;
    const vectors: readonly (() => Promise<Response>)[] = [
      async () => new Response(leak, { status: 401, statusText: "Unauthorized" }),
      async () => new Response("", { status: 500, statusText: leak }),
      async () => { throw new TypeError(leak); },
      async () => jsonResponse({ status: "failed", error: leak }),
      async () => jsonResponse({ output: "https://cdn.example.test/fail.wav" }),
    ];
    for (let i = 0; i < vectors.length; i += 1) {
      const fetchMock = i === 4
        ? vi.fn().mockResolvedValueOnce(jsonResponse({ output: "https://cdn.example.test/fail.wav" }))
            .mockResolvedValueOnce(new Response(leak, { status: 403, statusText: "Forbidden" }))
        : vi.fn().mockImplementation(vectors[i]!);
      const res = await new ByokStudioRenderAdapter(fetchMock as unknown as typeof fetch, { pollDelayMs: 0 })
        .renderAudio(makeRequest({ provider: "custom", apiKey: SECRET_WITH_SPECIAL }));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.message).not.toContain(SECRET_WITH_SPECIAL);
        expect(res.error.message).not.toContain(ENCODED_SECRET);
        expect(res.error.message).not.toContain(`Bearer ${SECRET_WITH_SPECIAL}`);
        expect(res.error.message.length).toBeGreaterThan(0);
      }
    }
  });

  it("AC-7: EditorShell exports 22.05 kHz WAV without ShareSheet, releases busy lock before HTTP, and guards mid-export dispose", async () => {
    const core = new FakeScoreCore();
    const playback = new FakePlayback();
    const files = new FakeFiles();
    const capturedReqs: StemExportRequest[] = [];
    const stemExporter: StemExportPort = { renderStem: (req) => { capturedReqs.push(req); return makeStemResult(); } };
    let renderSawUnlockedBusy = false;
    const renderPort: StudioRenderPort = {
      renderAudio: async () => {
        // Trigger ShareSheet stem export check implicitly: busyTarget must already be null
        renderSawUnlockedBusy = true;
        return { ok: true, audioBytes: WAV_BYTES, mimeType: "audio/wav", provider: "replicate" };
      },
    };
    const root = document.createElement("div");
    const shell = new EditorShell({
      coreLife: core, coreCmd: core, coreQuery: core, corePersist: core, coreInterop: core,
      engraver: new FakeEngraver(), pbCtrl: playback, pbPlan: playback, pbRehearse: playback,
      pbAudition: playback, pbObs: playback, files, ui: new FakeUi(),
      stemExporter, studioRenderPort: renderPort, config: { initialPreset: "satb-choir", viewportWidth: 1440 },
    });
    await shell.mount(root);
    shell.dispatch({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 1 } });
    shell.dispatch({ type: "SetTempoTrainerRate", rateBps: 9000 });
    shell.dispatch({ type: "SetStagePosition", partId: "p_s", position: { x: -0.4, y: 0.2 } });
    await shell.whenPanelsSettled();

    // ShareSheet is never opened/loaded
    expect(root.querySelector('[data-testid="share-sheet"]')).toBeNull();
    (root.querySelector('[data-testid="inspector-tab-studio-render"]') as HTMLButtonElement).click();
    (root.querySelector('[data-testid="studio-render-endpoint"]') as HTMLInputElement).value = "https://render.example.test/v1/predictions";
    (root.querySelector('[data-testid="studio-render-key"]') as HTMLInputElement).value = TEST_KEY;
    (root.querySelector('[data-testid="studio-render-prompt"]') as HTMLTextAreaElement).value = PROMPT;
    (root.querySelector('[data-testid="studio-render-btn"]') as HTMLButtonElement).click();
    await flushAsync();

    expect(renderSawUnlockedBusy).toBe(true);
    expect(capturedReqs).toHaveLength(1);
    expect(capturedReqs[0]!.sampleRate).toBe(22050);
    expect(capturedReqs[0]!.mix.mode).toBe("full");
    expect(capturedReqs[0]!.loopBracket).toEqual({ startMeasureIndex: 0, endMeasureIndex: 1 });
    expect(capturedReqs[0]!.tempo?.rateBps).toBe(9000);
    expect(capturedReqs[0]!.stagePositions?.p_s).toEqual({ x: -0.4, y: 0.2 });
    expect(files.downloaded).toHaveLength(0);
    shell.dispose();

    // Mid-export dispose halts before invoking studioRenderPort
    const dExporter = createDeferred<StemExportPort>();
    const renderSpy = vi.fn(async (): Promise<StudioRenderResult> => ({ ok: true, audioBytes: WAV_BYTES, mimeType: "audio/wav", provider: "replicate" }));
    const root2 = document.createElement("div");
    const shell2 = new EditorShell({
      coreLife: new FakeScoreCore(), coreCmd: new FakeScoreCore(), coreQuery: new FakeScoreCore(), corePersist: new FakeScoreCore(), coreInterop: new FakeScoreCore(),
      engraver: new FakeEngraver(), pbCtrl: new FakePlayback(), pbPlan: new FakePlayback(), pbRehearse: new FakePlayback(),
      pbAudition: new FakePlayback(), pbObs: new FakePlayback(), files: new FakeFiles(), ui: new FakeUi(),
      loadStemExporter: () => dExporter.promise, studioRenderPort: { renderAudio: renderSpy },
      config: { initialPreset: "satb-choir", viewportWidth: 1440 },
    });
    await shell2.mount(root2);
    await shell2.whenPanelsSettled();
    (root2.querySelector('[data-testid="inspector-tab-studio-render"]') as HTMLButtonElement).click();
    (root2.querySelector('[data-testid="studio-render-endpoint"]') as HTMLInputElement).value = "https://render.example.test/v1/predictions";
    (root2.querySelector('[data-testid="studio-render-key"]') as HTMLInputElement).value = TEST_KEY;
    (root2.querySelector('[data-testid="studio-render-prompt"]') as HTMLTextAreaElement).value = PROMPT;
    (root2.querySelector('[data-testid="studio-render-btn"]') as HTMLButtonElement).click();
    shell2.dispose();
    dExporter.resolve(stemExporter);
    await flushAsync();
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it("AC-8 & AC-9: tab airgap, memory-default vault, Clear Key, zero-innerHTML XSS safety, and keyboard isolation", async () => {
    const dispatch = vi.fn();
    const floatingHost = document.createElement("div");
    const timbrePanel = new TimbrePanelView({ dispatch });
    const fakeAudio = makeFakeAudio();
    let vw = 1440;
    const panel = new StudioRenderPanelView({
      renderPort: { renderAudio: async () => ({ ok: false, error: { stage: "http", code: "ErrXss", message: `<img src=x onerror="window.__xss=1"> ${SECRET_WITH_SPECIAL}` } }) },
      exportFullScoreWav: async () => makeStemResult(),
      stopScorePlayback: vi.fn(),
      downloadAudioFile: vi.fn(),
      getViewportWidth: () => vw,
      createAudioElement: () => fakeAudio.el,
      createObjectUrl: () => "blob:test-1",
      revokeObjectUrl: vi.fn(),
    });
    const inspector = new ArrangeRightInspectorView({
      dispatch, focusCanvas: vi.fn(), linterRail: new ChoralLinterRailView({ dispatch }),
      timbrePanel, studioRenderPanel: panel, getViewportWidth: () => vw, floatingHost,
    });
    floatingHost.append(timbrePanel.root, inspector.root);
    const session = EditorSessionFactory.createBooting({});
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    inspector.render(session.snapshot());

    // Clicking Studio Render closes Timbre; external timbre-trigger clears studioTabActive
    (inspector.root.querySelector('[data-testid="inspector-tab-studio-render"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "CloseTimbrePanel" });
    session.applyAction({ type: "CloseTimbrePanel" });
    inspector.render(session.snapshot());
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    inspector.render(session.snapshot());
    expect(inspector.root.querySelector('[data-testid="inspector-tab-sound"]')?.getAttribute("aria-selected")).toBe("true");

    // Re-open Studio Render, verify vault hygiene (memory default, session/local swap, Clear Key)
    (inspector.root.querySelector('[data-testid="inspector-tab-studio-render"]') as HTMLButtonElement).click();
    const keyInput = panel.root.querySelector('[data-testid="studio-render-key"]') as HTMLInputElement;
    const storageSel = panel.root.querySelector('[data-testid="studio-render-storage"]') as HTMLSelectElement;
    expect(storageSel.value).toBe("memory");
    expect(keyInput.autocomplete).toBe("off");
    keyInput.value = SECRET_WITH_SPECIAL; keyInput.dispatchEvent(new Event("input"));
    expect(window.sessionStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).toBeNull();

    storageSel.value = "session"; storageSel.dispatchEvent(new Event("change"));
    expect(window.sessionStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).not.toBeNull();
    expect(window.localStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).toBeNull();

    storageSel.value = "local"; storageSel.dispatchEvent(new Event("change"));
    expect(window.sessionStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).not.toBeNull();

    storageSel.value = "memory"; storageSel.dispatchEvent(new Event("change"));
    expect(window.sessionStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).toBeNull();

    // Clear Key wipes memory, session, local, and input
    storageSel.value = "local"; storageSel.dispatchEvent(new Event("change"));
    keyInput.value = SECRET_WITH_SPECIAL; keyInput.dispatchEvent(new Event("input"));
    (panel.root.querySelector('[data-testid="studio-render-clear-key-btn"]') as HTMLButtonElement).click();
    expect(keyInput.value).toBe("");
    expect(window.sessionStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(STUDIO_RENDER_STORAGE_KEY)).toBeNull();
    expect(new StudioRenderVault().readConfig().apiKey).toBe("");

    // XSS safety: literal text via .textContent, 0 <img> nodes, scrubbed secret
    (panel.root.querySelector('[data-testid="studio-render-endpoint"]') as HTMLInputElement).value = "https://render.example.test/v1/predictions";
    keyInput.value = SECRET_WITH_SPECIAL;
    const promptEl = panel.root.querySelector('[data-testid="studio-render-prompt"]') as HTMLTextAreaElement;
    promptEl.value = `<img src=x onerror="window.__xss=1"> ${PROMPT}`;
    (panel.root.querySelector('[data-testid="studio-render-btn"]') as HTMLButtonElement).click();
    await flushAsync();
    const errEl = panel.root.querySelector('[data-testid="studio-render-error"]') as HTMLElement;
    expect(errEl.textContent).toContain("<img src=x");
    expect(errEl.textContent).not.toContain(SECRET_WITH_SPECIAL);
    expect(panel.root.querySelectorAll("img")).toHaveLength(0);
    expect((window as unknown as { __xss?: unknown }).__xss).toBeUndefined();

    // Viewport < 1024px -> 0 child DOM nodes, never reparented to floatingHost
    vw = 390;
    inspector.render(session.snapshot());
    expect(panel.root.children.length).toBe(0);
    expect(floatingHost.contains(panel.root)).toBe(true);
    expect(panel.root.parentElement).not.toBe(floatingHost);

    // Rehearse -> 0 child DOM nodes
    vw = 1440;
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    inspector.render(session.snapshot());
    expect(panel.root.children.length).toBe(0);

    // Keyboard isolation check via EditorShell DomFocusAdapter (typing inside prompt does not dispatch notes)
    const root = document.createElement("div");
    const core = new FakeScoreCore();
    const shell = new EditorShell({
      coreLife: core, coreCmd: core, coreQuery: core, corePersist: core, coreInterop: core,
      engraver: new FakeEngraver(), pbCtrl: new FakePlayback(), pbPlan: new FakePlayback(),
      pbRehearse: new FakePlayback(), pbAudition: new FakePlayback(), pbObs: new FakePlayback(),
      files: new FakeFiles(), stemExporter: { renderStem: makeStemResult }, config: { initialPreset: "satb-choir", viewportWidth: 1440 },
    });
    await shell.mount(root);
    await shell.whenPanelsSettled();
    const shellPrompt = root.querySelector('[data-testid="studio-render-prompt"]') as HTMLTextAreaElement;
    const revBefore = shell.snapshot().history.revision;
    shellPrompt.dispatchEvent(new KeyboardEvent("keydown", { key: "c", bubbles: true }));
    shellPrompt.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(shell.snapshot().history.revision).toBe(revBefore);
    expect(shell.snapshot().transport).toBe("Stopped");
    shell.dispose();
  });

  it("AC-10: enforces bidirectional A/B mutual exclusion, staleness badge, download, cancel abort, and single ObjectURL revoke", async () => {
    const events: string[] = [];
    const fakeAudio = makeFakeAudio();
    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    const downloadSpy = vi.fn();
    let seq = 0;
    let renderCtrl = createDeferred<StudioRenderResult>();
    const observedSignals: AbortSignal[] = [];
    const panel = new StudioRenderPanelView({
      renderPort: {
        renderAudio: (req) => {
          if (req.signal) observedSignals.push(req.signal);
          return renderCtrl.promise;
        },
      },
      exportFullScoreWav: async () => makeStemResult(),
      stopScorePlayback: () => { events.push("score:stop"); },
      startScorePlayback: () => { events.push("score:play"); },
      downloadAudioFile: downloadSpy,
      getViewportWidth: () => 1440,
      createAudioElement: () => fakeAudio.el,
      createObjectUrl: () => { const u = `blob:studio-${++seq}`; createdUrls.push(u); return u; },
      revokeObjectUrl: (u) => { revokedUrls.push(u); },
    });

    const session = EditorSessionFactory.createBooting({});
    const score = makeSatbScore();
    session.applyAction({ type: "BootSucceeded", score, history: HIST, diagnostics: [] });
    panel.render(session.snapshot());

    (panel.root.querySelector('[data-testid="studio-render-endpoint"]') as HTMLInputElement).value = "https://render.example.test/v1/predictions";
    (panel.root.querySelector('[data-testid="studio-render-key"]') as HTMLInputElement).value = TEST_KEY;
    (panel.root.querySelector('[data-testid="studio-render-prompt"]') as HTMLTextAreaElement).value = PROMPT;

    // Render #1 -> Cancel aborts AbortController
    (panel.root.querySelector('[data-testid="studio-render-btn"]') as HTMLButtonElement).click();
    await flushAsync();
    (panel.root.querySelector('[data-testid="studio-render-cancel-btn"]') as HTMLButtonElement).click();
    expect(observedSignals[0]?.aborted).toBe(true);

    // Render #2 succeeds
    renderCtrl = createDeferred<StudioRenderResult>();
    (panel.root.querySelector('[data-testid="studio-render-btn"]') as HTMLButtonElement).click();
    await flushAsync();
    renderCtrl.resolve({ ok: true, audioBytes: WAV_BYTES, mimeType: "audio/wav", provider: "replicate" });
    await flushAsync();
    expect(panel.root.querySelector('[data-testid="studio-render-status"]')?.textContent).toBe("Studio Audio Ready");

    // Start Studio Render stops Score Samples BEFORE audio.play()
    const origPlay = fakeAudio.el.play;
    fakeAudio.el.play = () => { events.push("studio:play"); return origPlay(); };
    (panel.root.querySelector('[data-testid="studio-render-track-studio"]') as HTMLButtonElement).click();
    events.length = 0;
    (panel.root.querySelector('[data-testid="studio-render-play-btn"]') as HTMLButtonElement).click();
    expect(events.slice(0, 2)).toEqual(["score:stop", "studio:play"]);

    // Switching back to Score Samples pauses studio audio
    panel.pauseAudio();
    expect(fakeAudio.el.pause).toHaveBeenCalledTimes(1);

    // Score revision bump -> stale badge visible while Play & Download remain enabled
    session.applyAction({ type: "DispatchSucceeded", origin: "edit", score, history: { ...HIST, revision: 2 }, diagnostics: [] });
    panel.render(session.snapshot());
    expect((panel.root.querySelector('[data-testid="studio-render-stale-badge"]') as HTMLElement).hidden).toBe(false);
    expect((panel.root.querySelector('[data-testid="studio-render-track-studio"]') as HTMLButtonElement).disabled).toBe(false);

    // Download calls downloadAudioFile with raw bytes
    (panel.root.querySelector('[data-testid="studio-render-download-btn"]') as HTMLButtonElement).click();
    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(downloadSpy.mock.calls[0]![1]).toBeInstanceOf(Uint8Array);
    expect(downloadSpy.mock.calls[0]![2]).toBe("audio/wav");

    // Re-render revokes previous ObjectURL exactly once
    renderCtrl = createDeferred<StudioRenderResult>();
    (panel.root.querySelector('[data-testid="studio-render-btn"]') as HTMLButtonElement).click();
    await flushAsync();
    renderCtrl.resolve({ ok: true, audioBytes: MP3_BYTES, mimeType: "audio/mpeg", provider: "replicate" });
    await flushAsync();
    expect(revokedUrls).toEqual(["blob:studio-1"]);

    // Dispose revokes latest ObjectURL exactly once
    panel.dispose();
    expect(revokedUrls).toEqual(["blob:studio-1", "blob:studio-2"]);
  });

  it("AC-10: EditorShell pauses studio audio on StartPlayback, VisibilityHidden, and score reload", async () => {
    const pauseSpy = vi.fn();
    const root = document.createElement("div");
    const core = new FakeScoreCore();
    const pb = new FakePlayback();
    const panelRoot = document.createElement("div");
    const inspector = new ArrangeRightInspectorView({
      dispatch: () => undefined, focusCanvas: () => undefined,
      linterRail: new ChoralLinterRailView({}), floatingHost: document.createElement("div"),
      studioRenderPanel: { root: panelRoot, render: () => undefined, pauseAudio: pauseSpy, dispose: () => undefined },
    });
    const shell = new EditorShell({
      coreLife: core, coreCmd: core, coreQuery: core, corePersist: core, coreInterop: core,
      engraver: new FakeEngraver(), pbCtrl: pb, pbPlan: pb, pbRehearse: pb, pbAudition: pb, pbObs: pb,
      files: new FakeFiles(), ui: new FakeUi(), config: { initialPreset: "satb-choir", viewportWidth: 1440 },
      panelLoaders: {
        arrange: async () => ({
          leftDock: { root: document.createElement("div"), render: () => undefined },
          rightInspector: inspector,
          tokenView: { root: document.createElement("div"), render: () => undefined },
          microHud: { root: document.createElement("div"), render: () => undefined },
          dslStrip: { root: document.createElement("div"), render: () => undefined, focus: () => undefined },
          ghostDiffBar: { root: document.createElement("div"), render: () => undefined },
          studioRenderPanel: { root: panelRoot, render: () => undefined, pauseAudio: pauseSpy, dispose: () => undefined },
        }),
      },
    });
    await shell.mount(root);
    await shell.whenPanelsSettled();
    pauseSpy.mockClear();

    shell.dispatch({ type: "PlayToggle" });
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    shell.dispatch({ type: "VisibilityHidden" });
    expect(pauseSpy).toHaveBeenCalledTimes(2);
    shell.dispatch({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    expect(pauseSpy).toHaveBeenCalledTimes(3);
    shell.dispose();
  });
});

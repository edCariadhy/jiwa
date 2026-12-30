// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  HistoryMeta,
  McpScoreBridgePort,
  McpToolResult,
  PlaybackPlan,
  RenderedScore,
  RulePackSummary,
  ScoreDTO,
} from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { OverlayProjector } from "../../domain/overlayProjector";
import { AgentBridgeModalView, ByokKeyVault } from "../agentBridgeModalView";
import { BarReviewOverlayView } from "../barReviewOverlayView";
import { BrowserAgentBridgeAdapter } from "../browserAgentBridgeAdapter";
import { BrowserBarReviewStore } from "../browserBarReviewStore";
import { ByokComposeAdapter, ByokWireCodec } from "../byokComposeAdapter";
import { GhostDiffBarView } from "../ghostDiffBarView";
import { SheetViewport } from "../sheetViewport";
import { SvgOverlayRenderer } from "../svgOverlayRenderer";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };
const CHORAL_PACK: RulePackSummary = { id: "choral", name: "Choral (SATB)", builtIn: true };
const CUSTOM_PACK: RulePackSummary = { id: "my-custom", name: "Custom", builtIn: false };

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Test Hymn", composer: "Composer" },
    measureMap: [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 100 },
      },
    ],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [
          {
            staffId: "s_s",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_s1",
                    events: [
                      { eventId: "e_s1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "G", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    spans: [],
  };
}

function makePlan(): PlaybackPlan {
  return {
    scoreRevision: 1,
    tempoBpm: 100,
    totalDurationBeat: { num: 1, den: 1 },
    totalDurationSec: 2.4,
    events: [],
    playheadSpans: [],
    measureSpans: [],
  };
}

function makeRendered(pagesCount = 1): RenderedScore {
  const pages = Array.from({ length: pagesCount }, (_, i) => ({
    pageIndex: i,
    viewBox: "0 0 1000 400",
    width: 1000,
    height: 400,
    svgMarkup: "<svg></svg>",
  }));
  return {
    pages,
    events: new Map([
      [
        "e_s1",
        {
          eventId: "e_s1",
          partId: "p_s",
          staffId: "s_s",
          voiceId: "v_s1",
          measureId: "m1",
          staffN: 1,
          layerN: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 100, y: 40, width: 20, height: 30 },
          anchorX: 110,
          noteheadCenterY: 55,
          staffTop: 40,
          staffBottom: 80,
        },
      ],
    ]),
    measures: new Map([
      [
        "m1",
        {
          measureId: "m1",
          measureNumber: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 50, y: 40, width: 300, height: 120 },
          contentStartX: 80,
          contentEndX: 350,
          mNumBBox: { x: 50, y: 20, width: 20, height: 14 },
          staffTop: 40,
          staffBottom: 160,
        },
      ],
    ]),
    staves: [
      {
        partId: "p_s",
        staffId: "s_s",
        staffN: 1,
        pageIndex: 0,
        systemIndex: 0,
        staffTop: 40,
        staffBottom: 80,
        leftX: 50,
        rightX: 350,
      },
    ],
    systems: [{ pageIndex: 0, systemIndex: 0, bbox: { x: 50, y: 40, width: 300, height: 120 }, firstMeasureId: "m1", lastMeasureId: "m1" }],
    staffNByStaffId: new Map([["s_s", 1]]),
    renderDurationMs: 2,
  };
}

function makeFakeMcp(): {
  mcp: McpScoreBridgePort;
  dispatchPackCalls: (string | undefined)[];
  lintOptsCalls: ({ readonly pack?: string; readonly customJson?: string } | undefined)[];
} {
  const dispatchPackCalls: (string | undefined)[] = [];
  const lintOptsCalls: ({ readonly pack?: string; readonly customJson?: string } | undefined)[] = [];
  const score = makeScore();

  const mcp: McpScoreBridgePort = {
    validateScore: () => ({
      ok: true,
      data: {
        valid: true,
        schemaVersion: "2.0",
        title: score.metadata.title,
        composer: score.metadata.composer,
        partCount: 1,
        measureCount: 1,
        tempoBpm: 100,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        parts: [],
      },
    }),
    dispatchCommands: (s, _cmds, pack) => {
      dispatchPackCalls.push(pack);
      return {
        ok: true,
        data: {
          score: s,
          changed: true,
          appliedCount: 1,
          affectedMeasureIds: ["m1"],
          createdEventIds: ["e_s2"],
          diagnostics: [],
        },
      };
    },
    lintScore: (_s, opts) => {
      lintOptsCalls.push(opts);
      return {
        ok: true,
        data: { packId: opts?.pack ?? "custom", packName: "Pack", builtIn: !opts?.customJson, diagnosticCount: 0, diagnostics: [] },
      };
    },
    compilePlayback: (): McpToolResult<PlaybackPlan> => ({ ok: true, data: makePlan() }),
  };

  return { mcp, dispatchPackCalls, lintOptsCalls };
}

describe("BYO-Agent UI Adapters (UI6)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("frames all 3 BYOK protocols securely, enforces endpoint allowlist, and scrubs secrets on error", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const adapter = new ByokComposeAdapter(fetchSpy);
    expect(fetchSpy).toHaveBeenCalledTimes(0);

    // Rejects non-https remote URLs
    const badScheme = ByokWireCodec.buildRequest("hi", {
      protocol: "openai-compatible",
      endpointUrl: "http://remote.example/v1/chat",
      model: "m",
      apiKey: "secret-key-1234",
      storageMode: "memory",
    });
    expect(badScheme.ok).toBe(false);

    // Allows loopback http:// without key
    const localReq = ByokWireCodec.buildRequest("hi", {
      protocol: "openai-compatible",
      endpointUrl: "http://localhost:11434/v1/chat/completions",
      model: "local-m",
      apiKey: "",
      storageMode: "memory",
    });
    expect(localReq.ok).toBe(true);

    // Gemini uses x-goog-api-key header, NEVER query param
    const gemReq = ByokWireCodec.buildRequest("hi", {
      protocol: "gemini",
      endpointUrl: "https://provider.example/v1/generate",
      model: "gem-m",
      apiKey: "test-token-9999",
      storageMode: "memory",
    });
    expect(gemReq.ok).toBe(true);
    if (gemReq.ok) {
      expect(gemReq.request.url).not.toContain("key=");
      expect(gemReq.request.headers["x-goog-api-key"]).toBe("test-token-9999");
      expect(gemReq.request.credentials).toBe("omit");
      expect(gemReq.request.referrerPolicy).toBe("no-referrer");
    }

    // Anthropic framing
    const antReq = ByokWireCodec.buildRequest("hi", {
      protocol: "anthropic",
      endpointUrl: "https://provider.example/v1/messages",
      model: "ant-m",
      apiKey: "test-token-8888",
      storageMode: "memory",
    });
    expect(antReq.ok).toBe(true);
    if (antReq.ok) {
      expect(antReq.request.headers["x-api-key"]).toBe("test-token-8888");
      expect(antReq.request.headers["anthropic-version"]).toBe("2023-06-01");
    }

    // Response extractors
    expect(
      ByokWireCodec.extractReplyText("openai-compatible", { choices: [{ message: { content: "[]" } }] }),
    ).toEqual({ ok: true, replyText: "[]" });
    expect(
      ByokWireCodec.extractReplyText("gemini", { candidates: [{ content: { parts: [{ text: "[]" }] } }] }),
    ).toEqual({ ok: true, replyText: "[]" });
    expect(ByokWireCodec.extractReplyText("anthropic", { content: [{ text: "[]" }] })).toEqual({
      ok: true,
      replyText: "[]",
    });

    // CORS TypeError scrubs secret bytes
    fetchSpy.mockRejectedValueOnce(new TypeError("Failed to fetch with test-secret-4321"));
    const corsErr = await adapter.compose({
      promptText: "hi",
      config: {
        protocol: "openai-compatible",
        endpointUrl: "https://provider.example/v1/chat",
        model: "m",
        apiKey: "test-secret-4321",
        storageMode: "memory",
      },
    });
    expect(corsErr.ok).toBe(false);
    if (!corsErr.ok) {
      expect(corsErr.error.message).not.toContain("test-secret-4321");
      expect(corsErr.error.message).toContain("[REDACTED]");
    }

    // AbortSignal cancellation
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    fetchSpy.mockRejectedValueOnce(abortErr);
    const aborted = await adapter.compose({
      promptText: "hi",
      config: {
        protocol: "openai-compatible",
        endpointUrl: "https://provider.example/v1/chat",
        model: "m",
        apiKey: "test-secret-4321",
        storageMode: "memory",
      },
    });
    expect(aborted.ok).toBe(false);
    if (!aborted.ok) expect(aborted.error.code).toBe("ErrByokAborted");
  });

  it("ByokKeyVault defaults to memory and clearKey wipes memory and opted-in storage", () => {
    const vault = new ByokKeyVault();
    expect(vault.readConfig().storageMode).toBe("memory");
    vault.updateConfig({ apiKey: "mem-key-1234", endpointUrl: "https://provider.example", model: "m" });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(JSON.stringify(vault.toSanitizedSummary())).not.toContain("mem-key-1234");

    vault.updateConfig({ storageMode: "local" });
    expect(window.localStorage.length).toBe(1);

    vault.clearKey();
    expect(vault.readConfig().apiKey).toBe("");
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("BrowserAgentBridgeAdapter routes custom rule pack via dispatch('none') + lintScore({ customJson })", () => {
    const { mcp, dispatchPackCalls, lintOptsCalls } = makeFakeMcp();
    const bridge = new BrowserAgentBridgeAdapter(mcp);
    const score = makeScore();

    const customRes = bridge.validateReply({
      currentScore: score,
      proposal: { kind: "commands", commands: [{ type: "SetTempo", bpm: 120 }] },
      activeRulePack: CUSTOM_PACK,
      customRulePackJson: '{"id":"my-custom","ranges":{}}',
    });
    expect(customRes.ok).toBe(true);
    expect(dispatchPackCalls).toEqual(["none"]);
    expect(lintOptsCalls).toEqual([{ customJson: '{"id":"my-custom","ranges":{}}' }]);

    const fullRes = bridge.validateReply({
      currentScore: score,
      proposal: { kind: "full-score", scoreJson: JSON.stringify(score), score },
      activeRulePack: CHORAL_PACK,
    });
    expect(fullRes.ok).toBe(true);
    expect(bridge.compileProposedPlayback(score).ok).toBe(true);
  });

  it("AgentBridgeModalView updates preview on clipboard failure, preserves draft, and exposes Copy Error", () => {
    const onCopyError = vi.fn();
    const modal = new AgentBridgeModalView({ dispatch: vi.fn(), onByokSend: vi.fn(), onCopyError });
    document.body.appendChild(modal.root);

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "OpenAgentBridge" });
    session.applyAction({ type: "UpdateAgentReplyDraft", draft: "{broken" });
    session.applyAction({ type: "SubmitAgentReply", rawText: "{broken" });
    modal.render(session.snapshot());

    const reply = modal.root.querySelector('[data-testid="agent-reply-input"]') as HTMLTextAreaElement;
    expect(reply.value).toBe("{broken");
    const errBox = modal.root.querySelector('[data-testid="agent-validation-error"]') as HTMLElement;
    expect(errBox.hidden).toBe(false);
    expect(errBox.getAttribute("role")).toBe("alert");

    (modal.root.querySelector('[data-testid="agent-copy-error-btn"]') as HTMLButtonElement).click();
    expect(onCopyError).toHaveBeenCalledTimes(1);

    modal.showCopyOutcome(false, "=== INSTRUCTION ===");
    expect((modal.root.querySelector('[data-testid="agent-prompt-preview"]') as HTMLTextAreaElement).value).toBe(
      "=== INSTRUCTION ===",
    );
    expect((modal.root.querySelector("details.jiwa-agent-preview-details") as HTMLDetailsElement).open).toBe(true);

    modal.root.remove();
  });

  it("GhostDiffBarView, SvgOverlayRenderer, and SheetViewport render ghost markers, stubs, and Rehearse 0-node airgap", () => {
    const bar = new GhostDiffBarView({ dispatch: vi.fn() });
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    const proposed: ScoreDTO = {
      ...score,
      measureMap: [
        ...score.measureMap,
        {
          measureId: "m2",
          index: 1,
          timeSignature: { beats: 4, beatType: 4 },
          tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
        },
      ],
    };

    session.applyAction({ type: "BootSucceeded", score, history: { ...HIST, canUndo: true }, diagnostics: [] });
    session.applyAction({
      type: "AgentValidationSucceeded",
      result: {
        ok: true,
        proposal: { kind: "full-score", scoreJson: JSON.stringify(proposed), score: proposed },
        proposedScore: proposed,
        diagnostics: [],
        affectedMeasureIds: ["m1", "m2"],
        createdEventIds: [],
        changed: true,
      },
    });
    bar.render(session.snapshot());
    expect(bar.root.hidden).toBe(false);
    expect(bar.root.querySelector('[data-testid="ghost-diff-undo-hint"]')).not.toBeNull();
    expect(bar.root.textContent).toContain("+1 bars");

    const rendered = makeRendered(1);
    const models = OverlayProjector.project(session.snapshot(), rendered, makePlan());
    const renderer = new SvgOverlayRenderer();
    const pageEl = document.createElement("div");
    renderer.attachPage(0, pageEl, "0 0 1000 400");
    renderer.renderOverlays(models);
    expect(pageEl.querySelector(".jiwa-ghost-diff")).not.toBeNull();
    expect(pageEl.querySelector(".jiwa-ghost-appended-stub")).not.toBeNull();

    // Virtualized replay caches lastOverlayModels
    const reviewView = new BarReviewOverlayView({ onSelectMeasure: vi.fn(), onClosePopover: vi.fn() });
    const vp = new SheetViewport({ dispatch: vi.fn(), barReviewView: reviewView });
    vp.mountPages(makeRendered(2));
    vp.renderOverlays(models);
    expect(vp.root.querySelector(".jiwa-bar-review-layer")).not.toBeNull();

    // Rehearse clears ghost diff bar to 0 children
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    bar.render(session.snapshot());
    expect(bar.root.hidden).toBe(true);
    expect(bar.root.children.length).toBe(0);
  });

  it("BrowserBarReviewStore & BarReviewOverlayView sanitize crops, block XSS, ignore unknown measures, and clear in Rehearse", () => {
    const store = new BrowserBarReviewStore();
    const surface = store.createFrozenExtensionSurface();
    expect(Object.isFrozen(surface)).toBe(true);

    const safeDataUri = "data:image/png;base64,iVBORw0KGgo=";
    const result = surface.setReviews([
      {
        measureId: "m1",
        severity: "error",
        message: '<img src=x onerror="window.__xss=1"> Check cadence',
        sourceLabel: "OMR Scan",
        cropImageUrl: safeDataUri,
      },
      {
        measureId: "m1",
        severity: "warning",
        message: "External URL must be stripped",
        cropImageUrl: "https://tracker.example/pixel.png",
      },
      {
        measureId: "m_unknown",
        severity: "info",
        message: "Unknown bar ignored",
      },
    ]);
    expect(result.m1).toHaveLength(2);
    expect(result.m1?.[0]?.cropImageUrl).toBe(safeDataUri);
    expect(result.m1?.[1]?.cropImageUrl).toBeUndefined();

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    session.applyAction({
      type: "SetBarReviews",
      items: Object.values(store.getReviews()).flat(),
    });
    session.applyAction({ type: "SelectBarReviewMeasure", measureId: "m1" });

    const rendered = makeRendered(1);
    const pageEl = document.createElement("div");
    const view = new BarReviewOverlayView({ onSelectMeasure: vi.fn(), onClosePopover: vi.fn() });
    view.attachPage(0, pageEl);
    view.render(session.snapshot(), rendered);

    expect(pageEl.querySelectorAll('[data-testid="bar-review-badge"]')).toHaveLength(1);
    expect(view.popoverRoot.hidden).toBe(false);
    expect(view.popoverRoot.textContent).toContain('<img src=x onerror="window.__xss=1">');
    expect(view.popoverRoot.querySelectorAll("img.jiwa-bar-review-crop")).toHaveLength(1);
    expect(view.popoverRoot.querySelector("img.jiwa-bar-review-crop")?.getAttribute("referrerpolicy")).toBe(
      "no-referrer",
    );

    // Rehearse posture removes all badges and hides/clears popover
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    view.render(session.snapshot(), rendered);
    expect(pageEl.querySelectorAll('[data-testid="bar-review-badge"]')).toHaveLength(0);
    expect(view.popoverRoot.hidden).toBe(true);
    expect(view.popoverRoot.children.length).toBe(0);
  });
});

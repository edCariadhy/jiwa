import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STUDIO_RENDER_AUDITION_TRACKS,
  STUDIO_RENDER_ERROR_STAGES,
  STUDIO_RENDER_MAX_DURATION_SEC,
  STUDIO_RENDER_MAX_OUTPUT_BYTES,
  STUDIO_RENDER_MAX_PROMPT_CHARS,
  STUDIO_RENDER_MAX_SAMPLE_RATE,
  STUDIO_RENDER_MAX_WAV_BYTES,
  STUDIO_RENDER_MIN_SAMPLE_RATE,
  STUDIO_RENDER_MIN_WAV_BYTES,
  STUDIO_RENDER_PROVIDERS,
  STUDIO_RENDER_STORAGE_MODES,
  StudioRenderBoundsVO,
  StudioRenderConfigVO,
  StudioRenderErrorVO,
} from "../../../contracts";
import type {
  StudioRenderAuditionTrack,
  StudioRenderConfig,
  StudioRenderError,
  StudioRenderErrorStage,
  StudioRenderProvider,
  StudioRenderStorageMode,
} from "../../../contracts";
import type { StudioRenderPort } from "../ports";
import {
  CanSelectStudioTrackSpec,
  IsValidStudioRenderEndpointSpec,
  ScoreRevisionFingerprint,
  StudioRenderEndpointVO,
  StudioRenderPolicy,
  scrubStudioRenderSecret,
} from "../studioRenderPolicy";

const TEST_API_KEY = "test-byok-key-9f8e7d6c";
const TEST_ENCODABLE_KEY = "test-byok-key-9f8e7d6c+ab/cd=";
const REPLICATE_URL = "https://render.example.test/v1/predictions";
const FAL_URL = "https://fal.example.test/v1/audio-render";
const CUSTOM_REMOTE_URL = "https://custom.example.test/v1/render";
const LOOPBACK_IPV4 = "http://127.0.0.1:8787/render";
const LOOPBACK_HOST = "http://localhost:8787/render";
const LOOPBACK_IPV6 = "http://[::1]:8787/render";
const STYLE_PROMPT = "Warm cathedral chamber choir with subtle hall reverb and legato phrasing";

function makeValidWav(byteLength = 44): Uint8Array {
  const buf = new Uint8Array(Math.max(44, byteLength));
  buf.set([0x52, 0x49, 0x46, 0x46], 0);
  const dv = new DataView(buf.buffer);
  dv.setUint32(4, buf.byteLength - 8, true);
  buf.set([0x57, 0x41, 0x56, 0x45], 8);
  buf.set([0x66, 0x6d, 0x74, 0x20], 12);
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, 22050, true);
  dv.setUint32(28, 44100, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  buf.set([0x64, 0x61, 0x74, 0x61], 36);
  dv.setUint32(40, buf.byteLength - 44, true);
  return buf;
}

function makeConfig(overrides: Partial<StudioRenderConfig> = {}): StudioRenderConfig {
  return {
    provider: "replicate",
    endpointUrl: REPLICATE_URL,
    apiKey: TEST_API_KEY,
    storageMode: "memory",
    ...overrides,
  };
}

describe("AC-1: studio render contracts and value objects", () => {
  it("exports frozen bounds constants and union arrays from contracts/index.ts", () => {
    expect(STUDIO_RENDER_MIN_WAV_BYTES).toBe(44);
    expect(STUDIO_RENDER_MAX_WAV_BYTES).toBe(16 * 1024 * 1024);
    expect(STUDIO_RENDER_MAX_DURATION_SEC).toBe(180);
    expect(STUDIO_RENDER_MAX_PROMPT_CHARS).toBe(1000);
    expect(STUDIO_RENDER_MAX_OUTPUT_BYTES).toBe(32 * 1024 * 1024);
    expect(STUDIO_RENDER_MIN_SAMPLE_RATE).toBe(8000);
    expect(STUDIO_RENDER_MAX_SAMPLE_RATE).toBe(96000);

    const providers: readonly StudioRenderProvider[] = STUDIO_RENDER_PROVIDERS;
    const storageModes: readonly StudioRenderStorageMode[] = STUDIO_RENDER_STORAGE_MODES;
    const tracks: readonly StudioRenderAuditionTrack[] = STUDIO_RENDER_AUDITION_TRACKS;
    const stages: readonly StudioRenderErrorStage[] = STUDIO_RENDER_ERROR_STAGES;

    expect(providers).toEqual(["replicate", "fal", "custom"]);
    expect(storageModes).toEqual(["memory", "session", "local"]);
    expect(tracks).toEqual(["score-samples", "studio-render"]);
    expect(stages).toEqual(["validation", "export", "network", "http", "response", "cancelled"]);
  });

  it("enforces StudioRenderErrorVO normalization and stage predicates", () => {
    const fallback = StudioRenderErrorVO.create("validation", "  ", "   ");
    expect(Object.isFrozen(fallback)).toBe(true);
    expect(fallback.code).toBe("UNKNOWN_ERROR");
    expect(fallback.message).toBe("Studio render failed");
    expect(fallback.isValidationError()).toBe(true);
    expect(fallback.isCancelled()).toBe(false);
    expect(fallback.isRetryable()).toBe(false);
    const dto: StudioRenderError = fallback.toDTO();
    expect(dto).toEqual({
      stage: "validation",
      code: "UNKNOWN_ERROR",
      message: "Studio render failed",
    });

    expect(StudioRenderErrorVO.create("cancelled", "ABORT", "Stopped").isCancelled()).toBe(true);
    expect(StudioRenderErrorVO.create("network", "NET", "Offline").isRetryable()).toBe(true);
    expect(StudioRenderErrorVO.create("http", "502", "Bad gateway").isRetryable()).toBe(true);
    expect(StudioRenderErrorVO.create("export", "WAV", "Export failed").isRetryable()).toBe(true);
    expect(StudioRenderErrorVO.create("response", "BAD", "Invalid audio").isRetryable()).toBe(false);
  });

  it("validates bounds via StudioRenderBoundsVO and rejects invalid custom ranges", () => {
    const bounds = StudioRenderBoundsVO.DEFAULT;
    expect(bounds.isWavByteLengthValid(44)).toBe(true);
    expect(bounds.isWavByteLengthValid(43)).toBe(false);
    expect(bounds.isWavByteLengthValid(16 * 1024 * 1024)).toBe(true);
    expect(bounds.isWavByteLengthValid(16 * 1024 * 1024 + 1)).toBe(false);
    expect(bounds.isDurationValid(180)).toBe(true);
    expect(bounds.isDurationValid(180.01)).toBe(false);
    expect(bounds.isDurationValid(0)).toBe(false);
    expect(bounds.isSampleRateValid(8000)).toBe(true);
    expect(bounds.isSampleRateValid(96000)).toBe(true);
    expect(bounds.isSampleRateValid(7999)).toBe(false);
    expect(bounds.isSampleRateValid(96001)).toBe(false);
    expect(bounds.isSampleRateValid(22050.5)).toBe(false);
    expect(bounds.isPromptValid("a".repeat(1000))).toBe(true);
    expect(bounds.isPromptValid("a".repeat(1001))).toBe(false);
    expect(bounds.isPromptValid("   ")).toBe(false);
    expect(bounds.isOutputByteLengthValid(32 * 1024 * 1024)).toBe(true);
    expect(bounds.isOutputByteLengthValid(32 * 1024 * 1024 + 1)).toBe(false);
    expect(bounds.isOutputByteLengthValid(0)).toBe(false);

    const base = {
      minWavBytes: 44,
      maxWavBytes: 1024,
      maxDurationSec: 30,
      maxPromptChars: 100,
      maxOutputBytes: 2048,
      minSampleRate: 8000,
      maxSampleRate: 48000,
    };
    expect(() => StudioRenderBoundsVO.of({ ...base, minWavBytes: 0 })).toThrow(RangeError);
    expect(() => StudioRenderBoundsVO.of({ ...base, minWavBytes: 2048 })).toThrow(RangeError);
    expect(() => StudioRenderBoundsVO.of({ ...base, maxDurationSec: 0 })).toThrow(RangeError);
    expect(() => StudioRenderBoundsVO.of({ ...base, maxDurationSec: Number.NaN })).toThrow(RangeError);
    expect(() => StudioRenderBoundsVO.of({ ...base, minSampleRate: 64000 })).toThrow(RangeError);
  });

  it("normalizes StudioRenderConfigVO fail-closed and redacts secrets", () => {
    const empty = StudioRenderConfigVO.empty();
    expect(Object.isFrozen(empty)).toBe(true);
    expect(empty.config).toEqual({
      provider: "replicate",
      endpointUrl: "",
      apiKey: "",
      storageMode: "memory",
      model: "",
    });
    expect(empty.usesVolatileMemoryOnly()).toBe(true);

    const normalized = StudioRenderConfigVO.fromConfig({
      provider: "unknown" as StudioRenderProvider,
      endpointUrl: `  ${REPLICATE_URL}  `,
      apiKey: `  ${TEST_API_KEY}  `,
      storageMode: "disk" as StudioRenderStorageMode,
      model: "  music-v1  ",
    });
    expect(normalized.config.provider).toBe("replicate");
    expect(normalized.config.storageMode).toBe("memory");
    expect(normalized.config.endpointUrl).toBe(REPLICATE_URL);
    expect(normalized.config.apiKey).toBe(TEST_API_KEY);
    expect(normalized.config.model).toBe("music-v1");

    const summary = normalized.redactedSummary();
    expect(summary).toEqual({
      provider: "replicate",
      endpointHost: "render.example.test",
      storageMode: "memory",
      hasApiKey: true,
      model: "music-v1",
    });
    expect(JSON.stringify(summary)).not.toContain(TEST_API_KEY);

    const sessionCfg = normalized.withStorageMode("session");
    expect(sessionCfg.config.storageMode).toBe("session");
    expect(sessionCfg.usesVolatileMemoryOnly()).toBe(false);
    expect(normalized.config.storageMode).toBe("memory");

    const cleared = sessionCfg.withClearedKey();
    expect(cleared.config.apiKey).toBe("");
    expect(cleared.redactedSummary().hasApiKey).toBe(false);
    expect(sessionCfg.config.apiKey).toBe(TEST_API_KEY);

    const badUrl = StudioRenderConfigVO.fromConfig(makeConfig({ endpointUrl: "not-a-url" }));
    expect(badUrl.redactedSummary().endpointHost).toBe("");
  });

  it("keeps studioRender.ts free of imports and forbidden secret/cloud tokens", () => {
    const src = readFileSync(resolve(process.cwd(), "src/contracts/studioRender.ts"), "utf8");
    expect(/^\s*import\b/m.test(src)).toBe(false);

    const badTokens = [
      "sk-" + "proj-",
      "AIza" + "Sy",
      "AK" + "IA",
      "https://" + "api.",
      "https://" + "generativelanguage.",
    ];
    for (const tok of badTokens) {
      expect(src.includes(tok), `forbidden token ${tok} in studioRender.ts`).toBe(false);
    }
  });
});

describe("AC-2: StudioRenderPort ISP contract lock", () => {
  it("keeps exact 15 export interfaces and declares single-method StudioRenderPort alias", () => {
    const fakePort: StudioRenderPort = {
      async renderAudio(req) {
        return {
          ok: true,
          audioBytes: req.wavBytes,
          mimeType: "audio/wav",
          provider: req.config.provider,
        };
      },
    };
    expect(typeof fakePort.renderAudio).toBe("function");

    const portsSrc = readFileSync(resolve(process.cwd(), "src/editor/domain/ports.ts"), "utf8");
    const ifaceCount = (portsSrc.match(/^export interface /gm) ?? []).length;
    expect(ifaceCount).toBe(15);

    const match = portsSrc.match(/^export type StudioRenderPort\s*=\s*\{([\s\S]*?)\n\};/m);
    expect(match).not.toBeNull();
    const methods = (match?.[1] ?? "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^\w+\??\s*\(/.test(line));
    expect(methods.length).toBe(1);
  });
});

describe("AC-3: StudioRenderEndpointVO, Specifications, and request validation matrix", () => {
  it("accepts valid HTTPS and loopback HTTP endpoints and enforces isSameOriginAs", () => {
    const spec = new IsValidStudioRenderEndpointSpec();
    expect(spec.isSatisfiedBy(REPLICATE_URL)).toBe(true);
    expect(spec.isSatisfiedBy(LOOPBACK_IPV4)).toBe(true);
    expect(spec.isSatisfiedBy(LOOPBACK_HOST)).toBe(true);
    expect(spec.isSatisfiedBy(LOOPBACK_IPV6)).toBe(true);

    const remote = StudioRenderEndpointVO.parse(REPLICATE_URL);
    expect(remote.ok).toBe(true);
    if (remote.ok) {
      expect(remote.value.isLoopback()).toBe(false);
      expect(remote.value.requiresApiKey()).toBe(true);
      expect(remote.value.isSameOriginAs("https://render.example.test/v1/predictions/p1")).toBe(true);
      expect(remote.value.isSameOriginAs("https://evil.example.test/v1/predictions/p1")).toBe(false);
      expect(remote.value.isSameOriginAs("http://render.example.test/v1/predictions/p1")).toBe(false);
      expect(remote.value.isSameOriginAs("https://render.example.test:8443/v1/predictions/p1")).toBe(false);
      expect(remote.value.isSameOriginAs("https://u:p@render.example.test/v1/predictions/p1")).toBe(false);
    }

    for (const loopback of [LOOPBACK_IPV4, LOOPBACK_HOST, LOOPBACK_IPV6]) {
      const parsed = StudioRenderEndpointVO.parse(loopback);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.value.isLoopback()).toBe(true);
        expect(parsed.value.requiresApiKey()).toBe(false);
      }
    }
  });

  it("satisfies every VAL-OK-* and VAL-ERR-* fixture from 03c-test-fixtures.md", () => {
    expect(
      StudioRenderPolicy.validateRequest({
        config: makeConfig(),
        stylePrompt: STYLE_PROMPT,
        wavBytes: makeValidWav(44),
        durationSec: 12,
        sampleRate: 22050,
      }),
    ).toBeNull();

    for (const loopback of [LOOPBACK_IPV4, LOOPBACK_HOST, LOOPBACK_IPV6]) {
      expect(
        StudioRenderPolicy.validateRequest({
          config: makeConfig({ provider: "custom", endpointUrl: loopback, apiKey: "" }),
          stylePrompt: "Studio mix",
          wavBytes: makeValidWav(1024),
          durationSec: 180,
          sampleRate: 8000,
        }),
      ).toBeNull();
    }

    expect(
      StudioRenderPolicy.validateConfigAndPrompt(makeConfig(), "a".repeat(1000)),
    ).toBeNull();
    expect(
      StudioRenderPolicy.validateWavPayload(makeValidWav(16 * 1024 * 1024), 180, 96000),
    ).toBeNull();

    // Prompt errors
    expect(StudioRenderPolicy.validateConfigAndPrompt(makeConfig(), "   \n\t  ")?.stage).toBe("validation");
    expect(StudioRenderPolicy.validateConfigAndPrompt(makeConfig(), "a".repeat(1001))?.stage).toBe("validation");

    // URL errors
    for (const badUrl of [
      "http://render.example.test/v1/render",
      "javascript:alert(1)",
      "file:///etc/passwd",
      "data:text/plain,hi",
      "ftp://render.example.test/file",
      "https://user:pass@render.example.test/v1/render",
      "not a url",
      "",
    ]) {
      const err = StudioRenderPolicy.validateEndpointUrl(badUrl);
      expect(err?.stage, `expected rejection for ${badUrl}`).toBe("validation");
    }

    // Remote API key errors
    for (const cfg of [
      makeConfig({ provider: "replicate", endpointUrl: REPLICATE_URL, apiKey: "   " }),
      makeConfig({ provider: "fal", endpointUrl: FAL_URL, apiKey: "" }),
      makeConfig({ provider: "custom", endpointUrl: CUSTOM_REMOTE_URL, apiKey: "  " }),
    ]) {
      expect(StudioRenderPolicy.validateConfigAndPrompt(cfg, STYLE_PROMPT)?.stage).toBe("validation");
    }

    // WAV byte length errors
    expect(StudioRenderPolicy.validateWavPayload(new Uint8Array(0), 10, 22050)?.stage).toBe("validation");
    expect(StudioRenderPolicy.validateWavPayload(new Uint8Array(43), 10, 22050)?.stage).toBe("validation");
    expect(
      StudioRenderPolicy.validateWavPayload(new Uint8Array(16 * 1024 * 1024 + 1), 10, 22050)?.stage,
    ).toBe("validation");

    // Duration errors
    for (const badDur of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 180.01]) {
      expect(StudioRenderPolicy.validateWavPayload(makeValidWav(44), badDur, 22050)?.stage).toBe("validation");
    }

    // Sample rate errors
    for (const badRate of [7999, 96001, 22050.5, Number.NaN]) {
      expect(StudioRenderPolicy.validateWavPayload(makeValidWav(44), 10, badRate)?.stage).toBe("validation");
    }
  });
});

describe("AC-6: universal secret scrubbing", () => {
  it("redacts raw keys, URL-encoded variants, and echoed Authorization headers", () => {
    const encoded = encodeURIComponent(TEST_ENCODABLE_KEY);
    const rawText = [
      `HTTP 401 unauthorized`,
      `key=${TEST_ENCODABLE_KEY}`,
      `encoded=${encoded}`,
      `Authorization: Token ${TEST_ENCODABLE_KEY}`,
      `Authorization: Key other-secret-val`,
      `Authorization: Bearer ${TEST_API_KEY}`,
    ].join(" | ");

    const scrubbed = scrubStudioRenderSecret(rawText, TEST_ENCODABLE_KEY);
    expect(scrubbed).not.toContain(TEST_ENCODABLE_KEY);
    expect(scrubbed).not.toContain(encoded);
    expect(scrubbed).not.toContain("other-secret-val");
    expect(scrubbed).toContain("HTTP 401 unauthorized");
    expect(scrubbed).toContain("[REDACTED]");
  });
});

describe("SD-1, SD-2, SD-3: StudioRenderPolicy pure state machine", () => {
  const rev1 = ScoreRevisionFingerprint.of(3, { id: "s1" });
  const rev2 = ScoreRevisionFingerprint.of(4, { id: "s1" });
  const revOtherScore = ScoreRevisionFingerprint.of(3, { id: "s2" });

  it("runs happy path with monotonic token fencing and drops stale callbacks", () => {
    const s0 = StudioRenderPolicy.initialState();
    expect(s0.phase).toBe("idle");
    expect(s0.requestToken).toBe(0);
    expect(s0.auditionTrack).toBe("score-samples");

    const t1 = StudioRenderPolicy.reduce(s0, {
      type: "StartRender",
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      scoreRevision: rev1,
    });
    expect(t1.state.phase).toBe("exporting-wav");
    expect(t1.state.requestToken).toBe(1);
    expect(t1.effects).toEqual([
      {
        type: "ExportScoreWav",
        requestToken: 1,
        config: makeConfig(),
        stylePrompt: STYLE_PROMPT,
        scoreRevision: rev1,
      },
    ]);

    // Stale token 0 ignored
    const staleExport = StudioRenderPolicy.reduce(t1.state, {
      type: "WavExported",
      requestToken: 0,
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      wavBytes: makeValidWav(44),
      sampleRate: 22050,
      durationSec: 12,
    });
    expect(staleExport.state).toBe(t1.state);
    expect(staleExport.effects).toEqual([]);

    const t2 = StudioRenderPolicy.reduce(t1.state, {
      type: "WavExported",
      requestToken: 1,
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      wavBytes: makeValidWav(44),
      sampleRate: 22050,
      durationSec: 12,
    });
    expect(t2.state.phase).toBe("rendering");
    expect(t2.effects.map((e) => e.type)).toEqual(["InvokeStudioRender"]);

    // Stale RenderSucceeded ignored
    const staleReady = StudioRenderPolicy.reduce(t2.state, {
      type: "RenderSucceeded",
      requestToken: 0,
      provider: "replicate",
      mimeType: "audio/wav",
      renderedRevision: rev1,
      currentRevision: rev1,
    });
    expect(staleReady.state).toBe(t2.state);
    expect(staleReady.effects).toEqual([]);

    const t3 = StudioRenderPolicy.reduce(t2.state, {
      type: "RenderSucceeded",
      requestToken: 1,
      provider: "replicate",
      mimeType: "audio/wav",
      filenameHint: "ode.wav",
      renderedRevision: rev1,
      currentRevision: rev1,
    });
    expect(t3.state.phase).toBe("ready");
    expect(t3.state.auditionTrack).toBe("score-samples");
    expect(t3.state.isStale).toBe(false);
    expect(t3.state.renderedProvider).toBe("replicate");
    expect(t3.state.renderedMimeType).toBe("audio/wav");
    expect(t3.state.renderedFilenameHint).toBe("ode.wav");
    expect(t3.effects).toEqual([]);
  });

  it("fails closed on invalid pre-flight, invalid WAV, and scrubs RenderFailed errors", () => {
    const s0 = StudioRenderPolicy.initialState();
    const invalidStart = StudioRenderPolicy.reduce(s0, {
      type: "StartRender",
      config: makeConfig({ endpointUrl: "http://render.example.test/v1/render" }),
      stylePrompt: STYLE_PROMPT,
      scoreRevision: rev1,
    });
    expect(invalidStart.state.phase).toBe("error");
    expect(invalidStart.state.error?.stage).toBe("validation");
    expect(invalidStart.effects).toEqual([]);

    const exporting = StudioRenderPolicy.reduce(invalidStart.state, {
      type: "StartRender",
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      scoreRevision: rev1,
    });
    expect(exporting.state.phase).toBe("exporting-wav");
    const token = exporting.state.requestToken;

    const badWav = StudioRenderPolicy.reduce(exporting.state, {
      type: "WavExported",
      requestToken: token,
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      wavBytes: new Uint8Array(43),
      sampleRate: 22050,
      durationSec: 12,
    });
    expect(badWav.state.phase).toBe("error");
    expect(badWav.state.error?.stage).toBe("validation");
    expect(badWav.effects).toEqual([]);

    // Retry and fail with raw secret in provider error
    const retry1 = StudioRenderPolicy.reduce(badWav.state, {
      type: "StartRender",
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      scoreRevision: rev1,
    });
    const retry2 = StudioRenderPolicy.reduce(retry1.state, {
      type: "WavExported",
      requestToken: retry1.state.requestToken,
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      wavBytes: makeValidWav(44),
      sampleRate: 22050,
      durationSec: 12,
    });
    const failed = StudioRenderPolicy.reduce(retry2.state, {
      type: "RenderFailed",
      requestToken: retry2.state.requestToken,
      apiKey: TEST_API_KEY,
      error: {
        stage: "http",
        code: "HTTP_401",
        message: `Rejected Authorization: Token ${TEST_API_KEY}`,
      },
    });
    expect(failed.state.phase).toBe("error");
    expect(failed.state.error?.message).not.toContain(TEST_API_KEY);
    expect(failed.state.error?.message).toContain("[REDACTED]");
  });

  it("handles CancelRender, mutual-exclusion A/B audition, staleness, leave, and terminal Dispose", () => {
    const trackSpec = new CanSelectStudioTrackSpec();
    expect(trackSpec.isSatisfiedBy({ phase: "idle", track: "studio-render" })).toBe(false);
    expect(trackSpec.isSatisfiedBy({ phase: "ready", track: "studio-render" })).toBe(true);
    expect(trackSpec.isSatisfiedBy({ phase: "idle", track: "score-samples" })).toBe(true);

    const s0 = StudioRenderPolicy.initialState();
    const blockedSelect = StudioRenderPolicy.reduce(s0, {
      type: "SelectAuditionTrack",
      track: "studio-render",
    });
    expect(blockedSelect.state.auditionTrack).toBe("score-samples");
    expect(blockedSelect.effects).toEqual([]);

    const exporting = StudioRenderPolicy.reduce(s0, {
      type: "StartRender",
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      scoreRevision: rev1,
    });
    const cancelled = StudioRenderPolicy.reduce(exporting.state, { type: "CancelRender" });
    expect(cancelled.state.phase).toBe("cancelled");
    expect(cancelled.state.requestToken).toBe(exporting.state.requestToken + 1);
    expect(cancelled.effects).toEqual([{ type: "AbortInFlight" }]);

    // Advance to ready
    const t1 = StudioRenderPolicy.reduce(cancelled.state, {
      type: "StartRender",
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      scoreRevision: rev1,
    });
    const t2 = StudioRenderPolicy.reduce(t1.state, {
      type: "WavExported",
      requestToken: t1.state.requestToken,
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      wavBytes: makeValidWav(44),
      sampleRate: 22050,
      durationSec: 12,
    });
    const ready = StudioRenderPolicy.reduce(t2.state, {
      type: "RenderSucceeded",
      requestToken: t2.state.requestToken,
      provider: "replicate",
      mimeType: "audio/wav",
      renderedRevision: rev1,
      currentRevision: rev1,
    });

    const playing = StudioRenderPolicy.reduce(ready.state, { type: "PlayStudioAudio" });
    expect(playing.state.auditionTrack).toBe("studio-render");
    expect(playing.state.isPlayingStudioAudio).toBe(true);
    expect(playing.effects).toEqual([
      { type: "StopScoreSamples" },
      { type: "StartStudioAudio" },
    ]);

    const samplesStarted = StudioRenderPolicy.reduce(playing.state, { type: "ScoreSamplesStarted" });
    expect(samplesStarted.state.auditionTrack).toBe("score-samples");
    expect(samplesStarted.state.isPlayingStudioAudio).toBe(false);
    expect(samplesStarted.effects).toEqual([{ type: "PauseStudioAudio" }]);

    // Staleness keeps phase === "ready"
    const sameRev = StudioRenderPolicy.reduce(samplesStarted.state, {
      type: "ScoreRevisionChanged",
      currentRevision: ScoreRevisionFingerprint.of(3, rev1.scoreRef),
    });
    expect(sameRev.state.isStale).toBe(false);

    const editedRev = StudioRenderPolicy.reduce(sameRev.state, {
      type: "ScoreRevisionChanged",
      currentRevision: rev2,
    });
    expect(editedRev.state.phase).toBe("ready");
    expect(editedRev.state.isStale).toBe(true);

    const switchedScore = StudioRenderPolicy.reduce(sameRev.state, {
      type: "ScoreRevisionChanged",
      currentRevision: revOtherScore,
    });
    expect(switchedScore.state.phase).toBe("ready");
    expect(switchedScore.state.isStale).toBe(true);

    const left = StudioRenderPolicy.reduce(editedRev.state, { type: "LeaveArrangeOrUnloadScore" });
    expect(left.state.phase).toBe("idle");
    expect(left.state.requestToken).toBe(editedRev.state.requestToken + 1);
    expect(left.effects).toEqual([{ type: "RevokeAudioUrl" }]);

    const disposed = StudioRenderPolicy.reduce(playing.state, { type: "Dispose" });
    expect(disposed.state.phase).toBe("disposed");
    expect(disposed.effects).toEqual([
      { type: "AbortInFlight" },
      { type: "PauseStudioAudio" },
      { type: "RevokeAudioUrl" },
    ]);

    const afterDispose = StudioRenderPolicy.reduce(disposed.state, {
      type: "StartRender",
      config: makeConfig(),
      stylePrompt: STYLE_PROMPT,
      scoreRevision: rev1,
    });
    expect(afterDispose.state).toBe(disposed.state);
    expect(afterDispose.effects).toEqual([]);
  });
});

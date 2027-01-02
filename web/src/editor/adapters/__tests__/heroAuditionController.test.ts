import { describe, expect, it, vi } from "vitest";
import type { MixState, PlaybackPlan, ScoreDTO } from "../../../contracts";
import { extractSatbPartIds, HeroAuditionController, type HeroAuditionRuntime } from "../heroAuditionController";
import type { HeroAuditionState } from "../emptyPresetView";

function makeOdeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 300,
    metadata: { title: "Ode to Joy", composer: "Ludwig van Beethoven" },
    measureMap: Array.from({ length: 16 }, (_, i) => ({
      measureId: `m_${i + 1}`,
      index: i,
      timeSignature: { beats: 4, beatType: 4 },
      tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
    })),
    parts: [
      { partId: "p_17", name: "Soprano", shortName: "S", role: "soprano", staves: [] },
      { partId: "p_97", name: "Alto", shortName: "A", role: "alto", staves: [] },
      { partId: "p_175", name: "Tenor", shortName: "T", role: "tenor", staves: [] },
      { partId: "p_253", name: "Bass", shortName: "B", role: "bass", staves: [] },
    ],
    spans: [],
  };
}

function makePlan(): PlaybackPlan {
  return {
    totalDurationSec: 32,
    events: [],
    tempoChanges: [],
    loopPoints: [],
    measureTimeline: [],
  } as unknown as PlaybackPlan;
}

function makeRuntime(overrides: Partial<HeroAuditionRuntime> = {}) {
  const mixCalls: MixState[] = [];
  const runtime: HeroAuditionRuntime = {
    ensureEnginesReady: vi.fn(async () => undefined),
    loadDemoJson: vi.fn(async () => "{}"),
    compileDemoPlayback: vi.fn(() => ({ ok: true as const, score: makeOdeScore(), plan: makePlan() })),
    pbCtrl: {
      unlock: vi.fn(),
      play: vi.fn(async () => undefined),
      pause: vi.fn(),
      stop: vi.fn(),
    },
    pbPlan: {
      loadPlan: vi.fn(),
      hotSwapPlan: vi.fn(),
      getTransportState: vi.fn(() => "stopped" as const),
      getBackendMode: vi.fn(() => "synth-fallback" as const),
    },
    pbRehearse: {
      setMixState: vi.fn((mix) => { mixCalls.push(mix); }),
      setLoopBracket: vi.fn(),
      setTempoTrainer: vi.fn(),
      setStagePosition: vi.fn(),
    },
    isOnStudioHome: vi.fn(() => true),
    onAnnounce: vi.fn(),
    onInvalidatePlaybackPlan: vi.fn(),
    ...overrides,
  };
  return { runtime, mixCalls };
}

describe("HeroAuditionController (SH-02, AC-2)", () => {
  it("extracts SATB part IDs by role matching Ode to Joy", () => {
    expect(extractSatbPartIds(makeOdeScore())).toEqual({
      soprano: "p_17",
      alto: "p_97",
      tenor: "p_175",
      bass: "p_253",
    });
  });

  it("compiles real 16-bar Ode to Joy once and reuses cached plan on replay", async () => {
    const { runtime } = makeRuntime();
    const ctrl = new HeroAuditionController(runtime);
    const states: HeroAuditionState[] = [];
    ctrl.subscribe((s) => states.push(s));

    ctrl.togglePlay();
    expect(runtime.pbCtrl.unlock).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(ctrl.getState().playing).toBe(true));

    expect(runtime.compileDemoPlayback).toHaveBeenCalledTimes(1);
    expect(runtime.pbPlan.loadPlan).toHaveBeenCalledTimes(1);
    expect(runtime.pbCtrl.play).toHaveBeenCalledWith(0);

    ctrl.stop();
    expect(ctrl.getState()).toEqual({ playing: false, loading: false, spotlight: null });
    expect(runtime.onInvalidatePlaybackPlan).toHaveBeenCalledTimes(1);

    ctrl.togglePlay();
    expect(ctrl.getState().playing).toBe(true);
    expect(runtime.compileDemoPlayback).toHaveBeenCalledTimes(1);
    expect(runtime.pbPlan.loadPlan).toHaveBeenCalledTimes(2);
    ctrl.dispose();
  });

  it("toggles voice spotlight live without restarting playback and resets to full SATB on untoggle", async () => {
    const { runtime, mixCalls } = makeRuntime();
    const ctrl = new HeroAuditionController(runtime);

    ctrl.togglePlay();
    await vi.waitFor(() => expect(ctrl.getState().playing).toBe(true));

    ctrl.toggleVoice("soprano");
    expect(ctrl.getState().spotlight).toBe("soprano");
    expect(runtime.pbCtrl.play).toHaveBeenCalledTimes(1);
    expect(mixCalls.at(-1)).toEqual({
      mode: "spotlight",
      focusedPartId: "p_17",
      mutedPartIds: ["p_97", "p_175", "p_253"],
    });

    ctrl.toggleVoice("soprano");
    expect(ctrl.getState().spotlight).toBeNull();
    expect(mixCalls.at(-1)).toEqual({ mode: "full", focusedPartId: null, mutedPartIds: [] });
    ctrl.dispose();
  });

  it("starts audition spotlighted on clicked voice when stopped", async () => {
    const { runtime, mixCalls } = makeRuntime();
    const ctrl = new HeroAuditionController(runtime);

    ctrl.toggleVoice("bass");
    await vi.waitFor(() => expect(ctrl.getState().playing).toBe(true));
    expect(ctrl.getState().spotlight).toBe("bass");
    expect(mixCalls.at(-1)).toEqual({
      mode: "spotlight",
      focusedPartId: "p_253",
      mutedPartIds: ["p_17", "p_97", "p_175"],
    });
    ctrl.dispose();
  });

  it("never clobbers an active user score if user leaves Studio Home during warmup", async () => {
    let onHome = true;
    let resolveWarmup!: () => void;
    const warmup = new Promise<void>((res) => { resolveWarmup = res; });
    const { runtime } = makeRuntime({
      ensureEnginesReady: () => warmup,
      isOnStudioHome: () => onHome,
    });
    const ctrl = new HeroAuditionController(runtime);

    ctrl.togglePlay();
    onHome = false;
    resolveWarmup();
    await Promise.resolve();
    await Promise.resolve();

    expect(runtime.compileDemoPlayback).not.toHaveBeenCalled();
    expect(runtime.pbPlan.loadPlan).not.toHaveBeenCalled();
    ctrl.dispose();
  });

  it("resets mix to full SATB on playback end and degrades politely offline", async () => {
    const { runtime, mixCalls } = makeRuntime();
    const ctrl = new HeroAuditionController(runtime);

    ctrl.toggleVoice("alto");
    await vi.waitFor(() => expect(ctrl.getState().playing).toBe(true));

    ctrl.onPlaybackEnded();
    expect(ctrl.getState()).toEqual({ playing: false, loading: false, spotlight: null });
    expect(mixCalls.at(-1)).toEqual({ mode: "full", focusedPartId: null, mutedPartIds: [] });

    const offline = makeRuntime({
      loadDemoJson: vi.fn(async () => { throw new Error("network down"); }),
    });
    const offlineCtrl = new HeroAuditionController(offline.runtime);
    offlineCtrl.togglePlay();
    await vi.waitFor(() => expect(offline.runtime.onAnnounce).toHaveBeenCalledWith("Demo audio is unavailable offline."));
    expect(offlineCtrl.getState()).toEqual({ playing: false, loading: false, spotlight: null });
    ctrl.dispose();
    offlineCtrl.dispose();
  });

  it("AC6-F1..F7: gates sampleAudioFrame to active playing sessions and isolates runtime errors", async () => {
    const freqOut = new Uint8Array(new ArrayBuffer(128));
    const waveOut = new Uint8Array(new ArrayBuffer(256));
    const fixtureFrame = {
      frequencyData: freqOut,
      timeDomainData: waveOut,
      sampleRate: 48000,
      fftSize: 256,
    };

    let resolveWarmup!: () => void;
    const warmup = new Promise<void>((res) => {
      resolveWarmup = res;
    });
    const sampleSpy = vi.fn(() => fixtureFrame);
    const { runtime } = makeRuntime({
      ensureEnginesReady: () => warmup,
      sampleAudioFrame: sampleSpy,
    });
    const ctrl = new HeroAuditionController(runtime);

    // AC6-F1: idle returns null with 0 runtime calls
    expect(ctrl.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    expect(sampleSpy).not.toHaveBeenCalled();

    // AC6-F2: loading returns null with 0 runtime calls
    ctrl.togglePlay();
    expect(ctrl.getState().loading).toBe(true);
    expect(ctrl.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    expect(sampleSpy).not.toHaveBeenCalled();

    // AC6-F3: playing forwards caller buffers and returns exact frame
    resolveWarmup();
    await vi.waitFor(() => expect(ctrl.getState().playing).toBe(true));
    expect(ctrl.sampleAudioFrame(freqOut, waveOut)).toBe(fixtureFrame);
    expect(sampleSpy).toHaveBeenCalledTimes(1);
    expect(sampleSpy).toHaveBeenCalledWith(freqOut, waveOut);

    // AC6-F4: stopped returns null with 0 new calls
    ctrl.stop();
    expect(ctrl.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    expect(sampleSpy).toHaveBeenCalledTimes(1);

    // AC6-F5: disposed while playing returns null with 0 new calls
    ctrl.togglePlay();
    expect(ctrl.getState().playing).toBe(true);
    ctrl.dispose();
    expect(ctrl.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    expect(sampleSpy).toHaveBeenCalledTimes(1);

    // AC6-F6: omitted runtime hook returns null without throwing
    const omitted = makeRuntime();
    const omittedCtrl = new HeroAuditionController(omitted.runtime);
    omittedCtrl.togglePlay();
    await vi.waitFor(() => expect(omittedCtrl.getState().playing).toBe(true));
    expect(() => omittedCtrl.sampleAudioFrame(freqOut, waveOut)).not.toThrow();
    expect(omittedCtrl.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    omittedCtrl.dispose();

    // AC6-F7: throwing runtime hook returns null without throwing
    const throwing = makeRuntime({
      sampleAudioFrame: vi.fn(() => {
        throw new Error("boom");
      }),
    });
    const throwingCtrl = new HeroAuditionController(throwing.runtime);
    throwingCtrl.togglePlay();
    await vi.waitFor(() => expect(throwingCtrl.getState().playing).toBe(true));
    expect(() => throwingCtrl.sampleAudioFrame(freqOut, waveOut)).not.toThrow();
    expect(throwingCtrl.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    throwingCtrl.dispose();
  });
});

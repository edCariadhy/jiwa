import { describe, expect, it, vi } from "vitest";
import type { AudioBackendMode, PlayheadFrame } from "../../contracts/playback";
import { SPOTLIGHT_NON_FOCUSED_GAIN } from "../core/mixAndStage";
import type { AudioSpectrumFrame } from "../ports";
import { buildAbideWithMeEightBarPlan, createPlaybackTestHarness } from "./harness";

describe("WebAudioPlayer PlaybackPort Contract (v2.0)", () => {
  it("1. cold-boots idle -> loading -> hybrid-samples and falls back cleanly on forceSynth or decode failure", async () => {
    const h1 = createPlaybackTestHarness();
    const modes: AudioBackendMode[] = [];
    h1.player.onBackendChange((m) => modes.push(m));

    h1.player.loadPlan(buildAbideWithMeEightBarPlan());
    h1.player.unlock();
    expect(h1.getUnlockCalls()).toBe(1);
    await h1.player.play();

    expect(modes).toEqual(["loading", "hybrid-samples"]);
    expect(h1.player.getBackendMode()).toBe("hybrid-samples");
    expect(h1.player.getTransportState()).toBe("playing");
    expect(h1.scheduledHybrid.length).toBeGreaterThanOrEqual(4);
    h1.player.dispose();

    const h2 = createPlaybackTestHarness({
      vocalResult: { ok: false, reason: "timeout", detail: "exceeded 250ms" },
    });
    h2.player.loadPlan(buildAbideWithMeEightBarPlan());
    await h2.player.play();
    expect(h2.player.getBackendMode()).toBe("synth-fallback");
    expect(h2.scheduledSynth.length).toBeGreaterThanOrEqual(4);
    h2.player.dispose();
  });

  it("2. drives 60fps multi-staff PlayheadFrames across 8-bar Abide With Me (20.000s) under stalled AudioContext", async () => {
    const h = createPlaybackTestHarness({ clockAdvances: false });
    const frames: PlayheadFrame[] = [];
    let ended = 0;

    h.player.onPlayhead((f) => frames.push(f));
    h.player.onEnded(() => ended++);
    h.player.loadPlan(buildAbideWithMeEightBarPlan());
    await h.player.play();

    for (let ms = 25; ms <= 20025; ms += 25) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }

    expect(ended).toBe(1);
    expect(h.player.getTransportState()).toBe("stopped");
    expect(h.hasActiveTimers()).toBe(false);

    const bar4Frame = frames.find((f) => Math.abs(f.timeSec - 9.0) < 0.005);
    expect(bar4Frame).toBeDefined();
    expect(bar4Frame!.activeMeasureId).toBe("m_4");
    expect(bar4Frame!.activeEventIdsByStaff.s_t).toBe("e_t_4_2");
    h.player.dispose();
  });

  it("3. executes Spotlight (-11 dB), Hard Solo, Missing-One, 2D Stage, and non-disruptive AuditionChord", async () => {
    const h = createPlaybackTestHarness({ forceSynth: true });
    h.player.loadPlan(buildAbideWithMeEightBarPlan());
    await h.player.play();

    h.player.setMixState({ mode: "spotlight", focusedPartId: "p_a", mutedPartIds: [] });
    expect(h.latestMix.get("p_a")!.partMixGain).toBe(1.0);
    expect(h.latestMix.get("p_s")!.partMixGain).toBe(SPOTLIGHT_NON_FOCUSED_GAIN);

    h.player.setMixState({ mode: "hard-solo", focusedPartId: "p_t", mutedPartIds: [] });
    expect(h.latestMix.get("p_t")!.partMixGain).toBe(1.0);
    expect(h.latestMix.get("p_s")!.partMixGain).toBe(0.0);

    h.player.setMixState({ mode: "missing-one", focusedPartId: "p_b", mutedPartIds: [] });
    expect(h.latestMix.get("p_b")!.partMixGain).toBe(0.0);
    expect(h.latestMix.get("p_a")!.partMixGain).toBe(1.0);

    h.player.setStagePosition("p_s", { x: 0.0, y: 1.0 });
    expect(h.latestStage.get("p_s")!.pan).toBeCloseTo(-0.85, 6);
    expect(h.latestStage.get("p_s")!.depthGainLinear).toBeCloseTo(Math.pow(10, -0.3), 6);
    expect(h.latestStage.get("p_s")!.lpfHz).toBeCloseTo(2800, 6);

    h.player.auditionChord([67, 63, 58, 51], "soprano");
    expect(h.auditionCalls).toHaveLength(1);
    expect(h.auditionCalls[0]).toHaveLength(4);
    expect(h.player.getTransportState()).toBe("playing");
    h.player.dispose();
  });

  it("4. guards against ghost playback on mid-decode stop() and leaks 0 timers/subscribers/voices over 1,000 cycles", async () => {
    const hGuard = createPlaybackTestHarness({ decodeDeferred: true });
    hGuard.player.loadPlan(buildAbideWithMeEightBarPlan());
    const p = hGuard.player.play();
    hGuard.player.stop();
    hGuard.resolveDeferredDecode(
      { ok: true, decodedCount: 4, elapsedMs: 50 },
      { ok: true, decodedCount: 2, elapsedMs: 50 }
    );
    await p;
    expect(hGuard.player.getTransportState()).toBe("stopped");
    expect(hGuard.scheduledHybrid).toHaveLength(0);
    hGuard.player.dispose();

    const plan1 = buildAbideWithMeEightBarPlan(1);
    const plan2 = buildAbideWithMeEightBarPlan(2);
    for (let i = 0; i < 1000; i++) {
      const h = createPlaybackTestHarness({ forceSynth: true });
      h.player.onPlayhead(() => {});
      h.player.onRateChange(() => {});
      h.player.onEnded(() => {});
      h.player.onBackendChange(() => {});

      h.player.loadPlan(plan1);
      h.player.unlock();
      await h.player.play();
      h.advanceTime(0.05);
      h.player.hotSwapPlan(plan2);
      h.advanceTime(0.05);
      h.player.pause();
      h.player.stop();
      h.player.dispose();

      expect(h.hasActiveTimers()).toBe(false);
      expect(h.player.subscriberCount()).toBe(0);
      expect(h.getActiveVoiceIds().size).toBe(0);
      expect(h.getCloseCalls()).toBe(1);
    }
  });

  it("5. FIX-AC10-01: triggers 0 sample fetches for String Quartet and Piano-only fetches for Clarinet+Piano", async () => {
    const hQ = createPlaybackTestHarness();
    hQ.player.loadPlan({
      scoreRevision: 1,
      tempoBpm: 120,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2,
      measureSpans: [{ measureId: "m1", measureIndex: 0, measureNumber: 1, startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2, beatDurationSec: 0.5 }],
      playheadSpans: [
        { eventId: "e1", partId: "p_vn1", staffId: "s_vn1", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2 },
        { eventId: "e2", partId: "p_vc", staffId: "s_vc", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2 },
      ],
      events: [
        { eventId: "e1", partId: "p_vn1", staffId: "s_vn1", voiceSlot: 0, measureId: "m1", instrument: "strings", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2, timingOffsetUs: 0, midiPitch: 76, velocity: 84, endVelocity: 84 },
        { eventId: "e2", partId: "p_vc", staffId: "s_vc", voiceSlot: 0, measureId: "m1", instrument: "strings", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2, timingOffsetUs: 0, midiPitch: 48, velocity: 84, endVelocity: 84 },
      ],
    });
    await hQ.player.play();
    expect(hQ.pianoZoneCalls.flat()).toEqual([]);
    expect(hQ.vocalZoneCalls.flat()).toEqual([]);
    hQ.player.dispose();

    const hCP = createPlaybackTestHarness();
    hCP.player.loadPlan({
      scoreRevision: 1,
      tempoBpm: 120,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2,
      measureSpans: [{ measureId: "m1", measureIndex: 0, measureNumber: 1, startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2, beatDurationSec: 0.5 }],
      playheadSpans: [
        { eventId: "e_cl", partId: "p_cl", staffId: "s_cl", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2 },
        { eventId: "e_pno", partId: "p_pno", staffId: "s_pno", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2 },
      ],
      events: [
        { eventId: "e_cl", partId: "p_cl", staffId: "s_cl", voiceSlot: 0, measureId: "m1", instrument: "woodwind", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2, timingOffsetUs: 0, midiPitch: 70, velocity: 84, endVelocity: 84 },
        { eventId: "e_pno", partId: "p_pno", staffId: "s_pno", voiceSlot: 0, measureId: "m1", instrument: "piano", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2, timingOffsetUs: 0, midiPitch: 60, velocity: 84, endVelocity: 84 },
      ],
    });
    await hCP.player.play();
    expect(hCP.pianoZoneCalls.flat()).toEqual([60]);
    expect(hCP.vocalZoneCalls.flat()).toEqual([]);
    hCP.player.dispose();
  });

  it("6. AC5-F1..F4: delegates sampleAudioFrame safely across transport states and fences post-dispose reads", async () => {
    const freqOut = new Uint8Array(new ArrayBuffer(128));
    const waveOut = new Uint8Array(new ArrayBuffer(256));
    const fixtureFrame: AudioSpectrumFrame = {
      frequencyData: freqOut,
      timeDomainData: waveOut,
      sampleRate: 48000,
      fftSize: 256,
    };

    // AC5-F1: missing mixBus.sampleSpectrum returns null without throwing
    const hMissing = createPlaybackTestHarness();
    expect(() => hMissing.player.sampleAudioFrame(freqOut, waveOut)).not.toThrow();
    expect(hMissing.player.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    hMissing.player.dispose();

    // AC5-F2 & AC5-F3: forwards caller buffers and delegates while idle, paused, and stopped
    const sampleSpy = vi.fn(() => fixtureFrame);
    const hTap = createPlaybackTestHarness({ forceSynth: true, sampleSpectrum: sampleSpy });

    expect(hTap.player.getTransportState()).toBe("stopped");
    expect(hTap.player.sampleAudioFrame(freqOut, waveOut)).toBe(fixtureFrame);
    expect(sampleSpy).toHaveBeenCalledTimes(1);
    expect(sampleSpy).toHaveBeenLastCalledWith(freqOut, waveOut);

    hTap.player.loadPlan(buildAbideWithMeEightBarPlan());
    await hTap.player.play();
    hTap.player.pause();
    expect(hTap.player.getTransportState()).toBe("paused");
    expect(hTap.player.sampleAudioFrame(freqOut, waveOut)).toBe(fixtureFrame);
    expect(sampleSpy).toHaveBeenCalledTimes(2);

    hTap.player.stop();
    expect(hTap.player.getTransportState()).toBe("stopped");
    expect(hTap.player.sampleAudioFrame(freqOut, waveOut)).toBe(fixtureFrame);
    expect(sampleSpy).toHaveBeenCalledTimes(3);

    // AC5-F4: post-dispose returns null without calling mixBus.sampleSpectrum
    hTap.player.dispose();
    expect(hTap.player.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    expect(sampleSpy).toHaveBeenCalledTimes(3);
  });

  it("7. translates PerformanceClock timestamps to AudioContext time domain across schedule, cancel, and fade", async () => {
    const h = createPlaybackTestHarness({
      clockAdvances: false,
      initialAudioTimeSec: 0,
      initialPerformanceTimeSec: 60,
    });
    h.player.loadPlan(buildAbideWithMeEightBarPlan(1));
    await h.player.play();

    expect(h.scheduledHybrid.length).toBeGreaterThanOrEqual(4);
    for (const cmd of h.scheduledHybrid) {
      expect(cmd.audioStartSec).toBeGreaterThanOrEqual(0);
      expect(cmd.audioStartSec).toBeLessThanOrEqual(0.2);
    }

    h.advancePerformanceTime(0.025);
    h.player.setTempoTrainer({
      rateBps: 9000,
      rampStepBps: 0,
    });
    expect(h.cancelledFromSec.length).toBeGreaterThanOrEqual(1);
    for (const sec of h.cancelledFromSec) {
      expect(sec).toBeGreaterThanOrEqual(0);
      expect(sec).toBeLessThanOrEqual(0.5);
    }

    h.advancePerformanceTime(0.05);
    const plan2 = buildAbideWithMeEightBarPlan(2);
    const swappedPlan2 = {
      ...plan2,
      events: plan2.events.map((ev) =>
        ev.eventId === "e_p_s_1_1" ? { ...ev, midiPitch: 69 } : ev
      ),
    };
    h.player.hotSwapPlan(swappedPlan2);
    // Advance into the lookahead window for the next beat boundary (60/96 / 0.9 ≈ 0.694s).
    h.advancePerformanceTime(0.65);
    h.tickLookahead();
    expect(h.fadedOutVoices.length).toBeGreaterThanOrEqual(1);
    for (const faded of h.fadedOutVoices) {
      expect(faded.atAudioSec).toBeGreaterThanOrEqual(0);
      expect(faded.atAudioSec).toBeLessThanOrEqual(0.5);
    }
    h.player.dispose();
  });

  it("8. auto-promotes from PerformanceClock fallback back to audio-context once AudioContext advances", async () => {
    const h = createPlaybackTestHarness({
      clockAdvances: false,
      initialAudioTimeSec: 0,
      initialPerformanceTimeSec: 60,
    });
    h.player.loadPlan(buildAbideWithMeEightBarPlan(1));
    await h.player.play();
    h.player.pause();

    // Still stalled (<= 0.005): stays on translated performance time near 0s.
    h.advanceAudioTime(0.002);
    h.advancePerformanceTime(0.1);
    await h.player.play();
    const stalledBatch = h.scheduledHybrid.slice(-4);
    expect(stalledBatch.length).toBe(4);
    for (const cmd of stalledBatch) {
      expect(cmd.audioStartSec).toBeGreaterThanOrEqual(0.002);
      expect(cmd.audioStartSec).toBeLessThanOrEqual(0.2);
    }
    h.player.pause();

    // AudioContext advances past stalledAudioTimeSec + 0.005 -> auto-promote to audio-context.
    const beforeCount = h.scheduledHybrid.length;
    h.advanceAudioTime(2.5);
    h.advancePerformanceTime(60); // 120s+ uptime divergence must not affect audio-context anchor
    await h.player.play();
    const promotedBatch = h.scheduledHybrid.slice(beforeCount);
    expect(promotedBatch.length).toBeGreaterThanOrEqual(4);
    for (const cmd of promotedBatch) {
      expect(cmd.audioStartSec).toBeGreaterThanOrEqual(2.5);
      expect(cmd.audioStartSec).toBeLessThanOrEqual(2.7);
    }
    h.player.dispose();
  });

  it("9. re-unlocks synchronously on resumed play() and non-empty auditionChord(), and fences disposed calls", async () => {
    const h = createPlaybackTestHarness();
    h.player.loadPlan(buildAbideWithMeEightBarPlan(1));

    // Empty auditionChord does not call unlockSync.
    h.player.auditionChord([]);
    expect(h.getUnlockCalls()).toBe(0);

    // Audition before first play() unlocks synchronously.
    h.player.auditionChord([60, 64, 67], "soprano");
    expect(h.getUnlockCalls()).toBe(1);

    // Cold play unlocks once (total 2).
    await h.player.play();
    expect(h.getUnlockCalls()).toBe(2);

    // Warm resumed play re-unlocks synchronously (total 3).
    h.player.pause();
    await h.player.play();
    expect(h.getUnlockCalls()).toBe(3);

    // Disposed player throws ErrPlaybackDisposed without invoking unlockSync.
    h.player.dispose();
    await expect(h.player.play()).rejects.toMatchObject({ code: "ErrPlaybackDisposed" });
    expect(() => h.player.auditionChord([60])).toThrow(
      expect.objectContaining({ code: "ErrPlaybackDisposed" })
    );
    expect(h.getUnlockCalls()).toBe(3);
  });
});

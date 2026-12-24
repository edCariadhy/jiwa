import { describe, expect, it } from "vitest";
import type { AudioBackendMode, PlayheadFrame } from "../../contracts/playback";
import { SPOTLIGHT_NON_FOCUSED_GAIN } from "../core/mixAndStage";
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
});

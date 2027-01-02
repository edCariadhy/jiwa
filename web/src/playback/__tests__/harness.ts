import { vi } from "vitest";
import type {
  MeasureSpan,
  PartTimbrePlan,
  PlaybackPlan,
  PlayheadSpan,
  TimedEvent,
} from "../../contracts/playback";
import { resolvePlaybackConfig } from "../config";
import type {
  AudioSessionPort,
  AudioSpectrumTapPort,
  AuditionNoteCommand,
  AuditionVoicePort,
  ClockPort,
  FrameSchedulerPort,
  PartMixBusPort,
  PartMixTarget,
  PlaybackPartRole,
  SampleDecodeResult,
  SampleLoaderPort,
  ScheduledNoteCommand,
  StageAcousticParams,
  TimbreFormantBusPort,
  VoiceRendererPort,
} from "../ports";
import { WebAudioPlayer } from "../webAudioPlayer";

export function createPlaybackTestHarness(opts?: {
  forceSynth?: boolean;
  clockAdvances?: boolean;
  pianoResult?: SampleDecodeResult;
  vocalResult?: SampleDecodeResult;
  decodeDeferred?: boolean;
  unlockStatus?: "running" | "resuming" | "unavailable";
  sampleSpectrum?: AudioSpectrumTapPort["sampleSpectrum"];
  initialAudioTimeSec?: number;
  initialPerformanceTimeSec?: number;
}) {
  let audioTimeSec = opts?.initialAudioTimeSec ?? 10.0;
  let performanceTimeSec = opts?.initialPerformanceTimeSec ?? 10.0;
  let lookaheadCb: (() => void) | null = null;
  let playheadCb: (() => void) | null = null;
  let unlockCalls = 0;
  let closeCalls = 0;
  const pianoZoneCalls: Array<readonly number[]> = [];
  const vocalZoneCalls: Array<readonly number[]> = [];

  let resolvePianoDecode: ((res: SampleDecodeResult) => void) | null = null;
  let resolveVocalDecode: ((res: SampleDecodeResult) => void) | null = null;

  const scheduledHybrid: ScheduledNoteCommand[] = [];
  const scheduledSynth: ScheduledNoteCommand[] = [];
  const activeVoices = new Map<string, number>();
  const fadedOutVoices: Array<{ voiceId: string; atAudioSec: number; fadeSec: number }> = [];
  const cancelledFromSec: number[] = [];
  const auditionCalls: AuditionNoteCommand[][] = [];
  const latestMix = new Map<string, PartMixTarget>();
  const latestStage = new Map<string, StageAcousticParams>();
  const ensuredBuses = new Map<string, PlaybackPartRole>();
  const appliedTimbreFormants: Array<{
    partId: string;
    timbre: PartTimbrePlan | undefined;
    rampSec: number;
  }> = [];

  const audioSession: AudioSessionPort = {
    unlockSync: () => {
      unlockCalls++;
      return opts?.unlockStatus ?? "running";
    },
    probeClockAdvance: async () => opts?.clockAdvances ?? true,
    getCurrentTimeSec: () => audioTimeSec,
    close: async () => {
      closeCalls++;
    },
  };

  const audioContextClock: ClockPort = {
    nowSec: () => audioTimeSec,
    isRunning: () => true,
    kind: () => "audio-context",
  };

  const performanceClock: ClockPort = {
    nowSec: () => performanceTimeSec,
    isRunning: () => true,
    kind: () => "performance",
  };

  const sampleLoader: SampleLoaderPort = {
    ensurePianoZonesDecoded: async (zoneIds) => {
      pianoZoneCalls.push(zoneIds);
      if (opts?.decodeDeferred) {
        return new Promise<SampleDecodeResult>((resolve) => {
          resolvePianoDecode = resolve;
        });
      }
      return opts?.pianoResult ?? { ok: true, decodedCount: zoneIds.length, elapsedMs: 10 };
    },
    ensureVocalZonesDecoded: async (zoneIds) => {
      vocalZoneCalls.push(zoneIds);
      if (opts?.decodeDeferred) {
        return new Promise<SampleDecodeResult>((resolve) => {
          resolveVocalDecode = resolve;
        });
      }
      return opts?.vocalResult ?? { ok: true, decodedCount: zoneIds.length, elapsedMs: 8 };
    },
    getDecodedAsset: () => undefined,
    dispose: vi.fn(),
  };

  const mixBus: PartMixBusPort & TimbreFormantBusPort & Partial<AudioSpectrumTapPort> = {
    ensurePartBus: (partId, role) => {
      ensuredBuses.set(partId, role);
    },
    applyMixTargets: (targets) => {
      for (const t of targets) latestMix.set(t.partId, t);
    },
    applyStageParams: (partId, params) => {
      latestStage.set(partId, params);
    },
    applyTimbreFormants: (partId, timbre, rampSec) => {
      appliedTimbreFormants.push({ partId, timbre, rampSec });
    },
    ...(opts?.sampleSpectrum ? { sampleSpectrum: opts.sampleSpectrum } : {}),
    dispose: vi.fn(),
  };

  const makeVoiceSpy = (bucket: ScheduledNoteCommand[]): VoiceRendererPort => ({
    scheduleNote: (cmd) => {
      if (activeVoices.has(cmd.voiceId)) {
        throw new Error(`Double-triggered voiceId: ${cmd.voiceId}`);
      }
      activeVoices.set(cmd.voiceId, cmd.audioStartSec + cmd.durationSec + 0.02);
      bucket.push(cmd);
    },
    cancelVoicesFrom: (audioStartSec) => {
      cancelledFromSec.push(audioStartSec);
      for (const v of [...bucket]) {
        if (v.audioStartSec >= audioStartSec - 1e-6) {
          activeVoices.delete(v.voiceId);
        }
      }
    },
    fadeOutVoice: (voiceId, atAudioSec, fadeSec) => {
      fadedOutVoices.push({ voiceId, atAudioSec, fadeSec });
      activeVoices.delete(voiceId);
    },
    stopAll: () => {
      activeVoices.clear();
    },
  });

  const hybridVoice = makeVoiceSpy(scheduledHybrid);
  const synthVoice = makeVoiceSpy(scheduledSynth);

  const auditionVoice: AuditionVoicePort = {
    playChord: (cmds) => {
      auditionCalls.push(cmds.slice());
    },
    stopAll: vi.fn(),
  };

  const scheduler: FrameSchedulerPort = {
    startLookahead: (_ms, cb) => {
      lookaheadCb = cb;
    },
    stopLookahead: () => {
      lookaheadCb = null;
    },
    startPlayheadLoop: (cb) => {
      playheadCb = cb;
    },
    stopPlayheadLoop: () => {
      playheadCb = null;
    },
  };

  const player = new WebAudioPlayer({
    config: resolvePlaybackConfig({
      forceSynth: opts?.forceSynth ?? false,
      decodeTimeoutMs: 250,
      clockProbeMs: 100,
    }),
    audioSession,
    audioContextClock,
    performanceClock,
    sampleLoader,
    mixBus,
    hybridVoice,
    synthVoice,
    auditionVoice,
    scheduler,
  });

  return {
    player,
    advanceTime: (deltaSec: number) => {
      audioTimeSec += deltaSec;
      performanceTimeSec += deltaSec;
      for (const [id, endSec] of activeVoices.entries()) {
        if (audioTimeSec >= endSec) {
          activeVoices.delete(id);
        }
      }
    },
    advanceAudioTime: (deltaSec: number) => {
      audioTimeSec += deltaSec;
      for (const [id, endSec] of activeVoices.entries()) {
        if (audioTimeSec >= endSec) {
          activeVoices.delete(id);
        }
      }
    },
    advancePerformanceTime: (deltaSec: number) => {
      performanceTimeSec += deltaSec;
    },
    nowSec: () => audioTimeSec,
    tickLookahead: () => lookaheadCb?.(),
    tickPlayhead: () => playheadCb?.(),
    hasActiveTimers: () => lookaheadCb !== null || playheadCb !== null,
    getUnlockCalls: () => unlockCalls,
    getCloseCalls: () => closeCalls,
    pianoZoneCalls,
    vocalZoneCalls,
    getActiveVoiceIds: () => new Set(activeVoices.keys()),
    scheduledHybrid,
    scheduledSynth,
    fadedOutVoices,
    cancelledFromSec,
    auditionCalls,
    latestMix,
    latestStage,
    ensuredBuses,
    appliedTimbreFormants,
    resolveDeferredDecode: (piano: SampleDecodeResult, vocal: SampleDecodeResult) => {
      resolvePianoDecode?.(piano);
      resolveVocalDecode?.(vocal);
    },
  };
}

export function buildAbideWithMeEightBarPlan(revision = 1, bpm = 96): PlaybackPlan {
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const parts = [
    { partId: "p_s", staffId: "s_s", pitch: 67 },
    { partId: "p_a", staffId: "s_a", pitch: 63 },
    { partId: "p_t", staffId: "s_t", pitch: 58 },
    { partId: "p_b", staffId: "s_b", pitch: 51 },
  ];

  const measureSpans: MeasureSpan[] = [];
  const events: TimedEvent[] = [];
  const playheadSpans: PlayheadSpan[] = [];

  for (let bar = 0; bar < 8; bar++) {
    const barStart = bar * barSec;
    measureSpans.push({
      measureId: `m_${bar + 1}`,
      measureIndex: bar,
      measureNumber: bar + 1,
      startBeat: { num: bar, den: 1 },
      durationBeat: { num: 1, den: 1 },
      startSec: barStart,
      durationSec: barSec,
      beatDurationSec: beatSec,
    });

    for (const p of parts) {
      if (bar === 3 && p.partId === "p_t") {
        events.push(
          {
            eventId: "e_t_4_1",
            tiedEventIds: ["e_t_4_1", "e_t_4_2"],
            partId: "p_t",
            staffId: "s_t",
            voiceSlot: 0,
            measureId: "m_4",
            instrument: "vocal",
            startBeat: { num: 3, den: 1 },
            durationBeat: { num: 3, den: 4 },
            startSec: barStart,
            durationSec: beatSec * 3,
            timingOffsetUs: 0,
            midiPitch: 58,
            velocity: 86,
            endVelocity: 86,
          },
          {
            eventId: "e_t_4_3",
            partId: "p_t",
            staffId: "s_t",
            voiceSlot: 0,
            measureId: "m_4",
            instrument: "vocal",
            startBeat: { num: 15, den: 4 },
            durationBeat: { num: 1, den: 4 },
            startSec: barStart + beatSec * 3,
            durationSec: beatSec,
            timingOffsetUs: 0,
            midiPitch: 58,
            velocity: 86,
            endVelocity: 86,
          }
        );
        playheadSpans.push(
          {
            eventId: "e_t_4_1",
            partId: "p_t",
            staffId: "s_t",
            measureId: "m_4",
            startBeat: { num: 3, den: 1 },
            durationBeat: { num: 1, den: 2 },
            startSec: barStart,
            durationSec: beatSec * 2,
          },
          {
            eventId: "e_t_4_2",
            tiedFromId: "e_t_4_1",
            partId: "p_t",
            staffId: "s_t",
            measureId: "m_4",
            startBeat: { num: 7, den: 2 },
            durationBeat: { num: 1, den: 4 },
            startSec: barStart + beatSec * 2,
            durationSec: beatSec,
          },
          {
            eventId: "e_t_4_3",
            partId: "p_t",
            staffId: "s_t",
            measureId: "m_4",
            startBeat: { num: 15, den: 4 },
            durationBeat: { num: 1, den: 4 },
            startSec: barStart + beatSec * 3,
            durationSec: beatSec,
          }
        );
        continue;
      }

      events.push({
        eventId: `e_${p.partId}_${bar + 1}_1`,
        partId: p.partId,
        staffId: p.staffId,
        voiceSlot: 0,
        measureId: `m_${bar + 1}`,
        instrument: "vocal",
        startBeat: { num: bar, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: barStart,
        durationSec: barSec,
        timingOffsetUs: 0,
        midiPitch: p.pitch,
        velocity: 86,
        endVelocity: 86,
      });
      playheadSpans.push({
        eventId: `e_${p.partId}_${bar + 1}_1`,
        partId: p.partId,
        staffId: p.staffId,
        measureId: `m_${bar + 1}`,
        startBeat: { num: bar, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: barStart,
        durationSec: barSec,
      });
    }
  }

  events.sort((a, b) => a.startSec - b.startSec);
  return {
    scoreRevision: revision,
    tempoBpm: bpm,
    totalDurationBeat: { num: 8, den: 1 },
    totalDurationSec: barSec * 8,
    events,
    playheadSpans,
    measureSpans,
  };
}

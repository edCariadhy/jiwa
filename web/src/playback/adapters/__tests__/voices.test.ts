import { describe, expect, it, vi } from "vitest";
import type { ScheduledNoteCommand } from "../../ports";
import { HybridAuditionVoiceAdapter } from "../auditionVoice";
import { HybridSampleVoiceAdapter } from "../hybridVoiceRenderer";
import { WebAudioPartMixBusAdapter } from "../partMixBus";
import { FetchWebAudioSampleLoader } from "../sampleLoader";
import { SYNTH_TIMBRES, SynthFallbackVoiceAdapter } from "../synthFallbackVoice";
import { WebAudioSessionAdapter } from "../webAudioSession";

function createFakeParam(initial = 1) {
  const param = {
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
  return param;
}

function createVoiceAudioEnv() {
  const createdSources: Array<{
    buffer: AudioBuffer | null;
    loop: boolean;
    loopStart: number;
    loopEnd: number;
    playbackRate: ReturnType<typeof createFakeParam>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    stopCount: number;
  }> = [];

  const createdOscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createFakeParam>;
    detune: ReturnType<typeof createFakeParam>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    stopCount: number;
  }> = [];

  const makeAudioBuffer = (channels: number, length: number, sr: number): AudioBuffer => {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate: sr,
      duration: length / sr,
      getChannelData: (ch: number) => data[ch]!,
    } as unknown as AudioBuffer;
  };

  const createdGains: Array<{ gain: ReturnType<typeof createFakeParam> }> = [];

  const ctx = {
    state: "running" as AudioContextState,
    currentTime: 5.0,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createBuffer: vi.fn((c: number, l: number, sr: number) => makeAudioBuffer(c, l, sr)),
    decodeAudioData: vi.fn(async () => makeAudioBuffer(1, 22050, 22050)),
    createGain: vi.fn(() => {
      const g = {
        gain: createFakeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdGains.push(g);
      return g as unknown as GainNode;
    }),
    createBiquadFilter: vi.fn(() => ({
      type: "lowpass" as BiquadFilterType,
      frequency: createFakeParam(1000),
      Q: createFakeParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createStereoPanner: vi.fn(() => ({
      pan: createFakeParam(0),
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: createFakeParam(-12),
      knee: createFakeParam(12),
      ratio: createFakeParam(4),
      attack: createFakeParam(0.005),
      release: createFakeParam(0.12),
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null as AudioBuffer | null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: createFakeParam(1),
        start: vi.fn(),
        stopCount: 0,
        stop: vi.fn(() => {
          src.stopCount++;
          if (src.stopCount > 1) {
            throw new DOMException("Cannot call stop more than once", "InvalidStateError");
          }
        }),
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdSources.push(src);
      return src as unknown as AudioBufferSourceNode;
    }),
    createOscillator: vi.fn(() => {
      const osc = {
        type: "sine" as OscillatorType,
        frequency: createFakeParam(440),
        detune: createFakeParam(0),
        start: vi.fn(),
        stopCount: 0,
        stop: vi.fn(() => {
          osc.stopCount++;
          if (osc.stopCount > 1) {
            throw new DOMException("Cannot call stop more than once", "InvalidStateError");
          }
        }),
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdOscillators.push(osc);
      return osc as unknown as OscillatorNode;
    }),
  } as unknown as AudioContext;

  const session = new WebAudioSessionAdapter(() => ctx);
  session.unlockSync();
  return { ctx, session, createdSources, createdOscillators, createdGains };
}

function makeNoteCmd(overrides?: Partial<ScheduledNoteCommand>): ScheduledNoteCommand {
  return {
    voiceId: "v_1",
    eventId: "e_1",
    partId: "p_s",
    staffId: "s_s",
    voiceSlot: 0,
    instrument: "vocal",
    midiPitch: 67,
    pianoRootMidi: 66,
    pianoPlaybackRate: Math.pow(2, 1 / 12),
    vocalRootMidi: 72,
    vocalPlaybackRate: Math.pow(2, -5 / 12),
    velocity: 70,
    endVelocity: 105,
    audioStartSec: 5.2,
    durationSec: 1.0,
    ...overrides,
  };
}

describe("HybridSampleVoiceAdapter, SynthFallbackVoiceAdapter & HybridAuditionVoiceAdapter", () => {
  it("schedules looped Vocal WAV + Piano attack layer, routes through PartMixBus, and prevents double-stop InvalidStateError", async () => {
    const env = createVoiceAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
      fetchFn: vi.fn(async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(8),
      })) as unknown as typeof fetch,
    });
    await loader.ensurePianoZonesDecoded([66], 250);
    await loader.ensureVocalZonesDecoded([72], 250);

    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_s", "soprano");

    const hybrid = new HybridSampleVoiceAdapter(env.session, loader, mixBus, 0.015);
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_sop_1", audioStartSec: 5.2 }));
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_sop_2", audioStartSec: 6.2 }));
    expect(hybrid.activeVoiceCount()).toBe(2);

    // Vocal layer has loop=true; Piano layer has loop=false
    expect(env.createdSources[0]!.loop).toBe(true);
    expect(env.createdSources[1]!.loop).toBe(false);

    // Fade out v_sop_1 twice -> per-voice stopped guard prevents second stop() call (0 InvalidStateError)
    hybrid.fadeOutVoice("v_sop_1", 5.5, 0.015);
    hybrid.fadeOutVoice("v_sop_1", 5.5, 0.015);
    expect(hybrid.activeVoiceCount()).toBe(1);

    // Cancel future voices >= 6.0 (audioStartSec=6.2 > now=5.0) -> silenced at now=5.0 & stopped at 6.2 (zero 2-7ms click)
    const futureVoiceGain = env.createdGains.at(-1)!;
    hybrid.cancelVoicesFrom(6.0);
    expect(futureVoiceGain.gain.cancelScheduledValues).toHaveBeenCalledWith(5.0);
    expect(futureVoiceGain.gain.setValueAtTime).toHaveBeenCalledWith(0.0001, 5.0);
    expect(env.createdSources[2]!.stop).toHaveBeenCalledWith(6.2);
    hybrid.cancelVoicesFrom(6.0);
    hybrid.stopAll(0.015);
    expect(hybrid.activeVoiceCount()).toBe(0);
  });

  it("handles SynthFallbackVoiceAdapter cancelVoicesFrom, fadeOutVoice, stopAll, and headless null AudioContext", () => {
    const env = createVoiceAudioEnv();
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_a", "alto");

    const synth = new SynthFallbackVoiceAdapter(env.session, mixBus, 0.015);
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_a1", partId: "p_a", audioStartSec: 5.1 }));
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_a2", partId: "p_a", audioStartSec: 5.8 }));
    expect(synth.activeVoiceCount()).toBe(2);

    synth.fadeOutVoice("v_a1", 5.3, 0.015);
    expect(synth.activeVoiceCount()).toBe(1);
    const futureSynthEnv = env.createdGains.at(-1)!;
    synth.cancelVoicesFrom(5.7);
    expect(futureSynthEnv.gain.cancelScheduledValues).toHaveBeenCalledWith(5.0);
    expect(futureSynthEnv.gain.setValueAtTime).toHaveBeenCalledWith(0.0001, 5.0);
    expect(env.createdOscillators[2]!.stop).toHaveBeenCalledWith(5.8);
    expect(synth.activeVoiceCount()).toBe(0);

    // Headless null context safety
    const headlessSession = new WebAudioSessionAdapter(() => null);
    const headlessSynth = new SynthFallbackVoiceAdapter(headlessSession, null, 0.015);
    expect(() => headlessSynth.scheduleNote(makeNoteCmd())).not.toThrow();
    expect(() => headlessSynth.cancelVoicesFrom(0)).not.toThrow();
    expect(() => headlessSynth.fadeOutVoice("v_1", 0, 0.015)).not.toThrow();
    expect(() => headlessSynth.stopAll(0.015)).not.toThrow();
  });

  it("plays Chord-Stack previews in HybridAuditionVoiceAdapter without leaking nodes", () => {
    const env = createVoiceAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
    });
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    const audition = new HybridAuditionVoiceAdapter(env.session, loader, mixBus, 0.015);

    audition.playChord([
      {
        midiPitch: 67,
        pianoRootMidi: 66,
        pianoPlaybackRate: 1.06,
        vocalRootMidi: 72,
        vocalPlaybackRate: 0.75,
        role: "soprano",
        velocity: 88,
        durationSec: 0.65,
      },
      {
        midiPitch: 63,
        pianoRootMidi: 63,
        pianoPlaybackRate: 1.0,
        vocalRootMidi: 60,
        vocalPlaybackRate: 1.19,
        role: "alto",
        velocity: 88,
        durationSec: 0.65,
      },
    ]);
    expect(audition.activeCount()).toBe(2);
    audition.stopAll(0.015);
    expect(audition.activeCount()).toBe(0);
  });

  it("EMP6 / FIX-AC10-02..03: delegates non-sampled instruments with 6 distinct timbres and forwards cancel/fade/stop/activeVoiceCount", () => {
    expect(Object.keys(SYNTH_TIMBRES).sort()).toEqual([
      "brass",
      "organ",
      "piano",
      "strings",
      "vocal",
      "woodwind",
    ]);

    const env = createVoiceAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
    });
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_vn", "violin");
    mixBus.ensurePartBus("p_cl", "clarinet");

    const hybrid = new HybridSampleVoiceAdapter(env.session, loader, mixBus, 0.015);
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_vn", partId: "p_vn", instrument: "strings", audioStartSec: 5.2 }));
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_cl", partId: "p_cl", instrument: "woodwind", audioStartSec: 6.2 }));
    expect(hybrid.activeVoiceCount()).toBe(2);
    expect(env.createdSources).toHaveLength(0);
    expect(env.createdOscillators[0]!.type).toBe("sawtooth");
    expect(env.createdOscillators[2]!.type).toBe("square");

    hybrid.fadeOutVoice("v_vn", 5.4, 0.015);
    expect(hybrid.activeVoiceCount()).toBe(1);
    hybrid.cancelVoicesFrom(6.0);
    expect(hybrid.activeVoiceCount()).toBe(0);

    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_org", partId: "p_cl", instrument: "organ", audioStartSec: 5.5 }));
    expect(hybrid.activeVoiceCount()).toBe(1);
    hybrid.stopAll(0.015);
    expect(hybrid.activeVoiceCount()).toBe(0);

    // Audition waveform mapping for chamber roles
    const audition = new HybridAuditionVoiceAdapter(env.session, loader, mixBus, 0.015);
    const oscBefore = env.createdOscillators.length;
    audition.playChord([
      { midiPitch: 67, pianoRootMidi: 66, pianoPlaybackRate: 1, vocalRootMidi: 72, vocalPlaybackRate: 1, role: "violin", velocity: 88, durationSec: 0.4 },
      { midiPitch: 60, pianoRootMidi: 60, pianoPlaybackRate: 1, vocalRootMidi: 60, vocalPlaybackRate: 1, role: "clarinet", velocity: 88, durationSec: 0.4 },
      { midiPitch: 55, pianoRootMidi: 54, pianoPlaybackRate: 1, vocalRootMidi: 60, vocalPlaybackRate: 1, role: "piano", velocity: 88, durationSec: 0.4 },
    ]);
    expect(env.createdOscillators.slice(oscBefore).map((o) => o.type)).toEqual([
      "sawtooth",
      "square",
      "triangle",
    ]);
    audition.stopAll(0.015);
  });
});

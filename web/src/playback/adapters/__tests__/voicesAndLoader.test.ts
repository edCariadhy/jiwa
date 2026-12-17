import { describe, expect, it, vi } from "vitest";
import { PianoSamplerVoiceAdapter } from "../pianoSamplerVoice";
import { FetchWebAudioSampleLoader } from "../sampleLoader";
import { SynthFallbackVoiceAdapter } from "../synthFallbackVoice";
import { WebAudioSessionAdapter } from "../webAudioSession";

function createFakeParam(initial = 1) {
  const param = {
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
  return param;
}

function createFakeWebAudioEnv(decodedChannelData?: Float32Array) {
  const createdSources: Array<{
    buffer: AudioBuffer | null;
    playbackRate: ReturnType<typeof createFakeParam>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const createdOscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createFakeParam>;
    detune: ReturnType<typeof createFakeParam>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const createdGains: Array<{
    gain: ReturnType<typeof createFakeParam>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const sampleRate = 44100;
  const rawSamples = decodedChannelData ?? new Float32Array(sampleRate);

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

  const ctx = {
    state: "running" as AudioContextState,
    currentTime: 2.0,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createBuffer: vi.fn((channels: number, length: number, sr: number) =>
      makeAudioBuffer(channels, length, sr)
    ),
    decodeAudioData: vi.fn(async () => {
      const buf = makeAudioBuffer(1, rawSamples.length, sampleRate);
      buf.getChannelData(0).set(rawSamples);
      return buf;
    }),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null as AudioBuffer | null,
        playbackRate: createFakeParam(1),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdSources.push(src);
      return src as unknown as AudioBufferSourceNode;
    }),
    createGain: vi.fn(() => {
      const g = {
        gain: createFakeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdGains.push(g);
      return g as unknown as GainNode;
    }),
    createOscillator: vi.fn(() => {
      const osc = {
        type: "sine" as OscillatorType,
        frequency: createFakeParam(440),
        detune: createFakeParam(0),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdOscillators.push(osc);
      return osc as unknown as OscillatorNode;
    }),
    createBiquadFilter: vi.fn(() => ({
      type: "lowpass" as BiquadFilterType,
      frequency: createFakeParam(1000),
      Q: createFakeParam(1),
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
  } as unknown as AudioContext;

  const session = new WebAudioSessionAdapter(() => ctx);
  session.unlockSync();

  return { ctx, session, createdSources, createdOscillators, createdGains };
}

describe("FetchWebAudioSampleLoader", () => {
  it("fetches strictly relative local URLs, decodes requiredZones, and trims leading silence", async () => {
    const sampleRate = 44100;
    const priming = Math.round(sampleRate * 0.024);
    const pcm = new Float32Array(sampleRate);
    pcm.fill(0.5, priming);

    const env = createFakeWebAudioEnv(pcm);
    const fetchedUrls: string[] = [];

    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
      fetchFn: vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        fetchedUrls.push(url);
        expect(url).not.toMatch(/^https?:\/\//);
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => new ArrayBuffer(16),
        } as unknown as Response;
      }),
    });

    const res = await loader.ensureZonesDecoded([66, 69], 250);
    expect(res).toMatchObject({ ok: true, decodedCount: 2 });
    expect(fetchedUrls).toEqual(["./audio/piano-66-gb4.mp3", "./audio/piano-69-a4.mp3"]);

    const buf66 = loader.getDecodedBuffer(66);
    expect(buf66).toBeDefined();
    expect(buf66!.trimmedLeadingSamples).toBe(priming);
    expect(buf66!.audioBuffer.length).toBe(sampleRate - priming);

    // Second call uses cache (0 extra fetches)
    const res2 = await loader.ensureZonesDecoded([66, 69], 250);
    expect(res2).toMatchObject({ ok: true, decodedCount: 0 });
    expect(fetchedUrls).toHaveLength(2);

    loader.dispose();
    expect(loader.getDecodedBuffer(66)).toBeUndefined();
  });

  it("returns timeout failure when decode exceeds decodeTimeoutMs", async () => {
    const env = createFakeWebAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
      fetchFn: vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("Aborted")));
          })
      ),
    });

    const res = await loader.ensureZonesDecoded([60], 20);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("timeout");
    }
  });
});

describe("PianoSamplerVoiceAdapter & SynthFallbackVoiceAdapter", () => {
  it("schedules AudioBufferSourceNode at exact playbackRate, applies 15ms fade, and clears active voices", async () => {
    const env = createFakeWebAudioEnv(new Float32Array(44100).fill(0.5));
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
    await loader.ensureZonesDecoded([66], 250);

    const voice = new PianoSamplerVoiceAdapter(env.session, loader, 0.015);
    expect(voice.mode()).toBe("piano");

    const rate = Math.pow(2, (67 - 66) / 12);
    voice.scheduleNote({
      eventId: "e_1",
      midiPitch: 67,
      rootMidi: 66,
      playbackRate: rate,
      velocity: 90,
      audioStartSec: 2.1,
      durationSec: 0.25,
    });

    expect(voice.activeVoiceCount()).toBe(1);
    const src = env.createdSources[0]!;
    expect(src.playbackRate.setValueAtTime).toHaveBeenCalledWith(rate, 2.1);
    expect(src.start).toHaveBeenCalledWith(2.1);
    expect(src.stop).toHaveBeenCalledWith(2.1 + 0.25 + 0.015 + 0.005);

    // Natural onended clears active registry
    src.onended?.();
    expect(voice.activeVoiceCount()).toBe(0);

    // Re-schedule and stopAll(0.015)
    voice.scheduleNote({
      eventId: "e_2",
      midiPitch: 67,
      rootMidi: 66,
      playbackRate: rate,
      velocity: 90,
      audioStartSec: 2.5,
      durationSec: 0.5,
    });
    expect(voice.activeVoiceCount()).toBe(1);
    voice.stopAll(0.015);
    expect(voice.activeVoiceCount()).toBe(0);
    expect(env.createdSources[1]!.stop).toHaveBeenCalledWith(2.0 + 0.015 + 0.005);
  });

  it("schedules 2-oscillator + lowpass ADSR in SynthFallbackVoiceAdapter and no-ops safely when AudioContext is absent", () => {
    const env = createFakeWebAudioEnv();
    const synth = new SynthFallbackVoiceAdapter(env.session, 0.015);
    expect(synth.mode()).toBe("synth-fallback");

    synth.scheduleNote({
      eventId: "e_1",
      midiPitch: 69,
      rootMidi: 69,
      playbackRate: 1,
      velocity: 90,
      audioStartSec: 2.0,
      durationSec: 0.5,
    });

    expect(synth.activeVoiceCount()).toBe(1);
    expect(env.createdOscillators).toHaveLength(2);
    expect(env.createdOscillators[0]!.type).toBe("triangle");
    expect(env.createdOscillators[0]!.frequency.setValueAtTime).toHaveBeenCalledWith(440, 2.0);
    expect(env.createdOscillators[1]!.type).toBe("sine");
    expect(env.createdOscillators[1]!.detune.setValueAtTime).toHaveBeenCalledWith(3, 2.0);

    synth.stopAll(0.015);
    expect(synth.activeVoiceCount()).toBe(0);

    // Missing AudioContext no-ops cleanly without throwing
    const headlessSession = new WebAudioSessionAdapter(() => null);
    const headlessSynth = new SynthFallbackVoiceAdapter(headlessSession, 0.015);
    expect(() =>
      headlessSynth.scheduleNote({
        eventId: "e_2",
        midiPitch: 60,
        rootMidi: 60,
        playbackRate: 1,
        velocity: 90,
        audioStartSec: 0,
        durationSec: 0.5,
      })
    ).not.toThrow();
    expect(() => headlessSynth.stopAll(0.015)).not.toThrow();
  });
});

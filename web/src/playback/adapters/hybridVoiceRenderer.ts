import { velocityToBrightnessScale, velocityToMusicalGain } from "../core/studioExpression";
import { TimbreProfileVO, shouldUseSampleLayerForTimbre } from "../core/timbrePresets";
import type { SampleLoaderPort, ScheduledNoteCommand, VoiceRendererPort } from "../ports";
import type { WebAudioPartMixBusAdapter } from "./partMixBus";
import { SynthFallbackVoiceAdapter } from "./synthFallbackVoice";
import type { WebAudioSessionAdapter } from "./webAudioSession";

function clampLiveCutoffHz(baseCutoffHz: number, velocity: number): number {
  return Math.max(200, Math.min(18000, baseCutoffHz * velocityToBrightnessScale(velocity)));
}

interface ActiveSampleVoice {
  readonly voiceId: string;
  readonly audioStartSec: number;
  readonly sources: AudioBufferSourceNode[];
  readonly lfos: OscillatorNode[];
  readonly filters: BiquadFilterNode[];
  readonly extraGains: GainNode[];
  readonly gains: GainNode[];
  stopped: boolean;
}

/**
 * Web Audio sampler voice renderer scheduling Piano one-shot MP3 buffers and
 * looped Vocal excitation WAV buffers onto per-part PartMixBus channels with
 * hairpin velocity envelopes, 15ms release fades, and zero-double-stop guarantees.
 */
export class HybridSampleVoiceAdapter implements VoiceRendererPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly sampleLoader: SampleLoaderPort;
  private readonly mixBus: WebAudioPartMixBusAdapter;
  private readonly releaseFadeSec: number;
  private readonly synthDelegate: SynthFallbackVoiceAdapter;
  private readonly activeVoices = new Map<string, ActiveSampleVoice>();

  constructor(
    session: WebAudioSessionAdapter,
    sampleLoader: SampleLoaderPort,
    mixBus: WebAudioPartMixBusAdapter,
    releaseFadeSec = 0.015,
    synthDelegate?: SynthFallbackVoiceAdapter
  ) {
    this.session = session;
    this.sampleLoader = sampleLoader;
    this.mixBus = mixBus;
    this.releaseFadeSec = releaseFadeSec;
    this.synthDelegate =
      synthDelegate ?? new SynthFallbackVoiceAdapter(session, mixBus, releaseFadeSec);
  }

  activeVoiceCount(): number {
    return this.activeVoices.size + this.synthDelegate.activeVoiceCount();
  }

  scheduleNote(cmd: ScheduledNoteCommand): void {
    if (cmd.timbre) {
      this.scheduleTimbreNote(cmd);
      return;
    }
    if (cmd.instrument !== "vocal" && cmd.instrument !== "piano") {
      this.synthDelegate.scheduleNote(cmd);
      return;
    }
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") return;

    const inputs = this.mixBus.getPartInputs(cmd.partId);
    const fallbackMaster = inputs ? null : this.mixBus.getMasterNode();
    if (!inputs && !fallbackMaster) return;

    const sources: AudioBufferSourceNode[] = [];
    const gains: GainNode[] = [];
    const startGain = velocityToMusicalGain(cmd.velocity, 0.9);
    const endGain = velocityToMusicalGain(cmd.endVelocity, 0.9);
    const noteEndSec = cmd.audioStartSec + cmd.durationSec;
    const releaseEndSec = noteEndSec + this.releaseFadeSec;

    const entry: ActiveSampleVoice = {
      voiceId: cmd.voiceId,
      audioStartSec: cmd.audioStartSec,
      sources,
      lfos: [],
      filters: [],
      extraGains: [],
      gains,
      stopped: false,
    };

    const scheduleLayer = (
      assetKind: "piano" | "vocal",
      zoneId: number,
      rate: number,
      dest: AudioNode,
      loop: boolean
    ) => {
      const asset = this.sampleLoader.getDecodedAsset(
        assetKind,
        zoneId as Parameters<SampleLoaderPort["getDecodedAsset"]>[1]
      );
      if (!asset) return;

      const source = ctx.createBufferSource();
      source.buffer = asset.audioBuffer;
      source.playbackRate.setValueAtTime(rate, cmd.audioStartSec);
      if (loop) {
        source.loop = true;
        source.loopStart = asset.loopStartSec;
        source.loopEnd = asset.loopEndSec;
      }

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(startGain, cmd.audioStartSec);
      if (Math.abs(endGain - startGain) > 1e-4) {
        voiceGain.gain.linearRampToValueAtTime(endGain, noteEndSec);
      } else {
        voiceGain.gain.setValueAtTime(startGain, noteEndSec);
      }
      voiceGain.gain.linearRampToValueAtTime(0.0001, releaseEndSec);

      source.connect(voiceGain);
      voiceGain.connect(dest);
      sources.push(source);
      gains.push(voiceGain);

      source.onended = () => {
        if (this.activeVoices.get(cmd.voiceId) === entry) {
          this.activeVoices.delete(cmd.voiceId);
        }
        entry.stopped = true;
        try {
          source.disconnect();
          voiceGain.disconnect();
        } catch {
          // Ignore disconnect errors during teardown.
        }
      };

      source.start(cmd.audioStartSec);
      source.stop(releaseEndSec + 0.005);
    };

    if (cmd.instrument === "vocal") {
      scheduleLayer(
        "vocal",
        cmd.vocalRootMidi,
        cmd.vocalPlaybackRate,
        inputs ? inputs.vocalInput : fallbackMaster!,
        true
      );
      // Synchronized piano attack layer for Lead Blend (silenced at bus unless Spotlight active)
      scheduleLayer(
        "piano",
        cmd.pianoRootMidi,
        cmd.pianoPlaybackRate,
        inputs ? inputs.pianoInput : fallbackMaster!,
        false
      );
    } else {
      scheduleLayer(
        "piano",
        cmd.pianoRootMidi,
        cmd.pianoPlaybackRate,
        inputs ? inputs.pianoInput : fallbackMaster!,
        false
      );
    }

    if (sources.length > 0) {
      this.activeVoices.set(cmd.voiceId, entry);
    }
  }

  private scheduleTimbreNote(cmd: ScheduledNoteCommand): void {
    const timbre = cmd.timbre!;
    if (!shouldUseSampleLayerForTimbre(timbre)) {
      this.synthDelegate.scheduleNote(cmd);
      return;
    }
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") return;

    const isVocal = timbre.instrument === "vocal";
    const asset = this.sampleLoader.getDecodedAsset(
      isVocal ? "vocal" : "piano",
      isVocal ? cmd.vocalRootMidi : cmd.pianoRootMidi
    );
    if (!asset) {
      this.synthDelegate.scheduleNote(cmd);
      return;
    }

    const inputs = this.mixBus.getPartInputs(cmd.partId);
    const fallbackMaster = inputs ? null : this.mixBus.getMasterNode();
    if (!inputs && !fallbackMaster) return;
    const dest: AudioNode = inputs ? (isVocal ? inputs.vocalInput : inputs.pianoInput) : fallbackMaster!;

    const profile = TimbreProfileVO.fromDTO(timbre);
    const freq = 440 * Math.pow(2, (cmd.midiPitch - 69) / 12);
    const lpfParams = profile.computeBrightnessFilter(freq);
    const adsr = profile.computeAdsr(cmd.durationSec);
    const vib = profile.computeVibrato();
    const start = cmd.audioStartSec;
    const noteEnd = start + cmd.durationSec;
    const releaseEnd = noteEnd + adsr.releaseSec;
    const startGain = velocityToMusicalGain(cmd.velocity, 0.9);
    const endGain = velocityToMusicalGain(cmd.endVelocity, 0.9);
    const startCutoff = clampLiveCutoffHz(lpfParams.cutoffHz, cmd.velocity);
    const endCutoff = clampLiveCutoffHz(lpfParams.cutoffHz, cmd.endVelocity);

    const source = ctx.createBufferSource();
    source.buffer = asset.audioBuffer;
    source.playbackRate.setValueAtTime(isVocal ? cmd.vocalPlaybackRate : cmd.pianoPlaybackRate, start);
    if (isVocal) {
      source.loop = true;
      source.loopStart = asset.loopStartSec;
      source.loopEnd = asset.loopEndSec;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(startCutoff, start);
    if (Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start) {
      filter.frequency.linearRampToValueAtTime(endCutoff, noteEnd);
    }
    filter.Q.setValueAtTime(lpfParams.q, start);

    const lfos: OscillatorNode[] = [];
    const extraGains: GainNode[] = [];
    if (vib.enabled && "detune" in source && source.detune != null) {
      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(vib.rateHz, start);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(vib.depthCents, start);
      lfo.connect(lfoGain);
      lfoGain.connect(source.detune);
      lfos.push(lfo);
      extraGains.push(lfoGain);
    }

    // Voice envelope GainNode allocated last (voices.test.ts createdGains.at(-1) invariant).
    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(adsr.gainFloor, start);
    const attackEnd = start + adsr.attackSec;
    if (noteEnd <= attackEnd) {
      voiceGain.gain.linearRampToValueAtTime(startGain, noteEnd);
    } else {
      voiceGain.gain.linearRampToValueAtTime(startGain, attackEnd);
      voiceGain.gain.linearRampToValueAtTime(endGain, noteEnd);
    }
    voiceGain.gain.linearRampToValueAtTime(adsr.gainFloor, releaseEnd);

    source.connect(filter);
    filter.connect(voiceGain);
    voiceGain.connect(dest);

    const entry: ActiveSampleVoice = {
      voiceId: cmd.voiceId,
      audioStartSec: start,
      sources: [source],
      lfos,
      filters: [filter],
      extraGains,
      gains: [voiceGain],
      stopped: false,
    };
    this.activeVoices.set(cmd.voiceId, entry);

    source.onended = () => {
      if (this.activeVoices.get(cmd.voiceId) === entry) {
        this.activeVoices.delete(cmd.voiceId);
      }
      entry.stopped = true;
      for (const n of [...entry.sources, ...entry.lfos, ...entry.filters, ...entry.extraGains, ...entry.gains]) {
        try { n.disconnect(); } catch { /* Ignore disconnect errors. */ }
      }
    };

    source.start(start);
    for (const lfo of lfos) lfo.start(start);
    source.stop(releaseEnd + 0.005);
    for (const lfo of lfos) lfo.stop(releaseEnd + 0.005);
  }

  cancelVoicesFrom(audioStartSec: number): void {
    this.synthDelegate.cancelVoicesFrom(audioStartSec);
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;

    for (const [voiceId, entry] of Array.from(this.activeVoices.entries())) {
      if (entry.audioStartSec >= audioStartSec - 1e-6) {
        if (entry.audioStartSec > now + 1e-6) {
          this.silenceUnstartedEntry(entry, now);
        } else {
          this.stopEntry(entry, now, 0.002);
        }
        this.activeVoices.delete(voiceId);
      }
    }
  }

  fadeOutVoice(voiceId: string, atAudioSec: number, fadeSec: number): void {
    this.synthDelegate.fadeOutVoice(voiceId, atAudioSec, fadeSec);
    const entry = this.activeVoices.get(voiceId);
    if (!entry) return;
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    this.stopEntry(entry, Math.max(now, atAudioSec), fadeSec);
    this.activeVoices.delete(voiceId);
  }

  stopAll(fadeOutSec: number): void {
    this.synthDelegate.stopAll(fadeOutSec);
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    for (const entry of this.activeVoices.values()) {
      if (entry.audioStartSec > now + 1e-6) {
        this.silenceUnstartedEntry(entry, now);
      } else {
        this.stopEntry(entry, now, fadeOutSec);
      }
    }
    this.activeVoices.clear();
  }

  private silenceUnstartedEntry(entry: ActiveSampleVoice, now: number): void {
    if (entry.stopped) return;
    entry.stopped = true;
    for (const gain of entry.gains) {
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(0.0001, now);
      } catch {
        // Ignore closed gain params.
      }
    }
    const stopAt = Math.max(now, entry.audioStartSec);
    for (const source of entry.sources) {
      try {
        source.stop(stopAt);
      } catch {
        // Ignore already-stopped AudioBufferSourceNodes.
      }
    }
    for (const lfo of entry.lfos) {
      try {
        lfo.stop(stopAt);
      } catch {
        // Ignore already-stopped LFOs.
      }
    }
  }

  private stopEntry(entry: ActiveSampleVoice, atSec: number, fadeSec: number): void {
    if (entry.stopped) return;
    entry.stopped = true;
    const fade = Math.max(0.001, fadeSec);

    for (const gain of entry.gains) {
      try {
        gain.gain.cancelScheduledValues(atSec);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), atSec);
        gain.gain.linearRampToValueAtTime(0.0001, atSec + fade);
      } catch {
        // Ignore already-closed gain params.
      }
    }

    for (const source of entry.sources) {
      try {
        source.stop(atSec + fade + 0.005);
      } catch {
        // Ignore already-stopped AudioBufferSourceNodes.
      }
    }
    for (const lfo of entry.lfos) {
      try {
        lfo.stop(atSec + fade + 0.005);
      } catch {
        // Ignore already-stopped LFOs.
      }
    }
  }
}

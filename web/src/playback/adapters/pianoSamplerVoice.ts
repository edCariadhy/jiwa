import type { PitchZoneId, SampleLoaderPort } from "../ports/sampleLoader";
import type { ScheduledNoteCommand, VoiceRendererPort } from "../ports/voiceRenderer";
import type { WebAudioSessionAdapter } from "./webAudioSession";

interface ActiveSampleVoice {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

/**
 * Web Audio sampler voice renderer using decoded, silence-trimmed minor-third
 * piano buffers with exact 12-TET playbackRate and 15ms click-free release ramps.
 */
export class PianoSamplerVoiceAdapter implements VoiceRendererPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly sampleLoader: SampleLoaderPort;
  private readonly releaseFadeSec: number;
  private readonly activeVoices = new Set<ActiveSampleVoice>();
  private masterGain: GainNode | null = null;
  private masterCtx: AudioContext | null = null;

  constructor(
    session: WebAudioSessionAdapter,
    sampleLoader: SampleLoaderPort,
    releaseFadeSec = 0.015
  ) {
    this.session = session;
    this.sampleLoader = sampleLoader;
    this.releaseFadeSec = releaseFadeSec;
  }

  mode(): "piano" | "synth-fallback" {
    return "piano";
  }

  activeVoiceCount(): number {
    return this.activeVoices.size;
  }

  scheduleNote(cmd: ScheduledNoteCommand): void {
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") return;

    const decoded = this.sampleLoader.getDecodedBuffer(cmd.rootMidi as PitchZoneId);
    if (!decoded) return;

    const master = this.ensureMasterGain(ctx);
    const source = ctx.createBufferSource();
    source.buffer = decoded.audioBuffer;
    source.playbackRate.setValueAtTime(cmd.playbackRate, cmd.audioStartSec);

    const voiceGain = ctx.createGain();
    const peakGain = Math.max(0.001, Math.min(1, (cmd.velocity / 127) * 0.9));
    const noteEndSec = cmd.audioStartSec + cmd.durationSec;
    const releaseEndSec = noteEndSec + this.releaseFadeSec;

    voiceGain.gain.setValueAtTime(peakGain, cmd.audioStartSec);
    voiceGain.gain.setValueAtTime(peakGain, noteEndSec);
    voiceGain.gain.linearRampToValueAtTime(0.0001, releaseEndSec);

    source.connect(voiceGain);
    voiceGain.connect(master);

    const entry: ActiveSampleVoice = { source, gain: voiceGain };
    this.activeVoices.add(entry);

    source.onended = () => {
      this.activeVoices.delete(entry);
      try {
        source.disconnect();
        voiceGain.disconnect();
      } catch {
        // Ignore disconnect errors if context is closing.
      }
    };

    source.start(cmd.audioStartSec);
    source.stop(releaseEndSec + 0.005);
  }

  stopAll(fadeOutSec: number): void {
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    const fade = Math.max(0.001, fadeOutSec);

    for (const entry of this.activeVoices) {
      try {
        entry.gain.gain.cancelScheduledValues(now);
        entry.gain.gain.setValueAtTime(Math.max(0.0001, entry.gain.gain.value), now);
        entry.gain.gain.linearRampToValueAtTime(0.0001, now + fade);
        entry.source.stop(now + fade + 0.005);
      } catch {
        // Ignore already-stopped AudioBufferSourceNodes.
      }
    }
    this.activeVoices.clear();
  }

  private ensureMasterGain(ctx: AudioContext): GainNode {
    if (!this.masterGain || this.masterCtx !== ctx) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.85, ctx.currentTime);
      gain.connect(ctx.destination);
      this.masterGain = gain;
      this.masterCtx = ctx;
    }
    return this.masterGain;
  }
}

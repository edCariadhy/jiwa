import type { ScheduledNoteCommand, VoiceRendererPort } from "../ports/voiceRenderer";
import type { WebAudioSessionAdapter } from "./webAudioSession";

interface ActiveSynthVoice {
  readonly osc1: OscillatorNode;
  readonly osc2: OscillatorNode;
  readonly osc2Gain: GainNode;
  readonly filter: BiquadFilterNode;
  readonly env: GainNode;
}

/**
 * Deterministic 2-oscillator piano-voiced Web Audio fallback adapter
 * (triangle +3 cents detuned sine -> low-pass filter -> ADSR envelope).
 * Degrades cleanly to zero-error no-ops when AudioContext is absent in headless CI.
 */
export class SynthFallbackVoiceAdapter implements VoiceRendererPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly releaseFadeSec: number;
  private readonly activeVoices = new Set<ActiveSynthVoice>();
  private masterGain: GainNode | null = null;
  private masterCtx: AudioContext | null = null;

  constructor(session: WebAudioSessionAdapter, releaseFadeSec = 0.015) {
    this.session = session;
    this.releaseFadeSec = releaseFadeSec;
  }

  mode(): "piano" | "synth-fallback" {
    return "synth-fallback";
  }

  activeVoiceCount(): number {
    return this.activeVoices.size;
  }

  scheduleNote(cmd: ScheduledNoteCommand): void {
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") {
      return;
    }

    const master = this.ensureMasterGain(ctx);
    const freq = 440 * Math.pow(2, (cmd.midiPitch - 69) / 12);

    const osc1 = ctx.createOscillator();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(freq, cmd.audioStartSec);

    const osc2 = ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq, cmd.audioStartSec);
    osc2.detune.setValueAtTime(3, cmd.audioStartSec);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.35, cmd.audioStartSec);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(8000, freq * 5), cmd.audioStartSec);
    filter.Q.setValueAtTime(1.2, cmd.audioStartSec);

    const env = ctx.createGain();
    const peakGain = Math.max(0.001, Math.min(1, (cmd.velocity / 127) * 0.85));
    const sustainGain = Math.max(0.0001, peakGain * 0.28);

    const start = cmd.audioStartSec;
    const attackEnd = start + 0.005;
    const decayEnd = attackEnd + 0.35;
    const noteEnd = start + cmd.durationSec;
    const releaseEnd = noteEnd + this.releaseFadeSec;

    env.gain.setValueAtTime(0.0001, start);
    if (noteEnd <= attackEnd) {
      env.gain.linearRampToValueAtTime(peakGain, noteEnd);
    } else {
      env.gain.linearRampToValueAtTime(peakGain, attackEnd);
      if (noteEnd >= decayEnd) {
        env.gain.exponentialRampToValueAtTime(sustainGain, decayEnd);
        env.gain.setValueAtTime(sustainGain, noteEnd);
      } else {
        const decayFraction = (noteEnd - attackEnd) / 0.35;
        const levelAtNoteEnd = peakGain - (peakGain - sustainGain) * decayFraction;
        env.gain.linearRampToValueAtTime(Math.max(0.0001, levelAtNoteEnd), noteEnd);
      }
    }
    env.gain.linearRampToValueAtTime(0.0001, releaseEnd);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(master);

    const entry: ActiveSynthVoice = { osc1, osc2, osc2Gain, filter, env };
    this.activeVoices.add(entry);

    osc1.onended = () => {
      this.activeVoices.delete(entry);
      try {
        osc1.disconnect();
        osc2.disconnect();
        osc2Gain.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // Ignore disconnect errors during teardown.
      }
    };

    osc1.start(start);
    osc2.start(start);
    osc1.stop(releaseEnd + 0.005);
    osc2.stop(releaseEnd + 0.005);
  }

  stopAll(fadeOutSec: number): void {
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    const fade = Math.max(0.001, fadeOutSec);

    for (const entry of this.activeVoices) {
      try {
        entry.env.gain.cancelScheduledValues(now);
        entry.env.gain.setValueAtTime(Math.max(0.0001, entry.env.gain.value), now);
        entry.env.gain.linearRampToValueAtTime(0.0001, now + fade);
        entry.osc1.stop(now + fade + 0.005);
        entry.osc2.stop(now + fade + 0.005);
      } catch {
        // Ignore already-stopped oscillators.
      }
    }
    this.activeVoices.clear();
  }

  private ensureMasterGain(ctx: AudioContext): GainNode {
    if (!this.masterGain || this.masterCtx !== ctx) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.75, ctx.currentTime);
      gain.connect(ctx.destination);
      this.masterGain = gain;
      this.masterCtx = ctx;
    }
    return this.masterGain;
  }
}

import { isVocalRole } from "../core/mixAndStage";
import type {
  AuditionNoteCommand,
  AuditionVoicePort,
  PlaybackPartRole,
  SampleLoaderPort,
} from "../ports";
import type { WebAudioPartMixBusAdapter } from "./partMixBus";
import type { WebAudioSessionAdapter } from "./webAudioSession";

const AUDITION_WAVEFORM: Readonly<Record<PlaybackPartRole, OscillatorType>> = {
  piano: "triangle",
  soprano: "sine",
  alto: "sine",
  tenor: "sine",
  bass: "sine",
  melody: "sine",
  violin: "sawtooth",
  viola: "sawtooth",
  cello: "sawtooth",
  horn: "sawtooth",
  clarinet: "square",
  organ: "square",
};

interface ActiveAuditionNode {
  readonly stopTarget: { stop(when?: number): void; disconnect(): void };
  readonly gain: GainNode;
  stopped: boolean;
}

/**
 * Isolated AuditionVoicePort adapter for cumulative Chord-Stack (`X`) previews.
 * Uses decoded Piano/Vocal samples when warm or instant oscillator fallback when cold/headless.
 */
export class HybridAuditionVoiceAdapter implements AuditionVoicePort {
  private readonly session: WebAudioSessionAdapter;
  private readonly sampleLoader: SampleLoaderPort;
  private readonly mixBus: WebAudioPartMixBusAdapter;
  private readonly releaseFadeSec: number;
  private readonly activeNodes = new Set<ActiveAuditionNode>();

  constructor(
    session: WebAudioSessionAdapter,
    sampleLoader: SampleLoaderPort,
    mixBus: WebAudioPartMixBusAdapter,
    releaseFadeSec = 0.015
  ) {
    this.session = session;
    this.sampleLoader = sampleLoader;
    this.mixBus = mixBus;
    this.releaseFadeSec = releaseFadeSec;
  }

  activeCount(): number {
    return this.activeNodes.size;
  }

  playChord(commands: readonly AuditionNoteCommand[]): void {
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed" || commands.length === 0) return;

    this.stopAll(this.releaseFadeSec);
    const master = this.mixBus.getMasterNode() ?? ctx.destination;
    const now = ctx.currentTime;
    const perNoteScale = 0.65 / Math.sqrt(commands.length);

    for (const cmd of commands) {
      const start = now;
      const end = start + cmd.durationSec;
      const releaseEnd = end + this.releaseFadeSec;
      const peak = Math.max(0.001, Math.min(1, (cmd.velocity / 127) * perNoteScale));

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(peak, start);
      gain.gain.setValueAtTime(peak, end);
      gain.gain.linearRampToValueAtTime(0.0001, releaseEnd);
      gain.connect(master);

      const usePianoSample = cmd.role === "piano" || isVocalRole(cmd.role);
      const pianoAsset = usePianoSample
        ? this.sampleLoader.getDecodedAsset("piano", cmd.pianoRootMidi)
        : undefined;
      if (pianoAsset) {
        const src = ctx.createBufferSource();
        src.buffer = pianoAsset.audioBuffer;
        src.playbackRate.setValueAtTime(cmd.pianoPlaybackRate, start);
        src.connect(gain);

        const entry: ActiveAuditionNode = { stopTarget: src, gain, stopped: false };
        this.activeNodes.add(entry);
        src.onended = () => {
          entry.stopped = true;
          this.activeNodes.delete(entry);
          try {
            src.disconnect();
            gain.disconnect();
          } catch {
            // Ignore teardown errors.
          }
        };
        src.start(start);
        src.stop(releaseEnd + 0.005);
      } else {
        const osc = ctx.createOscillator();
        osc.type = AUDITION_WAVEFORM[cmd.role] ?? "sine";
        osc.frequency.setValueAtTime(440 * Math.pow(2, (cmd.midiPitch - 69) / 12), start);
        osc.connect(gain);

        const entry: ActiveAuditionNode = { stopTarget: osc, gain, stopped: false };
        this.activeNodes.add(entry);
        osc.onended = () => {
          entry.stopped = true;
          this.activeNodes.delete(entry);
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {
            // Ignore teardown errors.
          }
        };
        osc.start(start);
        osc.stop(releaseEnd + 0.005);
      }
    }
  }

  stopAll(fadeOutSec: number): void {
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    const fade = Math.max(0.001, fadeOutSec);

    for (const entry of this.activeNodes) {
      if (entry.stopped) continue;
      entry.stopped = true;
      try {
        entry.gain.gain.cancelScheduledValues(now);
        entry.gain.gain.setValueAtTime(Math.max(0.0001, entry.gain.gain.value), now);
        entry.gain.gain.linearRampToValueAtTime(0.0001, now + fade);
        entry.stopTarget.stop(now + fade + 0.005);
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    this.activeNodes.clear();
  }
}

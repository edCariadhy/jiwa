import { isVocalRole } from "../core/mixAndStage";
import { TimbreProfileVO } from "../core/timbrePresets";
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
  readonly stopTargets: Array<{ stop(when?: number): void; disconnect(): void }>;
  readonly disconnectNodes: AudioNode[];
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
      if (cmd.timbre) {
        this.scheduleTimbreAudition(ctx, master, cmd, now, perNoteScale);
        continue;
      }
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

        const entry: ActiveAuditionNode = { stopTargets: [src], disconnectNodes: [src, gain], gain, stopped: false };
        this.activeNodes.add(entry);
        src.onended = () => {
          this.cleanupEntry(entry);
        };
        src.start(start);
        src.stop(releaseEnd + 0.005);
      } else {
        const osc = ctx.createOscillator();
        osc.type = AUDITION_WAVEFORM[cmd.role] ?? "sine";
        osc.frequency.setValueAtTime(440 * Math.pow(2, (cmd.midiPitch - 69) / 12), start);
        osc.connect(gain);

        const entry: ActiveAuditionNode = { stopTargets: [osc], disconnectNodes: [osc, gain], gain, stopped: false };
        this.activeNodes.add(entry);
        osc.onended = () => {
          this.cleanupEntry(entry);
        };
        osc.start(start);
        osc.stop(releaseEnd + 0.005);
      }
    }
  }

  private scheduleTimbreAudition(
    ctx: AudioContext,
    master: AudioNode,
    cmd: AuditionNoteCommand,
    start: number,
    perNoteScale: number
  ): void {
    const profile = TimbreProfileVO.fromDTO(cmd.timbre!);
    const recipe = profile.recipe();
    const freq = 440 * Math.pow(2, (cmd.midiPitch - 69) / 12);
    const lpfParams = profile.computeBrightnessFilter(freq);
    const adsr = profile.computeAdsr(cmd.durationSec);
    const warmth = profile.computeWarmth();
    const vib = profile.computeVibrato();
    const end = start + cmd.durationSec;
    const releaseEnd = end + adsr.releaseSec;
    const peak = Math.max(0.001, Math.min(1, (cmd.velocity / 127) * perNoteScale));
    const sustainGain = Math.max(adsr.gainFloor, peak * recipe.sustainRatio);

    const osc1 = ctx.createOscillator();
    osc1.type = recipe.osc1;
    osc1.frequency.setValueAtTime(freq, start);

    const osc2 = ctx.createOscillator();
    osc2.type = recipe.osc2;
    osc2.frequency.setValueAtTime(freq, start);
    osc2.detune.setValueAtTime(warmth.detuneCents, start);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(warmth.osc2Gain, start);

    const lpf = ctx.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.setValueAtTime(lpfParams.cutoffHz, start);
    lpf.Q.setValueAtTime(lpfParams.q, start);

    const stopTargets: Array<{ stop(when?: number): void; disconnect(): void }> = [osc1, osc2];
    const disconnectNodes: AudioNode[] = [osc1, osc2, osc2Gain, lpf];

    if (vib.enabled) {
      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(vib.rateHz, start);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(vib.depthCents, start);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.detune);
      lfoGain.connect(osc2.detune);
      stopTargets.push(lfo);
      disconnectNodes.push(lfo, lfoGain);
    }

    osc1.connect(lpf);
    osc2.connect(osc2Gain);
    osc2Gain.connect(lpf);

    // Optional 3-band formant bank for vocal audition previews before envelope GainNode.
    const envDest: AudioNode[] = [];
    if (cmd.timbre!.instrument === "vocal") {
      for (const band of profile.computeVowelFormants()) {
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(band.frequencyHz, start);
        bp.Q.setValueAtTime(band.q, start);
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(band.gainLinear, start);
        lpf.connect(bp);
        bp.connect(bg);
        disconnectNodes.push(bp, bg);
        envDest.push(bg);
      }
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(adsr.gainFloor, start);
    const attackEnd = start + adsr.attackSec;
    if (end <= attackEnd) {
      env.gain.linearRampToValueAtTime(peak, end);
    } else {
      env.gain.linearRampToValueAtTime(peak, attackEnd);
      env.gain.linearRampToValueAtTime(sustainGain, end);
    }
    env.gain.linearRampToValueAtTime(adsr.gainFloor, releaseEnd);
    disconnectNodes.push(env);

    if (envDest.length > 0) {
      for (const node of envDest) node.connect(env);
    } else {
      lpf.connect(env);
    }
    env.connect(master);

    const entry: ActiveAuditionNode = { stopTargets, disconnectNodes, gain: env, stopped: false };
    this.activeNodes.add(entry);
    osc1.onended = () => {
      this.cleanupEntry(entry);
    };

    for (const t of stopTargets) (t as OscillatorNode).start(start);
    for (const t of stopTargets) t.stop(releaseEnd + 0.005);
  }

  private cleanupEntry(entry: ActiveAuditionNode): void {
    entry.stopped = true;
    this.activeNodes.delete(entry);
    for (const node of entry.disconnectNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore teardown errors.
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
      } catch {
        // Ignore closed gain params.
      }
      for (const target of entry.stopTargets) {
        try {
          target.stop(now + fade + 0.005);
        } catch {
          // Ignore already-stopped nodes.
        }
      }
    }
    this.activeNodes.clear();
  }
}

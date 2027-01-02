import type { MixState, PlaybackPlan, ScoreDTO } from "../../contracts";
import type { PlaybackControlPort, PlaybackPlanPort, PlaybackRehearsePort } from "../domain/ports";
import type { HeroAuditionCallbacks, HeroAuditionState, HeroVoiceRole } from "./emptyPresetView";

export interface HeroAudioSpectrumFrame {
  readonly frequencyData: Uint8Array;
  readonly timeDomainData: Uint8Array;
  readonly sampleRate: number;
  readonly fftSize: number;
}

export interface HeroAuditionRuntime {
  readonly ensureEnginesReady: () => Promise<void>;
  readonly loadDemoJson: () => Promise<string>;
  readonly compileDemoPlayback: (
    rawJson: string,
  ) =>
    | { readonly ok: true; readonly score: ScoreDTO; readonly plan: PlaybackPlan }
    | { readonly ok: false; readonly message: string };
  readonly pbCtrl: PlaybackControlPort;
  readonly pbPlan: PlaybackPlanPort;
  readonly pbRehearse: PlaybackRehearsePort;
  readonly isOnStudioHome: () => boolean;
  readonly onAnnounce: (message: string) => void;
  readonly onInvalidatePlaybackPlan: () => void;
  readonly sampleAudioFrame?: (
    freqOut?: Uint8Array,
    waveOut?: Uint8Array,
  ) => HeroAudioSpectrumFrame | null;
}

type PartIdByRole = Readonly<Partial<Record<HeroVoiceRole, string>>>;

interface CachedDemoAudition {
  readonly plan: PlaybackPlan;
  readonly partIdByRole: PartIdByRole;
}

const SATB_ROLES: readonly HeroVoiceRole[] = ["soprano", "alto", "tenor", "bass"];
const FULL_MIX: MixState = { mode: "full", focusedPartId: null, mutedPartIds: [] };

export function extractSatbPartIds(score: ScoreDTO): PartIdByRole {
  const map: Partial<Record<HeroVoiceRole, string>> = {};
  for (const part of score.parts) {
    if (SATB_ROLES.includes(part.role as HeroVoiceRole)) {
      const role = part.role as HeroVoiceRole;
      if (!map[role]) map[role] = part.partId;
    }
  }
  return Object.freeze(map);
}

function buildMixState(spotlight: HeroVoiceRole | null, partIdByRole: PartIdByRole): MixState {
  if (!spotlight) return FULL_MIX;
  const focusedId = partIdByRole[spotlight];
  if (!focusedId) return FULL_MIX;
  const muted = SATB_ROLES
    .map((r) => partIdByRole[r])
    .filter((id): id is string => Boolean(id) && id !== focusedId);
  return { mode: "spotlight", focusedPartId: focusedId, mutedPartIds: muted };
}

/**
 * Lazy Studio Home coordinator compiling and playing the real 16-bar Ode to Joy SATB score
 * with live S/A/T/B spotlights, monotonic auditionGen fencing, and clean teardown.
 */
export class HeroAuditionController implements HeroAuditionCallbacks {
  private readonly runtime: HeroAuditionRuntime;
  private readonly listeners = new Set<(state: HeroAuditionState) => void>();
  private playing = false;
  private loading = false;
  private spotlight: HeroVoiceRole | null = null;
  private auditionGen = 0;
  private disposed = false;
  private planLoadedForHero = false;
  private cached: CachedDemoAudition | null = null;

  public constructor(runtime: HeroAuditionRuntime) {
    this.runtime = runtime;
  }

  public getState(): HeroAuditionState {
    return { playing: this.playing, loading: this.loading, spotlight: this.spotlight };
  }

  public sampleAudioFrame(
    freqOut?: Uint8Array,
    waveOut?: Uint8Array,
  ): HeroAudioSpectrumFrame | null {
    if (this.disposed || !this.playing || !this.runtime.sampleAudioFrame) return null;
    try {
      return this.runtime.sampleAudioFrame(freqOut, waveOut) ?? null;
    } catch {
      return null;
    }
  }

  public subscribe(listener: (state: HeroAuditionState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public togglePlay(): void {
    if (this.disposed) return;
    if (this.playing || this.loading) {
      this.stop();
      return;
    }
    this.runtime.pbCtrl.unlock();
    void this.startAudition(this.spotlight);
  }

  public toggleVoice(role: HeroVoiceRole): void {
    if (this.disposed) return;
    if (this.playing && this.cached) {
      const nextSpotlight: HeroVoiceRole | null = this.spotlight === role ? null : role;
      this.spotlight = nextSpotlight;
      this.runtime.pbRehearse.setMixState(buildMixState(nextSpotlight, this.cached.partIdByRole));
      this.notify();
      return;
    }
    this.runtime.pbCtrl.unlock();
    void this.startAudition(role);
  }

  public stop(): void {
    this.auditionGen += 1;
    this.teardownPlayback();
  }

  public onPlaybackEnded(): void {
    this.auditionGen += 1;
    this.teardownPlayback();
  }

  public dispose(): void {
    this.disposed = true;
    this.auditionGen += 1;
    this.teardownPlayback();
    this.listeners.clear();
  }

  private async startAudition(targetSpotlight: HeroVoiceRole | null): Promise<void> {
    const gen = ++this.auditionGen;
    if (this.cached && this.runtime.isOnStudioHome()) {
      this.beginPlayback(this.cached, targetSpotlight);
      return;
    }

    this.playing = false;
    this.loading = true;
    this.spotlight = targetSpotlight;
    this.notify();

    try {
      const [, rawJson] = await Promise.all([
        this.runtime.ensureEnginesReady(),
        this.runtime.loadDemoJson(),
      ]);
      if (this.disposed || gen !== this.auditionGen || !this.runtime.isOnStudioHome()) return;

      const compiled = this.runtime.compileDemoPlayback(rawJson);
      if (!compiled.ok) {
        this.resetFailed(gen);
        this.runtime.onAnnounce(compiled.message || "Demo audio is unavailable offline.");
        return;
      }

      this.cached = {
        plan: compiled.plan,
        partIdByRole: extractSatbPartIds(compiled.score),
      };
      this.beginPlayback(this.cached, targetSpotlight);
    } catch {
      if (this.disposed || gen !== this.auditionGen) return;
      this.resetFailed(gen);
      this.runtime.onAnnounce("Demo audio is unavailable offline.");
    }
  }

  private beginPlayback(cached: CachedDemoAudition, targetSpotlight: HeroVoiceRole | null): void {
    this.runtime.pbPlan.loadPlan(cached.plan);
    this.runtime.pbRehearse.setMixState(buildMixState(targetSpotlight, cached.partIdByRole));
    void this.runtime.pbCtrl.play(0);
    this.planLoadedForHero = true;
    this.playing = true;
    this.loading = false;
    this.spotlight = targetSpotlight;
    this.notify();
  }

  private resetFailed(gen: number): void {
    if (gen !== this.auditionGen) return;
    this.playing = false;
    this.loading = false;
    this.spotlight = null;
    this.notify();
  }

  private teardownPlayback(): void {
    const hadActive = this.playing || this.planLoadedForHero;
    if (hadActive) {
      this.runtime.pbCtrl.stop();
      this.runtime.pbRehearse.setMixState(FULL_MIX);
      this.runtime.onInvalidatePlaybackPlan();
    }
    this.planLoadedForHero = false;
    this.playing = false;
    this.loading = false;
    this.spotlight = null;
    if (!this.disposed) this.notify();
  }

  private notify(): void {
    const state = this.getState();
    for (const listener of this.listeners) listener(state);
  }
}

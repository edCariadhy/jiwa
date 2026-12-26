import type { AudioBackendMode, PartTimbrePlan, PlayheadFrame } from "../../contracts/playback";
import type {
  AuditionNoteCommand,
  PartMixTarget,
  PianoZoneId,
  ScheduledNoteCommand,
  StageAcousticParams,
  VocalZoneId,
} from "../ports";
import type { PartProfile } from "./mixAndStage";

export type PlaybackEffect =
  | { readonly type: "UnlockAudioContextSync" }
  | {
      readonly type: "PrepareBackendAndClock";
      readonly generation: number;
      readonly pianoZones: readonly PianoZoneId[];
      readonly vocalZones: readonly VocalZoneId[];
      readonly forceSynth: boolean;
    }
  | {
      readonly type: "PrefetchMissingZones";
      readonly pianoZones: readonly PianoZoneId[];
      readonly vocalZones: readonly VocalZoneId[];
    }
  | { readonly type: "EnsurePartBuses"; readonly profiles: readonly PartProfile[] }
  | { readonly type: "ApplyMix"; readonly targets: readonly PartMixTarget[]; readonly rampSec: number }
  | {
      readonly type: "ApplyStageAll";
      readonly positions: ReadonlyArray<{ readonly partId: string; readonly params: StageAcousticParams }>;
      readonly rampSec: number;
    }
  | {
      readonly type: "ApplyStagePosition";
      readonly partId: string;
      readonly params: StageAcousticParams;
      readonly rampSec: number;
    }
  | {
      readonly type: "ApplyTimbreFormants";
      readonly updates: ReadonlyArray<{
        readonly partId: string;
        readonly timbre: PartTimbrePlan | undefined;
      }>;
      readonly rampSec: number;
    }
  | { readonly type: "StartLookahead"; readonly intervalMs: number }
  | { readonly type: "StartPlayheadLoop" }
  | { readonly type: "StopLoops" }
  | { readonly type: "ScheduleVoice"; readonly command: ScheduledNoteCommand }
  | { readonly type: "CancelVoicesFrom"; readonly audioStartSec: number }
  | {
      readonly type: "FadeOutVoice";
      readonly voiceId: string;
      readonly atAudioSec: number;
      readonly fadeSec: number;
    }
  | { readonly type: "SilenceVoices"; readonly fadeOutSec: number }
  | { readonly type: "PlayAuditionChord"; readonly commands: readonly AuditionNoteCommand[] }
  | { readonly type: "StopAudition"; readonly fadeOutSec: number }
  | { readonly type: "EmitPlayheadFrame"; readonly frame: PlayheadFrame }
  | { readonly type: "EmitRateChange"; readonly rateBps: number }
  | { readonly type: "EmitEnded" }
  | { readonly type: "EmitBackendChange"; readonly mode: AudioBackendMode }
  | {
      readonly type: "IdlePrefetchZones";
      readonly pianoZones: readonly PianoZoneId[];
      readonly vocalZones: readonly VocalZoneId[];
    }
  | { readonly type: "ClearSubscribers" }
  | { readonly type: "DisposePartBuses" }
  | { readonly type: "DisposeSampleCache" }
  | { readonly type: "CloseAudioSession" };

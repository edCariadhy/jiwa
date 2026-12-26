import type {
  LoopBracket,
  MixState,
  PartTimbrePlan,
  PlaybackPlan,
  StagePosition,
  TempoTrainerConfig,
} from "../../contracts/playback";
import type { ClockKind, PianoZoneId, PlaybackPartRole, VocalZoneId } from "../ports";

export type PlaybackCommand =
  | { readonly type: "UnlockSync" }
  | { readonly type: "LoadPlan"; readonly plan: PlaybackPlan }
  | { readonly type: "HotSwapPlan"; readonly plan: PlaybackPlan; readonly clockNowSec: number }
  | { readonly type: "RequestPlay"; readonly fromSec?: number; readonly clockNowSec?: number }
  | {
      readonly type: "BackendAndClockReady";
      readonly generation: number;
      readonly backend: "hybrid-samples" | "synth-fallback";
      readonly clock: ClockKind;
      readonly clockNowSec: number;
      readonly decodedPianoZones?: readonly PianoZoneId[];
      readonly decodedVocalZones?: readonly VocalZoneId[];
    }
  | { readonly type: "LookaheadTick"; readonly clockNowSec: number }
  | { readonly type: "PlayheadTick"; readonly clockNowSec: number }
  | { readonly type: "Pause"; readonly clockNowSec?: number }
  | { readonly type: "Stop" }
  | { readonly type: "SetMixState"; readonly mix: MixState }
  | { readonly type: "SetStagePosition"; readonly partId: string; readonly position: StagePosition }
  | { readonly type: "SetLoopBracket"; readonly loop: LoopBracket | null }
  | {
      readonly type: "SetTempoTrainer";
      readonly config: TempoTrainerConfig;
      readonly clockNowSec: number;
    }
  | {
      readonly type: "AuditionChord";
      readonly pitches: readonly number[];
      readonly partRole?: PlaybackPartRole;
      readonly timbre?: PartTimbrePlan;
    }
  | { readonly type: "Dispose" };

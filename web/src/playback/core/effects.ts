import type { AudioBackendMode, PlayheadFrame } from "../../contracts/playback";
import type { PitchZoneId } from "../ports/sampleLoader";
import type { ScheduledNoteCommand } from "../ports/voiceRenderer";

export type PlaybackEffect =
  | { readonly type: "UnlockAudioContextSync" }
  | {
      readonly type: "PrepareBackendAndClock";
      readonly generation: number;
      readonly requiredZones: readonly PitchZoneId[];
      readonly forceSynth: boolean;
    }
  | { readonly type: "StartLookahead"; readonly intervalMs: number }
  | { readonly type: "StartPlayheadLoop" }
  | { readonly type: "StopLoops" }
  | { readonly type: "ScheduleVoice"; readonly command: ScheduledNoteCommand }
  | { readonly type: "SilenceVoices"; readonly fadeOutSec: number }
  | { readonly type: "EmitPlayheadFrame"; readonly frame: PlayheadFrame }
  | { readonly type: "EmitEnded" }
  | { readonly type: "EmitBackendChange"; readonly mode: AudioBackendMode }
  | { readonly type: "IdlePrefetchZones"; readonly zones: readonly PitchZoneId[] }
  | { readonly type: "ClearSubscribers" }
  | { readonly type: "DisposeSampleCache" }
  | { readonly type: "CloseAudioSession" };

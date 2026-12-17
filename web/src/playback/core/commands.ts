import type { PlaybackPlan } from "../../contracts/playback";
import type { ClockKind } from "../ports/clock";
import type { PitchZoneId } from "../ports/sampleLoader";

export type PlaybackCommand =
  | { readonly type: "UnlockSync" }
  | { readonly type: "LoadPlan"; readonly plan: PlaybackPlan }
  | { readonly type: "RequestPlay"; readonly fromSec?: number; readonly clockNowSec?: number }
  | {
      readonly type: "BackendAndClockReady";
      readonly generation: number;
      readonly backend: "piano" | "synth-fallback";
      readonly clock: ClockKind;
      readonly clockNowSec: number;
      readonly decodedZones?: readonly PitchZoneId[];
    }
  | { readonly type: "LookaheadTick"; readonly clockNowSec: number }
  | { readonly type: "PlayheadTick"; readonly clockNowSec: number }
  | { readonly type: "Pause"; readonly clockNowSec?: number }
  | { readonly type: "Stop" }
  | { readonly type: "Dispose" };

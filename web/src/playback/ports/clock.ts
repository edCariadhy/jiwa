export type ClockKind = "audio-context" | "performance";

export interface ClockPort {
  nowSec(): number;
  isRunning(): boolean;
  kind(): ClockKind;
}

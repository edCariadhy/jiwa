export interface FrameSchedulerPort {
  startLookahead(intervalMs: number, onTick: () => void): void;
  stopLookahead(): void;
  startPlayheadLoop(onFrame: () => void): void;
  stopPlayheadLoop(): void;
}

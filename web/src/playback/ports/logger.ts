export interface PlaybackLogEvent {
  readonly level: "info" | "warn" | "error";
  readonly event: string;
  readonly fields?: Readonly<Record<string, string | number | boolean>>;
}

export interface PlaybackLoggerPort {
  log(entry: PlaybackLogEvent): void;
  isEnabled(): boolean;
}

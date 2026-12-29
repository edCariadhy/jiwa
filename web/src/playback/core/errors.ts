export type PlaybackErrorCode =
  | "ErrInvalidPlaybackPlan"
  | "ErrPlaybackDisposed"
  | "ErrInvalidSeekTime"
  | "ErrInvalidPitchZone"
  | "ErrInvalidLoopBracket"
  | "ErrInvalidTempoTrainer"
  | "ErrInvalidStagePosition"
  | "ErrInvalidAuditionPitch"
  | "ErrInvalidStemExport";

export class PlaybackDomainError extends Error {
  readonly code: PlaybackErrorCode;
  readonly details?: Readonly<Record<string, unknown>>;

  constructor(
    code: PlaybackErrorCode,
    message: string,
    details?: Readonly<Record<string, unknown>>
  ) {
    super(message);
    this.name = "PlaybackDomainError";
    this.code = code;
    this.details = details;
  }
}

/**
 * Consumer-owned type-only structural ports for Playback Quality, Sound Engine switching,
 * and private local SoundFont (.sf2/.sf3) ingestion (0 B emitted JS).
 */

export type EditorPlaybackQualityMode = "fast-offline" | "studio-samples";

export interface EditorPlaybackQualityPort {
  getQualityMode(): EditorPlaybackQualityMode;
  setQualityMode(mode: EditorPlaybackQualityMode): void;
  onQualityModeChange(cb: (mode: EditorPlaybackQualityMode) => void): () => void;
}

export type EditorSoundEngineId = "fast-offline" | "studio-samples" | "cc0-acoustic" | "soundfont";
export type EditorSoundEnginePhase = "idle" | "loading" | "ready" | "fallback" | "error";

export type EditorSoundEngineFallbackReason =
  | "force-synth-locked" | "not-registered" | "load-failed" | "activation-failed"
  | "offline" | "http-error" | "timeout" | "invalid-manifest" | "cancelled" | "disposed";

export interface EditorSoundbankProgress {
  readonly engineId?: EditorSoundEngineId;
  readonly phase: "manifest" | "asset";
  readonly assetPath: string;
  readonly loadedBytes: number;
  readonly totalBytes: number | null;
  readonly fraction: number | null;
  readonly fromCache: boolean;
}

export interface EditorSoundEngineStatus {
  readonly activeEngineId: EditorSoundEngineId;
  readonly requestedEngineId: EditorSoundEngineId;
  readonly phase: EditorSoundEnginePhase;
  readonly progress: EditorSoundbankProgress | null;
  readonly fallbackReason?: EditorSoundEngineFallbackReason;
  readonly detail?: string;
  readonly generation: number;
}

export type EditorLocalSoundFontStorageTier = "indexeddb" | "cache" | "memory";

export type EditorLocalSoundFontErrorReason =
  | "empty-buffer" | "size-limit-exceeded" | "invalid-soundfont"
  | "force-synth-locked" | "disposed" | "storage-error";

export interface EditorLocalSoundFontMetadata {
  readonly name: string;
  readonly bytes: number;
  readonly format: "sf2" | "sf3";
  readonly presetCount: number;
  readonly updatedAt: number;
  readonly storage: EditorLocalSoundFontStorageTier;
}

export type EditorSoundEngineActivationResult =
  | { readonly ok: true; readonly activeEngineId: EditorSoundEngineId; readonly status: EditorSoundEngineStatus }
  | {
      readonly ok: false;
      readonly activeEngineId: EditorSoundEngineId;
      readonly reason: EditorSoundEngineFallbackReason;
      readonly detail: string;
      readonly status: EditorSoundEngineStatus;
    };

export interface EditorLoadLocalSoundFontOptions {
  readonly activate?: boolean;
}

export type EditorLoadLocalSoundFontResult =
  | { readonly ok: true; readonly metadata: EditorLocalSoundFontMetadata; readonly activation?: EditorSoundEngineActivationResult }
  | { readonly ok: false; readonly reason: EditorLocalSoundFontErrorReason; readonly detail: string };

export type EditorClearLocalSoundFontResult =
  | { readonly ok: true; readonly cleared: boolean; readonly activation?: EditorSoundEngineActivationResult }
  | { readonly ok: false; readonly reason: "disposed" | "storage-error"; readonly detail: string };

export interface EditorSoundEngineSwitchPort {
  getSoundEngine(): EditorSoundEngineId;
  setSoundEngine(id: EditorSoundEngineId): Promise<EditorSoundEngineActivationResult>;
  getSoundEngineStatus(): EditorSoundEngineStatus;
  onSoundEngineStatus(cb: (status: EditorSoundEngineStatus) => void): () => void;
}

export interface EditorLocalSoundFontPort {
  loadLocalSoundFont(
    buffer: ArrayBuffer,
    name: string,
    options?: EditorLoadLocalSoundFontOptions
  ): Promise<EditorLoadLocalSoundFontResult>;
  clearLocalSoundFont(): Promise<EditorClearLocalSoundFontResult>;
  getLocalSoundFont(): EditorLocalSoundFontMetadata | null;
}

export type EditorSoundEnginePort = EditorSoundEngineSwitchPort & EditorLocalSoundFontPort;

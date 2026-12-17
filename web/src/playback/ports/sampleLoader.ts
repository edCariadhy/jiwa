export type PitchZoneId = 48 | 51 | 54 | 57 | 60 | 63 | 66 | 69 | 72 | 75 | 78 | 81 | 84;

export interface DecodedZoneBuffer {
  readonly zoneId: PitchZoneId;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly trimmedLeadingSamples: number;
  readonly audioBuffer: AudioBuffer;
}

export type SampleDecodeResult =
  | { readonly ok: true; readonly decodedCount: number; readonly elapsedMs: number }
  | {
      readonly ok: false;
      readonly reason: "timeout" | "fetch-error" | "decode-error" | "no-context";
      readonly detail: string;
    };

export interface SampleLoaderPort {
  ensureZonesDecoded(zoneIds: readonly PitchZoneId[], timeoutMs: number): Promise<SampleDecodeResult>;
  getDecodedBuffer(zoneId: PitchZoneId): DecodedZoneBuffer | undefined;
  dispose(): void;
}

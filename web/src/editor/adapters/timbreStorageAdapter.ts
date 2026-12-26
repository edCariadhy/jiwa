import type { CustomTimbrePreset } from "../../contracts";
import type { TimbreStoragePort } from "../domain/ports";
import { TimbrePolicy } from "../domain/timbrePolicy";

export const CUSTOM_TIMBRES_STORAGE_KEY = "jiwa.customTimbres.v1";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultBrowserStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Resilient localStorage adapter implementing TimbreStoragePort.
 * Tolerates corrupt JSON, non-array payloads, SecurityError, and QuotaExceededError.
 */
export class TimbreStorageAdapter implements TimbreStoragePort {
  private readonly storage: StorageLike | null;

  public constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? defaultBrowserStorage() : storage;
  }

  public loadCustomTimbres(): readonly CustomTimbrePreset[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(CUSTOM_TIMBRES_STORAGE_KEY);
      if (raw === null || raw.length === 0) return [];
      const parsed: unknown = JSON.parse(raw);
      return TimbrePolicy.sanitizeCustomPresets(parsed);
    } catch {
      return [];
    }
  }

  public saveCustomTimbres(presets: readonly CustomTimbrePreset[]): void {
    if (!this.storage) return;
    try {
      const clean = TimbrePolicy.sanitizeCustomPresets(presets);
      this.storage.setItem(CUSTOM_TIMBRES_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Degrade silently on QuotaExceededError or SecurityError
    }
  }
}

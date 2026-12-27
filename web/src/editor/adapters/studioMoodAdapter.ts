import {
  DEFAULT_STUDIO_MOOD,
  isStudioMood,
  resolveStudioMood,
  STUDIO_MOOD_STORAGE_KEY,
  type StudioMood,
} from "../domain/studioMood";

export type StorageLike = Pick<Storage, "getItem" | "setItem">;

export interface DocumentThemeTarget {
  readonly dataset: DOMStringMap;
}

export interface StudioMoodController {
  hydrate(search?: string): StudioMood;
  current(): StudioMood;
  apply(mood: StudioMood, persist?: boolean): StudioMood;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function defaultTarget(): DocumentThemeTarget | null {
  return typeof document !== "undefined" ? document.documentElement : null;
}

/**
 * Resilient Studio Mood adapter isolating ?theme= query parsing, localStorage, and <html data-theme>.
 * Delegates validation and precedence strictly to Wave 1's pure resolveStudioMood / isStudioMood.
 */
export class StudioMoodAdapter implements StudioMoodController {
  private readonly storage: StorageLike | null;
  private readonly target: DocumentThemeTarget | null;
  private activeMood: StudioMood = DEFAULT_STUDIO_MOOD;

  public constructor(storage?: StorageLike | null, target?: DocumentThemeTarget | null) {
    this.storage = storage === undefined ? defaultStorage() : storage;
    this.target = target === undefined ? defaultTarget() : target;
  }

  public hydrate(search?: string): StudioMood {
    const rawSearch = search ?? (typeof window !== "undefined" ? window.location.search : "");
    const normalized = rawSearch.startsWith("?") ? rawSearch.slice(1) : rawSearch;
    const queryTheme = new URLSearchParams(normalized).get("theme");
    const storedTheme = this.readStoredMood();
    const resolved = resolveStudioMood(queryTheme, storedTheme);
    this.activeMood = resolved;
    if (this.target) {
      this.target.dataset.theme = resolved;
    }
    return resolved;
  }

  public current(): StudioMood {
    const domTheme = this.target?.dataset.theme;
    if (isStudioMood(domTheme)) {
      this.activeMood = domTheme;
      return domTheme;
    }
    return this.activeMood;
  }

  public apply(mood: StudioMood, persist = true): StudioMood {
    const next: StudioMood = isStudioMood(mood) ? mood : DEFAULT_STUDIO_MOOD;
    this.activeMood = next;
    if (this.target) {
      this.target.dataset.theme = next;
    }
    if (persist) {
      this.writeStoredMood(next);
    }
    return next;
  }

  private readStoredMood(): string | null {
    if (!this.storage) return null;
    try {
      return this.storage.getItem(STUDIO_MOOD_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private writeStoredMood(mood: StudioMood): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(STUDIO_MOOD_STORAGE_KEY, mood);
    } catch {
      // Ignore private-browsing SecurityError / QuotaExceededError
    }
  }
}

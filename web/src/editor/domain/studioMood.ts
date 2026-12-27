export type StudioMood = "indigo" | "lilac" | "pop";
export type StudioMoodSource = "query" | "storage" | "default";

export const DEFAULT_STUDIO_MOOD: StudioMood = "indigo";
export const STUDIO_MOOD_STORAGE_KEY = "jiwa:studio-mood";
export const STUDIO_MOODS: readonly StudioMood[] = ["indigo", "lilac", "pop"];

const STUDIO_MOOD_SET: ReadonlySet<string> = new Set(STUDIO_MOODS);

function normalizeCandidate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function isStudioMood(value: unknown): value is StudioMood {
  const normalized = normalizeCandidate(value);
  return normalized !== null && STUDIO_MOOD_SET.has(normalized);
}

export function resolveStudioMood(
  queryTheme: string | null | undefined,
  storedTheme: string | null | undefined,
): StudioMood {
  return StudioMoodSelection.resolve(queryTheme, storedTheme).mood;
}

/**
 * Immutable value object encapsulating Studio Mood resolution and transitions.
 */
export class StudioMoodSelection {
  public readonly mood: StudioMood;
  public readonly source: StudioMoodSource;

  private constructor(mood: StudioMood, source: StudioMoodSource) {
    this.mood = mood;
    this.source = source;
  }

  public static resolve(
    queryTheme?: string | null,
    storedTheme?: string | null,
  ): StudioMoodSelection {
    const query = normalizeCandidate(queryTheme);
    if (query !== null && STUDIO_MOOD_SET.has(query)) {
      return new StudioMoodSelection(query as StudioMood, "query");
    }
    const stored = normalizeCandidate(storedTheme);
    if (stored !== null && STUDIO_MOOD_SET.has(stored)) {
      return new StudioMoodSelection(stored as StudioMood, "storage");
    }
    return new StudioMoodSelection(DEFAULT_STUDIO_MOOD, "default");
  }

  public static fromSearch(
    search: string,
    storedTheme?: string | null,
  ): StudioMoodSelection {
    const raw = search.startsWith("?") ? search.slice(1) : search;
    const queryTheme = new URLSearchParams(raw).get("theme");
    return StudioMoodSelection.resolve(queryTheme, storedTheme);
  }

  public withMood(next: StudioMood): StudioMoodSelection {
    return new StudioMoodSelection(next, "storage");
  }

  public toThemeAttribute(): StudioMood {
    return this.mood;
  }

  public isDefault(): boolean {
    return this.mood === DEFAULT_STUDIO_MOOD && this.source === "default";
  }

  public equals(other: StudioMoodSelection): boolean {
    return this.mood === other.mood && this.source === other.source;
  }
}

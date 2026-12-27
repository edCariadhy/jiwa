import { describe, expect, it } from "vitest";
import {
  DEFAULT_STUDIO_MOOD,
  STUDIO_MOODS,
  STUDIO_MOOD_STORAGE_KEY,
  StudioMoodSelection,
  isStudioMood,
  resolveStudioMood,
} from "../studioMood";

describe("studioMood pure domain policy & StudioMoodSelection VO", () => {
  it("exports stable default, storage key, and mood list constants", () => {
    expect(DEFAULT_STUDIO_MOOD).toBe("indigo");
    expect(STUDIO_MOOD_STORAGE_KEY).toBe("jiwa:studio-mood");
    expect(STUDIO_MOODS).toEqual(["indigo", "lilac", "pop"]);
  });

  it("validates mood strings case-insensitively with trimming via isStudioMood", () => {
    expect(isStudioMood("indigo")).toBe(true);
    expect(isStudioMood("  LILAC ")).toBe(true);
    expect(isStudioMood("Pop")).toBe(true);
    expect(isStudioMood("")).toBe(false);
    expect(isStudioMood("neon")).toBe(false);
    expect(isStudioMood(null)).toBe(false);
    expect(isStudioMood(undefined)).toBe(false);
    expect(isStudioMood(42)).toBe(false);
  });

  it("enforces full AC-4 query > storage > default precedence matrix", () => {
    expect(resolveStudioMood("pop", "lilac")).toBe("pop");
    expect(resolveStudioMood("lilac", "indigo")).toBe("lilac");
    expect(resolveStudioMood("indigo", "pop")).toBe("indigo");
    expect(resolveStudioMood("invalid", "lilac")).toBe("lilac");
    expect(resolveStudioMood("", "pop")).toBe("pop");
    expect(resolveStudioMood(undefined, "pop")).toBe("pop");
    expect(resolveStudioMood("", "unknown")).toBe("indigo");
    expect(resolveStudioMood("", null)).toBe("indigo");
    expect(resolveStudioMood(null, undefined)).toBe("indigo");
    expect(resolveStudioMood("  POP  ", "lilac")).toBe("pop");
    expect(resolveStudioMood("   ", "  Lilac ")).toBe("lilac");
  });

  it("tracks resolution source and parses search strings via StudioMoodSelection", () => {
    const fromQuery = StudioMoodSelection.fromSearch("?audio=synth&theme=pop", "lilac");
    expect(fromQuery.mood).toBe("pop");
    expect(fromQuery.source).toBe("query");
    expect(fromQuery.toThemeAttribute()).toBe("pop");
    expect(fromQuery.isDefault()).toBe(false);

    const fromStorage = StudioMoodSelection.fromSearch("?theme=bogus", "lilac");
    expect(fromStorage.mood).toBe("lilac");
    expect(fromStorage.source).toBe("storage");

    const fromDefault = StudioMoodSelection.fromSearch("", null);
    expect(fromDefault.mood).toBe("indigo");
    expect(fromDefault.source).toBe("default");
    expect(fromDefault.isDefault()).toBe(true);

    const explicitIndigo = StudioMoodSelection.fromSearch("theme=indigo", "pop");
    expect(explicitIndigo.mood).toBe("indigo");
    expect(explicitIndigo.source).toBe("query");
    expect(explicitIndigo.isDefault()).toBe(false);
  });

  it("keeps StudioMoodSelection immutable on withMood and supports value equality", () => {
    const initial = StudioMoodSelection.resolve(null, null);
    const switched = initial.withMood("lilac");

    expect(initial.mood).toBe("indigo");
    expect(initial.source).toBe("default");
    expect(switched.mood).toBe("lilac");
    expect(switched.source).toBe("storage");
    expect(switched.equals(initial)).toBe(false);
    expect(switched.equals(StudioMoodSelection.resolve(null, "lilac"))).toBe(true);
  });
});

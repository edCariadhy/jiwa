// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { STUDIO_MOOD_STORAGE_KEY } from "../../domain/studioMood";
import { StudioMoodAdapter, type DocumentThemeTarget, type StorageLike } from "../studioMoodAdapter";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (Object.prototype.hasOwnProperty.call(data, key) ? data[key]! : null),
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

function createTarget(): DocumentThemeTarget {
  const el = document.createElement("div");
  return { dataset: el.dataset };
}

describe("StudioMoodAdapter", () => {
  it("hydrates default indigo when neither ?theme= nor storage is set", () => {
    const storage = createMemoryStorage();
    const target = createTarget();
    const adapter = new StudioMoodAdapter(storage, target);

    expect(adapter.hydrate("")).toBe("indigo");
    expect(target.dataset.theme).toBe("indigo");
    expect(adapter.current()).toBe("indigo");
  });

  it("uses stored mood when ?theme= is absent or invalid", () => {
    const storage = createMemoryStorage({ [STUDIO_MOOD_STORAGE_KEY]: "lilac" });
    const target = createTarget();
    const adapter = new StudioMoodAdapter(storage, target);

    expect(adapter.hydrate("")).toBe("lilac");
    expect(target.dataset.theme).toBe("lilac");

    expect(adapter.hydrate("?theme=neon-garbage")).toBe("lilac");
    expect(target.dataset.theme).toBe("lilac");
  });

  it("prefers ?theme= over stored mood without overwriting storage on hydrate", () => {
    const storage = createMemoryStorage({ [STUDIO_MOOD_STORAGE_KEY]: "lilac" });
    const target = createTarget();
    const adapter = new StudioMoodAdapter(storage, target);

    expect(adapter.hydrate("?theme=pop")).toBe("pop");
    expect(target.dataset.theme).toBe("pop");
    expect(storage.data[STUDIO_MOOD_STORAGE_KEY]).toBe("lilac");
  });

  it("persists mood on apply(mood, true) and skips persistence when persist=false", () => {
    const storage = createMemoryStorage();
    const target = createTarget();
    const adapter = new StudioMoodAdapter(storage, target);

    expect(adapter.apply("lilac", false)).toBe("lilac");
    expect(target.dataset.theme).toBe("lilac");
    expect(storage.data[STUDIO_MOOD_STORAGE_KEY]).toBeUndefined();

    expect(adapter.apply("pop", true)).toBe("pop");
    expect(target.dataset.theme).toBe("pop");
    expect(storage.data[STUDIO_MOOD_STORAGE_KEY]).toBe("pop");
  });

  it("falls back to indigo cleanly when storage throws SecurityError or QuotaExceededError", () => {
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error("SecurityError: storage blocked");
      },
      setItem: () => {
        throw new Error("QuotaExceededError: storage full");
      },
    };
    const target = createTarget();
    const adapter = new StudioMoodAdapter(throwingStorage, target);

    expect(() => adapter.hydrate("")).not.toThrow();
    expect(adapter.current()).toBe("indigo");
    expect(target.dataset.theme).toBe("indigo");

    expect(() => adapter.apply("lilac", true)).not.toThrow();
    expect(adapter.current()).toBe("lilac");
    expect(target.dataset.theme).toBe("lilac");
  });
});

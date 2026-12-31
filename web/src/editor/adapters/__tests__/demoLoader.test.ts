import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_DEMO_ASSET_PATH,
  DemoAssetUrl,
  createDemoLoader,
  resolveDemoAssetUrl,
} from "../demoLoader";

function okResponse(body: string): Response {
  return {
    ok: true,
    status: 200,
    text: async () => body,
  } as unknown as Response;
}

function failResponse(status: number): Response {
  return {
    ok: false,
    status,
    text: async () => "",
  } as unknown as Response;
}

describe("DemoAssetUrl & resolveDemoAssetUrl", () => {
  it("builds subpath-safe relative URL with ?v=<hash> and supports existing query params", () => {
    const prod = resolveDemoAssetUrl(DEFAULT_DEMO_ASSET_PATH, "a1b2c3d4e5f6");
    expect(prod).toBe("./demos/ode-to-joy.jiwa.json?v=a1b2c3d4e5f6");
    expect(prod.startsWith("./demos/")).toBe(true);
    expect(prod.startsWith("/demos/")).toBe(false);

    const withQuery = DemoAssetUrl.from("./demos/ode-to-joy.jiwa.json?lang=en", "abc 123");
    expect(withQuery.isCacheBusted()).toBe(true);
    expect(withQuery.toUrl()).toBe("./demos/ode-to-joy.jiwa.json?lang=en&v=abc%20123");
  });

  it("omits ?v= for dev sentinel, empty string, or undefined hash", () => {
    expect(resolveDemoAssetUrl(DEFAULT_DEMO_ASSET_PATH, "dev")).toBe(DEFAULT_DEMO_ASSET_PATH);
    expect(resolveDemoAssetUrl(DEFAULT_DEMO_ASSET_PATH, "   ")).toBe(DEFAULT_DEMO_ASSET_PATH);
    expect(resolveDemoAssetUrl(DEFAULT_DEMO_ASSET_PATH, undefined)).toBe(DEFAULT_DEMO_ASSET_PATH);
    expect(DemoAssetUrl.from(DEFAULT_DEMO_ASSET_PATH, "dev").isCacheBusted()).toBe(false);
  });

  it("uses build-injected 12-char lowercase hex __JIWA_DEMO_HASH__ by default", () => {
    const url = resolveDemoAssetUrl();
    expect(url).toMatch(/^\.\/demos\/ode-to-joy\.jiwa\.json\?v=[0-9a-f]{12}$/);
  });
});

describe("CachedDemoLoader (createDemoLoader)", () => {
  it("caches HTTP 200 payload and populates peekCached() on subsequent sequential loads", async () => {
    const payload = '{"schemaVersion":"2.0"}';
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(okResponse(payload));
    const loader = createDemoLoader({ hash: "a1b2c3d4e5f6", fetchImpl });

    expect(loader.peekCached?.()).toBeNull();
    const first = await loader.load();
    const second = await loader.load();

    expect(first).toBe(payload);
    expect(second).toBe(payload);
    expect(loader.peekCached?.()).toBe(payload);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith("./demos/ode-to-joy.jiwa.json?v=a1b2c3d4e5f6");
  });

  it("deduplicates concurrent load() calls into a single in-flight fetch", async () => {
    const payload = '{"schemaVersion":"2.0","metadata":{"title":"Ode to Joy"}}';
    let resolveFetch!: (res: Response) => void;
    const fetchImpl = vi.fn<typeof fetch>().mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const loader = createDemoLoader({ hash: "dev", fetchImpl });

    const p1 = loader.load();
    const p2 = loader.load();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    resolveFetch(okResponse(payload));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(payload);
    expect(r2).toBe(payload);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects HTTP 404/503 without poisoning cache and retries cleanly", async () => {
    const payload = '{"schemaVersion":"2.0"}';
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(failResponse(404))
      .mockResolvedValueOnce(failResponse(503))
      .mockResolvedValueOnce(okResponse(payload));
    const loader = createDemoLoader({ hash: "dev", fetchImpl });

    await expect(loader.load()).rejects.toThrow("HTTP 404");
    expect(loader.peekCached?.()).toBeNull();
    await expect(loader.load()).rejects.toThrow("HTTP 503");
    expect(loader.peekCached?.()).toBeNull();
    await expect(loader.load()).resolves.toBe(payload);
    expect(loader.peekCached?.()).toBe(payload);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("rejects empty/whitespace bodies and network errors, clearing inFlight for fresh retry", async () => {
    const payload = '{"schemaVersion":"2.0"}';
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(okResponse("   \n\t  "))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(okResponse(payload));
    const loader = createDemoLoader({ hash: "dev", fetchImpl });

    await expect(loader.load()).rejects.toThrow("empty");
    expect(loader.peekCached?.()).toBeNull();

    const pair = Promise.allSettled([loader.load(), loader.load()]);
    const [s1, s2] = await pair;
    expect(s1.status).toBe("rejected");
    expect(s2.status).toBe("rejected");
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    await expect(loader.load()).resolves.toBe(payload);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});

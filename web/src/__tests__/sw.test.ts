import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

const SW_PATH = resolve(__dirname, "../../public/sw.js");
const BASE_ROOT = "https://ed.example/";
const BASE_SUBPATH = "https://edcariadhy.github.io/jiwa/";
const IMMUTABLE_BUCKET = "jiwa-immutable-assets-v1";
const SHELL_BUCKET = "jiwa-shell-v1";
const HASH_OLD = "aaaaaaaaaaaa";
const HASH_NEW = "bbbbbbbbbbbb";

function createFakeSwCaches() {
  const buckets = new Map<string, Map<string, Response>>();
  const deletedBuckets: string[] = [];

  const getOrCreate = (name: string) => {
    let store = buckets.get(name);
    if (!store) {
      store = new Map<string, Response>();
      buckets.set(name, store);
    }
    return store;
  };

  const caches = {
    async open(name: string) {
      const store = getOrCreate(name);
      return {
        async match(req: RequestInfo | URL) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          const hit = store.get(key);
          return hit ? hit.clone() : undefined;
        },
        async put(req: RequestInfo | URL, res: Response) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          if (res.bodyUsed) throw new TypeError("Body already used");
          store.set(key, res.clone());
        },
        async keys() {
          return Array.from(store.keys()).map((url) => new Request(url));
        },
        async delete(req: RequestInfo | URL) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          return store.delete(key);
        },
      };
    },
    async keys() {
      return Array.from(buckets.keys());
    },
    async delete(name: string) {
      deletedBuckets.push(name);
      return buckets.delete(name);
    },
  };

  return { caches, buckets, deletedBuckets, seed: getOrCreate };
}

function loadSwHarness(scopeUrl: string, fetchMock: ReturnType<typeof vi.fn>) {
  const code = readFileSync(SW_PATH, "utf8");
  const fakeCaches = createFakeSwCaches();
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const skipWaiting = vi.fn(async () => {});
  const claim = vi.fn(async () => {});

  const selfObj = {
    registration: { scope: scopeUrl },
    addEventListener(type: string, handler: (event: unknown) => void) {
      const arr = listeners.get(type) ?? [];
      arr.push(handler);
      listeners.set(type, arr);
    },
    skipWaiting,
    clients: { claim },
  };

  const context = vm.createContext({
    self: selfObj,
    caches: fakeCaches.caches,
    fetch: fetchMock,
    URL,
    Request,
    Response,
    Headers,
    Promise,
    Set,
  });
  vm.runInContext(code, context, { filename: SW_PATH });

  async function dispatchFetch(
    url: string,
    init?: { method?: string; headers?: Record<string, string>; mode?: string },
  ) {
    const req = {
      url,
      method: init?.method ?? "GET",
      mode: init?.mode ?? "cors",
      headers: new Headers(init?.headers),
    };
    const captured: { response: Promise<Response> | null } = { response: null };
    const waitUntilPromises: Array<Promise<unknown>> = [];
    const event = {
      request: req,
      respondWith(p: Promise<Response> | Response) {
        captured.response = Promise.resolve(p);
      },
      waitUntil(p: Promise<unknown>) {
        waitUntilPromises.push(Promise.resolve(p));
      },
    };
    for (const handler of listeners.get("fetch") ?? []) {
      handler(event);
    }
    const response = captured.response ? await captured.response : null;
    await Promise.all(waitUntilPromises);
    return { intercepted: captured.response !== null, response };
  }

  async function dispatchLifecycle(type: "install" | "activate") {
    const waitUntilPromises: Array<Promise<unknown>> = [];
    const event = {
      waitUntil(p: Promise<unknown>) {
        waitUntilPromises.push(Promise.resolve(p));
      },
    };
    for (const handler of listeners.get(type) ?? []) {
      handler(event);
    }
    await Promise.all(waitUntilPromises);
  }

  return { fakeCaches, skipWaiting, claim, dispatchFetch, dispatchLifecycle };
}

describe("web/public/sw.js (AC-6 & AC-7)", () => {
  it("T6.2: contains zero root-anchored asset string literals", () => {
    const src = readFileSync(SW_PATH, "utf8");
    expect(src).toContain(IMMUTABLE_BUCKET);
    expect(src).toContain(SHELL_BUCKET);
    expect(src).not.toMatch(/["']\/(jiwa-core\.wasm|wasm_exec\.js|vendor\/verovio\/|demos\/|assets\/)/);
  });

  it("T6.3–T6.7: bypasses POST, Range, cross-origin, sw.js, and audio/* requests", async () => {
    const fetchMock = vi.fn(async () => new Response("net", { status: 200 }));
    const { dispatchFetch } = loadSwHarness(BASE_SUBPATH, fetchMock);

    const bypasses = [
      { url: `${BASE_SUBPATH}jiwa-core.wasm?v=${HASH_NEW}`, init: { method: "POST" } },
      { url: `${BASE_SUBPATH}audio/soprano.mp3`, init: { headers: { Range: "bytes=0-1023" } } },
      { url: `https://cdn.other.example/jiwa/jiwa-core.wasm?v=${HASH_NEW}` },
      { url: `${BASE_SUBPATH}sw.js` },
      { url: `${BASE_SUBPATH}audio/sample-piano.ogg` },
      { url: `https://edcariadhy.github.io/other-app/jiwa-core.wasm?v=${HASH_NEW}` },
    ];

    for (const item of bypasses) {
      const res = await dispatchFetch(item.url, item.init);
      expect(res.intercepted, item.url).toBe(false);
    }
  });

  it.each([
    ["root", BASE_ROOT],
    ["subpath", BASE_SUBPATH],
  ])("T6.8 (%s): serves versioned runtime assets cache-first and prunes stale variants", async (_, scope) => {
    const fetchMock = vi.fn(async () => new Response("fresh-bytes", { status: 200 }));
    const { fakeCaches, dispatchFetch } = loadSwHarness(scope, fetchMock);
    const families = [
      "jiwa-core.wasm",
      "wasm_exec.js",
      "vendor/verovio/verovio-wasm.wasm",
      "demos/ode-to-joy.jiwa.json",
    ];
    const store = fakeCaches.seed(IMMUTABLE_BUCKET);

    for (const rel of families) {
      const oldUrl = `${scope}${rel}?v=${HASH_OLD}`;
      const newUrl = `${scope}${rel}?v=${HASH_NEW}`;
      store.set(oldUrl, new Response("old-bytes", { status: 200 }));

      // Miss stores new and prunes old
      const miss = await dispatchFetch(newUrl);
      expect(miss.intercepted).toBe(true);
      expect(await miss.response!.text()).toBe("fresh-bytes");
      expect(store.has(newUrl)).toBe(true);
      expect(store.has(oldUrl)).toBe(false);

      // Hit returns cached with 0 additional fetches
      const callsBefore = fetchMock.mock.calls.length;
      const hit = await dispatchFetch(newUrl);
      expect(hit.intercepted).toBe(true);
      expect(await hit.response!.text()).toBe("fresh-bytes");
      expect(fetchMock).toHaveBeenCalledTimes(callsBefore);
    }
  });

  it("T6.8b: does not cache 404, 500, 206, or opaque versioned responses", async () => {
    const badResponses = [
      new Response("partial", { status: 206 }),
      new Response("missing", { status: 404 }),
      new Response("boom", { status: 500 }),
      {
        ok: true,
        status: 200,
        type: "opaque",
        clone() {
          return this;
        },
      } as unknown as Response,
    ];
    for (const bad of badResponses) {
      const fetchMock = vi.fn(async () => bad);
      const { fakeCaches, dispatchFetch } = loadSwHarness(BASE_SUBPATH, fetchMock);
      const url = `${BASE_SUBPATH}jiwa-core.wasm?v=${HASH_NEW}`;
      const res = await dispatchFetch(url);
      expect(res.intercepted).toBe(true);
      expect(fakeCaches.buckets.get(IMMUTABLE_BUCKET)?.has(url) ?? false).toBe(false);
    }
  });

  it("T6.9: bypasses unversioned and v=dev binaries", async () => {
    const fetchMock = vi.fn(async () => new Response("net", { status: 200 }));
    const { dispatchFetch } = loadSwHarness(BASE_SUBPATH, fetchMock);

    expect((await dispatchFetch(`${BASE_SUBPATH}jiwa-core.wasm`)).intercepted).toBe(false);
    expect((await dispatchFetch(`${BASE_SUBPATH}jiwa-core.wasm?v=dev`)).intercepted).toBe(false);
  });

  it("T6.10: serves Vite assets/* cache-first without pruning older hashed chunks", async () => {
    const fetchMock = vi.fn(async () => new Response("chunk-2", { status: 200 }));
    const { fakeCaches, dispatchFetch } = loadSwHarness(BASE_SUBPATH, fetchMock);
    const chunkA = `${BASE_SUBPATH}assets/studio-11111111.js`;
    const chunkB = `${BASE_SUBPATH}assets/studio-22222222.js`;
    const store = fakeCaches.seed(IMMUTABLE_BUCKET);
    store.set(chunkA, new Response("chunk-1", { status: 200 }));

    const miss = await dispatchFetch(chunkB);
    expect(miss.intercepted).toBe(true);
    expect(await miss.response!.text()).toBe("chunk-2");
    expect(store.has(chunkA)).toBe(true);
    expect(store.has(chunkB)).toBe(true);

    const hit = await dispatchFetch(chunkB);
    expect(await hit.response!.text()).toBe("chunk-2");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("T7.1–T7.4: routes HTML navigations network-first with shell fallback and error guard", async () => {
    const fetchMock = vi.fn(async () => new Response("<html>v2</html>", { status: 200 }));
    const { fakeCaches, dispatchFetch } = loadSwHarness(BASE_SUBPATH, fetchMock);
    const shell = fakeCaches.seed(SHELL_BUCKET);
    shell.set(BASE_SUBPATH, new Response("<html>v1</html>", { status: 200 }));

    // T7.1: mode navigate network-first
    const nav = await dispatchFetch(BASE_SUBPATH, { mode: "navigate" });
    expect(nav.intercepted).toBe(true);
    expect(await nav.response!.text()).toBe("<html>v2</html>");
    expect(await shell.get(BASE_SUBPATH)!.clone().text()).toBe("<html>v2</html>");

    // T7.2: Accept text/html network-first
    fetchMock.mockResolvedValueOnce(new Response("<html>index-v2</html>", { status: 200 }));
    const acceptHtml = await dispatchFetch(`${BASE_SUBPATH}index.html`, {
      headers: { Accept: "text/html" },
    });
    expect(acceptHtml.intercepted).toBe(true);
    expect(await acceptHtml.response!.text()).toBe("<html>index-v2</html>");

    // T7.3: offline fallback to cached shell
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const offline = await dispatchFetch(`${BASE_SUBPATH}?rehearse=1`, { mode: "navigate" });
    expect(offline.intercepted).toBe(true);
    expect(await offline.response!.text()).toBe("<html>v2</html>");

    // T7.4: 500 error does not overwrite cached shell
    fetchMock.mockResolvedValueOnce(new Response("<html>err</html>", { status: 500 }));
    const errRes = await dispatchFetch(BASE_SUBPATH, { mode: "navigate" });
    expect(errRes.response!.status).toBe(500);
    expect(await shell.get(BASE_SUBPATH)!.clone().text()).toBe("<html>v2</html>");
  });

  it("T7.5–T7.6: install skips waiting with 0 fetches; activate prunes only legacy jiwa-* buckets", async () => {
    const fetchMock = vi.fn(async () => new Response("unexpected", { status: 200 }));
    const { fakeCaches, skipWaiting, claim, dispatchLifecycle } = loadSwHarness(BASE_SUBPATH, fetchMock);

    await dispatchLifecycle("install");
    expect(skipWaiting).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();

    fakeCaches.seed(IMMUTABLE_BUCKET);
    fakeCaches.seed(SHELL_BUCKET);
    fakeCaches.seed("jiwa-old-assets-v0");
    fakeCaches.seed("jiwa-shell-v0");
    fakeCaches.seed("third-party-cache-v1");

    await dispatchLifecycle("activate");
    expect(fakeCaches.buckets.has(IMMUTABLE_BUCKET)).toBe(true);
    expect(fakeCaches.buckets.has(SHELL_BUCKET)).toBe(true);
    expect(fakeCaches.buckets.has("third-party-cache-v1")).toBe(true);
    expect(fakeCaches.buckets.has("jiwa-old-assets-v0")).toBe(false);
    expect(fakeCaches.buckets.has("jiwa-shell-v0")).toBe(false);
    expect(claim).toHaveBeenCalledTimes(1);
  });
});

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { filesContentHash, VEROVIO_VENDOR_FILES } from "../../../vite.config";
import { VerovioWasmLoader, resolveVerovioAssetUrl } from "../adapters/verovioLoader";

const BASE_SUBPATH = "https://edcariadhy.github.io/jiwa/";
const IMMUTABLE_BUCKET = "jiwa-immutable-assets-v1";
const HASH_OLD = "aaaaaaaaaaaa";
const HASH_NEW = "bbbbbbbbbbbb";
const WASM_MAGIC_BYTES = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

function createTempVendorDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "jiwa-verovio-hash-"));
  tempDirs.push(dir);
  for (const rel of VEROVIO_VENDOR_FILES) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, `content:${rel}`, "utf8");
  }
  return dir;
}

function createFakeCaches(options?: {
  throwOnOpen?: Error;
  throwOnPut?: Error;
  deferPutPromise?: () => Promise<void>;
}) {
  const buckets = new Map<
    string,
    { store: Map<string, Response>; putCalls: string[]; deleteCalls: string[] }
  >();
  const getOrCreate = (name: string) => {
    let rec = buckets.get(name);
    if (!rec) {
      rec = { store: new Map(), putCalls: [], deleteCalls: [] };
      buckets.set(name, rec);
    }
    return rec;
  };
  const cachesImpl = {
    async open(name: string) {
      if (options?.throwOnOpen) throw options.throwOnOpen;
      const rec = getOrCreate(name);
      return {
        async match(req: RequestInfo | URL) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          const hit = rec.store.get(key);
          return hit ? hit.clone() : undefined;
        },
        async put(req: RequestInfo | URL, res: Response) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          rec.putCalls.push(key);
          if (options?.deferPutPromise) await options.deferPutPromise();
          if (options?.throwOnPut) throw options.throwOnPut;
          if (res.bodyUsed) throw new TypeError("Body already used");
          rec.store.set(key, res.clone());
        },
        async keys() {
          return Array.from(rec.store.keys()).map((url) => new Request(url));
        },
        async delete(req: RequestInfo | URL) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          rec.deleteCalls.push(key);
          return rec.store.delete(key);
        },
      };
    },
  } as unknown as CacheStorage;
  return { cachesImpl, buckets, seed: getOrCreate };
}

function makeFakeImports() {
  return vi.fn(async (url: string) => {
    if (url.includes("verovio-wasm.js")) {
      return { default: vi.fn(async () => ({})) };
    }
    return {
      VerovioToolkit: class {
        public setOptions(): void {}
        public loadData(): boolean {
          return true;
        }
        public getPageCount(): number {
          return 1;
        }
        public renderToSVG(): string {
          return "<svg/>";
        }
      },
    };
  });
}

async function flushAsyncTasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

describe("filesContentHash for Verovio vendor bundle (AC-4)", () => {
  it("T4.1: computes deterministic 12-char lowercase hex digest", () => {
    const dir = createTempVendorDir();
    const first = filesContentHash(VEROVIO_VENDOR_FILES, dir);
    const second = filesContentHash(VEROVIO_VENDOR_FILES, dir);
    expect(first).toMatch(/^[0-9a-f]{12}$/);
    expect(second).toBe(first);
  });

  it("T4.2: changes digest when any of the 3 vendor files changes by 1 byte", () => {
    const dir = createTempVendorDir();
    const baseline = filesContentHash(VEROVIO_VENDOR_FILES, dir);

    for (const rel of VEROVIO_VENDOR_FILES) {
      const abs = join(dir, rel);
      writeFileSync(abs, `content:${rel}!`, "utf8");
      const mutated = filesContentHash(VEROVIO_VENDOR_FILES, dir);
      expect(mutated).not.toBe(baseline);
      writeFileSync(abs, `content:${rel}`, "utf8");
    }
  });

  it("T4.3: returns 'dev' without throwing when any vendor file is missing", () => {
    const dir = createTempVendorDir();
    rmSync(join(dir, VEROVIO_VENDOR_FILES[2]));
    expect(filesContentHash(VEROVIO_VENDOR_FILES, dir)).toBe("dev");
  });
});

describe("VerovioWasmLoader versioning & self-contained cache (AC-5)", () => {
  it("T5.1–T5.2: appends ?v=<hash> for valid hashes and omits for dev or undefined", () => {
    expect(resolveVerovioAssetUrl("vendor/verovio/verovio-wasm.wasm", BASE_SUBPATH, HASH_NEW)).toBe(
      `${BASE_SUBPATH}vendor/verovio/verovio-wasm.wasm?v=${HASH_NEW}`,
    );
    expect(resolveVerovioAssetUrl("vendor/verovio/verovio-wasm.js", BASE_SUBPATH, HASH_NEW)).toBe(
      `${BASE_SUBPATH}vendor/verovio/verovio-wasm.js?v=${HASH_NEW}`,
    );
    expect(resolveVerovioAssetUrl("vendor/verovio/verovio-toolkit.mjs", BASE_SUBPATH, HASH_NEW)).toBe(
      `${BASE_SUBPATH}vendor/verovio/verovio-toolkit.mjs?v=${HASH_NEW}`,
    );

    expect(resolveVerovioAssetUrl("vendor/verovio/verovio-wasm.wasm", BASE_SUBPATH, "dev")).toBe(
      `${BASE_SUBPATH}vendor/verovio/verovio-wasm.wasm`,
    );
    expect(resolveVerovioAssetUrl("vendor/verovio/verovio-wasm.js", BASE_SUBPATH, undefined)).toBe(
      `${BASE_SUBPATH}vendor/verovio/verovio-wasm.js`,
    );
  });

  it("T5.3: serves cached verovio-wasm.wasm from shared bucket with 0 fetches", async () => {
    const fake = createFakeCaches();
    const targetUrl = `${BASE_SUBPATH}vendor/verovio/verovio-wasm.wasm?v=${HASH_NEW}`;
    fake.seed(IMMUTABLE_BUCKET).store.set(
      targetUrl,
      new Response(WASM_MAGIC_BYTES, { status: 200, headers: { "content-type": "application/wasm" } }),
    );
    const fetchImpl = vi.fn(async () => new Response(WASM_MAGIC_BYTES, { status: 200 }));
    const importModule = makeFakeImports();

    const loader = new VerovioWasmLoader({
      assetBaseUrl: BASE_SUBPATH,
      verovioHash: HASH_NEW,
      fetchImpl,
      cachesImpl: fake.cachesImpl,
      importModule,
    });
    const toolkit = await loader.loadToolkit();

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(importModule).toHaveBeenCalledWith(`${BASE_SUBPATH}vendor/verovio/verovio-wasm.js?v=${HASH_NEW}`);
    expect(importModule).toHaveBeenCalledWith(
      `${BASE_SUBPATH}vendor/verovio/verovio-toolkit.mjs?v=${HASH_NEW}`,
    );
    expect(toolkit.getPageCount()).toBe(1);
  });

  it("T5.4: stores clone non-blockingly and prunes only stale verovio-wasm.wasm entries", async () => {
    const neverResolving = new Promise<void>(() => {});
    const fake = createFakeCaches({ deferPutPromise: () => neverResolving });
    const oldVerovio = `${BASE_SUBPATH}vendor/verovio/verovio-wasm.wasm?v=${HASH_OLD}`;
    const newVerovio = `${BASE_SUBPATH}vendor/verovio/verovio-wasm.wasm?v=${HASH_NEW}`;
    const coreWasm = `${BASE_SUBPATH}jiwa-core.wasm?v=${HASH_OLD}`;

    const rec = fake.seed(IMMUTABLE_BUCKET);
    rec.store.set(oldVerovio, new Response(WASM_MAGIC_BYTES, { status: 200 }));
    rec.store.set(coreWasm, new Response(WASM_MAGIC_BYTES, { status: 200 }));

    const fetchImpl = vi.fn(async () =>
      new Response(WASM_MAGIC_BYTES, { status: 200, headers: { "content-type": "application/wasm" } }),
    );
    const loader = new VerovioWasmLoader({
      assetBaseUrl: BASE_SUBPATH,
      verovioHash: HASH_NEW,
      fetchImpl,
      cachesImpl: fake.cachesImpl,
      importModule: makeFakeImports(),
    });
    await loader.loadToolkit();

    expect(fetchImpl).toHaveBeenCalledWith(newVerovio, { credentials: "same-origin" });
    expect(rec.putCalls).toEqual([newVerovio]);

    // Verify pruning with resolved put
    const fake2 = createFakeCaches();
    const rec2 = fake2.seed(IMMUTABLE_BUCKET);
    rec2.store.set(oldVerovio, new Response(WASM_MAGIC_BYTES, { status: 200 }));
    rec2.store.set(coreWasm, new Response(WASM_MAGIC_BYTES, { status: 200 }));

    const loader2 = new VerovioWasmLoader({
      assetBaseUrl: BASE_SUBPATH,
      verovioHash: HASH_NEW,
      fetchImpl: vi.fn(async () => new Response(WASM_MAGIC_BYTES, { status: 200 })),
      cachesImpl: fake2.cachesImpl,
      importModule: makeFakeImports(),
    });
    await loader2.loadToolkit();
    await flushAsyncTasks();

    expect(rec2.store.has(newVerovio)).toBe(true);
    expect(rec2.store.has(oldVerovio)).toBe(false);
    expect(rec2.store.has(coreWasm)).toBe(true);
  });

  it("T5.5: skips caching non-200/opaque responses and degrades silently on storage errors", async () => {
    const fakeOpaque = createFakeCaches();
    const opaqueRes = {
      ok: true,
      status: 200,
      type: "opaque",
      arrayBuffer: async () => WASM_MAGIC_BYTES.buffer.slice(0),
      clone() {
        return this;
      },
    } as unknown as Response;

    const loaderOpaque = new VerovioWasmLoader({
      assetBaseUrl: BASE_SUBPATH,
      verovioHash: HASH_NEW,
      fetchImpl: vi.fn(async () => opaqueRes),
      cachesImpl: fakeOpaque.cachesImpl,
      importModule: makeFakeImports(),
    });
    await loaderOpaque.loadToolkit();
    await flushAsyncTasks();
    expect(fakeOpaque.buckets.get(IMMUTABLE_BUCKET)?.putCalls ?? []).toHaveLength(0);

    const loaderErr = new VerovioWasmLoader({
      assetBaseUrl: BASE_SUBPATH,
      verovioHash: HASH_NEW,
      fetchImpl: vi.fn(async () => new Response(WASM_MAGIC_BYTES, { status: 200 })),
      cachesImpl: createFakeCaches({
        throwOnOpen: new DOMException("denied", "SecurityError"),
      }).cachesImpl,
      importModule: makeFakeImports(),
    });
    const toolkit = await loaderErr.loadToolkit();
    expect(toolkit.getPageCount()).toBe(1);

    const loaderQuota = new VerovioWasmLoader({
      assetBaseUrl: BASE_SUBPATH,
      verovioHash: HASH_NEW,
      fetchImpl: vi.fn(async () => new Response(WASM_MAGIC_BYTES, { status: 200 })),
      cachesImpl: createFakeCaches({
        throwOnPut: new DOMException("quota", "QuotaExceededError"),
      }).cachesImpl,
      importModule: makeFakeImports(),
    });
    await loaderQuota.loadToolkit();
    await flushAsyncTasks();
  });
});

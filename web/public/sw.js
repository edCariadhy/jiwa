"use strict";

const IMMUTABLE_CACHE = "jiwa-immutable-assets-v1";
const SHELL_CACHE = "jiwa-shell-v1";
const ACTIVE_CACHES = new Set([IMMUTABLE_CACHE, SHELL_CACHE]);

function getScopeUrl() {
  const raw = self.registration.scope;
  return new URL(raw.endsWith("/") ? raw : `${raw}/`);
}

function isCacheable(response) {
  return Boolean(
    response &&
      response.ok &&
      response.status === 200 &&
      response.type !== "opaque" &&
      response.type !== "opaqueredirect",
  );
}

function hasValidVersion(url) {
  const version = (url.searchParams.get("v") || "").trim();
  return Boolean(version && version !== "dev");
}

function isHtmlRequest(request) {
  return request.mode === "navigate" || (request.headers.get("accept") || "").includes("text/html");
}

function isVersionedRuntimeAsset(rel, url) {
  if (!hasValidVersion(url)) return false;
  return (
    rel === "jiwa-core.wasm" ||
    rel === "wasm_exec.js" ||
    rel.startsWith("vendor/verovio/") ||
    rel.startsWith("demos/")
  );
}

function classifyRequest(request, scopeUrl) {
  if (request.method !== "GET" || request.headers.has("range")) return { kind: "bypass" };
  const url = new URL(request.url);
  if (url.origin !== scopeUrl.origin || !url.pathname.startsWith(scopeUrl.pathname)) {
    return { kind: "bypass" };
  }
  const rel = url.pathname.slice(scopeUrl.pathname.length);
  if (rel === "sw.js" || rel.startsWith("audio/")) return { kind: "bypass" };
  if (isHtmlRequest(request)) return { kind: "network-first-html", url };
  if (isVersionedRuntimeAsset(rel, url)) return { kind: "cache-first", url, pruneStale: true };
  if (rel.startsWith("assets/")) return { kind: "cache-first", url, pruneStale: false };
  return { kind: "bypass" };
}

async function pruneStaleVariants(cache, targetUrl) {
  try {
    const entries = await cache.keys();
    const stale = entries.filter((entry) => {
      const parsed = new URL(entry.url);
      return (
        parsed.origin === targetUrl.origin &&
        parsed.pathname === targetUrl.pathname &&
        parsed.href !== targetUrl.href
      );
    });
    await Promise.all(stale.map((entry) => cache.delete(entry.url)));
  } catch {
    // Ignore storage cleanup failures.
  }
}

async function handleCacheFirst(request, targetUrl, pruneStale, event) {
  const cache = await caches.open(IMMUTABLE_CACHE);
  const cached = await cache.match(targetUrl.href);
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheable(response)) {
    const clone = response.clone();
    const persist = cache
      .put(targetUrl.href, clone)
      .then(() => (pruneStale ? pruneStaleVariants(cache, targetUrl) : undefined))
      .catch(() => {});
    event.waitUntil(persist);
  }
  return response;
}

async function handleNetworkFirstHtml(request, targetUrl, scopeUrl, event) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      const clone = response.clone();
      event.waitUntil(cache.put(targetUrl.href, clone).catch(() => {}));
    }
    return response;
  } catch {
    return (
      (await cache.match(targetUrl.href)) ||
      (await cache.match(scopeUrl.href)) ||
      (await cache.match(new URL("index.html", scopeUrl).href)) ||
      new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } })
    );
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  const cleanup = caches
    .keys()
    .then((names) =>
      Promise.all(
        names
          .filter((name) => name.startsWith("jiwa-") && !ACTIVE_CACHES.has(name))
          .map((name) => caches.delete(name)),
      ),
    )
    .then(() => self.clients.claim());
  event.waitUntil(cleanup);
});

self.addEventListener("fetch", (event) => {
  const scopeUrl = getScopeUrl();
  const route = classifyRequest(event.request, scopeUrl);
  if (route.kind === "bypass") return;
  if (route.kind === "network-first-html") {
    event.respondWith(handleNetworkFirstHtml(event.request, route.url, scopeUrl, event));
    return;
  }
  event.respondWith(handleCacheFirst(event.request, route.url, route.pruneStale, event));
});

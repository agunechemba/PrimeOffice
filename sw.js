"use strict";

// Change the version number whenever you upload new icons or a new manifest.
const CACHE = "primeoffice-v1";
const SHELL = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"];
// Same library versions that index.html loads on demand.
const LIBS = [
  "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
  "https://cdn.jsdelivr.net/npm/mammoth@1.9.1/mammoth.browser.min.js",
  "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
  "https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js",
  "https://cdn.jsdelivr.net/npm/alasql@4.6.2/dist/alasql.min.js"
];
const abs = (path) => new URL(path, self.location).href;
const HOME = abs("./");
const PAGES = [HOME, abs("index.html")];
const ASSETS = SHELL.slice(1).map(abs).concat(LIBS);

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" })));
    // Libraries are optional: a failed download must not stop installation.
    await Promise.allSettled(LIBS.map((url) => cache.add(url)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("primeoffice-") && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = request.url.split(/[?#]/)[0];

  // The app page: newest copy when online, saved copy when offline.
  if (request.mode === "navigate" && PAGES.includes(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request, { cache: "no-cache" });
        if (response.status >= 500) return (await cache.match(HOME)) || response;
        if (response.ok && !response.redirected) event.waitUntil(cache.put(HOME, response.clone()).catch(() => {}));
        return response;
      } catch (error) {
        return (await cache.match(HOME)) || Response.error();
      }
    })());
    return;
  }

  // Icons, manifest and libraries: saved copy first.
  if (ASSETS.includes(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(request.url);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok || response.type === "opaque") event.waitUntil(cache.put(request.url, response.clone()).catch(() => {}));
      return response;
    })());
  }
});

"use strict";

// Change the version number whenever you upload new icons or a new manifest.
const CACHE = "primeoffice-v2";
// Libraries are versioned by URL, so this cache survives app updates.
const LIB_CACHE = "primeoffice-libs";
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

// Saves any library that is not stored yet and returns the ones still missing.
async function saveLibs() {
  const cache = await caches.open(LIB_CACHE);
  const results = await Promise.all(LIBS.map(async (url) => {
    try {
      if (await cache.match(url, { ignoreVary: true })) return null;
      const old = await caches.match(url, { ignoreVary: true });
      if (old && old.type !== "opaque") await cache.put(url, old);
      else await cache.add(url);
      return null;
    } catch (error) {
      return url;
    }
  }));
  return results.filter(Boolean);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" })));
    await saveLibs(); // never throws; the page asks again for anything missing
    await self.skipWaiting();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data !== "ensure-offline" || !event.ports[0]) return;
  event.waitUntil(saveLibs().then((missing) => event.ports[0].postMessage(missing.length)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("primeoffice-") && k !== CACHE && k !== LIB_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = request.url.split(/[?#]/)[0];

  // The app page: open the saved copy at once (works offline and on bad
  // connections), and fetch any newer version for the next launch.
  if (request.mode === "navigate" && PAGES.includes(url)) {
    const cached = caches.open(CACHE).then((cache) => cache.match(HOME));
    const fresh = fetch(HOME, { cache: "no-cache" }).then(async (response) => {
      if (response.ok && !response.redirected) {
        const cache = await caches.open(CACHE);
        await cache.put(HOME, response.clone());
      }
      return response;
    });
    event.waitUntil(fresh.catch(() => {}));
    event.respondWith(cached.then((saved) => saved || fresh));
    return;
  }

  // Icons, manifest and libraries: saved copy first.
  if (ASSETS.includes(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(LIBS.includes(request.url) ? LIB_CACHE : CACHE);
      const saved = await cache.match(request.url, { ignoreVary: true });
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok || response.type === "opaque") event.waitUntil(cache.put(request.url, response.clone()).catch(() => {}));
      return response;
    })());
  }
});

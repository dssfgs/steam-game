const CACHE = "dse-phy-v6";
const ASSETS = [
  "./index.html",
  "./data-1a.js",
  "./data-1b.js",
  "./data-2.js",
  "./config.js",
  "./Code.gs",
  "./favicon.svg",
  "./manifest.json"
];

function isNetworkFirst(request) {
  if (request.mode === "navigate") return true;
  const path = new URL(request.url).pathname;
  return path.endsWith("/config.js") || path.endsWith("/index.html") || path.endsWith("/dse-phy/") || path.endsWith("/sw.js");
}

function putCache(request, response) {
  if (response && response.ok && new URL(request.url).origin === location.origin) {
    const copy = response.clone();
    caches.open(CACHE).then((c) => c.put(request, copy));
  }
  return response;
}

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;

  if (isNetworkFirst(e.request)) {
    e.respondWith(
      fetch(e.request)
        .then((res) => putCache(e.request, res))
        .catch(() => caches.match(e.request).then((hit) => hit || caches.match("./index.html")))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((hit) => {
      const net = fetch(e.request)
        .then((res) => putCache(e.request, res))
        .catch(() => hit);
      return hit || net;
    })
  );
});

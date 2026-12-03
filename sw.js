// Paalikirja service worker – sovellus toimii myös ilman verkkoa
const VERSION = "2.4";
const APP = "paalikirja-app-" + VERSION;
const LIB = "paalikirja-lib-v1";
const TILES = "paalikirja-tiles-v1";
const TILE_MAX = 1500;
const SHELL = ["./", "index.html", "manifest.json", "icon.png", "icon-192.png", "icon-512.png", "privacy.html", "fonts/ZillaSlab-SemiBold.woff", "fonts/ZillaSlab-Bold.woff", "vendor/leaflet/leaflet.css"];
const LIBS = [
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.11.0/proj4.js",
  "https://cdn.jsdelivr.net/npm/pmtiles@3.2.1/+esm",
  "https://cdn.jsdelivr.net/npm/@mapbox/vector-tile@2.0.3/+esm",
  "https://cdn.jsdelivr.net/npm/pbf@4.0.1/+esm"
];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const app = await caches.open(APP);
    await Promise.all(SHELL.map(u => app.add(u).catch(() => {})));
    const lib = await caches.open(LIB);
    await Promise.all(LIBS.map(u => lib.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("paalikirja-app-") && k !== APP) await caches.delete(k);
    await self.clients.claim();
  })());
});

const isLib = u => /cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(u.host);
const isTile = u => /maanmittauslaitos\.fi|arcgisonline\.com|tile\.openstreetmap\.org/.test(u.host) || (/ruokavirasto/.test(u.host) && /GetMap/i.test(u.search));

async function trimTiles() {
  const c = await caches.open(TILES); const keys = await c.keys();
  for (let i = 0; i < keys.length - TILE_MAX; i++) await c.delete(keys[i]);
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const u = new URL(req.url);

  // Sovellus: verkko ensin (päivitykset tulevat heti), ilman verkkoa välimuistista
  if (u.origin === self.location.origin) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req, { cache: "no-store" });
        if (res.ok) (await caches.open(APP)).put(req, res.clone());
        return res;
      } catch (_) {
        return (await caches.match(req, { ignoreSearch: true })) || (await caches.match("index.html")) || Response.error();
      }
    })());
    return;
  }
  // Kirjastot ja fontit: välimuisti ensin
  if (isLib(u)) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === "opaque") (await caches.open(LIB)).put(req, res.clone());
      return res;
    })());
    return;
  }
  // Karttalaatat: katsotut alueet tallentuvat, jolloin kartta näkyy pellolla ilman verkkoa
  if (isTile(u)) {
    e.respondWith((async () => {
      const c = await caches.open(TILES);
      const hit = await c.match(req);
      const net = fetch(req).then(res => { if (res.ok || res.type === "opaque") { c.put(req, res.clone()); trimTiles(); } return res; }).catch(() => null);
      return hit || (await net) || Response.error();
    })());
  }
});

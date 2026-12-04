// Service worker de Criterio: hace la web instalable y permite leer sin conexión.
// - Página, ediciones y JSON: primero la red (siempre la edición más reciente); la caché solo si no hay conexión.
// - Tipografías e iconos: primero la caché (no cambian). Los scripts van por red, para que lleguen los cambios.
// - Peticiones a otros dominios (sincronización en Cloudflare, etc.): no se tocan.
// Al cambiar este archivo, sube VERSION para que los lectores reciban la versión nueva.
const VERSION = "v4";
const BASE = "criterio-base-" + VERSION;
const DATOS = "criterio-datos";
const MAX_DATOS = 80;

const PRECARGA = [
  "./",
  "index.html",
  "manifest.json",
  "taxonomia.json",
  "assets/js/qrcode.js",
  "assets/js/pwa.js",
  "assets/icons/icon-192.png",
  "assets/icons/apple-touch-icon.png",
  "assets/fonts/newsreader-latin-400-normal.woff2",
  "assets/fonts/newsreader-latin-400-italic.woff2",
  "assets/fonts/newsreader-latin-600-normal.woff2",
  "assets/fonts/newsreader-latin-700-normal.woff2",
  "assets/fonts/public-sans-latin-400-normal.woff2",
  "assets/fonts/public-sans-latin-600-normal.woff2",
  "assets/fonts/public-sans-latin-700-normal.woff2"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(BASE).then((c) => c.addAll(PRECARGA)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("criterio-base-") && k !== BASE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function estatico(url) {
  return /\/assets\/(fonts|icons)\//.test(url.pathname);
}

async function recortar(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_DATOS; i++) await cache.delete(keys[i]);
}

async function redPrimero(req) {
  const cache = await caches.open(DATOS);
  try {
    const res = await fetch(req);
    if (res.ok) {
      await cache.delete(req, { ignoreSearch: true });
      await cache.put(req, res.clone());
      recortar(cache);
    }
    return res;
  } catch (err) {
    const copia = (await cache.match(req, { ignoreSearch: true })) || (await caches.match(req, { ignoreSearch: true }));
    if (copia) return copia;
    if (req.mode === "navigate") {
      const portada = (await cache.match("./")) || (await caches.match("./")) || (await caches.match("index.html"));
      if (portada) return portada;
    }
    throw err;
  }
}

async function cachePrimero(req) {
  const copia = await caches.match(req);
  if (copia) return copia;
  const res = await fetch(req);
  if (res.ok) (await caches.open(BASE)).put(req, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(estatico(url) ? cachePrimero(req) : redPrimero(req));
});

// Frame · service worker
// - Archivos propios (index.html, config.js, iconos): primero red, caché solo si no hay conexión.
// - Carátulas de TMDB y supabase-js (versión fija): primero caché.
// - Todo lo demás (Supabase, funciones) no se toca.
const V = "frame-v3";
const IMG = "frame-img-v3";
const MAX_IMG = 1500;
// Se guardan al instalar para poder abrir sin conexión desde la primera visita
const BASE = ["./", "index.html", "config.js", "manifest.webmanifest", "icon-192.png",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js?sri"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(V).then((c) => Promise.all(BASE.map((u) =>
    c.add(new Request(u, { cache: "no-cache", mode: u.startsWith("https:") ? "cors" : "same-origin" })).catch(() => {})))));
});

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== V && k !== IMG) await caches.delete(k);
  await self.clients.claim();
})()));

// Las escrituras en caché se enganchan a waitUntil: si no, el navegador puede parar el worker antes de terminarlas.
async function redPrimero(e, req) {
  try {
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok) { const copia = res.clone(); e.waitUntil(caches.open(V).then((c) => c.put(req, copia)).catch(() => {})); }
    return res;
  } catch (_) {
    const hit = await caches.match(req);
    if (hit) return hit;
    if (req.mode === "navigate") {
      const idx = (await caches.match("index.html")) || (await caches.match("./"));
      if (idx) return idx;
    }
    return Response.error();
  }
}

async function cachePrimero(e, req, nombre, tope) {
  const c = await caches.open(nombre);
  const hit = await c.match(req);
  if (hit) return hit;
  // Las carátulas se piden con CORS: una respuesta opaca ocupa mucha más cuota
  let res;
  if (nombre === IMG) res = await fetch(req.url, { mode: "cors", credentials: "omit" }).catch(() => fetch(req));
  else res = await fetch(req);
  if (res.ok || res.type === "opaque") {
    const copia = res.clone();
    e.waitUntil((async () => {
      await c.put(req, copia);
      if (tope) { const ks = await c.keys(); if (ks.length > tope) await c.delete(ks[0]); }
    })().catch(() => {}));
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin === location.origin) return e.respondWith(redPrimero(e, r));
  if (u.hostname === "image.tmdb.org" || u.hostname === "artworks.thetvdb.com") return e.respondWith(cachePrimero(e, r, IMG, MAX_IMG));
  if (u.hostname === "cdn.jsdelivr.net") return e.respondWith(cachePrimero(e, r, V, 0));
});

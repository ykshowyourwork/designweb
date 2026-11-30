// Offline support for /lab/fitness-v2/ only. Network first, so updates always arrive; the saved copy is the backup.
const CACHE = "elite-fitness-v2-1", SCOPE = new URL("./", self.location).pathname;
const SHELL = ["./", "app.js", "engine.js", "store.js", "sample.js", "config.js", "account.js", "coach.js", "exercises.json", "manifest.webmanifest", "logo.webp", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("elite-fitness-v2-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  // Only this app's own files. /api/food, videos, fonts and the rest of desiweb.org go straight to the network, never cached here.
  if (e.request.method !== "GET" || u.origin !== self.location.origin || !u.pathname.startsWith(SCOPE)) return;
  e.respondWith(fresh(e.request));
});
async function fresh(req) {
  const cache = await caches.open(CACHE), key = req.mode === "navigate" ? new URL("./", self.location).href : req;
  const saved = () => cache.match(key, { ignoreSearch: true });
  try {
    const r = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 5000))]);
    if (r.ok && r.type === "basic" && !r.redirected) cache.put(key, r.clone());
    return r.ok ? r : (await saved()) || r;
  } catch (err) { const s = await saved(); if (s) return s; return fetch(req); }
}

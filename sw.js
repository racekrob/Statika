/* Statika – offline režim. Vždy se nejdřív zkusí síť (nejnovější verze z GitHubu),
   bez připojení se použije poslední uložená kopie. */
const CACHE = "statika-v6";
const ZAKLAD = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./logo-statika.svg",
  "./spoje-drevenych-konstrukci/", "./spoje-drevenych-konstrukci/index.html",
  "./zatizeni/", "./zatizeni/index.html",
  "./modelovani/", "./modelovani/index.html"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ZAKLAD)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok && new URL(e.request.url).origin === location.origin) {
        const kopie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, kopie));
      }
      return r;
    }).catch(() => caches.match(e.request, {ignoreSearch: true}))
  );
});

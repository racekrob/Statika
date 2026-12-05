/* Statika – offline režim. Vždy se nejdřív zkusí síť (nejnovější verze z GitHubu),
   bez připojení se použije poslední uložená kopie. */
const CACHE = "statika-v9";
const ZAKLAD = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./logo-statika.svg", "./predani.js", "./otevrit/", "./otevrit/index.html",
  "./spoje-drevenych-konstrukci/", "./spoje-drevenych-konstrukci/index.html",
  "./zatizeni/", "./zatizeni/index.html",
  "./modelovani/", "./modelovani/index.html",
  "./modelovani/pruty-2d/", "./modelovani/pruty-2d/index.html", "./modelovani/pruty-2d/app.js", "./modelovani/pruty-2d/app.css",
  "./jadro/materialy.js", "./jadro/prurezy.js", "./jadro/zatizeni.js", "./jadro/resic2d.js", "./jadro/pruhyby.js"];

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

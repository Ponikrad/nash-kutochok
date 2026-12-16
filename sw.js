// Service worker: дозволяє встановити сайт на телефон і відкривати його без інтернету (останню збережену версію).
// Спершу завжди бере свіжу версію з мережі, тож оновлення на GitHub підхоплюються одразу.
const CACHE = "kutochok-v24";
const SHELL = [
  "./", "index.html", "style.css", "app.js", "config.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/badge-96.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // Supabase і шрифти не чіпаємо
  // параметри (зокрема те, чим поділились) на сервер не відправляємо: сторінка прочитає їх з адреси сама
  const request = url.search ? url.origin + url.pathname : e.request;
  e.respondWith(
    // no-cache: браузер щоразу питає GitHub, чи файл змінився (дешевий запит 304), тож оновлення видно одразу
    fetch(request, { cache: "no-cache" })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html")))
  );
});

// ---------- Push-сповіщення ----------
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Наш куточок", {
    body: d.body || "",
    icon: "icons/icon-192.png",
    badge: "icons/badge-96.png",
    tag: d.tag,
    data: { url: d.url || "./" },
  }));
});

// Натиснули на сповіщення → відкрити потрібну вкладку
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => c.url.startsWith(self.registration.scope));
      if (client) return client.focus().then((c) => c.navigate(url).catch(() => c));
      return self.clients.openWindow(url);
    })
  );
});

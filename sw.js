const version = "lomo-wide-v2";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(version)
      .then((c) =>
        c.addAll([
          "./",
          "index.html",
          "app.js",
          "style.css",
          "demo.js",
          "model.js",
          "180.png",
          "192.png",
          "512.png",
          "manifest.webmanifest",
        ]),
      ),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("lomo-wide-") && k !== version)
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (event) => {
  if (
    event.request.method === "GET" &&
    event.request.url.startsWith(self.registration.scope)
  )
    event.respondWith(
      caches
        .open(version)
        .then((c) => c.match(event.request, { ignoreSearch: true }))
        .then((hit) => hit || fetch(event.request)),
    );
});

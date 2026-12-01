// Service Worker：アプリ本体のキャッシュと、Androidの「共有」で送られた記事の受け取り

const SHELL_CACHE = "shell-v2";
const SHARE_CACHE = "share-target";
const SHELL = ["./", "./index.html", "./settings.html", "./styles.css", "./app.js", "./settings.js", "./manifest.webmanifest"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // Claude API などはそのまま通す

  if (event.request.method === "POST" && url.pathname.endsWith("/share-target")) {
    event.respondWith(receiveShare(event.request));
    return;
  }
  if (event.request.method !== "GET") return;

  // ネットワーク優先・オフライン時はキャッシュ
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});

async function receiveShare(request) {
  const form = await request.formData();
  const payload = {
    title: String(form.get("title") || ""),
    text: String(form.get("text") || ""),
    url: String(form.get("url") || ""),
    at: Date.now(),
  };
  const cache = await caches.open(SHARE_CACHE);
  await cache.put(new URL("./shared-payload", self.registration.scope).href, new Response(JSON.stringify(payload)));
  return Response.redirect(new URL("./?shared=1", self.registration.scope).href, 303);
}

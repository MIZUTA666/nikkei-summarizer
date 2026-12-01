// Service Worker：アプリ本体のキャッシュと、Androidの「共有」で送られた記事の受け取り

// __BUILD_VERSION__ はビルド時に版番号へ置き換わる。sw.js の中身が毎回変わるので、
// 公開のたびにブラウザが新しい版を検出し、開いている画面も自動で読み込み直される
const SHELL_CACHE = "shell-__BUILD_VERSION__";
const SHARE_CACHE = "share-target";
const SHELL = ["./", "./index.html", "./settings.html", "./styles.css", "./app.js", "./settings.js", "./manifest.webmanifest"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // ブラウザのHTTPキャッシュ（GitHub Pages は10分）を使わず、必ずサーバーから最新を取る
  event.waitUntil(
    caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  // 古い版のキャッシュを消してから、開いている画面をこの版の管理下に置く
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== SHARE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // Claude API などはそのまま通す

  if (event.request.method === "POST" && url.pathname.endsWith("/share-target")) {
    event.respondWith(receiveShare(event.request));
    return;
  }
  if (event.request.method !== "GET") return;

  // ネットワーク優先（毎回サーバーに更新を確認）・オフライン時はキャッシュ
  event.respondWith(
    fetch(new Request(event.request.url, { cache: "no-cache", credentials: "same-origin" }))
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

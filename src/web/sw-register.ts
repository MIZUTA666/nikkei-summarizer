// Service Worker の登録と自動更新

/** Service Worker を登録し、新しい版が入ったら画面を自動で読み込み直す */
export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // 初回インストール時は読み込み直さない（画面は最新のため）
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((reg) => {
      // ホーム画面アプリは開きっぱなしのことが多いので、前面に戻ったときにも更新を確認する
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
    })
    .catch(console.error);
}

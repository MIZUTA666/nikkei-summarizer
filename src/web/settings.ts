// Web版の設定画面：拡張と同じ設定エディタ ＋ ブックマークレットの生成

import "../options";
import { extractArticle } from "../extract";
import { registerServiceWorker } from "./sw-register";

declare const __BUILD_TIME__: string;

registerServiceWorker();
document.getElementById("build-version")!.textContent =
  `バージョン：${new Date(__BUILD_TIME__).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} 更新`;

const appUrl = new URL("./", location.href).href;

// 記事ページで本文を取り出し、#a=... に載せてこのアプリを開く。
// ハッシュ部分はサーバーに送られないので、本文がホスティング先に記録されることはない。
const code =
  `(()=>{const r=(${extractArticle.toString()})();` +
  `if(!r.body||r.body.length<200){alert("本文を取得できませんでした。会員としてログインしているか確認してください。");return}` +
  `location.href=${JSON.stringify(appUrl)}+"#a="+encodeURIComponent(JSON.stringify(r))})()`;

const bookmarklet = "javascript:" + encodeURIComponent(code);

const box = document.getElementById("bookmarklet") as HTMLTextAreaElement;
box.value = bookmarklet;

document.getElementById("copy-bookmarklet")!.addEventListener("click", async (e) => {
  const btn = e.currentTarget as HTMLButtonElement;
  try {
    await navigator.clipboard.writeText(bookmarklet);
    btn.textContent = "コピーしました";
  } catch {
    box.select();
    btn.textContent = "下の欄を全選択しました。コピーしてください";
  }
  setTimeout(() => (btn.textContent = "コードをコピー"), 2000);
});

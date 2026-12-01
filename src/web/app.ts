// Web版（スマホ）：共有・ブックマークレット・貼り付けで受け取った記事を要約する

import type { ExtractResult } from "../extract";
import type { ArticleImage } from "../prompt";
import { fileToImages, MAX_IMAGES } from "./images";
import { createSummaryView } from "../summary-view";
import { $, initTabsAndHistory } from "../ui";

const titleInput = $<HTMLInputElement>("title");
const bodyInput = $<HTMLTextAreaElement>("body");
const charCount = $("char-count");
const notice = $("notice");

let articleUrl = "";
let publishedAt: string | undefined;

function showNotice(msg: string | null) {
  notice.hidden = !msg;
  notice.textContent = msg ?? "";
}

function updateCount() {
  const n = bodyInput.value.trim().length;
  charCount.textContent = n ? `${n.toLocaleString()}字` : "";
}

// ---- スクリーンショット ----

let images: ArticleImage[] = [];

function renderThumbs() {
  const thumbs = $("thumbs");
  thumbs.hidden = images.length === 0;
  $("image-row").hidden = images.length === 0;
  $("image-count").textContent = `${images.length}枚（この順番で読み取ります）`;
  thumbs.innerHTML = "";
  images.forEach((img, i) => {
    const div = document.createElement("div");
    div.className = "thumb";
    const el = document.createElement("img");
    el.src = `data:${img.mediaType};base64,${img.data}`;
    el.alt = `${i + 1}枚目`;
    const num = document.createElement("span");
    num.className = "num";
    num.textContent = String(i + 1);
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "×";
    del.title = "この画像を外す";
    del.addEventListener("click", () => {
      images.splice(i, 1);
      renderThumbs();
    });
    div.append(el, num, del);
    thumbs.append(div);
  });
}

function setArticle(title: string, body: string, url = "", date?: string) {
  titleInput.value = title;
  bodyInput.value = body;
  articleUrl = url;
  publishedAt = date;
  updateCount();
}

/** Androidの共有で届いたデータ（Service Worker が保存したもの）を取り出す */
async function takeSharedPayload(): Promise<{ title: string; text: string; url: string } | null> {
  if (!("caches" in window)) return null;
  const cache = await caches.open("share-target");
  const key = new URL("./shared-payload", location.href).href;
  const res = await cache.match(key);
  if (!res) return null;
  await cache.delete(key);
  return res.json();
}

/** ブックマークレットから #a=... で渡された記事 */
function takeHashPayload(): ExtractResult | null {
  if (!location.hash.startsWith("#a=")) return null;
  try {
    return JSON.parse(decodeURIComponent(location.hash.slice(3)));
  } catch {
    return null;
  } finally {
    history.replaceState(null, "", location.pathname);
  }
}

(async () => {
  const view = await createSummaryView();
  initTabsAndHistory();

  const runFromInputs = (note: string) =>
    view.run(
      {
        title: titleInput.value.trim(),
        url: articleUrl,
        publishedAt,
        body: bodyInput.value.trim(),
      },
      note,
    );

  bodyInput.addEventListener("input", () => {
    updateCount();
    articleUrl = "";
  });
  $("run").addEventListener("click", () => {
    showNotice(null);
    if (images.length) {
      view.run({ title: "", url: "", body: "", images }, "スクリーンショット");
    } else if (bodyInput.value.trim()) {
      runFromInputs("入力した本文");
    } else {
      view.showError("スクショを選ぶか、本文のテキストを貼り付けてください。");
    }
  });

  const imageInput = $<HTMLInputElement>("images");
  imageInput.addEventListener("change", async () => {
    const files = Array.from(imageInput.files ?? []);
    imageInput.value = "";
    if (!files.length) return;
    view.showError(null);
    $("image-count").textContent = "読み込み中…";
    $("image-row").hidden = false;
    try {
      for (const f of files) images.push(...(await fileToImages(f)));
    } catch {
      view.showError("画像を読み込めませんでした。スクリーンショット（PNG/JPEG）を選んでください。");
    }
    if (images.length > MAX_IMAGES) {
      images = images.slice(0, MAX_IMAGES);
      showNotice(`画像は${MAX_IMAGES}枚までです。${MAX_IMAGES + 1}枚目以降は使いません。`);
    }
    renderThumbs();
  });
  $("clear-images").addEventListener("click", () => {
    images = [];
    renderThumbs();
  });
  $("clear").addEventListener("click", () => {
    setArticle("", "");
    showNotice(null);
  });
  $("paste").addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      setArticle(titleInput.value, text);
    } catch {
      view.showError("クリップボードを読み取れませんでした。本文欄を長押しして貼り付けてください。");
    }
  });

  // ---- 受け取った記事があれば自動で要約 ----
  const fromHash = takeHashPayload();
  const shared = new URLSearchParams(location.search).has("shared") ? await takeSharedPayload() : null;
  if (location.search) history.replaceState(null, "", location.pathname);

  let incomingNote = "";
  if (fromHash) {
    setArticle(fromHash.title, fromHash.body, fromHash.url, fromHash.publishedAt);
    incomingNote = fromHash.source === "selection" ? "選択範囲（ブックマークレット）" : "記事ページから自動取得";
  } else if (shared) {
    let text = shared.text.trim();
    let url = shared.url;
    // Chrome は共有テキストの末尾にページURLを付けることがあるので分離する
    const m = text.match(/\s*(https?:\/\/\S+)\s*$/);
    if (m) {
      url ||= m[1];
      text = text.slice(0, m.index).trim();
    }
    // 文章の共有ではタイトルが届かないことが多い。空のままにして要約から履歴用の題を作る
    setArticle(shared.title, text, url);
    incomingNote = "共有で受け取った本文";
    if (text.length < 200) {
      showNotice(
        "記事のURLだけが届きました。日経の本文は会員ログインが必要なため、URLからは読み取れません。記事ページでブックマークレット「要約」を実行してください（登録方法は⚙の設定画面）。",
      );
      incomingNote = "";
    }
  }

  if (incomingNote || shared) $<HTMLDetailsElement>("text-input").open = true;

  if (incomingNote && view.settings().apiKey) {
    runFromInputs(incomingNote);
  } else if (incomingNote) {
    showNotice("記事を受け取りました。設定画面でAPIキーを入力してから「要約する」を押してください。");
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(console.error);
  }
})();

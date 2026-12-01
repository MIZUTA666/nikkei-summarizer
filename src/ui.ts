// サイドパネル（拡張）と Web版で共通の画面部品

import DOMPurify from "dompurify";
import { marked } from "marked";
import { clearHistory, loadHistory, type HistoryItem } from "./settings";

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderMarkdown(el: HTMLElement, md: string) {
  // CommonMarkの規則では「**1%**に」のように記号の直後で閉じる太字が日本語では効かないため、
  // 1行内の **…** は先に <strong> に変換しておく（出力は DOMPurify で無害化する）
  const fixed = md.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  el.innerHTML = DOMPurify.sanitize(marked.parse(fixed, { async: false }));
}

export async function copyWithFeedback(text: string, btn: HTMLButtonElement) {
  await navigator.clipboard.writeText(text);
  const label = btn.textContent;
  btn.textContent = "コピーしました";
  setTimeout(() => (btn.textContent = label), 1200);
}

export function formatCost(costJpy?: number): string {
  if (costJpy === undefined) return "";
  return costJpy < 1 ? `約${costJpy.toFixed(2)}円` : `約${costJpy.toFixed(1)}円`;
}

/** 「要約」「履歴」タブと履歴一覧。両画面で同じ id の要素を使う */
export function initTabsAndHistory() {
  let items: HistoryItem[] = [];
  let viewing: HistoryItem | null = null;

  const switchTab = (name: "summary" | "history") => {
    document
      .querySelectorAll<HTMLButtonElement>(".tab")
      .forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    $("tab-summary").hidden = name !== "summary";
    $("tab-history").hidden = name !== "history";
    if (name === "history") renderList();
  };

  const renderList = async () => {
    items = await loadHistory();
    const list = $("history-list");
    $("history-view").hidden = true;
    list.hidden = false;
    list.innerHTML = items.length
      ? items
          .map(
            (h) =>
              `<li><button data-id="${h.id}"><span class="h-title">${esc(h.title)}</span>` +
              `<span class="h-meta">${new Date(h.createdAt).toLocaleString("ja-JP")}・${esc(h.presetName)}</span></button></li>`,
          )
          .join("")
      : `<li class="hint">まだ履歴はありません。</li>`;
  };

  document
    .querySelectorAll<HTMLButtonElement>(".tab")
    .forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab as "summary" | "history")));

  $("history-list").addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]");
    if (!btn) return;
    viewing = items.find((h) => h.id === btn.dataset.id) ?? null;
    if (!viewing) return;
    $("history-list").hidden = true;
    $("history-view").hidden = false;
    $("history-title").textContent = viewing.title;
    $("history-meta").innerHTML =
      `${new Date(viewing.createdAt).toLocaleString("ja-JP")}・${esc(viewing.presetName)}` +
      (/^https?:\/\//.test(viewing.url)
        ? `・<a href="${esc(viewing.url)}" target="_blank" rel="noopener">記事を開く</a>`
        : "");
    renderMarkdown($("history-output"), viewing.markdown);
    window.scrollTo(0, 0);
  });

  $("history-back").addEventListener("click", () => renderList());
  $<HTMLButtonElement>("history-copy").addEventListener("click", (e) => {
    if (viewing) copyWithFeedback(viewing.markdown, e.currentTarget as HTMLButtonElement);
  });
  $("clear-history").addEventListener("click", async () => {
    if (confirm("履歴をすべて削除しますか？")) {
      await clearHistory();
      renderList();
    }
  });

  return { switchTab };
}

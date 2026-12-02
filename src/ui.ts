// サイドパネル（拡張）と Web版で共通の画面部品

import DOMPurify from "dompurify";
import { marked } from "marked";
import { clearHistory, deleteHistory, loadHistory, restoreHistory, type HistoryItem } from "./settings";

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

/** 日付見出し用のラベル（今日／昨日／12月1日（月）） */
function dayLabel(d: Date, now = new Date()): string {
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (diff === 0) return "今日";
  if (diff === 1) return "昨日";
  const w = "日月火水木金土"[d.getDay()];
  const md = `${d.getMonth() + 1}月${d.getDate()}日（${w}）`;
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}年${md}`;
}

const timeOf = (t: number) => new Date(t).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });

/** 画面下に数秒だけ出るお知らせ（「元に戻す」ボタン付き） */
function showUndoToast(message: string, onUndo: () => void) {
  document.querySelector(".toast")?.remove();
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  const text = document.createElement("span");
  text.textContent = message;
  const undo = document.createElement("button");
  undo.type = "button";
  undo.textContent = "元に戻す";
  undo.addEventListener("click", () => {
    toast.remove();
    onUndo();
  });
  toast.append(text, undo);
  document.body.append(toast);
  setTimeout(() => toast.remove(), 6000);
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
    $("clear-history").hidden = items.length === 0;
    if (!items.length) {
      list.innerHTML = `<li class="hint">まだ履歴はありません。</li>`;
      return;
    }
    // 新しい順に並んでいるので、日付が変わるところで見出しを挟む
    let html = "";
    let currentDay = "";
    for (const h of items) {
      const d = new Date(h.createdAt);
      const day = d.toDateString();
      if (day !== currentDay) {
        currentDay = day;
        html += `<li class="h-date">${dayLabel(d)}</li>`;
      }
      html +=
        `<li class="h-item">` +
        `<button class="h-open" data-id="${h.id}"><span class="h-title">${esc(h.title)}</span>` +
        `<span class="h-meta">${timeOf(h.createdAt)}・${esc(h.presetName)}</span></button>` +
        `<button class="h-del" data-del="${h.id}" aria-label="「${esc(h.title)}」を削除" title="削除">×</button>` +
        `</li>`;
    }
    list.innerHTML = html;
  };

  const remove = async (id: string) => {
    const item = items.find((h) => h.id === id);
    if (!item) return;
    await deleteHistory(id);
    await renderList();
    showUndoToast("履歴を1件削除しました", async () => {
      await restoreHistory(item);
      renderList();
    });
  };

  document
    .querySelectorAll<HTMLButtonElement>(".tab")
    .forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab as "summary" | "history")));

  $("history-list").addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const del = target.closest<HTMLButtonElement>("button[data-del]");
    if (del) {
      remove(del.dataset.del!);
      return;
    }
    const btn = target.closest<HTMLButtonElement>("button[data-id]");
    if (!btn) return;
    viewing = items.find((h) => h.id === btn.dataset.id) ?? null;
    if (!viewing) return;
    $("history-list").hidden = true;
    $("history-view").hidden = false;
    $("history-title").textContent = viewing.title;
    $("history-meta").innerHTML =
      `${dayLabel(new Date(viewing.createdAt))} ${timeOf(viewing.createdAt)}・${esc(viewing.presetName)}` +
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
  $("history-delete").addEventListener("click", () => {
    if (viewing) remove(viewing.id);
  });
  $("clear-history").addEventListener("click", async () => {
    if (confirm("履歴をすべて削除しますか？（元に戻せません）")) {
      await clearHistory();
      renderList();
    }
  });

  return { switchTab };
}

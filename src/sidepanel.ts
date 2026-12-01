// Chrome拡張のサイドパネル：開いている記事ページから本文を取り出して要約する

import { SummarizeError } from "./claude";
import { extractArticle, type ExtractResult } from "./extract";
import { createSummaryView } from "./summary-view";
import { $, initTabsAndHistory } from "./ui";

(async () => {
  const view = await createSummaryView();
  const { switchTab } = initTabsAndHistory();

  async function getActiveTab(): Promise<chrome.tabs.Tab> {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new SummarizeError("アクティブなタブが見つかりません。");
    return tab;
  }

  async function extractFromTab(tabId: number): Promise<ExtractResult> {
    try {
      const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: extractArticle });
      return res.result as ExtractResult;
    } catch {
      throw new SummarizeError(
        "このページの本文を読み取れませんでした。日経電子版の記事ページで実行するか、下の「本文を貼り付けて要約する」を使ってください。",
      );
    }
  }

  async function runOnActiveTab(selectionFallback = "") {
    try {
      view.showError(null);
      const tab = await getActiveTab();
      const res = await extractFromTab(tab.id!);
      let body = res.body;
      let note = res.source === "selection" ? "選択範囲" : "ページから自動取得";
      if (selectionFallback && res.source !== "selection") {
        body = selectionFallback;
        note = "選択範囲";
      }
      await view.run({ title: res.title, url: res.url, publishedAt: res.publishedAt, body }, note);
    } catch (err) {
      view.showError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handlePending() {
    const { pendingRequest } = (await chrome.storage.session.get("pendingRequest")) as {
      pendingRequest?: { at: number; selection: string };
    };
    if (!pendingRequest) return;
    await chrome.storage.session.remove("pendingRequest");
    // 古い依頼（パネルを開き直したときの残り）は無視
    if (Date.now() - pendingRequest.at > 15_000) return;
    switchTab("summary");
    runOnActiveTab(pendingRequest.selection);
  }

  $("run").addEventListener("click", () => runOnActiveTab());
  $("run-paste").addEventListener("click", () => {
    const body = $<HTMLTextAreaElement>("paste-body").value.trim();
    const title = $<HTMLInputElement>("paste-title").value.trim() || "（貼り付けた記事）";
    view.run({ title, url: "", body }, "貼り付け");
  });
  $("open-options").addEventListener("click", () => chrome.runtime.openOptionsPage());

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) view.reloadSettings();
    if (area === "session" && changes.pendingRequest?.newValue) handlePending();
  });

  handlePending();
})();

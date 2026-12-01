// 要約画面の共通部分：形式・分量の選択、実行、表示、履歴保存
// （記事本文をどう手に入れるかは、サイドパネル／Web版それぞれで実装する）

import { summarize, type SummarizeHandle } from "./claude";
import type { Article } from "./prompt";
import {
  activePreset,
  addHistory,
  LENGTH_LABELS,
  loadSettings,
  saveSettings,
  uid,
  type Settings,
} from "./settings";
import { $, copyWithFeedback, esc, formatCost, renderMarkdown } from "./ui";

export interface SummaryView {
  run(article: Article, sourceNote: string): Promise<void>;
  reloadSettings(): Promise<void>;
  showError(msg: string | null): void;
  settings(): Settings;
}

/** タイトルが分からない記事用に、要約の最初の文から履歴の題を作る */
function titleFromSummary(md: string): string {
  // スクショからの要約では1行目に「# 見出し」が付く
  const heading = md.match(/^#\s+(.+)$/m);
  if (heading) return heading[1].trim();
  const line = md
    .split("\n")
    .map((l) => l.replace(/^[#\-*>\s\d.]+/, "").replace(/\*\*/g, "").trim())
    .find((l) => l.length >= 10);
  const first = (line ?? "（タイトル不明）").split("。")[0];
  return first.length > 50 ? first.slice(0, 50) + "…" : first;
}

export async function createSummaryView(): Promise<SummaryView> {
  const presetSel = $<HTMLSelectElement>("preset");
  const lengthInput = $<HTMLInputElement>("length");
  const lengthLabel = $("length-label");
  const runButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#run, #run-paste"));
  const stopBtn = $<HTMLButtonElement>("stop");
  const infoEl = $("article-info");
  const errorEl = $("error");
  const outputEl = $("output");
  const outputActions = $("output-actions");
  const shareBtn = document.getElementById("share") as HTMLButtonElement | null;

  let settings = await loadSettings();
  let current: SummarizeHandle | null = null;
  let lastMarkdown = "";
  let lastTitle = "";

  const showError = (msg: string | null) => {
    errorEl.hidden = !msg;
    errorEl.textContent = msg ?? "";
    if (msg) errorEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const updateLengthLabel = () => {
    lengthLabel.textContent = LENGTH_LABELS[Number(lengthInput.value)].label;
  };

  const renderPresetOptions = () => {
    presetSel.innerHTML = "";
    for (const p of settings.presets) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      presetSel.append(opt);
    }
    const preset = activePreset(settings);
    presetSel.value = preset.id;
    lengthInput.value = String(preset.length);
    updateLengthLabel();
  };

  const setBusy = (busy: boolean) => {
    runButtons.forEach((b) => (b.disabled = busy));
    stopBtn.hidden = !busy;
    outputEl.classList.toggle("streaming", busy);
  };

  presetSel.addEventListener("change", async () => {
    settings.activePresetId = presetSel.value;
    lengthInput.value = String(activePreset(settings).length);
    updateLengthLabel();
    await saveSettings(settings);
  });
  lengthInput.addEventListener("input", updateLengthLabel);
  stopBtn.addEventListener("click", () => current?.abort());

  $<HTMLButtonElement>("copy").addEventListener("click", (e) =>
    copyWithFeedback(lastMarkdown, e.currentTarget as HTMLButtonElement),
  );
  $<HTMLButtonElement>("copy-text").addEventListener("click", (e) =>
    copyWithFeedback(outputEl.innerText, e.currentTarget as HTMLButtonElement),
  );
  if (shareBtn && "share" in navigator) {
    shareBtn.hidden = false;
    shareBtn.addEventListener("click", () =>
      navigator.share({ title: lastTitle, text: `${lastTitle}\n\n${outputEl.innerText}` }).catch(() => {}),
    );
  }

  renderPresetOptions();
  if (!settings.apiKey) showError("最初に設定画面（右上の⚙）でClaude APIキーを入力してください。");

  async function run(article: Article, sourceNote: string) {
    current?.abort();
    showError(null);
    outputEl.innerHTML = "";
    outputActions.hidden = true;
    lastMarkdown = "";
    lastTitle = article.title;

    const imageCount = article.images?.length ?? 0;
    if (!imageCount && article.body.length < 200) {
      showError(
        "本文が短すぎます（200字未満）。有料会員としてログインした状態で記事を開き、本文全体を選択してから送ってください。",
      );
      return;
    }

    const preset = activePreset(settings);
    const length = Number(lengthInput.value);
    infoEl.hidden = false;
    infoEl.innerHTML =
      `<div class="info-title">${esc(article.title || "（タイトル不明）")}</div>` +
      `<div>${esc(sourceNote)}・${imageCount ? `スクショ${imageCount}枚` : `${article.body.length.toLocaleString()}字`} → ${esc(preset.name)}／${LENGTH_LABELS[length].label}</div>`;

    setBusy(true);
    let frame = 0;
    try {
      current = summarize(settings, preset, length, article, (text) => {
        lastMarkdown = text;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => renderMarkdown(outputEl, text));
      });
      const result = await current.done;
      cancelAnimationFrame(frame);
      lastMarkdown = result.markdown;
      renderMarkdown(outputEl, result.markdown);
      outputActions.hidden = false;
      if (!article.title) {
        infoEl.querySelector(".info-title")!.textContent = titleFromSummary(result.markdown);
      }
      infoEl.insertAdjacentHTML(
        "beforeend",
        `<div>${esc(result.model)}・入力${result.inputTokens.toLocaleString()}／出力${result.outputTokens.toLocaleString()}トークン ${formatCost(result.costJpy)}</div>`,
      );

      if (settings.historyEnabled) {
        await addHistory({
          id: uid(),
          url: article.url,
          title: article.title || titleFromSummary(result.markdown),
          presetName: preset.name,
          length,
          markdown: result.markdown,
          createdAt: Date.now(),
        });
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
      if (lastMarkdown) outputActions.hidden = false;
    } finally {
      current = null;
      setBusy(false);
    }
  }

  return {
    run,
    showError,
    settings: () => settings,
    async reloadSettings() {
      settings = await loadSettings();
      renderPresetOptions();
      if (settings.apiKey && errorEl.textContent?.includes("APIキー")) showError(null);
    },
  };
}

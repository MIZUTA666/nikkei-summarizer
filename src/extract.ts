// 記事ページ内で実行される本文抽出関数。
// chrome.scripting.executeScript({ func }) でページに注入されるため、
// この関数の外の変数・import は参照できない（自己完結させること）。

export interface ExtractResult {
  title: string;
  url: string;
  publishedAt?: string;
  body: string;
  /** "selection" = ユーザーが選択した範囲, "article" = 自動抽出 */
  source: "selection" | "article";
}

export function extractArticle(): ExtractResult {
  const clean = (s: string) => s.replace(/[ \t ]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

  const meta = (sel: string) =>
    document.querySelector<HTMLMetaElement>(sel)?.content?.trim() || undefined;

  const title =
    document.querySelector("h1")?.textContent?.trim() ||
    meta('meta[property="og:title"]') ||
    document.title;

  const publishedAt =
    meta('meta[property="article:published_time"]') ||
    meta('meta[name="pubdate"]') ||
    document.querySelector("time[datetime]")?.getAttribute("datetime") ||
    undefined;

  const url = meta('meta[property="og:url"]') || location.href;

  // 1) ユーザーが範囲選択していればそれを優先
  const selected = clean(window.getSelection()?.toString() ?? "");
  if (selected.length >= 80) {
    return { title, url, publishedAt, body: selected, source: "selection" };
  }

  // 2) 本文らしいコンテナを探す：段落テキストが最も多い要素を選ぶ
  const EXCLUDE = "nav, header, footer, aside, figure, figcaption, form, [role='navigation'], [aria-hidden='true']";
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      "article, main, [class*='article'], [class*='Article'], [class*='body'], [class*='Body'], [itemprop='articleBody']",
    ),
  );
  if (candidates.length === 0) candidates.push(document.body);

  const textOf = (root: HTMLElement) => {
    const parts: string[] = [];
    root.querySelectorAll<HTMLElement>("p, h2, h3, li, blockquote").forEach((el) => {
      if (el.closest(EXCLUDE)) return;
      // 入れ子の li > p などで二重に拾わないよう、子に同種の要素があればスキップ
      if (el.querySelector("p, h2, h3, li, blockquote")) return;
      const t = clean(el.innerText || "");
      if (!t) return;
      if (/^(h2|h3)$/i.test(el.tagName)) parts.push(`\n■ ${t}`);
      else if (/^li$/i.test(el.tagName)) {
        // 関連記事リストなど短いリンク列は除外
        if (t.length >= 30) parts.push(`・${t}`);
      } else parts.push(t);
    });
    return clean(parts.join("\n"));
  };

  const scored = candidates.map((el) => ({ el, text: textOf(el) }));
  let best = scored.reduce((a, b) => (b.text.length > a.text.length ? b : a), scored[0]);
  // main 全体のように関連記事まで含む大きな要素が選ばれた場合、
  // 本文の大半(70%以上)を含むより内側の要素があればそちらに絞り込む
  for (const c of scored) {
    if (c.el !== best.el && best.el.contains(c.el) && c.text.length >= best.text.length * 0.7) {
      if (c.text.length < best.text.length) best = c;
    }
  }

  return { title, url, publishedAt, body: best.text, source: "article" };
}

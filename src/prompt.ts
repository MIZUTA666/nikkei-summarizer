// プリセットから Claude へのプロンプトを組み立てる

import { LENGTH_LABELS, type Preset } from "./settings";

export interface Article {
  title: string;
  url: string;
  publishedAt?: string;
  body: string;
}

const STYLE_TEXT: Record<Preset["style"], string> = {
  bullets: "各セクションは箇条書き（- ）を基本にする。",
  prose: "各セクションは短い段落の文章で書く。箇条書きは使わない。",
  mixed: "結論は文章で、事実の列挙や論点の整理は箇条書きで、読みやすい方を選ぶ。",
};

const KNOWLEDGE_TEXT: Record<Preset["knowledge"], string> = {
  "article-only":
    "記事に書かれている内容だけを使う。記事にない事実・数字・推測は一切加えない。記事から読み取れない項目は「記事では触れられていない」と書く。",
  marked:
    "要約・概要などの事実部分は記事の内容だけを使う。背景や今後の見通しで記事にない一般知識や推測を補う場合は、その文の末尾に「（補足）」と付けて記事の内容と区別する。数字や固有名詞を記事外から補うときは特に慎重にし、自信がなければ書かない。",
  free:
    "記事の内容を軸にしつつ、理解を助ける一般知識や見通しを自由に補ってよい。ただし記事の事実と矛盾させない。",
};

/** システムプロンプト。プリセットごとに固定なので記事本文は含めない */
export function buildSystemPrompt(preset: Preset, lengthOverride?: number): string {
  const length = clampLength(lengthOverride ?? preset.length);
  const sections = preset.sections.filter((s) => s.enabled);
  const sectionText = sections
    .map((s, i) => `${i + 1}. 「${s.title}」: ${s.instruction}`)
    .join("\n");

  const lines = [
    "あなたは日本経済新聞の記事を、読者が短時間で理解できるように整理する編集者です。",
    "ユーザーから記事の本文が渡されるので、以下の形式でまとめてください。",
    "",
    "## 出力するセクション（この順番で、見出しはそのまま使う）",
    sectionText,
    preset.glossary
      ? `${sections.length + 1}. 「用語解説」: 記事に出てくる重要な専門用語を3つ程度、1行ずつ解説する。`
      : "",
    "",
    "## 分量",
    `${LENGTH_LABELS[length].label}: ${LENGTH_LABELS[length].guide}。`,
    "",
    "## 読者と文体",
    `- 想定読者: ${preset.reader || "一般のビジネスパーソン"}`,
    `- 文体: ${preset.tone || "簡潔で客観的"}`,
    `- ${STYLE_TEXT[preset.style]}`,
    "",
    "## 正確さ",
    `- ${KNOWLEDGE_TEXT[preset.knowledge]}`,
    "- 数字・日付・固有名詞・発言は記事の表記どおりに正確に引き写す。",
    "- 記事の論調と、記者や識者の意見・予測は区別して書く（「〜と記事は指摘」など）。",
    "",
    "## 出力形式",
    "- Markdown。各セクションは「## 見出し」で始める。",
    "- 前置き（「以下に要約します」など）や締めの挨拶は書かない。いきなり最初の見出しから始める。",
  ];

  if (preset.extra.trim()) {
    lines.push("", "## 追加の指示", preset.extra.trim());
  }

  return lines.filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).join("\n");
}

export function buildUserMessage(article: Article): string {
  return [
    "<article>",
    `<title>${article.title}</title>`,
    article.publishedAt ? `<published>${article.publishedAt}</published>` : "",
    `<url>${article.url}</url>`,
    "<body>",
    article.body,
    "</body>",
    "</article>",
    "",
    "この記事を指定の形式でまとめてください。",
    "本文にメニュー・関連記事・広告・会員登録の案内など記事以外の文字が混ざっている場合は無視してください。",
  ]
    .filter(Boolean)
    .join("\n");
}

export function clampLength(n: number): number {
  return Math.min(5, Math.max(1, Math.round(n || 3)));
}

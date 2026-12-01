// プリセットから Claude へのプロンプトを組み立てる

import type Anthropic from "@anthropic-ai/sdk";
import { LENGTH_LABELS, type Preset } from "./settings";

export interface ArticleImage {
  mediaType: "image/jpeg" | "image/png";
  /** base64（data: の接頭辞なし） */
  data: string;
}

export interface Article {
  title: string;
  url: string;
  publishedAt?: string;
  body: string;
  /** 日経アプリのスクリーンショット（本文の代わりに画像から読み取る場合） */
  images?: ArticleImage[];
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

/** Claude に渡すユーザーメッセージ。スクショがあれば画像＋指示、なければ本文テキスト */
export function buildUserContent(article: Article): string | Anthropic.Beta.BetaContentBlockParam[] {
  if (!article.images?.length) return buildUserMessage(article);
  return [
    ...article.images.map(
      (img): Anthropic.Beta.BetaContentBlockParam => ({
        type: "image",
        source: { type: "base64", media_type: img.mediaType, data: img.data },
      }),
    ),
    {
      type: "text",
      text: [
        `上の${article.images.length}枚の画像は、日本経済新聞（日経電子版アプリ）の1本の記事を上から順に撮ったスクリーンショットです。`,
        "- 画像から記事の見出しと本文を読み取り、その内容を指定の形式でまとめてください。",
        "- 出力の1行目には「# 記事の見出し」を書き、その後に指定のセクションを続けてください。",
        "- ステータスバー、メニュー、ボタン、広告、関連記事、写真のキャプション以外の画面要素は無視してください。",
        "- スクリーンショット同士で重なっている部分は1回分として扱ってください。順番が前後している場合は文章のつながりから正しい順に読んでください。",
        "- 文字がつぶれて読めない箇所は推測で補わないでください。記事の途中が欠けているように見える場合は、最後に「※スクリーンショットに含まれていない部分がある可能性があります」と書いてください。",
      ].join("\n"),
    },
  ];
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

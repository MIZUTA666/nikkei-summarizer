// 設定・プリセットの型、既定値、保存先への読み書き
// Chrome拡張では chrome.storage.local、Web版（スマホ）では localStorage に保存する

export type Effort = "low" | "medium" | "high";
export type OutputStyle = "bullets" | "prose" | "mixed";
/** 記事に書かれていない一般知識を使ってよいか */
export type KnowledgePolicy = "article-only" | "marked" | "free";

export interface Section {
  id: string;
  /** 出力される見出し（例: 背景） */
  title: string;
  /** そのセクションで何を書くか */
  instruction: string;
  enabled: boolean;
}

export interface Preset {
  id: string;
  name: string;
  sections: Section[];
  /** 要約の尺度 1(ごく短い)〜5(詳細) */
  length: number;
  style: OutputStyle;
  /** 想定読者 */
  reader: string;
  /** 文体・トーン */
  tone: string;
  knowledge: KnowledgePolicy;
  /** 末尾に重要な用語の解説を付けるか */
  glossary: boolean;
  /** 自由記述の追加指示 */
  extra: string;
}

export interface Settings {
  apiKey: string;
  model: string;
  effort: Effort;
  activePresetId: string;
  presets: Preset[];
  historyEnabled: boolean;
}

export interface HistoryItem {
  id: string;
  url: string;
  title: string;
  presetName: string;
  length: number;
  markdown: string;
  createdAt: number;
}

export const MODELS = [
  { id: "claude-haiku-5-5", label: "Haiku 5.5（速い・安い／約0.2円/本）" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5（バランス／約4円/本）" },
  { id: "claude-opus-5-5", label: "Opus 5.5（高品質／約8円/本）" },
];

/** 概算費用の表示用（USD / 100万トークン）。Haiku 5.5 は入力10万トークン以下の料金 */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};
export const JPY_PER_USD = 150;

export const LENGTH_LABELS: Record<number, { label: string; guide: string }> = {
  1: { label: "ごく短く", guide: "全体で200字程度。各セクションは1〜2文" },
  2: { label: "短め", guide: "全体で400字程度。各セクションは2〜3文" },
  3: { label: "標準", guide: "全体で800字程度" },
  4: { label: "詳しめ", guide: "全体で1500字程度。具体的な数字や固有名詞を多めに残す" },
  5: { label: "詳細", guide: "全体で2500字程度。論点を漏らさず、数字・発言・固有名詞も丁寧に拾う" },
};

export const uid = () => Math.random().toString(36).slice(2, 10);

const sec = (title: string, instruction: string): Section => ({
  id: uid(),
  title,
  instruction,
  enabled: true,
});

export function defaultPresets(): Preset[] {
  return [
    {
      id: "standard",
      name: "標準（要約・概要・背景・今後）",
      sections: [
        sec("要約", "記事の結論を2〜3文で。最初の1文だけ読めば要点が分かるように書く。"),
        sec("概要", "何が・誰が・いつ・どこで・どうしたのか、事実関係を整理する。重要な数字は残す。"),
        sec("背景", "なぜ今このニュースが起きたのか。経緯、構造的な要因、関係者の思惑。"),
        sec("今後", "今後の見通し、注目すべき日程・指標・論点、想定される影響。"),
      ],
      length: 3,
      style: "mixed",
      reader: "忙しいビジネスパーソン",
      tone: "簡潔で客観的な常体（だ・である調）",
      knowledge: "marked",
      glossary: false,
      extra: "",
    },
    {
      id: "three-lines",
      name: "3行サマリー",
      sections: [sec("3行サマリー", "記事の要点を3つの箇条書きで。1行40字以内。")],
      length: 1,
      style: "bullets",
      reader: "通勤中にさっと読みたい人",
      tone: "簡潔な体言止め中心",
      knowledge: "article-only",
      glossary: false,
      extra: "",
    },
    {
      id: "investor",
      name: "投資家視点",
      sections: [
        sec("要約", "記事の結論を2〜3文で。"),
        sec("市場・業界へのインパクト", "株価・金利・為替・業界構造への影響を、記事の内容に基づいて整理する。"),
        sec("関連する企業・セクター", "記事中に登場する企業・業種と、それぞれへの影響（プラス/マイナス）。記事にない銘柄を推測で挙げない。"),
        sec("リスク要因", "シナリオが崩れる要因、不確実性。"),
        sec("今後のチェックポイント", "決算・政策決定・統計発表など、追いかけるべきイベントと指標。"),
      ],
      length: 3,
      style: "bullets",
      reader: "個人投資家",
      tone: "簡潔で客観的。投資助言はしない",
      knowledge: "marked",
      glossary: false,
      extra: "売買の推奨はしないこと。",
    },
    {
      id: "easy",
      name: "やさしく解説",
      sections: [
        sec("ひとことで言うと", "中学生にも分かる言葉で1文。"),
        sec("何が起きた？", "出来事をかみくだいて説明する。"),
        sec("なぜ大事？", "私たちの生活や仕事にどう関係するか。"),
        sec("これからどうなる？", "今後の見通しを分かりやすく。"),
      ],
      length: 3,
      style: "prose",
      reader: "経済ニュースに詳しくない人",
      tone: "やさしい敬体（です・ます調）",
      knowledge: "marked",
      glossary: true,
      extra: "専門用語はできるだけ言い換え、使う場合は短く補足する。",
    },
  ];
}

/** Chrome拡張として動いているか（false なら Web版） */
export const IS_EXTENSION = typeof chrome !== "undefined" && !!chrome.storage?.local;

// ---------- 保存先の切り替え ----------

const PREFIX = "nikkei-summarizer:";

async function kvGet<T>(key: string): Promise<T | undefined> {
  if (IS_EXTENSION) return (await chrome.storage.local.get(key))[key] as T | undefined;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

async function kvSet(key: string, value: unknown): Promise<void> {
  if (IS_EXTENSION) {
    await chrome.storage.local.set({ [key]: value });
    return;
  }
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export function defaultSettings(): Settings {
  return {
    apiKey: "",
    // Web版（スマホ）は費用を抑えるため Haiku を既定にする
    model: IS_EXTENSION ? "claude-opus-5-5" : "claude-haiku-5-5",
    effort: "low",
    activePresetId: "standard",
    presets: defaultPresets(),
    historyEnabled: true,
  };
}

export async function loadSettings(): Promise<Settings> {
  const settings = await kvGet<Partial<Settings>>("settings");
  return { ...defaultSettings(), ...settings };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await kvSet("settings", settings);
}

export function activePreset(settings: Settings): Preset {
  return settings.presets.find((p) => p.id === settings.activePresetId) ?? settings.presets[0];
}

const HISTORY_LIMIT = 50;

export async function loadHistory(): Promise<HistoryItem[]> {
  return (await kvGet<HistoryItem[]>("history")) ?? [];
}

export async function addHistory(item: HistoryItem): Promise<void> {
  const history = await loadHistory();
  // 同じ記事（URLが同じ）・同じプリセットの古い要約は置き換える。
  // スクショや貼り付けの要約はURLがなく同じ記事か判定できないので、置き換えずに残す
  const rest = item.url
    ? history.filter((h) => !(h.url === item.url && h.presetName === item.presetName))
    : history;
  await kvSet("history", [item, ...rest].slice(0, HISTORY_LIMIT));
}

export async function deleteHistory(id: string): Promise<void> {
  const history = await loadHistory();
  await kvSet("history", history.filter((h) => h.id !== id));
}

/** 削除を取り消したときに、元の位置（日時順）に戻す */
export async function restoreHistory(item: HistoryItem): Promise<void> {
  const history = (await loadHistory()).filter((h) => h.id !== item.id);
  history.push(item);
  history.sort((a, b) => b.createdAt - a.createdAt);
  await kvSet("history", history.slice(0, HISTORY_LIMIT));
}

export async function clearHistory(): Promise<void> {
  await kvSet("history", []);
}

// Claude API 呼び出し（ストリーミング）

import Anthropic from "@anthropic-ai/sdk";
import { buildSystemPrompt, buildUserContent, type Article } from "./prompt";
import { JPY_PER_USD, PRICES, type Preset, type Settings } from "./settings";

export interface SummarizeResult {
  markdown: string;
  /** 実際に応答したモデル（フォールバック時は要求したモデルと異なる） */
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** 概算費用（円）。料金表にないモデルは undefined */
  costJpy?: number;
}

export interface SummarizeHandle {
  done: Promise<SummarizeResult>;
  abort: () => void;
}

export class SummarizeError extends Error {}

export function summarize(
  settings: Settings,
  preset: Preset,
  lengthOverride: number,
  article: Article,
  onText: (fullText: string) => void,
): SummarizeHandle {
  if (!settings.apiKey) {
    throw new SummarizeError("Claude APIキーが未設定です。設定画面で入力してください。");
  }

  // 拡張機能のページから直接APIを呼ぶため dangerouslyAllowBrowser を有効にする。
  // キーはこの端末（拡張機能ストレージ／ブラウザの localStorage）にだけ保存される。
  const client = new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true });

  const stream = client.beta.messages.stream({
    model: settings.model,
    max_tokens: 64000,
    output_config: { effort: settings.effort },
    // 安全性フィルタによる誤った拒否が起きたとき、サーバー側で別モデルに自動でフォールバックする
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: buildSystemPrompt(preset, lengthOverride),
    messages: [{ role: "user", content: buildUserContent(article) }],
  });

  let text = "";
  stream.on("text", (delta) => {
    text += delta;
    onText(text);
  });

  const done = (async () => {
    try {
      const message = await stream.finalMessage();
      if (message.stop_reason === "refusal") {
        throw new SummarizeError(
          `モデルがこの記事の要約を辞退しました（${message.stop_details?.category ?? "理由不明"}）。`,
        );
      }
      if (message.stop_reason === "max_tokens") {
        text += "\n\n_（出力が上限に達したため途中で終了しました）_";
        onText(text);
      }
      const { input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens } =
        message.usage;
      const inputTokens = input_tokens + (cache_creation_input_tokens ?? 0) + (cache_read_input_tokens ?? 0);
      const price = PRICES[message.model] ?? PRICES[settings.model];
      return {
        markdown: text,
        model: message.model,
        inputTokens,
        outputTokens: output_tokens,
        costJpy: price
          ? ((inputTokens * price.input + output_tokens * price.output) / 1_000_000) * JPY_PER_USD
          : undefined,
      };
    } catch (err) {
      throw toFriendlyError(err);
    }
  })();

  return { done, abort: () => stream.abort() };
}

function toFriendlyError(err: unknown): Error {
  if (err instanceof SummarizeError) return err;
  if (err instanceof Anthropic.APIUserAbortError) return new SummarizeError("停止しました。");
  if (err instanceof Anthropic.AuthenticationError)
    return new SummarizeError("APIキーが無効です。設定画面でキーを確認してください。");
  if (err instanceof Anthropic.PermissionDeniedError)
    return new SummarizeError("このAPIキーでは選択中のモデルを利用できません。設定でモデルを変更してください。");
  if (err instanceof Anthropic.NotFoundError)
    return new SummarizeError("モデルが見つかりません。設定のモデル名を確認してください。");
  if (err instanceof Anthropic.RateLimitError)
    return new SummarizeError("APIの利用上限に達しました。しばらく待ってから再実行してください。");
  if (err instanceof Anthropic.BadRequestError)
    return new SummarizeError(`リクエストエラー: ${err.message}`);
  if (err instanceof Anthropic.APIConnectionError)
    return new SummarizeError("Claude APIに接続できませんでした。ネットワークを確認してください。");
  if (err instanceof Anthropic.APIError)
    return new SummarizeError(`APIエラー (${err.status}): ${err.message}`);
  return err instanceof Error ? err : new Error(String(err));
}

import { AiAdapterError, type AiChatMessage, type AiProviderAdapter, type AiRequestConfig, type AiStreamChunk } from '../types';
import { formatHttpError, parseSseStream } from '../errors';

export async function* streamOpenAiCompatible(
  url: string,
  model: string,
  apiKey: string | undefined,
  messages: AiChatMessage[],
  signal: AbortSignal,
): AsyncIterable<AiStreamChunk> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey?.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages,
      stream: true,
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(formatHttpError(res.status, body));
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const data = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string; reasoning?: string; reasoning_content?: string };
      }>;
    };
    const msg = data.choices?.[0]?.message;
    const reasoning = msg?.reasoning ?? msg?.reasoning_content ?? '';
    const text = msg?.content ?? '';
    if (reasoning || text) {
      yield { deltaText: text, ...(reasoning ? { deltaReasoning: reasoning } : {}) };
    }
    yield { deltaText: '', done: true };
    return;
  }

  for await (const raw of parseSseStream(res, signal)) {
    try {
      const parsed = JSON.parse(raw) as {
        choices?: Array<{
          delta?: { content?: string; reasoning?: string; reasoning_content?: string };
          message?: { content?: string; reasoning?: string; reasoning_content?: string };
          finish_reason?: string | null;
        }>;
      };
      const choice = parsed.choices?.[0];
      const deltaText = choice?.delta?.content ?? choice?.message?.content ?? '';
      const deltaReasoning =
        choice?.delta?.reasoning ??
        choice?.delta?.reasoning_content ??
        choice?.message?.reasoning ??
        choice?.message?.reasoning_content ??
        '';
      if (deltaText || deltaReasoning) {
        yield {
          deltaText,
          ...(deltaReasoning ? { deltaReasoning } : {}),
        };
      }
    } catch {
      // ignore non-JSON SSE keepalives
    }
  }
  yield { deltaText: '', done: true };
}

export const openaiAdapter: AiProviderAdapter = {
  id: 'openai',
  label: 'OpenAI',
  defaultBaseUrl: 'https://api.openai.com/v1',
  defaultModel: 'gpt-4o-mini',
  requiresApiKey: true,
  sendsDataExternally: true,

  async *streamChat(
    config: AiRequestConfig,
    messages: AiChatMessage[],
    signal: AbortSignal,
  ): AsyncIterable<AiStreamChunk> {
    if (!config.apiKey?.trim()) {
      throw new AiAdapterError({
        code: 'missing_api_key',
        message: 'OpenAI API key is required.',
        hint: 'Add your OpenAI API key in AI Settings.',
      });
    }
    const base = (config.baseUrl || this.defaultBaseUrl || '').replace(/\/+$/, '');
    yield* streamOpenAiCompatible(
      `${base}/chat/completions`,
      config.model || this.defaultModel,
      config.apiKey,
      messages,
      signal,
    );
  },
};

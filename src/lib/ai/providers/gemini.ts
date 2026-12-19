import { AiAdapterError, type AiChatMessage, type AiProviderAdapter, type AiRequestConfig, type AiStreamChunk } from '../types';
import { formatHttpError, parseSseStream } from '../errors';

export const geminiAdapter: AiProviderAdapter = {
  id: 'gemini',
  label: 'Google Gemini',
  defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  defaultModel: 'gemini-2.5-flash',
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
        message: 'Gemini API key is required.',
        hint: 'Add your Gemini API key in AI Settings.',
      });
    }

    const base = (config.baseUrl || this.defaultBaseUrl || '').replace(/\/+$/, '');
    const model = config.model || this.defaultModel;
    const url = `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config.apiKey.trim())}`;

    const systemParts = messages
      .filter((m) => m.role === 'system')
      .map((m) => ({ text: m.content }));
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(systemParts.length > 0 ? { systemInstruction: { parts: systemParts } } : {}),
        contents,
      }),
      signal,
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(formatHttpError(res.status, body));
    }

    for await (const raw of parseSseStream(res, signal)) {
      try {
        const parsed = JSON.parse(raw) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = parsed.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
        if (text) yield { deltaText: text };
      } catch {
        // ignore partial non-JSON lines
      }
    }
    yield { deltaText: '', done: true };
  },
};

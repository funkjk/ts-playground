import { AiAdapterError, type AiChatMessage, type AiProviderAdapter, type AiRequestConfig, type AiStreamChunk } from '../types';
import { formatHttpError, parseSseStream } from '../errors';

export const anthropicAdapter: AiProviderAdapter = {
  id: 'anthropic',
  label: 'Anthropic Claude',
  defaultBaseUrl: 'https://api.anthropic.com/v1',
  defaultModel: 'claude-sonnet-4-20250514',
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
        message: 'Anthropic API key is required.',
        hint: 'Add your Anthropic API key in AI Settings.',
      });
    }

    const base = (config.baseUrl || this.defaultBaseUrl || '').replace(/\/+$/, '');
    const systemText = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const chatMessages = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    const res = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: config.model || this.defaultModel,
        max_tokens: 4096,
        stream: true,
        ...(systemText ? { system: systemText } : {}),
        messages: chatMessages,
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
          type?: string;
          delta?: { type?: string; text?: string };
        };
        if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
          yield { deltaText: parsed.delta.text };
        }
      } catch {
        // ignore non-JSON events
      }
    }
    yield { deltaText: '', done: true };
  },
};

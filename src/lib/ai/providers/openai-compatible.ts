import { AiAdapterError, type AiChatMessage, type AiProviderAdapter, type AiRequestConfig, type AiStreamChunk } from '../types';
import { validateHttpUrl } from '$lib/types/domain';
import { streamOpenAiCompatible } from './openai';

export const openaiCompatibleAdapter: AiProviderAdapter = {
  id: 'openai-compatible',
  label: 'OpenAI-Compatible (Ollama / OpenRouter / LM Studio)',
  defaultBaseUrl: 'http://localhost:11434/v1',
  defaultModel: 'qwen2.5-coder:7b',
  requiresApiKey: false,
  sendsDataExternally: true,

  async *streamChat(
    config: AiRequestConfig,
    messages: AiChatMessage[],
    signal: AbortSignal,
  ): AsyncIterable<AiStreamChunk> {
    const base = (config.baseUrl || this.defaultBaseUrl || '').replace(/\/+$/, '');
    if (!validateHttpUrl(base)) {
      throw new AiAdapterError({
        code: 'cors_or_network',
        message: `Invalid Base URL: "${base}".`,
        hint: 'Provide a valid http:// or https:// endpoint (e.g., http://localhost:11434/v1).',
      });
    }
    yield* streamOpenAiCompatible(
      `${base}/chat/completions`,
      config.model || this.defaultModel,
      config.apiKey,
      messages,
      signal,
    );
  },
};

import type { AiErrorInfo, AiProviderId } from '$lib/types/domain';
import { AiAdapterError } from './types';

/**
 * Extracts a clean human-readable message from provider HTTP error responses
 * (Gemini/OpenAI/Anthropic JSON error payloads or plain text).
 */
export function formatHttpError(status: number, body: string): string {
  const trimmed = body.trim();
  if (trimmed) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const root = Array.isArray(parsed) ? parsed[0] : parsed;
      if (root && typeof root === 'object') {
        const errObj = (root as { error?: unknown; message?: unknown }).error ?? root;
        if (errObj && typeof errObj === 'object' && typeof (errObj as { message?: unknown }).message === 'string') {
          const extracted = (errObj as { message: string }).message.trim();
          if (extracted) return `HTTP ${status}: ${extracted}`;
        }
        if (typeof (root as { message?: unknown }).message === 'string') {
          const extracted = (root as { message: string }).message.trim();
          if (extracted) return `HTTP ${status}: ${extracted}`;
        }
      }
    } catch {
      // Fallback to cleaned plain-text snippet below
    }
    const singleLine = trimmed.replace(/\s+/g, ' ');
    return `HTTP ${status}: ${singleLine.slice(0, 320)}${singleLine.length > 320 ? '…' : ''}`;
  }
  return `HTTP ${status}`;
}

export function classifyAiError(err: unknown, providerId: AiProviderId, baseUrl?: string): AiErrorInfo {
  if (err instanceof AiAdapterError) return err.info;

  if (err instanceof DOMException && err.name === 'AbortError') {
    return { code: 'aborted', message: 'Request cancelled by user.' };
  }

  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    lower.includes('http 402') ||
    lower.includes('prepayment credits') ||
    lower.includes('insufficient_quota') ||
    lower.includes('credit balance is too low')
  ) {
    const providerHint =
      providerId === 'gemini'
        ? 'Add prepaid credits in Google AI Studio (https://aistudio.google.com/projects), use an API key from a Free-tier project, or switch to Ollama / Browser Local.'
        : 'Check your provider billing/credit balance, or switch to a local model (Ollama / Browser Local).';
    return {
      code: 'billing_or_credits',
      message: msg,
      hint: providerHint,
    };
  }

  if (lower.includes('401') || lower.includes('403') || lower.includes('unauthorized') || lower.includes('invalid api key')) {
    return {
      code: 'unauthorized',
      message: `Authentication failed (${msg}).`,
      hint: 'Verify your API key in AI Settings.',
    };
  }

  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('quota')) {
    return {
      code: 'rate_limited',
      message: `Rate limit or quota exceeded (${msg}).`,
      hint: 'Wait briefly, switch models, or try a local model (Ollama / Browser Local).',
    };
  }

  if (providerId === 'browser-local' && (lower.includes('oom') || lower.includes('memory') || lower.includes('webgpu'))) {
    return {
      code: 'browser_model_unsupported_or_oom',
      message: `In-browser LLM failed to run: ${msg}`,
      hint: 'Try a smaller model, clear cached models, or switch to Ollama / a cloud BYOK provider.',
    };
  }

  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('cors')) {
    const isLocalhost = baseUrl?.includes('localhost') || baseUrl?.includes('127.0.0.1');
    return {
      code: 'cors_or_network',
      message: `Network or CORS error contacting ${baseUrl ?? providerId}.`,
      hint: isLocalhost
        ? 'For local Ollama, start it with OLLAMA_ORIGINS="*" (or this site origin) and verify the server is running.'
        : 'Check network connectivity, endpoint URL, and provider CORS support.',
    };
  }

  return {
    code: 'unknown',
    message: msg || 'Unexpected AI provider error.',
  };
}

export async function* parseSseStream(
  response: Response,
  signal: AbortSignal,
): AsyncIterable<string> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      if (signal.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        yield data;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyAiError, formatHttpError, parseSseStream } from '$lib/ai/errors';
import {
  buildResponseLanguageInstruction,
  detectBrowserLanguageName,
  resolveResponseLanguage,
} from '$lib/ai/language';
import { extractCodePatches } from '$lib/ai/patch-extractor';
import { streamOpenAiCompatible } from '$lib/ai/providers/openai';
import { DEFAULT_PREFS } from '$lib/storage/prefs';

describe('AI adapters error classification & SSE parsing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('streams reasoning and content deltas for Ollama / Qwen3 models', async () => {
    const encoder = new TextEncoder();
    const sse = [
      'data: {"choices":[{"delta":{"reasoning":"Let me check..."}}]}',
      'data: {"choices":[{"delta":{"content":"No bugs found."}}]}',
      'data: [DONE]',
    ].join('\n\n') + '\n';
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(encoder.encode(sse));
        c.close();
      },
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
    );

    const chunks = [];
    for await (const ch of streamOpenAiCompatible(
      'http://localhost:11434/v1/chat/completions',
      'qwen3:8b',
      '',
      [{ role: 'user', content: 'hi' }],
      new AbortController().signal,
    )) {
      chunks.push(ch);
    }

    expect(chunks.some((c) => c.deltaReasoning === 'Let me check...')).toBe(true);
    expect(chunks.some((c) => c.deltaText === 'No bugs found.')).toBe(true);
    expect(chunks[chunks.length - 1]?.done).toBe(true);
  });

  it('classifies localhost CORS failure with Ollama OLLAMA_ORIGINS hint', () => {
    const info = classifyAiError(
      new TypeError('Failed to fetch'),
      'openai-compatible',
      'http://localhost:11434/v1',
    );
    expect(info.code).toBe('cors_or_network');
    expect(info.hint).toContain('OLLAMA_ORIGINS');
  });

  it('extracts JSON error messages cleanly and classifies HTTP 402 billing depletion', () => {
    const rawBody = JSON.stringify({
      error: {
        code: 402,
        message: 'Your prepayment credits are depleted. Please go to AI Studio.',
      },
    });
    const formatted = formatHttpError(402, rawBody);
    expect(formatted).toBe('HTTP 402: Your prepayment credits are depleted. Please go to AI Studio.');

    const info = classifyAiError(new Error(formatted), 'gemini');
    expect(info.code).toBe('billing_or_credits');
    expect(info.hint).toContain('aistudio.google.com/projects');
  });

  it('classifies 401 unauthorized and 429 rate-limited responses', () => {
    expect(classifyAiError(new Error('HTTP 401 Unauthorized'), 'openai').code).toBe('unauthorized');
    expect(classifyAiError(new Error('HTTP 429 rate limit exceeded'), 'gemini').code).toBe(
      'rate_limited',
    );
  });

  it('parses SSE data lines cleanly and stops on [DONE]', async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode('data: {"text":"Hello"}\n\ndata: {"text":" world"}\n\ndata: [DONE]\n'),
        );
        controller.close();
      },
    });
    const res = new Response(stream);
    const chunks: string[] = [];
    for await (const line of parseSseStream(res, new AbortController().signal)) {
      chunks.push(line);
    }
    expect(chunks).toEqual(['{"text":"Hello"}', '{"text":" world"}']);
  });

  it('extracts multiple code blocks with optional filename hints', () => {
    const md = [
      'Here are two updates:',
      '```ts file=src/utils.ts',
      'export const x = 1;',
      '```',
      '```tsx',
      'export default function App() { return <div />; }',
      '```',
    ].join('\n');

    const patches = extractCodePatches(md, 'main.ts');
    expect(patches).toHaveLength(2);
    expect(patches[0]?.filePath).toBe('src/utils.ts');
    expect(patches[1]?.filePath).toBe('main.ts');
  });

  it('defaults AI Auto-Apply preference to opt-in OFF and response language to auto', () => {
    expect(DEFAULT_PREFS.ai.autoApply).toBe(false);
    expect(DEFAULT_PREFS.ai.responseLanguage).toBe('auto');
  });

  it('resolves response language from browser locale when set to auto or explicit override', () => {
    expect(detectBrowserLanguageName('ja-JP')).toBe('Japanese');
    expect(detectBrowserLanguageName('en-US')).toBe('English');
    expect(detectBrowserLanguageName('zh-TW')).toBe('Traditional Chinese');
    expect(detectBrowserLanguageName('zh-CN')).toBe('Simplified Chinese');
    expect(resolveResponseLanguage('auto', 'ja-JP')).toBe('Japanese');
    expect(resolveResponseLanguage('English', 'ja-JP')).toBe('English');
    expect(buildResponseLanguageInstruction('auto', 'ja-JP')).toContain('Always respond in Japanese');
  });
});

import { createId } from '$lib/types/domain';
import {
  AiAdapterError,
  type AiChatMessage,
  type AiProviderAdapter,
  type AiRequestConfig,
  type AiStreamChunk,
  type BrowserModelDescriptor,
} from '../types';

export const CURATED_BROWSER_MODELS: BrowserModelDescriptor[] = [
  {
    id: 'onnx-community/Qwen2.5-Coder-0.5B-Instruct',
    label: 'Qwen2.5-Coder 0.5B Instruct (Q4)',
    approxSizeMb: 380,
    backendNote: 'WebGPU preferred, single-thread Wasm fallback (no COOP/COEP)',
  },
  {
    id: 'HuggingFaceTB/SmolLM2-360M-Instruct',
    label: 'SmolLM2 360M Instruct (Q4)',
    approxSizeMb: 250,
    backendNote: 'Ultra-lightweight model for quick offline Q&A',
  },
];

type WorkerMessage =
  | { type: 'progress'; modelId: string; progress: number; status: string }
  | { type: 'loaded'; modelId: string; device: 'webgpu' | 'wasm' }
  | { type: 'token'; requestId: string; deltaText: string }
  | { type: 'done'; requestId: string }
  | { type: 'error'; requestId?: string; message: string };

class BrowserLocalLlmController {
  private worker: Worker | null = null;
  private readyModelId: string | null = null;

  listCuratedModels(): BrowserModelDescriptor[] {
    return CURATED_BROWSER_MODELS;
  }

  isModelReady(modelId: string): boolean {
    return this.readyModelId === modelId && this.worker !== null;
  }

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./browser-local.worker.ts', import.meta.url), {
        type: 'module',
      });
    }
    return this.worker;
  }

  loadModel(
    modelId: string,
    onProgress: (pct: number, statusText: string) => void,
    signal: AbortSignal,
  ): Promise<{ device: 'webgpu' | 'wasm' }> {
    const worker = this.ensureWorker();
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', onMsg);
        signal.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        cleanup();
        this.terminateWorker();
        reject(new DOMException('Download cancelled', 'AbortError'));
      };

      const onMsg = (event: MessageEvent<WorkerMessage>) => {
        const msg = event.data;
        if (msg.type === 'progress' && msg.modelId === modelId) {
          onProgress(msg.progress, msg.status);
        } else if (msg.type === 'loaded' && msg.modelId === modelId) {
          cleanup();
          this.readyModelId = modelId;
          resolve({ device: msg.device });
        } else if (msg.type === 'error' && !msg.requestId) {
          cleanup();
          reject(
            new AiAdapterError({
              code: 'browser_model_unsupported_or_oom',
              message: msg.message,
              hint: 'Try a smaller model or switch to local Ollama / a cloud BYOK provider.',
            }),
          );
        }
      };

      if (signal.aborted) {
        onAbort();
        return;
      }

      worker.addEventListener('message', onMsg);
      signal.addEventListener('abort', onAbort, { once: true });
      worker.postMessage({ type: 'load', modelId });
    });
  }

  async *generate(
    modelId: string,
    messages: AiChatMessage[],
    signal: AbortSignal,
  ): AsyncIterable<AiStreamChunk> {
    if (!this.worker || this.readyModelId !== modelId) {
      throw new AiAdapterError({
        code: 'browser_model_unsupported_or_oom',
        message: 'Browser-local model is not downloaded or initialized yet.',
        hint: 'Open AI Settings, choose a model, and click Download Model first.',
      });
    }

    const worker = this.worker;
    const requestId = createId('blm');
    const queue: AiStreamChunk[] = [];
    let finished = false;
    let failure: Error | null = null;
    let notify: (() => void) | null = null;

    const wake = () => {
      if (notify) {
        const fn = notify;
        notify = null;
        fn();
      }
    };

    const onMsg = (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data;
      if (msg.type === 'token' && msg.requestId === requestId) {
        queue.push({ deltaText: msg.deltaText });
        wake();
      } else if (msg.type === 'done' && msg.requestId === requestId) {
        finished = true;
        wake();
      } else if (msg.type === 'error' && msg.requestId === requestId) {
        failure = new AiAdapterError({
          code: 'browser_model_unsupported_or_oom',
          message: msg.message,
        });
        finished = true;
        wake();
      }
    };

    const onAbort = () => {
      worker.postMessage({ type: 'abort', requestId });
      finished = true;
      wake();
    };

    worker.addEventListener('message', onMsg);
    signal.addEventListener('abort', onAbort, { once: true });
    worker.postMessage({ type: 'generate', requestId, modelId, messages });

    try {
      while (!finished || queue.length > 0) {
        if (queue.length > 0) {
          yield queue.shift()!;
        } else if (!finished) {
          await new Promise<void>((r) => {
            notify = r;
          });
        }
      }
      if (failure) throw failure;
      yield { deltaText: '', done: true };
    } finally {
      worker.removeEventListener('message', onMsg);
      signal.removeEventListener('abort', onAbort);
    }
  }

  async getCacheSummary(): Promise<{ cachedModels: string[]; approxBytes: number }> {
    if (typeof caches === 'undefined') {
      return { cachedModels: [], approxBytes: 0 };
    }
    try {
      const names = await caches.keys();
      const transformersCaches = names.filter((n) => n.toLowerCase().includes('transformers'));
      let approxBytes = 0;
      const foundUrls: string[] = [];

      for (const name of transformersCaches) {
        const cache = await caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          foundUrls.push(req.url);
          const res = await cache.match(req);
          const lenHeader = res?.headers.get('content-length');
          if (lenHeader) {
            approxBytes += Number(lenHeader) || 0;
          }
        }
      }

      const cachedModels = CURATED_BROWSER_MODELS.filter((m) =>
        foundUrls.some((url) => url.includes(m.id)),
      ).map((m) => m.id);

      return { cachedModels, approxBytes };
    } catch {
      return { cachedModels: [], approxBytes: 0 };
    }
  }

  async clearModelCache(): Promise<void> {
    this.terminateWorker();
    if (typeof caches === 'undefined') return;
    const names = await caches.keys();
    for (const name of names) {
      if (name.toLowerCase().includes('transformers')) {
        await caches.delete(name);
      }
    }
  }

  private terminateWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    this.readyModelId = null;
  }
}

export const browserLocalLlm = new BrowserLocalLlmController();

export const browserLocalAdapter: AiProviderAdapter = {
  id: 'browser-local',
  label: 'Browser Local LLM (Wasm / WebGPU — No External Send)',
  defaultModel: CURATED_BROWSER_MODELS[0]!.id,
  requiresApiKey: false,
  sendsDataExternally: false,

  streamChat(
    config: AiRequestConfig,
    messages: AiChatMessage[],
    signal: AbortSignal,
  ): AsyncIterable<AiStreamChunk> {
    return browserLocalLlm.generate(config.model || this.defaultModel, messages, signal);
  },
};

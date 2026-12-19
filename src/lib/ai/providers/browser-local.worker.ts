import { env, pipeline, TextStreamer, type TextGenerationPipeline } from '@huggingface/transformers';
import type { AiChatMessage } from '../types';

// CRITICAL: Force single-threaded ONNX Wasm fallback so SharedArrayBuffer / COOP / COEP are never required on GitHub Pages
env.allowLocalModels = false;
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
}

type WorkerInbound =
  | { type: 'load'; modelId: string }
  | { type: 'generate'; requestId: string; modelId: string; messages: AiChatMessage[] }
  | { type: 'abort'; requestId: string };

type WorkerOutbound =
  | { type: 'progress'; modelId: string; progress: number; status: string }
  | { type: 'loaded'; modelId: string; device: 'webgpu' | 'wasm' }
  | { type: 'token'; requestId: string; deltaText: string }
  | { type: 'done'; requestId: string }
  | { type: 'error'; requestId?: string; message: string };

let generator: TextGenerationPipeline | null = null;
let loadedModelId: string | null = null;
let abortedRequests = new Set<string>();

async function detectPreferredDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = self.navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };
    if (nav?.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // fallback to single-threaded wasm
  }
  return 'wasm';
}

async function loadModel(modelId: string): Promise<'webgpu' | 'wasm'> {
  if (generator && loadedModelId === modelId) {
    return await detectPreferredDevice();
  }
  const device = await detectPreferredDevice();
  const pipe = await pipeline('text-generation', modelId, {
    device,
    dtype: 'q4',
    progress_callback: (info: { progress?: number; status?: string; file?: string }) => {
      const pct = typeof info.progress === 'number' ? Math.round(info.progress) : 0;
      const msg: WorkerOutbound = {
        type: 'progress',
        modelId,
        progress: Math.max(0, Math.min(100, pct)),
        status: info.file ? `${info.status ?? 'downloading'} ${info.file}` : (info.status ?? 'loading'),
      };
      self.postMessage(msg);
    },
  });
  generator = pipe as TextGenerationPipeline;
  loadedModelId = modelId;
  return device;
}

self.addEventListener('message', async (event: MessageEvent<WorkerInbound>) => {
  const data = event.data;

  if (data.type === 'abort') {
    abortedRequests.add(data.requestId);
    return;
  }

  if (data.type === 'load') {
    try {
      const device = await loadModel(data.modelId);
      const msg: WorkerOutbound = { type: 'loaded', modelId: data.modelId, device };
      self.postMessage(msg);
    } catch (err) {
      const msg: WorkerOutbound = {
        type: 'error',
        message: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(msg);
    }
    return;
  }

  if (data.type === 'generate') {
    abortedRequests.delete(data.requestId);
    try {
      if (!generator || loadedModelId !== data.modelId) {
        throw new Error('Model is not downloaded yet. Download the model in AI Settings first.');
      }

      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (text: string) => {
          if (abortedRequests.has(data.requestId)) return;
          const msg: WorkerOutbound = { type: 'token', requestId: data.requestId, deltaText: text };
          self.postMessage(msg);
        },
      });

      await generator(data.messages as unknown as string, {
        max_new_tokens: 768,
        do_sample: false,
        streamer,
      });

      const doneMsg: WorkerOutbound = { type: 'done', requestId: data.requestId };
      self.postMessage(doneMsg);
    } catch (err) {
      const errMsg: WorkerOutbound = {
        type: 'error',
        requestId: data.requestId,
        message: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(errMsg);
    }
  }
});

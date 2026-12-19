import { createId } from '$lib/types/domain';
import type { CompileWorkerRequest, CompileWorkerResponse } from './esbuild.worker';

export interface CompileResult {
  code: string;
  css: string;
  durationMs: number;
}

class CompilerService {
  private worker: Worker | null = null;
  private pending = new Map<
    string,
    { resolve: (res: CompileResult) => void; reject: (err: Error) => void }
  >();

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./esbuild.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.addEventListener('message', (event: MessageEvent<CompileWorkerResponse>) => {
        const res = event.data;
        const entry = this.pending.get(res.id);
        if (!entry) return;
        this.pending.delete(res.id);
        if (res.ok && res.code !== undefined) {
          entry.resolve({ code: res.code, css: res.css ?? '', durationMs: res.durationMs });
        } else {
          entry.reject(new Error(res.error || 'Compilation failed'));
        }
      });
      this.worker.addEventListener('error', (event) => {
        const err = new Error(event.message || 'Compiler worker crashed');
        for (const entry of this.pending.values()) {
          entry.reject(err);
        }
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      });
    }
    return this.worker;
  }

  compile(
    files: Record<string, string>,
    entryFile: string,
    target: 'client' | 'server' = 'client',
  ): Promise<CompileResult> {
    const id = createId('compile');
    const worker = this.getWorker();
    const request: CompileWorkerRequest = { id, files, entryFile, target };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage(request);
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}

export const compilerService = new CompilerService();

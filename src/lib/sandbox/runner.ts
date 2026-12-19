import {
  buildSandboxSrcdoc,
  isValidSandboxMessage,
  SANDBOX_ATTRIBUTE,
  SANDBOX_CHANNEL,
  type ParentToSandboxMessage,
  type SandboxToParentMessage,
} from './harness';

export interface SandboxRunCallbacks {
  onMessage: (msg: SandboxToParentMessage) => void;
  onTimeout: () => void;
}

export class SandboxRunner {
  private container: HTMLElement | null = null;
  private iframe: HTMLIFrameElement | null = null;
  private activeRunId: string | null = null;
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private callbacks: SandboxRunCallbacks | null = null;

  private readonly handleMessage = (event: MessageEvent) => {
    if (!this.iframe || event.source !== this.iframe.contentWindow) return;
    if (!isValidSandboxMessage(event.data, this.activeRunId)) return;

    if (event.data.type === 'execution-complete' || event.data.type === 'runtime-error') {
      this.clearTimer();
    }
    this.callbacks?.onMessage(event.data);
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('message', this.handleMessage);
    }
  }

  attachContainer(el: HTMLElement | null): void {
    this.container = el;
    if (el && this.iframe && this.iframe.parentElement !== el) {
      el.innerHTML = '';
      el.appendChild(this.iframe);
    }
  }

  run(input: {
    runId: string;
    compiledCode: string;
    css: string;
    theme: 'dark' | 'light';
    timeoutMs?: number;
    callbacks: SandboxRunCallbacks;
  }): void {
    this.teardown();

    this.activeRunId = input.runId;
    this.callbacks = input.callbacks;

    const iframe = document.createElement('iframe');
    // CRITICAL SECURITY BOUNDARY: NEVER add allow-same-origin
    iframe.setAttribute('sandbox', SANDBOX_ATTRIBUTE);
    iframe.setAttribute('title', 'Isolated TypeScript Sandbox Preview');
    iframe.className = 'h-full w-full border-0 bg-background';
    iframe.srcdoc = buildSandboxSrcdoc({
      runId: input.runId,
      compiledCode: input.compiledCode,
      css: input.css,
      theme: input.theme,
    });

    this.iframe = iframe;
    if (this.container) {
      this.container.innerHTML = '';
      this.container.appendChild(iframe);
    }

    const timeoutMs = input.timeoutMs ?? 10_000;
    this.timeoutId = setTimeout(() => {
      const currentRun = this.activeRunId;
      this.teardown();
      if (currentRun) {
        input.callbacks.onTimeout();
      }
    }, timeoutMs);
  }

  navigate(route: string): void {
    if (!this.iframe?.contentWindow || !this.activeRunId) return;
    const msg: ParentToSandboxMessage = {
      channel: SANDBOX_CHANNEL,
      runId: this.activeRunId,
      type: 'navigate',
      route,
    };
    this.iframe.contentWindow.postMessage(msg, '*');
  }

  stop(): void {
    this.teardown();
  }

  private clearTimer(): void {
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }

  private teardown(): void {
    this.clearTimer();
    this.activeRunId = null;
    if (this.iframe) {
      this.iframe.remove();
      this.iframe = null;
    }
  }

  dispose(): void {
    this.teardown();
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this.handleMessage);
    }
  }
}

export const sandboxRunner = new SandboxRunner();

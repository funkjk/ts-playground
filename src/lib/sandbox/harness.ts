import type { SerializedValue } from '$lib/types/domain';

export const SANDBOX_ATTRIBUTE = 'allow-scripts' as const;
export const SANDBOX_CHANNEL = 'ts-playground-sandbox' as const;

export type SandboxToParentMessage =
  | { channel: typeof SANDBOX_CHANNEL; runId: string; type: 'ready' }
  | {
      channel: typeof SANDBOX_CHANNEL;
      runId: string;
      type: 'console';
      level: 'log' | 'warn' | 'error' | 'table';
      timestamp: number;
      args: SerializedValue[];
    }
  | {
      channel: typeof SANDBOX_CHANNEL;
      runId: string;
      type: 'runtime-error';
      timestamp: number;
      message: string;
      stack?: string;
      source?: 'sync' | 'onerror' | 'unhandledrejection';
    }
  | {
      channel: typeof SANDBOX_CHANNEL;
      runId: string;
      type: 'execution-complete';
      durationMs: number;
    }
  | {
      channel: typeof SANDBOX_CHANNEL;
      runId: string;
      type: 'ssr-output';
      route: string;
      html: string;
    }
  | {
      channel: typeof SANDBOX_CHANNEL;
      runId: string;
      type: 'pseudo-api-log';
      method: string;
      path: string;
      status: number;
      durationMs: number;
      responsePreview: string;
    };

export type ParentToSandboxMessage = {
  channel: typeof SANDBOX_CHANNEL;
  runId: string;
  type: 'navigate';
  route: string;
};

export function isValidSandboxMessage(
  data: unknown,
  activeRunId: string | null,
): data is SandboxToParentMessage {
  if (!activeRunId || !data || typeof data !== 'object') return false;
  const candidate = data as Record<string, unknown>;
  return candidate.channel === SANDBOX_CHANNEL && candidate.runId === activeRunId && typeof candidate.type === 'string';
}

export function buildSandboxSrcdoc(input: {
  runId: string;
  compiledCode: string;
  css: string;
  theme: 'dark' | 'light';
}): string {
  const serializedCode = JSON.stringify(input.compiledCode).replace(/<\/script>/gi, '<\\/script>');
  const safeCss = input.css.replace(/<\/style>/gi, '<\\/style>');
  const bg = input.theme === 'dark' ? '#0f172a' : '#ffffff';
  const fg = input.theme === 'dark' ? '#e2e8f0' : '#0f172a';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  html, body {
    margin: 0;
    padding: 12px;
    background: ${bg};
    color: ${fg};
    font-family: system-ui, -apple-system, sans-serif;
    box-sizing: border-box;
  }
  ${safeCss}
</style>
</head>
<body>
<div id="root"></div>
<script>
(() => {
  const CHANNEL = ${JSON.stringify(SANDBOX_CHANNEL)};
  const RUN_ID = ${JSON.stringify(input.runId)};
  const MAX_DEPTH = 6;
  const MAX_STRING_LEN = 10000;
  const MAX_ITEMS = 100;

  function serialize(val, depth = 0, seen = new WeakSet()) {
    if (val === undefined) return { type: 'undefined' };
    if (val === null) return { type: 'null' };
    const t = typeof val;
    if (t === 'boolean') return { type: 'boolean', value: val };
    if (t === 'number') return { type: 'number', value: Object.is(val, -0) ? '-0' : String(val) };
    if (t === 'bigint') return { type: 'bigint', value: String(val) + 'n' };
    if (t === 'symbol') return { type: 'symbol', value: String(val) };
    if (t === 'function') return { type: 'function', name: val.name || 'anonymous' };
    if (t === 'string') {
      if (val.length > MAX_STRING_LEN) return { type: 'string', value: val.slice(0, MAX_STRING_LEN), truncated: true };
      return { type: 'string', value: val };
    }
    if (val instanceof Date) return { type: 'date', value: Number.isNaN(val.getTime()) ? 'Invalid Date' : val.toISOString() };
    if (val instanceof RegExp) return { type: 'regexp', value: val.toString() };
    if (val instanceof Error) return { type: 'error', name: val.name || 'Error', message: val.message || '', stack: val.stack };
    if (seen.has(val)) return { type: 'circular' };
    if (depth >= MAX_DEPTH) return { type: 'max-depth', preview: '[' + (val.constructor?.name || 'Object') + ']' };
    seen.add(val);
    try {
      if (Array.isArray(val)) {
        const truncated = val.length > MAX_ITEMS;
        const slice = truncated ? val.slice(0, MAX_ITEMS) : val;
        return { type: 'array', items: slice.map((item) => serialize(item, depth + 1, seen)), truncated };
      }
      if (val instanceof Map) {
        const entries = [];
        let c = 0;
        for (const [k, v] of val.entries()) {
          if (c++ >= MAX_ITEMS) break;
          entries.push([serialize(k, depth + 1, seen), serialize(v, depth + 1, seen)]);
        }
        return { type: 'map', entries };
      }
      if (val instanceof Set) {
        const items = [];
        let c = 0;
        for (const item of val.values()) {
          if (c++ >= MAX_ITEMS) break;
          items.push(serialize(item, depth + 1, seen));
        }
        return { type: 'set', items };
      }
      const keys = Object.keys(val);
      const truncated = keys.length > MAX_ITEMS;
      const limited = truncated ? keys.slice(0, MAX_ITEMS) : keys;
      const entries = limited.map((k) => {
        try { return [k, serialize(val[k], depth + 1, seen)]; }
        catch (e) { return [k, { type: 'string', value: '[Thrown: ' + String(e) + ']' }]; }
      });
      return { type: 'object', className: val.constructor?.name || 'Object', entries, truncated };
    } finally {
      seen.delete(val);
    }
  }

  function post(payload) {
    window.parent.postMessage({ channel: CHANNEL, runId: RUN_ID, ...payload }, '*');
  }

  ['log', 'warn', 'error', 'table'].forEach((level) => {
    const orig = console[level] ? console[level].bind(console) : () => {};
    console[level] = (...args) => {
      post({ type: 'console', level, timestamp: Date.now(), args: args.map((a) => serialize(a)) });
      orig(...args);
    };
  });

  window.addEventListener('error', (event) => {
    post({
      type: 'runtime-error',
      timestamp: Date.now(),
      message: event.message || String(event.error || 'Unknown error'),
      stack: event.error?.stack,
      source: 'onerror',
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    post({
      type: 'runtime-error',
      timestamp: Date.now(),
      message: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : undefined,
      source: 'unhandledrejection',
    });
  });

  window.__tsPlaygroundReportSsr = (route, html) => {
    post({ type: 'ssr-output', route, html });
  };

  window.__tsPlaygroundReportApi = (method, path, status, durationMs, responsePreview) => {
    post({ type: 'pseudo-api-log', method, path, status, durationMs: Math.round(durationMs), responsePreview });
  };

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg && msg.channel === CHANNEL && msg.runId === RUN_ID && msg.type === 'navigate') {
      window.__tsPlaygroundNavigate?.(msg.route);
    }
  });

  window.__tsPlaygroundStart = performance.now();
  post({ type: 'ready' });
})();
</script>
<script type="module">
const __userCode = ${serializedCode};
const __blob = new Blob([__userCode], { type: 'text/javascript' });
const __moduleUrl = URL.createObjectURL(__blob);
try {
  await import(__moduleUrl);
  window.parent.postMessage({
    channel: ${JSON.stringify(SANDBOX_CHANNEL)},
    runId: ${JSON.stringify(input.runId)},
    type: 'execution-complete',
    durationMs: Math.round(performance.now() - (window.__tsPlaygroundStart || 0)),
  }, '*');
} catch (err) {
  window.parent.postMessage({
    channel: ${JSON.stringify(SANDBOX_CHANNEL)},
    runId: ${JSON.stringify(input.runId)},
    type: 'runtime-error',
    timestamp: Date.now(),
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
    source: 'sync',
  }, '*');
} finally {
  URL.revokeObjectURL(__moduleUrl);
}
</script>
</body>
</html>`;
}

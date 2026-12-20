import {
  createId,
  MAX_CONSOLE_ENTRIES,
  type ConsoleEntry,
  type ExecutionSession,
} from '$lib/types/domain';
import { compilerService } from '$lib/compiler/compiler-service';
import { buildPseudoFullstackVirtualFiles } from '$lib/sandbox/pseudo-ssr';
import { sandboxRunner } from '$lib/sandbox/runner';
import { formatSerializedValue } from '$lib/sandbox/serializer';
import { workspaceState } from './workspace.svelte';
import { uiState } from './ui.svelte';

function createInitialSession(): ExecutionSession {
  return {
    runId: '',
    status: 'idle',
    consoleEntries: [],
    ssrHtml: null,
    currentRoute: '/',
    pseudoApiLogs: [],
  };
}

class ExecutionState {
  session = $state<ExecutionSession>(createInitialSession());

  get isBusy(): boolean {
    return this.session.status === 'compiling' || this.session.status === 'running';
  }

  get formattedConsoleForAi(): string {
    if (this.session.consoleEntries.length === 0) return '(no console output)';
    return this.session.consoleEntries
      .slice(-50)
      .map((entry) => {
        const body = entry.args.map((a) => formatSerializedValue(a)).join(' ');
        const stack = entry.stack ? `\n${entry.stack}` : '';
        return `[${entry.level}] ${body}${stack}`;
      })
      .join('\n');
  }

  async run(): Promise<void> {
    const runId = createId('run');
    const ws = workspaceState.current;
    const filesMap = workspaceState.plainFilesMap;

    const currentRoute = this.session.currentRoute || '/';
    this.session = {
      runId,
      status: 'compiling',
      startedAt: Date.now(),
      consoleEntries: [],
      ssrHtml: null,
      currentRoute,
      pseudoApiLogs: [],
    };

    try {
      let compileFiles = filesMap;
      let compileEntry = ws.entryFile;

      if (ws.executionMode === 'pseudo-fullstack') {
        const virtual = buildPseudoFullstackVirtualFiles(filesMap, currentRoute);
        if (virtual.entryFile) {
          compileFiles = virtual.files;
          compileEntry = virtual.entryFile;
        }
      }

      const compiled = await compilerService.compile(compileFiles, compileEntry, 'client');
      if (this.session.runId !== runId) return;

      this.session.status = 'running';

      sandboxRunner.run({
        runId,
        compiledCode: compiled.code,
        css: compiled.css,
        theme: uiState.theme,
        timeoutMs: 10_000,
        callbacks: {
          onMessage: (msg) => {
            if (this.session.runId !== runId) return;
            switch (msg.type) {
              case 'console':
                this.appendEntry({
                  id: createId('log'),
                  level: msg.level,
                  timestamp: msg.timestamp,
                  args: msg.args,
                  stack: null,
                });
                break;
              case 'runtime-error':
                this.session.status = 'error';
                this.appendEntry({
                  id: createId('err'),
                  level: 'runtime-error',
                  timestamp: msg.timestamp,
                  args: [{ type: 'string', value: msg.message }],
                  stack: msg.stack ?? null,
                });
                break;
              case 'execution-complete':
                if (this.session.status === 'running') {
                  this.session.status = 'completed';
                  this.session.durationMs = msg.durationMs;
                }
                break;
              case 'ssr-output':
                this.session.currentRoute = msg.route;
                this.session.ssrHtml = msg.html;
                break;
              case 'pseudo-api-log':
                this.session.pseudoApiLogs = [
                  ...this.session.pseudoApiLogs.slice(-99),
                  {
                    id: createId('api'),
                    method: msg.method,
                    path: msg.path,
                    status: msg.status,
                    durationMs: msg.durationMs,
                    responsePreview: msg.responsePreview,
                    timestamp: Date.now(),
                  },
                ];
                break;
            }
          },
          onTimeout: () => {
            if (this.session.runId !== runId) return;
            this.session.status = 'timed_out';
            this.appendEntry({
              id: createId('sys'),
              level: 'system',
              timestamp: Date.now(),
              args: [
                {
                  type: 'string',
                  value:
                    'Execution timed out after 10s (possible infinite loop). Sandbox has been safely reset.',
                },
              ],
              stack: null,
            });
          },
        },
      });
    } catch (err) {
      if (this.session.runId !== runId) return;
      this.session.status = 'error';
      this.appendEntry({
        id: createId('cerr'),
        level: 'error',
        timestamp: Date.now(),
        args: [
          {
            type: 'string',
            value: `Compile error: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        stack: null,
      });
    }
  }

  stopAndReset(): void {
    sandboxRunner.stop();
    const wasBusy = this.isBusy;
    this.session.status = 'stopped';
    if (wasBusy) {
      this.appendEntry({
        id: createId('sys'),
        level: 'system',
        timestamp: Date.now(),
        args: [{ type: 'string', value: 'Execution stopped and sandbox reset by user.' }],
        stack: null,
      });
    }
  }

  navigateRoute(route: string): void {
    const clean = route.startsWith('/') ? route : `/${route}`;
    this.session.currentRoute = clean;
    sandboxRunner.navigate(clean);
  }

  clearConsole(): void {
    this.session.consoleEntries = [];
    this.session.pseudoApiLogs = [];
  }

  private appendEntry(entry: ConsoleEntry): void {
    if (this.session.consoleEntries.length >= MAX_CONSOLE_ENTRIES) {
      this.session.consoleEntries = [
        ...this.session.consoleEntries.slice(-(MAX_CONSOLE_ENTRIES - 1)),
        entry,
      ];
    } else {
      this.session.consoleEntries = [...this.session.consoleEntries, entry];
    }
  }
}

export const executionState = new ExecutionState();

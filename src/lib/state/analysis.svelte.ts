import type { StaticAnalysisReport } from '$lib/types/domain';
import { analyzeWorkspaceFiles, isRustWasmActive } from '$lib/analysis/wasm-bridge';
import { workspaceState } from './workspace.svelte';

const EMPTY_REPORT: StaticAnalysisReport = {
  diagnostics: [],
  externalPackages: [],
  dependencyEdges: [],
  circularPaths: [],
  secretFindings: [],
  stats: { lines: 0, chars: 0, estimatedTokens: 0 },
};

class AnalysisState {
  report = $state<StaticAnalysisReport>(EMPTY_REPORT);
  usingWasm = $state(false);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private version = 0;

  get activeFileDiagnostics() {
    return this.report.diagnostics.filter((d) => d.filePath === workspaceState.activeFile);
  }

  get detectedPackageNames(): string[] {
    return this.report.externalPackages.map((p) => p.specifier);
  }

  diagnosticsCountForFile(filePath: string): number {
    return this.report.diagnostics.filter((d) => d.filePath === filePath).length;
  }

  scheduleAnalyze(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.runNow();
    }, 180);
  }

  async runNow(): Promise<StaticAnalysisReport> {
    const currentVersion = ++this.version;
    const files = workspaceState.plainFilesMap;
    const next = await analyzeWorkspaceFiles(files);
    if (currentVersion === this.version) {
      this.report = next;
      this.usingWasm = isRustWasmActive();
    }
    return next;
  }
}

export const analysisState = new AnalysisState();

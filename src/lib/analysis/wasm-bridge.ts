import type { SecretFinding, StaticAnalysisReport } from '$lib/types/domain';
import { isBareSpecifier, parsePackageSpecifier } from '$lib/compiler/import-rewrite';

interface WasmCoreModule {
  default: () => Promise<unknown>;
  analyze_workspace: (files: Array<{ path: string; content: string }>) => StaticAnalysisReport;
  scan_secrets: (files: Array<{ path: string; content: string }>) => SecretFinding[];
  mask_secrets: (content: string, findings: SecretFinding[]) => string;
}

let wasmModulePromise: Promise<WasmCoreModule | null> | null = null;
let wasmAvailable = false;

const wasmLoaders = import.meta.glob('../wasm/pkg/rust_core.js');

async function loadWasmCore(): Promise<WasmCoreModule | null> {
  if (!wasmModulePromise) {
    wasmModulePromise = (async () => {
      try {
        const loader = wasmLoaders['../wasm/pkg/rust_core.js'];
        if (!loader) {
          wasmAvailable = false;
          return null;
        }
        const mod = (await loader()) as unknown as WasmCoreModule;
        await mod.default();
        wasmAvailable = true;
        return mod;
      } catch {
        wasmAvailable = false;
        return null;
      }
    })();
  }
  return wasmModulePromise;
}

export function isRustWasmActive(): boolean {
  return wasmAvailable;
}

/**
 * Extracts <script> block from .vue or .svelte files with leading blank lines preserved
 * so line numbers stay accurate when parsed as TypeScript by oxc.
 */
function prepareFileForOxc(path: string, content: string): { path: string; content: string } | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.js') || lower.endsWith('.jsx')) {
    return { path, content };
  }
  if (lower.endsWith('.vue') || lower.endsWith('.svelte')) {
    const match = content.match(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/i);
    if (!match || match.index === undefined) return null;
    const prefix = content.slice(0, match.index);
    const newlineCount = (prefix.match(/\n/g) ?? []).length;
    const scriptBody = match[1] ?? '';
    return {
      path: `${path}.ts`,
      content: `${'\n'.repeat(newlineCount)}${scriptBody}`,
    };
  }
  return null;
}

const FALLBACK_SECRET_PATTERNS: Array<{ kind: SecretFinding['kind']; regex: RegExp }> = [
  { kind: 'anthropic_key', regex: /sk-ant-[A-Za-z0-9_-]{20,}/g },
  { kind: 'openai_key', regex: /sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'google_api_key', regex: /AIza[0-9A-Za-z_-]{28,}/g },
  { kind: 'github_token', regex: /(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g },
  { kind: 'aws_access_key', regex: /AKIA[0-9A-Z]{16}/g },
  { kind: 'slack_token', regex: /xox[baprs]-[0-9A-Za-z-]{15,}/g },
  { kind: 'private_key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
];

export function fallbackScanSecrets(files: Record<string, string>): SecretFinding[] {
  const findings: SecretFinding[] = [];
  for (const [filePath, content] of Object.entries(files)) {
    for (const pat of FALLBACK_SECRET_PATTERNS) {
      pat.regex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = pat.regex.exec(content)) !== null) {
        const raw = m[0];
        const prefix = content.slice(0, m.index);
        const lines = prefix.split('\n');
        const line = lines.length;
        const column = (lines[lines.length - 1]?.length ?? 0) + 1;
        const maskedPreview =
          raw.length <= 10 ? '****' : `${raw.slice(0, 4)}****...****${raw.slice(-4)}`;
        findings.push({
          id: `sec-${filePath}-${m.index}-${m.index + raw.length}`,
          filePath,
          line,
          column,
          kind: pat.kind,
          maskedPreview,
          startOffset: m.index,
          endOffset: m.index + raw.length,
        });
      }
    }
  }
  return findings;
}

export function fallbackMaskSecrets(content: string, findings: SecretFinding[]): string {
  if (findings.length === 0) return content;
  const sorted = [...findings].sort((a, b) => b.startOffset - a.startOffset);
  let out = content;
  for (const f of sorted) {
    if (f.startOffset >= 0 && f.endOffset <= out.length && f.startOffset < f.endOffset) {
      out = `${out.slice(0, f.startOffset)}<REDACTED:${f.kind.toUpperCase()}>${out.slice(f.endOffset)}`;
    }
  }
  return out;
}

function fallbackAnalyzeWorkspace(files: Record<string, string>): StaticAnalysisReport {
  const entries = Object.entries(files);
  let lines = 0;
  let chars = 0;
  const pkgMap = new Map<string, Set<string>>();

  for (const [filePath, content] of entries) {
    lines += content ? content.split('\n').length : 0;
    chars += content.length;
    const importRegex = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = importRegex.exec(content)) !== null) {
      const spec = m[1] ?? '';
      if (isBareSpecifier(spec)) {
        const set = pkgMap.get(spec) ?? new Set<string>();
        set.add(filePath);
        pkgMap.set(spec, set);
      }
    }
  }

  const externalPackages = Array.from(pkgMap.entries()).map(([specifier, sourceFiles]) => ({
    ...parsePackageSpecifier(specifier),
    sourceFiles: Array.from(sourceFiles),
  }));

  return {
    diagnostics: [],
    externalPackages,
    dependencyEdges: [],
    circularPaths: [],
    secretFindings: fallbackScanSecrets(files),
    stats: {
      lines,
      chars,
      estimatedTokens: Math.ceil(chars / 3.5),
    },
  };
}

export async function analyzeWorkspaceFiles(
  files: Record<string, string>,
): Promise<StaticAnalysisReport> {
  const mod = await loadWasmCore();
  if (!mod) {
    return fallbackAnalyzeWorkspace(files);
  }
  const prepared: Array<{ path: string; content: string }> = [];
  const originalPathMap = new Map<string, string>();
  for (const [p, content] of Object.entries(files)) {
    const item = prepareFileForOxc(p, content);
    if (item) {
      prepared.push(item);
      originalPathMap.set(item.path, p);
    }
  }

  try {
    const res = mod.analyze_workspace(prepared);
    const remap = (p: string) => originalPathMap.get(p) ?? p;
    return {
      diagnostics: res.diagnostics.map((d) => ({ ...d, filePath: remap(d.filePath) })),
      externalPackages: res.externalPackages.map((pkg) => ({
        ...pkg,
        sourceFiles: pkg.sourceFiles.map(remap),
      })),
      dependencyEdges: res.dependencyEdges.map((e) => ({
        ...e,
        from: remap(e.from),
        to: remap(e.to),
      })),
      circularPaths: res.circularPaths.map((cycle) => cycle.map(remap)),
      secretFindings: res.secretFindings.map((s) => ({ ...s, filePath: remap(s.filePath) })),
      stats: res.stats,
    };
  } catch {
    return fallbackAnalyzeWorkspace(files);
  }
}

export async function scanAndMaskWorkspaceSecrets(files: Record<string, string>): Promise<{
  findings: SecretFinding[];
  maskedFiles: Record<string, string>;
}> {
  const report = await analyzeWorkspaceFiles(files);
  const mod = await loadWasmCore();
  const maskedFiles: Record<string, string> = {};

  for (const [path, content] of Object.entries(files)) {
    const fileFindings = report.secretFindings.filter((f) => f.filePath === path);
    if (fileFindings.length === 0) {
      maskedFiles[path] = content;
    } else if (mod && !path.endsWith('.vue') && !path.endsWith('.svelte')) {
      try {
        maskedFiles[path] = mod.mask_secrets(content, fileFindings);
      } catch {
        maskedFiles[path] = fallbackMaskSecrets(content, fileFindings);
      }
    } else {
      maskedFiles[path] = fallbackMaskSecrets(content, fileFindings);
    }
  }

  return { findings: report.secretFindings, maskedFiles };
}

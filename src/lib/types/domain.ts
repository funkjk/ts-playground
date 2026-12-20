export type WorkspaceKind = 'preset' | 'local' | 'git' | 'draft';
export type WorkspaceMode = 'ts' | 'react' | 'vue' | 'svelte' | 'pseudo-fullstack';
export type WorkspaceExecutionMode = 'entry' | 'pseudo-fullstack';
export type DetectedFramework = 'ts' | 'react' | 'vue' | 'svelte';

export type FileLanguage =
  | 'ts'
  | 'tsx'
  | 'js'
  | 'jsx'
  | 'vue'
  | 'svelte'
  | 'css'
  | 'json'
  | 'html';

export interface VirtualFile {
  path: string;
  content: string;
  language: FileLanguage;
  readOnly?: boolean;
}

export type GitProviderId = 'github' | 'gitlab' | 'gitea';

export interface GitLinkMeta {
  provider: GitProviderId;
  baseUrl: string;
  owner: string;
  repo: string;
  branch: string;
  baseCommitSha: string | null;
  baseFilesSnapshot: Record<string, string>;
}

export interface Workspace {
  id: string;
  title: string;
  kind: WorkspaceKind;
  mode: WorkspaceMode;
  executionMode: WorkspaceExecutionMode;
  entryFile: string;
  files: Record<string, VirtualFile>;
  gitMeta: GitLinkMeta | null;
  createdAt: string;
  updatedAt: string;
}

export type ExecutionStatus =
  | 'idle'
  | 'compiling'
  | 'running'
  | 'completed'
  | 'error'
  | 'stopped'
  | 'timed_out';

export type ConsoleLevel = 'log' | 'warn' | 'error' | 'table' | 'runtime-error' | 'system';

export type SerializedValue =
  | { type: 'undefined' }
  | { type: 'null' }
  | { type: 'boolean'; value: boolean }
  | { type: 'number'; value: string }
  | { type: 'bigint'; value: string }
  | { type: 'string'; value: string; truncated?: boolean }
  | { type: 'symbol'; value: string }
  | { type: 'function'; name: string }
  | { type: 'date'; value: string }
  | { type: 'regexp'; value: string }
  | { type: 'error'; name: string; message: string; stack?: string }
  | { type: 'circular' }
  | { type: 'max-depth'; preview: string }
  | { type: 'array'; items: SerializedValue[]; truncated?: boolean }
  | { type: 'object'; className: string; entries: Array<[string, SerializedValue]>; truncated?: boolean }
  | { type: 'map'; entries: Array<[SerializedValue, SerializedValue]> }
  | { type: 'set'; items: SerializedValue[] };

export interface ConsoleEntry {
  id: string;
  level: ConsoleLevel;
  timestamp: number;
  args: SerializedValue[];
  stack: string | null;
}

export interface PseudoApiLog {
  id: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  responsePreview: string;
  timestamp: number;
}

export interface ExecutionSession {
  runId: string;
  status: ExecutionStatus;
  startedAt?: number;
  durationMs?: number;
  consoleEntries: ConsoleEntry[];
  ssrHtml: string | null;
  currentRoute: string;
  pseudoApiLogs: PseudoApiLog[];
}

export const MAX_CONSOLE_ENTRIES = 1000;

export type AiProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'openai-compatible'
  | 'browser-local';

export type SecretStorageMode = 'persistent' | 'session';
export type BrowserModelStatus = 'not_downloaded' | 'downloading' | 'ready' | 'error';

export interface AiProviderConfig {
  providerId: AiProviderId;
  baseUrl: string;
  model: string;
  secretStorageMode: SecretStorageMode;
  browserModelStatus: BrowserModelStatus;
  browserModelProgress: number;
  browserModelCachedBytes: number;
}

export interface AiContextSelection {
  includeCode: boolean;
  includeConsole: boolean;
  includeImports: boolean;
}

export interface CodePatchProposal {
  id: string;
  filePath: string;
  language: string;
  proposedCode: string;
  applied: boolean;
}

export interface AiErrorInfo {
  code:
    | 'missing_api_key'
    | 'unauthorized'
    | 'billing_or_credits'
    | 'cors_or_network'
    | 'rate_limited'
    | 'aborted'
    | 'browser_model_unsupported_or_oom'
    | 'unknown';
  message: string;
  hint?: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  createdAt: string;
  streaming: boolean;
  targetLabel: string;
  attachedContext?: AiContextSelection;
  activeSkillNames?: string[];
  retryPrompt?: string;
  retryExplicitSkills?: string[];
  patches: CodePatchProposal[];
  error?: AiErrorInfo;
}

export interface EditorUndoEntry {
  id: string;
  createdAt: string;
  reason: 'ai-patch' | 'git-load';
  previousFiles: Record<string, string>;
  targetFile: string;
}

export type AgentSkillSource = 'builtin' | 'user' | 'workspace';

export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  body: string;
  references: Record<string, string>;
  source: AgentSkillSource;
  enabled: boolean;
  sourcePath?: string;
  updatedAt: string;
}

export interface SyntaxDiagnostic {
  filePath: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface DetectedPackage {
  specifier: string;
  packageName: string;
  version?: string;
  sourceFiles: string[];
}

export interface DependencyEdge {
  from: string;
  to: string;
  resolved: boolean;
}

export type SecretFindingKind =
  | 'openai_key'
  | 'anthropic_key'
  | 'google_api_key'
  | 'github_token'
  | 'aws_access_key'
  | 'slack_token'
  | 'private_key'
  | 'high_entropy_secret';

export interface SecretFinding {
  id: string;
  filePath: string;
  line: number;
  column: number;
  kind: SecretFindingKind;
  maskedPreview: string;
  startOffset: number;
  endOffset: number;
}

export interface CodeStats {
  lines: number;
  chars: number;
  estimatedTokens: number;
}

export interface StaticAnalysisReport {
  diagnostics: SyntaxDiagnostic[];
  externalPackages: DetectedPackage[];
  dependencyEdges: DependencyEdge[];
  circularPaths: string[][];
  secretFindings: SecretFinding[];
  stats: CodeStats;
}

export interface GitTokenRecord {
  provider: GitProviderId;
  token: string;
  storageMode: SecretStorageMode;
}

export interface GitFileChange {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  before: string;
  after: string;
}

export interface GitCommitDraft {
  message: string;
  changes: GitFileChange[];
  secretFindings: SecretFinding[];
  acknowledgedSecrets: boolean;
}

export const SKILL_NAME_REGEX = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function normalizeVirtualPath(rawPath: string): string {
  const cleaned = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/').trim();
  if (!cleaned || cleaned.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) {
    throw new Error(`Invalid virtual file path: "${rawPath}"`);
  }
  return cleaned;
}

export function inferLanguageFromPath(path: string): FileLanguage {
  const lower = path.toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts') || lower.endsWith('.mts') || lower.endsWith('.cts')) return 'ts';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'js';
  if (lower.endsWith('.vue')) return 'vue';
  if (lower.endsWith('.svelte')) return 'svelte';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  return 'ts';
}

export function validateWorkspaceTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length < 1 || trimmed.length > 100) {
    throw new Error('Workspace title must be between 1 and 100 characters.');
  }
  return trimmed;
}

export function validateWorkspace(ws: Workspace): void {
  validateWorkspaceTitle(ws.title);
  const paths = Object.keys(ws.files);
  if (paths.length === 0) {
    throw new Error('Workspace must contain at least one file.');
  }
  if (!ws.files[ws.entryFile]) {
    throw new Error(`Entry file "${ws.entryFile}" does not exist in workspace.`);
  }
  for (const p of paths) {
    normalizeVirtualPath(p);
  }
}

export function validateHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const FRAMEWORK_REACT_RE = /(?:from|import\s*\()\s*['"]react(?:-dom)?(?:\/|['"])/;
const FRAMEWORK_VUE_RE = /(?:from|import\s*\()\s*['"]vue(?:\/|['"])/;
const FRAMEWORK_SVELTE_RE = /(?:from|import\s*\()\s*['"]svelte(?:\/|['"])/;

export function detectWorkspaceFramework(
  files: Record<string, { content: string } | string>,
): DetectedFramework {
  const entries = Object.entries(files);
  for (const [path, raw] of entries) {
    const lower = path.toLowerCase();
    const content = typeof raw === 'string' ? raw : raw.content;
    if (lower.endsWith('.svelte') || FRAMEWORK_SVELTE_RE.test(content)) return 'svelte';
  }
  for (const [path, raw] of entries) {
    const lower = path.toLowerCase();
    const content = typeof raw === 'string' ? raw : raw.content;
    if (lower.endsWith('.vue') || FRAMEWORK_VUE_RE.test(content)) return 'vue';
  }
  for (const [path, raw] of entries) {
    const lower = path.toLowerCase();
    const content = typeof raw === 'string' ? raw : raw.content;
    if (lower.endsWith('.tsx') || lower.endsWith('.jsx') || FRAMEWORK_REACT_RE.test(content)) {
      return 'react';
    }
  }
  return 'ts';
}

export function normalizeStoredWorkspace(
  raw: Partial<Workspace> & Pick<Workspace, 'id' | 'title' | 'entryFile' | 'files'>,
): Workspace {
  const now = new Date().toISOString();
  const executionMode: WorkspaceExecutionMode =
    raw.executionMode === 'pseudo-fullstack' || raw.mode === 'pseudo-fullstack'
      ? 'pseudo-fullstack'
      : 'entry';
  const detected = detectWorkspaceFramework(raw.files);
  const mode: WorkspaceMode = executionMode === 'pseudo-fullstack' ? 'pseudo-fullstack' : detected;
  const entryFile = raw.files[raw.entryFile]
    ? raw.entryFile
    : Object.keys(raw.files)[0] ?? 'main.ts';

  return {
    id: raw.id,
    title: raw.title || 'Untitled Workspace',
    kind: raw.kind === 'draft' ? 'local' : (raw.kind ?? 'local'),
    mode,
    executionMode,
    entryFile,
    files: raw.files,
    gitMeta: raw.gitMeta ?? null,
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

# インターフェース契約: 外部プロバイダアダプタ & エディタ境界

**対象モジュール**: `src/lib/ai/`, `src/lib/git/`, `src/lib/components/CodeEditor.svelte`
**関連要件**: `FR-002`, `FR-009`〜`FR-012`, `FR-019`, `FR-020`

---

## 1. AI プロバイダアダプタ契約（`src/lib/ai/types.ts`）

クラウド API・ローカル AI サーバー・ブラウザ内実行 LLM をすべて同一のストリーミング契約で抽象化する。

```ts
export type AiProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'openai-compatible'
  | 'browser-local';

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiRequestConfig {
  providerId: AiProviderId;
  baseUrl?: string;
  model: string;
  apiKey?: string;
}

export interface AiStreamChunk {
  deltaText: string;
  done?: boolean;
}

export interface AiProviderAdapter {
  readonly id: AiProviderId;
  readonly label: string;
  readonly defaultBaseUrl?: string;
  readonly defaultModel: string;
  readonly requiresApiKey: boolean;
  readonly sendsDataExternally: boolean; // browser-local は false

  streamChat(
    config: AiRequestConfig,
    messages: AiChatMessage[],
    signal: AbortSignal,
  ): AsyncIterable<AiStreamChunk>;
}
```

### ブラウザ内実行型 LLM 制御契約（`BrowserLocalLlmController`）
- `listCuratedModels(): BrowserModelDescriptor[]`（`id`, `label`, `approxSizeMb`, `backendNote`）
- `loadModel(modelId: string, onProgress: (pct: number, statusText: string) => void, signal: AbortSignal): Promise<void>`（明示操作時のみ実行。WebGPU 優先＋`COOP`/`COEP` 不要なシングルスレッド Wasm フォールバック）
- `getCacheSummary(): Promise<{ cachedModels: string[]; approxBytes: number }>`
- `clearModelCache(modelId?: string): Promise<void>`

### 組み込みエラー分類（グレースフル・デグラデーション用）
- `missing_api_key` / `unauthorized` / `cors_or_network`（Ollama の `OLLAMA_ORIGINS` ヒント付き）/ `rate_limited` / `aborted` / `browser_model_unsupported_or_oom` / `unknown`

### Agent Skills レジストリ契約（`src/lib/ai/skills.ts`）
```ts
export interface ParsedAgentSkill {
  name: string;
  description: string;
  body: string;
  references: Record<string, string>;
  source: 'builtin' | 'user' | 'workspace';
  enabled: boolean;
  sourcePath?: string;
}

export interface AgentSkillRegistry {
  parseSkillMarkdown(rawMarkdown: string, source: 'builtin' | 'user' | 'workspace', sourcePath?: string): ParsedAgentSkill;
  discoverWorkspaceSkills(files: Record<string, { content: string }>): {
    agentsMd?: string;
    skills: ParsedAgentSkill[];
  };
  buildSystemPromptWithSkills(input: {
    basePrompt: string;
    agentsMd?: string;
    availableSkills: ParsedAgentSkill[];
    invokedSkillNames: string[]; // Progressive Disclosure: ここだけ本文＋references を展開
  }): string;
}
```
*(※ スキル同梱の `scripts/` 等はセキュリティ境界維持のため自動実行せず無視する)*

---

## 2. Git プロバイダアダプタ契約（`src/lib/git/types.ts`）

中継サーバーなしで公式 REST API をブラウザから直接呼び出すアダプタ契約（標準実装：GitHub、拡張対象：GitLab / Gitea・Forgejo）。

```ts
export type GitProviderId = 'github' | 'gitlab' | 'gitea';

export interface GitConnectionParams {
  provider: GitProviderId;
  baseUrl: string; // 例: "https://api.github.com"
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

export interface GitLoadedBranch {
  commitSha: string;
  files: Record<string, string>; // テキストファイル群（バイナリや巨大ファイルは安全に除外通知）
  skippedPaths: string[];
}

export interface GitFileChange {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  content?: string; // added / modified 時に設定
}

export interface GitCommitResult {
  commitSha: string;
  commitUrl?: string;
}

export interface GitProviderAdapter {
  readonly id: GitProviderId;
  readonly label: string;
  readonly defaultBaseUrl: string;

  loadBranch(params: GitConnectionParams, signal?: AbortSignal): Promise<GitLoadedBranch>;
  commitAndPush(
    params: GitConnectionParams,
    input: {
      baseCommitSha: string | null;
      message: string;
      changes: GitFileChange[];
    },
    signal?: AbortSignal,
  ): Promise<GitCommitResult>;
}
```

### 競合検知＆安全性ルール（GitHub 実装契約）
- `commitAndPush` は書き込み前にリモートの最新 `HEAD` SHA を確認し、`baseCommitSha` と一致しない場合は **`conflict` エラー** を返して中断する（ローカル編集は一切破棄しない）。
- 複数ファイルの変更は Git Data API（`blobs` → `tree` → `commit` → `ref update`）で **単一コミット** として反映する。
- `token` は `Authorization: Bearer <token>` ヘッダでのみ送信し、ログや IndexedDB へ永続化しない。

---

## 3. コードエディタ境界契約（`CodeEditor.svelte`）

CodeMirror 6 をアプリ全体から疎結合に保つ薄いコンポーネント Props 契約：

```ts
export interface CodeEditorProps {
  value: string;
  language: 'ts' | 'tsx' | 'js' | 'jsx' | 'vue' | 'svelte' | 'css' | 'json' | 'html';
  theme: 'dark' | 'light';
  diagnostics?: SyntaxDiagnostic[]; // P3: oxc 構文エラー波線表示
  readOnly?: boolean;
  onChange: (nextValue: string) => void;
  onRunShortcut: () => void;        // Ctrl/Cmd+Enter
  onFocusAiShortcut?: () => void;   // Ctrl/Cmd+K
}
```

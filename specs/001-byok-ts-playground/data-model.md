# データモデル設計: `ts-playground`

**対象仕様**: [spec.md](./spec.md)
**作成日**: 2026-12-19

---

## 1. エンティティ全体関連図

```mermaid
erDiagram
    Workspace ||--|{ VirtualFile : "contains"
    Workspace ||--o| GitLinkMeta : "optionally linked"
    Workspace ||--o| ExecutionSession : "runs"
    ExecutionSession ||--o{ ConsoleEntry : "produces"
    ExecutionSession ||--o{ PseudoApiLog : "captures"
    Workspace ||--o| StaticAnalysisReport : "analyzed into"
    AiConversation ||--o{ AiMessage : "contains"
    AiMessage ||--o{ CodePatchProposal : "extracts"
    EditorUndoEntry }o--|| Workspace : "restores snapshot"
```

---

## 2. 主要エンティティ定義

### 2.1 `Workspace`（ワークスペース）
永続化先: IndexedDB（`ts-playground-db` / ストア `workspaces`, スキーマ `v1`）＋ 直前開いていた `activeWorkspaceId` / `activeFile` の同期バックアップ

| フィールド | 型 | 必須 | 説明・バリデーションルール |
| :--- | :--- | :---: | :--- |
| `id` | `string` (UUID / template key) | ○ | 一意識別子 |
| `title` | `string` | ○ | 1〜100 文字（空文字不可） |
| `kind` | `'preset' \| 'local' \| 'git' \| 'draft'` | ○ | 読み取り専用テンプレート（`preset`）／ユーザー所有ワークスペース（`local`）／Git 連携（`git`）。旧 `draft` は起動時に `local` へ自動移行 |
| `executionMode` | `'entry' \| 'pseudo-fullstack'` | ○ | 実行方式（`entry`: `entryFile` 起点の通常実行、`pseudo-fullstack`: `routes/` 起点の疑似 SSR + `/api/*`）。フレームワーク種別（TS/React/Vue/Svelte）は `files` から自動導出 |
| `mode` | `'ts' \| 'react' \| 'vue' \| 'svelte' \| 'pseudo-fullstack'` | - | 後方互換フィールド（既存 IndexedDB データ移行用、`files` からの自動判定または `executionMode` に同期） |
| `entryFile` | `string` | ○ | エントリポイントの仮想パス（例：`main.ts`、`src/main.tsx`）。`files` 内に存在必須、ファイルツリーから変更可能 |
| `files` | `Record<string, VirtualFile>` | ○ | 仮想ファイルマップ。キーは正規化済み相対パス（`..` や先頭 `/` 禁止、最低 1 ファイル） |
| `gitMeta` | `GitLinkMeta \| null` | - | Git 連携情報（トークン自体は含めない） |
| `createdAt` | `string` (ISO 8601) | ○ | 作成日時 |
| `updatedAt` | `string` (ISO 8601) | ○ | 最終更新日時 |

### 2.2 `VirtualFile`（仮想ファイル）

| フィールド | 型 | 必須 | 説明・バリデーションルール |
| :--- | :--- | :---: | :--- |
| `path` | `string` | ○ | 正規化済み相対パス（例：`main.ts`, `components/Counter.tsx`, `routes/api/items/+server.ts`） |
| `content` | `string` | ○ | UTF-8 ソース本文 |
| `language` | `'ts' \| 'tsx' \| 'js' \| 'jsx' \| 'vue' \| 'svelte' \| 'css' \| 'json' \| 'html'` | ○ | 拡張子から導出 |
| `readOnly` | `boolean` | - | 既定 `false` |

### 2.3 `ExecutionSession`（実行セッション）
保持先: メモリのみ（実行のたびに新規 `runId` を発行）

| フィールド | 型 | 必須 | 説明 |
| :--- | :--- | :---: | :--- |
| `runId` | `string` (UUID) | ○ | サンドボックス `postMessage` の照合用ノンス（破棄済み `iframe` からの遅延イベント無視に使用） |
| `status` | `'idle' \| 'compiling' \| 'running' \| 'completed' \| 'error' \| 'stopped' \| 'timed_out'` | ○ | 実行ライフサイクル状態 |
| `startedAt` | `number` (ms) | - | 開始タイムスタンプ |
| `durationMs` | `number` | - | コンパイル＋実行の所要時間 |
| `consoleEntries` | `ConsoleEntry[]` | ○ | 出力ログ配列（最大 1,000 件でリング制限しメモリ肥大化を防止） |
| `ssrHtml` | `string \| null` | - | P4 疑似 SSR で生成された生 HTML 文字列 |
| `currentRoute` | `string` | - | P4 仮想アドレスバーの現在パス（既定 `'/'`） |
| `pseudoApiLogs` | `PseudoApiLog[]` | ○ | P4 疑似 `/api/*` 呼び出し履歴 |

**状態遷移（`ExecutionSession.status`）**:
```text
idle -> compiling -> running -> completed | error | timed_out | stopped
                  \-> error (コンパイルエラー時)
```
- `stopped` / `timed_out` に遷移した瞬間、対象 `iframe` を DOM から破棄し、同じ `runId` の後続メッセージをすべて破棄する。

### 2.4 `ConsoleEntry`（コンソール出力エントリ）

| フィールド | 型 | 必須 | 説明 |
| :--- | :--- | :---: | :--- |
| `id` | `string` | ○ | エントリ ID |
| `level` | `'log' \| 'warn' \| 'error' \| 'table' \| 'runtime-error' \| 'system'` | ○ | 出力種別 |
| `timestamp` | `number` | ○ | 発生時刻（ms） |
| `args` | `SerializedValue[]` | ○ | 循環参照を安全に処理済みの構造化値配列 |
| `stack` | `string \| null` | - | 例外時のスタックトレース |

### 2.5 `AiProviderConfig`（AI プロバイダ設定）
保持先: 非機密フィールドは `localStorage`（`ts-playground:prefs:v1`）、`apiKey` は `secretStorageMode` に応じて `localStorage`（`ts-playground:secrets:`）またはメモリ `Map` のみ。

| フィールド | 型 | 必須 | 説明・バリデーションルール |
| :--- | :--- | :---: | :--- |
| `providerId` | `'gemini' \| 'openai' \| 'anthropic' \| 'openai-compatible' \| 'browser-local'` | ○ | 利用プロバイダ種別 |
| `baseUrl` | `string` | - | 外部 API エンドポイント（`browser-local` では未使用）。`http://` または `https://` 必須 |
| `model` | `string` | ○ | モデル識別子（例：`gemini-2.5-flash`, `gpt-4o-mini`, `claude-sonnet-4-20250514`, `qwen2.5-coder:7b`, ブラウザ内モデル ID） |
| `secretStorageMode` | `'persistent' \| 'session'` | ○ | API キー保持モード（既定 `'session'` またはユーザー選択） |
| `browserModelStatus` | `'not_downloaded' \| 'downloading' \| 'ready' \| 'error'` | - | `browser-local` モデルの準備状態 |
| `browserModelProgress` | `number` (`0..100`) | - | ダウンロード進捗率 |
| `browserModelCachedBytes` | `number` | - | Cache API 上の概算使用バイト数 |

**ブラウザ内モデル状態遷移**:
```text
not_downloaded --(ユーザー明示開始)--> downloading --(完了)--> ready
                                         |--(キャンセル)--> not_downloaded
                                         \--(失敗)--> error
ready --(キャッシュ削除)--> not_downloaded
```

### 2.6 `AiConversation` / `AiMessage` / `CodePatchProposal` / `EditorUndoEntry` / `AgentSkill`
保持先: 会話はメモリ、カスタムスキルは IndexedDB（`ts-playground-db` / ストア `skills`, スキーマ `v1`）

- **`AiContextSelection`**: `{ includeCode: boolean; includeConsole: boolean; includeImports: boolean }`
- **`AiMessage`**: `{ id, role: 'user' | 'assistant', content, createdAt, streaming: boolean, targetLabel: string, attachedContext?: AiContextSelection, activeSkillNames?: string[], patches: CodePatchProposal[], error?: AiErrorInfo }`
- **`CodePatchProposal`**: `{ id, filePath: string, language: string, proposedCode: string, applied: boolean }`
- **`EditorUndoEntry`**: `{ id, createdAt, reason: 'ai-patch' | 'git-load', previousFiles: Record<string, string>, targetFile: string }`（AI 適用直前の完全スナップショット。1 クリック Undo で即時復元）
- **`AgentSkill`**: `{ id: string, name: string, description: string, body: string, references?: Record<string, string>, source: 'builtin' | 'user' | 'workspace', enabled: boolean, sourcePath?: string, updatedAt: string }`
  - バリデーション：`name` は小文字英数字・ハイフン・アンダースコア（`/^[a-z0-9][a-z0-9_-]{0,63}$/`）、`description` は 1〜500 文字。優先順位は `workspace` > `user` > `builtin`。

### 2.7 `StaticAnalysisReport`（`rust-core/` 解析結果）
保持先: メモリ（編集デバウンス後に再計算）

| フィールド | 型 | 説明 |
| :--- | :--- | :--- |
| `diagnostics` | `SyntaxDiagnostic[]` | `{ filePath, line, column, endLine, endColumn, message, severity: 'error' \| 'warning' }` |
| `externalPackages` | `DetectedPackage[]` | `{ specifier, packageName, version?, sourceFiles: string[] }`（コメント・文字列誤検出ゼロ） |
| `dependencyEdges` | `DependencyEdge[]` | `{ from: string, to: string, resolved: boolean }`（P4 仮想ファイル間依存） |
| `circularPaths` | `string[][]` | 検出された循環依存パス一覧 |
| `secretFindings` | `SecretFinding[]` | `{ id, filePath, line, column, kind, maskedPreview, rawSpan: [number, number] }` |
| `stats` | `{ lines: number, chars: number, estimatedTokens: number }` | コード統計・概算トークン量 |

### 2.8 `GitLinkMeta` / `GitRemoteConfig` / `GitCommitDraft`（P5）
- **`GitLinkMeta`**（IndexedDB の `Workspace` に保存可能・非機密）：`{ provider: 'github' | 'gitlab' | 'gitea', baseUrl: string, owner: string, repo: string, branch: string, baseCommitSha: string | null, baseFilesSnapshot: Record<string, string> }`
- **`GitTokenRecord`**（`localStorage` 機密領域またはメモリのみ・実行サンドボックスから完全隔離）：`{ provider, token, storageMode: 'persistent' | 'session' }`
- **`GitCommitDraft`**（メモリのみ）：`{ message: string, changes: GitFileChange[], secretFindings: SecretFinding[], acknowledgedSecrets: boolean }`
  - `GitFileChange`: `{ path: string, status: 'added' | 'modified' | 'deleted', before: string, after: string }`
  - バリデーション：`message.trim().length > 0` かつ `changes.length > 0` かつ（シークレット検出時はマスク済みまたは明示確認済み）でない限り Push ボタンを無効化。

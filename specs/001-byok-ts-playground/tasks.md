---

description: "ts-playground 実装タスク一覧（P1〜P6 依存関係順）"
---

# 実装タスク: バックエンド不要・BYOK 型 TypeScript Playground（`ts-playground`）

**入力**: `specs/001-byok-ts-playground/` 配下の設計ドキュメント
**前提ドキュメント**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md), [constitution.md](../../.specify/memory/constitution.md)（v1.3.0）

**テスト方針**: 憲法 IV（実用的なテスト）に基づき、重要ロジック（`esm.sh` import 書き換え、隔離サンドボックス `postMessage` 検証、AI アダプタ＆Agent Skills パーサ、`rust-core/` 全純粋関数、複数ファイル解決＆疑似ルーター、GitHub REST API アダプタ）に単体・契約テストを配置し、UI 仕上げはブラウザ実機確認で検証する。

**構成**: ユーザーストーリー（P1〜P6）単位で独立して実装・検証・リリースできるフェーズ構成。

## 記法: `[ID] [P?] [Story?] 説明と対象ファイルパス`

- **[P]**: 並列実行可能（別ファイルかつ未完了タスクに非依存）
- **[US1]〜[US6]**: [spec.md](./spec.md) のユーザーストーリー 1〜6 との対応
- すべてのタスクに対象ファイルパスを明記

---

## Phase 1: セットアップ（共有基盤）

**目的**: WSL2 / Linux 完結のリポジトリ基盤・Svelte 5 + Tailwind v4 + `shadcn-svelte` プロジェクト初期化

- [X] T001 リポジトリの環境定義・衛生設定として `mise.toml`（Node.js・`pnpm`）、`.gitignore`（`node_modules/`, `dist/`, `target/`, `pkg/`, `.env*`, `tmp/` 除外）、`.gitattributes`（`eol=lf`）を作成する
- [X] T002 [P] AI エージェント向け規約ファイル `AGENTS.md`（Svelte 5 Runes 専用・`sandbox="allow-scripts"` のみ・`COOP`/`COEP` 禁止・英語コード／日本語 `specs/`・`shadcn-svelte` 単一 UI システム）を作成する
- [X] T003 Svelte 5 + Vite + TypeScript（`strict: true`）+ Tailwind CSS v4 + Vitest + `svelte-check` を `package.json`, `tsconfig.json`, `svelte.config.js`, `vite.config.ts`（`VITE_BASE_PATH` サブパス対応）, `index.html`, `src/main.ts` に初期化する
- [X] T004 [P] Tailwind CSS v4 と `shadcn-svelte` テーマトークン（ダーク標準＋ライト切替）を `src/app.css` および `src/lib/utils.ts`（`cn()`）に構築する
- [X] T005 [P] `shadcn-svelte`（`bits-ui`）基本 UI プリミティブ（`button`, `dialog`, `tabs`, `select`, `switch`, `badge`, `tooltip`, `scroll-area`, `context-menu`, `collapsible`, `input`, `textarea`）を `src/lib/components/ui/` に配置する
- [X] T006 [P] `paneforge`, `mode-watcher`, `svelte-sonner`, `@lucide/svelte`, `codemirror` 関連パッケージ（`@codemirror/view`, `@codemirror/state`, `@codemirror/lang-javascript`, `@codemirror/lint`, `@codemirror/theme-one-dark`）を `package.json` へ導入する

---

## Phase 2: 基盤構築（全ユーザーストーリー共通の前提）

**目的**: すべてのユーザーストーリーが共有するドメイン型、ストレージ分離レイヤ、ネスト分割ワークベンチ骨格、CodeMirror 6 境界コンポーネントを整備する

**⚠️ 重要**: 本フェーズ完了後に各ユーザーストーリーの実装へ進む。

- [X] T007 `data-model.md` に準拠する共通ドメイン型とバリデーション関数を `src/lib/types/domain.ts` に定義する（`data-model.md#Workspace.id`, `data-model.md#Workspace.title`, `data-model.md#Workspace.kind`, `data-model.md#Workspace.mode`, `data-model.md#Workspace.entryFile`, `data-model.md#Workspace.files`, `data-model.md#Workspace.createdAt`, `data-model.md#Workspace.updatedAt`, `data-model.md#VirtualFile.path`, `data-model.md#VirtualFile.content`, `data-model.md#VirtualFile.language`, `data-model.md#VirtualFile.readOnly`, `data-model.md#ExecutionSession.runId`, `data-model.md#ExecutionSession.status`, `data-model.md#ExecutionSession.consoleEntries`, `data-model.md#ExecutionSession.currentRoute`, `data-model.md#ExecutionSession.pseudoApiLogs`, `data-model.md#ConsoleEntry.level`, `data-model.md#ConsoleEntry.args`）
- [X] T008 [P] 認証情報（AI API キー・Git PAT）専用の分離ストレージ（`localStorage` プレフィックス `ts-playground:secrets:` とメモリ `Map` の切替）を `src/lib/storage/secrets.ts` に実装する（`data-model.md#AiProviderConfig.secretStorageMode`, `data-model.md#GitTokenRecord.storageMode`）
- [X] T009 [P] 非機密ユーザー設定ストレージ（テーマ・ペイン比率・最小化状態・AI/Git 非機密設定）を `src/lib/storage/prefs.ts` に実装する
- [X] T010 [P] IndexedDB ラッパー（DB 名 `ts-playground-db` v1、`workspaces` および `skills` ストア、プライベートブラウジング時のメモリフォールバック通知付き）を `src/lib/storage/db.ts` に実装する
- [X] T011 [P] CodeMirror 6 を疎結合にラップする `src/lib/components/CodeEditor.svelte`（`contracts/provider-adapters.md` の `CodeEditorProps` 準拠：構文ハイライト、テーマ切替、`Ctrl/Cmd+Enter`・`Ctrl/Cmd+K`、診断フック口）を実装する
- [X] T012 `paneforge` による左右＋中央上下ネスト分割レイアウト（左 `Files`・中央上 `Editor`・中央下 `Output`・右 `AI` すべてのドラッグ伸縮＆最小化／復元対応）、`mode-watcher`、`svelte-sonner` `Toaster` を備えたワークベンチ骨格を `src/lib/state/ui.svelte.ts` および `src/App.svelte` に構築する

**チェックポイント**: 基盤完了 — これ以降、P1（MVP）から順に独立して実装・検証可能。

---

## Phase 3: User Story 1 - TypeScript と npm パッケージの即時・安全実行 (優先度: P1) 🎯 MVP

**ゴール**: ログイン・設定不要で組み込みプリセットおよび自由な TypeScript + npm コードを隔離 `iframe` 内で即実行し、構造化コンソール・描画プレビュー・無限ループ復旧を実現する。

**独立テスト基準**: AI 設定なし・ログインなしで起動し、Zod / `date-fns` / Canvas プリセットを 10 秒以内に実行・確認でき、`sandbox="allow-scripts"` のみで `localStorage` 読み取りが 100% 遮断され、`while (true) {}` から 3 秒以内に Stop / Reset 復旧できること。

### テスト（User Story 1）

- [X] T013 [P] [US1] bare npm `import` の `https://esm.sh/` 書き換え（バージョン指定・Scoped package・相対パスおよび HTTP URL 維持）の単体テストを `src/tests/compiler-imports.test.ts` に作成する
- [X] T014 [P] [US1] 隔離サンドボックス契約（`sandbox="allow-scripts"` のみ、`runId` ノンス検証、循環参照・深度制限シリアライズ、タイムアウト／停止後の遅延メッセージ破棄）の単体テストを `src/tests/sandbox-protocol.test.ts` に作成する

### 実装（User Story 1）

- [X] T015 [P] [US1] bare npm specifier を `https://esm.sh/<specifier>` へ解決するユーティリティを `src/lib/compiler/import-rewrite.ts` に実装する
- [X] T016 [P] [US1] `contracts/sandbox-protocol.md` 準拠の安全シリアライザ（循環参照 `[Circular]`・最大深度 6・最大文字列長制限）を `src/lib/sandbox/serializer.ts` に実装する
- [X] T017 [P] [US1] P1 組み込みプリセット（Zod スキーマ検証、`date-fns` 日付処理、非同期処理と型、Canvas グラフィックス描画）を `src/lib/presets/p1-presets.ts` に作成する
- [X] T018 [US1] `esbuild-wasm` 非同期初期化と仮想 FS プラグインを備えた Web Worker バンドラを `src/lib/compiler/esbuild.worker.ts` および `src/lib/compiler/compiler-service.ts` に実装する（T015 に依存）
- [X] T019 [US1] 隔離 `<iframe sandbox="allow-scripts">` ランナー（`runId` 検証、`console.log`/`warn`/`error`/`table`・`onerror`・`unhandledrejection` 捕捉、10 秒タイムアウト、手動 Stop / Reset 即時破棄）を `src/lib/sandbox/harness.ts` および `src/lib/sandbox/runner.ts` に実装する（T016 に依存）
- [X] T020 [US1] Svelte 5 Runes によるワークスペース状態（単一ファイル初期化・プリセット切替）および実行状態ストア（`data-model.md#ExecutionSession.status`, `data-model.md#ExecutionSession.consoleEntries` の上限 1,000 件リング制限）を `src/lib/state/workspace.svelte.ts` および `src/lib/state/execution.svelte.ts` に実装する（T017, T018, T019 に依存）
- [X] T021 [P] [US1] 上部ヘッダー（プリセット選択、Run / Stop・Reset ボタン、各ペイン最小化復帰トグル）を `src/lib/components/HeaderBar.svelte` に実装する
- [X] T022 [P] [US1] 下段出力パネル（`Console` タブの構造化ログ・エラー・テーブル表示と `Preview` タブの隔離 `iframe` ホスト、最小化ボタン、Clear ボタン）を `src/lib/components/OutputPanel.svelte` に実装する
- [X] T023 [US1] `HeaderBar.svelte`, `CodeEditor.svelte`, `OutputPanel.svelte` を `src/App.svelte` に統合し、`Ctrl/Cmd+Enter` 実行・初回プリセット自動ロード・外部パッケージ失敗時の局所化エラー表示を接続する（T020, T021, T022 に依存）

**チェックポイント**: Phase 3 完了時点で P1 MVP が単独動作・検証可能（`pnpm check`, `pnpm test`, `pnpm build`、ブラウザで隔離性・無限ループ復旧を確認）。

---

## Phase 4: User Story 2 - BYOK・ブラウザ内実行 AI アシスタント & Agent Skills (優先度: P2)

**ゴール**: クラウド BYOK・ローカル AI サーバー（Ollama 等）・`COOP`/`COEP` 非依存のブラウザ内実行 LLM と、Agent Skills（`SKILL.md`）による段階的開示、コンテキスト選択、ストリーミング回答、明示 Apply＋1 クリック Undo を実装する。

**独立テスト基準**: クラウド BYOK / ローカル Ollama / ブラウザ内 LLM のいずれかでエラー修正を依頼し、送信先表示・`/<skill-name>` 段階的展開・ストリーミング停止・明示 Apply・1 クリック Undo・ブラウザ内モデルのダウンロード進捗／キャッシュ削除・通信障害時の TS 実行継続を確認できること。

### テスト（User Story 2）

- [X] T024 [P] [US2] AI プロバイダアダプタ契約（SSE ストリーム解析、認証／CORS［Ollama `OLLAMA_ORIGINS` ヒント］／レート制限／中断エラー分類）の単体テストを `src/tests/ai-adapters.test.ts` に作成する
- [X] T025 [P] [US2] Agent Skills パーサ＆レジストリ（YAML フロントマター解析、`name`/`description` バリデーション、Progressive Disclosure プロンプト合成、コードブロック抽出）の単体テストを `src/tests/agent-skills.test.ts` に作成する

### 実装（User Story 2）

- [X] T026 [P] [US2] `contracts/provider-adapters.md` 準拠の AI アダプタ型・エラー分類・`AiProviderConfig` バリデーションを `src/lib/ai/types.ts` および `src/lib/ai/errors.ts` に実装する（`data-model.md#AiProviderConfig.providerId`, `data-model.md#AiProviderConfig.baseUrl`, `data-model.md#AiProviderConfig.model`, `data-model.md#AiProviderConfig.secretStorageMode`, `data-model.md#AiProviderConfig.browserModelStatus`, `data-model.md#AiProviderConfig.browserModelProgress`）
- [X] T027 [P] [US2] Google Gemini・OpenAI・Anthropic・OpenAI 互換カスタム（OpenRouter / Groq / ローカル Ollama `http://localhost:11434/v1` / LM Studio）の直接ストリーミングアダプタを `src/lib/ai/providers/gemini.ts`, `src/lib/ai/providers/openai.ts`, `src/lib/ai/providers/anthropic.ts`, `src/lib/ai/providers/openai-compatible.ts` に実装する（T026 に依存）
- [X] T028 [P] [US2] `@huggingface/transformers` v3 専用 Web Worker によるブラウザ内実行 LLM アダプタ（WebGPU 優先＋`numThreads = 1` シングルスレッド Wasm フォールバック、`COOP`/`COEP` 非依存、明示ダウンロード進捗＆キャンセル、Cache API 容量取得＆削除）を `src/lib/ai/providers/browser-local.worker.ts` および `src/lib/ai/providers/browser-local.ts` に実装する（T026 に依存）
- [X] T029 [P] [US2] Agent Skills エンジン（YAML フロントマター解析、組み込みスキル `explain` / `fix-error` / `stronger-types` / `library-example`、IndexedDB ユーザーカスタムスキル管理、`/<skill-name>` 段階的開示プロンプト合成、`scripts/` 自動実行禁止）を `src/lib/ai/skills/parser.ts`, `src/lib/ai/skills/builtin-skills.ts`, `src/lib/ai/skills/registry.ts` に実装する（`data-model.md#AgentSkill.name`, `data-model.md#AgentSkill.description`, `data-model.md#AgentSkill.source`, `data-model.md#AgentSkill.enabled`）
- [X] T030 [P] [US2] AI 応答 Markdown からのコードブロック抽出および Undo スナップショット管理を `src/lib/ai/patch-extractor.ts` に実装する（`data-model.md#EditorUndoEntry.reason`, `data-model.md#EditorUndoEntry.previousFiles`, `data-model.md#EditorUndoEntry.targetFile`）
- [X] T031 [US2] Svelte 5 Runes の AI 会話・設定・コンテキスト選択・適用＆1 クリック Undo ストアを `src/lib/state/ai.svelte.ts` に実装する（T027, T028, T029, T030 に依存）
- [X] T032 [P] [US2] AI 設定モーダル（プロバイダ設定、API キー保持モード選択、ブラウザ内モデル選択・進捗・キャッシュ削除、カスタム Agent Skills CRUD タブ）を `src/lib/components/AiSettingsDialog.svelte` に実装する
- [X] T033 [P] [US2] 右ペイン `AI Assistant` パネル（送信先／外部送信なしバッジ、コンテキスト添付ピル、スキルチップ＆`/` 補完、ストリーミング応答と中断ボタン、明示的 Apply / Apply & Run ボタン、適用時 `svelte-sonner` 1 クリック Undo トースト）を `src/lib/components/AiPanel.svelte` に実装する
- [X] T034 [US2] `AiPanel.svelte` と `AiSettingsDialog.svelte` を `src/App.svelte` および `HeaderBar.svelte` へ統合する（T031, T032, T033 に依存）

**チェックポイント**: P1 + P2 が独立検証可能（Ollama / クラウド BYOK / ブラウザ内 LLM + Agent Skills + 明示 Apply & Undo）。

---

## Phase 5: User Story 3 - `rust-core/`（`oxc` AST 静的解析・シークレット漏洩ガード）・差分プレビュー・ローカルスニペット管理 (優先度: P3)

**ゴール**: 自前 Rust Wasm（`rust-core/` + `oxc_parser`）によるリアルタイム構文エラー診断・精密な依存グラフ／循環参照解析・AI/Git 送信前シークレット漏洩ガード・コード統計／概算トークン、AI 適用前差分プレビュー、および IndexedDB ローカルスニペット保存を実装する。

**独立テスト基準**: `cargo test`・`cargo clippy -- -D warnings`・`wasm-pack build` が通過し、実行前の構文エラー波線表示、コメント内疑似 `import` 誤検出 0%、代表シークレット形式 100% 事前警告＆マスク送信、AI 提案の行単位差分プレビュー、スニペット保存・再読込・削除が確認できること。

### 実装とテスト: Rust Wasm コア（`rust-core/`）

- [X] T035 [US3] `rust-core/Cargo.toml`（`crate-type = ["cdylib", "rlib"]`, `oxc_allocator`, `oxc_parser`, `oxc_ast`, `oxc_span`, `wasm-bindgen`, `serde`, `serde-wasm-bindgen`）および `rust-toolchain.toml`（`wasm32-unknown-unknown` ターゲット宣言）を作成する
- [X] T036 [P] [US3] `oxc_parser` による TS/TSX/JS/JSX 構文診断モジュールと `cargo test` ユニットテストを `rust-core/src/diagnostics.rs` に実装する
- [X] T037 [P] [US3] AST ベースの外部 npm パッケージ抽出（コメント・文字列誤検出ゼロ）と仮想ファイル間依存グラフ・DFS 循環参照検出モジュールおよび `cargo test` を `rust-core/src/deps.rs` に実装する
- [X] T038 [P] [US3] AST 文字列・テンプレートリテラル走査＋代表パターン＋シャノンエントロピーによるシークレット検出および `mask_secrets` 実装・`cargo test` を `rust-core/src/secrets.rs` に実装する
- [X] T039 [P] [US3] 行数・文字数・ASCII/CJK/記号比率ベースの概算トークン算出モジュールと `cargo test` を `rust-core/src/stats.rs` に実装する
- [X] T040 [US3] `contracts/rust-core-wasm.md` 準拠の `wasm-bindgen` エクスポート（`analyze_workspace`, `scan_secrets`, `mask_secrets`）を `rust-core/src/lib.rs` に実装し、`cargo test`・`cargo clippy -- -D warnings`・`wasm-pack build rust-core --target web --out-dir ../src/lib/wasm/pkg` の通過を確認する（T036, T037, T038, T039 に依存）

### 実装とテスト: TypeScript 連携・差分・スニペット UI

- [X] T041 [P] [US3] 行単位 diff ユーティリティ（`diff` パッケージ）およびシークレットガード送信前ゲートの単体テストを `src/tests/analysis-diff.test.ts` に作成する
- [X] T042 [P] [US3] `rust-core` Wasm 非同期ラッパー（読み込み失敗時のグレースフル・フォールバック付き）を `src/lib/analysis/wasm-bridge.ts` に、行単位差分計算を `src/lib/analysis/line-diff.ts` に実装する（T040 に依存）
- [X] T043 [US3] 編集デバウンス解析ストアを `src/lib/state/analysis.svelte.ts` に実装し、`CodeEditor.svelte`（`@codemirror/lint` リアルタイム波線診断）とステータスバー（行数・文字数・検出パッケージ・概算トークン・シークレット警告バッジ）および `OutputPanel.svelte` の `Problems` タブへ接続する（T042 に依存）
- [X] T044 [P] [US3] AI パッチ適用前の行単位差分プレビューモーダルを `src/lib/components/DiffPreviewDialog.svelte` に実装し、`AiPanel.svelte` の `Preview Diff` から起動できるよう接続する（T042 に依存）
- [X] T045 [P] [US3] AI 送信前シークレット漏洩警告モーダル（`Mask & Send` / `Cancel` / `Send Anyway`）を `src/lib/components/SecretGuardDialog.svelte` に実装し、`src/lib/state/ai.svelte.ts` の送信前ゲートへ組み込む（T042 に依存）
- [X] T046 [US3] IndexedDB へのローカルスニペット保存・一覧・検索・再読込・削除および作業中ドラフト自動保存／起動時復元を `src/lib/state/workspace.svelte.ts` と `src/lib/components/SnippetsDialog.svelte` に実装する

**チェックポイント**: P1 + P2 + P3 が独立検証可能（Rust Wasm `oxc` 解析・シークレットガード・行差分・スニペット永続化）。

---

## Phase 6: User Story 4 - マルチファイル・UI フレームワーク（React / Vue / Svelte）・ブラウザ内疑似 SSR / API (優先度: P4)

**ゴール**: 仮想ファイルツリー（`shadcn-svelte-extras` `TreeView`）による複数ファイル編集、React / Vue / Svelte＋関連クライアント npm ライブラリの遅延コンパイル実行、および隔離 `iframe` 内完結の疑似 SSR（生成 HTML 表示＋Hydration）・疑似 API ルート（`/api/*`）・仮想アドレスバー遷移を実装する。

**独立テスト基準**: React / Vue / Svelte プリセットで複数ファイル間 `import` と関連 npm パッケージが動作し、疑似フルスタックプリセットで仮想ルート遷移・`SSR HTML` タブ表示＋Hydration・`/api/*` GET/POST レスポンス・ワークスペース内 `.agents/skills/*/SKILL.md` 自動検出・循環依存検出が隔離環境内のみで完結すること。

### テスト（User Story 4）

- [X] T047 [P] [US4] 仮想マルチファイル解決（相対パス・拡張子補完・CSS 抽出・Node.js 固有モジュール拒否案内）およびワークスペース内 `.agents/skills/*/SKILL.md`・`AGENTS.md` 自動検出の単体テストを `src/tests/multifile-compiler.test.ts` に作成する
- [X] T048 [P] [US4] 疑似 API ルーター（静的パス・動的パラメータ `/api/users/[id]`・メソッド振り分け・404/500 レスポンス）および疑似ページルーティングの単体テストを `src/tests/pseudo-router.test.ts` に作成する

### 実装（User Story 4）

- [X] T049 [P] [US4] 遅延ロード型 Vue SFC コンパイラ（`@vue/compiler-sfc`）を `src/lib/compiler/vue-loader.ts` に、遅延ロード型 Svelte 5 コンパイラ（`svelte/compiler` の `client` / `server` 両モード対応）を `src/lib/compiler/svelte-loader.ts` に実装する
- [X] T050 [US4] `src/lib/compiler/esbuild.worker.ts` を複数ファイル仮想 FS・拡張子補完・CSS 抽出・`.vue`/`.svelte` 遅延前処理・Node.js 固有モジュール（`node:fs` 等）未対応エラー案内に拡張する（T049 に依存）
- [X] T051 [P] [US4] 隔離 `iframe` 内専用の疑似 API ルーター（`window.fetch` フック・`/api/*` 動的ルート解決・`pseudo-api-log` イベント送信）を `src/lib/sandbox/pseudo-api.ts` に実装する
- [X] T052 [P] [US4] 隔離 `iframe` 内専用の疑似 SSR＆仮想ルーティングハーネス（React `renderToString` + `hydrateRoot` / Vue `vue/server-renderer` / Svelte `server` render + `hydrate`、`ssr-output` イベント送信、`navigate` メッセージ受信）を `src/lib/sandbox/pseudo-ssr.ts` に実装し、`src/lib/sandbox/harness.ts`・`src/lib/sandbox/runner.ts` へ統合する（T051 に依存）
- [X] T053 [US4] `src/lib/state/workspace.svelte.ts` に複数ファイル操作（作成・リネーム・削除・切替・モード切替）とワークスペース内 `.agents/skills/*/SKILL.md`・`AGENTS.md` 自動検出の `src/lib/ai/skills/registry.ts` 連携を実装する
- [X] T054 [P] [US4] P4 組み込みプリセット（React + Zustand 複数ファイル、Vue SFC + Pinia、Svelte 5 Runes 複数ファイル、疑似フルスタック SSR + `/api/items` CRUD）を `src/lib/presets/p4-presets.ts` に作成し、`SnippetsDialog.svelte` へ統合する
- [X] T055 [P] [US4] `shadcn-svelte-extras` の `TreeView` コンポーネントを `src/lib/components/ui/tree-view/` へ配置し、左ペイン `src/lib/components/FileExplorer.svelte`（フォルダ階層・`ContextMenu` 新規／リネーム／削除・`oxc` エラー件数バッジ・`ScrollArea`・最小化ボタン）および `src/lib/components/EditorTabs.svelte` を実装する
- [X] T056 [US4] `OutputPanel.svelte` に仮想アドレスバー、`SSR HTML` タブ、`API Log` タブ、および `Problems` タブ内の複数ファイル依存グラフ＆循環依存警告表示を追加し、`FileExplorer.svelte`・`EditorTabs.svelte` を `src/App.svelte` に統合する（T050, T052, T053, T055 に依存）

**チェックポイント**: P4 が独立検証可能（マルチファイル＋React / Vue / Svelte＋隔離内疑似 SSR/API＋`.agents/skills/` 自動検出）。

---

## Phase 7: User Story 5 - ゼロバックエンド Git 連携（方式 A：公式 REST API 直接接続） (優先度: P5)

**ゴール**: 中継サーバーなしでユーザー自身の個人アクセストークン（BYOT）により GitHub（標準）および GitLab / Gitea・Forgejo（拡張可能アダプタ）からブランチ読み込み、差分＋シークレット漏洩ガード確認、競合検知付きの複数ファイル 1 コミット Push を実現する。

**独立テスト基準**: テスト用 GitHub リポジトリと Fine-grained PAT で Load → 複数ファイル編集 → 差分確認・シークレットガード確認 → 明示的 Commit & Push が 30 秒以内に 1 コミットで反映され、リモート先行更新時はローカル編集を壊さず競合エラーを通知すること。

### テスト（User Story 5）

- [X] T057 [P] [US5] GitHub REST API アダプタ（`loadBranch`、`baseCommitSha` 不一致による競合検知、複数ファイル 1 コミット `commitAndPush`、権限不足・認証失敗エラー分類）と差分抽出の単体テストを `src/tests/git-github-adapter.test.ts` に作成する

### 実装（User Story 5）

- [X] T058 [P] [US5] `contracts/provider-adapters.md` 準拠の Git アダプタ型および基準スナップショットからの変更ファイル差分抽出（`added` / `modified` / `deleted`）を `src/lib/git/types.ts` および `src/lib/git/diff-changes.ts` に実装する（`data-model.md#GitLinkMeta.provider`, `data-model.md#GitLinkMeta.baseCommitSha`, `data-model.md#GitLinkMeta.baseFilesSnapshot`, `data-model.md#GitCommitDraft.changes`）
- [X] T059 [P] [US5] GitHub REST API（Git Data API: `git/ref` → `git/trees?recursive=1` → `git/blobs` → `git/trees` → `git/commits` → `PATCH git/refs`＋先行更新競合検知）標準アダプタを `src/lib/git/providers/github.ts` に実装する（T058 に依存）
- [X] T060 [P] [US5] GitLab REST API（Commits API）および Gitea / Forgejo 互換アダプタを `src/lib/git/providers/gitlab.ts` および `src/lib/git/providers/gitea.ts` に実装する（T058 に依存）
- [X] T061 [US5] Svelte 5 Runes の Git 連携・コミットドラフトストア（`secrets.ts` 経由の隔離トークン管理、`GitCommitDraft` 送信ゲート検証、非破壊エラー処理、変更ステータス算出）を `src/lib/state/git.svelte.ts` に実装する（`data-model.md#GitTokenRecord.storageMode`, `data-model.md#GitCommitDraft.message`, `data-model.md#GitCommitDraft.secretFindings`, `data-model.md#GitCommitDraft.acknowledgedSecrets`）（T059, T060 に依存）
- [X] T062 [US5] `src/lib/components/GitSyncDialog.svelte`（Connection Settings タブ［Fine-grained PAT 推奨案内・保持モード選択］＋ Commit & Push タブ［変更ファイル一覧・行単位差分・`rust-core` シークレット漏洩警告＆マスク・コミットメッセージ・明示 Load / Push 操作］）を実装し、`HeaderBar.svelte` および `FileExplorer.svelte`（`M`/`A`/`D` バッジ）へ統合する（T061 に依存）

**チェックポイント**: P5 が独立検証可能（ゼロバックエンド Git 読み込み・差分＆シークレット確認・1 コミット Push・競合保護）。

---

## Phase 8: User Story 6 - 快適な開発ツール操作性と表示カスタマイズ (優先度: P6)

**ゴール**: ダーク／ライトテーマ永続化と CodeMirror 同期、全ペイン比率＆最小化状態の永続化、狭幅レスポンシブ切替、グローバルキーボードショートカット、英語 UI 文言統一を仕上げる。

**独立テスト基準**: テーマ切替とリロード維持、全 4 ペインの伸縮・最小化／復元維持、狭幅画面でのタブ切替操作、`Ctrl/Cmd+Enter`・`Ctrl/Cmd+K` の動作、および全 UI ラベル・エラー文言の英語統一が確認できること。

### 実装（User Story 6）

- [X] T063 [P] [US6] `mode-watcher` によるダーク（標準）／ライト切替ボタンと `CodeEditor.svelte` のテーマ同期・永続化を `src/lib/components/HeaderBar.svelte` および `src/lib/components/CodeEditor.svelte` に仕上げる
- [X] T064 [P] [US6] `paneforge` 各ペイン（左 `Files`・中央上 `Editor`・中央下 `Output`・右 `AI`）の比率・最小化状態の `src/lib/storage/prefs.ts` 永続化および狭幅ビューポート時のモバイルタブ切替 UI を `src/lib/state/ui.svelte.ts` および `src/App.svelte` に実装する
- [X] T065 [P] [US6] グローバルキーボードショートカット（`Ctrl/Cmd+Enter` 実行、`Ctrl/Cmd+K` AI 入力欄フォーカス、`Escape` モーダル／ストリーム中断）を `src/lib/utils/shortcuts.ts` に実装して `src/App.svelte` へ接続する
- [X] T066 [US6] 全 UI ラベル・ツールチップ・トースト・エラーメッセージの英語統一（`FR-021`）とアクセシビリティ属性（`aria-label`・キーボードフォーカス順）を `src/lib/components/` 全体で監査・整備する

**チェックポイント**: P1〜P6 全ユーザーストーリーが動作・操作性ともに完成。

---

## Phase 9: 仕上げ・CI/CD・公開準備（横断的品質ゲート）

**目的**: GitHub Actions 自動検証＆GitHub Pages デプロイ、ドキュメント同期、セキュリティ＆ストレージ最終検証

- [X] T067 [P] GitHub Actions ワークフロー（`cargo test`, `cargo clippy -- -D warnings`, `wasm-pack build`, `pnpm check`, `pnpm test`, `VITE_BASE_PATH=/ts-playground/ pnpm build`, GitHub Pages 自動デプロイ）を `.github/workflows/deploy.yml` に作成する
- [X] T068 [P] OpenGraph メタタグ・ページタイトル・ファビコンを `index.html` および `public/` に追加する
- [X] T069 [P] 実装済み P1〜P6 の機能・構成に合わせて `DESIGN.md`, `README.md`（英語）, `README.ja.md`（日本語）を同期更新し、参考用の一時ディレクトリ `tmp/` を整理する
- [X] T070 [quickstart.md](./quickstart.md) の全検証手順（`svelte-check` 警告 0、`pnpm test`、`cargo test`、`cargo clippy -- -D warnings`、サブパス `VITE_BASE_PATH=/ts-playground/ pnpm build` プレビュー、隔離 `iframe` の `allow-same-origin` 不在確認、リポジトリ内シークレット 0 件確認）を実行して最終合格を確認する

---

## 依存関係と実行順序

### フェーズ依存関係

- **Phase 1（セットアップ）**: 依存なし — 即時開始可能
- **Phase 2（基盤構築）**: Phase 1 完了に依存 — 全ユーザーストーリーの前提
- **Phase 3（US1 / P1・MVP）**: Phase 2 完了に依存
- **Phase 4（US2 / P2）**: Phase 2 完了に依存（US1 のエディタ・コンソール出力と接続して検証）
- **Phase 5（US3 / P3）**: Phase 2 完了に依存（US1 エディタ診断・US2 AI 送信前ガード＆差分プレビューと統合）
- **Phase 6（US4 / P4）**: US1（コンパイラ／サンドボックス）および US3（`oxc` 依存グラフ）の基盤拡張として Phase 3・5 完了後に着手
- **Phase 7（US5 / P5）**: US3（差分・シークレットガード）および US4（マルチファイル）の成果物を活かして Phase 5・6 完了後に着手
- **Phase 8（US6 / P6）**: 全主要 UI パネルが揃った Phase 7 完了後に最終調整
- **Phase 9（仕上げ・CI/CD）**: Phase 8 完了後に実施

### 並列実行例

```bash
# Phase 1（セットアップ）の並列実行例:
T002 (AGENTS.md) || T004 (Tailwind v4 tokens) || T005 (shadcn-svelte UI) || T006 (paneforge/codemirror)

# Phase 3（US1 / P1 MVP）の並列実行例:
T013 (import-rewrite test) || T014 (sandbox-protocol test)
T015 (import-rewrite.ts)   || T016 (serializer.ts) || T017 (p1-presets.ts)

# Phase 5（US3 / P3 rust-core）の並列実行例:
T036 (diagnostics.rs) || T037 (deps.rs) || T038 (secrets.rs) || T039 (stats.rs)
```

---

## 実装戦略

### 1. MVP ファースト（Phase 1 → Phase 2 → Phase 3 / US1）
1. Phase 1（セットアップ）＋ Phase 2（基盤構築）を完了
2. Phase 3（US1: TypeScript + npm 実行・隔離・復旧・上下分割レイアウト）を実装
3. **検証ゲート**: `pnpm check`, `pnpm test`, `pnpm build` とブラウザ隔離／無限ループ復旧テストを通過させて MVP を確定

### 2. 段階的インクリメンタルデリバリー（US2 → US6）
- **増分 2（US2）**: BYOK + ローカル Ollama + ブラウザ内 LLM + Agent Skills + 明示 Apply / Undo
- **増分 3（US3）**: `rust-core/`（`oxc` AST 診断・シークレット漏洩ガード・依存解析）+ 差分プレビュー + IndexedDB スニペット
- **増分 4（US4）**: `TreeView` マルチファイル + React / Vue / Svelte + 隔離内疑似 SSR / API
- **増分 5（US5）**: GitHub 等へのゼロバックエンド直接 Commit & Push + 競合検知
- **増分 6（US6 + Phase 9）**: テーマ・永続レイアウト・ショートカット・GitHub Actions 自動公開・日英ドキュメント同期

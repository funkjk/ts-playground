# 実装計画: バックエンド不要・BYOK 型 TypeScript Playground（`ts-playground`）

**ブランチ**: `001-byok-ts-playground` | **作成日**: 2026-12-19 | **仕様書**: [spec.md](./spec.md)

**備考**: 本計画は `/speckit-plan` ワークフローにより生成され、[constitution.md](../../.specify/memory/constitution.md)（v1.2.0）および [research.md](./research.md) に基づいて P1〜P6 の段階的実装アーキテクチャを定義する。

## 概要

100% クライアントサイド（GitHub Pages 静的配信・ゼロバックエンド）で動作する TypeScript＋マルチフレームワーク Playground を、**Svelte 5（Runes）+ TypeScript（`strict: true`）+ Vite + Tailwind CSS v4 + `shadcn-svelte`（`bits-ui` / `paneforge` / `mode-watcher` / `svelte-sonner` / `@lucide/svelte`）+ CodeMirror 6**、**`esbuild-wasm` 仮想 FS バンドラ（＋遅延ロードの `@vue/compiler-sfc` / `svelte/compiler`）**、および **`rust-core/`（`oxc` AST 静的解析・シークレット漏洩ガード・依存グラフ）** で構築する。  
AI 支援はクラウド BYOK・ローカル AI サーバー（Ollama 等）・`COOP`/`COEP` 非依存のブラウザ内実行 LLM（Transformers.js v3）を統一アダプタで支え、Git 連携は方式 A（GitHub 等の公式 REST API へのブラウザ直接接続・BYOT）で実現する。

## 技術コンテキスト

**言語 / バージョン**: TypeScript 5.x（`strict: true`）、Svelte 5（Runes 専用）、Rust 1.8x+（Edition 2021、`wasm32-unknown-unknown`、P3 以降）

**主要依存関係**:
- UI / スタイリング / ビルド: `svelte@5`, `vite`, `@sveltejs/vite-plugin-svelte`, `tailwindcss@4`, `@tailwindcss/vite`, `shadcn-svelte`（`bits-ui`, `tailwind-variants`, `clsx`, `tailwind-merge`）, `shadcn-svelte-extras`（`TreeView` ファイルツリー＋`ContextMenu` / `ScrollArea` / `Badge` 連携）, `paneforge`（左右＋中央上下ネストのリサイズ可能・最小化可能スプリットペイン）, `mode-watcher`（ダーク／ライトテーマ）, `svelte-sonner`（トースト＆Undo 通知）, `@lucide/svelte`（アイコン）, `codemirror`（`@codemirror/view`, `@codemirror/state`, `@codemirror/lang-javascript`, `@codemirror/lint`, `@codemirror/theme-one-dark`）
- ブラウザ内ビルド＆フレームワーク実行: `esbuild-wasm`（Web Worker 常駐）、遅延ロードの `@vue/compiler-sfc`・`svelte/compiler`（P4）
- 差分表示: `diff`（軽量行単位 diff、P3・P5）
- ブラウザ内 LLM（P2）: `@huggingface/transformers`（v3・専用 Web Worker・WebGPU 優先＋`numThreads = 1` Wasm フォールバック）
- 自前 Rust Wasm（P3）: `oxc_allocator`, `oxc_parser`, `oxc_ast`, `oxc_span`, `wasm-bindgen`, `serde`, `serde-wasm-bindgen`

**ストレージ**:
- ブラウザ内永続ストレージ: IndexedDB（`ts-playground-db`、`workspaces` / 自動保存ドラフト）、`localStorage`（ユーザー設定および永続選択時の認証情報）、メモリ `Map`（セッション限定時の認証情報）、Cache API（ブラウザ内 LLM モデルキャッシュ）

**テスト**:
- フロントエンド: `svelte-check`（警告 0）、`Vitest`（import 書き換え・サンドボックス通信検証・AI/Git アダプタ・diff・シークレット UI ゲート）、ブラウザ実機検証
- Rust（P3 以降）: `cargo test`、`cargo clippy -- -D warnings`、`wasm-pack build --target web`

**ターゲットプラットフォーム**: モダンデスクトップブラウザ（最新版 Chrome / Edge / Firefox / Safari、狭幅画面はレスポンシブ対応）、配信先 GitHub Pages（サブパス対応）、開発＆CI 環境 Linux / WSL2（Ubuntu）

**プロジェクト種別**: 100% クライアントサイド Web アプリケーション（静的 SPA + ブラウザ内 WebAssembly モジュール）

**パフォーマンス目標**:
- 初回訪問から組み込みプリセット実行まで 10 秒以内（`SC-001`）
- パッケージ取得済みの 200 行以下 TS コードで実行から結果表示まで 1 秒以内（`SC-002`）
- 異常コード停止・リセットから 3 秒以内に再実行可能状態へ復旧（`SC-004`）

**制約**:
- 実行 `<iframe>` は `sandbox="allow-scripts"` のみ（`allow-same-origin` 厳禁）
- カスタム HTTP ヘッダ（`COOP` / `COEP`）および `SharedArrayBuffer` / OPFS に非依存
- 外部プロキシサーバー・テレメトリ一切なし
- 開発ツールチェインは WSL2 / Linux 完結（`mise` + `pnpm` + `uvx` + Rust）

**規模 / スコープ**: 個人開発・公開ポートフォリオ規模。6 段階の優先度付きユーザーストーリー（P1〜P6）を独立検証可能なフェーズ単位で段階実装する。

## Constitution Check

*ゲート: Phase 0 調査前および Phase 1 設計後に全 8 原則（v1.2.0）への準拠を検証済み。*

- **I. コスト効率性（個人開発・ゼロバックエンド）**: **PASS** — GitHub Pages 無料静的ホスティング、OSS 依存のみ、BYOK / BYOT（GitHub 無料枠）およびローカル LLM（Ollama / ブラウザ内 LLM）により維持費ゼロ。
- **II. シンプルさ優先（YAGNI と目的ある Wasm 利用）**: **PASS** — URL 圧縮は不採用とし、ビルドは実績ある `esbuild-wasm` を活用、自前 `rust-core/` は `oxc` ベースの AST 解析・シークレット漏洩ガード・依存グラフという高価値領域に限定。Non-Goals（Node.js/POSIX・公式メタフレームワーク CLI）に踏み込まない。
- **III. 個人開発の文脈**: **PASS** — P1〜P6 を独立した MVP 増分として実装・検証する軽量プロセス。
- **IV. 実用的なテスト**: **PASS** — `rust-core/` の全純粋関数は `cargo test` + `cargo clippy -- -D warnings`、TS 側の重要ロジック（import 書き換え・`postMessage` 検証・AI/Git アダプタ）は Vitest、UI 仕上げはブラウザ実機検証でバランスを取る。
- **V. 言語ポリシー**: **PASS** — `specs/` 配下の全設計文書は日本語。実装コード・コメント・コミット・UI ラベル・エラーメッセージ・一次 README は英語とし、`README.ja.md` と同期維持。
- **VI. デザイン一貫性**: **PASS** — Tailwind CSS v4 + `shadcn-svelte`（`bits-ui` / `paneforge` / `mode-watcher` / `svelte-sonner` / `@lucide/svelte`）を単一の標準 UI デザインシステムとして採用し、別系統の UI フレームワークを混在させない。CodeMirror 6 は `CodeEditor.svelte` の背後に疎結合化。
- **VII. セキュリティ境界・障害耐性とクライアント完結性（絶対条件）**: **PASS** — `sandbox="allow-scripts"` のみ（P4 の疑似 SSR・疑似 API も隔離 `iframe` 内で完結）、認証情報は親オリジン限定保持、タイムアウト＆Stop/Reset 復旧、障害の局所化、`COOP`/`COEP` 非依存、AI/Git 送信前のシークレット漏洩ガードを設計に組み込み済み。
- **VIII. AI 支援の可逆性（Human-in-the-Loop）**: **PASS** — AI パッチは自動上書き禁止、明示 Apply＋1 クリック Undo スナップショット＋P3 行単位差分プレビューをデータモデルと契約で保証。

*(Phase 1 設計後の再検証でも違反 0 件。全ゲート PASS)*

## プロジェクト構造

### ドキュメント（本機能）

```text
specs/001-byok-ts-playground/
├── spec.md                       # 機能仕様書（P1〜P6）
├── plan.md                       # 本ファイル（実装計画）
├── research.md                   # Phase 0 技術調査・選定レポート
├── data-model.md                 # Phase 1 データモデル・状態遷移
├── quickstart.md                 # Phase 1 環境構築＆エンドツーエンド検証ガイド
├── checklists/
│   └── requirements.md           # 仕様品質チェックリスト
├── contracts/
│   ├── sandbox-protocol.md       # 親 ↔ 隔離 iframe postMessage 契約
│   ├── rust-core-wasm.md         # rust-core/ Wasm エクスポート契約
│   └── provider-adapters.md      # AI / Git アダプタ & CodeEditor 契約
└── tasks.md                      # /speckit-tasks で生成予定
```

### ソースコード（リポジトリルート）

```text
ts-playground/
├── .github/
│   └── workflows/
│       └── deploy.yml            # CI（cargo test/clippy, wasm-pack, svelte-check, vitest, vite build）& GitHub Pages
├── mise.toml                     # WSL2/Linux 向け Node.js + pnpm バージョン宣言
├── package.json
├── pnpm-lock.yaml
├── svelte.config.js
├── tsconfig.json                 # strict: true
├── vite.config.ts                # サブパス base 対応・Web Worker / Wasm 設定
├── index.html
├── src/
│   ├── main.ts
│   ├── app.css                   # Tailwind CSS v4 (@import "tailwindcss") + shadcn-svelte テーマトークン
│   ├── App.svelte                # ルートレイアウト（paneforge 左右＋中央上下ネスト伸縮＆最小化ペイン・mode-watcher・Toaster・ショートカット）
│   ├── lib/
│   │   ├── utils.ts              # shadcn-svelte 用 cn() ユーティリティ
│   │   ├── state/                # Svelte 5 Runes ストア（workspace, execution, ai, git, ui）
│   │   ├── presets/              # P1（TS/npm）・P4（React/Vue/Svelte/疑似フルスタック）プリセット
│   │   ├── compiler/             # esbuild-wasm Web Worker・仮想 FS プラグイン・esm.sh 解決・Vue/Svelte 遅延ロード
│   │   ├── sandbox/              # 隔離 iframe ランナー・postMessage 検証・タイムアウト/Stop・疑似 SSR/API ハーネス
│   │   ├── ai/                   # AiProviderAdapter 実装群（Gemini/OpenAI/Anthropic/Compat/BrowserLocal Worker）＋ Agent Skills パーサ＆レジストリ
│   │   ├── analysis/             # rust-core Wasm ラッパー（フォールバック付き）・行 diff ユーティリティ
│   │   ├── git/                  # GitProviderAdapter 実装群（GitHub REST API 標準・GitLab/Gitea 拡張枠）
│   │   ├── storage/              # IndexedDB（workspaces）・localStorage/メモリ（secrets/prefs）分離レイヤ
│   │   └── components/
│   │       ├── ui/               # shadcn-svelte / shadcn-svelte-extras コンポーネント群（button, dialog, tabs, context-menu, tree-view 等）
│   │       └── ...               # CodeEditor.svelte（CodeMirror 6 ラッパー）、FileExplorer.svelte、および各機能パネル・モーダル
│   └── tests/                    # Vitest 単体・結合テスト（compiler, sandbox, ai, git, analysis, storage）
└── rust-core/                    # P3 以降: 自前 Rust Wasm クレート（oxc AST 静的解析・シークレットガード・依存グラフ）
    ├── Cargo.toml
    └── src/
        ├── lib.rs                # wasm-bindgen エントリポイント
        ├── diagnostics.rs        # oxc_parser 構文エラー診断
        ├── deps.rs               # AST 依存抽出＆循環参照検出
        ├── secrets.rs            # AST リテラル＋パターン＋エントロピーによるシークレット検出＆マスク
        └── stats.rs              # 行数・文字数・概算トークン算出
```

**構成決定の理由**: 単一リポジトリ内でフロントエンド（`src/`）と自前 Rust Wasm クレート（`rust-core/`）を明確に分離し、P1・P2 の段階では `src/` のみでビルド・動作完結させ、P3 で `rust-core/` を追加しても既存構造を壊さずに統合できるレイアウトを採用する。

## フェーズ別実装マップ（P1〜P6）

| Phase | 対応ストーリー | 主な成果物・検証ゲート |
| :---: | :---: | :--- |
| **Phase 1** | **P1** | `mise.toml`・Svelte 5/Vite/TS + Tailwind v4/`shadcn-svelte`/`paneforge` 基盤、上下分割（上：エディタ、下：コンソール／プレビュー、各伸縮＆最小化対応）の `CodeEditor.svelte`、`esbuild-wasm` Worker＋`esm.sh`、隔離 `<iframe sandbox="allow-scripts">` ランナー、プリセット、タイムアウト＆Stop/Reset、隔離＆import 書き換えテスト |
| **Phase 2** | **P2** | `AiProviderAdapter`（Gemini / OpenAI / Anthropic / OpenAI 互換［Ollama 対応］/ ブラウザ内 Transformers.js Worker）、Agent Skills（`SKILL.md` 組み込み＋ユーザーカスタム管理・`/<skill-name>` 段階的展開）、認証情報ストレージ分離、コンテキスト選択、ストリーミング＆キャンセル、明示 Apply＋1 クリック Undo |
| **Phase 3** | **P3** | `rust-core/`（`oxc` AST 構文診断・依存抽出・シークレット漏洩ガード・統計）、CodeMirror 診断連携、AI 送信前シークレット警告＆マスク、行単位差分プレビュー、IndexedDB スニペット保存・読込・削除 |
| **Phase 4** | **P4** | 仮想ファイルツリー（`TreeView` 作成・切替・リネーム・削除）、ワークスペース内 `.agents/skills/*/SKILL.md`＆`AGENTS.md` 自動検出、React（`.tsx`）/ Vue（`@vue/compiler-sfc`）/ Svelte（`svelte/compiler`）遅延コンパイラ統合、隔離 `iframe` 内疑似 SSR（HTML タブ＋Hydration）＆疑似 API ルーター（`/api/*`）＆仮想アドレスバー、複数ファイル循環依存グラフ表示 |
| **Phase 5** | **P5** | `GitProviderAdapter`（GitHub REST API Git Data API 標準実装・GitLab/Gitea 拡張インターフェース）、リポジトリ読み込み、変更差分＋シークレット漏洩ガード確認、競合検知付き 1 コミット Push |
| **Phase 6** | **P6** | ダーク／ライトテーマ、リサイズ可能ペイン・狭幅レスポンシブ、`Ctrl/Cmd+Enter`・`Ctrl/Cmd+K`、GitHub Actions（`.github/workflows/deploy.yml`）による自動検証＆GitHub Pages デプロイ、`README.md` / `README.ja.md` / `DESIGN.md` 同期 |

## 複雑性トラッキング

Constitution Check において違反項目は発生していないため、特例記録は不要。

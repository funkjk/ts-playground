<!--
Sync Impact Report:
Version change: 1.3.0 → 1.4.0 (allowed opt-in Auto-Apply for AI patches in Principle VIII while preserving default OFF and mandatory 1-click Undo snapshot)
Modified principles:
  - VIII. AI 支援の可逆性（Human-in-the-Loop） (allow opt-in Auto-Apply toggle defaulting to OFF; auto-apply only updates editor without auto-run, and always captures a 1-click Undo snapshot)
Added sections: N/A
Removed sections: N/A
Templates note: Spec Kit v1.5.2 templates read constitution.md dynamically at runtime; no template files modified.
Follow-up TODOs: None
-->

# ts-playground 憲法

## 基本原則

### I. コスト効率性（個人開発・ゼロバックエンド）
このプロジェクトは有料サービスよりも無料・オープンソースツールを優先しなければならない。インフラコストはゼロを維持し、ホスティングは GitHub Pages の静的配信のみを使用する。バックエンドサーバー、ユーザー認証 DB、有料中継プロキシ、独自課金基盤を導入してはならない。AI 機能は Bring Your Own AI（BYOK）方式とし、ユーザー自身の API キーまたはローカル LLM を利用する。理由：個人開発プロジェクトは継続的な維持費・運用負担をゼロに保つべきである。

### II. シンプルさ優先（YAGNI と目的ある Wasm 利用）
過度な設計や早期最適化を避け、明示的に必要とされる機能のみを実装しなければならない。WebAssembly は明確な技術的価値がある箇所（ブラウザ内ビルド／トランスパイル、`rust-core/` による `oxc` ベースの AST 静的解析・リアルタイム構文診断・AI/Git 送信前シークレット漏洩ガード・依存グラフ解析、およびクライアント内推論 LLM）に限定し、「Wasm のための Wasm」を作ってはならない。Non-Goals（POSIX/Node.js ファイルシステムやターミナルのエミュレーション、Next.js/Nuxt/SvelteKit 公式 CLI 基盤の完全再現、大規模モノレポ対応、ネイティブ C/C++ アドオン対応）に踏み込んではならない。理由：軽量さ・起動速度・保守性を両立し、迅速に反復するためである。

### III. 個人開発の文脈
企業レベルのオーバーヘッドは不要である。明示的に必要でない限り、形式的な承認プロセス、過度なドキュメント作成、コンプライアンス手続きを省き、動作するソフトウェアに焦点を当てなければならない。`DESIGN.md` に定義された 4 フェーズ（Phase 1〜4）に沿って、各フェーズ単体で動作・検証可能な MVP を段階的に積み上げる。理由：個人開発は官僚的な制約なしに、迅速な反復と技術的学習を最大化すべきである。

### IV. 実用的なテスト
テストは網羅的であることより実用的かつ十分であることを優先しなければならない。重要なパスと複雑なロジックに焦点を当てる：
- `rust-core/` の純粋関数（AST 構文解析・シークレット検出・依存グラフ抽出等）には必ず `cargo test` によるユニットテストを用意し、`cargo clippy -- -D warnings` を通過させなければならない。
- TypeScript 側の重要ロジック（`esm.sh` への bare import 書き換え、サンドボックス `postMessage` プロトコル、BYOK プロバイダアダプタ等）にはユニットテストを用意する。
- UI の細かい見た目やインタラクションの仕上げには、ブラウザでの手動確認または実機検証を許容し、些細なコードや使い捨てプロトタイプへの過剰なテストは避ける。
理由：品質・セキュリティの要所を確実に守りながら、開発速度とのバランスを取るためである。

### V. 言語ポリシー
`specs/` ディレクトリ配下のすべての仕様書・計画書・タスクリストおよび本憲法は **日本語** で記述されなければならない。一方で、すべての実装コード、コードコメント、コミットメッセージ、UI ラベル、エラーメッセージ、および一次ドキュメント（`README.md`、`DESIGN.md`）は **英語** で記述されなければならない。日本語版 README（`README.ja.md`）は `README.md` と同期を維持し、相互の言語切替リンクを保持しなければならない。理由：仕様検討は日本語で高精度に行いつつ、コードベースと公開ポートフォリオは国際的な可読性を維持するためである。

### VI. デザイン一貫性
開発ツールらしい控えめで視覚的階層の明確な UI（ダークモード標準＋ライトモード切替、リサイズ可能なスプリットペイン、狭いビューポートへのレスポンシブ対応）を一貫して維持しなければならない。UI 構築には **Tailwind CSS v4 + `shadcn-svelte` エコシステム（`bits-ui`、`paneforge`、`mode-watcher`、`svelte-sonner`、`@lucide/svelte`）** を単一の標準デザインシステムとして積極活用し、モーダル・タブ・分割ペイン・トースト等の共通 UI 部品を車輪の再発明で自前実装してはならない。また、別系統の UI フレームワークを混在させてはならない。コードエディタ（標準推奨：CodeMirror 6）は薄い Svelte コンポーネント境界の背後に抽象化し、UI 全体から疎結合に保たなければならない。理由：UI ライブラリの積極活用によりアクセシビリティ・開発速度・統一感を高めつつ、単一デザインシステムで軽量性と保守性を維持するためである。

### VII. セキュリティ境界・障害耐性とクライアント完結性（絶対条件）
本プロジェクトは 100% クライアントサイドで任意コードの実行と BYOK API 通信を扱うため、以下の境界と障害耐性は例外なく厳守されなければならない：
- **厳格なサンドボックス隔離**：ユーザーコードを実行する `<iframe>` は `sandbox="allow-scripts"` のみを使用し、**`allow-same-origin` を決して併用してはならない**。親画面との通信は検証済みの `window.postMessage` のみに限定する。
- **実行の復旧性**：ユーザーコードで無限ループや未処理例外が発生しても、親 UI やエディタを操作不能にせず、実行タイムアウトまたは手動の Stop / Reset Sandbox 操作で確実に復旧できなければならない。
- **障害の局所化（グレースフル・デグラデーション）**：`esm.sh` の通信・解決失敗や BYOK プロバイダの CORS エラー（例：ローカル Ollama の `OLLAMA_ORIGINS` 未設定）・API キー未設定・レート制限が発生しても、エディタ編集や純粋な TypeScript 実行などのコア機能は継続動作しなければならず、原因と対処のヒントを UI 上で明確に提示する。
- **プライバシーファーストと誤送信ガード**：AI API キーおよび Git アクセストークン等の認証情報はブラウザ内（永続保存またはユーザー選択によりセッションメモリのみ）に限定して保持し、外部プロキシやテレメトリへ送信してはならない。送信先と送信対象データを UI 上で明示し、AI 送信および Git Push 前にコード内シークレット漏洩ガードによる警告・マスク選択肢を提供する。
- **GitHub Pages 互換性（ハード制約）**：サブパス配信（Vite の `base` 設定）で正常動作しなければならず、カスタム HTTP レスポンスヘッダ（`COOP` / `COEP`）を前提とする機能（`SharedArrayBuffer` / OPFS 等）に依存してはならない。
- **リポジトリ内シークレット禁止**：API キーや認証情報をコード・設定に含めてはならない。
理由：サンドボックス破りによる API キー漏洩や外部障害・無限ループによる利用不能を防ぎ、GitHub Pages だけで誰でも安全かつ安定して動かせることを構造的に保証するためである。

### VIII. AI 支援の可逆性（Human-in-the-Loop）
AI が生成したコード変更はデフォルトではユーザーの明示操作（Apply）でのみエディタへ反映する。ユーザーが明示的に **Auto-Apply（自動適用）トグル** を有効化した場合に限り、AI 応答完了時の自動上書きを許可する（デフォルト OFF、自動実行 Run は行わない）。明示 Apply・Auto-Apply のいずれの場合も、適用前の全ファイル状態へ即座に戻せる **1 クリック Undo スナップショット** を必ず作成し、差分プレビュー機能も維持しなければならない。理由：デフォルトの安全性を守りつつ高速な反復体験を両立し、意図しない書き換えから即座に復帰できるようにするためである。

## 開発制約

### 技術選択
- **フロントエンド**：Svelte 5（Runes：`$state` / `$derived` / `$effect` / `$props` のみ使用し、Svelte 4 構文を混在させない）+ TypeScript（`strict: true`）+ Vite。
- **Rust / Wasm**：`rust-core/` は `wasm-pack build --target web` + `wasm-bindgen` + `serde-wasm-bindgen` で構築する。
- **オープンソース優先**：よくメンテナンスされている軽量な OSS ライブラリを選び、ベンダーロックインや外部サービス依存を最小化する。
- **ローカル LLM 対応**：BYOK の OpenAI 互換アダプタはローカルエンドポイント（例：Ollama `http://localhost:11434/v1`）でも検証・利用できる設計とする。

### 開発環境とツールチェイン
- **Linux / WSL2 完結**：すべてのランタイム・ビルド・テスト・自動化スクリプトは Linux / WSL2 環境（POSIX bash）内で完結させなければならず、Windows ホストへのランタイム導入や PowerShell スクリプト（`.ps1`）を前提としてはならない（GitHub Actions の Ubuntu ランナーとの一貫性も担保する）。
- **統一ランタイム管理**：Node.js・`pnpm`・Rust 等のツールチェインは `mise` による管理（`mise.toml` でのバージョン宣言）を優先し、`nvm`・`pyenv`・`rbenv` や `apt` による代替ランタイム導入を行わない。
- **パッケージマネージャ**：JS/TS は `pnpm`（またはリポジトリのロックファイルに準拠）、Python 系 CLI（Spec Kit 等）は `uv` / `uvx` を使用し、グローバル `pip install` を行わない。
- **ストレージ衛生**：軽量な依存選定を徹底し、不要なビルド成果物や重複キャッシュを残さない。`.gitignore` で `node_modules/`、`dist/`、`target/`、`pkg/`、`.env*` を除外する。

### コード品質
- `svelte-check` がエラー 0・警告 0 で通過すること（TypeScript `strict: true`）。
- `cargo test` が全件通過し、`cargo clippy -- -D warnings` が警告 0 で通過すること（Phase 3 以降）。
- 明確な必要性なしに過度な抽象化を行わない。

## 開発ワークフロー

### 段階的実装（Phase ベース）
1. `DESIGN.md` のフェーズ計画（Phase 1〜4）を単位として仕様（`specs/`）・計画・タスクを作成する。
2. まず動作する最小構成（MVP）を実装し、必要に応じてリファクタリングする（事前の過度な一般化を行わない）。
3. 機能変更に合わせて `README.md` と `README.ja.md` を同期更新する。
4. GitHub Actions + GitHub Pages で早期にビルド・デプロイ可能性を検証して反復する。

### テスト・検証ゲート
各フェーズ完了時に以下を検証しなければならない：
- **セキュリティ確認**：実行 `<iframe>` が `sandbox="allow-scripts"` のみであり、ユーザーコードから親 DOM や `localStorage` にアクセスできないこと。
- **静的検証**：`svelte-check`、`vite build`（サブパス `base` 込み）、および Phase 3 以降は `cargo test`、`cargo clippy -- -D warnings`、`wasm-pack build` が通過すること。
- **実機確認**：ブラウザ上で TypeScript 実行・`esm.sh` import・コンソール出力・Stop / Reset Sandbox 復旧（Phase 2 以降は BYOK / ローカル Ollama 接続・エラー表示・AI パッチ適用と Undo）が意図どおり動作すること。

## ガバナンス

この憲法は `ts-playground` におけるすべての開発・設計・レビュー判断を導き、他の慣行に優先する。原則が競合する場合は、**VII. セキュリティ境界・障害耐性とクライアント完結性** と **VIII. AI 支援の可逆性** を最優先とし、次に **I. コスト効率性** と **II. シンプルさ優先** を優先する。

### 改訂とバージョニング
- 憲法の修正は本ファイル（`.specify/memory/constitution.md`）の更新と、セマンティックバージョニングによる版数更新を必要とする：
  - **MAJOR**：後方互換性のない原則の削除または再定義
  - **MINOR**：新原則・セクションの追加、または指針の大幅な拡充
  - **PATCH**：表現の明確化、誤字修正、意味を変えない微調整
- すべての機能仕様（`specs/*/spec.md`）および実装計画（`specs/*/plan.md`）は、Constitution Check において本憲法への準拠を検証しなければならず、やむを得ない逸脱は Complexity Tracking に根拠を明記する。

**バージョン**: 1.4.0 | **制定日**: 2026-12-19 | **最終修正日**: 2026-12-20

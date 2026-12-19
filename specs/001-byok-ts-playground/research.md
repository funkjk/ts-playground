# 技術調査・選定レポート: `ts-playground`

**対象仕様**: [spec.md](./spec.md)
**作成日**: 2026-12-19
**目的**: 実装計画（[plan.md](./plan.md)）における主要技術選定・トレードオフ・憲法（v1.2.0）適合性を Phase 0 として確定する。

---

## 1. フロントエンド基盤・UI ライブラリ・エディタ選定

- **決定**: **Svelte 5（Runes 専用）+ TypeScript（`strict: true`）+ Vite** を基盤とし、UI には **Tailwind CSS v4（CSS-first）+ `shadcn-svelte`（`bits-ui` ベース）** を中心とした Svelte 5 対応 UI エコシステムを積極活用する：
  - **UI プリミティブ**：**`shadcn-svelte` / `bits-ui`**（ボタン、モーダル／ダイアログ、タブ、ドロップダウン、トグル、ツールチップ、バッジ、スクロール領域、コンテキストメニュー、コード差分モーダル等）
  - **ファイルツリー／ディレクトリ表示**：**`shadcn-svelte-extras` の `TreeView`**（および `shadcn-svelte` の `Collapsible` / `ContextMenu` / `ScrollArea` / `Badge` を組み合わせ、フォルダ開閉・右クリック操作・P3 構文エラー件数バッジ・P5 Git 変更マーク `M`/`A`/`D` を統一デザインで表現）
  - **リサイズ可能スプリットペイン**：**`paneforge`**（ドラッグ境界・最小幅・折りたたみ・キーボード対応をライブラリ任せで実装）
  - **テーマ切替**：**`mode-watcher`**（ダーク標準／ライト切替・FOUC 防止・永続化）
  - **トースト通知**：**`svelte-sonner`**（AI 適用後の Undo アクション付き通知・Git Push 完了・エラー通知）
  - **アイコン**：**`@lucide/svelte`**（軽量 tree-shakable）
  - **コードエディタ**：**CodeMirror 6** を薄い Svelte コンポーネント（`CodeEditor.svelte`）の背後に抽象化
- **根拠**:
  - `shadcn-svelte` + `bits-ui` + `paneforge` + `mode-watcher` + `svelte-sonner` はいずれも Svelte 5（Runes）および Tailwind CSS v4 にネイティブ対応しており、アクセシビリティ（フォーカス管理・キーボード操作）や複雑なレイアウト制御を自前実装せずに高品質な開発ツール UI を素早く構築できる。
  - `shadcn-svelte` は使うコンポーネントだけをソース配置する方式かつ Tailwind v4 の CSS-first 最適化により、単一デザインシステムの一貫性を保ちながら初期バンドルを軽量に抑えられる（憲法 VI 準拠）。
  - CodeMirror 6 はモジュラー構成で初回ロードが軽く、P3 の `oxc` 構文エラー診断を `@codemirror/lint` の波線マーカーへ自然に統合できる。
  - GitHub Pages のサブパス配信（例：`/ts-playground/`）は Vite の `base` 設定（相対パス `./` または環境変数 `VITE_BASE_PATH`）で完全対応できる。
- **検討した代替案**:
  - **純粋な手書き CSS のみ**: モーダル・ドロップダウン・リサイズペイン・トースト等の UI パーツ自前実装コストが高く、アクセシビリティ漏れが起きやすいため不採用。
  - **Svelte Material UI (SMUI)**: Material Design 寄りで IDE／開発ツール系 UI とはトーンが異なり、Svelte 5 Runes＋Tailwind v4 エコシステムとの親和性では `shadcn-svelte` が優位なため見送り。
  - **Monaco Editor**: TypeScript の完全な型ホバー（ATA）は魅力だが、バンドルサイズ・初期化コストが大きく狭幅画面での扱いも重いため v1 では見送り（薄い境界で将来差し替え可能）。

---

## 2. ブラウザ内ビルド＆マルチフレームワーク実行（P1・P4）

- **決定**: **`esbuild-wasm`** を親オリジン側の専用 Web Worker で非同期初期化し、自作の仮想ファイルシステムプラグイン（`onResolve` / `onLoad`）によって単一ファイルおよび複数ファイルのインメモリバンドルを行う。`.vue` と `.svelte` については該当拡張子利用時のみ公式コンパイラ（**`@vue/compiler-sfc`**, **`svelte/compiler`**）を動的 `import`（遅延ロード）して前処理する。
- **根拠**:
  - `esbuild-wasm` は **`COOP` / `COEP`（`SharedArrayBuffer`）を必要とせず**、GitHub Pages 標準配信でそのまま動作する（憲法 VII 準拠）。
  - 単なるトランスパイルだけでなく、P4 で必要な仮想ファイル間の相対 `import` 解決・拡張子補完・CSS 抽出・TS/TSX/JSX 変換を 1 本で確実にこなせる。
  - 外部 bare npm パッケージ（`zod`, `react`, `vue`, `pinia` 等）は `external: true` として `https://esm.sh/<specifier>` へ書き換えることで、`npm install` 待ちゼロを実現する。
  - Web Worker で `esbuild-wasm` を常駐させることで、親 UI のスレッドをブロックせず、ブラウザ HTTP キャッシュも安定して効く。
- **検討した代替案**:
  - **`@swc/wasm-web`**: 単一ファイル変換は高速だがバンドル機能がなく、P4 の複数ファイル対応で別バンドラ併用が必要になるため不採用。
  - **`@rolldown/browser`**: 次世代 Rust バンドラとして有望だが、並列版が `SharedArrayBuffer`（`COOP`/`COEP`）に依存するケースがあり GitHub Pages 制約と衝突リスクがあるため見送り。
  - **WebContainers**: Node.js 実行には強いが `COOP`/`COEP` 必須・初回起動が重い・憲法 II/VII に反するため不採用。

---

## 3. 厳格なサンドボックス隔離・復旧・疑似 SSR / API（P1・P4）

- **決定**: ユーザーコードおよび P4 の疑似 SSR・疑似 API ルートはすべて、実行ごとに新規生成する **`<iframe sandbox="allow-scripts">`**（**`allow-same-origin` は絶対禁止**）内で実行し、親画面との通信は `runId` ノンス付きでスキーマ検証した `window.postMessage` のみに限定する。
- **根拠**:
  - `allow-same-origin` を外すことで `iframe` は opaque origin（`null`）となり、親画面の DOM・`localStorage`（AI API キー・Git PAT）・IndexedDB へ構造的にアクセス不能になる（憲法 VII）。
  - 無限ループや未処理エラー時は、タイムアウト監視（既定 10 秒）または手動 **Stop / Reset Sandbox** で `iframe` DOM ノードを即座に破棄・再生成し、古い `runId` からのメッセージを無視することで確実に復旧できる。
  - **P4 の疑似 API ルート（`/api/*`）** は親オリジンの Service Worker を使わず、**隔離 `iframe` 内部の `window.fetch` ラッパー＋インメモリ仮想ルーター** で完結させることで、隔離境界を一切弱めずに再現できる。
  - **P4 の疑似 SSR** は隔離 `iframe` 内で `react-dom/server` / `vue/server-renderer` / `svelte/compiler`（`generate: 'server'`）を実行して生 HTML 文字列を親画面の「SSR HTML」タブへ通知しつつ、続けてクライアント側 Hydration を同一プレビュー上で実行する。
- **検討した代替案**:
  - **親オリジン Service Worker による `/api/*` フック**: ユーザーコード実行環境と親オリジンが近づきセキュリティ境界が複雑化するため却下。

---

## 4. 自前 Rust Wasm コア（`rust-core/`）の責務とクレート選定（P3）

- **決定**: `rust-core/` を `crate-type = ["cdylib", "rlib"]` で構成し、**`oxc_allocator` + `oxc_parser` + `oxc_ast` + `oxc_span`**（+ `wasm-bindgen`, `serde`, `serde-wasm-bindgen`）を用いて以下の 4 機能を提供する：
  1. **リアルタイム構文エラー診断**（TS / TSX / JS / JSX の正確な行・列・スパン・エラー文）
  2. **AST ベースの精密な依存抽出＆循環依存グラフ解析**（コメント・文字列リテラル内の疑似 `import` 誤検出ゼロ）
  3. **AI 送信前・Git Push 前のシークレット漏洩ガード**（AST の文字列・テンプレートリテラル走査＋既知キーパターン［OpenAI / Anthropic / Gemini / GitHub PAT / AWS / Slack / Private Key］＋高エントロピー検出＋安全マスク出力）
  4. **コード統計＆プロンプト概算トークン算出**（行数・文字数・ASCII/CJK/記号比率ベースの高速概算）
- **行単位差分エンジンの方針**: 行単位の 2-way diff（AI パッチプレビュー・Git Push 前差分）は軽量な TypeScript パッケージ（`diff`、数 KB）で行い、`rust-core/` を「AST 知能＆セキュリティ診断」という高付加価値領域へ明確に集中させる（Wasm 読み込み待ちなしでも diff UI が即動く副次効果もある）。
- **根拠**:
  - `oxc_parser` は `wasm32-unknown-unknown` へクリーンにコンパイル可能でスレッド（`COOP`/`COEP`）を要求しない。
  - 正規表現では不可能な AST 精度の構文診断・依存解析・シークレット検出をミリ秒未満で実行でき、全ロジックを `cargo test` と `cargo clippy -- -D warnings` で厳格に検証できる（憲法 II・IV）。
- **検討した代替案**:
  - **TypeScript コンパイラ API（`typescript` npm）をブラウザに同梱**: バンドルが 10MB 超と重く、初回ロード性能を損なうため不採用。
  - **URL 圧縮を `rust-core/` に含める**: 要件から URL 共有を除外（Git 連携へ一本化）したため不採用（YAGNI）。

---

## 5. AI アシスタント層：BYOK＋ブラウザ内実行型 LLM（P2）

- **決定**: 統一インターフェース `AiProviderAdapter` の下に 5 種のアダプタを実装する：
  1. **Google Gemini**（`generativelanguage.googleapis.com` SSE ストリーミング）
  2. **OpenAI**（`api.openai.com/v1/chat/completions` SSE ストリーミング）
  3. **Anthropic**（`api.anthropic.com/v1/messages` + `anthropic-dangerous-direct-browser-access: true`）
  4. **OpenAI 互換カスタム**（OpenRouter、Groq、ローカル **Ollama** `http://localhost:11434/v1`、LM Studio 等）
  5. **ブラウザ内実行型ローカル LLM（`browser-local`）**: **`@huggingface/transformers`（Transformers.js v3）** を専用 Web Worker 上で動かし、**WebGPU 対応環境では WebGPU 推論を優先し、非対応環境ではシングルスレッド ONNX Wasm（`numThreads = 1`）へフォールバック** する。
- **根拠**:
  - `COOP` / `COEP` を要求するマルチスレッド Wasm モードを明示的に無効化（`numThreads = 1`）し、WebGPU を優先することで、`coi-serviceworker` 等のハックなしに GitHub Pages 上でそのまま動作し、`esm.sh` や BYOK 外部 API の CORS とも干渉しない（憲法 VII 準拠）。
  - モデルは自動ダウンロードせず、キュレーションした小型コーディング向け量子化モデル一覧（例：Qwen2.5-Coder 0.5B / SmolLM2 360M 相当の ONNX モデル）からユーザーが容量目安を確認して明示的にダウンロード開始する。進捗・キャンセル・Cache API からの 1 クリック削除を提供する。
  - ユーザー環境のようにホスト側で Ollama が稼働している場合は `http://localhost:11434/v1` へ直接繋げるため、ブラウザ側モデルキャッシュ 0 MB でローカル LLM を高速利用できる。
- **検討した代替案**:
  - **`@mlc-ai/web-llm` のみ採用**: WebGPU 環境では非常に高速だが、WebGPU 非対応ブラウザ／環境での Wasm フォールバックがないため、WebGPU＋シングルスレッド Wasm 両対応の Transformers.js v3 を標準採用（アダプタ境界の背後にあるため将来 WebLLM アダプタ追加も容易）。
  - **`coi-serviceworker` で `COOP`/`COEP` を擬似付与**: 外部 CDN（`esm.sh`）や BYOK LLM API・GitHub API との `COEP` 互換が壊れやすいため不採用。

### 5.1 Agent Skills 形式（`SKILL.md` / `AGENTS.md`）サポートと MCP 非採用の決定

- **決定**: AI アシスタント層に **Agent Skills 形式（`.agents/skills/<name>/SKILL.md` + `references/*.md` および `AGENTS.md`）** の軽量パーサ・レジストリを組み込み、**Progressive Disclosure（段階的開示）** と `/<skill-name>` スラッシュ起動をサポートする。**MCP（Remote / Local stdio）対応は対象外** とする。
- **根拠**:
  - `SKILL.md` は YAML フロントマター（`name`, `description`）付き Markdown であり、外部サーバー・CORS・OS プロセスを一切必要とせず 100% ブラウザ完結で動作する。
  - P2 の定型クイックアクション（Explain / Fix Error / Stronger Types 等）を組み込みスキルとして統一実装でき、P4/P5 で開いた複数ファイルワークスペースや GitHub リポジトリ内の `.agents/skills/`・`AGENTS.md` もそのまま自動検出できる。
  - ユーザー登録カスタムスキルは IndexedDB に保存し、通常時はメタデータ（名前・説明）のみ参照、選択／`/<skill-name>` 時のみ本文を展開することでプロンプトトークンを節約できる。
  - スキル同梱の `scripts/`（bash/Python 実行）および MCP はブラウザのセキュリティモデル・YAGNI 原則（憲法 II・VII）に照らして対象外とする。

---

## 6. ゼロバックエンド Git 連携（方式 A：プロバイダ公式 REST API）（P5）

- **決定**: 統一インターフェース `GitProviderAdapter` を定義し、標準実装として **GitHub REST API（Git Data API）** をブラウザから直接呼び出す。設計上は **GitLab REST API** および **Forgejo / Gitea API** を差し替え追加できるアダプタ構造とする。
- **根拠**:
  - GitHub / GitLab / Forgejo の公式 REST API はブラウザからの CORS 通信に公式対応しており、中継サーバー不要でゼロバックエンド原則（憲法 I・VII）を完全に維持できる。
  - GitHub Git Data API（`GET git/ref` → `GET git/trees?recursive=1` → `POST git/blobs` → `POST git/trees` → `POST git/commits` → `PATCH git/refs`）により、複数ファイルの追加・更新・削除を **1 つのアトミックなコミット** として安全に Push でき、Push 前にリモート HEAD SHA と基準 SHA を照合することで先行更新による競合も検知できる。
  - 認証には単一リポジトリの `Contents: Read and write` のみに権限を絞れる **GitHub Fine-grained PAT** を UI で推奨案内する。
- **検討した代替案**:
  - **`isomorphic-git`（Git Smart HTTP）**: GitHub / GitLab の標準 Git HTTP エンドポイントが CORS 非対応であり、別途 CORS プロキシサーバーが必要になるため却下。

---

## 7. ローカル永続化とストレージ分離（P1〜P6）

- **決定**:
  - **認証情報（AI API キー・Git PAT）**: 永続モード時は `localStorage`（名前空間プレフィックス `ts-playground:secrets:`）、セッション限定モード時はメモリ `Map` のみに保持。
  - **ユーザー設定（テーマ・ペイン比率・AI/Git の非機密設定）**: `localStorage`（`ts-playground:prefs:v1`）。
  - **ワークスペース・スニペット・自動保存ドラフト**: **IndexedDB**（DB 名 `ts-playground-db`、バージョン `1`）に構造化保存。
  - **ブラウザ内 LLM モデルキャッシュ**: ブラウザ標準の **Cache API**（推論ライブラリ管理領域＋設定画面から容量表示＆削除可能）。
- **根拠**:
  - すべて `COOP`/`COEP` 不要で GitHub Pages で確実に動作する。
  - IndexedDB は P4 の複数ファイルワークスペースや履歴保存に十分な容量と非同期アクセス性能があり、認証情報ストアとも明確に分離できる。

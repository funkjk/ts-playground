# ts-playground

[English](./README.md) | [日本語](./README.ja.md)

**ライブデモ（GitHub Pages）:** https://funkjk.github.io/ts-playground/

> **バックエンド不要・Bring Your Own AI（BYOK）型の TypeScript ＆マルチフレームワーク Playground。Svelte 5・TypeScript・Tailwind CSS v4（`shadcn-svelte`）・`esbuild-wasm`・自前 `oxc` Rust/WebAssembly コアで構築し、100% ブラウザ上（GitHub Pages）で動作します。**

---

## 主な特徴

`ts-playground` は **GitHub Pages 上の静的サイトだけ**（バックエンド不要・ログイン不要・`COOP`/`COEP` ヘッダ不要）で以下を実現します：

- **TypeScript + npm ライブラリを即実行**：Web Worker 上の `esbuild-wasm` と `esm.sh` により、`zod`・`date-fns`・`zustand` などの npm パッケージを `npm install` 待ちゼロで実行できます。
- **複数ファイル・UI フレームワーク＆疑似 SSR / API**：`TreeView` エクスプローラーで複数ファイルを編集し、**React**・**Vue 3 SFC（`@vue/compiler-sfc`）**・**Svelte 5（`svelte/compiler`）**（遅延ロード）に加え、隔離環境内で完結する **疑似 SSR（生成 HTML＋Hydration）および疑似 `/api/*` ルーター** を試せます。
- **BYOK AI ＋ ブラウザ内実行 LLM ＋ Agent Skills**：**Gemini** / **OpenAI** / **Anthropic** / **OpenAI 互換（OpenRouter・ローカル Ollama `http://localhost:11434/v1` 等）** に加え、API キー不要で動く **ブラウザ内実行型 LLM（Transformers.js v3・`COOP`/`COEP` 非依存）** に対応。**Agent Skills 形式（`SKILL.md` / `AGENTS.md`）** の段階的開示（`/<skill-name>`）も利用できます。
- **自前 Rust + `oxc` WebAssembly コア（`rust-core/`）**：実行前のリアルタイム構文エラー診断、コメント誤検出ゼロの AST 依存グラフ＆循環参照検出、トークン概算、および AI 送信前・Git Push 前の **シークレット漏洩ガード（警告・マスク）** を高速処理します。
- **ゼロバックエンド Git 連携（BYOT）**：自身の個人アクセストークン（Fine-grained PAT 推奨）を使い、中継サーバーなしで **GitHub**（および GitLab / Gitea・Forgejo 拡張アダプタ）からブランチ読み込み、差分確認・シークレット検査・複数ファイル 1 コミット Push が行えます。
- **厳格な隔離実行＆IDE ワークベンチ**：ユーザーコード（疑似 SSR・API ハンドラ含む）は `allow-same-origin` を持たない `<iframe sandbox="allow-scripts">` で実行され、タイムアウト・Stop / Reset で即座に復旧可能。ファイル一覧・上下分割（エディタ／出力）・AI パネルはすべてドラッグ伸縮＆最小化に対応します。

---

## アーキテクチャ概要

- **UI**：Svelte 5（Runes）+ TypeScript（`strict: true`）+ Vite + Tailwind CSS v4 + `shadcn-svelte`（`bits-ui`・`paneforge`・`mode-watcher`・`svelte-sonner`・`@lucide/svelte`・`TreeView`）+ CodeMirror 6
- **ブラウザ内ビルド**：`esbuild-wasm` Web Worker 仮想 FS バンドラ ＋ `esm.sh` ＋ 遅延ロードの `@vue/compiler-sfc` / `svelte/compiler`
- **Rust Wasm (`rust-core/`)**：`oxc_parser` + `oxc_ast_visit` + `wasm-bindgen` + `serde-wasm-bindgen`
- **実行環境**：`runId` ノンス検証付き `postMessage` による隔離 `<iframe sandbox="allow-scripts">`
- **ストレージ**：IndexedDB（ワークスペース・カスタムスキル）、親オリジン限定 `localStorage` / セッションメモリ（API キー・Git PAT）、Cache API（ブラウザ内 LLM モデル）
- **CI/CD**：GitHub Actions（`.github/workflows/deploy.yml`）による自動検証＆GitHub Pages デプロイ

詳細な仕様・設計は [`specs/001-byok-ts-playground/`](./specs/001-byok-ts-playground/spec.md) および [`DESIGN.md`](./DESIGN.md) を参照してください。

---

## ローカル開発（Linux / WSL2）

```bash
# mise で Node.js 22 / pnpm 10 / wasm-pack をセットアップ
mise install
pnpm install

# Rust Wasm コアをビルド（wasm32-unknown-unknown ターゲット必須）
pnpm wasm:build

# 開発サーバー起動（http://localhost:5173）
pnpm dev

# 全品質ゲートを実行
pnpm rust:test
pnpm rust:clippy
pnpm check
pnpm test
VITE_BASE_PATH=/ts-playground/ pnpm build
```

---

## ライセンス

MIT

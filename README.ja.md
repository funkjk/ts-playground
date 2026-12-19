# ts-playground

[English](./README.md) | [日本語](./README.ja.md)

> **バックエンド不要・Bring Your Own AI（BYOK）型の TypeScript Playground。Svelte 5・TypeScript・Rust/WebAssembly で構築し、100% ブラウザ上（GitHub Pages）で動作します。**

<!-- TODO: デプロイ後に GitHub Pages のライブデモ URL とスクリーンショット / GIF を追加 -->

---

## なぜ `ts-playground` を作るのか？

ちょっとした TypeScript の挙動確認や npm ライブラリの動作確認をするだけなのに、毎回ローカルプロジェクトを作ったり、クラウド IDE にログインしたり、別タブの AI にコードとエラーを何度もコピペするのは面倒です。

`ts-playground` は **GitHub Pages 上の静的サイトだけ** で以下を実現します：

- **TypeScript + npm ライブラリを即実行**: `zod` や `date-fns` などの npm パッケージをそのまま `import` 可能。ブラウザ内の Wasm トランスパイラと `esm.sh` により、`npm install` 待ちゼロで実行できます。
- **Bring Your Own AI（BYOK）**: 自分の API キー（**Gemini** / **OpenAI** / **Anthropic** / **OpenRouter**）や**ローカル LLM**（**Ollama** / LM Studio）を接続可能。API キーはブラウザの `localStorage` にのみ保存され、外部の中継サーバーは一切経由しません。
- **コピペ不要の AI 開発ループ**: 編集中のコード・利用中のパッケージ・`console.log`・ランタイムエラーを自動で添付して AI に質問でき、提案された修正は差分プレビュー後にワンクリックで反映・再実行できます。
- **安全なサンドボックス実行**: ユーザーコードは `allow-same-origin` を付与しない厳格な `<iframe sandbox="allow-scripts">` 内で実行され、親画面や API キーから完全に隔離されます。
- **Rust + WebAssembly コア**: URL 共有用のコード圧縮・AI パッチの高速 diff 計算・トークン概算を軽量な Rust Wasm モジュールで処理します。

---

## アーキテクチャ概要

- **UI**: Svelte 5（Runes）+ TypeScript（`strict: true`）+ Vite
- **TS 変換**: ブラウザ内 Wasm トランスパイラ ＋ `esm.sh` による npm モジュール解決
- **Rust Wasm (`rust-core/`)**: `wasm-bindgen` + `serde-wasm-bindgen`（圧縮・差分計算・コード解析）
- **実行環境**: `postMessage` 連携による隔離 `iframe` サンドボックス
- **AI 連携**: ブラウザから各 LLM プロバイダへ直接通信する BYOK アダプタ設計
- **公開基盤**: GitHub Actions による GitHub Pages 自動デプロイ

詳細な設計思想・セキュリティ境界・段階的ロードマップは [**DESIGN.md（英語）**](./DESIGN.md) を参照してください。

---

## 現在のステータス

🚧 **設計フェーズ** — 設計思想とアーキテクチャ方針を [`DESIGN.md`](./DESIGN.md) に整理済みです。以下の 4 フェーズで段階的に実装する計画です：

1. **Phase 1**: コア Playground MVP（エディタ + Wasm トランスパイラ + `esm.sh` + 隔離実行環境）
2. **Phase 2**: BYOK AI アシスタント（マルチプロバイダ対応・コンテキスト自動添付・ワンクリック適用）
3. **Phase 3**: Rust Wasm コア（URL 圧縮共有・diff プレビュー・ローカルスニペット保存）
4. **Phase 4**: GitHub Pages 自動デプロイ・UI ブラッシュアップ・デモプリセット整備

---

## ライセンス

MIT（予定）

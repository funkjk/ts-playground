# クイックスタート＆検証ガイド: `ts-playground`

**対象仕様**: [spec.md](./spec.md)
**関連設計**: [plan.md](./plan.md) / [data-model.md](./data-model.md) / [contracts/](./contracts/)

---

## 1. 前提環境（WSL2 / Ubuntu 完結）

すべてのツールは Linux / WSL2 環境内で完結させ、Windows ホスト側へランタイムをインストールしない。

- **統一ランタイム管理**: `mise`（プロジェクト直下の `mise.toml` で Node.js と `pnpm` を管理）
- **Rust ツールチェイン（P3 以降）**: `rustc` / `cargo` + `rustup target add wasm32-unknown-unknown` + `wasm-pack`
- **ローカル LLM 検証（任意・P2）**: ホスト側 Ollama（WSL2 ミラーリングネットワーク経由で `http://localhost:11434/v1` に到達可能。ブラウザから直接接続するため `OLLAMA_ORIGINS=*` または許可オリジンを設定）

```bash
# 1. ランタイムと依存のセットアップ
mise install
pnpm install

# 2. P3 以降: Rust Wasm コアのビルド
wasm-pack build rust-core --target web --out-dir ../src/lib/wasm/pkg
```

---

## 2. 日常の開発・静的検証・テストコマンド

```bash
# 開発サーバー起動（Windows 側ブラウザから http://localhost:5173 で確認可能）
pnpm dev

# 型チェック（エラー 0・警告 0 必須）
pnpm check

# フロントエンド単体テスト（Vitest）
pnpm test

# P3 以降: Rust ユニットテスト＆厳格 Lint（警告 0 必須）
cargo test --manifest-path rust-core/Cargo.toml
cargo clippy --manifest-path rust-core/Cargo.toml -- -D warnings

# 本番静的ビルド（GitHub Pages サブパス配信を想定した確認）
VITE_BASE_PATH=/ts-playground/ pnpm build
pnpm preview --port 4173
```

---

## 3. フェーズ別エンドツーエンド検証シナリオ

### P1: Core TypeScript + npm 実行・隔離・復旧
1. 開発サーバーをブラウザで開き、組み込みプリセット（`Zod`・`date-fns`・Canvas 等）を **10 秒以内** に実行し出力と描画を確認する。
2. `console.log` / `warn` / `error` / `table`、循環参照オブジェクト、構文エラー、未処理 Promise 拒否が適切に表示されることを確認する。
3. **セキュリティ隔離確認**（[sandbox-protocol.md](./contracts/sandbox-protocol.md) 準拠）:
   - 親画面でダミー値を `localStorage` に保存した状態で、エディタから `window.parent.localStorage` や `window.localStorage` の読み取りを実行し、例外または完全遮断されることを確認する。
   - 開発者ツールで実行用 `<iframe>` の `sandbox` 属性が `allow-scripts` のみであることを確認する。
4. **無限ループ復旧確認**: `while (true) {}` を実行し、親 UI が操作可能であること、およびタイムアウトまたは **Stop / Reset** から 3 秒以内に通常コードを再実行できることを確認する。

### P2: BYOK・ブラウザ内実行 AI アシスタント
1. AI 設定でローカル Ollama（`http://localhost:11434/v1`）またはクラウド BYOK を設定し、送信先表示とコンテキスト添付トグルを確認しつつストリーミング応答を得る。
2. 回答のコードブロックが自動上書きされないことを確認し、**Apply** 後に **1 クリック Undo** で完全復元できることを確認する。
3. **Agent Skills（`SKILL.md`）** で組み込みスキルおよびユーザー登録カスタムスキルを作成し、`/<skill-name>` 指定時にのみ本文が展開されること（段階的開示）を確認する。
4. **ブラウザ内実行 LLM** を選択し、自動ダウンロードされないこと、容量目安確認後に明示開始して進捗・キャンセル・推論・キャッシュ削除ができることを確認する。
5. 無効 API キー／CORS 拒否時に原因と対処ヒントが表示され、TS 実行コアが壊れないことを確認する。

### P3: `rust-core/`（`oxc` AST 静的解析・シークレット漏洩ガード）・差分・ローカル保存
1. 構文エラーを含むコードを入力し、実行前にエディタ上へ正確な行・列の診断が出ることを確認する（[rust-core-wasm.md](./contracts/rust-core-wasm.md)）。
2. コメント内の `// import foo from 'fake-pkg'` が検出パッケージに含まれないことを確認する。
3. コード内にテスト用シークレット形式（例：`const k = "sk-proj-test1234567890abcdef1234567890"`）を含めて AI 送信を試み、事前警告とマスク送信／キャンセルが機能することを確認する。
4. AI 提案の **Preview Diff** を行単位で確認し、スニペットの名前付き保存・リロード後復元・削除を検証する。

### P4: マルチファイル＋React / Vue / Svelte＋疑似 SSR / API
1. React（`.tsx`）・Vue（`.vue`）・Svelte（`.svelte`）プリセットで複数ファイル間の相対 `import` と外部 npm ライブラリの動作を確認する。
2. 疑似フルスタックプリセットで、仮想アドレスバーのルート遷移、**SSR HTML** タブでの生成 HTML 表示＋Hydration 動作、および `/api/*` 疑似ハンドラへの GET/POST レスポンスを隔離環境内で確認する。

### P5: ゼロバックエンド Git 連携（方式 A）
1. テスト用 GitHub リポジトリと対象リポ限定の Fine-grained PAT を設定し、指定ブランチの読み込み（Load）を確認する（[provider-adapters.md](./contracts/provider-adapters.md)）。
2. 複数ファイルを編集し、差分プレビューとシークレットガード通過後にコミットメッセージを入力して明示的に **Commit & Push** し、GitHub 上に 1 コミットとして反映されることを確認する。
3. リモート側を直接先行更新した状態で Push を試み、ローカル編集を壊さずに競合エラーが通知されることを確認する。

### P6: UI 仕上げ・GitHub Pages サブパス検証
1. ダーク／ライトテーマ切替の維持、ペインリサイズ、狭幅ビューポート表示、`Ctrl/Cmd+Enter`・`Ctrl/Cmd+K` を確認する。
2. `VITE_BASE_PATH=/ts-playground/ pnpm build` の成果物をサブパス環境でプレビューし、Wasm アセットを含め 404 ゼロで全機能が動くことを確認する。

# インターフェース契約: Rust Wasm コア（`rust-core/`）

**対象モジュール**: `rust-core/`（`wasm-pack build --target web` → `src/lib/wasm/pkg/`）
**関連要件**: `FR-014`, `FR-015`, `SC-009`

---

## 1. 設計方針

- すべてのエクスポート関数は **純粋関数（副作用なし・I/O なし・スレッドなし）** とする。
- JS/TS とのデータ受け渡しは `serde` + `serde-wasm-bindgen` による明示的な JSON 構造体で行う。
- パースには `oxc_allocator` + `oxc_parser` + `oxc_ast` + `oxc_span` を使用し、TS / TSX / JS / JSX を拡張子から `SourceType` 判定して解析する。
- Wasm が未初期化／読み込み失敗した場合でも、TS 側のラッパーは例外で画面を落とさずフォールバック状態（診断未実行通知）を返す。

---

## 2. エクスポート関数シグネチャ（TypeScript 側契約）

```ts
export interface WorkspaceFileInput {
  path: string;
  content: string;
}

export interface SyntaxDiagnostic {
  filePath: string;
  line: number;       // 1-indexed
  column: number;     // 1-indexed
  endLine: number;
  endColumn: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface DetectedPackage {
  specifier: string;     // 例: "zod", "date-fns@3.6.0", "@tanstack/react-query"
  packageName: string;   // 例: "zod", "date-fns", "@tanstack/react-query"
  version?: string;      // 例: "3.6.0"
  sourceFiles: string[];
}

export interface DependencyEdge {
  from: string;
  to: string;
  resolved: boolean;
}

export interface SecretFinding {
  id: string;
  filePath: string;
  line: number;
  column: number;
  kind:
    | 'openai_key'
    | 'anthropic_key'
    | 'google_api_key'
    | 'github_token'
    | 'aws_access_key'
    | 'slack_token'
    | 'private_key'
    | 'high_entropy_secret';
  maskedPreview: string; // 例: "sk-proj-****...****9f2a"
  startOffset: number;   // UTF-16 code unit offset (エディタ連携用)
  endOffset: number;
}

export interface CodeStats {
  lines: number;
  chars: number;
  estimatedTokens: number;
}

export interface WorkspaceAnalysisResult {
  diagnostics: SyntaxDiagnostic[];
  externalPackages: DetectedPackage[];
  dependencyEdges: DependencyEdge[];
  circularPaths: string[][];
  secretFindings: SecretFinding[];
  stats: CodeStats;
}
```

### Rust Wasm エクスポート関数

1. **`analyze_workspace(files: WorkspaceFileInput[]) -> WorkspaceAnalysisResult`**
   - 複数ファイル（単一ファイル時は要素 1 個）を一括解析し、構文診断・AST 依存グラフ・循環参照・シークレット検出・統計を一括返却する。
   - `.vue` / `.svelte` ファイルについては、TS 側で `<script>` ブロックを抽出・行オフセット補正した上で渡すか、未対応拡張子を安全にスキップする。
2. **`scan_secrets(files: WorkspaceFileInput[]) -> SecretFinding[]`**
   - AI 送信直前・Git Push 直前の軽量ゲートチェック専用エントリポイント。
3. **`mask_secrets(content: string, findings: SecretFinding[]) -> string`**
   - 検出された機密リテラル範囲を安全なプレースホルダ（例：`<REDACTED:OPENAI_KEY>`）へ非破壊的に置換した送信専用文字列を返す（元のエディタ内容は自動変更しない）。

---

## 3. 単体テスト契約（`cargo test` 必須ケース）

- 構文エラーを含む TS / TSX で正確な `line` / `column` が返ること。
- コメント（`// import x from 'fake'`）および文字列リテラル内の疑似 `import` を外部パッケージとして **0 件誤検出** すること。
- Scoped package（`@scope/pkg/subpath`）とバージョン指定付き（`dayjs@1.11`）を正しくパースすること。
- A → B → A の循環依存を `circularPaths` で検出すること。
- OpenAI / Anthropic / Gemini / GitHub PAT / AWS キー / Private Key および高エントロピー秘密変数代入を 100% 検出し、`mask_secrets` で元コードの他部分を壊さずマスクできること。

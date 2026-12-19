# インターフェース契約: 隔離サンドボックス `postMessage` プロトコル

**対象コンポーネント**: `src/lib/sandbox/`（親画面） ↔ 隔離 `<iframe sandbox="allow-scripts">`
**関連要件**: `FR-005`, `FR-006`, `FR-007`, `FR-017`, `FR-018`, `SC-003`, `SC-004`

---

## 1. セキュリティ不変条件（NON-NEGOTIABLE）

1. 実行用 `<iframe>` の属性は **必ず `sandbox="allow-scripts"` のみ** とし、`allow-same-origin`、`allow-top-navigation`、`allow-popups` を付与してはならない。
2. すべてのメッセージに実行ごとの一意な `runId` と固定プレフィックス `channel: 'ts-playground-sandbox'` を含める。
3. 親画面は `event.source === activeIframe.contentWindow` および `payload.runId === activeRunId` を厳格に検証し、一致しないメッセージ（破棄済み `iframe` や外部ウィンドウからのメッセージ）をすべて破棄する。
4. `iframe` は opaque origin（`null`）のため、親 → 子送信時の `targetOrigin` は `'*'` となるが、**親 → 子メッセージには絶対に API キー・Git トークン・ユーザー設定を含めない**（渡すのはコンパイル済みユーザーコード・仮想ルート指示・シリアライズ済み CSS/HTML のみ）。

---

## 2. 子 (`iframe`) → 親 (`Parent`) メッセージ契約

```ts
export type SandboxToParentMessage =
  | {
      channel: 'ts-playground-sandbox';
      runId: string;
      type: 'ready';
    }
  | {
      channel: 'ts-playground-sandbox';
      runId: string;
      type: 'console';
      level: 'log' | 'warn' | 'error' | 'table';
      timestamp: number;
      args: SerializedValue[];
    }
  | {
      channel: 'ts-playground-sandbox';
      runId: string;
      type: 'runtime-error';
      timestamp: number;
      message: string;
      stack?: string;
      source?: 'sync' | 'onerror' | 'unhandledrejection';
    }
  | {
      channel: 'ts-playground-sandbox';
      runId: string;
      type: 'execution-complete';
      durationMs: number;
    }
  | {
      channel: 'ts-playground-sandbox';
      runId: string;
      type: 'ssr-output'; // P4: 疑似 SSR 生成 HTML
      route: string;
      html: string;
    }
  | {
      channel: 'ts-playground-sandbox';
      runId: string;
      type: 'pseudo-api-log'; // P4: 疑似 API ルート呼び出し記録
      method: string;
      path: string;
      status: number;
      durationMs: number;
      responsePreview: string;
    };
```

### `SerializedValue`（安全シリアライズ仕様）
- プリミティブ・配列・プレーンオブジェクト・`Error`・`Map`・`Set`・`Date`・`RegExp`・関数を安全に JSON 化可能な表現へ変換する。
- **循環参照**（`[Circular]`）・**最大深度**（既定 6 階層）・**最大文字列長**（既定 10,000 文字）を制限し、`postMessage` のクローンエラーや親画面メモリ枯渇を防ぐ。

---

## 3. 親 (`Parent`) → 子 (`iframe`) メッセージ契約

```ts
export type ParentToSandboxMessage =
  | {
      channel: 'ts-playground-sandbox';
      runId: string;
      type: 'navigate'; // P4: 仮想アドレスバーからのルート遷移
      route: string;
    };
```

*(※ ユーザーコード本体の初回実行は、新規生成した `iframe` の `srcdoc` に `runId`・ハーネススクリプト・コンパイル済み ESM モジュールを埋め込む方式とし、実行間のグローバル汚染を構造的にゼロにする)*

---

## 4. タイムアウト＆強制停止契約

- 親画面は `compiling` → `running` 遷移時にタイムアウトタイマー（既定 `10_000ms`）を起動する。
- `execution-complete` 受信またはタイマー満了、あるいはユーザーによる **Stop / Reset Sandbox** 操作時：
  - **タイムアウト／手動停止**: `activeRunId = null` に更新し、`iframe.remove()` で即座に破棄し、システムエントリ（`Execution timed out` / `Execution stopped by user`）を出力パネルへ記録する。
  - 次回実行時にクリーンな新規 `iframe` を生成する。

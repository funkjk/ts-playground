/// <reference types="vite/client" />

declare module '$lib/wasm/pkg/rust_core.js' {
  import type { SecretFinding, StaticAnalysisReport } from '$lib/types/domain';
  export default function init(): Promise<unknown>;
  export function analyze_workspace(
    files: Array<{ path: string; content: string }>,
  ): StaticAnalysisReport;
  export function scan_secrets(files: Array<{ path: string; content: string }>): SecretFinding[];
  export function mask_secrets(content: string, findings: SecretFinding[]): string;
}

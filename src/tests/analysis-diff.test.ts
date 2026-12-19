import { describe, expect, it } from 'vitest';
import { computeLineDiff } from '$lib/analysis/line-diff';
import { fallbackMaskSecrets, fallbackScanSecrets } from '$lib/analysis/wasm-bridge';

describe('line diff & secret guard fallback', () => {
  it('computes accurate line-level additions and deletions', () => {
    const before = 'const a = 1;\nconst b = 2;\nconsole.log(a + b);\n';
    const after = 'const a = 1;\nconst b = 42;\nconsole.log(a + b);\nconsole.log("done");\n';

    const diff = computeLineDiff(before, after);
    expect(diff.deletions).toBe(1);
    expect(diff.additions).toBe(2);
    expect(diff.lines.some((l) => l.kind === 'delete' && l.text.includes('b = 2'))).toBe(true);
    expect(diff.lines.some((l) => l.kind === 'insert' && l.text.includes('b = 42'))).toBe(true);
  });

  it('detects and masks provider secrets without mutating surrounding code', () => {
    const code = 'const k = "sk-proj-1234567890abcdefghijklmnop";\nconsole.log("safe");';
    const findings = fallbackScanSecrets({ 'main.ts': code });
    expect(findings).toHaveLength(1);
    expect(findings[0]?.kind).toBe('openai_key');

    const masked = fallbackMaskSecrets(code, findings);
    expect(masked).toContain('<REDACTED:OPENAI_KEY>');
    expect(masked).toContain('console.log("safe")');
    expect(masked).not.toContain('sk-proj-123456');
  });
});

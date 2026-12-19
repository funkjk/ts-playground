import { describe, expect, it } from 'vitest';
import {
  detectWorkspaceSharedDeps,
  isBareSpecifier,
  isNodeBuiltinSpecifier,
  PINNED_REACT_VERSION,
  PINNED_SVELTE_VERSION,
  PINNED_VUE_VERSION,
  rewriteImportSpecifier,
  parsePackageSpecifier,
} from '$lib/compiler/import-rewrite';

describe('import-rewrite', () => {
  it('rewrites bare npm specifiers to esm.sh and pins framework peer deps', () => {
    expect(rewriteImportSpecifier('zod')).toBe('https://esm.sh/zod');
    expect(rewriteImportSpecifier('dayjs@1.11')).toBe('https://esm.sh/dayjs@1.11');
    expect(rewriteImportSpecifier('date-fns/format')).toBe('https://esm.sh/date-fns/format');
    expect(rewriteImportSpecifier('@tanstack/react-query')).toBe(
      'https://esm.sh/@tanstack/react-query',
    );

    const reactDeps = detectWorkspaceSharedDeps({
      'src/App.tsx': 'import React from "react"; export default () => <div />;',
      'src/store.ts': 'import { create } from "zustand";',
    });
    expect(reactDeps).toEqual([`react@${PINNED_REACT_VERSION}`, `react-dom@${PINNED_REACT_VERSION}`]);
    expect(rewriteImportSpecifier('zustand', reactDeps)).toBe(
      `https://esm.sh/zustand?deps=react@${PINNED_REACT_VERSION},react-dom@${PINNED_REACT_VERSION}`,
    );
    expect(rewriteImportSpecifier('vue')).toBe(`https://esm.sh/vue@${PINNED_VUE_VERSION}`);
    expect(rewriteImportSpecifier('svelte/internal/client')).toBe(
      `https://esm.sh/svelte@${PINNED_SVELTE_VERSION}/internal/client`,
    );
  });

  it('preserves relative paths and explicit http(s) URLs', () => {
    expect(isBareSpecifier('./utils')).toBe(false);
    expect(isBareSpecifier('../components/Button.tsx')).toBe(false);
    expect(isBareSpecifier('/absolute.ts')).toBe(false);
    expect(isBareSpecifier('https://esm.sh/zod')).toBe(false);
    expect(isBareSpecifier('http://localhost:3000/mod.js')).toBe(false);

    expect(rewriteImportSpecifier('./utils')).toBe('./utils');
    expect(rewriteImportSpecifier('https://cdn.example.com/lib.js')).toBe(
      'https://cdn.example.com/lib.js',
    );
  });

  it('detects Node.js built-in modules cleanly', () => {
    expect(isNodeBuiltinSpecifier('node:fs')).toBe(true);
    expect(isNodeBuiltinSpecifier('fs/promises')).toBe(true);
    expect(isNodeBuiltinSpecifier('child_process')).toBe(true);
    expect(isNodeBuiltinSpecifier('zod')).toBe(false);
  });

  it('parses scoped and versioned package names', () => {
    expect(parsePackageSpecifier('zod')).toEqual({
      specifier: 'zod',
      packageName: 'zod',
      version: undefined,
    });
    expect(parsePackageSpecifier('dayjs@1.11.10')).toEqual({
      specifier: 'dayjs@1.11.10',
      packageName: 'dayjs',
      version: '1.11.10',
    });
    expect(parsePackageSpecifier('@scope/pkg@2.0.0/sub')).toEqual({
      specifier: '@scope/pkg@2.0.0/sub',
      packageName: '@scope/pkg',
      version: '2.0.0',
    });
  });
});

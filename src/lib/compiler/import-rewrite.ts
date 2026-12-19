const NODE_BUILTINS = new Set([
  'assert',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'domain',
  'events',
  'fs',
  'http',
  'http2',
  'https',
  'inspector',
  'module',
  'net',
  'os',
  'path',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'repl',
  'stream',
  'string_decoder',
  'sys',
  'timers',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib',
]);

export function isBareSpecifier(specifier: string): boolean {
  if (!specifier) return false;
  if (
    specifier.startsWith('./') ||
    specifier.startsWith('../') ||
    specifier.startsWith('/') ||
    specifier.startsWith('http://') ||
    specifier.startsWith('https://') ||
    specifier.startsWith('data:') ||
    specifier.startsWith('blob:')
  ) {
    return false;
  }
  return true;
}

export function isNodeBuiltinSpecifier(specifier: string): boolean {
  const normalized = specifier.startsWith('node:') ? specifier.slice(5) : specifier;
  const root = normalized.split('/')[0] ?? '';
  return NODE_BUILTINS.has(root);
}

export const PINNED_REACT_VERSION = '19.1.0';
export const PINNED_VUE_VERSION = '3.5.48';
export const PINNED_SVELTE_VERSION = '5.61.1';

const REACT_IMPORT_RE = /(?:from|import\s*\()\s*['"]react(?:-dom)?(?:\/|['"])/;
const VUE_IMPORT_RE = /(?:from|import\s*\()\s*['"]vue(?:\/|['"])/;
const SVELTE_IMPORT_RE = /(?:from|import\s*\()\s*['"]svelte(?:\/|['"])/;

/**
 * Detects which UI framework runtime(s) a workspace uses so third-party ecosystem
 * libraries loaded via esm.sh (e.g. zustand, @tanstack/react-query, pinia) receive
 * matching `?deps=...` peer pins and never load duplicate framework instances.
 */
export function detectWorkspaceSharedDeps(files: Record<string, string>): string[] {
  let usesReact = false;
  let usesVue = false;
  let usesSvelte = false;

  for (const [path, content] of Object.entries(files)) {
    const lower = path.toLowerCase();
    if (lower.endsWith('.tsx') || lower.endsWith('.jsx') || REACT_IMPORT_RE.test(content)) {
      usesReact = true;
    }
    if (lower.endsWith('.vue') || VUE_IMPORT_RE.test(content)) {
      usesVue = true;
    }
    if (lower.endsWith('.svelte') || SVELTE_IMPORT_RE.test(content)) {
      usesSvelte = true;
    }
  }

  const deps: string[] = [];
  if (usesReact) {
    deps.push(`react@${PINNED_REACT_VERSION}`, `react-dom@${PINNED_REACT_VERSION}`);
  }
  if (usesVue) {
    deps.push(`vue@${PINNED_VUE_VERSION}`);
  }
  if (usesSvelte) {
    deps.push(`svelte@${PINNED_SVELTE_VERSION}`);
  }
  return deps;
}

export function rewriteImportSpecifier(specifier: string, sharedDeps: string[] = []): string {
  if (!isBareSpecifier(specifier)) {
    return specifier;
  }
  // Ensure single shared framework runtime instance across user code, compiled templates, and ecosystem libs
  if (specifier === 'react') {
    return `https://esm.sh/react@${PINNED_REACT_VERSION}`;
  }
  if (specifier.startsWith('react/')) {
    return `https://esm.sh/react@${PINNED_REACT_VERSION}/${specifier.slice(6)}`;
  }
  if (specifier === 'react-dom' || specifier.startsWith('react-dom/')) {
    const rest = specifier === 'react-dom' ? '' : `/${specifier.slice(10)}`;
    return `https://esm.sh/react-dom@${PINNED_REACT_VERSION}${rest}?deps=react@${PINNED_REACT_VERSION}`;
  }
  if (specifier === 'vue') {
    return `https://esm.sh/vue@${PINNED_VUE_VERSION}`;
  }
  if (specifier.startsWith('vue/')) {
    return `https://esm.sh/vue@${PINNED_VUE_VERSION}/${specifier.slice(4)}`;
  }
  if (specifier === 'svelte') {
    return `https://esm.sh/svelte@${PINNED_SVELTE_VERSION}`;
  }
  if (specifier.startsWith('svelte/')) {
    return `https://esm.sh/svelte@${PINNED_SVELTE_VERSION}/${specifier.slice(7)}`;
  }

  const baseUrl = `https://esm.sh/${specifier}`;
  if (sharedDeps.length > 0 && !specifier.includes('deps=')) {
    const sep = specifier.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}deps=${sharedDeps.join(',')}`;
  }
  return baseUrl;
}

export function parsePackageSpecifier(specifier: string): {
  specifier: string;
  packageName: string;
  version?: string;
} {
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    const scope = parts[0] ?? '';
    const pkgWithVer = parts[1] ?? '';
    const atIdx = pkgWithVer.indexOf('@');
    if (atIdx > 0) {
      return {
        specifier,
        packageName: `${scope}/${pkgWithVer.slice(0, atIdx)}`,
        version: pkgWithVer.slice(atIdx + 1),
      };
    }
    return { specifier, packageName: `${scope}/${pkgWithVer}`, version: undefined };
  }

  const firstSeg = specifier.split('/')[0] ?? specifier;
  const atIdx = firstSeg.indexOf('@');
  if (atIdx > 0) {
    return {
      specifier,
      packageName: firstSeg.slice(0, atIdx),
      version: firstSeg.slice(atIdx + 1),
    };
  }
  return { specifier, packageName: firstSeg, version: undefined };
}

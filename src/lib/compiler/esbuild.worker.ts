import * as esbuild from 'esbuild-wasm/esm/browser.js';
import esbuildWasmUrl from 'esbuild-wasm/esbuild.wasm?url';
import {
  detectWorkspaceSharedDeps,
  isBareSpecifier,
  isNodeBuiltinSpecifier,
  rewriteImportSpecifier,
} from './import-rewrite';
import { resolveVirtualPath } from './virtual-fs';
import { compileVueSfc } from './vue-loader';
import { compileSvelteFile } from './svelte-loader';

export { resolveVirtualPath };

export interface CompileWorkerRequest {
  id: string;
  files: Record<string, string>;
  entryFile: string;
  target?: 'client' | 'server';
}

export interface CompileWorkerResponse {
  id: string;
  ok: boolean;
  code?: string;
  css?: string;
  error?: string;
  durationMs: number;
}

let initPromise: Promise<void> | null = null;

function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    const resolvedWasmUrl =
      typeof self !== 'undefined' && self.location
        ? new URL(esbuildWasmUrl, self.location.href).href
        : esbuildWasmUrl;
    initPromise = esbuild.initialize({
      wasmURL: resolvedWasmUrl,
      worker: false,
    });
  }
  return initPromise;
}

function inferLoader(filePath: string): esbuild.Loader {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts') || lower.endsWith('.mts')) return 'ts';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.css')) return 'css';
  return 'js';
}

export async function compileVirtualWorkspace(req: {
  files: Record<string, string>;
  entryFile: string;
  target?: 'client' | 'server';
}): Promise<{ code: string; css: string }> {
  await ensureInitialized();

  const extractedCss: string[] = [];
  const target = req.target ?? 'client';
  const sharedDeps = detectWorkspaceSharedDeps(req.files);

  const virtualFsPlugin: esbuild.Plugin = {
    name: 'ts-playground-virtual-fs',
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.kind === 'entry-point') {
          return { path: args.path, namespace: 'vfs' };
        }

        if (isNodeBuiltinSpecifier(args.path)) {
          return {
            errors: [
              {
                text: `Node.js built-in module "${args.path}" is not supported in the browser sandbox. Use a browser-compatible Web API or npm library instead.`,
              },
            ],
          };
        }

        if (isBareSpecifier(args.path)) {
          return {
            path: rewriteImportSpecifier(args.path, sharedDeps),
            external: true,
          };
        }

        if (args.path.startsWith('http://') || args.path.startsWith('https://')) {
          return { path: args.path, external: true };
        }

        const resolved = resolveVirtualPath(req.files, args.importer, args.path);
        if (!resolved) {
          return {
            errors: [{ text: `Could not resolve "${args.path}" from "${args.importer}"` }],
          };
        }
        return { path: resolved, namespace: 'vfs' };
      });

      build.onLoad({ filter: /.*/, namespace: 'vfs' }, async (args) => {
        const source = req.files[args.path];
        if (source === undefined) {
          return { errors: [{ text: `Virtual file not found: ${args.path}` }] };
        }

        if (args.path.endsWith('.css')) {
          extractedCss.push(source);
          return { contents: '', loader: 'js' };
        }

        if (args.path.endsWith('.vue')) {
          const compiled = await compileVueSfc(source, args.path);
          if (compiled.css.trim()) extractedCss.push(compiled.css);
          return { contents: compiled.code, loader: 'ts' };
        }

        if (args.path.endsWith('.svelte')) {
          const compiled = await compileSvelteFile(source, args.path, target);
          if (compiled.css.trim()) extractedCss.push(compiled.css);
          return { contents: compiled.code, loader: 'js' };
        }

        return {
          contents: source,
          loader: inferLoader(args.path),
        };
      });
    },
  };

  const result = await esbuild.build({
    entryPoints: [req.entryFile],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    jsx: 'automatic',
    jsxImportSource: 'react',
    write: false,
    sourcemap: 'inline',
    plugins: [virtualFsPlugin],
  });

  const jsFile = result.outputFiles.find((f) => !f.path.endsWith('.css')) ?? result.outputFiles[0];
  const cssFiles = result.outputFiles.filter((f) => f.path.endsWith('.css')).map((f) => f.text);

  return {
    code: jsFile?.text ?? '',
    css: [...extractedCss, ...cssFiles].join('\n'),
  };
}

if (typeof self !== 'undefined' && typeof postMessage === 'function') {
  self.addEventListener('message', async (event: MessageEvent<CompileWorkerRequest>) => {
    const req = event.data;
    const start = performance.now();
    try {
      const output = await compileVirtualWorkspace(req);
      const response: CompileWorkerResponse = {
        id: req.id,
        ok: true,
        code: output.code,
        css: output.css,
        durationMs: Math.round(performance.now() - start),
      };
      self.postMessage(response);
    } catch (err) {
      const response: CompileWorkerResponse = {
        id: req.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Math.round(performance.now() - start),
      };
      self.postMessage(response);
    }
  });
}

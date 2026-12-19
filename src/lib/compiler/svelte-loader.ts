export interface CompiledSvelteResult {
  code: string;
  css: string;
}

export async function compileSvelteFile(
  source: string,
  filename: string,
  generate: 'client' | 'server' = 'client',
): Promise<CompiledSvelteResult> {
  const compiler = await import('svelte/compiler');
  const result = compiler.compile(source, {
    filename,
    generate,
    css: 'external',
  });
  return {
    code: result.js.code,
    css: result.css?.code ?? '',
  };
}

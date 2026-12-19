const RESOLVE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.vue', '.svelte', '.json', '.css'];

export function resolveVirtualPath(
  files: Record<string, string>,
  importer: string,
  specifier: string,
): string | null {
  const baseDir = importer.includes('/') ? importer.slice(0, importer.lastIndexOf('/')) : '';
  const rawSegments = (specifier.startsWith('/')
    ? specifier.slice(1)
    : baseDir
      ? `${baseDir}/${specifier}`
      : specifier
  ).split('/');

  const resolved: string[] = [];
  for (const seg of rawSegments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }
  const candidate = resolved.join('/');
  if (candidate in files) return candidate;

  for (const ext of RESOLVE_EXTENSIONS) {
    if (`${candidate}${ext}` in files) return `${candidate}${ext}`;
  }
  for (const ext of RESOLVE_EXTENSIONS) {
    if (`${candidate}/index${ext}` in files) return `${candidate}/index${ext}`;
  }
  return null;
}

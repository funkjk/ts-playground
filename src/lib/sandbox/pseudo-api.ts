export interface PseudoRouteMatch {
  pattern: string;
  filePath: string;
  params: Record<string, string>;
}

/**
 * Converts virtual API file paths like:
 *   - api/items.ts -> /api/items
 *   - api/users/[id].ts -> /api/users/[id]
 *   - routes/api/items/+server.ts -> /api/items
 *   - routes/api/users/[id]/+server.ts -> /api/users/[id]
 */
export function extractApiRoutePattern(filePath: string): string | null {
  const normalized = filePath.replace(/^\/+/, '');
  if (/^routes\/api\/.+\/\+server\.(ts|js)$/.test(normalized)) {
    const stripped = normalized
      .replace(/^routes/, '')
      .replace(/\/\+server\.(ts|js)$/, '');
    return stripped || '/api';
  }
  if (/^api\/.+\.(ts|js)$/.test(normalized)) {
    const stripped = '/' + normalized.replace(/\.(ts|js)$/, '').replace(/\/index$/, '');
    return stripped;
  }
  return null;
}

/**
 * Converts virtual page file paths like:
 *   - routes/+page.svelte -> /
 *   - routes/about/+page.svelte -> /about
 *   - routes/users/[id]/+page.tsx -> /users/[id]
 */
export function extractPageRoutePattern(filePath: string): string | null {
  const normalized = filePath.replace(/^\/+/, '');
  if (/^routes\/(\+page|.*\/\+page)\.(ts|tsx|js|jsx|vue|svelte)$/.test(normalized)) {
    const stripped = normalized
      .replace(/^routes/, '')
      .replace(/\/\+page\.(ts|tsx|js|jsx|vue|svelte)$/, '');
    return stripped || '/';
  }
  return null;
}

export function matchRoutePattern(
  pattern: string,
  pathname: string,
): Record<string, string> | null {
  const cleanPattern = pattern.replace(/\/+$/, '') || '/';
  const cleanPath = pathname.split('?')[0]?.replace(/\/+$/, '') || '/';

  if (cleanPattern === '/' && cleanPath === '/') return {};

  const patSegs = cleanPattern.split('/').filter(Boolean);
  const pathSegs = cleanPath.split('/').filter(Boolean);
  if (patSegs.length !== pathSegs.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patSegs.length; i++) {
    const pat = patSegs[i] ?? '';
    const actual = pathSegs[i] ?? '';
    if (pat.startsWith('[') && pat.endsWith(']')) {
      const key = pat.slice(1, -1);
      params[key] = decodeURIComponent(actual);
    } else if (pat !== actual) {
      return null;
    }
  }
  return params;
}

export function resolvePseudoApiRoute(
  files: Record<string, string>,
  requestPath: string,
): PseudoRouteMatch | null {
  const candidates: Array<{ pattern: string; filePath: string }> = [];
  for (const filePath of Object.keys(files)) {
    const pattern = extractApiRoutePattern(filePath);
    if (pattern) candidates.push({ pattern, filePath });
  }
  // Prefer static segments over dynamic [param] segments
  candidates.sort((a, b) => {
    const aDyn = (a.pattern.match(/\[/g) ?? []).length;
    const bDyn = (b.pattern.match(/\[/g) ?? []).length;
    return aDyn - bDyn;
  });

  for (const item of candidates) {
    const params = matchRoutePattern(item.pattern, requestPath);
    if (params) {
      return { pattern: item.pattern, filePath: item.filePath, params };
    }
  }
  return null;
}

export function listPseudoApiFiles(files: Record<string, string>): Array<{
  pattern: string;
  filePath: string;
}> {
  const list: Array<{ pattern: string; filePath: string }> = [];
  for (const filePath of Object.keys(files)) {
    const pattern = extractApiRoutePattern(filePath);
    if (pattern) list.push({ pattern, filePath });
  }
  return list;
}

export function listPseudoPageFiles(files: Record<string, string>): Array<{
  pattern: string;
  filePath: string;
}> {
  const list: Array<{ pattern: string; filePath: string }> = [];
  for (const filePath of Object.keys(files)) {
    const pattern = extractPageRoutePattern(filePath);
    if (pattern) list.push({ pattern, filePath });
  }
  return list;
}

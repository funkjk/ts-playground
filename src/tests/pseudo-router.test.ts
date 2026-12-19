import { describe, expect, it } from 'vitest';
import {
  extractApiRoutePattern,
  extractPageRoutePattern,
  matchRoutePattern,
  resolvePseudoApiRoute,
} from '$lib/sandbox/pseudo-api';
import { buildPseudoFullstackVirtualFiles } from '$lib/sandbox/pseudo-ssr';

describe('pseudo API & pseudo page router', () => {
  it('extracts API and page route patterns from SvelteKit and Next/Nuxt style paths', () => {
    expect(extractApiRoutePattern('routes/api/items/+server.ts')).toBe('/api/items');
    expect(extractApiRoutePattern('api/users/[id].ts')).toBe('/api/users/[id]');
    expect(extractPageRoutePattern('routes/+page.tsx')).toBe('/');
    expect(extractPageRoutePattern('routes/users/[id]/+page.tsx')).toBe('/users/[id]');
  });

  it('matches static and dynamic routes and prefers static segments', () => {
    expect(matchRoutePattern('/api/users/[id]', '/api/users/42')).toEqual({ id: '42' });
    expect(matchRoutePattern('/api/users/[id]', '/api/users/42/posts')).toBeNull();

    const files = {
      'routes/api/users/[id]/+server.ts': '',
      'routes/api/users/me/+server.ts': '',
    };
    expect(resolvePseudoApiRoute(files, '/api/users/me')?.filePath).toBe(
      'routes/api/users/me/+server.ts',
    );
    expect(resolvePseudoApiRoute(files, '/api/users/99')).toEqual({
      pattern: '/api/users/[id]',
      filePath: 'routes/api/users/[id]/+server.ts',
      params: { id: '99' },
    });
  });

  it('builds isolated bootstrap module without referencing parent localStorage', () => {
    const out = buildPseudoFullstackVirtualFiles({
      'routes/api/items/+server.ts': 'export const GET = () => new Response("ok");',
      'routes/+page.tsx': 'export default function Page() { return null; }',
    });
    expect(out.entryFile).toBe('__virtual_fullstack_entry__.ts');
    const code = out.files[out.entryFile] ?? '';
    expect(code).toContain('__API_ROUTES');
    expect(code).toContain('__PAGE_ROUTES');
    expect(code).not.toContain('window.parent.localStorage');
  });
});

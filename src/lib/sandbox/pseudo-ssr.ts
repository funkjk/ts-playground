import { listPseudoApiFiles, listPseudoPageFiles } from './pseudo-api';

/**
 * Generates an in-sandbox bootstrap entry module for pseudo-fullstack workspaces.
 * Everything runs strictly inside <iframe sandbox="allow-scripts"> with zero parent-origin access.
 */
export function buildPseudoFullstackVirtualFiles(
  originalFiles: Record<string, string>,
  initialRoute = '/',
): { files: Record<string, string>; entryFile: string } {
  const apiRoutes = listPseudoApiFiles(originalFiles);
  const pageRoutes = listPseudoPageFiles(originalFiles);

  if (apiRoutes.length === 0 && pageRoutes.length === 0) {
    return { files: originalFiles, entryFile: '' };
  }

  const apiImports = apiRoutes
    .map((r, i) => `import * as __api_${i} from "./${r.filePath}";`)
    .join('\n');
  const apiRegistry = apiRoutes
    .map((r, i) => `  { pattern: ${JSON.stringify(r.pattern)}, mod: __api_${i} }`)
    .join(',\n');

  const pageImports = pageRoutes
    .map((r, i) => `import __page_${i} from "./${r.filePath}";`)
    .join('\n');
  const pageRegistry = pageRoutes
    .map((r, i) => `  { pattern: ${JSON.stringify(r.pattern)}, filePath: ${JSON.stringify(r.filePath)}, mod: __page_${i} }`)
    .join(',\n');

  const bootstrapCode = `
${apiImports}
${pageImports}

const __API_ROUTES = [
${apiRegistry}
];

const __PAGE_ROUTES = [
${pageRegistry}
];

function __match(pattern, pathname) {
  const cleanP = pattern.replace(/\\/+$/, '') || '/';
  const cleanPath = (pathname.split('?')[0] || '/').replace(/\\/+$/, '') || '/';
  if (cleanP === '/' && cleanPath === '/') return {};
  const pSegs = cleanP.split('/').filter(Boolean);
  const aSegs = cleanPath.split('/').filter(Boolean);
  if (pSegs.length !== aSegs.length) return null;
  const params = {};
  for (let i = 0; i < pSegs.length; i++) {
    if (pSegs[i].startsWith('[') && pSegs[i].endsWith(']')) {
      params[pSegs[i].slice(1, -1)] = decodeURIComponent(aSegs[i]);
    } else if (pSegs[i] !== aSegs[i]) {
      return null;
    }
  }
  return params;
}

if (__API_ROUTES.length > 0) {
  const __origFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    const parsed = rawUrl.startsWith('/') ? new URL(rawUrl, 'http://sandbox.local') : null;
    if (parsed && parsed.pathname.startsWith('/api')) {
      const start = performance.now();
      const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      for (const route of __API_ROUTES) {
        const params = __match(route.pattern, parsed.pathname);
        if (params) {
          const handler = route.mod[method] || route.mod.default;
          if (typeof handler !== 'function') {
            const res = new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
              status: 405,
              headers: { 'content-type': 'application/json' },
            });
            window.__tsPlaygroundReportApi?.(method, parsed.pathname, 405, performance.now() - start, '{"error":"Method Not Allowed"}');
            return res;
          }
          try {
            const req = new Request(parsed.toString(), { method, headers: init?.headers, body: init?.body });
            const res = await handler(req, { params, url: parsed });
            const cloned = res.clone();
            const preview = (await cloned.text()).slice(0, 400);
            window.__tsPlaygroundReportApi?.(method, parsed.pathname, res.status, performance.now() - start, preview);
            return res;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            window.__tsPlaygroundReportApi?.(method, parsed.pathname, 500, performance.now() - start, msg);
            return new Response(JSON.stringify({ error: msg }), {
              status: 500,
              headers: { 'content-type': 'application/json' },
            });
          }
        }
      }
      window.__tsPlaygroundReportApi?.(method, parsed.pathname, 404, performance.now() - start, 'Not Found');
      return new Response(JSON.stringify({ error: 'Not Found' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    }
    return __origFetch(input, init);
  };
}

async function __renderRoute(routePath) {
  const root = document.getElementById('root');
  if (!root || __PAGE_ROUTES.length === 0) return;

  for (const route of __PAGE_ROUTES) {
    const params = __match(route.pattern, routePath);
    if (!params) continue;

    root.innerHTML = '';
    const Component = route.mod;
    if (route.filePath.endsWith('.tsx') || route.filePath.endsWith('.jsx')) {
      const ReactMod = await import('react');
      const React = ReactMod.default ?? ReactMod;
      const ReactDOMServerMod = await import('react-dom/server');
      const renderToString = ReactDOMServerMod.renderToString ?? ReactDOMServerMod.default?.renderToString;
      const ReactDOMClientMod = await import('react-dom/client');
      const hydrateRoot = ReactDOMClientMod.hydrateRoot ?? ReactDOMClientMod.default?.hydrateRoot;
      const createRoot = ReactDOMClientMod.createRoot ?? ReactDOMClientMod.default?.createRoot;
      const element = React.createElement(Component, { params, route: routePath });
      if (typeof renderToString === 'function') {
        const ssrHtml = renderToString(element);
        window.__tsPlaygroundReportSsr?.(routePath, ssrHtml);
        root.innerHTML = ssrHtml;
        if (typeof hydrateRoot === 'function') {
          hydrateRoot(root, element);
        } else {
          createRoot(root).render(element);
        }
      } else {
        createRoot(root).render(element);
      }
      return;
    }
    if (route.filePath.endsWith('.vue')) {
      const Vue = await import('vue');
      const VueServer = await import('vue/server-renderer');
      const ssrApp = Vue.createSSRApp(Component, { params, route: routePath });
      const ssrHtml = await VueServer.renderToString(ssrApp);
      window.__tsPlaygroundReportSsr?.(routePath, ssrHtml);
      root.innerHTML = ssrHtml;
      Vue.createSSRApp(Component, { params, route: routePath }).mount(root);
      return;
    }
    if (typeof Component === 'function') {
      const html = await Component({ params, route: routePath, root });
      if (typeof html === 'string') {
        window.__tsPlaygroundReportSsr?.(routePath, html);
        root.innerHTML = html;
      }
      return;
    }
  }
  root.innerHTML = '<div style="padding:16px;color:#f87171;font-family:monospace;">404 — No virtual route matched ' + routePath + '</div>';
}

window.__tsPlaygroundNavigate = (nextRoute) => {
  __renderRoute(nextRoute);
};

if (__PAGE_ROUTES.length > 0) {
  await __renderRoute(${JSON.stringify(initialRoute)});
}
`;

  const entryFile = '__virtual_fullstack_entry__.ts';
  return {
    files: { ...originalFiles, [entryFile]: bootstrapCode },
    entryFile,
  };
}

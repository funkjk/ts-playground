import { describe, expect, it } from 'vitest';
import { resolveVirtualPath } from '$lib/compiler/virtual-fs';
import { discoverWorkspaceSkills } from '$lib/ai/skills/registry';
import { detectWorkspaceFramework, normalizeStoredWorkspace } from '$lib/types/domain';

describe('multi-file virtual resolution & workspace skill discovery', () => {
  it('resolves relative paths with extension and index inference', () => {
    const files: Record<string, string> = {
      'src/main.tsx': '',
      'src/components/Counter.tsx': '',
      'src/utils/index.ts': '',
      'src/styles.css': '',
    };

    expect(resolveVirtualPath(files, 'src/main.tsx', './components/Counter')).toBe(
      'src/components/Counter.tsx',
    );
    expect(resolveVirtualPath(files, 'src/main.tsx', './utils')).toBe('src/utils/index.ts');
    expect(resolveVirtualPath(files, 'src/components/Counter.tsx', '../styles.css')).toBe(
      'src/styles.css',
    );
    expect(resolveVirtualPath(files, 'src/main.tsx', './missing')).toBeNull();
  });

  it('auto-discovers .agents/skills/*/SKILL.md and AGENTS.md in multi-file workspaces', () => {
    const res = discoverWorkspaceSkills({
      'AGENTS.md': { content: 'Strict TypeScript only.' },
      '.agents/skills/react-best/SKILL.md': {
        content: '---\nname: react-best\ndescription: React hooks guidelines.\n---\nPrefer pure components.',
      },
      'src/App.tsx': { content: 'export default () => null;' },
    });

    expect(res.agentsMd).toBe('Strict TypeScript only.');
    expect(res.skills.map((s) => s.name)).toEqual(['react-best']);
  });

  it('auto-detects framework from workspace files and normalizes legacy workspaces', () => {
    expect(detectWorkspaceFramework({ 'main.ts': 'console.log(1);' })).toBe('ts');
    expect(detectWorkspaceFramework({ 'src/App.tsx': 'export default () => <div />;' })).toBe('react');
    expect(detectWorkspaceFramework({ 'src/App.vue': '<template><div/></template>' })).toBe('vue');
    expect(detectWorkspaceFramework({ 'src/App.svelte': '<script>let x = $state(0);</script>' })).toBe(
      'svelte',
    );

    const legacy = normalizeStoredWorkspace({
      id: 'ws-legacy',
      title: 'Legacy Fullstack',
      kind: 'draft',
      mode: 'pseudo-fullstack',
      entryFile: 'routes/+page.tsx',
      files: {
        'routes/+page.tsx': { path: 'routes/+page.tsx', language: 'tsx', content: '' },
      },
    });
    expect(legacy.kind).toBe('local');
    expect(legacy.executionMode).toBe('pseudo-fullstack');
  });
});

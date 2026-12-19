import { describe, expect, it } from 'vitest';
import { extractInvokedSkillNames, parseSkillMarkdown } from '$lib/ai/skills/parser';
import {
  buildSystemPromptWithSkills,
  discoverWorkspaceSkills,
  mergeSkillsWithPrecedence,
} from '$lib/ai/skills/registry';
import { BUILTIN_SKILLS } from '$lib/ai/skills/builtin-skills';

describe('Agent Skills parser & progressive disclosure registry', () => {
  it('parses valid SKILL.md frontmatter and rejects invalid names', () => {
    const skill = parseSkillMarkdown(
      `---\nname: zod-helper\ndescription: Helps design strict Zod schemas.\n---\n\nAlways use z.infer.`,
      'user',
    );
    expect(skill.name).toBe('zod-helper');
    expect(skill.description).toBe('Helps design strict Zod schemas.');
    expect(skill.body).toContain('z.infer');

    expect(() =>
      parseSkillMarkdown(`---\nname: Bad Name!\ndescription: nope\n---\nbody`, 'user'),
    ).toThrow();
  });

  it('discovers .agents/skills/*/SKILL.md, references/*.md, and AGENTS.md while ignoring scripts/', () => {
    const discovered = discoverWorkspaceSkills({
      'AGENTS.md': { content: 'Always use Svelte 5 runes.' },
      '.agents/skills/svelte5-rules/SKILL.md': {
        content: `---\nname: svelte5-rules\ndescription: Enforce Svelte 5 runes.\n---\nUse $state and $derived.`,
      },
      '.agents/skills/svelte5-rules/references/runes.md': {
        content: 'Runes cheat sheet content.',
      },
      '.agents/skills/svelte5-rules/scripts/run.sh': {
        content: 'echo should never execute',
      },
    });

    expect(discovered.agentsMd).toContain('Svelte 5 runes');
    expect(discovered.skills).toHaveLength(1);
    expect(discovered.skills[0]?.references['runes.md']).toContain('cheat sheet');
    expect(Object.keys(discovered.skills[0]?.references ?? {})).not.toContain('run.sh');
  });

  it('applies progressive disclosure: metadata only until invoked via /skill-name', () => {
    const merged = mergeSkillsWithPrecedence({ userSkills: [], workspaceSkills: [] });
    const names = new Set(merged.map((s) => s.name));
    expect(extractInvokedSkillNames('Please /fix-error on line 10', names)).toEqual(['fix-error']);

    const baseOnly = buildSystemPromptWithSkills({
      basePrompt: 'BASE',
      availableSkills: BUILTIN_SKILLS,
      invokedSkillNames: [],
    });
    expect(baseOnly).toContain('/fix-error:');
    expect(baseOnly).not.toContain('## Activated Skill Instructions');

    const activated = buildSystemPromptWithSkills({
      basePrompt: 'BASE',
      availableSkills: BUILTIN_SKILLS,
      invokedSkillNames: ['fix-error'],
    });
    expect(activated).toContain('## Activated Skill Instructions');
    expect(activated).toContain('### Active Skill: /fix-error');
  });
});

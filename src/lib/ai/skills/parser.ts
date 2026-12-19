import {
  createId,
  SKILL_NAME_REGEX,
  type AgentSkill,
  type AgentSkillSource,
} from '$lib/types/domain';

export function parseSkillMarkdown(
  rawMarkdown: string,
  source: AgentSkillSource,
  sourcePath?: string,
  references: Record<string, string> = {},
): AgentSkill {
  const trimmed = rawMarkdown.trim();
  const match = trimmed.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    throw new Error('SKILL.md must begin with YAML frontmatter delimited by ---');
  }

  const frontmatter = match[1] ?? '';
  const body = (match[2] ?? '').trim();

  let name = '';
  let description = '';

  const lines = frontmatter.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    let val = (kv[2] ?? '').trim();

    if (val === '>' || val === '|-' || val === '|') {
      const folded: string[] = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1] ?? '')) {
        i += 1;
        folded.push((lines[i] ?? '').trim());
      }
      val = folded.join(' ');
    } else {
      val = val.replace(/^['"]|['"]$/g, '');
    }

    if (key === 'name') name = val;
    if (key === 'description') description = val;
  }

  if (!SKILL_NAME_REGEX.test(name)) {
    throw new Error(
      `Invalid skill name "${name}". Must match ${SKILL_NAME_REGEX.toString()} (lowercase alphanumeric, hyphen, underscore).`,
    );
  }
  if (description.length < 1 || description.length > 500) {
    throw new Error('Skill description must be between 1 and 500 characters.');
  }

  return {
    id: `${source}:${name}`,
    name,
    description,
    body,
    references,
    source,
    enabled: true,
    sourcePath,
    updatedAt: new Date().toISOString(),
  };
}

export function serializeSkillToMarkdown(skill: Pick<AgentSkill, 'name' | 'description' | 'body'>): string {
  return `---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.description)}\n---\n\n${skill.body.trim()}\n`;
}

export function extractInvokedSkillNames(prompt: string, availableNames: Set<string>): string[] {
  const found: string[] = [];
  const regex = /(?:^|\s)\/([a-z0-9][a-z0-9_-]{0,63})\b/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(prompt)) !== null) {
    const name = m[1];
    if (name && availableNames.has(name) && !found.includes(name)) {
      found.push(name);
    }
  }
  return found;
}

export function createCustomSkillId(): string {
  return createId('skill');
}

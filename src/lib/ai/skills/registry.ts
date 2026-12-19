import type { AgentSkill } from '$lib/types/domain';
import { BUILTIN_SKILLS } from './builtin-skills';
import { parseSkillMarkdown } from './parser';

export interface DiscoveredWorkspaceSkills {
  agentsMd?: string;
  skills: AgentSkill[];
  parseErrors: Array<{ path: string; error: string }>;
}

/**
 * Discovers AGENTS.md and .agents/skills/<name>/SKILL.md (plus sibling references/*.md)
 * from the virtual workspace. Intentionally ignores any scripts/ files for browser security.
 */
export function discoverWorkspaceSkills(
  files: Record<string, { content: string }>,
): DiscoveredWorkspaceSkills {
  const skills: AgentSkill[] = [];
  const parseErrors: Array<{ path: string; error: string }> = [];
  let agentsMd: string | undefined;

  for (const [path, file] of Object.entries(files)) {
    const normalized = path.replace(/^\/+/, '');
    if (normalized === 'AGENTS.md' || normalized === 'GEMINI.md') {
      agentsMd = file.content.trim();
      continue;
    }

    const skillMatch = normalized.match(/^\.agents\/skills\/([^/]+)\/SKILL\.md$/);
    if (skillMatch) {
      const folder = skillMatch[1]!;
      const refPrefix = `.agents/skills/${folder}/references/`;
      const references: Record<string, string> = {};
      for (const [otherPath, otherFile] of Object.entries(files)) {
        const cleanOther = otherPath.replace(/^\/+/, '');
        if (cleanOther.startsWith(refPrefix) && cleanOther.endsWith('.md')) {
          references[cleanOther.slice(refPrefix.length)] = otherFile.content;
        }
      }

      try {
        skills.push(parseSkillMarkdown(file.content, 'workspace', normalized, references));
      } catch (err) {
        parseErrors.push({
          path: normalized,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return { agentsMd, skills, parseErrors };
}

/**
 * Resolves effective skills with precedence: workspace > user > builtin.
 */
export function mergeSkillsWithPrecedence(input: {
  userSkills: AgentSkill[];
  workspaceSkills: AgentSkill[];
}): AgentSkill[] {
  const byName = new Map<string, AgentSkill>();
  for (const s of BUILTIN_SKILLS) byName.set(s.name, s);
  for (const s of input.userSkills) byName.set(s.name, s);
  for (const s of input.workspaceSkills) byName.set(s.name, s);
  return Array.from(byName.values());
}

/**
 * Progressive Disclosure prompt builder:
 * - Always injects only name + description catalog for enabled skills (low token footprint).
 * - Expands full SKILL.md body + references/*.md ONLY for explicitly invoked skills.
 */
export function buildSystemPromptWithSkills(input: {
  basePrompt: string;
  agentsMd?: string;
  availableSkills: AgentSkill[];
  invokedSkillNames: string[];
}): string {
  const sections: string[] = [input.basePrompt.trim()];

  if (input.agentsMd?.trim()) {
    sections.push(`## Project Instructions (AGENTS.md)\n${input.agentsMd.trim()}`);
  }

  const enabled = input.availableSkills.filter((s) => s.enabled);
  if (enabled.length > 0) {
    const catalog = enabled.map((s) => `- /${s.name}: ${s.description}`).join('\n');
    sections.push(`## Available Agent Skills (Metadata Only)\n${catalog}`);
  }

  const invokedSet = new Set(input.invokedSkillNames);
  const expanded = enabled.filter((s) => invokedSet.has(s.name));
  if (expanded.length > 0) {
    const blocks = expanded.map((skill) => {
      const refBlocks = Object.entries(skill.references ?? {})
        .map(([refName, refContent]) => `### Reference: ${refName}\n${refContent.trim()}`)
        .join('\n\n');
      return [
        `### Active Skill: /${skill.name}`,
        skill.body.trim(),
        refBlocks,
      ]
        .filter(Boolean)
        .join('\n\n');
    });
    sections.push(`## Activated Skill Instructions\n${blocks.join('\n\n')}`);
  }

  return sections.join('\n\n');
}

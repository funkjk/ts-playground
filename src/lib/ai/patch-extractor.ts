import { createId, type CodePatchProposal } from '$lib/types/domain';

const CODE_FENCE_REGEX = /```([a-zA-Z0-9_.-]*)(?:[ \t]+([^\n]+))?\r?\n([\s\S]*?)```/g;

export function extractCodePatches(
  markdown: string,
  defaultFilePath: string,
): CodePatchProposal[] {
  const patches: CodePatchProposal[] = [];
  let match: RegExpExecArray | null;
  CODE_FENCE_REGEX.lastIndex = 0;

  while ((match = CODE_FENCE_REGEX.exec(markdown)) !== null) {
    const lang = (match[1] || 'ts').toLowerCase();
    const meta = (match[2] || '').trim();
    const code = match[3] ?? '';
    if (!code.trim()) continue;

    // Detect optional filename hint like ```ts file=src/App.tsx or ```tsx src/App.tsx
    let filePath = defaultFilePath;
    const fileHintMatch = meta.match(/(?:file=)?([a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+)/);
    if (fileHintMatch?.[1]) {
      filePath = fileHintMatch[1];
    }

    patches.push({
      id: createId('patch'),
      filePath,
      language: lang,
      proposedCode: code.replace(/\n$/, ''),
      applied: false,
    });
  }

  return patches;
}

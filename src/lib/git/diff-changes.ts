import type { GitFileChange } from '$lib/types/domain';

export function computeGitFileChanges(
  baseFiles: Record<string, string>,
  currentFiles: Record<string, string>,
): GitFileChange[] {
  const allPaths = new Set([...Object.keys(baseFiles), ...Object.keys(currentFiles)]);
  const sorted = Array.from(allPaths).sort((a, b) => a.localeCompare(b));
  const changes: GitFileChange[] = [];

  for (const path of sorted) {
    const inBase = path in baseFiles;
    const inCurrent = path in currentFiles;
    const before = baseFiles[path] ?? '';
    const after = currentFiles[path] ?? '';

    if (!inBase && inCurrent) {
      changes.push({ path, status: 'added', before: '', after });
    } else if (inBase && !inCurrent) {
      changes.push({ path, status: 'deleted', before, after: '' });
    } else if (before !== after) {
      changes.push({ path, status: 'modified', before, after });
    }
  }

  return changes;
}

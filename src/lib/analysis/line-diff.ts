import { diffLines } from 'diff';

export interface DiffLine {
  kind: 'equal' | 'insert' | 'delete';
  oldLine?: number;
  newLine?: number;
  text: string;
}

export interface LineDiffSummary {
  lines: DiffLine[];
  additions: number;
  deletions: number;
}

export function computeLineDiff(before: string, after: string): LineDiffSummary {
  const parts = diffLines(before, after);
  const lines: DiffLine[] = [];
  let oldNum = 1;
  let newNum = 1;
  let additions = 0;
  let deletions = 0;

  for (const part of parts) {
    const rawLines = part.value.split('\n');
    // Drop trailing empty string produced by trailing newline
    if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
      rawLines.pop();
    }

    for (const text of rawLines) {
      if (part.added) {
        additions += 1;
        lines.push({ kind: 'insert', newLine: newNum++, text });
      } else if (part.removed) {
        deletions += 1;
        lines.push({ kind: 'delete', oldLine: oldNum++, text });
      } else {
        lines.push({ kind: 'equal', oldLine: oldNum++, newLine: newNum++, text });
      }
    }
  }

  return { lines, additions, deletions };
}

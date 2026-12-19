import type { AgentSkill } from '$lib/types/domain';
import { parseSkillMarkdown } from './parser';

const BUILTIN_SKILL_DOCS: string[] = [
  `---
name: explain
description: Explain how the active TypeScript code works, including types, control flow, and npm packages.
---

Explain the user's code concisely in clear steps:
1. Summarize the overall purpose in 1-2 sentences.
2. Walk through key TypeScript types, data flow, and external npm packages used.
3. Highlight any subtle edge cases or potential pitfalls.
`,
  `---
name: fix-error
description: Diagnose runtime or compile errors from the console and propose a complete fixed code block.
---

Analyze the attached code and console/runtime errors:
1. Identify the exact root cause in 1-2 sentences.
2. Provide a clean, complete TypeScript code block that fixes the issue so the user can preview the diff and apply it in one click.
3. Keep strict TypeScript safety (avoid \`any\`).
`,
  `---
name: stronger-types
description: Refactor the code to use stricter TypeScript types, discriminated unions, or Zod validation.
---

Strengthen the TypeScript types in the attached code:
1. Eliminate implicit/explicit \`any\`, unsafe casts, and unvalidated external inputs.
2. Prefer discriminated unions, \`readonly\` where helpful, and inferred schema types.
3. Return a complete updated code block ready for 1-click diff & apply.
`,
  `---
name: library-example
description: Suggest a clean runnable example using an npm library imported via esm.sh.
---

Create a concise, immediately runnable TypeScript example demonstrating the requested npm library:
1. Use standard bare ESM imports (e.g., \`import { z } from "zod"\`) compatible with browser \`esm.sh\`.
2. Avoid Node.js-only modules like \`fs\` or \`child_process\`.
3. Include \`console.log\` output so results are immediately visible when the user clicks Apply & Run.
`,
];

export const BUILTIN_SKILLS: AgentSkill[] = BUILTIN_SKILL_DOCS.map((doc) =>
  parseSkillMarkdown(doc, 'builtin'),
);

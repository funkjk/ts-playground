import type { Workspace } from '$lib/types/domain';

const NOW = '2026-12-19T00:00:00.000Z';

export const P1_PRESETS: Workspace[] = [
  {
    id: 'preset-zod-validation',
    title: 'Zod Schema Validation',
    kind: 'preset',
    mode: 'ts',
    executionMode: 'entry',
    entryFile: 'main.ts',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'main.ts': {
        path: 'main.ts',
        language: 'ts',
        content: `import { z } from "zod";

const UserSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(2),
  role: z.enum(["admin", "editor", "viewer"]),
  tags: z.array(z.string()).default([]),
});

type User = z.infer<typeof UserSchema>;

const validUser: User = UserSchema.parse({
  id: 1,
  name: "Ada Lovelace",
  role: "admin",
  tags: ["typescript", "wasm"],
});

console.log("Parsed valid user:", validUser);

const badResult = UserSchema.safeParse({
  id: -5,
  name: "A",
  role: "guest",
});

if (!badResult.success) {
  console.warn("Validation issues:", badResult.error.issues);
}
`,
      },
    },
  },
  {
    id: 'preset-date-fns',
    title: 'Date Formatting (date-fns)',
    kind: 'preset',
    mode: 'ts',
    executionMode: 'entry',
    entryFile: 'main.ts',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'main.ts': {
        path: 'main.ts',
        language: 'ts',
        content: `import { addDays, format, differenceInDays } from "date-fns";

const today = new Date();
const releaseDay = addDays(today, 14);

console.log("Today:", format(today, "yyyy-MM-dd (EEE)"));
console.log("Target release:", format(releaseDay, "yyyy-MM-dd"));
console.log("Days remaining:", differenceInDays(releaseDay, today));

console.table([
  { milestone: "MVP", target: format(addDays(today, 3), "yyyy-MM-dd") },
  { milestone: "Beta", target: format(addDays(today, 7), "yyyy-MM-dd") },
  { milestone: "Launch", target: format(releaseDay, "yyyy-MM-dd") },
]);
`,
      },
    },
  },
  {
    id: 'preset-async-types',
    title: 'Async & Strict Types',
    kind: 'preset',
    mode: 'ts',
    executionMode: 'entry',
    entryFile: 'main.ts',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'main.ts': {
        path: 'main.ts',
        language: 'ts',
        content: `type Result<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchScore(user: string): Promise<Result<{ user: string; score: number }>> {
  await delay(120);
  if (!user.trim()) {
    return { ok: false, error: new Error("Username cannot be empty") };
  }
  return { ok: true, value: { user, score: user.length * 42 } };
}

const results = await Promise.all([
  fetchScore("Kenji"),
  fetchScore("Antigravity"),
  fetchScore(""),
]);

for (const res of results) {
  if (res.ok) {
    console.log("Score:", res.value);
  } else {
    console.error("Failed:", res.error.message);
  }
}
`,
      },
    },
  },
  {
    id: 'preset-canvas-visual',
    title: 'Canvas Visualization',
    kind: 'preset',
    mode: 'ts',
    executionMode: 'entry',
    entryFile: 'main.ts',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'main.ts': {
        path: 'main.ts',
        language: 'ts',
        content: `const root = document.getElementById("root")!;
root.innerHTML = "";

const canvas = document.createElement("canvas");
canvas.width = 420;
canvas.height = 240;
canvas.style.borderRadius = "10px";
canvas.style.border = "1px solid #334155";
root.appendChild(canvas);

const ctx = canvas.getContext("2d")!;
ctx.fillStyle = "#0f172a";
ctx.fillRect(0, 0, canvas.width, canvas.height);

const bars = [48, 92, 130, 84, 168, 140, 192];
bars.forEach((height, idx) => {
  const x = 28 + idx * 54;
  const y = canvas.height - height - 24;
  ctx.fillStyle = \`hsl(\${200 + idx * 14}, 85%, 60%)\`;
  ctx.fillRect(x, y, 34, height);
});

console.log("Rendered bar chart on Preview tab!", { bars });
`,
      },
    },
  },
  {
    id: 'preset-empty-ts',
    title: 'Empty TypeScript',
    kind: 'preset',
    mode: 'ts',
    executionMode: 'entry',
    entryFile: 'main.ts',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'main.ts': {
        path: 'main.ts',
        language: 'ts',
        content: `// Start writing TypeScript here. Any npm import (e.g. "dayjs", "zod") resolves via esm.sh.
console.log("Hello, ts-playground!");
`,
      },
    },
  },
];

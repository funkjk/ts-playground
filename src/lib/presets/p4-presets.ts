import type { Workspace } from '$lib/types/domain';

const NOW = '2026-12-19T00:00:00.000Z';

export const P4_PRESETS: Workspace[] = [
  {
    id: 'preset-react-zustand',
    title: 'React + Zustand Counter',
    kind: 'preset',
    mode: 'react',
    executionMode: 'entry',
    entryFile: 'src/main.tsx',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'src/store.ts': {
        path: 'src/store.ts',
        language: 'ts',
        content: `import { create } from "zustand";

interface CounterState {
  count: number;
  inc: () => void;
  dec: () => void;
  reset: () => void;
}

export const useCounter = create<CounterState>((set) => ({
  count: 0,
  inc: () => set((s) => ({ count: s.count + 1 })),
  dec: () => set((s) => ({ count: s.count - 1 })),
  reset: () => set({ count: 0 }),
}));
`,
      },
      'src/App.tsx': {
        path: 'src/App.tsx',
        language: 'tsx',
        content: `import React from "react";
import { useCounter } from "./store";

export default function App() {
  const { count, inc, dec, reset } = useCounter();
  return (
    <div style={{ fontFamily: "system-ui", padding: 16 }}>
      <h2 style={{ margin: "0 0 12px" }}>React + Zustand Multi-File Demo</h2>
      <p style={{ fontSize: 28, fontWeight: 700, margin: "8px 0" }}>{count}</p>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={dec}>-1</button>
        <button onClick={inc}>+1</button>
        <button onClick={reset}>Reset</button>
      </div>
    </div>
  );
}
`,
      },
      'src/main.tsx': {
        path: 'src/main.tsx',
        language: 'tsx',
        content: `import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

const root = document.getElementById("root")!;
createRoot(root).render(<App />);
console.log("Mounted React + Zustand app in isolated sandbox!");
`,
      },
    },
  },
  {
    id: 'preset-vue-sfc',
    title: 'Vue 3 SFC Interactive Card',
    kind: 'preset',
    mode: 'vue',
    executionMode: 'entry',
    entryFile: 'src/main.ts',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'src/App.vue': {
        path: 'src/App.vue',
        language: 'vue',
        content: `<script setup lang="ts">
import { ref, computed } from "vue";

const items = ref<string[]>(["TypeScript", "Vue SFC", "esm.sh"]);
const draft = ref("");
const count = computed(() => items.value.length);

function addItem() {
  const v = draft.value.trim();
  if (!v) return;
  items.value.push(v);
  draft.value = "";
}
</script>

<template>
  <div class="card">
    <h2>Vue 3 SFC ({{ count }} items)</h2>
    <div class="row">
      <input v-model="draft" placeholder="Add a tag..." @keyup.enter="addItem" />
      <button @click="addItem">Add</button>
    </div>
    <ul>
      <li v-for="(item, idx) in items" :key="idx">{{ item }}</li>
    </ul>
  </div>
</template>

<style scoped>
.card { font-family: system-ui; padding: 16px; }
.row { display: flex; gap: 8px; margin-bottom: 12px; }
</style>
`,
      },
      'src/main.ts': {
        path: 'src/main.ts',
        language: 'ts',
        content: `import { createApp } from "vue";
import App from "./App.vue";

createApp(App).mount("#root");
console.log("Mounted Vue 3 SFC app!");
`,
      },
    },
  },
  {
    id: 'preset-svelte5-runes',
    title: 'Svelte 5 Runes Multi-File',
    kind: 'preset',
    mode: 'svelte',
    executionMode: 'entry',
    entryFile: 'src/main.ts',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'src/math.ts': {
        path: 'src/math.ts',
        language: 'ts',
        content: `export function double(n: number): number {
  return n * 2;
}
`,
      },
      'src/App.svelte': {
        path: 'src/App.svelte',
        language: 'svelte',
        content: `<script lang="ts">
  import { double } from "./math";
  let count = $state(1);
  let doubled = $derived(double(count));
</script>

<div class="box">
  <h2>Svelte 5 Runes in Sandbox</h2>
  <p>Count: <strong>{count}</strong> (Doubled: <strong>{doubled}</strong>)</p>
  <button onclick={() => (count += 1)}>Increment</button>
</div>

<style>
  .box { font-family: system-ui; padding: 16px; }
  button { padding: 6px 12px; border-radius: 6px; cursor: pointer; }
</style>
`,
      },
      'src/main.ts': {
        path: 'src/main.ts',
        language: 'ts',
        content: `import { mount } from "svelte";
import App from "./App.svelte";

mount(App, { target: document.getElementById("root")! });
console.log("Mounted Svelte 5 Runes component!");
`,
      },
    },
  },
  {
    id: 'preset-pseudo-fullstack',
    title: 'Pseudo Fullstack (SSR + /api/items)',
    kind: 'preset',
    mode: 'pseudo-fullstack',
    executionMode: 'pseudo-fullstack',
    entryFile: 'routes/+page.tsx',
    gitMeta: null,
    createdAt: NOW,
    updatedAt: NOW,
    files: {
      'routes/api/items/+server.ts': {
        path: 'routes/api/items/+server.ts',
        language: 'ts',
        content: `const items = [
  { id: "1", title: "Zero-backend TypeScript" },
  { id: "2", title: "Isolated Pseudo API Routes" },
];

export async function GET() {
  return new Response(JSON.stringify({ items }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

export async function POST(req: Request) {
  const body = (await req.json()) as { title?: string };
  const created = { id: String(items.length + 1), title: body.title || "Untitled" };
  items.push(created);
  return new Response(JSON.stringify(created), {
    status: 201,
    headers: { "content-type": "application/json" },
  });
}
`,
      },
      'routes/+page.tsx': {
        path: 'routes/+page.tsx',
        language: 'tsx',
        content: `import React, { useState } from "react";

export default function HomePage() {
  const [items, setItems] = useState<Array<{ id: string; title: string }>>([]);
  const [title, setTitle] = useState("");

  async function loadItems() {
    const res = await fetch("/api/items");
    const data = await res.json();
    setItems(data.items);
    console.log("Loaded from pseudo API:", data.items);
  }

  async function addItem() {
    if (!title.trim()) return;
    await fetch("/api/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title }),
    });
    setTitle("");
    await loadItems();
  }

  return (
    <div style={{ fontFamily: "system-ui", padding: 16 }}>
      <h2>Pseudo Fullstack SSR + /api/items</h2>
      <p style={{ opacity: 0.8 }}>Check the "SSR HTML" and "API Log" tabs below!</p>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={loadItems}>GET /api/items</button>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New item title"
        />
        <button onClick={addItem}>POST /api/items</button>
      </div>
      <ul>
        {items.map((it) => (
          <li key={it.id}>#{it.id}: {it.title}</li>
        ))}
      </ul>
    </div>
  );
}
`,
      },
      'routes/users/[id]/+page.tsx': {
        path: 'routes/users/[id]/+page.tsx',
        language: 'tsx',
        content: `import React from "react";

export default function UserPage({ params }: { params: { id: string } }) {
  return (
    <div style={{ fontFamily: "system-ui", padding: 16 }}>
      <h2>Dynamic Virtual Route</h2>
      <p>Viewing user ID: <strong>{params.id}</strong></p>
    </div>
  );
}
`,
      },
    },
  },
];

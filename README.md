# ts-playground

[English](./README.md) | [日本語](./README.ja.md)

**Live Demo:** https://funkjk.github.io/ts-playground/

> **A zero-backend, Bring-Your-Own-AI (BYOK) TypeScript & Multi-Framework Playground running 100% in the browser—built with Svelte 5, TypeScript, Tailwind CSS v4 (`shadcn-svelte`), `esbuild-wasm`, and a custom `oxc` Rust/WebAssembly core.**

---

## Highlights

`ts-playground` deploys purely as static assets on **GitHub Pages** (no backend, no login, no `COOP`/`COEP` headers required):

- **Instant TypeScript + npm Execution**: Bundle TypeScript/TSX in-browser via `esbuild-wasm` (Web Worker) and import npm packages (`zod`, `date-fns`, `zustand`, `pinia`, etc.) directly through `esm.sh` with zero install wait.
- **Multi-File & UI Frameworks + Pseudo SSR/API**: Edit virtual multi-file workspaces in an IDE-style `TreeView` explorer with lazy-loaded **React**, **Vue 3 SFC (`@vue/compiler-sfc`)**, and **Svelte 5 (`svelte/compiler`)** support, plus an isolated in-sandbox **Pseudo SSR (HTML + Hydration) & Pseudo `/api/*` router**.
- **Bring Your Own AI + Browser-Local LLM + Agent Skills**: Connect **Gemini**, **OpenAI**, **Anthropic**, **OpenAI-compatible endpoints** (OpenRouter, Groq, local **Ollama** `http://localhost:11434/v1`), or an **in-browser Wasm/WebGPU LLM** (Transformers.js v3, single-thread Wasm fallback without `COOP`/`COEP`). Customize AI workflows with **Agent Skills (`SKILL.md` / `AGENTS.md`)** and Progressive Disclosure (`/<skill-name>`).
- **Rust + `oxc` WebAssembly Core (`rust-core/`)**: Real-time TS/TSX syntax diagnostics, AST-accurate dependency & circular-reference graph (0% false positives on comments/strings), prompt token estimation, and a **Secret Leak Guard** that warns and offers redaction before sending code to AI or pushing to Git.
- **Zero-Backend Git Sync (BYOT)**: Load branches, preview line-by-line diffs, run the Secret Leak Guard, and create atomic multi-file commits directly to **GitHub** (plus extensible GitLab / Gitea-Forgejo adapters) via browser REST APIs.
- **Strict Sandbox Isolation & IDE Ergonomics**: User code (including pseudo SSR & API handlers) runs inside `<iframe sandbox="allow-scripts">` (never `allow-same-origin`) with timeout & Stop/Reset recovery. All workbench panes (Files, vertical Editor / Output, AI) are resizable and collapsible, with dark/light themes and `Ctrl/Cmd+Enter` & `Ctrl/Cmd+K` shortcuts.

---

## Architecture Overview

- **UI**: Svelte 5 (Runes) + TypeScript (`strict: true`) + Vite + Tailwind CSS v4 + `shadcn-svelte` (`bits-ui`, `paneforge`, `mode-watcher`, `svelte-sonner`, `@lucide/svelte`, `TreeView`) + CodeMirror 6
- **In-Browser Build**: `esbuild-wasm` Web Worker virtual-FS bundler + `esm.sh` + lazy `@vue/compiler-sfc` & `svelte/compiler`
- **Rust Wasm (`rust-core/`)**: `oxc_parser` + `oxc_ast_visit` + `wasm-bindgen` + `serde-wasm-bindgen`
- **Execution**: Strictly isolated `<iframe sandbox="allow-scripts">` with `runId`-validated `postMessage`
- **Persistence**: IndexedDB (`workspaces` & custom `skills`), isolated `localStorage` / session-only memory for credentials, Cache API for browser-local LLM weights
- **CI/CD**: GitHub Actions (`.github/workflows/deploy.yml`) running `cargo test`, `cargo clippy -- -D warnings`, `wasm-pack build`, `svelte-check`, `vitest`, and `vite build` for GitHub Pages

For detailed specifications and design artifacts, see [`specs/001-byok-ts-playground/`](./specs/001-byok-ts-playground/spec.md) and [`DESIGN.md`](./DESIGN.md).

---

## Local Development (Linux / WSL2)

```bash
# Install Node.js 22, pnpm 10, and wasm-pack via mise
mise install
pnpm install

# Build Rust Wasm core (requires rustup target wasm32-unknown-unknown)
pnpm wasm:build

# Start dev server (http://localhost:5173)
pnpm dev

# Run all quality gates
pnpm rust:test
pnpm rust:clippy
pnpm check
pnpm test
VITE_BASE_PATH=/ts-playground/ pnpm build
```

---

## License

MIT

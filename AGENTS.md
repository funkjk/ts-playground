# AGENTS.md — `ts-playground` Engineering Guardrails

This file encodes non-negotiable rules derived from `.specify/memory/constitution.md` (v1.4.0) for all AI coding agents working in this repository.

## 1. Framework & UI System
- **Svelte 5 Runes ONLY**: Use `$state`, `$derived`, `$effect`, `$props`, `$bindable`, and `{#snippet}` / `{@render}`. NEVER mix Svelte 4 syntax (`export let`, `$:`, `createEventDispatcher`, `<slot>`).
- **Strict TypeScript**: `strict: true` everywhere. `svelte-check` must pass with 0 errors and 0 warnings.
- **Single UI Design System**: Use **Tailwind CSS v4 + `shadcn-svelte` (`bits-ui`, `paneforge`, `mode-watcher`, `svelte-sonner`, `@lucide/svelte`, `shadcn-svelte-extras` `TreeView`)**. Do NOT introduce competing UI component frameworks or hand-roll common UI primitives (modals, tabs, context menus, split panes, toasts).
- **Decoupled Editor**: Keep CodeMirror 6 strictly encapsulated behind `src/lib/components/CodeEditor.svelte`.

## 2. Security, Sandbox & Zero-Backend Boundaries (NON-NEGOTIABLE)
- **Strict Sandbox Isolation**: User code (including P4 pseudo SSR and pseudo API handlers) MUST execute inside `<iframe sandbox="allow-scripts">` ONLY. **NEVER** add `allow-same-origin`, `allow-top-navigation`, or `allow-popups`.
- **Validated Messaging**: All iframe ↔ parent messages must validate `event.source === activeIframe.contentWindow` and per-run `runId` nonce. Never send API keys or Git tokens into the iframe.
- **Recovery**: Enforce execution timeout and immediate `iframe` teardown/reset on Stop / Reset Sandbox.
- **GitHub Pages Compatibility**: Support subpath `base` (`VITE_BASE_PATH`). NEVER depend on `COOP` / `COEP` headers, `SharedArrayBuffer`, or OPFS.
- **Human-in-the-Loop AI & Git**: AI patch application defaults to explicit Apply (Auto-Apply must be opt-in / default OFF, apply-only without auto-run, and ALWAYS push a 1-click Undo snapshot before overwriting). NEVER auto-push to Git (explicit Commit & Push with diff + Secret Leak Guard required).

## 3. Language & Documentation Policy
- **English**: All source code, comments, commit messages, UI labels, error messages, `README.md`, and `DESIGN.md`.
- **Japanese**: All files under `specs/` and `.specify/memory/constitution.md`, plus `README.ja.md` kept in sync with `README.md`.

## 4. Toolchain & Quality Gates (Linux / WSL2)
- Use `mise` (`mise.toml`), `pnpm`, `uv`/`uvx`, and Rust (`cargo`, `wasm-pack`). Never require Windows host runtimes or PowerShell scripts.
- Required gates: `pnpm check`, `pnpm test`, `pnpm build`, and (Phase 3+) `cargo test`, `cargo clippy -- -D warnings`, `wasm-pack build`.

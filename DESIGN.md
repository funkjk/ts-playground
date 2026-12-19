# Design Philosophy & Architecture — `ts-playground`

> **Purpose of this document**: This document defines the vision, design principles, architectural boundaries, and phased roadmap for `ts-playground`. It is written as the primary source of truth for implementation (including autonomous AI coding agents). No application code is presupposed here—implementers should follow these principles and trade-offs faithfully.

---

## 1. Vision & Positioning

**`ts-playground`** is a **zero-backend, Bring-Your-Own-AI (BYOK) TypeScript Playground** that runs 100% client-side on **GitHub Pages**.

### The Problem It Solves
- Official TypeScript Playground is great for type checks, but lacks quick interactive npm library exploration with an integrated AI assistant.
- Full cloud IDEs (StackBlitz, Bolt, Replit) require accounts, proprietary AI credits, or heavy project scaffolding just to test a small TypeScript snippet or npm library.
- Copy-pasting code and runtime errors back and forth between a playground tab and a separate ChatGPT/Gemini tab breaks flow.

### Core Value Proposition
1. **Zero Login, Zero Backend, Zero Hosting Cost**: Deploys purely as static assets to GitHub Pages.
2. **Instant TypeScript + npm Library Execution**: Transpile TypeScript in-browser via WebAssembly and import real npm packages (e.g., `zod`, `date-fns`, `es-toolkit`) seamlessly without running `npm install`.
3. **Bring Your Own AI (BYOK)**: Plug in your own API key (Gemini, OpenAI, Anthropic, OpenRouter) or a local OpenAI-compatible server (Ollama / LM Studio). Keys never leave the browser.
4. **Tight AI Feedback Loop**: Automatically attach the active code, imported packages, console output, and runtime errors to AI prompts—and apply AI-suggested fixes back to the editor in one click.
5. **Portfolio-Grade Engineering Showcase**: Demonstrates clean modern frontend architecture (Svelte 5 + strict TypeScript), purposeful Rust + WebAssembly integration, browser sandboxing, and automated CI/CD.

---

## 2. Core Design Principles

### 2.1 Privacy-First & Zero-Backend by Construction
- All API keys live exclusively in browser `localStorage` (or session-only memory mode if the user prefers).
- LLM requests are sent directly from the user's browser to the selected provider endpoint. There is **no proxy server** and **no telemetry**.
- Be transparent in UI: clearly indicate which provider endpoint receives the prompt and what context (code/logs) is attached.

### 2.2 Speed & Low Friction First
- First interactive load must feel instantaneous—avoid bloated dependencies.
- Typing or clicking **Run (`Ctrl+Enter` / `Cmd+Enter`)** should transpile and execute within milliseconds.
- Built-in runnable presets (e.g., `Zod schema validation`, `Async fetch & types`, `Canvas visualization`) should let first-time GitHub visitors experience the app immediately with zero setup.

### 2.3 Purposeful Use of WebAssembly (Not Wasm for Wasm's Sake)
Use WebAssembly only where it delivers clear technical value:
1. **In-browser TS Transpilation**: Use a fast Wasm transpiler (`@swc/wasm-web` or `esbuild-wasm`) so TypeScript/TSX executes client-side with near-native speed.
2. **Custom Rust Wasm Core (`rust-core/`, optional but strongly recommended for portfolio depth)**: Keep the Rust crate focused, clean, and genuinely useful—for example:
   - **URL-safe compression/decompression** (`flate2` / `lz4_flex` + base64url) for zero-backend shareable snippet links (`#code=...`).
   - **Fast line-level diff engine** (`similar` crate) to render clean before/after diffs before applying AI-generated code patches.
   - **Lightweight code stats / token estimator** to preview approximate prompt token size before calling a paid LLM API.

### 2.4 GitHub Pages Compatibility as a Hard Constraint
- Must work cleanly under a GitHub Pages subpath (`https://<user>.github.io/ts-playground/`) using Vite's `base` configuration.
- **Do NOT depend on custom HTTP response headers** (`COOP` / `COEP`) because GitHub Pages does not support configuring them.
  - Consequence: Prefer `localStorage` / `IndexedDB` over OPFS/`SharedArrayBuffer` for snippet persistence so everything works out-of-the-box on GitHub Pages.

### 2.5 Language & Localization Policy
- **Primary language**: **English** for all UI labels, error messages, code comments, commit messages, and primary documentation (`README.md`, `DESIGN.md`).
- **Japanese documentation**: Maintain `README.ja.md` in sync with `README.md`, with a clear language switcher at the top of both files.
- Keep UI strings clean and structured (optionally isolating copy in a simple dictionary) so future i18n is easy without over-engineering v1.

### 2.6 Explicit Non-Goals (Scope Guardrails)
To stay sharp, fast, and maintainable, this project intentionally does **NOT** aim to:
- Emulate a full POSIX/Node.js filesystem or terminal (use StackBlitz/WebContainers for that).
- Support multi-gigabyte monorepos or native C/C++ Node addons.
- Run a server-side backend, user authentication database, or paid SaaS billing.

---

## 3. High-Level Architecture

```mermaid
flowchart LR
    User["User (Browser)"] --> UI["Svelte 5 + TypeScript UI"]

    subgraph Client["100% Client-Side (GitHub Pages)"]
        UI --> Editor["Code Editor\n(CodeMirror 6 / Monaco)"]
        UI --> Transpiler["Wasm TS Transpiler\n(esbuild-wasm / swc-wasm)\n+ esm.sh Import Rewrite"]
        UI --> RustCore["Rust Wasm Core (rust-core)\nURL Compression / Diff / Stats"]
        Transpiler --> Sandbox["Isolated iframe Sandbox\n(sandbox='allow-scripts')\nConsole + DOM Preview"]
        Sandbox -- "postMessage (logs/errors)" --> UI
        UI --> Storage["Browser Storage\nlocalStorage (Keys/Prefs)\nIndexedDB (Snippets)\nURL Hash (Share)"]
    end

    UI -- "Direct HTTPS fetch (BYOK)" --> LLM["User's AI Provider\nGemini / OpenAI / Anthropic\nOpenRouter / Local Ollama"]
    Transpiler -. "ESM runtime imports" .-> CDN["esm.sh CDN\n(npm packages)"]
```

### Key Architectural Decisions

#### 1. Frontend Stack
- **Framework**: **Svelte 5** (Runes: `$state`, `$derived`, `$effect`) + **TypeScript** (`strict: true`) + **Vite**.
- **Styling**: Clean, restrained developer-tool aesthetic (dark mode default + optional light mode, clear visual hierarchy, resizable split panes, responsive fallback on narrow viewports).

#### 2. Editor Choice
- **Recommended default**: **CodeMirror 6** (lightweight, fast initial load, modular TypeScript syntax highlighting, great mobile/desktop responsiveness).
- **Alternative**: **Monaco Editor** if full TypeScript IntelliSense/hover types (ATA) is prioritized over bundle size.
- Regardless of choice, abstract the editor behind a thin Svelte component interface (`value`, `onChange`, `onRunShortcut`, `applyPatch`) so it remains cleanly decoupled.

#### 3. TypeScript Execution & npm Package Resolution
- Transpile user TypeScript to browser-runnable ES Module JS using **Wasm** (`esbuild-wasm` or `@swc/wasm-web`).
- Rewrite bare npm imports (e.g., `import { z } from "zod"` or `import dayjs from "dayjs@1.11"`) to **`https://esm.sh/<specifier>`** (leaving relative/HTTP URLs untouched).
- Execute compiled code inside a freshly recreated **`<iframe sandbox="allow-scripts">`** (specifically **without** `allow-same-origin` so untrusted/buggy code cannot read the parent's `localStorage` where API keys live!).
  - **CRITICAL SECURITY BOUNDARY**: Because BYOK API keys are stored in the parent origin's `localStorage`, the execution iframe **MUST NEVER** have `allow-same-origin` together with `allow-scripts`. All communication must go exclusively over `window.postMessage` with explicit message validation.
- Intercept `console.log`, `console.warn`, `console.error`, `console.table`, `window.onerror`, and `unhandledrejection` inside the iframe and stream structured entries back to the parent console panel.
- Provide an execution timeout / manual **Stop / Reset Sandbox** button to recover cleanly from accidental infinite loops.

#### 4. BYOK AI Assistant Layer
- Implement a clean **Provider Adapter Interface**:
  ```text
  AiProvider {
    id, label, defaultBaseUrl, defaultModel, requiresApiKey
    streamChat(config, messages, signal) -> AsyncIterable<string>
  }
  ```
- Built-in adapters:
  1. **Google Gemini** (`generativelanguage.googleapis.com`)
  2. **OpenAI** (`api.openai.com/v1/chat/completions`)
  3. **Anthropic** (`api.anthropic.com/v1/messages` with `anthropic-dangerous-direct-browser-access: true`)
  4. **OpenAI-Compatible Custom** (OpenRouter, Groq, local **Ollama** `http://localhost:11434/v1`, LM Studio)
- **Context-Aware Prompting**:
  - Toggleable context pills: `[✓ Current Code]`, `[✓ Console & Errors]`, `[✓ Detected npm Imports]`.
  - Quick one-click prompt chips: `Explain code`, `Fix error`, `Strengthen TS types`, `Suggest example with library`.
- **Safe Apply Flow**:
  - Detect TypeScript code blocks in AI responses.
  - Offer **Preview Diff** (powered by Rust Wasm diff engine) and **Apply & Run** (with 1-click Undo).

#### 5. Custom Rust Wasm Core (`rust-core/`)
- Built with `wasm-pack build --target web` + `wasm-bindgen` + `serde-wasm-bindgen`.
- Expose focused, pure, well-tested functions:
  - `compress_snippet(code: &str) -> Result<String, JsValue>` & `decompress_snippet(encoded: &str) -> Result<String, JsValue>` (for compact shareable URLs).
  - `compute_line_diff(before: &str, after: &str) -> Result<JsValue, JsValue>` (structured diff hunks for AI patch preview).
  - `analyze_snippet(code: &str) -> JsValue` (line count, char count, detected bare npm imports, rough LLM token estimate).
- Every Rust function must have unit tests (`cargo test`) and pass `cargo clippy -- -D warnings`.

---

## 4. Phased Implementation Roadmap

Implement incrementally so every phase produces a working, verifiable product:

- **Phase 1 — Core Playground MVP**
  - Svelte 5 + Vite + strict TypeScript setup (GitHub Pages `base` ready).
  - Split-pane UI: Code Editor + Console / Preview output.
  - Wasm TS transpiler + `esm.sh` bare import rewriting.
  - Strictly isolated `<iframe sandbox="allow-scripts">` runner with `postMessage` console/error capture and built-in npm library presets (`zod`, `date-fns`, Canvas).
- **Phase 2 — BYOK AI Assistant**
  - Settings modal for provider selection, model name, base URL, and API key (`localStorage` / session-only toggle).
  - Streaming AI chat panel with auto-attached context (code + console/errors) and quick action chips.
  - One-click Apply (with Undo) from AI code blocks.
- **Phase 3 — Rust Wasm Core + Snippet Management**
  - `rust-core/` crate: URL-safe compression (shareable links), line diff engine (AI patch preview), and snippet analyzer (token estimate + import detection).
  - Local snippet save/load (`IndexedDB` or `localStorage`).
- **Phase 4 — Polish & GitHub Promotion Readiness**
  - GitHub Actions workflow (`.github/workflows/deploy.yml`) running `cargo test`, `cargo clippy`, `wasm-pack build`, `svelte-check`, `vite build`, and deploying to GitHub Pages.
  - Visual polish, keyboard shortcuts (`Ctrl/Cmd+Enter` run, `Ctrl/Cmd+K` focus AI), light/dark theme, OpenGraph meta tags, screenshots/GIF in `README.md` and `README.ja.md`.

---

## 5. Quality & Security Checklist

Before considering any phase complete, verify:
- [ ] **Sandbox Isolation**: Execution `<iframe>` uses `sandbox="allow-scripts"` ONLY (never `allow-same-origin`). User code cannot access parent DOM or `localStorage` API keys.
- [ ] **Zero Secrets in Repo**: No hardcoded keys; `.gitignore` excludes build artifacts (`target/`, `pkg/`, `node_modules/`, `dist/`, `.env*`).
- [ ] **Strict Type Safety**: `svelte-check` passes with 0 errors / 0 warnings (`strict: true`).
- [ ] **Rust Quality**: `cargo test` passes and `cargo clippy` reports 0 warnings.
- [ ] **GitHub Pages Ready**: `vite build` succeeds with subpath `base` and loads cleanly without custom server headers.
- [ ] **Bilingual Docs in Sync**: `README.md` (English) and `README.ja.md` (Japanese) accurately reflect implemented features and architecture.

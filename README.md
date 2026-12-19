# ts-playground

[English](./README.md) | [日本語](./README.ja.md)

> **A zero-backend, Bring-Your-Own-AI (BYOK) TypeScript Playground running 100% in the browser—built with Svelte 5, TypeScript, and Rust/WebAssembly.**

<!-- TODO: Replace with live GitHub Pages URL & screenshot/GIF once deployed -->
<!--
[![Deploy to GitHub Pages](https://github.com/<username>/ts-playground/actions/workflows/deploy.yml/badge.svg)](https://github.com/<username>/ts-playground/actions/workflows/deploy.yml)
![Live Demo](https://img.shields.io/badge/demo-GitHub%20Pages-2563eb)
-->

---

## Why `ts-playground`?

Testing a TypeScript idea or trying out an npm library shouldn't require spinning up a local project, signing into a cloud IDE, or paying for yet another AI subscription.

`ts-playground` runs entirely as a static site on **GitHub Pages**:

- **Instant TypeScript + npm Execution**: Write TypeScript and import real npm packages (like `zod`, `date-fns`, or `es-toolkit`) directly—transpiled in-browser via WebAssembly and resolved via `esm.sh`.
- **Bring Your Own AI (BYOK)**: Connect your own API key (**Gemini**, **OpenAI**, **Anthropic**, **OpenRouter**) or a **local LLM** (**Ollama** / LM Studio). Keys stay strictly in your browser (`localStorage`)—never sent to any intermediary server.
- **Zero Copy-Paste AI Loop**: Ask questions with your current code, imports, console logs, and runtime errors automatically attached. Preview diffs and apply AI fixes in one click.
- **Sandboxed Execution**: User code runs inside a strictly isolated `<iframe sandbox="allow-scripts">` (without `allow-same-origin`), keeping your API keys and parent page safe.
- **Rust + WebAssembly Core**: URL-safe snippet compression (for shareable links), fast diff calculation for AI patches, and prompt token estimation are powered by a lightweight Rust Wasm module.

---

## Architecture Overview

- **UI**: Svelte 5 (Runes) + TypeScript (`strict: true`) + Vite
- **Transpilation**: In-browser Wasm TypeScript transpiler + `esm.sh` bare-specifier resolution
- **Rust Wasm (`rust-core/`)**: `wasm-bindgen` + `serde-wasm-bindgen` (compression, diffing, snippet analysis)
- **Execution**: Isolated `iframe` sandbox communicating via `postMessage`
- **AI Integration**: Direct browser-to-provider streaming adapters (BYOK)
- **Hosting**: Static deployment on GitHub Pages via GitHub Actions

For the full design philosophy, security model, and implementation roadmap, see [**DESIGN.md**](./DESIGN.md).

---

## Status

🚧 **Design Phase** — Architecture and design philosophy are finalized in [`DESIGN.md`](./DESIGN.md). Implementation is planned in 4 incremental phases:

1. **Phase 1**: Core TS Playground MVP (Editor + Wasm Transpiler + `esm.sh` + Isolated Runner)
2. **Phase 2**: BYOK AI Assistant (Multi-provider streaming + Context injection + 1-click Apply)
3. **Phase 3**: Rust Wasm Core (Shareable compressed URLs + Diff preview + Local snippets)
4. **Phase 4**: GitHub Pages CI/CD, Polish & Demo Presets

---

## License

MIT (planned)

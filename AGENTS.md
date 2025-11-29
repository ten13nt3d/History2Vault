# Repository Guidelines

## Project Structure & Module Organization
- `src/`: React UI and logic for processing ChatGPT exports and building vaults (`App.jsx`, styles).
- `server/`: Express proxy for Anthropic; keeps secrets server-side (`server/index.js`).
- `src/pipeline.js` and related helpers: Node CLI pipeline for local processing (Ollama).
- `index.js`: CLI entry to generate `output-vault/`.
- `tailwind.config.js`, `postcss.config.js`, `vite.config.js`: build/tooling configs.
- `node_modules/` is vendor code; do not edit.

## Build, Test, and Development Commands
- `npm run dev`: Start Vite dev server (UI).
- `npm run server`: Start Anthropic proxy on `localhost:8788` (requires `ANTHROPIC_API_KEY` in `.env`).
- `npm run build`: Production build.
- `npm run preview`: Preview the production build locally.
- `npm run vault -- conversations.json`: Run the Node pipeline and emit `output-vault/`.

## Coding Style & Naming Conventions
- JavaScript/JSX, ES modules, 2-space indentation.
- Keep components and helpers small; prefer pure functions in `src/`.
- Filenames: kebab-case for JS files in `server/`; PascalCase for React components.
- Environment secrets belong in `.env` without `VITE_` prefixes if they are sensitive (e.g., `ANTHROPIC_API_KEY`).

## Testing Guidelines
- No formal test suite present; add lightweight node-based checks or integration smoke tests when changing core logic.
- For new utilities, prefer small, deterministic tests run via `node file.test.js` or `npm test` if you add a runner.
- Validate UI changes with `npm run dev` and manual flow (upload JSON, process, export).

## Commit & Pull Request Guidelines
- Write clear, imperative commit messages (e.g., “Add proxy for Anthropic”, “Fix vault stats dedupe”).
- PRs should include: summary of changes, screenshots/gifs for UI updates, and steps to verify (commands run).
- Link related issues when applicable; call out breaking changes explicitly.

## Security & Configuration Tips
- Never expose secrets via `VITE_` in the browser bundle; keep keys server-side (`server/index.js`).
- For local LLMs, set `VITE_OLLAMA_BASE` and `VITE_OLLAMA_MODEL` (defaults to `llama3:8b`; use `llama3:16b` if VRAM allows).
- If adding new APIs, route them through the proxy to avoid credential leakage.

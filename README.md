# Chat History → Obsidian Vault

React + Vite tool that turns ChatGPT/LLM conversation exports into a structured Obsidian vault with topics, insights, blog ideas, and MOCs. Includes chunked Claude processing with retries, live logs, and markdown/JSON exports.

## Quick start (Claude, default)

```bash
npm install
cp .env.example .env
# edit .env to set ANTHROPIC_API_KEY and a strong PROXY_AUTH_TOKEN (recommended even locally)
npm run server  # start secure proxy on :8788
npm run dev     # start UI (proxied to server)
```

Open the app, upload `conversations.json`, and click **Process & Generate**. Exports are available after processing.

### Why this is safe
- The Anthropic key is only read by the local proxy in `server/index.js`.
- The browser never sees your key; `VITE_` variables are no longer used for secrets.
- Requests from the UI hit `/api/anthropic`, which the Vite dev server proxies to the local Node process.

## Local CLI (Ollama, low-spec friendly)

Designed for a Ryzen 5 3600, 16 GB RAM, and RTX 3060 (12 GB). Runs fully local with Ollama and LLaMA 3 8B.

```
# 1) Install Node.js ≥ 18 and Ollama
# 2) Pull the model (fits in 12 GB VRAM)
ollama pull llama3:8b

# optional: extend context if you have headroom
export OLLAMA_MAX_CONTEXT=28000

# 3) Process your export
npm run vault -- /path/to/conversations.json

# output is written to ./output-vault/
```

Defaults (tunable in `src/pipeline.js` and `src/analyzeChunks.js`):
- Chunk size 7 messages
- Message truncation 220 chars per message
- Max tokens 700 per call
- 3.5s pause between chunks to keep VRAM/CPU stable

## Secure Anthropic proxy (UI)
- Put your key in `.env` as `ANTHROPIC_API_KEY=...` (do **not** prefix with `VITE_`).
- In one terminal: `npm run server` (starts on http://localhost:8788).
- In another: `npm run dev` (Vite proxies `/api` to the proxy server).
- The browser never receives your key; only the proxy calls Anthropic.
- If deploying, terminate TLS in front (reverse proxy), keep `/api` locked down to your origin, and set `PROXY_AUTH_TOKEN=...` plus rate-limit envs (`PROXY_RATE_LIMIT_MAX`, `PROXY_RATE_LIMIT_WINDOW_MS`).

## Notes

- Supports ChatGPT `mapping` exports and simpler `messages` arrays.
- UI defaults: chunk size 5, 4s spacing between chunks, retries at 4s/8s/16s, messages truncated to 250 chars and chunk prompts to ~4,000 chars.
- CLI defaults (local Ollama): chunk size 7, 3.5s spacing, 220-char truncation, max tokens 700.
- API: `claude-sonnet-4-20250514` via `https://api.anthropic.com/v1/messages` (or local providers below).
- Local options:
  - Ollama: set `VITE_OLLAMA_BASE` (default `http://localhost:11434`), `VITE_OLLAMA_MODEL` (default `llama3.1:8b-instruct`), optional `VITE_OLLAMA_KEY`.
  - LLMStudio (OpenAI compatible): set `VITE_LLMSTUDIO_BASE` (default `http://localhost:8000`), `VITE_LLMSTUDIO_MODEL` (default `local-model`), optional `VITE_LLMSTUDIO_API_KEY`.
  - Pick the provider from the UI dropdown before processing.

## Scripts

- `npm run dev` – start dev server
- `npm run build` – production build
- `npm run preview` – preview build

## Using with Ollama (example: deepseek-r1:1.5b on port 11435)
## Using with Ollama (Llama 3 recommended)

1) Install Ollama and start the server (default port 11434):
```bash
ollama serve
```
2) Pull the model you can fit:
```bash
ollama pull llama3:8b      # works on RTX 3060 12 GB
# or, if you have more VRAM:
ollama pull llama3:16b
```
3) (Optional) Use a custom port:
```bash
export OLLAMA_HOST=127.0.0.1:11435
```
4) Set env vars for the UI (restart dev server after saving):
```bash
echo "VITE_OLLAMA_BASE=http://127.0.0.1:11434" >> .env   # or your OLLAMA_HOST
echo "VITE_OLLAMA_MODEL=llama3:8b" >> .env               # use llama3:16b if you have VRAM
echo "VITE_OLLAMA_KEY=your_token_if_remote" >> .env      # required if base is not local
```
5) Verify the server and model:
```bash
curl -s ${VITE_OLLAMA_BASE:-http://127.0.0.1:11434}/api/tags | grep llama3
curl -s ${VITE_OLLAMA_BASE:-http://127.0.0.1:11434}/api/chat \
  -H "Content-Type: application/json" \
  -d '{"model":"llama3:8b","messages":[{"role":"user","content":"Say ready"}]}'
```
6) Run the app:
```bash
npm run dev
```
7) In the UI, choose “Ollama (local)” from the provider dropdown, upload `conversations.json`, and click **Process & Generate**.
8) Keep `VITE_OLLAMA_BASE` local; if you must target a remote host, require auth (VITE_OLLAMA_KEY) and TLS.

## Using with LLMStudio (OpenAI-compatible)

1) Start the LLMStudio server (ensure it exposes `/v1/chat/completions`).
2) Set env vars:
```bash
echo "VITE_LLMSTUDIO_BASE=http://localhost:8000" >> .env
echo "VITE_LLMSTUDIO_MODEL=local-model-name" >> .env
```
3) Restart `npm run dev`, pick “LLMStudio (local OpenAI API)” in the dropdown, upload `conversations.json`, process.

## Tips for smaller local models
- Already set: chunk size 5, `max_tokens` ~900.
- If you hit context/errors, reduce `max_tokens` further (e.g., 700) or lower per-message truncation in `src/App.jsx` (`MAX_MESSAGE_LENGTH`, `MAX_CHUNK_CHAR_LENGTH`).

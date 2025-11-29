import { spawn } from "child_process";

const DEFAULT_MODEL = process.env.OLLAMA_MODEL || "llama3:8b";
const DEFAULT_BASE = process.env.OLLAMA_BASE;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runViaHttp(prompt, { model, base, maxTokens, temperature, timeoutMs }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const cleanBase = base.replace(/\/+$/, "");
    const response = await fetch(`${cleanBase}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.OLLAMA_API_KEY ? { Authorization: `Bearer ${process.env.OLLAMA_API_KEY}` } : {})
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature,
        max_tokens: maxTokens,
        stream: false
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Ollama HTTP error (${response.status}): ${text.slice(0, 200)}`);
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content || data?.message?.content;
    if (!content) {
      throw new Error("Ollama HTTP response missing content");
    }
    return content.trim();
  } finally {
    clearTimeout(timeout);
  }
}

async function runViaCli(prompt, { model, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const proc = spawn("ollama", ["run", model], {
      stdio: ["pipe", "pipe", "inherit"]
    });

    let output = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        proc.kill("SIGTERM");
        reject(new Error("ollama timed out"));
      }
    }, timeoutMs);

    proc.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });

    proc.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    proc.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`ollama exited with code ${code}`));
      } else {
        resolve(output.trim());
      }
    });

    proc.stdin.write(prompt);
    proc.stdin.end();
  });
}

export async function runModel(prompt, options = {}) {
  const {
    model = DEFAULT_MODEL,
    base = DEFAULT_BASE,
    maxTokens = 700,
    temperature = 0.3,
    timeoutMs = 120000
  } = options;

  // Prefer HTTP if base is explicitly set.
  if (base) {
    try {
      return await runViaHttp(prompt, { model, base, maxTokens, temperature, timeoutMs });
    } catch (err) {
      // Small backoff before trying CLI to avoid thrashing.
      await wait(500);
      return runViaCli(prompt, { model, timeoutMs });
    }
  }

  // Default to CLI invocation.
  return runViaCli(prompt, { model, timeoutMs });
}

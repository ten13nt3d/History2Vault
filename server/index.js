import "dotenv/config";
import express from "express";

const app = express();
app.set("trust proxy", true);

const PORT = process.env.PORT || 8788;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514";
const ANTHROPIC_VERSION = process.env.ANTHROPIC_VERSION || "2023-06-01";
const PROXY_AUTH_TOKEN = process.env.PROXY_AUTH_TOKEN || process.env.API_AUTH_TOKEN;
const RATE_LIMIT_MAX = Number(process.env.PROXY_RATE_LIMIT_MAX || 30);
const RATE_LIMIT_WINDOW_MS = Number(process.env.PROXY_RATE_LIMIT_WINDOW_MS || 60_000);
const rateBuckets = new Map();

if (!ANTHROPIC_API_KEY) {
  console.warn("WARNING: ANTHROPIC_API_KEY is not set. /api/anthropic will reject requests.");
}

app.use(express.json({ limit: "2mb" }));
// Basic security headers (lightweight helmet substitute to avoid deps).
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'self'");
  next();
});

const authGuard = (req, res, next) => {
  if (!PROXY_AUTH_TOKEN) return next();
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : header;
  if (token !== PROXY_AUTH_TOKEN) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  return next();
};

const rateLimit = (req, res, next) => {
  const key = PROXY_AUTH_TOKEN ? `${req.ip}:${req.get("authorization") || "noauth"}` : req.ip;
  const now = Date.now();
  const bucket = rateBuckets.get(key) || { count: 0, reset: now + RATE_LIMIT_WINDOW_MS };

  if (now > bucket.reset) {
    bucket.count = 0;
    bucket.reset = now + RATE_LIMIT_WINDOW_MS;
  }

  bucket.count += 1;
  rateBuckets.set(key, bucket);

  res.setHeader("RateLimit-Limit", RATE_LIMIT_MAX);
  res.setHeader("RateLimit-Remaining", Math.max(RATE_LIMIT_MAX - bucket.count, 0));
  res.setHeader("RateLimit-Reset", Math.ceil((bucket.reset - now) / 1000));

  if (bucket.count > RATE_LIMIT_MAX) {
    return res.status(429).json({ error: "Too many requests" });
  }

  return next();
};

app.post("/api/anthropic", authGuard, rateLimit, async (req, res) => {
  if (!ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: "Server missing ANTHROPIC_API_KEY" });
  }

  const { prompt, max_tokens, temperature, model } = req.body || {};
  if (!prompt || typeof prompt !== "string") {
    return res.status(400).json({ error: "Missing prompt" });
  }

  const payload = {
    model: model || ANTHROPIC_MODEL,
    max_tokens: max_tokens || 900,
    temperature: typeof temperature === "number" ? temperature : 0.3,
    messages: [{ role: "user", content: prompt }]
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": ANTHROPIC_VERSION
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    const text = await response.text();
    if (!response.ok) {
      return res.status(response.status).json({ error: text.slice(0, 1000) || "Anthropic API error" });
    }

    const data = JSON.parse(text);
    const content = data?.content?.[0]?.text || "";
    return res.json({ content });
  } catch (err) {
    if (err.name === "AbortError") {
      return res.status(504).json({ error: "Anthropic request timed out" });
    }
    return res.status(500).json({ error: err.message || "Anthropic request failed" });
  } finally {
    clearTimeout(timer);
  }
});

app.get("/healthz", (_req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Secure proxy server running on http://localhost:${PORT}`);
});

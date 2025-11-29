import { runModel } from "./model.js";

const DEFAULT_MAX_MESSAGE_CHARS = 220;

const safeText = (text = "", limit = DEFAULT_MAX_MESSAGE_CHARS) => {
  const clean = String(text).replace(/\s+/g, " ").trim();
  return clean.length > limit ? `${clean.slice(0, limit)}…` : clean;
};

const toPreview = (chunk) =>
  chunk
    .slice(0, 2)
    .map((m) => safeText(m.content, 120))
    .join(" | ");

export async function analyzeChunk(chunk, index, total, log, opts = {}) {
  const maxTokens = opts.maxTokens ?? 700;
  const maxMessageChars = opts.maxMessageChars ?? DEFAULT_MAX_MESSAGE_CHARS;

  log(`■ Procesando chunk ${index + 1}/${total}`);
  const text = chunk
    .map((m) => `${m.role || "user"}: ${safeText(m.content, maxMessageChars)}`)
    .join("\n");
  log(` → chars: ${text.length}`);
  log(` → sample: ${safeText(toPreview(chunk), 140)}`);

  const prompt = `
Eres un extractor semántico. Devuelve SOLO JSON válido, sin markdown, sin texto adicional.
Estructura exacta:
{
  "topics": [{"name": "string", "description": "string", "keywords": ["k1","k2"]}],
  "insights": [{"insight": "string", "category": "string"}],
  "blogIdeas": [{"title": "string", "outline": ["p1","p2"], "angle": "string"}],
  "connections": [{"from": "string", "to": "string", "relationship": "string"}],
  "preferences": [{"preference": "string", "context": "string"}]
}
Texto a analizar:
${text}
`;

  let raw;
  try {
    raw = await runModel(prompt, {
      maxTokens,
      temperature: 0.25
    });
  } catch (err) {
    log(`■■ Error al llamar al modelo: ${err.message}`);
    return makeEmpty();
  }

  const firstBrace = raw.indexOf("{");
  const lastBrace = raw.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) {
    log("■■ Respuesta sin JSON claro, devolviendo vacío.");
    return makeEmpty();
  }
  const jsonSlice = raw.slice(firstBrace, lastBrace + 1);
  try {
    const parsed = JSON.parse(jsonSlice);
    log(` → topics: ${parsed.topics?.length || 0}, insights: ${parsed.insights?.length || 0}`);
    return {
      topics: parsed.topics || [],
      insights: parsed.insights || [],
      blogIdeas: parsed.blogIdeas || [],
      connections: parsed.connections || [],
      preferences: parsed.preferences || []
    };
  } catch (err) {
    log(`■■ Error parseando JSON: ${err.message}`);
    return makeEmpty();
  }
}

function makeEmpty() {
  return {
    topics: [],
    insights: [],
    blogIdeas: [],
    connections: [],
    preferences: []
  };
}

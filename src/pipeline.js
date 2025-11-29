import fs from "fs";
import path from "path";
import { extractMessages } from "./extract.js";
import { chunkMessages } from "./chunker.js";
import { analyzeChunk } from "./analyzeChunks.js";
import { aggregate } from "./aggregate.js";
import { buildVault } from "./vaultBuilder.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runPipeline(filePath, options = {}) {
  const {
    chunkSize = 7,
    sleepMs = 3500,
    maxTokens = 700,
    maxMessageChars = 220,
    log = (...m) => console.log(...m)
  } = options;

  log("■ Iniciando pipeline Chat → Obsidian");

  const resolvedPath = path.resolve(filePath);
  const raw = fs.readFileSync(resolvedPath, "utf8");
  const data = JSON.parse(raw);

  const messages = extractMessages(data, log);
  if (!messages.length) {
    throw new Error("No se han encontrado mensajes en el JSON");
  }

  const chunks = chunkMessages(messages, chunkSize, log);
  const analyses = [];
  for (let i = 0; i < chunks.length; i++) {
    const analysis = await analyzeChunk(chunks[i], i, chunks.length, log, {
      maxTokens,
      maxMessageChars
    });
    analyses.push(analysis);
    if (sleepMs && i < chunks.length - 1) {
      await wait(sleepMs);
    }
  }

  const aggregated = aggregate(analyses, log);
  const vault = buildVault(aggregated);
  log("■ Pipeline completado.");
  return {
    vaultStructure: vault.vaultStructure,
    summary: vault.summary,
    stats: {
      messages: messages.length,
      chunks: chunks.length,
      topics: aggregated.topics.length,
      insights: aggregated.insights.length,
      blogIdeas: aggregated.blogIdeas.length
    }
  };
}

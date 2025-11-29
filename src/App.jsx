import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Brain,
  CheckCircle,
  Download,
  FileText,
  Loader2,
  Pen,
  Upload
} from "lucide-react";

const CHUNK_SIZE = 5;
const MAX_MESSAGE_LENGTH = 250;
const MAX_CHUNK_CHAR_LENGTH = 4000;

const statusColors = {
  info: "text-blue-300",
  success: "text-green-300",
  warning: "text-amber-300",
  error: "text-red-300"
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const formatTimestamp = (date) =>
  date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const safeName = (name) =>
  name
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 80);

const truncate = (text, limit) => {
  if (!text) return "";
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
};

const noteLink = (title) => `[[${safeName(title) || "Untitled"}]]`;

function App() {
  const [file, setFile] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState(null);
  const [provider, setProvider] = useState("claude");
  const fileInputRef = useRef(null);

  const addLog = useCallback((message, type = "info") => {
    setLogs((prev) => [...prev, { ts: new Date(), message, type }].slice(-500));
  }, []);

  const reset = () => {
    setProcessing(false);
    setProgress("");
    setResult(null);
    setError(null);
    setStats(null);
    setLogs([]);
  };

  const handleFile = (evt) => {
    const picked = evt.target.files?.[0];
    if (picked) {
      setFile(picked);
      setError(null);
      addLog(`Selected file: ${picked.name}`, "info");
    }
  };

  const parseJson = async (pickedFile) => {
    const text = await pickedFile.text();
    try {
      return JSON.parse(text);
    } catch (err) {
      throw new Error("Invalid JSON file. Please export conversations.json directly from ChatGPT.");
    }
  };

  const normalizeMessage = (msg, title = "Untitled conversation", idx = 0) => {
    const role = msg?.author?.role || msg?.role || "user";
    const parts = msg?.content?.parts ?? msg?.content?.text ?? msg?.content ?? [];
    const text = Array.isArray(parts)
      ? parts
          .map((p) => (typeof p === "string" ? p : p?.text || ""))
          .filter(Boolean)
          .join("\n")
      : typeof parts === "string"
        ? parts
        : "";
    return {
      role,
      content: text?.trim() || "",
      title,
      id: msg?.id || `${title}-${idx}`
    };
  };

  const extractConversations = (data) => {
    const candidates = [];
    if (Array.isArray(data)) {
      candidates.push(...data);
    } else if (Array.isArray(data?.conversations)) {
      candidates.push(...data.conversations);
    } else if (data?.mapping || data?.messages) {
      candidates.push(data);
    }

    if (!candidates.length) {
      throw new Error("No conversations found. Check that you selected the ChatGPT export file.");
    }

    const messages = [];
    candidates.forEach((conversation, conversationIndex) => {
      const title = conversation.title || `Conversation ${conversationIndex + 1}`;
      if (Array.isArray(conversation.messages)) {
        conversation.messages.forEach((m, idx) => {
          const normalized = normalizeMessage(m, title, idx);
          if (normalized.content) messages.push(normalized);
        });
      } else if (conversation.mapping) {
        Object.values(conversation.mapping).forEach((node, idx) => {
          const m = node?.message;
          if (!m) return;
          const normalized = normalizeMessage(m, title, idx);
          if (normalized.content) messages.push(normalized);
        });
      }
    });

    if (!messages.length) {
      throw new Error("No messages found inside the export. The file format may have changed.");
    }

    return messages;
  };

  const chunkMessages = (messages, size = CHUNK_SIZE) => {
    const chunks = [];
    for (let i = 0; i < messages.length; i += size) {
      chunks.push(messages.slice(i, i + size));
    }
    return chunks;
  };

  const buildPrompt = (chunk) => {
    const trimmedChunk = [];
    let total = 0;
    for (const msg of chunk) {
      const content = truncate(msg.content, MAX_MESSAGE_LENGTH);
      total += content.length;
      if (total > MAX_CHUNK_CHAR_LENGTH) break;
      trimmedChunk.push({
        role: msg.role,
        content,
        title: msg.title
      });
    }

    const lines = trimmedChunk.map(
      (m, i) => `${i + 1}. (${m.title}) [${m.role}] ${m.content.replace(/\s+/g, " ").trim()}`
    );

    return `You are extracting knowledge from chat history to build an Obsidian vault. Analyze the following chat snippets and produce structured JSON only.

Messages:
${lines.join("\n")}

Return valid JSON (no markdown) in this shape:
{
  "topics":[{"title":"", "description":"", "keywords":[""]}],
  "insights":[{"type":"technical|personal|creative|other","summary":""}],
  "blogIdeas":[{"title":"", "outline":[""], "angle":""}],
  "connections":[{"from":"", "to":"", "note":""}],
  "preferences":[{"category":"", "detail":""}]
}`;
  };

  const callModel = async (prompt, currentProvider) => {
    if (currentProvider === "claude") {
      const response = await fetch("/api/anthropic", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          prompt,
          max_tokens: 900,
          temperature: 0.3
        })
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Claude API error (${response.status}): ${text.slice(0, 300)}`);
      }

      const data = await response.json();
      return data?.content || "";
    }

    if (currentProvider === "ollama") {
      const base = import.meta.env.VITE_OLLAMA_BASE || "http://localhost:11434";
       // If pointing to non-local host, require an auth key to avoid leaking chat data to open endpoints.
      const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(base);
      if (!isLocal && !import.meta.env.VITE_OLLAMA_KEY) {
        throw new Error("Remote Ollama base requires VITE_OLLAMA_KEY to protect your data.");
      }

      const response = await fetch(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(import.meta.env.VITE_OLLAMA_KEY
            ? { Authorization: `Bearer ${import.meta.env.VITE_OLLAMA_KEY}` }
            : {})
        },
        body: JSON.stringify({
          // Defaults to Llama 3; override with VITE_OLLAMA_MODEL (e.g., llama3:16b) if you have the VRAM.
          model: import.meta.env.VITE_OLLAMA_MODEL || "llama3:8b",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 900,
          temperature: 0.3
        })
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Ollama error (${response.status}): ${text.slice(0, 300)}`);
      }
      const data = await response.json();
      return data?.choices?.[0]?.message?.content || data?.message?.content || "";
    }

    if (currentProvider === "llmstudio") {
      const base = import.meta.env.VITE_LLMSTUDIO_BASE || "http://localhost:8000";
      const response = await fetch(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(import.meta.env.VITE_LLMSTUDIO_API_KEY
            ? { Authorization: `Bearer ${import.meta.env.VITE_LLMSTUDIO_API_KEY}` }
            : {})
        },
        body: JSON.stringify({
          model: import.meta.env.VITE_LLMSTUDIO_MODEL || "local-model",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 900,
          temperature: 0.3
        })
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`LLMStudio error (${response.status}): ${text.slice(0, 300)}`);
      }
      const data = await response.json();
      return data?.choices?.[0]?.message?.content || "";
    }

    throw new Error("Unknown provider");
  };

  const parseClaudeJson = (text) => {
    if (!text) return {};
    const clean = text.trim().replace(/^```json|```$/g, "").replace(/```/g, "");
    try {
      return JSON.parse(clean);
    } catch (err) {
      return {};
    }
  };

  const analyzeChunk = async (chunk, index, total, currentProvider) => {
    const prompt = buildPrompt(chunk);
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        addLog(
          `Analyzing chunk ${index + 1}/${total} with ${currentProvider} (attempt ${attempt})`,
          "info"
        );
        const text = await callModel(prompt, currentProvider);
        const parsed = parseClaudeJson(text);
        addLog(`Chunk ${index + 1} succeeded`, "success");
        return parsed;
      } catch (err) {
        const delay = attempt === 1 ? 4000 : attempt === 2 ? 8000 : 16000;
        addLog(
          `Chunk ${index + 1} failed: ${err.message}. Retrying in ${delay / 1000}s`,
          attempt < 3 ? "warning" : "error"
        );
        if (attempt === 3) throw err;
        await wait(delay);
      }
    }
    return {};
  };

  const buildVault = (analyses) => {
    const topics = [];
    const insights = [];
    const blogIdeas = [];
    const connections = [];
    const preferences = [];

    analyses.forEach((a) => {
      if (Array.isArray(a?.topics)) topics.push(...a.topics);
      if (Array.isArray(a?.insights)) insights.push(...a.insights);
      if (Array.isArray(a?.blogIdeas)) blogIdeas.push(...a.blogIdeas);
      if (Array.isArray(a?.connections)) connections.push(...a.connections);
      if (Array.isArray(a?.preferences)) preferences.push(...a.preferences);
    });

    const dedup = (arr, keyOrFn) => {
      const seen = new Set();
      return arr.filter((item) => {
        const raw = typeof keyOrFn === "function" ? keyOrFn(item) : item?.[keyOrFn];
        const value = (raw || "").toLowerCase();
        if (!value || seen.has(value)) return false;
        seen.add(value);
        return true;
      });
    };

    const topicTitle = (topic) => topic?.title || topic?.name || "";
    const uniqueTopics = dedup(topics, topicTitle);
    const uniqueInsights = insights;
    const uniqueBlogIdeas = dedup(blogIdeas, "title");

    const topicNotes = {};
    uniqueTopics.forEach((topic) => {
      const title = topicTitle(topic) || "Topic";
      const relatedConnections = connections
        .filter((c) => c.from === title || c.to === title)
        .map((c) => `- ${noteLink(c.from)} ⇄ ${noteLink(c.to)} — ${c.note || ""}`)
        .join("\n");

      const content = `# ${safeName(title)}

${topic.description || "Description pending."}

**Keywords:** ${Array.isArray(topic.keywords) ? topic.keywords.join(", ") : "n/a"}

## Connections
${relatedConnections || "No explicit connections yet."}
`;
      topicNotes[`${safeName(title) || "Topic"}.md`] = content;
    });

    const insightNotes = {};
    uniqueInsights.forEach((insight, idx) => {
      const title = insight.summary ? truncate(insight.summary, 60) : `Insight ${idx + 1}`;
      const content = `# ${safeName(title)}

**Type:** ${insight.type || "general"}

${insight.summary || "Insight details pending."}
`;
      insightNotes[`${safeName(title) || `Insight-${idx + 1}`}.md`] = content;
    });

    const blogNotes = {};
    uniqueBlogIdeas.forEach((idea, idx) => {
      const filename = `${safeName(idea.title) || `Blog-${idx + 1}`}.md`;
      const outlineList = Array.isArray(idea.outline)
        ? idea.outline.map((o) => `- ${o}`).join("\n")
        : "- Outline forthcoming";
      const content = `# ${idea.title || `Blog Idea ${idx + 1}`}

**Angle:** ${idea.angle || "Unique angle forthcoming"}

## Outline
${outlineList}
`;
      blogNotes[filename] = content;
    });

    const mocContent = `# Map of Content

## Topics
${uniqueTopics.map((t) => `- ${noteLink(topicTitle(t))}`).join("\n") || "- Pending topics"}

## Insights
${uniqueInsights
  .map((i, idx) => `- ${noteLink(truncate(i.summary || `Insight ${idx + 1}`, 60))}`)
  .join("\n") || "- Pending insights"}

## Blog Ideas
${uniqueBlogIdeas.map((b) => `- ${noteLink(b.title)}`).join("\n") || "- Pending ideas"}
`;

    const preferencesNote = `# Preferences & Patterns
${preferences.map((p) => `- **${p.category || "General"}:** ${p.detail || ""}`).join("\n") || "- No preferences captured yet."}
`;

    const summary = `Captured ${uniqueTopics.length} topics, ${uniqueInsights.length} insights, and ${uniqueBlogIdeas.length} blog ideas.`;

    const vaultStructure = {
      "Home.md": `# Chat History → Obsidian Vault

${summary}

- [[MOCs/Map of Content]]
- [[Preferences & Patterns]]
- Topics (${uniqueTopics.length})
- Insights (${uniqueInsights.length})
- Blog Ideas (${uniqueBlogIdeas.length})
`,
      Topics: topicNotes,
      Insights: insightNotes,
      "Blog-Ideas": blogNotes,
      MOCs: { "Map of Content.md": mocContent },
      "Preferences & Patterns.md": preferencesNote
    };

    return { vaultStructure, summary, stats: { topics: uniqueTopics.length, insights: uniqueInsights.length, blogIdeas: uniqueBlogIdeas.length } };
  };

  const buildMarkdownExport = (vault, stats) => {
    const lines = [
      "# Obsidian Vault Export",
      `Generated: ${new Date().toISOString()}`,
      "",
      "Import all files into your vault. Folder names map to sections below.",
      "---",
      ""
    ];

    Object.entries(vault).forEach(([folder, files]) => {
      if (typeof files === "string") {
        lines.push(`## File: ${folder}`, "```markdown", files, "```", "");
        return;
      }
      lines.push(`## Folder: ${folder}`);
      Object.entries(files).forEach(([filename, content]) => {
        lines.push(`### File: ${folder}/${filename}`, "```markdown", content, "```", "");
      });
    });

    lines.push("## Stats", `- Topics: ${stats.topics}`, `- Insights: ${stats.insights}`, `- Blog Ideas: ${stats.blogIdeas}`);
    return lines.join("\n");
  };

  const downloadFile = (filename, text) => {
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleProcess = async () => {
    if (!file || processing) return;
    setProcessing(true);
    setError(null);
    setResult(null);
    setLogs([]);
    setProgress("Parsing file...");
    try {
      const json = await parseJson(file);
      const messages = extractConversations(json);
      addLog(`Parsed ${messages.length} messages across conversations`, "success");
      const chunks = chunkMessages(messages, CHUNK_SIZE);
      addLog(`Split into ${chunks.length} chunks of ~${CHUNK_SIZE} messages`, "info");
      addLog(`Using provider: ${provider}`, "info");
      setStats({ totalMessages: messages.length, chunks: chunks.length });

      const analyses = [];
      for (let i = 0; i < chunks.length; i++) {
        setProgress(`Analyzing chunk ${i + 1} of ${chunks.length}...`);
        if (i > 0) await wait(4000);
        try {
          const analysis = await analyzeChunk(chunks[i], i, chunks.length, provider);
          analyses.push(analysis);
        } catch (err) {
          addLog(`Chunk ${i + 1} failed after retries: ${err.message}`, "error");
        }
        await wait(4000);
      }

      if (!analyses.length) {
        throw new Error("All chunks failed. Please try again or check your API key.");
      }

      const vault = buildVault(analyses);
      const mergedStats = {
        totalMessages: messages.length,
        chunks: chunks.length,
        topics: vault.stats.topics,
        insights: vault.stats.insights,
        blogIdeas: vault.stats.blogIdeas
      };
      setStats(mergedStats);
      setResult({ vault, rawAnalyses: analyses });
      setProgress("Complete");
      addLog("Vault generation complete", "success");
    } catch (err) {
      setError(err.message);
      addLog(err.message, "error");
    } finally {
      setProcessing(false);
    }
  };

  const structurePreview = useMemo(() => {
    if (!result?.vault) return [];
    const items = [];
    Object.entries(result.vault.vaultStructure).forEach(([folder, files]) => {
      if (typeof files === "string") {
        items.push(folder);
      } else {
        items.push(folder);
        Object.keys(files).forEach((f) => items.push(`└─ ${f}`));
      }
    });
    return items;
  }, [result]);

  return (
    <div className="min-h-screen px-4 pb-16">
      <header className="max-w-6xl mx-auto pt-10 pb-8">
        <div className="rounded-3xl bg-gradient-to-r from-primary/80 to-secondary/80 p-[1px] shadow-xl">
          <div className="glass rounded-3xl p-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-white/5 text-primary-50">
                  <Brain className="w-6 h-6 text-primary" />
                  <span className="font-semibold text-lg text-slate-100">Chat History → Obsidian Vault</span>
                </div>
                <h1 className="text-3xl md:text-4xl font-bold text-white">Transform ChatGPT exports into linked vaults.</h1>
                <p className="text-slate-300 max-w-3xl">
                  Upload conversations.json, chunk process with Claude, and download a fully linked Obsidian vault with topics,
                  insights, blog ideas, and MOCs. Includes retries, progress, and exports.
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={processing}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white text-slate-900 font-semibold shadow-lg hover:scale-[1.01] transition"
                >
                  <Upload className="w-5 h-5" />
                  Choose JSON
                </button>
                <button
                  onClick={reset}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-900 border border-white/10 text-slate-200 hover:border-white/30 transition"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto space-y-8">
        <section className="grid gap-6 md:grid-cols-3">
          <div className="md:col-span-2 glass rounded-2xl p-6 border border-white/5">
            <div className="flex items-center gap-3 mb-4">
              <FileText className="w-5 h-5 text-primary" />
              <h2 className="text-xl font-semibold text-white">1) Upload and validate</h2>
            </div>
            <div
              className={`border-2 border-dashed rounded-xl p-6 text-center transition ${
                processing ? "opacity-60 cursor-not-allowed" : "hover:border-primary/70"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={handleFile}
                disabled={processing}
              />
              <p className="text-lg text-slate-200 mb-2">Drag & drop your ChatGPT conversations.json</p>
              <p className="text-slate-400 mb-4 text-sm">Handles mapping-based exports and message arrays.</p>
              <div className="flex justify-center gap-3">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={processing}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-white font-semibold hover:bg-primary/90 transition"
                >
                  <Upload className="w-4 h-4" />
                  Select file
                </button>
                {file && (
                  <div className="px-4 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-slate-200">
                    {file.name}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-6 flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2">
                <span className="text-xs text-slate-300">Provider:</span>
                <select
                  disabled={processing}
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  className="bg-slate-900 text-slate-100 text-sm rounded-md border border-white/10 px-2 py-1 focus:outline-none"
                >
                  <option value="claude">Claude (Anthropic API)</option>
                  <option value="ollama">Ollama (local)</option>
                  <option value="llmstudio">LLMStudio (local OpenAI API)</option>
                </select>
              </div>
              <button
                onClick={handleProcess}
                disabled={!file || processing}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-primary to-secondary text-white font-semibold shadow-lg disabled:opacity-40"
              >
                {processing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Brain className="w-5 h-5" />}
                {processing ? "Processing..." : "Process & Generate"}
              </button>
              {progress && <span className="text-slate-300 text-sm">{progress}</span>}
            </div>
            {error && (
              <div className="mt-4 flex items-start gap-2 text-red-200 text-sm">
                <AlertCircle className="w-4 h-4 mt-0.5" />
                <p>{error}</p>
              </div>
            )}
          </div>

          <div className="glass rounded-2xl p-6 border border-white/5">
            <div className="flex items-center gap-3 mb-4">
              <BookOpen className="w-5 h-5 text-primary" />
              <h2 className="text-xl font-semibold text-white">Instructions</h2>
            </div>
            <ol className="list-decimal list-inside space-y-2 text-slate-300 text-sm">
              <li>In ChatGPT settings, export data and download conversations.json.</li>
              <li>Ensure an Anthropc API key is set in a .env file as VITE_ANTHROPIC_API_KEY.</li>
              <li>Upload the JSON, then click Process & Generate.</li>
              <li>Wait for chunk-by-chunk analysis with retries and logs.</li>
              <li>Download the Markdown or JSON vault exports.</li>
            </ol>
            <div className="mt-4 text-xs text-slate-400">
              Rate limits respected: 4s between chunks, retries at 4s/8s/16s. Messages truncated to 250 chars and
              4,000-char chunk caps.
            </div>
          </div>
        </section>

        <section className="grid gap-6 md:grid-cols-3">
          <div className="md:col-span-2 glass rounded-2xl p-6 border border-white/5">
            <div className="flex items-center gap-3 mb-4">
              <Loader2 className="w-5 h-5 text-primary" />
              <h2 className="text-xl font-semibold text-white">Live log</h2>
            </div>
            <div className="h-64 overflow-y-auto bg-slate-950/70 border border-white/5 rounded-xl p-4 space-y-2 text-sm">
              {logs.length === 0 && <p className="text-slate-500">Logs will appear here during processing.</p>}
              {logs.map((log, idx) => (
                <div key={`${log.ts}-${idx}`} className="flex items-start gap-2">
                  <span className="text-slate-500 w-16">{formatTimestamp(log.ts)}</span>
                  <span className={`${statusColors[log.type] || statusColors.info}`}>{log.message}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="glass rounded-2xl p-6 border border-white/5 space-y-4">
            <div className="flex items-center gap-3">
              <CheckCircle className="w-5 h-5 text-success" />
              <h2 className="text-xl font-semibold text-white">Stats</h2>
            </div>
            {stats ? (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <StatCard label="Messages" value={stats.totalMessages} />
                <StatCard label="Chunks" value={stats.chunks} />
                <StatCard label="Topics" value={stats.topics ?? 0} />
                <StatCard label="Blog Ideas" value={stats.blogIdeas ?? 0} />
                <StatCard label="Insights" value={stats.insights ?? 0} />
              </div>
            ) : (
              <p className="text-slate-400 text-sm">Upload a file to see metrics.</p>
            )}
          </div>
        </section>

        {result && (
          <section className="grid gap-6 md:grid-cols-3">
            <div className="md:col-span-2 glass rounded-2xl p-6 border border-white/5">
              <div className="flex items-center gap-3 mb-4">
                <Pen className="w-5 h-5 text-primary" />
                <h2 className="text-xl font-semibold text-white">Vault preview</h2>
              </div>
              <div className="bg-slate-950/70 border border-white/5 rounded-xl p-4 text-sm space-y-1">
                {structurePreview.map((item, idx) => (
                  <div key={idx} className="text-slate-200">
                    {item}
                  </div>
                ))}
              </div>
            </div>

            <div className="glass rounded-2xl p-6 border border-white/5 space-y-3">
              <div className="flex items-center gap-3">
                <Download className="w-5 h-5 text-primary" />
                <h2 className="text-xl font-semibold text-white">Export</h2>
              </div>
              <button
                onClick={() =>
                  downloadFile("obsidian-vault.md", buildMarkdownExport(result.vault.vaultStructure, result.vault.stats))
                }
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-white font-semibold hover:bg-primary/90 transition"
              >
                <FileText className="w-4 h-4" />
                Export Markdown
              </button>
              <button
                onClick={() =>
                  downloadFile(
                    "obsidian-vault.json",
                    JSON.stringify(
                      {
                        vaultStructure: result.vault.vaultStructure,
                        stats,
                        rawData: result.rawAnalyses,
                        summary: result.vault.summary
                      },
                      null,
                      2
                    )
                  )
                }
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-secondary text-white font-semibold hover:bg-secondary/90 transition"
              >
                <Download className="w-4 h-4" />
                Export JSON
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-4">
      <div className="text-slate-400 text-xs uppercase tracking-wide">{label}</div>
      <div className="text-white text-xl font-semibold">{value ?? "-"}</div>
    </div>
  );
}

export default App;

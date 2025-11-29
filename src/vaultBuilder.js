const slug = (value, fallback) =>
  (value || fallback || "untitled")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);

const formatList = (items) => (Array.isArray(items) ? items.join(", ") : "");

export function buildVault(data) {
  const vault = {
    Topics: {},
    Insights: {},
    "Blog-Ideas": {},
    MOCs: {}
  };

  data.topics.forEach((topic, i) => {
    const filename = `${slug(topic.name, `topic-${i + 1}`)}.md`;
    const desc = topic.description || "";
    const kws = formatList(topic.keywords);
    vault.Topics[filename] = `# ${topic.name || "Topic"}\n\n${desc}\n\n**Keywords:** ${kws}`;
  });

  data.insights.forEach((insight, i) => {
    const filename = `insight-${i + 1}.md`;
    vault.Insights[filename] = `# Insight ${i + 1}\n\n${insight.insight || ""}\n\n**Category:** ${insight.category || ""}`;
  });

  data.blogIdeas.forEach((idea, i) => {
    const filename = `${slug(idea.title, `idea-${i + 1}`)}.md`;
    const outline = Array.isArray(idea.outline) ? idea.outline.map((p) => `- ${p}`).join("\n") : "";
    vault["Blog-Ideas"][filename] = `# ${idea.title || "Blog Idea"}\n\n**Unique Angle:** ${
      idea.angle || ""
    }\n\n## Outline\n${outline}`;
  });

  const indexTopics = data.topics
    .slice(0, 50)
    .map((t, idx) => `- [[${t.name || `topic-${idx + 1}`}]]`)
    .join("\n");
  const indexInsights = data.insights
    .slice(0, 50)
    .map((_, i) => `- [[insight-${i + 1}]]`)
    .join("\n");
  const indexBlogIdeas = data.blogIdeas
    .slice(0, 50)
    .map((idea, idx) => `- [[${slug(idea.title, `idea-${idx + 1}`)}]]`)
    .join("\n");

  vault.MOCs["index.md"] = `# Knowledge Vault Home\n\n## Topics\n${indexTopics || "-"}\n\n## Insights\n${
    indexInsights || "-"
  }\n\n## Blog Ideas\n${indexBlogIdeas || "-"}`;

  const summary = `Vault con ${data.topics.length} topics, ${data.insights.length} insights y ${data.blogIdeas.length} ideas de blog.`;
  return { vaultStructure: vault, summary };
}

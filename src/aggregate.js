export function aggregate(allAnalyses, log = console.log) {
  const aggregated = {
    topics: [],
    insights: [],
    blogIdeas: [],
    connections: [],
    preferences: []
  };

  for (const a of allAnalyses) {
    aggregated.topics.push(...(a.topics || []));
    aggregated.insights.push(...(a.insights || []));
    aggregated.blogIdeas.push(...(a.blogIdeas || []));
    aggregated.connections.push(...(a.connections || []));
    aggregated.preferences.push(...(a.preferences || []));
  }

  log(
    `■ Agregado final → topics: ${aggregated.topics.length}, insights: ${aggregated.insights.length}, ideas: ${aggregated.blogIdeas.length}`
  );
  return aggregated;
}

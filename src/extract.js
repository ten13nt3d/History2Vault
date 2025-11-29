export function extractMessages(data, log = console.log) {
  const messages = [];
  const push = (role, content, meta = {}) => {
    if (!content) return;
    const trimmed = String(content).trim();
    if (!trimmed) return;
    messages.push({
      role: role || "unknown",
      content: trimmed,
      title: meta.title || meta.fallbackTitle || "Conversation",
      id: meta.id
    });
  };

  try {
    if (Array.isArray(data)) {
      for (const [convIndex, conv] of data.entries()) {
        const title = conv?.title || `Conversation ${convIndex + 1}`;
        if (conv?.mapping) {
          for (const [idx, node] of Object.values(conv.mapping).entries()) {
            if (node?.message?.content?.parts) {
              push(
                node.message.author?.role,
                node.message.content.parts.join(" "),
                { title, id: node.message.id || `${title}-${idx}` }
              );
            }
          }
        } else if (conv?.messages) {
          for (const [idx, msg] of conv.messages.entries()) {
            push(msg.role || msg.author, msg.content, {
              title,
              id: msg.id || `${title}-${idx}`
            });
          }
        }
      }
    } else if (data?.mapping) {
      const title = data?.title || "Conversation 1";
      for (const [idx, node] of Object.values(data.mapping).entries()) {
        if (node?.message?.content?.parts) {
          push(
            node.message.author?.role,
            node.message.content.parts.join(" "),
            { title, id: node.message.id || `${title}-${idx}` }
          );
        }
      }
    } else if (data?.messages) {
      const title = data?.title || "Conversation 1";
      for (const [idx, msg] of data.messages.entries()) {
        push(msg.role || msg.author, msg.content, {
          title,
          id: msg.id || `${title}-${idx}`
        });
      }
    }

    log(`■ Mensajes extraídos: ${messages.length}`);
    return messages;
  } catch (err) {
    log(`■ Error parsing conversations: ${err.message}`);
    throw err;
  }
}

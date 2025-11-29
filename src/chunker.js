export function chunkMessages(messages, chunkSize = 7, log = console.log) {
  const size = Math.max(1, Number(chunkSize) || 7);
  const chunks = [];

  for (let i = 0; i < messages.length; i += size) {
    chunks.push(messages.slice(i, i + size));
  }

  log(`✂ Generados ${chunks.length} chunks (tamaño ${size})`);
  return chunks;
}

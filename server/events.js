/**
 * Lightweight Server-Sent Events (SSE) broadcaster for real-time HUD updates.
 */
const clients = new Set();

export function registerSseClient(res) {
  clients.add(res);
  res.on('close', () => {
    clients.delete(res);
  });
}

export function getSseClientCount() {
  return clients.size;
}

export function broadcastEvent(event, payload) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try {
      res.write(frame);
    } catch {
      clients.delete(res);
    }
  }
}

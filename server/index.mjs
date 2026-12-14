import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);
const wss = new WebSocketServer({ port: PORT });

/** @type {Map<string, Set<import('ws').WebSocket>>} */
const rooms = new Map();
/** @type {Map<string, any[]>} */
const roomStrokes = new Map();

wss.on('connection', (ws) => {
  let currentRoom = 'lobby';

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'join') {
        currentRoom = String(msg.room || 'lobby');
        if (!rooms.has(currentRoom)) rooms.set(currentRoom, new Set());
        rooms.get(currentRoom).add(ws);
        const existing = roomStrokes.get(currentRoom) || [];
        ws.send(JSON.stringify({ type: 'init', strokes: existing }));
        return;
      }

      if (msg.type === 'stroke') {
        const list = roomStrokes.get(currentRoom) || [];
        list.push(msg.stroke);
        roomStrokes.set(currentRoom, list);
      } else if (msg.type === 'clear') {
        roomStrokes.set(currentRoom, []);
      }

      const peers = rooms.get(currentRoom);
      if (!peers) return;
      for (const peer of peers) {
        if (peer !== ws && peer.readyState === 1) {
          peer.send(JSON.stringify(msg));
        }
      }
    } catch {
      // Ignore malformed packets
    }
  });

  ws.on('close', () => {
    rooms.get(currentRoom)?.delete(ws);
  });
});

console.log(`SyncBoard WebSocket server running on ws://localhost:${PORT}`);

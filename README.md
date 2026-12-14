# SyncBoard Realtime

Real-time collaborative HTML5 Canvas whiteboard with Node.js WebSocket rooms and automatic multi-tab `BroadcastChannel` synchronization.

## Features
- **Real-Time Collaboration**: Live stroke broadcasting and multi-user peer cursors across rooms.
- **Dual Transport Layer**: Connects to the included Node.js `ws` server (`server/index.mjs`) and automatically falls back to `BroadcastChannel` for instant multi-tab collaboration on static deployments.
- **Vector-like Canvas Tools**: Freehand pen, lines, rectangles, circles, eraser, stroke sizing, undo, clear, and instant PNG export.

## Run Locally
```bash
npm install
# Terminal 1 — WebSocket Server
npm run server
# Terminal 2 — Vite Client
npm run dev
```

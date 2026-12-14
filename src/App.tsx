import { useEffect, useRef, useState } from 'react';
import {
  Pencil,
  Square,
  Circle,
  Minus,
  Eraser,
  Undo2,
  Trash2,
  Download,
  Wifi,
  Users,
} from 'lucide-react';

type Tool = 'pen' | 'line' | 'rect' | 'circle' | 'eraser';

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  id: string;
  tool: Tool;
  color: string;
  size: number;
  points: Point[];
}

interface PeerCursor {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  updatedAt: number;
}

const COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#f8fafc'];
const CLIENT_ID = `u-${Math.random().toString(36).slice(2, 7)}`;
const CLIENT_COLOR = COLORS[Math.floor(Math.random() * 5)];

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  if (s.points.length === 0) return;
  ctx.save();
  ctx.strokeStyle = s.tool === 'eraser' ? '#020617' : s.color;
  ctx.lineWidth = s.tool === 'eraser' ? s.size * 3.5 : s.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const start = s.points[0];
  const end = s.points[s.points.length - 1];

  ctx.beginPath();
  if (s.tool === 'pen' || s.tool === 'eraser') {
    ctx.moveTo(start.x, start.y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
  } else if (s.tool === 'line') {
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
  } else if (s.tool === 'rect') {
    ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
    ctx.restore();
    return;
  } else if (s.tool === 'circle') {
    const r = Math.hypot(end.x - start.x, end.y - start.y);
    ctx.arc(start.x, start.y, r, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.restore();
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#38bdf8');
  const [size, setSize] = useState(4);
  const [room, setRoom] = useState('studio-01');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [peers, setPeers] = useState<Record<string, PeerCursor>>({});
  const [transport, setTransport] = useState<'ws' | 'local-sync'>('local-sync');

  const drawingRef = useRef(false);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);

  const broadcast = (payload: Record<string, unknown>) => {
    const msg = { ...payload, sender: CLIENT_ID };
    bcRef.current?.postMessage(msg);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  };

  // Connect BroadcastChannel + optional local WebSocket server
  useEffect(() => {
    const bc = new BroadcastChannel(`syncboard_${room}`);
    bcRef.current = bc;

    const handleIncoming = (msg: Record<string, unknown>) => {
      if (msg.sender === CLIENT_ID) return;
      if (msg.type === 'init' && Array.isArray(msg.strokes)) {
        setStrokes(msg.strokes as Stroke[]);
      } else if (msg.type === 'stroke' && msg.stroke) {
        setStrokes((prev) => [...prev, msg.stroke as Stroke]);
      } else if (msg.type === 'clear') {
        setStrokes([]);
      } else if (msg.type === 'undo') {
        setStrokes((prev) => prev.slice(0, -1));
      } else if (msg.type === 'cursor') {
        const id = String(msg.sender);
        setPeers((prev) => ({
          ...prev,
          [id]: {
            id,
            name: `Peer ${id.slice(-3).toUpperCase()}`,
            color: String(msg.color || '#34d399'),
            x: Number(msg.x),
            y: Number(msg.y),
            updatedAt: Date.now(),
          },
        }));
      }
    };

    bc.onmessage = (e) => handleIncoming(e.data as Record<string, unknown>);

    let ws: WebSocket | null = null;
    try {
      const wsUrl =
        import.meta.env.VITE_WS_URL ||
        (window.location.hostname === 'localhost' ? 'ws://localhost:8080' : '');
      if (wsUrl) {
        ws = new WebSocket(wsUrl);
        wsRef.current = ws;
        ws.onopen = () => {
          setTransport('ws');
          ws?.send(JSON.stringify({ type: 'join', room }));
        };
        ws.onmessage = (e) => {
          try {
            handleIncoming(JSON.parse(e.data));
          } catch {
            // ignore
          }
        };
        ws.onerror = () => setTransport('local-sync');
        ws.onclose = () => setTransport('local-sync');
      }
    } catch {
      setTransport('local-sync');
    }

    const pruneTimer = window.setInterval(() => {
      const now = Date.now();
      setPeers((prev) => {
        const next: Record<string, PeerCursor> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (now - v.updatedAt < 5000) next[k] = v;
        }
        return next;
      });
    }, 2000);

    return () => {
      window.clearInterval(pruneTimer);
      bc.close();
      ws?.close();
    };
  }, [room]);

  // Redraw canvas whenever strokes change or window resizes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, rect.width, rect.height);

      // Subtle dot grid
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      for (let x = 20; x < rect.width; x += 28) {
        for (let y = 20; y < rect.height; y += 28) {
          ctx.fillRect(x, y, 1.5, 1.5);
        }
      }

      strokes.forEach((s) => drawStroke(ctx, s));
      if (activeStrokeRef.current) drawStroke(ctx, activeStrokeRef.current);
    };

    render();
    window.addEventListener('resize', render);
    return () => window.removeEventListener('resize', render);
  }, [strokes]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const redrawWithPreview = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    for (let x = 20; x < rect.width; x += 28) {
      for (let y = 20; y < rect.height; y += 28) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
    strokes.forEach((s) => drawStroke(ctx, s));
    if (activeStrokeRef.current) drawStroke(ctx, activeStrokeRef.current);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    activeStrokeRef.current = {
      id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      tool,
      color,
      size,
      points: [pt],
    };
    redrawWithPreview();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getPoint(e);
    broadcast({ type: 'cursor', x: pt.x, y: pt.y, color: CLIENT_COLOR });
    if (!drawingRef.current || !activeStrokeRef.current) return;
    if (tool === 'pen' || tool === 'eraser') {
      activeStrokeRef.current.points.push(pt);
    } else {
      activeStrokeRef.current.points = [activeStrokeRef.current.points[0], pt];
    }
    redrawWithPreview();
  };

  const onPointerUp = () => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    drawingRef.current = false;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setStrokes((prev) => [...prev, finished]);
    broadcast({ type: 'stroke', stroke: finished });
  };

  const handleUndo = () => {
    setStrokes((prev) => prev.slice(0, -1));
    broadcast({ type: 'undo' });
  };

  const handleClear = () => {
    setStrokes([]);
    broadcast({ type: 'clear' });
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `syncboard-${room}.png`;
    a.click();
  };

  return (
    <div className="relative w-screen h-screen bg-slate-950 overflow-hidden select-none">
      {/* Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="w-full h-full touch-none cursor-crosshair block"
      />

      {/* Live Peer Cursors */}
      {Object.values(peers).map((p) => (
        <div
          key={p.id}
          className="fixed pointer-events-none z-30 transition-transform duration-75"
          style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
        >
          <div
            className="w-3 h-3 rounded-full border-2 border-white shadow"
            style={{ backgroundColor: p.color }}
          />
          <span
            className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-950"
            style={{ backgroundColor: p.color }}
          >
            {p.name}
          </span>
        </div>
      ))}

      {/* Top Bar */}
      <div className="fixed top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-3 pointer-events-none z-20">
        <div className="pointer-events-auto bg-slate-900/85 backdrop-blur-md border border-slate-800 rounded-2xl px-4 py-2.5 flex items-center gap-3 shadow-xl">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 to-cyan-500 flex items-center justify-center text-slate-950 font-bold text-sm">
            SB
          </div>
          <div>
            <h1 className="text-sm font-bold leading-none">SyncBoard Realtime</h1>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Open in 2 tabs or connect WS server to draw together live
            </p>
          </div>
        </div>

        <div className="pointer-events-auto bg-slate-900/85 backdrop-blur-md border border-slate-800 rounded-2xl px-3.5 py-2 flex items-center gap-3 shadow-xl text-xs">
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
            <Wifi className="w-3.5 h-3.5" />
            {transport === 'ws' ? 'WebSocket Live' : 'Multi-Tab Live Sync'}
          </span>
          <span className="text-slate-600">|</span>
          <label className="flex items-center gap-1.5 text-slate-400">
            Room:
            <input
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              className="w-24 bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-slate-100 font-mono text-xs focus:outline-none focus:border-sky-400"
            />
          </label>
          <span className="flex items-center gap-1 text-slate-300">
            <Users className="w-3.5 h-3.5 text-sky-400" /> {Object.keys(peers).length + 1}
          </span>
        </div>
      </div>

      {/* Bottom Floating Toolbar */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-slate-900/90 backdrop-blur-xl border border-slate-800 rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-3 shadow-2xl z-20">
        {/* Drawing Tools */}
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'pen', icon: Pencil, label: 'Pen' },
              { id: 'line', icon: Minus, label: 'Line' },
              { id: 'rect', icon: Square, label: 'Rectangle' },
              { id: 'circle', icon: Circle, label: 'Circle' },
              { id: 'eraser', icon: Eraser, label: 'Eraser' },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTool(t.id)}
                title={t.label}
                className={`p-2 rounded-xl transition cursor-pointer ${
                  tool === t.id
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>

        <div className="w-px h-6 bg-slate-800" />

        {/* Colors */}
        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className={`w-6 h-6 rounded-full border-2 transition cursor-pointer ${
                color === c ? 'border-white scale-110' : 'border-transparent'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        <div className="w-px h-6 bg-slate-800" />

        {/* Stroke Width */}
        <input
          type="range"
          min={2}
          max={16}
          value={size}
          onChange={(e) => setSize(Number(e.target.value))}
          className="w-20 accent-sky-400"
          title="Stroke Size"
        />

        <div className="w-px h-6 bg-slate-800" />

        {/* Actions */}
        <div className="flex items-center gap-1">
          <button
            onClick={handleUndo}
            title="Undo"
            className="p-2 rounded-xl text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleClear}
            title="Clear Board"
            className="p-2 rounded-xl text-slate-300 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleExportPng}
            title="Export PNG"
            className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> PNG
          </button>
        </div>
      </div>
    </div>
  );
}
